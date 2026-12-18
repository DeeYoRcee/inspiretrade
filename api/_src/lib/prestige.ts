/**
 * P184 (owner) — PRESTIGE QUALIFICATION + GRANT (server-only module).
 *
 * The counter lives in Firestore `prestigeProfit/{uid}` and increments
 * ATOMICALLY inside the SAME transaction that writes each immutable trade
 * doc (store.ts recordClose): positive realized pnl, CHALLENGE accounts
 * only — one increment per close event, so partial closes aggregate exactly
 * once and losses / swaps / unrealized / demo never touch it.
 *
 * The grant path is exactly-once: the marker `economy/{uid}/xpGrants/
 * prestige/<tier>` is written through an RTDB transaction that ABORTS when
 * the marker already exists, so even concurrent syncs can never duplicate
 * a grant. When a tier unlocks, ALL THREE of its cosmetics are owned at
 * once (title + frame + ring) — no client-side self-awarding exists.
 *
 * THRESHOLDS never leave the server (shared/prestige.ts secrecy rule): the
 * status payload carries tier ids/names and unlocked flags only.
 */
import { firestore, rtdb, logLedger } from "./firebase.ts";
import { PRESTIGE_TIERS, type PrestigeTierId } from "../../../shared/prestige.ts";

/** SERVER-ONLY thresholds (USD lifetime realized prop profit). This module is
 *  imported ONLY by server code — never ship it to the client. */
export const PRESTIGE_THRESHOLDS: Record<PrestigeTierId, number> = {
  elite: 10_000,
  sovereign: 100_000,
  mythic: 1_000_000,
};

/** every tier at or below the highest qualified total */
export function prestigeTiersForProfit(totalProfit: number): PrestigeTierId[] {
  return PRESTIGE_TIERS.filter((t) => totalProfit >= PRESTIGE_THRESHOLDS[t.id]).map((t) => t.id);
}

export interface PrestigeTierStatus {
  id: PrestigeTierId;
  order: 1 | 2 | 3;
  titleId: string;
  frameId: string;
  ringId: string;
  titleName: string;
  frameName: string;
  ringName: string;
  tagline: string;
  unlocked: boolean;
  /** epoch ms of the grant marker (null = locked) — drives the reveal-once logic */
  at: number | null;
}

/** the cumulative qualifying profit counter (Firestore, atomic increments) */
async function qualifiedProfit(uid: string): Promise<number> {
  const snap = await firestore().collection("prestigeProfit").doc(uid).get();
  return Number(snap.data()?.total) || 0;
}

/**
 * Check the counter against the tiers and grant every due tier EXACTLY ONCE.
 * Safe to call after every qualifying close and on every app open — the
 * marker transactions make repeated calls no-ops.
 */
export async function syncPrestigeUnlocks(uid: string): Promise<PrestigeTierStatus[]> {
  const [total, ecoSnap] = await Promise.all([
    qualifiedProfit(uid),
    rtdb().ref(`economy/${uid}/xpGrants/prestige`).get(),
  ]);
  const markers = (ecoSnap.val() || {}) as Record<string, number>;
  const qualified = new Set(prestigeTiersForProfit(total));

  for (const tier of PRESTIGE_TIERS) {
    if (!qualified.has(tier.id) || markers[tier.id]) continue;
    // exactly-once marker — the transaction aborts (undefined) when the
    // marker already exists, so concurrent syncs cannot double-grant
    const at = Date.now();
    const result = await rtdb()
      .ref(`economy/${uid}/xpGrants/prestige/${tier.id}`)
      .transaction((cur: number | null) => (cur ? undefined : at));
    if (result?.committed) {
      await logLedger({
        type: "prestige_unlock",
        uid,
        tier: tier.id,
        titleId: tier.titleId,
        frameId: tier.frameId,
        ringId: tier.ringId,
        at,
      });
    }
  }

  return prestigeStatus(uid);
}

/** the tiers with their CURRENT unlocked flags (never any threshold value) */
export async function prestigeStatus(uid: string): Promise<PrestigeTierStatus[]> {
  const [total, ecoSnap] = await Promise.all([
    qualifiedProfit(uid),
    rtdb().ref(`economy/${uid}/xpGrants/prestige`).get(),
  ]);
  const markers = (ecoSnap.val() || {}) as Record<string, number>;
  const qualified = new Set(prestigeTiersForProfit(total));
  return PRESTIGE_TIERS.map((t) => ({
    id: t.id,
    order: t.order,
    titleId: t.titleId,
    frameId: t.frameId,
    ringId: t.ringId,
    titleName: t.titleName,
    frameName: t.frameName,
    ringName: t.ringName,
    tagline: t.tagline,
    unlocked: qualified.has(t.id) || !!markers[t.id],
    at: markers[t.id] ? Number(markers[t.id]) || null : null,
  }));
}

/** has the tier's grant marker been written? (equip gates use this) */
export async function prestigeUnlocked(uid: string, tier: PrestigeTierId): Promise<boolean> {
  const snap = await rtdb().ref(`economy/${uid}/xpGrants/prestige/${tier}`).get();
  return snap.exists() && !!snap.val();
}
