/**
 * P75 — 402pay thin adapter (fetch + firebase HttpError only). Fail-closed:
 * without PAY402_API_KEY / PAY402_API_URL / PAY402_WEBHOOK_SECRET every call
 * throws PAYMENT_UNAVAILABLE and the manual-request paths keep working.
 * All contract-specific shapes live in pay402-core.ts.
 */
import { HttpError } from "../lib/firebase";
import {
  readPay402Config, buildCheckoutRequest, parseCheckoutResponse,
} from "./pay402-core";

export function pay402Configured(): boolean {
  return readPay402Config() != null;
}

/**
 * Create a hosted checkout for `amountUsd` with our unique `reference`.
 * Returns { checkoutUrl, providerPaymentId } — the CLIENT is never trusted:
 * settlement happens exclusively through the verified webhook.
 */
export async function createCheckout(args: {
  amountUsd: number;
  reference: string;
  description: string;
  redirectUrl: string;
  metadata: Record<string, string>;
}): Promise<{ checkoutUrl: string; providerPaymentId: string | null }> {
  const cfg = readPay402Config();
  if (!cfg) throw new HttpError(503, "PAYMENT_UNAVAILABLE", "Card payments are not configured yet — use the manual request or the wallet balance");
  const req = buildCheckoutRequest(cfg, args);
  let res: Response;
  try {
    res = await fetch(req.url, { method: "POST", headers: req.headers, body: JSON.stringify(req.body) });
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
    throw new HttpError(res.status === 401 || res.status === 403 ? 502 : res.status, "PAYMENT_PROVIDER_ERROR", "Payment provider rejected the request");
  }
  const parsed = parseCheckoutResponse(data);
  if (!parsed.checkoutUrl) {
    throw new HttpError(502, "PAYMENT_PROVIDER_ERROR", "Payment provider returned no checkout URL");
  }
  return { checkoutUrl: parsed.checkoutUrl, providerPaymentId: parsed.paymentId };
}
