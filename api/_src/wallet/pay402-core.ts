/**
 * PHASE 76 — 402pay integration CORE, rewritten against the OFFICIAL
 * documentation (developer.402pay.co — index.md, quickstart.md,
 * guides/accept-a-payment.md, guides/webhooks.md, api/payments/create.md).
 * Pure module (node:crypto + plain data — NO firebase imports) so the unit
 * tests exercise signature verification and payload normalization directly
 * with mocks; no real payments are ever made.
 *
 * VERIFIED CONTRACT (2026-11-29, from the official docs):
 *  • Create:  POST https://api.402pay.co/api/v1/payments
 *             Authorization: Bearer $PAY402_SECRET_KEY   (402s_live_…)
 *             body { amount: "49.00" (decimal STRING, 2dp max — a JSON
 *             number is a 400 invalid_request), currency: "USD", reference
 *             (≤64 chars, idempotent owner of one live payment),
 *             description (≤300), success_url (https), cancel_url,
 *             metadata (≤20 string pairs) }
 *             → 201 (or 200 when the reference already names a live payment
 *             for the same amount+currency — NATIVE idempotent create)
 *             { data: { url: "https://checkout.402pay.co/…", id: "pmt_…", … } }
 *  • Webhook: STANDARD WEBHOOKS scheme. Headers `webhook-id`,
 *             `webhook-timestamp` (unix seconds), `webhook-signature:
 *             v1,<base64>` (multiple signatures space-separated). Signed
 *             content = "{webhook-id}.{webhook-timestamp}.{raw body}",
 *             HMAC-SHA256 with the `whsec_…` endpoint secret, base64 digest.
 *             Event envelope: { id, type: "payment.succeeded"|…,
 *             data: { id: "pmt_…", status: "succeeded", amount: "49.00",
 *             currency: "USD", reference, metadata, failure_code, … } }.
 *             Deliveries retry ~28 hours → processing must be idempotent.
 *  • Statuses observed in the docs: succeeded (+ canceled_at / expires_at /
 *             failure_code fields; event types created, method_selected,
 *             detected, confirmation, succeeded).
 *  • NO test mode exists — every payment is real money.
 *  • P84/P97 — `fee_payer: "business"|"customer"` WAS a documented body
 *             param at create time; as of 2026-12-01 it is gone from the
 *             create docs and lives on the ACCOUNT checkout settings
 *             (GET/PATCH /settings/checkout, "business or customer"). The
 *             provider still ACCEPTS + ECHOES it on create (verified live:
 *             201 + fee_payer:"business" echo), and the account settings
 *             already hold fee_payer=business — business-paid fees hold. "business" = the
 *             PLATFORM absorbs 402pay's fee: the customer pays exactly the
 *             product price, no surcharge added at checkout. The create
 *             response echoes `fee_payer`, `customer_fee`, `fee_rate_bps`
 *             and a `reporting` block (amount/fee/transaction_fee/
 *             customer_fee/net — all "0.00" while pending), and the webhook
 *             event carries the same `reporting` block once settled. We
 *             send business on EVERY checkout and record what the provider
 *             actually reports — percentages are never invented locally.
 */
import crypto from "crypto";

/** Documented default — the only verified API base (env override allowed). */
export const PAY402_API_BASE = "https://api.402pay.co/api/v1";

export interface Pay402Config {
  apiKey: string;
  apiUrl: string;
  webhookSecret: string;
}

/** Fail-closed config: secret + endpoint webhook secret must exist or the rail stays off. */
export function readPay402Config(env: NodeJS.ProcessEnv = process.env): Pay402Config | null {
  // PAY402_SECRET_KEY is the documented name; PAY402_API_KEY is the P75 alias
  const apiKey = String(env.PAY402_SECRET_KEY || env.PAY402_API_KEY || "");
  const apiUrl = String(env.PAY402_API_URL || PAY402_API_BASE).replace(/\/+$/, "");
  const webhookSecret = String(env.PAY402_WEBHOOK_SECRET || "");
  if (!apiKey || !webhookSecret) return null;
  return { apiKey, apiUrl, webhookSecret };
}

/**
 * STANDARD WEBHOOKS signature verification (the scheme 402pay documents and
 * the same family Whop already uses in this codebase): HMAC-SHA256 over
 * "{webhook-id}.{webhook-timestamp}.{raw body}", base64 digest, `v1,<sig>`
 * header form, multiple signatures allowed, constant-time compare.
 */
export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  secret: string,
  webhookId?: string,
  webhookTimestamp?: string,
): boolean {
  if (!rawBody || !signatureHeader || !secret || !webhookId || !webhookTimestamp) return false;
  const signedContent = `${webhookId}.${webhookTimestamp}.${rawBody}`;
  const expected = crypto.createHmac("sha256", secret).update(signedContent, "utf8").digest("base64");
  const provided = String(signatureHeader);
  for (const candidate of provided.split(/[,\s]+/)) {
    const sig = candidate.trim().replace(/^v1,/, "");
    if (!sig) continue;
    const a = Buffer.from(sig, "utf8");
    const b = Buffer.from(expected, "utf8");
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) return true;
  }
  return false;
}

export interface NormalizedWebhookEvent {
  status: "paid" | "pending" | "failed";
  /** our unique reference (sent at checkout creation; echoed back) */
  reference: string;
  /** provider's payment id (pmt_…) — settlement audit key */
  paymentId: string;
  amountUsd: number | null;
  currency: string | null;
  /** e.g. method.overpaid_amount > 0 → record, still succeeded */
  overpaidUsd: number | null;
  /** provider-reported fee facts (reporting block) — recorded, never invented */
  feeFacts: ProviderFeeFacts;
  eventId: string;
  raw: any;
}

const PAID_TYPES = new Set(["payment.succeeded"]);
const FAILED_TYPES = new Set(["payment.canceled", "payment.cancelled", "payment.expired", "payment.failed"]);

/**
 * Defensive normalization of a verified 402pay event. Unknown event types
 * normalize with status "pending" (never "paid"), so a contract evolution can
 * never credit a balance by surprise.
 */
export function normalizeWebhookEvent(body: any): NormalizedWebhookEvent {
  const b = body && typeof body === "object" ? body : {};
  const data = b.data && typeof b.data === "object" ? b.data : {};
  const type = String(b.type || "").toLowerCase().trim();
  let status: NormalizedWebhookEvent["status"] = "pending";
  if (PAID_TYPES.has(type)) status = "paid";
  else if (FAILED_TYPES.has(type)) status = "failed";
  // also honor an explicit payment status field when present
  const statusField = String(data.status || "").toLowerCase();
  if (statusField === "succeeded") status = "paid";
  else if (["canceled", "cancelled", "expired", "failed"].includes(statusField)) status = "failed";
  const overpaidRaw = data.method?.overpaid_amount ?? data.overpaid_amount;
  const overpaidNum = Number(overpaidRaw);
  return {
    status,
    reference: String(data.reference || ""),
    paymentId: String(data.id || ""),
    amountUsd: Number.isFinite(Number(data.amount)) ? Number(data.amount) : null,
    currency: String(data.currency || "").toUpperCase() || null,
    overpaidUsd: Number.isFinite(overpaidNum) && overpaidNum > 0 ? overpaidNum : null,
    feeFacts: parseFeeFacts(data),
    eventId: String(b.id || ""),
    raw: body,
  };
}

export interface CheckoutRequest {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

/** Server-side payment creation request (caller performs the fetch). */
export function buildCheckoutRequest(cfg: Pay402Config, args: {
  amountUsd: number;
  reference: string;
  description: string;
  successUrl: string;
  cancelUrl?: string;
  metadata: Record<string, string>;
}): CheckoutRequest {
  // documented: amount is a decimal STRING with at most two decimal places
  const amount = (Math.round(args.amountUsd * 100) / 100).toFixed(2);
  return {
    url: `${cfg.apiUrl}/payments`,
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
      "Content-Type": "application/json",
    },
    body: {
      amount,
      currency: "USD",
      // P84 §1 — the platform absorbs the processing fee: the customer pays
      // exactly the product price and checkout never adds a surcharge. The
      // documented default is the account checkout settings — we pin
      // "business" explicitly so a settings drift can never pass fees on.
      fee_payer: "business",
      reference: String(args.reference).slice(0, 64),
      description: String(args.description).slice(0, 300),
      success_url: args.successUrl,
      ...(args.cancelUrl ? { cancel_url: args.cancelUrl } : {}),
      metadata: args.metadata,
    },
  };
}

/** Provider-reported fee facts (create response / webhook reporting block). */
export interface ProviderFeeFacts {
  feePayer: string | null;
  customerFee: number | null;
  fee: number | null;
  transactionFee: number | null;
  net: number | null;
}

const numOrNull = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Parse the fee/settlement facts the provider reports (never invented here). */
export function parseFeeFacts(data: any): ProviderFeeFacts {
  const d = data && typeof data === "object" ? data : {};
  const rep = d.reporting && typeof d.reporting === "object" ? d.reporting : {};
  return {
    feePayer: typeof d.fee_payer === "string" && d.fee_payer ? d.fee_payer : null,
    customerFee: numOrNull(d.customer_fee ?? rep.customer_fee),
    fee: numOrNull(rep.fee),
    transactionFee: numOrNull(rep.transaction_fee),
    net: numOrNull(rep.net),
  };
}

/** Defensive create-payment response parse ({data:{url,id}} per the docs). */
export function parseCheckoutResponse(data: any): { checkoutUrl: string | null; paymentId: string | null } {
  const d = data && typeof data === "object" ? data : {};
  const inner = d.data && typeof d.data === "object" ? d.data : d;
  const url = inner.url || inner.checkoutUrl || inner.paymentUrl || null;
  const paymentId = inner.id || inner.paymentId || null;
  return {
    checkoutUrl: typeof url === "string" && /^https:\/\//i.test(url) ? url : null,
    paymentId: paymentId == null ? null : String(paymentId),
  };
}

/** Unique settlement reference (≤64 chars, server-generated, auditable). */
export function makePaymentReference(prefix: "DEP" | "PROP" | "VIP"): string {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
}

/**
 * P90 §2 — detect an unsupported fee arrangement from the provider's own
 * facts. "customer-fee-charged" = the checkout charged the customer a fee on
 * top of the product price (the business rule was not honored);
 * "payer-echo-<payer>" = the provider reports a payer other than the
 * requested "business". Null = the business-pays arrangement held.
 */
export function feeArrangementProblem(f: ProviderFeeFacts | null | undefined): string | null {
  if (!f) return null;
  if (f.customerFee != null && f.customerFee > 0) return "customer-fee-charged";
  if (f.feePayer && f.feePayer !== "business") return `payer-echo-${f.feePayer}`;
  return null;
}

/**
 * P90.4 — pick ONLY the documented checkout-settings fields the admin probe
 * may surface (GET /settings/checkout). Nothing secret can leak: the filter
 * is a whitelist, never a blacklist.
 */
export function pickCheckoutSettings(data: any): Record<string, unknown> {
  const s = (data && typeof data === "object" && data.data && typeof data.data === "object" ? data.data : data) || {};
  return {
    card_available: s.card_available ?? null,
    accepted_rails: Array.isArray(s.accepted_rails) ? s.accepted_rails : null,
    fee_payer: s.fee_payer ?? null,
    fees_waived: s.fees_waived ?? null,
    quote_minutes: s.quote_minutes ?? null,
    direct_crypto_enabled: s.direct_crypto_enabled ?? null,
    p2p_enabled: s.p2p_enabled ?? null,
  };
}

/**
 * PHASE 97 — card-partner health. The card rail inside 402pay's hosted
 * checkout hands the customer to the provider's card PARTNER page; since
 * 2026-11-30 that partner (Meld, meldcrypto.com) answers every handoff with
 * its own "This link is no longer supported" page — proven live: a fresh
 * documented POST /checkouts (rail=card) returned 201 and its
 * card.payment_url 303-redirected to meldcrypto.com showing the dead-link
 * text. Everything on OUR side is correct (fresh payment, fresh URL,
 * fee_payer=business echoed, settings card_available=true), so the guard
 * below keeps customers off the broken partner page while crypto stays on:
 * the verdict is derived from the redirect trace, and the rails action
 * removes/restores the card rail via the documented PATCH /settings/checkout.
 */
export interface CardPartnerHealth {
  ok: boolean;
  checkedAt: number;
  detail: string;
}

/** Redirect-trace verdict: dead ONLY when the trace lands on Meld showing the dead-link text. */
export function cardPartnerVerdict(trace: { finalHost: string | null; deadLinkText: boolean }): CardPartnerHealth {
  const host = String(trace.finalHost || "").toLowerCase();
  const dead = host.includes("meldcrypto.com") && trace.deadLinkText === true;
  return dead
    ? { ok: false, checkedAt: Date.now(), detail: `card partner ${trace.finalHost} answers "no longer supported" (fresh checkout traced live)` }
    : { ok: true, checkedAt: Date.now(), detail: trace.finalHost ? `card partner page reachable (${trace.finalHost})` : "card partner page reachable" };
}

/** 10-minute probe TTL — how long a health verdict is trusted. */
export const CARD_PROBE_TTL_MS = 10 * 60 * 1000;

/**
 * Rails action from the health verdict: hide the dead card option from the
 * hosted checkout while the partner is broken (only if WE removed it — the
 * owner's own dashboard choice is never overridden), restore it on recovery.
 */
export function nextRailsAction(rails: string[] | null, health: CardPartnerHealth, removedByUs: boolean): "remove-card" | "restore-card" | "none" {
  const hasCard = Array.isArray(rails) && rails.includes("card");
  if (!health.ok && hasCard) return "remove-card";
  if (health.ok && removedByUs) return "restore-card";
  return "none";
}

/** Documented accepted_rails values (crypto is mandatory; card is the toggle). */
export const RAILS_CRYPTO_ONLY = ["crypto"];
export const RAILS_CRYPTO_CARD = ["crypto", "card"];

/**
 * PHASE 98.5 — owner-override decision for the rails guard.
 *
 * Root cause this fixes: the P97 guard PATCHes accepted_rails whenever its
 * probe finds the card partner dead — which SILENTLY REVERTED the owner's
 * dashboard toggle every time they re-enabled Cards (the guard re-removed
 * the rail on the next probe cycle, a tug-of-war with the dashboard).
 *
 * Rules now:
 *  • ownerReenabled — the provider reports a card rail we did not record as
 *    enabled ourselves (live rails gained "card" while our cached rails
 *    lacked it): the owner's explicit dashboard choice. The guard stands
 *    down from provider writes PERMANENTLY (ownerOverride flag).
 *  • staleRemoval of ours heals once when the partner is verified healthy
 *    (restore the rail we removed), then stands down too.
 *  • While the partner is verified dead and no owner override exists, the
 *    P97 protection still applies (remove on dead, restore on recovery).
 */
export interface RailsGuardDecision {
  /** true → never PATCH the provider settings again; observe + record only */
  override: boolean;
  /** while overriding: heal OUR OWN removal once (provider rails lack the card the owner wants) */
  healPatchWithCard: boolean;
  /** the owner's re-enable was detected this cycle */
  ownerReenabled: boolean;
}

export function railsGuardDecision(
  rails: string[] | null,
  cachedRails: string[] | null,
  removedByUs: boolean,
  ownerOverride: boolean,
  verdictOk: boolean,
): RailsGuardDecision {
  const cardLive = Array.isArray(rails) && rails.includes("card");
  const cardInCache = Array.isArray(cachedRails) && cachedRails.includes("card");
  const ownerReenabled = cardLive && !cardInCache;
  const staleRemoval = removedByUs === true && !cardLive;
  const override = ownerOverride === true || ownerReenabled || (removedByUs && cardLive) || (staleRemoval && verdictOk === true);
  return {
    override,
    healPatchWithCard: override && !cardLive,
    ownerReenabled,
  };
}
