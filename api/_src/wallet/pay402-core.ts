/**
 * P75 — 402pay integration CORE (pure: node:crypto + plain data — NO firebase
 * imports so the unit tests can exercise the signature verification and
 * payload normalization directly with mocks; no real payments are ever made).
 *
 * IMPORTANT — contract status: the project holds NO 402pay documentation and
 * NO credentials in-repo (env names only, configured in the Vercel dashboard).
 * This module implements the standard hosted-checkout + signed-webhook
 * pattern (mirrors the proven Whop rail): server-created checkout with a
 * unique reference, HMAC-SHA256 webhook verification over the raw body with a
 * constant-time compare, idempotent settlement keyed by the provider payment
 * id. Everything provider-specific (field names, header name, endpoint path)
 * is normalized in ONE place — when the owner's real 402pay contract is
 * confirmed, adapt `normalizeWebhookEvent` / `buildCheckoutRequest` only.
 * Without the env configuration every call fails closed (503) — nothing can
 * be activated by merely reaching a success URL.
 */
import crypto from "crypto";

export interface Pay402Config {
  apiKey: string;
  apiUrl: string;
  webhookSecret: string;
}

/** Fail-closed config: all three values must exist or the rail stays off. */
export function readPay402Config(env: NodeJS.ProcessEnv = process.env): Pay402Config | null {
  const apiKey = String(env.PAY402_API_KEY || "");
  const apiUrl = String(env.PAY402_API_URL || "").replace(/\/+$/, "");
  const webhookSecret = String(env.PAY402_WEBHOOK_SECRET || "");
  if (!apiKey || !apiUrl || !webhookSecret) return null;
  return { apiKey, apiUrl, webhookSecret };
}

/**
 * HMAC-SHA256 over the EXACT raw body, hex-encoded, constant-time compare.
 * Accepts `bare-hex` and `sha256=<hex>` header forms and a comma-separated
 * multi-signature list (first matching wins).
 */
export function verifyWebhookSignature(rawBody: string, signatureHeader: string | undefined, secret: string): boolean {
  if (!rawBody || !signatureHeader || !secret) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  const provided = String(signatureHeader).toLowerCase();
  for (const candidate of provided.split(",")) {
    const hex = candidate.trim().replace(/^sha256=/, "");
    if (!/^[a-f0-9]{64}$/.test(hex)) continue;
    const a = Buffer.from(hex, "hex");
    const b = Buffer.from(expected, "hex");
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) return true;
  }
  return false;
}

export interface NormalizedWebhookEvent {
  status: "paid" | "pending" | "failed";
  /** our unique reference (sent at checkout creation; echoed back) */
  reference: string;
  /** provider's own payment/transaction id — settlement idempotency key */
  paymentId: string;
  amountUsd: number | null;
  raw: any;
}

const PAID_STATUSES = new Set(["paid", "success", "succeeded", "completed", "confirmed", "settled"]);
const FAILED_STATUSES = new Set(["failed", "expired", "canceled", "cancelled", "rejected", "declined"]);

/**
 * Defensive payload normalization — maps the common field spellings to one
 * shape. Unknown payloads normalize with status "failed" (never "paid"), so a
 * contract mismatch CANNOT credit a balance.
 */
export function normalizeWebhookEvent(body: any): NormalizedWebhookEvent {
  const b = body && typeof body === "object" ? body : {};
  const data = b.data && typeof b.data === "object" ? b.data : b;
  const statusRaw = String(b.status || b.event || data.status || "").toLowerCase().trim();
  // "payment.paid" style event names → use the suffix after the dot
  const statusLeaf = statusRaw.includes(".") ? statusRaw.split(".").pop()! : statusRaw;
  let status: NormalizedWebhookEvent["status"] = "failed";
  if (PAID_STATUSES.has(statusLeaf)) status = "paid";
  else if (FAILED_STATUSES.has(statusLeaf)) status = "failed";
  else if (["pending", "processing", "created", "waiting"].includes(statusLeaf)) status = "pending";
  const reference = String(data.reference || data.orderReference || data.order_reference || b.reference || data.orderId || b.order_id || "");
  const paymentId = String(data.paymentId || data.payment_id || data.transactionId || data.txId || data.id || "");
  const amountRaw = data.amountUsd ?? data.amount_usd ?? data.amount ?? data.total;
  const amountUsd = Number.isFinite(Number(amountRaw)) ? Number(amountRaw) : null;
  return { status, reference, paymentId, amountUsd, raw: body };
}

export interface CheckoutRequest {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

/** Server-side checkout creation request (caller performs the fetch). */
export function buildCheckoutRequest(cfg: Pay402Config, args: {
  amountUsd: number;
  reference: string;
  description: string;
  redirectUrl: string;
  metadata: Record<string, string>;
}): CheckoutRequest {
  return {
    url: `${cfg.apiUrl}/checkout`,
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
      "Content-Type": "application/json",
    },
    body: {
      amount: Math.round(args.amountUsd * 100) / 100,
      currency: "USD",
      reference: args.reference,
      description: String(args.description).slice(0, 200),
      redirectUrl: args.redirectUrl,
      metadata: args.metadata,
    },
  };
}

/** Defensive checkout response parse (checkoutUrl|url|paymentUrl|data.*). */
export function parseCheckoutResponse(data: any): { checkoutUrl: string | null; paymentId: string | null } {
  const d = data && typeof data === "object" ? data : {};
  const inner = d.data && typeof d.data === "object" ? d.data : d;
  const checkoutUrl = inner.checkoutUrl || inner.checkout_url || inner.url || inner.paymentUrl || inner.payment_url || null;
  const paymentId = inner.paymentId || inner.payment_id || inner.id || inner.transactionId || null;
  return {
    checkoutUrl: typeof checkoutUrl === "string" && /^https?:\/\//i.test(checkoutUrl) ? checkoutUrl : null,
    paymentId: paymentId == null ? null : String(paymentId),
  };
}

/** Unique settlement reference (server-generated, auditable). */
export function makePaymentReference(prefix: "DEP" | "PROP"): string {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
}
