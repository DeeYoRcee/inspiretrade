import { useEffect, useRef } from "react";

/* P259 — CINEMATIC TRADING ROOM (homepage hero scene)
   Layered SVG/CSS room: futuristic window with Earth, desk with three live
   monitors, chair, Christmas tree with individually twinkling lights, gifts,
   floor reflections and a hint of snow. Everything is static art EXCEPT:
   - tree lights (per-light twinkle, staggered, warm gold / white / emerald)
   - monitor screen shimmer + mini candles (slow CSS pulses)
   - snow particles (very few, slow)
   - a subtle mouse parallax (transform-only, pointer-fine + motion-safe)
   No filters over the hero text; GPU-friendly transforms/opacity only. */

const LIGHT_COLORS = ["#f5c86a", "#ffe9b8", "#f2f2f2", "#34d399"];

type LightSpec = { x: number; y: number; c: string; d: number; dur: number };
function treeLights(): LightSpec[] {
  const out: LightSpec[] = [];
  // rows of lights following the cone of the tree (viewBox 200x240)
  const rows = [8, 10, 12, 14, 16];
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  rows.forEach((n, r) => {
    const y = 92 + r * 27;
    const half = 16 + r * 13;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const x = 100 - half + t * half * 2 + (rnd() - 0.5) * 8;
      const c = rnd();
      out.push({
        x,
        y: y + (rnd() - 0.5) * 10,
        c: c < 0.5 ? LIGHT_COLORS[0] : c < 0.72 ? LIGHT_COLORS[1] : c < 0.9 ? LIGHT_COLORS[2] : LIGHT_COLORS[3],
        d: +(rnd() * 3.4).toFixed(2),
        dur: +(2.4 + rnd() * 3.2).toFixed(2),
      });
    }
  });
  return out;
}

export default function TradingRoom({ reduced }: { reduced: boolean }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const layersRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const layers = layersRef.current;
    if (!wrap || !layers || reduced) return;
    if (!window.matchMedia?.("(hover: hover) and (pointer: fine)").matches) return;
    const move = (e: MouseEvent) => {
      const r = wrap.getBoundingClientRect();
      const dx = (e.clientX - r.left) / r.width - 0.5;
      const dy = (e.clientY - r.top) / r.height - 0.5;
      layers.style.transform = `translate(${dx * -10}px, ${dy * -6}px)`;
      wrap.style.setProperty("--par-near", `translate(${dx * 6}px, ${dy * 4}px)`);
    };
    const reset = () => {
      layers.style.transform = "";
      wrap.style.setProperty("--par-near", "");
    };
    window.addEventListener("mousemove", move, { passive: true });
    return () => { window.removeEventListener("mousemove", move); reset(); };
  }, [reduced]);

  const lights = treeLights();

  return (
    <div ref={wrapRef} aria-hidden className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none">
      {/* ── far layer: window + Earth + stars (parallax moves slowest) ── */}
      <div ref={layersRef} className="absolute inset-0 will-change-transform transition-transform duration-700 ease-out">
        {/* window frame — right side, floor-to-ceiling futuristic mullions */}
        <div className="absolute right-[3%] top-0 hidden h-[74%] w-[46%] lg:block">
          <div className="absolute inset-0 rounded-t-[36px] border border-white/10 bg-gradient-to-b from-[#0b1f18]/80 via-black/60 to-black/90" />
          {/* Earth outside the window */}
          <div className="absolute right-[14%] top-[8%] h-56 w-56 rounded-full"
            style={{
              background: "radial-gradient(circle at 38% 32%, #2dd4bf 0%, #0f766e 26%, #134e4a 52%, #022c2b 78%, #000 100%)",
              boxShadow: "0 0 70px rgba(45, 212, 191, 0.22), inset -18px -22px 40px rgba(0,0,0,0.75)",
            }}>
            <div className="absolute inset-0 rounded-full opacity-40"
              style={{ background: "radial-gradient(ellipse 60% 24% at 40% 42%, rgba(255,255,255,0.30), transparent 70%)" }} />
          </div>
          {/* stars */}
          {Array.from({ length: 26 }, (_, i) => (
            <span key={i} className="absolute h-px w-px rounded-full bg-white/60"
              style={{ left: `${(i * 37) % 100}%`, top: `${(i * 23) % 80}%`, opacity: 0.2 + ((i * 7) % 10) / 18 }} />
          ))}
          {/* mullions */}
          <div className="absolute inset-y-0 left-[22%] w-px bg-white/12" />
          <div className="absolute inset-y-0 left-[52%] w-px bg-white/12" />
          <div className="absolute inset-y-0 left-[78%] w-px bg-white/10" />
          <div className="absolute inset-x-0 top-[46%] h-px bg-white/10" />
        </div>

        {/* ── the desk + three monitors (near layer) ── */}
        <div className="absolute bottom-[24%] right-[6%] hidden w-[44%] lg:block" style={{ transform: "var(--par-near, translate(0,0))" }}>
          {/* desk surface */}
          <div className="absolute -bottom-3 left-0 right-0 h-3 rounded-b-lg bg-gradient-to-b from-[#171717] to-[#0a0a0a] shadow-[0_18px_40px_rgba(0,0,0,0.7)]" />
          {/* monitors */}
          <div className="relative flex items-end justify-center gap-2">
            {/* left monitor */}
            <div className="tr-room-screen h-24 w-[27%] rounded-md border border-emerald-500/15 bg-[#03110c]">
              <svg viewBox="0 0 100 60" className="h-full w-full">
                {Array.from({ length: 9 }, (_, i) => {
                  const up = i % 4 !== 2;
                  const y = 44 - i * 3.4;
                  return up
                    ? <rect key={i} x={5 + i * 10.5} y={y} width="5.5" height={13 + i * 1.6} fill="#10b981" opacity="0.85" />
                    : <rect key={i} x={5 + i * 10.5} y={y + 3} width="5.5" height={12 + i * 1.4} fill="#064e3b" stroke="#10b981" strokeWidth="0.8" />;
                })}
              </svg>
            </div>
            {/* center monitor — the brand screen */}
            <div className="tr-room-screen relative h-32 w-[34%] rounded-md border border-emerald-400/25 bg-[#02100a]">
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="whitespace-nowrap font-sans text-[10px] font-bold tracking-[0.14em] text-emerald-300 drop-shadow-[0_0_12px_rgba(16,185,129,0.6)]">INSPIRETRADE</span>
              </div>
              <span className="tr-shimmer absolute inset-0 rounded-md" />
            </div>
            {/* right monitor */}
            <div className="tr-room-screen h-24 w-[27%] rounded-md border border-emerald-500/15 bg-[#03110c]">
              <svg viewBox="0 0 100 60" className="h-full w-full">
                <polyline points="4,50 18,42 30,46 44,34 56,38 70,26 82,30 96,18" fill="none" stroke="#34d399" strokeWidth="1.6" opacity="0.9" />
                <polyline points="4,50 18,42 30,46 44,34 56,38 70,26 82,30 96,18 96,60 4,60" fill="rgba(16,185,129,0.10)" stroke="none" />
              </svg>
            </div>
            {/* monitor stands */}
            <span className="absolute -bottom-4 left-[27%] h-4 w-1.5 bg-black/80" />
            <span className="absolute -bottom-4 left-1/2 h-5 w-2 bg-black/80" />
            <span className="absolute -bottom-4 right-[27%] h-4 w-1.5 bg-black/80" />
            {/* soft green reflections around the monitors */}
            <span className="absolute -inset-6 -z-10 rounded-3xl bg-emerald-500/10 blur-2xl" />
          </div>
        </div>

        {/* chair in front of the desk */}
        <div className="absolute bottom-[18%] right-[26%] hidden lg:block">
          <svg width="120" height="150" viewBox="0 0 120 150" className="opacity-95">
            <path d="M38 22 Q60 6 82 22 L88 84 Q60 96 32 84 Z" fill="#0c0c0d" stroke="#1f1f22" strokeWidth="2" />
            <path d="M32 84 Q60 96 88 84 L92 102 Q60 116 28 102 Z" fill="#101012" />
            <rect x="52" y="112" width="16" height="18" fill="#0b0b0c" />
            <path d="M42 132 L78 132 L84 146 L36 146 Z" fill="#0d0d0e" />
            <path d="M44 84 L30 118 M76 84 L90 118" stroke="#0f0f10" strokeWidth="7" strokeLinecap="round" />
            <text x="60" y="62" textAnchor="middle" fontSize="12" fill="#34d399" opacity="0.55">▽</text>
          </svg>
        </div>

        {/* ── Christmas tree (right edge) with twinkling lights ── */}
        <div className="absolute bottom-[16%] right-[1%] hidden w-[13%] min-w-[120px] sm:block" style={{ transform: "var(--par-near, translate(0,0))" }}>
          <svg viewBox="0 0 200 250" className="w-full">
            {/* pot + trunk */}
            <rect x="92" y="218" width="16" height="18" fill="#171512" />
            <path d="M78 236 L122 236 L112 250 L88 250 Z" fill="#1c1913" />
            {/* branches */}
            <path d="M100 18 L138 78 L62 78 Z" fill="#0e2620" />
            <path d="M100 44 L152 118 L48 118 Z" fill="#0f2c24" />
            <path d="M100 76 L166 162 L34 162 Z" fill="#103127" />
            <path d="M100 108 L182 210 L18 210 Z" fill="#12392c" />
            {/* subtle branch shading */}
            <path d="M100 18 L138 78 L100 78 Z" fill="#0b1f1a" opacity="0.6" />
            {/* star */}
            <path d="M100 4 l5 10 11 1 -8 8 2 11 -10 -6 -10 6 2 -11 -8 -8 11 -1 Z" fill="#f5c86a" style={{ filter: "drop-shadow(0 0 8px rgba(245,200,106,0.8))" }} />
            {/* twinkling lights */}
            {lights.map((l, i) => (
              <circle key={i} cx={l.x} cy={l.y} r={3.2} fill={l.c}
                style={{
                  filter: `drop-shadow(0 0 ${reduced ? 0 : 6}px ${l.c})`,
                  opacity: reduced ? 0.95 : undefined,
                  animation: reduced ? undefined : `tl-twinkle ${l.dur}s ease-in-out ${l.d}s infinite`,
                }} />
            ))}
          </svg>
          {/* gifts */}
          <div className="absolute -bottom-2 -left-6 flex items-end gap-1.5">
            <span className="relative inline-block h-8 w-10 rounded-sm bg-[#101413] shadow-[0_6px_14px_rgba(0,0,0,0.6)]">
              <span className="absolute left-1/2 top-0 h-full w-1.5 -translate-x-1/2 bg-emerald-500/70" />
              <span className="absolute left-0 top-1/2 h-1.5 w-full -translate-y-1/2 bg-emerald-500/70" />
            </span>
            <span className="relative inline-block h-6 w-7 rounded-sm bg-[#12100d] shadow-[0_6px_14px_rgba(0,0,0,0.6)]">
              <span className="absolute left-1/2 top-0 h-full w-1 -translate-x-1/2 bg-amber-400/60" />
              <span className="absolute left-0 top-1/2 h-1 w-full -translate-y-1/2 bg-amber-400/60" />
            </span>
          </div>
        </div>

        {/* floor: reflection band under desk/monitors */}
        <div className="absolute bottom-0 left-0 right-0 h-[16%] bg-gradient-to-b from-transparent via-black/60 to-black" />
        <div className="absolute bottom-[10%] right-[8%] hidden h-24 w-[42%] rounded-[40%] bg-emerald-500/[0.07] blur-2xl lg:block" />
        <div className="absolute bottom-[6%] right-[2%] hidden h-14 w-[10%] rounded-[40%] bg-amber-400/[0.05] blur-xl sm:block" />
      </div>

      {/* very subtle snow (motion-safe only) */}
      {!reduced && (
        <div className="absolute inset-0">
          {Array.from({ length: 14 }, (_, i) => (
            <span key={i}
              className="absolute h-1 w-1 rounded-full bg-white/25"
              style={{
                left: `${(i * 71) % 100}%`,
                animation: `tr-snow ${9 + (i % 5) * 2.6}s linear ${(i % 7) * 1.7}s infinite`,
              }} />
          ))}
        </div>
      )}
    </div>
  );
}
