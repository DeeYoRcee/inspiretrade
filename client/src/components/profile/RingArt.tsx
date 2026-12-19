/**
 * P187 R4 (owner) — COMPLETE RING SYSTEM REPLACEMENT.
 *
 * Every previously implemented ring design (neon-pulse, crystal-bloom,
 * sapphire-crown, emperor-gold, the three prestige halos and the old CSS
 * conic CEO Signet) is REMOVED from the catalog. ONE new design replaces
 * them all: the static CEO Sovereign Crest — a premium game-style circular
 * avatar frame rendered as layered SVG.
 *
 * Design language follows the owner's accessible reference (game-style
 * metallic avatar rings: dimensional band, side flourishes, a sculpted
 * crest cluster with gems at the bottom). NOTE: the magnific.com reference
 * page was NOT accessible (403 security filter) — the visual language comes
 * from the owner's second reference image, inspected before implementation.
 *
 * STRICTLY STATIC: no rotation, no pulsing, no shimmer, no CSS keyframes —
 * a subtle painted sheen is part of the artwork itself — nothing moves.
 * The crest REPLACES the avatar's own circular border: the SVG overlays the
 * exact border zone (≈8% overhang around the avatar box), the avatar keeps
 * its size and the face is never covered (the band is transparent inside).
 */
import type { FrameDef } from "@shared/frames";
import { cn } from "@/lib/utils";

export function isRingDef(def: FrameDef | null | undefined): boolean {
  return def?.kind === "ring";
}

/** The single ring in the catalog — the CEO's sovereign crest. */
function CeoCrestSvg({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden>
      <defs>
        {/* dimensional band metal: light crown → deep base (static shading) */}
        <linearGradient id="cr-band" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fdf3c0" />
          <stop offset="0.35" stopColor="#ecc967" />
          <stop offset="0.7" stopColor="#b8860b" />
          <stop offset="1" stopColor="#6e5313" />
        </linearGradient>
        <linearGradient id="cr-band-in" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fffbe8" />
          <stop offset="0.5" stopColor="#d9b452" />
          <stop offset="1" stopColor="#8a6a1f" />
        </linearGradient>
        <linearGradient id="cr-plat" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#eef2f8" />
          <stop offset="0.55" stopColor="#aeb6c6" />
          <stop offset="1" stopColor="#6d7588" />
        </linearGradient>
        <linearGradient id="cr-gem-blue" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9ad4ff" />
          <stop offset="0.45" stopColor="#1677ff" />
          <stop offset="1" stopColor="#0a2f7a" />
        </linearGradient>
        <linearGradient id="cr-gem-royal" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f26d7d" />
          <stop offset="0.5" stopColor="#c0203c" />
          <stop offset="1" stopColor="#6e0c1e" />
        </linearGradient>
        {/* static painted sheen — a highlight, nothing moves */}
        <radialGradient id="cr-sheen" cx="0.32" cy="0.22" r="0.6">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.28" />
          <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.05" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* ── the band: occupies exactly the avatar's old border zone ── */}
      <circle cx="60" cy="60" r="52" fill="none" stroke="#241a04" strokeWidth="11" />
      <circle cx="60" cy="60" r="52" fill="none" stroke="url(#cr-band)" strokeWidth="9" />
      {/* engraved double hairlines (craft detailing) */}
      <circle cx="60" cy="60" r="55.5" fill="none" stroke="url(#cr-plat)" strokeWidth="1.2" opacity="0.85" />
      <circle cx="60" cy="60" r="48.5" fill="none" stroke="url(#cr-band-in)" strokeWidth="1.6" opacity="0.9" />
      {/* engraved tick notches around the band */}
      <circle cx="60" cy="60" r="52" fill="none" stroke="#4a3a10" strokeWidth="7" strokeDasharray="1.6 6.5" opacity="0.55" />

      {/* side flourishes — sculpted wing scrolls at 10 and 2 o'clock */}
      <path d="M17 36 C10 30 9 20 15 13 C13 22 17 27 23 31 Z" fill="url(#cr-band)" stroke="#241a04" strokeWidth="1.2" />
      <path d="M103 36 C110 30 111 20 105 13 C107 22 103 27 97 31 Z" fill="url(#cr-band)" stroke="#241a04" strokeWidth="1.2" />

      {/* set gems on the band (upper arc) */}
      <circle cx="24" cy="30" r="3.4" fill="url(#cr-gem-blue)" stroke="#0b1220" strokeWidth="1" />
      <circle cx="96" cy="30" r="3.4" fill="url(#cr-gem-blue)" stroke="#0b1220" strokeWidth="1" />
      <circle cx="60" cy="9.5" r="3.1" fill="url(#cr-plat)" stroke="#10131a" strokeWidth="1" />

      {/* ── the bottom crest cluster: wings + crown + royal crystal ── */}
      {/* wings */}
      <path d="M28 106 C20 100 15 91 17 82 C23 89 30 94 39 97 L46 108 Z" fill="url(#cr-band)" stroke="#241a04" strokeWidth="1.2" />
      <path d="M92 106 C100 100 105 91 103 82 C97 89 90 94 81 97 L74 108 Z" fill="url(#cr-band)" stroke="#241a04" strokeWidth="1.2" />
      {/* crown plate */}
      <path d="M46 99 L44 88 L52 93 L60 84 L68 93 L76 88 L74 99 Z" fill="url(#cr-band)" stroke="#241a04" strokeWidth="1.4" strokeLinejoin="round" />
      <rect x="47" y="99" width="26" height="4" rx="2" fill="url(#cr-band-in)" stroke="#241a04" strokeWidth="1" />
      {/* royal crystal core with the electric-blue heart */}
      <polygon points="60,84 66,92 60,104 54,92" fill="url(#cr-gem-royal)" stroke="#1a0508" strokeWidth="1" />
      <polygon points="60,88 63.4,93 60,99 56.6,93" fill="url(#cr-gem-blue)" />

      {/* static sheen across the upper-left quadrant */}
      <circle cx="60" cy="60" r="52" fill="url(#cr-sheen)" />
    </svg>
  );
}

/**
 * Ring renderer — the CEO crest overlays the avatar's border zone and the
 * face area stays fully transparent. Percentage sizing keeps the crest
 * aligned at every avatar size (profile hero, gallery tiles, prestige
 * previews): 118% of the wrapped avatar box ≈ the old 4px border ring.
 */
export function RingArt({ def, className, children }: { def: FrameDef; className?: string; children: React.ReactNode }) {
  const showCrest = def.art === "ceo-crest";
  return (
    <div className={cn("relative mx-auto w-fit", className)}>
      {children}
      {showCrest && (
        <span className="pointer-events-none absolute left-1/2 top-1/2 block w-[118%] max-w-none -translate-x-1/2 -translate-y-1/2">
          <CeoCrestSvg className="h-auto w-full" />
        </span>
      )}
    </div>
  );
}
