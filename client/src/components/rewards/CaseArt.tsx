import { useId } from "react";
import type { CaseType } from "@shared/fragments";

/* P313 (owner) — the three case types are redrawn as AUTHENTIC PREMIUM
 * CS2-STYLE WEAPON CASES: real physical containers with a separate lid and
 * body, visible seams, rivets, twin latches + a center hasp, a recessed
 * front panel with corner brackets, an embossed metal emblem ring and the
 * case name engraved on a plate. No more gift/diamond generic icons.
 *
 * One skeleton, three identities (shared with the Case3D opening dialog):
 *   · Inspire  — dark tactical stealth case, glowing cyber cyan/neon-blue
 *     LED trims + circuit traces, metallic latches, a rugged top carry
 *     handle and digital tech branding (IT-5K // SYS.01 readout).
 *   · Gold     — luxurious armored military crate of brushed gold + heavy
 *     brass: reinforced metallic corner brackets, a brass band, a golden
 *     industrial padlock on the hasp and the richest warm amber-gold glow —
 *     reads as the highest-value tier.
 *   · Trading  — high-tier heavy tactical case with carbon-fiber weave
 *     side plating, glowing emerald cybernetic circuit lines and a
 *     dual-lock reinforced structure (twin vertical lock bars).
 *
 * The same art (scaled) drives the Rewards page rows, the Trader Pass
 * reward track and any other surface — pure SVG, no assets, no logic.
 */

export interface CaseArtProps {
  type: CaseType | string;
  className?: string;
  /** hide the engraved name plate (tiny usages) */
  bare?: boolean;
  /** accent glow strength 0-1 (default 0.55) */
  glow?: number;
}

interface Identity {
  bodyTop: string; bodyMid: string; bodyBottom: string;
  lidTop: string; lidMid: string; lidBottom: string;
  panel: string; panelEdge: string;
  accent: string; accentSoft: string; metal: string; metalDark: string;
  textColor: string;
  plateBg: string;
  label: string;
  emblem: "gem" | "crown" | "chart";
  /* P318 (owner CS2 brief) — per-case physical add-ons:
     circuit  = glowing cyber circuit traces
     sweep    = brushed-gold light sweep
     carbon   = carbon-fiber weave plating
     handle   = rugged top carry handle
     tech     = digital tech branding (hex digits + LED dots)
     brackets = reinforced metallic corner brackets + brass band
     padlock  = golden industrial padlock on the hasp
     dualLock = twin vertical lock bars (dual-lock structure) */
  extra?: "circuit" | "sweep" | "carbon";
  handle?: boolean; tech?: boolean; brackets?: boolean;
  padlock?: boolean; dualLock?: boolean;
}

const IDENTITIES: Record<string, Identity> = {
  inspire: {
    bodyTop: "#2a3138", bodyMid: "#171c21", bodyBottom: "#0b0e11",
    lidTop: "#39424b", lidMid: "#20262c", lidBottom: "#12161a",
    panel: "#0d1116", panelEdge: "rgba(34,211,238,0.30)",
    accent: "#22d3ee", accentSoft: "rgba(34,211,238,0.16)", metal: "#9aa4b2", metalDark: "#3c4552",
    textColor: "#c9f2ff",
    plateBg: "rgba(4,10,12,0.72)",
    label: "INSPIRE",
    emblem: "gem",
    extra: "circuit",
    handle: true,
    tech: true,
  },
  gold: {
    bodyTop: "#f2cf7e", bodyMid: "#c08a24", bodyBottom: "#6b4a0c",
    lidTop: "#f9e6a3", lidMid: "#d1a02f", lidBottom: "#8a5f14",
    panel: "#1c1108", panelEdge: "rgba(253,230,138,0.45)",
    accent: "#fbbf24", accentSoft: "rgba(251,191,36,0.22)", metal: "#ffe9a8", metalDark: "#8a5f14",
    textColor: "#2b1a04",
    plateBg: "rgba(42,26,4,0.55)",
    label: "GOLD",
    emblem: "crown",
    extra: "sweep",
    brackets: true,
    padlock: true,
  },
  trading: {
    bodyTop: "#2b333d", bodyMid: "#171d25", bodyBottom: "#0c1016",
    lidTop: "#3d4854", lidMid: "#232b35", lidBottom: "#131820",
    panel: "#0d1117", panelEdge: "rgba(52,211,153,0.32)",
    accent: "#34d399", accentSoft: "rgba(52,211,153,0.14)", metal: "#b9c4d4", metalDark: "#414c5c",
    textColor: "#c8f5dd",
    plateBg: "rgba(6,9,13,0.72)",
    label: "TRADING",
    emblem: "chart",
    extra: "carbon",
    dualLock: true,
  },
};

export function CaseArt({ type, className, bare = false, glow = 0.55 }: CaseArtProps) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const I = IDENTITIES[type] ?? IDENTITIES.inspire;
  const g = (name: string) => `url(#${id}-${name})`;
  const isCarbon = I.extra === "carbon";

  return (
    <svg
      viewBox="0 0 120 104"
      className={className}
      role="img"
      aria-label={`${I.label} case`}
      style={{ overflow: "visible" }}
    >
      <defs>
        <linearGradient id={`${id}-body`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={I.bodyTop} />
          <stop offset="0.55" stopColor={I.bodyMid} />
          <stop offset="1" stopColor={I.bodyBottom} />
        </linearGradient>
        <linearGradient id={`${id}-lid`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={I.lidTop} />
          <stop offset="0.5" stopColor={I.lidMid} />
          <stop offset="1" stopColor={I.lidBottom} />
        </linearGradient>
        <linearGradient id={`${id}-gloss`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.22" />
          <stop offset="0.45" stopColor="#ffffff" stopOpacity="0.04" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${id}-seam`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={I.accent} stopOpacity="0" />
          <stop offset="0.5" stopColor={I.accent} stopOpacity="0.85" />
          <stop offset="1" stopColor={I.accent} stopOpacity="0" />
        </linearGradient>
        <radialGradient id={`${id}-aura`} cx="0.5" cy="0.42" r="0.55">
          <stop offset="0" stopColor={I.accent} stopOpacity={0.5 * glow + 0.2} />
          <stop offset="1" stopColor={I.accent} stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${id}-shadow`} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#000" stopOpacity="0.55" />
          <stop offset="0.7" stopColor="#000" stopOpacity="0.25" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
        {/* P318 — carbon-fiber weave for the Trading case plating */}
        {isCarbon && (
          <pattern id={`${id}-carbon`} width="6" height="6" patternUnits="userSpaceOnUse">
            <rect width="6" height="6" fill="#12171e" />
            <path d="M0 3 L3 0 M3 6 L6 3" stroke="#1e2731" strokeWidth="1.6" />
            <path d="M0 3 L3 6 M3 0 L6 3" stroke="#0a0e13" strokeWidth="1.6" />
          </pattern>
        )}
      </defs>

      {/* ground shadow + accent aura */}
      <ellipse cx="60" cy="97" rx="46" ry="6.5" fill={`url(#${id}-shadow)`} />
      <ellipse cx="60" cy="55" rx="52" ry="42" fill={`url(#${id}-aura)`} opacity="0.5" />

      {/* ═══ BODY ═══ */}
      <rect x="14" y="30" width="92" height="60" rx="6" fill={g("body")} />
      {/* body edge light + bottom darkening */}
      <rect x="14" y="30" width="92" height="60" rx="6" fill="none" stroke="rgba(255,255,255,0.10)" strokeWidth="1" />
      <rect x="14" y="82" width="92" height="8" rx="4" fill="#000" opacity="0.25" />
      {/* side seams (left/right wall splits — real container panels) */}
      <line x1="26" y1="32" x2="26" y2="88" stroke="#000" strokeOpacity="0.35" strokeWidth="1" />
      <line x1="94" y1="32" x2="94" y2="88" stroke="#000" strokeOpacity="0.35" strokeWidth="1" />
      <line x1="26.8" y1="32" x2="26.8" y2="88" stroke="#fff" strokeOpacity="0.06" strokeWidth="1" />
      <line x1="94.8" y1="32" x2="94.8" y2="88" stroke="#fff" strokeOpacity="0.06" strokeWidth="1" />

      {/* ═══ LID ═══ (separate cap, slightly wider, sits above the seam) */}
      <rect x="9" y="14" width="102" height="18" rx="5" fill={g("lid")} />
      <rect x="9" y="14" width="102" height="18" rx="5" fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="1" />
      {/* lid top light band */}
      <rect x="11" y="16" width="98" height="2.6" rx="1.3" fill="#fff" opacity="0.20" />
      {/* lid-bottom accent stripe */}
      <rect x="13" y="29.4" width="94" height="1.6" rx="0.8" fill={g("seam")} />
      {/* hinge knuckles */}
      <g>
        <rect x="30" y="10.5" width="10" height="4.5" rx="1.5" fill={I.metalDark} stroke="#000" strokeOpacity="0.5" strokeWidth="0.6" />
        <rect x="80" y="10.5" width="10" height="4.5" rx="1.5" fill={I.metalDark} stroke="#000" strokeOpacity="0.5" strokeWidth="0.6" />
        <circle cx="35" cy="12.7" r="1" fill={I.metal} />
        <circle cx="85" cy="12.7" r="1" fill={I.metal} />
      </g>
      {/* P318 — rugged top carry handle (Inspire) */}
      {I.handle && (
        <g>
          <path d="M44 10 q16 -11 32 0" fill="none" stroke={I.metalDark} strokeWidth="4.6" strokeLinecap="round" />
          <path d="M44 10 q16 -11 32 0" fill="none" stroke={I.accent} strokeOpacity="0.35" strokeWidth="1.4" strokeLinecap="round" />
          <rect x="40.5" y="7.5" width="8" height="6" rx="1.6" fill={I.metalDark} stroke="#000" strokeOpacity="0.55" strokeWidth="0.6" />
          <rect x="71.5" y="7.5" width="8" height="6" rx="1.6" fill={I.metalDark} stroke="#000" strokeOpacity="0.55" strokeWidth="0.6" />
        </g>
      )}
      {/* twin latches on the lid lip + center hasp */}
      <g>
        <rect x="24" y="29" width="9" height="7.5" rx="1.6" fill={I.metalDark} stroke="#000" strokeOpacity="0.55" strokeWidth="0.7" />
        <rect x="25.4" y="30.4" width="6.2" height="4.6" rx="1" fill={I.metal} opacity="0.85" />
        <rect x="87" y="29" width="9" height="7.5" rx="1.6" fill={I.metalDark} stroke="#000" strokeOpacity="0.55" strokeWidth="0.7" />
        <rect x="88.4" y="30.4" width="6.2" height="4.6" rx="1" fill={I.metal} opacity="0.85" />
        {/* center hasp with keyhole */}
        <rect x="53" y="27" width="14" height="10" rx="2" fill={I.metalDark} stroke="#000" strokeOpacity="0.6" strokeWidth="0.8" />
        <rect x="55" y="28.4" width="10" height="4" rx="1.2" fill={I.metal} opacity="0.9" />
        <circle cx="60" cy="34" r="1.8" fill="#0a0d11" stroke={I.metal} strokeOpacity="0.7" strokeWidth="0.5" />
      </g>

      {/* ═══ RECESSED FRONT PANEL ═══ */}
      {/* P318 — carbon-fiber side rails + rails bolts (Trading) */}
      {isCarbon && (
        <g>
          <rect x="15" y="31" width="10" height="58" fill={`url(#${id}-carbon)`} />
          <rect x="95" y="31" width="10" height="58" fill={`url(#${id}-carbon)`} />
          <rect x="15" y="31" width="10" height="58" fill="none" stroke="#000" strokeOpacity="0.4" strokeWidth="0.8" />
          <rect x="95" y="31" width="10" height="58" fill="none" stroke="#000" strokeOpacity="0.4" strokeWidth="0.8" />
          <circle cx="20" cy="36" r="1.1" fill={I.metal} opacity="0.8" />
          <circle cx="100" cy="36" r="1.1" fill={I.metal} opacity="0.8" />
          <circle cx="20" cy="83" r="1.1" fill={I.metal} opacity="0.8" />
          <circle cx="100" cy="83" r="1.1" fill={I.metal} opacity="0.8" />
        </g>
      )}
      <rect x="22" y="41" width="76" height="40" rx="4" fill={I.panel} />
      <rect x="22" y="41" width="76" height="40" rx="4" fill="none" stroke={I.panelEdge} strokeWidth="1" />
      <rect x="22" y="41" width="76" height="40" rx="4" fill="#000" opacity="0.18" />
      {/* inset shadow (recessed) */}
      <rect x="23" y="42" width="74" height="6" rx="3" fill="#fff" opacity="0.045" />
      {/* corner brackets */}
      <g stroke={I.accent} strokeOpacity="0.75" strokeWidth="1.6" fill="none" strokeLinecap="round">
        <path d="M25.5 46 v-2.5 a1 1 0 0 1 1-1 h2.5" />
        <path d="M91 46 v-2.5 a1 1 0 0 0 -1-1 h-2.5" />
        <path d="M25.5 76 v2.5 a1 1 0 0 0 1 1 h2.5" />
        <path d="M91 76 v2.5 a1 1 0 0 1 -1 1 h-2.5" />
      </g>
      {/* panel rivets */}
      <g fill={I.metal} opacity="0.9">
        <circle cx="27.5" cy="45" r="1.2" /><circle cx="92.5" cy="45" r="1.2" />
        <circle cx="27.5" cy="77" r="1.2" /><circle cx="92.5" cy="77" r="1.2" />
      </g>

      {/* identity extras */}
      {I.extra === "circuit" && (
        <g stroke={I.accent} strokeWidth="0.9" fill="none" opacity="0.6">
          <path d="M30 48 h6 l3 3 v6" />
          <path d="M90 48 h-6 l-3 3 v6" />
          <circle cx="39" cy="57" r="1.3" fill={I.accent} stroke="none" />
          <circle cx="81" cy="57" r="1.3" fill={I.accent} stroke="none" />
        </g>
      )}
      {/* P318 — glowing cybernetic circuit lines (Trading) */}
      {isCarbon && (
        <g stroke={I.accent} strokeWidth="0.9" fill="none" opacity="0.62">
          <path d="M30 45 h5 l3.5 3.5 v5" />
          <path d="M90 45 h-5 l-3.5 3.5 v5" />
          <path d="M32 77 h6 v-5" />
          <path d="M88 77 h-6 v-5" />
          <circle cx="38.5" cy="55.5" r="1.2" fill={I.accent} stroke="none" />
          <circle cx="81.5" cy="55.5" r="1.2" fill={I.accent} stroke="none" />
        </g>
      )}
      {/* P318 — digital tech branding (Inspire): hex readout + LED dots */}
      {I.tech && (
        <g>
          <text x="60" y="46.8" textAnchor="middle" fontSize="4.6" fontWeight="700" letterSpacing="1.1" fill={I.accent} opacity="0.85" style={{ fontFamily: "'JetBrains Mono', ui-monospace, monospace" }}>
            IT-5K // SYS.01
          </text>
          <circle cx="28" cy="79" r="1" fill={I.accent} />
          <circle cx="32" cy="79" r="1" fill={I.accent} opacity="0.55" />
          <circle cx="36" cy="79" r="1" fill={I.accent} opacity="0.3" />
        </g>
      )}
      {/* ═══ EMBLEM: metal ring + emblem on a dark disc ═══ */}
      <g>
        <circle cx="60" cy="60" r="14.5" fill="#0a0d12" opacity="0.92" />
        <circle cx="60" cy="60" r="14.5" fill="none" stroke={I.metalDark} strokeWidth="2.4" />
        <circle cx="60" cy="60" r="14.5" fill="none" stroke={I.metal} strokeWidth="1" strokeOpacity="0.85" strokeDasharray="60 14" strokeLinecap="round" transform="rotate(-52 60 60)" />
        <circle cx="60" cy="60" r="11.5" fill="none" stroke={I.accent} strokeOpacity="0.55" strokeWidth="0.8" />
        {I.emblem === "gem" && (
          <g>
            <path d="M60 51.5 l6.5 6 -6.5 11 -6.5 -11 z" fill={I.accent} opacity="0.95" />
            <path d="M53.5 57.5 h13" stroke="#062a1e" strokeWidth="1.1" />
            <path d="M60 51.5 l-2.2 6 2.2 11 2.2 -11 z" fill="#ffffff" opacity="0.28" />
          </g>
        )}
        {I.emblem === "crown" && (
          <g>
            <path d="M52.5 65.5 h15 l-1.2 -8.5 -3.6 3 -2.7 -5.5 -2.7 5.5 -3.6 -3 z" fill={I.accent} />
            <rect x="52.5" y="66.5" width="15" height="2.2" rx="1" fill={I.accent} opacity="0.85" />
            <circle cx="60" cy="52.5" r="1.3" fill="#fff7db" />
          </g>
        )}
        {I.emblem === "chart" && (
          <g stroke={I.accent} strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="52.5,64.5 58,59 61.5,62 67.5,55.5" />
            <path d="M63.5 55.5 h4 v4" />
          </g>
        )}
      </g>

      {/* ═══ NAME PLATE ═══ */}
      {!bare && (
        <g>
          <rect x="41" y="85.5" width="38" height="9" rx="2" fill={I.plateBg} stroke="#000" strokeOpacity="0.5" strokeWidth="0.6" />
          <text
            x="60" y="92.1"
            textAnchor="middle"
            fontSize="6"
            fontWeight="800"
            letterSpacing="1.6"
            fill={I.textColor}
            style={{ fontFamily: "Inter, system-ui, sans-serif" }}
          >
            {I.label}
          </text>
        </g>
      )}

      {/* P318 — reinforced metallic corner brackets + brass band (Gold) */}
      {I.brackets && (
        <g>
          <path d="M16 34 v-3.5 h7" fill="none" stroke="#8a5f14" strokeWidth="3" />
          <path d="M104 34 v-3.5 h-7" fill="none" stroke="#8a5f14" strokeWidth="3" />
          <path d="M16 86 v3.5 h7" fill="none" stroke="#8a5f14" strokeWidth="3" />
          <path d="M104 86 v3.5 h-7" fill="none" stroke="#8a5f14" strokeWidth="3" />
          <rect x="14" y="70" width="92" height="2.4" fill="#9a6c17" opacity="0.55" />
          <circle cx="17.5" cy="32" r="1" fill={I.metal} />
          <circle cx="102.5" cy="32" r="1" fill={I.metal} />
          <circle cx="17.5" cy="88" r="1" fill={I.metal} />
          <circle cx="102.5" cy="88" r="1" fill={I.metal} />
        </g>
      )}
      {/* P318 — golden industrial padlock on the hasp (Gold) */}
      {I.padlock && (
        <g>
          <path d="M55.5 27.5 v-2.6 a4.5 4.5 0 0 1 9 0 v2.6" fill="none" stroke="#92610a" strokeWidth="2" />
          <rect x="52.5" y="27" width="15" height="11" rx="2.2" fill="#d9a939" stroke="#7a4f08" strokeWidth="1" />
          <circle cx="60" cy="32" r="2.1" fill="#7a4f08" />
          <rect x="59" y="32" width="2" height="4" rx="1" fill="#7a4f08" />
        </g>
      )}
      {/* P318 — dual-lock reinforced structure (Trading): twin vertical bars */}
      {I.dualLock && (
        <g>
          <rect x="33" y="41" width="5" height="40" rx="1.6" fill={I.metalDark} stroke="#000" strokeOpacity="0.5" strokeWidth="0.7" />
          <rect x="34.2" y="43" width="2.6" height="36" rx="1.2" fill={I.metal} opacity="0.55" />
          <rect x="82" y="41" width="5" height="40" rx="1.6" fill={I.metalDark} stroke="#000" strokeOpacity="0.5" strokeWidth="0.7" />
          <rect x="83.2" y="43" width="2.6" height="36" rx="1.2" fill={I.metal} opacity="0.55" />
          <circle cx="35.5" cy="45.5" r="1.4" fill={I.accent} opacity="0.9" />
          <circle cx="84.5" cy="45.5" r="1.4" fill={I.accent} opacity="0.9" />
        </g>
      )}

      {/* ═══ GOLD: extra premium light sweep + spec highlights ═══ */}
      {I.extra === "sweep" && (
        <g>
          <rect x="14" y="30" width="92" height="60" rx="6" fill={g("gloss")} opacity="0.85" />
          <rect x="9" y="14" width="102" height="18" rx="5" fill={g("gloss")} opacity="0.9" />
          <line x1="22" y1="30.5" x2="98" y2="30.5" stroke="#fff8dd" strokeOpacity="0.5" strokeWidth="0.8" />
        </g>
      )}
      {/* universal top gloss on lid + body corner */}
      {I.extra !== "sweep" && <rect x="9" y="14" width="102" height="6" rx="3" fill="#fff" opacity="0.10" />}
    </svg>
  );
}
