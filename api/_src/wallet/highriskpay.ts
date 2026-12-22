/**
 * PHASE 130 — HighRiskPay thin adapter (fetch + firebase HttpError only), the
 * twin of rampex.ts / pay402.ts. Fail-closed: without HIGHRISK_PAY_API_KEY +
 * HIGHRISK_PAY_WEBHOOK_SECRET every call throws PAYMENT_UNAVAILABLE and the
 * existing rails keep working untouched. `fetchImpl` exists ONLY for
 * automated tests (mocked responses — the real fetch is never invoked from
 * tests, no live invoices can be created from the test suite).
 */
import { HttpError } from "../lib/firebase.ts";
import {
  readHighRiskPayConfig, buildInvoiceRequest, parseInvoiceResponse, parseInvoiceStatus,
  type HighRiskPayConfig, type CreateInvoiceArgs, type ParsedInvoice,
} from "./highriskpay-core.ts";
import { providerErrorText, friendlyProviderError } from "./provider-error.ts";

export type FetchLike = typeof fetch;

const REQUEST_TIMEOUT_MS = 15_000;

export function highriskPayConfigured(): boolean {
  return readHighRiskPayConfig() != null;
}

/**
 * Create a HighRiskPay invoice for `amountUsd` with our unique `reference`
 * (carried in metadata with uid + paymentId — echoed by the webhook and
 * cross-checked against the stored order). Returns { checkoutUrl, invoiceId,
 * mode, merchantAmountUsd } — the CLIENT is never trusted: settlement happens
 * exclusively through the signature-verified invoice.paid webhook (+ an
 * optional GET /api/v1/invoices/{id} cross-check on the settlement path).
 */
export async function createHighRiskPayInvoice(
  args: { amountUsd: number; reference: string; paymentId: string; uid: string; description: string; successUrl: string; cancelUrl?: string },
  fetchImpl: FetchLike = fetch,
): Promise<{ checkoutUrl: string; invoiceId: string; mode: "live" | "test" | null; merchantAmountUsd: number | null }> {
  const cfg = readHighRiskPayConfig();
  if (!cfg) throw new HttpError(503, "PAYMENT_UNAVAILABLE", "Card payments are not configured yet — use the wallet balance or another payment method");
  const req = buildInvoiceRequest(cfg, args);
  let res: Response;
  try {
    res = await fetchImpl(req.url, { method: "POST", headers: req.headers, body: JSON.stringify(req.body), signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  } catch {
    throw new HttpError(502, "PAYMENT_PROVIDER_ERROR", "Payment provider is unreachable, try again shortly");
  }
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    // P115 pattern — surface the provider's own rejection reason (sanitized,
    // credential-shaped material never echoed) instead of a bare "rejected".
    const detail = providerErrorText(data) || `HTTP ${res.status}`;
    try {
      const { logLedger } = await import("../lib/firebase.ts");
      void logLedger({ type: "payment_provider_rejected", provider: "highriskpay", status: res.status, detail, reference: String(args.reference) });
    } catch { /* audit is best-effort */ }
    throw new HttpError(502, "PAYMENT_PROVIDER_ERROR", friendlyProviderError("HighRiskPay", res.status, detail));
  }
  const parsed = parseInvoiceResponse(data);
  if (!parsed.checkoutUrl || !parsed.invoiceId) {
    throw new HttpError(502, "PAYMENT_PROVIDER_ERROR", "Payment provider returned no checkout URL");
  }
  return { checkoutUrl: parsed.checkoutUrl, invoiceId: parsed.invoiceId, mode: parsed.mode, merchantAmountUsd: parsed.merchantAmountUsd };
}

/**
 * Trusted server-side status cross-check for a created invoice (used on the
 * settlement path to confirm a verified webhook against the provider, and by
 * the admin probe). Unreachable / malformed provider answers degrade to
 * `null` — the caller must then rely on the verified webhook evidence alone
 * (never on absence).
 */
export async function fetchHighRiskPayInvoice(
  invoiceId: string,
  fetchImpl: FetchLike = fetch,
): Promise<{ status: "paid" | "pending" | "expired"; amountUsd: number | null; merchantAmountUsd: number | null; currency: string | null; mode: "live" | "test" | null } | null> {
  const cfg = readHighRiskPayConfig();
  if (!cfg || !invoiceId) return null;
  try {
    const res = await fetchImpl(`${cfg.apiUrl}/api/v1/invoices/${encodeURIComponent(String(invoiceId))}`, {
      headers: { authorization: `Bearer ${cfg.apiKey}`, accept: "application/json" },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    if (!data) return null;
    const st = parseInvoiceStatus(data);
    return { status: st.status, amountUsd: st.amountUsd, merchantAmountUsd: st.merchantAmountUsd, currency: st.currency, mode: st.mode };
  } catch {
    return null;
  }
}

export type { HighRiskPayConfig, ParsedInvoice };
