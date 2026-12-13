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
import { CASES, BLACK_DROP_PERCENT, expandCasePool } from "../lib/fragments";
export function rollFragment(list, totalWeight) {
    let roll = crypto.randomInt(totalWeight * 100) / 100; // 0 .. total-0.01
    for (const fragment of list) {
        roll -= fragment.dropPercent;
        if (roll < 0)
            return fragment;
    }
    return list[0];
}
const CASE_ID_RE = /^[a-z0-9][a-z0-9-]{2,23}$/;
/** P77 — black-drop claim reference, mirrors combine's INSP/GLD/TRD + suffix. */
function makeBlackReference(set) {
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
        const prior = (await db.ref(`caseOpenResults/${user.uid}/${idemKey}`).get()).val();
        if (prior && prior?.ok)
            return res.status(200).json(prior);
    }
    // Case definition: built-in (Inspire / Gold) or a custom one from economyConfig.
    let fragments;
    let counterRef;
    let caseName;
    let noCasesError;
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
        noCasesError = new HttpError(400, caseType === "gold" ? "NO_GOLD_CASES" : caseType === "trading" ? "NO_TRADING_CASES" : "NO_CASES", caseType === "gold" ? "No Gold Cases left to open (already opened or not owned yet)"
            : caseType === "trading" ? "No Trading Cases left to open (already opened or not owned yet)"
                : "No cases left to open (already opened or not owned yet)");
    }
    else {
        // custom case — validate the id shape and that the definition still exists
        if (!CASE_ID_RE.test(caseType))
            throw new HttpError(400, "BAD_CASE", "Unknown case");
        const def = (await db.ref(`economyConfig/cases/${caseType}`).get()).val();
        if (!def || !Array.isArray(def.fragments) || def.fragments.length === 0) {
            throw new HttpError(404, "CASE_NOT_FOUND", "This case no longer exists");
        }
        // Build the roll pool from the custom weights — fragment metadata (name,
        // icon, rarity) comes from the canonical definitions. Weights are raw and
        // normalized by the roll total, so they don't need to sum to 100.
        // P75: each row also carries a copy count (qty, default 1) — the pool is
        // the EXPANDED list, so "25k$ 9" with qty 9 occupies its exact share.
        fragments = expandCasePool(def.fragments);
        if (fragments.length === 0) {
            throw new HttpError(409, "CASE_EMPTY", "This case has no valid fragments left");
        }
        caseName = String(def.name || caseType);
        counterRef = db.ref(`economy/${user.uid}/customCases/${caseType}`);
        noCasesError = new HttpError(400, "NO_CASES", "No cases of this type left to open");
    }
    // Atomically consume one case of the requested type (see decrementCounter
    // for why the transaction update fn must never return undefined).
    const after = await decrementCounter(counterRef, noCasesError);
    // P77 — the BLACK special drop: 0.00000001% odds on every built-in case.
    // A hit never touches the fragment pool: the case is consumed and a
    // pending PROP ACCOUNT claim (the same claims/{uid} path the combine flow
    // uses) is deposited instantly. The client renders it as the black card.
    const blackDef = caseType === "inspire" || caseType === "gold" || caseType === "trading"
        ? CASES[caseType].blackDrop
        : null;
    if (blackDef && Math.random() < BLACK_DROP_PERCENT / 100) {
        const reference = makeBlackReference(caseType);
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
        await logLedger({ type: "case_open_black", uid: user.uid, caseType, caseName, claimId: claimRef.key, accountSize: blackDef.accountSize });
        // P76 — a black drop is a successful opening: it grants the case XP too
        // (idempotent via the same key as the open itself)
        await grantXpOnce(db, user.uid, "case", `open:${idemKey || `blk${claimRef.key}`}`, caseXpForType(caseType), now, (e) => logLedger(e));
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
        if (idemKey)
            await db.ref(`caseOpenResults/${user.uid}/${idemKey}`).set(blackPayload);
        return res.status(200).json(blackPayload);
    }
    const totalWeight = fragments.reduce((s, f) => s + f.dropPercent, 0);
    const fragment = rollFragment(fragments, totalWeight);
    await db
        .ref(`inventory/${user.uid}/${fragment.id}/count`)
        .transaction((current) => (current || 0) + 1);
    await db.ref(`inventory/${user.uid}/${fragment.id}/updatedAt`).set(now);
    await logLedger({ type: "case_open", uid: user.uid, caseType, caseName, fragmentId: fragment.id, rarity: fragment.rarity });
    // P76 — successful opening grants XP (+15 Inspire / +25 Gold / +40 Trading);
    // the grant rides the SAME idempotency key as the open (replays never award
    // twice; a failed/consumed open never awards anything).
    const xpGrant = await grantXpOnce(db, user.uid, "case", `open:${idemKey || `${caseType}:${now}:${crypto.randomBytes(4).toString("hex")}`}`, caseXpForType(caseType), now, (e) => logLedger(e));
    // P75 — `remaining` lets the client keep its counter exact without a
    // refetch; the whole payload is replayed verbatim on an idempotent retry.
    const payload = { ok: true, caseType, caseName, fragment, remaining: after, xp: { gained: xpGrant.gained, level: xpGrant.level, levelUp: xpGrant.levelUp } };
    // P155 — case opened (normal priority, idempotent by the open key)
    void pushNotif(db, user.uid, `case_${idemKey || `${caseType}:${now}`}`, {
        category: "rewards",
        priority: "normal",
        title: `Case opened — ${fragment.name}`,
        body: `${caseName} dropped a ${fragment.rarity} fragment (+${xpGrant.gained || 0} XP).`,
        url: "/inventory",
        at: now,
    });
    if (idemKey)
        await db.ref(`caseOpenResults/${user.uid}/${idemKey}`).set(payload);
    res.status(200).json(payload);
});
