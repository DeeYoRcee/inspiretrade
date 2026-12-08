import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { useMutation } from "@tanstack/react-query";
import {
  Wallet, DollarSign, ArrowDownToLine, ArrowUpFromLine, ShieldCheck, Clock, TriangleAlert, Award, FileDown, AlertTriangle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";
import { authedFetch } from "@/lib/api";
import { auth } from "@/lib/firebase";
import { useEconomy } from "@/hooks/use-economy";
import { useUserProfile } from "@/hooks/use-premium";
import { ReferralCard } from "@/components/wallet/ReferralCard";
import { ReferralMilestones } from "@/components/wallet/ReferralMilestones";
import { ref, get } from "firebase/database";
import { onAuthStateChanged } from "firebase/auth";
import { db } from "@/lib/firebase";
import { isValidRampexEmail } from "@/lib/rampex-email";
import { cn } from "@/lib/utils";

const MIN_WITHDRAW = 10; // P81 §3 — the owner raised the withdrawal floor

interface WithdrawRequest {
  id: string;
  amount: number;
  methodLabel: string;
  details: string;
  status: "pending" | "paid" | "rejected";
  at: number;
}

// P79 — USD 1:1 quick amounts: what the user pays IS what gets credited
// (the old "$45 → 50 coins" bundles contradicted the 1:1 USD wallet).
const STATUS_STYLES: Record<string, string> = {
  pending: "bg-amber-500/15 text-amber-400 border-amber-500/30",
  processing: "bg-sky-500/15 text-sky-400 border-sky-500/30",
  paid: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  approved: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  rejected: "bg-red-500/15 text-red-400 border-red-500/30",
  failed: "bg-red-500/15 text-red-400 border-red-500/30",
  canceled: "bg-zinc-500/15 text-zinc-400 border-zinc-500/30",
  expired: "bg-zinc-500/15 text-zinc-400 border-zinc-500/30",
  mismatch: "bg-orange-500/15 text-orange-400 border-orange-500/30",
};

interface DepositRequest {
  id: string;
  amount: number;
  methodLabel: string;
  details: string;
  status: "pending" | "approved" | "rejected";
  at: number;
}

const MIN_DEPOSIT = 10;

/** P75 — the payment flow is LIVE: 402pay hosted checkout + wallet-balance
    prop purchases + the manual request fallback (owner-approved). */
const WALLET_SOON = false;
import { formatUsdAmount } from "@shared/wallet";
import { CreditCard, Package, Zap, CheckCircle2, Landmark } from "lucide-react";

interface PropOrder {
  id: string;
  label?: string;
  size?: number;
  priceUsd?: number;
  burnAfterPayout?: boolean;
  payWith?: string;
  status?: string;
  createdAt?: number;
}

interface DepositPayment {
  id: string;
  amountUsd?: number;
  kind?: string;
  label?: string;
  status?: string;
  reference?: string;
  /** P84 §5 — present while pending; the wallet page offers "Resume checkout" */
  checkoutUrl?: string;
  createdAt?: number;
}

/** PHASE 97 — provider card-route health, surfaced by the wallet API (null = unknown). */
type CardRouteOk = boolean | null;

export default function WalletPage() {
  const { t } = useLanguage();
  const { toast } = useToast();
  // P84 §5 — return-from-402pay handling: the provider redirects to
  // /wallet?payment=success&ref=… (or ?payment=cancelled). The redirect itself
  // NEVER credits anything — settlement happens exclusively through the
  // verified webhook; this effect only tells the user what is happening,
  // polls the authed pay-status endpoint until the reference settles (the
  // webhook usually lands within seconds) and cleans the URL.
  useEffect(() => {
    const url = new URL(window.location.href);
    const outcome = url.searchParams.get("payment");
    if (!outcome) return;
    const refId = url.searchParams.get("ref") || "";
    url.searchParams.delete("payment");
    url.searchParams.delete("ref");
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);
    toast({
      title: outcome === "success" ? t("statusPending") : t("statusCanceled"),
      description: outcome === "success" ? t("checkoutConfirmedNote") : t("checkoutCancelledNote"),
      variant: outcome === "success" ? "default" : "destructive",
    });
    if (outcome !== "success" || !refId) return;
    let tries = 0;
    let cancelled = false;
    const poll = async () => {
      while (!cancelled && tries < 15) {
        tries += 1;
        await new Promise((r) => setTimeout(r, 4000));
        try {
          const res = await authedFetch<{ ok?: boolean; payments?: DepositPayment[]; cardRouteOk?: CardRouteOk; providers?: { pay402?: boolean; rampex?: boolean } }>("/api/wallet?action=pay-status", {});
          if (typeof res?.cardRouteOk === "boolean") setCardRouteOk(res.cardRouteOk);
          if (res?.providers) setRampexOn(res.providers.rampex !== false);
          const row = res?.payments?.find((p) => p.reference === refId);
          if (row && row.status !== "pending") {
            if (!cancelled) {
              setPayments((cur) => {
                const idx = cur.findIndex((p) => p.reference === refId);
                if (idx < 0) return cur;
                const next = [...cur];
                next[idx] = { ...next[idx], status: row.status };
                return next;
              });
              setOrders((cur) => cur.map((o) => (o.status === "pending" ? { ...o, status: row.status === "paid" ? "paid" : o.status } : o)));
            }
            return; // settled — stop polling
          }
        } catch { /* keep polling — the endpoint may hiccup */ }
      }
    };
    void poll();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Navbar "Referral" deep-link (/wallet#referral) — wouter's location does
  // not carry the hash, so watch window.location.hash directly (mount + change)
  useEffect(() => {
    const go = () => {
      if (!window.location.hash.includes("referral")) return;
      const el = document.getElementById("referral");
      if (el) setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "start" }), 350);
    };
    go();
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, []);
  const { data: economy } = useEconomy();
  const { data: profile } = useUserProfile();
  const coins = economy?.coins ?? 0;

  // P81 §3 — withdrawal certificate state: which PAID withdrawal is shown
  const [certFor, setCertFor] = useState<WithdrawRequest | null>(null);
  const certRef = useRef<HTMLDivElement>(null);
  const [certBusy, setCertBusy] = useState(false);
  const name = profile?.username || profile?.displayName || auth.currentUser?.displayName || "Trader";
  const downloadCertificate = async () => {
    if (!certRef.current) return;
    setCertBusy(true);
    try {
      const [{ toPng }, { jsPDF }] = await Promise.all([import("html-to-image"), import("jspdf")]);
      const dataUrl = await toPng(certRef.current, { pixelRatio: 2, backgroundColor: "#09090b" });
      const pdf = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
      const w = pdf.internal.pageSize.getWidth();
      const h = pdf.internal.pageSize.getHeight();
      pdf.addImage(dataUrl, "PNG", 0, 0, w, h);
      pdf.save(`inspiretrade-withdrawal-${certFor?.id ?? "certificate"}.pdf`);
    } catch {
      /* capture failure stays silent — the dialog stays open for a retry */
    } finally {
      setCertBusy(false);
    }
  };

  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("crypto");
  const [details, setDetails] = useState("");
  const [history, setHistory] = useState<WithdrawRequest[]>([]);
  const [showHistory, setShowHistory] = useState(false);

  // ---- in-app deposit requests (replaces the Telegram contact flow) ----
  const [depAmount, setDepAmount] = useState("");
  const [deposits, setDeposits] = useState<DepositRequest[]>([]);
  // P75 — prop purchases + 402pay payments (read-own RTDB nodes)
  const [orders, setOrders] = useState<PropOrder[]>([]);
  const [payments, setPayments] = useState<DepositPayment[]>([]);
  // P97 — the provider's card partner (Meld) link is currently dead; the
  // server probes it (cached 10 min) and the wallet shows an honest notice
  // instead of letting customers reach the broken page. Crypto stays usable.
  const [cardRouteOk, setCardRouteOk] = useState<CardRouteOk>(null);
  // P113.3 — Rampex ships ON: the rail is hidden only while the admin
  // EMERGENCY OFF switch is set (pay-status reports providers.rampex=false);
  // a failed status lookup must never hide the default-enabled provider
  const [rampexOn, setRampexOn] = useState(true);
  // P130 — HighRiskPay is a NEW rail (hosted checkout: crypto USDT-TRON
  // primary; card only when the provider's on-ramp is active — P131): unlike Rampex it is
  // hidden until pay-status confirms providers.highriskPay=true (fail-closed
  // UI for an unverified rail; the server re-checks every gate anyway)
  const [hrpOn, setHrpOn] = useState(false);
  const [payProvider, setPayProvider] = useState<"pay402" | "rampex" | "hrp">("pay402");
  // P113.4 — the Rampex checkout REQUIRES a receipt email: the field is shown
  // whenever Rampex is the selected provider, prefilled from the authenticated
  // account's verified email when one exists (kept across retries — the value
  // only ever changes when the user edits it)
  const [depEmail, setDepEmail] = useState("");
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => { if (u?.email) setDepEmail((e) => e || u.email!); });
    return () => unsub();
  }, []);
  const rampexEmailOk = isValidRampexEmail(depEmail);
  // P115 — Rampex's own live provider availability (informational only, see
  // the render site): active method count + the lowest per-provider minimum
  const [rampexProviders, setRampexProviders] = useState<{ n: number; min: number } | null>(null);
  useEffect(() => {
    if (payProvider !== "rampex" || !rampexOn) return;
    let alive = true;
    authedFetch<{ ok?: boolean; enabled?: boolean; providers?: Array<{ status?: string; minimum_amount?: number }> }>("/api/wallet?action=rampex-provider-status", {})
      .then((r) => {
        if (!alive) return;
        const list = Array.isArray(r?.providers) ? r.providers : [];
        const active = list.filter((p) => p?.status === "active");
        const mins = active.map((p) => Number(p?.minimum_amount)).filter((v) => Number.isFinite(v) && v > 0);
        if (active.length) setRampexProviders({ n: active.length, min: mins.length ? Math.min(...mins) : 0 });
      })
      .catch(() => { /* informational only — never a gate */ });
    return () => { alive = false; };
  }, [payProvider, rampexOn]);

  const openPurchaseHistory = async () => {
    if (!auth.currentUser) {
      setOrders([]);
      setPayments([]);
      return;
    }
    try {
      const [ordersSnap, paymentsSnap] = await Promise.all([
        get(ref(db, `orders/${auth.currentUser.uid}`)),
        get(ref(db, `payments/${auth.currentUser.uid}`)),
      ]);
      const mapList = (val: Record<string, any>) =>
        Object.entries(val || {})
          .map(([id, row]) => ({ ...row, id }))
          .sort((a: any, b: any) => (b.createdAt || b.at || 0) - (a.createdAt || a.at || 0))
          .slice(0, 15);
      setOrders(mapList((ordersSnap.val() || {}) as Record<string, any>) as PropOrder[]);
      setPayments(mapList((paymentsSnap.val() || {}) as Record<string, any>) as DepositPayment[]);
    } catch {
      setOrders([]);
      setPayments([]);
    }
  };

  // P75 — instant deposit via the hosted checkout (server-created, unique
  // reference; settlement happens exclusively through the verified webhook).
  // P113 — the provider (402pay card / Rampex) is a user choice; the server
  // re-checks every gate and never trusts a client price.
  const checkoutMutation = useMutation({
    mutationFn: async () =>
      payProvider === "rampex"
        ? authedFetch("/api/wallet?action=rampex-checkout", { amount: Number(depAmount), customerEmail: depEmail.trim() }) as Promise<{ ok?: boolean; checkoutUrl?: string; reference?: string; cardRouteOk?: CardRouteOk }>
        : payProvider === "hrp"
          ? authedFetch("/api/wallet?action=highriskpay-checkout", { amount: Number(depAmount) }) as Promise<{ ok?: boolean; checkoutUrl?: string; reference?: string; cardRouteOk?: CardRouteOk }>
          : authedFetch("/api/wallet?action=checkout", { amount: Number(depAmount) }) as Promise<{ ok?: boolean; checkoutUrl?: string; reference?: string; cardRouteOk?: CardRouteOk }>,
    onSuccess: (data) => {
      setCardRouteOk(typeof data?.cardRouteOk === "boolean" ? data.cardRouteOk : null);
      if (data?.checkoutUrl) {
        window.location.href = data.checkoutUrl;
      } else {
        toast({ title: t("serverError"), description: t("paymentUnavailable"), variant: "destructive" });
      }
    },
    onError: (error: any) => {
      toast({ title: t("serverError"), description: String(error?.message || ""), variant: "destructive" });
    },
  });

  const openDepositHistory = async () => {
    try {
      if (!auth.currentUser) return setDeposits([]);
      const snap = await get(ref(db, `depositRequests/${auth.currentUser.uid}`));
      const data = (snap.val() || {}) as Record<string, any>;
      const list: DepositRequest[] = Object.entries(data)
        .map(([id, request]) => ({ ...request, id }))
        .sort((a, b) => (b.at || 0) - (a.at || 0))
        .slice(0, 10);
      setDeposits(list);
    } catch {
      setDeposits([]);
    }
  };

  // load the deposit request history once on mount. P113.3 — the deposit
  // surface also learns the emergency-switch Rampex state on first load
  // (skipped when the return-from-checkout poll is about to run, so the
  // endpoint is not queried twice); a failed lookup keeps the default-ON
  // posture instead of permanently hiding the rail.
  useEffect(() => {
    openDepositHistory();
    openPurchaseHistory();
    const returningFromCheckout = new URLSearchParams(window.location.search).get("payment") === "success";
    if (!returningFromCheckout) {
      authedFetch<{ providers?: { rampex?: boolean; highriskPay?: boolean } }>("/api/wallet?action=pay-status", {})
        .then((res) => {
          if (res?.providers) setRampexOn(res.providers.rampex !== false);
          // P130 — the HighRiskPay rail shows ONLY when the server
          // confirms it is configured and not emergency-disabled
          if (res?.providers) setHrpOn(res.providers.highriskPay === true);
        })
        .catch(() => { /* keep the default-ON posture for Rampex; HRP stays hidden */ });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const withdrawMutation = useMutation({
    mutationFn: async () => {
      const res = await authedFetch("/api/wallet?action=withdraw", {
        amount: Number(amount),
        method,
        details: details.trim(),
      });
      return res as { request: WithdrawRequest };
    },
    onSuccess: (data) => {
      toast({ title: t("withdrawRequested"), description: `${formatUsdAmount(data.request.amount)} — ${t("statusPending")}` });
      setAmount("");
      setDetails("");
      openHistory();
      setShowHistory(true);
    },
    onError: (error: any) => {
      toast({ title: t("serverError"), description: String(error?.message || ""), variant: "destructive" });
    },
  });

  const openHistory = async () => {
    try {
      if (!auth.currentUser) return setHistory([]);
      // Only read OWN withdrawal requests (rules: withdrawals/$uid readable by owner).
      const snap = await get(ref(db, `withdrawals/${auth.currentUser.uid}`));
      const data = (snap.val() || {}) as Record<string, any>;
      const list: WithdrawRequest[] = Object.entries(data)
        .map(([id, request]) => ({ ...request, uid: auth.currentUser!.uid, id }))
        .sort((a, b) => (b.at || 0) - (a.at || 0));
      setHistory(list);
    } catch {
      setHistory([]);
    }
  };

  const soonBanner = (
    <div className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-[11px] font-semibold leading-snug text-amber-300">
      <TriangleAlert className="h-4 w-4 shrink-0" />
      {t("walletSoon")}
    </div>
  );
  // P79 — the flows are live: the "coming soon" banner only shows when the
  // hard gate (WALLET_SOON) is actually on.
  void soonBanner;

  return (
    <div className="container mx-auto max-w-5xl space-y-6 p-4 sm:px-6">
      {/* Header */}
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl">
          <Wallet className="h-6 w-6 text-primary" />
          {t("wallet")}
        </h1>
        <p className="text-sm text-muted-foreground">{t("walletSubtitle")}</p>
      </div>

      {/* Balance */}
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        <Card className="glass-panel border-primary/25">
          <CardContent className="flex flex-wrap items-center justify-between gap-4 p-6">
            <div className="flex items-center gap-4">
              {/* P80 — plain USD: the old INSP coin glyph is a DollarSign now */}
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/30 bg-gradient-to-br from-primary/25 via-primary/10 to-transparent">
                <DollarSign className="h-8 w-8 text-primary" />
              </div>
              <div>
                <p className="text-xs uppercase tracking-widest text-muted-foreground">{t("walletBalance")}</p>
                <p className="font-number text-4xl font-black text-primary">{formatUsdAmount(coins)}</p>
                <p className="text-[11px] text-muted-foreground">USD account balance</p>
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              {t("walletSecureNote")}
            </div>
          </CardContent>
        </Card>
      </motion.div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Deposit — 402pay hosted checkout ONLY (P80: the manual request
            form and the quick-pick bundles are gone; every deposit rides the
            server-verified webhook rail) */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}>
          <Card className="glass-panel border-border/50">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-lg"><ArrowDownToLine className="h-5 w-5 text-emerald-400" />{t("depositTitle")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* P75 — instant card deposit via the 402pay hosted checkout.
                  The balance is credited ONLY from the server-verified
                  webhook — the success redirect itself never credits. */}
              <fieldset disabled={WALLET_SOON} className="space-y-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3">
                <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-emerald-300"><CreditCard className="h-4 w-4" />{t("depositInstantTitle")}</p>
                {/* P113.4 — two SEPARATE payment methods as compact toggle
                    cards: short names only (the long descriptors are gone),
                    an icon per rail and a visible selected state so the
                    choice reads at a glance */}
                <div className={cn("grid gap-2", rampexOn && hrpOn ? "grid-cols-3" : rampexOn || hrpOn ? "grid-cols-2" : "grid-cols-1")}>
                  <button
                    type="button"
                    onClick={() => setPayProvider("pay402")}
                    className={cn(
                      "flex items-center gap-2 rounded-xl border px-3 py-2.5 text-start transition-colors",
                      payProvider === "pay402"
                        ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-100 shadow-[0_0_18px_-6px] shadow-emerald-500/50"
                        : "border-border/60 bg-card/50 text-muted-foreground hover:border-emerald-400/40",
                    )}
                  >
                    <CreditCard className={cn("h-4 w-4 shrink-0", payProvider === "pay402" && "text-emerald-300")} />
                    <span className="flex-1 text-xs font-bold">{t("payWithCard")}</span>
                    {payProvider === "pay402" && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" />}
                  </button>
                  {rampexOn && (
                    <button
                      type="button"
                      onClick={() => setPayProvider("rampex")}
                      className={cn(
                        "flex items-center gap-2 rounded-xl border px-3 py-2.5 text-start transition-colors",
                        payProvider === "rampex"
                          ? "border-sky-400/60 bg-sky-500/15 text-sky-100 shadow-[0_0_18px_-6px] shadow-sky-500/50"
                          : "border-border/60 bg-card/50 text-muted-foreground hover:border-sky-400/40",
                      )}
                    >
                      <Zap className={cn("h-4 w-4 shrink-0", payProvider === "rampex" && "text-sky-300")} />
                      <span className="flex-1 text-xs font-bold">{t("payWithRampex")}</span>
                      {payProvider === "rampex" && <CheckCircle2 className="h-4 w-4 shrink-0 text-sky-300" />}
                    </button>
                  )}
                  {hrpOn && (
                    <button
                      type="button"
                      onClick={() => setPayProvider("hrp")}
                      className={cn(
                        "flex items-center gap-2 rounded-xl border px-3 py-2.5 text-start transition-colors",
                        payProvider === "hrp"
                          ? "border-violet-400/60 bg-violet-500/15 text-violet-100 shadow-[0_0_18px_-6px] shadow-violet-500/50"
                          : "border-border/60 bg-card/50 text-muted-foreground hover:border-violet-400/40",
                      )}
                    >
                      <Landmark className={cn("h-4 w-4 shrink-0", payProvider === "hrp" && "text-violet-300")} />
                      <span className="flex-1 text-xs font-bold">{t("payWithHrp")}</span>
                      {payProvider === "hrp" && <CheckCircle2 className="h-4 w-4 shrink-0 text-violet-300" />}
                    </button>
                  )}
                </div>
                {/* P113.4 — Rampex requires a receipt email: shown ONLY while
                    Rampex is the selected provider, prefilled from the
                    account's verified email, validated before the request */}
                {payProvider === "rampex" && (
                  <div className="space-y-1">
                    <label htmlFor="rampex-email" className="text-[11px] font-medium text-muted-foreground">{t("rampexEmailLabel")}</label>
                    <Input
                      id="rampex-email"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      value={depEmail}
                      onChange={(e) => setDepEmail(e.target.value)}
                      placeholder="name@example.com"
                      className={cn("h-11 rounded-xl", depEmail !== "" && !rampexEmailOk && "border-red-500/60 focus-visible:ring-red-500/40")}
                    />
                    {depEmail !== "" && !rampexEmailOk && <p className="text-[11px] text-red-400">{t("rampexEmailInvalid")}</p>}
                  </div>
                )}
                <div className="flex gap-2">
                  <Input
                    type="number"
                    min={MIN_DEPOSIT}
                    value={depAmount}
                    onChange={(e) => setDepAmount(e.target.value)}
                    placeholder={`${MIN_DEPOSIT}`}
                    className="h-11 rounded-xl"
                  />
                  <Button
                    className="h-11 shrink-0 rounded-xl bg-emerald-600 font-semibold text-white hover:bg-emerald-500"
                    disabled={checkoutMutation.isPending || !Number(depAmount) || Number(depAmount) < MIN_DEPOSIT || (payProvider === "rampex" && !rampexEmailOk) || (payProvider === "hrp" && !hrpOn)}
                    onClick={() => checkoutMutation.mutate()}
                  >
                    {checkoutMutation.isPending ? t("depositing") : payProvider === "rampex" ? t("payWithRampexBtn") : payProvider === "hrp" ? t("payWithHrpBtn") : t("depositPayCard")}
                  </Button>
                </div>
                {/* P130+P131 — the HighRiskPay rail note: honest disclosure that the
                    checkout is crypto-primary (USDT-TRON deposit address)
                    with card attempted via the provider's on-ramp, and that
                    a redirect alone never credits */}
                {payProvider === "hrp" && (
                  <p className="text-[11px] leading-relaxed text-muted-foreground">{t("hrpNote")}</p>
                )}
                {payProvider === "rampex" && (
                  <>
                    <p className="text-[11px] leading-relaxed text-muted-foreground">{t("rampexNote")}</p>
                    {/* P115 — live availability from Rampex's own public
                        provider-status (authed proxy, informational ONLY):
                        how many methods are active and the lowest minimum.
                        A lookup failure renders nothing and never gates the
                        checkout attempt; amounts/minimums stay accurate. */}
                    {rampexProviders && (
                      <p className="text-[11px] text-muted-foreground">{t("rampexProviderHint").replace("{n}", String(rampexProviders.n)).replace("{min}", String(rampexProviders.min))}</p>
                    )}
                  </>
                )}
                {/* P120 (owner) — the "Card payment via 402pay" note belongs to
                    the 402pay rail ONLY: with Rampex selected it must not
                    appear (Rampex already shows its own rampexNote above) */}
                {payProvider === "pay402" && (
                  <p className="text-[11px] text-muted-foreground">{t("depositInstantNote")}</p>
                )}
                {/* P80 — soft, non-alarming fee disclosure: the card fee is the
                    PROVIDER's, not ours; crypto avoids it entirely */}
                <p className="rounded-lg bg-card/60 px-2.5 py-2 text-[11px] leading-relaxed text-muted-foreground">
                  {t("depositCardFeeNote")}
                </p>
                {/* P97 — honest card-route status: while the provider's card
                    partner link is broken the hosted page still accepts CRYPTO;
                    the amount stays preserved and retry works anytime */}
                {cardRouteOk === false && (
                  <p className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-[11px] font-medium leading-relaxed text-amber-300">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    {t("depositCardUnavailable")}
                  </p>
                )}
              </fieldset>
              {WALLET_SOON && soonBanner}

              {/* older manual requests still show their status until settled */}
              {deposits.length > 0 && (
                <div className="space-y-2 border-t border-border/40 pt-3">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{t("depositHistory")}</p>
                    <Button variant="outline" size="sm" className="h-7 rounded-full px-2 text-[10px]" onClick={openDepositHistory}>{t("withdrawShow")}</Button>
                  </div>
                  {deposits.slice(0, 5).map((request) => (
                    <div key={request.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/50 bg-card/50 px-3 py-2">
                      <div>
                        <p className="font-number text-sm font-bold text-primary">{formatUsdAmount(request.amount)}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {request.methodLabel} · {new Date(request.at).toLocaleDateString()}
                        </p>
                      </div>
                      <Badge variant="outline" className={cn("rounded-full text-[10px] font-bold uppercase", STATUS_STYLES[request.status])}>
                        {t(`status${request.status.charAt(0).toUpperCase()}${request.status.slice(1)}`)}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </motion.div>

        {/* Withdraw — request flow with THREE payout rails (P81 §3): the
            amount is reserved atomically, the owner approves from the admin
            panel, and a PAID withdrawal unlocks a downloadable certificate */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
          <Card className="glass-panel border-border/50">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-lg"><ArrowUpFromLine className="h-5 w-5 text-primary" />{t("withdrawTitle")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {WALLET_SOON && soonBanner}
              <fieldset disabled={WALLET_SOON} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("withdrawAmount")} (min ${MIN_WITHDRAW})</label>
                <Input
                  type="number"
                  min={MIN_WITHDRAW}
                  max={coins}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="10"
                  className="h-11 rounded-xl"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("withdrawMethod")}</label>
                <Select value={method} onValueChange={setMethod}>
                  <SelectTrigger className="h-11 rounded-xl"><SelectValue /></SelectTrigger>
                  <SelectContent className="glass-panel border-border/60">
                    <SelectItem value="crypto">{t("withdrawMethodCrypto")}</SelectItem>
                    <SelectItem value="crypto_bep20">{t("withdrawMethodBep20")}</SelectItem>
                    <SelectItem value="card">{t("withdrawMethodCard")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("withdrawDetails")}</label>
                <Input
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  placeholder={method === "card" ? "0000 0000 0000 0000" : "T… wallet address"}
                  maxLength={200}
                  className="h-11 rounded-xl"
                />
              </div>
              <Button
                size="lg"
                className="w-full rounded-xl font-semibold"
                disabled={
                  withdrawMutation.isPending ||
                  !Number(amount) ||
                  Number(amount) < MIN_WITHDRAW ||
                  Number(amount) > coins ||
                  !details.trim()
                }
                onClick={() => withdrawMutation.mutate()}
              >
                {withdrawMutation.isPending ? t("withdrawing") : t("withdrawRequestButton")}
              </Button>
              <p className="text-center text-[11px] text-muted-foreground">{t("withdrawPendingNote")}</p>
              </fieldset>
            </CardContent>
          </Card>
        </motion.div>

      </div>

      {/* Referral — Phase 34b: full-width page-level section. It used to sit
          INSIDE the deposit/withdraw grid above, which squeezed both cards
          into one half-width column on desktop (looked stacked and broken). */}
      <div id="referral" className="grid scroll-mt-24 gap-6 lg:grid-cols-2">
        <ReferralCard />
        <ReferralMilestones />
      </div>

      {/* History */}
      <Card className="glass-panel border-border/50">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2 text-lg"><Clock className="h-5 w-5 text-muted-foreground" />{t("withdrawHistory")}</CardTitle>
            <Button
              variant="outline"
              size="sm"
              className="rounded-full"
              onClick={() => {
                if (showHistory) {
                  setShowHistory(false);
                } else {
                  openHistory();
                  setShowHistory(true);
                }
              }}
            >
              {showHistory ? t("withdrawHide") : t("withdrawShow")}
            </Button>
          </div>
        </CardHeader>
        {showHistory && (
          <CardContent className="space-y-2">
            {!history?.length && <p className="py-4 text-center text-sm text-muted-foreground">{t("noWithdrawalsYet")}</p>}
            {history?.map((request) => (
              <div key={request.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/50 bg-card/50 px-4 py-3">
                <div>
                  <p className="font-number text-sm font-bold text-primary">{formatUsdAmount(request.amount)}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {request.methodLabel} · {new Date(request.at).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {/* P81 §3 — a settled withdrawal earns a downloadable certificate */}
                  {request.status === "paid" && (
                    <Button variant="outline" size="sm" className="h-7 gap-1.5 rounded-full px-2.5 text-[10px]" onClick={() => setCertFor(request)}>
                      <Award className="h-3 w-3 text-primary" />{t("withdrawCertificate")}
                    </Button>
                  )}
                  <Badge variant="outline" className={cn("rounded-full text-[10px] font-bold uppercase", STATUS_STYLES[request.status])}>
                    {t(`status${request.status.charAt(0).toUpperCase()}${request.status.slice(1)}`)}
                  </Badge>
                </div>
              </div>
            ))}
          </CardContent>
        )}
      </Card>

      {/* P75 — prop purchases + 402pay payments (read-own RTDB nodes) */}
      <Card className="glass-panel border-border/50">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-lg"><Package className="h-5 w-5 text-sky-400" />{t("purchaseHistoryTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {!orders.length && !payments.length && (
            <p className="py-4 text-center text-sm text-muted-foreground">{t("purchaseHistoryEmpty")}</p>
          )}
          {orders.map((o) => (
            <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/50 bg-card/50 px-4 py-3">
              <div>
                <p className="text-sm font-bold">{o.label || `Prop $${Number(o.size || 0).toLocaleString("en-US")}`}</p>
                <p className="text-[11px] text-muted-foreground">
                  {formatUsdAmount(Number(o.priceUsd) || 0)} · {o.payWith === "402pay" ? t("payWithCard") : t("payWithWallet")}
                  {o.burnAfterPayout ? ` · ${t("burnYes")}` : ` · ${t("burnNo")}`} · {o.createdAt ? new Date(o.createdAt).toLocaleDateString() : ""}
                </p>
              </div>
              <Badge variant="outline" className={cn("rounded-full text-[10px] font-bold uppercase", STATUS_STYLES[o.status || "pending"])}>
                {t(`status${String(o.status || "pending").charAt(0).toUpperCase()}${String(o.status || "pending").slice(1)}`) || String(o.status)}
              </Badge>
            </div>
          ))}
          {payments.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/50 bg-card/50 px-4 py-3">
              <div>
                <p className="text-sm font-bold">{p.label || (p.kind === "prop" ? t("purchaseHistoryTitle") : t("depositTitle"))}</p>
                <p className="text-[11px] text-muted-foreground">
                  {formatUsdAmount(Number(p.amountUsd) || 0)} · 402pay · {p.reference?.slice(0, 18)} · {p.createdAt ? new Date(p.createdAt).toLocaleDateString() : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {p.status === "pending" && p.checkoutUrl && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 rounded-full text-[10px] font-bold uppercase"
                    onClick={() => { window.location.href = p.checkoutUrl as string; }}
                  >
                    <CreditCard className="me-1 h-3 w-3" />
                    {t("resumeCheckout")}
                  </Button>
                )}
                <Badge variant="outline" className={cn("rounded-full text-[10px] font-bold uppercase", STATUS_STYLES[p.status || "pending"])}>
                  {t(`status${String(p.status || "pending").charAt(0).toUpperCase()}${String(p.status || "pending").slice(1)}`) || String(p.status)}
                </Badge>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* P81 §3 — the withdrawal certificate (A4 landscape, PDF download) */}
      <Dialog open={!!certFor} onOpenChange={(o) => !o && setCertFor(null)}>
        <DialogContent className="max-w-2xl glass-panel border-border/60">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base"><Award className="h-4 w-4 text-primary" />{t("withdrawCertTitle")}</DialogTitle>
          </DialogHeader>
          <div ref={certRef} className="rounded-xl border border-border/60 bg-card p-6 text-center" style={{ background: "linear-gradient(135deg, hsl(var(--card)) 0%, hsl(var(--primary) / 0.06) 100%)" }}>
            <div className="mb-1 flex items-center justify-center gap-2 text-xs font-bold uppercase tracking-[0.3em] text-primary">
              <Award className="h-5 w-5" /> InspireTrade
            </div>
            <p className="text-lg font-bold">{t("withdrawCertTitle")}</p>
            <p className="mx-auto mt-2 max-w-md text-[11px] leading-snug text-muted-foreground">{t("withdrawCertBody")}</p>
            <p className="font-number mt-4 text-4xl font-black text-primary">{certFor ? formatUsdAmount(certFor.amount) : ""}</p>
            <div className="mx-auto mt-4 grid max-w-sm grid-cols-2 gap-2 text-left text-[11px]">
              <div className="rounded-lg border border-border/50 bg-background/40 px-3 py-2">
                <p className="text-muted-foreground">Trader</p>
                <p className="font-semibold">{name}</p>
              </div>
              <div className="rounded-lg border border-border/50 bg-background/40 px-3 py-2">
                <p className="text-muted-foreground">Method</p>
                <p className="font-semibold">{certFor?.methodLabel}</p>
              </div>
              <div className="rounded-lg border border-border/50 bg-background/40 px-3 py-2">
                <p className="text-muted-foreground">Date</p>
                <p className="font-semibold">{certFor ? new Date(certFor.at).toLocaleDateString() : ""}</p>
              </div>
              <div className="rounded-lg border border-border/50 bg-background/40 px-3 py-2">
                <p className="text-muted-foreground">Reference</p>
                <p className="font-number truncate font-semibold">WT-{certFor?.id?.slice(-8)?.toUpperCase()}</p>
              </div>
            </div>
            <p className="mt-4 text-[9px] uppercase tracking-[0.25em] text-muted-foreground">inspiretrade.site · verified payout record</p>
          </div>
          <Button className="w-full rounded-xl" disabled={certBusy} onClick={downloadCertificate}>
            <FileDown className="mr-2 h-4 w-4" />{certBusy ? "…" : t("withdrawCertDownload")}
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
