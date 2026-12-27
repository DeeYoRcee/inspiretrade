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
    [91.4, 30.5], [92.2, 34], [90.6, 37.5], [91.8, 41], [90.2, 44.5], [91.6, 48],
    [90.4, 51.5], [92, 55], [90.8, 58.5], [91.9, 62], [90.3, 65.5], [91.5, 69],
    [90.7, 72.5], [92.1, 76], [90.5, 79.5], [91.3, 83], [90.9, 86.5], [92.3, 89.5],
    [89.8, 33], [92.6, 46], [89.5, 57], [92.8, 71], [89.9, 82], [91.0, 92.5],
    [92.9, 36], [89.2, 50], [93.1, 63], [89.4, 75], [93.0, 87],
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

/* tiny live candles rendered INSIDE the left monitor region of the scene */
function MonitorCandles({ reduced }: { reduced: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv || reduced) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const W = (cv.width = 120), H = (cv.height = 64);
    const N = 11;
    let price = 34;
    const cds = Array.from({ length: N }, () => {
      const o = price;
      const c = o + (Math.random() - 0.32) * 9 + 1.1;
      price = c;
      return { o, c, hi: Math.max(o, c) + Math.random() * 3, lo: Math.min(o, c) - Math.random() * 3 };
    });
    let raf = 0;
    let t0 = performance.now();
    const draw = (t: number) => {
      const sec = (t - t0) / 1000;
      ctx.clearRect(0, 0, W, H);
      const bw = (W / N) * 0.5;
      cds.forEach((cd, i) => {
        let { o, c, hi, lo } = cd;
        if (i === N - 1) { c = cd.c + Math.sin(sec * 2.2) * 3.2; hi = Math.max(cd.hi, c); lo = Math.min(cd.lo, c); }
        const x = (i + 0.5) * (W / N);
        const yOf = (v: number) => H - (v / 62) * H;
        const y = Math.min(yOf(o), yOf(c));
        const h = Math.max(1.4, Math.abs(yOf(c) - yOf(o)));
        ctx.strokeStyle = "rgba(52,211,153,0.6)";
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x, yOf(hi)); ctx.lineTo(x, yOf(lo)); ctx.stroke();
        ctx.fillStyle = c >= o ? "#10b981" : "rgba(6,78,59,0.7)";
        ctx.fillRect(x - bw / 2, y, bw, h);
      });
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [reduced]);
  return <canvas ref={ref} className="absolute left-[6.2%] top-[38.5%] w-[10.4%]" style={{ aspectRatio: "120/64" }} aria-hidden />;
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
      <div ref={nearRef} className="absolute bottom-0 right-0 h-[92%] w-[62%] will-change-transform transition-transform duration-700 ease-out">
        <img
          src={ROOM_IMG}
          alt=""
          draggable={false}
          className={`absolute inset-0 h-full w-full object-cover object-right-bottom transition-opacity duration-700 ${loaded ? "opacity-100" : "opacity-0"}`}
        />
        {/* blend the asset's left edge into the page black */}
        <div className="absolute inset-y-0 left-0 w-[34%] bg-gradient-to-r from-[#050505] via-[#050505]/60 to-transparent" />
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

        {/* live mini chart on the left monitor + soft shimmer on screens */}
        {loaded && <MonitorCandles reduced={reduced} />}
        {!reduced && loaded && (
          <span className="tr-shimmer absolute left-[4.6%] top-[37%] h-[26%] w-[13%] rounded-sm" />
        )}
        {/* gentle emerald ambience around the desk + warm glow at the tree */}
        <div className="absolute left-[2%] bottom-[16%] h-[34%] w-[42%] rounded-full bg-emerald-500/[0.07] blur-3xl" />
        <div className="absolute right-[2%] bottom-[14%] h-[46%] w-[24%] rounded-full bg-amber-400/[0.06] blur-3xl" />
      </div>

      {/* subtle snow across the whole hero (few, slow, motion-safe only) */}
      {!reduced && Array.from({ length: 12 }, (_, i) => (
        <span key={i} className="absolute h-1 w-1 rounded-full bg-white/25"
          style={{ left: `${(i * 83) % 100}%`, animation: `tr-snow ${10 + (i % 5) * 2.8}s linear ${(i % 6) * 1.9}s infinite` }} />
      ))}
    </div>
  );
}
