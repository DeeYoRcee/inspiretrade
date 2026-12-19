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
 * P173 — full rewards UX redesign (owner brief): the page now separates the
 * TWO reward systems into clearly distinct sections —
 *   1. LEVEL-UP REWARDS: case bundles (per level band), cosmetic gifts
 *      grouped by category (dashboard themes / profile backgrounds /
 *      terminal chart backgrounds) and level titles with equip;
 *   2. FREE PROP CHALLENGE MILESTONES: $5,000/$10,000/$25,000/$50,000 at
 *      levels 20/30/40/50 as their own progression (plus the preserved
 *      level-100 weekly eligibility note).
 * The old cramped 50-row schedule with its nested scrollbar is gone —
 * everything flows in the normal page scroll. Grant/entitlement logic is
 * untouched: this file renders shared/server state only.
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { useMutation } from "@tanstack/react-query";
import {
  Zap, BadgeCheck, Lock, Check, Clock, XCircle, PackageCheck,
  Gift, CalendarDays, Trophy, Award,
  Crown, Users, Layers, Palette, Image as ImageIcon, Monitor,
  Package, Coins, Briefcase, TrendingUp } from "lucide-react";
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
  LEVEL_TITLES, REWARD_SCHEDULE_MAX_LEVEL,
  type RewardStatus,
} from "@shared/xp";
import { COSMETIC_GIFTS_BY_LEVEL, LEVEL_TERMINAL_BGS, type CosmeticGift, type CosmeticKind } from "@shared/cosmetics";
import { PROFILE_BACKGROUNDS } from "@/lib/profile-backgrounds";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/* P184 (owner) — BATTLE-PASS MILESTONE SKINS: the special levels wear their
 * own metal (10 Silver · 20 Campfire ember · 30 Lake sapphire · 40 Expert
 * gold · 50 Pro glacier). Visual direction only — reward DATA is untouched. */
/**
 * P187 R5 (owner) — the DECADE PALETTE: every level numeral wears its
 * decade's color band — 0-9 silver-white · 10-19 red · 20-29 blue · 30-39
 * gold. Visual identity only; thresholds and rewards are untouched.
 */
const DECADE_PALETTE: Array<{ text: string; bg: string; border: string }> = [
  { text: "#dbe3ee", bg: "rgba(148,163,184,0.10)", border: "rgba(203,213,225,0.35)" }, // 0-9 · silver-white
  { text: "#fca5a5", bg: "rgba(239,68,68,0.10)", border: "rgba(239,68,68,0.40)" },     // 10-19 · red
  { text: "#93c5fd", bg: "rgba(59,130,246,0.10)", border: "rgba(59,130,246,0.40)" },   // 20-29 · blue
  { text: "#fcd34d", bg: "rgba(245,158,11,0.10)", border: "rgba(245,158,11,0.40)" },   // 30-39 · gold
];

const MILESTONE_SKIN: Record<number, { metal: string; edge: string; glow: string; dark?: boolean }> = {
  10: { metal: "linear-gradient(135deg,#f1f5f9,#94a3b8 48%,#475569)", edge: "rgba(226,232,240,0.7)", glow: "rgba(203,213,225,0.4)", dark: true },
  20: { metal: "linear-gradient(135deg,#ffd9a0,#e07b39 48%,#7c2d12)", edge: "rgba(253,186,116,0.7)", glow: "rgba(249,115,22,0.4)" },
  30: { metal: "linear-gradient(135deg,#bfdbfe,#2563eb 48%,#172554)", edge: "rgba(147,197,253,0.7)", glow: "rgba(59,130,246,0.45)" },
  40: { metal: "linear-gradient(135deg,#fde68a,#a16207 48%,#451a03)", edge: "rgba(253,230,138,0.6)", glow: "rgba(250,204,21,0.35)" },
  50: { metal: "linear-gradient(135deg,#e0f2fe,#0ea5e9 48%,#082f49)", edge: "rgba(186,230,253,0.6)", glow: "rgba(14,165,233,0.4)" },
};

/* P184 — REAL ASSET THUMBS for the reward strip: theme gifts render their
 * theme-dot gradient (the SAME swatch the theme picker uses), profile
 * backgrounds render the actual /backgrounds photo (tint fallback), terminal
 * backgrounds play the actual clip. A ×1 quantity badge rides every thumb. */
function GiftThumb({ g, unlocked }: { g: CosmeticGift; unlocked: boolean }) {
  // P189 R1 (owner) — the compact chips from P188 lost the COLOR previews:
  // each gift now shows a small REAL swatch (terminal clip thumbnail frame,
  // profile image/tint, dashboard theme gradient) BESIDE its name — the
  // media can't fail to render (static assets, no autoplay).
  const dim = !unlocked ? "grayscale brightness-[0.45]" : "";
  let swatch: React.ReactNode = null;
  if (g.kind === "terminal-bg") {
    const id = g.id.startsWith("video:") ? g.id.slice(6) : g.id;
    swatch = (
      <span className={cn("relative h-6 w-9 shrink-0 overflow-hidden rounded border border-border/50 bg-muted", dim)}>
        <img src={`/bg-thumbs/${id}.jpg`} aria-hidden loading="lazy" alt="" className="h-full w-full object-cover" />
      </span>
    );
  } else if (g.kind === "profile-bg") {
    const def = PROFILE_BACKGROUNDS.find((b) => b.id === g.id);
    swatch = (
      <span
        className={cn("relative h-6 w-9 shrink-0 overflow-hidden rounded border border-border/50 bg-muted", dim)}
        style={!def?.src ? { background: def?.tint } : undefined}
      >
        {def?.src && <img src={def.src} aria-hidden loading="lazy" alt="" className="h-full w-full object-cover" />}
      </span>
    );
  } else {
    swatch = <span className={cn("block h-6 w-9 shrink-0 rounded border border-border/50", `theme-dot-${g.id}`, dim)} />;
  }
  return (
    <span title={g.label} className="inline-flex max-w-[150px] shrink-0 items-center gap-1.5 truncate rounded-md border border-border/40 bg-muted/30 px-1 py-1 text-[9px] font-bold leading-tight text-muted-foreground/80">
      {swatch}
      <span className="truncate">{g.label.replace(" ✦", "")}</span>
    </span>
  );
}



/**
 * P185 R1 (owner brief §2) — the PREMIUM GLASS metallic level emblem: a
 * custom geometric shield in layered chrome (a three-stop metal gradient
 * around a beveled inner panel), the user's ACTUAL current level, and a
 * restrained neon-green accent arc (opacity pulse only — static under
 * prefers-reduced-motion, no continuous heavy animation).
 */
function LevelEmblem({ level, accent = "#34d399" }: { level: number; accent?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  return (
    <svg viewBox="0 0 64 72" className="h-14 w-12 shrink-0 drop-shadow-[0_6px_14px_rgba(0,0,0,0.55)]" aria-hidden>
      <defs>
        <linearGradient id={`${uid}m`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f8fafc" />
          <stop offset="0.42" stopColor="#8f9bb0" />
          <stop offset="0.58" stopColor="#e2e8f0" />
          <stop offset="1" stopColor="#3f4c63" />
        </linearGradient>
        <linearGradient id={`${uid}p`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#151b26" />
          <stop offset="1" stopColor="#05070c" />
        </linearGradient>
        <linearGradient id={`${uid}g`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={accent} stopOpacity="0.2" />
          <stop offset="0.5" stopColor={accent} stopOpacity="0.95" />
          <stop offset="1" stopColor={accent} stopOpacity="0.2" />
        </linearGradient>
      </defs>
      {/* the metallic shield shell */}
      <path d="M32 2 L58 12 V40 C58 54 46 64 32 70 C18 64 6 54 6 40 V12 Z" fill={`url(#${uid}m)`} stroke="rgba(255,255,255,0.35)" strokeWidth="1" />
      {/* beveled inner panel */}
      <path d="M32 8 L52 16 V40 C52 50 43 58.5 32 63.5 C21 58.5 12 50 12 40 V16 Z" fill={`url(#${uid}p)`} stroke="rgba(148,163,184,0.25)" strokeWidth="0.7" />
      {/* green accent arc + the level number */}
      <path d="M18 46 A15 15 0 0 1 46 46" fill="none" stroke={`url(#${uid}g)`} strokeWidth="2" strokeLinecap="round" className="p182-ring-pulse" />
      <text x="32" y="40" textAnchor="middle" fontSize="17" fontWeight="900" fill="#f8fafc">{level}</text>
      <text x="32" y="52" textAnchor="middle" fontSize="5.5" fontWeight="700" letterSpacing="2.2" fill={accent}>LEVEL</text>
      <circle cx="32" cy="60" r="2" fill={accent} opacity="0.85" />
    </svg>
  );
}

const STATUS_META: Record<RewardStatus, { labelKey: string; cls: string; icon: typeof Lock }> = {
  locked: { labelKey: "statusLocked", cls: "border-border/60 text-muted-foreground", icon: Lock },
  eligible: { labelKey: "statusEligible", cls: "border-sky-500/60 bg-sky-500/10 text-sky-300", icon: BadgeCheck },
  pending_review: { labelKey: "rewardStatusPending", cls: "border-amber-500/60 bg-amber-500/10 text-amber-300", icon: Clock },
  approved: { labelKey: "rewardStatusApproved", cls: "border-sky-500/60 bg-sky-500/10 text-sky-300", icon: Check },
  rejected: { labelKey: "rewardStatusRejected", cls: "border-red-500/60 bg-red-500/10 text-red-300", icon: XCircle },
  delivered: { labelKey: "statusDelivered", cls: "border-emerald-500/60 bg-emerald-500/10 text-emerald-300", icon: PackageCheck },
};

// P173 — the prop milestone cards (level → headline amount). The full
// sentence still comes from the shared labelKey; the amount is currency,
// not prose, so it stays literal.
const PROP_AMOUNT: Record<number, string> = {
  20: "$5,000",
  30: "$10,000",
  40: "$25,000",
  50: "$50,000",
};

// P176 (owner) — EVERY level 1–39 renders as its OWN individual card; the
// P173 grouped range bands (1–4, 5–9, …) are gone. Each card reads only that
// level's own rewards from the authoritative sources — rewardsForLevel(L)
// cases, COSMETIC_GIFTS_BY_LEVEL[L] cosmetics, LEVEL_TITLES / LEVEL_REWARDS
// milestones — nothing is redistributed or duplicated between levels.
const LEVEL_CARDS: number[] = Array.from(
  { length: REWARD_SCHEDULE_MAX_LEVEL },
  (_, i) => i + 1,
);

// P173 — subtle reveal for the redesigned sections (MotionConfig degrades
// to opacity-only for reduced-motion users app-wide).
const reveal = {
  initial: { opacity: 0, y: 10 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-32px" },
  transition: { duration: 0.28, ease: "easeOut" as const },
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
  // P121 (owner) — the prestige/milestone road-ahead rows are gone from the
  // hero card; only the shared per-level progress stays. The PHASE 104
  // prestige-boundary caption (100/200/…/1000) still marks the big ranks.
  const isMajorMilestone = (RANK_MAJOR_MILESTONES as readonly number[]).includes(level);

  const claims = (ecoAny?.rewardClaims || {}) as Record<string, { status?: string; requestedAt?: number }>;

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

  const equippedTitle = (ecoAny?.equippedTitle || "") as string;

  // P176 — the per-level detail dialog state (owner: clicking a card opens
  // its detailed reward view)
  // P183 (owner) — smart scroll window refs: the container auto-positions the
  // current level (4 above + current + 5 below) on open and on level change
  // ONLY — manual scrolling is never hijacked.
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const currentRowRef = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    const box = scrollContainerRef.current;
    const row = currentRowRef.current;
    if (!box || !row) return;
    // center the current level inside the ~10-row window (no snap-back later)
    const target = row.offsetTop + row.offsetHeight / 2 - box.clientHeight / 2;
    box.scrollTop = Math.max(0, target);
    // re-run when the live level (economy/{uid}/xp) changes
  }, [level]);
  const [detailLevel, setDetailLevel] = useState<number | null>(null);
  // claimed = the level was REACHED: applyLevelBundles (shared/level-rewards)
  // credits every crossed level's bundle EXACTLY ONCE (xpGrants/levelRewards
  // markers), so level >= L guarantees the credit; the marker map confirms it
  // when the economy snapshot carries it.
  const levelMarkers = (ecoAny?.xpGrants?.levelRewards || {}) as Record<string, unknown>;
  const isLevelClaimed = (L: number) => level >= L || !!levelMarkers[String(L)];

  // P173 — cosmetic gifts grouped by CATEGORY (the owner brief: group the
  // rewards so users understand what each unlocks and where it is used).
  const giftsByKind = useMemo(() => {
    const rows = Object.entries(COSMETIC_GIFTS_BY_LEVEL).flatMap(([lv, gifts]) =>
      gifts.map((g) => ({ ...g, level: Number(lv) })),
    );
    const byKind = (kind: CosmeticKind) =>
      rows.filter((g) => g.kind === kind).sort((a, b) => a.level - b.level);
    return {
      theme: byKind("theme"),
      "profile-bg": byKind("profile-bg"),
      "terminal-bg": byKind("terminal-bg"),
    } as Record<CosmeticKind, (CosmeticGift & { level: number })[]>;
  }, []);

  // P173 — the four prop milestone cards (major levels only here; the level
  // 100 weekly eligibility rides a slim note row below the grid).
  const propMajors = useMemo(() => LEVEL_REWARDS.filter((r) => r.level in PROP_AMOUNT), []);
  const propWeekly = LEVEL_REWARDS.find((r) => r.id === "prop_weekly");
  const claimedCount = propMajors.filter((r) => statusFor(r.id, r.level) === "delivered").length;

  const xpSources = [
    { icon: CalendarDays, label: t("xpSourceDaily"), value: `+${XP_RULES.dailyClaim.xp} XP` },
    { icon: Gift, label: t("xpSourceCaseInspire"), value: `+${XP_RULES.caseOpen.inspire} XP` },
    { icon: Gift, label: t("xpSourceCaseGold"), value: `+${XP_RULES.caseOpen.gold} XP` },
    { icon: Gift, label: t("xpSourceCaseTrading"), value: `+${XP_RULES.caseOpen.trading} XP` },
    { icon: Crown, label: t("xpSourceVip"), value: `+${XP_RULES.vipFirst.xp} XP` },
    { icon: Users, label: t("xpSourceReferral"), value: `+${XP_RULES.referral.xp} XP` },
    // P77 — journal/replay/backtest rows removed (activity XP retired);
    // the prop-purchase row shows the $5K–$200K range compactly.
    // P188 (owner) — values come straight from the shared tables: the prop
    // range (P162 1.2× multiplier applied) and the P183 PROFIT XP rule.
    { icon: Trophy, label: t("xpSourceProp"), value: `+${propXpForPurchase(5000)}–${propXpForPurchase(200000)} XP` },
    { icon: TrendingUp, label: t("xpSourceTradeProfit"), value: "+1 XP / $1" },
  ];

  const CASE_ICONS = { inspire: Package, gold: Coins, trading: Briefcase } as const;

  const cosmeticCategory = (kind: CosmeticKind, icon: typeof Palette, titleKey: string) => {
    const rows = giftsByKind[kind];
    const Icon = icon;
    return (
      <div key={kind} className="rounded-xl border border-border/50 bg-card/30 p-3 transition-colors duration-200 hover:border-primary/30">
        <div className="mb-2.5 flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-violet-500/40 bg-violet-500/10 text-violet-300">
            <Icon className="h-3.5 w-3.5" />
          </span>
          <span className="min-w-0 flex-1 truncate text-xs font-bold">{t(titleKey)}</span>
          <Badge variant="outline" className="rounded-full border-border/60 px-1.5 py-0 text-[10px] font-bold text-muted-foreground">{rows.length}</Badge>
        </div>
        <div className="space-y-1.5">
          {rows.map((g) => {
            const unlocked = level >= g.level;
            return (
              <div key={`${g.kind}:${g.id}`} className={cn(
                "flex items-center gap-2 rounded-lg border px-2 py-1.5 transition-all duration-200",
                unlocked ? "border-emerald-500/30 bg-emerald-500/[0.06]" : "border-border/40 bg-card/20",
              )}>
                {unlocked
                  ? <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  : <Lock className="h-3.5 w-3.5 shrink-0 text-muted-foreground/50" />}
                <span className={cn(
                  "font-number flex h-5 w-6 shrink-0 items-center justify-center rounded-md text-[10px] font-bold",
                  unlocked ? "border border-emerald-500/40 bg-emerald-500/10 text-emerald-300" : "border border-border/50 bg-muted/40 text-muted-foreground",
                )}>
                  {g.level}
                </span>
                <span className={cn("min-w-0 flex-1 truncate text-[11px]", unlocked ? "font-medium text-foreground" : "text-muted-foreground")}>
                  {g.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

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

      {/* ============ SECTION 1 — LEVEL-UP REWARDS (P173) ============ */}
      <motion.div {...reveal} className="space-y-3">
        <div className="flex items-center gap-3 px-1">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-primary/40 bg-primary/10 text-primary">
            <Layers className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-bold leading-tight">{t("rewardsLevelUpTitle")}</h2>
            <p className="truncate text-[11px] text-muted-foreground">{t("rewardsLevelUpIntro")}</p>
          </div>
        </div>

        {/* 1a — P184 (owner): PREMIUM BATTLE-PASS PROGRESSION TRACK. One
            level = one horizontal progression item on a connected vertical
            rail: the level emblem rides the line, the reward strip shows the
            REAL assets (case bundles as icon tiles, cosmetic gifts as their
            actual theme gradient / background photo / terminal clip, each
            with its ×N badge), and the XP requirement sits aligned on the
            right with a mini progress fill. Milestones (10/20/30/40/50) wear
            their own metal skin and stand taller. Locked levels dim to
            grayscale; the current level glows. Nothing hidden: every reward
            for levels 1-39 is on the row itself and the row still opens the
            detail dialog. Authoritative sources unchanged: rewardsForLevel,
            COSMETIC_GIFTS_BY_LEVEL, LEVEL_TITLES, LEVEL_REWARDS. */}
        {/* P185 R1 (owner) — PREMIUM GLASS container: deep translucent
            charcoal glass, a subtle green ambient light, thin hairline borders
            and layered depth. ONLY this section is restyled — every other
            card on the page keeps its existing design. */}
        <Card className="relative overflow-hidden rounded-2xl border border-white/[0.07] bg-[#070a0f]/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_30px_70px_-32px_rgba(0,0,0,0.95)] backdrop-blur-xl">
          {/* ambient green lighting + a controlled top reflection */}
          <span aria-hidden className="pointer-events-none absolute -left-24 -top-28 h-80 w-80 rounded-full bg-emerald-500/[0.07] blur-3xl" />
          <span aria-hidden className="pointer-events-none absolute -right-24 bottom-0 h-64 w-64 rounded-full bg-emerald-400/[0.05] blur-3xl" />
          <span aria-hidden className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
          <CardHeader className="relative pb-3">
            <CardTitle className="flex items-center gap-3.5 text-base">
              {/* §2 — the 3D metallic emblem carries the user's ACTUAL level */}
              <LevelEmblem level={level} />
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="flex items-center gap-2">
                  <Package className="h-4.5 w-4.5 text-emerald-400" />
                  <span className="text-transparent bg-gradient-to-r from-foreground via-foreground to-emerald-300/80 bg-clip-text">{t("caseBandsTitle")}</span>
                </span>
                <span className="font-number text-[10px] font-medium tabular-nums text-muted-foreground">
                  {xpTotal.toLocaleString()} XP · {t("traderLevel")} {level} · {style.name}
                </span>
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="relative">
          {/* §3 — the RIGHT-side progression list: the smart scroll window
              (auto-positions the user's level, never hijacks manual scroll)
              around a refined vertical rail. Every level 1-39 keeps its row:
              emblem node on the rail, the REAL reward strip in the middle,
              the XP requirement aligned right with a mini fill. */}
          <div ref={scrollContainerRef} className="relative max-h-[30rem] overflow-y-auto overscroll-contain pr-1 [scrollbar-width:thin]">
            {/*
              P187 R5 (owner) — PREMIUM GLASS MINIMALISM: the battle-pass
              rows previously read as a stack of bordered mini-cards with
              metal skins, glow shadows and a "milestone" chip on every
              tenth level — removed. One compact row per level now sits on
              hairline separators: decade-colored level numeral on the left,
              the REAL reward strip in the middle, the XP requirement on the
              right. The current level carries a restrained accent. Every
              level 1-39, its rewards, the detail dialog and the
              current-level auto-centering scroll are unchanged.
            */}
            <div>
              {LEVEL_CARDS.map((L, idx) => {
                const claimed = isLevelClaimed(L);
                const isCurrent = L === level;
                const locked = L > level;
                const bundle = rewardsForLevel(L);
                const gift = COSMETIC_GIFTS_BY_LEVEL[L] || [];
                const title = LEVEL_TITLES.find((tt) => tt.level === L);
                const prop = LEVEL_REWARDS.find((r) => r.level === L && r.level in PROP_AMOUNT);
                const xpNeed = totalXpForLevel(L);
                const pct = Math.min(100, (xpTotal / Math.max(1, xpNeed)) * 100);
                // §2 — the decade palette: 0-9 silver-white · 10-19 red ·
                // 20-29 blue · 30-39 gold — the level numeral wears its band.
                const dec = DECADE_PALETTE[Math.min(DECADE_PALETTE.length - 1, Math.floor(L / 10))] ?? DECADE_PALETTE[0];
                return (
                  <div
                    key={L}
                    ref={(el) => { if (isCurrent) currentRowRef.current = el; }}
                    onClick={() => setDetailLevel(L)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setDetailLevel(L); }}
                    className={cn(
                      "group/row relative flex cursor-pointer items-center gap-2.5 px-1.5 py-2 text-left outline-none transition-colors duration-150 sm:gap-3 sm:px-2.5",
                      idx > 0 && "border-t border-white/[0.045]",
                      isCurrent
                        ? "bg-emerald-400/[0.055] shadow-[inset_2px_0_0_0_rgba(52,211,153,0.65)]"
                        : "hover:bg-white/[0.03]",
                      locked && "opacity-60",
                    )}
                  >
                    {/* left — the decade-colored level numeral (compact, quiet) */}
                    <span
                      className="font-number flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-[13px] font-black"
                      style={{
                        background: dec.bg,
                        borderColor: dec.border,
                        color: dec.text,
                      }}
                    >
                      {L}
                    </span>

                    {/* middle — status + the REAL reward strip */}
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="flex items-center gap-1.5">
                        <span className={cn("shrink-0 text-[9px] font-bold uppercase tracking-wider", locked ? "text-muted-foreground/50" : "text-muted-foreground")}>Level&nbsp;{L}</span>
                        {isCurrent ? (
                          <span className="rounded-full border border-emerald-400/50 bg-emerald-400/10 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider text-emerald-300">current</span>
                        ) : claimed ? (
                          <Check className="h-3 w-3 shrink-0 text-emerald-400/80" />
                        ) : (
                          <Lock className="h-3 w-3 shrink-0 text-muted-foreground/40" />
                        )}
                        {title && (
                          <span className={cn("truncate text-[10px] font-bold", locked ? "text-muted-foreground/70" : "text-amber-300/80")}>
                            <Award className="mr-0.5 inline h-3 w-3 align-[-2px]" />{title.name}
                          </span>
                        )}
                      </span>
                      {/* §4 — reward previews: REAL assets, recognizable at a glance */}
                      <span className="flex flex-wrap items-center gap-1">
                        {bundle && (["inspire", "gold", "trading"] as const).map((k) => {
                          const n = bundle[k];
                          if (!n) return null;
                          const Icon = CASE_ICONS[k];
                          const tone = k === "inspire" ? "text-sky-300/90 border-sky-500/30 bg-sky-500/[0.08]" : k === "gold" ? "text-amber-300/90 border-amber-500/30 bg-amber-500/[0.08]" : "text-violet-300/90 border-violet-500/30 bg-violet-500/[0.08]";
                          return (
                            <span key={k} className={cn("inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[10px] font-bold", tone, locked && "opacity-50 grayscale")}>
                              <Icon className="h-3 w-3" />×{n}
                            </span>
                          );
                        })}
                        {gift.slice(0, 3).map((g) => (
                          <GiftThumb key={`${g.kind}:${g.id}`} g={g} unlocked={claimed} />
                        ))}
                        {gift.length > 3 && (
                          <span className="rounded-md border border-border/40 px-1.5 py-0.5 text-[9px] font-bold text-muted-foreground">+{gift.length - 3}</span>
                        )}
                        {prop && (
                          <span className={cn("inline-flex items-center gap-0.5 rounded-md border border-sky-500/30 bg-sky-500/[0.08] px-1.5 py-0.5 text-[10px] font-black text-sky-300/90", locked && "opacity-50 grayscale")}>
                            <Trophy className="h-3 w-3" />{PROP_AMOUNT[prop.level]}
                          </span>
                        )}
                      </span>
                    </span>

                    {/* right — the XP requirement with a hairline fill */}
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <span className={cn("font-number text-[10px] font-bold tabular-nums", locked ? "text-muted-foreground/50" : "text-foreground/75")}>
                        {xpNeed.toLocaleString()} XP
                      </span>
                      <Progress value={pct} className={cn("h-1 w-12 sm:w-16", locked && "opacity-40")} />
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
                    </CardContent>
        </Card>
        <Card className="glass-panel border-border/50">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base"><Palette className="h-4.5 w-4.5 text-primary" />{t("cosmeticsTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2.5 sm:grid-cols-3">
            {cosmeticCategory("theme", Palette, "catThemes")}
            {cosmeticCategory("profile-bg", ImageIcon, "catProfileBgs")}
            {cosmeticCategory("terminal-bg", Monitor, "catTerminalBgs")}
          </CardContent>
        </Card>

        {/* 1c — level titles & frames (equip is server-validated) */}
        <Card className="glass-panel border-border/50">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base"><Award className="h-4.5 w-4.5 text-primary" />{t("titlesTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-3">
            {LEVEL_TITLES.map((title) => {
              const unlocked = level >= title.level;
              const equipped = equippedTitle === title.id;
              return (
                <div key={title.id} className={cn(
                  "flex flex-col items-center gap-1.5 rounded-xl border px-3 py-4 text-center transition-all duration-200 hover:-translate-y-0.5",
                  equipped
                    ? "border-emerald-500/50 bg-emerald-500/[0.07] shadow-[0_0_18px_-6px] shadow-emerald-500/30"
                    : unlocked
                      ? "border-primary/50 bg-primary/[0.06]"
                      : "border-border/50 bg-card/20 opacity-70",
                )}>
                  <span className={cn("font-number text-2xl font-black", unlocked ? "text-primary" : "text-muted-foreground")}>{title.level}</span>
                  <span className="text-sm font-bold leading-tight">{title.name}</span>
                  <span className="text-[10px] text-muted-foreground">{t("titleFrame")}: {title.frame}</span>
                  <Badge variant="outline" className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase",
                    equipped ? "border-emerald-500/60 bg-emerald-500/10 text-emerald-300" : unlocked ? "border-sky-500/60 text-sky-300" : "border-border/60 text-muted-foreground")}>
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
      </motion.div>

      {/* ============ SECTION 2 — FREE PROP CHALLENGE MILESTONES (P173) ============ */}
      <motion.div {...reveal} className="space-y-3">
        <div className="flex items-center gap-3 px-1">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-sky-500/40 bg-sky-500/10 text-sky-300">
            <Trophy className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-bold leading-tight">{t("propMilestonesTitle")}</h2>
            <p className="truncate text-[11px] text-muted-foreground">{t("propMilestonesIntro")}</p>
          </div>
        </div>

        <Card className="glass-panel border-border/50">
          <CardContent className="pt-5">
            {/* progression bar — how many milestones are claimed so far */}
            <div className="mb-4 h-1.5 w-full overflow-hidden rounded-full bg-muted/50">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-sky-500 transition-all duration-500"
                style={{ width: `${(claimedCount / propMajors.length) * 100}%` }}
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {propMajors.map((r) => {
                const st = statusFor(r.id, r.level);
                const claimed = st === "delivered";
                const eligible = st === "eligible";
                const meta = STATUS_META[st];
                const MetaIcon = meta.icon;
                return (
                  <div
                    key={r.id}
                    className={cn(
                      "relative flex flex-col items-center gap-1.5 rounded-xl border px-2.5 py-4 text-center transition-all duration-200 hover:-translate-y-0.5",
                      claimed
                        ? "border-emerald-500/50 bg-emerald-500/[0.07] shadow-[0_0_18px_-6px] shadow-emerald-500/30"
                        : eligible
                          ? "border-sky-500/50 bg-sky-500/[0.07]"
                          : "border-border/50 bg-card/20",
                    )}
                  >
                    <span className={cn(
                      "font-number flex h-9 w-9 items-center justify-center rounded-full border-2 text-sm font-black",
                      claimed
                        ? "border-emerald-500/60 bg-emerald-500/10 text-emerald-300"
                        : eligible
                          ? "border-sky-500/60 bg-sky-500/10 text-sky-300"
                          : "border-border/60 bg-muted/30 text-muted-foreground",
                    )}>
                      {r.level}
                    </span>
                    <span className={cn("font-number text-lg font-black tracking-tight", claimed ? "text-emerald-300" : eligible ? "text-sky-300" : "text-muted-foreground")}>
                      {PROP_AMOUNT[r.level]}
                    </span>
                    <span className={cn("text-[10px] leading-tight", claimed || eligible ? "text-foreground/80" : "text-muted-foreground")}>
                      {t(r.labelKey)}
                    </span>
                    {claimed ? (
                      <Badge variant="outline" className="mt-0.5 gap-1 rounded-full border-emerald-500/60 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-300">
                        <PackageCheck className="h-3 w-3" />{t("propStateClaimed")}
                      </Badge>
                    ) : (
                      <Badge variant="outline" className={cn("mt-0.5 gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide", meta.cls)}>
                        <MetaIcon className="h-3 w-3" />{t(meta.labelKey)}
                      </Badge>
                    )}
                  </div>
                );
              })}
            </div>
            {/* preserved: the level-100 weekly eligibility + the auto-grant note */}
            {propWeekly && (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-border/50 bg-card/30 px-3 py-2">
                <span className="flex min-w-0 items-center gap-2 text-[11px]">
                  <span className="font-number flex h-5 w-6 shrink-0 items-center justify-center rounded-md border border-border/50 bg-muted/40 text-[10px] font-bold text-muted-foreground">{propWeekly.level}</span>
                  <span className="truncate text-muted-foreground">{t("propUnlock100")}</span>
                </span>
                <Badge variant="outline" className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase", STATUS_META[statusFor(propWeekly.id, propWeekly.level)].cls)}>
                  {t(STATUS_META[statusFor(propWeekly.id, propWeekly.level)].labelKey)}
                </Badge>
              </div>
            )}
            <p className="pt-2 text-[11px] text-muted-foreground">{t("rewardPendingNote")}</p>
          </CardContent>
        </Card>
      </motion.div>

      {/* ============ P176 — PER-LEVEL DETAIL VIEW ============
          Clicking any individual level card opens this dialog. It renders the
          SAME authoritative sources as the card, expanded: the level's case
          bundle, the XP requirement (with live progress while locked), the
          title+frame milestone (with the existing server-validated equip),
          the level's cosmetic gifts and the prop milestone — nothing invented,
          no reward moved between levels. */}
      <Dialog open={detailLevel !== null} onOpenChange={(v) => { if (!v) setDetailLevel(null); }}>
        <DialogContent className="max-h-[88vh] max-w-md overflow-y-auto rounded-2xl sm:max-w-md">
          {detailLevel !== null && (() => {
            const L = detailLevel;
            const dBundle = rewardsForLevel(L);
            const dGifts = COSMETIC_GIFTS_BY_LEVEL[L] ?? [];
            const dTitle = LEVEL_TITLES.find((tt) => tt.level === L);
            const dProp = LEVEL_REWARDS.find((r) => r.level === L);
            const dStyle = levelStyleFor(L);
            const dClaimed = isLevelClaimed(L);
            const dNext = L === level + 1;
            const dNeed = totalXpForLevel(L);
            const dPropSt = dProp ? statusFor(dProp.id, dProp.level) : null;
            const dPropMeta = dPropSt ? STATUS_META[dPropSt] : null;
            return (
              <>
                <DialogHeader className="pb-1">
                  <DialogTitle className="flex items-center gap-2.5 text-lg">
                    <span
                      className="font-number flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 text-base font-black"
                      style={dStyle.gradient
                        ? { borderColor: dStyle.color, color: dStyle.text, background: dStyle.gradient, boxShadow: `0 0 24px ${dStyle.color}44` }
                        : { borderColor: dStyle.color, color: dStyle.color, background: `${dStyle.color}14` }}
                    >
                      {L}
                    </span>
                    <span className="min-w-0">{t("levelDetailTitle").replace("{n}", String(L))}</span>
                  </DialogTitle>
                </DialogHeader>

                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {dClaimed ? (
                      <Badge variant="outline" className="gap-1 rounded-full border-emerald-500/60 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-300"><Check className="h-3 w-3" />{t("propStateClaimed")}</Badge>
                    ) : dNext ? (
                      <Badge variant="outline" className="gap-1 rounded-full border-primary/60 bg-primary/10 px-2 py-0.5 text-[10px] font-bold uppercase text-primary"><Clock className="h-3 w-3" />{t("levelNext")}</Badge>
                    ) : (
                      <Badge variant="outline" className="gap-1 rounded-full border-border/60 px-2 py-0.5 text-[10px] font-bold uppercase text-muted-foreground"><Lock className="h-3 w-3" />{t("statusLocked")}</Badge>
                    )}
                    <Badge variant="outline" className="font-number rounded-full border-border/60 px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
                      {t("levelReachXp").replace("{n}", dNeed.toLocaleString())}
                    </Badge>
                  </div>

                  {!dClaimed && (
                    <div className="space-y-1">
                      <Progress value={Math.min(100, (xpTotal / Math.max(1, dNeed)) * 100)} className="h-1.5" />
                      <p className="font-number text-[10px] text-muted-foreground">{xpTotal.toLocaleString()} / {dNeed.toLocaleString()} XP</p>
                    </div>
                  )}

                  {dBundle && (
                    <div>
                      <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{t("caseBandsTitle")}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {(["inspire", "gold", "trading"] as const).map((k) => {
                          const n = dBundle[k];
                          if (!n) return null;
                          const Icon = CASE_ICONS[k];
                          const tone = k === "inspire" ? "text-sky-300 border-sky-500/40 bg-sky-500/10" : k === "gold" ? "text-amber-300 border-amber-500/40 bg-amber-500/10" : "text-violet-300 border-violet-500/40 bg-violet-500/10";
                          return (
                            <span key={k} className={cn("inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-bold", tone)}>
                              <Icon className="h-3.5 w-3.5" />×{n}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {dTitle && (
                    <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold">{dTitle.name}</p>
                          <p className="text-[10px] text-muted-foreground">{t("titleFrame")}: {dTitle.frame}</p>
                        </div>
                        {equippedTitle === dTitle.id ? (
                          <Badge variant="outline" className="rounded-full border-emerald-500/60 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-300">{t("titleEquipped")}</Badge>
                        ) : level >= dTitle.level ? (
                          <Button size="sm" variant="outline" className="h-7 shrink-0 rounded-lg px-2.5 text-[11px]" disabled={equipMutation.isPending} onClick={() => equipMutation.mutate(dTitle.id)}>
                            {t("titleEquip")}
                          </Button>
                        ) : (
                          <Badge variant="outline" className="rounded-full border-border/60 px-2 py-0.5 text-[10px] font-bold uppercase text-muted-foreground">{t("statusLocked")}</Badge>
                        )}
                      </div>
                    </div>
                  )}

                  {dProp && dPropMeta && (
                    <div className="rounded-xl border border-sky-500/30 bg-sky-500/[0.06] p-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-number text-lg font-black tracking-tight text-sky-300">{PROP_AMOUNT[dProp.level]}</p>
                          <p className="text-[11px] leading-snug text-muted-foreground">{t(dProp.labelKey)}</p>
                        </div>
                        <Badge variant="outline" className={cn("shrink-0 gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase", dPropMeta.cls)}>
                          {dPropSt === "delivered" ? <PackageCheck className="h-3 w-3" /> : null}
                          {t(dPropMeta.labelKey)}
                        </Badge>
                      </div>
                    </div>
                  )}

                  {dGifts.length > 0 && (
                    <div>
                      <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{t("cosmeticsTitle")}</p>
                      <div className="space-y-1">
                        {dGifts.map((g) => {
                          const un = level >= L;
                          const KindIcon = g.kind === "theme" ? Palette : g.kind === "profile-bg" ? ImageIcon : Monitor;
                          return (
                            <div key={`${g.kind}:${g.id}`} className={cn(
                              "flex items-center gap-2 rounded-lg border px-2 py-1.5",
                              un ? "border-emerald-500/30 bg-emerald-500/[0.06]" : "border-border/40 bg-card/20",
                            )}>
                              {un ? <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" /> : <Lock className="h-3.5 w-3.5 shrink-0 text-muted-foreground/50" />}
                              <KindIcon className="h-3.5 w-3.5 shrink-0 text-violet-300" />
                              <span className={cn("min-w-0 flex-1 truncate text-[11px]", un ? "font-medium text-foreground" : "text-muted-foreground")}>{g.label}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <p className="text-[11px] text-muted-foreground">{t("rewardsScheduleNote")}</p>
                </div>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}
