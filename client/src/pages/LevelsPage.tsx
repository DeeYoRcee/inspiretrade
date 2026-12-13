/**
 * P74 — Trader Levels: the dedicated Levels section inside the Account area.
 * Reads the server-authoritative economy.xp/level (written ONLY by the
 * rewards dispatcher — clients can never forge XP) and renders everything
 * from the shared progression math (shared/xp.ts).
 *
 * P101.4 — prop rewards are AUTO-GRANTED (the request flow is retired): this
 * page fires a silent prop-reward SYNC on load, the server creates the due
 * prop account(s) immediately (idempotent) and the roadmap just renders the
 * resulting status — no request button, no owner review.
 */
import { useEffect, useMemo } from "react";
import { motion } from "framer-motion";
import { useMutation } from "@tanstack/react-query";
import {
  Zap, BadgeCheck, Lock, Clock, Check, XCircle, PackageCheck,
  BookOpen, Repeat, Gift, CalendarDays, FlaskConical, Trophy, Award,
  Crown, Users, Layers, Palette, Image as ImageIcon, Monitor,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";
import { useEconomy, useEconomyInvalidator } from "@/hooks/use-economy";
import { authedFetch } from "@/lib/api";
import {
  isRankMilestone, levelForXp, levelStyleFor,
  RANK_MAJOR_MILESTONES, totalXpForLevel, xpForNextLevel,
  LEVEL_REWARDS, MAX_LEVEL, XP_RULES, rewardsForLevel, propXpForPurchase,
  LEVEL_TITLES,
  type RewardStatus,
} from "@shared/xp";
import { CASES } from "@shared/fragments";
import { cosmeticsForLevel, type CosmeticGift } from "@shared/cosmetics";
import { cn } from "@/lib/utils";

const STATUS_META: Record<RewardStatus, { labelKey: string; cls: string; icon: typeof Lock }> = {
  locked: { labelKey: "statusLocked", cls: "border-border/60 text-muted-foreground", icon: Lock },
  eligible: { labelKey: "statusEligible", cls: "border-emerald-500/60 bg-emerald-500/10 text-emerald-300", icon: BadgeCheck },
  pending_review: { labelKey: "rewardStatusPending", cls: "border-amber-500/60 bg-amber-500/10 text-amber-300", icon: Clock },
  approved: { labelKey: "rewardStatusApproved", cls: "border-sky-500/60 bg-sky-500/10 text-sky-300", icon: Check },
  rejected: { labelKey: "rewardStatusRejected", cls: "border-red-500/60 bg-red-500/10 text-red-300", icon: XCircle },
  delivered: { labelKey: "statusDelivered", cls: "border-emerald-500/60 bg-emerald-500/10 text-emerald-300", icon: PackageCheck },
};

// P172 — prop badges on the schedule rows (level → i18n key)
const PROP_BADGE_KEY: Record<number, string> = {
  20: "rewardPropBadge20",
  30: "rewardPropBadge30",
  40: "rewardPropBadge40",
  50: "rewardPropBadge50",
};
const PROP_BADGE_LEVELS: number[] = Object.keys(PROP_BADGE_KEY).map(Number);

// P172 — the icon per cosmetic gift kind (theme / profile bg / terminal bg)
function CosmeticIcon({ kind }: { kind: CosmeticGift["kind"] }) {
  if (kind === "theme") return <Palette className="h-3 w-3" />;
  if (kind === "profile-bg") return <ImageIcon className="h-3 w-3" />;
  return <Monitor className="h-3 w-3" />;
}

export default function LevelsPage() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const { data: economy } = useEconomy();
  const invalidate = useEconomyInvalidator();

  const ecoAny = economy as any;
  const xpTotal = Number(ecoAny?.xp) || 0;
  const level = levelForXp(xpTotal);
  const style = levelStyleFor(level);
  const levelStart = totalXpForLevel(level);
  const levelNeed = xpForNextLevel(level);
  const isMax = level >= MAX_LEVEL;
  const into = Math.max(0, xpTotal - levelStart);
  const remaining = Math.max(0, levelNeed - into);
  // P121 (owner) — the prestige/milestone road-ahead rows are gone from the
  // hero card; only the shared per-level progress stays.
  const isMajorMilestone = (RANK_MAJOR_MILESTONES as readonly number[]).includes(level);

  const claims = (ecoAny?.rewardClaims || {}) as Record<string, { status?: string; requestedAt?: number }>;
  // P113 (owner) — display the title+frame milestones (Rookie@10 … Pro@50) in
  // the schedule. The page shows to level 50 (the schedule constant stays at
  // 39 because the SERVER crediting loop is pinned to it — this is UI-only).
  const SCHEDULE_SHOW_TO = 50;
  const titleByLevel = new Map(LEVEL_TITLES.map((tl) => [tl.level, tl]));
  // P76 — level titles replace badges: an owner-set equipped title id
  const equippedTitle = (ecoAny?.equippedTitle || "") as string;

  const statusFor = (rewardId: string, rewardLevel: number): RewardStatus => {
    // P101.4 — the weekly reward is stored under a week-scoped key
    // ("prop_weekly:w-…"); match any claim key with this reward id
    const claimKey = Object.keys(claims).find((k) => k === rewardId || k.startsWith(`${rewardId}:`));
    const st = claimKey ? claims[claimKey]?.status : undefined;
    // P172 — the $10,000 roadmap row renders the EXISTING level-30 free-prop
    // grant (xp-server grantFreePropLevel writes xpGrants/freeProp30, not a
    // rewardClaims entry) so the account is never double-granted
    if (rewardId === "prop10000") {
      const done = !!(ecoAny?.xpGrants?.freeProp30);
      if (done) return "delivered";
      return level >= rewardLevel ? "eligible" : "locked";
    }
    // P84.1 — AUTO-GRANTED on claim/sync: "granted" renders through the
    // delivered meta (the account is already in the prop list)
    if (st === "granted") return "delivered";
    if (st) return st as RewardStatus;
    return level >= rewardLevel ? "eligible" : "locked";
  };

  // P101.4 — silent AUTO-SYNC on load: the server grants every due prop
  // reward immediately (idempotent), no request button exists anymore. Only
  // fires while something is actually eligible to spare the endpoint.
  const anyEligible = LEVEL_REWARDS.some((r) => statusFor(r.id, r.level) === "eligible" || statusFor(r.id, r.level) === "rejected");
  const syncMutation = useMutation({
    mutationFn: async () =>
      authedFetch("/api/rewards/claim", { action: "prop-reward" }) as Promise<any>,
    onSuccess: (data: any) => {
      if (data?.granted) invalidate();
    },
  });
  useEffect(() => {
    if (anyEligible && !syncMutation.isPending && !syncMutation.data) syncMutation.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anyEligible]);

  // P76 — equip an unlocked level title (server-validated against the
  // authoritative level; writes the matching server-owned frame)
  const equipMutation = useMutation({
    mutationFn: async (titleId: string) =>
      authedFetch("/api/rewards/claim", { action: "title-equip", titleId }) as Promise<any>,
    onSuccess: () => {
      invalidate();
      toast({ title: t("titleEquipped") });
    },
    onError: (error: any) => {
      toast({ title: t("serverError"), description: String(error?.message || ""), variant: "destructive" });
    },
  });

  // milestone window — a few achieved levels + the next ones
  const milestones = useMemo(() => {
    const rows: { level: number; xp: number; done: boolean }[] = [];
    for (let L = Math.max(2, level - 2); L <= Math.min(MAX_LEVEL, level + 6); L++) {
      rows.push({ level: L, xp: totalXpForLevel(L), done: L <= level });
    }
    return rows;
  }, [level]);

  const xpSources = [
    { icon: CalendarDays, label: t("xpSourceDaily"), value: `+${XP_RULES.dailyClaim.xp} XP` },
    { icon: Gift, label: t("xpSourceCaseInspire"), value: `+${XP_RULES.caseOpen.inspire} XP` },
    { icon: Gift, label: t("xpSourceCaseGold"), value: `+${XP_RULES.caseOpen.gold} XP` },
    { icon: Gift, label: t("xpSourceCaseTrading"), value: `+${XP_RULES.caseOpen.trading} XP` },
    { icon: Crown, label: t("xpSourceVip"), value: `+${XP_RULES.vipFirst.xp} XP` },
    { icon: Users, label: t("xpSourceReferral"), value: `+${XP_RULES.referral.xp} XP` },
    // P77 — journal/replay/backtest rows removed (activity XP retired);
    // the prop-purchase row shows the $5K–$200K range compactly.
    // P172 (owner) — the values now come straight from the shared table with
    // the P162 1.2× multiplier applied (36 … 480), never a hardcoded guess.
    { icon: Trophy, label: t("xpSourceProp"), value: `+${propXpForPurchase(5000)}–${propXpForPurchase(200000)} XP` },
  ];

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 pb-8 pt-6">
      {/* Hero — current level, name, XP and progress */}
      <Card className="glass-panel border-border/50 overflow-hidden">
        <CardContent className="flex flex-col items-center gap-4 py-8">
          <motion.div
            key={level}
            initial={{ scale: 0.82, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 240, damping: 18 }}
            className={`flex h-24 w-24 items-center justify-center rounded-full border-4 font-black ${style.animated ? "it-rank-badge-shimmer" : ""}`}
            style={style.gradient
              ? { borderColor: style.color, color: style.text, background: style.gradient, boxShadow: `0 0 36px ${style.color}55`, fontSize: "2.5rem" }
              : {
                  borderColor: style.color, color: style.color, background: `${style.color}14`,
                  boxShadow: `0 0 36px ${style.color}30`, fontSize: "2.5rem",
                }}
          >
            {level}
          </motion.div>
          <div className="text-center">
            <p className="text-lg font-bold tracking-tight">{t("traderLevel")} · {style.name}</p>
            {/* PHASE 104 — the 100/200/…/1000 prestige boundaries get their own caption */}
            {isRankMilestone(level) && (
              <p className="text-[10px] font-bold uppercase tracking-[0.3em]" style={{ color: style.color }}>
                {level >= MAX_LEVEL ? "MAX LEVEL 1000 · INFINITE LEGEND" : isMajorMilestone ? "Prestige Rank" : "New Rank"}
              </p>
            )}
            <p className="font-number text-sm text-muted-foreground">{xpTotal.toLocaleString()} XP</p>
          </div>
          <div className="w-full max-w-sm space-y-1.5">
            <Progress value={isMax ? 100 : (into / Math.max(1, levelNeed)) * 100} className="h-2.5" />
            <p className="text-center text-xs text-muted-foreground">
              {isMax ? t("levelMaxReached") : t("xpToNext").replace("{n}", remaining.toLocaleString()).replace("{m}", String(level + 1))}
            </p>
            {/* P121 (owner) — the prestige strip ("→ Professional Trader @ 30
                … 20%" + its bar), the "→ next rank" line and the "Next: … at
                level N" milestone line are REMOVED from the hero card: the
                card shows only level, rank, XP and the per-level bar. */}
          </div>
        </CardContent>
      </Card>

      {/* How XP is earned — transparent, anti-farm caps shown */}
      <Card className="glass-panel border-border/50">
        <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-lg"><Zap className="h-5 w-5 text-primary" />{t("howToEarnTitle")}</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {xpSources.map((s) => (
            <div key={s.label} className="flex items-center justify-between gap-3 rounded-xl border border-border/50 bg-card/40 px-3 py-2">
              <span className="flex min-w-0 items-center gap-2 text-xs"><s.icon className="h-4 w-4 shrink-0 text-primary" /><span className="truncate">{s.label}</span></span>
              <span className="font-number shrink-0 text-xs font-bold text-primary">{s.value}</span>
            </div>
          ))}
          <p className="pt-1 text-[11px] text-muted-foreground">{t("xpSourceHint")}</p>
        </CardContent>
      </Card>

      {/* P76 + PHASE 102 — FULL per-level reward schedule (every level 1–39,
          vertically scrollable; beyond 39 nothing is invented). Case bundles
          are credited automatically on level-up by the server; level 30
          additionally carries the free $10,000 2-Step prop account. */}
      <Card className="glass-panel border-border/50">
        <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-lg"><Layers className="h-5 w-5 text-primary" />{t("rewardsScheduleTitle")}</CardTitle></CardHeader>
        <CardContent>
          <div className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
            {Array.from({ length: SCHEDULE_SHOW_TO }, (_, i) => i + 1).map((L) => {
              const bundle = rewardsForLevel(L);
              const reached = level >= L;
              const parts = bundle
                ? [
                    bundle.inspire ? `${bundle.inspire}× ${CASES.inspire.name}` : "",
                    bundle.gold ? `${bundle.gold}× ${CASES.gold.name}` : "",
                    bundle.trading ? `${bundle.trading}× ${CASES.trading.name}` : "",
                  ].filter(Boolean).join(" + ")
                : t("rewardTba");
              return (
                <div key={L} className={cn("flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-xs", reached ? "border-emerald-500/40 bg-emerald-500/5" : "border-border/50 bg-card/30")}>
                  <span className="flex shrink-0 items-center gap-2 font-semibold">
                    {reached ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Lock className="h-3.5 w-3.5 text-muted-foreground" />}
                    {t("levelReached").replace("{n}", String(L))}
                  </span>
                  <span className={cn("flex min-w-0 flex-col items-end gap-1 text-right text-[11px]", reached ? "text-foreground" : "text-muted-foreground")}>
                    <span className="truncate">{parts}</span>
                    {/* P172 (owner) — the prop badges ride their level rows:
                        $5,000 @20, $10,000 @30, $25,000 @40, $50,000 @50
                        (all auto-granted, never re-granted) */}
                    {PROP_BADGE_LEVELS.includes(L) && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/50 bg-sky-500/10 px-1.5 py-0.5 font-semibold text-sky-300">
                        <Trophy className="h-3 w-3" />{t(PROP_BADGE_KEY[L])}
                      </span>
                    )}
                    {/* P172 (owner) — the cosmetic gifts (themes / profile /
                        terminal backgrounds) are visible on their level rows */}
                    {cosmeticsForLevel(L).map((g) => (
                      <span key={`${g.kind}:${g.id}`} className="inline-flex items-center gap-1 rounded-full border border-violet-500/50 bg-violet-500/10 px-1.5 py-0.5 font-semibold text-violet-300">
                        <CosmeticIcon kind={g.kind} />{g.label}
                      </span>
                    ))}
                    {/* P113 (owner) — the level titles + frames (Rookie@10,
                        Contender@20, Apex@30, Pro@50) are real granted rewards
                        but were invisible in this schedule; show them on their
                        level rows so the user sees WHY the frame/badge arrived. */}
                    {titleByLevel.get(L) && (
                      <span className={cn("inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 font-semibold",
                        reached ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-300" : "border-border/60 bg-card/40 text-muted-foreground")}>
                        <Award className="h-3 w-3" />
                        {t("rewardTitleAt").replace("{title}", titleByLevel.get(L)!.name).replace("{frame}", titleByLevel.get(L)!.frame ?? "—")}
                      </span>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
          <p className="pt-2 text-[11px] text-muted-foreground">{t("rewardsScheduleNote")}</p>
        </CardContent>
      </Card>

      {/* Prop rewards — P101.4 AUTO-GRANTED (the request flow is retired) */}
      <Card className="glass-panel border-border/50">
        <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-lg"><Trophy className="h-5 w-5 text-primary" />{t("rewardsRoadmapTitle")}</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {LEVEL_REWARDS.map((r) => {
            const st = statusFor(r.id, r.level);
            const meta = STATUS_META[st];
            const MetaIcon = meta.icon;
            return (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/50 bg-card/40 px-3 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="font-number flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-muted/40 text-xs font-bold">{r.level}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-semibold">{t(r.labelKey)}</span>
                    <span className="text-[11px] text-muted-foreground">{t("levelReached").replace("{n}", String(r.level))}</span>
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge variant="outline" className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide", meta.cls)}>
                    <MetaIcon className="mr-1 h-3 w-3" />{t(meta.labelKey)}
                  </Badge>
                </div>
              </div>
            );
          })}
          <p className="pt-1 text-[11px] text-muted-foreground">{t("rewardPendingNote")}</p>
        </CardContent>
      </Card>

      {/* P76 — level TITLES (the badge system is removed). PHASE 112: the
          milestone family is 10 / 20 / 30 / 40 / 50 — every title now carries
          its level-band frame; equipping is server-validated. */}
      <Card className="glass-panel border-border/50">
        <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-lg"><BadgeCheck className="h-5 w-5 text-primary" />{t("titlesTitle")}</CardTitle></CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-3">
          {LEVEL_TITLES.map((title) => {
            const unlocked = level >= title.level;
            const equipped = equippedTitle === title.id;
            return (
              <div key={title.id} className={cn("flex flex-col items-center gap-1.5 rounded-xl border px-3 py-4 text-center", unlocked ? "border-primary/50 bg-primary/5" : "border-border/50 bg-card/30 opacity-60")}>
                <span className={cn("font-number text-2xl font-black", unlocked ? "text-primary" : "text-muted-foreground")}>{title.level}</span>
                <span className="text-sm font-bold leading-tight">{title.name}</span>
                <span className="text-[10px] text-muted-foreground">{t("titleFrame")}: {title.frame}</span>
                <Badge variant="outline" className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase", equipped ? "border-emerald-500/60 bg-emerald-500/10 text-emerald-300" : unlocked ? "border-sky-500/60 text-sky-300" : "border-border/60 text-muted-foreground")}>
                  {equipped ? t("titleEquipped") : unlocked ? t("titleUnlockable") : t("statusLocked")}
                </Badge>
                {unlocked && !equipped && (
                  <Button size="sm" variant="outline" className="h-7 rounded-lg px-2.5 text-[11px]" disabled={equipMutation.isPending} onClick={() => equipMutation.mutate(title.id)}>
                    {t("titleEquip")}
                  </Button>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* Milestones — previous (achieved) and upcoming */}
      <Card className="glass-panel border-border/50">
        <CardHeader className="pb-3"><CardTitle className="text-lg">{t("milestonesTitle")}</CardTitle></CardHeader>
        <CardContent className="space-y-1.5">
          {milestones.map((m) => {
            const bundle = rewardsForLevel(m.level);
            const rewardText = bundle
              ? `${bundle.inspire}× ${CASES.inspire.name}${bundle.gold ? ` + ${bundle.gold}× ${CASES.gold.name}` : ""}${bundle.trading ? ` + ${bundle.trading}× ${CASES.trading.name}` : ""}`
              : "";
            return (
              <div key={m.level} className={cn("flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-xs", m.done ? "border-emerald-500/40 bg-emerald-500/5" : "border-border/50 bg-card/30")}>
                <span className="flex items-center gap-2 font-semibold">
                  {m.done ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Lock className="h-3.5 w-3.5 text-muted-foreground" />}
                  {t("levelReached").replace("{n}", String(m.level))}
                </span>
                <span className="truncate text-[11px] text-muted-foreground">{rewardText}</span>
                <span className="font-number shrink-0 font-bold text-muted-foreground">{m.xp.toLocaleString()} XP</span>
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
