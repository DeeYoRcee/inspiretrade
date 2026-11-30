/**
 * P75 — profile frame catalog (PURE, no Firebase imports so the test runner
 * and BOTH the api bundles and the client share one source of truth).
 *
 * A frame is a cosmetic avatar ring rendered by the client ProfileFrame
 * component. The catalog carries the visual design as CSS values so every
 * surface (own profile, public profile, gallery preview) renders the exact
 * same ring.
 *
 * Security note: ownership/equipping is NOT stored here — the server keeps
 * frames/<uid> (API-written only) and the "ceo" frame additionally requires
 * a super_admin role server-side. This file is only the visual catalog.
 */

export interface FrameDef {
  id: string;
  name: string;
  desc: string;
  /** CSS background for the ring layer (gradients only — no images). */
  ring: string;
  /** inner hairline color between ring and avatar */
  edge: string;
  /** subtle outer shadow color; "" = none (no glow by design) */
  glow: string;
  /** exclusive frames cannot be equipped by normal users (server-enforced) */
  exclusive?: boolean;
  /** P89 — requires an ACTIVE premium membership (server-enforced via
   *  vipEntitlement); swept automatically when the membership expires */
  vipOnly?: boolean;
}

const FRAMES_LIST: FrameDef[] = [
  // --- P76 level-title progression (Rookie → Contender → Apex) ---
  {
    id: "rookie",
    name: "Rookie",
    desc: "Level 10 title frame — a soft, friendly slate-blue ring for new traders.",
    ring: "linear-gradient(135deg, #93c5fd 0%, #64748b 55%, #cbd5e1 100%)",
    edge: "#1e293b",
    glow: "",
  },
  {
    id: "contender",
    name: "Contender",
    desc: "Level 20 title frame — warm bronze-and-amber metalwork, clearly a step up.",
    ring: "conic-gradient(from 30deg, #fbbf24 0%, #92400e 25%, #fcd34d 50%, #92400e 75%, #fbbf24 100%)",
    edge: "#2b1a05",
    glow: "rgba(251, 191, 36, 0.22)",
  },
  {
    id: "apex",
    name: "Apex",
    desc: "Level 30 title frame — violet plasma sweep over deep indigo, the top of the family.",
    ring: "conic-gradient(from 200deg, #c084fc 0%, #4c1d95 22%, #f0abfc 46%, #4c1d95 70%, #c084fc 100%)",
    edge: "#1e1035",
    glow: "rgba(192, 132, 252, 0.28)",
  },
  // --- P89 — membership frame: lives only while Premium is active ---
  {
    id: "vip",
    name: "VIP",
    desc: "Premium membership frame — stays on the profile while Premium is active and is removed automatically when it ends.",
    ring: "linear-gradient(135deg, #a78bfa 0%, #7c3aed 45%, #e879f9 100%)",
    edge: "#2a1e4a",
    glow: "rgba(167, 139, 250, 0.30)",
    vipOnly: true,
  },
  // --- CEO bezel: exclusive, server-gated, NOT shown in the general gallery ---
  {
    id: "ceo",
    name: "CEO",
    desc: "Official InspireTrade CEO frame — black and gold metallic bezel. Exclusive to the platform's CEO account.",
    ring: "conic-gradient(from 90deg, #facc15 0%, #111114 18%, #fde68a 38%, #111114 58%, #facc15 78%, #111114 100%)",
    edge: "#0a0a0c",
    glow: "rgba(250, 204, 21, 0.30)",
    exclusive: true,
  },
];

/** Catalog order is also the gallery order. */
export const FRAMES: FrameDef[] = FRAMES_LIST;

export const FRAME_IDS: string[] = FRAMES_LIST.map((f) => f.id);

export function getFrame(id: string | null | undefined): FrameDef | null {
  if (!id) return null;
  return FRAMES_LIST.find((f) => f.id === id) ?? null;
}
