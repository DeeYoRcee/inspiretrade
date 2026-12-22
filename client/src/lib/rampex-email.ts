/**
 * P113.4 — client-side mirror of the server's isValidCustomerEmail
 * (api/_src/wallet/rampex-core.ts). The server ALWAYS re-validates and
 * refuses (400 PAYMENT_EMAIL_REQUIRED) an empty/malformed value — this
 * mirror only guides the input before the request is sent.
 */
export const RAMEPX_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidRampexEmail(email: string): boolean {
  const v = String(email || "").trim();
  return RAMEPX_EMAIL_RE.test(v) && v.length <= 320;
}
