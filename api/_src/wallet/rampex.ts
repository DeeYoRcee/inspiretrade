/**
 * P113 — Rampex thin adapter (fetch + firebase HttpError only), the twin of
 * pay402.ts. Fail-closed: without RAMPEX_API_KEY + RAMPEX_WEBHOOK_SECRET every
 * call throws PAYMENT_UNAVAILABLE and the existing rails keep working.
 * `fetchImpl` exists ONLY for automated tests (mocked responses — the real
 * fetch is never invoked from tests, no live payments can be created).
 */
import { HttpError } from "../lib/firebase.ts";
import {
  readRampexConfig, buildCreateLinkRequest, parseCreateLinkResponse,
  parsePaymentStatus, parseProviderStatus,
  type RampexConfig, type CreateLinkArgs,
} from "./rampex-core.ts";
import { providerErrorText, friendlyProviderError } from "./provider-error.ts";

export type FetchLike = typeof fetch;

const REQUEST_TIMEOUT_MS = 15_000;

export function rampexConfigured(): boolean {
  return readRampexConfig() != null;
}

/**
 * Create a Rampex hosted-checkout link for `amountUsd` with our unique
 * `reference` (sent as the documented order_id and echoed by every webhook).
 * Returns { checkoutUrl, linkId } — the CLIENT is never trusted: settlement
 * happens exclusively through the signature-verified webhook (+ an optional
 * /api-get-payment-status cross-check on the settlement path).
 */
export async function createRampexLink(
  args: { amountUsd: number; reference: string; description: string; email: string },
  fetchImpl: FetchLike = fetch,
): Promise<{ checkoutUrl: string; linkId: string }> {
  const cfg = readRampexConfig();
  if (!cfg) throw new HttpError(503, "PAYMENT_UNAVAILABLE", "Rampex is not configured yet — use the wallet balance or another payment method");
  const req = buildCreateLinkRequest(cfg, { ...args, customerEmail: args.email });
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
    // P115 — surface the provider's own rejection reason (sanitized): a bare
    // "rejected the request" used to hide WHY a checkout failed (minimum
    // amounts, email rules, provider availability…), leaving the customer
    // and the owner with nothing actionable.
    const detail = providerErrorText(data) || `HTTP ${res.status}`;
    throw new HttpError(502, "PAYMENT_PROVIDER_ERROR", friendlyProviderError("Rampex", res.status, detail));
  }
  const parsed = parseCreateLinkResponse(data);
  if (!parsed.checkoutUrl || !parsed.linkId) {
    throw new HttpError(502, "PAYMENT_PROVIDER_ERROR", "Payment provider returned no checkout URL");
  }
  return { checkoutUrl: parsed.checkoutUrl, linkId: parsed.linkId };
}

/**
 * Trusted server-side status cross-check for a created link (used on the
 * settlement path to confirm a completed webhook against the provider).
 * Unreachable / malformed provider answers degrade to `null` — the caller
 * must then rely on the verified webhook evidence alone (never on absence).
 */
export async function fetchRampexStatus(
  linkId: string,
  fetchImpl: FetchLike = fetch,
): Promise<{ status: "paid" | "pending" | "expired"; amountUsd: number | null; currency: string | null; paidAt: string | null } | null> {
  const cfg = readRampexConfig();
  if (!cfg || !linkId) return null;
  try {
    const res = await fetchImpl(`${cfg.apiUrl}/api-get-payment-status?link_id=${encodeURIComponent(String(linkId))}`, {
      headers: { "X-API-Key": cfg.apiKey },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    if (!data) return null;
    const st = parsePaymentStatus(data);
    return { status: st.status, amountUsd: st.amountUsd, currency: st.currency, paidAt: st.paidAt };
  } catch {
    return null;
  }
}

/** PUBLIC provider availability (no key; ~5 min cache documented). */
export async function fetchRampexProviderStatus(
  fetchImpl: FetchLike = fetch,
): Promise<ReturnType<typeof parseProviderStatus> | null> {
  const cfg = readRampexConfig();
  if (!cfg) return null;
  try {
    const res = await fetchImpl(`${cfg.apiUrl}/provider-status`, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    if (!data) return null;
    return parseProviderStatus(data);
  } catch {
    return null;
  }
}

export type { RampexConfig };
