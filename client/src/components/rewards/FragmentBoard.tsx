import { motion } from "framer-motion";
import { RARITY_META, type CaseType, type FragmentDef } from "@shared/fragments";
import { PUZZLE_PIECE_PATHS } from "@/components/rewards/PropPuzzle";
import { cn } from "@/lib/utils";

/* P312 (owner) — the Fragment Collection is now ONE assembled 3×3 jigsaw.
 *
 * The old section was nine independent rectangular cards with puzzle icons
 * inside them; the owner asked for a premium collectible puzzle: real
 * interlocking pieces (the SAME PUZZLE_PIECE_PATHS geometry the combine view
 * assembles, so tabs and sockets geometrically match their neighbours with
 * zero gaps or overlaps), collected pieces locked into place, missing pieces
 * showing their empty position with a subtle dark outline, identifiers as
 * text ("5k$ 1" … "25k$ 9") instead of oversized standalone numbers, and the
 * restrained black / graphite / emerald / metallic-gold palette — rarity
 * colors reduced to small subtle dots. Ownership, counts, rarity, the
 * combine rules and the collection tabs are all the REAL existing data —
 * this component is presentational only.
 */

interface FragmentBoardProps {
  fragments: FragmentDef[];
  /** counts by fragment id for the SELECTED collection (real inventory) */
  inventory: Record<string, number> | undefined;
  set: CaseType;
  complete: boolean;
  className?: string;
}

/* restrained per-tier emerald tones — one family, no blue/purple/pink/red */
const TIER_TONES: Record<CaseType, { fillTop: string; fillBottom: string; glow: string; label: string }> = {
  inspire: { fillTop: "#0ea472", fillBottom: "#053b2a", glow: "#34d399", label: "$5,000" },
  gold: { fillTop: "#0c8f6e", fillBottom: "#04302a", glow: "#2dd4a8", label: "$10,000" },
  trading: { fillTop: "#097a58", fillBottom: "#02261f", glow: "#10b981", label: "$25,000" },
};

const GOLD = "rgba(245,200,106,";

export function FragmentBoard({ fragments, inventory, set, complete, className }: FragmentBoardProps) {
  const tone = TIER_TONES[set];
  /* unique gradient/filter ids per collection keep the three boards isolated */
  const fillId = `fb-fill-${set}`;
  const glowId = `fb-glow-${set}`;
  const sheenId = `fb-sheen-${set}`;

  const owned = fragments.map((f) => (inventory?.[f.id] || 0) >= 1);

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
        aria-label={`Fragment collection puzzle — ${fragments[0]?.name?.split(" ")[0] ?? ""} prop account, ${owned.filter(Boolean).length} of 9 pieces collected`}
      >
        <defs>
          <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={tone.fillTop} />
            <stop offset="100%" stopColor={tone.fillBottom} />
          </linearGradient>
          <radialGradient id={glowId} cx="0.38" cy="0.25" r="0.85">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.14" />
            <stop offset="55%" stopColor={tone.glow} stopOpacity="0.10" />
            <stop offset="100%" stopColor={tone.glow} stopOpacity="0" />
          </radialGradient>
          <linearGradient id={sheenId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.16" />
            <stop offset="26%" stopColor="#ffffff" stopOpacity="0.02" />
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
          const isMythic = fragment.rarity === "mythic";
          return (
            <g
              key={fragment.id}
              style={{ transition: "opacity 0.4s ease" }}
            >
              {/* the empty position: subtle dark fill + quiet dashed outline */}
              <path
                d={PUZZLE_PIECE_PATHS[i]}
                fill={isOwned ? `url(#${fillId})` : "rgba(3,7,5,0.55)"}
                stroke={isOwned ? `${GOLD}0.55)` : "rgba(255,255,255,0.13)"}
                strokeWidth={isOwned ? 1.6 : 1.3}
                strokeDasharray={isOwned || complete ? undefined : "5 4"}
                style={{
                  transition: "fill 0.4s ease, stroke 0.4s ease",
                  filter: isOwned
                    ? `drop-shadow(0 0 10px ${isMythic ? `${GOLD}0.5)` : `${tone.glow}44`})`
                    : undefined,
                }}
              />
              {isOwned && (
                <>
                  {/* locked-in fills: top sheen + soft inner glow */}
                  <path d={PUZZLE_PIECE_PATHS[i]} fill={`url(#${glowId})`} />
                  <path d={PUZZLE_PIECE_PATHS[i]} fill={`url(#${sheenId})`} opacity="0.5" />
                </>
              )}

              {isOwned ? (
                <>
                  {/* identifier as TEXT — '5k$ 1' … '25k$ 9' (no oversized number) */}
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
                  {/* rarity = a small subtle dot only */}
                  <circle cx={cx + 33} cy={cy - 33} r={3} fill={meta.color} opacity={0.85} />
                  {isMythic && (
                    <circle cx={cx + 33} cy={cy - 33} r={5.5} fill="none" stroke={`${GOLD}0.55)`} strokeWidth="0.9" />
                  )}
                </>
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
      {/* assembled-board caption */}
      <p className={cn(
        "mt-1 text-center text-[11px] font-bold uppercase tracking-[0.16em]",
        complete ? "text-amber-300" : "text-white/35",
      )}>
        {fragments[0]?.name?.split(" ")[0] ?? ""} Prop Account · {tone.label}
      </p>
    </div>
  );
}
