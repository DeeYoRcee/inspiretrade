"""P184 — premium landing upgrade: header, dimensional market scene, honest chips, focus, mobile."""
p = 'client/src/pages/AuthPage.tsx'
s = open(p, encoding='utf-8').read()

# ── 1) SYMBOLS: static FAKE prices/deltas are gone — decorative chips only ──
old = '''const SYMBOLS = [
  { name: "XAUUSD", price: "4,391.20", delta: "+0.84%", up: true, top: "12%", left: "8%", dur: 7 },
  { name: "EURUSD", price: "1.0842", delta: "-0.12%", up: false, top: "30%", left: "58%", dur: 8.5 },
  { name: "BTCUSD", price: "96,410", delta: "+2.31%", up: true, top: "70%", left: "55%", dur: 9.5 },
];'''
new = '''// P184 (owner) — the landing shows NO invented prices: the floating chips are
// decorative instrument badges (name + abstract sparkline glyph). Live data
// stays inside the authenticated terminal; fake numbers never appear here.
const SYMBOLS = [
  { name: "XAUUSD", up: true, top: "12%", left: "8%", dur: 7 },
  { name: "EURUSD", up: false, top: "30%", left: "58%", dur: 8.5 },
  { name: "BTCUSD", up: true, top: "70%", left: "55%", dur: 9.5 },
];'''
assert s.count(old) == 1
s = s.replace(old, new)

# ── 2) the chip render drops the fake price/delta ──
old = '''            <span className="text-[11px] font-semibold tracking-wide text-foreground">{s.name}</span>
            <span className="font-number text-[11px] text-muted-foreground">{s.price}</span>
            <span className={`text-[11px] font-medium ${s.up ? "text-success" : "text-destructive"}`}>{s.delta}</span>'''
new = '''            <span className="text-[11px] font-semibold tracking-wide text-foreground">{s.name}</span>
            <svg viewBox="0 0 34 12" className="h-3 w-8" aria-hidden>
              <path d={s.up ? "M0,9 L6,6 L12,8 L18,4 L24,6 L30,2" : "M0,3 L6,6 L12,4 L18,8 L24,6 L30,10"} fill="none" stroke={s.up ? "#22c55e" : "#ef4444"} strokeWidth="1.4" strokeLinecap="round" opacity="0.9" />
            </svg>'''
assert s.count(old) == 1
s = s.replace(old, new)

# ── 3) MarketScene3D — the dimensional hero scene (replaces CandleScene) ──
old = '''/** Floating candlestick cluster — lightweight SVG + transform animations. */
function CandleScene({ reduced }: { reduced: boolean }) {
  const candles = [
    { x: 10, o: 46, c: 30, wick: [22, 54], up: true },
    { x: 34, o: 34, c: 42, wick: [28, 50], up: false },
    { x: 58, o: 40, c: 22, wick: [16, 48], up: true },
    { x: 82, o: 26, c: 38, wick: [20, 46], up: false },
    { x: 106, o: 36, c: 16, wick: [10, 42], up: true },
    { x: 130, o: 20, c: 32, wick: [14, 40], up: false },
  ];'''
new = '''/**
 * P184 (owner) — PREMIUM DIMENSIONAL MARKET SCENE: a floating glass chart
 * panel in perspective over a dark reflective surface — dimensional gradient
 * candles with wicks and a mirrored reflection, a fine plot grid, a slowly
 * crawling price line and a depth panel behind. Pure SVG + two GPU-cheap CSS
 * animations (float + dash crawl), fully static under prefers-reduced-motion.
 * Abstract shapes only — NO numbers, no fake data.
 */
function MarketScene3D({ reduced }: { reduced: boolean }) {
  const candles = [
    { x: 36, o: 168, c: 128, up: true },
    { x: 84, o: 138, c: 172, up: false },
    { x: 132, o: 152, c: 106, up: true },
    { x: 180, o: 112, c: 148, up: false },
    { x: 228, o: 140, c: 92, up: true },
    { x: 276, o: 98, c: 128, up: false },
    { x: 324, o: 118, c: 70, up: true },
    { x: 372, o: 78, c: 104, up: false },
    { x: 420, o: 96, c: 48, up: true },
  ];
  const body = (c: (typeof candles)[number]) => {
    const top = Math.min(c.o, c.c);
    const h = Math.abs(c.o - c.c);
    return { top, h };
  };
  return (
    <div className="relative mx-auto w-full max-w-xl" style={{ perspective: "1200px" }}>
      {/* depth panel behind — the 3D layered feel */}
      <div
        aria-hidden
        className="absolute inset-0 rounded-2xl border border-border/30 bg-card/20"
        style={{ transform: "translate3d(26px, 20px, -140px) rotateX(7deg)" }}
      />
      {/* the floating glass chart panel */}
      <div className={`relative overflow-hidden rounded-2xl border border-border/50 bg-card/30 shadow-[0_28px_90px_-30px_rgba(0,0,0,0.9)] backdrop-blur-md ${reduced ? "" : "it-hero-float"}`}>
        {/* glass header strip */}
        <div className="flex items-center justify-between border-b border-border/40 bg-white/[0.03] px-4 py-2.5">
          <span className="h-1.5 w-20 rounded-full bg-border/70" />
          <span className="flex gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-border/70" />
            <span className="h-1.5 w-1.5 rounded-full bg-border/50" />
            <span className="h-1.5 w-1.5 rounded-full bg-primary/60" />
          </span>
        </div>
        <svg viewBox="0 0 460 240" className="block h-auto w-full" aria-hidden>
          <defs>
            <linearGradient id="it-up" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#4ade80" />
              <stop offset="1" stopColor="#16a34a" stopOpacity="0.55" />
            </linearGradient>
            <linearGradient id="it-dn" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#f87171" />
              <stop offset="1" stopColor="#dc2626" stopOpacity="0.5" />
            </linearGradient>
            <linearGradient id="it-line" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#22c55e" stopOpacity="0.15" />
              <stop offset="1" stopColor="#22c55e" stopOpacity="0.95" />
            </linearGradient>
            <linearGradient id="it-refl" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#94a3b8" stopOpacity="0.22" />
              <stop offset="1" stopColor="#94a3b8" stopOpacity="0" />
            </linearGradient>
            <filter id="it-cglow" x="-40%" y="-40%" width="180%" height="180%">
              <feDropShadow dx="0" dy="0" stdDeviation="4" floodColor="#22c55e" floodOpacity="0.28" />
            </filter>
          </defs>
          {/* fine plot grid */}
          <g stroke="rgba(148,163,184,0.09)" strokeWidth="0.6">
            {[36, 72, 108, 144, 180, 216].map((y) => <line key={y} x1="0" y1={y} x2="460" y2={y} />)}
            {[46, 92, 138, 184, 230, 276, 322, 368, 414].map((x) => <line key={x} x1={x} y1="12" x2={x} y2="180" />)}
          </g>
          {/* candles: mirrored reflection first, then the dimensional bodies */}
          {[false, true].map((front) => (
            <g key={String(front)} transform={front ? undefined : "translate(0,372) scale(1,-0.86)"} opacity={front ? 1 : 0.8} style={front ? undefined : { opacity: 0.16 }}>
              {candles.map((c) => {
                const b = body(c);
                return (
                  <g key={c.x} filter={front ? "url(#it-cglow)" : undefined}>
                    <line x1={c.x + 8} y1={b.top - 16} x2={c.x + 8} y2={b.top + b.h + 16} stroke={c.up ? "#4ade80" : "#f87171"} strokeWidth="1.4" opacity={front ? 0.9 : 0.7} />
                    <rect x={c.x} y={b.top} width="16" height={Math.max(10, b.h)} rx="2" fill={c.up ? "url(#it-up)" : "url(#it-dn)"} stroke={c.up ? "rgba(190,242,100,0.7)" : "rgba(254,202,202,0.6)"} strokeWidth="0.8" />
                    <rect x={c.x} y={b.top} width="16" height="3" rx="1.5" fill="rgba(255,255,255,0.35)" />
                  </g>
                );
              })}
            </g>
          ))}
          {/* the price line — slow dash crawl (static when reduced) */}
          <path
            d="M8,188 L54,176 L100,182 L146,150 L192,160 L238,128 L284,140 L330,104 L376,116 L422,74 L456,84"
            fill="none" stroke="url(#it-line)" strokeWidth="2" strokeLinecap="round"
            strokeDasharray={reduced ? "none" : "10 7"}
            className={reduced ? "" : "it-hero-line"}
          />
        </svg>
        {/* reflective floor sheen */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-white/[0.05] via-transparent to-transparent" />
      </div>
    </div>
  );
}

/** Floating candlestick cluster — legacy mini variant kept for the FAQ art.
 *  (The hero now carries MarketScene3D.) */
function CandleSceneLegacy({ reduced }: { reduced: boolean }) {
  const candles = [
    { x: 10, o: 46, c: 30, wick: [22, 54], up: true },
    { x: 34, o: 34, c: 42, wick: [28, 50], up: false },
    { x: 58, o: 40, c: 22, wick: [16, 48], up: true },
    { x: 82, o: 26, c: 38, wick: [20, 46], up: false },
    { x: 106, o: 36, c: 16, wick: [10, 42], up: true },
    { x: 130, o: 20, c: 32, wick: [14, 40], up: false },
  ];'''
assert s.count(old) == 1
s = s.replace(old, new)

open(p, 'w', encoding='utf-8').write(s)
print("scene ok")
