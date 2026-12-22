/**
 * PartnersAdmin — PHASE 101: the Owner Panel's Partner management tab
 * (mounted in AdminPage as a TabsContent). Three review surfaces:
 *   • Applications — pending/rejected with the applicant's channels, URLs,
 *     audience and description; Approve (generates the permanent code),
 *     Reject (internal reason), Allow re-apply.
 *   • Approved partners — stats + balances, Suspend / Reactivate, expandable
 *     commission history (release / reverse per row).
 *   • Withdrawals — the reserved commission payout queue: mark Paid or
 *     Reject (the reject returns the reserve to Available exactly once,
 *     server-side).
 * Every action posts to /api/admin?action=partners; the server is the only
 * authority (requireAdmin + status-guarded transactions).
 */
import { useCallback, useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, ChevronUp, Handshake, RefreshCw, X } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";
import { authedFetch } from "@/lib/api";
import { cn } from "@/lib/utils";

interface PartnerRow {
  uid: string;
  name: string;
  country: string;
  channels: { platform: string; username: string; url: string; audience: number }[];
  description: string;
  status: string;
  appliedAt: number;
  reviewedAt: number | null;
  rejectionReason: string | null;
  allowReapply: boolean;
  referralCode: string | null;
  counters: { clicks: number; registered: number; purchases: number };
  balances: { pending: number; available: number; paid: number; reversed: number };
}

interface PartnersList {
  ok: true;
  applications: PartnerRow[];
  partners: PartnerRow[];
  withdrawals: { uid: string; wid: string; amount: number; method: string; methodLabel: string; details: string; status: string; at: number; reviewedAt: number | null }[];
  emails: Record<string, { email: string | null; name: string | null; username: string | null }>;
}

interface CommissionRow {
  rowId: string | null;
  createdAt: number;
  kind: string | null;
  priceUsd: number;
  pct: number;
  amountUsd: number;
  status: string;
  source: string;
}

const money = (v: number) => (Math.round(Number(v) * 100) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function PartnersAdmin() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [data, setData] = useState<PartnersList | null>(null);
  const [loading, setLoading] = useState(false);
  const [rejectUid, setRejectUid] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [openDetail, setOpenDetail] = useState<string | null>(null);
  const [detail, setDetail] = useState<{ commissions: CommissionRow[] } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authedFetch<PartnersList>("/api/admin?action=partners");
      setData(res);
    } catch (e: any) {
      toast({ title: t("serverError"), description: String(e?.message || e).slice(0, 140), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [t, toast]);

  useEffect(() => { void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  const act = useMutation({
    mutationFn: async (payload: Record<string, unknown>) => authedFetch("/api/admin?action=partners", payload),
    onSuccess: (_d, vars: any) => {
      toast({ title: t("partnerAdminDone"), description: String(vars?.action || "") });
      setRejectUid(null);
      setRejectReason("");
      void load();
      qc.invalidateQueries({ queryKey: ["partner-info"] });
    },
    onError: (e: any) => {
      toast({ title: t("serverError"), description: String(e?.message || e).slice(0, 160), variant: "destructive" });
      // P113.4 — reload even after a failure: a success-then-error sequence
      // (duplicate click) must never leave the panel showing a stale row
      void load();
    },
  });

  const loadDetail = async (uid: string) => {
    if (openDetail === uid) { setOpenDetail(null); setDetail(null); return; }
    setOpenDetail(uid);
    setDetail(null);
    try {
      const res = await authedFetch<{ commissions: CommissionRow[] }>(`/api/admin?action=partners&detail=${encodeURIComponent(uid)}`);
      setDetail(res);
    } catch {
      setDetail({ commissions: [] });
    }
  };

  const emailOf = (uid: string) => {
    const e = data?.emails?.[uid];
    return e?.email || e?.username || e?.name || uid.slice(0, 8);
  };

  return (
    <Card className="glass-panel border-border/50">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-lg"><Handshake className="h-5 w-5 text-primary" /> {t("partnerAdminTitle")}</CardTitle>
          <Button variant="outline" size="sm" className="gap-1.5 rounded-full" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} /> {t("refresh")}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Applications */}
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">{t("partnerAdminApplications")} {data?.applications?.length ? `(${data.applications.length})` : ""}</h3>
          {!data?.applications?.length ? (
            <p className="rounded-xl border border-border/50 bg-background/40 px-3 py-4 text-center text-xs text-muted-foreground">{t("partnerAdminNoApps")}</p>
          ) : (
            <div className="space-y-2">
              {data.applications.map((a) => (
                <div key={a.uid} className="space-y-2 rounded-xl border border-border/50 bg-background/40 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold">{a.name}</span>
                    <span className="text-xs text-muted-foreground">· {a.country}</span>
                    <span className="ml-auto truncate text-xs text-muted-foreground">{emailOf(a.uid)}</span>
                    <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                      a.status === "pending" ? "border-amber-500/40 bg-amber-500/10 text-amber-400" : "border-red-500/40 bg-red-500/10 text-red-400")}>
                      {a.status === "pending" ? t("partnerStatusPending") : t("partnerStatusRejected")}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(Array.isArray(a.channels) ? a.channels : []).map((ch, i) => (
                      <a key={i} href={ch.url || "#"} target="_blank" rel="noreferrer" className="rounded-full border border-border/60 bg-background/60 px-2 py-0.5 text-[10px] font-medium text-muted-foreground hover:border-primary/50 hover:text-foreground">
                        {ch.platform}{ch.username ? ` · ${ch.username}` : ""}{ch.audience ? ` · ${ch.audience.toLocaleString("en-US")}` : ""}
                      </a>
                    ))}
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">{a.description}</p>
                  {a.status === "rejected" && a.rejectionReason ? (
                    <p className="rounded-lg border border-red-500/30 bg-red-500/5 px-2 py-1 text-[11px] text-red-300">{a.rejectionReason}</p>
                  ) : null}

                  {rejectUid === a.uid ? (
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Input value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} maxLength={500} placeholder={t("partnerAdminRejectReason")} className="h-9 rounded-xl text-sm" />
                      <div className="flex gap-2">
                        <Button size="sm" variant="destructive" className="rounded-xl" disabled={act.isPending} onClick={() => act.mutate({ uid: a.uid, action: "reject", reason: rejectReason.trim() })}>
                          <X className="mr-1 h-4 w-4" /> {t("partnerAdminReject")}
                        </Button>
                        <Button size="sm" variant="ghost" className="rounded-xl" onClick={() => setRejectUid(null)}>{t("cancel")}</Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {/* PHASE 103 — Approve + Reject on EVERY application row
                          (pending, rejected, or any odd status the owner needs
                          to clean up); the server guards the transitions. */}
                      <Button size="sm" className="rounded-xl bg-emerald-600 hover:bg-emerald-500" disabled={act.isPending} onClick={() => act.mutate({ uid: a.uid, action: "approve" })}>
                        <Check className="mr-1 h-4 w-4" /> {t("partnerAdminApprove")}
                      </Button>
                      <Button size="sm" variant="destructive" className="rounded-xl" disabled={act.isPending} onClick={() => { setRejectUid(a.uid); setRejectReason(""); }}>
                        <X className="mr-1 h-4 w-4" /> {t("partnerAdminReject")}
                      </Button>
                      {a.status === "rejected" && !a.allowReapply && (
                        <Button size="sm" variant="outline" className="rounded-xl" disabled={act.isPending} onClick={() => act.mutate({ uid: a.uid, action: "allow-reapply" })}>
                          {t("partnerAdminAllowReapply")}
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Approved partners */}
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">{t("partnerAdminPartners")} {data?.partners?.length ? `(${data.partners.length})` : ""}</h3>
          {!data?.partners?.length ? (
            <p className="rounded-xl border border-border/50 bg-background/40 px-3 py-4 text-center text-xs text-muted-foreground">{t("partnerAdminNoPartners")}</p>
          ) : (
            <div className="space-y-2">
              {data.partners.map((p) => (
                <div key={p.uid} className="space-y-2 rounded-xl border border-border/50 bg-background/40 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold">{p.name}</span>
                    <span className="text-xs text-muted-foreground">· {emailOf(p.uid)}</span>
                    {p.referralCode && <code className="rounded-md border border-border/60 bg-background px-1.5 py-0.5 text-[11px] font-bold">?ref={p.referralCode}</code>}
                    <span className={cn("ml-auto rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                      p.status === "approved" ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400" : "border-slate-500/40 bg-slate-500/10 text-slate-400")}>
                      {p.status === "approved" ? t("partnerStatusApproved") : t("partnerStatusSuspended")}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                    <span>{t("partnerStatClicks")}: <b className="text-foreground">{p.counters.clicks.toLocaleString("en-US")}</b></span>
                    <span>{t("partnerStatRegistered")}: <b className="text-foreground">{p.counters.registered.toLocaleString("en-US")}</b></span>
                    <span>{t("partnerStatPurchases")}: <b className="text-foreground">{p.counters.purchases.toLocaleString("en-US")}</b></span>
                    <span>{t("partnerBalPending")}: <b className="text-amber-400">${money(p.balances.pending)}</b></span>
                    <span>{t("partnerBalAvailable")}: <b className="text-emerald-400">${money(p.balances.available)}</b></span>
                    <span>{t("partnerBalPaid")}: <b className="text-sky-400">${money(p.balances.paid)}</b></span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" className="rounded-xl" onClick={() => void loadDetail(p.uid)}>
                      {openDetail === p.uid ? <ChevronUp className="mr-1 h-4 w-4" /> : <ChevronDown className="mr-1 h-4 w-4" />}
                      {t("partnerAdminHistory")}
                    </Button>
                    {p.status === "approved" ? (
                      <>
                        <Button size="sm" variant="destructive" className="rounded-xl" disabled={act.isPending} onClick={() => act.mutate({ uid: p.uid, action: "suspend" })}>
                          {t("partnerAdminSuspend")}
                        </Button>
                        {/* PHASE 103 — full REVOKE: the two test partnerships
                            (and any real one) can be completely rejected from
                            here, not only suspended — commissions stop because
                            every payout gate reads partner.status. */}
                        <Button size="sm" variant="outline" className="rounded-xl text-red-400" disabled={act.isPending} onClick={() => { setRejectUid(p.uid); setRejectReason(""); }}>
                          <X className="mr-1 h-4 w-4" /> {t("partnerAdminReject")}
                        </Button>
                      </>
                    ) : (
                      <Button size="sm" className="rounded-xl bg-emerald-600 hover:bg-emerald-500" disabled={act.isPending} onClick={() => act.mutate({ uid: p.uid, action: "reactivate" })}>
                        {t("partnerAdminReactivate")}
                      </Button>
                    )}
                  </div>
                  {openDetail === p.uid && (
                    <div className="rounded-xl border border-border/40 p-2">
                      {!detail ? (
                        <p className="py-2 text-center text-xs text-muted-foreground"><RefreshCw className="mr-1 inline h-3 w-3 animate-spin" /> {t("loading")}</p>
                      ) : detail.commissions.length === 0 ? (
                        <p className="py-2 text-center text-xs text-muted-foreground">{t("partnerHistoryEmpty")}</p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full min-w-[420px] text-left text-[11px]">
                            <thead className="text-[10px] uppercase text-muted-foreground">
                              <tr>
                                <th className="px-2 py-1 font-medium">{t("partnerColDate")}</th>
                                <th className="px-2 py-1 font-medium">{t("partnerColType")}</th>
                                <th className="px-2 py-1 font-medium">{t("partnerColPrice")}</th>
                                <th className="px-2 py-1 font-medium">{t("partnerColCommission")}</th>
                                <th className="px-2 py-1 font-medium">{t("partnerColStatus")}</th>
                                <th className="px-2 py-1" />
                              </tr>
                            </thead>
                            <tbody>
                              {detail.commissions.map((c, i) => (
                                <tr key={`${c.rowId}-${i}`} className="border-t border-border/30">
                                  <td className="whitespace-nowrap px-2 py-1 text-muted-foreground">{new Date(c.createdAt).toLocaleDateString("en-GB")}</td>
                                  <td className="px-2 py-1">{c.kind ?? "prop"} <span className="text-muted-foreground">({c.source})</span></td>
                                  <td className="whitespace-nowrap px-2 py-1 tabular-nums">${money(c.priceUsd)}</td>
                                  <td className="whitespace-nowrap px-2 py-1 font-semibold tabular-nums">${money(c.amountUsd)}</td>
                                  <td className="px-2 py-1">{c.status}</td>
                                  <td className="px-2 py-1">
                                    {c.status === "pending" && c.rowId && (
                                      <Button size="sm" variant="outline" className="h-7 rounded-lg text-[10px]" disabled={act.isPending} onClick={() => act.mutate({ action: "release", rowId: c.rowId })}>
                                        {t("partnerAdminRelease")}
                                      </Button>
                                    )}
                                    {(c.status === "pending" || c.status === "available") && c.rowId && (
                                      <Button size="sm" variant="outline" className="ml-1 h-7 rounded-lg text-[10px] text-red-400" disabled={act.isPending} onClick={() => act.mutate({ action: "reverse", rowId: c.rowId, reason: "owner reversal" })}>
                                        {t("partnerAdminReverse")}
                                      </Button>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Withdrawals */}
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">{t("partnerAdminWithdrawals")}</h3>
          {!data?.withdrawals?.length ? (
            <p className="rounded-xl border border-border/50 bg-background/40 px-3 py-4 text-center text-xs text-muted-foreground">{t("partnerAdminNoWithdrawals")}</p>
          ) : (
            <div className="space-y-1.5">
              {data.withdrawals.map((w) => (
                <div key={w.wid} className="flex flex-wrap items-center gap-2 rounded-xl border border-border/50 bg-background/40 px-3 py-2 text-xs">
                  <span className="font-semibold tabular-nums">${money(w.amount)}</span>
                  <span className="text-muted-foreground">{w.methodLabel}</span>
                  <span className="truncate text-[11px] text-muted-foreground">{w.details}</span>
                  <span className="ml-auto text-muted-foreground">{emailOf(w.uid)}</span>
                  {w.status === "pending" ? (
                    <span className="flex gap-1.5">
                      <Button size="sm" className="h-7 rounded-lg bg-emerald-600 text-[10px] hover:bg-emerald-500" disabled={act.isPending} onClick={() => act.mutate({ uid: w.uid, action: "withdrawal", wid: w.wid, widAction: "paid" })}>
                        {t("partnerAdminMarkPaid")}
                      </Button>
                      <Button size="sm" variant="outline" className="h-7 rounded-lg text-[10px]" disabled={act.isPending} onClick={() => act.mutate({ uid: w.uid, action: "withdrawal", wid: w.wid, widAction: "rejected" })}>
                        {t("partnerAdminRejectWd")}
                      </Button>
                    </span>
                  ) : (
                    <span className={w.status === "paid" ? "text-sky-400" : "text-red-400"}>{w.status}</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </CardContent>
    </Card>
  );
}
