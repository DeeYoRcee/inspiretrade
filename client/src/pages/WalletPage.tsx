import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { useMutation } from "@tanstack/react-query";
import {
  Wallet, Coins, ArrowDownToLine, ArrowUpFromLine, ShieldCheck, Clock, TriangleAlert,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";
import { authedFetch } from "@/lib/api";
import { auth } from "@/lib/firebase";
import { useEconomy } from "@/hooks/use-economy";
import { ReferralCard } from "@/components/wallet/ReferralCard";
import { ReferralMilestones } from "@/components/wallet/ReferralMilestones";
import { ref, get } from "firebase/database";
import { db } from "@/lib/firebase";
import { cn } from "@/lib/utils";

const MIN_WITHDRAW = 5;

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
const DEPOSIT_PACKS = [
  { usd: 10, popular: false },
  { usd: 50, popular: true },
  { usd: 100, popular: false },
];

const STATUS_STYLES: Record<string, string> = {
  pending: "bg-amber-500/15 text-amber-400 border-amber-500/30",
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
import { CreditCard, Package } from "lucide-react";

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
  status?: string;
  reference?: string;
  createdAt?: number;
}

export default function WalletPage() {
  const { t } = useLanguage();
  const { toast } = useToast();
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
  const coins = economy?.coins ?? 0;

  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("crypto");
  const [details, setDetails] = useState("");
  const [history, setHistory] = useState<WithdrawRequest[]>([]);
  const [showHistory, setShowHistory] = useState(false);

  // ---- in-app deposit requests (replaces the Telegram contact flow) ----
  const [depAmount, setDepAmount] = useState("");
  const [depMethod, setDepMethod] = useState("crypto");
  const [depDetails, setDepDetails] = useState("");
  const [deposits, setDeposits] = useState<DepositRequest[]>([]);
  // P75 — prop purchases + 402pay payments (read-own RTDB nodes)
  const [orders, setOrders] = useState<PropOrder[]>([]);
  const [payments, setPayments] = useState<DepositPayment[]>([]);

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

  // P75 — instant deposit via the 402pay hosted checkout (server-created,
  // unique reference; settlement happens exclusively through the webhook)
  const checkoutMutation = useMutation({
    mutationFn: async () =>
      authedFetch("/api/wallet?action=checkout", { amount: Number(depAmount) }) as Promise<{ ok?: boolean; checkoutUrl?: string; reference?: string }>,
    onSuccess: (data) => {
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

  const depositMutation = useMutation({
    mutationFn: async () =>
      authedFetch("/api/wallet?action=deposit", {
        amount: Number(depAmount),
        method: depMethod,
        details: depDetails.trim(),
      }) as Promise<{ request: DepositRequest }>,
    onSuccess: (data) => {
      toast({ title: t("depositRequested"), description: `${formatUsdAmount(data.request.amount)} — ${t("statusPending")}` });
      setDepAmount("");
      setDepDetails("");
      openDepositHistory();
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

  // load the deposit request history once on mount
  useEffect(() => {
    openDepositHistory();
    openPurchaseHistory();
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
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-500/30 bg-gradient-to-br from-amber-500/25 via-amber-500/10 to-transparent">
                <Coins className="h-8 w-8 text-amber-400" />
              </div>
              <div>
                <p className="text-xs uppercase tracking-widest text-muted-foreground">{t("walletBalance")}</p>
                <p className="font-number text-4xl font-black text-amber-400">{formatUsdAmount(coins)}</p>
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
        {/* Deposit — in-app request, no Telegram needed */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}>
          <Card className="glass-panel border-border/50">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-lg"><ArrowDownToLine className="h-5 w-5 text-emerald-400" />{t("depositTitle")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* P75 — instant card deposit via the 402pay hosted checkout.
                  The balance is credited ONLY from the server-verified
                  webhook — the success redirect itself never credits. */}
              <div className="space-y-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3">
                <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-emerald-300"><CreditCard className="h-4 w-4" />{t("depositInstantTitle")}</p>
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
                    disabled={checkoutMutation.isPending || !Number(depAmount) || Number(depAmount) < MIN_DEPOSIT}
                    onClick={() => checkoutMutation.mutate()}
                  >
                    {checkoutMutation.isPending ? t("depositing") : t("depositPayCard")}
                  </Button>
                </div>
                <p className="text-[11px] text-muted-foreground">{t("depositInstantNote")}</p>
              </div>
              {WALLET_SOON && soonBanner}
              <fieldset disabled={WALLET_SOON} className="space-y-4">
              <p className="text-xs text-muted-foreground">{t("depositInAppNote")}</p>
              <div className="grid grid-cols-3 gap-2">
                {DEPOSIT_PACKS.map((pack) => (
                  <button
                    key={pack.usd}
                    onClick={() => setDepAmount(String(pack.usd))}
                    className={cn(
                      "relative flex flex-col items-center gap-1 rounded-xl border px-3 py-4 text-center transition-all hover:border-primary/50 hover:bg-primary/5",
                      depAmount === String(pack.usd) || (pack.popular && !depAmount)
                        ? "border-primary/50 bg-primary/10"
                        : "border-border/60 bg-card/50",
                    )}
                  >
                    {pack.popular && (
                      <span className="absolute -top-2 rounded-full bg-primary px-2 py-0.5 text-[9px] font-bold text-primary-foreground">
                        BEST
                      </span>
                    )}
                    {/* P79 — plain USD: the old INSP coin glyph is gone and the
                        credited amount equals the paid amount (1:1) */}
                    <span className="font-number text-lg font-bold">${pack.usd}</span>
                    <span className="text-[11px] text-muted-foreground">USD</span>
                  </button>
                ))}
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("depositAmount")} (min ${MIN_DEPOSIT})</label>
                <Input
                  type="number"
                  min={MIN_DEPOSIT}
                  value={depAmount}
                  onChange={(e) => setDepAmount(e.target.value)}
                  placeholder="10"
                  className="h-11 rounded-xl"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("withdrawMethod")}</label>
                <Select value={depMethod} onValueChange={setDepMethod}>
                  <SelectTrigger className="h-11 rounded-xl"><SelectValue /></SelectTrigger>
                  <SelectContent className="glass-panel border-border/60">
                    <SelectItem value="crypto">{t("depositMethodCrypto")}</SelectItem>
                    <SelectItem value="other">{t("depositMethodOther")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("depositDetailsLabel")}</label>
                <Input
                  value={depDetails}
                  onChange={(e) => setDepDetails(e.target.value)}
                  placeholder={t("depositDetailsPlaceholder")}
                  maxLength={300}
                  className="h-11 rounded-xl"
                />
              </div>
              <Button
                size="lg"
                className="w-full rounded-xl font-semibold"
                disabled={
                  depositMutation.isPending ||
                  !Number(depAmount) ||
                  Number(depAmount) < MIN_DEPOSIT ||
                  !depDetails.trim()
                }
                onClick={() => depositMutation.mutate()}
              >
                {depositMutation.isPending ? t("depositing") : <><Clock className="mr-2 h-5 w-5" />{t("depositRequestButton")}</>}
              </Button>
              <p className="text-center text-[11px] text-muted-foreground">{t("depositProcessNote")}</p>
              </fieldset>

              {/* last 10 deposit requests with their status */}
              {deposits.length > 0 && (
                <div className="space-y-2 border-t border-border/40 pt-3">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{t("depositHistory")}</p>
                    <Button variant="outline" size="sm" className="h-7 rounded-full px-2 text-[10px]" onClick={openDepositHistory}>{t("withdrawShow")}</Button>
                  </div>
                  {deposits.slice(0, 5).map((request) => (
                    <div key={request.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/50 bg-card/50 px-3 py-2">
                      <div>
                        <p className="font-number text-sm font-bold text-amber-400">{formatUsdAmount(request.amount)}</p>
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

        {/* Withdraw */}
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
                    <SelectItem value="crypto">{t("methodCrypto")}</SelectItem>
                    <SelectItem value="telegram">{t("methodTelegram")}</SelectItem>
                    <SelectItem value="other">{t("methodOther")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("withdrawDetails")}</label>
                <Input
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  placeholder={t("withdrawDetailsPlaceholder")}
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
                {withdrawMutation.isPending ? t("withdrawing") : <><Clock className="mr-2 h-5 w-5" />{t("withdrawRequestButton")}</>}
              </Button>
              <p className="text-center text-[11px] text-muted-foreground">{t("withdrawProcessNote")}</p>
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
                  <p className="font-number text-sm font-bold text-amber-400">{formatUsdAmount(request.amount)}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {request.methodLabel} · {new Date(request.at).toLocaleDateString()}
                  </p>
                </div>
                <Badge variant="outline" className={cn("rounded-full text-[10px] font-bold uppercase", STATUS_STYLES[request.status])}>
                  {t(`status${request.status.charAt(0).toUpperCase()}${request.status.slice(1)}`)}
                </Badge>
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
                <p className="text-sm font-bold">{p.kind === "prop" ? t("purchaseHistoryTitle") : t("depositTitle")}</p>
                <p className="text-[11px] text-muted-foreground">
                  {formatUsdAmount(Number(p.amountUsd) || 0)} · 402pay · {p.reference?.slice(0, 18)} · {p.createdAt ? new Date(p.createdAt).toLocaleDateString() : ""}
                </p>
              </div>
              <Badge variant="outline" className={cn("rounded-full text-[10px] font-bold uppercase", STATUS_STYLES[p.status || "pending"])}>
                {t(`status${String(p.status || "pending").charAt(0).toUpperCase()}${String(p.status || "pending").slice(1)}`) || String(p.status)}
              </Badge>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
