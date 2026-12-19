/**
 * P190 R5b (owner) — the entry screen's RIGHT column: the old floating 3D
 * candle stack felt cramped and awkward ("tepasi va pasti bo'sh, xunuk"),
 * so it is replaced by a full-height LIVE TERMINAL composition that owns
 * the whole column:
 *   · instrument tabs (XAUUSD / BTCUSD / EURUSD) + a LIVE badge;
 *   · a LARGE animated candle chart (the full width, tall — the candles
 *     form and drift continuously, the newest candle pulses);
 *   · floating instrument chips (like the old hero) that glide slowly;
 *   · a bottom order ticket — BUY / SL / TP / SELL — wired visually only;
 *   · a soft radial stage + parallax tilt (pointer devices only).
 * `reduced` freezes every motion; the composition stays fully drawn.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { TrendingUp, TrendingDown } from "lucide-react";

type Candle = { o: number; c: number; wick: [number, number]; up: boolean };

const N = 16;
const STEP_MS = 1600;

function nextCandle(prev: Candle): Candle {
  const o = prev.c;
  const c = Math.max(18, Math.min(158, o - (Math.random() - 0.46) * 18));
  const hi = Math.max(o, c) + Math.random() * 8 + 2;
  const lo = Math.min(o, c) - Math.random() * 8 - 2;
  return { o, c, wick: [Math.max(6, lo), Math.min(170, hi)], up: c >= o };
}

function seedCandles(): Candle[] {
  const out: Candle[] = [];
  let cur: Candle = { o: 128, c: 112, wick: [104, 136], up: false };
  for (let i = 0; i < N; i++) {
    cur = nextCandle(cur);
    out.push(cur);
  }
  return out;
}

const TABS = ["XAUUSD", "BTCUSD", "EURUSD"] as const;
const CHIPS = [
  { name: "XAUUSD", up: true, top: "18%", dur: 9 },
  { name: "BTCUSD", up: true, top: "38%", dur: 11 },
  { name: "EURUSD", up: false, top: "62%", dur: 10 },
];

export function HeroTerminal({ reduced = false }: { reduced?: boolean }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("XAUUSD");
  const seed = useMemo(seedCandles, []);
  const [candles, setCandles] = useState<Candle[]>(seed);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });

  useEffect(() => {
    if (reduced) return;
    const id = window.setInterval(() => {
      setCandles((cur) => [...cur.slice(1), nextCandle(cur[cur.length - 1])]);
    }, STEP_MS);
    return () => window.clearInterval(id);
  }, [reduced]);

  const onMove = (e: React.MouseEvent) => {
    if (reduced) return;
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect) return;
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ x: -py * 4, y: px * 5 });
  };

  const W = 640;
  const H = 380;
  const dx = W / N;
  const last = candles[N - 1];
  const up = last.up;

  return (
    <div
      ref={wrapRef}
      onMouseMove={onMove}
      onMouseLeave={() => setTilt({ x: 0, y: 0 })}
      className="relative mx-auto w-full max-w-[640px]"
      style={{ perspective: "1500px" }}
    >
      <motion.div
        style={{
          transformStyle: "preserve-3d",
          transform: reduced ? undefined : `rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,
          transition: reduced ? "none" : "transform 0.25s cubic-bezier(0.22,1,0.36,1)",
        }}
        className="relative"
      >
        {/* the terminal window — the column's full height */}
        <div className="relative flex flex-col overflow-hidden rounded-2xl border border-border/50 bg-[#05070b]/90 shadow-[0_40px_90px_-40px_rgba(0,0,0,0.95),inset_0_1px_0_rgba(255,255,255,0.05)]">
          {/* header — instrument tabs + live badge */}
          <div className="flex items-center gap-1.5 border-b border-border/40 px-3 py-2.5">
            {TABS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={cn(
                  "rounded-md px-2.5 py-1 text-[10px] font-bold tracking-[0.14em] transition-colors",
                  tab === t ? "bg-primary/15 text-primary" : "text-muted-foreground/70 hover:text-foreground",
                )}
              >
                {t}
              </button>
            ))}
            <span className="ms-auto inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-emerald-300">
              <span className={`h-1.5 w-1.5 rounded-full bg-emerald-400 ${reduced ? "" : "animate-pulse"}`} />
              Live
            </span>
          </div>

          {/* the BIG candle stage — tall, breathing, full width */}
          <div className="relative flex-1 px-3 py-4">
            <svg viewBox={`0 0 ${W} ${H}`} className="h-[38dvh] min-h-[240px] w-full sm:h-[46dvh] lg:h-[52dvh] lg:min-h-[360px]" preserveAspectRatio="none" aria-hidden>
              {[30, 90, 150, 210, 270, 330].map((y) => (
                <line key={y} x1="0" y1={y} x2={W} y2={y} stroke="currentColor" strokeOpacity="0.05" strokeWidth="1" className="text-foreground" />
              ))}
              {/* soft ascending trend band behind the candles */}
              <polygon points={`0,${H} 0,300 ${W},140 ${W},${H}`} fill="url(#ht-trend)" opacity="0.5" />
              <defs>
                <linearGradient id="ht-trend" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="hsl(142 71% 45%)" stopOpacity="0.10" />
                  <stop offset="1" stopColor="hsl(142 71% 45%)" stopOpacity="0" />
                </linearGradient>
              </defs>
              {candles.map((cd, i) => (
                <g key={i} style={reduced ? undefined : { transition: "all 1.45s cubic-bezier(0.22,1,0.36,1)" }}>
                  <line x1={i * dx + dx / 2} y1={cd.wick[0]} x2={i * dx + dx / 2} y2={cd.wick[1]}
                    stroke={cd.up ? "hsl(142 71% 45%)" : "hsl(348 83% 55%)"} strokeWidth="2" opacity="0.9" />
                  <rect x={i * dx + dx * 0.18} y={Math.min(cd.o, cd.c)} width={dx * 0.64} height={Math.max(4, Math.abs(cd.o - cd.c))}
                    rx="3"
                    fill={cd.up ? "hsl(142 71% 45% / 0.32)" : "hsl(348 83% 55% / 0.32)"}
                    stroke={cd.up ? "hsl(142 71% 45%)" : "hsl(348 83% 55%)"} strokeWidth="1.5" />
                </g>
              ))}
              <circle cx={(N - 1) * dx + dx / 2} cy={last.c} r="4" fill={up ? "hsl(142 71% 45%)" : "hsl(348 83% 55%)"}>
                {!reduced && <animate attributeName="r" values="4;6.5;4" dur="1.6s" repeatCount="indefinite" />}
              </circle>
            </svg>

            {/* floating instrument chips (kept from the old hero, gliding) */}
            {CHIPS.map((chip, i) => (
              <motion.div
                key={chip.name}
                animate={reduced ? undefined : { y: [0, i % 2 ? 10 : -10, 0] }}
                transition={{ duration: chip.dur, repeat: Infinity, ease: "easeInOut", delay: i * 0.8 }}
                className={cn(
                  "pointer-events-none absolute hidden items-center gap-2 rounded-xl border border-border/50 bg-background/80 px-3 py-1.5 backdrop-blur-md sm:flex",
                  i === 0 && "left-5",
                  i === 1 && "right-5",
                  i === 2 && "bottom-6 right-8",
                )}
                style={{ top: chip.top }}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${chip.up ? "bg-emerald-400" : "bg-rose-400"}`} />
                <span className="text-[11px] font-bold tracking-wider text-foreground/90">{chip.name}</span>
                {chip.up ? <TrendingUp className="h-3.5 w-3.5 text-emerald-400" /> : <TrendingDown className="h-3.5 w-3.5 text-rose-400" />}
              </motion.div>
            ))}
          </div>

          {/* bottom order ticket — the composition lands on a solid base */}
          <div className="border-t border-border/40 px-4 py-3">
            <div className="mx-auto grid max-w-sm grid-cols-[1fr_auto_1fr] items-center gap-2">
              <button type="button" className="rounded-lg border border-emerald-500/50 bg-emerald-500/15 py-2 text-[11px] font-black uppercase tracking-[0.2em] text-emerald-300 transition-colors hover:bg-emerald-500/25">
                Buy
              </button>
              <span className="rounded-md border border-border/50 px-2.5 py-1.5 text-[10px] font-bold tracking-[0.14em] text-muted-foreground">
                SL / TP
              </span>
              <button type="button" className="rounded-lg border border-rose-500/50 bg-rose-500/15 py-2 text-[11px] font-black uppercase tracking-[0.2em] text-rose-300 transition-colors hover:bg-rose-500/25">
                Sell
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}
