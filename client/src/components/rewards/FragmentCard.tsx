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
/* P303 (owner) — the fragment card shows a PLAIN puzzle piece          */
/*                                                                      */
/* The owner asked for the cards 'rasmsiz, oddiy puzzle holatida' —      */
/* WITHOUT the shared prop-account artwork, each card just a plain       */
/* jigsaw piece carrying ITS number: 5k$ 1…9, 10k$ 1…9, 25k$ 1…9. The    */
/* piece KEEPS its real interlocking shape (PUZZLE_PIECE_PATHS — piece   */
/* 1 is the top-left cell of the 3×3 board, piece 9 the bottom-right),   */
/* filled with the tier's own quiet gradient and the big piece number    */
/* printed on the fill. Rarity identity stays on the border/badge/name   */
/* and the subtle rarity-tinted edge light, per P297.                    */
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

/** one PLAIN interlocking puzzle piece (no artwork): the tier gradient
    fills the piece's own 100×100 cell of the 3×3 board and the big piece
    number sits at its center. The piece outlines live in BOARD coordinates
    (piece i sits at c*100, r*100 on a 300×300 board), so the whole group
    translates by (-c*100, -r*100) — fill, number and outlines move
    together and the piece lands centered at the origin. */
function PlainPiece({ tier, num, rarityColor }: { tier: "5k$" | "10k$" | "25k$"; num: number; rarityColor: string }) {
  const idx = num - 1;
  const r = Math.floor(idx / 3);
  const c = idx % 3;
  const tierKey = tier.replace("$", "");
  // per-card ids: SVG defs ids must stay unique across the whole document
  const fillId = `frag-fill-${tierKey}-${num}`;
  const clipId = `frag-clip-${tierKey}-${num}`;
  return (
    /* the 22px knobs poke out of every side → the viewport pads 26 units */
    <svg viewBox="-27 -27 154 154" width={92} height={92} aria-hidden className="shrink-0">
      <defs>
        <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={TIER_THEME[tier].mid} />
          <stop offset="100%" stopColor={TIER_THEME[tier].deep} />
        </linearGradient>
        <clipPath id={clipId}>
          <path d={PUZZLE_PIECE_PATHS[idx]} />
        </clipPath>
      </defs>
      <g transform={`translate(${-c * 100} ${-r * 100})`}>
        <g clipPath={`url(#${clipId})`}>
          <rect x={c * 100} y={r * 100} width={100} height={100} fill={`url(#${fillId})`} />
          {/* a faint inner sheen so the fill does not read flat */}
          <rect x={c * 100} y={r * 100} width={100} height={26} fill="rgba(255,255,255,0.07)" />
          {/* the piece number — 'which puzzle piece this is' */}
          <text
            x={c * 100 + 50}
            y={r * 100 + 61}
            textAnchor="middle"
            fontSize={34}
            fontWeight={800}
            fill="rgba(255,255,255,0.94)"
            style={{ paintOrder: "stroke", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}
            stroke="rgba(0,0,0,0.4)"
            strokeWidth={1.2}
          >
            {num}
          </text>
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
   badge, the piece outline and the CS2-style bottom bar.
   P303 (owner) — the piece itself is now PLAIN (no prop-account artwork):
   each card shows its own interlocking jigsaw silhouette with the big
   piece number on the fill — 5k$ 1…9 / 10k$ 1…9 / 25k$ 1…9. */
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
        /* P303 (owner) — the fragment is a PLAIN jigsaw piece (no artwork)
           carrying its own number: piece 1 = top-left … piece 9 = bottom-right */
        <PlainPiece tier={parsed.tier} num={parsed.num} rarityColor={c} />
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
