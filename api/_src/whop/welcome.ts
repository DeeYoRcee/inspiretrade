/**
 * P64R user request — the VIP welcome bundle: the three case types
 * (Inspire · Gold · Trading) are granted ONCE, on the first premium grant,
 * so a new VIP member immediately has all three cases to open on the
 * Rewards page.
 *
 * Idempotent: a transaction claims the `profile/vipWelcomeBundle` flag
 * before any economy write, so the webhook and the verify-sync (which can
 * race) can never double-grant. Revoking premium does NOT take the bundle
 * back — it was granted on the first purchase.
 */
import { rtdb, logLedger } from "../lib/firebase.ts";
import { TIER_CASES_PER_TYPE, type VipTier } from "../../../shared/plan-benefits.ts";

/**
 * P183 (owner) — the welcome bundle is TIER-based: the 3 case types
 * (Inspire · Gold · Trading) × the tier's per-type count (Pro 1, Pro+ 3,
 * Premium 5). Idempotency: per-tier markers in
 * `profile/vipWelcomeBundle.tiers` — the legacy boolean `granted` flag
 * (3 cases, the Pro count) keeps old users safe, and a later UPGRADE to a
 * higher tier credits that tier's bundle exactly once. Revoking premium
 * never takes a granted bundle back.
 */
export async function grantVipWelcomeBundle(uid: string, membershipId: string, tier: VipTier = "pro"): Promise<boolean> {
  const db = rtdb();
  const now = Date.now();
  const token = `${uid}-${now}-${Math.floor(Math.random() * 1e9)}`;
  const claimTx = await db
    .ref(`users/${uid}/profile/vipWelcomeBundle`)
    .transaction((current: any) => {
      // legacy shape: { granted: true } = the old 3-case bundle (== Pro count)
      const tiers = current?.tiers || {};
      if (current?.granted === true && tier === "pro") return; // legacy Pro bundle already granted
      if (tiers?.[tier] === true) return; // this tier's bundle already granted — abort
      return {
        granted: true,
        tiers: { ...tiers, [tier]: true },
        at: now,
        membershipId,
        tier,
        token,
      };
    });
  const claimed = claimTx?.committed && claimTx?.snapshot?.val?.()?.token === token;
  if (!claimed) return false;
  const perType = TIER_CASES_PER_TYPE[tier];
  await db
    .ref(`economy/${uid}`)
    .transaction((eco: any) => ({
      ...eco,
      cases: (eco?.cases || 0) + perType,
      goldCases: (eco?.goldCases || 0) + perType,
      tradingCases: (eco?.tradingCases || 0) + perType,
      updatedAt: now,
    }));
  await logLedger({ type: "vip_welcome_bundle", uid, membershipId, tier, cases: perType * 3, at: now });
  return true;
}
