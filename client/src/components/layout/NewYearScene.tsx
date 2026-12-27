import { useMemo } from "react";

/* P261 — Snow Theme Christmas/New Year scenery. Fixed corner decorations that
   live BEHIND all app content (z -1, pointer-events-none): two decorated
   trees with independently twinkling lights, Santa with a lantern, a
   snowman, wrapped presents, warm bokeh dots and snow-dusted pine branches.
   Decorations never overlap interactive elements (corners only). Reduced
   motion: lights stay lit, nothing blinks. */

function TreeLights({ n = 16, w = 100 }: { n?: number; w?: number }) {
  const lights = useMemo(() => {
    const out: { x: number; y: number; c: string; d: number; dur: number }[] = [];
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const y = 34 + t * 58;
      const half = 6 + t * (w * 0.36);
      const x = 50 - half + ((i * 79) % 100) / 100 * half * 2;
      const c = ["#f5c86a", "#ffe9b8", "#f2f2f2", "#34d399"][i % 4];
      out.push({ x, y, c, d: +((i * 0.53) % 3.2).toFixed(2), dur: +(2.4 + ((i * 31) % 27) / 10).toFixed(2) });
    }
    return out;
  }, [n, w]);
  return (
    <>
      {lights.map((l, i) => (
        <circle key={i} cx={l.x} cy={l.y} r={2.1} fill={l.c}
          style={{ filter: `drop-shadow(0 0 4px ${l.c})`, animation: `tl-twinkle ${l.dur}s ease-in-out ${l.d}s infinite` }} />
      ))}
    </>
  );
}

function XmasTree({ className, width = 150 }: { className?: string; width?: number }) {
  return (
    <svg viewBox="0 0 120 160" width={width} className={className} aria-hidden>
      {/* snow resting on branches */}
      <path d="M60 4 L86 42 Q60 52 34 42 Z" fill="#0d2b22" />
      <path d="M60 4 L86 42 Q60 50 34 42 Z" fill="#103327" opacity="0.9" />
      <path d="M34 42 Q60 52 86 42 L88 46 Q60 56 32 46 Z" fill="#e8f2ff" opacity="0.5" />
      <path d="M60 30 L98 78 Q60 92 22 78 Z" fill="#123a2c" />
      <path d="M22 78 Q60 92 98 78 L100 82 Q60 96 20 82 Z" fill="#e8f2ff" opacity="0.45" />
      <path d="M60 58 L110 116 Q60 130 10 116 Z" fill="#144331" />
      <path d="M10 116 Q60 130 110 116 L112 120 Q60 134 8 120 Z" fill="#e8f2ff" opacity="0.4" />
      {/* trunk + pot */}
      <rect x="53" y="128" width="14" height="14" fill="#17150f" />
      <path d="M42 142 L78 142 L72 160 L48 160 Z" fill="#241d12" />
      {/* gold star */}
      <path d="M60 0 l4.5 9 10 .9 -7.4 6.6 2 9.8 -9.1 -5.4 -9.1 5.4 2 -9.8 -7.4 -6.6 10 -.9 Z"
        fill="#f5c86a" style={{ filter: "drop-shadow(0 0 7px rgba(245,200,106,0.85))" }} />
      <TreeLights n={16} />
    </svg>
  );
}

function Santa({ className, width = 120 }: { className?: string; width?: number }) {
  return (
    <svg viewBox="0 0 120 120" width={width} className={className} aria-hidden>
      {/* lantern glow behind */}
      <circle cx="86" cy="62" r="17" fill="#f5c86a" opacity="0.14" />
      {/* body */}
      <path d="M30 106 Q30 66 60 66 Q90 66 90 106 Z" fill="#b91c1c" />
      <path d="M36 106 Q36 74 60 74 Q84 74 84 106 Z" fill="#991b1b" />
      {/* belt */}
      <rect x="38" y="88" width="44" height="7" fill="#111113" />
      <rect x="55" y="87" width="10" height="9" fill="#f5c86a" rx="1.5" />
      {/* head */}
      <circle cx="60" cy="52" r="14" fill="#f4c49b" />
      {/* beard */}
      <path d="M46 56 Q60 84 74 56 Q60 64 46 56 Z" fill="#f2f2f2" />
      {/* hat */}
      <path d="M44 44 Q46 28 62 26 Q80 24 84 40 Q64 34 48 42 Z" fill="#b91c1c" />
      <circle cx="84" cy="40" r="5" fill="#f2f2f2" />
      <path d="M44 44 Q60 50 76 44 L77 48 Q60 55 43 48 Z" fill="#f2f2f2" />
      {/* eyes + cheeks */}
      <circle cx="55" cy="50" r="1.6" fill="#1c1917" />
      <circle cx="65" cy="50" r="1.6" fill="#1c1917" />
      <circle cx="51" cy="55" r="2.4" fill="#f87171" opacity="0.5" />
      <circle cx="69" cy="55" r="2.4" fill="#f87171" opacity="0.5" />
      {/* lantern */}
      <rect x="80" y="58" width="11" height="15" rx="3" fill="#3b3423" />
      <rect x="82.5" y="62" width="6" height="9" rx="1.5" fill="#fcd34d" style={{ filter: "drop-shadow(0 0 6px rgba(252,211,77,0.9))" }} />
      <path d="M85.5 52 L85.5 58" stroke="#3b3423" strokeWidth="1.6" />
    </svg>
  );
}

function Snowman({ className, width = 76 }: { className?: string; width?: number }) {
  return (
    <svg viewBox="0 0 80 110" width={width} className={className} aria-hidden>
      <circle cx="40" cy="88" r="20" fill="#eef4ff" />
      <circle cx="40" cy="58" r="14" fill="#f4f8ff" />
      <circle cx="40" cy="34" r="10" fill="#f8fbff" />
      {/* buttons */}
      <circle cx="40" cy="84" r="1.7" fill="#111113" />
      <circle cx="40" cy="91" r="1.7" fill="#111113" />
      {/* eyes + carrot */}
      <circle cx="36.5" cy="32" r="1.4" fill="#111113" />
      <circle cx="43.5" cy="32" r="1.4" fill="#111113" />
      <path d="M40 35 L48 37 L40 38.5 Z" fill="#f97316" />
      {/* scarf */}
      <path d="M31 45 Q40 51 49 45 L48 50 Q40 55 32 50 Z" fill="#166534" />
      {/* hat */}
      <rect x="30" y="22" width="20" height="5" rx="2" fill="#111113" />
      <rect x="34" y="12" width="12" height="11" fill="#111113" />
      {/* twig arms */}
      <path d="M27 56 L16 48 M27 58 L18 62" stroke="#6b4423" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M53 56 L64 48" stroke="#6b4423" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function Gift({ className, w = 44, body = "#101413", ribbon = "#34d399" }: { className?: string; w?: number; body?: string; ribbon?: string }) {
  const h = w * 0.74;
  return (
    <svg viewBox="0 0 60 48" width={w} height={h} className={className} aria-hidden>
      <rect x="4" y="16" width="52" height="30" rx="3" fill={body} stroke="rgba(255,255,255,0.08)" />
      <rect x="27" y="16" width="6" height="30" fill={ribbon} opacity="0.85" />
      <rect x="4" y="27" width="52" height="5" fill={ribbon} opacity="0.85" />
      <path d="M30 16 Q22 4 14 8 Q10 11 16 15 Z" fill={ribbon} opacity="0.7" />
      <path d="M30 16 Q38 4 46 8 Q50 11 44 15 Z" fill={ribbon} opacity="0.7" />
    </svg>
  );
}

const BOKEH: { x: string; y: string; s: number; c: string; d: number; dur: number }[] = [
  { x: "4%", y: "62%", s: 7, c: "rgba(245,200,106,0.30)", d: 0, dur: 5.2 },
  { x: "9%", y: "38%", s: 5, c: "rgba(52,211,151,0.22)", d: 1.1, dur: 6.1 },
  { x: "16%", y: "78%", s: 6, c: "rgba(245,200,106,0.26)", d: 2.3, dur: 5.6 },
  { x: "84%", y: "30%", s: 6, c: "rgba(245,200,106,0.28)", d: 0.7, dur: 5.9 },
  { x: "91%", y: "58%", s: 7, c: "rgba(52,211,151,0.20)", d: 1.9, dur: 6.4 },
  { x: "76%", y: "80%", s: 5, c: "rgba(245,200,106,0.24)", d: 3.1, dur: 5.4 },
  { x: "47%", y: "92%", s: 5, c: "rgba(245,200,106,0.20)", d: 2.7, dur: 6.8 },
];

export default function NewYearScene({ reduced }: { reduced: boolean }) {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[-1] overflow-hidden select-none">
      {/* warm bokeh field */}
      {BOKEH.map((b, i) => (
        <span key={i} className="absolute rounded-full"
          style={{ left: b.x, top: b.y, width: b.s * 4, height: b.s * 4, background: b.c, filter: `blur(${b.s}px)`,
            animation: reduced ? undefined : `tl-bokeh ${b.dur}s ease-in-out ${b.d}s infinite` }} />
      ))}

      {/* snow-covered pine branches hanging from the top corners */}
      <svg viewBox="0 0 260 70" className="absolute -left-4 -top-2 w-[220px] opacity-70" aria-hidden>
        <path d="M0 8 Q60 2 120 14 Q180 26 250 20" stroke="#123a2c" strokeWidth="7" fill="none" strokeLinecap="round" />
        <path d="M0 8 Q60 2 120 14 Q180 26 250 20" stroke="#e8f2ff" strokeWidth="2.4" fill="none" opacity="0.55" transform="translate(0,-4)" />
        <path d="M10 8 L26 34 M50 6 L64 30 M96 12 L108 38 M150 20 L160 44 M204 22 L214 46" stroke="#123a2c" strokeWidth="4" strokeLinecap="round" />
        <path d="M10 8 L26 34 M50 6 L64 30 M96 12 L108 38" stroke="#e8f2ff" strokeWidth="1.4" opacity="0.4" />
        {reduced ? null : (
          <g>
            <circle cx="26" cy="34" r="2" fill="#f5c86a" style={{ filter: "drop-shadow(0 0 4px #f5c86a)", animation: "tl-twinkle 3.1s ease-in-out 0.4s infinite" }} />
            <circle cx="64" cy="30" r="2" fill="#ffe9b8" style={{ filter: "drop-shadow(0 0 4px #ffe9b8)", animation: "tl-twinkle 2.7s ease-in-out 1.2s infinite" }} />
            <circle cx="108" cy="38" r="2" fill="#34d399" style={{ filter: "drop-shadow(0 0 4px #34d399)", animation: "tl-twinkle 3.6s ease-in-out 2s infinite" }} />
          </g>
        )}
      </svg>
      <svg viewBox="0 0 260 70" className="absolute -right-4 -top-2 w-[220px] opacity-70 scale-x-[-1]" aria-hidden>
        <path d="M0 8 Q60 2 120 14 Q180 26 250 20" stroke="#123a2c" strokeWidth="7" fill="none" strokeLinecap="round" />
        <path d="M0 8 Q60 2 120 14 Q180 26 250 20" stroke="#e8f2ff" strokeWidth="2.4" fill="none" opacity="0.55" transform="translate(0,-4)" />
        {reduced ? null : (
          <circle cx="120" cy="14" r="2" fill="#f5c86a" style={{ filter: "drop-shadow(0 0 4px #f5c86a)", animation: "tl-twinkle 3.3s ease-in-out 1.6s infinite" }} />
        )}
      </svg>

      {/* bottom-right corner: the big tree + gifts */}
      <div className="absolute -bottom-3 right-0 hidden sm:flex items-end">
        <div className="flex items-end gap-1 pr-1 pb-1">
          <Gift w={40} body="#101413" ribbon="#f5c86a" />
          <Gift w={30} body="#12100d" ribbon="#34d399" />
        </div>
        <XmasTree width={170} />
      </div>
      {/* small tree mid-right edge (empty margin area) */}
      <div className="absolute bottom-[18%] -left-2 hidden xl:block opacity-80">
        <XmasTree width={92} />
      </div>

      {/* bottom-left corner: Santa + snowman + gifts cluster */}
      <div className="absolute -bottom-2 left-0 hidden sm:flex items-end">
        <Santa width={124} />
        <Snowman width={64} />
        <div className="flex items-end gap-1 pl-1">
          <Gift w={36} />
          <Gift w={26} body="#141109" ribbon="#f5c86a" />
        </div>
      </div>
    </div>
  );
}
