import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { useMutation } from "@tanstack/react-query";
import {
  Coins, Gift, PackageOpen, Gem, Layers, Crown, ChevronRight, BadgeCheck, Lock, Check, Briefcase, Zap,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SubmitStateIcon } from "@/components/ui/motion-primitives";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";
import { authedFetch, combineKey } from "@/lib/api";
import {
  useEconomy, useInventory, useClaims, useEconomyInvalidator, todayTashkent,
} from "@/hooks/use-economy";
import { usePremiumStatus, useUserProfile } from "@/hooks/use-premium";
import { CaseOpeningDialog, type BlackResult } from "@/components/rewards/CaseOpeningDialog";
import { CaseArt } from "@/components/rewards/CaseArt";
import { FragmentBoard } from "@/components/rewards/FragmentBoard";
import { TasksSection } from "@/components/rewards/TasksSection";
import { TraderPassSection } from "@/components/rewards/TraderPassSection";
import {
  FRAGMENTS, GOLD_FRAGMENTS, TRADING_FRAGMENTS, CASES, REWARD_CYCLE_DAYS, GOLD_CASE_DAY,
  cycleDayOf, caseTypeForCycleDay,
  type FragmentDef, type CaseType,
} from "@shared/fragments";
import {
  levelForXp, levelStyleFor, totalXpForLevel, xpForNextLevel,
  FREE_PROP_LEVEL, WEEKLY_PROP_LEVEL,
} from "@shared/xp";
import { cn } from "@/lib/utils";

interface ClaimResponse {
  economy: { streak: number };
  reward: { cycleDay: number; caseType: CaseType; caseName: string };
  vipReward?: { cycleDay: number; caseType: string; caseName: string } | null;
  xp?: { gained: number; xp: number; level: number; levelUp: boolean; style?: { id: string; name: string; color: string } };
}
import { formatUsdAmount } from "@shared/wallet";

export default function RewardsPage() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const { data: premiumStatus } = usePremiumStatus();
  const { data: profile } = useUserProfile();
  // Phase 32: VIPs build the second 7-day track (owner counts as VIP too).
  const isVip = premiumStatus === true || profile?.isPremium === true || profile?.ceo === true;
  const { data: economy } = useEconomy();
  const { data: inventory } = useInventory();
  const { data: claims } = useClaims();
  const invalidate = useEconomyInvalidator();

  const [caseResult, setCaseResult] = useState<FragmentDef | null>(null);
  const [blackResult, setBlackResult] = useState<BlackResult | null>(null);
  // P77 — "Open" first shows the CS2-style preview (3D container + contains
  // grid, odds hidden); the roll fires only when the user presses Open there
  const [previewCase, setPreviewCase] = useState<CaseType | null>(null);
  const [openCaseType, setOpenCaseType] = useState<CaseType>("inspire");
  const [fragmentTab, setFragmentTab] = useState<CaseType>("inspire");
  const [combineConfirm, setCombineConfirm] = useState<CaseType | null>(null);
  const [combineSuccess, setCombineSuccess] = useState<{ reference: string } | null>(null);

  const coins = economy?.coins ?? 0;
  const cases = economy?.cases ?? 0;
  const goldCases = economy?.goldCases ?? 0;
  const tradingCases = economy?.tradingCases ?? 0;

  // P78 — Trader Level (server-authoritative: economy.xp/level are written
  // ONLY by the rewards dispatcher; clients can never forge XP). The display
  // derives everything from the shared progression math.
  const xpTotal = Number((economy as any)?.xp) || 0;
  const level = levelForXp(xpTotal);
  const levelStyle = levelStyleFor(level);
  const levelInto = Math.max(0, xpTotal - totalXpForLevel(level));
  const levelNeed = xpForNextLevel(level);
  const levelRemaining = Math.max(0, levelNeed - levelInto);
  // P77 — the weekly consistency bonus (state, mutation and card) was
  // removed together with the activity XP retirement

  // daily claim state — 7-day cycle (day 7 = Gold Case), no streak display
  // Number() guard — a streak stored as a string would break the cycle math
  const streak = Number(economy?.streak) || 0;
  const lastClaimDate = economy?.lastClaimDate;
  const claimedToday = lastClaimDate === todayTashkent();
  const claimedInCycle = claimedToday ? cycleDayOf(streak) : streak % REWARD_CYCLE_DAYS;
  const nextCycleDay = (claimedInCycle % REWARD_CYCLE_DAYS) + 1;
  const nextCaseType = caseTypeForCycleDay(nextCycleDay);
  const nextIsGold = nextCaseType === "gold";

  const ownedTypes = useMemo(
    () => FRAGMENTS.filter((f) => (inventory?.[f.id] || 0) >= 1).length,
    [inventory],
  );
  const ownedGoldTypes = useMemo(
    () => GOLD_FRAGMENTS.filter((f) => (inventory?.[f.id] || 0) >= 1).length,
    [inventory],
  );
  const canCombine = ownedTypes === FRAGMENTS.length;
  const ownedTradingTypes = useMemo(
    () => TRADING_FRAGMENTS.filter((f) => (inventory?.[f.id] || 0) >= 1).length,
    [inventory],
  );
  const canCombineGold = ownedGoldTypes === GOLD_FRAGMENTS.length;
  const canCombineTrading = ownedTradingTypes === TRADING_FRAGMENTS.length;
  const fragmentCollections = [
    { type: "inspire" as const, label: "5k$ Prop", fragments: FRAGMENTS, owned: ownedTypes, canCombine },
    { type: "gold" as const, label: "10k$ Prop", fragments: GOLD_FRAGMENTS, owned: ownedGoldTypes, canCombine: canCombineGold },
    { type: "trading" as const, label: "25k$ Prop", fragments: TRADING_FRAGMENTS, owned: ownedTradingTypes, canCombine: canCombineTrading },
  ];
  const selectedCollection = fragmentCollections.find((collection) => collection.type === fragmentTab) ?? fragmentCollections[0];

  const claimMutation = useMutation({
    mutationFn: async () => authedFetch("/api/rewards/claim", {}) as Promise<ClaimResponse>,
    onSuccess: (data) => {
      invalidate();
      // one press advances BOTH tracks — say so when a VIP reward came too
      toast({
        title: t("claimSuccess"),
        description: data.vipReward
          ? t("claimSuccessCase").replace("{case}", `${data.reward.caseName} + ${data.vipReward.caseName} (VIP)`)
          : t("claimSuccessCase").replace("{case}", data.reward.caseName),
      });
      // P78 — level-up feedback on top of the claim toast
      if (data.xp?.levelUp) {
        toast({
          title: t("levelUpTitle"),
          description: t("levelUpBody").replace("{n}", String(data.xp.level)).replace("{style}", data.xp.style?.name || ""),
        });
      }
    },
    onError: (error: any) => {
      if (error?.code === "ALREADY_CLAIMED_TODAY") {
        toast({ title: t("alreadyClaimed") });
        invalidate();
      } else {
        toast({ title: t("serverError"), description: String(error?.message || ""), variant: "destructive" });
      }
    },
  });

  // P77 — the roll happens when the user confirms inside the preview dialog;
  // a BLACK hit returns no fragment at all — it deposits a pending prop
  // account claim and renders as the ★ black ★ card
  const confirmOpenCase = async (type: CaseType): Promise<{ fragment?: FragmentDef | null; black?: BlackResult | null }> => {
    try {
      const res = await authedFetch<any>("/api/cases/open", { type });
      if (res?.black) {
        setBlackResult(res.black as BlackResult);
        setCaseResult(null);
        setOpenCaseType((res.black.set as CaseType) || type);
        return { black: res.black as BlackResult };
      }
      setCaseResult(res.fragment as FragmentDef);
      setBlackResult(null);
      setOpenCaseType(res.caseType || type);
      return { fragment: res.fragment as FragmentDef };
    } catch (error: any) {
      toast({ title: t("serverError"), description: String(error?.message || ""), variant: "destructive" });
      throw error;
    }
  };

  const combineMutation = useMutation({
    mutationFn: async (set: CaseType) => {
      const res = await authedFetch("/api/fragments/combine", { set, key: combineKey() });
      return res as { claim: { reference: string } };
    },
    onSuccess: (data) => {
      setCombineConfirm(null);
      setCombineSuccess(data.claim);
      invalidate();
    },
    onError: (error: any) => {
      toast({ title: t("serverError"), description: String(error?.message || ""), variant: "destructive" });
    },
  });

  return (
    <div className="container mx-auto max-w-5xl space-y-6 p-4 sm:px-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("rewards")}</h1>
          <p className="text-sm text-muted-foreground">{t("rewardsSubtitle")}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="gap-1.5 rounded-full border-border/60 bg-card/60 px-3 py-1.5 text-sm font-bold text-amber-400">
            {/* P191 R7 (owner) — the legacy INSP coin glyph is gone from the
                USD balance everywhere; the amount carries the $ sign itself */}
            {formatUsdAmount(coins)}
          </Badge>
        {/* P77 — the balance badge shows USD (P76 currency switch); per-case counts live in the Cases card below */}
        </div>
      </div>

      <TraderPassSection />

      {/* P78 — Trader Level card: progress bar, remaining XP and the planned
          reward unlocks (display-only — no automatic payouts).
          P324 (owner) — restyled to the horizontal progress-bar format:
          'LV. n · TIER' as a prominent badge on the header row, a thin XP
          bar, XP values inline and the real reward-unlock badges below. */}
      <Card className="glass-panel border-border/50">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center justify-between gap-2 text-lg">
            <span className="flex min-w-0 items-center gap-2 whitespace-nowrap text-base sm:text-lg"><Zap className="h-5 w-5 shrink-0 text-primary" /><span className="truncate">{t("traderLevel")}</span></span>
            {/* PHASE 104 — legend/ultimate tiers wear the iridescent badge */}
            <span
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-3 py-1.5 font-number text-xs font-black uppercase tracking-wide sm:text-sm ${levelStyle.animated ? "it-rank-badge-shimmer" : ""}`}
              style={levelStyle.gradient
                ? { borderColor: `${levelStyle.color}66`, background: levelStyle.gradient, color: levelStyle.text }
                : { borderColor: `${levelStyle.color}66`, color: levelStyle.color, background: `${levelStyle.color}14` }}
            >
              LV. {level} · {levelStyle.name}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <Progress value={levelNeed > 0 ? (levelInto / levelNeed) * 100 : 100} className="h-1.5" />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="font-number font-semibold text-foreground">{xpTotal.toLocaleString()} XP</span>
            <span>{t("xpToNext").replace("{n}", levelRemaining.toLocaleString()).replace("{m}", String(level + 1))}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {/* P122 (owner) — the chip surfaces the $10,000 Level-30 reward
                (the P102 truth), not the older $5,000@20 eligibility line */}
            <Badge variant="outline" className={cn("rounded-full px-2.5 py-1", level >= FREE_PROP_LEVEL ? "border-amber-500/60 bg-amber-500/10 text-amber-300" : "border-border/60 text-muted-foreground")}>
              {level >= FREE_PROP_LEVEL && <BadgeCheck className="mr-1 h-3 w-3" />}
              {t("propUnlock30")}
            </Badge>
            <Badge variant="outline" className={cn("rounded-full px-2.5 py-1", level >= WEEKLY_PROP_LEVEL ? "border-cyan-500/60 bg-cyan-500/10 text-cyan-300" : "border-border/60 text-muted-foreground")}>
              {level >= WEEKLY_PROP_LEVEL && <BadgeCheck className="mr-1 h-3 w-3" />}
              {t("propUnlock100")}
            </Badge>
          </div>
          {/* P77 — the weekly consistency bonus card was removed (activity XP
              retired); the XP hint below stays as the earn guidance */}
          <p className="text-[11px] text-muted-foreground">{t("xpSourceHint")}</p>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Daily claim — Phase 34d: back to its old compact form (natural
            height, no stretching) */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
          <Card className="glass-panel h-full border-border/50">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-lg"><Gift className="h-5 w-5 text-primary" />{t("dailyReward")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-4 gap-2">
                {Array.from({ length: REWARD_CYCLE_DAYS }, (_, i) => i + 1).map((day) => {
                  const isGold = day === GOLD_CASE_DAY;
                  const isClaimed = day <= claimedInCycle;
                  const isNext = !claimedToday && day === nextCycleDay;
                  return (
                    <div
                      key={day}
                      className={cn(
                        "relative flex flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2",
                        isGold ? "border-amber-500/50" : "border-border/60",
                        isClaimed && "bg-muted/40 opacity-55",
                        isNext && (isGold ? "bg-amber-500/15" : "bg-primary/15"),
                        !isClaimed && !isNext && "bg-card/50",
                      )}
                    >
                      {/* P318 (owner CS2 brief) — the slots show MINIATURE
                          3D CASE MODELS of what each day actually grants
                          (real cycle data: day 1-6 → Inspire Case, day 7 →
                          Gold Case with a subtle crown above), not flat
                          icons. Claimed days keep the ✓. */}
                      {isClaimed ? (
                        <Check className={cn("h-5 w-5", isGold ? "text-amber-400/80" : "text-primary/80")} />
                      ) : (
                        <span className="relative inline-flex">
                          <CaseArt
                            type={isGold ? "gold" : "inspire"}
                            bare
                            glow={isGold ? 0.8 : 0.55}
                            className={cn(
                              "h-7 w-7 drop-shadow-[0_3px_7px_rgba(0,0,0,0.4)]",
                              isGold ? "drop-shadow-[0_0_9px_rgba(251,191,36,0.5)]" : isNext && "drop-shadow-[0_0_9px_rgba(34,211,238,0.55)]",
                            )}
                          />
                          {isGold && (
                            <Crown className={cn(
                              "pointer-events-none absolute -top-1.5 left-1/2 h-3 w-3 -translate-x-1/2",
                              isNext ? "text-amber-400" : "text-amber-400/60",
                            )} />
                          )}
                        </span>
                      )}
                      <span className="text-[9px] font-bold uppercase tracking-wide text-muted-foreground">
                        {t("dayN").replace("{n}", String(day))}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="space-y-4">
                <p className="text-xs text-muted-foreground">
                  {claimedToday
                    ? t("dailyComeBackTomorrow")
                    : t("dailyRewardToday").replace("{case}", CASES[nextCaseType].name)}
                </p>
                <Button
                  size="lg"
                  className={cn(
                    "w-full rounded-xl font-semibold",
                    nextIsGold && !claimedToday && "bg-gradient-to-r from-amber-500 to-yellow-400 text-black hover:from-amber-400 hover:to-yellow-300",
                  )}
                  disabled={claimedToday || claimMutation.isPending}
                  onClick={() => claimMutation.mutate()}
                >
                  {/* P160 #8 — loading/success morph from REAL mutation state */}
                  {claimedToday ? (
                    <><BadgeCheck className="mr-2 h-5 w-5" />{t("claimedToday")}</>
                  ) : (
                    <>
                      <SubmitStateIcon className="mr-2 h-5 w-5" state={claimMutation.isPending ? "loading" : "idle"} idleIcon={<Gift className="h-5 w-5" />} />
                      {claimMutation.isPending ? t("claiming") : t("claimReward")}
                    </>
                  )}
                </Button>
                <p className="text-[11px] leading-relaxed text-muted-foreground">{t("dailyCycleNote")}</p>
              </div>
            </CardContent>
          </Card>
        </motion.div>

        {/* Cases — Phase 34b: natural height; VIP Reward fills the space under
            it on the right (the user wanted the right column filled, not an
            extra-tall Cases card) */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: 0.05 }}>
          <Card className="glass-panel h-full border-border/50">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-lg"><PackageOpen className="h-5 w-5 text-primary" />{t("casesTitle")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              {/* P313 (owner) — the three cases are REAL CS2-STYLE CONTAINERS
                  now (CaseArt: lid, seams, rivets, latches, hasp, recessed
                  panel, engraved name plate). The old icon tiles are gone;
                  the case art itself carries the identity + a hover lift.
                  Counts, names, disable rules and the open buttons are
                  untouched. */}
              {/* Inspire Case */}
              <div className="group/case flex items-center gap-4">
                <div className="relative shrink-0">
                  <CaseArt
                    type="inspire"
                    className="h-16 w-16 drop-shadow-[0_6px_14px_rgba(52,211,153,0.35)] transition-transform duration-300 ease-out group-hover/case:-translate-y-1 group-hover/case:-rotate-2 motion-reduce:transition-none motion-reduce:group-hover/case:translate-y-0"
                  />
                  <span className="absolute -right-2 -top-2 rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground shadow-[0_0_10px_hsl(var(--primary)/0.6)]">{cases}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{t("inspireCase")} · 5k$ Prop</p>
                </div>
                <Button
                  size="sm"
                  className="shrink-0 rounded-xl font-semibold"
                  disabled={cases < 1}
                  onClick={() => setPreviewCase("inspire")}
                >
                  <ChevronRight className="mr-1 h-4 w-4" />{t("openCase")}
                </Button>
              </div>

              {/* Gold Case */}
              <div className="group/case flex items-center gap-4">
                <div className="relative shrink-0">
                  <CaseArt
                    type="gold"
                    className="h-16 w-16 drop-shadow-[0_6px_14px_rgba(245,158,11,0.4)] transition-transform duration-300 ease-out group-hover/case:-translate-y-1 group-hover/case:-rotate-2 motion-reduce:transition-none motion-reduce:group-hover/case:translate-y-0"
                  />
                  <span className="absolute -right-2 -top-2 rounded-full bg-amber-500 px-2 py-0.5 text-xs font-bold text-black shadow-[0_0_10px_rgba(245,158,11,0.6)]">{goldCases}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{t("goldCase")} · 10k$ Prop</p>
                </div>
                <Button
                  size="sm"
                  className="shrink-0 rounded-xl bg-amber-500 font-semibold text-black hover:bg-amber-400"
                  disabled={goldCases < 1}
                  onClick={() => setPreviewCase("gold")}
                >
                  <ChevronRight className="mr-1 h-4 w-4" />{t("openCase")}
                </Button>
              </div>

              {/* Trading Case — Phase 32: the $25,000 account puzzle (VIP day 7) */}
              <div className="group/case flex items-center gap-4">
                <div className="relative shrink-0">
                  <CaseArt
                    type="trading"
                    className="h-16 w-16 drop-shadow-[0_6px_14px_rgba(16,185,129,0.35)] transition-transform duration-300 ease-out group-hover/case:-translate-y-1 group-hover/case:-rotate-2 motion-reduce:transition-none motion-reduce:group-hover/case:translate-y-0"
                  />
                  <span className="absolute -right-2 -top-2 rounded-full bg-emerald-500 px-2 py-0.5 text-xs font-bold text-black shadow-[0_0_10px_rgba(16,185,129,0.6)]">{tradingCases}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">Trading Case · 25k$ Prop</p>
                </div>
                <Button
                  size="sm"
                  className="shrink-0 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 font-semibold text-black hover:from-emerald-400 hover:to-teal-300"
                  disabled={tradingCases < 1}
                  onClick={() => setPreviewCase("trading")}
                >
                  <ChevronRight className="mr-1 h-4 w-4" />{t("openCase")}
                </Button>
              </div>

              {cases < 1 && goldCases < 1 && tradingCases < 1 && (
                <p className="text-center text-xs text-muted-foreground">{t("noCases")}</p>
              )}
            </CardContent>
          </Card>
        </motion.div>

        {/* VIP Reward — Phase 34d: full width, spreading under BOTH Cases
            and the Daily Reward (user request) */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: 0.06 }} className="lg:col-span-2">
          <Card className={cn("glass-panel h-full border-emerald-500/25", !isVip && "opacity-80")}>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center justify-between gap-2 text-lg">
                <span className="flex items-center gap-2"><Crown className="h-5 w-5 text-amber-400" />{t("vipReward")}</span>
                {isVip ? (
                  <Badge variant="outline" className="border-emerald-500/50 text-emerald-400">VIP</Badge>
                ) : (
                  <Badge variant="outline" className="gap-1 border-border/60 text-muted-foreground"><Lock className="h-3 w-3" /> VIP only</Badge>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {isVip ? (
                <>
                  {/* Phase 33: one row of seven so the card never wraps */}
                  <div className="grid grid-cols-7 gap-1.5">
                    {Array.from({ length: REWARD_CYCLE_DAYS }, (_, i) => i + 1).map((day) => {
                      const isTradingDay = day === REWARD_CYCLE_DAYS;
                      const vipDay = claimedToday ? cycleDayOf(Math.max(1, Number(economy?.vipStreak) || 1)) : cycleDayOf((Number(economy?.vipStreak) || 0) + 1);
                      const vipClaimed = claimedToday && day <= vipDay;
                      const vipNext = !claimedToday && day === vipDay;
                      return (
                        <div
                          key={`vip-${day}`}
                          className={cn(
                            "relative flex flex-col items-center justify-center gap-1 rounded-xl border px-0.5 py-2",
                            isTradingDay ? "border-emerald-500/50" : "border-amber-500/40",
                            vipClaimed && "bg-muted/40 opacity-55",
                            vipNext && (isTradingDay ? "bg-emerald-500/15 shadow-[0_0_22px_-4px_rgba(16,185,129,0.7)]" : "bg-amber-500/15"),
                            !vipClaimed && !vipNext && "bg-card/50",
                          )}
                        >
                          {vipClaimed ? (
                            <span className={cn("flex h-7 w-7 items-center justify-center rounded-full", isTradingDay ? "bg-emerald-500/20 text-emerald-400" : "bg-amber-500/20 text-amber-400")}>
                              <Check className="h-5 w-5" />
                            </span>
                          ) : (
                            /* P318 (owner CS2 brief) — miniature 3D case models:
                               day 1-6 → Gold Case (subtle crown above), day 7 →
                               the emerald Trading Case (real VIP cycle data) */
                            <span className="relative inline-flex">
                              <CaseArt
                                type={isTradingDay ? "trading" : "gold"}
                                bare
                                glow={isTradingDay ? 0.8 : 0.85}
                                className={cn(
                                  "h-7 w-7",
                                  isTradingDay ? "drop-shadow-[0_0_9px_rgba(16,185,129,0.5)]" : "drop-shadow-[0_0_9px_rgba(251,191,36,0.55)]",
                                )}
                              />
                              {!isTradingDay && (
                                <Crown className={cn(
                                  "pointer-events-none absolute -top-1.5 left-1/2 h-3 w-3 -translate-x-1/2",
                                  vipNext ? "text-amber-400" : "text-amber-400/60",
                                )} />
                              )}
                            </span>
                          )}
                          <span className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">{t("dayN").replace("{n}", String(day))}</span>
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
                  {/* Phase 34c: explicit VIP claim — one press advances BOTH
                      tracks (server design), so pressing here also claims the
                      normal daily reward when it is still pending */}
                  {/* P260 — full-width claim button (claimed = dim green, not clickable) */}
                  <Button
                    size="lg"
                    className={cn("w-full justify-center rounded-xl font-semibold",
                      /* P260 — claimed state uses the site primary, identical to
                         the Daily Reward button (no more green) */
                      claimedToday
                        ? "bg-primary text-primary-foreground"
                        : "bg-emerald-500 text-black hover:bg-emerald-400")}
                    disabled={claimedToday || claimMutation.isPending}
                    onClick={() => claimMutation.mutate()}
                  >
                    {claimedToday ? (
                      <><BadgeCheck className="mr-2 h-5 w-5" />{t("claimedToday")}</>
                    ) : claimMutation.isPending ? (
                      t("claiming")
                    ) : (
                      <><Crown className="mr-2 h-5 w-5" />{t("claimReward")}</>
                    )}
                  </Button>
                  {!claimedToday && (
                    <p className="mt-3 text-center text-xs text-muted-foreground">{t("vipRewardNote")}</p>
                  )}
                </>
              ) : (
                <div className="flex flex-col items-center gap-3 py-4 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-500/40 bg-amber-500/10">
                    <Lock className="h-6 w-6 text-amber-400" />
                  </div>
                  <p className="max-w-[300px] text-xs leading-relaxed text-muted-foreground">{t("vipRewardLocked")}</p>
                  <Button size="sm" variant="outline" className="border-amber-500/50 text-amber-300" onClick={() => (window.location.href = "/premium")}>
                    {t("getPremium")}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </motion.div>
      </div>

      {/* P117 — REWARDS → TASKS: config-driven promo tasks (auto-claim XP) */}
      <TasksSection />

      <Tabs
        value={fragmentTab}
        onValueChange={(value) => {
          if (value === "inspire" || value === "gold" || value === "trading") setFragmentTab(value);
        }}
      >
        <Card className="glass-panel border-border/50">
          <CardHeader className="pb-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <CardTitle className="flex items-center gap-2 text-lg">
                <Layers className="h-5 w-5 text-primary" />{t("inventoryTitle")} · {selectedCollection.label}
              </CardTitle>
              <div className="flex items-center justify-between gap-3 sm:justify-end">
                <span className="text-sm font-semibold text-muted-foreground">{selectedCollection.owned}/{selectedCollection.fragments.length}</span>
                <Progress value={(selectedCollection.owned / selectedCollection.fragments.length) * 100} className="h-1.5 w-28" />
              </div>
            </div>
            {/* P321 (owner) — the collection tabs join the shared horizontal
                UNDERLINE tab language (.ut-tabs/.ut-tab — the exact style
                the owner approved for Prop Firm Hub / Marketplace / News):
                full-width hairline divider, NO pill/droplet backgrounds,
                active = bright text + a 2px emerald indicator flush on the
                divider. The '8/9' progress stays on the header row. */}
            <TabsList className="ut-tabs h-auto w-full justify-start gap-6 rounded-none border-white/10 bg-transparent p-0 sm:w-full">
              {fragmentCollections.map((collection) => (
                <TabsTrigger
                  key={collection.type}
                  value={collection.type}
                  className="ut-tab rounded-none bg-transparent px-0.5 shadow-none data-[state=active]:bg-transparent data-[state=active]:shadow-none"
                >
                  {collection.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </CardHeader>
          <CardContent>
            <TabsContent value={fragmentTab} className="mt-0 space-y-5 focus-visible:outline-none">
              {/* P312 (owner) — the Fragment Collection is ONE assembled 3×3
                  interlocking jigsaw (no more nine rectangular cards):
                  collected pieces lock into place, missing positions show a
                  subtle dark outline, identifiers are text ("5k$ 1" …), and
                  rarity is a small subtle dot. Ownership/counts/combine logic
                  are the REAL existing data — untouched. */}
              <FragmentBoard
                fragments={selectedCollection.fragments}
                inventory={inventory}
                set={fragmentTab}
                complete={selectedCollection.canCombine}
              />
              <div className="flex flex-col items-center gap-2">
                {/* P321 (owner) — the combine action reads as a muted GOLD-
                    BORDERED button with the lock badge (locked state = quiet
                    outline; ready state = the same outline + brighter ring),
                    not a solid yellow slab */}
                <Button
                  size="lg"
                  className={cn(
                    "w-full max-w-md rounded-xl border font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]",
                    selectedCollection.canCombine
                      ? "border-amber-400/70 bg-amber-400/15 text-amber-200 hover:bg-amber-400/25 hover:text-amber-100"
                      : "border-amber-400/35 bg-amber-400/[0.06] text-amber-300/70",
                  )}
                  disabled={!selectedCollection.canCombine || combineMutation.isPending}
                  onClick={() => setCombineConfirm(fragmentTab)}
                >
                  <Lock className="mr-2 h-5 w-5" />{t("combineButton")}
                </Button>
                <p className="text-xs text-muted-foreground">
                  {selectedCollection.canCombine ? t("combineReady") : t("missingFragmentsHint")}
                </p>
              </div>
            </TabsContent>
          </CardContent>
        </Card>
      </Tabs>

      {/* Claims */}
      {claims && claims.length > 0 && (
        <Card className="glass-panel border-border/50">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-lg"><BadgeCheck className="h-5 w-5 text-success" />{t("claimsTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {claims.slice(0, 5).map((claim) => (
              <div key={claim.id} className="flex items-center justify-between rounded-xl border border-border/50 bg-card/50 px-4 py-2.5">
                <span className="font-number text-sm font-bold">{claim.reference}</span>
                <div className="flex items-center gap-2">
                  {claim.set === "gold" && (
                    <Badge className="rounded-full border border-amber-500/30 bg-amber-500/10 text-[10px] font-bold uppercase text-amber-400">10k$ Prop</Badge>
                  )}
                  <span className="text-xs text-muted-foreground">{new Date(claim.createdAt).toLocaleDateString()}</span>
                  <Badge className="rounded-full bg-amber-500/15 text-[10px] font-bold uppercase text-amber-500">{claim.status}</Badge>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Case opening — preview (3D + contains, odds hidden) → roll → reel.
          P77 fix — caseType must be THE case the user clicked, not the
          last-rolled one: openCaseType only updates after the roll, so
          opening Gold right after Trading rendered the Trading pool/skin. */}
      <CaseOpeningDialog
        open={!!previewCase || !!caseResult || !!blackResult}
        result={caseResult}
        black={blackResult}
        caseType={previewCase ?? openCaseType}
        onConfirm={async () => {
          const res = await confirmOpenCase(previewCase ?? openCaseType);
          return res;
        }}
        onClose={() => {
          setCaseResult(null);
          setBlackResult(null);
          setPreviewCase(null);
          invalidate();
        }}
      />

      {/* Combine confirm */}
      <AlertDialog open={combineConfirm !== null} onOpenChange={(o) => !o && setCombineConfirm(null)}>
        <AlertDialogContent className="glass-panel border-border/60">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 font-display"><Crown className="h-5 w-5 text-amber-400" />{t("combineTitle")}</AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">
              {combineConfirm === "gold" ? t("combineDescriptionGold") : combineConfirm === "trading" ? "This burns one of each 25k$ fragment (9 total) and creates a $25,000 prop-account claim for the team to review." : t("combineDescription")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl">{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="rounded-xl bg-amber-500 font-semibold text-black hover:bg-amber-400"
              disabled={combineMutation.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (combineConfirm) combineMutation.mutate(combineConfirm);
              }}
            >
              {combineMutation.isPending ? t("combining") : t("combineButton")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Combine success */}
      <Dialog open={!!combineSuccess} onOpenChange={(open) => !open && setCombineSuccess(null)}>
        <DialogContent className="glass-panel max-w-md border-amber-500/30 text-center">
          <DialogHeader className="items-center">
            <DialogTitle className="flex items-center justify-center gap-2"><Crown className="h-6 w-6 text-amber-400" />{t("combineSuccessTitle")}</DialogTitle>
            <DialogDescription>{t("combineSuccessBody")}</DialogDescription>
          </DialogHeader>
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3">
            <p className="font-number text-2xl font-bold tracking-wider text-amber-400">{combineSuccess?.reference}</p>
          </div>
          <p className="text-xs text-muted-foreground">{t("combineSuccessNote")}</p>
          <Button className="rounded-xl" onClick={() => setCombineSuccess(null)}>{t("cancel")}</Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
