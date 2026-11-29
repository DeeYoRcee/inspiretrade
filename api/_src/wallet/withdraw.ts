/**
 * POST /api/wallet?action=withdraw
 * Body: { amount: number, method?: "crypto", details: string }
 *
 * P80 — INSTANT self-service withdrawal. There is no approval step any
 * more: the USD is deducted from the balance ATOMICALLY the moment the
 * request lands, and the payout is created with status "processing" —
 * straight into the operator's payout queue (admin panel → withdrawals).
 * The owner marks it paid or failed from there; a FAILED payout refunds
 * the funds exactly once (the status guard rejects double refunds).
 *
 * 402pay limitation (verified against the official docs, 2026-11-29):
 * the provider is non-custodial and exposes NO payout/transfer API —
 * money can only come IN. So the outbound leg is the operator queue,
 * not an invented endpoint.
 */
import { handle, requireUser, assertPost, rtdb, HttpError, logLedger, decrementAmount } from "../lib/firebase";

const MIN_WITHDRAW = 5; // USD

/** crypto-only payouts since P80 (the Telegram-gifts / "other" rails are gone) */
const METHODS: Record<string, string> = {
  crypto: "Crypto (USDT TRC20)",
};

export default handle(async (req, res) => {
  assertPost(req);
  const user = await requireUser(req);
  const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};

  const amount = Math.floor(Number(body.amount) || 0);
  // the UI sends "crypto" explicitly; a missing/legacy value defaults to it
  const method = String(body.method || "crypto");
  const details = String(body.details || "").trim().slice(0, 200);
  if (!METHODS[method]) {
    throw new HttpError(400, "INVALID_METHOD", "Withdrawals are paid out in crypto (USDT TRC20)");
  }
  if (amount < MIN_WITHDRAW) {
    throw new HttpError(400, "AMOUNT_TOO_SMALL", `Minimum withdrawal is $${MIN_WITHDRAW} (USD)`);
  }
  if (!details) {
    throw new HttpError(400, "MISSING_DETAILS", "Provide your USDT (TRC20) wallet address");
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
    status: "processing",
    at: Date.now(),
  };
  await requestRef.set(request);
  await logLedger({ type: "withdraw_request", uid: user.uid, amount, method, instant: true });

  res.status(200).json({ ok: true, request });
});

export { MIN_WITHDRAW };

function safeParse(raw: string): any {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}
