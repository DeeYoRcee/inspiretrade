/**
 * P74 — Trader Levels: the dedicated Levels section inside the Account area.
 * Reads the server-authoritative economy.xp/level (written ONLY by the
 * rewards dispatcher — clients can never forge XP) and renders everything
 * from the shared progression math (shared/xp.ts).
 *
 * Sections: hero (level, name, XP, progress bar), how-to-earn, the reward
 * roadmap with per-reward status (locked/eligible/pending_review/approved/
 * rejected/delivered), earned badges and the milestone table. Prop rewards
 * are REQUEST-only — the owner reviews them; nothing here promises or
 * performs an automatic payout.
 */
import { useMemo } from "react";
import { motion } from "framer-motion";
import { useMutation } from "@tanstack/react-query";
import {
  Zap, BadgeCheck, Lock, Clock, Check, XCircle, PackageCheck,
  BookOpen, Repeat, Gift, CalendarDays, FlaskConical, Trophy,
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
  levelForXp, levelStyleFor, totalXpForLevel, xpForNextLevel,
  LEVEL_REWARDS, BADGE_REWARDS, MAX_LEVEL, XP_RULES,
  type RewardStatus,
} from "@shared/xp";
import { cn } from "@/lib/utils";

const STATUS_META: Record<RewardStatus, { labelKey: string; cls: string; icon: typeof Lock }> = {
  locked: { labelKey: "statusLocked", cls: "border-border/60 text-muted-foreground", icon: Lock },
  eligible: { labelKey: "statusEligible", cls: "border-emerald-500/60 bg-emerald-500/10 text-emerald-300", icon: BadgeCheck },
  pending_review: { labelKey: "rewardStatusPending", cls: "border-amber-500/60 bg-amber-500/10 text-amber-300", icon: Clock },
  approved: { labelKey: "rewardStatusApproved", cls: "border-sky-500/60 bg-sky-500/10 text-sky-300", icon: Check },
  rejected: { labelKey: "rewardStatusRejected", cls: "border-red-500/60 bg-red-500/10 text-red-300", icon: XCircle },
  delivered: { labelKey: "statusDelivered", cls: "border-emerald-500/60 bg-emerald-500/10 text-emerald-300", icon: PackageCheck },
};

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

  const claims = (ecoAny?.rewardClaims || {}) as Record<string, { status?: string; requestedAt?: number }>;
  const badges = (ecoAny?.badges || {}) as Record<string, { at?: number }>;

  const statusFor = (rewardId: string, rewardLevel: number): RewardStatus => {
    const st = claims[rewardId]?.status;
    if (st) return st as RewardStatus;
    return level >= rewardLevel ? "eligible" : "locked";
  };

  const requestMutation = useMutation({
    mutationFn: async (rewardId: string) =>
      authedFetch("/api/rewards/claim", { action: "prop-reward", rewardId }) as Promise<any>,
    onSuccess: (data: any) => {
      invalidate();
      if (data?.granted) {
        toast({ title: t("rewardRequestSent"), description: t("rewardPendingNote") });
      } else if (data?.reason === "locked") {
        toast({ title: t("statusLocked"), description: t("rewardNeedLevel").replace("{n}", String(data.requiredLevel ?? "")) });
      } else if (data?.reason === "already") {
        toast({ title: t("rewardStatusPending"), description: t("rewardPendingNote") });
      }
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
    { icon: BookOpen, label: t("xpSourceJournal"), value: `+${XP_RULES.journal.xp} XP` },
    { icon: Repeat, label: t("xpSourceReplay"), value: `+${XP_RULES.replay.xp} XP` },
    { icon: Gift, label: t("xpSourceDaily"), value: `+${XP_RULES.dailyClaim.xp} XP` },
    { icon: CalendarDays, label: t("xpSourceWeekly"), value: `+${XP_RULES.weeklyBonus.xp} XP` },
    { icon: FlaskConical, label: t("xpSourceBacktest"), value: `+${XP_RULES.backtest.xp} XP` },
  ];

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 pb-24 pt-6">
      {/* Hero — current level, name, XP and progress */}
      <Card className="glass-panel border-border/50 overflow-hidden">
        <CardContent className="flex flex-col items-center gap-4 py-8">
          <motion.div
            key={level}
            initial={{ scale: 0.82, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 240, damping: 18 }}
            className="flex h-24 w-24 items-center justify-center rounded-full border-4 font-black"
            style={{
              borderColor: style.color, color: style.color, background: `${style.color}14`,
              boxShadow: `0 0 36px ${style.color}30`, fontSize: "2.5rem",
            }}
          >
            {level}
          </motion.div>
          <div className="text-center">
            <p className="text-lg font-bold tracking-tight">{t("traderLevel")} · {style.name}</p>
            <p className="font-number text-sm text-muted-foreground">{xpTotal.toLocaleString()} XP</p>
          </div>
          <div className="w-full max-w-sm space-y-1.5">
            <Progress value={isMax ? 100 : (into / Math.max(1, levelNeed)) * 100} className="h-2.5" />
            <p className="text-center text-xs text-muted-foreground">
              {isMax ? t("levelMaxReached") : t("xpToNext").replace("{n}", remaining.toLocaleString()).replace("{m}", String(level + 1))}
            </p>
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

      {/* Reward roadmap with per-reward claim status */}
      <Card className="glass-panel border-border/50">
        <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-lg"><Trophy className="h-5 w-5 text-primary" />{t("rewardsRoadmapTitle")}</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {LEVEL_REWARDS.map((r) => {
            const st = statusFor(r.id, r.level);
            const meta = STATUS_META[st];
            const MetaIcon = meta.icon;
            const canRequest = r.kind !== "badge" && (st === "eligible" || st === "rejected");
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
                  {canRequest && (
                    <Button size="sm" variant="outline" className="h-7 rounded-lg px-2.5 text-[11px]" disabled={requestMutation.isPending} onClick={() => requestMutation.mutate(r.id)}>
                      {t("requestReward")}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
          <p className="pt-1 text-[11px] text-muted-foreground">{t("rewardPendingNote")}</p>
        </CardContent>
      </Card>

      {/* Earned badges (level history where supported) */}
      <Card className="glass-panel border-border/50">
        <CardHeader className="pb-3"><CardTitle className="text-lg">{t("badgesTitle")}</CardTitle></CardHeader>
        <CardContent className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {BADGE_REWARDS.map((b) => {
            const earned = !!badges[b.id];
            return (
              <div key={b.id} className={cn("flex flex-col items-center gap-1.5 rounded-xl border px-3 py-4 text-center", earned ? "border-amber-500/50 bg-amber-500/10" : "border-border/50 bg-card/30 opacity-50")}>
                <BadgeCheck className={cn("h-6 w-6", earned ? "text-amber-400" : "text-muted-foreground")} />
                <span className="text-[11px] font-semibold leading-tight">{t(b.labelKey)}</span>
                <span className="text-[10px] text-muted-foreground">{t("levelReached").replace("{n}", String(b.level))}</span>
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
            const rewardAt = LEVEL_REWARDS.find((r) => r.level === m.level);
            return (
              <div key={m.level} className={cn("flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-xs", m.done ? "border-emerald-500/40 bg-emerald-500/5" : "border-border/50 bg-card/30")}>
                <span className="flex items-center gap-2 font-semibold">
                  {m.done ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Lock className="h-3.5 w-3.5 text-muted-foreground" />}
                  {t("levelReached").replace("{n}", String(m.level))}
                </span>
                <span className="truncate text-[11px] text-muted-foreground">{rewardAt ? t(rewardAt.labelKey) : ""}</span>
                <span className="font-number shrink-0 font-bold text-muted-foreground">{m.xp.toLocaleString()} XP</span>
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
