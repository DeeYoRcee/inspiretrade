/**
 * P124 — ORIGINAL animated chart-background library (15 scenes).
 *
 * Sourcing & licensing: every scene is ORIGINAL canvas-2D art drawn by code
 * in this file — no third-party videos, GIFs, images or fonts, so there is
 * nothing to license and nothing copyrighted (chartskin.com was inspected and
 * passed over: its assets are licensed media, and the phase brief prefers
 * original animations — this library is that). Zero network cost: scenes are
 * pure math, no assets to download, no video decoding.
 *
 * Performance contract (enforced by the renderer in AnimatedBg.tsx):
 *   • only the SELECTED scene ever runs (the others are data, not pixels);
 *   • one canvas, devicePixelRatio capped at 1 (backdrops don't need retina);
 *   • frame rate capped at 30fps;
 *   • the rAF loop pauses on document.hidden;
 *   • prefers-reduced-motion renders the static gradient only;
 *   • a CSS gradient div always sits behind the canvas as the fallback, so an
 *     unsupported device still shows the scene's colors.
 *
 * Chart compatibility: scenes draw dark, low-alpha art with the horizon of
 * the palette near-black — candles, grid, crosshair and price labels stay
 * fully readable (the layer's opacity is user-settable via bgOpacity).
 */

export interface AnimatedBgScene {
  /** unique picker id — always prefixed "anim:" */
  id: string;
  label: string;
  /** [base, mid, accent] — static gradient (fallback, thumbnails, reduced-motion) */
  colors: [string, string, string];
  /** (re)build per-size state — seeded, allocation-free at draw time */
  init(w: number, h: number): object;
  draw(ctx: CanvasRenderingContext2D, st: object, w: number, h: number, t: number): void;
}

const TAU = Math.PI * 2;

/** deterministic per-scene rng (mulberry32) — stable art across resizes */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function defineScene<T>(s: {
  id: string; label: string; colors: [string, string, string];
  init(w: number, h: number): T;
  draw(ctx: CanvasRenderingContext2D, st: T, w: number, h: number, t: number): void;
}): AnimatedBgScene {
  return s as unknown as AnimatedBgScene;
}

/** paint the scene's static gradient (reduced-motion + canvas-less fallback) */
export function paintStaticGradient(ctx: CanvasRenderingContext2D, colors: [string, string, string], w: number, h: number): void {
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, colors[0]);
  g.addColorStop(0.55, colors[1]);
  g.addColorStop(1, colors[2]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

// ----------------------------------------------------------- 15 scenes -----

// 1 — Deep Space: layered starfield with a slow parallax drift
export const deepSpace = defineScene<{
  stars: { x: number; y: number; r: number; layer: number; tw: number }[];
}>({
  id: "anim:deep-space", label: "Deep Space",
  colors: ["#040711", "#0a1226", "#141d38"],
  init(w, h) {
    const r = rng(11);
    const stars = Array.from({ length: 110 }, () => ({
      x: r() * w, y: r() * h, r: 0.4 + r() * 1.1, layer: Math.floor(r() * 3), tw: r() * TAU,
    }));
    return { stars };
  },
  draw(ctx, st, w, h, t) {
    const { stars } = st as { stars: { x: number; y: number; r: number; layer: number; tw: number }[] };
    ctx.fillStyle = "#040711";
    ctx.fillRect(0, 0, w, h);
    const neb = ctx.createRadialGradient(w * 0.72, h * 0.28, 0, w * 0.72, h * 0.28, Math.max(w, h) * 0.45);
    neb.addColorStop(0, "rgba(46,80,160,0.10)");
    neb.addColorStop(1, "rgba(46,80,160,0)");
    ctx.fillStyle = neb;
    ctx.fillRect(0, 0, w, h);
    for (const s of stars) {
      const speed = [2, 5, 9][s.layer];
      const x = (s.x - t * speed) % w;
      const px = x < 0 ? x + w : x;
      const a = 0.25 + 0.3 * (0.5 + 0.5 * Math.sin(t * 1.4 + s.tw));
      ctx.fillStyle = `rgba(210,224,255,${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(px, s.y, s.r, 0, TAU);
      ctx.fill();
    }
  },
});

// 2 — Blue Nebula: three slow deep-blue blobs merging and drifting
export const blueNebula = defineScene<Record<string, never>>({
  id: "anim:blue-nebula", label: "Blue Nebula",
  colors: ["#040a18", "#0a1c3a", "#12305e"],
  init() { return {}; },
  draw(ctx, _st, w, h, t) {
    ctx.fillStyle = "#040a18";
    ctx.fillRect(0, 0, w, h);
    const blobs: [number, number, number, string][] = [
      [0.30 + 0.06 * Math.sin(t * 0.11), 0.34 + 0.05 * Math.cos(t * 0.09), 0.52, "rgba(38,88,196,0.16)"],
      [0.66 + 0.05 * Math.cos(t * 0.08), 0.58 + 0.06 * Math.sin(t * 0.10), 0.46, "rgba(26,58,140,0.18)"],
      [0.50 + 0.07 * Math.sin(t * 0.07 + 2), 0.22 + 0.04 * Math.cos(t * 0.12 + 1), 0.38, "rgba(90,150,255,0.10)"],
    ];
    for (const [bx, by, br, col] of blobs) {
      const g = ctx.createRadialGradient(bx * w, by * h, 0, bx * w, by * h, br * Math.max(w, h));
      g.addColorStop(0, col);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
  },
});

// 3 — Purple Galaxy: rotating diagonal glow arms + dust specks
export const purpleGalaxy = defineScene<{ dust: { x: number; y: number; r: number; tw: number }[] }>({
  id: "anim:purple-galaxy", label: "Purple Galaxy",
  colors: ["#070312", "#170a2e", "#2b1560"],
  init(w, h) {
    const r = rng(23);
    return { dust: Array.from({ length: 70 }, () => ({ x: r() * w, y: r() * h, r: 0.3 + r() * 0.9, tw: r() * TAU })) };
  },
  draw(ctx, st, w, h, t) {
    const { dust } = st as { dust: { x: number; y: number; r: number; tw: number }[] };
    ctx.fillStyle = "#070312";
    ctx.fillRect(0, 0, w, h);
    const ang = t * 0.05;
    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    ctx.rotate(ang);
    for (const arm of [-0.5, 0.5]) {
      const g = ctx.createLinearGradient(0, 0, w * 0.9 * Math.cos(arm), w * 0.9 * Math.sin(arm));
      g.addColorStop(0, "rgba(150,90,255,0.12)");
      g.addColorStop(0.6, "rgba(90,50,190,0.07)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(-w, -h * 0.22, w * 2, h * 0.44);
    }
    const core = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.min(w, h) * 0.3);
    core.addColorStop(0, "rgba(190,140,255,0.10)");
    core.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = core;
    ctx.fillRect(-w, -h, w * 2, h * 2);
    ctx.restore();
    for (const d of dust) {
      ctx.fillStyle = `rgba(220,200,255,${(0.18 + 0.2 * (0.5 + 0.5 * Math.sin(t * 1.2 + d.tw))).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, TAU);
      ctx.fill();
    }
  },
});

// 4 — Dark Aurora: two waving teal curtains over a near-black sky
export const darkAurora = defineScene<Record<string, never>>({
  id: "anim:dark-aurora", label: "Dark Aurora",
  colors: ["#03090a", "#07211f", "#0b3a33"],
  init() { return {}; },
  draw(ctx, _st, w, h, t) {
    ctx.fillStyle = "#03090a";
    ctx.fillRect(0, 0, w, h);
    for (const [k, col] of [[0, "rgba(45,220,170,0.10)"], [1, "rgba(40,140,220,0.07)"]] as const) {
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += Math.max(8, w / 60)) {
        const y = h * (0.30 + 0.10 * k)
          + Math.sin(x * 0.006 + t * (0.5 + 0.16 * k)) * h * 0.09
          + Math.sin(x * 0.013 - t * 0.34) * h * 0.05;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      const g = ctx.createLinearGradient(0, h * 0.15, 0, h);
      g.addColorStop(0, col);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fill();
    }
  },
});

// 5 — Abstract Digital Waves: thin scrolling sine lines
export const digitalWaves = defineScene<Record<string, never>>({
  id: "anim:digital-waves", label: "Digital Waves",
  colors: ["#05060e", "#0a0f24", "#101a3c"],
  init() { return {}; },
  draw(ctx, _st, w, h, t) {
    ctx.fillStyle = "#05060e";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 6; i++) {
      const base = h * (0.22 + i * 0.12);
      const amp = h * (0.05 + 0.015 * i);
      ctx.beginPath();
      for (let x = 0; x <= w; x += Math.max(6, w / 90)) {
        const y = base
          + Math.sin(x * 0.008 + t * (0.7 + i * 0.12) + i * 1.7) * amp
          + Math.sin(x * 0.0021 - t * 0.3) * amp * 0.5;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      const a = 0.16 - i * 0.016;
      ctx.strokeStyle = `rgba(90,130,255,${a.toFixed(3)})`;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  },
});

// 6 — Neon Grid: a slow perspective grid with a gentle pulse
export const neonGrid = defineScene<Record<string, never>>({
  id: "anim:neon-grid", label: "Neon Grid",
  colors: ["#04050c", "#0a0f22", "#0f1a3a"],
  init() { return {}; },
  draw(ctx, _st, w, h, t) {
    ctx.fillStyle = "#04050c";
    ctx.fillRect(0, 0, w, h);
    const horizon = h * 0.62;
    const pulse = 0.10 + 0.05 * Math.sin(t * 0.9);
    ctx.strokeStyle = `rgba(70,110,255,${pulse.toFixed(3)})`;
    ctx.lineWidth = 1;
    for (let i = -14; i <= 14; i++) {
      ctx.beginPath();
      ctx.moveTo(w * 0.5 + i * w * 0.075, horizon);
      ctx.lineTo(w * 0.5 + i * w * 0.34, h);
      ctx.stroke();
    }
    for (let j = 1; j <= 9; j++) {
      const p = j / 9;
      const y = horizon + (h - horizon) * p * p;
      ctx.globalAlpha = 0.15 + 0.5 * p;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    const glow = ctx.createLinearGradient(0, 0, 0, horizon);
    glow.addColorStop(0, "rgba(60,100,255,0.05)");
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, horizon);
  },
});

// 7 — Cybernetic Particles: floating dots joined by faint links
export const cyberParticles = defineScene<{ pts: { x: number; y: number; vx: number; vy: number }[] }>({
  id: "anim:cyber-particles", label: "Cyber Particles",
  colors: ["#04060b", "#0a0d1c", "#141b36"],
  init(w, h) {
    const r = rng(37);
    return { pts: Array.from({ length: 34 }, () => ({
      x: r() * w, y: r() * h, vx: (r() - 0.5) * 9, vy: (r() - 0.5) * 9,
    })) };
  },
  draw(ctx, st, w, h, t) {
    const { pts } = st as { pts: { x: number; y: number; vx: number; vy: number }[] };
    ctx.fillStyle = "#04060b";
    ctx.fillRect(0, 0, w, h);
    // drift from the seeded base positions (no state mutation of the seed)
    const P = pts.map((p, i) => ({
      x: (p.x + p.vx * t + w) % w,
      y: (p.y + p.vy * t + Math.sin(t * 0.6 + i) * 4 + h) % h,
    }));
    ctx.strokeStyle = "rgba(70,190,255,0.07)";
    for (let i = 0; i < P.length; i++) {
      for (let j = i + 1; j < P.length; j++) {
        const dx = P[i].x - P[j].x, dy = P[i].y - P[j].y;
        if (dx * dx + dy * dy < 90 * 90) {
          ctx.beginPath();
          ctx.moveTo(P[i].x, P[i].y);
          ctx.lineTo(P[j].x, P[j].y);
          ctx.stroke();
        }
      }
    }
    for (const p of P) {
      ctx.fillStyle = "rgba(110,200,255,0.35)";
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.4, 0, TAU);
      ctx.fill();
    }
  },
});

// 8 — Blue Liquid Flow: morphing layered blobs
export const liquidFlow = defineScene<Record<string, never>>({
  id: "anim:liquid-flow", label: "Blue Liquid Flow",
  colors: ["#020610", "#071a33", "#0c2c55"],
  init() { return {}; },
  draw(ctx, _st, w, h, t) {
    ctx.fillStyle = "#020610";
    ctx.fillRect(0, 0, w, h);
    for (const [k, col] of [[0, "rgba(30,90,190,0.13)"], [1, "rgba(20,60,140,0.15)"], [2, "rgba(60,140,240,0.08)"]] as const) {
      ctx.beginPath();
      for (let x = 0; x <= w; x += Math.max(6, w / 70)) {
        const y = h * (0.45 + 0.16 * k)
          + Math.sin(x * 0.005 + t * (0.45 + 0.1 * k) + k * 2.1) * h * 0.12
          + Math.sin(x * 0.011 - t * 0.28 - k) * h * 0.06;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
    }
  },
});

// 9 — Purple Energy: pulsing core + two orbiting arcs
export const purpleEnergy = defineScene<Record<string, never>>({
  id: "anim:purple-energy", label: "Purple Energy",
  colors: ["#060312", "#150a2c", "#231040"],
  init() { return {}; },
  draw(ctx, _st, w, h, t) {
    ctx.fillStyle = "#060312";
    ctx.fillRect(0, 0, w, h);
    const cx = w * 0.5, cy = h * 0.5;
    const pulse = 0.5 + 0.5 * Math.sin(t * 0.8);
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.min(w, h) * (0.30 + 0.06 * pulse));
    g.addColorStop(0, `rgba(150,80,255,${(0.10 + 0.05 * pulse).toFixed(3)})`);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = `rgba(190,140,255,${(0.12 + 0.08 * pulse).toFixed(3)})`;
    ctx.lineWidth = 1.2;
    for (const [rr, sp, off] of [[0.28, 0.5, 0], [0.4, -0.35, 2.2]] as const) {
      ctx.beginPath();
      ctx.arc(cx, cy, Math.min(w, h) * rr, t * sp + off, t * sp + off + Math.PI * 1.2);
      ctx.stroke();
    }
  },
});

// 10 — Dark Ocean: slow deep-blue swells at the bottom
export const darkOcean = defineScene<Record<string, never>>({
  id: "anim:dark-ocean", label: "Dark Ocean",
  colors: ["#020810", "#04202e", "#073a4d"],
  init() { return {}; },
  draw(ctx, _st, w, h, t) {
    ctx.fillStyle = "#020810";
    ctx.fillRect(0, 0, w, h);
    for (const [k, col] of [[0, "rgba(20,110,150,0.10)"], [1, "rgba(14,70,110,0.13)"], [2, "rgba(8,40,70,0.16)"]] as const) {
      ctx.beginPath();
      for (let x = 0; x <= w; x += Math.max(6, w / 70)) {
        const y = h * (0.62 + 0.12 * k)
          + Math.sin(x * 0.004 + t * (0.35 + 0.08 * k) + k * 2.4) * h * 0.05
          + Math.sin(x * 0.009 - t * 0.22) * h * 0.03;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
    }
  },
});

// 11 — Golden Particles: warm specks drifting upward
export const goldenParticles = defineScene<{ ps: { x: number; y: number; s: number; sp: number; tw: number }[] }>({
  id: "anim:golden-particles", label: "Golden Particles",
  colors: ["#0a0703", "#171105", "#241a06"],
  init(w, h) {
    const r = rng(53);
    return { ps: Array.from({ length: 60 }, () => ({
      x: r() * w, y: r() * h, s: 0.5 + r() * 1.2, sp: 4 + r() * 10, tw: r() * TAU,
    })) };
  },
  draw(ctx, st, w, h, t) {
    const { ps } = st as { ps: { x: number; y: number; s: number; sp: number; tw: number }[] };
    ctx.fillStyle = "#0a0703";
    ctx.fillRect(0, 0, w, h);
    for (const p of ps) {
      const y = (p.y - t * p.sp) % h;
      const yy = y < 0 ? y + h : y;
      const a = 0.14 + 0.26 * (0.5 + 0.5 * Math.sin(t * 1.6 + p.tw));
      ctx.fillStyle = `rgba(255,196,84,${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x + Math.sin(t * 0.4 + p.tw) * 6, yy, p.s, 0, TAU);
      ctx.fill();
    }
  },
});

// 12 — Matrix Rain: faint falling glyph columns (abstract dashes, subtle)
export const matrixRain = defineScene<{ cols: { x: number; seg: number; sp: number; off: number; len: number }[] }>({
  id: "anim:matrix-rain", label: "Matrix Rain",
  colors: ["#020503", "#04140a", "#062412"],
  init(w, _h) {
    const r = rng(71);
    const n = Math.max(14, Math.floor(w / 34));
    return { cols: Array.from({ length: n }, (_, i) => ({
      x: (i + 0.5) * (w / n), seg: 10, sp: 26 + r() * 46, off: r() * 400, len: 4 + Math.floor(r() * 7),
    })) };
  },
  draw(ctx, st, w, h, t) {
    ctx.fillStyle = "#020503";
    ctx.fillRect(0, 0, w, h);
    for (const c of (st as { cols: { x: number; seg: number; sp: number; off: number; len: number }[] }).cols) {
      const head = ((t * c.sp + c.off) % (h + 240)) - 120;
      for (let k = 0; k < c.len; k++) {
        const y = head - k * c.seg;
        if (y < -c.seg || y > h + c.seg) continue;
        const a = (k === 0 ? 0.34 : 0.22 - k * (0.2 / c.len));
        ctx.fillStyle = `rgba(70,230,140,${Math.max(0, a).toFixed(3)})`;
        ctx.fillRect(c.x - 1.5, y, 3, c.seg * 0.55);
      }
    }
  },
});

// 13 — Minimal Moving Gradient: one slow diagonal color drift
export const softGradient = defineScene<Record<string, never>>({
  id: "anim:soft-gradient", label: "Minimal Gradient",
  colors: ["#060810", "#0b0f1e", "#121830"],
  init() { return {}; },
  draw(ctx, _st, w, h, t) {
    const ang = t * 0.06;
    const cx = w * (0.5 + 0.1 * Math.sin(t * 0.1));
    const cy = h * (0.5 + 0.1 * Math.cos(t * 0.08));
    const dx = Math.cos(ang) * w, dy = Math.sin(ang) * h;
    const g = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
    g.addColorStop(0, "#060810");
    g.addColorStop(0.5, "#0d1226");
    g.addColorStop(1, "#151d3c");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  },
});

// 14 — Futuristic Circuit Lines: seeded traces with traveling light dots
export const circuitLines = defineScene<{ traces: { pts: { x: number; y: number }[]; phase: number; speed: number }[] }>({
  id: "anim:circuit-lines", label: "Circuit Lines",
  colors: ["#03050a", "#08101e", "#0c1a30"],
  init(w, h) {
    const r = rng(97);
    const traces = Array.from({ length: 9 }, () => {
      const pts: { x: number; y: number }[] = [];
      let x = r() * w, y = r() * h;
      pts.push({ x, y });
      for (let s = 0; s < 4; s++) {
        if (r() < 0.5) x = Math.max(4, Math.min(w - 4, x + (r() - 0.5) * w * 0.5));
        else y = Math.max(4, Math.min(h - 4, y + (r() - 0.5) * h * 0.4));
        pts.push({ x, y });
      }
      return { pts, phase: r(), speed: 0.05 + r() * 0.1 };
    });
    return { traces };
  },
  draw(ctx, st, w, h, t) {
    ctx.fillStyle = "#03050a";
    ctx.fillRect(0, 0, w, h);
    const { traces } = st as { traces: { pts: { x: number; y: number }[]; phase: number; speed: number }[] };
    ctx.strokeStyle = "rgba(60,140,220,0.10)";
    ctx.lineWidth = 1;
    for (const tr of traces) {
      ctx.beginPath();
      tr.pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
      // traveling light along the trace
      const total = tr.pts.length - 1;
      const pos = ((t * tr.speed + tr.phase) % 1) * total;
      const i = Math.min(total - 1, Math.floor(pos));
      const f = pos - i;
      const a = tr.pts[i], b = tr.pts[i + 1];
      const x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f;
      ctx.fillStyle = "rgba(120,200,255,0.5)";
      ctx.beginPath();
      ctx.arc(x, y, 1.8, 0, TAU);
      ctx.fill();
    }
  },
});

// 15 — Midnight Cosmic Dust: slow dust + soft vignette shimmer
export const cosmicDust = defineScene<{ dust: { x: number; y: number; s: number; sp: number; ph: number }[] }>({
  id: "anim:cosmic-dust", label: "Cosmic Dust",
  colors: ["#050409", "#0c0a1c", "#171336"],
  init(w, h) {
    const r = rng(131);
    return { dust: Array.from({ length: 90 }, () => ({
      x: r() * w, y: r() * h, s: 0.4 + r() * 1.0, sp: 2 + r() * 7, ph: r() * TAU,
    })) };
  },
  draw(ctx, st, w, h, t) {
    const { dust } = st as { dust: { x: number; y: number; s: number; sp: number; ph: number }[] };
    ctx.fillStyle = "#050409";
    ctx.fillRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w * 0.3, h * 0.7, 0, w * 0.3, h * 0.7, Math.max(w, h) * 0.5);
    g.addColorStop(0, `rgba(90,70,190,${(0.07 + 0.03 * Math.sin(t * 0.4)).toFixed(3)})`);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (const p of dust) {
      const x = (p.x + Math.sin(t * 0.22 + p.ph) * 8 + w) % w;
      const y = (p.y - t * p.sp + h) % h;
      const a = 0.10 + 0.2 * (0.5 + 0.5 * Math.sin(t * 1.1 + p.ph));
      ctx.fillStyle = `rgba(200,190,255,${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, y, p.s, 0, TAU);
      ctx.fill();
    }
  },
});

/** THE LIBRARY — order matches the phase brief's suggested themes. */
export const ANIMATED_BGS: AnimatedBgScene[] = [
  deepSpace, blueNebula, purpleGalaxy, darkAurora, digitalWaves,
  neonGrid, cyberParticles, liquidFlow, purpleEnergy, darkOcean,
  goldenParticles, matrixRain, softGradient, circuitLines, cosmicDust,
];

export const ANIMATED_BG_PREFIX = "anim:";

export function isAnimatedBg(id: string | undefined | null): boolean {
  return typeof id === "string" && id.startsWith(ANIMATED_BG_PREFIX);
}

export function getAnimatedBg(id: string): AnimatedBgScene | null {
  return ANIMATED_BGS.find((s) => s.id === id) ?? null;
}
