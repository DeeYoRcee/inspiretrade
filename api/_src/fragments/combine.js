/**
 * POST /api/fragments/combine
 * Body: { set?: "inspire" | "gold" }  (default: inspire)
 * Burns one fragment of each of the 9 types of the chosen set (verified
 * atomically in a single transaction over the user's inventory) and creates
 * a prop-account claim: 5k$ set → $5,000 account, gold set → $10,000 account.
 */
import crypto from "crypto";
import { handle, requireUser, assertPost, rtdb, HttpError, logLedger } from "../lib/firebase";
import { CASES } from "../lib/fragments";
import { grantXpOnce } from "../lib/xp-server";
import { propXpForSize } from "../../../shared/xp";
function makeReference(prefix) {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = "";
    for (let i = 0; i < 6; i++)
        code += alphabet[crypto.randomInt(alphabet.length)];
    return `${prefix}-${code}`;
}
export default handle(async (req, res) => {
    assertPost(req);
    const user = await requireUser(req);
    const db = rtdb();
    const now = Date.now();
    const body = (req.body && typeof req.body === "object") ? req.body : {};
    // Phase 32: "trading" joins gold/inspire — the $25,000 account puzzle.
    const set = body.set === "gold" ? "gold" : body.set === "trading" ? "trading" : "inspire";
    const caseDef = CASES[set];
    const fragmentList = caseDef.fragments;
    // Single atomic transaction over the whole inventory: verify all 9 types of
    // the set are present, then burn one of each. The update fn NEVER returns
    // undefined (firebase-admin 12 aborts those instantly on a cold cache — see
    // decrementCounter in lib/firebase.ts). Insufficient inventory = no-op, and
    // success is detected by comparing the post-transaction snapshot.
    const invRef = db.ref(`inventory/${user.uid}`);
    const beforeSnap = (await invRef.get()).val() || {};
    const burn = (inv) => {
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
    const hasAll = (inv) => fragmentList.every((f) => ((inv || {})[f.id] || {}).count >= 1);
    const tx = await invRef.transaction((current) => {
        const inv = current || {};
        return hasAll(inv) ? burn(inv) : inv; // no-op when incomplete
    });
    const after = tx?.snapshot?.val?.() || {};
    if (!tx?.committed || JSON.stringify(after) === JSON.stringify(beforeSnap)) {
        throw new HttpError(400, "MISSING_FRAGMENTS", "You need at least one fragment of every type (9 total)");
    }
    const reference = makeReference(set === "gold" ? "GLD" : set === "trading" ? "TRD" : "INSP");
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
        },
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
    await logLedger({ type: "combine", uid: user.uid, claimId: claimRef.key, reference, set, accountId: account.id });
    // P76 — assembling a prop account from 9 fragments awards the SAME XP as a
    // direct purchase of that size (once, audited; unlisted sizes grant 0).
    // P162 — deliberately NOT multiplied: the fragment redemption is an in-app
    // economy payout, not a purchase; purchases alone carry the 1.2× multiplier.
    const fragXp = propXpForSize(claim.accountSize);
    if (fragXp > 0) {
        await grantXpOnce(db, user.uid, "fragment_assembly", claimRef.key, fragXp, now, (e) => logLedger(e)).catch(() => { });
    }
    else {
        await logLedger({ type: "prop_xp_unlisted", uid: user.uid, claimId: claimRef.key, size: claim.accountSize }).catch(() => { });
    }
    res.status(200).json({ ok: true, claim });
});
