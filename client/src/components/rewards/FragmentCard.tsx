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
/* P303 keeps each card's own numbered, interlocking puzzle silhouette.  */
/* P308 adds the rarity-specific energy glow and particles while keeping  */
/* the card layout, count, labels and piece geometry intact.              */
/* ------------------------------------------------------------------ */

/** tier from the name: "5k$ 3" → { size: "5k$", num: 3 } */
function parseFragment(name: string): { tier: "5k$" | "10k$" | "25k$"; num: number } | null {
  const m = name.match(/^\s*(5k\$|10k\$|25k\$)\s*([1-9])\s*$/i);
  if (!m) return null;
  return { tier: m[1].toLowerCase().replace("K", "k") as "5k$" | "10k$" | "25k$", num: Number(m[2]) };
}

const ENERGY_TONES: Record<Rarity, { deep: string; mid: string; glow: string; core: string }> = {
  common: { deep: "#061820", mid: "#07566a", glow: "#67e8f9", core: "#cffafe" },
  rare: { deep: "#08142a", mid: "#1d4ed8", glow: "#60a5fa", core: "#dbeafe" },
  epic: { deep: "#190b2b", mid: "#6d28d9", glow: "#c084fc", core: "#f3e8ff" },
  covert: { deep: "#26080e", mid: "#b91c32", glow: "#fb7185", core: "#ffe4e6" },
  mythic: { deep: "#281a04", mid: "#a16207", glow: "#facc15", core: "#fff4b0" },
  black: { deep: "#111827", mid: "#374151", glow: "#9ca3af", core: "#f3f4f6" },
};

/** A glowing interlocking energy piece. The rarity palette colors its fill
    and rim while the large piece number remains centered and readable. */
function PlainPiece({
  tier,
  num,
  rarity,
  locked,
}: {
  tier: "5k$" | "10k$" | "25k$";
  num: number;
  rarity: Rarity;
  locked: boolean;
}) {
  const idx = num - 1;
  const r = Math.floor(idx / 3);
  const c = idx % 3;
  const tierKey = tier.replace("$", "");
  const tone = ENERGY_TONES[rarity];
  // Per-card ids keep SVG references unique across all three collections.
  const fillId = `frag-fill-${tierKey}-${num}`;
  const glowId = `frag-glow-${tierKey}-${num}`;
  const rimId = `frag-rim-${tierKey}-${num}`;
  const clipId = `frag-clip-${tierKey}-${num}`;
  return (
    /* the 22px knobs poke out of every side → the viewport pads 26 units */
    <svg viewBox="-27 -27 154 154" width={92} height={92} aria-hidden className="shrink-0">
      <defs>
        <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={tone.mid} />
          <stop offset="100%" stopColor={tone.deep} />
        </linearGradient>
        <radialGradient id={glowId} cx="0.4" cy="0.3" r="0.8">
          <stop offset="0%" stopColor={tone.core} stopOpacity="0.4" />
          <stop offset="55%" stopColor={tone.glow} stopOpacity="0.18" />
          <stop offset="100%" stopColor={tone.glow} stopOpacity="0" />
        </radialGradient>
        <filter id={rimId} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="2.2" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <clipPath id={clipId}>
          <path d={PUZZLE_PIECE_PATHS[idx]} />
        </clipPath>
      </defs>
      <g transform={`translate(${-c * 100} ${-r * 100})`}>
        <g clipPath={`url(#${clipId})`}>
          <rect x={c * 100} y={r * 100} width={100} height={100} fill={`url(#${fillId})`} />
          <rect x={c * 100} y={r * 100} width={100} height={100} fill={`url(#${glowId})`} />
          <path
            d={`M ${c * 100 + 12} ${r * 100 + 26} Q ${c * 100 + 48} ${r * 100 + 7} ${c * 100 + 84} ${r * 100 + 25}`}
            fill="none"
            stroke={tone.core}
            strokeWidth="2.2"
            strokeLinecap="round"
            opacity="0.4"
          />
          {Array.from({ length: 5 }, (_, i) => (
            <circle
              key={i}
              className="frag-particle"
              cx={c * 100 + 19 + ((i * 29) % 63)}
              cy={r * 100 + 35 + ((i * 37) % 48)}
              r={i % 2 === 0 ? 1.8 : 1.2}
              fill={tone.core}
              opacity={0.55 + (i % 3) * 0.12}
              style={{ animationDelay: `${(i * 0.43) % 2.2}s` }}
            />
          ))}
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
        {/* Rim light and a low, rarity-colored halo */}
        <path d={PUZZLE_PIECE_PATHS[idx]} fill="none" stroke={tone.glow} strokeWidth={3.2} opacity={0.6} filter={`url(#${rimId})`} />
        <path d={PUZZLE_PIECE_PATHS[idx]} fill="none" stroke="rgba(0,0,0,0.55)" strokeWidth={2} />
        <path d={PUZZLE_PIECE_PATHS[idx]} fill="none" stroke={tone.core} strokeWidth={1} opacity={0.9} />
        {locked && rarity === "mythic" && (
          <g transform={`translate(${c * 100 + 75} ${r * 100 + 25})`}>
            <circle r="12" fill="rgba(15,10,2,0.82)" stroke="#facc15" strokeWidth="1.2" />
            <rect x="-4.2" y="-1" width="8.4" height="7" rx="1.5" fill="none" stroke="#fff4b0" strokeWidth="1.4" />
            <path d="M-2.5 -1 v-2.4 a2.5 2.5 0 0 1 5 0 V-1" fill="none" stroke="#fff4b0" strokeWidth="1.4" strokeLinecap="round" />
          </g>
        )}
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
   P303 (owner) — each card keeps its own interlocking jigsaw silhouette and
   piece number — 5k$ 1…9 / 10k$ 1…9 / 25k$ 1…9.
   P308 (owner) — rarity-colored energy glow, rim lighting and particles
   without changing the card layout. */
export function FragmentCard({ fragmentId, count, className, footer, highlight }: FragmentCardProps) {
  const fragment = useMemo<FragmentDef>(() => getFragment(fragmentId) || FRAGMENTS_FALLBACK, [fragmentId]);
  const meta = RARITY_META[fragment.rarity];
  const c = meta.color;
  const energy = ENERGY_TONES[fragment.rarity];
  const isMythic = fragment.rarity === "mythic";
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
        borderColor: isMythic ? `${energy.glow}88` : `${c}40`,
        background: `linear-gradient(180deg, ${c}26, ${c}0f 42%, rgba(3,7,5,0.55) 100%)`,
        boxShadow: `inset 0 1px 1px rgba(255,255,255,0.35), 0 14px 30px rgba(0,0,0,0.5)${highlight || isMythic ? `, 0 0 26px ${energy.glow}59` : ""}`,
        // @ts-expect-error CSS custom property
        "--frag-c": energy.glow,
      }}
    >
      {typeof count === "number" && count > 1 && (
        <span className="absolute right-2 top-2 rounded-full px-2 py-0.5 text-xs font-bold" style={{ backgroundColor: `${c}33`, color: badgeText }}>
          ×{count}
        </span>
      )}
      {parsed ? (
        /* Each fragment uses its own numbered interlocking puzzle piece. */
        <PlainPiece tier={parsed.tier} num={parsed.num} rarity={fragment.rarity} locked={count === 0} />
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
