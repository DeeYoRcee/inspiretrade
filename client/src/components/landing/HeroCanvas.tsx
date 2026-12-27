import { useEffect, useRef } from "react";

/* P258 — hero background: ONE <canvas>, ONE rAF loop. Replaces the looping
   wave <video> + the chrome-ball SVG (heavy decode/composite on weak devices).
   Everything (waves, particles, candle cluster) draws here. DPR capped at 1.5,
   counts scale down on small screens, the loop pauses when the hero is
   off-screen or the tab is hidden. Zero React state per frame. */
export default function HeroCanvas({ reduced }: { reduced: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;

    let w = 1, h = 1, raf = 0, running = false, inView = true, hidden = false;
    const mobile = window.matchMedia("(max-width: 640px)").matches;
    const PARTICLES = mobile ? 42 : 90;
    const CANDLES = mobile ? 18 : 30;

    // deterministic pseudo-random — the scene is stable between reloads
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

    // candle series: seeded walk with a gentle rise left → right
    const candles: { o: number; c: number; hi: number; lo: number }[] = [];
    let price = -40;
    for (let i = 0; i < CANDLES; i++) {
      const o = price;
      const c = o + (rnd() - 0.28) * 26 + 3.2; // P259 — clearly rising
      candles.push({ o, c, hi: Math.max(o, c) + rnd() * 9, lo: Math.min(o, c) - rnd() * 9 });
      price = c;
    }
    const pts = Array.from({ length: PARTICLES }, () => ({
      x: rnd(), y: rnd(), s: 0.6 + rnd() * 1.4, v: 0.008 + rnd() * 0.02, tw: rnd() * 6.28,
    }));

    const resize = () => {
      const r = cv.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      w = Math.max(1, Math.round(r.width));
      h = Math.max(1, Math.round(r.height));
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (reduced) draw(performance.now());
    };

    const draw = (now: number) => {
      const t = reduced ? 60 : (now / 1000);
      ctx.clearRect(0, 0, w, h);

      // waves — three layered sine dunes along the lower half
      for (let k = 0; k < 3; k++) {
        const base = h * (0.64 + k * 0.12);
        const amp = h * (0.08 - k * 0.02);
        const speed = reduced ? 0.9 : 0.25 + k * 0.14;
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w + 8; x += 8) {
          const y = base
            - Math.sin(x * 0.0042 + t * speed + k * 2.1) * amp
            - Math.sin(x * 0.0013 - t * speed * 0.6 + k) * amp * 0.6;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        const g = ctx.createLinearGradient(0, base - amp * 2, 0, h);
        g.addColorStop(0, `rgba(255,255,255,${0.05 - k * 0.014})`);
        g.addColorStop(1, "rgba(255,255,255,0.01)");
        ctx.fillStyle = g;
        ctx.fill();
      }

      // drifting particles
      for (const p of pts) {
        const yy = ((p.y - t * p.v) % 1 + 1) % 1;
        const tw = 0.5 + 0.5 * Math.sin(t * 1.7 + p.tw);
        ctx.globalAlpha = 0.09 + 0.15 * tw;
        ctx.fillStyle = "rgba(255,255,255,0.9)";
        ctx.beginPath();
        ctx.arc(p.x * w, yy * h * 0.82, p.s, 0, 6.2832);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // candle cluster — center, grows in one by one, last candle ticks live
      // P260 — the chart starts BELOW the headline and stretches right
      /* P260 — the candles live in the GAP between the headline column and
         the room scene (never over the text) */
      const cw = Math.min(w * 0.3, 460);
      const cx = w >= 1024 ? w * 0.315 : w * 0.06;
      const top = h * (w >= 1024 ? 0.4 : 0.3), bot = h * (w >= 1024 ? 0.86 : 0.76);
      const range = 110;
      const yOf = (v: number) => bot - ((v + range / 2) / range) * (bot - top);
      const bw = Math.max(2.5, (cw / CANDLES) * 0.52);
      for (let i = 0; i < CANDLES; i++) {
        const born = reduced ? 1 : Math.min(1, Math.max(0, (t - 0.3 - i * 0.09) / 0.45));
        if (born <= 0) continue;
        const e = 1 - Math.pow(1 - born, 3);
        const cd = candles[i];
        let { o, c } = cd;
        let { hi, lo } = cd;
        if (i === CANDLES - 1) {
          const tick = Math.sin(t * 2.1) * 9 + Math.sin(t * 5.3) * 4;
          c = cd.c + tick;
          hi = Math.max(cd.hi, c);
          lo = Math.min(cd.lo, c);
        }
        const up = c >= o;
        const x = cx + (i + 0.5) * (cw / CANDLES);
        const yo = yOf(o * e), yc = yOf(c * e), yh = yOf(hi * e), yl = yOf(lo * e);
        const y = Math.min(yo, yc);
        const bh = Math.max(1.6, Math.abs(yc - yo));
        ctx.strokeStyle = "rgba(52,211,153,0.55)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, yh);
        ctx.lineTo(x, yl);
        ctx.stroke();
        if (up) {
          ctx.fillStyle = "#10b981";
          ctx.shadowColor = "rgba(16,185,129,0.55)";
          ctx.shadowBlur = 7;
          ctx.fillRect(x - bw / 2, y, bw, bh);
          ctx.shadowBlur = 0;
        } else {
          ctx.fillStyle = "rgba(6,78,59,0.55)";
          ctx.strokeStyle = "rgba(16,185,129,0.5)";
          ctx.beginPath();
          ctx.rect(x - bw / 2, y, bw, bh);
          ctx.fill();
          ctx.stroke();
        }
      }
    };

    const loop = (now: number) => {
      draw(now);
      raf = requestAnimationFrame(loop);
    };
    const start = () => {
      if (!running && !reduced && inView && !hidden) {
        running = true;
        raf = requestAnimationFrame(loop);
      }
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };

    resize();
    if (reduced) { draw(performance.now()); }
    const io = new IntersectionObserver(([e]) => { inView = e.isIntersecting; inView ? start() : stop(); }, { threshold: 0 });
    io.observe(cv);
    const onVis = () => { hidden = document.hidden; hidden ? stop() : start(); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("resize", resize, { passive: true });
    start();
    return () => {
      stop();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("resize", resize);
    };
  }, [reduced]);

  return <canvas ref={ref} aria-hidden className="absolute inset-0 h-full w-full" />;
}
