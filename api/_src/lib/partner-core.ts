/**
 * PHASE 101 — InspireTrade Partner Program core (PURE module — no firebase
 * imports) so the unit tests exercise the commission math, application
 * validation and attribution rules directly; no real money moves here.
 *
 * Program rules (owner brief):
 *  • Commission is EXACTLY 7% of the actual server-authoritative product
 *    price paid by the customer (after the Burn/Keep surcharge the customer
 *    chose) — never a client-supplied number, never a hardcoded price.
 *  • Eligible kinds: 1-Step, 2-Step, Instant, Custom prop accounts.
 *  • Commissions are created ONLY at the verified settlement points (the
 *    signed 402pay webhook with its exclusive-settlement claim, or the
 *    wallet-balance purchase whose balance debit already happened) — never
 *    from a checkout open, a failed/canceled payment or a duplicate webhook.
 *  • Ledger statuses: pending (freshly settled, dispute window) → available
 *    (withdrawable after PARTNER_PENDING_MS) → paid | reversed. Rows are
 *    never deleted — reversal is a status flip plus balance move, so the
 *    audit trail stays complete.
 *  • Attribution: the existing `?ref=CODE` chain (referrals/{uid}.referredBy
 *    set once per account, self-referrals blocked at claim time) is the ONLY
 *    attribution source. A commission pays the referredBy referrer when that
 *    referrer is an APPROVED partner at settlement time. Suspended/rejected
 *    partners earn nothing. partnerUid === customerUid can never earn.
 */
import crypto from "crypto";

export const COMMISSION_PCT = 7;
/** Pending → Available after 72h (covers the ~28h webhook retry/dispute window). */
export const PARTNER_PENDING_MS = 72 * 60 * 60 * 1000;
/** A stored referral click counts only within 30 days of the click. */
export const ATTRIBUTION_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
/** Partner withdrawal minimum — mirrors the production wallet minimum. */
export const PARTNER_MIN_WITHDRAW_USD = 10;

export const ELIGIBLE_KINDS = new Set(["1step", "2step", "instant", "custom"]);

export type CommissionStatus = "pending" | "available" | "reversed" | "paid";
export type PartnerStatus = "pending" | "approved" | "rejected" | "suspended";

/** 7% of priceUsd, rounded to cents (banker-safe half-up on cents). */
export function computeCommission(priceUsd: number): { pct: number; amountUsd: number } {
  const p = Number(priceUsd);
  if (!Number.isFinite(p) || p <= 0) return { pct: COMMISSION_PCT, amountUsd: 0 };
  return { pct: COMMISSION_PCT, amountUsd: Math.round(p * COMMISSION_PCT) / 100 };
}

/** Only the four purchasable account kinds earn commission; unknown/null kinds still earn when a real price was paid (legacy rows carry no kind). */
export function isEligiblePurchase(kind: string | null | undefined, priceUsd: number): boolean {
  const p = Number(priceUsd);
  if (!Number.isFinite(p) || p <= 0) return false;
  if (kind == null || kind === "") return true; // legacy purchase — price is authoritative
  return ELIGIBLE_KINDS.has(String(kind).toLowerCase());
}

/** Same unambiguous alphabet as the personal referral codes (no 0/O, 1/I/L). */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newPartnerCode(): string {
  let s = "";
  for (let i = 0; i < 7; i++) s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return s;
}

// ---------------------------------------------------------------------------
// Application form validation
// ---------------------------------------------------------------------------
export const PARTNER_PLATFORMS = new Set([
  "youtube", "instagram", "telegram", "tiktok", "website", "discord", "other",
]);

export interface PartnerChannel {
  platform: string;
  username: string;
  url: string;
  audience: number;
}

export interface ValidatedApplication {
  name: string;
  country: string;
  description: string;
  channels: PartnerChannel[];
}

const URL_RE = /^https?:\/\/[^\s]+\.[^\s]{2,}$/i;

function cleanStr(v: unknown, max: number): string {
  return String(v ?? "").trim().slice(0, max);
}

function cleanChannels(raw: unknown): PartnerChannel[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const out: PartnerChannel[] = [];
  for (const item of raw.slice(0, 6)) {
    if (!item || typeof item !== "object") continue;
    const platform = cleanStr((item as any).platform, 24).toLowerCase();
    if (!PARTNER_PLATFORMS.has(platform)) continue;
    const username = cleanStr((item as any).username, 64);
    const url = cleanStr((item as any).url, 300);
    const audience = Math.max(0, Math.min(100_000_000, Math.floor(Number((item as any).audience) || 0)));
    if (!username && !url) continue;
    if (url && !URL_RE.test(url)) return null; // a malformed URL invalidates the whole application
    out.push({ platform, username, url, audience });
  }
  return out.length ? out : null;
}

/**
 * Server-side application validation. Returns the sanitized application or
 * { error } with a stable code the client can show.
 */
export function validateApplication(body: any): { ok: true; value: ValidatedApplication } | { ok: false; error: string; message: string } {
  const b = body && typeof body === "object" ? body : {};
  const name = cleanStr(b.name, 80);
  if (name.length < 2) return { ok: false, error: "NAME_REQUIRED", message: "Enter your full or preferred name" };
  const country = cleanStr(b.country, 56);
  if (country.length < 2) return { ok: false, error: "COUNTRY_REQUIRED", message: "Enter your country" };
  const description = cleanStr(b.description, 1000);
  if (description.length < 20) {
    return { ok: false, error: "DESCRIPTION_SHORT", message: "Describe in at least 20 characters how you will promote InspireTrade" };
  }
  const channels = cleanChannels(b.channels);
  if (!channels) return { ok: false, error: "CHANNELS_REQUIRED", message: "Add at least one valid channel (https:// URL)" };
  return { ok: true, value: { name, country, description, channels } };
}

// ---------------------------------------------------------------------------
// Attribution helpers
// ---------------------------------------------------------------------------
/** A referral click older than 30 days no longer attributes (window rule). */
export function isAttributionFresh(clickedAt: number, now = Date.now()): boolean {
  const t = Number(clickedAt);
  if (!Number.isFinite(t) || t <= 0) return false;
  return now - t <= ATTRIBUTION_WINDOW_MS;
}

/**
 * The SINGLE decision point for creating a commission from a settled
 * purchase. Pure — the caller performs the writes.
 */
export function shouldCreateCommission(args: {
  referrerUid: string | null;
  referrerStatus: string | null | undefined;
  customerUid: string;
  priceUsd: number;
  kind: string | null | undefined;
  /** P222 (owner PART 1 HOLAT B) — when the buyer arrived WITHOUT any partner
   *  attribution (no referredBy) and applies a partner promo code at checkout,
   *  THIS order's commission attributes to the CODE's partner. A buyer who
   *  DID arrive through a partner link keeps the link attribution (the
   *  checkout promo then only gives the 5% buyer discount — the priority rule:
   *  referral link > checkout promo; one commission per order, never two). */
  promoPartnerUid?: string | null;
  promoPartnerStatus?: string | null | undefined;
}): { create: true; pct: number; amountUsd: number; partnerUid: string; attribution: "referral" | "promo-code" } | { create: false; reason: string } {
  const { referrerUid, referrerStatus, customerUid, priceUsd, kind, promoPartnerUid, promoPartnerStatus } = args;
  // P222 — HOLAT B fallback: no referral attribution at all → the checkout
  // promo code's approved partner takes THIS purchase's commission.
  if (!referrerUid || typeof referrerUid !== "string") {
    if (promoPartnerUid && typeof promoPartnerUid === "string" && promoPartnerUid !== customerUid && promoPartnerStatus === "approved") {
      if (!isEligiblePurchase(kind, priceUsd)) return { create: false, reason: "ineligible-purchase" };
      const promo = computeCommission(priceUsd);
      if (!(promo.amountUsd > 0)) return { create: false, reason: "zero-commission" };
      return { create: true, pct: COMMISSION_PCT, amountUsd: promo.amountUsd, partnerUid: promoPartnerUid, attribution: "promo-code" };
    }
    return { create: false, reason: "no-referrer" };
  }
  // HOLAT A + priority: the LINK partner keeps the commission (the checkout
  // promo, same or different partner, NEVER creates a second commission row)
  if (referrerUid === customerUid) return { create: false, reason: "self-referral" }; // defense in depth (apply already blocks it)
  if (referrerStatus !== "approved") return { create: false, reason: referrerStatus ? `partner-${referrerStatus}` : "no-partner" };
  if (!isEligiblePurchase(kind, priceUsd)) return { create: false, reason: "ineligible-purchase" };
  const { amountUsd } = computeCommission(priceUsd);
  if (!(amountUsd > 0)) return { create: false, reason: "zero-commission" };
  return { create: true, pct: COMMISSION_PCT, amountUsd, partnerUid: referrerUid, attribution: "referral" };
}

/**
 * Idempotency key for a commission: the unique settlement artifact id
 * (402pay: our paymentId; wallet rail: the order id). One purchase can
 * therefore NEVER create two commission rows even under repeated webhook
 * deliveries or concurrent rails — the deterministic key is set-once.
 */
export function commissionKey(source: "402pay" | "wallet" | "p2p", artifactId: string): string {
  return `${source}:${String(artifactId).slice(0, 120)}`;
}

/** Deterministic RTDB-safe commission row id (push keys can't be deterministic). */
export function commissionRowId(source: "402pay" | "wallet" | "p2p", artifactId: string): string {
  const raw = commissionKey(source, artifactId);
  return crypto.createHash("sha256").update(raw).digest("hex").slice(0, 32);
}

/**
 * Balance move for one commission status transition — pure reducer used
 * inside the caller's RTDB transaction. Refuses impossible moves (reversing
 * a paid commission, moving more than exists) by returning null.
 */
export function applyCommissionTransition(
  balances: { pending: number; available: number; paid: number; reversed: number },
  from: CommissionStatus,
  to: CommissionStatus,
  amountUsd: number,
): { pending: number; available: number; paid: number; reversed: number } | null {
  const b = { ...balances };
  const amt = Math.round(Number(amountUsd) * 100) / 100;
  if (!(amt > 0)) return null;
  const take = (k: "pending" | "available") => {
    if (b[k] + 1e-9 < amt) return false; // insufficient (never move money that is not there)
    b[k] = Math.round((b[k] - amt) * 100) / 100;
    return true;
  };
  const give = (k: "pending" | "available" | "paid" | "reversed") => {
    b[k] = Math.round((b[k] + amt) * 100) / 100;
  };
  if (from === "pending" && to === "available") { if (!take("pending")) return null; give("available"); return b; }
  if (from === "pending" && to === "reversed") { if (!take("pending")) return null; give("reversed"); return b; }
  if (from === "available" && to === "reversed") { if (!take("available")) return null; give("reversed"); return b; }
  if (from === "available" && to === "paid") { if (!take("available")) return null; give("paid"); return b; }
  return null; // any other transition is refused
}

/** Lazy pending→available promotion for one commission row (pure decision). */
export function commissionShouldPromote(status: string, settledAt: number, now = Date.now()): boolean {
  return status === "pending" && Number(settledAt) > 0 && now - Number(settledAt) >= PARTNER_PENDING_MS;
}
