/**
 * POST /api/fragments/combine
 * Body: { set?: "inspire" | "gold" }  (default: inspire)
 * Burns one fragment of each of the 9 types of the chosen set (verified
 * atomically in a single transaction over the user's inventory) and creates
 * a prop-account claim: 5k$ set → $5,000 account, gold set → $10,000 account.
 */
import crypto from "crypto";
import { handle, requireUser, assertPost, rtdb, HttpError, logLedger } from "../lib/firebase";
import { CASES, type CaseType } from "../lib/fragments";
import { grantXpOnce } from "../lib/xp-server";
import { propXpForSize } from "../../../shared/xp";

/** P244 — resume one stale pending assembly intent (fragments burned but the
 * account/claim may be missing). Idempotent: the finished intent is stamped
 * so a sweep never runs twice over the same intent. */
async function recoverStaleIntents(db: any, uid: string, caseDefFor: (set: CaseType) => any, fragmentIdsFor: (set: CaseType) => any[]): Promise<void> {
  const intents = (await db.ref(`combineIntents/${uid}`).get()).val() || {};
  for (const [key, stale] of Object.entries<any>(intents)) {
    if (!stale?.pending || Date.now() - (stale.startedAt || 0) < 120_000) continue;
    const set: CaseType = stale.set === "gold" ? "gold" : stale.set === "trading" ? "trading" : "inspire";
    const def = caseDefFor(set);
    let accountId: string | null = stale.accountId || null;
    if (!accountId) {
      const { createAccount } = await import("../trading/store");
      const acc = await createAccount(uid, `${def.name} 2-Step`, def.accountSize, {
        rules: { profitTargetPct: 10, maxDrawdownPct: 6, dailyLossLimitPct: 3, minTradingDays: null, maxLotsTotal: null, maxLotsPerOrder: null, maxOpenPositions: null, maxTradingDays: null } as any,
        challengeName: `${def.name} 2-Step (fragment assembly)`,
        burnAfterPayout: true,
      });
      accountId = acc.id;
    }
    const claimRef = db.ref(`claims/${uid}`).push();
    const claim = {
      id: claimRef.key, createdAt: stale.createdAt || Date.now(), reference: stale.reference, status: "granted",
      set, accountSize: def.accountSize, accountId,
      rules: { profitTargetPct: 10, maxDrawdownPct: 6, dailyLossLimitPct: 3, profitSplitPct: 80 },
      burnAfterPayout: true, recovered: true,
      fragments: Object.fromEntries(fragmentIdsFor(set).map((f: any) => [f.id, true])),
    };
    await claimRef.set(claim);
    await db.ref(`combineIntents/${uid}/${key}`).set({ pending: false, ok: true, finishedAt: Date.now(), claimId: claimRef.key });
    await logLedger({ type: "combine_recovered", uid, reference: stale.reference, set, accountId, intentKey: key });
  }
}

function makeReference(prefix: string): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) code += alphabet[crypto.randomInt(alphabet.length)];
  return `${prefix}-${code}`;
}

export default handle(async (req, res) => {
  assertPost(req);
  const user = await requireUser(req);
  const db = rtdb();
  const now = Date.now();

  const body = (req.body && typeof req.body === "object") ? req.body : {};
  // Phase 32: "trading" joins gold/inspire — the $25,000 account puzzle.
  const set: CaseType = body.set === "gold" ? "gold" : body.set === "trading" ? "trading" : "inspire";
  const caseDef = CASES[set];
  const fragmentList = caseDef.fragments;

  // P244 — resume ANY of this user's stale assemblies first (the retry may
  // arrive with a NEW key after a lost response: the sweep finds it by uid).
  await recoverStaleIntents(db, user.uid, (st) => CASES[st], (st) => CASES[st].fragments).catch((e) => logLedger({ type: "combine_sweep_failed", uid: user.uid, error: String(e?.message || e).slice(0, 120) }));

  // P244 — client-generated idempotency key (same pattern as cases/open):
  // a response lost after the burn must never cost the user a second
  // 9-fragment assembly on retry.
  const idemKey = typeof body.key === "string" && /^[a-zA-Z0-9-]{8,64}$/.test(body.key) ? body.key : null;
  if (idemKey) {
    const prior = (await db.ref(`combineResults/${user.uid}/${idemKey}`).get()).val() as any;
    if (prior && prior?.ok) return res.status(200).json(prior.payload);
    if (prior && prior.pending && Date.now() - (prior.startedAt || 0) < 120_000) {
      throw new HttpError(409, "COMBINE_IN_PROGRESS", "An assembly is already in progress — try again in a moment");
    }
  }

  // Single atomic transaction over the whole inventory: verify all 9 types of
  // the set are present, then burn one of each. The update fn NEVER returns
  // undefined (firebase-admin 12 aborts those instantly on a cold cache — see
  // decrementCounter in lib/firebase.ts). Insufficient inventory = no-op, and
  // success is detected by comparing the post-transaction snapshot.
  const reference = makeReference(set === "gold" ? "GLD" : set === "trading" ? "TRD" : "INSP");
  const intentRef = idemKey ? db.ref(`combineIntents/${user.uid}/${idemKey}`) : null;

  const invRef = db.ref(`inventory/${user.uid}`);
  const beforeSnap = (await invRef.get()).val() || {};
  if (intentRef) await intentRef.set({ pending: true, startedAt: now, createdAt: now, stage: "start", reference, set, accountSize: caseDef.accountSize });
  const burn = (inv: any) => {
    const next = JSON.parse(JSON.stringify(inv));
    for (const fragment of fragmentList) {
      next[fragment.id] = {
        ...(next[fragment.id] || {}),
        count: ((next[fragment.id] || {}).count || 0) - 1,
        updatedAt: now,
      };
    }
    return next;
  };
  const hasAll = (inv: any) => fragmentList.every((f) => ((inv || {})[f.id] || {}).count >= 1);
  const tx = await invRef.transaction((current: any) => {
    const inv = current || {};
    return hasAll(inv) ? burn(inv) : inv; // no-op when incomplete
  });
  const after = tx?.snapshot?.val?.() || {};
  if (!tx?.committed || JSON.stringify(after) === JSON.stringify(beforeSnap)) {
    throw new HttpError(400, "MISSING_FRAGMENTS", "You need at least one fragment of every type (9 total)");
  }

  if (intentRef) await intentRef.update({ stage: "burned" });

  // P81 §4 — the assembled account is granted IMMEDIATELY (no review queue
  // any more): a 2-Step challenge with the STANDARD ruleset — 10% profit
  // target, 6% max drawdown, 3% max daily loss, 80% profit split — and the
  // Burn option ON (the account terminates after its payout).
  const { createAccount } = await import("../trading/store");
  const account = await createAccount(user.uid, `${caseDef.name} 2-Step`, caseDef.accountSize, {
    rules: {
      profitTargetPct: 10,
      maxDrawdownPct: 6,
      dailyLossLimitPct: 3,
      minTradingDays: null,
      maxLotsTotal: null,
      maxLotsPerOrder: null,
      maxOpenPositions: null,
      maxTradingDays: null,
    } as any,
    challengeName: `${caseDef.name} 2-Step (fragment assembly)`,
    burnAfterPayout: true,
  });

  const claimRef = db.ref(`claims/${user.uid}`).push();
  const claim = {
    id: claimRef.key,
    createdAt: now,
    reference,
    status: "granted",
    set,
    accountSize: caseDef.accountSize,
    accountId: account.id,
    rules: { profitTargetPct: 10, maxDrawdownPct: 6, dailyLossLimitPct: 3, profitSplitPct: 80 },
    burnAfterPayout: true,
    fragments: Object.fromEntries(fragmentList.map((f) => [f.id, true])),
  };
  await claimRef.set(claim);
  if (intentRef) await intentRef.set({ pending: false, ok: true, finishedAt: now, claimId: claimRef.key, accountId: account.id });
  if (idemKey) await db.ref(`combineResults/${user.uid}/${idemKey}`).set({ ok: true, payload: { ok: true, claim } });

  await logLedger({ type: "combine", uid: user.uid, claimId: claimRef.key, reference, set, accountId: account.id });

  // P76 — assembling a prop account from 9 fragments awards the SAME XP as a
  // direct purchase of that size (once, audited; unlisted sizes grant 0).
  // P162 — deliberately NOT multiplied: the fragment redemption is an in-app
  // economy payout, not a purchase; purchases alone carry the 1.2× multiplier.
  const fragXp = propXpForSize(claim.accountSize);
  if (fragXp > 0) {
    await grantXpOnce(db, user.uid, "fragment_assembly", claimRef.key as string, fragXp, now, (e) => logLedger(e as any)).catch(() => {});
  } else {
    await logLedger({ type: "prop_xp_unlisted", uid: user.uid, claimId: claimRef.key, size: claim.accountSize }).catch(() => {});
  }

  res.status(200).json({ ok: true, claim });
});
