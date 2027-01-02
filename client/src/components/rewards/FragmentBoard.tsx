import { motion } from "framer-motion";
import { RARITY_META, type CaseType, type FragmentDef, type Rarity } from "@shared/fragments";
import { PUZZLE_PIECE_PATHS } from "@/components/rewards/PropPuzzle";
import { cn } from "@/lib/utils";

/* P312 — the Fragment Collection is ONE assembled 3×3 jigsaw.
 *
 * P321 (owner) — the board is now COLOR-CODED BY THE REAL CS2-STYLE RARITY
 * of every piece (the same RARITY_META palette the case-opening show uses —
 * no invented tiers):
 *   5k$ 1–2 Common → steel blue-gray · 5k$ 3–4 Rare → royal blue
 *   5k$ 5–6 Epic   → violet          · 5k$ 7–8 Covert → crimson red
 *   5k$ 9 Mythic   → gold
 * Collected pieces carry a subtle rarity gradient + a crisp glowing edge in
 * their tier color; a missing MYTHIC slot renders as a LOCKED piece (dashed
 * gold outline + a padlock icon) — the empty vault piece. The same coding
 * applies to the 10k$ and 25k$ boards because it is driven by each
 * fragment's own rarity. Ownership, counts, identifiers, the combine rules
 * and the collection tabs are all the REAL existing data — this component
 * stays presentational only.
 */

interface FragmentBoardProps {
  fragments: FragmentDef[];
  /** counts by fragment id for the SELECTED collection (real inventory) */
  inventory: Record<string, number> | undefined;
  set: CaseType;
  complete: boolean;
  className?: string;
}

/* P335 (owner) — KEYIN skin: every piece is the DARK BASE #15171C with a
 * quiet top→bottom rarity-color gradient (10% → 32% opacity), a crisp 2px
 * rarity-color border, the identifier in bold rarity color, the rarity name
 * in small grey uppercase under it, and the ×N count as a dark pill with a
 * thin rarity border in the piece's bottom-right corner. A missing piece is
 * the same dark slot with a DASHED rarity border and a "Locked" label in the
 * rarity color. EXACT owner palette (Common/Rare/Epic/Covert/Mythic):
 * the same five tiers the fragment defs already carry — no invented tiers.
 * The jigsaw shapes (PUZZLE_PIECE_PATHS), ownership, counts, identifiers,
 * the combine rules and the collection tabs are all untouched. */
const RARITY_ACCENT: Record<Rarity, string> = {
  common: "#C9CED8",
  rare: "#5C7CFF",
  epic: "#9B5CFF",
  covert: "#F45151",
  mythic: "#FFD400",
  /* the "black" tier never sits in an inventory board (it deposits a claim),
     but the Record must be exhaustive */
  black: "#2a2f3a",
};

const PIECE_BASE = "#15171C";
/* P335 — standard sans-serif text (Arial / system font), never monospace */
const SANS = "Arial, 'Helvetica Neue', Helvetica, system-ui, sans-serif";
const MISSING_TEXT = "Locked";

const ALL_RARITIES: Rarity[] = ["common", "rare", "epic", "covert", "mythic", "black"];

/* per-collection account size for the caption */
const SET_LABEL: Record<CaseType, string> = {
  inspire: "$5,000",
  gold: "$10,000",
  trading: "$25,000",
};

const GOLD = "rgba(245,200,106,";

export function FragmentBoard({ fragments, inventory, set, complete, className }: FragmentBoardProps) {
  /* unique gradient ids per collection keep the three boards isolated */
  const fillId = (rarity: Rarity) => `fb-fill-${set}-${rarity}`;

  const owned = fragments.map((f) => (inventory?.[f.id] || 0) >= 1);
  const prefix = fragments[0]?.name?.split(" ")[0] ?? "";

  return (
    <div className={cn("relative mx-auto w-full max-w-[460px]", className)}>
      {complete && (
        <motion.div
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-[2.5rem]"
          style={{ background: `radial-gradient(ellipse at center, ${GOLD}0.22), transparent 66%)` }}
          animate={{ opacity: [0.3, 0.9, 0.3] }}
          transition={{ duration: 2.6, repeat: Infinity, ease: "easeInOut" }}
        />
      )}
      {/* 22px knobs poke out of every side → the viewport pads 27 units */}
      <svg
        viewBox="-27 -27 354 354"
        className="relative block w-full"
        role="img"
        aria-label={`Fragment collection puzzle — ${prefix} prop account, ${owned.filter(Boolean).length} of 9 pieces collected`}
      >
        <defs>
          {/* P335 — the rarity color at 10% → 32% opacity, top → bottom:
              the gradient paints OVER the #15171C base path below */}
          {ALL_RARITIES.map((rarity) => (
            <linearGradient key={rarity} id={fillId(rarity)} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={RARITY_ACCENT[rarity]} stopOpacity="0.10" />
              <stop offset="100%" stopColor={RARITY_ACCENT[rarity]} stopOpacity="0.32" />
            </linearGradient>
          ))}
        </defs>

        {fragments.map((fragment, i) => {
          const r = Math.floor(i / 3);
          const c = i % 3;
          const x = c * 100;
          const y = r * 100;
          const cx = x + 50;
          const cy = y + 50;
          const isOwned = owned[i];
          const count = inventory?.[fragment.id] || 0;
          const meta = RARITY_META[fragment.rarity];
          const accent = RARITY_ACCENT[fragment.rarity];
          return (
            <g
              key={fragment.id}
              style={{ transition: "opacity 0.4s ease" }}
            >
              {/* P335 — the piece: #15171C base + the rarity gradient at
                  10%→32% over it + a 2px rarity-color border (dashed when
                  the piece is missing and the board is not yet complete). */}
              <path d={PUZZLE_PIECE_PATHS[i]} fill={PIECE_BASE} />
              <path
                d={PUZZLE_PIECE_PATHS[i]}
                fill={isOwned || complete ? `url(#${fillId(fragment.rarity)})` : "transparent"}
                stroke={accent}
                strokeWidth={2}
                strokeDasharray={isOwned || complete ? undefined : "5 4"}
                style={{ transition: "fill 0.4s ease, stroke 0.4s ease" }}
              />

              {isOwned ? (
                <>
                  {/* identifier — bold, in the rarity color */}
                  <text
                    x={cx}
                    y={cy - 2}
                    textAnchor="middle"
                    fontSize="14"
                    fontWeight={700}
                    fill={accent}
                    style={{ paintOrder: "stroke", letterSpacing: "0.02em", fontFamily: SANS }}
                    stroke="rgba(0,0,0,0.55)"
                    strokeWidth="0.8"
                  >
                    {fragment.name}
                  </text>
                  {/* rarity name — small grey uppercase under the identifier */}
                  <text
                    x={cx}
                    y={cy + 12}
                    textAnchor="middle"
                    fontSize="6.5"
                    fontWeight={600}
                    fill="rgba(255,255,255,0.45)"
                    style={{ paintOrder: "stroke", letterSpacing: "0.14em", fontFamily: SANS }}
                    stroke="rgba(0,0,0,0.5)"
                    strokeWidth="0.5"
                  >
                    {meta.label.toUpperCase()}
                  </text>
                  {/* quantity chip — dark pill, thin rarity border, bottom-right */}
                  {count > 1 && (
                    <g>
                      <rect x={cx + 18} y={cy + 20} width={26} height={14} rx={7} fill="rgba(0,0,0,0.6)" stroke={accent} strokeWidth="0.9" />
                      <text x={cx + 31} y={cy + 30} textAnchor="middle" fontSize="9" fontWeight={700} fill="rgba(255,255,255,0.92)" style={{ fontFamily: SANS }}>
                        ×{count}
                      </text>
                    </g>
                  )}
                </>
              ) : (
                /* P335 — missing piece: "Locked" in the rarity color, with
                    the faint identifier marking WHICH piece is absent */
                <g>
                  <text
                    x={cx}
                    y={cy + 3}
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight={700}
                    fill={accent}
                    opacity={0.85}
                    style={{ paintOrder: "stroke", letterSpacing: "0.04em", fontFamily: SANS }}
                    stroke="rgba(0,0,0,0.5)"
                    strokeWidth="0.6"
                  >
                    {MISSING_TEXT}
                  </text>
                  <text
                    x={cx}
                    y={cy + 18}
                    textAnchor="middle"
                    fontSize="9"
                    fontWeight={600}
                    fill="rgba(255,255,255,0.30)"
                    style={{ paintOrder: "stroke", letterSpacing: "0.04em", fontFamily: SANS }}
                    stroke="rgba(0,0,0,0.5)"
                    strokeWidth="0.5"
                  >
                    {fragment.name}
                  </text>
                </g>
              )}
            </g>
          );
        })}
      </svg>
      {/* assembled-board caption — '5K$ PROP ACCOUNT — $5,000' */}
      <p className={cn(
        "mt-1 text-center text-[11px] font-bold uppercase tracking-[0.16em]",
        complete ? "text-amber-300" : "text-white/35",
      )}>
        {prefix} Prop Account — {SET_LABEL[set]}
      </p>
    </div>
  );
}
