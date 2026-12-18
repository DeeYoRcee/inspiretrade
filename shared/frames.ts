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
  /** P121 — AWARD frames (Trader of the Week/Month/Year): previewable in
   *  every gallery as special awards, but equippable ONLY by accounts the
   *  owner explicitly granted (RTDB awards/<uid>/<frameId>, server-enforced).
   *  Nothing grants them automatically — no level, no purchase, no timer. */
  award?: boolean;
  /** P121 — optional second hairline ring rendered INSIDE the outer band
   *  (layered-metal depth for the premium award frames; plain frames skip it
   *  and keep the exact P76 footprint: 2px band + 12px gap). */
  innerRing?: string;
  /** P121.2 — optional THIRD metal hairline (trader-year championship bezel
   *  only). Footprint stays identical: 2+2+1+9 = 14px. */
  innerRing2?: string;
  /** P121.2 — slow masked light sweep over the metal band only (the avatar
   *  is never painted over); used by the trader-year championship frame. */
  shimmer?: boolean;
  /** P89 — requires an ACTIVE premium membership (server-enforced via
   *  vipEntitlement); swept automatically when the membership expires */
  vipOnly?: boolean;
  /** P112 — milestone frames require the trader level (server-enforced:
   *  frame-equip re-derives the level from economy.xp and refuses below). */
  minLevel?: number;
  /** P181 (owner) — "ring" marks the RINGS family (circular avatar rings,
   *  tiled with the ProfileFrame "ring" variant); "frame" (default) is the
   *  classic rectangular band. Equip/gates ride the SAME frame pipeline. */
  kind?: "frame" | "ring";
  /** P182 (owner) — visual collectible rarity (galleries show the chip).
   *  METADATA ONLY — unlock rules stay exactly as configured. */
  rarity?: "common" | "rare" | "epic" | "legendary" | "exclusive";
  /** P184 (owner) — LIFETIME PROFIT PRESTIGE cosmetics: the tier id these
   *  belong to. Ownership is server-gated via the prestige grant marker
   *  (economy/{uid}/xpGrants/prestige/<tier>), never by level or VIP. */
  prestige?: "elite" | "sovereign" | "mythic";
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
  // P178 (owner) — LUXURY REDESIGN, the frame only: layered engraved gold over
  // deep graphite. THREE CSS layers paint the metal — a repeating-conic
  // micro-facet engraving over a 12-stop deep-gold/anthracite conic — plus a
  // graphite engraved hairline (innerRing) and a bright champagne bezel
  // (innerRing2, the trader-year 2+2+1+9 footprint — sizing unchanged), the
  // masked championship sheen (shimmer) for the slow metallic reflections, a
  // warmer outer glow and near-white gold corner brackets. The CEO-only CSS
  // layer in index.css adds the band engraving on the card variant and the
  // occasional four-point gold glint on both variants. Ownership, gating and
  // the exclusive flag are untouched.
  {
    id: "ceo",
    name: "CEO",
    desc: "Official InspireTrade CEO frame — engraved 24k gold over deep black graphite, ornamental corners and a slow champagne gleam. Exclusive to the platform's CEO account.",
    ring: "repeating-conic-gradient(from 0deg, rgba(255, 243, 199, 0.14) 0deg 2deg, rgba(52, 38, 6, 0.32) 2deg 4deg), conic-gradient(from 90deg, #fff7cf 0%, #d4af37 7%, #6b5313 14%, #0b0b0d 22%, #f6e2a0 33%, #d4af37 41%, #4a3a10 50%, #0b0b0d 58%, #facc15 67%, #7c611c 75%, #fde68a 84%, #14120c 92%, #fff7cf 100%)",
    innerRing: "conic-gradient(from 60deg, #2b2b30 0%, #0b0b0d 25%, #3d3524 50%, #0b0b0d 75%, #2b2b30 100%)",
    innerRing2: "conic-gradient(from 30deg, #fde68a 0%, #8a6a1f 30%, #fff3c4 55%, #a5791c 80%, #fde68a 100%)",
    edge: "#120f08",
    glow: "rgba(250, 204, 21, 0.38)",
    shimmer: true,
    labelText: "#ffd66b",
    labelBorder: "rgba(255, 214, 107, 0.65)",
    corners: "#fef3c7",
    exclusive: true,
  },
  // --- P121 — ELITE TRADER AWARDS (owner brief): three DISTINCT identities,
  //     previewable everywhere, granted only by the owner (awards/<uid>).
  //     WEEK — restrained brushed-platinum with a single ice-cyan gleam.
  {
    id: "trader-week",
    name: "Trader of the Week",
    desc: "Special award frame — brushed platinum with an ice-cyan gleam, granted by InspireTrade for the strongest trading week. Preview only until granted.",
    ring: "conic-gradient(from 45deg, #dbe7f3 0%, #5b6b7d 10%, #eef4fa 22%, #334155 34%, #c7d6e4 47%, #0ea5e9 53%, #e2e8f0 61%, #475569 76%, #f1f5f9 88%, #dbe7f3 100%)",
    edge: "#0b1220",
    glow: "rgba(14, 165, 233, 0.24)",
    labelText: "#bae6fd",
    labelBorder: "rgba(56, 189, 248, 0.55)",
    corners: "",
    award: true,
  },
  //     MONTH — layered rose-gold and copper with an inner garnet hairline.
  {
    id: "trader-month",
    name: "Trader of the Month",
    desc: "Special award frame — layered rose-gold and copper around an inner garnet hairline, granted by InspireTrade to the champion of the month. Preview only until granted.",
    ring: "conic-gradient(from 90deg, #fde68a 0%, #d97706 9%, #fca5a5 18%, #be123c 28%, #fecdd3 38%, #fb7182 46%, #fbbf24 56%, #9f1239 66%, #fdba74 76%, #fde68a 86%, #fff1f2 94%, #fde68a 100%)",
    innerRing: "conic-gradient(from 30deg, #fbbf24 0%, #be123c 30%, #fbbf24 55%, #f59e0b 80%, #fbbf24 100%)",
    edge: "#2a0a0f",
    glow: "rgba(244, 63, 94, 0.34)",
    labelText: "#fecdd3",
    labelBorder: "rgba(253, 164, 175, 0.6)",
    corners: "#fecdd3",
    award: true,
  },
  //     YEAR — the championship bezel (P121.2 upgraded): rich 15-stop gold
  //     conic, a gold hairline INSIDE the platinum ring (three metals total),
  //     the deepest glow of the whole catalog, corner brackets and the slow
  //     masked light sweep — clearly richer than trader-month.
  {
    id: "trader-year",
    name: "Trader of the Year",
    desc: "Special award frame — the championship bezel: rich gold with layered platinum and gold hairlines, corner brackets and a slow light sweep, granted by InspireTrade to the trader of the year. Preview only until granted.",
    ring: "conic-gradient(from 0deg, #fffbeb 0%, #fef9c3 5%, #d4af37 11%, #fffbeb 18%, #a16207 26%, #fde047 35%, #78350f 44%, #fbbf24 54%, #fef3c7 62%, #b45309 70%, #fde047 78%, #92400e 86%, #fef08a 92%, #fef9c3 97%, #fffbeb 100%)",
    innerRing: "conic-gradient(from 60deg, #e5e4e2 0%, #d4af37 30%, #e5e4e2 55%, #fbbf24 80%, #e5e4e2 100%)",
    innerRing2: "conic-gradient(from 150deg, #d4af37 0%, #fffbeb 25%, #d4af37 50%, #fef3c7 75%, #d4af37 100%)",
    edge: "#1c1400",
    glow: "rgba(250, 204, 21, 0.5)",
    labelText: "#fef3c7",
    labelBorder: "rgba(250, 204, 21, 0.7)",
    corners: "#fef9c3",
    award: true,
    shimmer: true,
  },
  // --- P181 — RINGS (owner): a second cosmetics family living INSIDE the
  //     Frames area as its own "Rings" section. Rings are premium circular
  //     avatar rings rendered by the SAME ProfileFrame "ring" variant — the
  //     visual identity comes entirely from these CSS values (gradients only,
  //     no images), matching the brand: deep blacks + electric blue #1677FF.
  //     Equip/gates ride the unchanged frame pipeline (frames/<uid>,
  //     /api/admin frame-equip) — the exclusive CEO ring is server-gated to
  //     super_admin exactly like the CEO frame.
  {
    id: "ring-crystal-bloom",
    rarity: "rare",
    name: "Crystal Bloom",
    kind: "ring",
    desc: "Faceted ice-blue crystal ring — layered conic facets over deep navy with a slow light sweep.",
    ring: "conic-gradient(from 0deg, #e0f2fe 0deg 20deg, #38bdf8 20deg 45deg, #0c4a6e 45deg 60deg, #7dd3fc 60deg 90deg, #1677ff 90deg 115deg, #082f49 115deg 135deg, #bae6fd 135deg 165deg, #1d4ed8 165deg 190deg, #e0f2fe 190deg 215deg, #0ea5e9 215deg 240deg, #0c4a6e 240deg 260deg, #93c5fd 260deg 290deg, #1677ff 290deg 315deg, #072a44 315deg 335deg, #7dd3fc 335deg 360deg)",
    innerRing: "conic-gradient(from 90deg, #e0f2fe 0%, #1e3a8a 25%, #bae6fd 50%, #0c4a6e 75%, #e0f2fe 100%)",
    edge: "#041220",
    glow: "rgba(22, 119, 255, 0.38)",
    shimmer: true,
    labelText: "#bae6fd",
    labelBorder: "rgba(56, 189, 248, 0.6)",
    corners: "",
  },
  {
    id: "ring-sapphire-crown",
    rarity: "epic",
    name: "Sapphire Crown",
    kind: "ring",
    desc: "Deep sapphire gem segments framed by polished silver — a regal crown of blue crystals.",
    ring: "conic-gradient(from 15deg, #f1f5f9 0deg 14deg, #64748b 14deg 26deg, #2563eb 26deg 52deg, #1e3a8a 52deg 64deg, #dbeafe 64deg 78deg, #3b82f6 78deg 104deg, #172554 104deg 118deg, #e2e8f0 118deg 132deg, #1d4ed8 132deg 158deg, #0b1c46 158deg 172deg, #cbd5e1 172deg 186deg, #2563eb 186deg 212deg, #101c3f 212deg 226deg, #f1f5f9 226deg 240deg, #1e40af 240deg 266deg, #0b1c46 266deg 280deg, #e2e8f0 280deg 294deg, #3b82f6 294deg 320deg, #172554 320deg 334deg, #cbd5e1 334deg 348deg, #2563eb 348deg 360deg)",
    innerRing: "conic-gradient(from 45deg, #f1f5f9 0%, #1e3a8a 30%, #dbeafe 55%, #172554 80%, #f1f5f9 100%)",
    edge: "#050a18",
    glow: "rgba(59, 130, 246, 0.34)",
    labelText: "#bfdbfe",
    labelBorder: "rgba(96, 165, 250, 0.6)",
    corners: "",
  },
  {
    id: "ring-emperor-gold",
    rarity: "legendary",
    name: "Emperor Gold",
    kind: "ring",
    desc: "Royal gold bezel holding sapphire crystal gems — the emperor's crown ring.",
    ring: "conic-gradient(from 0deg, #fff7cf 0deg 12deg, #d4af37 12deg 24deg, #8a6a1f 24deg 36deg, #f6e2a0 36deg 48deg, #b8860b 48deg 60deg, #2563eb 60deg 84deg, #1e3a8a 84deg 96deg, #fde68a 96deg 108deg, #d4af37 108deg 126deg, #6b5313 126deg 138deg, #fff7cf 138deg 150deg, #d4af37 150deg 162deg, #8a6a1f 162deg 174deg, #f6e2a0 174deg 186deg, #b8860b 186deg 198deg, #3b82f6 198deg 222deg, #172554 222deg 234deg, #fde68a 234deg 246deg, #d4af37 246deg 264deg, #6b5313 264deg 276deg, #fff7cf 276deg 288deg, #d4af37 288deg 300deg, #8a6a1f 300deg 312deg, #f6e2a0 312deg 324deg, #b8860b 324deg 336deg, #1e40af 336deg 354deg, #172554 354deg 360deg)",
    innerRing: "conic-gradient(from 60deg, #fde68a 0%, #8a6a1f 30%, #fff3c4 55%, #a5791c 80%, #fde68a 100%)",
    edge: "#160f02",
    glow: "rgba(250, 204, 21, 0.4)",
    labelText: "#ffd66b",
    labelBorder: "rgba(255, 214, 107, 0.65)",
    corners: "",
  },
  {
    id: "ring-neon-pulse",
    rarity: "common",
    name: "Neon Pulse",
    kind: "ring",
    desc: "Brushed dark steel split by a pulsing electric-blue neon line — the terminal aesthetic.",
    ring: "conic-gradient(from 0deg, #1f2937 0deg 40deg, #1677ff 40deg 52deg, #1f2937 52deg 90deg, #60a5fa 90deg 100deg, #1f2937 100deg 140deg, #1677ff 140deg 152deg, #111827 152deg 190deg, #60a5fa 190deg 200deg, #1f2937 200deg 240deg, #1677ff 240deg 252deg, #111827 252deg 290deg, #60a5fa 290deg 300deg, #1f2937 300deg 340deg, #1677ff 340deg 352deg, #1f2937 352deg 360deg)",
    innerRing: "conic-gradient(from 180deg, #374151 0%, #111827 30%, #4b5563 55%, #0b0f1a 80%, #374151 100%)",
    edge: "#04070d",
    glow: "rgba(22, 119, 255, 0.45)",
    labelText: "#93c5fd",
    labelBorder: "rgba(22, 119, 255, 0.65)",
    corners: "",
  },
  //     CEO SIGNET — the exclusive ring: only the CEO account (super_admin,
  //     server-enforced via the same exclusive gate as the CEO frame).
  {
    id: "ring-ceo-signet",
    rarity: "exclusive",
    name: "CEO Signet",
    kind: "ring",
    desc: "The CEO's exclusive signet ring — engraved 24k gold over black graphite with an electric-blue crystal core and a slow champagne gleam. Exclusive to the platform's CEO account.",
    ring: "repeating-conic-gradient(from 0deg, rgba(255, 243, 199, 0.14) 0deg 2deg, rgba(52, 38, 6, 0.32) 2deg 4deg), conic-gradient(from 0deg, #fff7cf 0deg 14deg, #d4af37 14deg 28deg, #0b0b0d 28deg 46deg, #f6e2a0 46deg 60deg, #d4af37 60deg 74deg, #4a3a10 74deg 92deg, #1677ff 92deg 112deg, #60a5fa 112deg 122deg, #0b0b0d 122deg 140deg, #facc15 140deg 154deg, #7c611c 154deg 172deg, #fde68a 172deg 186deg, #d4af37 186deg 200deg, #0b0b0d 200deg 218deg, #1677ff 218deg 238deg, #93c5fd 238deg 248deg, #14120c 248deg 266deg, #f6e2a0 266deg 280deg, #d4af37 280deg 294deg, #6b5313 294deg 312deg, #fff7cf 312deg 326deg, #1e3a8a 326deg 344deg, #60a5fa 344deg 354deg, #fff7cf 354deg 360deg)",
    innerRing: "conic-gradient(from 60deg, #2b2b30 0%, #0b0b0d 25%, #3d3524 50%, #0b0b0d 75%, #2b2b30 100%)",
    innerRing2: "conic-gradient(from 30deg, #fde68a 0%, #1e3a8a 25%, #60a5fa 45%, #8a6a1f 70%, #fde68a 100%)",
    edge: "#120f08",
    glow: "rgba(250, 204, 21, 0.42)",
    shimmer: true,
    labelText: "#ffd66b",
    labelBorder: "rgba(255, 214, 107, 0.65)",
    corners: "",
    exclusive: true,
  },

  // ═══════════ P184 (owner) — LIFETIME PROFIT PRESTIGE COLLECTION ═══════════
  //     Three tiers — Elite / Sovereign / Mythic — each granting one TITLE,
  //     one FRAME and one RING at once (server-gated by the prestige grant
  //     marker; see shared/prestige.ts + api/_src/lib/prestige.ts). Every
  //     tier has its own original shape, materials and visual language.
  {
    id: "frame-prestige-elite",
    name: "Elite Aegis",
    prestige: "elite",
    rarity: "epic",
    desc: "Polished platinum bezel with brushed-silver inner rails and a sapphire edge — precise, restrained, earned.",
    ring: "linear-gradient(135deg, #f8fafc 0%, #cbd5e1 22%, #64748b 48%, #e2e8f0 62%, #475569 85%, #94a3b8 100%)",
    innerRing: "linear-gradient(135deg, #e2e8f0 0%, #94a3b8 30%, #f1f5f9 55%, #64748b 80%, #e2e8f0 100%)",
    edge: "#1e3a8a",
    glow: "rgba(96, 165, 250, 0.45)",
    labelText: "#dbeafe",
    labelBorder: "rgba(96, 165, 250, 0.65)",
    corners: "#93c5fd",
    innerRing2: "linear-gradient(90deg, #bfdbfe 0%, #1e3a8a 30%, #dbeafe 60%, #1e40af 100%)",
    shimmer: true,
  },
  {
    id: "frame-prestige-sovereign",
    name: "Sovereign Sanctum",
    prestige: "sovereign",
    rarity: "legendary",
    desc: "Rich gold plates over a dark titanium core — layered regal geometry with double crown rails.",
    ring: "linear-gradient(135deg, #fde68a 0%, #d4af37 20%, #6b5313 40%, #f6e2a0 55%, #3d3d44 68%, #d4af37 82%, #8a6a1f 100%)",
    innerRing: "linear-gradient(135deg, #4a4a52 0%, #d4af37 25%, #1f1f24 50%, #f6e2a0 75%, #4a4a52 100%)",
    innerRing2: "linear-gradient(90deg, #fde68a 0%, #8a6a1f 30%, #fff7cf 60%, #b8860b 100%)",
    edge: "#160f02",
    glow: "rgba(250, 204, 21, 0.42)",
    labelText: "#ffd66b",
    labelBorder: "rgba(255, 214, 107, 0.7)",
    corners: "#facc15",
    shimmer: true,
  },
  {
    id: "frame-prestige-mythic",
    name: "Mythic Obelisk",
    prestige: "mythic",
    rarity: "exclusive",
    desc: "Obsidian slab veined with luminous crystal, edged in chrome and live electric blue — the rarest frame on the platform.",
    ring: "linear-gradient(135deg, #0b0b0d 0%, #2b2b33 18%, #67e8f9 30%, #0b0b0d 45%, #e0f2fe 52%, #0b0b0d 62%, #22d3ee 74%, #1c1917 88%, #38bdf8 100%)",
    innerRing: "linear-gradient(135deg, #0ea5e9 0%, #0b0b0d 30%, #a5f3fc 55%, #0b0b0d 78%, #0ea5e9 100%)",
    innerRing2: "linear-gradient(90deg, #67e8f9 0%, #164e63 35%, #e0f2fe 65%, #0e7490 100%)",
    edge: "#67e8f9",
    glow: "rgba(34, 211, 238, 0.5)",
    labelText: "#a5f3fc",
    labelBorder: "rgba(34, 211, 238, 0.7)",
    corners: "#22d3ee",
    shimmer: true,
  },
  {
    id: "ring-prestige-elite",
    name: "Elite Halo",
    kind: "ring",
    prestige: "elite",
    rarity: "epic",
    desc: "A refined platinum halo — twin silver bands, four sapphire studs and a quiet blue energy line.",
    ring: "conic-gradient(from 0deg, #f8fafc 0deg 40deg, #94a3b8 40deg 80deg, #e2e8f0 80deg 130deg, #475569 130deg 170deg, #cbd5e1 170deg 220deg, #64748b 220deg 260deg, #f1f5f9 260deg 310deg, #94a3b8 310deg 360deg)",
    innerRing: "conic-gradient(from 90deg, #e2e8f0 0%, #475569 25%, #f1f5f9 50%, #334155 75%, #e2e8f0 100%)",
    edge: "#0f1c3d",
    glow: "rgba(96, 165, 250, 0.4)",
    labelText: "#dbeafe",
    labelBorder: "rgba(96, 165, 250, 0.6)",
    corners: "",
  },
  {
    id: "ring-prestige-sovereign",
    name: "Sovereign Orbit",
    kind: "ring",
    prestige: "sovereign",
    rarity: "legendary",
    desc: "A layered gold-and-titanium orbit — chunky crowned bezel, laurel plates and warm royal gleam.",
    ring: "conic-gradient(from 0deg, #fde68a 0deg 14deg, #b8860b 14deg 30deg, #3d3d44 30deg 52deg, #d4af37 52deg 70deg, #f6e2a0 70deg 84deg, #4a3a10 84deg 104deg, #d4af37 104deg 128deg, #6b5313 128deg 142deg, #fde68a 142deg 160deg, #8a6a1f 160deg 184deg, #2b2b30 184deg 206deg, #fff7cf 206deg 220deg, #d4af37 220deg 246deg, #4a3a10 246deg 262deg, #f6e2a0 262deg 284deg, #b8860b 284deg 304deg, #3d3d44 304deg 326deg, #fde68a 326deg 344deg, #d4af37 344deg 360deg)",
    innerRing: "conic-gradient(from 45deg, #f6e2a0 0%, #4a4a52 25%, #d4af37 50%, #1f1f24 75%, #f6e2a0 100%)",
    edge: "#160f02",
    glow: "rgba(250, 204, 21, 0.42)",
    labelText: "#ffd66b",
    labelBorder: "rgba(255, 214, 107, 0.65)",
    corners: "",
  },
  {
    id: "ring-prestige-mythic",
    name: "Mythic Halo",
    kind: "ring",
    prestige: "mythic",
    rarity: "exclusive",
    desc: "An obsidian halo cut with luminous crystal facets, wrapped in chrome and live electric energy — the ultimate prestige ring.",
    ring: "repeating-conic-gradient(from 0deg, rgba(103, 232, 249, 0.16) 0deg 3deg, rgba(11, 11, 13, 0.5) 3deg 6deg), conic-gradient(from 0deg, #0b0b0d 0deg 24deg, #22d3ee 24deg 36deg, #0b0b0d 36deg 60deg, #a5f3fc 60deg 70deg, #1c1917 70deg 96deg, #67e8f9 96deg 108deg, #0b0b0d 108deg 132deg, #38bdf8 132deg 144deg, #18181b 144deg 170deg, #e0f2fe 170deg 180deg, #0b0b0d 180deg 206deg, #0ea5e9 206deg 218deg, #1c1917 218deg 244deg, #a5f3fc 244deg 254deg, #0b0b0d 254deg 278deg, #22d3ee 278deg 290deg, #18181b 290deg 316deg, #67e8f9 316deg 328deg, #0b0b0d 328deg 352deg, #38bdf8 352deg 360deg)",
    innerRing: "conic-gradient(from 60deg, #164e63 0%, #0b0b0d 22%, #67e8f9 40%, #0b0b0d 58%, #0ea5e9 76%, #164e63 100%)",
    innerRing2: "conic-gradient(from 30deg, #a5f3fc 0%, #1e3a8a 25%, #67e8f9 50%, #083344 75%, #a5f3fc 100%)",
    edge: "#67e8f9",
    glow: "rgba(34, 211, 238, 0.55)",
    labelText: "#a5f3fc",
    labelBorder: "rgba(34, 211, 238, 0.7)",
    corners: "",
    shimmer: true,
  },
];

/** Catalog order is also the gallery order. */
export const FRAMES: FrameDef[] = FRAMES_LIST;

/** P181 — the classic band frames only (kind defaults to "frame"). */
export const FRAMES_ONLY: FrameDef[] = FRAMES_LIST.filter((f) => (f.kind ?? "frame") === "frame");

/** P181 — the RINGS family (circular avatar rings). */
export const RINGS: FrameDef[] = FRAMES_LIST.filter((f) => f.kind === "ring");

export const FRAME_IDS: string[] = FRAMES_LIST.map((f) => f.id);

export function getFrame(id: string | null | undefined): FrameDef | null {
  if (!id) return null;
  return FRAMES_LIST.find((f) => f.id === id) ?? null;
}
