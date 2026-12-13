/**
 * PHASE 130 — HighRiskPay payment gateway CORE (pure module: node:crypto +
 * plain data — NO firebase imports), the architectural twin of rampex-core.ts.
 *
 * VERIFIED CONTRACT (2026-12-08, from the OFFICIAL sources only):
 *  • the official Node/TS SDK `@highriskpay/sdk` 0.1.0 — its dist/index.js +
 *    index.d.ts fetched from
 *    https://highriskpay.top/downloads/highriskpay-sdk-0.1.0.tgz and used as
 *    the authoritative machine-readable contract (the same surface every
 *    official plugin uses);
 *  • https://highriskpay.top/integrations/rest-api (REST guide);
 *  • https://highriskpay.top/products/payment-api (API product page);
 *  • https://highriskpay.top/pricing (plan gating);
 *  • https://highriskpay.top/products/hosted-checkout (card support).
 *
 *  • Auth:     `authorization: Bearer <key>` + json content-type/accept. The
 *              docs show both `hrp_live_…` (rest-api page) and `sk_live_…`
 *              (payment-api page) key shapes; the SDK is prefix-agnostic
 *              (Bearer over an opaque key) — BOTH are accepted, the prefix is
 *              never validated here.
 *  • Base URL: the SDK's ONLY default is `https://highriskpay.top` with paths
 *              under `/api/v1/…` — this resolves the docs conflict (the
 *              marketing pages' `https://api.highriskpay.top/v1/…` variant is
 *              used by NO official code). An env override is kept for
 *              white-label domains (the SDK's documented baseUrl override).
 *  • Create:   POST /api/v1/invoices
 *              { amount: "100.00" (decimal STRING, the SDK type), priceCurrency:
 *              "USD", description?, mode?: "live"|"test", ttlSeconds?,
 *              buyer?: { externalId?, email?, name? }, metadata?: Record<string,
 *              string>, successUrl?, cancelUrl? }
 *              → Invoice { id, merchantId, status, mode, amount, merchantAmount,
 *              priceCurrency, hostedUrl, expiresAt, depositAddresses,
 *              acceptedAssets, settlement?, payment?, metadata? }
 *              (invoice id = uuid; hostedUrl → https://highriskpay.top/checkout/…)
 *  • Status:   GET /api/v1/invoices/{id} → the same Invoice shape.
 *  • Refund:   POST /api/v1/invoices/{id}/refund { reason } (not used here —
 *              refunds are an owner decision, never automatic).
 *  • Webhook:  header `90to-signature` (the SDK README's exact header name).
 *              Stripe-style `t=<unix-seconds>,v1=<hex>`; signed content =
 *              `{t}.{rawBody}`; HMAC-SHA256 with the webhook secret, hex
 *              digest; ±300 s default timestamp tolerance; constant-time
 *              compare. The SDK additionally accepts a plain-hex fallback
 *              (HMAC over the raw body alone) when the header is not in
 *              `t=,v1=` form — mirrored exactly.
 *  • Events:   { id, type, created: number, data }. The engine sequence per
 *              the REST guide is invoice.confirmed → invoice.paid →
 *              invoice.settled; the SDK README's integration example credits
 *              on `type === "invoice.paid"` — that is THE documented credit
 *              point and the ONLY event that settles here. confirmed/settled
 *              are recorded for audit without crediting; every unknown event
 *              normalizes to "pending" (never to paid). Idempotent dedupe ids;
 *              8 retries with exponential backoff.
 *  • Test mode: create invoices with mode: "test" ("Test mode with
 *              deterministic simulated payments" — no card charge is possible
 *              on a test invoice). Production checkout creation NEVER sends a
 *              mode (the SDK README's live example omits it → live), and the
 *              returned invoice.mode is recorded + audited.
 *  • Cards:    the hosted checkout renders "Card, Apple Pay & bank — Visa,
 *              Mastercard, Apple/Google Pay and SEPA" (official product page);
 *              card payments route through licensed third-party on-ramp
 *              providers who perform buyer KYC.
 *  • ABSORB:   the buyer pays the invoice amount; processing fees are deducted
 *              from the merchant settlement (the Invoice.merchantAmount field
 *              carries the provider-reported net — recorded verbatim, never
 *              invented locally; /pricing calculator: $100 → rate −$10.00, gas
 *              −$0.01 → "You receive $89.99").
 *
 * P131 FORENSIC ADDENDUM (2026-12-08, verified live on the official public
 * demo checkout https://highriskpay.top/checkout): the engine's hosted
 * checkout renders the card interface as an embedded TRANSAK on-ramp
 * iframe. On the current environment that iframe URL carries an EMPTY
 * apiKey and points at the STAGING host (global-stg.transak.com); the
 * widget fails to load (HTTP 403 / refused to connect) and the checkout
 * effectively shows only the crypto rail: "Merchant receives … USDT ·
 * tron" + a TRON deposit address + status "awaiting_payment". There is NO
 * merchant-side or API-side parameter to force the card option (the SDK
 * surface is create/get/refund only). Card acquiring therefore requires
 * PROVIDER-SIDE activation (production Transak on-ramp + approval); the
 * page itself states "a live test needs production Transak + a real card".
 *
 * Fail-closed: without HIGHRISK_PAY_API_KEY + HIGHRISK_PAY_WEBHOOK_SECRET the
 * rail does not exist. Those are the exact names already provisioned in
 * Vercel for this phase (HIGHRISK_PAY_API_URL is an optional override).
 */
import crypto from "crypto";
import { amountsMatchUsd } from "../../../shared/wallet.ts";

/** The SDK's ONLY default base (dist/index.js: `baseUrl ?? 'https://highriskpay.top'`). */
export const HIGHRISK_PAY_API_BASE = "https://highriskpay.top";

export interface HighRiskPayConfig {
  apiKey: string;
  apiUrl: string;
  webhookSecret: string;
}

/** Fail-closed config: both secrets must exist or the rail stays off. */
export function readHighRiskPayConfig(env: NodeJS.ProcessEnv = process.env): HighRiskPayConfig | null {
  const apiKey = String(env.HIGHRISK_PAY_API_KEY || "");
  const apiUrl = String(env.HIGHRISK_PAY_API_URL || HIGHRISK_PAY_API_BASE).replace(/\/+$/, "");
  const webhookSecret = String(env.HIGHRISK_PAY_WEBHOOK_SECRET || "");
  if (!apiKey || !webhookSecret) return null;
  return { apiKey, apiUrl, webhookSecret };
}

/**
 * Verify the engine's webhook signature — an exact mirror of the official
 * SDK's HighRiskPay.verifyWebhook: Stripe-style `t=<ts>,v1=<hex>` over
 * `{t}.{rawBody}` (±tolerance seconds, default 300), constant-time compare,
 * plus the SDK's plain-hex fallback (HMAC over the raw body alone) when the
 * header is not in the t=,v1= form. An unverifiable delivery must never be
 * processed.
 */
export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  secret: string,
  toleranceSeconds = 300,
): boolean {
  if (!rawBody || !signatureHeader || !secret) return false;
  const header = String(signatureHeader).trim();
  if (!header) return false;
  if (header.startsWith("t=")) {
    // Stripe-style: `t=<ts>,v1=<hex>` (the SDK's exact parse)
    const parts: Record<string, string> = {};
    for (const p of header.split(",")) {
      const eq = p.indexOf("=");
      if (eq < 0) parts[p] = "";
      else parts[p.slice(0, eq)] = p.slice(eq + 1);
    }
    const t = parts.t;
    const v1 = parts.v1 ?? "";
    if (!t || !v1) return false;
    const now = Math.floor(Date.now() / 1000);
    if (Math.abs(now - Number(t)) > toleranceSeconds) return false;
    const expected = crypto.createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex");
    if (v1.length !== expected.length) return false;
    const a = Buffer.from(v1, "hex");
    const b = Buffer.from(expected, "hex");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  // Plain-hex fallback (the SDK's documented secondary form)
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  if (header.length !== expected.length) return false;
  const a = Buffer.from(header, "hex");
  const b = Buffer.from(expected, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export interface CreateInvoiceArgs {
  amountUsd: number;
  /** our unique settlement reference — carried in metadata (echoed back) */
  reference: string;
  /** our pending payment row id + the user id — the webhook match keys */
  paymentId: string;
  uid: string;
  description: string;
  successUrl: string;
  cancelUrl?: string;
}

export interface InvoiceRequest {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

/**
 * Server-side invoice creation request (caller performs the fetch). The body
 * contains ONLY documented SDK fields. amount is a decimal STRING with at
 * most two decimals (the SDK type is string); metadata carries our
 * uid/paymentId/reference echo keys; the customer pays the invoice amount
 * exactly (ABSORB — fees are the provider's, deducted from settlement).
 */
export function buildInvoiceRequest(cfg: HighRiskPayConfig, args: CreateInvoiceArgs): InvoiceRequest {
  return {
    url: `${cfg.apiUrl}/api/v1/invoices`,
    headers: {
      authorization: `Bearer ${cfg.apiKey}`,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: {
      amount: (Math.round(args.amountUsd * 100) / 100).toFixed(2),
      priceCurrency: "USD",
      description: String(args.description).slice(0, 300),
      buyer: { externalId: String(args.uid).slice(0, 128) },
      metadata: {
        uid: String(args.uid).slice(0, 128),
        paymentId: String(args.paymentId).slice(0, 128),
        reference: String(args.reference).slice(0, 128),
      },
      successUrl: args.successUrl,
      ...(args.cancelUrl ? { cancelUrl: args.cancelUrl } : {}),
    },
  };
}

/** Defensive create/status response parse (documented Invoice shape). */
export interface ParsedInvoice {
  invoiceId: string | null;
  checkoutUrl: string | null;
  status: string | null;
  mode: "live" | "test" | null;
  amountUsd: number | null;
  merchantAmountUsd: number | null;
  expiresAt: string | null;
}

const numOrNull = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export function parseInvoiceResponse(data: any): ParsedInvoice {
  const d = data && typeof data === "object" ? data : {};
  const mode = d.mode === "test" ? "test" : d.mode === "live" ? "live" : null;
  return {
    invoiceId: typeof d.id === "string" && d.id ? d.id : null,
    checkoutUrl: typeof d.hostedUrl === "string" && /^https:\/\//i.test(d.hostedUrl) ? d.hostedUrl : null,
    status: typeof d.status === "string" ? d.status.toLowerCase() : null,
    mode,
    amountUsd: numOrNull(d.amount),
    merchantAmountUsd: numOrNull(d.merchantAmount),
    expiresAt: typeof d.expiresAt === "string" ? d.expiresAt : null,
  };
}

/**
 * Defensive GET /api/v1/invoices/{id} status parse. The status string enum is
 * NOT published as a formal table, so only the values implied by the
 * documented event machine are mapped: paid/settled → paid, expired →
 * expired, everything else → pending. Absence NEVER maps to paid.
 */
export function parseInvoiceStatus(data: any): { status: "paid" | "pending" | "expired"; amountUsd: number | null; merchantAmountUsd: number | null; currency: string | null; mode: "live" | "test" | null } {
  const d = data && typeof data === "object" ? data : {};
  const st = String(d.status || "").toLowerCase();
  return {
    status: st === "paid" || st === "settled" ? "paid" : st === "expired" ? "expired" : "pending",
    amountUsd: numOrNull(d.amount),
    merchantAmountUsd: numOrNull(d.merchantAmount),
    currency: typeof d.priceCurrency === "string" ? d.priceCurrency.toUpperCase() : null,
    mode: d.mode === "test" ? "test" : d.mode === "live" ? "live" : null,
  };
}

// ---------------------------------------------------------------------------
// Webhook payload normalization — the event envelope is documented
// ({ id, type, created, data }); the data object is the invoice (the SDK's
// README parses the event and branches on type, the REST guide's sequence is
// confirmed → paid → settled). Every field is optional; NOTHING maps to
// "paid" except the documented credit event invoice.paid.
// ---------------------------------------------------------------------------

export type HighRiskPayEventName = "invoice.paid" | "invoice.confirmed" | "invoice.settled" | "unknown";

export interface NormalizedHighRiskPayEvent {
  event: HighRiskPayEventName;
  /** paid = the documented credit event (invoice.paid) — everything else stays pending */
  status: "paid" | "pending" | "failed";
  invoiceId: string;
  amountUsd: number | null;
  currency: string | null;
  merchantAmountUsd: number | null;
  providerStatus: string | null;
  /** our metadata echo keys (uid / paymentId / reference) */
  uid: string | null;
  paymentId: string | null;
  reference: string | null;
  /** the envelope's idempotent dedupe id */
  eventId: string;
  raw: any;
}

const firstString = (...vals: unknown[]): string | null => {
  for (const v of vals) {
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return null;
};

/** deterministic event id: the documented envelope id, else a content hash —
 *  a retried delivery of the same event always yields the SAME id */
function hrpEventId(b: any, invoiceId: string, event: string): string {
  const id = firstString(b.id);
  if (id) return id.slice(0, 180);
  try {
    return `hash:${crypto.createHash("sha256").update(JSON.stringify(b)).digest("hex").slice(0, 48)}`;
  } catch {
    return `hash:${invoiceId}:${event}:${Date.now()}`.slice(0, 180);
  }
}

/** Defensive normalization of a SIGNATURE-VERIFIED HighRiskPay payload. */
export function normalizeWebhookEvent(body: any): NormalizedHighRiskPayEvent {
  const b = body && typeof body === "object" && !Array.isArray(body) ? body : {};
  const name = String(b.type || "").toLowerCase().trim();
  const event: HighRiskPayEventName =
    name === "invoice.paid" ? "invoice.paid"
    : name === "invoice.confirmed" ? "invoice.confirmed"
    : name === "invoice.settled" ? "invoice.settled"
    : "unknown";
  const data = b.data && typeof b.data === "object" && !Array.isArray(b.data) ? b.data : {};
  const meta = data.metadata && typeof data.metadata === "object" && !Array.isArray(data.metadata) ? data.metadata : {};
  const invoiceId = firstString(data.id, data.invoiceId, data.invoice?.id) || "";
  return {
    event,
    // ONLY the SDK README's documented credit event pays; everything else —
    // including the audit-stage confirmed/settled events — stays pending.
    status: event === "invoice.paid" ? "paid" : "pending",
    invoiceId,
    amountUsd: numOrNull(data.amount),
    currency: firstString(data.priceCurrency, data.currency)?.toUpperCase() || null,
    merchantAmountUsd: numOrNull(data.merchantAmount),
    providerStatus: typeof data.status === "string" ? data.status.toLowerCase() : null,
    uid: firstString(meta.uid, data.uid, data.buyer?.externalId),
    paymentId: firstString(meta.paymentId, data.paymentId),
    reference: firstString(meta.reference, data.reference),
    eventId: hrpEventId(b, invoiceId, name),
    raw: body,
  };
}

// ---------------------------------------------------------------------------
// Settlement decision (PURE — the RTDB layer in orders.ts is a thin wrapper,
// mirroring decideRampexSettlement). Only a verified invoice.paid event with
// a matching stored order, USD currency and the exact stored amount credits.
// ---------------------------------------------------------------------------

export interface HighRiskPayPaymentRowLike {
  status?: string;
  kind?: string;
  amountUsd?: number;
  uid?: string;
}

export type HighRiskPaySettleAction =
  | "ignored:no-reference"
  | "ignored:unknown-invoice"
  | "already-settled"
  | "mismatch-parked"
  | "currency-mismatch-parked"
  | "ignored:pending"
  | "deposit-credited"
  | "ignored:unknown-kind";

export interface HighRiskPaySettleDecision {
  action: HighRiskPaySettleAction;
  /** true → the RTDB layer must take the exclusive settleClaim BEFORE crediting */
  requiresExclusiveClaim: boolean;
  /** the payment status to persist on success (null = nothing to persist) */
  finalStatus: string | null;
}

export function decideHighRiskPaySettlement(
  event: NormalizedHighRiskPayEvent,
  payment: HighRiskPayPaymentRowLike | null,
): HighRiskPaySettleDecision {
  if (!payment) {
    // unknown invoice: parked for investigation upstream, nothing credited
    return { action: event.invoiceId || event.reference ? "ignored:unknown-invoice" : "ignored:no-reference", requiresExclusiveClaim: false, finalStatus: null };
  }
  if (payment.status === "paid") return { action: "already-settled", requiresExclusiveClaim: false, finalStatus: null };
  if (event.status !== "paid") return { action: "ignored:pending", requiresExclusiveClaim: false, finalStatus: null };

  if (event.currency != null && event.currency !== "USD") {
    return { action: "currency-mismatch-parked", requiresExclusiveClaim: false, finalStatus: "mismatch" };
  }
  const expected = Number(payment.amountUsd);
  if (event.amountUsd != null && !amountsMatchUsd(event.amountUsd, expected)) {
    return { action: "mismatch-parked", requiresExclusiveClaim: false, finalStatus: "mismatch" };
  }
  if (!Number.isFinite(expected) || expected <= 0) {
    return { action: "mismatch-parked", requiresExclusiveClaim: false, finalStatus: "mismatch" };
  }

  if (payment.kind === "deposit") {
    return { action: "deposit-credited", requiresExclusiveClaim: true, finalStatus: "paid" };
  }
  return { action: "ignored:unknown-kind", requiresExclusiveClaim: false, finalStatus: null };
}

/** RTDB path keys accept only [.$#[\]/]-free segments — a provider id is
 *  untrusted input even on a signed webhook (same sanitizer as Rampex). */
export function sanitizeInvoiceKey(invoiceId: string): string {
  return String(invoiceId).replace(/[.$#[\]/]/g, "_").slice(0, 180);
}
