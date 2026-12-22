/**
 * Client-side referral helpers.
 *
 * Flow: a visitor lands on `/?ref=CODE` → the code is captured into
 * localStorage (and cleaned from the URL) + an aggregate click ping is sent
 * (PHASE 101). After the visitor creates a NEW account (< 24h old) the
 * ReferralApplier posts it to /api/referral?action=apply, which records who
 * invited whom and credits the invited user 1 Inspire case (P90.4).
 *
 * PHASE 101 attribution rules:
 *  • the FIRST valid code wins — a later `?ref=` visit does NOT overwrite an
 *    existing stored attribution (no attribution hijacking via repeated links)
 *  • a stored click older than 30 days no longer attributes (window rule)
 *  • the stored row carries its capture time (it_ = initial timestamp)
 */

import { ATTRIBUTION_WINDOW_MS, shouldAttemptReferralApply } from "../../../shared/referral";

const REF_KEY = "inspire_ref";
const CODE_RE = /^[A-Za-z0-9]{4,10}$/;

function readStored(): { code: string; at: number } | null {
  try {
    const raw = localStorage.getItem(REF_KEY);
    if (!raw) return null;
    // legacy rows were plain strings — keep their attribution (capture time unknown → no window expiry)
    if (!raw.startsWith("{")) {
      const legacy = raw.trim().toUpperCase();
      return CODE_RE.test(legacy) ? { code: legacy, at: 0 } : null;
    }
    const parsed = JSON.parse(raw) as { code?: string; at?: number; it?: number };
    const code = String(parsed?.code || "");
    if (!CODE_RE.test(code)) return null;
    const at = Number(parsed?.at || parsed?.it || 0);
    return { code: code.toUpperCase(), at };
  } catch {
    return null;
  }
}

/** Read ?ref=CODE from the URL into localStorage (once, on app mount). */
export function captureRefFromUrl(): void {
  try {
    const params = new URLSearchParams(window.location.search);
    const refCode = params.get("ref");
    if (!refCode || !CODE_RE.test(refCode)) return;
    const code = refCode.toUpperCase();
    // PHASE 101 — first valid attribution wins; an existing stored code is
    // never overwritten by a later visit (anti-hijack)
    const existing = readStored();
    if (existing?.code) return;
    localStorage.setItem(REF_KEY, JSON.stringify({ code, at: Date.now() }));
    // PHASE 101 — aggregate click ping (fire-and-forget, no PII)
    import("@/lib/partner-api").then((m) => m.pingPartnerClick(code)).catch(() => {});
    params.delete("ref");
    const qs = params.toString();
    window.history.replaceState({}, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
  } catch {
    // private mode / storage disabled — referral silently unavailable
  }
}

/** Read the stored referral WITHOUT touching it: { code, clickedAt }. */
export function peekStoredRef(): { code: string; clickedAt: number | null } | null {
  try {
    const stored = readStored();
    if (!stored) return null;
    return { code: stored.code, clickedAt: stored.at > 0 ? stored.at : null };
  } catch {
    return null;
  }
}

/** Take the stored referral code out of localStorage (leaves it on failure). */
export function popStoredRef(): string | null {
  try {
    const stored = readStored();
    if (!stored) return null;
    // 30-day window: an expired stored click no longer attributes
    if (stored.at > 0 && Date.now() - stored.at > ATTRIBUTION_WINDOW_MS) {
      localStorage.removeItem(REF_KEY);
      return null;
    }
    return stored.code;
  } catch {
    return null;
  }
}

/**
 * PHASE 101.1 — should this account claim the stored referral? The window is
 * measured on the ACCOUNT CREATION TIME (registration inside 30 days of the
 * click claims — even on a later retry); an account that already existed
 * before the click never claims. Legacy rows (no timestamp) still attempt.
 */
export function shouldAttemptStoredReferral(accountCreatedAt: number): boolean {
  const stored = peekStoredRef();
  if (!stored) return false;
  return shouldAttemptReferralApply({
    clickedAt: stored.clickedAt,
    accountCreatedAt,
  });
}

export function clearStoredRef(): void {
  try {
    localStorage.removeItem(REF_KEY);
  } catch {}
}

/**
 * P175 — store an EXPLICITLY typed code (the registration form's Partner /
 * Promo Code field). `at: 0` marks it as a typed code with no tracked click,
 * so the server's 30-day window check is skipped for it (the same legacy
 * path the pre-P101 rows use) while the atomic once-per-account claim still
 * guards everything. Callers clear any stored link code first — the field's
 * explicit value is the user's final choice.
 */
export function setStoredRef(code: string): void {
  try {
    const c = String(code || "").trim().toUpperCase();
    if (!CODE_RE.test(c)) return;
    localStorage.setItem(REF_KEY, JSON.stringify({ code: c, at: 0 }));
  } catch {
    // private mode / storage disabled — attribution silently unavailable
  }
}

export function referralLink(code: string): string {
  return `${window.location.origin}/?ref=${code}`;
}
