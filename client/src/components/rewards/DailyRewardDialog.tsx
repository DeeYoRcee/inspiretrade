import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { useMutation } from "@tanstack/react-query";
import { Gift, Gem, BadgeCheck, ChevronRight, X, Check, Crown, Briefcase, Lock } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";
import { authedFetch } from "@/lib/api";
import { useEconomy, useEconomyInvalidator, todayTashkent } from "@/hooks/use-economy";
import { useAuth } from "@/hooks/use-auth";
import { usePremiumStatus, useUserProfile } from "@/hooks/use-premium";
import { CaseOpeningDialog, type BlackResult } from "@/components/rewards/CaseOpeningDialog";
import { CaseArt } from "@/components/rewards/CaseArt";
import {
  REWARD_CYCLE_DAYS, GOLD_CASE_DAY, CASES, cycleDayOf, caseTypeForCycleDay,
  type CaseType, type FragmentDef,
} from "@shared/fragments";
import { cn } from "@/lib/utils";

type Phase = "ready" | "claimed";
interface ClaimResponse {
  economy: { streak: number; cases?: number; goldCases?: number; tradingCases?: number };
  already?: boolean;
  reward: { cycleDay: number; caseType: CaseType; caseName: string };
  vipReward?: { cycleDay: number; caseType: string; caseName: string } | null;
  xp?: { gained: number; xp: number; level: number; levelUp: boolean; style?: { id: string; name: string; color: string } };
}

/**
 * Auto-appearing daily reward dialog — PUBG-Mobile-style 7-day login
 * calendar. Days 1-6 grant an Inspire Case (5k$ fragments), day 7 grants
 * the Gold Case (10k$ fragments). Shows on any page when the user has not
 * claimed today's reward yet ("Later" hides it for the rest of the session).
 * No streak display — the flame counter was intentionally removed.
 */
export function DailyRewardDialog() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { data: premiumStatus } = usePremiumStatus();
  const { data: profile } = useUserProfile();
  // Phase 32: VIPs (premium subscribers and the owner) build a SECOND 7-day
  // track — days 1-6 grant a Gold Case, day 7 the Trading Case (25k$).
  const isVip = premiumStatus === true || profile?.isPremium === true || profile?.ceo === true;
  const { toast } = useToast();
  const { data: economy, isLoading, isFetching: economyFetching, dataUpdatedAt: economyFetchedAt } = useEconomy();
  // P231b (owner bug report) — the auto-open runs on LIVE economy only:
  // dataUpdatedAt === 0 means the state came from the P231 localStorage seed
  // (or nothing at all). A cache-only economy must never pop the reward
  // dialog — its lastClaimDate can be stale (claimed on another device) or
  // absent, and the claim would answer already:true ("reward given again").
  const economyLive = economyFetchedAt > 0;
  const invalidate = useEconomyInvalidator();

  // P75 — fresh counter source: the claim response's economy snapshot beats a
  // possibly-stale react-query cache, and every open response's `remaining`
  // keeps it exact — the stale-pre-check doomed-request class is gone.
  const [caseCounters, setCaseCounters] = useState<{ cases: number; gold: number; trading: number } | null>(null);
  const counterFor = (type: CaseType): number => {
    const c = caseCounters;
    if (c) return type === "gold" ? c.gold : type === "trading" ? c.trading : c.cases;
    return type === "gold" ? Number(economy?.goldCases) || 0
      : type === "trading" ? Number(economy?.tradingCases) || 0
      : Number(economy?.cases) || 0;
  };

  const today = todayTashkent();
  const dismissedKey = `daily-reward-dismissed-${today}`;
  const [dismissed, setDismissed] = useState(false);
  const [phase, setPhase] = useState<Phase>("ready");
  // Phase 32b: Daily / VIP tab — the VIP tab is locked for non-premium users
  const [vipTab, setVipTab] = useState(false);
  const [granted, setGranted] = useState<{ caseType: CaseType; caseName: string } | null>(null);
  const [vipGranted, setVipGranted] = useState<{ caseType: CaseType; caseName: string; isTrading: boolean } | null>(null);
  const [caseResult, setCaseResult] = useState<FragmentDef | null>(null);
  const [blackResult, setBlackResult] = useState<BlackResult | null>(null);
  const [openCaseType, setOpenCaseType] = useState<CaseType>("inspire");
  // PHASE 63-UX (user request): the daily and the VIP case are opened
  // INDEPENDENTLY — opening one no longer dismisses the dialog while the
  // other is still unopened ("xohlasam ochay yoki yoq" for each).
  const [openedDaily, setOpenedDaily] = useState(false);
  const [openedVip, setOpenedVip] = useState(false);
  const openingSlotRef = useRef<"daily" | "vip">("daily");

  useEffect(() => {
    setDismissed(sessionStorage.getItem(dismissedKey) === "1");
  }, [dismissedKey]);

  const claimedToday = economy?.lastClaimDate === today;
  // Phase 32: unverified accounts see the verification gate first — the
  // reward dialog waits until the email is confirmed (user.emailVerified is
  // undefined for loading states, so only an explicit false blocks it).
  // Phase 32b: the dialog STAYS OPEN through the "claimed" phase — closing it
  // instantly after the claim made the "Open case now" button unreachable.
  const open =
    (!!user && user.emailVerified !== false && !isLoading && economyLive && !claimedToday && !dismissed) ||
    // P49 fix: the claimed phase also closes via Later/X — previously this
    // branch ignored `dismissed`, so the dialog could never be closed after a
    // claim and "Open case now" kept re-opening owned cases non-stop
    (phase === "claimed" && !!granted && !dismissed);

  // Number() guard — a streak stored as a string would break the cycle math
  const streak = Number(economy?.streak) || 0;
  // Days already claimed inside the current 7-day cycle
  const claimedInCycle = claimedToday
    ? cycleDayOf(streak)            // today's claim already counted in streak
    : streak % REWARD_CYCLE_DAYS;   // 0 when the last cycle just completed
  const nextCycleDay = (claimedInCycle % REWARD_CYCLE_DAYS) + 1;
  const nextCaseType = caseTypeForCycleDay(nextCycleDay);
  const nextIsGold = nextCaseType === "gold";

  // P78-FIX: this dialog is mounted app-root and never unmounts. When the
  // server day rolls over (claimedToday flips false) the stale "claimed"
  // screen stayed up and offered "Open case now" for counters already
  // consumed on the Rewards/Inventory pages — producing "Something went
  // wrong" toasts with raw server ids (the reported "dfeb" error). Reset to
  // the ready phase whenever the economy says today is unclaimed.
  useEffect(() => {
    // P84.1 — the reset must wait for the post-claim refetch to LAND: the
    // economy cache still holds yesterday's lastClaimDate for a few hundred
    // ms after the claim, and resetting on that stale value wiped the
    // "+1 <case>" claimed screen the instant it appeared.
    if (economyFetching) return;
    if (!claimedToday && phase === "claimed") {
      setPhase("ready");
      setGranted(null);
      setVipGranted(null);
      setOpenedDaily(false);
      setOpenedVip(false);
      setCaseResult(null);
      setBlackResult(null);
    }
  }, [claimedToday, phase, economyFetching]);

  const claimMutation = useMutation({
    mutationFn: async () => authedFetch("/api/rewards/claim", {}) as Promise<ClaimResponse>,
    onSuccess: (data) => {
      invalidate();
      setOpenedDaily(false);
      setOpenedVip(false);
      setGranted({ caseType: data.reward.caseType, caseName: data.reward.caseName });
      setVipGranted(data.vipReward ? {
        caseType: (data.vipReward.caseType === "trading" ? "trading" : "gold") as CaseType,
        caseName: data.vipReward.caseName,
        isTrading: data.vipReward.caseType === "trading",
      } : null);
      setCaseCounters({
        cases: Number(data.economy?.cases) || 0,
        gold: Number(data.economy?.goldCases) || 0,
        trading: Number(data.economy?.tradingCases) || 0,
      });
      setPhase("claimed");
      // P78 — level-up feedback (XP now rides the same claim response)
      if (data.xp?.levelUp) {
        toast({
          title: t("levelUpTitle"),
          description: t("levelUpBody").replace("{n}", String(data.xp.level)).replace("{style}", data.xp.style?.name || ""),
        });
      }
    },
    onError: (error: any) => {
      toast({ title: t("serverError"), description: String(error?.message || ""), variant: "destructive" });
      setDismissed(true);
    },
  });

  const openKeyRef = useRef("");
  const openMutation = useMutation({
    mutationFn: async (type: CaseType) =>
      authedFetch("/api/cases/open", { type, key: openKeyRef.current }) as Promise<{ fragment?: FragmentDef; caseType: CaseType; black?: BlackResult; remaining?: number }>,
    onSuccess: (data) => {
      // P77 black drop: the response carries no fragment — the black prop
      // card rides the reveal via the `black` prop instead.
      setCaseResult(data.fragment ?? null);
      setBlackResult(data.black ?? null);
      setOpenCaseType(data.caseType || "inspire");
      // P75 — sync the local counter from the server's post-decrement value
      if (data.remaining != null) {
        const openedType = data.caseType || openCaseType;
        setCaseCounters((c) => {
          const base = c || {
            cases: Number(economy?.cases) || 0,
            gold: Number(economy?.goldCases) || 0,
            trading: Number(economy?.tradingCases) || 0,
          };
          return openedType === "gold" ? { ...base, gold: data.remaining! }
            : openedType === "trading" ? { ...base, trading: data.remaining! }
            : { ...base, cases: data.remaining! };
        });
      }
      // the slot launched is known up front — the dialog stays open for the other one
      if (openingSlotRef.current === "daily") setOpenedDaily(true);
      else setOpenedVip(true);
    },
    onError: (error: any) => {
      // P75 — a consumed counter (NO_*_CASES) is the "already opened" state,
      // never a destructive error: mark the slot opened + explain. This kills
      // the spurious "Something went wrong + raw id" toasts after a lost
      // response retried against a case that was already consumed.
      const code = String(error?.code || "");
      if (code === "NO_GOLD_CASES" || code === "NO_TRADING_CASES" || code === "NO_CASES") {
        if (openingSlotRef.current === "daily") setOpenedDaily(true);
        else setOpenedVip(true);
        invalidate();
        toast({ title: t("caseZeroTitle"), description: t("caseZeroBody"), variant: "destructive" });
        return;
      }
      toast({ title: t("serverError"), description: String(error?.message || ""), variant: "destructive" });
    },
  });

  const dismiss = () => {
    sessionStorage.setItem(dismissedKey, "1");
    setDismissed(true);
  };

  /** PHASE 63-UX: open a case by SLOT (daily / vip) — types can collide
      (both may be gold on day 7), so the slot is tracked explicitly. */
  const openSlot = (slot: "daily" | "vip") => {
    const type = slot === "daily" ? granted?.caseType : vipGranted?.caseType;
    if (!type) return;
    // P78-FIX: if the counter is already at zero (case opened on the
    // Rewards/Inventory pages or on another device), skip the doomed request
    // and explain instead of surfacing a raw server error.
    const available = counterFor(type);
    if (available <= 0) {
      if (slot === "daily") setOpenedDaily(true);
      else setOpenedVip(true);
      invalidate();
      toast({ title: t("caseZeroTitle"), description: t("caseZeroBody"), variant: "destructive" });
      return;
    }
    openingSlotRef.current = slot;
    // P75 — one idempotency key per CLICK: authedFetch retries reuse it, a
    // new click gets a fresh one.
    openKeyRef.current = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `k${Date.now()}${Math.random().toString(36).slice(2, 12)}`;
    openMutation.mutate(type);
  };

  const days = useMemo(() => Array.from({ length: REWARD_CYCLE_DAYS }, (_, i) => i + 1), []);

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          if (!o) dismiss();
        }}
      >
        <DialogContent className="glass-panel max-h-[calc(100dvh-1.5rem)] w-[min(28rem,calc(100vw-1.5rem))] max-w-md overflow-x-hidden overflow-y-auto border-primary/30 p-4 text-center sm:p-6">
          <button
            onClick={dismiss}
            aria-label={t("later")}
            className="absolute right-3 top-3 z-10 rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-muted"
          >
            <X className="h-4 w-4" />
          </button>

          {phase === "ready" && (
            <motion.div initial={{ scale: 0.94, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="space-y-4 pt-1">
              <div>
                <h3 className="text-xl font-bold font-display">{vipTab ? t("vipReward") : t("dailyRewardReady")}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{t("dailyRewardNote")}</p>
              </div>

              {/* Phase 32b: Daily / VIP tab switcher — VIP locked for regular users */}
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-border/50 bg-secondary/40 p-1">
                <button
                  type="button"
                  onClick={() => setVipTab(false)}
                  className={cn(
                    "flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors",
                    !vipTab ? "bg-primary/20 text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Gift className="h-3.5 w-3.5" />{t("dailyReward")}
                </button>
                <button
                  type="button"
                  onClick={() => setVipTab(true)}
                  className={cn(
                    "flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors",
                    vipTab ? "bg-amber-500/20 text-amber-300 shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {isVip ? <Crown className="h-3.5 w-3.5 text-amber-400" /> : <Lock className="h-3.5 w-3.5" />}
                  {t("vipReward")}
                </button>
              </div>

              {/* 7-day reward calendar — no streak tile */}
              {!vipTab && (<>
              <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
                {days.map((day) => {
                  const isGold = day === GOLD_CASE_DAY;
                  const isClaimed = day <= claimedInCycle;
                  const isNext = day === nextCycleDay;
                  const caseMeta = CASES[caseTypeForCycleDay(day)];
                  return (
                    <motion.div
                      key={day}
                      animate={isNext ? { scale: [1, 1.05, 1] } : { scale: 1 }}
                      transition={isNext ? { duration: 1.6, repeat: Infinity, ease: "easeInOut" } : undefined}
                      className={cn(
                        "relative flex flex-col items-center justify-center gap-1 min-w-0 rounded-2xl border px-1 py-3 transition-colors",
                        isGold ? "border-amber-500/50" : "border-border/60",
                        isClaimed && "bg-muted/40 opacity-55",
                        isNext && (isGold
                          ? "bg-amber-500/15 shadow-[0_0_22px_-4px_rgba(245,158,11,0.7)]"
                          : "bg-primary/15 shadow-[0_0_22px_-4px_hsl(var(--primary)/0.7)]"),
                        !isClaimed && !isNext && "bg-card/50",
                      )}
                    >
                      {isClaimed ? (
                        <span
                          className={cn(
                            "flex h-9 w-9 items-center justify-center rounded-full",
                            isGold ? "bg-amber-500/20 text-amber-400" : "bg-primary/20 text-primary",
                          )}
                        >
                          <Check className="h-5 w-5" />
                        </span>
                      ) : isGold ? (
                        <Crown className={cn("h-9 w-9", isNext ? "text-amber-400" : "text-amber-400/60")} />
                      ) : (
                        <Gem className={cn("h-8 w-8", isNext ? "text-primary" : "text-muted-foreground/60")} />
                      )}
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        {t("dayN").replace("{n}", String(day))}
                      </span>
                      <span
                        className={cn(
                          "max-w-full truncate px-1 text-[9px] font-semibold leading-tight",
                          isGold ? "text-amber-400" : "text-muted-foreground",
                        )}
                      >
                        {isGold ? t("goldCase") : t("inspireCase")}
                      </span>
                      {/* gold day badge */}
                      {isGold && !isClaimed && (
                        <span className="absolute -right-1 -top-1 rounded-full bg-amber-500 px-1.5 py-0.5 text-[8px] font-black uppercase text-black">
                          10k$
                        </span>
                      )}
                      {/* claimed tick on the corner */}
                      {isClaimed && (
                        <span className="absolute right-1 top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-success text-success-foreground">
                          <Check className="h-2.5 w-2.5" />
                        </span>
                      )}
                      {/* tiny hidden case name for a11y */}
                      <span className="sr-only">{caseMeta.name}</span>
                    </motion.div>
                  );
                })}
              </div>

                <p className="text-xs font-medium text-muted-foreground">
                  {t("dailyRewardToday").replace("{case}", CASES[nextCaseType].name)}
                </p>

                <Button
                  size="lg"
                  className={cn(
                    "w-full rounded-xl font-semibold",
                    nextIsGold && "bg-gradient-to-r from-amber-500 to-yellow-400 text-black hover:from-amber-400 hover:to-yellow-300",
                  )}
                  disabled={claimMutation.isPending}
                  onClick={() => claimMutation.mutate()}
                >
                  {claimMutation.isPending ? t("claiming") : <><Gift className="mr-2 h-5 w-5" />{t("claimReward")}</>}
                </Button>
                <button onClick={dismiss} className="text-xs text-muted-foreground underline-offset-2 hover:underline">
                  {t("later")}
                </button>
              </>)}

              {vipTab && isVip && (<>
                <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
                  {days.map((day) => {
                    const isTradingDay = day === REWARD_CYCLE_DAYS;
                    const vipDay = cycleDayOf(Math.max(1, claimedToday ? Number(economy?.vipStreak) || 1 : (Number(economy?.vipStreak) || 0) + 1));
                    const vipClaimed = claimedToday && day <= vipDay;
                    const vipNext = !claimedToday && day === vipDay;
                    return (
                      <div
                        key={`vip-${day}`}
                        className={cn(
                          "relative flex flex-col items-center justify-center gap-1 rounded-xl border px-1 py-3",
                          isTradingDay ? "border-emerald-500/50" : "border-amber-500/40",
                          vipClaimed && "bg-muted/40 opacity-55",
                          vipNext && (isTradingDay ? "bg-emerald-500/15 shadow-[0_0_22px_-4px_rgba(16,185,129,0.7)]" : "bg-amber-500/15"),
                          !vipClaimed && !vipNext && "bg-card/50",
                        )}
                      >
                        {vipClaimed ? (
                          <span className={cn("flex h-9 w-9 items-center justify-center rounded-full", isTradingDay ? "bg-emerald-500/20 text-emerald-400" : "bg-amber-500/20 text-amber-400")}>
                            <Check className="h-5 w-5" />
                          </span>
                        ) : isTradingDay ? (
                          <Briefcase className="h-8 w-8 text-emerald-400" />
                        ) : (
                          <Crown className={cn("h-8 w-8", vipNext ? "text-amber-400" : "text-amber-400/60")} />
                        )}
                        <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{t("dayN").replace("{n}", String(day))}</span>
                        <span className={cn("max-w-full truncate px-1 text-[9px] font-semibold leading-tight", isTradingDay ? "text-emerald-400" : "text-amber-400")}>
                          {isTradingDay ? "Trading Case" : t("goldCase")}
                        </span>
                        {isTradingDay && !vipClaimed && (
                          <span className="absolute -right-1 -top-1 rounded-full bg-emerald-500 px-1.5 py-0.5 text-[8px] font-black uppercase text-black">25k$</span>
                        )}
                        {vipClaimed && (
                          <span className="absolute right-1 top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-success text-success-foreground">
                            <Check className="h-2.5 w-2.5" />
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
                <p className="text-xs font-medium text-muted-foreground">
                  {claimedToday ? t("dailyComeBackTomorrow") : t("vipRewardNote")}
                </p>
                <Button
                  size="lg"
                  className="w-full rounded-xl bg-gradient-to-r from-amber-500 to-yellow-400 font-semibold text-black hover:from-amber-400 hover:to-yellow-300"
                  disabled={claimMutation.isPending}
                  onClick={() => claimMutation.mutate()}
                >
                  {claimMutation.isPending ? t("claiming") : <><Gift className="mr-2 h-5 w-5" />{t("claimReward")}</>}
                </Button>
                <button onClick={dismiss} className="text-xs text-muted-foreground underline-offset-2 hover:underline">
                  {t("later")}
                </button>
              </>)}

              {vipTab && !isVip && (
                <div className="flex flex-col items-center gap-3 rounded-2xl border border-border/50 bg-card/40 px-4 py-8 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-500/40 bg-amber-500/10">
                    <Lock className="h-6 w-6 text-amber-400" />
                  </div>
                  <p className="text-sm font-bold uppercase tracking-wider text-amber-300">VIP only</p>
                  <p className="max-w-[280px] text-xs leading-relaxed text-muted-foreground">{t("vipRewardLocked")}</p>
                </div>
              )}
            </motion.div>
          )}

          {phase === "claimed" && (
            <motion.div initial={{ scale: 0.94, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="space-y-4 pt-2">
              <div
                className={cn(
                  "mx-auto flex h-24 w-24 items-center justify-center rounded-3xl border",
                  granted?.caseType === "gold"
                    ? "border-amber-500/40 bg-gradient-to-br from-amber-400/30 via-amber-500/10 to-transparent shadow-[0_0_40px_-8px_rgba(245,158,11,0.7)]"
                    : "border-primary/30 bg-gradient-to-br from-primary/25 via-primary/10 to-transparent shadow-[0_0_40px_-8px_hsl(var(--primary)/0.6)]",
                )}
              >
                {/* P331 — the reward is the REAL case render (one shared map) */}
                <CaseArt type={granted?.caseType ?? "inspire"} bare className="h-16 w-16" glow={granted?.caseType === "gold" ? 0.8 : 0.55} />
              </div>
              <div>
                <h3 className="flex items-center justify-center gap-2 text-xl font-bold font-display">
                  <BadgeCheck className="h-5 w-5 text-emerald-400" />
                  {granted?.caseType === "gold" ? t("dailyRewardGotGold") : t("dailyRewardGot")}
                </h3>
                <p className="mt-1 text-sm font-semibold text-muted-foreground">
                  +1 {granted?.caseName}
                </p>
                {/* PHASE 63-UX (user request): the VIP case is a FIRST-CLASS
                    card in the claimed screen — shown on TOP, openable or
                    skippable independently of the daily one. Opening one
                    keeps the dialog up for the other; "Later" skips both. */}
                <p className="mt-1 text-sm text-muted-foreground">{t("dailyRewardOpenNow")}</p>
              </div>
              {vipGranted && (
                <div className="flex items-center gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-left">
                  <CaseArt type={vipGranted.caseType} bare className="h-9 w-9 shrink-0" glow={vipGranted.caseType === "gold" ? 0.8 : 0.55} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">VIP reward</p>
                    <p className="truncate text-sm font-semibold">+1 {vipGranted.caseName}</p>
                  </div>
                  {openedVip ? (
                    <span className="flex items-center gap-1 text-xs font-semibold text-emerald-400"><Check className="h-3.5 w-3.5" />opened</span>
                  ) : (
                    <Button size="sm" className="rounded-lg bg-emerald-500 font-semibold text-black hover:bg-emerald-400" disabled={openMutation.isPending} onClick={() => openSlot("vip")}>
                      {openMutation.isPending && openingSlotRef.current === "vip" ? t("openingCase") : t("openCaseNow")}
                    </Button>
                  )}
                </div>
              )}
              <div className="flex items-center gap-3 rounded-2xl border border-primary/30 bg-primary/10 px-4 py-3 text-left">
                <CaseArt type={granted?.caseType ?? "inspire"} bare className="h-9 w-9 shrink-0" glow={granted?.caseType === "gold" ? 0.8 : 0.55} />
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Daily reward</p>
                  <p className="truncate text-sm font-semibold">+1 {granted?.caseName}</p>
                </div>
                {openedDaily ? (
                  <span className="flex items-center gap-1 text-xs font-semibold text-emerald-400"><Check className="h-3.5 w-3.5" />opened</span>
                ) : (
                  <Button size="sm" variant="outline" className="rounded-lg font-semibold" disabled={openMutation.isPending} onClick={() => openSlot("daily")}>
                    {openMutation.isPending && openingSlotRef.current === "daily" ? t("openingCase") : t("openCaseNow")}
                  </Button>
                )}
              </div>
              <button onClick={dismiss} className="text-xs text-muted-foreground underline-offset-2 hover:underline">
                {t("later")}
              </button>
            </motion.div>
          )}
        </DialogContent>
      </Dialog>

      <CaseOpeningDialog
        open={!!caseResult || !!blackResult}
        result={caseResult}
        black={blackResult}
        caseType={openCaseType}
        onClose={() => {
          setCaseResult(null);
          setBlackResult(null);
          invalidate();
          // P49 + PHASE 63-UX: closing the case result closes the reward
          // dialog ONLY when no unopened case remains — otherwise the
          // claimed screen stays up so the other case (e.g. the VIP one)
          // can still be opened or skipped with "Later".
          const dailyLeft = !!granted && !openedDaily;
          const vipLeft = !!vipGranted && !openedVip;
          if (!dailyLeft && !vipLeft) dismiss();
        }}
      />
    </>
  );
}
