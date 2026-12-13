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
 *
 * P173 — the two-systems split (level-up rewards vs prop milestones).
 *
 * P174 (owner) — INDIVIDUAL LEVEL REWARDS REDESIGN: every level supported by
 * the reward configuration gets its OWN card (LVL badge, XP requirement,
 * case quantities, theme / profile / terminal background gifts, title+frame,
 * free prop challenge — empty categories are never rendered). Tapping a card
 * opens an expanded details modal separating every reward category with
 * previews. The grouped band cards are gone. The configuration in
 * shared/xp.ts + shared/cosmetics.ts stays the single source of truth — this
 * file only renders it; XP math, grants and entitlements are untouched.
 *
 * P174 — VIP/Premium 1.5× XP boost DISPLAY: the badge and boosted previews
 * come from shared/xp.ts boostedXp(); the server applies the boost
 * server-side (xp-server grantXpOnce + the daily-claim transaction) and this
 * client flag is display-only (see client/src/lib/vip.ts).
 */
import { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useMutation } from "@tanstack/react-query";
import {
  Zap, BadgeCheck, Lock, Check, Clock, XCircle, PackageCheck,
  Gift, CalendarDays, Trophy, Award,
  Crown, Users, Layers, Palette, Image as ImageIcon, Monitor,
  Package, Coins, Briefcase,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { useLanguage } from "@/lib/language-context";
import { useEconomy, useEconomyInvalidator } from "@/hooks/use-economy";
import { authedFetch } from "@/lib/api";
import { get as rtdbGet, ref as rtdbRef } from "firebase/database";
import { db } from "@/lib/firebase";
import {
  isRankMilestone, levelForXp, levelStyleFor,
  RANK_MAJOR_MILESTONES, totalXpForLevel, xpForNextLevel,
  LEVEL_REWARDS, MAX_LEVEL, XP_RULES, rewardsForLevel, propXpForPurchase,
  LEVEL_TITLES, boostedXp, VIP_XP_MULTIPLIER,
  type RewardStatus,
} from "@shared/xp";
import { COSMETIC_GIFTS_BY_LEVEL, type CosmeticGift, type CosmeticKind } from "@shared/cosmetics";
import { PROFILE_BACKGROUNDS } from "@/lib/profile-backgrounds";
import { isVipProfileActive } from "@/lib/vip";
import { cn } from "@/lib/utils";

const STATUS_META: Record<RewardStatus, { labelKey: string; cls: string; icon: typeof Lock }> = {
  locked: { labelKey: "statusLocked", cls: "border-border/60 text-muted-foreground", icon: Lock },
  eligible: { labelKey: "statusEligible", cls: "border-sky-500/60 bg-sky-500/10 text-sky-300", icon: BadgeCheck },
  pending_review: { labelKey: "rewardStatusPending", cls: "border-amber-500/60 bg-amber-500/10 text-amber-300", icon: Clock },
  approved: { labelKey: "rewardStatusApproved", cls: "border-sky-500/60 bg-sky-500/10 text-sky-300", icon: Check },
  rejected: { labelKey: "rewardStatusRejected", cls: "border-red-500/60 bg-red-500/10 text-red-300", icon: XCircle },
  delivered: { labelKey: "statusDelivered", cls: "border-emerald-500/60 bg-emerald-500/10 text-emerald-300", icon: PackageCheck },
};

// P174 — the prop headline amount (currency, not prose — stays literal).
const PROP_AMOUNT: Record<number, string> = {
  20: "$5,000",
  30: "$10,000",
  40: "$25,000",
  50: "$50,000",
};

// P174 — one card per level that carries ANY configured reward. Levels with
// nothing configured (41–49) collapse into a single "to be announced" note so
// the ladder stays complete without inventing rewards.
const CARD_LEVELS: number[] = Array.from({ length: 50 }, (_, i) => i + 1)
  .filter((L) =>
    rewardsForLevel(L) !== null ||
    (COSMETIC_GIFTS_BY_LEVEL[L]?.length ?? 0) > 0 ||
    LEVEL_TITLES.some((tt) => tt.level === L) ||
    LEVEL_REWARDS.some((r) => r.level === L),
  )
  .concat(LEVEL_REWARDS.filter((r) => r.level > 50).map((r) => r.level))
  .sort((a, b) => a - b);

// P174 — subtle reveal (MotionConfig degrades to opacity-only for
// reduced-motion users app-wide).
const reveal = {
  initial: { opacity: 0, y: 10 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-24px" },
  transition: { duration: 0.28, ease: "easeOut" as const },
};

type CardState = "reached" | "next" | "locked";

interface LevelCardData {
  level: number;
  xp: number;
  cases: { inspire: number; gold: number; trading: number } | null;
  gifts: readonly CosmeticGift[];
  title: (typeof LEVEL_TITLES)[number] | null;
  prop: (typeof LEVEL_REWARDS)[number] | null;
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
  const isMajorMilestone = (RANK_MAJOR_MILESTONES as readonly number[]).includes(level);

  const claims = (ecoAny?.rewardClaims || {}) as Record<string, { status?: string; requestedAt?: number }>;

  const statusFor = (rewardId: string, rewardLevel: number): RewardStatus => {
    // P101.4 — the weekly reward is stored under a week-scoped key
    // ("prop_weekly:w-…"); match any claim key with this reward id
    const claimKey = Object.keys(claims).find((k) => k === rewardId || k.startsWith(`${rewardId}:`));
    const st = claimKey ? claims[claimKey]?.status : undefined;
    // P172 — the $10,000 row renders the EXISTING level-30 free-prop grant
    // (xp-server grantFreePropLevel writes xpGrants/freeProp30, not a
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

  const equippedTitle = (ecoAny?.equippedTitle || "") as string;
  const { user } = useAuth();

  // P174 — display-only VIP flag for the 1.5× XP boost badge/preview (the
  // server re-verifies entitlement on every actual grant). Same path the
  // server reads (users/{uid}/profile) and the same expiry-aware predicate.
  const [vipBoost, setVipBoost] = useState(false);
  const uid = user?.uid;
  useEffect(() => {
    if (!uid) return;
    let alive = true;
    rtdbGet(rtdbRef(db, `users/${uid}/profile`))
      .then((snap: any) => {
        if (alive) setVipBoost(isVipProfileActive(snap?.val?.() ?? null));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [uid]);

  // P174 — the individual level card data, assembled from the shared
  // configuration only (never invented in the UI).
  const cards = useMemo<LevelCardData[]>(
    () =>
      CARD_LEVELS.map((L) => ({
        level: L,
        xp: totalXpForLevel(L),
        cases: rewardsForLevel(L),
        gifts: COSMETIC_GIFTS_BY_LEVEL[L] ?? [],
        title: LEVEL_TITLES.find((tt) => tt.level === L) ?? null,
        prop: LEVEL_REWARDS.find((r) => r.level === L) ?? null,
      })),
    [],
  );
  const nextCardLevel = useMemo(() => cards.find((c) => c.level > level)?.level ?? null, [cards, level]);

  // P174 — expanded details modal state
  const [openCard, setOpenCard] = useState<LevelCardData | null>(null);

  const xpSources = [
    { icon: CalendarDays, label: t("xpSourceDaily"), value: `+${boostedXp(XP_RULES.dailyClaim.xp, vipBoost)} XP` },
    { icon: Gift, label: t("xpSourceCaseInspire"), value: `+${boostedXp(XP_RULES.caseOpen.inspire, vipBoost)} XP` },
    { icon: Gift, label: t("xpSourceCaseGold"), value: `+${boostedXp(XP_RULES.caseOpen.gold, vipBoost)} XP` },
    { icon: Gift, label: t("xpSourceCaseTrading"), value: `+${boostedXp(XP_RULES.caseOpen.trading, vipBoost)} XP` },
    { icon: Crown, label: t("xpSourceVip"), value: `+${boostedXp(XP_RULES.vipFirst.xp, vipBoost)} XP` },
    { icon: Users, label: t("xpSourceReferral"), value: `+${boostedXp(XP_RULES.referral.xp, vipBoost)} XP` },
    // P77 — journal/replay/backtest rows removed (activity XP retired);
    // the prop-purchase row shows the $5K–$200K range compactly.
    // P172 — values come from the shared table (P162 1.2× applied), P174 —
    // and the VIP 1.5× boost rides on top for Premium users.
    {
      icon: Trophy,
      label: t("xpSourceProp"),
      value: `+${boostedXp(propXpForPurchase(5000), vipBoost)}–${boostedXp(propXpForPurchase(200000), vipBoost)} XP`,
    },
  ];

  const CASE_ICONS = { inspire: Package, gold: Coins, trading: Briefcase } as const;

  // P174 — reward preview dot (theme dot class / profile bg tint gradient).
  const giftDot = (g: CosmeticGift) => {
    if (g.kind === "theme") return <span className={cn("h-3 w-3 shrink-0 rounded-full border border-white/25", `theme-dot-${g.id}`)} />;
    if (g.kind === "profile-bg") {
      const tint = PROFILE_BACKGROUNDS.find((p) => p.id === g.id)?.tint;
      return <span className="h-3 w-3 shrink-0 rounded-full border border-white/25" style={tint ? { background: tint } : undefined} />;
    }
    return <Monitor className="h-3 w-3 shrink-0 text-slate-300" />;
  };

  const cardStateFor = (L: number): CardState =>
    level >= L ? "reached" : L === nextCardLevel ? "next" : "locked";

  const renderGiftsByKind = (data: LevelCardData, kind: CosmeticKind, icon: typeof Palette, titleKey: string) => {
    const rows = data.gifts.filter((g) => g.kind === kind);
    if (!rows.length) return null;
    const Icon = icon;
    return (
      <div>
        <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-blue-300/90">
          <Icon className="h-3.5 w-3.5" />{t(titleKey)}
        </p>
        <div className="space-y-1.5">
          {rows.map((g) => (
            <div key={`${g.kind}:${g.id}`} className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1.5">
              {giftDot(g)}
              <span className="min-w-0 flex-1 truncate text-[11px] text-slate-200">{g.label}</span>
              {level >= data.level ? <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" /> : <Lock className="h-3.5 w-3.5 shrink-0 text-slate-500" />}
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 pb-8 pt-6">
      {/* Hero — current level, name, XP, progress and the VIP 1.5× badge */}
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
            {vipBoost && (
              <Badge className="mt-2 gap-1 rounded-full border border-amber-400/60 bg-gradient-to-r from-amber-500/20 to-yellow-500/20 px-2.5 py-1 text-[11px] font-black uppercase tracking-wide text-amber-300 shadow-[0_0_18px_-4px_rgba(245,158,11,0.6)]">
                <Zap className="h-3 w-3" />{t("vipXpBoost")}
              </Badge>
            )}
          </div>
          <div className="w-full max-w-sm space-y-1.5">
            <Progress value={isMax ? 100 : (into / Math.max(1, levelNeed)) * 100} className="h-2.5" />
            <p className="text-center text-xs text-muted-foreground">
              {isMax ? t("levelMaxReached") : t("xpToNext").replace("{n}", remaining.toLocaleString()).replace("{m}", String(level + 1))}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* How XP is earned — transparent; VIP users see their 1.5× boosted values */}
      <Card className="glass-panel border-border/50">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Zap className="h-5 w-5 text-primary" />{t("howToEarnTitle")}
            {vipBoost && (
              <Badge variant="outline" className="ms-1 gap-1 rounded-full border-amber-400/60 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                <Zap className="h-3 w-3" />×1.5
              </Badge>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {xpSources.map((s) => (
            <div key={s.label} className="flex items-center justify-between gap-3 rounded-xl border border-border/50 bg-card/40 px-3 py-2">
              <span className="flex min-w-0 items-center gap-2 text-xs"><s.icon className="h-4 w-4 shrink-0 text-primary" /><span className="truncate">{s.label}</span></span>
              <span className="font-number flex shrink-0 items-center gap-1 text-xs font-bold text-primary">
                {s.value}
                {vipBoost && <span className="rounded bg-amber-500/15 px-1 text-[9px] font-bold text-amber-300">×1.5</span>}
              </span>
            </div>
          ))}
          <p className="pt-1 text-[11px] text-muted-foreground">{vipBoost ? t("vipXpNote") : t("xpSourceHint")}</p>
        </CardContent>
      </Card>

      {/* ============ LEVEL-UP REWARDS — one card per level (P174) ============ */}
      <motion.div {...reveal} className="space-y-3">
        <div className="flex items-center gap-3 px-1">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-blue-500/40 bg-blue-500/10 text-blue-300">
            <Layers className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-bold leading-tight">{t("rewardsLevelUpTitle")}</h2>
            <p className="truncate text-[11px] text-muted-foreground">{t("rewardsLevelUpIntro")}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((data) => {
            const st = cardStateFor(data.level);
            const reached = st === "reached";
            const next = st === "next";
            const rank = levelStyleFor(data.level);
            const propSt = data.prop ? statusFor(data.prop.id, data.prop.level) : null;
            const propClaimed = propSt === "delivered";
            return (
              <motion.button
                key={data.level}
                type="button"
                onClick={() => setOpenCard(data)}
                whileTap={{ scale: 0.985 }}
                className={cn(
                  "group relative w-full overflow-hidden rounded-2xl border p-4 text-left transition-all duration-200 hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/60",
                  "bg-gradient-to-br from-[#070b14] to-[#0b1526]",
                  reached
                    ? "border-emerald-500/40 shadow-[0_0_26px_-10px_rgba(16,185,129,0.55)] hover:border-emerald-400/60"
                    : next
                      ? "border-blue-500/60 shadow-[0_0_30px_-8px_rgba(59,130,246,0.65)] hover:border-blue-400/80"
                      : "border-white/10 opacity-90 hover:border-blue-500/40 hover:opacity-100",
                )}
              >
                {/* ambient top glow */}
                <div
                  className={cn(
                    "pointer-events-none absolute inset-x-0 top-0 h-16",
                    next && "bg-[radial-gradient(90%_100%_at_50%_0%,rgba(59,130,246,0.14),transparent_70%)]",
                    reached && "bg-[radial-gradient(90%_100%_at_50%_0%,rgba(16,185,129,0.10),transparent_70%)]",
                  )}
                />
                <div className="relative flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-3">
                    {/* glowing LVL badge */}
                    <span
                      className={cn(
                        "relative flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl border font-black",
                        reached
                          ? "border-emerald-400/60 bg-emerald-500/10 text-emerald-300 shadow-[0_0_18px_-4px_rgba(16,185,129,0.7)]"
                          : next
                            ? "border-blue-400/70 bg-blue-500/10 text-blue-300 shadow-[0_0_22px_-4px_rgba(59,130,246,0.8)]"
                            : "border-white/15 bg-white/5 text-slate-400",
                      )}
                    >
                      <span className="text-[8px] font-bold tracking-[0.2em] opacity-70">LVL</span>
                      <span className="font-number text-lg leading-none">{data.level}</span>
                    </span>
                    <div className="min-w-0">
                      <p className={cn("truncate text-sm font-bold", next ? "text-blue-200" : reached ? "text-emerald-100" : "text-slate-300")}>
                        {data.title?.name ?? rank.name}
                      </p>
                      <p className="font-number text-[11px] text-blue-300/80">{data.xp.toLocaleString()} XP</p>
                    </div>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider",
                      reached
                        ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-300"
                        : next
                          ? "border-blue-500/60 bg-blue-500/10 text-blue-300"
                          : "border-white/15 bg-white/5 text-slate-400",
                    )}
                  >
                    {reached ? t("lvlReached") : next ? t("lvlNext") : t("statusLocked")}
                  </span>
                </div>
                {/* reward chips — empty categories are never rendered */}
                <div className="relative mt-3 flex flex-wrap gap-1.5">
                  {data.cases && (["inspire", "gold", "trading"] as const).map((k) => {
                    const n = data.cases![k];
                    if (n <= 0) return null;
                    const Icon = CASE_ICONS[k];
                    return (
                      <span key={k} className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] font-bold text-slate-200">
                        <Icon className={cn("h-3 w-3", k === "inspire" ? "text-sky-300" : k === "gold" ? "text-amber-300" : "text-violet-300")} />×{n}
                      </span>
                    );
                  })}
                  {data.gifts.map((g) => (
                    <span key={`${g.kind}:${g.id}`} className="inline-flex max-w-full items-center gap-1 rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] font-medium text-slate-200">
                      {giftDot(g)}
                      <span className="truncate">{g.label}</span>
                    </span>
                  ))}
                  {data.title && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] font-medium text-slate-200">
                      <Award className="h-3 w-3 text-yellow-300" />{data.title.name}
                      {equippedTitle === data.title.id && <span className="rounded bg-emerald-500/20 px-1 text-[9px] font-bold text-emerald-300">✓</span>}
                    </span>
                  )}
                  {data.prop && (
                    <span className={cn(
                      "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold",
                      propClaimed ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" : "border-sky-500/30 bg-sky-500/10 text-sky-300",
                    )}>
                      <Trophy className="h-3 w-3" />{PROP_AMOUNT[data.level] ?? ""}
                    </span>
                  )}
                </div>
              </motion.button>
            );
          })}
        </div>
        {/* the 41–49 gap: no configured rewards — say so instead of inventing */}
        <GapNote />
      </motion.div>

      {/* ============ EXPANDED DETAILS MODAL (P174) ============ */}
      <AnimatePresence>
        {openCard && (
          <Dialog open={!!openCard} onOpenChange={(o) => !o && setOpenCard(null)}>
            <DialogContent className="max-h-[85vh] overflow-y-auto border-white/15 bg-[#080c17] text-foreground sm:max-w-md">
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, ease: "easeOut" }}>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-3">
                    <span
                      className={cn(
                        "flex h-11 w-11 flex-col items-center justify-center rounded-xl border font-black",
                        level >= openCard.level
                          ? "border-emerald-400/60 bg-emerald-500/10 text-emerald-300 shadow-[0_0_18px_-4px_rgba(16,185,129,0.7)]"
                          : "border-blue-400/70 bg-blue-500/10 text-blue-300 shadow-[0_0_22px_-4px_rgba(59,130,246,0.8)]",
                      )}
                    >
                      <span className="text-[8px] font-bold tracking-[0.2em] opacity-70">LVL</span>
                      <span className="font-number text-base leading-none">{openCard.level}</span>
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate">{t("modalTitle").replace("{n}", String(openCard.level))}</span>
                      <span className="font-number block text-[11px] font-normal text-blue-300/80">{openCard.xp.toLocaleString()} XP</span>
                    </span>
                  </DialogTitle>
                </DialogHeader>

                <div className="mt-2 space-y-4">
                  {/* Cases */}
                  {openCard.cases && (openCard.cases.inspire > 0 || openCard.cases.gold > 0 || openCard.cases.trading > 0) && (
                    <div>
                      <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-blue-300/90">
                        <Package className="h-3.5 w-3.5" />{t("caseRewards")}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {(["inspire", "gold", "trading"] as const).map((k) => {
                          const n = openCard.cases![k];
                          if (n <= 0) return null;
                          const Icon = CASE_ICONS[k];
                          return (
                            <span key={k} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-bold text-slate-200">
                              <Icon className={cn("h-4 w-4", k === "inspire" ? "text-sky-300" : k === "gold" ? "text-amber-300" : "text-violet-300")} />
                              ×{n}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Themes / backgrounds — previews via theme dots / tints */}
                  {renderGiftsByKind(openCard, "theme", Palette, "catThemes")}
                  {renderGiftsByKind(openCard, "profile-bg", ImageIcon, "catProfileBgs")}
                  {renderGiftsByKind(openCard, "terminal-bg", Monitor, "catTerminalBgs")}

                  {/* Titles & frames */}
                  {openCard.title && (() => {
                    const unlocked = level >= openCard.level;
                    const equipped = equippedTitle === openCard.title!.id;
                    return (
                      <div>
                        <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-blue-300/90">
                          <Award className="h-3.5 w-3.5" />{t("titlesTitle")}
                        </p>
                        <div className={cn(
                          "flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2",
                          equipped ? "border-emerald-500/40 bg-emerald-500/[0.08]" : "border-white/10 bg-white/[0.04]",
                        )}>
                          <span className="min-w-0">
                            <span className="block truncate text-xs font-bold text-slate-200">{openCard.title.name}</span>
                            <span className="block text-[10px] text-slate-400">{t("titleFrame")}: {openCard.title.frame}</span>
                          </span>
                          {equipped ? (
                            <Badge variant="outline" className="shrink-0 rounded-full border-emerald-500/60 bg-emerald-500/10 px-2 py-0.5 text-[9px] font-bold uppercase text-emerald-300">
                              {t("titleEquipped")}
                            </Badge>
                          ) : unlocked ? (
                            <Button size="sm" variant="outline" className="h-7 shrink-0 rounded-lg px-2.5 text-[11px]" disabled={equipMutation.isPending} onClick={() => equipMutation.mutate(openCard.title!.id)}>
                              {t("titleEquip")}
                            </Button>
                          ) : (
                            <Lock className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                          )}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Free prop challenge */}
                  {openCard.prop && (() => {
                    const st = statusFor(openCard.prop!.id, openCard.prop!.level);
                    const claimed = st === "delivered";
                    const meta = STATUS_META[st];
                    const MetaIcon = meta.icon;
                    return (
                      <div>
                        <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-blue-300/90">
                          <Trophy className="h-3.5 w-3.5" />{t("propMilestonesTitle")}
                        </p>
                        <div className={cn(
                          "flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2",
                          claimed ? "border-emerald-500/40 bg-emerald-500/[0.08]" : st === "eligible" ? "border-sky-500/40 bg-sky-500/[0.08]" : "border-white/10 bg-white/[0.04]",
                        )}>
                          <span className="min-w-0">
                            <span className="font-number block text-sm font-black text-slate-100">{PROP_AMOUNT[openCard.level] ?? "—"}</span>
                            <span className="block truncate text-[10px] text-slate-400">{t(openCard.prop.labelKey)}</span>
                          </span>
                          {claimed ? (
                            <Badge variant="outline" className="shrink-0 gap-1 rounded-full border-emerald-500/60 bg-emerald-500/10 px-2 py-0.5 text-[9px] font-bold uppercase text-emerald-300">
                              <PackageCheck className="h-3 w-3" />{t("propStateClaimed")}
                            </Badge>
                          ) : (
                            <Badge variant="outline" className={cn("shrink-0 gap-1 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase", meta.cls)}>
                              <MetaIcon className="h-3 w-3" />{t(meta.labelKey)}
                            </Badge>
                          )}
                        </div>
                        <p className="mt-1.5 text-[10px] text-muted-foreground">{t("rewardPendingNote")}</p>
                      </div>
                    );
                  })()}

                  {/* Weekly note on the level-100 card */}
                  {openCard.prop?.id === "prop_weekly" && (
                    <p className="text-[10px] text-muted-foreground">{t("propUnlock100")}</p>
                  )}
                </div>
              </motion.div>
            </DialogContent>
          </Dialog>
        )}
      </AnimatePresence>
    </div>
  );
}

/** P174 — the 41–49 gap: no configured rewards — say so instead of inventing. */
function GapNote() {
  const { t } = useLanguage();
  const gaps: { a: number; b: number }[] = [];
  for (let L = 1; L <= 50; L++) {
    const has =
      rewardsForLevel(L) !== null ||
      (COSMETIC_GIFTS_BY_LEVEL[L]?.length ?? 0) > 0 ||
      LEVEL_TITLES.some((tt) => tt.level === L) ||
      LEVEL_REWARDS.some((r) => r.level === L);
    if (!has) {
      const last = gaps[gaps.length - 1];
      if (last && last.b === L - 1) last.b = L;
      else gaps.push({ a: L, b: L });
    }
  }
  return (
    <>
      {gaps.map((g) => (
        <p key={g.a} className="px-1 text-[11px] text-muted-foreground">
          {t("gapNote").replace("{a}", String(g.a)).replace("{b}", String(g.b))}
        </p>
      ))}
    </>
  );
}
