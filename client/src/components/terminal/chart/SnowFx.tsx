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

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

export function SnowFx({ active, bottom = 0, getKind, getChart, getSeries, getBars }: SnowFxProps): null | JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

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
              const capH = Math.max(1.6, Math.min(3.2, barSpacing * 0.34));
              const from = Math.max(0, Math.ceil(range.from));
              const to = Math.min(bars.length - 1, Math.floor(range.to) + 1);
              ctx.fillStyle = "rgba(255,255,255,0.92)";
              for (let i = from; i <= to; i++) {
                const b = bars[i];
                if (!b) continue;
                const x = ts.timeToCoordinate(b.time as unknown as Time);
                if (x == null) continue;
                const y = series.priceToCoordinate(Math.max(b.open, b.close));
                if (y == null) continue;
                const w = Math.min(barSpacing + 2.5, 15);
                roundRect(ctx, x - w / 2, y - capH - 0.5, w, capH, Math.min(2.2, capH / 2));
                ctx.fill();
                // soft rounded-corner hint on the body's top edge
                ctx.fillStyle = "rgba(255,255,255,0.35)";
                roundRect(ctx, x - w / 2, y - 1.5, w, 1.5, 0.8);
                ctx.fill();
                ctx.fillStyle = "rgba(255,255,255,0.92)";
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
