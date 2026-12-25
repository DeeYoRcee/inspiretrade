/**
 * PHASE 101 — Partner Program client API (Account → Partner section).
 * Thin authedFetch wrappers over /api/referral?action=partner-*. All money
 * facts (balances, commissions, statuses) are server-authoritative — the
 * client only displays them.
 */
import { authedFetch } from "./api";

export interface PartnerChannel {
  platform: string;
  username: string;
  url: string;
  audience: number;
}

export interface PartnerCommissionRow {
  createdAt: number;
  kind: string | null;
  priceUsd: number;
  pct: number;
  amountUsd: number;
  status: "pending" | "available" | "reversed" | "paid";
  currency: string;
}

export interface PartnerWithdrawalRow {
  id: string;
  amount: number;
  method: string;
  methodLabel: string;
  status: "pending" | "paid" | "rejected";
  at: number;
  reviewedAt: number | null;
}

/** P181 — a saved promo banner row (content-addressed public media). */
export interface PartnerBannerRow {
  hash: string;
  code: string;
  template: string;
  seed: number;
  /** P184 — AI generations carry the composition variant + ad format too */
  variant?: number;
  format?: string;
  bytes: number;
  at: number;
  url: string;
}

export interface PartnerInfo {
  ok: true;
  status: "pending" | "approved" | "rejected" | "suspended" | null;
  application: {
    name: string;
    country: string;
    channels: PartnerChannel[];
    description: string;
    appliedAt: number;
    reviewedAt: number | null;
    rejectionReason: string | null;
    canReapply: boolean;
  } | null;
  referralCode: string | null;
  referralLink: string | null;
  /** P175 — the partner's CUSTOM promo code (null until they create one). */
  promoCode: string | null;
  commissionPct: number;
  stats: { clicks: number; registered: number; purchases: number; promoRegistrations: number; promoPurchases: number; promoVolumeUsd: number } | null;
  balances: { pending: number; available: number; paid: number; reversed: number; total: number } | null;
  minWithdrawUsd: number;
  commissions: PartnerCommissionRow[];
  withdrawals: PartnerWithdrawalRow[];
  /** P181 — the partner's saved promo banners (newest first). */
  banners: PartnerBannerRow[];
}

export function fetchPartnerInfo() {
  return authedFetch<PartnerInfo>("/api/referral?action=partner-info");
}

export function submitPartnerApplication(payload: {
  name: string;
  country: string;
  description: string;
  channels: PartnerChannel[];
}) {
  return authedFetch<{ ok: true; status: string }>("/api/referral?action=partner-apply", payload);
}

export function requestPartnerWithdrawal(payload: { amount: number; method: string; details: string }) {
  return authedFetch<{ ok: true; request: { id: string } }>("/api/referral?action=partner-withdraw", payload);
}

/** Fire-and-forget click ping for a public ?ref=CODE landing (no auth). */
export function pingPartnerClick(code: string): void {
  try {
    const url = `/api/referral?action=partner-click&code=${encodeURIComponent(code)}`;
    if (typeof navigator !== "undefined" && "sendBeacon" in navigator) {
      navigator.sendBeacon(url);
    } else {
      void fetch(url, { keepalive: true }).catch(() => {});
    }
  } catch {
    // best-effort — a lost click ping never breaks the landing
  }
}

// ---------------------------------------------------------------------------
// P175 — custom partner promo codes
// ---------------------------------------------------------------------------

export interface PromoCheckResult {
  ok: true;
  valid: boolean;
  error?: string;
  kind?: "partner-promo" | "partner-link" | "referral";
  name?: string | null;
}

/**
 * PUBLIC availability check for the registration form / promo editor — runs
 * BEFORE authentication, so it is a plain fetch (no auth header). The server
 * endpoint is read-only and can never write attribution.
 */
export async function checkPromoCode(code: string): Promise<PromoCheckResult> {
  const res = await fetch(`/api/referral?action=promo-check&code=${encodeURIComponent(code)}`);
  if (!res.ok) throw new Error(`PROMO_CHECK_HTTP_${res.status}`);
  return (await res.json()) as PromoCheckResult;
}

/** Create or change the caller's custom promo code (approved partners only). */
export function setPartnerPromo(code: string) {
  return authedFetch<{ ok: true; code: string; changed: boolean }>("/api/referral?action=partner-promo-set", { code });
}

/** P181 — save a generated promo banner (own promo code only, server-checked).
 *  Content-addressed: re-saving the identical image is idempotent (same hash). */
export function savePartnerBanner(args: { code: string; template: string; seed: number; data: string }) {
  return authedFetch<{
    ok: true;
    banner: { hash: string; code: string; template: string; seed: number; mime: string; bytes: number; at: number; url: string };
  }>("/api/referral?action=partner-banner-save", args);
}

/** P184 (owner) — generate REAL AI banner artwork server-side. The artwork is
 *  painted from art-directed prompts (4 styles × 8 compositions × 3 formats),
 *  saved content-addressed immediately, and returned as a data URL for the
 *  instant preview — no second upload, no fake success on failure. */
export function generatePartnerBanner(args: { template: string; format: string }) {
  /* P186 R4 — ROOT-CAUSE FIX: the generation is a long AI job — the server
   * gives the provider up to 55s inside a 60s function budget, but this call
   * inherited the default 15s client timeout, so the UI showed
   * "Request timed out after 15000ms" while the banner was actually being
   * painted (it later appeared in Saved banners — the classic half-works
   * report). The client now waits the full function budget (58s) with no
   * retries (a retry would spend a second provider run for nothing). */
  return authedFetch<{
    ok: true;
    banner: { hash: string; code: string; template: string; seed: number; variant?: number; format?: string; mime: string; bytes: number; at: number; url: string };
    dataUrl: string;
  }>("/api/referral?action=partner-banner-generate", args, { timeoutMs: 58_000, retries: 0 });
}
