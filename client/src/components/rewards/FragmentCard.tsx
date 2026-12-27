import { useMemo } from "react";
import { getFragment, RARITY_META, type FragmentDef, type Rarity } from "@shared/fragments";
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

/* P259 — puzzle piece art (110px) filled with the rarity color, showing the
   prop size and the fragment number from the item data. */
function PuzzleArt({ color, sizeLabel, num }: { color: string; sizeLabel: string; num: string }) {
  const light = !isDarkColor(color);
  const txt = light ? "rgba(0,0,0,0.78)" : "rgba(255,255,255,0.95)";
  return (
    <svg viewBox="0 0 100 100" width={110} height={110} aria-hidden className="shrink-0">
      <path
        d="M18 22 h24 a11 11 0 1 1 16 0 h24 v24 a11 11 0 1 0 0 16 v24 h-24 a11 11 0 1 0 -16 0 h-24 v-24 a11 11 0 1 1 0 -16 z"
        fill={color}
        opacity="0.92"
      />
      <text x="50" y="47" textAnchor="middle" fontSize="15" fontWeight="800" fill={txt} style={{ paintOrder: "stroke" }} stroke="rgba(0,0,0,0.25)" strokeWidth="0.6">
        {sizeLabel}
      </text>
      <text x="50" y="66" textAnchor="middle" fontSize="12" fontWeight="700" fill={txt} opacity="0.85">
        {num}
      </text>
    </svg>
  );
}

/* P259 — "liquid glass" listing/inventory card. Rarity colors come from the
   ONE shared mapping (RARITY_META) — never invented here. Hover lifts 3px
   with a soft glow in the rarity color (transform-only animation). */
export function FragmentCard({ fragmentId, count, className, footer, highlight }: FragmentCardProps) {
  const fragment = useMemo<FragmentDef>(() => getFragment(fragmentId) || FRAGMENTS_FALLBACK, [fragmentId]);
  const meta = RARITY_META[fragment.rarity];
  const c = meta.color;
  const m = fragment.name.match(/\$?\s*(\d+\s*[kK]?\$?)\s*(\d+)?/);
  const sizeLabel = m ? (m[1].includes("$") ? m[1].replace(/\s+/, "") : `$${m[1].replace(/\s+/, "")}`) : "Prop";
  const num = m?.[2] ? `#${m[2]}` : "";
  const badgeText = isDarkColor(c) ? "rgba(255,255,255,0.95)" : "rgba(0,0,0,0.8)";

  return (
    <div
      className={cn(
        "group relative flex flex-col items-center gap-3 overflow-hidden rounded-[22px] border p-[18px] text-center transition-transform duration-200",
        "fragment-glass",
        className,
      )}
      style={{
        borderColor: c,
        background: `linear-gradient(160deg, ${c}66, ${c}14 45%, ${c}40)`,
        boxShadow: `inset 0 1px 1px rgba(255,255,255,.6), 0 14px 30px rgba(0,0,0,.55)${highlight ? `, 0 0 26px ${c}59` : ""}`,
        // @ts-expect-error CSS custom property
        "--frag-c": c,
      }}
    >
      {typeof count === "number" && count > 1 && (
        <span className="absolute right-2 top-2 rounded-full px-2 py-0.5 text-xs font-bold" style={{ backgroundColor: `${c}33`, color: badgeText }}>
          ×{count}
        </span>
      )}
      <PuzzleArt color={c} sizeLabel={sizeLabel} num={num} />
      <p className="text-base font-bold leading-tight text-white">{fragment.name}</p>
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
