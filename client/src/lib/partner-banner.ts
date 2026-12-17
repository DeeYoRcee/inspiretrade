/**
 * P182 (owner) — PARTNER PROMO BANNER ARTWORK (client-side canvas, TEXTLESS).
 *
 * Complete rewrite of the P181 painters: the four templates now render RICH,
 * CINEMATIC, PREMIUM fintech-advertising compositions — layered glass panels,
 * 3D metallic coins/slabs, glowing candlestick scenes, light trails, bokeh,
 * floor reflections, vignettes and film grain — in InspireTrade's black /
 * white / electric-blue identity. 1200×630.
 *
 * STRICT NO-TEXT RULE: the artwork contains NO text, letters, numbers,
 * logos or watermarks, and NO promo code. The promo layer (code, partner
 * name, CTA, link) is rendered SEPARATELY by the website (HTML overlay in
 * PromoBannerCard) over/next to the artwork — the saved/downloaded file
 * stays clean.
 *
 * Determinism: every pixel derives from (template, seed) via a seeded PRNG;
 * Regenerate produces a GENUINELY different composition (each template picks
 * among distinct layout archetypes plus re-rolled object placement), not a
 * re-tinted background.
 */

export type BannerTemplate = "neon-trading" | "black-luxury" | "finance-3d" | "market-terminal";

export const BANNER_TEMPLATES: { id: BannerTemplate; label: string; desc: string }[] = [
  { id: "neon-trading", label: "Neon Trading", desc: "Glowing candlestick scene, glass panels, light trails" },
  { id: "black-luxury", label: "Black Luxury", desc: "Chrome monolith, glossy black, architectural light" },
  { id: "finance-3d", label: "3D Finance", desc: "Floating metallic coins, glass, energy ribbons" },
  { id: "market-terminal", label: "Market Terminal", desc: "Floating chart screens, dark trading desk" },
];

export const BANNER_W = 1200;
export const BANNER_H = 630;

type Ctx = CanvasRenderingContext2D;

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

/* ─────────────────────────── shared painting kit ─────────────────────────── */

function deepBackground(ctx: Ctx, W: number, H: number, rng: () => number, tint = "22, 119, 255") {
  ctx.fillStyle = "#040406";
  ctx.fillRect(0, 0, W, H);
  // ambient pools — two seeded depth layers
  for (let i = 0; i < 2; i++) {
    const gx = W * (0.15 + rng() * 0.7);
    const gy = H * (0.05 + rng() * 0.5);
    const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, H * (0.5 + rng() * 0.5));
    g.addColorStop(0, `rgba(${tint}, ${0.13 - i * 0.06})`);
    g.addColorStop(1, `rgba(${tint}, 0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  // faint depth grid
  ctx.strokeStyle = "rgba(140, 170, 255, 0.045)";
  ctx.lineWidth = 1;
  for (let x = 60; x < W; x += 60) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = 60; y < H; y += 60) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
}

function vignette(ctx: Ctx, W: number, H: number, strength = 0.55) {
  const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.95);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, `rgba(0,0,0,${strength})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

function grain(ctx: Ctx, W: number, H: number, rng: () => number, dots = 2600, alpha = 0.045) {
  ctx.save();
  for (let i = 0; i < dots; i++) {
    const x = rng() * W;
    const y = rng() * H;
    ctx.fillStyle = `rgba(255,255,255,${alpha * rng()})`;
    ctx.fillRect(x, y, 1, 1);
  }
  ctx.restore();
}

/** floating bokeh dots — depth feel */
function bokeh(ctx: Ctx, rng: () => number, W: number, H: number, count: number, tint = "120, 165, 255") {
  for (let i = 0; i < count; i++) {
    const x = rng() * W;
    const y = rng() * H * 0.9;
    const r = 1 + rng() * rng() * 5;
    const a = 0.05 + rng() * 0.22;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${tint}, ${a})`);
    g.addColorStop(1, `rgba(${tint}, 0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** glowing multi-pass light trail along a point path */
function lightTrail(ctx: Ctx, pts: [number, number][], color: string, width: number, alpha = 0.9) {
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const passes: [number, number][] = [
    [width * 4.5, alpha * 0.10],
    [width * 2.4, alpha * 0.18],
    [width * 1.2, alpha * 0.4],
    [width * 0.5, alpha * 0.95],
  ];
  for (const [w, a] of passes) {
    ctx.strokeStyle = color;
    ctx.globalAlpha = a;
    ctx.lineWidth = w;
    ctx.shadowColor = color;
    ctx.shadowBlur = w * 2.2;
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
  }
  ctx.restore();
}

/** translucent 3D glass panel with specular edges + optional reflection */
function glassPanel(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, tint = "22, 119, 255", opts: { alpha?: number; rot?: number; stroke?: string } = {}) {
  ctx.save();
  ctx.globalAlpha = opts.alpha ?? 1;
  if (opts.rot) {
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate(opts.rot);
    ctx.translate(-x - w / 2, -y - h / 2);
  }
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, `rgba(${tint}, 0.16)`);
  g.addColorStop(0.5, "rgba(10, 16, 30, 0.55)");
  g.addColorStop(1, `rgba(${tint}, 0.10)`);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = opts.stroke ?? "rgba(140, 175, 255, 0.5)";
  ctx.lineWidth = 1.4;
  ctx.shadowColor = `rgba(${tint}, 0.5)`;
  ctx.shadowBlur = 16;
  ctx.stroke();
  ctx.shadowBlur = 0;
  // top specular streak
  ctx.strokeStyle = "rgba(255,255,255,0.65)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x + r, y + 1.5);
  ctx.lineTo(x + w * 0.55, y + 1.5);
  ctx.stroke();
  // corner sheen
  const sh = ctx.createLinearGradient(x, y, x + w, y + h);
  sh.addColorStop(0, "rgba(255,255,255,0.14)");
  sh.addColorStop(0.4, "rgba(255,255,255,0)");
  ctx.fillStyle = sh;
  ctx.fill();
  ctx.restore();
}

/** glowing 3D candle with wick */
function candle3D(ctx: Ctx, x: number, yBase: number, w: number, bodyH: number, up: boolean, alpha = 1) {
  const y = yBase - bodyH;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.shadowColor = up ? "rgba(77, 148, 255, 0.85)" : "rgba(22, 119, 255, 0.85)";
  ctx.shadowBlur = 14;
  const g = ctx.createLinearGradient(x, y, x + w, y);
  g.addColorStop(0, up ? "#5da0ff" : "#1677ff");
  g.addColorStop(1, up ? "#2f7bff" : "#0a54d0");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(x, y, w, bodyH, w * 0.24);
  ctx.fill();
  ctx.shadowBlur = 0;
  // top highlight
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.fillRect(x + w * 0.15, y + 1.5, w * 0.5, 1.4);
  // wick
  ctx.strokeStyle = up ? "rgba(170, 205, 255, 0.95)" : "rgba(120, 165, 255, 0.95)";
  ctx.lineWidth = Math.max(1.4, w * 0.09);
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y - bodyH * 0.34);
  ctx.lineTo(x + w / 2, y + bodyH * 1.16);
  ctx.stroke();
  ctx.restore();
}

/** floor reflection band — perspective hairlines + blue fade */
function reflectionFloor(ctx: Ctx, W: number, yLine: number, height: number, tint = "22, 119, 255") {
  ctx.save();
  const g = ctx.createLinearGradient(0, yLine, 0, yLine + height);
  g.addColorStop(0, `rgba(${tint}, 0.10)`);
  g.addColorStop(0.5, `rgba(${tint}, 0.04)`);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, yLine, W, height);
  ctx.strokeStyle = "rgba(160, 195, 255, 0.08)";
  ctx.lineWidth = 1;
  for (let i = 1; i <= 5; i++) {
    const y = yLine + (height / 5) * i;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  ctx.restore();
}

/** metallic 3D coin — NO symbols or numbers */
function coin3D(ctx: Ctx, x: number, y: number, r: number, squash: number, tint: "gold" | "silver", alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const face = tint === "gold"
    ? ["#fff3c4", "#d4af37", "#8a6a1f"]
    : ["#f1f5f9", "#b6c2d6", "#5a6478"];
  // edge (extruded side)
  ctx.fillStyle = face[2];
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * squash, 0, 0, Math.PI * 2);
  ctx.fill();
  // face
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * squash * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, face[0]);
  g.addColorStop(0.6, face[1]);
  g.addColorStop(1, face[2]);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(x, y - r * squash * 0.35, r, r * squash, 0, 0, Math.PI * 2);
  ctx.fill();
  // rim highlight
  ctx.strokeStyle = "rgba(255,255,255,0.75)";
  ctx.lineWidth = Math.max(1, r * 0.06);
  ctx.beginPath();
  ctx.ellipse(x, y - r * squash * 0.35, r * 0.92, r * squash * 0.92, 0, Math.PI * 1.05, Math.PI * 1.85);
  ctx.stroke();
  // embossed inner ring (symbol-free)
  ctx.strokeStyle = "rgba(255,255,255,0.28)";
  ctx.lineWidth = Math.max(0.8, r * 0.035);
  ctx.beginPath();
  ctx.ellipse(x, y - r * squash * 0.35, r * 0.62, r * squash * 0.62, 0, 0, Math.PI * 2);
  ctx.stroke();
  // specular dot
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.beginPath();
  ctx.ellipse(x - r * 0.42, y - r * squash * 0.72, r * 0.14, r * 0.08, -0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** brushed metal slab (3D extruded bar) with specular streak */
function slab3D(ctx: Ctx, x: number, yTop: number, w: number, h: number, depth: number, top: string[], front: string[], alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  // side
  ctx.fillStyle = "rgba(6, 18, 40, 0.92)";
  ctx.beginPath();
  ctx.moveTo(x + w, yTop + depth);
  ctx.lineTo(x + w + depth, yTop + depth * 0.4);
  ctx.lineTo(x + w + depth, yTop + h + depth * 0.4);
  ctx.lineTo(x + w, yTop + h);
  ctx.closePath();
  ctx.fill();
  // top
  const gt = ctx.createLinearGradient(x, yTop - depth, x + w + depth, yTop);
  gt.addColorStop(0, top[0]);
  gt.addColorStop(1, top[1]);
  ctx.fillStyle = gt;
  ctx.beginPath();
  ctx.moveTo(x, yTop);
  ctx.lineTo(x + depth, yTop - depth * 0.6);
  ctx.lineTo(x + w + depth, yTop - depth * 0.6);
  ctx.lineTo(x + w, yTop);
  ctx.closePath();
  ctx.fill();
  // front
  const gf = ctx.createLinearGradient(x, yTop, x, yTop + h);
  gf.addColorStop(0, front[0]);
  gf.addColorStop(1, front[1]);
  ctx.fillStyle = gf;
  ctx.shadowColor = "rgba(22, 119, 255, 0.4)";
  ctx.shadowBlur = 20;
  ctx.beginPath();
  ctx.roundRect(x, yTop, w, h, 8);
  ctx.fill();
  ctx.shadowBlur = 0;
  // specular streak
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  ctx.beginPath();
  ctx.roundRect(x + w * 0.12, yTop + 8, w * 0.18, h - 20, 5);
  ctx.fill();
  ctx.restore();
}

/** fake-terminal screen panel: bezel, inner grid, abstract chart bars/line — NO readable text */
function screenPanel(ctx: Ctx, x: number, y: number, w: number, h: number, rng: () => number, rot: number, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(rot);
  ctx.translate(-x - w / 2, -y - h / 2);
  // bezel
  ctx.fillStyle = "rgba(6, 10, 20, 0.88)";
  ctx.strokeStyle = "rgba(120, 165, 255, 0.45)";
  ctx.lineWidth = 1.6;
  ctx.shadowColor = "rgba(22, 119, 255, 0.4)";
  ctx.shadowBlur = 22;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;
  const ix = x + 10, iy = y + 10, iw = w - 20, ih = h - 20;
  // inner grid
  ctx.strokeStyle = "rgba(120, 165, 255, 0.10)";
  ctx.lineWidth = 1;
  for (let i = 1; i < 5; i++) {
    ctx.beginPath();
    ctx.moveTo(ix, iy + (ih / 5) * i);
    ctx.lineTo(ix + iw, iy + (ih / 5) * i);
    ctx.stroke();
  }
  // abstract candle strip
  let lvl = 0.4 + rng() * 0.3;
  const cw = iw / 14;
  for (let i = 0; i < 13; i++) {
    lvl = Math.min(0.9, Math.max(0.12, lvl + (rng() - 0.42) * 0.2));
    const bh = ih * (0.18 + rng() * 0.5) * lvl;
    const cxx = ix + 4 + i * cw;
    ctx.fillStyle = rng() > 0.4 ? "rgba(90, 160, 255, 0.85)" : "rgba(30, 80, 180, 0.85)";
    ctx.beginPath();
    ctx.roundRect(cxx, iy + ih * 0.92 - bh, cw * 0.5, bh, cw * 0.12);
    ctx.fill();
  }
  // abstract line
  ctx.strokeStyle = "rgba(140, 190, 255, 0.9)";
  ctx.lineWidth = 2;
  ctx.shadowColor = "rgba(22, 119, 255, 0.6)";
  ctx.shadowBlur = 8;
  ctx.beginPath();
  let ly = iy + ih * 0.5;
  for (let i = 0; i <= 12; i++) {
    ly = Math.min(iy + ih * 0.85, Math.max(iy + ih * 0.12, ly + (rng() - 0.45) * ih * 0.18));
    const px = ix + (i * iw) / 12;
    i ? ctx.lineTo(px, ly) : ctx.moveTo(px, ly);
  }
  ctx.stroke();
  ctx.shadowBlur = 0;
  // scanline sheen
  const gs = ctx.createLinearGradient(0, y, 0, y + h);
  gs.addColorStop(0, "rgba(255,255,255,0.10)");
  gs.addColorStop(0.3, "rgba(255,255,255,0)");
  ctx.fillStyle = gs;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.restore();
}

/* ─────────────────────────────── painters ─────────────────────────────── */

const PAINTERS: Record<BannerTemplate, (ctx: Ctx, W: number, H: number, rng: () => number) => void> = {
  /* NEON TRADING — futuristic candlestick environment */
  "neon-trading"(ctx, W, H, rng) {
    const arch = Math.floor(rng() * 3);
    const yFloor = H * (0.74 + rng() * 0.06);
    deepBackground(ctx, W, H, rng);
    reflectionFloor(ctx, W, yFloor, H - yFloor);
    bokeh(ctx, rng, W, H, 40);

    const drawCandleRun = (x0: number, count: number, span: number, maxH: number, alpha: number, lift = 0) => {
      let level = 0.35 + rng() * 0.25;
      for (let i = 0; i < count; i++) {
        const up = rng() > 0.42;
        level = Math.min(1, Math.max(0.08, level + (rng() - 0.47) * 0.2));
        const bodyH = maxH * (0.3 + level * 0.7);
        candle3D(ctx, x0 + i * span, yFloor - lift * i, span * 0.5, bodyH, up, alpha);
      }
    };

    // depth layer: dim distant candles
    drawCandleRun(W * 0.04, 20, 58, H * 0.34, 0.24);
    // hero layer: bright cluster (3 composition archetypes)
    if (arch === 0) {
      drawCandleRun(W * 0.08, 17, 62, H * 0.5, 0.95);
      lightTrail(ctx, [[W * 0.06, yFloor - H * 0.12], [W * 0.35, yFloor - H * 0.4], [W * 0.62, yFloor - H * 0.28], [W * 0.94, yFloor - H * 0.52]], "#6ea8ff", 3.5, 0.9);
      glassPanel(ctx, W * 0.66, H * 0.12, W * 0.27, H * 0.3, 12, "22, 119, 255", { rot: -0.05, stroke: "rgba(160, 195, 255, 0.55)" });
      glassPanel(ctx, W * 0.09, H * 0.08, W * 0.2, H * 0.2, 10, "70, 130, 255", { rot: 0.04, alpha: 0.9 });
    } else if (arch === 1) {
      drawCandleRun(W * 0.05, 19, 60, H * 0.52, 0.95, H * 0.012);
      lightTrail(ctx, [[W * 0.04, yFloor], [W * 0.4, yFloor - H * 0.45], [W * 0.98, yFloor - H * 0.62]], "#8ab6ff", 4, 0.95);
      glassPanel(ctx, W * 0.72, H * 0.5, W * 0.2, H * 0.26, 10, "22, 119, 255", { rot: 0.06 });
    } else {
      drawCandleRun(W * 0.3, 12, 56, H * 0.56, 0.95);
      lightTrail(ctx, [[W * 0.28, yFloor - H * 0.2], [W * 0.5, yFloor - H * 0.5], [W * 0.72, yFloor - H * 0.24]], "#6ea8ff", 3.2, 0.85);
      glassPanel(ctx, W * 0.05, H * 0.1, W * 0.18, H * 0.24, 10, "70, 130, 255", { rot: -0.05 });
      glassPanel(ctx, W * 0.76, H * 0.12, W * 0.18, H * 0.24, 10, "70, 130, 255", { rot: 0.05 });
    }
    // ambient corner bloom
    const gx = W * (0.1 + rng() * 0.8);
    const g = ctx.createRadialGradient(gx, 0, 0, gx, 0, H * 0.8);
    g.addColorStop(0, "rgba(22, 119, 255, 0.22)");
    g.addColorStop(1, "rgba(22, 119, 255, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    vignette(ctx, W, H, 0.5);
    grain(ctx, W, H, rng);
  },

  /* BLACK LUXURY — chrome monolith, glossy black, architectural light */
  "black-luxury"(ctx, W, H, rng) {
    const arch = Math.floor(rng() * 3);
    const yFloor = H * (0.78 + rng() * 0.04);
    ctx.fillStyle = "#030304";
    ctx.fillRect(0, 0, W, H);
    // architectural light beams from top (subtle)
    for (let i = 0; i < 3; i++) {
      const bx = W * (0.2 + rng() * 0.6);
      ctx.save();
      ctx.translate(bx, 0);
      ctx.rotate(-0.08 + rng() * 0.16);
      const bg = ctx.createLinearGradient(0, 0, 0, yFloor);
      bg.addColorStop(0, "rgba(150, 180, 255, 0.08)");
      bg.addColorStop(1, "rgba(150, 180, 255, 0)");
      ctx.fillStyle = bg;
      ctx.fillRect(-24, 0, 48, yFloor);
      ctx.restore();
    }
    // glossy floor
    const fg = ctx.createLinearGradient(0, yFloor, 0, H);
    fg.addColorStop(0, "rgba(200, 220, 255, 0.08)");
    fg.addColorStop(0.4, "rgba(120, 140, 190, 0.03)");
    fg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = fg;
    ctx.fillRect(0, yFloor, W, H - yFloor);
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, yFloor);
    ctx.lineTo(W, yFloor);
    ctx.stroke();

    if (arch === 0) {
      // chrome monolith with a TRUE mirror reflection + two dim side slabs
      const mw = W * 0.24, mh = H * 0.6;
      const mx = W / 2 - mw / 2 + (rng() - 0.5) * W * 0.06;
      const my = yFloor - mh;
      ctx.save();
      ctx.translate(0, 2 * yFloor); // mirror across the floor line: y → 2·yFloor − y
      ctx.scale(1, -1);
      ctx.globalAlpha = 0.18;
      slab3D(ctx, mx, my, mw, mh, 26, ["#e8eef8", "#9fb0c8"], ["#39435c", "#10141f"]);
      ctx.restore();
      slab3D(ctx, mx, my, mw, mh, 26, ["#e8eef8", "#9fb0c8"], ["#39435c", "#10141f"]);
      // dim flanking slabs (depth)
      slab3D(ctx, mx - W * 0.22, yFloor - mh * 0.5, W * 0.11, mh * 0.5, 16, ["#c9d4e6", "#7e8ca6"], ["#242c40", "#0a0e1a"], 0.55);
      slab3D(ctx, mx + mw + W * 0.12, yFloor - mh * 0.62, W * 0.1, mh * 0.62, 16, ["#c9d4e6", "#7e8ca6"], ["#242c40", "#0a0e1a"], 0.45);
      // top ambient bloom on the monolith
      const bloom = ctx.createRadialGradient(mx + mw / 2, my, 0, mx + mw / 2, my, W * 0.3);
      bloom.addColorStop(0, "rgba(150, 185, 255, 0.16)");
      bloom.addColorStop(1, "rgba(150, 185, 255, 0)");
      ctx.fillStyle = bloom;
      ctx.fillRect(0, 0, W, H);
      // blue rim lights
      ctx.strokeStyle = "rgba(22, 119, 255, 0.85)";
      ctx.lineWidth = 2.4;
      ctx.shadowColor = "rgba(22, 119, 255, 0.8)";
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.moveTo(mx + mw + 26, my - 6);
      ctx.lineTo(mx + mw + 26, yFloor);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(mx - 26, yFloor);
      ctx.lineTo(mx - 26, my + mh * 0.25);
      ctx.stroke();
      ctx.shadowBlur = 0;
    } else if (arch === 1) {
      // floating chrome torus + brushed panel
      const cx = W * (0.36 + rng() * 0.16), cy = H * 0.42;
      const rr = W * 0.13;
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2;
        const g = ctx.createLinearGradient(cx + Math.cos(a) * rr - 20, cy + Math.sin(a) * rr - 20, cx + Math.cos(a) * rr + 20, cy + Math.sin(a) * rr + 20);
        g.addColorStop(0, "#f1f5f9");
        g.addColorStop(0.5, "#8b98ad");
        g.addColorStop(1, "#2e3745");
        ctx.strokeStyle = g;
        ctx.lineWidth = 13;
        ctx.beginPath();
        ctx.arc(cx, cy, rr, a, a + 0.26);
        ctx.stroke();
      }
      ctx.strokeStyle = "rgba(22, 119, 255, 0.8)";
      ctx.lineWidth = 2;
      ctx.shadowColor = "rgba(22, 119, 255, 0.9)";
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(cx, cy, rr, Math.PI * 0.15, Math.PI * 0.75);
      ctx.stroke();
      ctx.shadowBlur = 0;
      slab3D(ctx, W * 0.68, H * 0.24, W * 0.16, H * 0.34, 18, ["#dfe6f0", "#8fa0b8"], ["#2c3548", "#0e1220"], 0.95);
    } else {
      // three architectural brushed slabs
      for (let i = 0; i < 3; i++) {
        const w2 = W * 0.13;
        const x = W * (0.22 + i * 0.2);
        const h2 = H * (0.34 + i * 0.1);
        slab3D(ctx, x, yFloor - h2, w2, h2, 20, ["#e6ecf5", "#9aa9bf"], ["#333d52", "#0d1120"], 1);
        ctx.fillStyle = "rgba(22, 119, 255, 0.9)";
        ctx.shadowColor = "rgba(22, 119, 255, 0.9)";
        ctx.shadowBlur = 12;
        ctx.fillRect(x + w2 / 2 - 1, yFloor - h2 - 10, 2, 8);
        ctx.shadowBlur = 0;
      }
    }
    // corner hairline frame
    ctx.strokeStyle = "rgba(255,255,255,0.10)";
    ctx.lineWidth = 1;
    ctx.strokeRect(24, 24, W - 48, H - 48);
    bokeh(ctx, rng, W, H, 18, "200, 220, 255");
    vignette(ctx, W, H, 0.6);
    grain(ctx, W, H, rng, 2200, 0.035);
  },

  /* 3D FINANCE — floating metallic coins, glass, energy ribbons */
  "finance-3d"(ctx, W, H, rng) {
    const arch = Math.floor(rng() * 3);
    const yFloor = H * (0.76 + rng() * 0.06);
    deepBackground(ctx, W, H, rng);
    reflectionFloor(ctx, W, yFloor, H - yFloor);
    bokeh(ctx, rng, W, H, 34);

    if (arch === 0) {
      // coin cascade across depth layers
      const n = 10 + Math.floor(rng() * 5);
      for (let i = 0; i < n; i++) {
        const depth = rng();
        coin3D(ctx, W * (0.08 + rng() * 0.84), H * (0.16 + rng() * 0.62), 16 + depth * 34, 0.32 + depth * 0.3, rng() > 0.3 ? "gold" : "silver", 0.35 + depth * 0.65);
      }
      slab3D(ctx, W * 0.62, yFloor - H * 0.3, W * 0.14, H * 0.3, 18, ["#dfe9ff", "#7d97d8"], ["#22345c", "#0a1226"], 0.9);
    } else if (arch === 1) {
      // coin tower + orbit ring
      const cx = W * 0.4;
      const base = yFloor - 8;
      for (let i = 0; i < 5; i++) {
        coin3D(ctx, cx + (rng() - 0.5) * 8, base - i * 34, 40 - i * 2, 0.34, i % 2 ? "gold" : "silver", 1 - i * 0.08);
      }
      ctx.strokeStyle = "rgba(120, 170, 255, 0.75)";
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.ellipse(cx, base - 68, W * 0.18, H * 0.1, -0.3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      coin3D(ctx, cx + W * 0.24, base - 68, 24, 0.3, "gold", 0.95);
      coin3D(ctx, cx - W * 0.22, base - 88, 18, 0.28, "silver", 0.8);
    } else {
      // glass orb centerpiece + coin scatter
      const cx = W * 0.52, cy = H * 0.42, r = H * 0.26;
      const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r);
      g.addColorStop(0, "rgba(190, 215, 255, 0.5)");
      g.addColorStop(0.5, "rgba(60, 110, 220, 0.30)");
      g.addColorStop(1, "rgba(10, 30, 80, 0.05)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(170, 200, 255, 0.7)";
      ctx.lineWidth = 1.6;
      ctx.stroke();
      for (let i = 0; i < 7; i++) {
        const a = rng() * Math.PI * 2;
        coin3D(ctx, cx + Math.cos(a) * (r + 30 + rng() * 90), cy + Math.sin(a) * (r * 0.8 + rng() * 60), 14 + rng() * 22, 0.3, rng() > 0.35 ? "gold" : "silver", 0.55 + rng() * 0.45);
      }
    }
    // energy ribbon
    const y0 = H * (0.2 + rng() * 0.15);
    lightTrail(ctx, [[0, y0], [W * 0.3, y0 - H * 0.1], [W * 0.62, y0 + H * 0.12], [W, y0 - H * 0.06]], "#4d94ff", 2.6, 0.75);
    vignette(ctx, W, H, 0.52);
    grain(ctx, W, H, rng);
  },

  /* MARKET TERMINAL — floating chart screens over a dark trading desk */
  "market-terminal"(ctx, W, H, rng) {
    const arch = Math.floor(rng() * 3);
    const yDesk = H * (0.8 + rng() * 0.04);
    ctx.fillStyle = "#040508";
    ctx.fillRect(0, 0, W, H);
    const amb = ctx.createRadialGradient(W * 0.5, yDesk, 0, W * 0.5, yDesk, H * 0.75);
    amb.addColorStop(0, "rgba(22, 119, 255, 0.14)");
    amb.addColorStop(1, "rgba(22, 119, 255, 0)");
    ctx.fillStyle = amb;
    ctx.fillRect(0, 0, W, H);
    // desk surface with perspective hairlines
    ctx.strokeStyle = "rgba(140, 170, 255, 0.07)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 6; i++) {
      const y = yDesk + ((H - yDesk) / 6) * i;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    if (arch === 0) {
      // big center screen, two satellites
      screenPanel(ctx, W * 0.3, H * 0.14, W * 0.4, H * 0.5, rng, (rng() - 0.5) * 0.05, 1);
      screenPanel(ctx, W * 0.06, H * 0.2, W * 0.2, H * 0.3, rng, -0.07, 0.85);
      screenPanel(ctx, W * 0.74, H * 0.24, W * 0.2, H * 0.28, rng, 0.08, 0.85);
    } else if (arch === 1) {
      // curved array of four
      const n = 4;
      for (let i = 0; i < n; i++) {
        const t = (i - (n - 1) / 2) / ((n - 1) / 2);
        const x = W / 2 + t * W * 0.26 - W * 0.09;
        const y = H * (0.2 + Math.abs(t) * 0.1);
        screenPanel(ctx, x, y, W * 0.18, H * 0.32, rng, t * 0.1, 0.92 - Math.abs(t) * 0.12);
      }
    } else {
      // one hero screen + floating sub-panels
      screenPanel(ctx, W * 0.18, H * 0.1, W * 0.44, H * 0.56, rng, (rng() - 0.5) * 0.04, 1);
      screenPanel(ctx, W * 0.68, H * 0.14, W * 0.24, H * 0.24, rng, 0.05, 0.9);
      screenPanel(ctx, W * 0.7, H * 0.48, W * 0.2, H * 0.2, rng, -0.04, 0.8);
    }
    // desk glow strip + reflection
    reflectionFloor(ctx, W, yDesk, H - yDesk);
    lightTrail(ctx, [[0, yDesk + 6], [W * 0.5, yDesk + 2], [W, yDesk + 6]], "#3b82f6", 1.6, 0.5);
    // horizon data-line behind screens
    lightTrail(ctx, [[0, H * 0.2], [W * 0.3, H * 0.14], [W * 0.7, H * 0.22], [W, H * 0.12]], "#1677ff", 1.4, 0.4);
    bokeh(ctx, rng, W, H, 26);
    vignette(ctx, W, H, 0.55);
    grain(ctx, W, H, rng);
  },
};

export interface BannerOptions {
  template: BannerTemplate;
  /** kept for API compatibility — the code is NO LONGER drawn into the
   *  artwork (P182 no-text rule); it only feeds the save/audit pipeline. */
  code?: string;
  partnerName?: string | null;
  commissionPct?: number | null;
  seed: number;
}

/** Render the TEXTLESS artwork → JPEG data URL (~150-350 KB). The website
 *  overlays the promo information as a separate HTML layer. */
export async function renderPartnerBanner(opts: BannerOptions): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = BANNER_W;
  canvas.height = BANNER_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("CANVAS_UNAVAILABLE");

  const rng = mulberry32(hashString(`${opts.template}:${opts.seed}`));
  PAINTERS[opts.template](ctx, BANNER_W, BANNER_H, rng);
  return canvas.toDataURL("image/jpeg", 0.92);
}

export function bannerFileName(code: string, template: string): string {
  return `inspiretrade-promo-${code.toLowerCase()}-${template}.jpg`;
}
