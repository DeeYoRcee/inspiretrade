/**
 * P184 R2 (owner) — ORNAMENTAL PROFILE FRAME ART.
 *
 * The owner pointed at game-quality "circle frame packs" (laurel wreaths,
 * winged crests, crowns) and asked for the profile frames to look like that
 * instead of the plain colored band. FrameArt draws each frame def as layered
 * SVG ORNAMENT around the avatar (same geometry as RingArt: wrapper sized to
 * the avatar, SVG at 114% so the ornament rides the avatar's stroke):
 *
 *   · laurel  — two symmetric leaf branches (rookie / contender / apex)
 *   · wings   — feathered side fans + gem studs (expert / pro)
 *   · crown   — winged crest + crown points (vip / ceo)
 *   · wreath  — full leaf ring + bottom ribbon (trader-week/month/year)
 *   · prestige wrappers reuse the laurel/crown/crystal archetypes
 *
 * Pure SVG + the shared subtle animation classes; static under
 * prefers-reduced-motion. Ownership/equip logic untouched — visual layer
 * only, everything reads from the shared catalog defs.
 */
import { useId } from "react";
import type { FrameDef } from "@shared/frames";
import { cn } from "@/lib/utils";

type Archetype = "laurel" | "wings" | "crown" | "wreath" | "crystal";

const FRAME_STYLE: Record<string, { arch: Archetype; metal: [string, string]; accent: string; glow: string }> = {
  rookie: { arch: "laurel", metal: ["#e2e8f0", "#64748b"], accent: "#93c5fd", glow: "rgba(148,163,184,0.5)" },
  contender: { arch: "laurel", metal: ["#93c5fd", "#1d4ed8"], accent: "#60a5fa", glow: "rgba(59,130,246,0.5)" },
  apex: { arch: "laurel", metal: ["#fde68a", "#a16207"], accent: "#facc15", glow: "rgba(250,204,21,0.5)" },
  expert: { arch: "wings", metal: ["#d8b4fe", "#7e22ce"], accent: "#a855f7", glow: "rgba(168,85,247,0.5)" },
  pro: { arch: "wings", metal: ["#fdba74", "#c2410c"], accent: "#fb923c", glow: "rgba(249,115,22,0.55)" },
  vip: { arch: "crown", metal: ["#fef3c7", "#b8860b"], accent: "#fbbf24", glow: "rgba(250,204,21,0.6)" },
  ceo: { arch: "crown", metal: ["#facc15", "#78350f"], accent: "#fbbf24", glow: "rgba(250,204,21,0.55)" },
  "trader-week": { arch: "wreath", metal: ["#a5f3fc", "#0e7490"], accent: "#22d3ee", glow: "rgba(34,211,238,0.5)" },
  "trader-month": { arch: "wreath", metal: ["#d8b4fe", "#6d28d9"], accent: "#a855f7", glow: "rgba(168,85,247,0.5)" },
  "trader-year": { arch: "wreath", metal: ["#fde68a", "#92400e"], accent: "#fbbf24", glow: "rgba(251,191,36,0.55)" },
  "frame-prestige-elite": { arch: "laurel", metal: ["#f8fafc", "#475569"], accent: "#60a5fa", glow: "rgba(203,213,225,0.55)" },
  "frame-prestige-sovereign": { arch: "crown", metal: ["#fde68a", "#6b5313"], accent: "#facc15", glow: "rgba(250,204,21,0.55)" },
  "frame-prestige-mythic": { arch: "crystal", metal: ["#67e8f9", "#083344"], accent: "#22d3ee", glow: "rgba(34,211,238,0.6)" },
};

const P = (deg: number, r: number) => {
  const a = (deg * Math.PI) / 180;
  return [100 + r * Math.cos(a), 100 + r * Math.sin(a)] as const;
};

/** one laurel leaf along the branch */
function leaf(deg: number, r: number, len: number, w: number, fill: string, stroke: string, key: number) {
  const [x, y] = P(deg, r);
  return (
    <ellipse
      key={key}
      cx={x}
      cy={y}
      rx={len}
      ry={w}
      fill={fill}
      stroke={stroke}
      strokeWidth="0.5"
      transform={`rotate(${deg + 90} ${x} ${y})`}
    />
  );
}

/** a laurel branch from deg0..deg1 (leaves growing outward) */
function branch(deg0: number, deg1: number, count: number, r: number, fill: string, stroke: string) {
  return Array.from({ length: count }, (_, i) => {
    const deg = deg0 + ((deg1 - deg0) * i) / (count - 1);
    const grow = 1 - 0.35 * (i / (count - 1));
    return leaf(deg, r, 7.5 * grow, 2.6 * grow, fill, stroke, i);
  });
}

export function FrameArt({ def, className, children }: { def: FrameDef; className?: string; children: React.ReactNode }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const G = (n: string) => `${uid}-${n}`;
  const st = FRAME_STYLE[def.id] ?? { arch: "laurel" as Archetype, metal: ["#e2e8f0", "#64748b"] as [string, string], accent: "#94a3b8", glow: "rgba(148,163,184,0.5)" };
  const [m1, m2] = st.metal;

  let art: React.ReactNode;
  if (st.arch === "laurel") {
    art = (
      <>
        <defs>
          <linearGradient id={G("m")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={m1} />
            <stop offset="1" stopColor={m2} />
          </linearGradient>
          <filter id={G("g")} x="-40%" y="-40%" width="180%" height="180%">
            <feDropShadow dx="0" dy="0" stdDeviation="2.6" floodColor={st.accent} floodOpacity="0.8" />
          </filter>
        </defs>
        {/* the base ring — a fine stroke sitting on the avatar edge */}
        <circle cx="100" cy="100" r="88" fill="none" stroke={`url(#${G("m")})`} strokeWidth="3" />
        <circle cx="100" cy="100" r="84.5" fill="none" stroke={st.accent} strokeWidth="0.8" opacity="0.55" />
        {/* the two laurel branches, open at the top */}
        <g filter={`url(#${G("g")})`}>
          {branch(100, 216, 8, 89, `url(#${G("m")})`, m2)}
          {branch(80, -36, 8, 89, `url(#${G("m")})`, m2)}
        </g>
        {/* bottom join gems + top sparkles */}
        {[262, 278].map((deg, i) => {
          const [x, y] = P(deg, 89);
          return <circle key={i} cx={x} cy={y} r="2.6" fill={st.accent} stroke={m1} strokeWidth="0.6" />;
        })}
        <path d={`M ${P(-58, 92)[0]} ${P(-58, 92)[1]} l 2.6 4.6 l 4.6 2.6 l -4.6 2.6 l -2.6 4.6 l -2.6 -4.6 l -4.6 -2.6 l 4.6 -2.6 Z`} fill={st.accent} className="p182-ring-pulse" />
      </>
    );
  } else if (st.arch === "wings") {
    art = (
      <>
        <defs>
          <linearGradient id={G("m")} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={m1} />
            <stop offset="1" stopColor={m2} />
          </linearGradient>
          <filter id={G("g")} x="-40%" y="-40%" width="180%" height="180%">
            <feDropShadow dx="0" dy="0" stdDeviation="2.6" floodColor={st.accent} floodOpacity="0.8" />
          </filter>
        </defs>
        <circle cx="100" cy="100" r="88" fill="none" stroke={`url(#${G("m")})`} strokeWidth="3" />
        {/* feathered wing fans on both flanks */}
        {[1, -1].map((side) => (
          <g key={side} filter={`url(#${G("g")})`}>
            {Array.from({ length: 6 }, (_, i) => {
              const deg = side > 0 ? 128 + i * 15 : 52 - i * 15;
              const len = 20 - i * 1.6;
              const [x, y] = P(deg, 88);
              return (
                <polygon
                  key={i}
                  points={`${x},${y - 2.4} ${x + side * len * 0.9},${y - 6.4 * (1 - i * 0.13)} ${x + side * len * 0.9},${y + 5.2 * (1 - i * 0.13)} ${x},${y + 2.4}`}
                  fill={`url(#${G("m")})`}
                  stroke={m2}
                  strokeWidth="0.55"
                />
              );
            })}
          </g>
        ))}
        {/* top crest trio */}
        {[-90, -74, -106].map((deg, i) => {
          const [x, y] = P(deg, 90);
          return <polygon key={i} points={`${x},${y - 7} ${x + 3},${y + 1} ${x - 3},${y + 1}`} fill={st.accent} stroke={m1} strokeWidth="0.6" />;
        })}
        <circle cx="100" cy="12" r="3" fill={st.accent} className="p182-ring-pulse" />
      </>
    );
  } else if (st.arch === "crown") {
    art = (
      <>
        <defs>
          <linearGradient id={G("m")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={m1} />
            <stop offset="0.5" stopColor={st.accent} />
            <stop offset="1" stopColor={m2} />
          </linearGradient>
          <filter id={G("g")} x="-40%" y="-40%" width="180%" height="180%">
            <feDropShadow dx="0" dy="0" stdDeviation="2.8" floodColor={st.accent} floodOpacity="0.85" />
          </filter>
        </defs>
        <circle cx="100" cy="100" r="88" fill="none" stroke={`url(#${G("m")})`} strokeWidth="4" />
        <circle cx="100" cy="100" r="84" fill="none" stroke={m2} strokeWidth="1" opacity="0.8" />
        {/* crown points around the crown */}
        <g filter={`url(#${G("g")})`}>
          {[-125, -104, -83, -76, -55].map((deg, i) => {
            const [x, y] = P(deg, 89);
            const h = i === 2 ? 15 : 9;
            return (
              <polygon
                key={i}
                points={`${P(deg, 89 + h)[0]},${P(deg, 89 + h)[1]} ${P(deg + 5.5, 86)[0]},${P(deg + 5.5, 86)[1]} ${P(deg - 5.5, 86)[0]},${P(deg - 5.5, 86)[1]}`}
                fill={`url(#${G("m")})`}
                stroke={m2}
                strokeWidth="0.6"
              />
            );
          })}
        </g>
        {/* side laurels + gems */}
        {branch(118, 204, 6, 89, `url(#${G("m")})`, m2)}
        {branch(62, -24, 6, 89, `url(#${G("m")})`, m2)}
        {[249, 291].map((deg, i) => {
          const [x, y] = P(deg, 90);
          return <circle key={i} cx={x} cy={y} r="2.8" fill={st.accent} stroke={m1} strokeWidth="0.6" filter={`url(#${G("g")})`} />;
        })}
        <circle cx="100" cy="8.5" r="2.6" fill={st.accent} className="p182-ring-pulse" />
      </>
    );
  } else if (st.arch === "wreath") {
    art = (
      <>
        <defs>
          <linearGradient id={G("m")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={m1} />
            <stop offset="1" stopColor={m2} />
          </linearGradient>
          <filter id={G("g")} x="-40%" y="-40%" width="180%" height="180%">
            <feDropShadow dx="0" dy="0" stdDeviation="2.4" floodColor={st.accent} floodOpacity="0.8" />
          </filter>
        </defs>
        {/* full leaf ring, slightly larger leaves at the flanks */}
        <g filter={`url(#${G("g")})`}>
          {Array.from({ length: 26 }, (_, i) => {
            const deg = i * (360 / 26);
            const grow = 1 + 0.25 * Math.sin((deg * Math.PI) / 180);
            return leaf(deg, 89, 7 * grow, 2.5 * grow, `url(#${G("m")})`, m2, i);
          })}
        </g>
        <circle cx="100" cy="100" r="84" fill="none" stroke={st.accent} strokeWidth="0.9" opacity="0.6" />
        {/* bottom ribbon */}
        <g filter={`url(#${G("g")})`}>
          <polygon points="100,196 88,188 112,188" fill={st.accent} stroke={m1} strokeWidth="0.7" />
          <circle cx="100" cy="186" r="3" fill={m1} stroke={m2} strokeWidth="0.5" />
        </g>
        {sparklePath(-52, 95, st.accent)}
      </>
    );
  } else {
    // crystal — obsidian band + floating crystal shards (Mythic)
    art = (
      <>
        <defs>
          <linearGradient id={G("m")} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={m2} />
            <stop offset="0.55" stopColor={m1} />
            <stop offset="1" stopColor={m2} />
          </linearGradient>
          <filter id={G("g")} x="-40%" y="-40%" width="180%" height="180%">
            <feDropShadow dx="0" dy="0" stdDeviation="3" floodColor={st.accent} floodOpacity="0.9" />
          </filter>
        </defs>
        <circle cx="100" cy="100" r="88" fill="none" stroke={`url(#${G("m")})`} strokeWidth="5" />
        <circle cx="100" cy="100" r="88" fill="none" stroke={st.accent} strokeWidth="0.9" opacity="0.7" />
        <g filter={`url(#${G("g")})`} className="p182-ring-rotor" style={{ animationDuration: "22s" }}>
          {Array.from({ length: 8 }, (_, i) => {
            const deg = i * 45 + 12;
            const [x, y] = P(deg, 92);
            return (
              <polygon key={i} points={`${x},${y - 6} ${x + 4.6},${y} ${x},${y + 6} ${x - 4.6},${y}`} fill={m1} stroke="#cffafe" strokeWidth="0.6" opacity="0.9" />
            );
          })}
        </g>
        {sparklePath(-90, 100, "#cffafe")}
        {sparklePath(148, 96, st.accent)}
      </>
    );
  }

  // identical wrapper geometry to RingArt — the ornament rides the avatar's
  // stroke; the wrapper centers itself inside any container
  return (
    <span data-frame={def.id} data-variant="ring" className={cn("relative mx-auto block aspect-square w-fit", className)}>
      <svg
        viewBox="0 0 200 200"
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 z-10 h-[114%] w-[114%] -translate-x-1/2 -translate-y-1/2 overflow-visible"
      >
        {art}
      </svg>
      <span className="relative z-0 flex h-full w-full items-center justify-center">{children}</span>
    </span>
  );
}

function sparklePath(deg: number, r: number, fill: string) {
  const [x, y] = P(deg, r);
  return (
    <path
      d={`M ${x} ${y - 5} L ${x + 1.4} ${y - 1.4} L ${x + 5} ${y} L ${x + 1.4} ${y + 1.4} L ${x} ${y + 5} L ${x - 1.4} ${y + 1.4} L ${x - 5} ${y} L ${x - 1.4} ${y - 1.4} Z`}
      fill={fill}
      className="p182-ring-pulse"
    />
  );
}
