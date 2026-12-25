/**
 * P174 — client-side DISPLAY mirror of the server's VIP predicate
 * (api/_src/lib/vip.ts). The server NEVER trusts this — it re-verifies VIP
 * server-side (expiry-aware) inside grantXpOnce and the daily-claim
 * transaction; this helper only decides whether the UI may PREVIEW the 1.5×
 * XP boost and show the "1.5x XP BOOST" badge. Same expiry-aware semantics:
 * a stale isPremium with an expired premiumUntil must not advertise a boost
 * the server will not grant.
 */
export interface VipProfileLike {
  ceo?: boolean;
  isPremium?: boolean;
  premiumUntil?: number | null;
}

export function isVipProfileActive(p: VipProfileLike | null | undefined): boolean {
  if (!p) return false;
  if (p.ceo === true) return true;
  if (p.isPremium !== true) return false;
  const until = typeof p.premiumUntil === "number" ? p.premiumUntil : 0;
  return until === 0 || until > Date.now();
}
