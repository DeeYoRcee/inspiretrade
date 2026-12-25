/**
 * P190 R5a (owner) — the entry hero carries the OLD animated candlestick
 * chart again (green/red candles + the moving price path, like the platform
 * preview), placed directly under the Total Payouts counter instead of the
 * flat "live market pulse" line. Self-contained inline SVG, responsive,
 * `reduced` freezes the drift.
 */
import { useEffect, useMemo, useState } from "react";

type Candle = { x: number; o: number; c: number; wick: [number, number]; up: boolean };

const W = 560;
const H = 150;
const N = 12;
const STEP_MS = 1700;

function nextCandle(prev: Candle, x: number): Candle {
  const o = prev.c;
  const drift = (Math.random() - 0.46) * 14;
  const c = Math.max(16, Math.min(134, o - drift));
  const hi = Math.max(o, c) + Math.random() * 7 + 2;
  const lo = Math.min(o, c) - Math.random() * 7 - 2;
  return { x, o, c, wick: [Math.max(4, lo), Math.min(146, hi)], up: c >= o };
}

function seedCandles(): Candle[] {
  const dx = W / N;
  const out: Candle[] = [];
  let cur: Candle = { x: 0, o: 96, c: 82, wick: [76, 104], up: false };
  for (let i = 0; i < N; i++) {
    cur = nextCandle(cur, i * dx);
    out.push(cur);
  }
  return out;
}

export function HeroPayoutChart({ reduced = false }: { reduced?: boolean }) {
  const seed = useMemo(seedCandles, []);
  const [candles, setCandles] = useState<Candle[]>(seed);
  const timer = useMemo(() => ({ current: null as number | null }), []);

  useEffect(() => {
    if (reduced) return;
    timer.current = window.setInterval(() => {
      setCandles((cur) => {
        const dx = W / N;
        const shifted = cur.slice(1).map((cd, i) => ({ ...cd, x: i * dx }));
        return [...shifted, nextCandle(cur[cur.length - 1], (N - 1) * dx)];
      });
    }, STEP_MS);
    return () => { if (timer.current) window.clearInterval(timer.current); };
  }, [reduced, timer]);

  const path = candles.map((cd, i) => `${i === 0 ? "M" : "L"}${cd.x + W / N / 2},${cd.c}`).join(" ");

  return (
    <div className="hero-payout-chart relative w-full overflow-hidden rounded-2xl border border-border/50 bg-card/30 backdrop-blur-md" aria-hidden>
      <span className={`pointer-events-none absolute inset-0 ${reduced ? "hidden" : "hero-sheen"}`} />
      <svg viewBox={`0 0 ${W} ${H}`} className="h-28 w-full sm:h-32" preserveAspectRatio="none">
        {[24, 52, 80, 108, 136].map((y) => (
          <line key={y} x1="0" y1={y} x2={W} y2={y} stroke="currentColor" strokeOpacity="0.05" strokeWidth="1" className="text-foreground" />
        ))}
        <path d={path} fill="none" stroke="hsl(142 71% 45%)" strokeOpacity="0.55" strokeWidth="1.4" strokeLinecap="round" />
        {candles.map((cd, i) => (
          <g key={i} style={reduced ? undefined : { transition: "all 1.5s cubic-bezier(0.22,1,0.36,1)" }}>
            <line x1={cd.x + W / N / 2} y1={cd.wick[0]} x2={cd.x + W / N / 2} y2={cd.wick[1]}
              stroke={cd.up ? "hsl(142 71% 45%)" : "hsl(348 83% 55%)"} strokeWidth="1.6" opacity="0.85" />
            <rect x={cd.x + 3} y={Math.min(cd.o, cd.c)} width={W / N - 6} height={Math.max(3, Math.abs(cd.o - cd.c))}
              rx="2.5"
              fill={cd.up ? "hsl(142 71% 45% / 0.30)" : "hsl(348 83% 55% / 0.30)"}
              stroke={cd.up ? "hsl(142 71% 45%)" : "hsl(348 83% 55%)"} strokeWidth="1.3" />
          </g>
        ))}
        {/* newest candle pulse */}
        <circle cx={candles[N - 1].x + W / N / 2} cy={candles[N - 1].c} r="3" fill={candles[N - 1].up ? "hsl(142 71% 45%)" : "hsl(348 83% 55%)"}>
          {!reduced && <animate attributeName="r" values="3;4.6;3" dur="1.7s" repeatCount="indefinite" />}
        </circle>
      </svg>
      <div className="pointer-events-none absolute left-3 top-2.5 flex items-center gap-1.5">
        <span className={`h-1.5 w-1.5 rounded-full bg-emerald-400 ${reduced ? "" : "animate-pulse"}`} />
        <span className="text-[9px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">XAUUSD · live</span>
      </div>
    </div>
  );
}
