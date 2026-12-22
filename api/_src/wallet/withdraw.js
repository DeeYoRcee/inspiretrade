/**
 * POST /api/wallet?action=withdraw
 * Body: { amount: number, method: "crypto"|"crypto_bep20"|"card", details: string }
 *
 * P81 §3 — request-based payout with THREE rails (the owner's rails):
 *   · crypto       → USDT TRC20
 *   · crypto_bep20 → USDT BEP20 (BSC)
 *   · card         → Visa/Mastercard payout
 * The USD is still deducted ATOMICALLY when the request lands (Phase 26 §S1
 * reserve semantics) and the request goes in as "pending" for the owner's
 * approval; the admin panel marks it paid or failed (failed refunds once).
 * A PAID withdrawal earns the user a downloadable withdrawal certificate
 * (rendered client-side from this record — no extra server roundtrip).
 *
 * 402pay limitation (verified against the official docs, 2026-11-29):
 * the provider is non-custodial and exposes NO payout/transfer API — money
 * only comes IN. The outbound leg stays an operator action, not an invented
 * endpoint.
 */
import { handle, requireUser, assertPost, rtdb, HttpError, logLedger, decrementAmount } from "../lib/firebase.ts";
const MIN_WITHDRAW = 10; // USD (P81 §3 — raised from $5)
const METHODS = {
    crypto: "Crypto (USDT TRC20)",
    crypto_bep20: "Crypto (USDT BEP20)",
    card: "Card (Visa/Mastercard)",
};
export default handle(async (req, res) => {
    assertPost(req);
    const user = await requireUser(req);
    const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
    const amount = Math.floor(Number(body.amount) || 0);
    // the UI sends the rail explicitly; a missing/legacy value defaults to TRC20
    const method = String(body.method || "crypto");
    const details = String(body.details || "").trim().slice(0, 200);
    if (!METHODS[method]) {
        throw new HttpError(400, "INVALID_METHOD", "Choose a payout method: USDT TRC20, USDT BEP20 or Card");
    }
    if (amount < MIN_WITHDRAW) {
        throw new HttpError(400, "AMOUNT_TOO_SMALL", `Minimum withdrawal is $${MIN_WITHDRAW} (USD)`);
    }
    if (!details) {
        throw new HttpError(400, "MISSING_DETAILS", "Provide payout details (wallet address or card number)");
    }
    // Atomically deduct the REQUESTED amount (Phase 26 §S1 — the old by-1
    // reserve let a tiny balance request 100k and get it minted back by the
    // reject-refund; see decrementAmount). Insufficient balance = no-op + throw.
    const coinsRef = rtdb().ref(`economy/${user.uid}/coins`);
    await decrementAmount(coinsRef, amount, new HttpError(400, "INSUFFICIENT_BALANCE", "Not enough USD on the balance"));
    const requestRef = rtdb().ref(`withdrawals/${user.uid}`).push();
    const request = {
        id: requestRef.key,
        uid: user.uid,
        amount,
        method,
        methodLabel: METHODS[method],
        details,
        status: "pending",
        at: Date.now(),
    };
    await requestRef.set(request);
    await logLedger({ type: "withdraw_request", uid: user.uid, amount, method });
    res.status(200).json({ ok: true, request });
});
export { MIN_WITHDRAW };
function safeParse(raw) {
    try {
        return JSON.parse(raw);
    }
    catch {
        return {};
    }
}
