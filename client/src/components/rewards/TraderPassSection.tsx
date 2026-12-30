import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import { BadgeCheck, Check, ChevronLeft, ChevronRight, Clock3, Crown, Lock, Puzzle, Volume2, VolumeX, Zap } from "lucide-react";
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

/* P313 (owner) — WINTER-SEASON ROYALE PASS REDESIGN.
 *
 * The pass is rebuilt as a mobile-game seasonal battle pass with ORIGINAL
 * InspireTrade art: a deep winter stage (radial ice-cyan light over a
 * navy→graphite gradient + falling snow on ONE canvas), ice-cyan accents,
 * cut-corner cards, a hexagon level badge, a 20-segment slanted season
 * progress bar, a featured LEVEL 50 showcase with rotating light rays, and
 * a horizontal snap reward track (levels 1–50, arrows, groups of 10, hexagon
 * node line under the cards). All rewards, XP values and dates come from the
 * REAL season data (shared/trader-pass.ts) — nothing invented.
 *
 * STRICT FUNCTIONALITY PRESERVATION — all data/logic is byte-identical to
 * the previous implementation: the same /api/rewards/claim state query
 * (15s), the same claim / celebration-seen / purchase mutations, the same
 * season countdown, XP math (100 XP per level, 5,000 max), claim eligibility
 * (unlocked + premium + active season), fragment inventory strip and season
 * history. Only the presentation layer changed.
 *
 * PERFORMANCE — only transform/opacity animations; snow draws on ONE canvas
 * with 42 particles, pauses when off-screen or the tab is hidden, and never
 * runs under prefers-reduced-motion. If checkout is not configured the user
 * sees a DISABLED "Coming soon" button — technical messages are never shown.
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

const MONTH_YEAR_FMT = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
/* short season label, e.g. "JAN 1–31" (real season window, uppercase) */
const SEASON_SPAN_FMT = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/* ── reward identity: rarity color + tag per reward kind ────────────────
   Everything stays inside the ice-cyan / emerald / teal / gold family —
   no rainbow. */
const RARITY: Record<string, { color: string; tag: string }> = {
  trading: { color: "#34d399", tag: "TRADING CASE" },
  inspire: { color: "#2dd4bf", tag: "INSPIRE CASE" },
  gold: { color: "#fbbf24", tag: "GOLD CASE" },
  fragment: { color: "#67e8f9", tag: "PROP FRAGMENT" },
  prop: { color: "#fde68a", tag: "PROP ACCOUNT" },
};
function rarityOf(reward: TraderPassReward): { color: string; tag: string } {
  const key = reward.kind === "case" ? reward.caseType : reward.kind === "fragment" ? "fragment" : "prop";
  return RARITY[key];
}

/* cut-corner card shape (subtle 10px cuts on the TL/BR corners) */
const CUT_CORNERS = "polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)";
/* hexagon (flat-top) for the level badge + node line */
const HEXAGON = "polygon(25% 3%, 75% 3%, 100% 50%, 75% 97%, 25% 97%, 0% 50%)";

/* ── P313 — inline SVG art for the non-case reward types ─────────────── */
function FragmentArt({ accountSize, denominator, className }: { accountSize: number; denominator: number; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} role="img" aria-label={`Prop fragment 1/${denominator} of $${accountSize}`}>
      <defs>
        <linearGradient id={`fpa-${accountSize}-${denominator}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1f2c3a" />
          <stop offset="1" stopColor="#0b1220" />
        </linearGradient>
      </defs>
      {/* single jigsaw piece with a knob + socket, ice-cyan identity */}
      <path
        d="M14 24 h12 a5 5 0 0 1 10 0 h12 a4 4 0 0 1 4 4 v12 a4 4 0 0 1 -4 4 h-12 a5 5 0 0 0 -10 0 h-12 a4 4 0 0 1 -4 -4 v-12 a4 4 0 0 1 4 -4 z"
        fill={`url(#fpa-${accountSize}-${denominator})`}
        stroke="#67e8f9"
        strokeOpacity="0.85"
        strokeWidth="1.6"
      />
      <path d="M14 24 h12 a5 5 0 0 1 10 0 h12" fill="none" stroke="#a8eeff" strokeOpacity="0.5" strokeWidth="1" />
      <text x="32" y="40" textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#c9efff" style={{ fontFamily: "Inter, system-ui, sans-serif" }}>
        ${accountSize >= 1000 ? `${Math.round(accountSize / 1000)}K` : accountSize}
      </text>
      <text x="32" y="48.5" textAnchor="middle" fontSize="6.5" fontWeight="700" fill="#67e8f9" opacity="0.85" style={{ fontFamily: "Inter, system-ui, sans-serif" }}>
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

/* ── P313 — one-canvas snowfall (42 flakes, transform-free, paused
   off-screen / hidden tab, disabled under reduced motion) ─────────────── */
function SnowCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion() ?? false;
  useEffect(() => {
    if (reduced) return;
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const flakes = Array.from({ length: 42 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 0.8 + Math.random() * 1.7,
      vy: 22 + Math.random() * 38,
      drift: (Math.random() - 0.5) * 16,
      phase: Math.random() * Math.PI * 2,
      o: 0.2 + Math.random() * 0.42,
    }));
    let w = 0, h = 0, raf = 0, running = false, onScreen = true, last = 0;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      w = Math.max(1, Math.round(rect.width));
      h = Math.max(1, Math.round(rect.height));
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const draw = (t: number) => {
      const dt = last ? Math.min(0.05, (t - last) / 1000) : 0.016;
      last = t;
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.y += (f.vy / h) * dt;
        f.phase += dt * 1.3;
        if (f.y > 1.04) { f.y = -0.04; f.x = Math.random(); }
        const x = (f.x + Math.sin(f.phase) * (f.drift / w)) * w;
        ctx.beginPath();
        ctx.arc(x, f.y * h, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(224,247,255,${f.o})`;
        ctx.fill();
      }
      raf = running ? requestAnimationFrame(draw) : 0;
    };
    const sync = () => {
      const should = onScreen && !document.hidden;
      if (should && !running) { running = true; last = 0; raf = requestAnimationFrame(draw); }
      else if (!should && running) { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; }
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const io = new IntersectionObserver((entries) => {
      onScreen = entries.some((e) => e.isIntersecting);
      sync();
    }, { threshold: 0.02 });
    io.observe(canvas);
    const onVis = () => sync();
    document.addEventListener("visibilitychange", onVis);
    sync();
    return () => {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [reduced]);
  if (reduced) return null;
  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 z-0 h-full w-full" />;
}

/* the REAL ways to earn season XP (shared/xp.ts + api sources — no
   invented numbers; the same rules the server enforces) */
const MISSIONS: { title: string; detail: string }[] = [
  { title: "Close profitable trades", detail: "+1 XP per $1 of realized profit" },
  { title: "Claim the daily reward", detail: "+10 XP once per calendar day" },
  { title: "Open cases", detail: "Inspire +15 · Gold +25 · Trading +40 XP" },
  { title: "Invite a friend", detail: "+20 XP per valid completed referral" },
  { title: "Assemble a prop account from 9 fragments", detail: "50–250 XP by account size ($5K–$25K)" },
  { title: "Purchase a prop account", detail: "60–300+ XP by account size (any challenge type)" },
];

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
  const [missionsOpen, setMissionsOpen] = useState(false);
  /* track + hexagon-node-line scrollers — kept in scroll-lockstep */
  const trackRef = useRef<HTMLDivElement>(null);
  const nodesRef = useRef<HTMLDivElement>(null);
  const syncingRef = useRef(false);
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
      <section className="overflow-hidden rounded-3xl border border-cyan-400/20 bg-[linear-gradient(160deg,#04111f,#0b2740)] p-5 sm:p-7" aria-label="Trader Pass">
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
  const featuredRarity = rarityOf(featured.reward);
  const featuredStatus = levelStatus(state, featured.level);
  const featuredClaimable = featuredStatus === "unlocked" && state.premium && status === "active";
  const featuredLabel = traderPassRewardLabel(featured.reward);

  const closeCelebration = () => {
    if (celebration && !markSeenMutation.isPending) markSeenMutation.mutate(celebration);
  };
  const celebrationReward = celebration ? TRADER_PASS_REWARDS[celebration.level - 1] : null;
  const celebratingCurrentSeason = celebration?.seasonId === state.season.id;

  /* track scroller — arrows jump a whole group of 10 */
  const scrollTrackByGroup = (dir: 1 | -1) => {
    trackRef.current?.scrollBy({ left: dir * 10 * 152, behavior: reducedMotion ? "auto" : "smooth" });
  };
  /* keep the hexagon node line aligned with the cards while either scroller
     moves (guarded against feedback loops) */
  const syncNodes = (source: "track" | "nodes") => {
    if (syncingRef.current) return;
    syncingRef.current = true;
    const from = source === "track" ? trackRef.current : nodesRef.current;
    const to = source === "track" ? nodesRef.current : trackRef.current;
    if (from && to && to.scrollLeft !== from.scrollLeft) to.scrollLeft = from.scrollLeft;
    requestAnimationFrame(() => { syncingRef.current = false; });
  };

  return (
    <section
      className="relative overflow-hidden rounded-3xl border border-cyan-300/20 shadow-[0_40px_120px_-48px_rgba(103,232,249,0.4)]"
      style={{
        background:
          "radial-gradient(circle at 80% 20%, #155e75, transparent 45%), linear-gradient(160deg, #04111f, #0b2740)",
      }}
      aria-label={`Trader Pass ${state.season.name}`}
    >
      {/* falling snow — one canvas, few particles, paused off-screen */}
      <SnowCanvas />
      {/* soft depth glows (static, transform-free) */}
      <div aria-hidden className="pointer-events-none absolute -left-24 bottom-0 h-72 w-72 rounded-full bg-cyan-400/[0.08] blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-200/60 to-transparent" />

      {/* ══════════════ HERO ══════════════ */}
      <div className="relative z-10 grid gap-6 px-4 pb-2 pt-6 sm:px-7 sm:pt-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(300px,0.85fr)] lg:items-stretch lg:gap-8">
        <div className="min-w-0">
          {/* season eyebrow — REAL season number + window */}
          <div className="mb-3 flex flex-wrap items-center gap-2 text-[10px] font-black uppercase tracking-[0.3em]">
            <span className="text-cyan-200/90">SEASON {state.season.number}</span>
            <span className="text-cyan-300/60">·</span>
            <span className="text-cyan-100/70">{seasonSpanLabel}</span>
          </div>

          <h2 className="font-display text-[34px] font-black italic leading-[0.95] tracking-[0.03em] text-white sm:text-5xl">
            TRADER{" "}
            <span className="bg-gradient-to-r from-cyan-200 via-cyan-300 to-sky-200 bg-clip-text text-transparent drop-shadow-[0_2px_18px_rgba(103,232,249,0.45)]">PASS</span>
          </h2>
          <p className="mt-2.5 max-w-xl text-sm text-cyan-50/60">Complete missions, earn XP and unlock exclusive rewards.</p>

          {/* level hexagon + season progress */}
          <div className="mt-5 flex items-center gap-4">
            <span
              className="relative flex h-[68px] w-[60px] shrink-0 flex-col items-center justify-center border border-cyan-300/50 bg-[linear-gradient(180deg,rgba(103,232,249,0.22),rgba(4,17,31,0.92))] shadow-[0_0_26px_-6px_rgba(103,232,249,0.75)]"
              style={{ clipPath: HEXAGON }}
            >
              <span className="font-number text-2xl font-black leading-none text-white">{state.level}</span>
              <span className="mt-0.5 text-[7px] font-black uppercase tracking-[0.16em] text-cyan-200/90">LVL</span>
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-cyan-100/60">Season progress</p>
              <p className="mt-0.5 font-number text-lg font-black text-white">
                {state.level}<span className="text-sm font-semibold text-cyan-100/45"> / {TRADER_PASS_MAX_LEVEL}</span>
                {state.level >= TRADER_PASS_MAX_LEVEL && <span className="ml-2 align-middle text-xs font-black text-amber-300">MAX LEVEL</span>}
              </p>
              {/* 20 slanted segments — each worth 2.5 levels of the 50 */}
              <div className="mt-2 flex h-3 gap-[3px]" aria-hidden>
                {Array.from({ length: 20 }, (_, i) => {
                  const segStartPct = (i / 20) * 100;
                  const fill = Math.max(0, Math.min(1, (totalProgress - segStartPct) / 5));
                  return (
                    <span key={i} className="relative h-full flex-1 bg-white/[0.08]" style={{ clipPath: "polygon(18% 0, 100% 0, 82% 100%, 0 100%)" }}>
                      <span
                        className="absolute inset-y-0 left-0 bg-gradient-to-r from-sky-400 to-cyan-300 shadow-[0_0_10px_rgba(103,232,249,0.7)]"
                        style={{ width: `${fill * 100}%` }}
                      />
                    </span>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[11px] text-cyan-50/55">
                <strong className="font-number text-white">{state.seasonXp.toLocaleString()}</strong> / 5,000 season XP
                {state.level < TRADER_PASS_MAX_LEVEL && <span className="ml-1.5 whitespace-nowrap">· {xpToNext} XP to level {state.level + 1} ({xpInLevel}/100)</span>}
              </p>
            </div>
          </div>

          {/* actions: unlock · missions · countdown */}
          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            {state.premium ? (
              <span className="inline-flex h-11 items-center gap-2 rounded-xl border border-cyan-300/40 bg-cyan-300/10 px-4 text-sm font-black tracking-wide text-cyan-100 shadow-[0_0_22px_-8px_rgba(103,232,249,0.8)]">
                <BadgeCheck className="h-[18px] w-[18px]" /> PREMIUM ACTIVE
              </span>
            ) : !state.purchaseConfigured ? (
              /* P313 (owner) — checkout not ready → a DISABLED "Coming soon"
                 button; users never see technical configuration messages */
              <Button
                disabled
                className="h-11 cursor-not-allowed rounded-xl bg-cyan-300/15 px-5 font-black tracking-wide text-cyan-100/60"
              >
                <Lock className="mr-2 h-4 w-4" /> COMING SOON
              </Button>
            ) : (
              <Button
                className="h-11 rounded-xl bg-gradient-to-r from-cyan-300 via-sky-300 to-cyan-200 px-5 font-black tracking-wide text-[#04121c] shadow-[0_0_30px_-8px_rgba(103,232,249,0.9)] transition-transform hover:scale-[1.02] motion-reduce:transition-none motion-reduce:hover:scale-100"
                disabled={status !== "active" || purchaseMutation.isPending}
                onClick={() => purchaseMutation.mutate()}
              >
                <Zap className="mr-2 h-4 w-4" />
                {purchaseMutation.isPending ? "Opening secure checkout…" : "UNLOCK PASS — $9.99"}
              </Button>
            )}
            <Button
              variant="outline"
              className="h-11 rounded-xl border-cyan-300/30 bg-cyan-300/[0.06] px-4 font-black tracking-wide text-cyan-100 hover:bg-cyan-300/15 hover:text-white"
              onClick={() => setMissionsOpen(true)}
            >
              <Puzzle className="mr-2 h-4 w-4" /> MISSIONS
            </Button>
            {status !== "ended" && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-black/25 px-3 py-2 text-cyan-50/75">
                <Clock3 className="h-3.5 w-3.5 text-cyan-300" />
                <span className="text-[10px] font-black uppercase tracking-wider text-cyan-100/60">{status === "upcoming" ? "Starts in" : "Ends in"}</span>
                <strong className="font-number text-sm tabular-nums text-white">{countdown(countdownTarget - now)}</strong>
              </span>
            )}
          </div>
          {!state.premium && state.purchaseConfigured && status !== "active" && (
            <p className="mt-2 text-[11px] text-cyan-100/50">{status === "upcoming" ? `Purchases open ${MONTH_YEAR_FMT.format(new Date(state.season.startsAt))} 1, when the season starts.` : "This season has ended — the next one opens on the 1st."}</p>
          )}
        </div>

        {/* ════════ RIGHT: featured LEVEL 50 showcase ════════ */}
        <div className="relative min-w-0">
          <div
            className="relative flex h-full flex-col overflow-hidden border p-5"
            style={{
              clipPath: CUT_CORNERS,
              borderColor: `${featuredRarity.color}55`,
              background: `radial-gradient(ellipse at 78% 12%, ${featuredRarity.color}26, transparent 55%), linear-gradient(155deg, #0a1a2b, #06101d 70%)`,
            }}
          >
            {/* slow rotating light rays (transform-only spin) */}
            <div
              aria-hidden
              className={cn(
                "pointer-events-none absolute left-1/2 top-1/2 h-[340px] w-[340px] -translate-x-1/2 -translate-y-1/2 opacity-35",
                !reducedMotion && "animate-[tp-rays-spin_26s_linear_infinite]",
              )}
              style={{
                background: `conic-gradient(from 0deg, transparent 0deg, ${featuredRarity.color}38 12deg, transparent 26deg, transparent 48deg, ${featuredRarity.color}30 60deg, transparent 74deg, transparent 96deg, ${featuredRarity.color}38 108deg, transparent 122deg, transparent 144deg, ${featuredRarity.color}30 156deg, transparent 170deg, transparent 192deg, ${featuredRarity.color}38 204deg, transparent 218deg, transparent 240deg, ${featuredRarity.color}30 252deg, transparent 266deg, transparent 288deg, ${featuredRarity.color}38 300deg, transparent 314deg, transparent 336deg, ${featuredRarity.color}30 348deg, transparent 360deg)`,
              }}
            />
            <div className="relative flex items-center justify-between gap-2">
              <span
                className="rounded-full border px-2.5 py-1 text-[9px] font-black uppercase tracking-[0.18em]"
                style={{ borderColor: `${featuredRarity.color}66`, color: featuredRarity.color, background: `${featuredRarity.color}14` }}
              >
                {featuredRarity.tag}
              </span>
              <span className="rounded-full border border-cyan-300/30 bg-black/30 px-2.5 py-1 text-[9px] font-black uppercase tracking-[0.18em] text-cyan-100/80">
                TOP REWARD · LEVEL {featured.level}
              </span>
            </div>
            <div className="relative mt-4 flex items-center gap-5">
              <TrackRewardArt reward={featured.reward} className="h-24 w-24 shrink-0 drop-shadow-[0_10px_24px_rgba(0,0,0,0.5)]" />
              <div className="min-w-0">
                <p className="font-number text-2xl font-black text-white">{featured.xp.toLocaleString()} XP</p>
                <p className="mt-1 text-sm font-bold leading-snug text-cyan-50">{featuredLabel}</p>
                <p className="mt-1.5 text-[11px] text-cyan-100/55">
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
                className="mt-4 h-10 w-full rounded-lg bg-gradient-to-r from-cyan-300 to-sky-300 font-black tracking-wide text-[#04121c] hover:from-cyan-200 hover:to-sky-200"
                disabled={claimMutation.isPending}
                onClick={() => claimMutation.mutate(featured.level)}
              >
                {claimMutation.isPending && claimMutation.variables === featured.level ? "Claiming…" : "CLAIM TOP REWARD"}
                <ChevronRight className="ml-1 h-4 w-4" />
              </Button>
            )}
            {featuredStatus === "claimed" && (
              <div className="mt-4 inline-flex items-center justify-center gap-2 rounded-lg border border-cyan-300/30 bg-cyan-300/10 py-2 text-sm font-black tracking-wide text-cyan-200">
                <Check className="h-4 w-4" /> CLAIMED
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ══════════════ 50-LEVEL REWARD TRACK ══════════════ */}
      <div className="relative z-10 mt-6 border-t border-white/[0.08] px-4 pb-6 pt-5 sm:px-7">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-black tracking-wide text-white">REWARD TRACK</h3>
            <p className="mt-0.5 text-[11px] text-cyan-100/45">100 seasonal XP per level · claims are verified by the server.</p>
          </div>
          {/* arrows + groups of 10 */}
          <div className="flex items-center gap-1.5">
            <Button variant="outline" size="icon" aria-label="Scroll rewards back" onClick={() => scrollTrackByGroup(-1)} className="h-8 w-8 rounded-lg border-white/15 bg-black/25 text-cyan-100 hover:bg-cyan-300/15 hover:text-white">
              <ChevronLeft className="h-4 w-4" />
            </Button>
            {Array.from({ length: 5 }, (_, g) => (
              <button
                key={g}
                onClick={() => trackRef.current?.scrollTo({ left: g * 10 * 152, behavior: reducedMotion ? "auto" : "smooth" })}
                className="hidden rounded-lg border border-white/12 bg-black/25 px-2 py-1 text-[10px] font-black tabular-nums text-cyan-100/70 transition-colors hover:border-cyan-300/40 hover:text-white min-[520px]:inline-block"
              >
                {g * 10 + 1}–{g * 10 + 10}
              </button>
            ))}
            <Button variant="outline" size="icon" aria-label="Scroll rewards forward" onClick={() => scrollTrackByGroup(1)} className="h-8 w-8 rounded-lg border-white/15 bg-black/25 text-cyan-100 hover:bg-cyan-300/15 hover:text-white">
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* cards + hexagon node line share ONE scroller so they stay aligned */}
        <div
          ref={trackRef}
          onScroll={() => syncNodes("track")}
          className="tp-track flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain pb-3 [scrollbar-color:rgba(103,232,249,0.4)_transparent] [scrollbar-width:thin]"
        >
          {TRADER_PASS_REWARDS.map((entry: TraderPassLevelReward) => {
            const itemStatus = levelStatus(state, entry.level);
            const claimable = itemStatus === "unlocked" && state.premium && status === "active";
            const isNext = entry.level === state.level + 1;
            const rarity = rarityOf(entry.reward);
            return (
              <article
                key={entry.level}
                className={cn(
                  "group tp-card relative flex w-[140px] shrink-0 snap-start flex-col border border-white/[0.10] p-3 transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-1 motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:w-[142px]",
                  isNext && "scale-[1.05] border-cyan-300/80 shadow-[0_0_30px_-8px_rgba(103,232,249,0.85)]",
                )}
                style={{
                  clipPath: CUT_CORNERS,
                  borderBottom: `4px solid ${itemStatus === "locked" ? `${rarity.color}44` : rarity.color}`,
                  background: itemStatus === "claimed"
                    ? "linear-gradient(165deg, rgba(103,232,249,0.10), rgba(4,13,23,0.92) 46%)"
                    : itemStatus === "unlocked"
                      ? `linear-gradient(165deg, ${rarity.color}1f, rgba(5,14,24,0.94) 46%)`
                      : "linear-gradient(165deg, rgba(255,255,255,0.04), rgba(4,12,21,0.92) 46%)",
                }}
              >
                {/* level number + state chip */}
                <div className="flex items-center justify-between gap-1">
                  <span className={cn(
                    "font-number text-xl font-black leading-none",
                    isNext ? "text-cyan-200" : itemStatus === "locked" ? "text-white/40" : "text-white",
                  )}>
                    {String(entry.level).padStart(2, "0")}
                  </span>
                  {isNext && <span className="rounded-full bg-cyan-300 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider text-[#04121c] shadow-[0_0_12px_rgba(103,232,249,0.7)]">Next</span>}
                  {itemStatus === "claimed" && <span className="flex h-5 w-5 items-center justify-center rounded-full bg-cyan-300/20 text-cyan-200"><Check className="h-3.5 w-3.5" /></span>}
                  {itemStatus === "locked" && <Lock className="h-3.5 w-3.5 text-white/30" />}
                </div>

                {/* reward art */}
                <div className={cn("mt-2.5 flex justify-center py-1", itemStatus === "locked" && "opacity-55 saturate-50")}>
                  <TrackRewardArt reward={entry.reward} className="h-16 w-16 drop-shadow-[0_6px_14px_rgba(0,0,0,0.45)]" />
                </div>

                {/* name + XP */}
                <p className={cn("mt-2 min-h-8 text-center text-[11px] font-bold leading-snug", itemStatus === "claimed" ? "text-cyan-100/75" : itemStatus === "locked" ? "text-white/45" : "text-white")}>
                  {traderPassRewardLabel(entry.reward)}
                </p>
                <p className={cn("mt-1 text-center font-number text-[10px] font-bold", itemStatus === "locked" ? "text-white/30" : "text-cyan-200/80")}>
                  {entry.xp.toLocaleString()} XP
                </p>

                {/* state footer */}
                {claimable && (
                  <Button
                    size="sm"
                    className="mt-2.5 h-8 w-full animate-pulse rounded-lg bg-gradient-to-r from-cyan-300 to-sky-300 px-2 text-[11px] font-black text-[#04121c] hover:from-cyan-200 hover:to-sky-200 motion-reduce:animate-none"
                    disabled={claimMutation.isPending}
                    onClick={() => claimMutation.mutate(entry.level)}
                  >
                    {claimMutation.isPending && claimMutation.variables === entry.level ? "Claiming…" : "CLAIM"}
                  </Button>
                )}
                {itemStatus === "unlocked" && !state.premium && (
                  <span className="mt-2.5 inline-flex items-center justify-center gap-1 text-[10px] font-bold text-cyan-200/75"><Lock className="h-3 w-3" /> Unlock with Pass</span>
                )}
                {itemStatus === "claimed" && <span className="mt-2.5 text-center text-[10px] font-black tracking-wider text-cyan-300">CLAIMED</span>}
                {itemStatus === "locked" && <span className="mt-2.5 text-center text-[9px] font-black uppercase tracking-wider text-white/30">Locked</span>}
              </article>
            );
          })}
        </div>

        {/* hexagon level-node line — scroll-locked to the cards above */}
        <div
          ref={nodesRef}
          onScroll={() => syncNodes("nodes")}
          className="mt-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          aria-hidden
        >
          <div className="tp-track flex gap-3" style={{ width: "max-content" }}>
            {TRADER_PASS_REWARDS.map((entry) => {
              const reached = entry.level <= state.level;
              return (
                <span key={entry.level} className="flex w-[140px] shrink-0 items-center justify-center sm:w-[142px]">
                  <span className="relative flex items-center">
                    <span className={cn("absolute right-[calc(50%+9px)] h-px w-[52px]", reached ? "bg-cyan-300/60" : "bg-white/12")} />
                    <span
                      className={cn(
                        "h-[14px] w-[16px] transition-colors",
                        reached ? "bg-cyan-300 shadow-[0_0_8px_rgba(103,232,249,0.8)]" : "border border-white/20 bg-white/[0.04]",
                      )}
                      style={{ clipPath: HEXAGON }}
                    />
                    <span className={cn("absolute left-[calc(50%+9px)] h-px w-[52px]", entry.level < state.level ? "bg-cyan-300/60" : "bg-white/12")} />
                  </span>
                </span>
              );
            })}
          </div>
        </div>
      </div>

      {Object.values(state.fragmentProgress).some((item) => item.count > 0) && (
        <div className="relative z-10 mx-4 mb-5 rounded-xl border border-white/10 bg-black/25 p-3 sm:mx-7">
          <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-100/45">Trader Pass fragment inventory · not auto-combined</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {Object.entries(state.fragmentProgress).filter(([, item]) => item.count > 0).map(([id, item]) => (
              <span key={id} className="rounded-full border border-cyan-300/15 bg-cyan-300/[0.06] px-2.5 py-1 text-[10px] text-cyan-100/80">
                {item.label} · {item.count}/{item.denominator}
              </span>
            ))}
          </div>
        </div>
      )}

      {state.history.length > 0 && (
        <div className="relative z-10 mx-4 mb-5 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-white/40 sm:mx-7">
          <span className="font-bold uppercase tracking-wider text-cyan-100/45">Season history:</span>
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

      {/* ════════ MISSIONS — the REAL season-XP sources ════════ */}
      <Dialog open={missionsOpen} onOpenChange={setMissionsOpen}>
        <DialogContent className="max-w-md rounded-2xl border-cyan-300/25 bg-[linear-gradient(160deg,#071527,#0b2740)] text-cyan-50">
          <DialogHeader>
            <DialogTitle className="font-black tracking-wide text-white">HOW TO EARN XP</DialogTitle>
            <DialogDescription className="text-cyan-100/60">
              Every 100 XP = 1 pass level. Season XP counts only while the season is active.
            </DialogDescription>
          </DialogHeader>
          <ul className="space-y-2.5">
            {MISSIONS.map((m) => (
              <li key={m.title} className="flex items-start gap-3 rounded-xl border border-white/[0.08] bg-black/25 p-3">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-cyan-300/15 text-cyan-200">
                  <Zap className="h-3.5 w-3.5" />
                </span>
                <div>
                  <p className="text-sm font-bold text-white">{m.title}</p>
                  <p className="text-xs text-cyan-100/55">{m.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>

      {/* ════════ LEVEL-UP CELEBRATION (ice restyle, same logic) ════════ */}
      {celebration && celebrationReward && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md" role="dialog" aria-modal="true" aria-label="Trader Pass level up">
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, scale: 0.92, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 140, damping: 16 }}
            className="relative w-full max-w-lg overflow-hidden rounded-3xl border border-cyan-300/35 bg-[radial-gradient(ellipse_at_50%_0%,rgba(103,232,249,0.18),transparent_55%),radial-gradient(ellipse_at_50%_100%,rgba(21,94,117,0.25),transparent_50%),linear-gradient(145deg,#081827,#04111f)] p-6 text-center shadow-[0_30px_100px_rgba(0,0,0,.75),0_0_70px_rgba(103,232,249,0.16)] sm:p-9"
          >
            <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-200/90 to-transparent" />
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
            <div className="mx-auto flex h-16 w-16 items-center justify-center border border-cyan-300/40 bg-cyan-300/10 text-cyan-200 shadow-[0_0_34px_-8px_rgba(103,232,249,0.8)]" style={{ clipPath: HEXAGON }}>
              <Crown className="h-8 w-8" />
            </div>
            <p className="mt-5 text-[11px] font-black uppercase tracking-[0.28em] text-cyan-200">{celebration.seasonName} · Level up</p>
            <h3 className="mt-1 font-display text-2xl font-black italic text-white">TRADER PASS</h3>
            <p className="mt-4 font-number text-xl font-black text-white sm:text-2xl">
              LEVEL {celebration.level - 1} <span className="text-cyan-300">→</span> LEVEL {celebration.level}
            </p>
            <p className="mt-5 text-[10px] font-bold uppercase tracking-[0.2em] text-white/40">Reward unlocked</p>
            <div className="mx-auto mt-3 flex max-w-sm items-center gap-3 rounded-2xl border border-cyan-300/25 bg-cyan-300/[0.07] p-4 text-left">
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
                  className="h-11 flex-1 rounded-xl bg-gradient-to-r from-cyan-300 to-sky-300 font-black text-[#04121c] hover:from-cyan-200 hover:to-sky-200"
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
