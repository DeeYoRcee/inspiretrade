import { cn } from "@/lib/utils";
import type { CaseType } from "@shared/fragments";

/* P331 (owner) — the three case types are rendered as PRESERVED 3D RENDERS
 * (the pre-rendered PNG assets). This module is the ONE shared map: both the
 * <CaseArt> tiles (Rewards cases block, Trader Pass reward track, inventory,
 * market listings, daily/VIP reward cards) and the opening dialog's <Case3D>
 * consume it — case → asset path + glow color is defined exactly once here.
 *
 * Per-case glow palette (owner-approved):
 *   · Inspire — #E8EEFF (cold white-blue)
 *   · Gold    — #F5B326 (rich amber)
 *   · Trading — #18D98B (emerald)
 *
 * Rendering: object-contain, drop-shadow glow tinted per case, hover lift
 * 6px + scale 1.05 @ 200ms, fully disabled under prefers-reduced-motion.
 * Pure presentation — drop pools, inventory and the open API are untouched.
 */

export interface Case3DAsset {
  /** public asset path (served from /cases/…) */
  src: string;
  /** owner-approved glow color (hex) */
  glow: string;
  label: string;
}

/** THE shared case-render map — the single source of truth. */
export const CASE_3D_ASSETS: Record<string, Case3DAsset> = {
  inspire: { src: "/cases/inspire-case-3d.png", glow: "#E8EEFF", label: "INSPIRE" },
  gold: { src: "/cases/gold-case-3d.png", glow: "#F5B326", label: "GOLD" },
  trading: { src: "/cases/trading-case-3d.png", glow: "#18D98B", label: "TRADING" },
};

/** Unknown/custom case ids fall back to the Inspire render. */
export function case3dAsset(type: CaseType | string): Case3DAsset {
  return CASE_3D_ASSETS[String(type)] ?? CASE_3D_ASSETS.inspire;
}

export interface CaseArtProps {
  type: CaseType | string;
  className?: string;
  /** kept for call-site compatibility (the renders carry no name plate) */
  bare?: boolean;
  /** accent glow strength 0-1 (default 0.55) */
  glow?: number;
}

/** hex alpha pair for a 0-1 strength (kept in the 0x33-0x88 band so the
 *  double drop-shadow below reads as a glow, never a halo) */
function glowAlpha(glow: number): string {
  const a = Math.round(Math.min(1, Math.max(0, glow)) * 136 + 40);
  return a.toString(16).padStart(2, "0");
}

export function CaseArt({ type, className, glow = 0.55 }: CaseArtProps) {
  const asset = case3dAsset(type);
  return (
    <img
      src={asset.src}
      alt={`${asset.label} case`}
      draggable={false}
      className={cn(
        "object-contain",
        "transition-transform duration-200 ease-out hover:-translate-y-1.5 hover:scale-105",
        "motion-reduce:transition-none motion-reduce:hover:translate-y-0 motion-reduce:hover:scale-100",
        className,
      )}
      style={{
        filter: `drop-shadow(0 0 14px ${asset.glow}${glowAlpha(glow)}) drop-shadow(0 0 34px ${asset.glow}2e)`,
      }}
    />
  );
}
