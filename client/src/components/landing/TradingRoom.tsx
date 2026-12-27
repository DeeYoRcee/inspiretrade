import { useEffect, useMemo, useRef, useState } from "react";

/* P260 — CINEMATIC TRADING ROOM hero (rebuild to match the approved reference).
   Base = a high-quality cinematic 3D-rendered room asset (desk + three big
   monitors + chair + window with a realistic Earth + decorated tree + gifts +
   floor reflections) occupying the RIGHT ~60% of the hero. On top of it sit
   INDEPENDENT animated layers:
   - twinkling tree lights (staggered, warm gold / white / emerald accents)
   - a live mini candle-chart overlay on the left monitor (canvas, subtle)
   - a slow screen shimmer on the monitors
   The headline column keeps a black gradient so text never interferes.
   Reduced motion: static scene, lights stay lit, no shimmer/snow. */

const ROOM_IMG = "/img/trading-room.png";

/* light positions relative to the scene box (%), sampled around the tree cone */
function treeLights(): { x: number; y: number; c: string; d: number; dur: number; s: number }[] {
  const spots: [number, number][] = [
    [86.6, 13], [87.4, 17], [86.0, 21], [87.6, 25], [85.8, 29], [87.2, 33],
    [86.2, 37], [88.0, 41], [86.4, 45], [87.8, 49], [86.0, 53], [88.2, 57],
    [86.6, 61], [88.4, 65], [86.2, 69], [88.0, 73], [86.8, 77], [88.6, 81],
    [87.0, 85], [88.8, 88], [85.2, 19], [89.4, 35], [84.8, 49], [89.8, 63],
    [85.0, 77], [87.4, 91], [90.6, 27], [83.8, 55], [90.2, 71],
  ];
  const cols = ["#f5c86a", "#ffe9b8", "#f7f7f7", "#34d399"];
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  return spots.map(([x, y]) => {
    const c = rnd();
    return {
      x, y,
      c: c < 0.52 ? cols[0] : c < 0.78 ? cols[1] : c < 0.92 ? cols[2] : cols[3],
      d: +(rnd() * 3.6).toFixed(2),
      dur: +(2.3 + rnd() * 3.4).toFixed(2),
      s: +(2.4 + rnd() * 1.6).toFixed(1),
    };
  });
}

/* P267 — LIVE TRADING TERMINAL inside the room's monitor. One full-scene
   canvas: each frame it maps the cover-crop of the room asset (so the chart
   sticks to the monitor at ANY viewport size), then redraws ONLY the monitor
   screen rect — grid, candles (a live candle random-walks and commits),
   volume bars, dashed current-price line. Restrained green/red, premium dark
   terminal look. rAF pauses when the hero is offscreen (IntersectionObserver)
   and when the tab is hidden (rAF semantics). Reduced motion = one static
   frame. */
const IMG_W = 2048, IMG_H = 1152;
/* monitor candle area rect in IMAGE coordinates — the TOP-RIGHT screen of the
   2048x1152 asset (clear of the headline tail); its right-side data ladder
   stays visible for a real terminal look */
const MON = { x: 503, y: 230, w: 212, h: 194 };

function MonitorLive({ reduced }: { reduced: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const heroVisible = useRef(true);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const resize = () => {
      cv.width = Math.floor(cv.clientWidth * dpr);
      cv.height = Math.floor(cv.clientHeight * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(cv);
    const io = new IntersectionObserver((es) => { heroVisible.current = es[0]?.isIntersecting ?? true; }, { threshold: 0.02 });
    io.observe(cv);

    // seeded candle history (deterministic first paint)
    let price = 58;
    const mk = () => {
      const o = price;
      const c = o + (Math.random() - 0.42) * 7 + 0.8;
      price = c;
      return { o, c, hi: Math.max(o, c) + Math.random() * 2.4, lo: Math.min(o, c) - Math.random() * 2.4, v: 0.25 + Math.random() * 0.75 };
    };
    const cds = Array.from({ length: 15 }, mk);
    const N = 15;
    let raf = 0;
    let last = performance.now();
    let acc = 0; // candle commit timer
    const COMMIT_MS = 1400;

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (!heroVisible.current || document.hidden) return;
      const cw = cv.width, ch = cv.height;
      // cover-crop mapping (object-fit: cover; object-position: LEFT bottom)
      const scale = Math.max(cw / IMG_W, ch / IMG_H);
      const dispW = IMG_W * scale, dispH = IMG_H * scale;
      const offX = 0; // left-anchored
      const offY = ch - dispH; // bottom-anchored (top crops first)
      const mx = (MON.x * scale) + offX, my = (MON.y * scale) + offY;
      const mw = MON.w * scale, mh = MON.h * scale;

      // live candle random walk
      acc += dt * 1000;
      const live = cds[N - 1];
      live.c += (Math.random() - 0.48) * 22 * dt;
      live.c = Math.min(Math.max(live.c, live.lo - 1), live.hi + 1);
      live.hi = Math.max(live.hi, live.c);
      live.lo = Math.min(live.lo, live.c);
      live.v = Math.min(1, live.v + dt * 0.18);
      if (acc >= COMMIT_MS) {
        acc = 0;
        const o = live.c;
        const c = o + (Math.random() - 0.42) * 7 + 0.8;
        cds.push({ o, c, hi: Math.max(o, c) + Math.random() * 2.4, lo: Math.min(o, c) - Math.random() * 2.4, v: 0.25 });
        cds.shift();
        price = c;
      }

      ctx.clearRect(mx - 2 * dpr, my - 2 * dpr, mw + 4 * dpr, mh + 4 * dpr);
      // terminal backdrop + frame
      ctx.fillStyle = "rgba(4, 8, 6, 0.86)";
      ctx.fillRect(mx, my, mw, mh);
      ctx.strokeStyle = "rgba(52, 211, 153, 0.14)";
      ctx.lineWidth = dpr;
      ctx.strokeRect(mx + 0.5 * dpr, my + 0.5 * dpr, mw - dpr, mh - dpr);
      // grid
      ctx.strokeStyle = "rgba(80, 128, 105, 0.13)";
      ctx.lineWidth = 1;
      for (let g = 1; g < 5; g++) {
        const gy = my + (mh * 0.72) * (g / 5);
        ctx.beginPath(); ctx.moveTo(mx + 2, gy); ctx.lineTo(mx + mw - 2, gy); ctx.stroke();
      }
      // candles + volume
      const chartH = mh * 0.72;
      const volH = mh * 0.2;
      const bw = (mw - 10 * dpr) / N;
      const yOf = (v: number) => my + chartH - ((v - 30) / 60) * chartH;
      for (let i = 0; i < N; i++) {
        const cd = cds[i];
        const x = mx + 5 * dpr + (i + 0.5) * bw;
        const up = cd.c >= cd.o;
        const yA = Math.min(yOf(cd.o), yOf(cd.c));
        const hC = Math.max(1.5 * dpr, Math.abs(yOf(cd.c) - yOf(cd.o)));
        ctx.strokeStyle = up ? "rgba(52, 211, 153, 0.85)" : "rgba(220, 38, 38, 0.6)";
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x, yOf(cd.hi)); ctx.lineTo(x, yOf(cd.lo)); ctx.stroke();
        ctx.fillStyle = up ? (i === N - 1 ? "#34d399" : "rgba(16, 185, 129, 0.92)") : "rgba(153, 27, 27, 0.8)";
        ctx.fillRect(x - bw * 0.32, yA, Math.max(1.6 * dpr, bw * 0.55), hC);
        // volume
        ctx.fillStyle = up ? "rgba(52, 211, 153, 0.22)" : "rgba(220, 38, 38, 0.16)";
        ctx.fillRect(x - bw * 0.32, my + mh - volH * cd.v - 2 * dpr, Math.max(1.6 * dpr, bw * 0.55), volH * cd.v);
      }
      // dashed current-price line
      const py = yOf(cds[N - 1].c);
      ctx.setLineDash([4 * dpr, 3 * dpr]);
      ctx.strokeStyle = "rgba(110, 231, 183, 0.55)";
      ctx.beginPath(); ctx.moveTo(mx + 2, py); ctx.lineTo(mx + mw - 2, py); ctx.stroke();
      ctx.setLineDash([]);
      // slim current-price chip at the right edge of the screen
      ctx.fillStyle = "rgba(110, 231, 183, 0.92)";
      ctx.fillRect(mx + mw - 19 * dpr, py - 3.6 * dpr, 17 * dpr, 7.2 * dpr);
      ctx.fillStyle = "#04241a";
      ctx.font = `${5.6 * dpr}px ui-monospace, monospace`;
      ctx.fillText(cds[N - 1].c.toFixed(1), mx + mw - 18 * dpr, py + 2 * dpr);
    };
    if (reduced) {
      // one static frame
      const paint = (t?: number) => { last = performance.now(); draw(t ?? performance.now()); cancelAnimationFrame(raf); };
      raf = requestAnimationFrame(paint);
    } else {
      raf = requestAnimationFrame(draw);
    }
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); };
  }, [reduced]);
  return <canvas ref={ref} className="absolute inset-0 h-full w-full" aria-hidden />;
}

export default function TradingRoom({ reduced }: { reduced: boolean }) {
  const lights = useMemo(treeLights, []);
  const [loaded, setLoaded] = useState(false);
  const nearRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const img = new Image();
    img.src = ROOM_IMG;
    img.onload = () => setLoaded(true);
  }, []);

  /* subtle mouse parallax: the scene shifts a few px (transform-only) */
  useEffect(() => {
    const el = nearRef.current;
    if (!el || reduced) return;
    if (typeof window === "undefined" || !window.matchMedia?.("(hover: hover) and (pointer: fine)").matches) return;
    const move = (e: MouseEvent) => {
      const r = el.getBoundingClientRect();
      const dx = (e.clientX - r.left) / r.width - 0.5;
      const dy = (e.clientY - r.top) / r.height - 0.5;
      el.style.transform = `translate(${dx * -8}px, ${dy * -5}px)`;
    };
    const reset = () => { el.style.transform = ""; };
    window.addEventListener("mousemove", move, { passive: true });
    return () => { window.removeEventListener("mousemove", move); reset(); };
  }, [reduced]);

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none">
      {/* the cinematic room — right ~60%, bottom-anchored like the reference */}
      <div ref={nearRef} className="absolute bottom-0 right-0 h-[92%] w-[88%] will-change-transform transition-transform duration-700 ease-out">
        <img
          src={ROOM_IMG}
          alt=""
          draggable={false}
          className={`absolute inset-0 h-full w-full object-cover object-left-bottom transition-opacity duration-700 ${loaded ? "opacity-100" : "opacity-0"}`}
        />
        {/* blend the asset's left edge into the page black */}
        <div className="absolute inset-y-0 left-0 w-[38%] bg-gradient-to-r from-[#050505] via-[#050505]/75 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-1/5 bg-gradient-to-t from-[#050505] to-transparent" />

        {/* twinkling tree lights over the tree region of the asset */}
        {loaded && lights.map((l, i) => (
          <span key={i} className="absolute rounded-full"
            style={{
              left: `${l.x}%`, top: `${l.y}%`,
              width: l.s, height: l.s,
              background: l.c,
              boxShadow: `0 0 ${l.s * 2.2}px ${l.c}`,
              opacity: reduced ? 0.95 : undefined,
              animation: reduced ? undefined : `tl-twinkle ${l.dur}s ease-in-out ${l.d}s infinite`,
            }} />
        ))}

        {/* P267 — the live trading terminal renders INSIDE the monitor screen
            (image-coordinate mapping, so it hugs the monitor at any viewport) */}
        {loaded && <MonitorLive reduced={reduced} />}

        {/* gentle emerald ambience around the desk + warm glow at the tree */}
        <div className="absolute left-[1%] bottom-[14%] h-[30%] w-[34%] rounded-full bg-emerald-500/[0.07] blur-3xl" />
        <div className="absolute right-[1%] bottom-[12%] h-[52%] w-[26%] rounded-full bg-amber-400/[0.06] blur-3xl" />
      </div>

      {/* subtle snow across the whole hero (few, slow, motion-safe only) */}
      {!reduced && Array.from({ length: 12 }, (_, i) => (
        <span key={i} className="absolute h-1 w-1 rounded-full bg-white/25"
          style={{ left: `${(i * 83) % 100}%`, animation: `tr-snow ${10 + (i % 5) * 2.8}s linear ${(i % 6) * 1.9}s infinite` }} />
      ))}
    </div>
  );
}
