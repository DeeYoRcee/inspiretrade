/**
 * P115 — defensive extraction of the PROVIDER'S OWN rejection reason from a
 * create-checkout / create-link response body, so the owner and the customer
 * see WHY a payment request was rejected (invalid key, amount below the
 * provider minimum, email rules, availability…) instead of a bare
 * "rejected the request".
 *
 * Safety rules: strings only, length-capped, obvious credential-shaped
 * material is never echoed (the provider should not send any, but defense
 * in depth costs nothing).
 */
export function providerErrorText(data: unknown): string | null {
  const d = data && typeof data === "object" ? (data as Record<string, any>) : {};
  const candidates = [
    d.error?.message, d.error, d.message, d.detail, d.reason,
    d.data?.message, d.data?.error?.message, d.data?.error,
  ];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim()) {
      const t = c.trim().slice(0, 160);
      // never echo anything that looks like key material
      if (/^(sk_|whsec_|rx_live_|Bearer\s)/i.test(t)) return null;
      return t;
    }
  }
  return null;
}

/**
 * P117 (owner) — turn a provider rejection into the message the CUSTOMER
 * should see. Cloudflare-class 5xx answers (500–530: the owner's screenshot
 * showed "HTTP 530" while 402pay's origin was briefly down — the same probe
 * succeeded minutes later) mean the provider's server is temporarily
 * unreachable: the customer needs a retry hint, not a bare code or an
 * implication their request was "rejected". Real 4xx rejections keep the
 * provider's own reason.
 */
export function friendlyProviderError(provider: string, status: number, detail: string | null): string {
  if (status >= 500) {
    return `${provider} is temporarily unreachable (HTTP ${status}) — this is the provider's server, not your account. Please try again in a few minutes.`;
  }
  return `${provider} rejected the payment request: ${detail || `HTTP ${status}`}`;
}
