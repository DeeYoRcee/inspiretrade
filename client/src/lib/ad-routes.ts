/**
 * PHASE 107 — Yandex Autoplacement route gate (PURE, unit-tested).
 *
 * Ads are allowed ONLY on public content surfaces: the SEO/marketing landing
 * pages and the anonymous homepage. Every authed app surface is excluded —
 * terminal, prop-firm, wallet/deposits/withdrawals, profile, admin, checkout
 * (premium flow), rewards/inventory (game surfaces). The `/:handle` public
 * profile and `/certificate/payout/:pid` are deliberately NOT approved: the
 * handle route is a catch-all (can render NotFound) and payout certificates
 * are user-generated financial documents, not marketing content.
 */

export const PUBLIC_AD_PATHS: readonly string[] = [
  // P74/P104 public landing pages (App.tsx public tree)
  "/free-trading-terminal",
  "/free-trading-journal",
  "/free-prop-account",
  "/how-to-get-a-free-prop-account",
  "/trading-rewards",
  "/free-funded-account",
  "/funded-trading-account",
  "/free-forex-trading-terminal",
  "/xauusd-trading-chart",
  "/forex-trading-journal",
  "/free-trading-journal-stats",
  "/prop-firm-challenges",
  "/two-step-prop-challenge",
  "/instant-funding",
  "/online-trading-terminal",
  "/economic-calendar-for-traders",
  "/trading-market-news",
  "/trading-performance-tracker",
  "/partner-program",
];

/** Explicit app surfaces — asserted by tests so they can never drift in.
 *  ("/" is NOT here: it is conditionally allowed for anonymous visitors,
 *  see adsAllowedFor — the AUTHED "/" is the private Dashboard.) */
export const FORBIDDEN_AD_PATHS: readonly string[] = [
  "/terminal", "/prop-firm", "/wallet", "/profile", "/admin", "/market",
  "/leaderboard", "/rewards", "/levels", "/inventory", "/partner",
  "/certificate", "/titles", "/frames", "/premium",
];

/** Trailing-slash-normalize (wouter locations are usually clean, be safe). */
function norm(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
}

/**
 * The anonymous homepage ("/" → AuthPage for logged-out visitors) is approved;
 * the AUTHED "/" is the Dashboard — a private app surface, never ads.
 */
export function adsAllowedFor(pathname: string, authed: boolean): boolean {
  const p = norm(pathname);
  if (p === "/") return !authed;
  return PUBLIC_AD_PATHS.includes(p);
}
