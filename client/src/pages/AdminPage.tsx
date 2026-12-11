import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ShieldCheck, Coins, PackageOpen, Send, Clock, CheckCircle2, XCircle, RefreshCw, Wallet, ArrowDownToLine, Crown, UserRoundPen, Box, Trash2, Briefcase, LayoutDashboard, History, Headset, Zap, CreditCard, Activity, Check, ImageUp, Headphones } from "lucide-react";
import { PropFirmAdmin } from "@/components/admin/PropFirmAdmin";
import { invalidateHistRangeCache } from "@/lib/market-data";
import { PlatformAdmin } from "@/components/admin/PlatformAdmin";
import { SupportInbox } from "@/components/admin/SupportInbox";
import { formatUsdAmount } from "@shared/wallet";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
// PHASE 101 — partner program management (applications/partners/withdrawals)
import { PartnersAdmin } from "@/components/admin/PartnersAdmin";
import { Users2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";
import { authedFetch } from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";
import { useUserProfile } from "@/hooks/use-premium";
import { useCustomCases, useEconomyInvalidator } from "@/hooks/use-economy";
import { ALL_FRAGMENTS, CASES, RARITY_META, type CaseType } from "@shared/fragments";
import { cn } from "@/lib/utils";

interface Withdrawal {
  id: string;
  uid: string;
  amount: number;
  methodLabel: string;
  details: string;
  status: string;
  at: number;
  settledAt?: number; // P150 — settlement (refund/payout record) completed
}

interface DepositReq {
  id: string;
  uid: string;
  amount: number;
  methodLabel: string;
  details: string;
  status: string;
  at: number;
  /** P134 — P2P request enrichment (username/receipt/plan/note/reference) */
  kind?: "deposit" | "prop" | null;
  /** P135 — the challenge snapshot when kind === "prop" */
  prop?: { label?: string; size?: number } | null;
  orderId?: string | null;
  username?: string | null;
  reference?: string | null;
  plan?: "visa" | "uzcard" | null;
  receiptId?: string | null;
  note?: string | null;
  reason?: string | null;
  processedAt?: number | null;
  processedBy?: string | null;
  transactionRef?: string | null;
}

const STATUS_STYLES: Record<string, string> = {
  pending: "bg-amber-500/15 text-amber-400 border-amber-500/30",
  paid: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  rejected: "bg-red-500/15 text-red-400 border-red-500/30",
};

/** Case factory — the drop-pool catalog: every existing fragment of the three
 *  real cases (5k$ / 10k$ / 25k$, 9 pieces each = 27), grouped by source case.
 *  Ids/names come straight from the shared catalog, never renamed here. */
const CATALOG_GROUPS: { key: CaseType; label: string }[] = [
  { key: "inspire", label: "5k$ — Inspire Case" },
  { key: "gold", label: "10k$ — Gold Case" },
  { key: "trading", label: "25k$ — Trading Case" },
];

export default function AdminPage() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const { user } = useAuth();
  const { data: ownerProfile, refetch: refetchOwnerProfile } = useUserProfile();

  // Gift form
  const [target, setTarget] = useState("");
  const [giftCoins, setGiftCoins] = useState("");
  const [giftCases, setGiftCases] = useState("");

  // Owner panel — spawn cases for yourself + claim any username
  const [spawnCases, setSpawnCases] = useState("");
  const [spawnGold, setSpawnGold] = useState("");
  const [spawnTrading, setSpawnTrading] = useState("");
  const [spawnCoins, setSpawnCoins] = useState("");
  const [vipTarget, setVipTarget] = useState("");
  // P64R4 user request — the owner chooses the grant duration explicitly:
  // monthly = 30 days, yearly = 365 days, permanent = open-ended (legacy).
  const [vipPlan, setVipPlan] = useState<"monthly" | "yearly" | "permanent">("monthly");
  const [claimName, setClaimName] = useState("");
  const [histBusy, setHistBusy] = useState(false);
  const [histLog, setHistLog] = useState("");
  const [histCoverage, setHistCoverage] = useState("");
  // P88 §12 — feed diagnostics (admin-only): recorder freshness, newest M1,
  // health class, gap counts, bid↔spot offset, per-TF coverage
  const [feedDiag, setFeedDiag] = useState("");
  const [feedDiagBusy, setFeedDiagBusy] = useState(false);
  // P78b — resumable deep-fill loop: symbol choice + a stop flag the async
  // loop checks between batches (progress persists server-side, so a stop
  // or a page reload never loses the walk cursor).
  const [histSymbol, setHistSymbol] = useState<"XAUUSD">("XAUUSD"); // P90.5 — silver removed
  const histStopRef = useRef(false);

  // Case factory — create custom cases, grant cases of any type
  const { data: customCases } = useCustomCases();
  const invalidateEconomy = useEconomyInvalidator();
  const [newCaseName, setNewCaseName] = useState("");
  const [caseWeights, setCaseWeights] = useState<Record<string, string>>({});
  // P75 — optional copy count per fragment: "25k$ 9" ×9 puts nine copies of
  // the piece into the pool (the roll normalizes weights, qty = exact share)
  const [caseQty, setCaseQty] = useState<Record<string, string>>({});
  const [grantCaseId, setGrantCaseId] = useState("");
  const [grantTarget, setGrantTarget] = useState("");
  const [grantCount, setGrantCount] = useState("1");

  // Withdrawals
  const [withdrawals, setWithdrawals] = useState<Withdrawal[]>([]);
  const [loadingList, setLoadingList] = useState(false);

  // Deposits (in-app requests)
  const [deposits, setDepositsList] = useState<DepositReq[]>([]);
  const [loadingDeposits, setLoadingDeposits] = useState(false);

  // P84 §6 — payments (paymentIndex mirror + joined challenge config + fees)
  interface AdminPayment {
    id: string;
    uid?: string;
    username?: string | null;
    kind?: string;
    label?: string;
    amountUsd?: number;
    status?: string;
    payWith?: string;
    reference?: string;
    providerPaymentId?: string | null;
    providerFeeUsd?: number;
    providerTransactionFeeUsd?: number;
    netSettlementUsd?: number;
    customerFeeUsd?: number;
    feePayer?: string;
    webhookAmountUsd?: number;
    webhookCurrency?: string;
    accountId?: string | null;
    burnAfterPayout?: boolean;
    challenge?: { typeId?: string | null; name?: string | null; leverage?: number | null; rules?: Record<string, unknown> | null };
    createdAt?: number;
  }
  const [payments, setPayments] = useState<AdminPayment[]>([]);
  const [loadingPayments, setLoadingPayments] = useState(false);
  const [expandedPayment, setExpandedPayment] = useState<string | null>(null);
  const loadPayments = async () => {
    setLoadingPayments(true);
    try {
      const res = await authedFetch<{ ok?: boolean; payments?: AdminPayment[] }>("/api/admin?action=payment-orders");
      setPayments(res.payments || []);
    } catch (error: any) {
      toast({ title: t("serverError"), description: String(error?.message || ""), variant: "destructive" });
    } finally {
      setLoadingPayments(false);
    }
  };

  const giftMutation = useMutation({
    mutationFn: async () => {
      const payload: Record<string, unknown> = {
        coins: Number(giftCoins) || 0,
        cases: Number(giftCases) || 0,
      };
      const trimmed = target.trim();
      if (trimmed.includes("@")) payload.username = trimmed.replace("@", "").toLowerCase();
      else payload.uid = trimmed;
      return authedFetch("/api/admin?action=gift", payload);
    },
    onSuccess: () => {
      toast({ title: t("giftSent"), description: `@${target.replace("@", "")}` });
      setGiftCoins("");
      setGiftCases("");
    },
    onError: ownerErrorToast,
  });

  const loadWithdrawals = async () => {
    setLoadingList(true);
    try {
      const res = await authedFetch("/api/admin?action=withdrawals");
      setWithdrawals(res.withdrawals || []);
    } catch (error: any) {
      toast({ title: t("serverError"), description: String(error?.message || ""), variant: "destructive" });
    } finally {
      setLoadingList(false);
    }
  };

  // Case factory — create / delete / grant (owner only, server validates)
  const createCaseMutation = useMutation({
    mutationFn: async () => {
      const fragments = Object.entries(caseWeights)
        .map(([id, weight]) => ({ id, weight: Number(weight) || 0, qty: Math.max(1, Math.floor(Number(caseQty[id]) || 1)) }))
        .filter((row) => row.weight > 0);
      return authedFetch("/api/admin?action=caseCreate", { name: newCaseName.trim(), fragments });
    },
    onSuccess: () => {
      toast({ title: t("adminCaseCreated") });
      setNewCaseName("");
      setCaseWeights({});
      setCaseQty({});
      invalidateEconomy();
    },
    onError: ownerErrorToast,
  });

  const deleteCaseMutation = useMutation({
    mutationFn: async (caseId: string) => authedFetch("/api/admin?action=caseDelete", { caseId }),
    onSuccess: () => {
      toast({ title: t("adminCaseDeleted") });
      invalidateEconomy();
    },
    onError: ownerErrorToast,
  });

  const grantCaseMutation = useMutation({
    mutationFn: async () => {
      const payload: Record<string, unknown> = { caseId: grantCaseId, count: Number(grantCount) || 1 };
      const trimmed = grantTarget.trim();
      if (trimmed.includes("@")) payload.username = trimmed.replace("@", "").toLowerCase();
      else payload.uid = trimmed;
      return authedFetch("/api/admin?action=caseGrant", payload);
    },
    onSuccess: () => {
      toast({ title: t("adminCaseGranted") });
      setGrantTarget("");
      setGrantCount("1");
      invalidateEconomy();
    },
    onError: ownerErrorToast,
  });

  const pickedFragments = Object.entries(caseWeights).filter(([, w]) => Number(w) > 0);
  const totalCaseWeight = pickedFragments.reduce((s, [, w]) => s + Number(w), 0);
  // Case factory picker — pool rows in catalog order (5k$ → 10k$ → 25k$).
  // Membership is "explicitly added" (key exists), so a row survives clearing
  // its weight mid-edit; zero-weight rows simply don't count / don't submit.
  const poolRows = ALL_FRAGMENTS
    .filter((f) => caseWeights[f.id] !== undefined)
    .map((f) => ({
      fragment: f,
      qty: Math.max(1, Math.floor(Number(caseQty[f.id]) || 1)),
    }));
  const removeFromPool = (id: string) => {
    setCaseWeights((p) => {
      const next = { ...p };
      delete next[id];
      return next;
    });
    setCaseQty((p) => {
      const next = { ...p };
      delete next[id];
      return next;
    });
  };
  const togglePoolFragment = (id: string) => {
    if (caseWeights[id] !== undefined) removeFromPool(id);
    else setCaseWeights((p) => ({ ...p, [id]: "1" })); // default weight, owner tunes it below
  };

  useEffect(() => {
    loadWithdrawals();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

    // P140 — owner actions surface their ERROR CODE (not a generic toast);
  // the full error lands in devtools for the operator.
  // (function declaration — hoists above the mutations defined earlier)
  function ownerErrorToast(error: any) {
    console.error("[owner-panel]", String(error?.code || "unknown"), error);
    const titles: Record<string, string> = {
      FORBIDDEN: t("errForbidden"),
      ALREADY_PROCESSED: t("errAlreadyProcessed"),
      REASON_REQUIRED: t("errReasonRequired"),
      INVALID_REQUEST: t("errInvalidRequest"),
      INTERNAL: t("errInternal"),
      QUOTA_EXHAUSTED: t("errQuotaExhausted"),
      // P144 — claim/credit non-convergence is RETRYABLE, not a state conflict
      CLAIM_RETRY_EXHAUSTED: t("errRetryShortly"),
      CREDIT_RETRY_EXHAUSTED: t("errRetryShortly"),
      // P150 — a refund that could not be confirmed is RETRYABLE too (the
      // row stays rejected-but-unrefunded and resumable)
      REFUND_RETRY_EXHAUSTED: t("errRetryShortly"),
    };
    toast({ title: titles[String(error?.code || "")] || t("serverError"), description: String(error?.message || ""), variant: "destructive" });
  }

  // P150 — per-row acting state: only THE clicked row shows its spinner and
  // every withdrawal action is disabled while one is in flight (duplicate
  // clicks are impossible while the server-side claim makes them harmless).
  const [actingWd, setActingWd] = useState<string | null>(null);
  const actMutation = useMutation({
    mutationFn: async ({ uid, id, action, reason }: { uid: string; id: string; action: string; reason?: string }) =>
      authedFetch("/api/admin?action=withdrawals", { uid, id, action, reason }),
    onMutate: ({ id }) => setActingWd(id),
    onSettled: () => setActingWd(null),
    onSuccess: (data: any) => {
      // truthful toast: a resume completes an unfinished settlement
      toast({ title: data?.resumed ? t("retrySettlement") : t("withdrawProcessed") });
      loadWithdrawals();
    },
    onError: ownerErrorToast,
  });

  const loadDeposits = async () => {
    setLoadingDeposits(true);
    try {
      const res = await authedFetch("/api/admin?action=deposits");
      setDepositsList(res.deposits || []);
    } catch (error: any) {
      toast({ title: t("serverError"), description: String(error?.message || ""), variant: "destructive" });
    } finally {
      setLoadingDeposits(false);
    }
  };

  useEffect(() => {
    loadDeposits();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // P140 — the gate state and recent server errors are fetched automatically
  // (the diag endpoint is any-auth by design) and rendered as a banner, so a
  // broken owner gate or a failing action is SEEN where the owner works.
  const [autoDiag, setAutoDiag] = useState<{ you: any; unexpected: Array<{ message: string | null; path: string | null }> } | null>(null);
  useEffect(() => {
    authedFetch("/api/admin?action=diag")
      .then((r: any) => setAutoDiag({ you: r?.you || null, unexpected: r?.unexpected || [] }))
      .catch(() => { /* diag is best-effort; never blocks the panel */ });
  }, []);

  // P134 — Deposit Requests panel state: filter, search, receipt inspector,
  // reject-reason dialog, and the support-thread deep link
  const [adminTab, setAdminTab] = useState("gift");
  const [supportUid, setSupportUid] = useState<string | null>(null);
  const [depFilter, setDepFilter] = useState<"all" | "pending" | "approved" | "rejected">("all");
  const [depQuery, setDepQuery] = useState("");
  const [depReceipt, setDepReceipt] = useState<{ dataUrl: string; id: string } | null>(null);
  const [rejectRow, setRejectRow] = useState<{ uid: string; id: string; reference: string } | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  // P139 — withdrawal rejects state their reason too (same dialog as deposits)
  const [wdRejectRow, setWdRejectRow] = useState<{ uid: string; id: string; amount: number } | null>(null);
  const [wdRejectReason, setWdRejectReason] = useState("");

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
      authedFetch("/api/admin?action=deposits", { uid, id, action, reason }),
    onSuccess: (_data, vars) => {
      toast({ title: vars.action === "approve" ? t("depositApproved") : t("depositRejectedToast") });
      setRejectRow(null);
      setRejectReason("");
      loadDeposits();
    },
    onError: ownerErrorToast,
  });

  // PHASE 96 — owner payout queue (pending payout requests across all users)
  // P142 — quota discipline: the queue used to load on EVERY panel mount
  // (~102 Firestore reads even with the Payouts tab never opened). Now:
  // lazy-load on first Payouts-tab open, 45s client freshness, in-flight
  // dedup, a 120s quota backoff that skips AUTO loads (manual refresh is
  // always allowed and forces ?fresh=1) — never a retry storm.
  const [payouts, setPayouts] = useState<any[]>([]);
  const [loadingPayouts, setLoadingPayouts] = useState(false);
  const payoutsCacheRef = useRef<{ at: number; data: any[] } | null>(null);
  const payoutsInflightRef = useRef<Promise<void> | null>(null);
  const payoutsQuotaUntilRef = useRef(0);
  const loadPayouts = async (force = false) => {
    const now = Date.now();
    const cached = payoutsCacheRef.current;
    if (!force && cached && now - cached.at < 45_000) {
      setPayouts(cached.data);
      return;
    }
    if (!force && now < payoutsQuotaUntilRef.current) {
      if (cached) setPayouts(cached.data);
      return;
    }
    if (payoutsInflightRef.current) return payoutsInflightRef.current;
    const run = (async () => {
      setLoadingPayouts(true);
      try {
        const res = await authedFetch(`/api/admin?action=payouts${force ? "&fresh=1" : ""}`);
        const data = res.payouts || [];
        payoutsCacheRef.current = { at: Date.now(), data };
        setPayouts(data);
      } catch (error: any) {
        if (error?.code === "QUOTA_EXHAUSTED") payoutsQuotaUntilRef.current = Date.now() + 120_000;
        ownerErrorToast(error);
      } finally {
        setLoadingPayouts(false);
        payoutsInflightRef.current = null;
      }
    })();
    payoutsInflightRef.current = run;
    return run;
  };

  useEffect(() => {
    if (adminTab === "payouts") void loadPayouts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminTab]);

  const payoutMutation = useMutation({
    mutationFn: async ({ uid, aid, payoutId, action, amountUsd }: { uid: string; aid: string; payoutId: string; action: string; amountUsd?: number }) =>
      authedFetch("/api/admin?action=payouts", { uid, aid, payoutId, action, amountUsd }),
    onSuccess: (_data, vars) => {
      toast({
        title: vars.action === "approve"
          ? `Payout approved — $${vars.amountUsd?.toFixed ? vars.amountUsd.toFixed(2) : ""} credited to the trader's balance`
          : "Payout request rejected",
      });
      loadPayouts(true); // P142 — after an action, bypass the cache
    },
    onError: ownerErrorToast,
  });

  // Owner: unlimited self-spawn of any case type — sell them or give away.
  const spawnMutation = useMutation({
    mutationFn: async () =>
      authedFetch("/api/admin?action=gift", {
        uid: user!.uid,
        coins: Math.floor(Number(spawnCoins) || 0),
        cases: Number(spawnCases) || 0,
        goldCases: Number(spawnGold) || 0,
        tradingCases: Number(spawnTrading) || 0,
        note: "owner spawn",
      }),
    onSuccess: () => {
      toast({ title: t("ownerSpawnDone") });
      setSpawnCases("");
      setSpawnGold("");
      setSpawnTrading("");
      setSpawnCoins("");
    },
    onError: ownerErrorToast,
  });

  // Owner: claim ANY username (even taken / celebrity-style) + CEO badge.
  const claimMutation = useMutation({
    mutationFn: async () => authedFetch("/api/admin?action=set-username", { username: claimName.trim() }),
    onSuccess: () => {
      toast({ title: t("ownerClaimDone"), description: `@${claimName.trim().toLowerCase()}` });
      setClaimName("");
      refetchOwnerProfile();
    },
    onError: ownerErrorToast,
  });

  // Phase 34: the owner grants/revokes VIP membership to ANY user (username
  // or uid) — sets profile.isPremium/premiumPlan/vip server-side.
  const vipMutation = useMutation({
    mutationFn: async ({ vip }: { vip: boolean }) => {
      const trimmed = vipTarget.trim();
      const payload: Record<string, unknown> = { vip, plan: vipPlan };
      if (trimmed.includes("@")) payload.username = trimmed.replace("@", "").toLowerCase();
      else payload.uid = trimmed;
      return authedFetch("/api/admin?action=grant-vip", payload);
    },
    onSuccess: (_d, vars) => {
      // P64R4 — the toast states WHICH plan was granted and for how long
      const label = vipPlan === "monthly" ? "Monthly · 30 days" : vipPlan === "yearly" ? "Yearly · 365 days" : "Permanent · no expiry";
      toast({ title: vars.vip ? `${t("grantVipDone")} — ${label}` : t("grantVipRevokedDone") });
      setVipTarget("");
    },
    onError: ownerErrorToast,
  });

  return (
    <div className="container mx-auto max-w-5xl space-y-6 p-4 sm:px-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl">
          <ShieldCheck className="h-6 w-6 text-emerald-400" />
          {t("adminPanel")}
        </h1>
        <p className="text-sm text-muted-foreground">{t("adminSubtitle")}</p>
      </div>

              {/* P140/P141 — the owner gate + recent server errors, always visible.
            RESOURCE_EXHAUSTED entries get a DEDICATED card: service, count,
            latest timestamp and affected operations, with the temporary vs
            plan-limit explanation. */}
        {autoDiag && (autoDiag.you?.resolvedRole == null || (autoDiag.unexpected?.length || 0) > 0) && (() => {
          const all = autoDiag.unexpected || [];
          const isQuota = (r: any) => /RESOURCE_EXHAUSTED|Quota exceeded/i.test(String(r?.message || ""));
          const quotaErrs = all.filter(isQuota);
          const otherErrs = all.filter((r: any) => !isQuota(r));
          const latestQuotaAt = quotaErrs.length ? Math.max(...quotaErrs.map((r: any) => Number(r?.at) || 0)) : 0;
          return (
            <div className="mb-3 space-y-2">
              {autoDiag.you?.resolvedRole == null && (
                <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-300">
                  <p className="font-bold">{t("ownerGateTitle")}</p>
                  <p className="mt-1 leading-relaxed">
                    {t("ownerGateBody")} <span className="font-number">{String(autoDiag.you?.email || autoDiag.you?.uid || "")}</span>
                    {" · "}ADMIN_EMAILS: {autoDiag.you?.adminEmailsConfigured ? "✓" : "✗"}
                    {" · "}listed: {autoDiag.you?.emailListedInEnv ? "✓" : "✗"}
                  </p>
                </div>
              )}
              {quotaErrs.length > 0 && (
                <div className="rounded-xl border border-orange-500/50 bg-orange-500/10 px-4 py-3 text-xs text-orange-300">
                  <p className="font-bold">{t("quotaTitle")} ({quotaErrs.length})</p>
                  <p className="mt-1 leading-relaxed">{t("quotaBody")}</p>
                  <p className="mt-1 leading-relaxed font-number">
                    {latestQuotaAt ? new Date(latestQuotaAt).toLocaleTimeString() : ""} · firestore · gRPC 8
                  </p>
                  {quotaErrs.slice(0, 3).map((r: any, i: number) => (
                    <p key={i} className="mt-0.5 truncate opacity-80">{String(r?.path || "").slice(0, 90)}</p>
                  ))}
                </div>
              )}
              {otherErrs.length > 0 && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
                  <p className="font-bold">{t("ownerErrTitle")} ({otherErrs.length})</p>
                  {otherErrs.slice(0, 3).map((r: any, i: number) => (
                    <p key={i} className="mt-1 truncate leading-relaxed">{String(r?.message || r?.path || "").slice(0, 140)}</p>
                  ))}
                </div>
              )}
            </div>
          );
        })()}
        <Tabs value={adminTab} onValueChange={setAdminTab}>
        <TabsList className="rounded-full">
          <TabsTrigger value="gift" className="gap-1.5 rounded-full"><Send className="h-4 w-4" />{t("giftTab")}</TabsTrigger>
          <TabsTrigger value="deposits" className="gap-1.5 rounded-full"><ArrowDownToLine className="h-4 w-4" />{t("depositsTab")}</TabsTrigger>
          <TabsTrigger value="withdrawals" className="gap-1.5 rounded-full"><Clock className="h-4 w-4" />{t("withdrawalsTab")}</TabsTrigger>
          <TabsTrigger value="payouts" className="gap-1.5 rounded-full"><Wallet className="h-4 w-4" />Payouts{payouts.length ? ` (${payouts.length})` : ""}</TabsTrigger>
          <TabsTrigger value="partners" className="gap-1.5 rounded-full"><Users2 className="h-4 w-4" />Partners</TabsTrigger>
          <TabsTrigger value="payments" className="gap-1.5 rounded-full"><CreditCard className="h-4 w-4" />402pay</TabsTrigger>
          <TabsTrigger value="owner" className="gap-1.5 rounded-full"><Crown className="h-4 w-4" />{t("ownerTab")}</TabsTrigger>
          <TabsTrigger value="cases" className="gap-1.5 rounded-full"><Box className="h-4 w-4" />{t("adminCasesTab")}</TabsTrigger>
          <TabsTrigger value="prop" className="gap-1.5 rounded-full"><Briefcase className="h-4 w-4" />{t("adminPropTab")}</TabsTrigger>
          <TabsTrigger value="platform" className="gap-1.5 rounded-full"><LayoutDashboard className="h-4 w-4" />{t("adminOverviewTab")}</TabsTrigger>
          <TabsTrigger value="diag" className="gap-1.5 rounded-full"><Activity className="h-4 w-4" />Diag</TabsTrigger>
          <TabsTrigger value="support" className="gap-1.5 rounded-full"><Headset className="h-4 w-4" />{t("supportTab")}</TabsTrigger>
        </TabsList>

        {/* Owner — CEO powers */}
        <TabsContent value="owner">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="glass-panel border-amber-500/30">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-lg"><Crown className="h-5 w-5 text-amber-400" />{t("ownerSpawnTitle")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-xs leading-relaxed text-muted-foreground">{t("ownerSpawnHint")}</p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                      <Coins className="h-3.5 w-3.5 text-yellow-500" />USD
                    </label>
                    <Input type="number" min={-2000000} max={2000000} value={spawnCoins} onChange={(e) => setSpawnCoins(e.target.value)} placeholder="±USD" className="h-11 rounded-xl" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                      <PackageOpen className="h-3.5 w-3.5 text-primary" />{t("giftCases")}
                    </label>
                    <Input type="number" min={0} max={1000} value={spawnCases} onChange={(e) => setSpawnCases(e.target.value)} placeholder="0" className="h-11 rounded-xl" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                      <Crown className="h-3.5 w-3.5 text-amber-400" />{t("goldCases")}
                    </label>
                    <Input type="number" min={0} max={1000} value={spawnGold} onChange={(e) => setSpawnGold(e.target.value)} placeholder="0" className="h-11 rounded-xl" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                      <Briefcase className="h-3.5 w-3.5 text-emerald-400" />Trading
                    </label>
                    <Input type="number" min={0} max={1000} value={spawnTrading} onChange={(e) => setSpawnTrading(e.target.value)} placeholder="0" className="h-11 rounded-xl" />
                  </div>
                </div>
                <Button
                  size="lg"
                  className="w-full rounded-xl bg-gradient-to-r from-amber-500 to-yellow-400 font-semibold text-black hover:from-amber-400 hover:to-yellow-300"
                  disabled={spawnMutation.isPending || (!Number(spawnCoins) && !Number(spawnCases) && !Number(spawnGold) && !Number(spawnTrading))}
                  onClick={() => spawnMutation.mutate()}
                >
                  {spawnMutation.isPending ? t("sending") : <><PackageOpen className="mr-2 h-5 w-5" />{t("ownerSpawnButton")}</>}
                </Button>
              </CardContent>
            </Card>

            {/* P74 — level reward requests: user request → owner review → delivered */}
            <RewardRequestsCard />
            {/* Phase 34: grant VIP to any user */}
            <Card className="glass-panel border-violet-500/30">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-lg"><Crown className="h-5 w-5 text-violet-400" />{t("grantVipTitle")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-xs leading-relaxed text-muted-foreground">{t("grantVipHint")}</p>
                <Input
                  value={vipTarget}
                  onChange={(e) => setVipTarget(e.target.value)}
                  placeholder="username or firebase-uid"
                  className="h-11 rounded-xl"
                />
                {/* P64R4 — grant duration selector (monthly/yearly/permanent) */}
                <div className="grid grid-cols-3 gap-2">
                  {(["monthly", "yearly", "permanent"] as const).map((pl) => (
                    <button
                      key={pl}
                      type="button"
                      onClick={() => setVipPlan(pl)}
                      className={cn(
                        "rounded-xl border px-2 py-2 text-center transition-colors",
                        vipPlan === pl
                          ? "border-violet-500/70 bg-violet-500/15 text-violet-200"
                          : "border-border/60 text-muted-foreground hover:bg-muted/40",
                      )}
                    >
                      <span className="block text-xs font-semibold">{pl === "monthly" ? "Monthly" : pl === "yearly" ? "Yearly" : "Permanent"}</span>
                      <span className="block text-[9px] opacity-70">{pl === "monthly" ? "30 days" : pl === "yearly" ? "365 days" : "no expiry"}</span>
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Button
                    size="lg"
                    className="rounded-xl bg-gradient-to-r from-violet-500 to-purple-400 font-semibold text-white hover:from-violet-400 hover:to-purple-300"
                    disabled={vipMutation.isPending || !vipTarget.trim()}
                    onClick={() => vipMutation.mutate({ vip: true })}
                  >
                    {vipMutation.isPending ? t("sending") : <><Crown className="mr-2 h-5 w-5" />{t("grantVipButton")}</>}
                  </Button>
                  <Button
                    size="lg"
                    variant="outline"
                    className="rounded-xl border-violet-500/40 text-violet-300 hover:bg-violet-500/10"
                    disabled={vipMutation.isPending || !vipTarget.trim()}
                    onClick={() => vipMutation.mutate({ vip: false })}
                  >
                    {t("grantVipRevoke")}
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card className="glass-panel border-amber-500/30">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-lg"><UserRoundPen className="h-5 w-5 text-amber-400" />{t("ownerClaimTitle")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-xs leading-relaxed text-muted-foreground">{t("ownerClaimHint")}</p>
                {/* Telegram-collectible style: every handle the owner holds */}
                {Object.keys(ownerProfile?.usernames || {}).length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(ownerProfile?.usernames || {}).map(([key, v]) => (
                      <span
                        key={key}
                        className={
                          key === ownerProfile?.username?.toLowerCase()
                            ? "inline-flex items-center rounded-full border border-amber-500/50 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300"
                            : "inline-flex items-center rounded-full border border-border/60 bg-card/50 px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground"
                        }
                      >
                        @{v?.username || key}
                      </span>
                    ))}
                  </div>
                )}
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">{t("ownerClaimLabel")}</label>
                  <Input
                    value={claimName}
                    onChange={(e) => setClaimName(e.target.value.replace(/[^a-zA-Z0-9_]/g, "").slice(0, 20))}
                    placeholder="CEO"
                    className="h-11 rounded-xl"
                  />
                </div>
                <Button
                  size="lg"
                  className="w-full rounded-xl bg-gradient-to-r from-amber-500 to-yellow-400 font-semibold text-black hover:from-amber-400 hover:to-yellow-300"
                  disabled={claimMutation.isPending || claimName.trim().length < 3}
                  onClick={() => claimMutation.mutate()}
                >
                  {claimMutation.isPending ? t("sending") : <><Crown className="mr-2 h-5 w-5" />{t("ownerClaimButton")}</>}
                </Button>
                <p className="text-[11px] leading-relaxed text-muted-foreground">{t("ownerCeoNote")}</p>
              </CardContent>
            </Card>

            {/* Phase 30/78b — XAUUSD/XAGUSD history deep fill: a LOOP of small
                resumable batches. Root cause of the old "Request timed out
                after 15000ms": one request ran up to ~240 day files / 18 s —
                longer than the client fetch timeout and the serverless wall
                clock. Now every batch is bounded (~8 day files, ≤7 s server
                budget) and the admin UI loops it with live progress. The
                server cursor (histState) persists after EVERY batch, so
                stopping, cooldowns or reloads always resume — never restart. */}
            <Card className="glass-panel border-amber-500/30 lg:col-span-2">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-lg"><History className="h-5 w-5 text-amber-400" />History deep fill (XAUUSD / XAGUSD)</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Auto-batch mode: bounded ~8-day-file steps loop until the window is covered (or you press Stop). Progress is stored server-side after every batch — re-running continues from the cursor. Dukascopy-empty weekdays are repaired from AlgoSpecial in the same batches (per-day provider tags, no mixing).
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex overflow-hidden rounded-lg border border-amber-500/40">
                    {(["XAUUSD"] as const).map((s) => (
                      <button
                        key={s}
                        disabled={histBusy}
                        onClick={() => setHistSymbol(s)}
                        className={cn("px-3 py-1.5 text-xs font-bold transition-colors", histSymbol === s ? "bg-amber-500 text-black" : "text-muted-foreground hover:text-foreground")}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                  <Button
                    size="sm"
                    className="rounded-xl bg-gradient-to-r from-amber-500 to-yellow-400 font-semibold text-black hover:from-amber-400 hover:to-yellow-300"
                    disabled={histBusy}
                    onClick={async () => {
                      setHistBusy(true);
                      histStopRef.current = false;
                      const sym = histSymbol;
                      let batches = 0, written = 0, errors = 0;
                      let oldest: number | null = null;
                      let done = false;
                      setHistLog("");
                      const log = (line: string) => setHistLog((prev) => (prev ? `${prev}\n${line}` : line));
                      try {
                        while (batches < 40 && !histStopRef.current && !done) {
                          batches++;
                          try {
                            const step = await authedFetch<any>("/api/quotes?action=backfill-metals", { symbol: sym, tf: "1m" }, { timeoutMs: 25000 });
                            if (step?.reason === "cooldown") {
                              await new Promise((r) => setTimeout(r, ((step?.retryInSec ?? 3) + 1) * 1000));
                              batches--; // the gate fired — this iteration didn't run a batch
                              continue;
                            }
                            written += Number(step?.written) || 0;
                            if (step?.oldest != null) oldest = step.oldest;
                            if (step?.ok === false || step?.error) errors++;
                            // P115-CPU §4 — written shards invalidate the
                            // client hist cache so repaired days show up
                            if (Number(step?.written) > 0) invalidateHistRangeCache(sym);
                            log(`batch ${batches}: ${step?.ok === false ? "FAILED" : "ok"} · provider ${step?.provider || "?"} · written ${step?.written ?? 0} · oldest ${step?.oldest ? new Date(step.oldest * 1000).toISOString().slice(0, 10) : "—"}${step?.error ? ` · ${step.error}` : ""}${step?.note ? ` · ${step.note}` : ""}`);
                            if (step?.done || step?.ok === false) done = true;
                          } catch (e) {
                            errors++;
                            log(`batch ${batches}: FAILED · ${e instanceof Error ? e.message : "network"}`);
                            if (batches >= 3 && errors >= batches) { log("stopping — every batch failed (provider unreachable?)"); done = true; }
                          }
                        }
                        if (histStopRef.current) log(`stopped by you after ${batches} batches · cursor resumes next run`);
                        const cov = await authedFetch<any>(`/api/quotes?action=hist-status&symbol=${sym}&tfs=1m,1h,1d`, undefined, { timeoutMs: 20000 });
                        const rows = (cov?.rows || []).map((r: any) => `${r.tf}: ${r.candleCount} candles, earliest ${r.earliest ? new Date(r.earliest * 1000).toISOString().slice(0, 10) : "—"}`).join(" · ");
                        setHistCoverage(`${sym} — ${rows || "no coverage rows"} · this run: ${batches} batches, +${written} candles, ${errors} errors`);
                      } catch (e) {
                        setHistCoverage(`coverage read failed: ${e instanceof Error ? e.message : "network"}`);
                      }
                      setHistBusy(false);
                    }}
                  >
                    {histBusy ? "Batching…" : `Run deep fill (${histSymbol}) · auto-batch`}
                  </Button>
                  {histBusy && (
                    <Button size="sm" variant="outline" className="rounded-xl" onClick={() => { histStopRef.current = true; }}>
                      Stop
                    </Button>
                  )}
                </div>
                {histLog && <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-emerald-400">{histLog}</pre>}
                {histCoverage && <p className="font-mono text-[11px] leading-relaxed text-amber-300">{histCoverage}</p>}
              </CardContent>
            </Card>

            {/* PHASE 88 §12 — admin-only XAUUSD feed diagnostics */}
            <Card className="glass-panel border-border/50">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Activity className="h-4 w-4 text-sky-400" />XAUUSD feed diagnostics
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  {["XAUUSD"].map((sym) => (
                    <Button
                      key={sym}
                      size="sm"
                      variant="outline"
                      className="rounded-xl"
                      disabled={feedDiagBusy}
                      onClick={async () => {
                        setFeedDiagBusy(true);
                        setFeedDiag("");
                        try {
                          const d = await authedFetch<any>(`/api/quotes?action=feed-diag&symbol=${sym}`, undefined, { timeoutMs: 20000 });
                          if (!d?.ok) { setFeedDiag(`${sym}: ${d?.error || "diagnostics unavailable"}`); return; }
                          const nc = d.newestCandle;
                          const lines = [
                            `${sym} · provider: ${d.provider}`,
                            `freshness: ${d.freshness?.health?.toUpperCase?.() || "?"}${d.freshness?.delaySec != null ? ` · ${d.freshness.delaySec}s behind the forming minute` : ""}`,
                            `recorder: sampleAge ${d.recorder?.sampleAgeSec ?? "—"}s · fails ${d.recorder?.fails ?? 0}${d.recorder?.lastError ? ` · lastError: ${d.recorder.lastError}` : ""}`,
                            `newest M1: ${nc ? `${new Date(nc.t * 1000).toISOString().slice(5, 16).replace("T", " ")} UTC · O ${nc.o} H ${nc.h} L ${nc.l} C ${nc.c} · ${nc.s} samples` : "none"}`,
                            `gaps: ${d.gaps?.coveredMinutes ?? 0} stored minutes · ${d.gaps?.missingOpenSessionMinutes ?? 0} missing OPEN-session minutes`,
                            d.bidSpotOffset ? `bid↔spot offset: mean ${Number(d.bidSpotOffset.mean).toFixed(2)} (n=${d.bidSpotOffset.n})` : "bid↔spot offset: not measured yet",
                            ...(d.coverage || []).map((r: any) => `coverage ${r.tf}: ${r.candleCount} candles · earliest ${r.earliest ? new Date(r.earliest * 1000).toISOString().slice(0, 10) : "—"}`),
                          ];
                          setFeedDiag(lines.join("\n"));
                        } catch (e) {
                          setFeedDiag(`diagnostics failed: ${e instanceof Error ? e.message : "network"}`);
                        } finally {
                          setFeedDiagBusy(false);
                        }
                      }}
                    >
                      {feedDiagBusy ? "Reading…" : `Diagnose ${sym}`}
                    </Button>
                  ))}
                </div>
                {feedDiag && <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-sky-300">{feedDiag}</pre>}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Case factory — create custom cases, grant any case type */}
        <TabsContent value="cases">
          <div className="grid gap-4 lg:grid-cols-2">
            {/* create */}
            <Card className="glass-panel border-sky-500/30">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-lg"><Box className="h-5 w-5 text-sky-400" />{t("adminCaseCreateTitle")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-xs leading-relaxed text-muted-foreground">{t("adminCaseCreateHint")}</p>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">{t("adminCaseName")}</label>
                  <Input
                    value={newCaseName}
                    onChange={(e) => setNewCaseName(e.target.value.slice(0, 40))}
                    placeholder={t("adminCaseNamePlaceholder")}
                    className="h-11 rounded-xl"
                  />
                </div>
                {/* Fragment catalog — all 27 existing pieces, grouped by source
                    case (5k$ / 10k$ / 25k$). Click adds to the pool with a
                    default weight of 1; click again removes. */}
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">Fragment catalog — click a piece to add or remove it</label>
                  <div className="max-h-64 space-y-2 overflow-y-auto rounded-xl border border-border/50 bg-card/40 p-2">
                    {CATALOG_GROUPS.map((group) => (
                      <div key={group.key} className="space-y-1">
                        <p className="px-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{group.label}</p>
                        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                          {CASES[group.key].fragments.map((f) => {
                            const inPool = caseWeights[f.id] !== undefined;
                            const meta = RARITY_META[f.rarity];
                            return (
                              <button
                                key={f.id}
                                type="button"
                                onClick={() => togglePoolFragment(f.id)}
                                title={`${f.name} — ${meta.label}`}
                                aria-pressed={inPool}
                                aria-label={`${f.name} (${meta.label})`}
                                className={cn(
                                  "flex items-center justify-between gap-1 rounded-lg border px-2 py-1.5 text-left transition-colors",
                                  inPool ? "border-sky-500/60 bg-sky-500/10" : "border-border/50 hover:bg-white/5",
                                )}
                              >
                                <span className="min-w-0 flex-1 truncate text-[11px] font-semibold">{f.name}</span>
                                <span
                                  className="shrink-0 rounded-full px-1.5 py-px text-[9px] font-bold uppercase tracking-wider"
                                  style={{ backgroundColor: `${meta.color}1f`, color: meta.color }}
                                >
                                  {meta.label}
                                </span>
                                {inPool && <Check className="h-3 w-3 shrink-0 text-sky-400" />}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                {/* Drop pool — the picked fragments with weight / copies inputs */}
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">{t("adminCasePool")}</label>
                  {poolRows.length === 0 ? (
                    <p className="rounded-xl border border-border/50 bg-card/40 px-3 py-2 text-[11px] text-muted-foreground">Pool is empty — add fragments from the catalog above.</p>
                  ) : (
                    <div className="max-h-52 space-y-1 overflow-y-auto rounded-xl border border-border/50 bg-card/40 p-2">
                      {poolRows.map(({ fragment: f, qty }) => {
                        const meta = RARITY_META[f.rarity];
                        return (
                          <div key={f.id} className="flex items-center gap-2 rounded-lg bg-sky-500/10 px-2 py-1">
                            <span className="min-w-0 flex-1 truncate text-xs font-medium">{f.name}</span>
                            <span
                              className="shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider"
                              style={{ backgroundColor: `${meta.color}1f`, color: meta.color }}
                            >
                              {meta.label}
                            </span>
                            <Input
                              type="number"
                              min={0}
                              max={1000}
                              step={0.5}
                              value={caseWeights[f.id] ?? ""}
                              onChange={(e) => setCaseWeights((p) => ({ ...p, [f.id]: e.target.value }))}
                              placeholder="0"
                              className="h-8 w-20 rounded-lg text-xs"
                              aria-label={`${f.name} weight`}
                            />
                            <Input
                              type="number"
                              min={1}
                              max={100}
                              step={1}
                              value={caseQty[f.id] ?? "1"}
                              onChange={(e) => setCaseQty((p) => ({ ...p, [f.id]: e.target.value }))}
                              placeholder="1"
                              className="h-8 w-14 rounded-lg text-xs"
                              aria-label={`${f.name} copies`}
                              title={t("adminCaseCopies")}
                            />
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 shrink-0 rounded-lg text-red-400 hover:text-red-300"
                              disabled={createCaseMutation.isPending}
                              onClick={() => removeFromPool(f.id)}
                              aria-label={`Remove ${f.name} from pool`}
                              title="Remove"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <p className="text-[11px] text-muted-foreground">
                    {t("adminCasePicked").replace("{n}", String(pickedFragments.length))} · {t("adminCaseTotalWeight")}: {totalCaseWeight || "—"}
                    {pickedFragments.length > 0 && <> · {t("adminCaseCopies")}: {pickedFragments.reduce((s, [id]) => s + Math.max(1, Math.floor(Number(caseQty[id]) || 1)), 0)}</>}
                  </p>
                </div>
                <Button
                  size="lg"
                  className="w-full rounded-xl bg-sky-500 font-semibold text-white hover:bg-sky-400"
                  disabled={createCaseMutation.isPending || newCaseName.trim().length < 2 || pickedFragments.length < 1}
                  onClick={() => createCaseMutation.mutate()}
                >
                  <Box className="mr-2 h-5 w-5" />{t("adminCaseCreateBtn")}
                </Button>
              </CardContent>
            </Card>

            <div className="space-y-4">
              {/* existing custom cases */}
              <Card className="glass-panel border-border/50">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-lg"><PackageOpen className="h-5 w-5 text-primary" />{t("adminCaseListTitle")}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {!(customCases ?? []).length ? (
                    <p className="py-2 text-center text-sm text-muted-foreground">{t("adminCaseListEmpty")}</p>
                  ) : (
                    (customCases ?? []).map((def) => (
                      <div key={def.caseId} className="flex items-center justify-between rounded-xl border border-border/50 bg-card/50 px-3 py-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">{def.name}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {def.fragments.length} × fragment · {def.fragments.reduce((s, r) => s + (Number(r.weight) || 0) * Math.max(1, Math.floor(Number((r as any).qty) || 1)), 0)} {t("adminCaseTotalWeight")}
                            {" · "}{t("adminCaseCopies")}: {def.fragments.reduce((s, r) => s + Math.max(1, Math.floor(Number((r as any).qty) || 1)), 0)}
                          </p>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          className="rounded-full text-red-400 hover:text-red-300"
                          disabled={deleteCaseMutation.isPending}
                          onClick={() => deleteCaseMutation.mutate(def.caseId)}
                        >
                          <Trash2 className="mr-1 h-3.5 w-3.5" />{t("adminCaseDelete")}
                        </Button>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              {/* grant any case type */}
              <Card className="glass-panel border-amber-500/30">
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-lg"><Crown className="h-5 w-5 text-amber-400" />{t("adminCaseGrantTitle")}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground">{t("adminCasePickCase")}</label>
                      <Select value={grantCaseId} onValueChange={setGrantCaseId}>
                        <SelectTrigger className="w-full rounded-xl"><SelectValue placeholder={t("adminCasePickCase")} /></SelectTrigger>
                        <SelectContent className="glass-panel border-border/60">
                          <SelectItem value="inspire">{CASES.inspire.name}</SelectItem>
                          <SelectItem value="gold">{CASES.gold.name}</SelectItem>
                          <SelectItem value="trading">{CASES.trading.name}</SelectItem>
                          {(customCases ?? []).map((def) => (
                            <SelectItem key={def.caseId} value={def.caseId}>{def.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-muted-foreground">{t("giftCases")}</label>
                      <Input type="number" min={1} max={1000} value={grantCount} onChange={(e) => setGrantCount(e.target.value)} className="h-11 rounded-xl" />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground">{t("giftTarget")}</label>
                    <Input
                      value={grantTarget}
                      onChange={(e) => setGrantTarget(e.target.value)}
                      placeholder="@username or uid"
                      className="h-11 rounded-xl"
                    />
                  </div>
                  <Button
                    size="lg"
                    className="w-full rounded-xl bg-gradient-to-r from-amber-500 to-yellow-400 font-semibold text-black hover:from-amber-400 hover:to-yellow-300"
                    disabled={grantCaseMutation.isPending || !grantCaseId || !grantTarget.trim()}
                    onClick={() => grantCaseMutation.mutate()}
                  >
                    <Send className="mr-2 h-5 w-5" />{t("adminCaseGrantBtn")}
                  </Button>
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>

        {/* Prop firm — challenge types, assignment, monitoring, audit */}
        <TabsContent value="prop">
          <PropFirmAdmin />
        </TabsContent>

        {/* Phase 7 — platform management (overview, users, monitor, alerts, settings) */}
        <TabsContent value="platform">
          <PlatformAdmin />
        </TabsContent>

        {/* Phase 60 Task 4 — per-user private support inbox (owner view) */}
        <TabsContent value="support">
          <SupportInbox initialUid={supportUid} />
        </TabsContent>

        {/* Gift */}
        <TabsContent value="gift">
          <Card className="glass-panel border-border/50">
            <CardHeader className="pb-3">
              <CardTitle className="text-lg">{t("giftTitle")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("giftTarget")}</label>
                <Input
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  placeholder="username or firebase-uid"
                  className="h-11 rounded-xl"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <Coins className="h-3.5 w-3.5 text-amber-400" />{t("giftCoins")}
                  </label>
                  <Input
                    type="number"
                    min={0}
                    value={giftCoins}
                    onChange={(e) => setGiftCoins(e.target.value)}
                    placeholder="0"
                    className="h-11 rounded-xl"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <PackageOpen className="h-3.5 w-3.5 text-primary" />{t("giftCases")}
                  </label>
                  <Input
                    type="number"
                    min={0}
                    value={giftCases}
                    onChange={(e) => setGiftCases(e.target.value)}
                    placeholder="0"
                    className="h-11 rounded-xl"
                  />
                </div>
              </div>
              <Button
                size="lg"
                className="w-full rounded-xl font-semibold"
                disabled={giftMutation.isPending || (!Number(giftCoins) && !Number(giftCases)) || !target.trim()}
                onClick={() => giftMutation.mutate()}
              >
                {giftMutation.isPending ? t("sending") : <><Send className="mr-2 h-5 w-5" />{t("giftSend")}</>}
              </Button>
              <p className="text-center text-[11px] text-muted-foreground">{t("giftNote")}</p>
            </CardContent>
          </Card>
        </TabsContent>

        {/* P134 — Deposit Requests (manual P2P / bank card transfer queue) */}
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
                        {d.methodLabel}{d.plan ? ` · ${d.plan === "visa" ? "Visa" : "Uzcard"}` : ""}{d.kind === "prop" ? ` · ${t("p2pPropBadge")}${d.prop?.label ? ` (${d.prop.label})` : ""}` : ""} · {d.username ? `@${d.username}` : `uid ${d.uid.slice(0, 8)}…`}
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
                      <Button size="sm" variant="outline" className="h-8 gap-1 rounded-full" onClick={() => d.receiptId && void openDepReceipt(d.receiptId)}>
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

        {/* P134 — reject-reason dialog (a rejection ALWAYS states why) */}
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

        {/* P139 — withdrawal reject-reason dialog (same honesty rule as deposits) */}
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
        <TabsContent value="payouts">
          <Card className="glass-panel border-border/50">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-lg">Prop payout requests — approve credits the trader&apos;s site balance</CardTitle>
                <Button variant="outline" size="sm" className="gap-1.5 rounded-full" onClick={() => loadPayouts(true)} disabled={loadingPayouts}>
                  <RefreshCw className={cn("h-3.5 w-3.5", loadingPayouts && "animate-spin")} />
                  {t("refresh")}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {!payouts.length && !loadingPayouts && (
                <p className="py-6 text-center text-sm text-muted-foreground">No open payout requests.</p>
              )}
              {payouts.map((d) => (
                <div key={d.payoutId + d.uid} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/50 bg-card/50 px-4 py-3">
                  <div className="min-w-0">
                    <p className="font-number text-sm font-bold text-amber-400">
                      ${Number(d.amountUsd).toFixed(2)}
                      <span className="ml-2 text-[11px] font-normal text-muted-foreground">
                        {d.kind === "instant" ? "Instant" : d.kind === "1step" ? "1-Step" : d.kind === "2step" ? "2-Step" : "Custom"} ·
                        acct {String(d.aid || "").slice(0, 8)}… ·
                        {d.trader?.email || d.trader?.name || `uid ${String(d.uid).slice(0, 8)}…`}
                      </span>
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      realized ${Number(d.snapshot?.realizedProfit || 0).toFixed(2)} · split {Number(d.snapshot?.splitPct || 0)}% ·
                      {" "}{d.snapshot?.burnAfterPayout ? "Burn after payout" : "Kept after payout"} ·
                      {" "}{new Date(Number(d.createdAt)).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className={cn("rounded-full text-[10px] font-bold uppercase", STATUS_STYLES[d.status] || "")}>
                      {d.status}
                    </Badge>
                    <Button
                      size="sm"
                      className="h-8 gap-1 rounded-full bg-emerald-600 text-white hover:bg-emerald-500"
                      disabled={payoutMutation.isPending}
                      onClick={() => payoutMutation.mutate({ uid: d.uid, aid: d.aid, payoutId: d.payoutId, action: "approve", amountUsd: Number(d.amountUsd) })}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />Approve → balance
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 gap-1 rounded-full border-red-500/40 text-red-400 hover:bg-red-500/10"
                      disabled={payoutMutation.isPending}
                      onClick={() => payoutMutation.mutate({ uid: d.uid, aid: d.aid, payoutId: d.payoutId, action: "reject", amountUsd: Number(d.amountUsd) })}
                    >
                      <XCircle className="h-3.5 w-3.5" />{t("reject") || "Reject"}
                    </Button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="withdrawals">
          <Card className="glass-panel border-border/50">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-lg">{t("withdrawalsTitle")}</CardTitle>
                <Button variant="outline" size="sm" className="gap-1.5 rounded-full" onClick={loadWithdrawals} disabled={loadingList}>
                  <RefreshCw className={cn("h-3.5 w-3.5", loadingList && "animate-spin")} />
                  {t("refresh")}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {!withdrawals.length && !loadingList && (
                <p className="py-6 text-center text-sm text-muted-foreground">{t("noWithdrawals")}</p>
              )}
              {withdrawals.map((w) => (
                <div key={w.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/50 bg-card/50 px-4 py-3">
                  <div className="min-w-0">
                    <p className="font-number text-sm font-bold text-amber-400">
                      {w.amount} USD
                      <span className="ml-2 text-[11px] font-normal text-muted-foreground">
                        {w.methodLabel} · uid {w.uid.slice(0, 8)}…
                      </span>
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">{w.details}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className={cn("rounded-full text-[10px] font-bold uppercase", STATUS_STYLES[w.status])}>
                      {w.status}
                    </Badge>
                    {["pending", "processing"].includes(w.status) && (
                      <>
                        <Button
                          size="sm"
                          className="h-8 gap-1 rounded-full bg-emerald-600 text-white hover:bg-emerald-500"
                          disabled={actingWd !== null}
                          onClick={() => actMutation.mutate({ uid: w.uid, id: w.id, action: "paid" })}
                        >
                          <RefreshCw className={cn("h-3.5 w-3.5", actingWd === w.id && "animate-spin")} />{t("markPaid")}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 gap-1 rounded-full border-red-500/40 text-red-400 hover:bg-red-500/10"
                          disabled={actingWd !== null}
                          onClick={() => { setWdRejectRow({ uid: w.uid, id: w.id, amount: w.amount }); setWdRejectReason(""); }}
                        >
                          <XCircle className="h-3.5 w-3.5" />{t("reject")}
                        </Button>
                      </>
                    )}
                    {/* P150 — a PAID/REJECTED row whose settlement (payout
                        record / refund) never confirmed stays actionable:
                        the retry re-runs the guarded, exactly-once settle. */}
                    {["paid", "rejected"].includes(w.status) && !w.settledAt && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 gap-1 rounded-full"
                        disabled={actingWd !== null}
                        onClick={() => actMutation.mutate({ uid: w.uid, id: w.id, action: w.status })}
                      >
                        <RefreshCw className={cn("h-3.5 w-3.5", actingWd === w.id && "animate-spin")} />{t("retrySettlement")}
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        {/* P84 §6 — 402pay payments: order id, user, product + config, fees */}
        <TabsContent value="partners">
          <PartnersAdmin />
        </TabsContent>
        <TabsContent value="payments">
          <Card className="glass-panel border-border/50">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-lg">402pay — {t("purchaseHistoryTitle")}</CardTitle>
                <Button variant="outline" size="sm" className="gap-1.5 rounded-full" onClick={loadPayments} disabled={loadingPayments}>
                  <RefreshCw className={cn("h-3.5 w-3.5", loadingPayments && "animate-spin")} />
                  {t("refresh")}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {!payments.length && !loadingPayments && (
                <p className="py-6 text-center text-sm text-muted-foreground">{t("purchaseHistoryEmpty")}</p>
              )}
              {payments.map((p) => (
                <div key={p.id} className="rounded-xl border border-border/50 bg-card/50 px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <button className="min-w-0 text-left" onClick={() => setExpandedPayment((cur) => (cur === p.id ? null : p.id))}>
                      <p className="text-sm font-bold">
                        {p.label || (p.kind === "deposit" ? t("depositTitle") : "Prop account")}
                        <span className="ml-2 font-number text-[11px] font-normal text-muted-foreground">
                          {formatUsdAmount(Number(p.amountUsd) || 0)}
                          {p.username ? ` · @${p.username}` : p.uid ? ` · ${p.uid.slice(0, 8)}…` : ""}
                        </span>
                      </p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {p.id} · {p.reference || "—"} · {p.createdAt ? new Date(p.createdAt).toLocaleString() : ""}
                      </p>
                    </button>
                    <div className="flex flex-wrap items-center gap-2">
                      {p.providerFeeUsd != null && (
                        <Badge variant="outline" className="rounded-full text-[10px] font-bold">
                          fee {formatUsdAmount(p.providerFeeUsd)} · net {formatUsdAmount(Number(p.netSettlementUsd) || 0)}
                        </Badge>
                      )}
                      {p.feePayer && (
                        <Badge variant="outline" className="rounded-full text-[10px] font-bold uppercase">
                          fee_payer: {p.feePayer}
                        </Badge>
                      )}
                      {p.webhookAmountUsd != null && (
                        <Badge variant="outline" className="rounded-full text-[10px] font-bold text-orange-400">
                          {p.webhookCurrency || "USD"} {formatUsdAmount(p.webhookAmountUsd)}
                        </Badge>
                      )}
                      <Badge variant="outline" className={cn("rounded-full text-[10px] font-bold uppercase", STATUS_STYLES[p.status || "pending"])}>
                        {p.status || "pending"}
                      </Badge>
                    </div>
                  </div>
                  {expandedPayment === p.id && (
                    <div className="mt-2 space-y-1 rounded-lg bg-muted/40 p-3 text-[11px] text-muted-foreground">
                      <p><span className="font-bold text-foreground">Order:</span> {p.id} · {p.kind || "—"} · payWith {p.payWith || "—"}</p>
                      <p><span className="font-bold text-foreground">Provider payment:</span> {p.providerPaymentId || "—"}</p>
                      <p><span className="font-bold text-foreground">Account:</span> {p.accountId || "not created yet"}</p>
                      {p.kind === "prop" && (
                        <p>
                          <span className="font-bold text-foreground">Config:</span>{" "}
                          {p.challenge?.name || "custom"}
                          {p.challenge?.leverage ? ` · x${p.challenge.leverage}` : ""}
                          {p.burnAfterPayout != null ? ` · ${p.burnAfterPayout ? "burn after payout" : "keep (+25%)"}` : ""}
                          {p.challenge?.rules ? ` · ${JSON.stringify(p.challenge.rules)}` : ""}
                        </p>
                      )}
                      <p><span className="font-bold text-foreground">Fee facts:</span> fee_payer {p.feePayer || "n/a"} · provider fee {p.providerFeeUsd != null ? formatUsdAmount(p.providerFeeUsd) : "—"} · transaction fee {p.providerTransactionFeeUsd != null ? formatUsdAmount(p.providerTransactionFeeUsd) : "—"} · net settlement {p.netSettlementUsd != null ? formatUsdAmount(p.netSettlementUsd) : "—"} (reported by 402pay, never estimated)</p>
                    </div>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="diag">
          <ServerDiagCard />
        </TabsContent>
      </Tabs>
    </div>
  );
}

/**
 * PHASE 98 — server diagnostics card (GET ?action=diag, owner only). The P82
 * wrapper logs every uncaught server exception to ledger/api_unexpected_error;
 * until now the owner only saw the generic "Something went wrong" toast with
 * no way to read the actual cause. This card surfaces the newest unexpected
 * errors (path + message + stack) so the failing action is one click away.
 */
function ServerDiagCard() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [rows, setRows] = useState<Array<{ path: string | null; message: string | null; stack: string | null; at: number | null }>>([]);
  const [types, setTypes] = useState<Record<string, number>>({});
  const [you, setYou] = useState<{
    uid: string; email: string | null; role: string | null; resolvedRole?: string | null; adminsFlag: boolean;
    adminEmailsConfigured: boolean; emailListedInEnv: boolean; isFirstEnvEmail: boolean; rtdbOk: boolean;
  } | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const diagMutation = useMutation({
    mutationFn: async () =>
      authedFetch("/api/admin?action=diag") as Promise<{ ok?: boolean; unexpected?: typeof rows; ledgerTypes?: Record<string, number>; you?: NonNullable<typeof you> }>,
    onSuccess: (res) => {
      setYou(res?.you || null);
      setRows(res?.unexpected || []);
      setTypes(res?.ledgerTypes || {});
    },
    onError: (error: any) => {
      toast({ title: t("serverError"), description: String(error?.message || ""), variant: "destructive" });
    },
  });

  // P98.6 — resolvedRole is the UNIFIED gate's answer (adminRoles → owner
  // bootstrap → admins flag → ADMIN_EMAILS); every admin surface now uses it.
  // Older diag payloads lack the field → fall back to the legacy heuristics.
  const gateOk = !!you && (you.resolvedRole ? true : (you.role === "super_admin" || you.adminsFlag || (you.adminEmailsConfigured && you.isFirstEnvEmail)));

  // P98.5 — live 402pay probe: GET /settings/checkout + a fresh card-checkout
  // redirect trace (probe payment canceled, never charged) + guard state.
  const [payProbe, setPayProbe] = useState<Record<string, unknown> | null>(null);
  const payProbeMutation = useMutation({
    mutationFn: async () => authedFetch("/api/admin?action=pay-probe") as Promise<Record<string, unknown>>,
    onSuccess: (res) => setPayProbe(res || {}),
    onError: (error: any) => {
      toast({ title: t("serverError"), description: String(error?.message || ""), variant: "destructive" });
    },
  });
  const sp = (payProbe?.settings as any)?.body || null;
  const sag = (payProbe?.settingsAfterGuard as any)?.body || null;
  const cc = (payProbe?.create as any)?.cardCheckout || null;

  return (
    <Card className="glass-panel border-border/50">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg">
          <Activity className="h-5 w-5 text-sky-400" />
          Server diagnostics — admin gate + unexpected 500s
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" className="rounded-xl" onClick={() => diagMutation.mutate()} disabled={diagMutation.isPending}>
            <RefreshCw className={cn("mr-1.5 h-4 w-4", diagMutation.isPending && "animate-spin")} />
            Run diagnostics
          </Button>
          <Button size="sm" variant="outline" className="rounded-xl" onClick={() => payProbeMutation.mutate()} disabled={payProbeMutation.isPending}>
            <RefreshCw className={cn("mr-1.5 h-4 w-4", payProbeMutation.isPending && "animate-spin")} />
            402pay probe (settings + card route)
          </Button>
        </div>

        {payProbe && (
          <div className="space-y-2 rounded-xl border border-border/60 p-3">
            <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">402pay live probe (P98.5)</p>
            <div className="flex flex-wrap gap-2">
              <Badge variant="outline" className="rounded-full text-[10px] font-bold">
                card_available: {sp?.card_available != null ? String(sp.card_available) : "?"}
              </Badge>
              <Badge variant="outline" className={cn("rounded-full text-[10px] font-bold", Array.isArray(sp?.accepted_rails) && sp.accepted_rails.includes("card") ? "text-emerald-400" : "text-amber-400")}>
                accepted_rails: {Array.isArray(sp?.accepted_rails) ? JSON.stringify(sp.accepted_rails) : "?"}
              </Badge>
              <Badge variant="outline" className="rounded-full text-[10px] font-bold">
                after guard: {Array.isArray(sag?.accepted_rails) ? JSON.stringify(sag.accepted_rails) : "?"}
              </Badge>
              <Badge variant="outline" className="rounded-full text-[10px] font-bold">
                fee_payer: {sp?.fee_payer != null ? String(sp.fee_payer) : "?"}
              </Badge>
              <Badge variant="outline" className="rounded-full text-[10px] font-bold">
                fees_waived: {sp?.fees_waived != null ? String(sp.fees_waived) : "?"}
              </Badge>
              <Badge variant="outline" className={cn("rounded-full text-[10px] font-bold", cc?.redirectTrace?.deadLinkText ? "text-red-400" : "text-emerald-400")}>
                card partner: {cc?.redirectTrace?.finalHost || cc?.redirectTrace?.hops?.map((h: any) => h.location).filter(Boolean).pop() || "no trace"}{cc?.redirectTrace?.deadLinkText ? ' — "no longer supported"' : ""}
              </Badge>
              <Badge variant="outline" className="rounded-full text-[10px] font-bold">
                probe canceled: {String((payProbe?.create as any)?.cancelStatus ?? "?")}
              </Badge>
              <Badge variant="outline" className={cn("rounded-full text-[10px] font-bold", (payProbe?.guard as any)?.cardRouteOk ? "text-emerald-400" : "text-amber-400")}>
                guard cardRouteOk: {String((payProbe?.guard as any)?.cardRouteOk ?? "?")}
              </Badge>
            </div>
            <pre className="max-h-72 overflow-auto rounded-lg bg-card/60 p-2 text-[10px] leading-relaxed">{JSON.stringify(payProbe, null, 2)}</pre>
          </div>
        )}

        {you && (
          <div className="space-y-2 rounded-xl border border-border/60 p-3">
            <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Your admin gate</p>
            <div className="flex flex-wrap gap-2">
              <Badge variant="outline" className="rounded-full text-[10px] font-bold">
                {you.email || "no email"}
              </Badge>
              <Badge variant="outline" className={cn("rounded-full text-[10px] font-bold", you.role ? "text-emerald-400" : "text-red-400")}>
                adminRoles: {you.role || "MISSING"}
              </Badge>
              {you.resolvedRole !== undefined && (
                <Badge variant="outline" className={cn("rounded-full text-[10px] font-bold", you.resolvedRole ? "text-emerald-400" : "text-red-400")}>
                  resolved (gate): {you.resolvedRole || "NONE"}
                </Badge>
              )}
              <Badge variant="outline" className={cn("rounded-full text-[10px] font-bold", you.adminsFlag ? "text-emerald-400" : "text-muted-foreground")}>
                admins flag: {you.adminsFlag ? "yes" : "no"}
              </Badge>
              <Badge variant="outline" className={cn("rounded-full text-[10px] font-bold", you.adminEmailsConfigured ? "text-emerald-400" : "text-red-400")}>
                ADMIN_EMAILS env: {you.adminEmailsConfigured ? "configured" : "NOT CONFIGURED"}
              </Badge>
              <Badge variant="outline" className={cn("rounded-full text-[10px] font-bold", you.emailListedInEnv ? "text-emerald-400" : "text-muted-foreground")}>
                your email listed: {you.emailListedInEnv ? (you.isFirstEnvEmail ? "yes (first → super_admin)" : "yes") : "no"}
              </Badge>
              <Badge variant="outline" className={cn("rounded-full text-[10px] font-bold", you.rtdbOk ? "text-emerald-400" : "text-red-400")}>
                RTDB read: {you.rtdbOk ? "ok" : "FAILING"}
              </Badge>
            </div>
            {!gateOk && (
              <div className="rounded-lg bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-300">
                <p className="font-bold">Why every panel action fails (403):</p>
                <p>
                  The server cannot resolve an admin role for your account. Every owner-panel action, the payout/deposit queues and the
                  exclusive CEO frame resolve through <span className="font-mono">getAdminRole</span> — RTDB <span className="font-mono">adminRoles/&lt;uid&gt;</span> first,
                  then the <span className="font-mono">ADMIN_EMAILS</span> env bootstrap (the FIRST listed email becomes super_admin).
                </p>
                {!you.adminEmailsConfigured && (
                  <p className="mt-1">
                    <span className="font-bold">Fix:</span> re-add <span className="font-mono">ADMIN_EMAILS</span> in Vercel → Settings → Environment Variables
                    → <span className="font-bold">Production</span> (value: your CEO email), then Redeploy. If you recently edited env vars for the
                    402pay webhook secret, this variable was likely removed in that edit.
                  </p>
                )}
                {you.adminEmailsConfigured && !you.emailListedInEnv && (
                  <p className="mt-1">
                    <span className="font-bold">Fix:</span> ADMIN_EMAILS exists but does not contain <span className="font-mono">{you.email}</span> — add it
                    (first position = super_admin) in Vercel Production and Redeploy, or set <span className="font-mono">adminRoles/{you.uid}</span> = &quot;super_admin&quot; once.
                    <span className="font-bold"> P98.6:</span> the version-controlled owner bootstrap resolves this account as super_admin regardless of that env
                    variable — after this deploy, Run diagnostics again and check &quot;resolved (gate)&quot;: it should show <span className="font-mono">super_admin</span>.
                  </p>
                )}
                {you.emailListedInEnv && !you.isFirstEnvEmail && !you.adminsFlag && (
                  <p className="mt-1">
                    <span className="font-bold">Note:</span> your email is listed but NOT first — you get the &quot;admin&quot; role, not super_admin
                    (first entry bootstraps super_admin). Some owner-only actions still require super_admin.
                  </p>
                )}
                {!you.rtdbOk && (
                  <p className="mt-1">
                    <span className="font-bold">Critical:</span> RTDB reads are failing in this deployment — check the Firebase service-account
                    env vars and <span className="font-mono">FIREBASE_DATABASE_URL</span> in Vercel Production.
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {Object.keys(types).length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {Object.entries(types).slice(0, 8).map(([k, v]) => (
              <Badge key={k} variant="outline" className="rounded-full text-[10px] font-bold text-muted-foreground">
                {k}: {v}
              </Badge>
            ))}
          </div>
        )}
        {rows.length > 0 && (
          <div className="space-y-2">
            {rows.map((r, i) => (
              <div key={`${r.at}-${i}`} className="rounded-lg border border-border/60 p-3">
                <button className="flex w-full flex-wrap items-center gap-2 text-left text-xs" onClick={() => setExpanded(expanded === `${r.at}-${i}` ? null : `${r.at}-${i}`)}>
                  <span className="font-mono text-[10px] text-muted-foreground">{r.at ? new Date(r.at).toISOString().replace("T", " ").slice(0, 19) : "—"}</span>
                  <span className="font-bold text-foreground">{r.path || "unknown path"}</span>
                  <span className="text-red-400">{r.message || "unknown error"}</span>
                </button>
                {expanded === `${r.at}-${i}` && r.stack && (
                  <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded bg-muted/50 p-2 font-mono text-[10px] leading-relaxed text-muted-foreground">{r.stack}</pre>
                )}
              </div>
            ))}
          </div>
        )}
        {rows.length === 0 && !diagMutation.isPending && (
          <p className="text-xs text-muted-foreground">Read-only view of your admin-gate state and the newest unexpected server errors. When an action shows “Something went wrong”, run diagnostics — the real cause appears here.</p>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * P74 — level reward requests queue (GET ?action=reward-pending, POST
 * ?action=reward-review). Mirrors the server flow: request → pending_review →
 * approved/rejected/delivered. Nothing is paid out automatically — the owner
 * arranges delivery after approving.
 */
function RewardRequestsCard() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const { data, refetch } = useQuery({
    queryKey: ["adminRewardRequests"],
    queryFn: async () => authedFetch("/api/admin?action=reward-pending") as Promise<{ ok?: boolean; requests?: any[] }>,
    refetchInterval: 30000,
  });
  const review = useMutation({
    mutationFn: async (p: { requestId: string; decision: string }) =>
      authedFetch("/api/admin?action=reward-review", p) as Promise<any>,
    onSuccess: (res: any) => {
      void refetch();
      toast({ title: t("rewardStatusApproved"), description: String(res?.decision || "") });
    },
    onError: (e: any) => toast({ title: t("serverError"), description: String(e?.message || ""), variant: "destructive" }),
  });
  const rows = data?.requests || [];
  const rewardLabel = (id: string) => t(id === "prop5000" ? "rewardProp5000" : id?.startsWith("prop_weekly") ? "rewardPropWeekly" : id);
  return (
    <Card className="glass-panel border-emerald-500/30 lg:col-span-2">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg">
          <Zap className="h-5 w-5 text-emerald-400" />{t("rewardsRoadmapTitle")} — {t("rewardStatusPending")}
          <Button size="sm" variant="ghost" className="ml-auto h-7 rounded-lg px-2" onClick={() => void refetch()}><RefreshCw className="h-3.5 w-3.5" /></Button>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {rows.length === 0 && <p className="text-xs text-muted-foreground">{t("rewardQueueEmpty")}</p>}
        {rows.map((r: any) => (
          <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/50 bg-card/40 px-3 py-2 text-xs">
            <span className="min-w-0 truncate">
              <span className="font-semibold">{r.username || String(r.uid || "").slice(0, 8)}</span>
              <span className="text-muted-foreground"> · {rewardLabel(String(r.rewardId))} · Lv {r.levelAtRequest}</span>
            </span>
            <span className="flex shrink-0 items-center gap-1.5">
              <Button size="sm" variant="outline" className="h-7 rounded-lg px-2.5 text-[11px]" disabled={review.isPending} onClick={() => review.mutate({ requestId: r.id, decision: "approved" })}>{t("rewardStatusApproved")}</Button>
              <Button size="sm" variant="outline" className="h-7 rounded-lg px-2.5 text-[11px]" disabled={review.isPending} onClick={() => review.mutate({ requestId: r.id, decision: "rejected" })}>{t("rewardStatusRejected")}</Button>
              <Button size="sm" variant="outline" className="h-7 rounded-lg px-2.5 text-[11px]" disabled={review.isPending} onClick={() => review.mutate({ requestId: r.id, decision: "delivered" })}>{t("statusDelivered")}</Button>
            </span>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
