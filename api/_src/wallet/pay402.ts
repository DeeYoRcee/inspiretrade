/**
 * P76 — 402pay thin adapter (fetch + firebase HttpError only), verified
 * against the official docs: POST {api}/payments with a Bearer secret key,
 * decimal-string amount, success_url redirect; settlement exclusively via the
 * Standard-Webhooks signed webhook. Fail-closed: without PAY402_SECRET_KEY
 * (or the P75 alias PAY402_API_KEY) + PAY402_WEBHOOK_SECRET every call throws
 * PAYMENT_UNAVAILABLE and the manual-request paths keep working.
 */
import { HttpError, logLedger } from "../lib/firebase";
import {
  readPay402Config, buildCheckoutRequest, parseCheckoutResponse, parseFeeFacts,
  type ProviderFeeFacts,
} from "./pay402-core";

export function pay402Configured(): boolean {
  return readPay402Config() != null;
}

/**
 * Create a 402pay payment for `amountUsd` with our unique `reference`.
 * Returns { checkoutUrl, providerPaymentId, feeFacts } — the CLIENT is never
 * trusted: settlement happens exclusively through the verified webhook.
 * 402pay's own reference idempotency additionally guarantees a retried create
 * never makes a second live payment for the same reference. feeFacts carries
 * what the provider REPORTED (fee_payer echo, fee rates) — recorded verbatim,
 * never invented locally.
 */
export async function createCheckout(args: {
  amountUsd: number;
  reference: string;
  description: string;
  successUrl: string;
  cancelUrl?: string;
  metadata: Record<string, string>;
}): Promise<{ checkoutUrl: string; providerPaymentId: string | null; feeFacts: ProviderFeeFacts }> {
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
  const feeFacts = parseFeeFacts(data?.data ?? data);
  // P90 §2 — the CREATE response echoes the payer the provider will use. If
  // it is not "business", the requested arrangement is unsupported on this
  // route/account — record the fact (auditable, no secrets) instead of
  // silently falling back to customer-paid fees. The checkout still opens:
  // the webhook settlement evidence is the authoritative record.
  if (feeFacts.feePayer && feeFacts.feePayer !== "business") {
    try {
      await logLedger({
        type: "fee_payer_echo_create", reference: String(args.reference),
        paymentId: parsed.paymentId, feePayerEcho: feeFacts.feePayer,
        customerFee: feeFacts.customerFee, provider: "402pay",
      });
    } catch { /* audit is best-effort — never block a checkout on it */ }
  }
  return { checkoutUrl: parsed.checkoutUrl, providerPaymentId: parsed.paymentId, feeFacts };
}
