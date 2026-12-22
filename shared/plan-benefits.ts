/**
 * P183 (owner) — PROP TRADING + VIP SUBSCRIPTION plan system.
 *
 * The single source of truth for the three VIP tiers (Pro / Pro+ / Premium),
 * their benefits (XP multiplier, initial XP, case quantities, username cap),
 * the official Whop checkout links, and the Premium recurring 500 XP/month
 * reward math. Shared by the client (pricing page) and the server (webhook,
 * verify, XP engine, username cap) so a benefit can never drift between the
 * two sides.
 *
 * Legacy mapping: the ORIGINAL $4.99 monthly / $49.99 yearly product was
 * created under the name "Premium" but is (per owner brief) the PRO plan —
 * its display name is renamed to Pro and every legacy profile.premiumPlan
 * value ("monthly" / "yearly" / "lifetime" / admin free-form grants) maps to
 * the Pro tier. The REAL $9.99/$99.99 Premium product is untouched.
 */

export type VipTier = "pro" | "pro_plus" | "premium";
export type BillingInterval = "monthly" | "yearly";

export const TIER_ORDER: readonly VipTier[] = ["pro", "pro_plus", "premium"] as const;

export const TIER_LABEL: Record<VipTier, string> = {
  pro: "Pro",
  pro_plus: "Pro+",
  premium: "Premium",
};

/** overall XP multiplier per tier (owner brief §2) */
export const TIER_XP_MULTIPLIER: Record<VipTier, number> = {
  pro: 1.2,
  pro_plus: 1.5,
  premium: 2,
};

/** one-time XP credited on a successful purchase of the tier (owner brief §2) */
export const TIER_INITIAL_XP: Record<VipTier, number> = {
  pro: 500,
  pro_plus: 1000,
  premium: 2000,
};

/** cases granted on purchase: 3 case types × this count (owner brief §2) */
export const TIER_CASES_PER_TYPE: Record<VipTier, number> = {
  pro: 1,
  pro_plus: 3,
  premium: 5,
};

/** maximum usernames held simultaneously (owner brief §2) */
export const TIER_USERNAME_CAP: Record<VipTier, number> = {
  pro: 2,
  pro_plus: 3,
  premium: 5,
};

/** recurring monthly reward — Premium ONLY, never Pro / Pro+ (owner brief §2) */
export const PREMIUM_RECURRING_XP = 500;

export const PLAN_PRICES: Record<BillingInterval, Record<VipTier, number>> = {
  monthly: { pro: 4.99, pro_plus: 6.99, premium: 9.99 },
  yearly: { pro: 49.99, pro_plus: 69.99, premium: 99.99 },
};

/**
 * OFFICIAL Whop checkout links (owner brief §3/§6 — exact URLs, never
 * fabricated). The Pro links are the EXISTING $4.99/$49.99 products
 * (display name renamed from "Premium" to Pro, same checkout config).
 */
export const WHOP_CHECKOUT_LINKS: Record<VipTier, Record<BillingInterval, string>> = {
  pro: {
    monthly: "https://whop.com/checkout/plan_52Mtr4TTs0xit",
    yearly: "https://whop.com/checkout/plan_NRZsRwd0VgKR4",
  },
  // P184 (owner) — the Pro+ and Premium checkout products were recreated on
  // Whop; these are the EXACT new official checkout URLs (the Pro links above
  // stay untouched).
  pro_plus: {
    monthly: "https://whop.com/checkout/plan_VSP4vlb146kGS",
    yearly: "https://whop.com/checkout/plan_DoyBtrraJuSik",
  },
  premium: {
    monthly: "https://whop.com/checkout/plan_af1bdR4PLt03r",
    yearly: "https://whop.com/checkout/plan_PyI0jt8vusseb",
  },
};

/** known Whop plan ids → tier (the two legacy products + legacy lifetime) */
export const WHOP_PLAN_TIER_BY_ID: Record<string, VipTier> = {
  plan_52Mtr4TTs0xit: "pro", // legacy "$4.99 Premium" → renamed Pro (monthly)
  plan_NRZsRwd0VgKR4: "pro", // legacy "$49.99 Premium" → renamed Pro (yearly)
  plan_OloGrVT1gLT5y: "pro", // legacy lifetime — honored, never sold
  plan_VSP4vlb146kGS: "pro_plus", // P184 — Monthly Pro+ $6.99
  plan_DoyBtrraJuSik: "pro_plus", // P184 — Yearly Pro+ $69.99
  plan_af1bdR4PLt03r: "premium", // P184 — Monthly Premium $9.99
  plan_PyI0jt8vusseb: "premium", // P184 — Yearly Premium $99.99
};

/** known Whop plan ids → billing interval (legacy lifetime has none) */
export const WHOP_PLAN_INTERVAL_BY_ID: Record<string, BillingInterval> = {
  plan_52Mtr4TTs0xit: "monthly",
  plan_NRZsRwd0VgKR4: "yearly",
  plan_VSP4vlb146kGS: "monthly", // P184
  plan_DoyBtrraJuSik: "yearly", // P184
  plan_af1bdR4PLt03r: "monthly", // P184
  plan_PyI0jt8vusseb: "yearly", // P184
};

/**
 * profile.premiumPlan → tier. Legacy values ("monthly" / "yearly" /
 * "lifetime", admin free-form grants) and "pro" all map to Pro; only the
 * explicit new tiers map higher. Never throws — unknown values degrade to Pro.
 */
export function tierForPlanValue(plan: string | null | undefined): VipTier {
  if (plan === "pro_plus") return "pro_plus";
  if (plan === "premium") return "premium";
  return "pro";
}

export function tierMultiplierFor(plan: string | null | undefined): number {
  return TIER_XP_MULTIPLIER[tierForPlanValue(plan)];
}

/** username cap for a profile (standard accounts hold 1 — existing rule) */
export function usernameCapFor(plan: string | null | undefined, isVip: boolean): number {
  return isVip ? TIER_USERNAME_CAP[tierForPlanValue(plan)] : 1;
}

/**
 * Premium recurring 500 XP period math (PURE — unit-tested).
 * A yearly Premium subscriber earns one 500 XP grant per full month of
 * active entitlement; the first grant lands one month after the purchase
 * date, then monthly while the subscription stays entitled. Returns the
 * list of due PERIOD INDEXES (1 = first month after start) whose monthly
 * anchor has passed by `endMs`. `endMs` is `now` for an active subscription
 * or the cancellation/expiry moment for a revoked one — so a canceled sub
 * stops accruing at cancellation.
 *
 * Idempotency lives in the XP engine: the grant key is
 * `economy/{uid}/xpGrants/premium_recurring/{membershipId}:p{i}` — each
 * period index can only ever pay once per subscription id.
 */
export function computePremiumPeriods(startMs: number, endMs: number, maxPeriods = 36): number[] {
  const s = Number(startMs);
  const e = Number(endMs);
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) return [];
  const start = new Date(s);
  const out: number[] = [];
  for (let i = 1; i <= maxPeriods; i++) {
    // calendar-month anchor, clamped to the last valid day (Jan 31 + 1mo → Feb 28)
    const anchor = new Date(start);
    const day = start.getUTCDate();
    anchor.setUTCDate(1);
    anchor.setUTCMonth(anchor.getUTCMonth() + i);
    const daysInMonth = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + 1, 0)).getUTCDate();
    anchor.setUTCDate(Math.min(day, daysInMonth));
    // keep the original time-of-day
    anchor.setUTCHours(start.getUTCHours(), start.getUTCMinutes(), start.getUTCSeconds(), 0);
    if (anchor.getTime() > e) break;
    out.push(i);
  }
  return out;
}

/** PURE — Whop plan titles name the tier ("Pro+", "Premium", ...). */
export function tierFromPlanTitle(title: string | null | undefined): VipTier | null {
  const t = String(title || "").toLowerCase();
  if (!t) return null;
  if (/pro\s*\+|pro\s*plus/.test(t)) return "pro_plus";
  if (/premium/.test(t)) return "premium";
  if (/\bpro\b/.test(t)) return "pro";
  return null;
}

/** PURE — the billing interval from a plan title. */
export function intervalFromTitle(title: string | null | undefined): "monthly" | "yearly" | null {
  const t = String(title || "").toLowerCase();
  if (/year|annual|\/\s*yr/.test(t)) return "yearly";
  if (/month|\/\s*mo/.test(t)) return "monthly";
  return null;
}
