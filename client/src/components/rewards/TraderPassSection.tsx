import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, BadgeCheck, Check, Clock3, Coins, Crown, Gift, Gem, Lock, Puzzle, Sparkles, Volume2, VolumeX, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { authedFetch } from "@/lib/api";
import {
  TRADER_PASS_MAX_LEVEL,
  TRADER_PASS_REWARDS,
  traderPassRewardLabel,
  traderPassSeasonStatus,
  type TraderPassCase,
  type TraderPassLevelReward,
  type TraderPassReward,
} from "@shared/trader-pass";
import { cn } from "@/lib/utils";
import { playLevelUpChime } from "@/components/level/LevelUpCelebration";

/* P311 (owner) — COMPLETE PREMIUM ROYALE PASS REDESIGN.
 *
 * The previous rendering was a plain dashboard panel; this is a cinematic
 * seasonal pass in the InspireTrade identity: dark graphite + deep emerald
 * with restrained metallic-gold details, a lighting-driven hero, a prominent
 * progression display, a featured next-reward showcase and a rich 50-level
 * reward track with distinct (but restrained) category identities and special
 * presentations for the two major rewards (levels 30 and 50).
 *
 * STRICT FUNCTIONALITY PRESERVATION — all data/logic is byte-identical to
 * P313's implementation: the same /api/rewards/claim state query (15s),
 * the same claim / celebration-seen / purchase mutations, the same season
 * countdown, XP math (100 XP per level, 5,000 max), claim eligibility
 * (unlocked + premium + active season), fragment inventory strip and season
 * history. Only the presentation layer changed. All animation is
 * transform/opacity-based with reduced-motion guards.
 */

interface PassState {
  season: { id: string; number: number; name: string; startsAt: number; endsAt: number };
  seasonStatus: "upcoming" | "active" | "ended";
  seasonXp: number;
  level: number;
  premium: boolean;
  claims: Record<string, { status: "claimed"; claimedAt: number; reward: TraderPassReward; accountId?: string }>;
  notifications: Record<string, { status: "pending" | "seen"; createdAt: number; seenAt?: number }>;
  pendingCelebrations: { seasonId: string; seasonName: string; level: number; createdAt: number }[];
  history: {
    seasonId: string;
    seasonName: string;
    seasonXp: number;
    level: number;
    premium: boolean;
    endedAt: number;
    claims: { level: number; claimedAt: number; reward: TraderPassReward; accountId?: string }[];
  }[];
  fragmentProgress: Record<string, { count: number; denominator: number; label: string }>;
  purchaseConfigured: boolean;
}

interface PassResponse { ok: true; pass: PassState }

function countdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return `${days}d ${String(hours).padStart(2, "0")}h ${String(minutes).padStart(2, "0")}m ${String(seconds).padStart(2, "0")}s`;
}

function countdownParts(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return {
    d: Math.floor(total / 86400),
    h: Math.floor((total % 86400) / 3600),
    m: Math.floor((total % 3600) / 60),
    s: total % 60,
  };
}

const MONTH_FMT = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const MONTH_YEAR_FMT = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

/* ── P311 reward identity system: distinct but restrained category art ──
   Trading Case (emerald), Inspire Case (teal-green), Gold Case (gold),
   Prop Account Fragments (graphite + gold), Full Prop Account (rich gold).
   Everything stays inside the dark emerald / graphite / white / gold system. */

const CASE_STYLE: Record<TraderPassCase, { tile: string; icon: JSX.Element; edge: string }> = {
  trading: {
    tile: "bg-[radial-gradient(circle_at_30%_20%,rgba(16,185,129,0.32),rgba(6,20,14,0.9))]",
    icon: <Gift className="h-7 w-7 text-emerald-300" />,
    edge: "border-emerald-400/30",
  },
  inspire: {
    tile: "bg-[radial-gradient(circle_at_30%_20%,rgba(52,211,153,0.30),rgba(4,19,16,0.9))]",
    icon: <Sparkles className="h-7 w-7 text-teal-200" />,
    edge: "border-teal-300/25",
  },
  gold: {
    tile: "bg-[radial-gradient(circle_at_30%_20%,rgba(245,200,106,0.30),rgba(24,18,8,0.9))]",
    icon: <Coins className="h-7 w-7 text-amber-300" />,
    edge: "border-amber-300/30",
  },
};

function RewardArt({ reward, large = false }: { reward: TraderPassReward; large?: boolean }) {
  const size = large ? "h-20 w-20 rounded-3xl" : "h-14 w-14 rounded-2xl";
  if (reward.kind === "case") {
    const style = CASE_STYLE[reward.caseType];
    return (
      <span className={cn("relative flex shrink-0 items-center justify-center border shadow-[inset_0_1px_0_rgba(255,255,255,0.10)]", size, style.tile, style.edge)}>
        {large ? <span className="scale-[1.35]">{style.icon}</span> : style.icon}
        {reward.quantity > 1 && (
          <span className="absolute -right-1.5 -top-1.5 rounded-full border border-black/40 bg-black/70 px-1.5 py-0.5 font-number text-[9px] font-black text-white">×{reward.quantity}</span>
        )}
      </span>
    );
  }
  if (reward.kind === "fragment") {
    return (
      <span className={cn("relative flex shrink-0 items-center justify-center border border-amber-200/20 bg-[radial-gradient(circle_at_30%_20%,rgba(148,163,184,0.22),rgba(10,12,11,0.92))] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]", size)}>
        {large ? <span className="scale-[1.35]"><Puzzle className="h-7 w-7 text-slate-200" /></span> : <Puzzle className="h-7 w-7 text-slate-200" />}
        <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded-full border border-amber-200/25 bg-black/75 px-1.5 py-0.5 font-number text-[9px] font-black text-amber-200">
          ${reward.accountSize >= 1000 ? `${Math.round(reward.accountSize / 1000)}K` : reward.accountSize}
        </span>
      </span>
    );
  }
  /* full prop account — the richest gold treatment */
  return (
    <span className={cn("relative flex shrink-0 items-center justify-center border border-amber-300/45 bg-[radial-gradient(circle_at_30%_20%,rgba(245,200,106,0.42),rgba(38,26,8,0.94))] shadow-[0_0_22px_-6px_rgba(245,200,106,0.55),inset_0_1px_0_rgba(255,235,180,0.25)]", size)}>
      {large ? <span className="scale-[1.35]"><Crown className="h-7 w-7 text-amber-200" /></span> : <Crown className="h-7 w-7 text-amber-200" />}
    </span>
  );
}

function levelStatus(state: PassState, level: number): "locked" | "unlocked" | "claimed" {
  if (state.claims[String(level)]?.status === "claimed") return "claimed";
  return level <= state.level ? "unlocked" : "locked";
}

const MAJOR_LEVELS = new Set([30, 50]);

export function TraderPassSection() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const reducedMotion = useReducedMotion() ?? false;
  const [now, setNow] = useState(Date.now());
  const [celebration, setCelebration] = useState<{ seasonId: string; seasonName: string; level: number } | null>(null);
  const [handledCelebrations, setHandledCelebrations] = useState<Set<string>>(() => new Set());
  const [soundOn, setSoundOn] = useState(() => {
    try { return localStorage.getItem("it_levelup_sound") === "1"; } catch { return false; }
  });
  const passQuery = useQuery({
    queryKey: ["trader-pass"],
    queryFn: () => authedFetch<PassResponse>("/api/rewards/claim", { action: "trader-pass", operation: "state" }),
    refetchInterval: 15_000,
    staleTime: 5_000,
  });
  const state = passQuery.data?.pass;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const pendingCelebrations = useMemo(() => state
    ? state.pendingCelebrations
      .filter((notification) => !handledCelebrations.has(`${notification.seasonId}/${notification.level}`))
    : [], [handledCelebrations, state]);

  useEffect(() => {
    if (!celebration && pendingCelebrations.length) {
      const { seasonId, seasonName, level } = pendingCelebrations[0];
      setCelebration({ seasonId, seasonName, level });
    }
  }, [celebration, pendingCelebrations]);

  useEffect(() => {
    if (celebration && soundOn) playLevelUpChime();
  }, [celebration, soundOn]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["trader-pass"] });
  const markSeenMutation = useMutation({
    mutationFn: (item: { seasonId: string; level: number }) => authedFetch("/api/rewards/claim", {
      action: "trader-pass",
      operation: "celebration-seen",
      seasonId: item.seasonId,
      level: item.level,
    }),
    onSuccess: (_data, item) => {
      setHandledCelebrations((previous) => new Set(previous).add(`${item.seasonId}/${item.level}`));
      setCelebration(null);
      void refresh();
    },
    onError: (error: Error) => toast({ title: "Could not save level-up", description: error.message, variant: "destructive" }),
  });
  const claimMutation = useMutation({
    mutationFn: (level: number) => authedFetch("/api/rewards/claim", { action: "trader-pass", operation: "claim", level }),
    onSuccess: (_data, level) => {
      toast({ title: `Level ${level} reward claimed`, description: traderPassRewardLabel(TRADER_PASS_REWARDS[level - 1].reward) });
      if (celebration?.level === level && celebration.seasonId === state?.season.id) {
        markSeenMutation.mutate(celebration);
      }
      void refresh();
      queryClient.invalidateQueries({ queryKey: ["economy"] });
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
    },
    onError: (error: Error) => toast({ title: "Reward claim failed", description: error.message, variant: "destructive" }),
  });
  const purchaseMutation = useMutation({
    mutationFn: async () => {
      const result = await authedFetch<{ checkoutUrl: string }>("/api/whop?action=trader-pass-checkout", { seasonId: state?.season.id });
      if (!result.checkoutUrl) throw new Error("Whop did not return a checkout link");
      window.location.assign(result.checkoutUrl);
    },
    onError: (error: Error) => toast({ title: "Trader Pass checkout unavailable", description: error.message, variant: "destructive" }),
  });

  if (passQuery.isError) {
    return <p className="rounded-2xl border border-red-500/25 bg-red-950/20 p-4 text-sm text-red-200">Trader Pass could not be loaded. {String((passQuery.error as Error)?.message || "")}</p>;
  }
  if (passQuery.isLoading || !state) {
    return (
      <section className="overflow-hidden rounded-3xl border border-emerald-500/20 bg-[#07130f] p-5 sm:p-7" aria-label="Trader Pass">
        <div className="h-28 animate-pulse rounded-2xl bg-white/[0.04]" />
      </section>
    );
  }

  const status = traderPassSeasonStatus(state.season, now);
  const countdownTarget = status === "upcoming" ? state.season.startsAt : state.season.endsAt;
  const cd = countdownParts(countdownTarget - now);
  const xpInLevel = state.level >= TRADER_PASS_MAX_LEVEL ? 0 : state.seasonXp - state.level * 100;
  const xpToNext = state.level >= TRADER_PASS_MAX_LEVEL ? 0 : 100 - xpInLevel;
  const progress = state.level >= TRADER_PASS_MAX_LEVEL ? 100 : Math.min(100, Math.max(0, xpInLevel));
  const totalProgress = Math.min(100, (state.seasonXp / (TRADER_PASS_MAX_LEVEL * 100)) * 100);
  const nextReward = state.level < TRADER_PASS_MAX_LEVEL ? TRADER_PASS_REWARDS[state.level] : null;
  const nextRewardXpLeft = nextReward ? Math.max(0, nextReward.xp - state.seasonXp) : 0;
  const nextRewardIsMajor = nextReward != null && MAJOR_LEVELS.has(nextReward.level);
  const celebrationReward = celebration ? TRADER_PASS_REWARDS[celebration.level - 1] : null;
  const celebratingCurrentSeason = celebration?.seasonId === state.season.id;
  const seasonEndLabel = MONTH_FMT.format(new Date(state.season.endsAt - 1));

  const closeCelebration = () => {
    if (celebration && !markSeenMutation.isPending) markSeenMutation.mutate(celebration);
  };

  return (
    <section
      className="relative overflow-hidden rounded-3xl border border-emerald-400/20 bg-[linear-gradient(160deg,#101512_0%,#0a1512_34%,#071009_62%,#050a07_100%)] shadow-[0_40px_120px_-48px_rgba(16,185,129,0.55),0_0_0_1px_rgba(245,200,106,0.05)]"
      aria-label="Trader Pass Season 1"
    >
      {/* ── cinematic background: lighting, depth, gold hairlines ── */}
      <div aria-hidden className="pointer-events-none absolute -right-24 -top-40 h-[420px] w-[420px] rounded-full bg-emerald-500/[0.13] blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -left-32 top-40 h-80 w-80 rounded-full bg-emerald-400/[0.07] blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-200/60 to-transparent" />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-white/[0.035] to-transparent" />
      <div aria-hidden className="pointer-events-none absolute inset-0 opacity-[0.16]"
        style={{ background: "linear-gradient(115deg, transparent 0 34%, rgba(255,255,255,0.06) 40%, transparent 48%, transparent 66%, rgba(245,200,106,0.05) 72%, transparent 82%)" }} />

      {/* ══════════════ HERO ══════════════ */}
      <div className="relative grid gap-6 px-4 pb-2 pt-6 sm:px-7 sm:pt-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(300px,0.85fr)] lg:items-stretch lg:gap-8">
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center gap-2 text-[10px] font-black uppercase tracking-[0.3em]">
            <span className="text-emerald-200/80">INSPIRETRADE</span>
            <span className="h-1 w-1 rounded-full bg-amber-300/90" />
            <span className="bg-gradient-to-r from-amber-200 to-amber-400 bg-clip-text text-transparent">{state.season.name}</span>
          </div>
          <h2 className="font-display text-[34px] font-black leading-[0.95] tracking-[0.04em] text-white sm:text-5xl">
            TRADER{" "}
            <span className="bg-gradient-to-r from-amber-200 via-amber-300 to-amber-100 bg-clip-text text-transparent drop-shadow-[0_2px_18px_rgba(245,200,106,0.35)]">PASS</span>
          </h2>
          <p className="mt-2.5 max-w-xl text-sm text-white/60">Complete missions, earn XP and unlock exclusive rewards!</p>

          {/* season window + monthly countdown */}
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/25 px-3 py-1.5 text-white/70">
              <Clock3 className="h-3.5 w-3.5 text-amber-300/90" />
              {MONTH_FMT.format(new Date(state.season.startsAt))} – {seasonEndLabel}
            </span>
            {status !== "ended" && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-black/25 px-3 py-1.5 text-emerald-100/90">
                {status === "upcoming" ? "Starts in" : "Ends in"} <strong className="font-number tabular-nums">{countdown(countdownTarget - now)}</strong>
              </span>
            )}
            <span className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-bold",
              state.premium ? "border-amber-300/40 bg-amber-300/10 text-amber-200 shadow-[0_0_18px_-6px_rgba(245,200,106,0.6)]" : "border-white/10 bg-black/25 text-white/55",
            )}>
              {state.premium ? <><BadgeCheck className="h-3.5 w-3.5" /> PREMIUM OWNED</> : "PREMIUM REWARD TRACK"}
            </span>
          </div>

          {/* progression — the main visual feature */}
          <div className="mt-6 rounded-2xl border border-white/10 bg-black/30 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] sm:p-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex items-end gap-3">
                {/* level medallion */}
                <span className="relative flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl border border-amber-200/30 bg-[radial-gradient(circle_at_30%_20%,rgba(245,200,106,0.20),rgba(12,14,12,0.95))] shadow-[0_0_24px_-8px_rgba(245,200,106,0.55)]">
                  <span className="font-number text-2xl font-black leading-none text-white">{state.level}</span>
                  <span className="mt-0.5 text-[8px] font-black uppercase tracking-[0.18em] text-amber-200/80">LEVEL</span>
                </span>
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.18em] text-white/45">Season progression</p>
                  <p className="mt-0.5 font-number text-lg font-black text-white">
                    {state.level}<span className="text-sm font-semibold text-white/40"> / {TRADER_PASS_MAX_LEVEL}</span>
                    {state.level >= TRADER_PASS_MAX_LEVEL && <span className="ml-2 align-middle text-xs font-black text-amber-300">MAX LEVEL</span>}
                  </p>
                </div>
              </div>
              <p className="text-right text-xs text-white/55">
                <strong className="font-number text-base text-white">{state.seasonXp.toLocaleString()}</strong> XP earned
                {state.level < TRADER_PASS_MAX_LEVEL && <span className="ml-1.5 whitespace-nowrap">· {xpToNext} XP to level {state.level + 1}</span>}
              </p>
            </div>

            {/* animated total-progression bar (XP of the season / 5,000) */}
            <div className="mt-4">
              <div className="relative h-3 overflow-hidden rounded-full border border-white/10 bg-white/[0.06]">
                <div
                  className="tp-bar-fill absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-emerald-600 via-emerald-400 to-amber-300 shadow-[0_0_14px_rgba(52,211,153,0.55)]"
                  style={{ width: `${totalProgress}%` }}
                />
                <div aria-hidden className="tp-bar-shimmer absolute inset-0" />
              </div>
              {/* decade markers: every 10 levels of the 50 */}
              <div className="relative mt-1 h-4">
                {[10, 20, 30, 40, 50].map((lv) => (
                  <span
                    key={lv}
                    aria-hidden
                    className={cn(
                      "absolute top-0 -translate-x-1/2 font-number text-[9px] font-bold",
                      state.level >= lv ? "text-emerald-300/90" : "text-white/30",
                    )}
                    style={{ left: `${(lv / TRADER_PASS_MAX_LEVEL) * 100}%` }}
                  >
                    {lv}
                  </span>
                ))}
              </div>
              <div className="mt-1 flex justify-between text-[10px] text-white/40">
                <span>{state.level >= TRADER_PASS_MAX_LEVEL ? "Maximum seasonal progression reached" : `${xpInLevel}/100 XP toward level ${state.level + 1}`}</span>
                <span>5,000 XP max · 100 XP per level</span>
              </div>
            </div>
          </div>
        </div>

        {/* ── RIGHT: featured reward showcase + purchase ── */}
        <div className="flex min-w-0 flex-col gap-4">
          {/* featured next reward */}
          <div className={cn(
            "relative overflow-hidden rounded-2xl border p-4 sm:p-5",
            nextRewardIsMajor
              ? "border-amber-300/40 bg-[radial-gradient(ellipse_at_20%_0%,rgba(245,200,106,0.16),transparent_55%),linear-gradient(150deg,#1a1608,#0c0f0a)]"
              : "border-emerald-400/20 bg-[radial-gradient(ellipse_at_20%_0%,rgba(16,185,129,0.14),transparent_55%),linear-gradient(150deg,#0e1a14,#0a0f0c)]",
          )}>
            <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-amber-200/85">
              <Zap className="h-3.5 w-3.5" />
              {nextReward ? "NEXT UNLOCK" : "SEASON COMPLETE"}
            </div>
            {nextReward ? (
              <>
                <div className="mt-3.5 flex items-center gap-4">
                  <RewardArt reward={nextReward.reward} large />
                  <div className="min-w-0">
                    <p className="text-[10px] font-black uppercase tracking-wider text-white/45">
                      LEVEL {nextReward.level} · {nextReward.xp.toLocaleString()} XP
                      {nextRewardIsMajor && <span className="ml-2 rounded-full border border-amber-300/40 bg-amber-300/15 px-1.5 py-0.5 text-amber-200">MAJOR</span>}
                    </p>
                    <p className="mt-1 text-sm font-bold leading-snug text-white">{traderPassRewardLabel(nextReward.reward)}</p>
                    <p className="mt-1 text-xs text-white/55">
                      <strong className="font-number text-amber-200">{nextRewardXpLeft.toLocaleString()} XP</strong> remaining until unlock
                    </p>
                  </div>
                </div>
                {/* mini progression to the next unlock */}
                <div className="mt-4">
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-300 transition-[width] duration-700 ease-out motion-reduce:transition-none"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <p className="mt-1.5 text-[10px] text-white/40">{xpInLevel}/100 XP into level {state.level + 1}'s run</p>
                </div>
              </>
            ) : (
              <div className="mt-3.5 rounded-xl border border-amber-300/25 bg-amber-300/10 p-4 text-sm font-bold text-amber-200">
                MAX LEVEL — all 50 levels unlocked. Everything the season offered is yours.
              </div>
            )}
          </div>

          {/* purchase area — part of the premium pass, same checkout logic */}
          <div className="relative overflow-hidden rounded-2xl border border-amber-200/20 bg-[linear-gradient(150deg,#141109,#0b0d0a_70%)] p-4 sm:p-5">
            <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-200/50 to-transparent" />
            <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-amber-200/85">
              <Crown className="h-3.5 w-3.5" /> Premium season pass
            </div>
            {state.premium ? (
              <div className="mt-3.5 flex items-center gap-2 rounded-xl border border-emerald-400/25 bg-emerald-400/10 px-3 py-3 text-sm font-semibold text-emerald-200">
                <BadgeCheck className="h-5 w-5 shrink-0" /> Season Premium is active — every reward below is claimable.
              </div>
            ) : (
              <>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="font-number text-3xl font-black text-white">$9.99</span>
                  <span className="text-xs text-white/45">one-time · Season {state.season.number}</span>
                </div>
                <p className="mt-1 text-[11px] text-white/50">Season {state.season.number} — {MONTH_YEAR_FMT.format(new Date(state.season.startsAt))}</p>
                <Button
                  className="mt-3.5 h-12 w-full rounded-xl bg-gradient-to-r from-amber-300 via-amber-200 to-amber-300 font-black tracking-wide text-[#1c1403] shadow-[0_0_30px_-8px_rgba(245,200,106,0.7)] hover:from-amber-200 hover:via-amber-100 hover:to-amber-200"
                  disabled={!state.purchaseConfigured || status !== "active" || purchaseMutation.isPending}
                  onClick={() => purchaseMutation.mutate()}
                >
                  <Crown className="mr-2 h-4 w-4" />
                  {purchaseMutation.isPending ? "Opening secure checkout…" : "GET TRADER PASS — $9.99"}
                </Button>
                {!state.purchaseConfigured && (
                  <p className="mt-2 text-center text-[11px] leading-relaxed text-amber-200/70">
                    Checkout is unavailable until the verified Whop $9.99 one-time variant is configured.
                  </p>
                )}
                {state.purchaseConfigured && status !== "active" && (
                  <p className="mt-2 text-center text-[11px] text-white/45">Purchases open when the season starts.</p>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* ══════════════ 50-LEVEL REWARD TRACK ══════════════ */}
      <div className="relative mt-6 border-t border-white/[0.08] px-4 pb-6 pt-5 sm:px-7">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-black tracking-wide text-white">REWARD TRACK</h3>
            <p className="mt-0.5 text-[11px] text-white/45">Rewards unlock every 100 seasonal XP. Claims are verified by the server.</p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
            <span className="rounded-full border border-amber-300/25 bg-amber-300/10 px-2.5 py-1 font-black text-amber-200">{TRADER_PASS_MAX_LEVEL} LEVELS</span>
            {/* restrained category legend */}
            <span className="rounded-full border border-emerald-400/20 bg-emerald-400/[0.07] px-2.5 py-1 font-bold text-emerald-200/85"><Gift className="mr-1 inline h-3 w-3" />Trading</span>
            <span className="rounded-full border border-teal-300/20 bg-teal-300/[0.07] px-2.5 py-1 font-bold text-teal-200/85"><Sparkles className="mr-1 inline h-3 w-3" />Inspire</span>
            <span className="rounded-full border border-amber-300/20 bg-amber-300/[0.07] px-2.5 py-1 font-bold text-amber-200/85"><Coins className="mr-1 inline h-3 w-3" />Gold</span>
            <span className="rounded-full border border-amber-200/20 bg-white/[0.05] px-2.5 py-1 font-bold text-amber-100/85"><Puzzle className="mr-1 inline h-3 w-3" />Fragments</span>
            <span className="rounded-full border border-amber-300/35 bg-amber-300/[0.1] px-2.5 py-1 font-bold text-amber-200"><Crown className="mr-1 inline h-3 w-3" />Prop accounts</span>
          </div>
        </div>

        <div className="tp-track flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain pb-3 [scrollbar-color:rgba(245,200,106,0.4)_transparent] [scrollbar-width:thin]">
          {TRADER_PASS_REWARDS.map((entry: TraderPassLevelReward) => {
            const itemStatus = levelStatus(state, entry.level);
            const claimable = itemStatus === "unlocked" && state.premium && status === "active";
            const isNext = entry.level === state.level + 1;
            const isMajor = MAJOR_LEVELS.has(entry.level);
            const reached = entry.level <= state.level;
            return (
              <article
                key={entry.level}
                className={cn(
                  "tp-card group relative flex w-[186px] shrink-0 snap-start flex-col rounded-2xl border p-3.5 transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-1 motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:w-[200px]",
                  isMajor
                    ? "border-amber-300/45 bg-[linear-gradient(160deg,rgba(245,200,106,0.10),rgba(9,11,9,0.94)_46%)] shadow-[0_0_30px_-10px_rgba(245,200,106,0.55)]"
                    : isNext
                      ? "border-emerald-300/60 bg-[linear-gradient(160deg,rgba(16,185,129,0.14),rgba(6,12,9,0.94)_46%)] shadow-[0_0_30px_-10px_rgba(52,211,153,0.7)]"
                      : itemStatus === "claimed"
                        ? "border-emerald-500/25 bg-emerald-950/25"
                        : itemStatus === "unlocked"
                          ? "border-emerald-400/35 bg-emerald-950/35"
                          : "border-white/[0.09] bg-[#0a0f0d]/85",
                )}
              >
                {/* level header */}
                <div className="flex items-center justify-between gap-2">
                  <span className={cn(
                    "font-number text-2xl font-black leading-none",
                    isMajor ? "bg-gradient-to-b from-amber-200 to-amber-400 bg-clip-text text-transparent" : reached ? "text-white" : "text-white/55",
                  )}>
                    {String(entry.level).padStart(2, "0")}
                  </span>
                  <div className="flex items-center gap-1">
                    {isNext && <span className="rounded-full bg-emerald-400 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-black shadow-[0_0_12px_rgba(52,211,153,0.6)]">Next</span>}
                    {isMajor && <Crown className="h-4 w-4 text-amber-300" />}
                    {itemStatus === "claimed" ? <Check className="h-4 w-4 text-emerald-300" />
                      : itemStatus === "locked" ? <Lock className="h-3.5 w-3.5 text-white/30" />
                        : itemStatus === "unlocked" ? <Zap className="h-4 w-4 text-emerald-300" />
                          : null}
                  </div>
                </div>

                {/* reward art */}
                <div className="mt-3 flex justify-center py-1">
                  <RewardArt reward={entry.reward} large={isMajor} />
                </div>

                {/* name + XP */}
                <p className="mt-3 min-h-10 text-center text-xs font-bold leading-snug text-white">{traderPassRewardLabel(entry.reward)}</p>
                <p className={cn(
                  "mt-1.5 text-center font-number text-[10px] font-bold",
                  isMajor ? "text-amber-200/90" : "text-white/40",
                )}>
                  {entry.xp.toLocaleString()} XP
                </p>

                {/* state footer */}
                {claimable && (
                  <Button
                    size="sm"
                    className="mt-3 h-8 w-full rounded-lg bg-emerald-400 px-2 text-[11px] font-black text-black hover:bg-emerald-300"
                    disabled={claimMutation.isPending}
                    onClick={() => claimMutation.mutate(entry.level)}
                  >
                    {claimMutation.isPending && claimMutation.variables === entry.level ? "Claiming…" : "Claim reward"}
                    <ArrowRight className="ml-1 h-3.5 w-3.5" />
                  </Button>
                )}
                {itemStatus === "unlocked" && !state.premium && (
                  <span className="mt-3 inline-flex items-center justify-center gap-1 text-[10px] font-bold text-amber-200/75"><Lock className="h-3 w-3" /> Premium locked</span>
                )}
                {itemStatus === "claimed" && <span className="mt-3 text-center text-[10px] font-black tracking-wider text-emerald-300">CLAIMED</span>}
                {itemStatus === "locked" && isMajor && <span className="mt-3 text-center text-[10px] font-black tracking-wider text-amber-200/60">MAJOR REWARD · LVL {entry.level}</span>}
              </article>
            );
          })}
        </div>
      </div>

      {Object.values(state.fragmentProgress).some((item) => item.count > 0) && (
        <div className="relative mx-4 mb-5 rounded-xl border border-white/10 bg-black/25 p-3 sm:mx-7">
          <p className="text-[10px] font-bold uppercase tracking-wider text-white/45">Trader Pass fragment inventory · not auto-combined</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {Object.entries(state.fragmentProgress).filter(([, item]) => item.count > 0).map(([id, item]) => (
              <span key={id} className="rounded-full border border-amber-300/15 bg-amber-300/[0.06] px-2.5 py-1 text-[10px] text-amber-100/80">
                {item.label} · {item.count}/{item.denominator}
              </span>
            ))}
          </div>
        </div>
      )}

      {state.history.length > 0 && (
        <div className="relative mx-4 mb-5 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-white/40 sm:mx-7">
          <span className="font-bold uppercase tracking-wider text-white/45">Season history:</span>
          {state.history.map((row) => (
            <details key={row.seasonId} className="basis-full rounded-lg border border-white/[0.06] bg-black/10 px-2.5 py-2 sm:basis-auto">
              <summary className="cursor-pointer select-none">
                {row.seasonName} · Lv. {row.level} · {row.seasonXp.toLocaleString()} XP · {row.claims.length} rewards claimed{row.premium ? " · Premium" : ""}
              </summary>
              {row.claims.length > 0 && (
                <ul className="mt-2 space-y-1 border-t border-white/[0.06] pt-2 text-white/55">
                  {[...row.claims].sort((a, b) => a.level - b.level).map((claim) => (
                    <li key={claim.level}>Level {claim.level}: {traderPassRewardLabel(claim.reward)}{claim.accountId ? ` · Account ${claim.accountId}` : ""}</li>
                  ))}
                </ul>
              )}
            </details>
          ))}
        </div>
      )}

      {celebration && celebrationReward && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md" role="dialog" aria-modal="true" aria-label="Trader Pass level up">
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, scale: 0.92, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 140, damping: 16 }}
            className="relative w-full max-w-lg overflow-hidden rounded-3xl border border-amber-300/35 bg-[radial-gradient(ellipse_at_50%_0%,rgba(245,200,106,0.18),transparent_55%),radial-gradient(ellipse_at_50%_100%,rgba(16,185,129,0.14),transparent_50%),linear-gradient(145deg,#101712,#050a07)] p-6 text-center shadow-[0_30px_100px_rgba(0,0,0,.75),0_0_70px_rgba(245,200,106,0.14)] sm:p-9"
          >
            <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-200/90 to-transparent" />
            <button
              type="button"
              onClick={() => {
                const next = !soundOn;
                setSoundOn(next);
                try { localStorage.setItem("it_levelup_sound", next ? "1" : "0"); } catch { /* private mode */ }
              }}
              aria-label={soundOn ? "Mute level-up sound" : "Enable level-up sound"}
              className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-white/55 hover:text-white"
            >
              {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl border border-amber-300/35 bg-amber-300/10 text-amber-200 shadow-[0_0_34px_-8px_rgba(245,200,106,0.7)]"><Crown className="h-8 w-8" /></div>
            <p className="mt-5 text-[11px] font-black uppercase tracking-[0.28em] text-emerald-200">{celebration.seasonName} · Level up</p>
            <h3 className="mt-1 font-display text-2xl font-black text-white">TRADER PASS</h3>
            <p className="mt-4 font-number text-xl font-black text-white sm:text-2xl">
              LEVEL {celebration.level - 1} <span className="text-amber-300">→</span> LEVEL {celebration.level}
            </p>
            <p className="mt-5 text-[10px] font-bold uppercase tracking-[0.2em] text-white/40">Reward unlocked</p>
            <div className="mx-auto mt-3 flex max-w-sm items-center gap-3 rounded-2xl border border-amber-300/25 bg-amber-300/[0.07] p-4 text-left">
              <RewardArt reward={celebrationReward.reward} />
              <div>
                <p className="text-sm font-extrabold leading-snug text-white">{traderPassRewardLabel(celebrationReward.reward)}</p>
                <p className="mt-1 text-[10px] font-semibold text-white/40">{celebratingCurrentSeason && state.premium ? "Available to claim from the reward track" : "Premium reward — available in its season after purchase"}</p>
              </div>
            </div>
            <p className="mt-5 text-sm text-white/65">Congratulations! You've reached a new Trader Pass level.</p>
            <div className="mt-6 flex flex-col gap-2 sm:flex-row">
              {celebratingCurrentSeason && state.premium && status === "active" && (
                <Button
                  className="h-11 flex-1 rounded-xl bg-gradient-to-r from-amber-300 to-amber-200 font-black text-[#1c1403] hover:from-amber-200 hover:to-amber-100"
                  disabled={claimMutation.isPending || status !== "active"}
                  onClick={() => claimMutation.mutate(celebration.level)}
                >
                  {claimMutation.isPending && claimMutation.variables === celebration.level ? "Claiming…" : "CLAIM REWARD"}
                </Button>
              )}
              <Button variant="outline" className="h-11 flex-1 rounded-xl border-white/15 bg-white/[0.04] text-white hover:bg-white/10" onClick={closeCelebration}>
                {celebratingCurrentSeason && state.premium ? "Later" : "Continue"}
              </Button>
            </div>
          </motion.div>
        </div>
      )}
    </section>
  );
}
