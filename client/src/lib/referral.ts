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

const REF_KEY = "inspire_ref";
const CODE_RE = /^[A-Za-z0-9]{4,10}$/;
/** PHASE 101 — 30-day attribution window for a stored click. */
const ATTRIBUTION_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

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

export function clearStoredRef(): void {
  try {
    localStorage.removeItem(REF_KEY);
  } catch {}
}

export function referralLink(code: string): string {
  return `${window.location.origin}/?ref=${code}`;
}
