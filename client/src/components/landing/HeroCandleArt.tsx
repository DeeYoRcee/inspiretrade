/**
 * P197 (owner) — HeroCandleArt: a DECORATIVE animated candlestick
 * illustration for the landing hero's right half. NOT a live chart:
 * no market data, no APIs, no axes/grid/labels/badges — just premium
 * blue/teal candles with a smooth trend line drawn over the page's own
 * background (the SVG is genuinely transparent).
 *
 * The candle series is hand-crafted (deterministic literals — no random
 * generation) composing a rise → pullback → strong rally narrative.
 * Animations are lightweight CSS: staggered candle reveal, gentle vertical
 * drift, soft glow pulses, and a one-shot trend-line draw. Everything
 * respects prefers-reduced-motion.
 */

/** [open, close, high, low] in a normalized 0..1 price band, hand-composed */
const CANDLES: [number, number, number, number][] = [
  [0.30, 0.34, 0.36, 0.28],
  [0.34, 0.33, 0.37, 0.31],
  [0.33, 0.39, 0.41, 0.32],
  [0.39, 0.44, 0.46, 0.38],
  [0.44, 0.42, 0.47, 0.40],
  [0.42, 0.48, 0.50, 0.41],
  [0.48, 0.52, 0.54, 0.47],
  [0.52, 0.50, 0.55, 0.48],
  // pullback
  [0.50, 0.45, 0.51, 0.43],
  [0.45, 0.42, 0.46, 0.40],
  [0.42, 0.44, 0.45, 0.41],
  [0.44, 0.42, 0.46, 0.40],
  // consolidation → strong rally
  [0.42, 0.47, 0.48, 0.41],
  [0.47, 0.52, 0.53, 0.46],
  [0.52, 0.57, 0.59, 0.51],
  [0.57, 0.55, 0.60, 0.54],
  [0.55, 0.62, 0.64, 0.54],
  [0.62, 0.67, 0.69, 0.61],
  [0.67, 0.65, 0.70, 0.63],
  [0.65, 0.72, 0.74, 0.64],
  [0.72, 0.76, 0.78, 0.71],
  [0.76, 0.74, 0.79, 0.72],
  [0.74, 0.80, 0.82, 0.73],
  [0.80, 0.78, 0.82, 0.76],
];

const N = CANDLES.length;
const STEP = 30;
const BODY_W = 18;
const X0 = 44;
const Y = (p: number) => 846 - p * 780; // viewBox 0..900 with breathing room

export function HeroCandleArt({ className }: { className?: string }) {
  // smooth trend line through the closes (quadratic mid-point smoothing)
  const pts = CANDLES.map(([o, c], i) => [X0 + i * STEP + BODY_W / 2, Y(c)] as const);
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const mx = (x0 + x1) / 2;
    d += ` Q ${x0} ${y0} ${mx} ${(y0 + y1) / 2}`;
  }
  d += ` T ${pts[N - 1][0]} ${pts[N - 1][1]}`;

  return (
    <svg
      className={className}
      viewBox="0 0 760 900"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden
      focusable="false"
    >
      <style>{`
        .hc-up    { fill: url(#hcGradUp); }
        .hc-down  { fill: url(#hcGradDown); }
        .hc-wick-up   { stroke: #38e1f0; }
        .hc-wick-down { stroke: #3b82f6; }
        .hc-candle-g  { transform-box: fill-box; transform-origin: center bottom; }
        .hc-reveal    { animation: hcReveal .55s cubic-bezier(.22,.9,.32,1) both; }
        .hc-drift     { animation: hcDrift 7s ease-in-out infinite alternate; }
        .hc-glow      { animation: hcGlow 5.5s ease-in-out infinite; }
        .hc-line      { stroke-dasharray: 1; stroke-dashoffset: 1; animation: hcDraw 2.4s .9s cubic-bezier(.4,0,.2,1) forwards; }
        .hc-tip       { opacity: 0; animation: hcTip 1.2s 3.1s ease-out forwards, hcTipPulse 4s 4.4s ease-in-out infinite; }
        @keyframes hcReveal  { from { transform: scaleY(0); opacity: 0; } to { transform: scaleY(1); opacity: 1; } }
        @keyframes hcDrift   { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-7px); } }
        @keyframes hcGlow    { 0%,100% { opacity: .18; } 50% { opacity: .5; } }
        @keyframes hcDraw    { to { stroke-dashoffset: 0; } }
        @keyframes hcTip     { to { opacity: 1; } }
        @keyframes hcTipPulse{ 0%,100% { r: 5; opacity: .9; } 50% { r: 7; opacity: .5; } }
        @media (prefers-reduced-motion: reduce) {
          .hc-reveal, .hc-drift, .hc-glow, .hc-line, .hc-tip { animation: none; }
          .hc-line { stroke-dashoffset: 0; }
          .hc-tip  { opacity: .9; }
        }
      `}</style>
      <defs>
        <linearGradient id="hcGradUp" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#4ff0e2" />
          <stop offset="100%" stopColor="#0e9fd4" />
        </linearGradient>
        <linearGradient id="hcGradDown" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2f6fd8" />
          <stop offset="100%" stopColor="#123a8f" />
        </linearGradient>
        <linearGradient id="hcLineGrad" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#7dd3fc" stopOpacity="0.95" />
        </linearGradient>
        <filter id="hcBlur" x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="14" />
        </filter>
      </defs>

      {/* soft ambient glow behind the composition (transparent elsewhere) */}
      <ellipse cx="380" cy="520" rx="330" ry="300" fill="url(#hcLineGrad)" opacity="0.07" />

      {CANDLES.map(([o, c, h, l], i) => {
        const up = c >= o;
        const top = Y(Math.max(o, c));
        const bottom = Y(Math.min(o, c));
        const hVal = h ?? Math.max(o, c);
        const lVal = l ?? Math.min(o, c);
        const x = X0 + i * STEP;
        const cx = x + BODY_W / 2;
        const delay = `${(i * 0.07).toFixed(2)}s`;
        const driftDelay = `${(i * 0.45).toFixed(2)}s`;
        const glowDelay = `${(i * 0.3).toFixed(2)}s`;
        return (
          <g
            key={i}
            className="hc-candle-g hc-reveal"
            style={{ animationDelay: delay }}
          >
            {/* gentle per-candle vertical breathing */}
            <g className="hc-drift" style={{ animationDelay: driftDelay }}>
              {/* soft glow plate behind the body */}
              <rect
                x={x - 8}
                y={top - 10}
                width={BODY_W + 16}
                height={Math.max(14, bottom - top + 20)}
                rx={14}
                fill={up ? "#22d3ee" : "#2563eb"}
                opacity="0.22"
                filter="url(#hcBlur)"
                className="hc-glow"
                style={{ animationDelay: glowDelay }}
              />
              {/* wicks */}
              <line x1={cx} y1={Y(hVal)} x2={cx} y2={top} strokeWidth="2.5" strokeLinecap="round" className={up ? "hc-wick-up" : "hc-wick-down"} opacity="0.85" />
              <line x1={cx} y1={bottom} x2={cx} y2={Y(lVal)} strokeWidth="2.5" strokeLinecap="round" className={up ? "hc-wick-up" : "hc-wick-down"} opacity="0.85" />
              {/* body */}
              <rect
                x={x}
                y={top}
                width={BODY_W}
                height={Math.max(6, bottom - top)}
                rx={3}
                className={up ? "hc-up" : "hc-down"}
              />
            </g>
          </g>
        );
      })}

      {/* one-shot smooth trend-line draw over the closes */}
      <path
        d={d}
        fill="none"
        stroke="url(#hcLineGrad)"
        strokeWidth="3"
        strokeLinecap="round"
        pathLength={1}
        className="hc-line"
      />
      <circle cx={pts[N - 1][0]} cy={pts[N - 1][1]} r="5" fill="#7dd3fc" className="hc-tip" />
    </svg>
  );
}
