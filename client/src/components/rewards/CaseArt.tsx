import { useId } from "react";
import type { CaseType } from "@shared/fragments";

/* P313 (owner) — the three case types are redrawn as AUTHENTIC PREMIUM
 * CS2-STYLE WEAPON CASES: real physical containers with a separate lid and
 * body, visible seams, rivets, twin latches + a center hasp, a recessed
 * front panel with corner brackets, an embossed metal emblem ring and the
 * case name engraved on a plate. No more gift/diamond generic icons.
 *
 * One skeleton, three identities (shared with the Case3D opening dialog):
 *   · Inspire  — dark graphite + emerald green, futuristic circuit traces,
 *     green metallic highlights, InspireTrade branding.
 *   · Gold     — luxurious metallic gold construction, black-and-gold
 *     identity, richest reflections — reads as the highest-value tier.
 *   · Trading  — graphite + brushed silver, subtle emerald accents,
 *     engraved market-chart details, tactical professional look.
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
  extra?: "circuit" | "sweep" | "chart-lines";
}

const IDENTITIES: Record<string, Identity> = {
  inspire: {
    bodyTop: "#2a3138", bodyMid: "#171c21", bodyBottom: "#0b0e11",
    lidTop: "#39424b", lidMid: "#20262c", lidBottom: "#12161a",
    panel: "#0d1116", panelEdge: "rgba(52,211,153,0.28)",
    accent: "#34d399", accentSoft: "rgba(52,211,153,0.16)", metal: "#9aa4b2", metalDark: "#3c4552",
    textColor: "#c7f5e2",
    plateBg: "rgba(4,10,8,0.72)",
    label: "INSPIRE",
    emblem: "gem",
    extra: "circuit",
  },
  gold: {
    bodyTop: "#f6d783", bodyMid: "#c9962f", bodyBottom: "#7d5510",
    lidTop: "#fbe9a8", lidMid: "#d9a939", lidBottom: "#9a6c17",
    panel: "#1c1108", panelEdge: "rgba(253,230,138,0.45)",
    accent: "#fbbf24", accentSoft: "rgba(251,191,36,0.22)", metal: "#ffe9a8", metalDark: "#8a5f14",
    textColor: "#2b1a04",
    plateBg: "rgba(42,26,4,0.55)",
    label: "GOLD",
    emblem: "crown",
    extra: "sweep",
  },
  trading: {
    bodyTop: "#313947", bodyMid: "#1b212b", bodyBottom: "#0e1218",
    lidTop: "#455061", lidMid: "#272f3c", lidBottom: "#151a22",
    panel: "#0e1218", panelEdge: "rgba(148,163,184,0.35)",
    accent: "#7dd3fc", accentSoft: "rgba(148,163,184,0.14)", metal: "#cbd5e1", metalDark: "#465061",
    textColor: "#dbe4ee",
    plateBg: "rgba(6,9,13,0.72)",
    label: "TRADING",
    emblem: "chart",
    extra: "chart-lines",
  },
};

export function CaseArt({ type, className, bare = false, glow = 0.55 }: CaseArtProps) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const I = IDENTITIES[type] ?? IDENTITIES.inspire;
  const g = (name: string) => `url(#${id}-${name})`;
  const showChart = I.extra === "chart-lines";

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
      {showChart && (
        <g opacity="0.75">
          {/* engraved market chart: two candles + trend line */}
          <line x1="34" y1="49" x2="34" y2="60" stroke={I.accent} strokeOpacity="0.65" strokeWidth="1" />
          <rect x="31.5" y="51.5" width="5" height="6" rx="0.8" fill="#34d399" fillOpacity="0.8" />
          <line x1="42" y1="53" x2="42" y2="65" stroke="#f43f5e" strokeOpacity="0.6" strokeWidth="1" />
          <rect x="39.5" y="55" width="5" height="6.5" rx="0.8" fill="#f43f5e" fillOpacity="0.7" />
          <polyline points="31,64 38,60 45,63 52,56 59,59 66,52 73,55 80,48 87,50" fill="none" stroke="#9fb2c8" strokeOpacity="0.55" strokeWidth="1.1" strokeLinejoin="round" strokeLinecap="round" />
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
