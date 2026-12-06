/**
 * PHASE 113 — Rampex payment gateway CORE (pure module: node:crypto + plain
 * data — NO firebase imports), the architectural twin of pay402-core.ts.
 *
 * VERIFIED CONTRACT (2026-12-06, from the OFFICIAL docs — rampex.io/api-docs
 * page source, fetched live; provider-status probed live):
 *
 *  • Auth:        header `X-API-Key: <key>` (generated under Settings → API
 *                 Keys; live keys look like `rx_live_…`). Server-side ONLY.
 *  • Base URL:    https://api.rampex.io (no path prefix).
 *  • Create:      POST /api-create-payment-link
 *                 body { amount: 100.50 (NUMBER, 2dp), currency: "USD",
 *                 customer_email, description, provider: "hosted" }
 *                 + optional order_id (our reference — echoed in webhooks
 *                 and payment records, the documented order-matching key).
 *                 → 200 { success: true, data: { link_id, redirect_url,
 *                 payment_url, amount, currency, status: "active",
 *                 customer_email, ipn_token, created_at, short_code,
 *                 short_url } }
 *  • Status:      GET /api-get-payment-status?link_id=…
 *                 → { success, data: { link_id, redirect_url, payment_url,
 *                 status: "completed" | "active" | "expired", amount,
 *                 received_amount, currency, customer_email, description,
 *                 payout_amount, payout_currency, created_at, paid_at, … } }
 *  • List:        GET /api-list-payment-links?status=&limit=&offset=
 *  • Extra deps:  GET /api-list-extra-deposits — deposits identified by the
 *                 (txid_in, txid_out) pair.
 *  • Validate:    POST /api-validate-key — merchant info probe.
 *  • Provider:    GET /provider-status (PUBLIC, no key, ~5 min cache)
 *                 → { success, data: { providers: [ { id, provider_name,
 *                 status: "active" | "redirected" | "inactive", fees,
 *                 minimum_currency, minimum_amount } ] }, cached }
 *  • Webhook:     JSON POST. HMAC-SHA256 over the RAW request body (UTF-8
 *                 bytes, no canonicalization, verified BEFORE JSON parsing),
 *                 lowercase-hex digest, sent in `X-Rampex-Signature` (and the
 *                 same value as `X-Webhook-Signature`); event name rides
 *                 `X-Rampex-Event`. Events: payment.completed,
 *                 payment.expired, payment.extra_deposit. Retries use
 *                 exponential backoff — answer 200 within ~5 s.
 *  • Test vector  (docs, "Verifying Webhooks"): secret
 *                 `whsec_sample_secret_7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c`,
 *                 the one-line JSON body recorded in
 *                 RAMPEX_VECTOR_BODY below, expected signature
 *                 `ef27f33282c6e878b8078285d85c95d01badc0cbbbb93aa70515e5ad25aaf28f`.
 *                 (The task brief quoted the same signature with a different
 *                 secret — that pair does NOT verify; the docs' own pair
 *                 does. Both are covered in the unit tests.)
 *  • NO test mode exists — production money only. Never create live links
 *    from automated tests.
 *
 * Fail-closed everywhere: without RAMPEX_API_KEY + RAMPEX_WEBHOOK_SECRET the
 * rail does not exist. P113.3 — the rail is ON by default; only the admin
 * EMERGENCY switch (platform settings payments.rampexEmergencyOff) makes
 * every user-facing action refuse.
 */
import crypto from "crypto";
import { amountsMatchUsd } from "../../../shared/wallet.ts";

export const RAMPEX_API_BASE = "https://api.rampex.io";

export interface RampexConfig {
  apiKey: string;
  apiUrl: string;
  webhookSecret: string;
}

/** Fail-closed config: both secrets must exist or the rail stays off. */
export function readRampexConfig(env: NodeJS.ProcessEnv = process.env): RampexConfig | null {
  const apiKey = String(env.RAMPEX_API_KEY || "");
  const apiUrl = String(env.RAMPEX_API_URL || RAMPEX_API_BASE).replace(/\/+$/, "");
  const webhookSecret = String(env.RAMPEX_WEBHOOK_SECRET || "");
  if (!apiKey || !webhookSecret) return null;
  return { apiKey, apiUrl, webhookSecret };
}

/**
 * The OFFICIAL docs test vector ("Verifying Webhooks" section): a one-line
 * payment.completed example signed with the sample secret. Test-only — never
 * a production secret. The brief quoted the same expected signature with a
 * different secret; the docs' own pair is the verified one (both variants are
 * unit-tested).
 */
export const RAMPEX_VECTOR_SECRET = "whsec_sample_secret_7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c";
export const RAMPEX_VECTOR_SIG = "ef27f33282c6e878b8078285d85c95d01badc0cbbbb93aa70515e5ad25aaf28f";
export const RAMPEX_VECTOR_BODY =
  '{"event":"payment.completed","link_id":"1736515200-abc123","status":"completed","amount":"100.50","currency":"USD","received_amount":100.5,"received_currency":"polygon_usdc","received_asset":"usdc","received_network":"polygon","payout_network":"polygon","payout_amount":99.495,"payout_currency":"USDC","payout_usd_value":99.495,"txid_in":"0x1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b","txid_out":"0x9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f","customer_email":"customer@example.com","paid_at":"2026-09-24T12:00:00.000Z","metadata":{"source":"api","order_id":"ORDER-98765"}}';

/**
 * Verify a Rampex webhook signature: HMAC-SHA256 over the raw body EXACTLY as
 * received (UTF-8 bytes, before any JSON parsing), lowercase-hex digest,
 * constant-time compare. Accepts the documented `X-Rampex-Signature` /
 * `X-Webhook-Signature` header value; a `sha256=` prefix (defensive) is
 * tolerated and stripped.
 */
export function verifyRampexSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  secret: string,
): boolean {
  if (!rawBody || !signatureHeader || !secret) return false;
  const provided = String(signatureHeader).trim().replace(/^sha256=/i, "").toLowerCase();
  if (!provided) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export interface CreateLinkArgs {
  amountUsd: number;
  /** our unique settlement reference — sent as the documented `order_id` */
  reference: string;
  description: string;
  customerEmail: string;
}

export interface CreateLinkRequest {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

/** Server-side payment-link creation request (caller performs the fetch). */
export function buildCreateLinkRequest(cfg: RampexConfig, args: CreateLinkArgs): CreateLinkRequest {
  return {
    url: `${cfg.apiUrl}/api-create-payment-link`,
    headers: { "X-API-Key": cfg.apiKey, "Content-Type": "application/json" },
    body: {
      // documented shape: NUMBER with two decimals; USD only in this system
      amount: Math.round(args.amountUsd * 100) / 100,
      currency: "USD",
      customer_email: args.customerEmail,
      // documented hosted-checkout provider value (multi-provider page)
      provider: "hosted",
      description: String(args.description).slice(0, 300),
      // the documented order-matching key: echoed by webhooks + records
      order_id: String(args.reference).slice(0, 64),
    },
  };
}

/** Defensive create response parse (documented {success,data:{link_id,…}}). */
export function parseCreateLinkResponse(data: any): { linkId: string | null; checkoutUrl: string | null } {
  const d = data && typeof data === "object" ? data : {};
  const inner = d.data && typeof d.data === "object" ? d.data : {};
  const url = inner.redirect_url || inner.payment_url || inner.redirectUrl || inner.paymentUrl || null;
  return {
    linkId: inner.link_id || inner.payment_link_id || null,
    checkoutUrl: typeof url === "string" && /^https:\/\//i.test(url) ? url : null,
  };
}

/** RFC-lite customer email validation (used at checkout creation). */
export function isValidCustomerEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || "").trim()) && String(email).length <= 320;
}

export interface RampexPaymentStatus {
  linkId: string;
  /** paid = completed, pending = active/unknown, expired = expired */
  status: "paid" | "pending" | "expired";
  amountUsd: number | null;
  receivedAmountUsd: number | null;
  currency: string | null;
  paidAt: string | null;
}

/** Defensive GET /api-get-payment-status parse (never invents "completed"). */
export function parsePaymentStatus(data: any): RampexPaymentStatus {
  const d = data && typeof data === "object" ? data : {};
  const inner = d.data && typeof d.data === "object" ? d.data : {};
  const st = String(inner.status || "").toLowerCase();
  return {
    linkId: String(inner.link_id || ""),
    status: st === "completed" ? "paid" : st === "expired" ? "expired" : "pending",
    amountUsd: Number.isFinite(Number(inner.amount)) ? Number(inner.amount) : null,
    receivedAmountUsd: Number.isFinite(Number(inner.received_amount)) ? Number(inner.received_amount) : null,
    currency: String(inner.currency || "").toUpperCase() || null,
    paidAt: typeof inner.paid_at === "string" ? inner.paid_at : null,
  };
}

/**
 * PUBLIC provider-status parse (informational only): the safe whitelist of
 * fields the client may see. Availability never implies country/card support.
 */
export function parseProviderStatus(data: any): {
  providers: Array<{ id: string; name: string; status: string; minimumAmount: number | null; minimumCurrency: string | null }>;
} {
  const d = data && typeof data === "object" ? data : {};
  const inner = d.data && typeof d.data === "object" ? d.data : d;
  const list = Array.isArray(inner.providers) ? inner.providers : [];
  return {
    providers: list
      .filter((p: any) => p && typeof p.id === "string")
      .slice(0, 40)
      .map((p: any) => ({
        id: String(p.id),
        name: String(p.provider_name || p.id),
        status: String(p.status || "unknown"),
        minimumAmount: Number.isFinite(Number(p.minimum_amount)) ? Number(p.minimum_amount) : null,
        minimumCurrency: typeof p.minimum_currency === "string" ? p.minimum_currency : null,
      })),
  };
}

// ---------------------------------------------------------------------------
// Webhook payload normalization — the docs show MULTIPLE field-name variants
// (link_id vs payment_link_id; amount as "100.50" string vs 100.50 number;
// order_id inside metadata vs a top-level woo_order_id; transaction_hash vs
// txid_in/txid_out). Everything is optional; nothing is assumed "paid".
// ---------------------------------------------------------------------------

export type RampexEventName = "payment.completed" | "payment.expired" | "payment.extra_deposit" | "unknown";

export interface NormalizedRampexEvent {
  event: RampexEventName;
  /** provider payment-link id (either documented spelling) */
  linkId: string;
  status: string | null;
  amountUsd: number | null;
  receivedAmountUsd: number | null;
  currency: string | null;
  payoutAmount: number | null;
  payoutCurrency: string | null;
  txidIn: string | null;
  txidOut: string | null;
  transactionHash: string | null;
  customerEmail: string | null;
  paidAt: string | null;
  /** our settlement reference (documented order_id echo — any variant) */
  reference: string | null;
  /** deterministic dedupe key (deliveries retry with backoff) */
  eventId: string;
  raw: any;
}

const numOrNull = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const firstString = (...vals: unknown[]): string | null => {
  for (const v of vals) {
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return null;
};

/** deterministic event id: prefer the on-chain (txid_in, txid_out) pair, then
 *  transaction_hash, then link+event+paid_at, then a content hash — a retried
 *  delivery of the same event always yields the SAME id */
function rampexEventId(b: any, linkId: string, event: string): string {
  const pair = firstString(b.txid_in, b.transaction_hash) || "";
  const out = firstString(b.txid_out) || "";
  if (pair && out) return `${linkId}:${event}:${pair}:${out}`.slice(0, 180);
  const paidAt = firstString(b.paid_at) || "";
  if (linkId && (pair || paidAt)) return `${linkId}:${event}:${pair}:${paidAt}`.slice(0, 180);
  try {
    return `hash:${crypto.createHash("sha256").update(JSON.stringify(b)).digest("hex").slice(0, 48)}`;
  } catch {
    return `hash:${Date.now()}`;
  }
}

/** Defensive normalization of a SIGNATURE-VERIFIED Rampex payload. Unknown
 *  events/fields never map to "paid" — the caller only grants on an explicit,
 *  verified payment.completed. */
export function normalizeRampexEvent(body: any): NormalizedRampexEvent {
  const b = body && typeof body === "object" && !Array.isArray(body) ? body : {};
  const name = String(b.event || "").toLowerCase().trim();
  const event: RampexEventName =
    name === "payment.completed" ? "payment.completed"
    : name === "payment.expired" ? "payment.expired"
    : name === "payment.extra_deposit" ? "payment.extra_deposit"
    : "unknown";
  const meta = b.metadata && typeof b.metadata === "object" && !Array.isArray(b.metadata) ? b.metadata : {};
  const linkId = firstString(b.link_id, b.payment_link_id, meta.link_id) || "";
  // documented order-matching variants: metadata.order_id, woo_order_id,
  // top-level order_id (WooCommerce plugin fields last)
  const reference = firstString(meta.order_id, b.order_id, b.woo_order_id, b.invoice_id);
  return {
    event,
    linkId,
    status: typeof b.status === "string" ? b.status.toLowerCase() : null,
    amountUsd: numOrNull(b.amount),
    receivedAmountUsd: numOrNull(b.received_amount),
    currency: firstString(b.currency)?.toUpperCase() || null,
    payoutAmount: numOrNull(b.payout_amount),
    payoutCurrency: firstString(b.payout_currency)?.toUpperCase() || null,
    txidIn: firstString(b.txid_in),
    txidOut: firstString(b.txid_out),
    transactionHash: firstString(b.transaction_hash),
    customerEmail: firstString(b.customer_email)?.toLowerCase() || null,
    paidAt: firstString(b.paid_at),
    reference,
    eventId: rampexEventId(b, linkId, event),
    raw: body,
  };
}

// ---------------------------------------------------------------------------
// Settlement decision (PURE — the RTDB layer in orders.ts is a thin wrapper).
// Every branch is idempotent: a replayed event can never grant twice because
// the payment status flips before the next delivery is accepted, and an
// exclusive claim (settleClaim transaction) arbitrates concurrent deliveries.
// ---------------------------------------------------------------------------

export interface RampexPaymentRowLike {
  status?: string;
  kind?: string;
  amountUsd?: number;
  vipPlan?: string | null;
  uid?: string;
}

export type RampexSettleAction =
  | "ignored:no-reference"
  | "ignored:unknown-link"
  | "already-settled"
  | "marked-failed"
  | "marked-expired"
  | "mismatch-parked"
  | "currency-mismatch-parked"
  | "ignored:pending"
  | "extra-deposit-recorded"
  | "deposit-credited"
  | "prop-created"
  | "vip-granted"
  | "ignored:unknown-kind";

export interface RampexSettleDecision {
  action: RampexSettleAction;
  /** true → the RTDB layer must take the exclusive settleClaim BEFORE granting */
  requiresExclusiveClaim: boolean;
  /** the payment status to persist on success (null = nothing to persist) */
  finalStatus: string | null;
}

/**
 * The pure heart of Rampex settlement. Rules (mirroring settle402Event):
 *  • an unknown link/reference is parked for investigation — NEVER granted
 *  • payment.completed pays ONLY when the payload itself says completed
 *  • currency must be USD, the invoice amount must match the stored order
 *  • extra deposits and expired links never grant an entitlement
 */
export function decideRampexSettlement(
  event: NormalizedRampexEvent,
  payment: RampexPaymentRowLike | null,
): RampexSettleDecision {
  if (!payment) {
    // unknown link: recorded for investigation upstream, nothing granted
    return { action: event.reference || event.linkId ? "ignored:unknown-link" : "ignored:no-reference", requiresExclusiveClaim: false, finalStatus: null };
  }
  // extra deposits arrive on ALREADY-PAID orders — they must be RECORDED,
  // so this branch runs BEFORE the paid-state early return (the paid check
  // only short-circuits grant-shaped events)
  if (event.event === "payment.extra_deposit") {
    // funds on an already-completed order — forward-finance is Rampex-side;
    // we record for admin review and NEVER grant another entitlement
    return { action: "extra-deposit-recorded", requiresExclusiveClaim: false, finalStatus: null };
  }
  if (payment.status === "paid") return { action: "already-settled", requiresExclusiveClaim: false, finalStatus: null };

  if (event.event === "payment.expired") {
    return { action: "marked-expired", requiresExclusiveClaim: false, finalStatus: "expired" };
  }
  if (event.event !== "payment.completed") {
    return { action: "ignored:pending", requiresExclusiveClaim: false, finalStatus: null };
  }
  // completed event: the payload status (when present) must agree
  if (event.status != null && event.status !== "completed") {
    return { action: "ignored:pending", requiresExclusiveClaim: false, finalStatus: null };
  }

  if (event.currency != null && event.currency !== "USD") {
    return { action: "currency-mismatch-parked", requiresExclusiveClaim: false, finalStatus: "mismatch" };
  }
  const expected = Number(payment.amountUsd);
  // the invoice amount is the authority: use received_amount when present
  // (partial on-chain receipts), fall back to the payload amount
  const got = event.receivedAmountUsd ?? event.amountUsd;
  if (got != null && !amountsMatchUsd(got, expected)) {
    return { action: "mismatch-parked", requiresExclusiveClaim: false, finalStatus: "mismatch" };
  }
  if (!Number.isFinite(expected) || expected <= 0) {
    return { action: "mismatch-parked", requiresExclusiveClaim: false, finalStatus: "mismatch" };
  }

  if (payment.kind === "deposit") {
    return { action: "deposit-credited", requiresExclusiveClaim: true, finalStatus: "paid" };
  }
  if (payment.kind === "prop") {
    return { action: "prop-created", requiresExclusiveClaim: true, finalStatus: "paid" };
  }
  if (payment.kind === "vip") {
    return { action: "vip-granted", requiresExclusiveClaim: true, finalStatus: "paid" };
  }
  return { action: "ignored:unknown-kind", requiresExclusiveClaim: false, finalStatus: null };
}

// ---------------------------------------------------------------------------
// VIP via Rampex — the SAME public plan prices as Whop (never re-priced).
// One-time payment: monthly grants 30 days, yearly 365 days, carried by the
// existing profile.premiumUntil expiry mechanism (verify.ts expires it).
// ---------------------------------------------------------------------------

export type RampexVipPlan = "monthly" | "yearly";

export const VIP_PLAN_DAYS: Record<RampexVipPlan, number> = { monthly: 30, yearly: 365 };

/** the premiumUntil value for a fresh grant (computed, never guessed) */
export function premiumUntilFor(plan: RampexVipPlan, now: number): number {
  return now + VIP_PLAN_DAYS[plan] * 86_400_000;
}

/** extend an existing premiumUntil (never shortens a longer entitlement) */
export function extendPremiumUntil(current: number | null | undefined, plan: RampexVipPlan, now: number): number {
  const base = Math.max(Number(current) || 0, now);
  return base + VIP_PLAN_DAYS[plan] * 86_400_000;
}

/** true when the checkout email is usable for the hosted page */
export function assertValidRampexEmail(email: string): string | null {
  const e = String(email || "").trim().toLowerCase();
  return isValidCustomerEmail(e) ? e : null;
}
