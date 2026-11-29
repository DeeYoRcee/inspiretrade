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
