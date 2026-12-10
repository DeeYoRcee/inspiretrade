/**
 * P148 — LIVE PAYOUT COUNTER (real data, zero fake numbers).
 *
 * Data source: GET /api/payout-stats — a public aggregate endpoint backed by
 * the authoritative completed payout records (withdrawals with status
 * "paid"; pending/rejected/failed rows never count). The fetch is SHARED
 * module-scope (one request per 45s across every mounted instance), polled
 * every 60s only while the tab is visible, and re-checked when the tab
 * becomes visible again — the ANIMATIONS never trigger network requests.
 *
 * Animation: count-up on first appear (rAF easeOutCubic), odometer-style
 * rolling digit columns for the total (CSS transform transitions), a subtle
 * electric glow behind the total, a pulsing LIVE dot and a brief upward
 * chip when a genuinely new payout arrives (detected as a real delta
 * between fetches — never simulated). prefers-reduced-motion: every
 * transition collapses to instant swaps and the pulse goes static.
 */
import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { BadgeDollarSign, CheckCheck } from "lucide-react";
import { useLanguage } from "@/lib/language-context";

interface PayoutStats {
  totalPaidUsd: number;
  successfulCount: number;
  updatedAt: number | null;
}

const ZERO: PayoutStats = { totalPaidUsd: 0, successfulCount: 0, updatedAt: null };

// ---- shared loader: one network request per TTL across ALL mounted counters
const STATS_TTL_MS = 45_000;
let statsCache: { at: number; data: PayoutStats } | null = null;
let statsInflight: Promise<PayoutStats> | null = null;

function loadStats(): Promise<PayoutStats> {
  if (statsCache && Date.now() - statsCache.at < STATS_TTL_MS) return Promise.resolve(statsCache.data);
  if (!statsInflight) {
    statsInflight = fetch("/api/payout-stats", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: any) => {
        const data: PayoutStats = j
          ? { totalPaidUsd: Number(j.totalPaidUsd) || 0, successfulCount: Number(j.successfulCount) || 0, updatedAt: j.updatedAt ?? null }
          : statsCache?.data || ZERO;
        statsCache = { at: Date.now(), data };
        return data;
      })
      .catch(() => statsCache?.data || ZERO)
      .finally(() => { statsInflight = null; });
  }
  return statsInflight;
}

/** smooth count-up (rAF, easeOutCubic) — instant under prefers-reduced-motion */
function useCountUp(target: number, reduced: boolean): number {
  const [value, setValue] = useState(() => (reduced ? target : 0));
  const rafRef = useRef(0);
  const fromRef = useRef(0);
  useEffect(() => {
    if (reduced) {
      fromRef.current = target;
      setValue(target);
      return;
    }
    const from = fromRef.current;
    const start = performance.now();
    const dur = from === 0 ? 1600 : 900;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      setValue(from + (target - from) * eased);
      if (p < 1) rafRef.current = requestAnimationFrame(tick);
      else fromRef.current = target;
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [target, reduced]);
  return value;
}

const fmt = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** odometer: per-digit rolling columns; static for "$", "," and "." */
function Odometer({ text, reduced, glow }: { text: string; reduced: boolean; glow?: boolean }) {
  return (
    <span
      className="inline-flex items-baseline tabular-nums"
      aria-label={text}
      style={glow ? { textShadow: "0 0 22px hsl(213 94% 60% / 0.35), 0 0 60px hsl(213 94% 60% / 0.14)" } : undefined}
    >
      {text.split("").map((ch, i) => {
        if (!/\d/.test(ch)) {
          return <span key={i} className="p148-od-static" aria-hidden>{ch}</span>;
        }
        const d = Number(ch);
        return (
          <span key={i} className="p148-od-cell" aria-hidden>
            <span
              className="p148-od-strip"
              style={{ transform: `translateY(-${d}em)`, transitionDuration: reduced ? "0ms" : undefined }}
            >
              {[
                0, 1, 2, 3, 4, 5, 6, 7, 8, 9,
              ].map((n) => (
                <span key={n} className="p148-od-digit">{n}</span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}

function LiveDot({ reduced }: { reduced: boolean }) {
  return (
    <span className="relative flex h-2 w-2 shrink-0">
      {!reduced && <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-success opacity-60" />}
      <span className="relative inline-flex rounded-full h-2 w-2 bg-success shadow-[0_0_8px_hsl(142_71%_45%/0.8)]" />
    </span>
  );
}

export default function PayoutCounter({ variant = "panel" }: { variant?: "panel" | "compact" }) {
  const { t } = useLanguage();
  const reduced = useReducedMotion() ?? false;
  const [stats, setStats] = useState<PayoutStats>(ZERO);
  const [delta, setDelta] = useState<{ amount: number; count: number } | null>(null);
  const prevRef = useRef<PayoutStats | null>(null);
  const deltaTimer = useRef<any>(null);

  useEffect(() => {
    let alive = true;
    const apply = (s: PayoutStats) => {
      if (!alive) return;
      const prev = prevRef.current;
      prevRef.current = s;
      setStats(s);
      // a REAL new payout (delta between two fetches) — never simulated
      if (prev && s.successfulCount > prev.successfulCount) {
        setDelta({ amount: Math.max(0, s.totalPaidUsd - prev.totalPaidUsd), count: s.successfulCount - prev.successfulCount });
        clearTimeout(deltaTimer.current);
        deltaTimer.current = setTimeout(() => setDelta(null), 4500);
      }
    };
    loadStats().then(apply);
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") loadStats().then(apply);
    }, 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") loadStats().then(apply);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      clearTimeout(deltaTimer.current);
    };
  }, []);

  const animatedTotal = useCountUp(stats.totalPaidUsd, reduced);
  const animatedCount = useCountUp(stats.successfulCount, reduced);
  const totalText = `$${fmt.format(animatedTotal)}`;
  const countText = fmt.format(Math.round(animatedCount)).replace(/\.00$/, "");

  const liveLabel = (
    <span className="inline-flex items-center gap-2">
      <LiveDot reduced={reduced} />
      <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-primary">{t("livePayouts")}</span>
    </span>
  );

  const deltaChip = delta ? (
    <motion.span
      initial={{ opacity: 0, y: reduced ? 0 : 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduced ? 0 : 0.35 }}
      className="inline-flex items-center gap-1 rounded-full bg-success/15 border border-success/30 px-2 py-0.5 text-[11px] font-bold text-success"
    >
      ▲ +${fmt.format(delta.amount)} · +{delta.count}
    </motion.span>
  ) : null;

  if (variant === "compact") {
    return (
      <div className="rounded-xl border border-border/50 bg-card/40 backdrop-blur-md px-4 py-3 flex flex-wrap items-center gap-x-5 gap-y-2">
        {liveLabel}
        <span className="inline-flex items-baseline gap-1.5 min-w-0">
          <Odometer text={totalText} reduced={reduced} glow />
          {deltaChip}
        </span>
        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground ml-auto whitespace-nowrap">
          <CheckCheck className="h-3.5 w-3.5 text-success/80" />
          <span className="font-number font-semibold text-foreground">{countText}</span>
          {t("successfulPayouts")}
        </span>
      </div>
    );
  }

  return (
    <div className="glass-panel rounded-2xl border border-primary/20 shadow-lg h-full flex flex-col justify-between p-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <span className="inline-flex items-center gap-2 text-primary">
          <BadgeDollarSign className="w-5 h-5" />
          <span className="text-sm font-semibold uppercase tracking-wider">{t("totalPaidOut")}</span>
        </span>
        {liveLabel}
      </div>
      <div className="mt-4">
        <div className="flex items-baseline flex-wrap gap-x-3 gap-y-1 min-w-0">
          {/* metallic silver gradient + electric glow (P148) */}
          <span className="bg-gradient-to-b from-slate-100 via-slate-300 to-slate-500 bg-clip-text text-transparent">
            <Odometer text={totalText} reduced={reduced} glow />
          </span>
          {deltaChip}
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground uppercase tracking-wider">{t("totalPaidOutSub")}</p>
      </div>
      <div className="mt-4 pt-3 border-t border-border/40 flex items-center gap-2 text-sm text-muted-foreground">
        <CheckCheck className="w-4 h-4 text-success" />
        <span className="font-number font-bold text-foreground text-base">{countText}</span>
        {t("successfulPayouts")}
      </div>
    </div>
  );
}
