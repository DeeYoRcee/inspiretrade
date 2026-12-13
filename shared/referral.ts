/**
 * PHASE 101.1 — referral attribution window (SHARED: client capture, server
 * apply and the unit tests all import the SAME rules — no more duplicated
 * constants drifting apart).
 *
 * The agreed behavior (owner brief):
 *  • A visitor opens ?ref=CODE → the code is stored with its CAPTURE TIME.
 *  • The stored code cannot be overwritten by a later referral link
 *    (first valid code wins) and lives for ATTRIBUTION_WINDOW_MS (30 days).
 *  • The visitor can REGISTER at any point inside those 30 days — the claim
 *    is validated against the ACCOUNT CREATION TIME, not against "now":
 *    registration on day 29 claims successfully, and a transient failure at
 *    registration may retry on later sign-ins without losing the referral.
 *  • An account that ALREADY EXISTED before the click can never claim
 *    (no retroactive attribution — the account must be born after the click).
 *  • Expired claims are refused server-side (REFERRAL_EXPIRED).
 *  • The atomic once-per-account claim on referrals/{uid}.referredBy stays
 *    the single source of truth for who referred whom; self-referrals stay
 *    blocked at claim time.
 */

/** The 30-day attribution window (click → registration). */
export const ATTRIBUTION_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

/** Tolerance for clock skew between the visitor's device and the server. */
export const CLICK_CLOCK_SKEW_MS = 5 * 60 * 1000;

export type ClaimVerdict =
  | { ok: true }
  | { ok: false; reason: "expired"; detail: string }
  | { ok: false; reason: "retroactive"; detail: string };

/**
 * Pure decision for a referral claim.
 *  - clickedAt = the stored capture time of ?ref=CODE (0/undefined = legacy
 *    row without a timestamp — allowed, the once-per-account claim still
 *    guards everything).
 *  - accountCreatedAt = the account's server-side creation time.
 *
 * Rules (in order):
 *  1. no clickedAt → allow (legacy).
 *  2. account created BEFORE the click (minus skew tolerance) → refuse:
 *     the account predates the referral link visit — retroactive attribution.
 *  3. registration (account creation) later than click + 30 days → refuse:
 *     the window expired BEFORE registration happened.
 *  4. otherwise → allow. A claim made long AFTER registration is still valid
 *     as long as the registration itself happened inside the window — this is
 *     exactly the transient-failure retry case the 24h client guard used to
 *     lose.
 */
export function referralClaimVerdict(args: {
  clickedAt?: number | null;
  accountCreatedAt: number;
  now?: number;
}): ClaimVerdict {
  const { clickedAt, accountCreatedAt } = args;
  const now = Number(args.now ?? Date.now());
  const click = Number(clickedAt) || 0;
  if (!(click > 0)) return { ok: true }; // legacy row — no window data
  if (accountCreatedAt + CLICK_CLOCK_SKEW_MS < click) {
    return {
      ok: false,
      reason: "retroactive",
      detail: `account created ${Math.round((click - accountCreatedAt) / 60000)}min before the referral click`,
    };
  }
  if (accountCreatedAt >= click + ATTRIBUTION_WINDOW_MS) {
    return {
      ok: false,
      reason: "expired",
      detail: `registered ${Math.round((accountCreatedAt - click) / 86400000)}d after the click (window: 30d)`,
    };
  }
  return { ok: true };
}

/** Client-side mirror: should the applier even attempt the call? */
export function shouldAttemptReferralApply(args: {
  clickedAt?: number | null;
  accountCreatedAt: number;
  now?: number;
}): boolean {
  const storedAge = args.clickedAt && args.clickedAt > 0 ? now2(args.now) - args.clickedAt : 0;
  // the stored click itself must still be inside the window (client TTL)
  if (storedAge > ATTRIBUTION_WINDOW_MS) return false;
  return referralClaimVerdict(args).ok;
}

function now2(now?: number): number {
  return Number(now ?? Date.now());
}
