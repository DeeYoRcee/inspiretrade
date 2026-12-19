/**
 * P189 R8 (owner) — ANIMATED HERO PAYOUT CHART: a modern, always-moving
 * area chart that sits directly under the Total Payouts counter on the
 * entry screen (desktop hero + the mobile compact hero).
 *
 * What it does:
 *   · draws a smooth randomized-walk price line (area fill + glow stroke);
 *   · the line "breathes" — every ~1.6s a new point slides in from the
 *     right (CSS dash animation + React state drift, no heavy deps);
 *   · a subtle scanning sheen sweeps across (pure CSS keyframes, static
 *     artwork underneath);
 *   · `reduced` (prefers-reduced-motion) freezes the drift and the sheen —
 *     the chart still renders fully.
 * Fully self-contained (inline SVG, no chart lib), responsive by width.
 */
import { useEffect, useMemo, useRef, useState } from "react";

const W = 560; // viewBox width
const H = 150; // viewBox height
const POINTS = 26;
const STEP_MS = 1600;

function nextVal(prev: number): number {
  // bounded random walk that always drifts gently UP (payouts only grow)
  const drift = 0.35;
  const step = (Math.random() - 0.42) * 16 + drift;
  const v = prev + step;
  return Math.max(38, Math.min(128, v));
}

function toPoints(vals: number[]): string {
  const dx = W / (POINTS - 1);
  return vals.map((v, i) => `${(i * dx).toFixed(1)},${v.toFixed(1)}`).join(" ");
}

export function HeroPayoutChart({ reduced = false }: { reduced?: boolean }) {
  const seed = useMemo(() => Array.from({ length: POINTS }, (_, i) => 118 - i * 2.4 + (Math.random() * 10 - 5)), []);
  const [vals, setVals] = useState<number[]>(seed);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    if (reduced) return;
    timer.current = window.setInterval(() => {
      setVals((cur) => [...cur.slice(1), nextVal(cur[cur.length - 1])]);
    }, STEP_MS);
    return () => { if (timer.current) window.clearInterval(timer.current); };
  }, [reduced]);

  const line = toPoints(vals);
  const area = `${line} ${W},${H} 0,${H}`;
  const dx = W / (POINTS - 1);
  const lastX = W;
  const lastY = vals[vals.length - 1];

  return (
    <div className="hero-payout-chart relative w-full overflow-hidden rounded-2xl border border-border/50 bg-card/30 backdrop-blur-md" aria-hidden>
      {/* scanning sheen */}
      <span className={`pointer-events-none absolute inset-0 ${reduced ? "hidden" : "hero-sheen"}`} />
      <svg viewBox={`0 0 ${W} ${H}`} className="h-28 w-full sm:h-32" preserveAspectRatio="none">
        <defs>
          <linearGradient id="hpc-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#3d8bff" stopOpacity="0.34" />
            <stop offset="0.65" stopColor="#3d8bff" stopOpacity="0.10" />
            <stop offset="1" stopColor="#3d8bff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="hpc-line" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#2f7dff" />
            <stop offset="0.55" stopColor="#67b0ff" />
            <stop offset="1" stopColor="#22e5a0" />
          </linearGradient>
        </defs>
        {/* faint grid */}
        {[30, 60, 90, 120].map((y) => (
          <line key={y} x1="0" y1={y} x2={W} y2={y} stroke="currentColor" strokeOpacity="0.06" strokeWidth="1" className="text-foreground" />
        ))}
        <polygon points={area} fill="url(#hpc-area)" />
        <polyline
          points={line}
          fill="none"
          stroke="url(#hpc-line)"
          strokeWidth="2.2"
          strokeLinejoin="round"
          strokeLinecap="round"
          style={reduced ? undefined : { transition: "all 1.45s cubic-bezier(0.22,1,0.36,1)" }}
        />
        {/* live pulse on the newest point */}
        <circle cx={lastX - dx / 2 + dx / 2} cy={lastY} r="3.4" fill="#22e5a0">
          {!reduced && (
            <animate attributeName="r" values="3.4;5.2;3.4" dur="1.6s" repeatCount="indefinite" />
          )}
        </circle>
        <circle cx={lastX - dx / 2} cy={lastY} r="1.6" fill="#eafff5" />
      </svg>
      <div className="pointer-events-none absolute left-3 top-2.5 flex items-center gap-1.5">
        <span className={`h-1.5 w-1.5 rounded-full bg-emerald-400 ${reduced ? "" : "animate-pulse"}`} />
        <span className="text-[9px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">Live market pulse</span>
      </div>
    </div>
  );
}
