#!/usr/bin/env python3
"""P139-2 — withdrawal approve/reject brought to the deposit-flow standard:
optional payout reference (paid) + REQUIRED rejection reason (stored on the
row), user notifications + support-thread messages through BOTH existing
channels, richer ledger. AdminPage: reject opens the same reason dialog the
deposit flow uses. No changes to the atomic claim, the deduct-at-request
model or the exactly-once refund.
Usage: python3 p139_impl.py <base-dir>"""
import sys, io
BASE = sys.argv[1].rstrip("/") + "/"
def rd(p): return io.open(BASE + p, encoding="utf-8").read()
def wr(p, s): io.open(BASE + p, "w", encoding="utf-8").write(s); print(f"OK  {BASE}{p}")
def rep(s, old, new, what):
    assert s.count(old) == 1, f"{what}: count={s.count(old)}"
    return s.replace(old, new)

# ---------- withdrawals.ts ----------
p = "api/_src/admin/withdrawals.ts"; s = rd(p)
s = rep(s, """ * POST — act on one request: { uid, id, action: "paid" | "rejected" }.
 *        "rejected" refunds the coins back to the user's balance.
 */""",
""" * POST — act on one request: { uid, id, action: "paid" | "rejected",
 *        reason?, ref? }. "rejected" refunds the reserved amount back to the
 *        user's balance EXACTLY ONCE (deduct-at-request model — see
 *        api/_src/wallet/withdraw.ts) and REQUIRES a reason. Both actions
 *        store owner id + timestamp, notify the user through the existing
 *        channels (notification center + the supportInbox thread) and record
 *        an optional payout reference on approval (P139).
 */""", "header")

s = rep(s, """  if (!targetUid || !id || !["paid", "rejected"].includes(action)) {
    throw new HttpError(400, "INVALID_REQUEST", "Provide uid, id and action (paid|rejected)");
  }
""",
"""  if (!targetUid || !id || !["paid", "rejected"].includes(action)) {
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
""", "reason")

s = rep(s, """    if (!cur || !["pending", "processing"].includes(cur.status)) return undefined; // gone / already processed
    return { ...cur, status: action, processedAt: Date.now(), processedBy: admin.email || admin.uid };
  });""",
"""    if (!cur || !["pending", "processing"].includes(cur.status)) return undefined; // gone / already processed
    return {
      ...cur,
      status: action,
      reason: action === "rejected" ? reason : null,
      payoutRef: action === "paid" && payoutRef ? payoutRef : null,
      processedAt: Date.now(),
      processedBy: admin.email || admin.uid,
    };
  });""", "claim")

s = rep(s, """  await logLedger({
    type: action === "paid" ? "withdraw_paid" : "withdraw_rejected",
    target: targetUid,
    amount: current.amount,
    by: admin.email || admin.uid,
  });""",
"""  // P139 — notify through BOTH existing channels (the deposit flow already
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
  });""", "notify+ledger")
wr(p, s)

# ---------- AdminPage.tsx ----------
p = "client/src/pages/AdminPage.tsx"; s = rd(p)
s = rep(s, """    mutationFn: async ({ uid, id, action }: { uid: string; id: string; action: string }) =>
      authedFetch("/api/admin?action=withdrawals", { uid, id, action }),""",
"""    mutationFn: async ({ uid, id, action, reason }: { uid: string; id: string; action: string; reason?: string }) =>
      authedFetch("/api/admin?action=withdrawals", { uid, id, action, reason }),""", "actMutation fn")

s = rep(s, """  const [rejectRow, setRejectRow] = useState<{ uid: string; id: string; reference: string } | null>(null);
  const [rejectReason, setRejectReason] = useState("");""",
"""  const [rejectRow, setRejectRow] = useState<{ uid: string; id: string; reference: string } | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  // P139 — withdrawal rejects state their reason too (same dialog as deposits)
  const [wdRejectRow, setWdRejectRow] = useState<{ uid: string; id: string; amount: number } | null>(null);
  const [wdRejectReason, setWdRejectReason] = useState("");""", "wd state")

s = rep(s, """                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 gap-1 rounded-full border-red-500/40 text-red-400 hover:bg-red-500/10"
                          disabled={actMutation.isPending}
                          onClick={() => actMutation.mutate({ uid: w.uid, id: w.id, action: "rejected" })}
                        >""",
"""                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 gap-1 rounded-full border-red-500/40 text-red-400 hover:bg-red-500/10"
                          disabled={actMutation.isPending}
                          onClick={() => { setWdRejectRow({ uid: w.uid, id: w.id, amount: w.amount }); setWdRejectReason(""); }}
                        >""", "wd reject button")

s = rep(s, """        {/* P134 — the submitted receipt inspector (admins only, private store) */}""",
"""        {/* P139 — withdrawal reject-reason dialog (same honesty rule as deposits) */}
        <Dialog open={!!wdRejectRow} onOpenChange={(v) => { if (!v) setWdRejectRow(null); }}>
          <DialogContent className="max-w-md rounded-2xl border-border/60 bg-card/95">
            <DialogHeader>
              <DialogTitle>{t("p2pRejectTitle")}{wdRejectRow?.amount ? ` — $${wdRejectRow.amount}` : ""}</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <Textarea
                value={wdRejectReason}
                onChange={(e) => setWdRejectReason(e.target.value.slice(0, 300))}
                rows={3}
                placeholder={t("p2pRejectPlaceholder")}
                className="rounded-xl"
              />
              <div className="flex justify-end gap-2">
                <Button variant="outline" size="sm" className="rounded-full" onClick={() => setWdRejectRow(null)}>{t("cancel")}</Button>
                <Button
                  size="sm"
                  className="rounded-full border-red-500/40 bg-red-500/10 text-red-400 hover:bg-red-500/20"
                  disabled={wdRejectReason.trim().length < 3 || actMutation.isPending}
                  onClick={() => wdRejectRow && actMutation.mutate({ uid: wdRejectRow.uid, id: wdRejectRow.id, action: "rejected", reason: wdRejectReason.trim() })}
                >
                  <XCircle className="mr-1 h-3.5 w-3.5" />{t("reject")}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {/* P134 — the submitted receipt inspector (admins only, private store) */}""", "wd dialog")
wr(p, s)
print("P139 APPLIED TO", BASE)
