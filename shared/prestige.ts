/**
 * P184 (owner) — PROP LIFETIME PROFIT PRESTIGE COLLECTION.
 *
 * Three lifetime milestones reward cumulative realized PROFIT from genuine
 * InspireTrade Prop (CHALLENGE) accounts. Each tier unlocks three cosmetics
 * at once: a TITLE, a FRAME and a RING — integrated into the existing
 * Titles / Frames / Rings systems.
 *
 * SECRECY RULE (owner, hard): the qualification thresholds are INTERNAL.
 * They are consumed ONLY by server code (api/_src) and NEVER rendered,
 * returned in API payloads, or placed anywhere user-visible — a tier is
 * recognized purely through its unique visual identity. The client bundle
 * must not even carry the numbers (enforced by tests scanning the client).
 *
 * Qualification (server-side only, see api/_src/lib/prestige.ts):
 *   · ONLY closed trades with positive realized pnl on CHALLENGE accounts
 *     (the immutable Firestore trade docs — one doc per close event, so
 *     partial closes aggregate exactly once);
 *   · losses never subtract, unrealized profit never counts;
 *   · demo / trade-replay / practice trades never reach the counter;
 *   · the counter increments atomically in the SAME transaction that writes
 *     the trade doc (store.ts recordClose → prestigeProfit/{uid});
 *   · unlocks are exactly-once via the economy/{uid}/xpGrants/prestige/{tier}
 *     marker (RTDB transaction — a concurrent double grant is impossible).
 */

export type PrestigeTierId = "elite" | "sovereign" | "mythic";

export interface PrestigeTierDef {
  id: PrestigeTierId;
  order: 1 | 2 | 3;
  /** cosmetics owned by the tier — existing systems' ids */
  titleId: string;
  frameId: string;
  ringId: string;
  titleName: string;
  frameName: string;
  ringName: string;
  /** short prestige line (no amounts, ever) */
  tagline: string;
}

export const PRESTIGE_TIERS: readonly PrestigeTierDef[] = [
  {
    id: "elite",
    order: 1,
    titleId: "prestige-elite",
    frameId: "frame-prestige-elite",
    ringId: "ring-prestige-elite",
    titleName: "Elite",
    frameName: "Elite Aegis",
    ringName: "Elite Halo",
    tagline: "Polished platinum, refined silver and a quiet blue energy — earned precision.",
  },
  {
    id: "sovereign",
    order: 2,
    titleId: "prestige-sovereign",
    frameId: "frame-prestige-sovereign",
    ringId: "ring-prestige-sovereign",
    titleName: "Sovereign",
    frameName: "Sovereign Sanctum",
    ringName: "Sovereign Orbit",
    tagline: "Rich gold over dark titanium, layered regal geometry with a commanding presence.",
  },
  {
    id: "mythic",
    order: 3,
    titleId: "prestige-mythic",
    frameId: "frame-prestige-mythic",
    ringId: "ring-prestige-mythic",
    titleName: "Mythic",
    frameName: "Mythic Obelisk",
    ringName: "Mythic Halo",
    tagline: "Obsidian, luminous crystal and controlled electric energy — the rarest tier.",
  },
] as const;

export const prestigeTierById = (id: string): PrestigeTierDef | undefined =>
  PRESTIGE_TIERS.find((t) => t.id === id);
export const prestigeTierByTitle = (titleId: string): PrestigeTierDef | undefined =>
  PRESTIGE_TIERS.find((t) => t.titleId === titleId);
export const prestigeTierByFrame = (frameId: string): PrestigeTierDef | undefined =>
  PRESTIGE_TIERS.find((t) => t.frameId === frameId || t.ringId === frameId);

/* The qualification thresholds are SERVER-ONLY — they live in
 * api/_src/lib/prestige.ts and are NEVER imported by client code (the
 * client bundle must not even carry the numbers; tests enforce it). The
 * client only consumes tier ids/names + the unlocked flags from
 * /api/rewards/claim { action: "prestige-sync" }. */
