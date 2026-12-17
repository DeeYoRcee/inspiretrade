/**
 * P64R4 — single VIP predicate for server gates. Owner grants now expire:
 * a profile with premiumUntil in the past is NOT VIP even if isPremium is
 * still true (the verify endpoint clears it reactively, but gates must not
 * trust a stale flag between visits). Whop/lifetime/admin rows without
 * premiumUntil stay unlimited.
 */
export function isVipActive(p: Record<string, unknown> | null | undefined): boolean {
  if (!p) return false;
  if (p.ceo === true) return true;
  if (p.isPremium !== true) return false;
  const until = typeof p.premiumUntil === "number" ? p.premiumUntil : 0;
  return until === 0 || until > Date.now();
}

/**
 * P80 §2 — one server-side entitlement read for EVERY VIP-gated surface
 * (rewards track, market fee discount, media uploads — and any future
 * Futures workspace, which must call THIS instead of re-deriving its own
 * VIP check). Admins get the same privileges without a subscription.
 */
export async function vipEntitlement(uid: string): Promise<boolean> {
  const { rtdb } = await import("./firebase");
  // the SAME refs the existing gates use: users/{uid}/profile + admins/{uid}
  const [profileSnap, adminSnap] = await Promise.all([
    rtdb().ref(`users/${uid}/profile`).get().catch(() => null),
    rtdb().ref(`admins/${uid}`).get().catch(() => null),
  ]);
  const profile = (profileSnap?.val?.() ?? null) as Record<string, unknown> | null;
  const isAdmin = (adminSnap?.val?.() ?? null) === true;
  return isAdmin || isVipActive(profile);
}

/**
 * P183 (owner) — TIER-aware entitlement read (the upgrade of vipEntitlement):
 * resolves the effective VIP tier from the SAME refs — ceo → Premium tier,
 * admins → Pro+ (the legacy admin 1.5×), premium profile → the tier stored in
 * premiumPlan (legacy "monthly"/"yearly"/"lifetime" values map to Pro per
 * owner brief — the original product WAS Pro under the wrong display name).
 * Returns the multiplier the XP engine applies centrally.
 */
export async function vipTierEntitlement(uid: string): Promise<{ isVip: boolean; tier: "pro" | "pro_plus" | "premium" | null; mult: number }> {
  const { rtdb } = await import("./firebase");
  const { tierForPlanValue, TIER_XP_MULTIPLIER } = await import("../../../shared/plan-benefits");
  const [profileSnap, adminSnap] = await Promise.all([
    rtdb().ref(`users/${uid}/profile`).get().catch(() => null),
    rtdb().ref(`admins/${uid}`).get().catch(() => null),
  ]);
  const profile = (profileSnap?.val?.() ?? null) as Record<string, unknown> | null;
  const isAdmin = (adminSnap?.val?.() ?? null) === true;
  const isVip = isAdmin || isVipActive(profile);
  if (!isVip) return { isVip: false, tier: null, mult: 1 };
  // ceo rides the highest tier; admins keep the legacy Pro+ level boost
  const tier = profile?.ceo === true ? "premium" as const : isAdmin ? "pro_plus" as const : tierForPlanValue(typeof profile?.premiumPlan === "string" ? profile.premiumPlan : null);
  return { isVip: true, tier, mult: TIER_XP_MULTIPLIER[tier] };
}