/**
 * P198 (owner) — the hero's decorative candlestick artwork, redesigned:
 *
 *  • HeroCandleArt   — the LARGE right-half composition: a layered,
 *    3D-inspired fintech brand piece. Three depth planes (dim blurred back
 *    candles, per-candle glow plates, bold front candles with cylindrical
 *    gradients + specular sheen + rim light), a smooth glowing trend line,
 *    restrained ambient light pools. Transparent background — the landing
 *    page's own backdrop stays visible. Hand-crafted deterministic series
 *    (no random, no market data, no axes/grid/labels/badges).
 *
 *  • HeroMiniCandles — the compact illustration that replaced the live
 *    XAUUSD preview under Total Payouts (P198): same visual language,
 *    green/teal vs blue candles + a subtle trend line, no frame, no label.
 *
 * Both respect prefers-reduced-motion (reveal/drift/glow/draw all stop,
 * the trend line renders fully drawn).
 */

const KEYFRAMES = `
  .hc-c { transform-box: fill-box; transform-origin: center bottom; }
  .hc-reveal { animation: hcReveal .6s cubic-bezier(.22,.9,.32,1) both; }
  .hc-drift  { animation: hcDrift var(--dur,7s) ease-in-out var(--ddel,0s) infinite alternate; }
  .hc-glow   { animation: hcGlow 6s ease-in-out var(--gdel,0s) infinite; }
  .hc-line   { stroke-dasharray: 1; stroke-dashoffset: 1; animation: hcDraw 2.2s var(--ldel,1s) cubic-bezier(.4,0,.2,1) forwards; }
  .hc-tip    { opacity: 0; animation: hcTip .9s var(--ldel,1s) ease-out forwards, hcTipPulse 4.2s ease-in-out infinite; }
  @keyframes hcReveal   { from { transform: scaleY(0); opacity: 0; } to { transform: scaleY(1); opacity: 1; } }
  @keyframes hcDrift    { 0%,100% { transform: translateY(0); } 50% { transform: translateY(var(--drift,-6px)); } }
  @keyframes hcGlow     { 0%,100% { opacity: var(--glo,.16); } 50% { opacity: var(--ghi,.4); } }
  @keyframes hcDraw     { to { stroke-dashoffset: 0; } }
  @keyframes hcTip      { to { opacity: 1; } }
  @keyframes hcTipPulse { 0%,100% { opacity: .95; } 50% { opacity: .45; } }
  @media (prefers-reduced-motion: reduce) {
    .hc-reveal, .hc-drift, .hc-glow, .hc-tip { animation: none; }
    .hc-line { animation: none; stroke-dashoffset: 0; }
    .hc-tip  { opacity: .9; }
  }
`;

/** [open, close, high, low] — normalized 0..1 price band, hand-composed */
type Candle = [number, number, number, number];

/** smooth quadratic path through the mid-points of each segment */
function smoothPath(pts: ReadonlyArray<readonly [number, number]>): string {
  if (pts.length < 2) return "";
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const mx = (x0 + x1) / 2;
    d += ` Q ${x0} ${y0} ${mx} ${(y0 + y1) / 2}`;
  }
  const last = pts[pts.length - 1];
  d += ` T ${last[0]} ${last[1]}`;
  return d;
}

/* shared defs — cylindrical body gradients give the 3D look */
function Defs({ idBase }: { idBase: string }) {
  return (
    <defs>
      {/* bullish green→teal, cylindrical (dark edge → bright core → dark edge) */}
      <linearGradient id={`${idBase}-up`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#0e8f7a" />
        <stop offset="38%" stopColor="#3fe8b0" />
        <stop offset="62%" stopColor="#2dd4bf" />
        <stop offset="100%" stopColor="#0b7d8f" />
      </linearGradient>
      {/* bearish blue, cylindrical */}
      <linearGradient id={`${idBase}-down`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#1d4ed8" />
        <stop offset="42%" stopColor="#4f8bf7" />
        <stop offset="70%" stopColor="#2f6fd8" />
        <stop offset="100%" stopColor="#152f7c" />
      </linearGradient>
      {/* vertical sheen overlay — light falls from above */}
      <linearGradient id={`${idBase}-sheen`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#ffffff" stopOpacity="0.34" />
        <stop offset="55%" stopColor="#ffffff" stopOpacity="0.08" />
        <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
      </linearGradient>
      <linearGradient id={`${idBase}-line`} x1="0" y1="1" x2="1" y2="0">
        <stop offset="0%" stopColor="#2dd4bf" stopOpacity="0.5" />
        <stop offset="100%" stopColor="#7dd3fc" stopOpacity="0.95" />
      </linearGradient>
      <radialGradient id={`${idBase}-pool`} cx="0.5" cy="0.5" r="0.5">
        <stop offset="0%" stopColor="#14b8a6" stopOpacity="0.14" />
        <stop offset="100%" stopColor="#14b8a6" stopOpacity="0" />
      </radialGradient>
      <radialGradient id={`${idBase}-pool2`} cx="0.5" cy="0.5" r="0.5">
        <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.11" />
        <stop offset="100%" stopColor="#3b82f6" stopOpacity="0" />
      </radialGradient>
      <filter id={`${idBase}-soft`} x="-80%" y="-80%" width="260%" height="260%">
        <feGaussianBlur stdDeviation="16" />
      </filter>
      <filter id={`${idBase}-far`} x="-40%" y="-40%" width="180%" height="180%">
        <feGaussianBlur stdDeviation="3" />
      </filter>
    </defs>
  );
}

function CandleCluster({
  candles, x0, step, bodyW, yOf, idBase, wickWidth, rim, sheen,
  backBlur, baseOpacity,
}: {
  candles: Candle[];
  x0: number; step: number; bodyW: number;
  yOf: (p: number) => number;
  idBase: string;
  wickWidth?: number;
  rim?: boolean;
  sheen?: boolean;
  backBlur?: boolean;
  baseOpacity?: number;
}) {
  return (
    <g opacity={baseOpacity ?? 1} filter={backBlur ? `url(#${idBase}-far)` : undefined}>
      {candles.map(([o, c, h, l], i) => {
        const up = c >= o;
        const top = yOf(Math.max(o, c));
        const bottom = yOf(Math.min(o, c));
        const x = x0 + i * step;
        const cx = x + bodyW / 2;
        const bh = Math.max(5, bottom - top);
        const hi = h ?? Math.max(o, c);
        const lo = l ?? Math.min(o, c);
        const delay = `${(i * 0.055).toFixed(3)}s`;
        return (
          <g key={i} className="hc-c hc-reveal" style={{ animationDelay: delay }}>
            <g
              className="hc-drift"
              style={{
                "--dur": `${(6 + (i % 5) * 0.9).toFixed(1)}s`,
                "--ddel": `${(i * 0.4).toFixed(2)}s`,
                "--drift": `${i % 2 === 0 ? -6 : 5}px`,
              } as React.CSSProperties}
            >
              {!backBlur && (
                <rect
                  x={x - 10} y={top - 12} width={bodyW + 20} height={bh + 24} rx={18}
                  fill={up ? "#2dd4bf" : "#3b82f6"}
                  filter={`url(#${idBase}-soft)`}
                  className="hc-glow"
                  style={{ "--gdel": `${(i * 0.35).toFixed(2)}s` } as React.CSSProperties}
                />
              )}
              {/* wicks — two-tone: upper teal/green, lower blue */}
              <line x1={cx} y1={yOf(hi)} x2={cx} y2={top} strokeWidth={wickWidth ?? 3} strokeLinecap="round" stroke={up ? "#3fe8b0" : "#4f8bf7"} opacity="0.9" />
              <line x1={cx} y1={bottom} x2={cx} y2={yOf(lo)} strokeWidth={wickWidth ?? 3} strokeLinecap="round" stroke={up ? "#0e8f7a" : "#1d4ed8"} opacity="0.9" />
              {/* body — cylindrical gradient */}
              <rect
                x={x} y={top} width={bodyW} height={bh} rx={Math.min(6, bodyW / 3.5)}
                fill={up ? `url(#${idBase}-up)` : `url(#${idBase}-down)`}
                stroke={rim ? "rgba(255,255,255,0.22)" : undefined}
                strokeWidth={rim ? 1 : undefined}
              />
              {/* specular sheen on the upper half */}
              {sheen && (
                <rect
                  x={x + 2.5} y={top + 2} width={bodyW - 5} height={Math.max(3, bh * 0.42)} rx={Math.min(5, bodyW / 4)}
                  fill={`url(#${idBase}-sheen)`}
                />
              )}
            </g>
          </g>
        );
      })}
    </g>
  );
}

/* ============================== RIGHT — large ============================= */

/** front layer: rise → dip → impulse run → deep shakeout → rally → climax → cool-off */
const FRONT: Candle[] = [
  [0.14, 0.18, 0.20, 0.12],
  [0.18, 0.16, 0.20, 0.14],   // blue dip
  [0.16, 0.22, 0.24, 0.15],
  [0.22, 0.28, 0.30, 0.21],
  [0.28, 0.25, 0.30, 0.23],   // blue
  [0.25, 0.32, 0.34, 0.24],
  [0.32, 0.38, 0.40, 0.31],
  [0.38, 0.36, 0.41, 0.34],   // blue
  [0.36, 0.44, 0.46, 0.35],
  [0.44, 0.50, 0.52, 0.43],
  [0.50, 0.42, 0.52, 0.40],   // deep shakeout (blue)
  [0.42, 0.38, 0.44, 0.36],   // blue continuation
  [0.38, 0.46, 0.48, 0.37],
  [0.46, 0.54, 0.56, 0.45],
  [0.54, 0.52, 0.58, 0.50],   // small blue pause
  [0.52, 0.62, 0.64, 0.51],
  [0.62, 0.70, 0.72, 0.61],
  [0.70, 0.67, 0.73, 0.65],   // blue
  [0.67, 0.76, 0.78, 0.66],
  [0.76, 0.84, 0.86, 0.75],   // climax
  [0.84, 0.80, 0.86, 0.78],   // blue cool-off
  [0.80, 0.83, 0.85, 0.79],
];

/** back layer: the same narrative told at a slimmer scale, for depth */
const BACK: Candle[] = [
  [0.22, 0.27, 0.29, 0.20],
  [0.27, 0.24, 0.29, 0.22],
  [0.24, 0.31, 0.33, 0.23],
  [0.31, 0.28, 0.33, 0.26],
  [0.28, 0.36, 0.38, 0.27],
  [0.36, 0.33, 0.38, 0.31],
  [0.33, 0.42, 0.44, 0.32],
  [0.42, 0.38, 0.44, 0.36],
  [0.38, 0.48, 0.50, 0.37],
  [0.48, 0.45, 0.50, 0.43],
  [0.45, 0.55, 0.57, 0.44],
  [0.55, 0.52, 0.58, 0.50],
  [0.52, 0.62, 0.64, 0.51],
  [0.62, 0.59, 0.65, 0.57],
  [0.59, 0.69, 0.71, 0.58],
  [0.69, 0.66, 0.72, 0.64],
  [0.66, 0.75, 0.77, 0.65],
  [0.75, 0.72, 0.78, 0.70],
];

const FW = 26, FSTEP = 40, FX0 = 58;
const FY = (p: number) => 840 - p * 740; // keep 0..900 clear of the slice crop
const BX = 96, BSTEP = 46, BW = 12;
const BY = (p: number) => 800 - p * 700;

export function HeroCandleArt({ className }: { className?: string }) {
  const frontPts = FRONT.map(([o, c], i) => [FX0 + i * FSTEP + FW / 2, FY(c)] as const);
  const d = smoothPath(frontPts);
  const tip = frontPts[frontPts.length - 1];

  return (
    <svg className={className} viewBox="0 0 760 900" preserveAspectRatio="xMidYMid slice" aria-hidden focusable="false">
      <style>{KEYFRAMES}</style>
      <Defs idBase="hcA" />

      {/* ambient light pools — restrained, transparent elsewhere */}
      <ellipse cx="250" cy="640" rx="300" ry="260" fill="url(#hcA-pool)" />
      <ellipse cx="600" cy="300" rx="260" ry="240" fill="url(#hcA-pool2)" />

      {/* FAR plane — dim blurred slim candles behind, shifted for depth */}
      <CandleCluster candles={BACK} x0={BX} step={BSTEP} bodyW={BW} yOf={BY} idBase="hcA" wickWidth={2} backBlur baseOpacity={0.17} />

      {/* NEAR plane — bold candles: cylindrical bodies, rim light, sheen, glow */}
      <CandleCluster candles={FRONT} x0={FX0} step={FSTEP} bodyW={FW} yOf={FY} idBase="hcA" rim sheen />

      {/* glowing trend line: soft halo under a crisp draw */}
      <path d={d} fill="none" stroke="#2dd4bf" strokeWidth="14" strokeLinecap="round" opacity="0.14" filter="url(#hcA-soft)" pathLength={1} className="hc-line" style={{ "--ldel": "1.1s" } as React.CSSProperties} />
      <path d={d} fill="none" stroke="url(#hcA-line)" strokeWidth="3.5" strokeLinecap="round" pathLength={1} className="hc-line" style={{ "--ldel": "1.1s" } as React.CSSProperties} />
      <circle cx={tip[0]} cy={tip[1]} r="6" fill="#7dd3fc" className="hc-tip" style={{ "--ldel": "2.6s" } as React.CSSProperties} />
    </svg>
  );
}

/* ============================ LEFT — compact ============================== */

/** P208 (owner) — the mini candles under Total Payouts read too small:
 *  bodies are stretched ~1.9× around their mid and the whole band widened
 *  (MY scale 92 → 104) so the candles use more of the viewBox height. */
const MINI_BODY_AMP = 1.9;
const MINI_RAW: Candle[] = [
  [0.30, 0.36, 0.40, 0.28],
  [0.36, 0.32, 0.38, 0.30],   // blue
  [0.32, 0.42, 0.46, 0.31],
  [0.42, 0.50, 0.53, 0.40],
  [0.50, 0.46, 0.52, 0.44],   // blue
  [0.46, 0.56, 0.59, 0.45],
  [0.56, 0.63, 0.66, 0.55],
  [0.63, 0.59, 0.65, 0.57],   // blue
  [0.59, 0.68, 0.71, 0.58],
  [0.68, 0.64, 0.70, 0.62],   // blue
  [0.64, 0.74, 0.77, 0.63],
  [0.74, 0.82, 0.85, 0.73],
  [0.82, 0.78, 0.84, 0.76],   // blue
  [0.78, 0.86, 0.89, 0.77],
];

const MINI: Candle[] = MINI_RAW.map(([o, c, h, l]) => {
  const mid = (o + c) / 2;
  const o2 = mid - (mid - o) * MINI_BODY_AMP;
  const c2 = mid + (c - mid) * MINI_BODY_AMP;
  return [o2, c2, Math.max(h, Math.max(o2, c2) + 0.015), Math.min(l, Math.min(o2, c2) - 0.015)];
});

const MW = 15, MSTEP = 33, MX0 = 16;
const MY = (p: number) => 110 - p * 104;

export function HeroMiniCandles({ className }: { className?: string }) {
  const pts = MINI.map(([o, c], i) => [MX0 + i * MSTEP + MW / 2, MY(c)] as const);
  const d = smoothPath(pts);
  const tip = pts[pts.length - 1];

  return (
    <svg className={className} viewBox="0 0 640 112" preserveAspectRatio="xMidYMid meet" aria-hidden focusable="false">
      <style>{KEYFRAMES}</style>
      <Defs idBase="hcM" />
      <ellipse cx="320" cy="66" rx="270" ry="52" fill="url(#hcM-pool)" />
      <CandleCluster candles={MINI} x0={MX0} step={MSTEP} bodyW={MW} yOf={MY} idBase="hcM" wickWidth={2} sheen />
      {/* P202 (owner) — the glow pass is nearly 3× stronger and the main
          line a step thicker so the mini chart reads on every phone */}
      <path d={d} fill="none" stroke="#2dd4bf" strokeWidth="10" strokeLinecap="round" opacity="0.3" filter="url(#hcM-soft)" pathLength={1} className="hc-line" style={{ "--ldel": "0.9s" } as React.CSSProperties} />
      <path d={d} fill="none" stroke="url(#hcM-line)" strokeWidth="3" strokeLinecap="round" pathLength={1} className="hc-line" style={{ "--ldel": "0.9s" } as React.CSSProperties} />
      <circle cx={tip[0]} cy={tip[1]} r="4" fill="#7dd3fc" className="hc-tip" style={{ "--ldel": "2.2s" } as React.CSSProperties} />
    </svg>
  );
}
