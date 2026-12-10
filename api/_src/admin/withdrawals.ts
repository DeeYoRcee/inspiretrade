/**
 * /api/admin?action=withdrawals   (owner only)
 * GET  — list every withdrawal request (newest first, max 100).
 * POST — act on one request: { uid, id, action: "paid" | "rejected",
 *        reason?, ref? }. "rejected" refunds the reserved amount back to the
 *        user's balance EXACTLY ONCE (deduct-at-request model — see
 *        api/_src/wallet/withdraw.ts) and REQUIRES a reason. Both actions
 *        store owner id + timestamp, notify the user through the existing
 *        channels (notification center + the supportInbox thread) and record
 *        an optional payout reference on approval (P139).
 */
import { handle, requireAdmin, rtdb, HttpError, logLedger } from "../lib/firebase";
import { applyPayoutToStats } from "../lib/payout-stats-core";

export default handle(async (req, res) => {
  const admin = await requireAdmin(req);
  const db = rtdb();

  if (req.method === "GET") {
    const snap = await db.ref("withdrawals").once("value");
    const all = (snap.val() || {}) as Record<string, Record<string, any>>;
    const list: any[] = [];
    for (const [uid, requests] of Object.entries(all)) {
      for (const [id, request] of Object.entries(requests || {})) {
        list.push({ ...request, uid, id });
      }
    }
    list.sort((a, b) => (b.at || 0) - (a.at || 0));
    return res.status(200).json({ ok: true, withdrawals: list.slice(0, 100) });
  }

  const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
  const targetUid = String(body.uid || "");
  const id = String(body.id || "");
  const action = String(body.action || "");
  if (!targetUid || !id || !["paid", "rejected"].includes(action)) {
    throw new HttpError(400, "INVALID_REQUEST", "Provide uid, id and action (paid|rejected)");
  }
  const reason = String(body.reason || "").trim().slice(0, 300);
  const payoutRef = String(body.ref || "").trim().slice(0, 120);
  // P139 — a rejection is HONEST (the same rule the deposit flow already
  // enforces): the owner states the reason and it reaches the user via the
  // request row, the notification and the support thread.
  if (action === "rejected" && reason.length < 3) {
    throw new HttpError(400, "REASON_REQUIRED", "A rejection reason is required");
  }

  // P140 — stage logs (no PII — uid prefix and request id only).
  console.log("[admin.withdrawals] stage=received", JSON.stringify({ action, id: id.slice(0, 40), uid: targetUid.slice(0, 8) }));
  const requestRef = db.ref(`withdrawals/${targetUid}/${id}`);
  // P84 §5 — atomic status claim: the pending→paid/rejected flip happens in a
  // single transaction, so two concurrent admin clicks can never BOTH refund
  // (the read-then-update race used to allow a double refund / double pay).
  // P92 fix — "processing" rows (legacy state the UI still surfaces buttons
  // for) are claimable too; the atomic claim makes the flip idempotent-safe
  const claim = await requestRef.transaction((cur: any) => {
    if (!cur || !["pending", "processing"].includes(cur.status)) return undefined; // gone / already processed
    return {
      ...cur,
      status: action,
      reason: action === "rejected" ? reason : null,
      payoutRef: action === "paid" && payoutRef ? payoutRef : null,
      processedAt: Date.now(),
      processedBy: admin.email || admin.uid,
    };
  });
  if (!claim.committed) {
    const cur = (await requestRef.once("value")).val();
    throw new HttpError(409, "ALREADY_PROCESSED", `Request is already ${cur?.status || "processed"}`);
  }
  const current = claim.snapshot.val();
  console.log("[admin.withdrawals] stage=claimed", JSON.stringify({ action, id: id.slice(0, 40), amount: Number(current.amount || 0), refund: action === "rejected" }));

  if (action === "paid") {
    // P148 — LIVE PAYOUT COUNTER: the public aggregate is incremented ONLY
    // here (the claim winner, AFTER the pending→paid flip committed) and is
    // exactly-once via the paidIds marker inside the same atomic node — a
    // repeated click can never reach this line (the 409 loser) and a
    // concurrent duplicate aborts inside the transaction callback itself.
    // A stats failure NEVER affects the financial operation: it is a
    // statistic, not a balance — logged and skipped.
    try {
      const statsRes = await db
        .ref("publicStats/payouts")
        .transaction((cur: any) => applyPayoutToStats(cur, id, Math.round(Number(current.amount || 0) * 100)));
      console.log("[admin.withdrawals] stage=payout-stats", JSON.stringify({ id: id.slice(0, 40), counted: !!statsRes.committed, total: statsRes.snapshot?.val()?.successfulCount }));
    } catch (statsErr: any) {
      console.log("[admin.withdrawals] stage=payout-stats-error", JSON.stringify({ id: id.slice(0, 40), message: String(statsErr?.message || statsErr).slice(0, 200) }));
    }
  }

  if (action === "rejected") {
    // Refund the reserved coins exactly once (only the claim winner gets here).
    await db
      .ref(`economy/${targetUid}`)
      .transaction((eco: any) => ({
        ...(eco || { coins: 0, cases: 0 }),
        coins: (eco?.coins || 0) + (current.amount || 0),
        updatedAt: Date.now(),
      }));
  }

  // P139 — notify through BOTH existing channels (the deposit flow already
  // does): the notification center and the user's own support thread.
  const rail = current.methodLabel || current.method || "crypto";
  await db.ref(`notifications/${targetUid}/withdraw_${id}`).set({
    category: "system",
    title: action === "paid" ? "Withdrawal approved" : "Withdrawal rejected",
    body: action === "paid"
      ? `$${current.amount} payout via ${rail} has been sent${current.payoutRef ? ` — reference: ${current.payoutRef}` : ""}.`
      : `Your $${current.amount} withdrawal request was rejected: ${current.reason}. The full amount has been returned to your balance.`,
    url: "/wallet", at: Date.now(), readAt: null,
  }).catch(() => {});
  await db.ref(`supportInbox/${targetUid}`).push({
    uid: targetUid, name: "InspireTrade Support", from: "support", requestId: id,
    text: action === "paid"
      ? `✅ Withdrawal request ${id} APPROVED — $${current.amount} via ${rail}${current.payoutRef ? `, payout reference: ${current.payoutRef}` : ""}.`
      : `❌ Withdrawal request ${id} REJECTED — reason: ${current.reason}. The full $${current.amount} has been refunded to your balance. If you believe this is a mistake, reply here.`,
    at: Date.now(),
  }).catch(() => {});

  await logLedger({
    type: action === "paid" ? "withdraw_paid" : "withdraw_rejected",
    target: targetUid,
    amount: current.amount,
    by: admin.email || admin.uid,
    payoutRef: current.payoutRef || null,
    reason: action === "rejected" ? current.reason : undefined,
  });

  console.log("[admin.withdrawals] stage=done", JSON.stringify({ action, id: id.slice(0, 40) }));
  res.status(200).json({ ok: true, status: action });
});

function safeParse(raw: string): any {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}
