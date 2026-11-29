/**
 * POST /api/wallet?action=withdraw
 * Body: { amount: number, method: "crypto"|"telegram"|"other", details: string }
  * Atomically reserves USD from the user's balance and stores a pending
  * withdrawal request. The owner processes it manually and marks it paid or
  * rejected (rejected = funds refunded) via /api/admin?action=withdrawals.
 */
import { handle, requireUser, assertPost, rtdb, HttpError, logLedger, decrementAmount } from "../lib/firebase";

const MIN_WITHDRAW = 5; // USD

const METHODS: Record<string, string> = {
  crypto: "Crypto (USDT TRC20)",
  telegram: "Telegram gift / stars",
  other: "Other (agree with owner)",
};

export default handle(async (req, res) => {
  assertPost(req);
  const user = await requireUser(req);
  const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};

  const amount = Math.floor(Number(body.amount) || 0);
  const method = String(body.method || "");
  const details = String(body.details || "").trim().slice(0, 200);
  if (!METHODS[method]) {
    throw new HttpError(400, "INVALID_METHOD", "Choose a withdrawal method");
  }
  if (amount < MIN_WITHDRAW) {
    throw new HttpError(400, "AMOUNT_TOO_SMALL", `Minimum withdrawal is $${MIN_WITHDRAW} (USD)`);
  }
  if (!details) {
    throw new HttpError(400, "MISSING_DETAILS", "Provide payout details (address / contact)");
  }

  // Atomically reserve the REQUESTED amount (Phase 26 §S1 — the old by-1
  // reserve let a 5-coin balance request 100k INSP and get it minted back by
  // the reject-refund; see decrementAmount). Insufficient balance = no-op + throw.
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

function safeParse(raw: string): any {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}
