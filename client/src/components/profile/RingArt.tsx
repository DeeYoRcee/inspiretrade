/**
 * P182 (owner) — PREMIUM COLLECTIBLE RING ART.
 *
 * The P181 rings were single CSS gradient bands; the owner asked for
 * high-end gaming-cosmetic quality: layered 3D materials, chrome/gold/titanium,
 * electric-blue energy, faceted crystals, mechanical details, subtle
 * animation — collectible-item silhouettes, not CSS circles.
 *
 * This renderer draws each ring as layered SVG around the avatar (the center
 * stays clear). It is used by ProfileFrame for every FrameDef with
 * kind === "ring"; ring IDs, unlock/ownership/equip logic are UNCHANGED —
 * only the visual layer is upgraded. Frames (kind "frame") keep their CSS
 * band renderer untouched.
 *
 * Performance: pure SVG + two GPU-cheap CSS animations (a slow rotor and an
 * opacity pulse), disabled under prefers-reduced-motion. No 3D libraries.
 */
import { useId } from "react";
import type { FrameDef } from "@shared/frames";
import { cn } from "@/lib/utils";

const RING_IDS = new Set([
  "ring-neon-pulse",
  "ring-crystal-bloom",
  "ring-sapphire-crown",
  "ring-emperor-gold",
  "ring-ceo-signet",
  // P184 (owner) — the LIFETIME PROFIT PRESTIGE rings
  "ring-prestige-elite",
  "ring-prestige-sovereign",
  "ring-prestige-mythic",
]);

export function isRingDef(def: FrameDef | null | undefined): boolean {
  return !!def && (def.kind === "ring" || RING_IDS.has(def.id));
}

/* Angle helper — points on the band. */
const P = (deg: number, r: number) => {
  const a = (deg * Math.PI) / 180;
  return [100 + r * Math.cos(a), 100 + r * Math.sin(a)] as const;
};
const poly = (pts: readonly (readonly [number, number])[]) =>
  pts.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ");

/** Faceted crystal shard between r0 and r1 spanning deg0..deg1. */
function shard(deg0: number, deg1: number, r0: number, r1: number, fill: string, stroke: string, sw = 0.8, op = 1) {
  const pts = [P(deg0, r0), P(deg1, r0), P(deg1, r1), P(deg0, r1)];
  return <polygon points={poly(pts)} fill={fill} stroke={stroke} strokeWidth={sw} opacity={op} />;
}

/** Small 4-point sparkle. */
function sparkle(deg: number, r: number, s: number, fill: string, cls?: string, delay = 0) {
  const [x, y] = P(deg, r);
  return (
    <path
      className={cls}
      style={cls ? { animationDelay: `${delay}s` } : undefined}
      d={`M ${x} ${y - s} L ${x + s * 0.28} ${y - s * 0.28} L ${x + s} ${y} L ${x + s * 0.28} ${y + s * 0.28} L ${x} ${y + s} L ${x - s * 0.28} ${y + s * 0.28} L ${x - s} ${y} L ${x - s * 0.28} ${y - s * 0.28} Z`}
      fill={fill}
    />
  );
}

const ticks = (count: number, r: number, w: number, h: number, fill: string, op = 0.9) =>
  Array.from({ length: count }, (_, i) => {
    const [x, y] = P((360 / count) * i, r);
    return (
      <rect
        key={i}
        x={x - w / 2}
        y={y - h / 2}
        width={w}
        height={h}
        rx={w / 3}
        fill={fill}
        opacity={op}
        transform={`rotate(${(360 / count) * i} ${x} ${y})`}
      />
    );
  });

export function RingArt({ def, className, children }: { def: FrameDef; className?: string; children: React.ReactNode }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const G = (name: string) => `${uid}-${name}`;

  const glow = (color: string, blur: number, op = 0.8) => (
    <filter id={G("glow")} x="-40%" y="-40%" width="180%" height="180%">
      <feDropShadow dx="0" dy="0" stdDeviation={blur} floodColor={color} floodOpacity={op} />
    </filter>
  );

  let art: React.ReactNode = null;

  if (def.id === "ring-neon-pulse") {
    art = (
      <>
        <defs>
          <linearGradient id={G("steel")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#e2e8f2" />
            <stop offset="0.5" stopColor="#98a2b8" />
            <stop offset="1" stopColor="#5a6478" />
          </linearGradient>
          <linearGradient id={G("dark")} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#3a4356" />
            <stop offset="1" stopColor="#161b26" />
          </linearGradient>
          {glow("#1677ff", 2.6, 0.9)}
        </defs>
        <circle cx="100" cy="100" r="95" fill="none" stroke={`url(#${G("steel")})`} strokeWidth="7" />
        <circle cx="100" cy="100" r="95" fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="1" opacity="0.5" />
        <circle cx="100" cy="100" r="90" fill="none" stroke={`url(#${G("dark")})`} strokeWidth="4.5" />
        <circle cx="100" cy="100" r="87.5" fill="none" stroke="#59647c" strokeWidth="1" />
        {ticks(28, 92.4, 2.6, 3.4, "#aab4c8", 0.85)}
        {/* segmented neon track — gently pulsing energy */}
        <circle
          cx="100" cy="100" r="87.5" fill="none"
          stroke="#1677ff" strokeWidth="2.2" strokeLinecap="round"
          strokeDasharray="64 22 118 38 210 46" filter={`url(#${G("glow")})`}
          className="p182-ring-pulse"
        />
        <circle cx="100" cy="100" r="84" fill="none" stroke="#3d465a" strokeWidth="1.6" />
      </>
    );
  }

  if (def.id === "ring-crystal-bloom") {
    art = (
      <>
        <defs>
          <linearGradient id={G("ice")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#e0f2fe" />
            <stop offset="0.45" stopColor="#38bdf8" />
            <stop offset="1" stopColor="#0c4a6e" />
          </linearGradient>
          <linearGradient id={G("shardA")} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#bae6fd" />
            <stop offset="1" stopColor="#1677ff" />
          </linearGradient>
          <linearGradient id={G("shardB")} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#60a5fa" />
            <stop offset="1" stopColor="#0b3a75" />
          </linearGradient>
          {glow("#38bdf8", 2.4, 0.75)}
        </defs>
        <circle cx="100" cy="100" r="94" fill="none" stroke={`url(#${G("ice")})`} strokeWidth="6" />
        <circle cx="100" cy="100" r="98.5" fill="none" stroke="rgba(224,242,254,0.35)" strokeWidth="0.8" />
        <g filter={`url(#${G("glow")})`}>
          {Array.from({ length: 12 }, (_, i) =>
            shard(i * 30, i * 30 + 15, 84, 97.5, i % 2 ? `url(#${G("shardA")})` : `url(#${G("shardB")})`, "rgba(255,255,255,0.55)", 0.7, 0.96),
          )}
          {Array.from({ length: 12 }, (_, i) =>
            shard(i * 30 + 15, i * 30 + 27, 86, 93.5, i % 2 ? "rgba(14,60,110,0.85)" : "rgba(96,165,250,0.7)", "rgba(255,255,255,0.25)", 0.5, 0.85),
          )}
        </g>
        <g className="p182-ring-rotor" style={{ animationDuration: "26s" }}>
          <circle cx="100" cy="100" r="82" fill="none" stroke="rgba(186,230,253,0.5)" strokeWidth="1" strokeDasharray="6 10" />
        </g>
        {sparkle(20, 96, 3.4, "#f0f9ff", "p182-ring-pulse", 0)}
        {sparkle(110, 95, 2.6, "#e0f2fe", "p182-ring-pulse", 0.9)}
        {sparkle(205, 96, 3.1, "#bae6fd", "p182-ring-pulse", 1.8)}
        {sparkle(300, 95, 2.4, "#f0f9ff", "p182-ring-pulse", 2.7)}
      </>
    );
  }

  if (def.id === "ring-sapphire-crown") {
    art = (
      <>
        <defs>
          <linearGradient id={G("chrome")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f1f5f9" />
            <stop offset="0.5" stopColor="#94a3b8" />
            <stop offset="1" stopColor="#475569" />
          </linearGradient>
          <radialGradient id={G("sapp")} cx="0.35" cy="0.3" r="1">
            <stop offset="0" stopColor="#93c5fd" />
            <stop offset="0.55" stopColor="#2563eb" />
            <stop offset="1" stopColor="#172554" />
          </radialGradient>
          {glow("#3b82f6", 2.8, 0.8)}
        </defs>
        <circle cx="100" cy="100" r="95" fill="none" stroke={`url(#${G("chrome")})`} strokeWidth="5" />
        <circle cx="100" cy="100" r="90" fill="none" stroke="#0f1c3d" strokeWidth="4.5" />
        <circle cx="100" cy="100" r="90" fill="none" stroke="rgba(147,197,253,0.55)" strokeWidth="0.9" />
        <g className="p182-ring-rotor" style={{ animationDuration: "22s" }}>
          {ticks(18, 95, 3.2, 4.2, "#cbd5e1", 0.9)}
        </g>
        {/* four sapphire gems on the diagonals */}
        {[45, 135, 225, 315].map((deg) => {
          const [cx, cy] = P(deg, 90);
          return (
            <g key={deg} filter={`url(#${G("glow")})`}>
              <polygon
                points={poly([[cx, cy - 5.4], [cx + 4.7, cy], [cx, cy + 5.4], [cx - 4.7, cy]])}
                fill={`url(#${G("sapp")})`} stroke="#dbeafe" strokeWidth="0.7"
              />
              <polygon
                points={poly([[cx, cy - 2.6], [cx + 2.2, cy], [cx, cy + 2.6], [cx - 2.2, cy]])}
                fill="rgba(255,255,255,0.5)" stroke="none" opacity="0.75"
              />
            </g>
          );
        })}
        {[0, 90, 180, 270].map((deg) => {
          const [cx, cy] = P(deg, 90);
          return <circle key={deg} cx={cx} cy={cy} r="1.7" fill="#60a5fa" className="p182-ring-pulse" style={{ animationDelay: `${deg / 360}s` }} />;
        })}
        <circle cx="100" cy="100" r="85.5" fill="none" stroke="#334155" strokeWidth="1.4" />
      </>
    );
  }

  if (def.id === "ring-emperor-gold") {
    art = (
      <>
        <defs>
          <linearGradient id={G("gold")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff3c4" />
            <stop offset="0.45" stopColor="#d4af37" />
            <stop offset="1" stopColor="#8a6a1f" />
          </linearGradient>
          <linearGradient id={G("gold2")} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fde68a" />
            <stop offset="1" stopColor="#a5791c" />
          </linearGradient>
          <radialGradient id={G("sapp")} cx="0.35" cy="0.3" r="1">
            <stop offset="0" stopColor="#bfdbfe" />
            <stop offset="0.55" stopColor="#2563eb" />
            <stop offset="1" stopColor="#1e3a8a" />
          </radialGradient>
          {glow("#facc15", 2.6, 0.75)}
        </defs>
        <circle cx="100" cy="100" r="95" fill="none" stroke={`url(#${G("gold")})`} strokeWidth="6.5" />
        <circle cx="100" cy="100" r="95" fill="none" stroke="rgba(255,247,207,0.7)" strokeWidth="1" opacity="0.8" />
        <circle cx="100" cy="100" r="89.5" fill="none" stroke="#4a3a10" strokeWidth="4" />
        <circle cx="100" cy="100" r="89.5" fill="none" stroke={`url(#${G("gold2")})`} strokeWidth="1.2" />
        <g className="p182-ring-rotor" style={{ animationDuration: "30s" }}>
          {ticks(22, 92.2, 2.4, 3, "#fff7cf", 0.8)}
        </g>
        {/* laurel leaves — two arcs of gold leaves */}
        {[190, 350].map((base) =>
          Array.from({ length: 6 }, (_, i) => {
            const deg = base + i * 8;
            const [cx, cy] = P(deg, 92);
            return (
              <ellipse
                key={`${base}-${i}`}
                cx={cx} cy={cy} rx="4.6" ry="1.9"
                fill={`url(#${G("gold2")})`} stroke="#6b5313" strokeWidth="0.5"
                transform={`rotate(${deg + 90} ${cx} ${cy})`}
                opacity={0.95}
              />
            );
          }),
        )}
        {/* sapphire crystal core at the crown */}
        <g filter={`url(#${G("glow")})`}>
          <polygon points="100,8 109,22 100,36 91,22" fill={`url(#${G("sapp")})`} stroke="#dbeafe" strokeWidth="0.9" />
          <polygon points="100,12 106,22 100,32 94,22" fill="rgba(255,255,255,0.45)" opacity="0.8" />
          <rect x="96.5" y="2.4" width="7" height="4.6" rx="1.6" fill={`url(#${G("gold")})`} stroke="#6b5313" strokeWidth="0.6" />
        </g>
        {sparkle(160, 97, 2.8, "#fff7cf", "p182-ring-pulse", 0.4)}
        {sparkle(268, 96, 2.3, "#fde68a", "p182-ring-pulse", 1.5)}
        {sparkle(70, 97, 2.5, "#fff3c4", "p182-ring-pulse", 2.3)}
      </>
    );
  }

  if (def.id === "ring-ceo-signet") {
    art = (
      <>
        <defs>
          <linearGradient id={G("titan")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#3d3d44" />
            <stop offset="0.5" stopColor="#141418" />
            <stop offset="1" stopColor="#0b0b0d" />
          </linearGradient>
          <linearGradient id={G("gold")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff7cf" />
            <stop offset="0.5" stopColor="#d4af37" />
            <stop offset="1" stopColor="#6b5313" />
          </linearGradient>
          <radialGradient id={G("core")} cx="0.35" cy="0.3" r="1">
            <stop offset="0" stopColor="#dbeafe" />
            <stop offset="0.5" stopColor="#1677ff" />
            <stop offset="1" stopColor="#0a2a66" />
          </radialGradient>
          {glow("#facc15", 3, 0.7)}
          {glow("#1677ff", 3.2, 0.9)}
        </defs>
        <g className="p182-ring-breathe">
          <circle cx="100" cy="100" r="95" fill="none" stroke={`url(#${G("titan")})`} strokeWidth="8.5" />
          <circle cx="100" cy="100" r="95" fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="0.9" />
          {ticks(24, 95, 3, 3.6, "#4a4a52", 0.95)}
          <circle cx="100" cy="100" r="89.5" fill="none" stroke={`url(#${G("gold")})`} strokeWidth="2.6" />
          <circle cx="100" cy="100" r="86.5" fill="none" stroke="#0b0b0d" strokeWidth="2" />
          {/* gold crown brackets */}
          {[350, 10].map((deg) => {
            const [x, y] = P(deg, 92);
            return (
              <rect key={deg} x={x - 3.4} y={y - 3.4} width="6.8" height="6.8" rx="1.6"
                fill={`url(#${G("gold")})`} stroke="#6b5313" strokeWidth="0.6"
                transform={`rotate(${deg} ${x} ${y})`} />
            );
          })}
          {/* the signet core — electric blue crystal over gold bezel */}
          <g filter={`url(#${G("glow")})`}>
            <rect x="94" y="0.8" width="12" height="6" rx="2" fill={`url(#${G("gold")})`} stroke="#6b5313" strokeWidth="0.6" />
            <polygon points="100,9 111,24 100,39 89,24" fill={`url(#${G("core")})`} stroke="#e0f2fe" strokeWidth="1" />
            <polygon points="100,13.5 107.4,24 100,34.5 92.6,24" fill="rgba(255,255,255,0.4)" opacity="0.85" />
          </g>
          {/* orbiting energy mote */}
          <g className="p182-ring-rotor" style={{ animationDuration: "9s" }}>
            <circle cx="100" cy="16" r="2.3" fill="#93c5fd" filter={`url(#${G("glow")})`} />
          </g>
          {sparkle(140, 97, 2.7, "#fff7cf", "p182-ring-pulse", 0.2)}
          {sparkle(230, 96, 2.4, "#facc15", "p182-ring-pulse", 1.1)}
          {sparkle(320, 97, 2.8, "#93c5fd", "p182-ring-pulse", 2)}
        </g>
      </>
    );
  }

  if (def.id === "ring-prestige-elite") {
    art = (
      <>
        <defs>
          <linearGradient id={G("plat")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f8fafc" />
            <stop offset="0.45" stopColor="#94a3b8" />
            <stop offset="1" stopColor="#475569" />
          </linearGradient>
          <linearGradient id={G("plat2")} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#e2e8f0" />
            <stop offset="1" stopColor="#64748b" />
          </linearGradient>
          <radialGradient id={G("sapp")} cx="0.35" cy="0.3" r="1">
            <stop offset="0" stopColor="#bfdbfe" />
            <stop offset="0.55" stopColor="#2563eb" />
            <stop offset="1" stopColor="#172554" />
          </radialGradient>
          {glow("#60a5fa", 2.4, 0.8)}
        </defs>
        {/* twin platinum bands — thin, precise, elegant */}
        <circle cx="100" cy="100" r="96" fill="none" stroke={`url(#${G("plat")})`} strokeWidth="5" />
        <circle cx="100" cy="100" r="96" fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth="0.8" opacity="0.7" />
        <circle cx="100" cy="100" r="90.5" fill="none" stroke={`url(#${G("plat2")})`} strokeWidth="2.2" />
        {/* quiet blue energy line — slow pulse */}
        <circle cx="100" cy="100" r="87" fill="none" stroke="#3b82f6" strokeWidth="1.4" strokeDasharray="150 260" strokeLinecap="round" filter={`url(#${G("glow")})`} className="p182-ring-rotor" style={{ animationDuration: "18s" }} />
        {/* four sapphire studs on the diagonals */}
        {[45, 135, 225, 315].map((deg) => {
          const [cx, cy] = P(deg, 93);
          return (
            <g key={deg} filter={`url(#${G("glow")})`}>
              <polygon points={poly([[cx, cy - 3.6], [cx + 3, cy], [cx, cy + 3.6], [cx - 3, cy]])} fill={`url(#${G("sapp")})`} stroke="#dbeafe" strokeWidth="0.5" />
            </g>
          );
        })}
        {ticks(24, 93, 1.6, 2.2, "#cbd5e1", 0.7)}
        {sparkle(15, 97, 2.2, "#f8fafc", "p182-ring-pulse", 0)}
        {sparkle(200, 96, 1.8, "#e2e8f0", "p182-ring-pulse", 1.4)}
      </>
    );
  }

  if (def.id === "ring-prestige-sovereign") {
    art = (
      <>
        <defs>
          <linearGradient id={G("gold")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff7cf" />
            <stop offset="0.45" stopColor="#d4af37" />
            <stop offset="1" stopColor="#6b5313" />
          </linearGradient>
          <linearGradient id={G("titan")} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#4a4a52" />
            <stop offset="1" stopColor="#1f1f24" />
          </linearGradient>
          <radialGradient id={G("ruby")} cx="0.35" cy="0.3" r="1">
            <stop offset="0" stopColor="#fef3c7" />
            <stop offset="0.5" stopColor="#f59e0b" />
            <stop offset="1" stopColor="#78350f" />
          </radialGradient>
          {glow("#facc15", 2.6, 0.75)}
        </defs>
        {/* chunky layered 3D build: gold bezel over a dark titanium under-band */}
        <circle cx="100" cy="100" r="97" fill="none" stroke={`url(#${G("titan")})`} strokeWidth="9" />
        <circle cx="100" cy="100" r="97" fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="0.9" />
        <circle cx="100" cy="100" r="91" fill="none" stroke={`url(#${G("gold")})`} strokeWidth="6" />
        <circle cx="100" cy="100" r="86" fill="none" stroke={`url(#${G("gold")})`} strokeWidth="1.6" />
        {/* eight raised gold plates around the bezel (multi-layer depth) */}
        {Array.from({ length: 8 }, (_, i) => {
          const deg = i * 45 + 22;
          const [x, y] = P(deg, 94);
          return (
            <rect key={deg} x={x - 4} y={y - 2.6} width="8" height="5.2" rx="1.4"
              fill={`url(#${G("gold")})`} stroke="#6b5313" strokeWidth="0.55"
              transform={`rotate(${deg} ${x} ${y})`} />
          );
        })}
        {/* laurel pair — regal ornament */}
        {[150, 210].map((base) =>
          Array.from({ length: 5 }, (_, i) => {
            const deg = base + i * 9;
            const [cx, cy] = P(deg, 92.5);
            return (
              <ellipse key={`${base}-${i}`} cx={cx} cy={cy} rx="4.2" ry="1.7"
                fill={`url(#${G("gold")})`} stroke="#6b5313" strokeWidth="0.45"
                transform={`rotate(${deg + 90} ${cx} ${cy})`} opacity={0.95} />
            );
          }),
        )}
        {/* crowned gem cluster at the top */}
        <g filter={`url(#${G("glow")})`}>
          <rect x="92" y="0.6" width="16" height="5.4" rx="1.8" fill={`url(#${G("gold")})`} stroke="#6b5313" strokeWidth="0.6" />
          <polygon points="100,8 110,21 100,34 90,21" fill={`url(#${G("ruby")})`} stroke="#fde68a" strokeWidth="0.8" />
          <polygon points="100,12 105.6,21 100,30 94.4,21" fill="rgba(255,255,255,0.4)" opacity="0.8" />
        </g>
        <g className="p182-ring-rotor" style={{ animationDuration: "26s" }}>
          {ticks(14, 83.5, 2, 2.6, "#f6e2a0", 0.55)}
        </g>
        {sparkle(120, 97, 2.4, "#fff7cf", "p182-ring-pulse", 0.6)}
        {sparkle(300, 96, 2, "#fde68a", "p182-ring-pulse", 1.8)}
      </>
    );
  }

  if (def.id === "ring-prestige-mythic") {
    art = (
      <>
        <defs>
          <linearGradient id={G("obsid")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#27272e" />
            <stop offset="0.5" stopColor="#0b0b0d" />
            <stop offset="1" stopColor="#18181b" />
          </linearGradient>
          <linearGradient id={G("crys")} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#a5f3fc" />
            <stop offset="1" stopColor="#0e7490" />
          </linearGradient>
          <radialGradient id={G("core")} cx="0.35" cy="0.3" r="1">
            <stop offset="0" stopColor="#cffafe" />
            <stop offset="0.5" stopColor="#22d3ee" />
            <stop offset="1" stopColor="#083344" />
          </radialGradient>
          {glow("#22d3ee", 2.8, 0.85)}
        </defs>
        {/* obsidian gear ring — notched facets */}
        <circle cx="100" cy="100" r="95" fill="none" stroke={`url(#${G("obsid")})`} strokeWidth="10" />
        {Array.from({ length: 16 }, (_, i) => {
          const deg = i * 22.5;
          const [x, y] = P(deg, 95);
          return (
            <rect key={deg} x={x - 3.2} y={y - 3.2} width="6.4" height="6.4" rx="1"
              fill="#18181b" stroke="#3f3f46" strokeWidth="0.6"
              transform={`rotate(${deg + 45} ${x} ${y})`} />
          );
        })}
        <circle cx="100" cy="100" r="95" fill="none" stroke="rgba(103,232,249,0.35)" strokeWidth="0.9" />
        {/* crystalline facet ring */}
        <g filter={`url(#${G("glow")})`}>
          {Array.from({ length: 10 }, (_, i) =>
            shard(i * 36, i * 36 + 16, 82, 88, i % 2 ? `url(#${G("crys")})` : "rgba(165, 243, 252, 0.85)", "rgba(255,255,255,0.5)", 0.6, 0.95),
          )}
        </g>
        {/* two counter-rotating electric arcs */}
        <g className="p182-ring-rotor" style={{ animationDuration: "10s" }}>
          <circle cx="100" cy="100" r="78" fill="none" stroke="#22d3ee" strokeWidth="1.6" strokeDasharray="90 200" strokeLinecap="round" />
        </g>
        <g className="p182-ring-rotor" style={{ animationDuration: "14s", animationDirection: "reverse" }}>
          <circle cx="100" cy="100" r="74" fill="none" stroke="#a5f3fc" strokeWidth="1" strokeDasharray="40 260" strokeLinecap="round" />
        </g>
        {/* the prism crystal crown */}
        <g filter={`url(#${G("glow")})`}>
          <rect x="93" y="0" width="14" height="5" rx="1.8" fill={`url(#${G("obsid")})`} stroke="#67e8f9" strokeWidth="0.7" />
          <polygon points="100,7.5 112,22 100,38 88,22" fill={`url(#${G("core")})`} stroke="#cffafe" strokeWidth="1" />
          <polygon points="100,12 107.4,22 100,33 92.6,22" fill="rgba(255,255,255,0.42)" opacity="0.85" />
        </g>
        {/* orbiting energy motes */}
        <g className="p182-ring-rotor" style={{ animationDuration: "8s" }}>
          <circle cx="100" cy="14" r="2.2" fill="#67e8f9" filter={`url(#${G("glow")})`} />
          <circle cx="186" cy="100" r="1.6" fill="#a5f3fc" filter={`url(#${G("glow")})`} />
        </g>
        {sparkle(60, 97, 2.6, "#cffafe", "p182-ring-pulse", 0.3)}
        {sparkle(250, 96, 2.2, "#67e8f9", "p182-ring-pulse", 1.2)}
      </>
    );
  }

  // P184 FIX (owner) — the wrapper now SIZES TO THE AVATAR (w-fit + the child
  // in normal flow), not to the parent container. Previously `w-full` let the
  // ring blow up to the hero-card width (~380px) while the avatar stayed
  // h-24 — the huge-ring bug on the profile. The SVG renders at 185% of the
  // avatar, centered: the avatar then exactly fills the art's designed clear
  // zone (r=54 of 200) and the band hugs it story-ring style on EVERY
  // surface (hero, public profile, frames previews) with identical
  // proportions. Overflow stays visible — the halo legitimately extends past
  // the wrapper box.
  return (
    <span
      data-frame={def.id}
      data-variant="ring"
      className={cn("relative block aspect-square w-fit", className)}
    >
      <svg
        viewBox="0 0 200 200"
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 z-10 h-[185%] w-[185%] -translate-x-1/2 -translate-y-1/2 overflow-visible"
      >
        {art}
      </svg>
      <span className="relative z-0 flex h-full w-full items-center justify-center">
        {children}
      </span>
    </span>
  );
}
