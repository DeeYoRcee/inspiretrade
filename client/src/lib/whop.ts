/**
 * P45 — Whop client constants + helpers. The checkout URLs are the OFFICIAL
 * public links (spec §1 — never change them); prices match. The client never
 * confirms payments itself — it only opens Whop and tracks a PENDING state;
 * activation comes exclusively from the verified webhook / server verify.
 */

export const WHOP_CHECKOUT_URLS = {
  monthly: "https://whop.com/checkout/plan_52Mtr4TTs0xit",
  yearly: "https://whop.com/checkout/plan_NRZsRwd0VgKR4",
} as const;

export const WHOP_PLAN_IDS = {
  monthly: "plan_52Mtr4TTs0xit",
  yearly: "plan_NRZsRwd0VgKR4",
} as const;

export const WHOP_PRICES = { monthly: 4.99, yearly: 49.99 } as const;

/** 12 × $4.99 = $59.88 → yearly saves $9.89 (≈16.5%, shown as 17%) */
export const YEARLY_SAVINGS = { amount: 9.89, percent: 17 } as const;

export type WhopPlanKey = "monthly" | "yearly" | "lifetime";

/* ==========================================================================
 * P183 (owner) — the THREE-TIER membership catalog (Pro / Pro+ / Premium ×
 * Monthly / Yearly). Single source = shared/plan-benefits.ts (prices, links,
 * benefits) — the server webhook resolves the SAME constants, so the pricing
 * page can never drift from what a verified payment actually grants.
 * ========================================================================== */
import { TIER_ORDER, TIER_LABEL, TIER_XP_MULTIPLIER, TIER_INITIAL_XP, TIER_CASES_PER_TYPE, TIER_USERNAME_CAP, PLAN_PRICES, WHOP_CHECKOUT_LINKS, tierForPlanValue, type VipTier, type BillingInterval } from "@shared/plan-benefits";
export { TIER_LABEL, TIER_XP_MULTIPLIER, TIER_INITIAL_XP, TIER_CASES_PER_TYPE, TIER_USERNAME_CAP, PLAN_PRICES, WHOP_CHECKOUT_LINKS, tierForPlanValue };
export type { VipTier, BillingInterval };

export interface PlanCatalogEntry {
  tier: VipTier;
  label: string;
  interval: BillingInterval;
  price: number;
  priceLabel: string;
  periodLabel: string;
  multiplier: number;
  initialXp: number;
  casesPerType: number;
  usernameCap: number;
  recurringXp: number; // 500 for Premium, 0 otherwise
  checkoutUrl: string;
  highlight?: boolean;
}

function fmtPrice(n: number): string {
  return `$${n % 1 === 0 ? n : n.toFixed(2)}`;
}

export const PLAN_CATALOG: PlanCatalogEntry[] = TIER_ORDER.flatMap((tier) =>
  (["monthly", "yearly"] as BillingInterval[]).map((interval) => {
    const price = PLAN_PRICES[interval][tier];
    return {
      tier,
      label: TIER_LABEL[tier],
      interval,
      price,
      priceLabel: fmtPrice(price),
      periodLabel: interval === "monthly" ? "/ month" : "/ year",
      multiplier: TIER_XP_MULTIPLIER[tier],
      initialXp: TIER_INITIAL_XP[tier],
      casesPerType: TIER_CASES_PER_TYPE[tier],
      usernameCap: TIER_USERNAME_CAP[tier],
      recurringXp: tier === "premium" ? 500 : 0,
      checkoutUrl: WHOP_CHECKOUT_LINKS[tier][interval],
      highlight: tier === "premium",
    };
  }),
);

/** plan value (legacy or tier) → display name */
export function planDisplayName(plan: string | null | undefined): string {
  if (!plan) return "Pro";
  if (plan === "lifetime") return "Lifetime";
  return TIER_LABEL[tierForPlanValue(plan)];
}

export interface WhopSubscription {
  isPremium: boolean;
  plan: (WhopPlanKey | VipTier) | null;
  /** P183 — billing interval of the active subscription (null = unknown) */
  interval: BillingInterval | null;
  status: string | null;
  /** epoch ms — normalized from the server's number-or-ISO string (P194) */
  currentPeriodEnd: number | null;
  /** epoch ms — the real first-purchase timestamp, null when unknown (P194) */
  subscribedAt: number | null;
  /** epoch ms — when premium was first obtained (null = unknown) */
  premiumSince: number | null;
  /** PHASE 103 — epoch ms: the exact VIP access end (admin grants only;
   *  Whop subscriptions renew instead). null = lifetime / unknown */
  premiumUntil: number | null;
  manageUrl: string | null;
  source: "whop" | "admin" | null;
  /** true when the Whop API could not be reached (persisted profile used) */
  degraded?: boolean;
  configured?: boolean;
}

export function parseWhopSubscription(data: unknown): WhopSubscription {
  const d = (data ?? {}) as Record<string, unknown>;
  // P183 — the plan value is now the TIER (pro | pro_plus | premium); legacy
  // monthly/yearly/lifetime values stay parseable for existing subscribers
  const plan = typeof d.plan === "string" && ["monthly", "yearly", "lifetime", "pro", "pro_plus", "premium"].includes(d.plan)
    ? (d.plan as WhopPlanKey | VipTier)
    : null;
  const interval = d.interval === "monthly" || d.interval === "yearly" ? d.interval : null;
  return {
    isPremium: d.isPremium === true,
    plan,
    interval,
    status: typeof d.status === "string" ? d.status : null,
    // P194 — the server sends this as epoch-ms (balance branch) OR an ISO
    // string (whop branch); the old parser accepted strings only, which
    // silently DROPPED the renewal date for balance purchases. Normalize
    // everything to epoch ms.
    currentPeriodEnd: d.currentPeriodEnd == null ? null
      : typeof d.currentPeriodEnd === "number" ? d.currentPeriodEnd
      : (Number.isNaN(Date.parse(String(d.currentPeriodEnd))) ? null : Date.parse(String(d.currentPeriodEnd))),
    // P194 — the real first-purchase timestamp (whop subscribe / the balance
    // mirror writes it too); null = the record does not exist (admin grants).
    subscribedAt: typeof d.subscribedAt === "number" ? d.subscribedAt : null,
    premiumSince: typeof d.premiumSince === "number" ? d.premiumSince : null,
    premiumUntil: typeof d.premiumUntil === "number" ? d.premiumUntil : null,
    manageUrl: typeof d.manageUrl === "string" && d.manageUrl.startsWith("https://") ? d.manageUrl : null,
    source: d.source === "whop" || d.source === "admin" ? d.source : null,
    degraded: d.degraded === true,
    configured: d.configured !== false,
  };
}

// ---------------------------------------------------------------------------
// PENDING-VERIFICATION state (§6): after the user clicks Subscribe we record
// a timestamp; while the profile is not premium yet but a recent pending
// click exists, the UI shows "verifying payment" instead of a plan card.
// Auto-expires after 30 minutes.
// ---------------------------------------------------------------------------

const PENDING_PREFIX = "it_whop_pending_";
const PENDING_TTL_MS = 30 * 60 * 1000;

export function setWhopPending(uid: string): void {
  if (!uid) return;
  try { localStorage.setItem(PENDING_PREFIX + uid, String(Date.now())); } catch { /* private mode */ }
}

export function whopPendingMs(uid: string): number | null {
  if (!uid) return null;
  try {
    const raw = localStorage.getItem(PENDING_PREFIX + uid);
    if (!raw) return null;
    const ts = Number(raw);
    if (!Number.isFinite(ts)) return null;
    const age = Date.now() - ts;
    if (age < 0 || age > PENDING_TTL_MS) { clearWhopPending(uid); return null; }
    return age;
  } catch { return null; }
}

export function clearWhopPending(uid: string): void {
  if (!uid) return;
  try { localStorage.removeItem(PENDING_PREFIX + uid); } catch { /* private mode */ }
}

/** PHASE 103 — localized DATE + TIME for the exact VIP expiry (user request:
 *  "qachon aniq sanada tugashi korinmayapti" — a date alone is not enough) */
export function whopFormatExpiry(ms: number | null | undefined, lang: string): string {
  if (!ms) return "—";
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "—";
  try {
    return new Intl.DateTimeFormat(lang === "uz" ? "en-GB" : lang, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(d);
  } catch { return d.toISOString().slice(0, 16).replace("T", " "); }
}

/** localized date for renewal/expiration display */
export function whopFormatDate(iso: string | null | undefined, lang: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  try { return new Intl.DateTimeFormat(lang === "uz" ? "en-GB" : lang, { year: "numeric", month: "short", day: "numeric" }).format(d); }
  catch { return d.toISOString().slice(0, 10); }
}
