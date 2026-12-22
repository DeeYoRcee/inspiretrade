/**
 * POST /api/wallet?action=deposit
 * Body: { amount, method: "crypto"|"other"|"p2p", details, plan?, receiptId?, note? }
 *
 * In-app deposit request — replaces the old "contact the owner on Telegram"
 * flow. The user creates a request (amount + txid/contact details), it lands
 * in `depositRequests/{uid}/{id}` as status "pending", and the owner approves
 * or rejects it via /api/admin?action=deposits. Approval credits the coins
 * atomically (no serverless function added — same wallet dispatcher).
 *
 * RTDB: depositRequests/{uid}/{id} = { id, uid, username?, amount, method,
 * methodLabel, details, plan?, receiptId?, note?, reference?, status, at,
 * processedAt?, processedBy?, transactionRef?, reason? }
 *
 * P134 — the "p2p" method (P2P Credit Card Transfer): the user transfers to
 * the owner-configured Visa/Uzcard card, uploads a receipt image (stored
 * PRIVATELY by p2p-upload) and submits. The request is created as PENDING
 * and the wallet is NEVER credited here — only the owner's approval via
 * /api/admin?action=deposits credits it, exactly once (atomic claim).
 * Submitting also opens/posts into the EXISTING support thread
 * (supportInbox/{uid}) so user and owner can chat about the request.
 */
import { handle, requireUser, rtdb, HttpError, logLedger } from "../lib/firebase";
import { P2P_METHOD_LABEL, P2P_RECEIPT_MAX_BYTES } from "./p2p";
export const METHODS = {
    crypto: "Crypto (USDT / USD)",
    other: "Other (card / manual)",
    p2p: P2P_METHOD_LABEL,
};
export const P2P_PLANS = {
    visa: "Visa (International)",
    uzcard: "Uzcard (Uzbekistan)",
};
export const MIN_DEPOSIT = 10;
export const MAX_DEPOSIT = 100000;
/** human-readable unique request reference (shown in chat + owner panel) */
function makeP2pReference() {
    const hex = (n) => Math.floor(Math.random() * 0xffff).toString(16).padStart(4, "0").slice(0, n);
    return `P2P-${hex(4)}${hex(4)}`.toUpperCase();
}
function safeParse(raw) {
    try {
        return JSON.parse(raw);
    }
    catch {
        return {};
    }
}
export default handle(async (req, res) => {
    const user = await requireUser(req);
    if (req.method !== "POST")
        throw new HttpError(405, "METHOD_NOT_ALLOWED", "POST only");
    const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
    const amount = Math.floor(Number(body.amount) || 0);
    const method = String(body.method || "");
    const details = String(body.details || "").trim().slice(0, 300);
    const plan = String(body.plan || "").trim();
    const receiptId = String(body.receiptId || "").trim();
    const note = String(body.note || "").trim().slice(0, 300);
    if (!METHODS[method])
        throw new HttpError(400, "INVALID_METHOD", "Choose a deposit method");
    if (amount < MIN_DEPOSIT)
        throw new HttpError(400, "AMOUNT_TOO_SMALL", `Minimum deposit is $${MIN_DEPOSIT} (USD)`);
    if (amount > MAX_DEPOSIT)
        throw new HttpError(400, "AMOUNT_TOO_LARGE", `Maximum deposit is $${MAX_DEPOSIT} (USD)`);
    let username = "";
    const request = {
        id: "",
        uid: user.uid,
        amount,
        method,
        methodLabel: METHODS[method],
        details,
        status: "pending",
        at: Date.now(),
    };
    if (method === "p2p") {
        if (!P2P_PLANS[plan])
            throw new HttpError(400, "INVALID_PLAN", "Choose Visa (International) or Uzcard (Uzbekistan)");
        if (!/^[a-f0-9]{8,64}$/.test(receiptId))
            throw new HttpError(400, "RECEIPT_REQUIRED", "Upload your payment receipt screenshot first");
        // the receipt must exist AND belong to this user (p2p-upload stamps uid)
        const receipt = (await rtdb().ref(`depositReceipts/${receiptId}`).get()).val();
        if (!receipt?.dataUrl)
            throw new HttpError(400, "RECEIPT_NOT_FOUND", "Receipt not found — upload it again");
        if (receipt.uid !== user.uid)
            throw new HttpError(403, "RECEIPT_OWNER", "Receipt does not belong to this account");
        if (Number(receipt.bytes) > P2P_RECEIPT_MAX_BYTES)
            throw new HttpError(413, "RECEIPT_TOO_LARGE", "Receipt image too large");
        // the site name travels with the request so the owner panel can search it
        const prof = (await rtdb().ref(`users/${user.uid}/profile`).get()).val();
        username = String(prof?.username || prof?.usernameKey || prof?.displayName || user.email?.split("@")[0] || "trader").slice(0, 60);
        request.username = username;
        request.plan = plan;
        request.details = P2P_PLANS[plan];
        request.receiptId = receiptId;
        request.note = note;
        request.reference = makeP2pReference();
    }
    else if (details.length < 4) {
        throw new HttpError(400, "MISSING_DETAILS", "Provide payment details (txid / contact)");
    }
    // Do NOT touch the balance here — coins are credited only on admin approval.
    const requestRef = rtdb().ref(`depositRequests/${user.uid}`).push();
    request.id = requestRef.key;
    await requestRef.set(request);
    await logLedger({ type: "deposit_request", uid: user.uid, amount, method, reference: request.reference || null });
    // P134 — the request lives in the EXISTING support thread: the user and the
    // owner chat about it there; status updates are posted to the same thread.
    if (method === "p2p") {
        await rtdb().ref(`supportInbox/${user.uid}`).push({
            uid: user.uid,
            name: "InspireTrade Support",
            from: "support",
            requestId: request.id,
            receiptId,
            text: `Payment request ${request.reference} received — $${amount} via ${P2P_PLANS[plan]}. Status: PENDING. We will verify your receipt and reply here shortly.`,
            at: Date.now(),
        });
    }
    res.status(200).json({ ok: true, request });
});
