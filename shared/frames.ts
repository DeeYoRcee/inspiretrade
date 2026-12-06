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
  /** P90.5 — nameplate text color; the label under every frame speaks the
   *  tier's color (Rookie slate-blue, VIP gold, …) instead of hard gold */
  labelText: string;
  /** P90.5 — nameplate border color (matches labelText) */
  labelBorder: string;
  /** P90.5 — PUBG-style corner-bracket color on the card band ("" = plain
   *  band without brackets) */
  corners: string;
  /** exclusive frames cannot be equipped by normal users (server-enforced) */
  exclusive?: boolean;
  /** P89 — requires an ACTIVE premium membership (server-enforced via
   *  vipEntitlement); swept automatically when the membership expires */
  vipOnly?: boolean;
  /** P112 — milestone frames require the trader level (server-enforced:
   *  frame-equip re-derives the level from economy.xp and refuses below). */
  minLevel?: number;
}

/** P112 — pure gate shared by the API (frame-equip) and the client gallery:
 *  a milestone frame is locked while the AUTHORITATIVE level is below the
 *  frame's minLevel (undefined minLevel = no level gate). */
export function frameLockedForLevel(def: FrameDef | null | undefined, level: number): boolean {
  return !!def?.minLevel && level < def.minLevel;
}

const FRAMES_LIST: FrameDef[] = [
  // --- P76 level-title progression, P112 RECOLOR: every milestone frame now
  //     speaks its LEVEL-BAND color (shared/xp.ts LEVEL_STYLES: 10-19 red
  //     #ef4444, 20-29 blue #3b82f6, 30-39 yellow #facc15, 40-49 purple
  //     #a855f7, 50-59 orange #ea580c) so title + frame + badge always match.
  {
    id: "rookie",
    name: "Rookie",
    desc: "Level 10 milestone frame — the Skilled band's red, a clean steel-and-red ring for new traders.",
    ring: "linear-gradient(135deg, #f87171 0%, #ef4444 45%, #7f1d1d 100%)",
    edge: "#1c0a0a",
    glow: "rgba(239, 68, 68, 0.22)",
    labelText: "#fca5a5",
    labelBorder: "rgba(239, 68, 68, 0.55)",
    corners: "",
    minLevel: 10,
  },
  {
    id: "contender",
    name: "Contender",
    desc: "Level 20 milestone frame — the Elite band's blue metalwork, clearly a step up.",
    ring: "conic-gradient(from 30deg, #60a5fa 0%, #3b82f6 25%, #93c5fd 50%, #1e3a8a 75%, #60a5fa 100%)",
    edge: "#0a1228",
    glow: "rgba(59, 130, 246, 0.24)",
    labelText: "#93c5fd",
    labelBorder: "rgba(59, 130, 246, 0.55)",
    corners: "",
    minLevel: 20,
  },
  {
    id: "apex",
    name: "Apex",
    desc: "Level 30 milestone frame — the Professional band's yellow-gold sweep, the top of the first family.",
    ring: "conic-gradient(from 200deg, #facc15 0%, #a16207 14%, #fef08a 30%, #ca8a04 46%, #a16207 58%, #fef08a 74%, #a16207 86%, #facc15 100%)",
    edge: "#231a02",
    glow: "rgba(250, 204, 21, 0.28)",
    labelText: "#fde047",
    labelBorder: "rgba(250, 204, 21, 0.55)",
    corners: "#fef9c3",
    minLevel: 30,
  },
  // --- P112 — the completed 10/20/30/40/50 milestone family ---
  {
    id: "expert",
    name: "Expert",
    desc: "Level 40 milestone frame — the Expert band's violet plasma, earned deep in the progression.",
    ring: "conic-gradient(from 120deg, #c084fc 0%, #a855f7 22%, #d8b4fe 40%, #7e22ce 58%, #581c87 74%, #d8b4fe 88%, #c084fc 100%)",
    edge: "#1a0d2e",
    glow: "rgba(168, 85, 247, 0.28)",
    labelText: "#d8b4fe",
    labelBorder: "rgba(168, 85, 247, 0.55)",
    corners: "#e9d5ff",
    minLevel: 40,
  },
  {
    id: "pro",
    name: "Pro",
    desc: "Level 50 milestone frame — the Master band's molten orange, the cap of the milestone family.",
    ring: "conic-gradient(from 60deg, #fb923c 0%, #7c2d12 20%, #fdba74 38%, #ea580c 56%, #7c2d12 72%, #fdba74 88%, #fb923c 100%)",
    edge: "#2a0f04",
    glow: "rgba(234, 88, 12, 0.30)",
    labelText: "#fdba74",
    labelBorder: "rgba(234, 88, 12, 0.55)",
    corners: "#ffedd5",
    minLevel: 50,
  },
  // --- P89 — membership frame: lives only while Premium is active ---
  {
    id: "vip",
    name: "VIP",
    desc: "Premium membership frame — stays on the profile while Premium is active and is removed automatically when it ends.",
    ring: "linear-gradient(135deg, #fef08a 0%, #f59e0b 45%, #fde047 70%, #b45309 100%)",
    edge: "#451a03",
    glow: "rgba(250, 204, 21, 0.32)",
    labelText: "#ffd66b",
    labelBorder: "rgba(255, 214, 107, 0.55)",
    corners: "#fde68a",
    vipOnly: true,
  },
  // --- CEO bezel: exclusive, server-gated, NOT shown in the general gallery ---
  {
    id: "ceo",
    name: "CEO",
    desc: "Official InspireTrade CEO frame — black and gold metallic bezel. Exclusive to the platform's CEO account.",
    ring: "conic-gradient(from 90deg, #facc15 0%, #0b0b0d 12%, #fde68a 26%, #111114 40%, #d4af37 52%, #0b0b0d 64%, #facc15 78%, #111114 90%, #facc15 100%)",
    edge: "#0a0a0c",
    glow: "rgba(250, 204, 21, 0.30)",
    labelText: "#ffd66b",
    labelBorder: "rgba(255, 214, 107, 0.55)",
    corners: "#fde68a",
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
