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
