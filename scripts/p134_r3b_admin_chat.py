#!/usr/bin/env python3
"""P134 — PART 3B: chat surfaces + owner panel.
- GlobalChat: support-thread messages render an attached P2P receipt
  (authed p2p-receipt fetch, click-to-zoom).
- SupportInbox: the owner's thread view renders receipts too + accepts an
  initialUid deep-link from the Deposit Requests panel.
- AdminPage: the Deposits tab becomes the P134 "Deposit Requests" panel —
  filters, search (username/uid/id/reference), receipt inspector, reject
  reason, jump into the support conversation. Approve/reject semantics
  unchanged (server enforces the single atomic credit)."""
import io, re

BASE = "/home/z/my-project/"
def rd(p): return io.open(BASE + p, encoding="utf-8").read()
def wr(p, s): io.open(BASE + p, "w", encoding="utf-8").write(s); print(f"OK  {p}")
def rep(s, old, new, what):
    if old not in s:
        assert new in s, f"{what}: neither old nor new present"
        return s
    n = s.count(old)
    assert n == 1, f"{what}: expected 1, found {n}"
    return s.replace(old, new)

# ================= GlobalChat =================
p = "client/src/components/chat/GlobalChat.tsx"
s = rd(p)
s = rep(s, '''    /** Phase 60: support-thread direction — "support" = a team reply */
    from?: "user" | "support";
  }''', '''    /** Phase 60: support-thread direction — "support" = a team reply */
    from?: "user" | "support";
    /** P134 — a P2P deposit receipt attached to this support message */
    receiptId?: string;
    /** P134 — the deposit request this message refers to */
    requestId?: string;
  }''', "chat interface")
s = rep(s, '''export function GlobalChat() {''', '''/** P134 — a privately stored P2P deposit receipt, fetched through the authed
 *  p2p-receipt endpoint (owner-of-receipt only) and shown inside the support
 *  thread. Click opens the full-size image. A failed/forbidden fetch simply
 *  hides the attachment instead of erroring the chat. */
function SupportReceiptThumb({ receiptId }: { receiptId: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [big, setBig] = useState(false);
  useEffect(() => {
    let alive = true;
    authedFetch<{ ok?: boolean; dataUrl?: string }>("/api/wallet?action=p2p-receipt", { id: receiptId })
      .then((r) => { if (alive && r?.dataUrl) setSrc(r.dataUrl); })
      .catch(() => { /* leave hidden */ });
    return () => { alive = false; };
  }, [receiptId]);
  if (!src) return null;
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="Payment receipt" onClick={() => setBig(true)} className="mt-1.5 block max-h-36 w-auto max-w-full cursor-zoom-in rounded-lg border border-black/10" />
      {big && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-6" onClick={() => setBig(false)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="Payment receipt" className="max-h-[88vh] max-w-full rounded-xl" />
        </div>
      )}
    </>
  );
}

export function GlobalChat() {''', "chat receipt component")
s = rep(s, '''                    >
                      {m.text}
                    </div>
                  </div>
                </div>
              );
            })}
            {tab === "chat" && messages.length === 0 && (''', '''                    >
                      {m.text}
                      {m.receiptId && <SupportReceiptThumb receiptId={m.receiptId} />}
                    </div>
                  </div>
                </div>
              );
            })}
            {tab === "chat" && messages.length === 0 && (''', "chat bubble receipt")
wr(p, s)

# ================= SupportInbox =================
p = "client/src/components/admin/SupportInbox.tsx"
s = rd(p)
s = rep(s, 'import { useState } from "react";', 'import { useEffect, useState } from "react";', "inbox useEffect import")
s = rep(s, '''interface SupportMsg {
  id: string;
  uid?: string;
  name?: string;
  text?: string;
  at?: number;
  from?: "user" | "support";
}''', '''interface SupportMsg {
  id: string;
  uid?: string;
  name?: string;
  text?: string;
  at?: number;
  from?: "user" | "support";
  /** P134 — a P2P deposit receipt attached to this message */
  receiptId?: string;
  /** P134 — the deposit request this message refers to */
  requestId?: string;
}

/** P134 — the owner's view of a private receipt (admin endpoint only). */
function AdminReceiptThumb({ receiptId }: { receiptId: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    authedFetch<{ ok?: boolean; dataUrl?: string }>("/api/admin?action=deposit-receipt", { id: receiptId })
      .then((r) => { if (alive && r?.dataUrl) setSrc(r.dataUrl); })
      .catch(() => { /* leave hidden */ });
    return () => { alive = false; };
  }, [receiptId]);
  if (!src) return null;
  return (
    <a href={src} target="_blank" rel="noreferrer" className="mt-1.5 block">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="Payment receipt" className="max-h-32 w-auto max-w-full rounded-lg border border-border/50" />
    </a>
  );
}''', "inbox msg interface + thumb")
s = rep(s, '''export function SupportInbox() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [openUid, setOpenUid] = useState<string | null>(null);
  const [reply, setReply] = useState("");''', '''export function SupportInbox({ initialUid }: { initialUid?: string | null }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [openUid, setOpenUid] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  // P134 — the Deposit Requests panel deep-links into a user's thread
  useEffect(() => { if (initialUid) setOpenUid(initialUid); }, [initialUid]);''', "inbox initialUid")
s = rep(s, '''                      <div className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                        {mine ? "Support" : (m.name || "User")} · {m.at ? new Date(m.at).toLocaleString() : ""}
                      </div>
                      {m.text}
                    </div>''', '''                      <div className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                        {mine ? "Support" : (m.name || "User")} · {m.at ? new Date(m.at).toLocaleString() : ""}
                      </div>
                      {m.text}
                      {m.receiptId && <AdminReceiptThumb receiptId={m.receiptId} />}
                    </div>''', "inbox bubble receipt")
wr(p, s)

# ================= AdminPage — Deposit Requests panel =================
p = "client/src/pages/AdminPage.tsx"
s = rd(p)
s = rep(s, '''import {
  ShieldCheck, Coins, PackageOpen, Send, Clock, CheckCircle2, XCircle, RefreshCw, Wallet, ArrowDownToLine, Crown, UserRoundPen, Box, Trash2, Briefcase, LayoutDashboard, History, Headset, Zap, CreditCard, Activity, Check } from "lucide-react";''',
'''import {
  ShieldCheck, Coins, PackageOpen, Send, Clock, CheckCircle2, XCircle, RefreshCw, Wallet, ArrowDownToLine, Crown, UserRoundPen, Box, Trash2, Briefcase, LayoutDashboard, History, Headset, Zap, CreditCard, Activity, Check, ImageUp, Headphones } from "lucide-react";''', "admin icons")
s = rep(s, 'import { Input } from "@/components/ui/input";',
'import { Input } from "@/components/ui/input";\nimport { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";', "admin dialog import")
# controlled tabs + panel state
s = rep(s, '      <Tabs defaultValue="gift">', '      <Tabs value={adminTab} onValueChange={setAdminTab}>', "admin controlled tabs")
s = rep(s, '''  const depMutation = useMutation({
    mutationFn: async ({ uid, id, action }: { uid: string; id: string; action: string }) =>
      authedFetch("/api/admin?action=deposits", { uid, id, action }),''',
'''  // P134 — Deposit Requests panel state: filter, search, receipt inspector,
  // reject-reason dialog, and the support-thread deep link
  const [adminTab, setAdminTab] = useState("gift");
  const [supportUid, setSupportUid] = useState<string | null>(null);
  const [depFilter, setDepFilter] = useState<"all" | "pending" | "approved" | "rejected">("all");
  const [depQuery, setDepQuery] = useState("");
  const [depReceipt, setDepReceipt] = useState<{ dataUrl: string; id: string } | null>(null);
  const [rejectRow, setRejectRow] = useState<{ uid: string; id: string; reference: string } | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const openDepReceipt = async (id: string) => {
    try {
      const r = await authedFetch<{ ok?: boolean; dataUrl?: string }>("/api/admin?action=deposit-receipt", { id });
      if (r?.dataUrl) setDepReceipt({ dataUrl: r.dataUrl, id });
      else toast({ title: t("serverError"), description: "Receipt not found", variant: "destructive" });
    } catch (e: any) {
      toast({ title: t("serverError"), description: String(e?.message || ""), variant: "destructive" });
    }
  };

  const openDepChat = (uid: string) => {
    setSupportUid(uid);
    setAdminTab("support");
  };

  const depMutation = useMutation({
    mutationFn: async ({ uid, id, action, reason }: { uid: string; id: string; action: string; reason?: string }) =>
      authedFetch("/api/admin?action=deposits", { uid, id, action, reason }),''', "admin depMutation")
s = rep(s, '''    onSuccess: (_data, vars) => {
      toast({ title: vars.action === "approve" ? t("depositApproved") : t("depositRejectedToast") });
      loadDeposits();
    },
    onError: (error: any) => {
      toast({ title: t("serverError"), description: String(error?.message || ""), variant: "destructive" });
    },
  });

  // PHASE 96 — owner payout queue''',
'''    onSuccess: (_data, vars) => {
      toast({ title: vars.action === "approve" ? t("depositApproved") : t("depositRejectedToast") });
      setRejectRow(null);
      setRejectReason("");
      loadDeposits();
    },
    onError: (error: any) => {
      toast({ title: t("serverError"), description: String(error?.message || ""), variant: "destructive" });
    },
  });

  // PHASE 96 — owner payout queue''', "admin depMutation success")
# replace the deposits TabsContent block wholesale
old_block = s[s.index('        {/* Deposits */}\n        <TabsContent value="deposits">'):s.index('        {/* Withdrawals */}\n        <TabsContent value="payouts">')]
new_block = '''        {/* P134 — Deposit Requests (manual P2P / bank card transfer queue) */}
        <TabsContent value="deposits">
          <Card className="glass-panel border-border/50">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-lg">{t("depositsTitle")}</CardTitle>
                <div className="flex items-center gap-2">
                  <Input
                    value={depQuery}
                    onChange={(e) => setDepQuery(e.target.value)}
                    placeholder={t("p2pSearchPlaceholder")}
                    className="h-8 w-44 rounded-full text-xs sm:w-56"
                  />
                  <Button variant="outline" size="sm" className="gap-1.5 rounded-full" onClick={loadDeposits} disabled={loadingDeposits}>
                    <RefreshCw className={cn("h-3.5 w-3.5", loadingDeposits && "animate-spin")} />
                    {t("refresh")}
                  </Button>
                </div>
              </div>
              <div className="flex gap-1.5 pt-1">
                {(["all", "pending", "approved", "rejected"] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => setDepFilter(f)}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide transition-colors",
                      depFilter === f ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {!deposits.length && !loadingDeposits && (
                <p className="py-6 text-center text-sm text-muted-foreground">{t("noDeposits")}</p>
              )}
              {deposits
                .filter((d) => depFilter === "all" || d.status === depFilter)
                .filter((d) => {
                  const q = depQuery.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    String(d.username || "").toLowerCase().includes(q) ||
                    String(d.uid || "").toLowerCase().includes(q) ||
                    String(d.id || "").toLowerCase().includes(q) ||
                    String(d.reference || "").toLowerCase().includes(q)
                  );
                })
                .map((d) => (
                <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/50 bg-card/50 px-4 py-3">
                  <div className="min-w-0">
                    <p className="font-number text-sm font-bold text-amber-400">
                      {d.amount} USD
                      <span className="ml-2 text-[11px] font-normal text-muted-foreground">
                        {d.methodLabel}{d.plan ? ` · ${d.plan === "visa" ? "Visa" : "Uzcard"}` : ""} · {d.username ? `@${d.username}` : `uid ${d.uid.slice(0, 8)}…`}
                      </span>
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {d.reference ? `${d.reference} · ` : ""}{d.details}{d.note ? ` · note: ${d.note}` : ""}
                      {d.at ? ` · ${new Date(d.at).toLocaleString()}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className={cn("rounded-full text-[10px] font-bold uppercase", STATUS_STYLES[d.status])}>
                      {d.status}
                    </Badge>
                    {d.receiptId && (
                      <Button size="sm" variant="outline" className="h-8 gap-1 rounded-full" onClick={() => void openDepReceipt(d.receiptId)}>
                        <ImageUp className="h-3.5 w-3.5" />{t("p2pViewReceipt")}
                      </Button>
                    )}
                    <Button size="sm" variant="outline" className="h-8 gap-1 rounded-full" onClick={() => openDepChat(d.uid)}>
                      <Headphones className="h-3.5 w-3.5" />{t("p2pOpenChat")}
                    </Button>
                    {d.status === "pending" && (
                      <>
                        <Button
                          size="sm"
                          className="h-8 gap-1 rounded-full bg-emerald-600 text-white hover:bg-emerald-500"
                          disabled={depMutation.isPending}
                          onClick={() => depMutation.mutate({ uid: d.uid, id: d.id, action: "approve" })}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />{t("approveDeposit")}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 gap-1 rounded-full border-red-500/40 text-red-400 hover:bg-red-500/10"
                          disabled={depMutation.isPending}
                          onClick={() => { setRejectRow({ uid: d.uid, id: d.id, reference: d.reference || d.id }); setRejectReason(""); }}
                        >
                          <XCircle className="h-3.5 w-3.5" />{t("reject")}
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

'''
s = s.replace(old_block, new_block)
# reject-reason dialog + receipt viewer dialog right before the Withdrawals tabs content
s = rep(s, '''        {/* Withdrawals */}
        <TabsContent value="payouts">''', '''        {/* P134 — reject-reason dialog (a rejection ALWAYS states why) */}
        <Dialog open={!!rejectRow} onOpenChange={(v) => { if (!v) setRejectRow(null); }}>
          <DialogContent className="max-w-md rounded-2xl border-border/60 bg-card/95">
            <DialogHeader>
              <DialogTitle>{t("p2pRejectTitle")}{rejectRow?.reference ? ` — ${rejectRow.reference}` : ""}</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <Textarea
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value.slice(0, 300))}
                rows={3}
                placeholder={t("p2pRejectPlaceholder")}
                className="rounded-xl"
              />
              <div className="flex justify-end gap-2">
                <Button variant="outline" size="sm" className="rounded-full" onClick={() => setRejectRow(null)}>{t("cancel")}</Button>
                <Button
                  size="sm"
                  className="rounded-full border-red-500/40 bg-red-500/10 text-red-400 hover:bg-red-500/20"
                  disabled={rejectReason.trim().length < 3 || depMutation.isPending}
                  onClick={() => rejectRow && depMutation.mutate({ uid: rejectRow.uid, id: rejectRow.id, action: "reject", reason: rejectReason.trim() })}
                >
                  <XCircle className="mr-1 h-3.5 w-3.5" />{t("reject")}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {/* P134 — the submitted receipt inspector (admins only, private store) */}
        <Dialog open={!!depReceipt} onOpenChange={(v) => { if (!v) setDepReceipt(null); }}>
          <DialogContent className="max-w-xl rounded-2xl border-border/60 bg-card/95">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base"><ImageUp className="h-4 w-4 text-sky-400" />{t("p2pViewReceipt")}</DialogTitle>
            </DialogHeader>
            {depReceipt && (
              <a href={depReceipt.dataUrl} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={depReceipt.dataUrl} alt="Deposit receipt" className="max-h-[70vh] w-full rounded-xl object-contain" />
              </a>
            )}
          </DialogContent>
        </Dialog>

        {/* Withdrawals */}
        <TabsContent value="payouts">''', "admin dialogs")
s = rep(s, '''        <TabsContent value="support">
          <SupportInbox />''', '''        <TabsContent value="support">
          <SupportInbox initialUid={supportUid} />''', "admin support initialUid")
wr(p, s)

# Textarea import in AdminPage?
s = rd(p)
if 'from "@/components/ui/textarea"' not in s:
    s = rep(s, 'import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";',
'import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";\nimport { Textarea } from "@/components/ui/textarea";', "admin textarea import")
    wr(p, s)

# new admin i18n literals — add to the EN/RU/UZ/AR blocks via the language file
p = "client/src/lib/language-context.tsx"
s = rd(p)
s = rep(s, '''  p2pInstructions: "Payment instructions",''', '''  p2pInstructions: "Payment instructions",
  p2pViewReceipt: "View receipt",
  p2pOpenChat: "Open support chat",
  p2pSearchPlaceholder: "Search username / request ID",
  p2pRejectTitle: "Reject deposit request",
  p2pRejectPlaceholder: "State the reason — it is sent to the user (e.g. the receipt does not match the amount)",''', "lang EN admin keys")
s = rep(s, '''  p2pInstructions: "Инструкция по оплате",''', '''  p2pInstructions: "Инструкция по оплате",
  p2pViewReceipt: "Открыть квитанцию",
  p2pOpenChat: "Открыть чат поддержки",
  p2pSearchPlaceholder: "Поиск по имени / ID заявки",
  p2pRejectTitle: "Отклонить заявку на депозит",
  p2pRejectPlaceholder: "Укажите причину — она будет отправлена пользователю (напр. квитанция не соответствует сумме)",''', "lang RU admin keys")
s = rep(s, '''  p2pInstructions: "To‘lov yo‘riqnomasi",''', '''  p2pInstructions: "To‘lov yo‘riqnomasi",
  p2pViewReceipt: "Kvitansiyani ochish",
  p2pOpenChat: "Qo‘llab-quvvatlash chatini ochish",
  p2pSearchPlaceholder: "Ism / ariza ID bo‘yicha qidirish",
  p2pRejectTitle: "Depozit arizasini rad etish",
  p2pRejectPlaceholder: "Sababni yozing — u foydalanuvchiga yuboriladi (masalan, kvitansiya summasiga mos emas)",''', "lang UZ admin keys")
wr(p, s)

import subprocess
out = subprocess.run(["grep", "-c", "p2pViewReceipt", BASE + "client/src/lib/language-context.tsx"], capture_output=True, text=True).stdout.strip()
print("p2pViewReceipt blocks:", out)
