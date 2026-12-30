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

/* per-tier puzzle fill (subtle top→bottom gradient) + glowing edge color —
   derived from the RARITY_META palette, darkened toward the board charcoal */
const RARITY_SKIN: Record<Rarity, { top: string; bottom: string; edge: string }> = {
  common: { top: "#8fa3b8", bottom: "#2b3540", edge: "#b0c3d9" },
  rare: { top: "#3d5bff", bottom: "#141d52", edge: "#4b69ff" },
  epic: { top: "#7a3cff", bottom: "#221049", edge: "#8847ff" },
  covert: { top: "#d43a3a", bottom: "#470e0e", edge: "#eb4b4b" },
  mythic: { top: "#eec200", bottom: "#574000", edge: "#ffd700" },
  /* the "black" tier never sits in an inventory board (it deposits a claim),
     but the Record must be exhaustive */
  black: { top: "#2a2f3a", bottom: "#0c0f14", edge: "#1c1f26" },
};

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
  const sheenId = `fb-sheen-${set}`;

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
          {ALL_RARITIES.map((rarity) => (
            <linearGradient key={rarity} id={fillId(rarity)} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={RARITY_SKIN[rarity].top} />
              <stop offset="100%" stopColor={RARITY_SKIN[rarity].bottom} />
            </linearGradient>
          ))}
          <linearGradient id={sheenId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.20" />
            <stop offset="26%" stopColor="#ffffff" stopOpacity="0.03" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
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
          const skin = RARITY_SKIN[fragment.rarity];
          const isMythic = fragment.rarity === "mythic";
          return (
            <g
              key={fragment.id}
              style={{ transition: "opacity 0.4s ease" }}
            >
              {/* the piece: collected = rarity gradient + glowing tier edge,
                  missing = dark slot with a quiet dashed tier outline */}
              <path
                d={PUZZLE_PIECE_PATHS[i]}
                fill={isOwned ? `url(#${fillId(fragment.rarity)})` : "rgba(3,7,5,0.55)"}
                stroke={isOwned ? skin.edge : isMythic ? "#ffd700" : skin.edge}
                strokeOpacity={isOwned ? 0.95 : isMythic ? 0.85 : 0.3}
                strokeWidth={isMythic && !isOwned ? 1.7 : 1.5}
                strokeDasharray={isOwned || complete ? undefined : "5 4"}
                style={{
                  transition: "fill 0.4s ease, stroke 0.4s ease",
                  filter: isOwned
                    ? `drop-shadow(0 0 10px ${isMythic ? "rgba(255,215,0,0.55)" : `${skin.edge}55`})`
                    : undefined,
                }}
              />
              {isOwned && (
                <>
                  {/* locked-in fill: top sheen */}
                  <path d={PUZZLE_PIECE_PATHS[i]} fill={`url(#${sheenId})`} opacity="0.55" />
                </>
              )}

              {isOwned ? (
                <>
                  {/* identifier as TEXT — '5k$ 1' … '25k$ 9' */}
                  <text
                    x={cx}
                    y={cy + 2}
                    textAnchor="middle"
                    fontSize="15"
                    fontWeight={800}
                    fill="rgba(255,255,255,0.95)"
                    style={{ paintOrder: "stroke", letterSpacing: "0.04em", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}
                    stroke="rgba(0,0,0,0.45)"
                    strokeWidth="0.8"
                  >
                    {fragment.name}
                  </text>
                  {/* quantity chip — the REAL inventory count */}
                  {count > 1 && (
                    <g>
                      <rect x={cx + 20} y={cy + 22} width={24} height={13} rx={6.5} fill={`${GOLD}0.24)`} stroke={`${GOLD}0.5)`} strokeWidth="0.8" />
                      <text x={cx + 32} y={cy + 31.5} textAnchor="middle" fontSize="9" fontWeight={800} fill="#fde68a" style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
                        ×{count}
                      </text>
                    </g>
                  )}
                  {/* rarity = a small subtle dot in the tier color */}
                  <circle cx={cx + 33} cy={cy - 33} r={3} fill={meta.color} opacity={0.9} />
                  {isMythic && (
                    <circle cx={cx + 33} cy={cy - 33} r={5.5} fill="none" stroke={`${GOLD}0.55)`} strokeWidth="0.9" />
                  )}
                </>
              ) : isMythic ? (
                /* P321 — the missing MYTHIC piece is a LOCKED vault slot:
                   dashed gold outline + a padlock icon + the faint id */
                <g>
                  <g opacity="0.95">
                    <rect x={cx - 8} y={cy - 1.5} width={16} height={12} rx={2.6} fill="rgba(255,215,0,0.10)" stroke="#ffd700" strokeWidth="1.5" />
                    <path d={`M${cx - 4.5} ${cy - 1.5} v-3 a4.5 4.5 0 0 1 9 0 v3`} fill="none" stroke="#ffd700" strokeWidth="1.5" />
                    <circle cx={cx} cy={cy + 4} r={1.5} fill="#ffd700" />
                    <rect x={cx - 0.7} y={cy + 4} width={1.4} height={3.2} rx={0.7} fill="#ffd700" />
                  </g>
                  <text
                    x={cx}
                    y={cy + 24}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight={700}
                    fill="rgba(255,215,0,0.5)"
                    style={{ paintOrder: "stroke", letterSpacing: "0.04em", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}
                    stroke="rgba(0,0,0,0.5)"
                    strokeWidth="0.6"
                  >
                    {fragment.name}
                  </text>
                </g>
              ) : (
                /* missing piece: faint identifier marks WHICH piece is absent */
                <text
                  x={cx}
                  y={cy + 2}
                  textAnchor="middle"
                  fontSize="13"
                  fontWeight={700}
                  fill="rgba(255,255,255,0.30)"
                  style={{ paintOrder: "stroke", letterSpacing: "0.04em", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}
                  stroke="rgba(0,0,0,0.5)"
                  strokeWidth="0.6"
                >
                  {fragment.name}
                </text>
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
