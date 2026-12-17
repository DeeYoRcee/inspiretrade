/**
 * P181 (owner) — PARTNER PROMO BANNER GENERATOR (client-side canvas).
 *
 * Renders a professional InspireTrade campaign banner (1200×630) for a
 * partner's own promo code, entirely in the browser: no external image API,
 * no keys, deterministic output from (template, code, seed). The finished
 * JPEG goes through /api/referral?action=partner-banner-save (content-
 * addressed RTDB publicMedia) so reloads and other devices see the saved
 * banner via the PUBLIC media-get streamer.
 *
 * Visual identity (owner brief): deep black #050505/#080808, white, electric
 * blue #1677FF, subtle glow + glass, fintech/trading aesthetic, high contrast,
 * NO gambling/casino imagery, NO people, NO clutter.
 *
 * Honesty rule: the banner states only facts the partner data carries (code,
 * partner name, 7% commission when the API reports it). The decorative
 * candles/lines are drawn from a seeded PRNG and NEVER carry numeric labels
 * that could read as performance claims.
 */

export type BannerTemplate = "neon-trading" | "black-luxury" | "finance-3d" | "market-terminal";

export const BANNER_TEMPLATES: { id: BannerTemplate; label: string; desc: string }[] = [
  { id: "neon-trading", label: "Neon Trading", desc: "Glowing blue candlestick chart" },
  { id: "black-luxury", label: "Black Luxury", desc: "Minimal black & white, blue accents" },
  { id: "finance-3d", label: "3D Finance", desc: "Futuristic 3D trading objects" },
  { id: "market-terminal", label: "Market Terminal", desc: "Professional terminal panels" },
];

export const BANNER_W = 1200;
export const BANNER_H = 630;

const BLUE = "#1677FF";
const BLUE_SOFT = "rgba(22, 119, 255, 0.55)";
const WHITE = "#f5f8ff";

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

let logoPromise: Promise<HTMLImageElement | null> | null = null;
/** Same-origin wordmark (client/public/logo.png, 1600×147 RGBA) — cached. */
function loadLogo(): Promise<HTMLImageElement | null> {
  if (!logoPromise) {
    logoPromise = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = "/logo.png";
    });
  }
  return logoPromise;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Draw the code DOMINANT: per-char manual tracking (canvas letterSpacing is
 *  not portable), soft blue outer glow, crisp white fill. */
function drawCode(ctx: CanvasRenderingContext2D, code: string, cx: number, cy: number, size: number) {
  const font = `900 ${size}px Inter, "Segoe UI", Arial, sans-serif`;
  const step = size * 0.78;
  const total = step * (code.length - 1);
  ctx.save();
  ctx.font = font;
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  ctx.shadowColor = "rgba(22, 119, 255, 0.55)";
  ctx.shadowBlur = size * 0.35;
  let x = cx - total / 2;
  for (const ch of code) {
    // glow pass then crisp pass so the letters stay readable over the glow
    ctx.fillStyle = "rgba(120, 170, 255, 0.85)";
    ctx.fillText(ch, x, cy);
    ctx.shadowBlur = size * 0.12;
    ctx.fillStyle = WHITE;
    ctx.fillText(ch, x, cy);
    ctx.shadowBlur = size * 0.35;
    x += step;
  }
  ctx.restore();
}

function drawWordmark(ctx: CanvasRenderingContext2D, logo: HTMLImageElement | null, x: number, y: number, h: number) {
  if (logo) {
    const w = (logo.width / logo.height) * h;
    ctx.save();
    ctx.drawImage(logo, x, y - h / 2, w, h);
    ctx.restore();
    return w;
  }
  ctx.save();
  ctx.font = `900 italic ${h * 0.72}px Inter, "Segoe UI", Arial, sans-serif`;
  ctx.textBaseline = "middle";
  ctx.fillStyle = WHITE;
  ctx.fillText("INSPIRE", x, y);
  const wInspire = ctx.measureText("INSPIRE").width;
  ctx.fillStyle = BLUE;
  ctx.fillText("TRADE", x + wInspire + h * 0.06, y);
  ctx.restore();
  return wInspire + h * 0.06 + ctx.measureText("TRADE").width;
}

function drawChip(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, opts: { filled?: boolean; size?: number } = {}) {
  const size = opts.size ?? 22;
  ctx.save();
  ctx.font = `700 ${size}px Inter, "Segoe UI", Arial, sans-serif`;
  const padX = size * 0.8;
  const w = ctx.measureText(text).width + padX * 2;
  const h = size * 1.9;
  roundRect(ctx, x, y, w, h, h / 2);
  if (opts.filled) {
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, "#3d8bff");
    g.addColorStop(1, "#0a54d0");
    ctx.fillStyle = g;
    ctx.shadowColor = "rgba(22, 119, 255, 0.5)";
    ctx.shadowBlur = 18;
  } else {
    ctx.fillStyle = "rgba(255, 255, 255, 0.06)";
    ctx.strokeStyle = "rgba(120, 165, 255, 0.55)";
    ctx.lineWidth = 1.5;
  }
  ctx.fill();
  if (!opts.filled) ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = opts.filled ? "#ffffff" : "#cfe0ff";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + padX, y + h / 2 + 1);
  ctx.restore();
  return { w, h };
}

function baseBackground(ctx: CanvasRenderingContext2D, W: number, H: number, rng: () => number) {
  ctx.fillStyle = "#050505";
  ctx.fillRect(0, 0, W, H);
  // one deep ambient pool + a brand-blue corner bloom, positions vary by seed
  const gx = 0.25 + rng() * 0.5;
  const g = ctx.createRadialGradient(W * gx, H * 0.15, 0, W * gx, H * 0.15, H * 0.9);
  g.addColorStop(0, "rgba(22, 119, 255, 0.16)");
  g.addColorStop(1, "rgba(22, 119, 255, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // faint grid — the trading-chart canvas feel
  ctx.strokeStyle = "rgba(140, 170, 255, 0.05)";
  ctx.lineWidth = 1;
  for (let x = 60; x < W; x += 60) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = 60; y < H; y += 60) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  // glass vignette
  const v = ctx.createLinearGradient(0, 0, 0, H);
  v.addColorStop(0, "rgba(255,255,255,0.045)");
  v.addColorStop(0.55, "rgba(255,255,255,0)");
  v.addColorStop(1, "rgba(0,0,0,0.5)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
}

function drawCandles(ctx: CanvasRenderingContext2D, rng: () => number, x0: number, yBase: number, count: number, span: number, maxH: number, alpha: number) {
  let level = 0.5 + rng() * 0.2;
  for (let i = 0; i < count; i++) {
    const x = x0 + i * span;
    const bodyH = maxH * (0.22 + rng() * 0.78);
    const up = rng() > 0.42;
    level = Math.min(1, Math.max(0, level + (rng() - 0.5) * 0.22));
    const y = yBase - bodyH * level;
    const w = span * 0.5;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.shadowColor = up ? "rgba(59, 130, 246, 0.8)" : "rgba(22, 119, 255, 0.8)";
    ctx.shadowBlur = 14;
    ctx.fillStyle = up ? "#4d94ff" : "#1677ff";
    roundRect(ctx, x, y, w, bodyH, w * 0.22);
    ctx.fill();
    // wick
    ctx.shadowBlur = 0;
    ctx.strokeStyle = up ? "rgba(160, 200, 255, 0.9)" : "rgba(110, 160, 255, 0.9)";
    ctx.lineWidth = Math.max(1.5, span * 0.05);
    ctx.beginPath();
    ctx.moveTo(x + w / 2, y - bodyH * 0.35);
    ctx.lineTo(x + w / 2, y + bodyH * 1.18);
    ctx.stroke();
    ctx.restore();
  }
}

const PAINTERS: Record<BannerTemplate, (ctx: CanvasRenderingContext2D, W: number, H: number, rng: () => number) => void> = {
  "neon-trading"(ctx, W, H, rng) {
    baseBackground(ctx, W, H, rng);
    // layered candle rows — back row dim, front row bright (depth)
    drawCandles(ctx, rng, 40, H * 0.78, 18, 64, H * 0.42, 0.28);
    drawCandles(ctx, rng, 80, H * 0.82, 17, 64, H * 0.5, 0.9);
    // horizontal market hairlines
    ctx.save();
    ctx.strokeStyle = "rgba(120, 165, 255, 0.12)";
    for (let i = 0; i < 3; i++) {
      const y = H * (0.3 + i * 0.14) + rng() * 12;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    ctx.restore();
  },
  "black-luxury"(ctx, W, H, rng) {
    baseBackground(ctx, W, H, rng);
    // ultra-minimal: a thin luminous horizon + one floating blue diamond
    const y = H * (0.62 + rng() * 0.08);
    const g = ctx.createLinearGradient(0, y, W, y);
    g.addColorStop(0, "rgba(22,119,255,0)");
    g.addColorStop(0.5, "rgba(140, 180, 255, 0.8)");
    g.addColorStop(1, "rgba(22,119,255,0)");
    ctx.strokeStyle = g;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    const dx = W * (0.16 + rng() * 0.2);
    const dy = H * (0.24 + rng() * 0.1);
    const s = 26 + rng() * 14;
    ctx.save();
    ctx.translate(dx, dy);
    ctx.rotate(Math.PI / 4);
    ctx.shadowColor = "rgba(22, 119, 255, 0.8)";
    ctx.shadowBlur = 30;
    ctx.fillStyle = BLUE;
    ctx.fillRect(-s / 2, -s / 2, s, s);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(255,255,255,0.65)";
    ctx.lineWidth = 1.2;
    ctx.strokeRect(-s / 2, -s / 2, s, s);
    ctx.restore();
    // corner hairline frame
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 1;
    ctx.strokeRect(26, 26, W - 52, H - 52);
  },
  "finance-3d"(ctx, W, H, rng) {
    baseBackground(ctx, W, H, rng);
    // three "3D" columns: extruded rounded slabs with gradient faces
    const heights = [0.28, 0.44, 0.36].map((v) => v * (0.85 + rng() * 0.3));
    const bw = 110;
    const gap = 60;
    const startX = W * 0.5 - ((bw * 3 + gap * 2) / 2);
    heights.forEach((hh, i) => {
      const x = startX + i * (bw + gap);
      const h = H * hh;
      const yTop = H * 0.86 - h;
      const depth = 26;
      // side face
      ctx.fillStyle = "rgba(10, 40, 90, 0.9)";
      ctx.beginPath();
      ctx.moveTo(x + bw, yTop + depth);
      ctx.lineTo(x + bw + depth, yTop + depth * 0.4);
      ctx.lineTo(x + bw + depth, yTop + h + depth * 0.4);
      ctx.lineTo(x + bw, yTop + h);
      ctx.closePath();
      ctx.fill();
      // top face
      ctx.fillStyle = "rgba(120, 170, 255, 0.9)";
      ctx.beginPath();
      ctx.moveTo(x, yTop);
      ctx.lineTo(x + depth, yTop - depth * 0.6);
      ctx.lineTo(x + bw + depth, yTop - depth * 0.6);
      ctx.lineTo(x + bw, yTop);
      ctx.closePath();
      ctx.fill();
      // front face
      const g = ctx.createLinearGradient(x, yTop, x, yTop + h);
      g.addColorStop(0, "#3d8bff");
      g.addColorStop(1, "#0a3fa0");
      ctx.fillStyle = g;
      ctx.shadowColor = BLUE_SOFT;
      ctx.shadowBlur = 24;
      roundRect(ctx, x, yTop, bw, h, 10);
      ctx.fill();
      ctx.shadowBlur = 0;
      // glass highlight
      ctx.fillStyle = "rgba(255,255,255,0.16)";
      roundRect(ctx, x + bw * 0.12, yTop + 10, bw * 0.2, h - 24, 6);
      ctx.fill();
    });
  },
  "market-terminal"(ctx, W, H, rng) {
    baseBackground(ctx, W, H, rng);
    // a floating terminal glass panel with an area line chart inside
    const px = W * 0.08, py = H * 0.16, pw = W * 0.84, ph = H * 0.56;
    ctx.save();
    ctx.fillStyle = "rgba(8, 12, 24, 0.72)";
    ctx.strokeStyle = "rgba(120, 165, 255, 0.28)";
    ctx.lineWidth = 1.5;
    roundRect(ctx, px, py, pw, ph, 18);
    ctx.fill(); ctx.stroke();
    // header dots + title bar
    ctx.fillStyle = "rgba(255,255,255,0.25)";
    [0, 1, 2].forEach((i) => { ctx.beginPath(); ctx.arc(px + 26 + i * 22, py + 24, 5, 0, Math.PI * 2); ctx.fill(); });
    ctx.font = "600 15px Inter, Arial, sans-serif";
    ctx.fillStyle = "rgba(160, 195, 255, 0.8)";
    ctx.textAlign = "left";
    ctx.fillText("INSPIRETRADE TERMINAL", px + 92, py + 29);
    // area line chart (decorative — no numeric labels)
    const pts: [number, number][] = [];
    let lvl = 0.4 + rng() * 0.3;
    for (let i = 0; i <= 22; i++) {
      lvl = Math.min(0.92, Math.max(0.12, lvl + (rng() - 0.42) * 0.16));
      pts.push([px + 34 + (i * (pw - 68)) / 22, py + ph * 0.9 - lvl * ph * 0.62]);
    }
    const g = ctx.createLinearGradient(0, py, 0, py + ph);
    g.addColorStop(0, "rgba(22, 119, 255, 0.5)");
    g.addColorStop(1, "rgba(22, 119, 255, 0)");
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.lineTo(pts[pts.length - 1][0], py + ph * 0.95);
    ctx.lineTo(pts[0][0], py + ph * 0.95);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.strokeStyle = "#6ea8ff";
    ctx.lineWidth = 3;
    ctx.shadowColor = BLUE_SOFT;
    ctx.shadowBlur = 12;
    ctx.stroke();
    ctx.restore();
    // small candles strip under the panel
    drawCandles(ctx, rng, W * 0.12, H * 0.94, 12, W * 0.066, H * 0.16, 0.75);
  },
};

export interface BannerOptions {
  template: BannerTemplate;
  code: string;
  partnerName?: string | null;
  /** the partner-info commissionPct — rendered ONLY when present (verified) */
  commissionPct?: number | null;
  seed: number;
}

/** Render the banner → JPEG data URL (~200-400 KB, well under the save cap). */
export async function renderPartnerBanner(opts: BannerOptions): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = BANNER_W;
  canvas.height = BANNER_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("CANVAS_UNAVAILABLE");

  const rng = mulberry32(hashString(`${opts.template}:${opts.code.toUpperCase()}:${opts.seed}`));
  PAINTERS[opts.template](ctx, BANNER_W, BANNER_H, rng);

  // — branding: the real wordmark (fallback: styled text) —
  const logo = await loadLogo();
  const wmH = 44;
  const wmW = drawWordmark(ctx, logo, 48, 66, wmH);
  // headline right of the wordmark — a neutral program label, no claims
  ctx.save();
  ctx.font = "600 24px Inter, Arial, sans-serif";
  ctx.fillStyle = "rgba(207, 224, 255, 0.92)";
  ctx.textBaseline = "middle";
  ctx.textAlign = "right";
  ctx.fillText("PARTNER PROGRAM", BANNER_W - 48, 66);
  ctx.restore();

  // — the DOMINANT promo code —
  const code = opts.code.toUpperCase();
  const size = code.length <= 6 ? 128 : code.length <= 8 ? 108 : 92;
  drawCode(ctx, code, BANNER_W / 2, BANNER_H * 0.44, size);

  // — partner name —
  const name = (opts.partnerName || "").trim().slice(0, 40);
  if (name) {
    ctx.save();
    ctx.font = "600 30px Inter, Arial, sans-serif";
    ctx.fillStyle = "rgba(226, 236, 255, 0.95)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = 8;
    ctx.fillText(`by ${name}`, BANNER_W / 2, BANNER_H * 0.44 + size * 0.78);
    ctx.restore();
  }

  // — bottom row: CTA + optional verified commission chip —
  const ctaY = BANNER_H - 96;
  const cta = drawChip(ctx, "Join InspireTrade →", 48, ctaY, { filled: true, size: 24 });
  if (opts.commissionPct && Number.isFinite(opts.commissionPct) && opts.commissionPct > 0) {
    drawChip(ctx, `${opts.commissionPct}% commission`, 48 + cta.w + 18, ctaY + 2, { size: 21 });
  }
  // registration link carries the code — the honest "how to use it" line
  ctx.save();
  ctx.font = "600 22px Inter, Arial, sans-serif";
  ctx.fillStyle = "rgba(160, 195, 255, 0.85)";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillText(`inspiretrade.app/?ref=${code}`, BANNER_W - 48, ctaY + cta.h / 2 + 2);
  ctx.restore();
  // decorative underline anchoring the bottom row (subtle brand accent)
  ctx.save();
  const ug = ctx.createLinearGradient(48, 0, BANNER_W - 48, 0);
  ug.addColorStop(0, "rgba(22,119,255,0)");
  ug.addColorStop(0.5, "rgba(22,119,255,0.55)");
  ug.addColorStop(1, "rgba(22,119,255,0)");
  ctx.strokeStyle = ug;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(48, ctaY - 22);
  ctx.lineTo(BANNER_W - 48, ctaY - 22);
  ctx.stroke();
  ctx.restore();

  void wmW; // wordmark width reserved for future right-side balancing
  return canvas.toDataURL("image/jpeg", 0.92);
}

export function bannerFileName(code: string, template: string): string {
  return `inspiretrade-promo-${code.toLowerCase()}-${template}.jpg`;
}
