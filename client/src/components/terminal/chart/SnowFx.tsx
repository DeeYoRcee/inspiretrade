/**
 * SnowFx — P249 item 3: the "Snow" chart theme FX overlay.
 *
 * lightweight-charts cannot draw rounded candle corners or snow caps
 * natively, so this canvas overlay rides ABOVE the chart and recomputes
 * every frame from the LIVE chart refs (timeToCoordinate / priceToCoordinate
 * / barSpacing) — caps stay glued to the bodies across zoom, scroll, pan and
 * live price updates. The snow layer is pointer-events:none (mouse/touch
 * reach the chart untouched), scales to the device (fewer flakes on coarse
 * pointers / small screens), and falls still entirely when the user has
 * "reduce motion" enabled (caps stay, flakes go). It only mounts while the
 * Snow theme is selected — no other theme, indicator or drawing tool is
 * affected.
 */
import { useEffect, useRef } from "react";
import type { IChartApi, Time } from "lightweight-charts";
import type { Bar } from "@shared/terminal";

export interface SnowFxProps {
  active: boolean;
  /** bottom inset so the overlay covers exactly the main pane */
  bottom?: number;
  /** live main-series kind — caps only draw on candle-style charts */
  getKind: () => string;
  getChart: () => IChartApi | null;
  getSeries: () => unknown | null;
  getBars: () => Bar[];
}

/**
 * drawSnowCap — P251 §2 (owner): a REALISTIC snow cap on the candle body.
 * Deterministic per-bar seeding (sin-based hash of the bar index) keeps the
 * bumps stable frame-to-frame — no flicker. Layered look: a soft ice-blue
 * shadow slab where the cap meets the body, a bright white base, 2–4 uneven
 * rounded bumps piling on top, and one tiny glint. Zoomed-out charts (bar
 * spacing below ~3px) degrade to a thin snow line instead of mush.
 */
function drawSnowCap(ctx: CanvasRenderingContext2D, x: number, yTop: number, barSpacing: number, barIndex: number, depth: number): void {
  if (barSpacing < 3) {
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.fillRect(x - barSpacing / 2 - 0.5, yTop - 1.2, barSpacing + 1, 1.2);
    return;
  }
  const half = Math.min(barSpacing / 2 + 0.8, 8) + Math.min(2.2, depth * 0.28); // deep piles overhang
  const capH = Math.max(1.4, Math.min(depth, 8));
  const rnd = (n: number) => {
    const v = Math.sin(barIndex * 12.9898 + n * 78.233) * 43758.5453;
    return v - Math.floor(v); // 0…1, stable per bar
  };

  // 1) ice shadow where the cap meets the body
  ctx.fillStyle = "rgba(148,196,234,0.35)";
  ctx.fillRect(x - half, yTop - 0.8, half * 2, 1.6);

  // 2) bright base slab with rounded corners
  ctx.fillStyle = "rgba(255,255,255,0.95)";
  ctx.beginPath();
  ctx.moveTo(x - half + 1, yTop);
  ctx.lineTo(x - half + 1, yTop - capH * 0.55);
  ctx.arcTo(x - half + 1, yTop - capH * 0.55 - 1, x - half + 2.4, yTop - capH * 0.55 - 1, 1.4);
  ctx.lineTo(x + half - 2.4, yTop - capH * 0.55 - 1);
  ctx.arcTo(x + half - 1, yTop - capH * 0.55 - 1, x + half - 1, yTop - capH * 0.55, 1.4);
  ctx.lineTo(x + half - 1, yTop);
  ctx.closePath();
  ctx.fill();

  // 3) uneven piled bumps (2–4) — wider ones first, small ones cresting
  const bumps = 2 + Math.round(rnd(1) * 2) + (depth > 4.5 ? 1 : 0); // thicker pile = more bumps
  for (let k = 0; k < bumps; k++) {
    const off = (rnd(k + 2) * 1.6 - 0.8) * half; // horizontal scatter
    const r = half * (0.34 + rnd(k + 3) * 0.3) * (k === 0 ? 1 : 0.8);
    ctx.beginPath();
    ctx.arc(x + off, yTop - capH * 0.5 - r * 0.55, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,255,255,${0.88 + rnd(k + 9) * 0.1})`;
    ctx.fill();
  }

  // 4) a single tiny glint on the tallest bump (only on wide candles)
  if (barSpacing >= 6) {
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.beginPath();
    ctx.arc(x + (rnd(4) * 1.2 - 0.6) * half, yTop - capH * 0.5 - half * 0.52, Math.max(0.5, barSpacing * 0.06), 0, Math.PI * 2);
    ctx.fill();
  }
}

export function SnowFx({ active, bottom = 0, getKind, getChart, getSeries, getBars }: SnowFxProps): null | JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // P252 — per-bar accumulated snow: bar index → { body-top y, depth px }
  const snowRef = useRef<Map<number, { top: number; depth: number }>>(new Map());

  useEffect(() => {
    if (!active) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    const parent = canvas?.parentElement;
    if (!canvas || !ctx || !parent) return;

    let disposed = false;
    let raf = 0;
    let W = 0;
    let H = 0;
    const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const coarse = typeof window.matchMedia === "function" && (window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 640);
    const FLAKES = reduced ? 0 : coarse ? 14 : 42;

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      W = parent.clientWidth;
      H = parent.clientHeight;
      canvas.width = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round(H * dpr));
      canvas.style.width = `${W}px`;
      canvas.style.height = `${H}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(parent);

    interface Flake { x: number; y: number; r: number; vy: number; sway: number; phase: number; a: number }
    const flakes: Flake[] = Array.from({ length: FLAKES }, () => ({
      x: Math.random(), y: Math.random(),
      r: 0.8 + Math.random() * 1.6,
      vy: 12 + Math.random() * 26, // px per second — slow drift
      sway: 4 + Math.random() * 12,
      phase: Math.random() * Math.PI * 2,
      a: 0.22 + Math.random() * 0.4,
    }));

    let last = performance.now();
    let t = 0;
    const frame = (now: number) => {
      if (disposed) return;
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (document.hidden) return;
      ctx.clearRect(0, 0, W, H);

      // ---- white snow caps on the candle bodies ----
      const kind = getKind();
      const capsOn = kind === "candle" || kind === "hollow";
      if (capsOn) {
        const chart = getChart();
        const series = getSeries() as { priceToCoordinate: (p: number) => number | null } | null;
        const bars = getBars();
        if (chart && series && bars.length) {
          try {
            const ts = chart.timeScale();
            const range = ts.getVisibleLogicalRange();
            if (range) {
              const barSpacing = ts.options().barSpacing ?? 6;
              const from = Math.max(0, Math.ceil(range.from));
              const to = Math.min(bars.length - 1, Math.floor(range.to) + 1);
              // P252 (owner) — ACCUMULATING snow: every closed bar piles up
              // more snow over time (~1.15px per second up to a thick cap);
              // when the body's top RISES (a bull move under the pile) the
              // snow is knocked off and starts gathering again.
              const snow = snowRef.current;
              if (snow.size > 1500) snow.clear(); // series rebuild safety
              for (let i = from; i <= to; i++) {
                const b = bars[i];
                if (!b) continue;
                const x = ts.timeToCoordinate(b.time as unknown as Time);
                if (x == null) continue;
                const y = series.priceToCoordinate(Math.max(b.open, b.close));
                if (y == null) continue;
                const st = snow.get(i);
                if (!st || Math.abs(st.top - y) > 0.6) {
                  snow.set(i, { top: y, depth: 1.4 });
                } else {
                  st.depth = Math.min(7.5, st.depth + dt * 1.15);
                  st.top = y;
                }
                drawSnowCap(ctx, x, y, barSpacing, i, snow.get(i)!.depth);
              }
            }
          } catch { /* chart torn down mid-frame — next frame retries */ }
        }
      }

      // ---- slow semi-transparent snowfall ----
      if (FLAKES > 0) {
        t += dt;
        for (const f of flakes) {
          f.y += (f.vy * dt) / Math.max(1, H);
          if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); }
          const x = (f.x + Math.sin(t * 0.7 + f.phase) * f.sway / Math.max(1, H)) * W;
          const y = f.y * H;
          ctx.beginPath();
          ctx.arc(x, y, f.r, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255,255,255,${f.a})`;
          ctx.fill();
        }
      }
    };
    raf = requestAnimationFrame(frame);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [active, getKind, getChart, getSeries, getBars]);

  if (!active) return null;
  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-0 z-[12]"
      style={{ pointerEvents: "none", bottom: `${bottom}px` }}
    />
  );
}
