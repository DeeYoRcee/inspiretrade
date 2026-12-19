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

/** The single ring in the catalog — the CEO's sovereign crest.
 *
 * P188 R9 (owner) — REDESIGNED for a compact, prestigious game-frame look:
 * a tightly-fitted engraved band (champagne gold with brushed darker
 * segments and platinum hairlines), four small set gems and a SMALL royal
 * crest cluster at the bottom. Muted, realistic metal shading — no flat
 * cartoon fills. Strictly static artwork.
 */
function CeoCrestSvg({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 132 132" className={className} aria-hidden>
      <defs>
        <linearGradient id="cr-band" x1="0" y1="0" x2="0.18" y2="1">
          <stop offset="0" stopColor="#f3e2a8" />
          <stop offset="0.3" stopColor="#d9b452" />
          <stop offset="0.62" stopColor="#a47a24" />
          <stop offset="1" stopColor="#5f4512" />
        </linearGradient>
        <linearGradient id="cr-band-dark" x1="0" y1="0" x2="0.2" y2="1">
          <stop offset="0" stopColor="#c49a3c" />
          <stop offset="0.55" stopColor="#8a6820" />
          <stop offset="1" stopColor="#4a370f" />
        </linearGradient>
        <linearGradient id="cr-plat" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e8edf4" />
          <stop offset="0.55" stopColor="#9aa3b4" />
          <stop offset="1" stopColor="#5f6779" />
        </linearGradient>
        <linearGradient id="cr-gem-blue" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8cc8ff" />
          <stop offset="0.45" stopColor="#1d6fe0" />
          <stop offset="1" stopColor="#0a2f6e" />
        </linearGradient>
        <linearGradient id="cr-gem-royal" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e86f7f" />
          <stop offset="0.5" stopColor="#a91f36" />
          <stop offset="1" stopColor="#5c0d1c" />
        </linearGradient>
        <radialGradient id="cr-sheen" cx="0.34" cy="0.2" r="0.62">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.22" />
          <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.04" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* ── the engraved band: centers on the avatar's own border zone ──
          avatar radius in this viewBox ≈ 61 · band spans 57.5→64.5 */}
      <circle cx="66" cy="66" r="61" fill="none" stroke="#1c1404" strokeWidth="9" />
      <circle cx="66" cy="66" r="61" fill="none" stroke="url(#cr-band)" strokeWidth="7" />
      {/* brushed segmentation — four darker arcs (real metal, not flat) */}
      <circle cx="66" cy="66" r="61" fill="none" stroke="url(#cr-band-dark)" strokeWidth="7" strokeDasharray="24 72" strokeDashoffset="12" opacity="0.85" />
      {/* platinum hairlines inside + outside */}
      <circle cx="66" cy="66" r="64.6" fill="none" stroke="url(#cr-plat)" strokeWidth="1" opacity="0.9" />
      <circle cx="66" cy="66" r="57.4" fill="none" stroke="url(#cr-plat)" strokeWidth="1" opacity="0.75" />
      {/* engraved tick notches */}
      <circle cx="66" cy="66" r="61" fill="none" stroke="#3d2f0c" strokeWidth="4.5" strokeDasharray="1.3 5.4" opacity="0.6" />

      {/* set gems (small, close to the band) */}
      <circle cx="66" cy="5.4" r="2.6" fill="url(#cr-gem-blue)" stroke="#0a101c" strokeWidth="0.9" />
      <circle cx="11.5" cy="44" r="2.6" fill="url(#cr-gem-blue)" stroke="#0a101c" strokeWidth="0.9" />
      <circle cx="120.5" cy="44" r="2.6" fill="url(#cr-gem-blue)" stroke="#0a101c" strokeWidth="0.9" />

      {/* compact bottom crest: two short wing scrolls + crown + royal crystal */}
      <path d="M44 121 C38 118 34 112 35 105 C40 110 46 113 52 115 L56 122 Z" fill="url(#cr-band)" stroke="#1c1404" strokeWidth="1" />
      <path d="M88 121 C94 118 98 112 97 105 C92 110 86 113 80 115 L76 122 Z" fill="url(#cr-band)" stroke="#1c1404" strokeWidth="1" />
      <path d="M56 119 L55 110 L60.5 114 L66 107 L71.5 114 L77 110 L76 119 Z" fill="url(#cr-band)" stroke="#1c1404" strokeWidth="1.1" strokeLinejoin="round" />
      <rect x="56.5" y="119" width="19" height="3.4" rx="1.7" fill="url(#cr-band-dark)" stroke="#1c1404" strokeWidth="0.8" />
      <polygon points="66,107 70.4,113 66,120 61.6,113" fill="url(#cr-gem-royal)" stroke="#160307" strokeWidth="0.9" />
      <polygon points="66,110.4 68.4,113.6 66,117 63.6,113.6" fill="url(#cr-gem-blue)" />

      {/* static sheen — painted highlight, nothing moves */}
      <circle cx="66" cy="66" r="61" fill="url(#cr-sheen)" />
    </svg>
  );
}

/**
 * Ring renderer — the CEO crest overlays the avatar's border zone and the
 * face area stays fully transparent. Percentage sizing keeps the crest
 * aligned at every avatar size (profile hero, gallery tiles, prestige
 * previews): 108% of the wrapped avatar box — the compact game-frame fit
 * (P188 R9, owner): only slightly larger than the avatar, no surrounding-UI
 * overlap. Realistic muted metals, compact crest cluster, strictly static.
 */
export function RingArt({ def, className, children }: { def: FrameDef; className?: string; children: React.ReactNode }) {
  const showCrest = def.art === "ceo-crest";
  return (
    <div className={cn("relative mx-auto w-fit", className)}>
      {children}
      {showCrest && (
        <span className="pointer-events-none absolute left-1/2 top-1/2 block w-[108%] max-w-none -translate-x-1/2 -translate-y-1/2">
          <CeoCrestSvg className="h-auto w-full" />
        </span>
      )}
    </div>
  );
}
