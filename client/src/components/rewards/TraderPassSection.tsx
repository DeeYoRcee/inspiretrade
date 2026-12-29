import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, BadgeCheck, Check, Clock3, Crown, Gift, Lock, Sparkles, Volume2, VolumeX, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import { authedFetch } from "@/lib/api";
import {
  TRADER_PASS_MAX_LEVEL,
  TRADER_PASS_REWARDS,
  traderPassRewardLabel,
  traderPassSeasonStatus,
  type TraderPassLevelReward,
  type TraderPassReward,
} from "@shared/trader-pass";
import { cn } from "@/lib/utils";
import { playLevelUpChime } from "@/components/level/LevelUpCelebration";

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

function rewardIcon(reward: TraderPassReward) {
  if (reward.kind === "case") return <Gift className="h-5 w-5 text-emerald-300" />;
  if (reward.kind === "fragment") return <Sparkles className="h-5 w-5 text-amber-300" />;
  return <Crown className="h-5 w-5 text-amber-300" />;
}

function levelStatus(state: PassState, level: number): "locked" | "unlocked" | "claimed" {
  if (state.claims[String(level)]?.status === "claimed") return "claimed";
  return level <= state.level ? "unlocked" : "locked";
}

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
  const xpInLevel = state.level >= TRADER_PASS_MAX_LEVEL ? 0 : state.seasonXp - state.level * 100;
  const xpToNext = state.level >= TRADER_PASS_MAX_LEVEL ? 0 : 100 - xpInLevel;
  const progress = state.level >= TRADER_PASS_MAX_LEVEL ? 100 : Math.min(100, Math.max(0, xpInLevel));
  const nextReward = state.level < TRADER_PASS_MAX_LEVEL ? TRADER_PASS_REWARDS[state.level] : null;
  const celebrationReward = celebration ? TRADER_PASS_REWARDS[celebration.level - 1] : null;
  const celebratingCurrentSeason = celebration?.seasonId === state.season.id;

  const closeCelebration = () => {
    if (celebration && !markSeenMutation.isPending) markSeenMutation.mutate(celebration);
  };

  return (
    <section className="relative overflow-hidden rounded-3xl border border-emerald-400/25 bg-[radial-gradient(ellipse_at_85%_10%,rgba(16,185,129,0.18),transparent_38%),linear-gradient(125deg,#0d241b,#07120f_58%,#080b0a)] p-4 shadow-[0_24px_70px_-40px_rgba(16,185,129,0.45)] sm:p-7" aria-label="Trader Pass Season 1">
      <div aria-hidden className="pointer-events-none absolute -right-20 -top-32 h-72 w-72 rounded-full bg-emerald-400/10 blur-3xl" />
      <div className="relative grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(280px,0.9fr)] lg:items-center">
        <div>
          <div className="mb-3 flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-200/75">
            <span>INSPIRETRADE</span><span className="text-emerald-500">·</span><span>{state.season.name}</span>
          </div>
          <h2 className="font-display text-3xl font-black tracking-[0.06em] text-white sm:text-4xl">TRADER PASS</h2>
          <p className="mt-2 max-w-xl text-sm text-white/65">Complete missions, earn XP and unlock exclusive rewards!</p>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-black/20 px-3 py-1.5 text-emerald-100">
              <Clock3 className="h-3.5 w-3.5" />
              {status === "upcoming" ? "Starts in" : status === "ended" ? "Season ended" : "Ends in"}
              {status !== "ended" && <strong className="tabular-nums">{countdown(countdownTarget - now)}</strong>}
            </span>
            <span className={cn(
              "rounded-full border px-3 py-1.5 font-bold",
              state.premium ? "border-amber-300/35 bg-amber-300/10 text-amber-200" : "border-white/10 bg-black/20 text-white/55",
            )}>
              {state.premium ? "PREMIUM OWNED" : "PREMIUM REWARD TRACK"}
            </span>
          </div>
          <div className="mt-6 max-w-2xl rounded-2xl border border-white/10 bg-black/25 p-4">
            <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-white/50">Pass level</p>
                <p className="mt-0.5 text-xl font-black text-white">LEVEL {state.level}<span className="text-sm font-semibold text-white/40"> / 50</span></p>
              </div>
              <p className="text-right text-xs text-white/55">
                <strong className="font-number text-white">{state.seasonXp.toLocaleString()} XP</strong>
                {state.level >= TRADER_PASS_MAX_LEVEL
                  ? <span className="ml-2 font-bold text-amber-300">MAX LEVEL</span>
                  : <span className="ml-2">· {xpToNext} XP to level {state.level + 1}</span>}
              </p>
            </div>
            <Progress value={progress} className="h-2.5 bg-white/10" />
            <div className="mt-2 flex justify-between text-[10px] text-white/40">
              <span>{state.level >= TRADER_PASS_MAX_LEVEL ? "Maximum seasonal progression reached" : `${xpInLevel}/100 XP toward next level`}</span>
              <span>5,000 XP max</span>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-amber-200/15 bg-black/25 p-4 sm:p-5">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-amber-200/80">
            <Crown className="h-4 w-4" /> Next Premium reward
          </div>
          {nextReward ? (
            <div className="mt-4 flex min-h-20 items-center gap-3 rounded-xl border border-emerald-400/15 bg-emerald-950/25 p-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-300/20 bg-amber-300/10">{rewardIcon(nextReward.reward)}</span>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-white/40">LEVEL {nextReward.level} · {nextReward.xp} XP</p>
                <p className="mt-1 text-sm font-bold leading-snug text-white">{traderPassRewardLabel(nextReward.reward)}</p>
              </div>
            </div>
          ) : (
            <div className="mt-4 rounded-xl border border-amber-300/20 bg-amber-300/10 p-4 text-sm font-bold text-amber-200">MAX LEVEL — all 50 levels unlocked.</div>
          )}
          {state.premium ? (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-3 py-3 text-sm font-semibold text-emerald-200">
              <BadgeCheck className="h-5 w-5 shrink-0" /> Season Premium is active
            </div>
          ) : (
            <>
              <Button
                className="mt-4 h-11 w-full rounded-xl bg-gradient-to-r from-emerald-400 to-emerald-300 font-black tracking-wide text-[#06120c] hover:from-emerald-300 hover:to-emerald-200"
                disabled={!state.purchaseConfigured || status !== "active" || purchaseMutation.isPending}
                onClick={() => purchaseMutation.mutate()}
              >
                <Crown className="mr-2 h-4 w-4" />
                {purchaseMutation.isPending ? "Opening secure checkout…" : "GET TRADER PASS · $9.99"}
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

      <div className="relative mt-6 border-t border-white/10 pt-5">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-white">Premium Reward Track</h3>
            <p className="mt-0.5 text-[11px] text-white/45">Rewards unlock every 100 seasonal XP. Claims are verified by the server.</p>
          </div>
          <span className="shrink-0 rounded-full border border-amber-300/20 bg-amber-300/10 px-2.5 py-1 text-[10px] font-bold text-amber-200">50 LEVELS</span>
        </div>
        <div className="flex snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain pb-3 [scrollbar-color:rgba(16,185,129,.35)_transparent]">
          {TRADER_PASS_REWARDS.map((entry) => {
            const itemStatus = levelStatus(state, entry.level);
            const claimable = itemStatus === "unlocked" && state.premium && status === "active";
            return (
              <article
                key={entry.level}
                className={cn(
                  "relative flex w-[154px] shrink-0 snap-start flex-col rounded-xl border p-3 transition-colors sm:w-[178px]",
                  entry.level === state.level + 1
                    ? "border-emerald-300/55 bg-emerald-400/[0.09] shadow-[0_0_24px_-12px_rgba(52,211,153,.65)]"
                    : itemStatus === "claimed"
                      ? "border-emerald-500/20 bg-emerald-950/20"
                      : itemStatus === "unlocked"
                        ? "border-emerald-400/30 bg-emerald-950/30"
                        : "border-white/10 bg-[#0b1110]/80",
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="font-number text-xs font-black text-white/75">LVL {entry.level}</span>
                  {itemStatus === "claimed" ? <Check className="h-4 w-4 text-emerald-300" />
                    : itemStatus === "locked" ? <Lock className="h-3.5 w-3.5 text-white/30" />
                      : <Zap className="h-4 w-4 text-emerald-300" />}
                </div>
                <div className="my-3 flex h-10 items-center">{rewardIcon(entry.reward)}</div>
                <p className="min-h-10 text-xs font-semibold leading-snug text-white">{traderPassRewardLabel(entry.reward)}</p>
                <p className="mt-2 text-[10px] text-white/40">{entry.xp.toLocaleString()} seasonal XP</p>
                {claimable && (
                  <Button
                    size="sm"
                    className="mt-3 h-8 rounded-lg bg-emerald-400 px-2 text-[11px] font-bold text-black hover:bg-emerald-300"
                    disabled={claimMutation.isPending}
                    onClick={() => claimMutation.mutate(entry.level)}
                  >
                    {claimMutation.isPending && claimMutation.variables === entry.level ? "Claiming…" : "Claim reward"}
                    <ArrowRight className="ml-1 h-3.5 w-3.5" />
                  </Button>
                )}
                {itemStatus === "unlocked" && !state.premium && (
                  <span className="mt-3 inline-flex items-center gap-1 text-[10px] font-bold text-amber-200/70"><Lock className="h-3 w-3" /> Premium locked</span>
                )}
                {itemStatus === "claimed" && <span className="mt-3 text-[10px] font-bold text-emerald-300">CLAIMED</span>}
              </article>
            );
          })}
        </div>
      </div>

      {Object.values(state.fragmentProgress).some((item) => item.count > 0) && (
        <div className="relative mt-2 rounded-xl border border-white/10 bg-black/20 p-3">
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
        <div className="relative mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-white/40">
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
            initial={reducedMotion ? false : { opacity: 0, scale: 0.96, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.24, ease: "easeOut" }}
            className="relative w-full max-w-lg overflow-hidden rounded-3xl border border-emerald-300/30 bg-[radial-gradient(ellipse_at_50%_0%,rgba(16,185,129,.22),transparent_55%),linear-gradient(145deg,#102219,#050b08)] p-6 text-center shadow-[0_30px_100px_rgba(0,0,0,.7),0_0_60px_rgba(16,185,129,.15)] sm:p-9"
          >
            <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-200/80 to-transparent" />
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
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-300/25 bg-amber-300/10 text-amber-200"><Crown className="h-7 w-7" /></div>
              <p className="mt-5 text-[11px] font-black uppercase tracking-[0.28em] text-emerald-200">{celebration.seasonName} · Level up</p>
            <h3 className="mt-1 font-display text-2xl font-black text-white">TRADER PASS</h3>
            <p className="mt-4 font-number text-xl font-black text-white sm:text-2xl">
                LEVEL {celebration.level - 1} <span className="text-emerald-300">→</span> LEVEL {celebration.level}
            </p>
            <p className="mt-5 text-[10px] font-bold uppercase tracking-[0.2em] text-white/40">Reward unlocked</p>
            <div className="mx-auto mt-3 flex max-w-sm items-center gap-3 rounded-2xl border border-amber-300/20 bg-amber-300/[0.06] p-4 text-left">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-300/10">{rewardIcon(celebrationReward.reward)}</span>
              <div>
                <p className="text-sm font-extrabold leading-snug text-white">{traderPassRewardLabel(celebrationReward.reward)}</p>
                <p className="mt-1 text-[10px] font-semibold text-white/40">{celebratingCurrentSeason && state.premium ? "Available to claim from the reward track" : "Premium reward — available in its season after purchase"}</p>
              </div>
            </div>
            <p className="mt-5 text-sm text-white/65">Congratulations! You’ve reached a new Trader Pass level.</p>
            <div className="mt-6 flex flex-col gap-2 sm:flex-row">
              {celebratingCurrentSeason && state.premium && status === "active" && (
                <Button
                  className="h-11 flex-1 rounded-xl bg-emerald-400 font-bold text-black hover:bg-emerald-300"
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
