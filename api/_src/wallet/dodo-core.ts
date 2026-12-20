/**
 * P192 R12 — DODO PAYMENTS (the "Card" rail) — server core.
 *
 * Facts verified against the official Dodo Payments documentation
 * (docs.dodopayments.com, fetched 2026-12-20):
 *   · API base: `https://live.dodopayments.com` (live) /
 *     `https://test.dodopayments.com` (test), bearer auth
 *     (`Authorization: Bearer <DODO_PAYMENTS_API_KEY>`).
 *   · Checkout session: `POST /checkouts` with `product_cart:
 *     [{product_id, quantity, amount}]` — `amount` is the unit price in the
 *     SMALLEST currency unit (cents for USD) and is honoured when the product
 *     has Pay-What-You-Want enabled; the response carries
 *     `{ session_id, checkout_url }` and the session accepts `metadata` and
 *     `return_url`.
 *   · Webhooks: Standard Webhooks signing — headers `webhook-id`,
 *     `webhook-timestamp`, `webhook-signature` (v1,<base64 HMAC-SHA256 of
 *     "{id}.{timestamp}.{raw body}" with the whsec_ signing secret), raw
 *     body required. Payload: `{ type, timestamp, data: {payment…} }`;
 *     `payment.succeeded` / `payment.failed` (and cancelled) are real event
 *     types; unknown types must never credit anything.
 *
 * This module deliberately reuses the 402pay machinery wherever it is
 * provider-agnostic: `verifyWebhookSignature` (Standard Webhooks) and
 * `settle402Event` (reference→payment lookup, currency/amount guards,
 * exclusive settlement claim, exactly-once credit / fulfillment).
 */
import { verifyWebhookSignature, type NormalizedWebhookEvent } from "./pay402-core.ts";

export interface DodoConfig {
  apiKey: string;
  webhookSecret: string;
  productId: string;
  base: string;
  env: string;
}

/** exact missing-variable diagnostic (P189 R3 pattern) — fail CLOSED */
export function dodoConfigMissing(): string | null {
  const missing: string[] = [];
  if (!process.env.DODO_PAYMENTS_API_KEY) missing.push("DODO_PAYMENTS_API_KEY");
  if (!process.env.DODO_PAYMENTS_WEBHOOK_KEY) missing.push("DODO_PAYMENTS_WEBHOOK_KEY");
  if (!process.env.DODO_PRODUCT_ID) missing.push("DODO_PRODUCT_ID (a one-time product with Pay-What-You-Want enabled)");
  return missing.length ? `Dodo Payments provider requires ${missing.join(", ")} on this deployment` : null;
}

export function readDodoConfig(): DodoConfig | null {
  if (dodoConfigMissing()) return null;
  const env = String(process.env.DODO_PAYMENTS_ENVIRONMENT || "live_mode").trim();
  const base = env === "test_mode"
    ? "https://test.dodopayments.com"
    : "https://live.dodopayments.com";
  return {
    apiKey: String(process.env.DODO_PAYMENTS_API_KEY),
    webhookSecret: String(process.env.DODO_PAYMENTS_WEBHOOK_KEY),
    productId: String(process.env.DODO_PRODUCT_ID),
    base,
    env,
  };
}

export function dodoConfigured(): boolean {
  return readDodoConfig() != null;
}

export interface DodoCheckoutSession {
  sessionId: string;
  checkoutUrl: string;
}

/** Create a Dodo checkout session for an exact USD amount (cents on the wire). */
export async function createDodoCheckoutSession(args: {
  amountUsd: number;
  metadata: Record<string, string>;
  returnUrl: string;
}): Promise<DodoCheckoutSession> {
  const cfg = readDodoConfig();
  const missing = dodoConfigMissing();
  if (!cfg || missing) {
    throw Object.assign(new Error(missing || "Dodo Payments is not configured"), { statusCode: 503, code: "PAYMENT_UNAVAILABLE" });
  }
  const amountCents = Math.round(Number(args.amountUsd) * 100);
  if (!Number.isFinite(amountCents) || amountCents <= 0) {
    throw Object.assign(new Error("Invalid checkout amount"), { statusCode: 400, code: "INVALID_AMOUNT" });
  }
  // POST /checkouts — the documented fields only: product_cart (PWYW amount
  // override in cents), return_url, metadata, billing_currency pinned to USD.
  const res = await fetch(`${cfg.base}/checkouts`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      product_cart: [{ product_id: cfg.productId, quantity: 1, amount: amountCents }],
      return_url: args.returnUrl,
      metadata: args.metadata,
      billing_currency: "USD",
    }),
  });
  if (!res.ok) {
    // never echo secrets — status + a stable code only
    throw Object.assign(new Error(`Dodo checkout failed (${res.status})`), { statusCode: 502, code: "CHECKOUT_FAILED" });
  }
  const json: any = await res.json().catch(() => null);
  const checkoutUrl = typeof json?.checkout_url === "string" ? json.checkout_url : "";
  const sessionId = typeof json?.session_id === "string" ? json.session_id : "";
  if (!checkoutUrl) {
    throw Object.assign(new Error("Dodo checkout response had no checkout_url"), { statusCode: 502, code: "CHECKOUT_FAILED" });
  }
  return { sessionId, checkoutUrl };
}

const DODO_PAID_TYPES = new Set(["payment.succeeded"]);
const DODO_FAILED_TYPES = new Set(["payment.failed", "payment.cancelled", "payment.canceled", "payment.expired"]);

/** Map a verified Dodo webhook payload onto the provider-agnostic settlement
 *  event shape (the 402pay NormalizedWebhookEvent) so `settle402Event` runs
 *  the exact same guards (currency, amount, claim, idempotency). */
export function normalizeDodoEvent(body: any): NormalizedWebhookEvent {
  const envelope = body && typeof body === "object" ? body : {};
  const data = envelope.data && typeof envelope.data === "object" ? envelope.data : {};
  const meta = data.metadata && typeof data.metadata === "object" ? data.metadata : {};
  const type = String(envelope.type || "").toLowerCase().trim();
  let status: NormalizedWebhookEvent["status"] = "pending";
  if (DODO_PAID_TYPES.has(type)) status = "paid";
  else if (DODO_FAILED_TYPES.has(type)) status = "failed";
  const statusField = String(data.status || "").toLowerCase();
  if (statusField === "succeeded" || statusField === "completed") status = "paid";
  else if (["failed", "cancelled", "canceled", "expired"].includes(statusField)) status = "failed";
  const totalCents = Number(data.total_amount);
  return {
    status,
    // our internal reference travels in the checkout metadata
    reference: String(meta.reference || ""),
    paymentId: String(data.payment_id || data.id || ""),
    amountUsd: Number.isFinite(totalCents) ? Math.round(totalCents) / 100 : null,
    currency: String(data.currency || "").toUpperCase() || null,
    // Dodo never reports the 402pay overpaid/fee reporting block
    overpaidUsd: null,
    feeFacts: { feePayer: null, providerFeeUsd: null, transactionFeeUsd: null, netSettlementUsd: null },
    provider: "dodo",
    eventId: String(envelope.id || data.payment_id || ""),
    raw: envelope,
  } as unknown as NormalizedWebhookEvent;
}

export { verifyWebhookSignature };
