/**
 * P175 — custom partner promo codes (PURE module — no firebase imports, used
 * by BOTH the server endpoints and the client form for identical rules).
 *
 * A promo code is a partner-chosen alias that lives in the SAME refCodes/{CODE}
 * index as the auto-generated referral codes, so registration attribution and
 * the 7% commission chain ride the EXISTING pipeline (referralApplyCore →
 * referrals/{uid}.referredBy → creditPartnerCommission). Nothing about the
 * code format invents a second attribution system.
 *
 * Rules:
 *  • 4–10 characters, A–Z / 0–9 only (uppercase-normalized → case-insensitive;
 *    the same unambiguous presentation alphabet as every other code on the
 *    site — refCodes keys are always stored uppercase);
 *  • uniqueness is enforced ATOMICALLY on the shared refCodes index (a code
 *    belonging to another account can never be claimed);
 *  • reserved words (brand/infrastructure) and a small offensive-word list are
 *    rejected. The owner's example codes (INSPIRE / TRADER / GOLD / DEYO /
 *    SIGNAL) stay claimable by the first partner who takes them.
 */

export const PROMO_CODE_RE = /^[A-Z0-9]{4,10}$/;

export type PromoCodeError = "BAD_FORMAT" | "RESERVED" | "OFFENSIVE";

/** Brand/infrastructure words no partner may own (exact + substring guards). */
const RESERVED_EXACT = new Set([
  "ADMIN", "ADMINISTRATOR", "ADMINPANEL", "INSPIRETRADE", "INSPIRETRADE1",
  "SUPPORT", "HELPDESK", "OFFICIAL", "STAFF", "OWNER", "SYSTEM", "API",
  "ROOT", "MODERATOR", "MODERATORS", "TEAM", "SECURITY", "HELP", "MOD",
  "WALLET", "DEPOSIT", "WITHDRAW", "PREMIUM", "LOGIN", "SIGNIN", "SIGNUP",
  "REGISTER", "REGISTRATION", "ACCOUNT", "TERMINAL", "DASHBOARD", "PARTNERS",
  "PARTNERPROGRAM", "REWARDS", "MARKET", "NEWS", "REFERRAL",
]);

const RESERVED_SUBSTRING = ["INSPIRETRADE", "ADMIN", "ADMINISTRAT", "MODERATOR", "OFFICIAL"];

/** Small offensive list (substring match on the normalized code). */
const OFFENSIVE_SUBSTRING = [
  "FUCK", "SHIT", "CUNT", "NIGGER", "NIGGA", "ASSHOLE", "BITCH", "DICK",
  "PUSSY", "PORN", "NAZI", "RAPE", "WHORE", "SLUT",
];

/** Trim + uppercase + strip anything outside A–Z0-9 (case-insensitive input). */
export function normalizePromoCode(v: unknown): string {
  return String(v ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/**
 * Pure validation. Returns the normalized code on success — callers use it
 * verbatim for the refCodes write (uppercase key ⇒ case-insensitive lookups).
 */
export function validatePromoCode(raw: unknown): { ok: true; code: string } | { ok: false; error: PromoCodeError } {
  const code = normalizePromoCode(raw);
  if (!PROMO_CODE_RE.test(code)) return { ok: false, error: "BAD_FORMAT" };
  if (RESERVED_EXACT.has(code)) return { ok: false, error: "RESERVED" };
  if (RESERVED_SUBSTRING.some((w) => code.includes(w))) return { ok: false, error: "RESERVED" };
  if (OFFENSIVE_SUBSTRING.some((w) => code.includes(w))) return { ok: false, error: "OFFENSIVE" };
  return { ok: true, code };
}
