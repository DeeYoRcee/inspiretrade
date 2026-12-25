/**
 * POST /api/cases/open
 * Body: { type?: "inspire" | "gold" | "<custom-case-id>" }  (default: inspire)
 * Consumes one case of the given type and rolls a fragment server-side
 * (crypto RNG). The client only animates the reveal — the outcome is
 * decided here. Custom cases are defined by the owner in economyConfig/cases
 * (see api/_src/admin/cases.ts) and roll from their own weight pool.
 */
import crypto from "crypto";
import { handle, requireUser, assertPost, rtdb, HttpError, logLedger, decrementCounter } from "../lib/firebase";
import { pushNotif } from "../lib/notify";
import { grantXpOnce, caseXpForType } from "../lib/xp-server";
import { CASES, TOTAL_DROP_WEIGHT, TOTAL_DROP_WEIGHT_GOLD, BLACK_DROP_PERCENT, expandCasePool, type FragmentDef } from "../lib/fragments";

export function rollFragment(list: FragmentDef[], totalWeight: number) {
  let roll = crypto.randomInt(totalWeight * 100) / 100; // 0 .. total-0.01
  for (const fragment of list) {
    roll -= fragment.dropPercent;
    if (roll < 0) return fragment;
  }
  return list[0];
}

const CASE_ID_RE = /^[a-z0-9][a-z0-9-]{2,23}$/;

/** P77 — black-drop claim reference, mirrors combine's INSP/GLD/TRD + suffix. */
function makeBlackReference(set: string): string {
  const prefix = set === "gold" ? "GLD-B" : set === "trading" ? "TRD-B" : "INSP-B";
  return `${prefix}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
}

export default handle(async (req, res) => {
  assertPost(req);
  const user = await requireUser(req);
  const db = rtdb();
  const now = Date.now();

  const body = (req.body && typeof req.body === "object") ? req.body : {};
  const caseType = String(body.type || "inspire");

  // P75 — client-generated idempotency key: authedFetch may retry this
  // NON-idempotent endpoint after a lost response. Without a key the retry
  // finds the counter already consumed and surfaces a spurious error toast
  // AFTER the case actually opened (the reported "something wrong dfeb" flow).
  // A repeat with the same key replays the stored outcome verbatim.
  const idemKey = typeof body.key === "string" && /^[a-zA-Z0-9-]{8,64}$/.test(body.key) ? body.key : null;
  if (idemKey) {
    const prior = (await db.ref(`caseOpenResults/${user.uid}/${idemKey}`).get()).val() as any;
    // P244 — stamps store { ok, payload }; the client replay must receive the
    // payload itself (the P75 shape), falling back for any legacy flat stamp.
    if (prior && prior?.ok) return res.status(200).json(prior.payload || prior);
  }

  // Case definition: built-in (Inspire / Gold) or a custom one from economyConfig.
  let fragments: FragmentDef[];
  let counterRef: any;
  let caseName: string;
  let noCasesError: HttpError;

  if (caseType === "inspire" || caseType === "gold" || caseType === "trading") {
    const caseDef = CASES[caseType];
    fragments = caseDef.fragments;
    caseName = caseDef.name;
    counterRef =
      caseType === "gold"
        ? db.ref(`economy/${user.uid}/goldCases`)
        : caseType === "trading"
          ? db.ref(`economy/${user.uid}/tradingCases`)
          : db.ref(`economy/${user.uid}/cases`);
    noCasesError = new HttpError(
      400,
      caseType === "gold" ? "NO_GOLD_CASES" : caseType === "trading" ? "NO_TRADING_CASES" : "NO_CASES",
      caseType === "gold" ? "No Gold Cases left to open (already opened or not owned yet)"
        : caseType === "trading" ? "No Trading Cases left to open (already opened or not owned yet)"
        : "No cases left to open (already opened or not owned yet)",
    );
  } else {
    // custom case — validate the id shape and that the definition still exists
    if (!CASE_ID_RE.test(caseType)) throw new HttpError(400, "BAD_CASE", "Unknown case");
    const def = (await db.ref(`economyConfig/cases/${caseType}`).get()).val();
    if (!def || !Array.isArray(def.fragments) || def.fragments.length === 0) {
      throw new HttpError(404, "CASE_NOT_FOUND", "This case no longer exists");
    }
    // Build the roll pool from the custom weights — fragment metadata (name,
    // icon, rarity) comes from the canonical definitions. Weights are raw and
    // normalized by the roll total, so they don't need to sum to 100.
    // P75: each row also carries a copy count (qty, default 1) — the pool is
    // the EXPANDED list, so "25k$ 9" with qty 9 occupies its exact share.
    fragments = expandCasePool(def.fragments) as FragmentDef[];
    if (fragments.length === 0) {
      throw new HttpError(409, "CASE_EMPTY", "This case has no valid fragments left");
    }
    caseName = String(def.name || caseType);
    counterRef = db.ref(`economy/${user.uid}/customCases/${caseType}`);
    noCasesError = new HttpError(400, "NO_CASES", "No cases of this type left to open");
  }

  if (idemKey) {
    const prior = (await db.ref(`caseOpenResults/${user.uid}/${idemKey}`).get()).val() as any;
    // P244 — write-ahead recovery: a stamp left PENDING means a previous
    // attempt died mid-flight. `awardedFragmentId` records that the reward
    // write ALREADY committed (P244 order: reward first, consume second), so
    // the retry finishes the job instead of losing the case or the fragment.
    // A fresh pending stamp from another in-flight request is refused (no
    // double-run); a stale one (>90s) is recovered below.
    if (prior && prior.pending) {
      if (Date.now() - (prior.startedAt || 0) < 90_000) {
        throw new HttpError(409, "OPEN_IN_PROGRESS", "This case is already being opened — try again in a moment");
      }
      const fragId = String(prior.awardedFragmentId || "");
      if (fragId) {
        // stage=awarded: the fragment is already in the inventory — finish
        // the consume side and replay a complete payload.
        let remainingAfter = 0;
        try { remainingAfter = await decrementCounter(counterRef, noCasesError); }
        catch { remainingAfter = 0; } // counter was already drained — keep the reward
        const recFragment = (fragments.find((f) => f.id === fragId) || { id: fragId, name: fragId, rarity: "common" }) as FragmentDef;
        const recPayload = { ok: true, caseType, caseName, fragment: recFragment, remaining: remainingAfter, recovered: true };
        await db.ref(`caseOpenResults/${user.uid}/${idemKey}`).set({ ok: true, payload: recPayload });
        await logLedger({ type: "case_open_recovered", uid: user.uid, caseType, fragmentId: fragId });
        return res.status(200).json(recPayload);
      }
      // stage=start (nothing awarded yet) — fall through and re-run cleanly.
    }
  }

  // P244 (owner: cases/fragments kept disappearing) — ORDER FIX + WAL.
  // Old order: consume case -> write fragment; the two writes hit DIFFERENT
  // RTDB subtrees, so a failure between them (quota recycle, network) burned
  // the case WITHOUT awarding the fragment — the reported disappearance.
  // New order: the FRAGMENT is awarded first, then the case is consumed. A
  // failure now can only leave a fragment WITHOUT consuming the case
  // (harmless, opposite of data loss), never the reverse. The intent stamp
  // (below) makes even that self-healing on retry.
  // P244 — cheap pre-check BEFORE the award: an account with zero cases of
  // this type must be refused up front (the old award-first ordering granted
  // a free fragment on every attempt before failing the consume). The
  // authoritative guard stays the consume transaction below; this only
  // removes the common 0-case case from the path entirely.
  const preCount = (await counterRef.get()).val() || 0;
  if (preCount < 1) throw noCasesError;

  if (idemKey) await db.ref(`caseOpenResults/${user.uid}/${idemKey}`).set({ pending: true, startedAt: now, caseType, stage: "start" });
  let after = 0;
  let awardedFragment: FragmentDef | null = null;

  // P77 — the BLACK special drop: 0.00000001% odds on every built-in case.
  // A hit never touches the fragment pool: the case is consumed and a
  // pending PROP ACCOUNT claim (the same claims/{uid} path the combine flow
  // uses) is deposited instantly. The client renders it as the black card.
  const blackDef = caseType === "inspire" || caseType === "gold" || caseType === "trading"
    ? CASES[caseType].blackDrop
    : null;
  if (blackDef && Math.random() < BLACK_DROP_PERCENT / 100) {
    const reference = makeBlackReference(caseType);
    // P244 — the claim is written BEFORE the case is consumed: a failure
    // after this point can never burn the case without a claim existing.
    const claimRef = db.ref(`claims/${user.uid}`).push();
    const claim = {
      id: claimRef.key,
      createdAt: now,
      reference,
      status: "pending",
      set: caseType,
      accountSize: blackDef.accountSize,
      source: "black-drop",
      fragments: {},
    };
    await claimRef.set(claim);
    if (idemKey) await db.ref(`caseOpenResults/${user.uid}/${idemKey}`).set({ pending: true, startedAt: now, caseType, stage: "claim" });
    after = await decrementCounter(counterRef, noCasesError).catch(() => 0);
    if (after === 0) await logLedger({ type: "case_open_award_without_consume", uid: user.uid, caseType, blackClaim: claimRef.key });
    await logLedger({ type: "case_open_black", uid: user.uid, caseType, caseName, claimId: claimRef.key, accountSize: blackDef.accountSize });
    // P76 — a black drop is a successful opening: it grants the case XP too
    // (idempotent via the same key as the open itself)
    await grantXpOnce(db, user.uid, "case", `open:${idemKey || `blk${claimRef.key}`}`, caseXpForType(caseType), now, (e) => logLedger(e as any));
    // P155 — a black drop is a big deal: important priority
    void pushNotif(db, user.uid, `case_${idemKey || claimRef.key}`, {
      category: "rewards",
      priority: "important",
      title: `Black drop — ${blackDef.label} ($${blackDef.accountSize.toLocaleString("en-US")})`,
      body: `The ${caseName} case awarded a funded-account claim. Activate it from your inventory.`,
      url: "/inventory",
      at: now,
    });
    const blackPayload = { ok: true, caseType, caseName, black: { label: blackDef.label, accountSize: blackDef.accountSize, set: caseType, claimId: claimRef.key, reference }, remaining: after };
    if (idemKey) await db.ref(`caseOpenResults/${user.uid}/${idemKey}`).set({ ok: true, payload: blackPayload });
    return res.status(200).json(blackPayload);
  }

  const totalWeight = fragments.reduce((s, f) => s + f.dropPercent, 0);
  const fragment = rollFragment(fragments, totalWeight);

  // P244 step 1 — award the fragment (this commit is the point of no return,
  // and it happens FIRST: whatever fails after this can only be recovered).
  await db
    .ref(`inventory/${user.uid}/${fragment.id}/count`)
    .transaction((current: any) => (current || 0) + 1);
  await db.ref(`inventory/${user.uid}/${fragment.id}/updatedAt`).set(now);
  awardedFragment = fragment;
  if (idemKey) await db.ref(`caseOpenResults/${user.uid}/${idemKey}`).set({ pending: true, startedAt: now, caseType, stage: "awarded", awardedFragmentId: fragment.id });

  // P244 step 2 — consume the case. A race that drains the counter between
  // the client's view and now used to surface NO_CASES AFTER the fragment
  // existed; that is a SUCCESS now (the user keeps the reward, the ledger
  // records the anomaly) instead of a confusing error after a real drop.
  try {
    after = await decrementCounter(counterRef, noCasesError);
  } catch (consumeErr) {
    after = 0;
    await logLedger({ type: "case_open_award_without_consume", uid: user.uid, caseType, fragmentId: fragment.id, detail: String((consumeErr as any)?.code || (consumeErr as any)?.message || "consume-failed").slice(0, 120) });
  }

  await logLedger({ type: "case_open", uid: user.uid, caseType, caseName, fragmentId: fragment.id, rarity: fragment.rarity });

  // P76 — successful opening grants XP (+15 Inspire / +25 Gold / +40 Trading);
  // the grant rides the SAME idempotency key as the open (replays never award
  // twice; a failed/consumed open never awards anything).
  // P244 — the XP tail is NON-FATAL: the award + consume are already
  // committed; an XP/level-up failure (e.g. an auto-reward hiccup) must never
  // turn a successful opening into a 500 again. Failures are ledgered.
  let xpGrant: Awaited<ReturnType<typeof grantXpOnce>> | null = null;
  try {
    xpGrant = await grantXpOnce(
      db, user.uid, "case",
      `open:${idemKey || `${caseType}:${now}:${crypto.randomBytes(4).toString("hex")}`}`,
      caseXpForType(caseType), now, (e) => logLedger(e as any),
    );
  } catch (xpErr) {
    await logLedger({ type: "case_open_xp_failed", uid: user.uid, caseType, fragmentId: awardedFragment?.id, detail: String((xpErr as any)?.message || xpErr).slice(0, 160) }).catch(() => {});
  }

  // P75 — `remaining` lets the client keep its counter exact without a
  // refetch; the whole payload is replayed verbatim on an idempotent retry.
  const payload = { ok: true, caseType, caseName, fragment, remaining: after, xp: { gained: xpGrant?.gained || 0, level: xpGrant?.level || 0, levelUp: !!xpGrant?.levelUp } };
  // P155 — case opened (normal priority, idempotent by the open key)
  void pushNotif(db, user.uid, `case_${idemKey || `${caseType}:${now}`}`, {
    category: "rewards",
    priority: "normal",
    title: `Case opened — ${fragment.name}`,
    body: `${caseName} dropped a ${fragment.rarity} fragment (+${xpGrant?.gained || 0} XP).`,
    url: "/inventory",
    at: now,
  });
  if (idemKey) await db.ref(`caseOpenResults/${user.uid}/${idemKey}`).set({ ok: true, payload });
  res.status(200).json(payload);
});
