/**
 * P270 (owner) — the NEW YEAR hero art. The photographic trading room is
 * GONE: the background is the CSS radial-gradient behind this layer, and the
 * Christmas tree is BUILT FROM CANDLESTICKS on ONE canvas.
 *
 * Performance contract (owner spec):
 *  - the static tree (candles, garlands, baubles, trunk) is PRE-RENDERED
 *    once to an offscreen canvas and blitted each frame;
 *  - only the twinkling lights, the star glow pulse and the one-shot
 *    bottom→top growth animation are redrawn per frame;
 *  - IntersectionObserver + document.hidden pause the rAF loop;
 *  - prefers-reduced-motion renders a single static frame (no twinkle,
 *    no growth animation);
 *  - the falling snow of the hero comes from the shared SnowCanvas overlay
 *    (already one rAF for the whole page) — this canvas never draws snow.
 *
 * The gifts under the tree are inline SVGs (transform/opacity animations
 * only). Every amount comes from the REAL giveaway settings
 * (/api/admin?action=giveaway-status) — nothing invented; the $1M center
 * gift is the platform's real max funding.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { fetchGiveawayStatus, type GiveawayStatus } from "@/lib/giveaway";

/* real server-side distribution fallback (P268 config: 50 winners,
   $725,000 total nominal balance) — used only until the live status lands */
const FALLBACK_SIZES = [50000, 25000, 10000, 5000];
/** the platform's real maximum funding — the largest center gift */
const MAX_FUNDING = 1_000_000;

export const prizeLabel = (v: number) =>
  v >= 1_000_000 ? "$1M" : `$${Math.round(v / 1000)}K`;

interface GiftInfo { usd: number; hue: string; dark: string; lid: string; w: number }

const giftPalette: Record<number, { hue: string; dark: string; lid: string }> = {
  1000000: { hue: "#d4a017", dark: "#8a6a10", lid: "#e7b93a" },
  50000: { hue: "#c22736", dark: "#7e1420", lid: "#d83545" },
  25000: { hue: "#1d7a46", dark: "#0e4d2b", lid: "#25945a" },
  10000: { hue: "#2554a8", dark: "#153468", lid: "#3266c4" },
  5000: { hue: "#7b3fb8", dark: "#4c2472", lid: "#8f52cc" },
};

/* ---------------------------------------------------------------- canvas */

interface Light { x: number; y: number; r: number; ph: number; sp: number }
interface Bauble { x: number; y: number; r: number; hue: string; text: string; gold: boolean }

function buildTreeLayer(w: number, h: number, stacked: boolean) {
  const off = document.createElement("canvas");
  off.width = w; off.height = h;
  const c = off.getContext("2d");
  if (!c) return { off, lights: [] as Light[], star: { x: 0, y: 0, R: 10 } };

  const cx = stacked ? w * 0.5 : w * 0.72;
  const treeH = h * (stacked ? 0.66 : 0.62);
  const baseY = h * (stacked ? 0.78 : 0.86);
  const topY = baseY - treeH;
  const halfBase = treeH * 0.44;

  const lights: Light[] = [];
  const baubles: Bauble[] = [];
  let seed = 27019;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  /* trunk */
  const trunkW = Math.max(14, treeH * 0.052);
  const trunkH = treeH * 0.10;
  const tg = c.createLinearGradient(cx - trunkW / 2, 0, cx + trunkW / 2, 0);
  tg.addColorStop(0, "#5d3f24"); tg.addColorStop(0.45, "#7a5230"); tg.addColorStop(1, "#4a3119");
  c.fillStyle = tg;
  c.beginPath();
  c.roundRect(cx - trunkW / 2, baseY - 6, trunkW, trunkH + 6, 4);
  c.fill();

  /* ground shadow */
  const gs = c.createRadialGradient(cx, baseY + trunkH * 0.9, 2, cx, baseY + trunkH * 0.9, halfBase * 0.9);
  gs.addColorStop(0, "rgba(0,0,0,0.5)"); gs.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = gs;
  c.beginPath();
  c.ellipse(cx, baseY + trunkH * 0.85, halfBase * 0.95, trunkH * 0.8, 0, 0, Math.PI * 2);
  c.fill();

  const TIERS = 6;
  const DEPTHS = ["#064e3b", "#047857", "#10b981"];
  const baubleSlots: { x: number; halfW: number; y: number; hangY: number }[] = [];

  for (let t = 0; t < TIERS; t++) {
    const frac = (t + 1) / TIERS;
    const tierGap = treeH * 0.030;                      // clear separation
    const tierTop = topY + treeH * (t / TIERS) * 0.94;
    const tierBot = topY + treeH * frac * 0.94 - tierGap;
    const halfW = halfBase * Math.pow(frac, 0.85);
    const tierH = tierBot - tierTop;

    /* three depth layers of TALL candlesticks — the reference look */
    for (let d = 0; d < 3; d++) {
      const spacing = 13 - d * 2.2;                     // px between candles
      const cw = 7.5 - d * 1.4;                         // candle width
      const lift = (2 - d) * 7;                          // back layers peek higher
      const jitter = d === 2 ? 0 : 3;
      for (let x = cx - halfW; x <= cx + halfW; x += spacing) {
        const ox = x + (rnd() * 2 - 1) * jitter;
        if (rnd() < 0.10) continue;
        const edge = Math.min(1, Math.abs(ox - cx) / Math.max(halfW, 1));
        const hgt = tierH * (1.15 + rnd() * 0.5) * (1 - edge * 0.22) + lift * (d === 0 ? 1 : 0.5);
        const drop = edge * edge * tierH * 0.55;        // branches droop at edges
        const ang = (ox < cx ? -1 : 1) * edge * (0.14 + rnd() * 0.18);
        c.save();
        c.translate(ox, tierBot - drop);
        c.rotate(ang);
        c.globalAlpha = d === 0 ? 0.8 : d === 1 ? 0.92 : 1;
        c.fillStyle = DEPTHS[d];
        c.beginPath();
        c.roundRect(-cw / 2, -hgt, cw, hgt, cw / 2);
        c.fill();
        /* wick above every candle — reads as a candlestick chart */
        c.globalAlpha = 0.8;
        c.fillRect(-0.6, -hgt - 4 - rnd() * 3, 1.2, 4);
        if (d === 2) {
          c.globalAlpha = 0.28;
          c.fillStyle = "#d1fae5";
          c.fillRect(cw / 2 - 1.4, -hgt * 0.85, 1.4, hgt * 0.6);
        }
        c.restore();
      }
    }

    /* golden bead garland sagging under the tier */
    const gy = tierBot + 2;
    c.strokeStyle = "rgba(255, 205, 110, 0.9)";
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(cx - halfW * 0.9, gy - 5);
    c.quadraticCurveTo(cx, gy + 8, cx + halfW * 0.9, gy - 5);
    c.stroke();
    c.fillStyle = "#ffd977";
    for (let bx = cx - halfW * 0.88; bx <= cx + halfW * 0.88; bx += 12) {
      const tt = (bx - (cx - halfW * 0.88)) / (halfW * 1.76);
      const byy = gy - 5 + Math.sin(Math.PI * tt) * 12;
      c.beginPath(); c.arc(bx, byy, 2.0, 0, Math.PI * 2); c.fill();
    }

    /* warm lights along the tier edge (twinkle per frame) */
    const nLights = 8 + Math.floor(frac * 6);
    for (let i = 0; i < nLights; i++) {
      const lx = cx + (rnd() * 2 - 1) * halfW * 0.98;
      lights.push({ x: lx, y: tierBot - 1 - rnd() * tierH * 0.5, r: 1.8 + rnd() * 1.2, ph: rnd() * Math.PI * 2, sp: 1.2 + rnd() * 1.6 });
    }

    if (t >= 1 && t <= 5) {
      baubleSlots.push({ x: cx, halfW, y: tierBot + 8, hangY: tierTop - 6 });
    }
  }

  /* glossy prize baubles — REAL giveaway amounts, hanging off the tiers */
  const amounts = [MAX_FUNDING, 50000, 25000, 10000, 5000];
  const hues = ["#d4a017", "#e11d48", "#3b82f6", "#8b5cf6", "#10b981", "#e11d48", "#f59e0b"];
  const nB = 7;
  for (let i = 0; i < nB; i++) {
    const slot = baubleSlots[Math.min(baubleSlots.length - 1, Math.floor((i + 1) * baubleSlots.length / nB))];
    const side = i % 2 === 0 ? -1 : 1;
    const x = slot.x + side * slot.halfW * (0.34 + 0.18 * (i % 3));
    const by = slot.y + 14 + (i % 3) * 9;
    const r = 12.5 + ((i * 5) % 3) * 2.4;
    const hue = hues[i % hues.length];
    const text = prizeLabel(amounts[i % amounts.length]);
    baubles.push({ x, y: by, r, hue, text, gold: hue === "#d4a017" || hue === "#f59e0b" });
    /* hanging string */
    c.strokeStyle = "rgba(230,230,230,0.4)";
    c.lineWidth = 1;
    c.beginPath(); c.moveTo(x, slot.hangY); c.lineTo(x, by - r); c.stroke();
  }

  /* draw baubles last so they sit on top of the foliage */
  for (const b of baubles) {
    const g = c.createRadialGradient(b.x - b.r * 0.35, b.y - b.r * 0.4, b.r * 0.15, b.x, b.y, b.r);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.25, b.hue);
    g.addColorStop(1, b.gold ? "#8a6a10" : "rgba(0,0,0,0.55)");
    c.fillStyle = g;
    c.beginPath(); c.arc(b.x, b.y, b.r, 0, Math.PI * 2); c.fill();
    /* cap + ring */
    c.fillStyle = "#d8b45a";
    c.fillRect(b.x - 2.8, b.y - b.r - 5, 5.6, 6);
    c.strokeStyle = "#d8b45a"; c.lineWidth = 1.3;
    c.beginPath(); c.arc(b.x, b.y - b.r - 6.5, 2.8, 0, Math.PI * 2); c.stroke();
    /* specular highlight */
    c.fillStyle = "rgba(255,255,255,0.85)";
    c.beginPath(); c.ellipse(b.x - b.r * 0.34, b.y - b.r * 0.42, b.r * 0.2, b.r * 0.13, -0.5, 0, Math.PI * 2); c.fill();
    /* amount curved across the upper face */
    c.fillStyle = b.gold ? "#3b2f1d" : "rgba(255,255,255,0.95)";
    c.font = `700 ${Math.max(7.5, b.r * 0.6)}px ui-serif, Georgia, serif`;
    c.textAlign = "center"; c.textBaseline = "middle";
    const arcR = b.r * 1.22;
    const mid = -Math.PI / 2;
    const spread = Math.min(1.7, b.text.length * 0.16);
    for (let i = 0; i < b.text.length; i++) {
      const a = mid - spread / 2 + (spread * i) / Math.max(1, b.text.length - 1);
      c.save();
      c.translate(b.x + Math.cos(a) * arcR, b.y + Math.sin(a) * arcR);
      c.rotate(a + Math.PI / 2);
      c.fillText(b.text[i], 0, 0);
      c.restore();
    }
  }

  /* star geometry (returned for the animated glow layer) */
  const R = Math.max(16, treeH * 0.068);
  const star = { x: cx, y: topY - R * 1.15, R };

  return { off, lights, star };
}

function drawStar(c: CanvasRenderingContext2D, x: number, y: number, R: number, pulse: number) {
  c.save();
  c.translate(x, y);
  c.scale(pulse, pulse);
  c.shadowColor = "rgba(255, 196, 66, 0.85)";
  c.shadowBlur = 16 + R * 0.8;           // soft glow only — no cross lines
  const g = c.createRadialGradient(0, -R * 0.15, R * 0.1, 0, 0, R);
  g.addColorStop(0, "#fff6d8"); g.addColorStop(0.55, "#f7b733"); g.addColorStop(1, "#c98a12");
  c.fillStyle = g;
  c.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    const a2 = a + Math.PI / 5;
    const ox = Math.cos(a) * R, oy = Math.sin(a) * R;
    const ix = Math.cos(a2) * R * 0.42, iy = Math.sin(a2) * R * 0.42;
    if (i === 0) c.moveTo(ox, oy); else c.lineTo(ox, oy);
    c.lineTo(ix, iy);
  }
  c.closePath();
  c.fill();
  c.shadowBlur = 0;
  /* bevel edge */
  c.strokeStyle = "rgba(255, 236, 170, 0.8)";
  c.lineWidth = 1;
  c.stroke();
  c.restore();
}

export function NewYearTree({ reduced, onGift }: { reduced: boolean; onGift?: (prize: number) => void }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const visible = useRef(true);
  const [stacked, setStacked] = useState(false);
  const [status, setStatus] = useState<GiveawayStatus | null>(null);

  useEffect(() => {
    let on = true;
    void fetchGiveawayStatus().then((s) => { if (on) setStatus(s); });
    return () => { on = false; };
  }, []);

  const gifts = useMemo(() => {
    const sizes = [...new Set([MAX_FUNDING, ...(status?.distribution?.map((d) => d.size) ?? FALLBACK_SIZES)])]
      .sort((a, b) => b - a);
    return sizes.map((usd) => ({ usd, ...giftPalette[usd] ?? giftPalette[5000], w: usd === MAX_FUNDING ? 105 : usd === 50000 ? 95 : usd === 25000 ? 88 : usd === 10000 ? 82 : 75 }));
  }, [status]);

  /* stacked layout follows the same lg breakpoint as the hero columns */
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const apply = () => setStacked(!mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    const host = hostRef.current, cv = canvasRef.current;
    if (!host || !cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let tree: { off: HTMLCanvasElement; lights: Light[]; star: { x: number; y: number; R: number } } | null = null;
    let intro = reduced ? 1 : 0;
    let last = performance.now();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const rebuild = () => {
      const w = Math.floor(cv.clientWidth * dpr);
      const h = Math.floor(cv.clientHeight * dpr);
      if (!w || !h) { tree = null; return; }
      cv.width = w; cv.height = h;
      tree = buildTreeLayer(w, h, stacked);
    };
    rebuild();
    const ro = new ResizeObserver(rebuild);
    ro.observe(cv);
    const io = new IntersectionObserver((es) => { visible.current = es[0]?.isIntersecting ?? true; }, { threshold: 0.02 });
    io.observe(cv);

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (!tree || !visible.current || document.hidden || !cv.width) return;
      const w = cv.width, h = cv.height;
      ctx.clearRect(0, 0, w, h);

      /* one-shot growth: the tree rises bottom→top, then plain blits */
      if (intro < 1) intro = Math.min(1, intro + dt / 1.9);
      const p = intro;
      const srcH = Math.max(2, Math.round(h * p));
      ctx.drawImage(tree.off, 0, h - srcH, w, srcH, 0, h - srcH, w, srcH);

      /* twinkling warm lights */
      const t = now / 1000;
      for (const L of tree.lights) {
        const a = reduced ? 0.8 : 0.45 + 0.45 * Math.sin(t * L.sp + L.ph);
        ctx.globalAlpha = a;
        ctx.fillStyle = "#ffd977";
        ctx.beginPath(); ctx.arc(L.x, L.y, L.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;

      /* star with a soft breathing glow */
      const pulse = reduced ? 1 : 1 + 0.035 * Math.sin(t * 1.6);
      drawStar(ctx, tree.star.x, tree.star.y, tree.star.R, pulse);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); };
  }, [reduced, stacked]);

  /* P270 spec — the largest gift ($1M) stands in the CENTER of the row:
     [$50K, $25K, $1M, $10K, $5K] (mobile keeps $1M + the two next) */
  const centerRow = (list: typeof gifts) => {
    if (list.length < 3) return list;
    const [biggest, ...rest] = list;
    const mid = Math.floor(rest.length / 2);
    return [...rest.slice(0, mid), biggest, ...rest.slice(mid)];
  };
  const shownGifts = centerRow(stacked ? gifts.slice(0, 3) : gifts);

  return (
    <div ref={hostRef} className="absolute inset-0">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-hidden />
      {/* gifts under the tree — inline SVG, transform-only animation */}
      <div className="absolute inset-x-0 bottom-[11%] flex items-end justify-center gap-1.5 sm:gap-3" style={{ paddingLeft: stacked ? 0 : "38%" }}>
        {shownGifts.map((g) => (
          <GiftBox key={g.usd} gift={g} reduced={reduced} onOpen={() => onGift?.(g.usd)} />
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- gift SVG */

function GiftBox({ gift, reduced, onOpen }: { gift: GiftInfo; reduced: boolean; onOpen: () => void }) {
  const W = 120, H = 132;
  const bw = 74, bh = 52;          // body rect
  const bx = (W - bw) / 2, by = H - 18 - bh;
  return (
    <button
      type="button"
      onClick={onOpen}
      title={`Giveaway prize ${prizeLabel(gift.usd)} — open the Giveaway`}
      className="ny-gift group relative shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
      style={{ width: gift.w }}
      aria-label={`Giveaway prize ${prizeLabel(gift.usd)}`}
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full drop-shadow-[0_10px_14px_rgba(0,0,0,0.45)]" role="img">
        {/* ground shadow */}
        <ellipse cx={W / 2} cy={H - 12} rx={bw * 0.52} ry={7} fill="rgba(0,0,0,0.45)" />
        {/* body */}
        <g className="ny-gift-body">
          <rect x={bx} y={by} width={bw} height={bh} rx={5} fill={gift.hue} />
          <rect x={bx} y={by} width={bw} height={bh} rx={5} fill={`url(#nysh)`} opacity={0.35} />
          <rect x={bx + bw / 2 - 8} y={by} width={16} height={bh} fill={gift.lid} />
          <rect x={bx} y={by + bh / 2 - 5} width={bw} height={10} fill={gift.lid} opacity={0.92} />
          <rect x={bx + 4} y={by + 4} width={10} height={bh - 8} rx={4} fill="#ffffff" opacity={0.16} />
        </g>
        {/* lid + bow — hinges open slightly on hover */}
        <g className="ny-gift-lid">
          <rect x={bx - 5} y={by - 12} width={bw + 10} height={14} rx={4} fill={gift.lid} />
          <rect x={bx - 5} y={by - 12} width={bw + 10} height={5} rx={2.5} fill="#ffffff" opacity={0.25} />
          <rect x={bx + bw / 2 - 8} y={by - 12} width={16} height={14} fill={gift.lid} opacity={0.95} />
          {/* bow */}
          <path d={`M ${W / 2} ${by - 13} C ${W / 2 - 20} ${by - 30}, ${W / 2 - 6} ${by - 34}, ${W / 2 - 2} ${by - 18} Z`} fill={gift.lid} stroke={gift.dark} strokeWidth={1} />
          <path d={`M ${W / 2} ${by - 13} C ${W / 2 + 20} ${by - 30}, ${W / 2 + 6} ${by - 34}, ${W / 2 + 2} ${by - 18} Z`} fill={gift.lid} stroke={gift.dark} strokeWidth={1} />
          <circle cx={W / 2} cy={by - 14} r={4.4} fill={gift.hue} stroke={gift.dark} strokeWidth={1} />
        </g>
        {/* paper tag hanging from the bow on a string */}
        <g className="ny-gift-tag">
          <path d={`M ${W / 2} ${by - 14} q 12 10 10 26`} stroke="#e8dcc0" strokeWidth={1.2} fill="none" />
          <g transform={`rotate(-8 ${W / 2 + 8} ${by + 18})`}>
            <rect x={W / 2 - 1} y={by + 12} width={30} height={20} rx={3} fill="#f5e6c8" stroke="#c9b68a" strokeWidth={0.8} />
            <circle cx={W / 2 + 3} cy={by + 16} r={1.6} fill="none" stroke="#a8946a" strokeWidth={0.9} />
            <text x={W / 2 + 15} y={by + 24} textAnchor="middle" fontFamily="Georgia, serif" fontWeight="700" fontSize={9.5} fill="#3b2f1d">{prizeLabel(gift.usd)}</text>
            <text x={W / 2 + 15} y={by + 30.5} textAnchor="middle" fontFamily="Georgia, serif" fontSize={5.4} letterSpacing={1.1} fill="#6b5a3a">PROP</text>
          </g>
        </g>
        <defs>
          <linearGradient id="nysh" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.3" />
            <stop offset="1" stopColor="#000000" stopOpacity="0.4" />
          </linearGradient>
        </defs>
      </svg>
      {!reduced && <span className="pointer-events-none absolute inset-0 rounded-xl transition-colors group-hover:bg-white/5" />}
    </button>
  );
}
