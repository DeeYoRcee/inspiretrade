import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import { BadgeCheck, Check, ChevronLeft, ChevronRight, Clock3, Crown, Lock, PackageOpen, Puzzle, Volume2, VolumeX, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
import { CaseArt } from "@/components/rewards/CaseArt";
import { cn } from "@/lib/utils";
import { playLevelUpChime } from "@/components/level/LevelUpCelebration";

/* P315 (owner) — the Trader Pass is restyled from the P313 winter-ice skin
 * into a PUBG ROYALE-PASS-inspired GOLD presentation (single reward track,
 * NO Free/Elite split rows — exactly the owner's brief):
 *   · dark navy/slate stage with warm metallic-gold / amber accents,
 *     sharp chamfered (angled) card edges, subtle inner glows and bold
 *     condensed headers ("TRADER PASS", "REWARD TRACK", "LEVEL 1–50", "RP");
 *   · compact two-column hero: season badge + title + gold hexagon "RP"
 *     level counter + glowing gold XP bar + countdown + ONE row of actions
 *     (MISSIONS outlined tactical · solid-gold COMING SOON / UNLOCK PASS —
 *     $9.99 / COLLECT ALL); the right column is a compact TOP-REWARD
 *     (level 50) showcase with a slow gold light sweep and a MAX REWARD tag;
 *   · the reward track is ONE horizontal row of compact cards (level badge,
 *     reward art, name, XP, lock state) connected by a thin gold progress
 *     line that fills to the current level; milestone rewards (Gold Case,
 *     prop fragments, prop accounts) carry a subtle gold border glow;
 *     pagination is simplified to `<  1-50  >` (owner request) and the rail
 *     is now properly scrollable — mouse WHEEL translates into horizontal
 *     rail movement (vertical page scroll is preserved at the rail's edges).
 *
 * STRICT FUNCTIONALITY PRESERVATION — every piece of data/logic is identical
 * to the previous implementation: the same /api/rewards/claim state query
 * (15s refetch), the same claim + celebration-seen mutations, the same Whop
 * checkout mutation with purchaseConfigured/season gating, the same XP math
 * (100 XP per level), the same 50-reward config, REAL season dates and
 * labels, fragment inventory strip and season history. If checkout is not
 * configured the solid button renders DISABLED "COMING SOON" — technical
 * messages are never shown. All animation is transform/opacity with
 * prefers-reduced-motion guards. */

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

const MONTH_YEAR_FMT = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
/* short season label, e.g. "JAN 1–31" (real season window, uppercase) */
const SEASON_SPAN_FMT = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/* ── reward identity: rarity color + tag per reward kind ──────────────── */
const RARITY: Record<string, { color: string; tag: string }> = {
  trading: { color: "#34d399", tag: "TRADING CASE" },
  inspire: { color: "#2dd4bf", tag: "INSPIRE CASE" },
  gold: { color: "#fbbf24", tag: "GOLD CASE" },
  fragment: { color: "#94a3b8", tag: "PROP FRAGMENT" },
  prop: { color: "#fde68a", tag: "PROP ACCOUNT" },
};
function rarityOf(reward: TraderPassReward): { color: string; tag: string } {
  const key = reward.kind === "case" ? reward.caseType : reward.kind === "fragment" ? "fragment" : "prop";
  return RARITY[key];
}
/* milestone rewards get the subtle gold border glow (owner brief: Gold
   Case + Prop Account fragments + full prop accounts) */
function isMilestone(reward: TraderPassReward): boolean {
  if (reward.kind === "fragment" || reward.kind === "prop") return true;
  return reward.kind === "case" && reward.caseType === "gold";
}

/* sharp chamfered card shape (angled gaming edges, 12px cuts on TL/BR) */
const CUT_CORNERS = "polygon(12px 0, 100% 0, 100% calc(100% - 12px), calc(100% - 12px) 100%, 0 100%, 0 12px)";
/* tighter chamfer for small chips/buttons */
const CUT_SMALL = "polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)";
/* hexagon (flat-top) for the RP level badge */
const HEXAGON = "polygon(25% 3%, 75% 3%, 100% 50%, 75% 97%, 25% 97%, 0% 50%)";

/* ── inline SVG art for the non-case reward types ────────────────────── */
function FragmentArt({ accountSize, denominator, className }: { accountSize: number; denominator: number; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} role="img" aria-label={`Prop fragment 1/${denominator} of $${accountSize}`}>
      <defs>
        <linearGradient id={`fpa-${accountSize}-${denominator}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2a3442" />
          <stop offset="1" stopColor="#10161f" />
        </linearGradient>
      </defs>
      {/* single jigsaw piece with a knob + socket, steel identity with a
          gold hairline (PUBG-grade fragment) */}
      <path
        d="M14 24 h12 a5 5 0 0 1 10 0 h12 a4 4 0 0 1 4 4 v12 a4 4 0 0 1 -4 4 h-12 a5 5 0 0 0 -10 0 h-12 a4 4 0 0 1 -4 -4 v-12 a4 4 0 0 1 4 -4 z"
        fill={`url(#fpa-${accountSize}-${denominator})`}
        stroke="#fbbf24"
        strokeOpacity="0.7"
        strokeWidth="1.6"
      />
      <path d="M14 24 h12 a5 5 0 0 1 10 0 h12" fill="none" stroke="#fde68a" strokeOpacity="0.45" strokeWidth="1" />
      <text x="32" y="40" textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#f8fafc" style={{ fontFamily: "Inter, system-ui, sans-serif" }}>
        ${accountSize >= 1000 ? `${Math.round(accountSize / 1000)}K` : accountSize}
      </text>
      <text x="32" y="48.5" textAnchor="middle" fontSize="6.5" fontWeight="700" fill="#fbbf24" opacity="0.9" style={{ fontFamily: "Inter, system-ui, sans-serif" }}>
        1/{denominator}
      </text>
    </svg>
  );
}

function PropAccountArt({ accountSize, className }: { accountSize: number; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} role="img" aria-label={`$${accountSize} prop account`}>
      <defs>
        <linearGradient id={`ppg-${accountSize}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fde68a" />
          <stop offset="0.55" stopColor="#f0b428" />
          <stop offset="1" stopColor="#92610a" />
        </linearGradient>
      </defs>
      {/* rich gold medallion with laurels + crown — the top-tier reward */}
      <circle cx="32" cy="33" r="22" fill={`url(#ppg-${accountSize})`} />
      <circle cx="32" cy="33" r="22" fill="none" stroke="#7a4f08" strokeWidth="1.6" />
      <circle cx="32" cy="33" r="17.5" fill="none" stroke="#fff7db" strokeOpacity="0.55" strokeWidth="1.2" strokeDasharray="86 24" strokeLinecap="round" transform="rotate(-56 32 33)" />
      <path d="M24.5 37.5 h15 l-1.3 -9 -4 3.4 -3.2 -6 -3.2 6 -4 -3.4 z" fill="#3a2504" />
      <rect x="24.5" y="38.6" width="15" height="2.6" rx="1.2" fill="#3a2504" />
      <circle cx="32" cy="24.5" r="1.5" fill="#fff7db" />
      <text x="32" y="49.5" textAnchor="middle" fontSize="6.5" fontWeight="800" fill="#3a2504" style={{ fontFamily: "Inter, system-ui, sans-serif" }}>
        ${accountSize >= 1000 ? `${Math.round(accountSize / 1000)}K` : accountSize}
      </text>
    </svg>
  );
}

/** Reward art router — cases use the shared CS2-style CaseArt containers. */
function TrackRewardArt({ reward, className }: { reward: TraderPassReward; className?: string }) {
  if (reward.kind === "case") {
    return <CaseArt type={reward.caseType as TraderPassCase} bare className={className} glow={reward.caseType === "gold" ? 0.8 : 0.5} />;
  }
  if (reward.kind === "fragment") {
    return <FragmentArt accountSize={reward.accountSize} denominator={reward.denominator} className={className} />;
  }
  return <PropAccountArt accountSize={reward.accountSize} className={className} />;
}

/* the REAL ways to earn season XP (shared/xp.ts + api sources — no
   invented numbers; the same rules the server enforces). P315 (owner):
   the copy is the owner's exact wording. */
const MISSIONS: { title: string; detail: string }[] = [
  { title: "Daily reward claim", detail: "+10 XP" },
  { title: "Open an Inspire Case", detail: "+15 XP" },
  { title: "Open a Gold Case", detail: "+25 XP" },
  { title: "Open a Trading Case", detail: "+40 XP" },
  { title: "First VIP purchase", detail: "+500–2,000 XP" },
  { title: "Successful referral", detail: "+20 XP" },
  { title: "Prop purchase", detail: "+50–10,000 XP" },
  { title: "Trade profit", detail: "$1 = +1 XP" },
];

function levelStatus(state: PassState, level: number): "locked" | "unlocked" | "claimed" {
  if (state.claims[String(level)]?.status === "claimed") return "claimed";
  return level <= state.level ? "unlocked" : "locked";
}

/* width of one track step (card + gap) — used by the progress line */
const TRACK_STEP = 152;

export function TraderPassSection() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const reducedMotion = useReducedMotion() ?? false;
  const [now, setNow] = useState(Date.now());
  const [celebration, setCelebration] = useState<{ seasonId: string; seasonName: string; level: number } | null>(null);
  const [handledCelebrations, setHandledCelebrations] = useState<Set<string>>(() => new Set());
  const [missionsOpen, setMissionsOpen] = useState(false);
  const [collecting, setCollecting] = useState(false);
  /* track scroller + progress line */
  const trackRef = useRef<HTMLDivElement>(null);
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

  /* P315 — the reward rail must be scrollable with the MOUSE WHEEL too
     (owner: "reward trackni scroll qilib bolmayapti"): vertical wheel
     intent translates into horizontal rail movement; when the rail is at
     its edge the page keeps scrolling normally. Touchpads' native
     horizontal deltaX is left to the browser. Attached as a NON-passive
     native listener (React's root wheel listener is passive). */
  const trackMounted = !!state;
  useEffect(() => {
    if (!trackMounted) return;
    const el = trackRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 0) return;
      const atEdge = e.deltaY > 0 ? el.scrollLeft >= max - 1 : el.scrollLeft <= 1;
      if (atEdge) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [trackMounted]);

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
  /* P315 — COLLECT ALL: claims every currently claimable reward through the
     SAME per-level server mutation, strictly one at a time (server truth
     after each claim gates the next), then one refresh. */
  const claimableLevels = useMemo(() => {
    if (!state) return [];
    if (traderPassSeasonStatus(state.season, now) !== "active") return [];
    if (!state.premium) return [];
    return TRADER_PASS_REWARDS
      .filter((entry) => levelStatus(state, entry.level) === "unlocked")
      .map((entry) => entry.level);
  }, [state, now]);
  const collectAllMutation = useMutation({
    mutationFn: async (levels: number[]) => {
      let claimed = 0;
      for (const level of levels) {
        await authedFetch("/api/rewards/claim", { action: "trader-pass", operation: "claim", level });
        claimed += 1;
      }
      return claimed;
    },
    onSuccess: (claimed) => {
      if (claimed > 0) toast({ title: `Collected ${claimed} reward${claimed === 1 ? "" : "s"}`, description: "All unlocked Trader Pass rewards are yours." });
      setCelebration(null);
      void refresh();
      queryClient.invalidateQueries({ queryKey: ["economy"] });
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
    },
    onError: (error: Error) => {
      void refresh();
      toast({ title: "Collect stopped", description: error.message, variant: "destructive" });
    },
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
      <section className="overflow-hidden rounded-3xl border border-amber-300/25 bg-[linear-gradient(165deg,#101a2c,#090e18)] p-5 sm:p-7" aria-label="Trader Pass">
        <div className="h-28 animate-pulse rounded-2xl bg-white/[0.05]" />
      </section>
    );
  }

  const status = traderPassSeasonStatus(state.season, now);
  const countdownTarget = status === "upcoming" ? state.season.startsAt : state.season.endsAt;
  const xpInLevel = state.level >= TRADER_PASS_MAX_LEVEL ? 0 : state.seasonXp - state.level * 100;
  const xpToNext = state.level >= TRADER_PASS_MAX_LEVEL ? 0 : 100 - xpInLevel;
  const totalProgress = Math.min(100, (state.seasonXp / (TRADER_PASS_MAX_LEVEL * 100)) * 100);
  const seasonSpanLabel = `${SEASON_SPAN_FMT.format(new Date(state.season.startsAt)).toUpperCase()} – ${SEASON_SPAN_FMT.format(new Date(state.season.endsAt - 1)).toUpperCase()}`;

  /* the featured showcase is the REAL level-50 top reward */
  const featured = TRADER_PASS_REWARDS[TRADER_PASS_MAX_LEVEL - 1];
  const featuredStatus = levelStatus(state, featured.level);
  const featuredClaimable = featuredStatus === "unlocked" && state.premium && status === "active";
  const featuredLabel = traderPassRewardLabel(featured.reward);

  /* the ONE solid gold action: COLLECT ALL when rewards are waiting,
     UNLOCK PASS when checkout is live, otherwise a disabled COMING SOON */
  const showUnlock = !state.premium && state.purchaseConfigured && status === "active";
  const showCollectAll = claimableLevels.length > 0;

  const closeCelebration = () => {
    if (celebration && !markSeenMutation.isPending) markSeenMutation.mutate(celebration);
  };
  const celebrationReward = celebration ? TRADER_PASS_REWARDS[celebration.level - 1] : null;
  const celebratingCurrentSeason = celebration?.seasonId === state.season.id;

  /* track scroller — arrows jump a whole group of cards */
  const scrollTrackByGroup = (dir: 1 | -1) => {
    trackRef.current?.scrollBy({ left: dir * 8 * TRACK_STEP, behavior: reducedMotion ? "auto" : "smooth" });
  };
  const scrollTrackToStart = () => {
    trackRef.current?.scrollTo({ left: 0, behavior: reducedMotion ? "auto" : "smooth" });
  };
  /* thin progress line fills up to the CURRENT level card's center */
  const lineFillPct = state.level > 0 ? ((state.level - 0.5) / TRADER_PASS_MAX_LEVEL) * 100 : 0;

  return (
    <section
      className="relative overflow-hidden rounded-3xl border border-amber-300/25 shadow-[0_40px_120px_-48px_rgba(245,183,58,0.35)]"
      style={{
        background:
          "radial-gradient(ellipse at 16% 6%, rgba(245,183,58,0.13), transparent 44%), radial-gradient(ellipse at 86% 104%, rgba(180,83,9,0.14), transparent 46%), linear-gradient(165deg, #111b2d 0%, #0c1424 52%, #090e18 100%)",
      }}
      aria-label={`Trader Pass ${state.season.name}`}
    >
      {/* gold top hairline + soft corner glows (static, transform-free) */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-300/70 to-transparent" />
      <div aria-hidden className="pointer-events-none absolute -right-24 -top-16 h-72 w-72 rounded-full bg-amber-400/[0.07] blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -left-24 bottom-0 h-72 w-72 rounded-full bg-amber-500/[0.05] blur-3xl" />

      {/* ══════════════ HERO (compact two-column) ══════════════ */}
      <div className="relative z-10 grid gap-5 px-4 pb-3 pt-5 sm:px-6 sm:pt-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(300px,0.75fr)] lg:items-stretch lg:gap-7">
        <div className="min-w-0">
          {/* season badge — REAL season number + window */}
          <div className="flex items-center gap-2">
            <span
              className="inline-flex items-center gap-2 border border-amber-300/40 bg-amber-300/10 px-3 py-1 text-[10px] font-black uppercase tracking-[0.22em] text-amber-200"
              style={{ clipPath: CUT_SMALL }}
            >
              SEASON {state.season.number}
              <span className="text-amber-300/70">•</span>
              <span className="text-amber-100/80">{seasonSpanLabel}</span>
            </span>
          </div>

          <h2 className="mt-2.5 font-display text-[30px] font-black italic leading-[0.95] tracking-[0.02em] text-white sm:text-[42px]">
            TRADER{" "}
            <span className="bg-gradient-to-r from-amber-200 via-amber-400 to-yellow-200 bg-clip-text text-transparent drop-shadow-[0_2px_16px_rgba(245,183,58,0.4)]">PASS</span>
          </h2>

          {/* RP hexagon + level counter + season XP bar */}
          <div className="mt-3.5 flex items-center gap-3.5">
            <span
              className="relative flex h-[56px] w-[50px] shrink-0 flex-col items-center justify-center bg-[linear-gradient(180deg,#fbd977,#d99b1c_55%,#8a5a10)] shadow-[0_0_24px_-4px_rgba(245,183,58,0.75)]"
              style={{ clipPath: HEXAGON }}
            >
              <span className="font-number text-lg font-black leading-none text-[#2b1a04]">RP</span>
              <span className="text-[6.5px] font-black uppercase tracking-[0.14em] text-[#5a3c0a]">Pass</span>
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <p className="font-number text-xl font-black leading-none text-white">
                  Lv. {state.level} <span className="text-amber-200/60">/ {TRADER_PASS_MAX_LEVEL}</span>
                </p>
                {state.level >= TRADER_PASS_MAX_LEVEL && <span className="text-xs font-black text-amber-300">MAX LEVEL</span>}
              </div>
              {/* gold-glowing XP bar — the angled tactical fill */}
              <div
                className="relative mt-1.5 h-3 w-full max-w-[420px] overflow-hidden bg-black/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] ring-1 ring-inset ring-white/10"
                style={{ clipPath: "polygon(6px 0, 100% 0, calc(100% - 6px) 100%, 0 100%)" }}
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={TRADER_PASS_MAX_LEVEL * 100}
                aria-valuenow={state.seasonXp}
                aria-label="Season XP progress"
              >
                <div
                  className="tp-bar-fill absolute inset-y-0 left-0 bg-gradient-to-r from-amber-600 via-amber-400 to-amber-300 shadow-[0_0_14px_rgba(245,183,58,0.65)]"
                  style={{ width: `${totalProgress}%` }}
                />
                {!reducedMotion && <span className="tp-bar-shimmer absolute inset-y-0 left-0 w-1/2" aria-hidden />}
              </div>
              <p className="mt-1.5 text-[11px] text-amber-50/60">
                <strong className="font-number text-white">{state.seasonXp.toLocaleString()}</strong> / 5,000 XP
                {state.level < TRADER_PASS_MAX_LEVEL && <span className="ml-1.5 whitespace-nowrap">· {xpToNext} XP to Level {state.level + 1}</span>}
              </p>
            </div>
          </div>

          {/* actions: ONE compact row — MISSIONS + the single gold action */}
          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <Button
              variant="outline"
              className="h-10 border-amber-300/40 bg-amber-300/[0.05] px-4 font-black tracking-wide text-amber-100 hover:bg-amber-300/15 hover:text-white"
              style={{ clipPath: CUT_SMALL }}
              onClick={() => setMissionsOpen(true)}
            >
              <Puzzle className="mr-2 h-4 w-4" /> MISSIONS
            </Button>
            {showCollectAll ? (
              <Button
                className="h-10 bg-gradient-to-r from-amber-500 to-yellow-400 px-5 font-black tracking-wide text-[#231402] shadow-[0_0_26px_-6px_rgba(245,183,58,0.9)] transition-transform hover:scale-[1.02] motion-reduce:transition-none motion-reduce:hover:scale-100"
                style={{ clipPath: CUT_SMALL }}
                disabled={collectAllMutation.isPending}
                onClick={() => collectAllMutation.mutate(claimableLevels)}
              >
                <PackageOpen className="mr-2 h-4 w-4" />
                {collectAllMutation.isPending ? "Collecting…" : `COLLECT ALL (${claimableLevels.length})`}
              </Button>
            ) : state.premium ? (
              <span className="inline-flex h-10 items-center gap-2 border border-amber-300/40 bg-amber-300/10 px-4 text-sm font-black tracking-wide text-amber-100 shadow-[0_0_22px_-8px_rgba(245,183,58,0.8)]" style={{ clipPath: CUT_SMALL }}>
                <BadgeCheck className="h-[18px] w-[18px]" /> PREMIUM ACTIVE
              </span>
            ) : showUnlock ? (
              <Button
                className="h-10 bg-gradient-to-r from-amber-500 to-yellow-400 px-5 font-black tracking-wide text-[#231402] shadow-[0_0_26px_-6px_rgba(245,183,58,0.9)] transition-transform hover:scale-[1.02] motion-reduce:transition-none motion-reduce:hover:scale-100"
                style={{ clipPath: CUT_SMALL }}
                disabled={purchaseMutation.isPending}
                onClick={() => purchaseMutation.mutate()}
              >
                <Zap className="mr-2 h-4 w-4" />
                {purchaseMutation.isPending ? "Opening secure checkout…" : "UNLOCK PASS — $9.99"}
              </Button>
            ) : (
              /* checkout not configured / season not active → a DISABLED
                 "Coming soon" button; technical messages are never shown */
              <Button
                disabled
                className="h-10 cursor-not-allowed bg-amber-500/15 px-5 font-black tracking-wide text-amber-100/50"
                style={{ clipPath: CUT_SMALL }}
              >
                <Lock className="mr-2 h-4 w-4" /> COMING SOON
              </Button>
            )}
            {status !== "ended" && (
              <span className="inline-flex items-center gap-1.5 border border-white/10 bg-black/25 px-3 py-1.5 text-amber-50/75" style={{ clipPath: CUT_SMALL }}>
                <Clock3 className="h-3.5 w-3.5 text-amber-300" />
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-100/60">{status === "upcoming" ? "Starts in" : "Ends in"}</span>
                <strong className="font-number text-sm tabular-nums text-white">{countdown(countdownTarget - now)}</strong>
              </span>
            )}
          </div>
          {!state.premium && state.purchaseConfigured && status !== "active" && (
            <p className="mt-2 text-[11px] text-amber-100/50">{status === "upcoming" ? `Purchases open ${MONTH_YEAR_FMT.format(new Date(state.season.startsAt))} 1, when the season starts.` : "This season has ended — the next one opens on the 1st."}</p>
          )}
        </div>

        {/* ════════ RIGHT: compact TOP-REWARD (level 50) showcase ════════ */}
        <div className="relative min-w-0">
          <div
            className="relative flex h-full flex-col overflow-hidden border border-amber-300/40 bg-[linear-gradient(155deg,rgba(245,183,58,0.10),rgba(8,12,22,0.94)_46%),linear-gradient(155deg,#0d1626,#080d18_70%)] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_0_34px_-12px_rgba(245,183,58,0.55)]"
            style={{ clipPath: CUT_CORNERS }}
          >
            {/* slow rotating gold light sweep (transform-only spin) */}
            <div
              aria-hidden
              className={cn(
                "pointer-events-none absolute left-1/2 top-1/2 h-[300px] w-[300px] -translate-x-1/2 -translate-y-1/2 opacity-30",
                !reducedMotion && "animate-[tp-rays-spin_26s_linear_infinite]",
              )}
              style={{
                background: "conic-gradient(from 0deg, transparent 0deg, rgba(245,183,58,0.38) 14deg, transparent 30deg, transparent 52deg, rgba(245,183,58,0.28) 66deg, transparent 84deg, transparent 106deg, rgba(245,183,58,0.38) 120deg, transparent 138deg, transparent 160deg, rgba(245,183,58,0.28) 174deg, transparent 192deg, transparent 214deg, rgba(245,183,58,0.38) 228deg, transparent 246deg, transparent 268deg, rgba(245,183,58,0.28) 282deg, transparent 300deg, transparent 322deg, rgba(245,183,58,0.38) 336deg, transparent 354deg)",
              }}
            />
            <div className="relative flex items-center justify-between gap-2">
              <span
                className="border border-amber-300/60 bg-amber-300/15 px-2.5 py-1 text-[9px] font-black uppercase tracking-[0.18em] text-amber-200 shadow-[0_0_18px_-4px_rgba(245,183,58,0.8)]"
                style={{ clipPath: CUT_SMALL }}
              >
                MAX REWARD
              </span>
              <span className="border border-white/12 bg-black/30 px-2.5 py-1 text-[9px] font-black uppercase tracking-[0.18em] text-white/70" style={{ clipPath: CUT_SMALL }}>
                LEVEL {featured.level} · {featured.xp.toLocaleString()} XP
              </span>
            </div>
            <div className="relative mt-3 flex items-center gap-4">
              <span className="relative shrink-0">
                <TrackRewardArt reward={featured.reward} className="h-24 w-24 drop-shadow-[0_10px_26px_rgba(0,0,0,0.55)]" />
                {/* golden glow behind the top-reward art */}
                <span aria-hidden className="absolute inset-0 -z-10 rounded-full bg-amber-400/25 blur-xl" />
                <Crown aria-hidden className="absolute -top-3 left-1/2 h-5 w-5 -translate-x-1/2 text-amber-300 drop-shadow-[0_0_10px_rgba(245,183,58,0.9)]" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold leading-snug text-white">{featuredLabel}</p>
                <p className="mt-1.5 text-[11px] text-amber-100/55">
                  {featuredStatus === "claimed"
                    ? "Claimed — it's yours."
                    : featuredStatus === "unlocked"
                      ? "Unlocked — claim it from the track below."
                      : `Reach level ${featured.level} to unlock.`}
                </p>
              </div>
            </div>
            {featuredClaimable && (
              <Button
                size="sm"
                className="mt-3.5 h-9 w-full bg-gradient-to-r from-amber-500 to-yellow-400 font-black tracking-wide text-[#231402] hover:from-amber-400 hover:to-yellow-300"
                style={{ clipPath: CUT_SMALL }}
                disabled={claimMutation.isPending}
                onClick={() => claimMutation.mutate(featured.level)}
              >
                {claimMutation.isPending && claimMutation.variables === featured.level ? "Claiming…" : "CLAIM TOP REWARD"}
                <ChevronRight className="ml-1 h-4 w-4" />
              </Button>
            )}
            {featuredStatus === "claimed" && (
              <div className="mt-3.5 inline-flex items-center justify-center gap-2 border border-amber-300/40 bg-amber-300/10 py-2 text-sm font-black tracking-wide text-amber-200" style={{ clipPath: CUT_SMALL }}>
                <Check className="h-4 w-4" /> CLAIMED
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ══════════════ REWARD TRACK — ONE single row ══════════════ */}
      <div className="relative z-10 mt-4 border-t border-white/[0.08] px-4 pb-5 pt-4 sm:px-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-black uppercase tracking-[0.14em] text-white">REWARD TRACK</h3>
            <p className="mt-0.5 text-[11px] text-amber-100/45">100 seasonal XP per level · claims are verified by the server.</p>
          </div>
          {/* simplified pagination (owner): `<  1-50  >` */}
          <div className="flex items-center gap-1.5">
            <Button variant="outline" size="icon" aria-label="Scroll rewards back" onClick={() => scrollTrackByGroup(-1)} className="h-8 w-8 border-white/15 bg-black/25 text-amber-100 hover:bg-amber-300/15 hover:text-white">
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <button
              onClick={scrollTrackToStart}
              aria-label="Jump to level 1"
              className="border border-amber-300/35 bg-amber-300/10 px-3 py-1 text-[10px] font-black tabular-nums tracking-wider text-amber-200 transition-colors hover:border-amber-300/60 hover:text-white"
              style={{ clipPath: CUT_SMALL }}
            >
              1-50
            </button>
            <Button variant="outline" size="icon" aria-label="Scroll rewards forward" onClick={() => scrollTrackByGroup(1)} className="h-8 w-8 border-white/15 bg-black/25 text-amber-100 hover:bg-amber-300/15 hover:text-white">
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* ONE scroller holds the cards AND the thin progress line, so they
            always stay aligned; snap is proximity (never traps the touch),
            the wheel translates to horizontal movement, edge fades via mask */}
        <div
          ref={trackRef}
          className="tp-track snap-x snap-proximity overflow-x-auto overscroll-x-contain [scrollbar-color:rgba(245,183,58,0.45)_transparent] [scrollbar-width:thin]"
        >
          <div className="w-max">
            <div className="flex snap-start gap-3 pb-2 pt-1">
              {TRADER_PASS_REWARDS.map((entry: TraderPassLevelReward) => {
                const itemStatus = levelStatus(state, entry.level);
                const claimable = itemStatus === "unlocked" && state.premium && status === "active";
                const isNext = entry.level === state.level + 1;
                const rarity = rarityOf(entry.reward);
                const milestone = isMilestone(entry.reward);
                return (
                  <article
                    key={entry.level}
                    className={cn(
                      "group tp-card relative flex w-[140px] shrink-0 snap-start flex-col border border-white/[0.10] p-2.5 transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-1 motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:w-[142px]",
                      milestone && "border-amber-300/35 shadow-[0_0_22px_-10px_rgba(245,183,58,0.55)]",
                      isNext && "scale-[1.05] border-amber-300/90 shadow-[0_0_30px_-8px_rgba(245,183,58,0.85)]",
                    )}
                    style={{
                      clipPath: CUT_CORNERS,
                      borderBottom: `4px solid ${itemStatus === "locked" ? `${rarity.color}44` : rarity.color}`,
                      background: itemStatus === "claimed"
                        ? "linear-gradient(165deg, rgba(245,183,58,0.10), rgba(7,11,19,0.94) 46%)"
                        : itemStatus === "unlocked"
                          ? `linear-gradient(165deg, ${rarity.color}1c, rgba(7,11,19,0.94) 46%)`
                          : "linear-gradient(165deg, rgba(255,255,255,0.04), rgba(6,10,18,0.92) 46%)",
                    }}
                  >
                    {/* LEVEL badge + state chip */}
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={cn(
                          "px-1.5 py-0.5 text-[8.5px] font-black uppercase tracking-[0.12em]",
                          isNext ? "bg-amber-300/20 text-amber-200" : itemStatus === "locked" ? "bg-white/[0.05] text-white/40" : "bg-white/10 text-white",
                        )}
                        style={{ clipPath: "polygon(4px 0, 100% 0, calc(100% - 4px) 100%, 0 100%)" }}
                      >
                        LEVEL {entry.level}
                      </span>
                      {isNext && <span className="bg-amber-300 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider text-[#231402] shadow-[0_0_12px_rgba(245,183,58,0.7)]">Next</span>}
                      {itemStatus === "claimed" && <span className="flex h-5 w-5 items-center justify-center bg-amber-300/20 text-amber-200"><Check className="h-3.5 w-3.5" /></span>}
                      {itemStatus === "locked" && !isNext && <Lock className="h-3.5 w-3.5 text-white/30" />}
                    </div>

                    {/* reward art */}
                    <div className={cn("mt-2 flex justify-center py-1", itemStatus === "locked" && "opacity-55 saturate-50")}>
                      <TrackRewardArt reward={entry.reward} className="h-16 w-16 drop-shadow-[0_6px_14px_rgba(0,0,0,0.45)]" />
                    </div>

                    {/* name + XP */}
                    <p className={cn("mt-1.5 min-h-8 text-center text-[11px] font-bold leading-snug", itemStatus === "claimed" ? "text-amber-100/75" : itemStatus === "locked" ? "text-white/45" : "text-white")}>
                      {traderPassRewardLabel(entry.reward)}
                    </p>
                    <p className={cn("mt-1 text-center font-number text-[10px] font-bold", itemStatus === "locked" ? "text-white/30" : "text-amber-200/85")}>
                      {entry.xp.toLocaleString()} XP
                    </p>

                    {/* state footer */}
                    {claimable && (
                      <Button
                        size="sm"
                        className="mt-2 h-7 w-full animate-pulse bg-gradient-to-r from-amber-500 to-yellow-400 px-2 text-[11px] font-black text-[#231402] hover:from-amber-400 hover:to-yellow-300 motion-reduce:animate-none"
                        disabled={claimMutation.isPending}
                        onClick={() => claimMutation.mutate(entry.level)}
                      >
                        {claimMutation.isPending && claimMutation.variables === entry.level ? "Claiming…" : "CLAIM"}
                      </Button>
                    )}
                    {itemStatus === "unlocked" && !state.premium && (
                      <span className="mt-2 inline-flex items-center justify-center gap-1 text-[10px] font-bold text-amber-200/75"><Lock className="h-3 w-3" /> Unlock with Pass</span>
                    )}
                    {itemStatus === "claimed" && <span className="mt-2 text-center text-[10px] font-black tracking-wider text-amber-300">CLAIMED</span>}
                    {itemStatus === "locked" && <span className="mt-2 text-center text-[9px] font-black uppercase tracking-wider text-white/30">Locked</span>}
                  </article>
                );
              })}
            </div>
            {/* thin horizontal progress line — fills to the current level */}
            <div aria-hidden className="relative mx-3 h-[3px]">
              <span className="absolute inset-y-0 left-0 right-0 rounded-full bg-white/10" />
              <span
                className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-amber-600 via-amber-400 to-amber-300 shadow-[0_0_10px_rgba(245,183,58,0.7)] transition-[width] duration-700"
                style={{ width: `${lineFillPct}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {Object.values(state.fragmentProgress).some((item) => item.count > 0) && (
        <div className="relative z-10 mx-4 mb-4 border border-white/10 bg-black/25 p-3 sm:mx-6" style={{ clipPath: CUT_CORNERS }}>
          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-100/45">Trader Pass fragment inventory · not auto-combined</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {Object.entries(state.fragmentProgress).filter(([, item]) => item.count > 0).map(([id, item]) => (
              <span key={id} className="border border-amber-300/15 bg-amber-300/[0.06] px-2.5 py-1 text-[10px] text-amber-100/80">
                {item.label} · {item.count}/{item.denominator}
              </span>
            ))}
          </div>
        </div>
      )}

      {state.history.length > 0 && (
        <div className="relative z-10 mx-4 mb-4 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-white/40 sm:mx-6">
          <span className="font-bold uppercase tracking-wider text-amber-100/45">Season history:</span>
          {state.history.map((row) => (
            <details key={row.seasonId} className="basis-full border border-white/[0.06] bg-black/10 px-2.5 py-2 sm:basis-auto">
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

      {/* ════════ MISSIONS — the REAL season-XP sources (owner copy) ════════ */}
      <Dialog open={missionsOpen} onOpenChange={setMissionsOpen}>
        <DialogContent className="max-w-md border-amber-300/25 bg-[linear-gradient(160deg,#0d1626,#0a0f1c)] text-amber-50">
          <DialogHeader>
            <DialogTitle className="font-black uppercase tracking-wide text-white">How XP is earned</DialogTitle>
            <DialogDescription className="text-amber-100/60">
              Every 100 XP = 1 pass level. Season XP counts only while the season is active.
            </DialogDescription>
          </DialogHeader>
          <ul className="space-y-2">
            {MISSIONS.map((m) => (
              <li key={m.title} className="flex items-center justify-between gap-3 border border-white/[0.08] bg-black/25 px-3 py-2.5" style={{ clipPath: CUT_SMALL }}>
                <p className="text-sm font-bold text-white">{m.title}</p>
                <p className="shrink-0 font-number text-xs font-bold text-amber-300">{m.detail}</p>
              </li>
            ))}
          </ul>
          <p className="text-center text-[11px] text-amber-100/55">
            Earn XP by daily rewards, case openings, referrals, VIP and prop purchases.
          </p>
        </DialogContent>
      </Dialog>

      {/* ════════ LEVEL-UP CELEBRATION (gold restyle, same logic) ════════ */}
      {celebration && celebrationReward && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md" role="dialog" aria-modal="true" aria-label="Trader Pass level up">
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, scale: 0.92, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 140, damping: 16 }}
            className="relative w-full max-w-lg overflow-hidden rounded-3xl border border-amber-300/35 bg-[radial-gradient(ellipse_at_50%_0%,rgba(245,183,58,0.16),transparent_55%),radial-gradient(ellipse_at_50%_100%,rgba(180,83,9,0.22),transparent_50%),linear-gradient(145deg,#0d1626,#090e18)] p-6 text-center shadow-[0_30px_100px_rgba(0,0,0,.75),0_0_70px_rgba(245,183,58,0.16)] sm:p-9"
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
            <div className="mx-auto flex h-16 w-16 items-center justify-center border border-amber-300/40 bg-amber-300/10 text-amber-300 shadow-[0_0_34px_-8px_rgba(245,183,58,0.8)]" style={{ clipPath: HEXAGON }}>
              <Crown className="h-8 w-8" />
            </div>
            <p className="mt-5 text-[11px] font-black uppercase tracking-[0.28em] text-amber-300">{celebration.seasonName} · Level up</p>
            <h3 className="mt-1 font-display text-2xl font-black italic text-white">TRADER PASS</h3>
            <p className="mt-4 font-number text-xl font-black text-white sm:text-2xl">
              LEVEL {celebration.level - 1} <span className="text-amber-300">→</span> LEVEL {celebration.level}
            </p>
            <p className="mt-5 text-[10px] font-bold uppercase tracking-[0.2em] text-white/40">Reward unlocked</p>
            <div className="mx-auto mt-3 flex max-w-sm items-center gap-3 border border-amber-300/25 bg-amber-300/[0.07] p-4 text-left" style={{ clipPath: CUT_CORNERS }}>
              <TrackRewardArt reward={celebrationReward.reward} className="h-14 w-14 shrink-0" />
              <div>
                <p className="text-sm font-extrabold leading-snug text-white">{traderPassRewardLabel(celebrationReward.reward)}</p>
                <p className="mt-1 text-[10px] font-semibold text-white/40">{celebratingCurrentSeason && state.premium ? "Available to claim from the reward track" : "Premium reward — available in its season after purchase"}</p>
              </div>
            </div>
            <p className="mt-5 text-sm text-white/65">Congratulations! You've reached a new Trader Pass level.</p>
            <div className="mt-6 flex flex-col gap-2 sm:flex-row">
              {celebratingCurrentSeason && state.premium && status === "active" && (
                <Button
                  className="h-11 flex-1 bg-gradient-to-r from-amber-500 to-yellow-400 font-black text-[#231402] hover:from-amber-400 hover:to-yellow-300"
                  disabled={claimMutation.isPending || status !== "active"}
                  onClick={() => claimMutation.mutate(celebration.level)}
                >
                  {claimMutation.isPending && claimMutation.variables === celebration.level ? "Claiming…" : "CLAIM REWARD"}
                </Button>
              )}
              <Button variant="outline" className="h-11 flex-1 border-white/15 bg-white/[0.04] text-white hover:bg-white/10" onClick={closeCelebration}>
                {celebratingCurrentSeason && state.premium ? "Later" : "Continue"}
              </Button>
            </div>
          </motion.div>
        </div>
      )}
    </section>
  );
}
