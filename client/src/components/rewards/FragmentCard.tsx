import { useMemo } from "react";
import { getFragment, RARITY_META, type FragmentDef, type Rarity } from "@shared/fragments";
import { PUZZLE_PIECE_PATHS } from "@/components/rewards/PropPuzzle";
import { cn } from "@/lib/utils";

export function rarityStyle(rarity: Rarity) {
  const meta = RARITY_META[rarity];
  return {
    color: meta.color,
    borderColor: `${meta.color}55`,
    background: `linear-gradient(180deg, transparent 55%, ${meta.color}1f 100%)`,
  };
}

/* P259 — readable text on every rarity color: white fill + soft dark stroke */
function isDarkColor(hex: string): boolean {
  const m = hex.replace("#", "");
  const r = parseInt(m.slice(0, 2), 16), g = parseInt(m.slice(2, 4), 16), b = parseInt(m.slice(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.55;
}

interface FragmentCardProps {
  fragmentId: string;
  count?: number;
  className?: string;
  footer?: React.ReactNode;
  highlight?: boolean;
}

/* ------------------------------------------------------------------ */
/* P288 — the fragment art IS its puzzle slice                          */
/*                                                                      */
/* The nine fragments of a set cut ONE shared 300×300 prop-account      */
/* artwork into the SAME interlocking 3×3 jigsaw the assembled puzzle   */
/* uses (PUZZLE_PIECE_PATHS): piece 1 carries the top-left slice,       */
/* piece 5 the center of the "$5,000" plate, piece 9 the bottom-right   */
/* slice — laid together the cards rebuild the picture. Rarity colors   */
/* stay on the border/label; the slice itself is the shared art.        */
/* ------------------------------------------------------------------ */

/** tier from the name: "5k$ 3" → { size: "5k$", num: 3 } */
function parseFragment(name: string): { tier: "5k$" | "10k$" | "25k$"; num: number } | null {
  const m = name.match(/^\s*(5k\$|10k\$|25k\$)\s*([1-9])\s*$/i);
  if (!m) return null;
  return { tier: m[1].toLowerCase().replace("K", "k") as "5k$" | "10k$" | "25k$", num: Number(m[2]) };
}

const TIER_THEME = {
  "5k$":  { deep: "#0c1a12", mid: "#123526", line: "#2fe08a", gold: "#fbbf24", label: "$5,000" },
  "10k$": { deep: "#1a1206", mid: "#3a2808", line: "#fbbf24", gold: "#fde68a", label: "$10,000" },
  "25k$": { deep: "#04110c", mid: "#0b2b22", line: "#34d399", gold: "#a7f3d0", label: "$25,000" },
} as const;

/** the ONE artwork every card of a tier slices — positioned by the piece's
    translate; skyId links the per-card gradient defs */
function SliceArtwork({ tier, skyId }: { tier: "5k$" | "10k$" | "25k$"; skyId: string }) {
  const th = TIER_THEME[tier];
  return (
    <g>
      {/* backdrop wash */}
      <rect width={300} height={300} fill={th.deep} />
      <rect width={300} height={300} fill={`url(#${skyId})`} />
      {/* faint quote grid */}
      <g stroke="rgba(255,255,255,0.05)" strokeWidth={1}>
        {[75, 150, 225].map((v) => (
          <g key={v}>
            <line x1={v} y1={0} x2={v} y2={300} />
            <line x1={0} y1={v} x2={300} y2={v} />
          </g>
        ))}
      </g>
      {/* candlestick field across the bottom two rows */}
      <g>
        {[
          [30, 240, 26, "#2ce08a"], [58, 252, 20, "#ff5563"], [86, 234, 34, "#2ce08a"],
          [114, 244, 22, "#ff5563"], [142, 226, 40, "#2ce08a"], [170, 238, 26, "#2ce08a"],
          [198, 250, 18, "#ff5563"], [226, 230, 36, "#2ce08a"], [254, 236, 30, "#2ce08a"],
        ].map(([x, y, h, c], i) => (
          <g key={i}>
            <rect x={(x as number) - 5} y={y as number} width={10} height={h as number} rx={2} fill={c as string} opacity={0.85} />
            <line x1={x as number} y1={(y as number) - 8} x2={x as number} y2={(y as number) + (h as number) + 8} stroke={c as string} strokeWidth={1.4} opacity={0.7} />
          </g>
        ))}
      </g>
      {/* rising trend line crossing all three columns */}
      <path d="M 0 258 L 60 246 L 120 252 L 180 216 L 240 190 L 300 148" fill="none" stroke={th.line} strokeWidth={3} strokeLinecap="round" opacity={0.9} />
      <path d="M 0 258 L 60 246 L 120 252 L 180 216 L 240 190 L 300 148" fill="none" stroke={th.line} strokeWidth={9} strokeLinecap="round" opacity={0.18} />
      {/* account-size plate in the exact center — slice 5 carries "$" and the
          core digits, 2/4/6/8 the outer glyphs, like a photo cut into 9 */}
      <g>
        <rect x={54} y={116} width={192} height={68} rx={14} fill={th.mid} opacity={0.92} />
        <rect x={54} y={116} width={192} height={68} rx={14} fill="none" stroke={th.gold} strokeWidth={1.6} opacity={0.8} />
        <text x={150} y={162} textAnchor="middle" fontSize={40} fontWeight={800} fill={th.gold} letterSpacing="1" style={{ paintOrder: "stroke", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
          {th.label}
        </text>
      </g>
      {/* eyebrow caption across the top row */}
      <text x={150} y={52} textAnchor="middle" fontSize={15} fontWeight={700} fill="rgba(255,255,255,0.72)" letterSpacing="6" style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
        PROP ACCOUNT
      </text>
      <text x={150} y={78} textAnchor="middle" fontSize={10} fontWeight={600} fill="rgba(255,255,255,0.42)" letterSpacing="4" style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
        CHRISTMAS FRAGMENT SET
      </text>
      {/* sparkle field so even corner slices carry real art */}
      {[[24, 96], [64, 140], [236, 104], [272, 148], [104, 268], [214, 272], [40, 176], [262, 208]].map(([x, y], i) => (
        <g key={i} opacity={0.5}>
          <circle cx={x} cy={y} r={2.2} fill={th.gold} />
          <circle cx={x} cy={y} r={6} fill={th.gold} opacity={0.18} />
        </g>
      ))}
      {/* laurel dots on the left/right edges (slices 1/4/7 · 3/6/9) */}
      {[[14, 210], [14, 238], [14, 266], [286, 210], [286, 238], [286, 266]].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={3.4} fill={th.line} opacity={0.55} />
      ))}
    </g>
  );
}

/** one interlocking puzzle piece clipping its slice of the shared artwork.
    The piece outlines live in BOARD coordinates (piece i sits at c*100, r*100
    on a 300×300 board), so the whole group translates by (-c*100, -r*100) —
    the clip, the artwork and both outline strokes move together, and the
    piece's own slice of the picture lands centered at the origin. */
function PuzzleSlice({ tier, num, rarityColor }: { tier: "5k$" | "10k$" | "25k$"; num: number; rarityColor: string }) {
  const idx = num - 1;
  const r = Math.floor(idx / 3);
  const c = idx % 3;
  const tierKey = tier.replace("$", "");
  // per-card ids: SVG defs ids must stay unique across the whole document
  const skyId = `frag-sky-${tierKey}-${num}`;
  const clipId = `frag-clip-${tierKey}-${num}`;
  return (
    /* the 22px knobs poke out of every side → the viewport pads 26 units */
    <svg viewBox="-27 -27 154 154" width={92} height={92} aria-hidden className="shrink-0">
      <defs>
        <linearGradient id={skyId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={TIER_THEME[tier].mid} />
          <stop offset="100%" stopColor={TIER_THEME[tier].deep} />
        </linearGradient>
        <clipPath id={clipId}>
          <path d={PUZZLE_PIECE_PATHS[idx]} />
        </clipPath>
      </defs>
      <g transform={`translate(${-c * 100} ${-r * 100})`}>
        <g clipPath={`url(#${clipId})`}>
          <SliceArtwork tier={tier} skyId={skyId} />
        </g>
        {/* interlocking outline + rarity-tinted edge light */}
        <path d={PUZZLE_PIECE_PATHS[idx]} fill="none" stroke="rgba(0,0,0,0.55)" strokeWidth={2} />
        <path d={PUZZLE_PIECE_PATHS[idx]} fill="none" stroke={rarityColor} strokeWidth={1.1} opacity={0.85} />
      </g>
    </svg>
  );
}

/* P259 fallback for names outside the 5k/10k/25k sets (custom cases): the
   original single-piece silhouette */
function PuzzleArt({ color, sizeLabel, num }: { color: string; sizeLabel: string; num: string }) {
  const light = !isDarkColor(color);
  const txt = light ? "rgba(0,0,0,0.78)" : "rgba(255,255,255,0.95)";
  return (
    <svg viewBox="0 0 100 100" width={88} height={88} aria-hidden className="shrink-0">
      <path
        d="M18 22 h24 a11 11 0 1 1 16 0 h24 v24 a11 11 0 1 0 0 16 v24 h-24 a11 11 0 1 0 -16 0 h-24 v-24 a11 11 0 1 1 0 -16 z"
        fill={color}
        opacity="0.92"
      />
      <text x="50" y="47" textAnchor="middle" fontSize="14" fontWeight="800" fill={txt} style={{ paintOrder: "stroke" }} stroke="rgba(0,0,0,0.25)" strokeWidth="0.6">
        {sizeLabel}
      </text>
      <text x="50" y="66" textAnchor="middle" fontSize="11" fontWeight="700" fill={txt} opacity="0.85">
        {num}
      </text>
    </svg>
  );
}

/* P259 — "liquid glass" listing/inventory card. Rarity colors come from the
   ONE shared mapping (RARITY_META) — never invented here. Hover lifts 3px
   with a soft glow in the rarity color (transform-only animation).
   P297 (owner) — the card BACKGROUND is no longer a loud rarity-color slab
   (the old 160° gradient flooded the whole card in blue/purple/red): it is
   now a deep dark glass panel that only TINTS toward the rarity color at
   the top edge — the rarity identity stays on the border hairline, the
   badge, the piece outline and the CS2-style bottom bar, and the jigsaw
   slice art reads at full contrast on every rarity. */
export function FragmentCard({ fragmentId, count, className, footer, highlight }: FragmentCardProps) {
  const fragment = useMemo<FragmentDef>(() => getFragment(fragmentId) || FRAGMENTS_FALLBACK, [fragmentId]);
  const meta = RARITY_META[fragment.rarity];
  const c = meta.color;
  const parsed = useMemo(() => parseFragment(fragment.name), [fragment.name]);
  const m = fragment.name.match(/\$?\s*(\d+\s*[kK]?\$?)\s*(\d+)?/);
  const sizeLabel = m ? (m[1].includes("$") ? m[1].replace(/\s+/, "") : `$${m[1].replace(/\s+/, "")}`) : "Prop";
  const num = m?.[2] ? `#${m[2]}` : "";
  const badgeText = isDarkColor(c) ? "rgba(255,255,255,0.95)" : "rgba(0,0,0,0.8)";

  return (
    <div
      className={cn(
        "group relative flex flex-col items-center gap-2.5 overflow-hidden rounded-[22px] border p-3.5 text-center transition-transform duration-200",
        "fragment-glass",
        className,
      )}
      style={{
        borderColor: `${c}40`,
        background: `linear-gradient(180deg, ${c}26, ${c}0f 42%, rgba(3,7,5,0.55) 100%)`,
        boxShadow: `inset 0 1px 1px rgba(255,255,255,0.35), 0 14px 30px rgba(0,0,0,0.5)${highlight ? `, 0 0 26px ${c}59` : ""}`,
        // @ts-expect-error CSS custom property
        "--frag-c": c,
      }}
    >
      {typeof count === "number" && count > 1 && (
        <span className="absolute right-2 top-2 rounded-full px-2 py-0.5 text-xs font-bold" style={{ backgroundColor: `${c}33`, color: badgeText }}>
          ×{count}
        </span>
      )}
      {parsed ? (
        /* P288 — the fragment shows ITS OWN puzzle slice of the shared
           set artwork (piece 1 = top-left … piece 9 = bottom-right) */
        <PuzzleSlice tier={parsed.tier} num={parsed.num} rarityColor={c} />
      ) : (
        <PuzzleArt color={c} sizeLabel={sizeLabel} num={num} />
      )}
      <p className="text-sm font-bold leading-tight text-white">{fragment.name}</p>
      <span className="rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider" style={{ backgroundColor: c, color: badgeText }}>
        {meta.label}
      </span>
      {footer}
      {/* CS2-style rarity bar */}
      <div className="absolute bottom-0 left-0 h-1 w-full opacity-80" style={{ background: `linear-gradient(90deg, ${c}00, ${c}, ${c}00)` }} />
    </div>
  );
}

const FRAGMENTS_FALLBACK: FragmentDef = {
  id: "unknown",
  name: "Unknown",
  icon: "Crown",
  rarity: "common",
  dropPercent: 0,
};
