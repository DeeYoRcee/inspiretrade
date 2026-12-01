/**
 * /api/admin?action=withdrawals   (owner only)
 * GET  — list every withdrawal request (newest first, max 100).
 * POST — act on one request: { uid, id, action: "paid" | "rejected" }.
 *        "rejected" refunds the coins back to the user's balance.
 */
import { handle, requireAdmin, rtdb, HttpError, logLedger } from "../lib/firebase";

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

  const requestRef = db.ref(`withdrawals/${targetUid}/${id}`);
  // P84 §5 — atomic status claim: the pending→paid/rejected flip happens in a
  // single transaction, so two concurrent admin clicks can never BOTH refund
  // (the read-then-update race used to allow a double refund / double pay).
  // P92 fix — "processing" rows (legacy state the UI still surfaces buttons
  // for) are claimable too; the atomic claim makes the flip idempotent-safe
  const claim = await requestRef.transaction((cur: any) => {
    if (!cur || !["pending", "processing"].includes(cur.status)) return undefined; // gone / already processed
    return { ...cur, status: action, processedAt: Date.now(), processedBy: admin.email || admin.uid };
  });
  if (!claim.committed) {
    const cur = (await requestRef.once("value")).val();
    throw new HttpError(409, "ALREADY_PROCESSED", `Request is already ${cur?.status || "processed"}`);
  }
  const current = claim.snapshot.val();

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

  await logLedger({
    type: action === "paid" ? "withdraw_paid" : "withdraw_rejected",
    target: targetUid,
    amount: current.amount,
    by: admin.email || admin.uid,
  });

  res.status(200).json({ ok: true, status: action });
});

function safeParse(raw: string): any {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}
