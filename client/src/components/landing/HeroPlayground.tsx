/**
 * P186 R3 (owner) — the landing hero's PREMIUM 3D TRADING ENVIRONMENT.
 *
 * The old "playground" (a small stack of three mini cards) left the right
 * half of the hero practically empty. This rebuild fills it with one large
 * immersive scene that occupies ~50% of the hero width:
 *   · a large perspective candlestick chart — dimensional green/red candles
 *     (front face + side face + wick), a sophisticated trend line with an
 *     area glow, a fine financial grid and a forming right-edge candle;
 *   · floating glass market panels (XAUUSD · BTCUSD · EURUSD) and a glass
 *     trade window, layered in depth over a reflective grid floor;
 *   · pointer-driven 3D tilt (desktop), restrained idle float, a slowly
 *     crawling trend line — everything static under prefers-reduced-motion.
 *
 * NO numbers anywhere: the landing is anonymous and the quotes proxy is
 * auth-gated, so panels carry instrument names + abstract trend glyphs only
 * (the standing P184 owner rule — invented prices never appear on the
 * landing, and decorative shapes are never presented as live data).
 */
import { useRef, useState } from "react";
import { motion } from "framer-motion";
import { TrendingUp, TrendingDown } from "lucide-react";

/* ── the chart geometry: hand-tuned decorative candles (no data) ── */
type Candle = { x: number; o: number; c: number; wick: [number, number]; up: boolean };
const CANDLES: Candle[] = [
  { x: 26, o: 196, c: 158, wick: [146, 208], up: true },
  { x: 58, o: 158, c: 186, wick: [150, 198], up: false },
  { x: 90, o: 186, c: 142, wick: [132, 194], up: true },
  { x: 122, o: 142, c: 168, wick: [134, 178], up: false },
  { x: 154, o: 168, c: 118, wick: [108, 176], up: true },
  { x: 186, o: 118, c: 140, wick: [110, 152], up: false },
  { x: 218, o: 140, c: 96, wick: [86, 148], up: true },
  { x: 250, o: 96, c: 124, wick: [88, 134], up: false },
  { x: 282, o: 124, c: 78, wick: [68, 132], up: true },
  { x: 314, o: 78, c: 104, wick: [70, 116], up: false },
  { x: 346, o: 104, c: 62, wick: [52, 112], up: true },
  { x: 378, o: 62, c: 84, wick: [54, 96], up: false },
  { x: 410, o: 84, c: 46, wick: [38, 92], up: true },
  { x: 442, o: 46, c: 66, wick: [40, 78], up: false },
  { x: 474, o: 66, c: 34, wick: [26, 74], up: true },
];

const closes = CANDLES.map((cd) => ({ x: cd.x + 12, y: Math.min(cd.o, cd.c) + 5 }));
const trendPath = closes.map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${p.y}`).join(" ");

function MarketCandle({ cd, forming, reduced }: { cd: Candle; forming?: boolean; reduced: boolean }) {
  const top = Math.min(cd.o, cd.c);
  const h = Math.max(6, Math.abs(cd.o - cd.c));
  const fill = cd.up ? "url(#hp-g-up)" : "url(#hp-g-dn)";
  const stroke = cd.up ? "#3ddc84" : "#ff5c7a";
  const side = cd.up ? "#1d9d55" : "#b8304e";
  return (
    <g>
      <line x1={cd.x + 12} y1={cd.wick[0]} x2={cd.x + 12} y2={cd.wick[1]} stroke={stroke} strokeWidth="1.6" opacity="0.9" />
      {/* the side face gives the dimensional read */}
      <rect x={cd.x + 20} y={top + 2} width="4.5" height={h} rx="1" fill={side} opacity="0.85" />
      {/* the front face */}
      <motion.rect
        x={cd.x + 2} width="18" rx="2"
        fill={fill} stroke={stroke} strokeWidth="1"
        animate={forming && !reduced ? { y: [top, top - 7, top], height: [h, h + 7, h] } : undefined}
        transition={{ duration: 3.4, repeat: Infinity, ease: "easeInOut" }}
        y={top}
        height={h}
      />
      {/* top edge highlight */}
      <rect x={cd.x + 2} y={top - 1} width="18" height="1.6" rx="0.8" fill={stroke} opacity="0.85" />
    </g>
  );
}

function FloatPanel({ name, up, className, dur, delay, reduced }: {
  name: string; up: boolean; className: string; dur: number; delay: number; reduced: boolean;
}) {
  return (
    <motion.div
      className={`pointer-events-none absolute z-20 ${className}`}
      animate={reduced ? undefined : { y: [0, -9, 0] }}
      transition={{ duration: dur, repeat: Infinity, ease: "easeInOut", delay }}
    >
      <div className="flex items-center gap-2.5 rounded-xl border border-white/15 bg-black/45 px-3 py-2 shadow-[0_18px_44px_-18px_rgba(0,0,0,0.85)] backdrop-blur-md">
        <span className="relative flex h-1.5 w-1.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400/70" />
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
        </span>
        <span className="text-[12px] font-bold tracking-wide text-foreground/90">{name}</span>
        <svg viewBox="0 0 40 14" className="h-3 w-10" aria-hidden>
          <path
            d={up ? "M1,11 L8,7 L15,9 L22,4 L29,6 L37,2" : "M1,3 L8,7 L15,5 L22,10 L29,8 L37,12"}
            fill="none" stroke={up ? "#3ddc84" : "#ff5c7a"} strokeWidth="1.6" strokeLinecap="round" opacity="0.95"
          />
        </svg>
        {up
          ? <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
          : <TrendingDown className="h-3.5 w-3.5 text-rose-400" />}
      </div>
    </motion.div>
  );
}

export function HeroPlayground({ reduced }: { reduced: boolean }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });

  const onMove = (e: React.MouseEvent) => {
    if (reduced) return;
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect) return;
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ x: -py * 6, y: px * 8 });
  };

  return (
    <div
      ref={wrapRef}
      onMouseMove={onMove}
      onMouseLeave={() => setTilt({ x: 0, y: 0 })}
      className="relative mx-auto w-full max-w-[640px] lg:max-w-none lg:mr-4"
      style={{ perspective: "1400px" }}
    >
      <div
        className="relative h-[400px] sm:h-[480px] xl:h-[540px]"
        style={{
          transformStyle: "preserve-3d",
          transform: reduced ? undefined : `rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,
          transition: reduced ? "none" : "transform 0.25s cubic-bezier(0.22,1,0.36,1)",
        }}
      >
        {/* ── reflective grid floor (the financial grid detail) ── */}
        <div
          aria-hidden
          className="absolute -bottom-2 inset-x-0 h-44 opacity-50"
          style={{
            transform: "rotateX(64deg) translateZ(-60px)",
            transformStyle: "preserve-3d",
            backgroundImage:
              "linear-gradient(rgba(120,180,255,0.14) 1px, transparent 1px), linear-gradient(90deg, rgba(120,180,255,0.14) 1px, transparent 1px)",
            backgroundSize: "46px 30px",
            maskImage: "linear-gradient(to top, black 15%, transparent 85%)",
            WebkitMaskImage: "linear-gradient(to top, black 15%, transparent 85%)",
          }}
        />
        {/* glow pools on the floor */}
        <div aria-hidden className="absolute -bottom-6 left-1/4 h-24 w-64 rounded-full bg-emerald-500/10 blur-3xl" />
        <div aria-hidden className="absolute -bottom-4 right-8 h-24 w-56 rounded-full bg-sky-500/10 blur-3xl" />

        {/* ── depth panels behind the main chart ── */}
        <div
          aria-hidden
          className={`absolute left-6 top-10 h-64 w-[82%] rounded-2xl border border-white/10 bg-white/[0.03] ${reduced ? "" : "it-hero-float"}`}
          style={{ transform: "translate3d(34px, 26px, -150px) rotateX(6deg)" }}
        />
        <div
          aria-hidden
          className="absolute left-10 top-16 h-56 w-[72%] rounded-2xl border border-white/[0.07] bg-white/[0.02]"
          style={{ transform: "translate3d(64px, 52px, -260px) rotateX(9deg)" }}
        />

        {/* ── the large glass chart panel ── */}
        <div
          className={`absolute inset-x-0 top-2 overflow-hidden rounded-2xl border border-white/15 bg-[#0a0f1c]/70 shadow-[0_44px_110px_-36px_rgba(0,0,0,0.95)] backdrop-blur-md ${reduced ? "" : "it-hero-float"}`}
          style={{ transform: "translateZ(30px)" }}
        >
          {/* glass header — instrument tabs, decorative only */}
          <div className="flex items-center justify-between border-b border-white/10 bg-white/[0.04] px-4 py-2.5">
            <div className="flex items-center gap-1.5">
              {["XAUUSD", "BTCUSD", "EURUSD"].map((s, i) => (
                <span
                  key={s}
                  className={`rounded-md px-2 py-1 text-[10px] font-bold tracking-wide ${
                    i === 0 ? "bg-sky-500/25 text-sky-200" : "text-white/45"
                  }`}
                >
                  {s}
                </span>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400/70" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
              </span>
              <span className="text-[10px] font-semibold tracking-[0.18em] text-white/50">LIVE</span>
            </div>
          </div>
          {/* the chart */}
          <svg viewBox="0 0 560 240" className="block h-auto w-full" aria-hidden>
            <defs>
              <linearGradient id="hp-g-up" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#3ddc84" stopOpacity="0.85" />
                <stop offset="100%" stopColor="#3ddc84" stopOpacity="0.28" />
              </linearGradient>
              <linearGradient id="hp-g-dn" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#ff5c7a" stopOpacity="0.8" />
                <stop offset="100%" stopColor="#ff5c7a" stopOpacity="0.25" />
              </linearGradient>
              <linearGradient id="hp-trend" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#3ddc84" stopOpacity="0.05" />
                <stop offset="100%" stopColor="#7cc6ff" stopOpacity="0.95" />
              </linearGradient>
              <linearGradient id="hp-area" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#3ddc84" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#3ddc84" stopOpacity="0" />
              </linearGradient>
            </defs>
            {/* fine price grid */}
            {[38, 74, 110, 146, 182, 218].map((gy) => (
              <line key={gy} x1="0" y1={gy} x2="560" y2={gy} stroke="rgba(148,180,255,0.09)" strokeWidth="1" strokeDasharray="3 6" />
            ))}
            {[...Array(9)].map((_, i) => (
              <line key={`v${i}`} x1={(i + 1) * 56} y1="10" x2={(i + 1) * 56} y2="228" stroke="rgba(148,180,255,0.05)" strokeWidth="1" />
            ))}
            {/* area glow under the trend */}
            <path d={`${trendPath} L486,240 L14,240 Z`} fill="url(#hp-area)" opacity="0.8" />
            {/* candles — the last one is the slowly forming edge candle */}
            {CANDLES.map((cd, i) => (
              <MarketCandle key={i} cd={cd} forming={i === CANDLES.length - 1} reduced={reduced} />
            ))}
            {/* the sophisticated trend line */}
            <path
              d={trendPath} fill="none" stroke="url(#hp-trend)" strokeWidth="2.2"
              strokeLinecap="round" strokeLinejoin="round"
              strokeDasharray="240" className={reduced ? "opacity-80" : "it-hero-line"}
            />
          </svg>
          {/* mirrored reflection strip */}
          <div aria-hidden className="h-10 w-full bg-gradient-to-b from-white/[0.06] to-transparent" />
        </div>

        {/* ── floating glass market panels + trade window ── */}
        <FloatPanel name="XAUUSD" up className="left-2 top-[30%] hidden sm:block" dur={7.5} delay={0.2} reduced={reduced} />
        <FloatPanel name="BTCUSD" up={false} className="right-0 top-[13%]" dur={8.5} delay={0.9} reduced={reduced} />
        <FloatPanel name="EURUSD" up className="right-6 bottom-[16%] hidden sm:block" dur={9.5} delay={1.6} reduced={reduced} />
        {/* glass trade window — buy/sell zones, decorative */}
        <div className="pointer-events-none absolute bottom-0 left-1/2 z-20 w-[78%] max-w-[300px] -translate-x-1/2">
          <motion.div
            animate={reduced ? undefined : { y: [0, -7, 0] }}
            transition={{ duration: 8, repeat: Infinity, ease: "easeInOut", delay: 0.5 }}
          >
            <div className="rounded-xl border border-white/15 bg-black/50 px-3 py-2.5 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.9)] backdrop-blur-md">
            <div className="flex items-center justify-between gap-3">
              <span className="h-6 flex-1 rounded-md bg-gradient-to-r from-emerald-500/25 to-emerald-500/10 text-center text-[10px] font-bold tracking-wider text-emerald-300 leading-6">BUY</span>
              <span className="h-6 flex-1 rounded-md border border-white/10 bg-white/[0.04] text-center text-[10px] font-bold tracking-wider text-white/60 leading-6">SL / TP</span>
              <span className="h-6 flex-1 rounded-md bg-gradient-to-r from-rose-500/10 to-rose-500/25 text-center text-[10px] font-bold tracking-wider text-rose-300 leading-6">SELL</span>
            </div>
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
