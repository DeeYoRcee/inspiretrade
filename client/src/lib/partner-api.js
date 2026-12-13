/**
 * PHASE 101 — Partner Program client API (Account → Partner section).
 * Thin authedFetch wrappers over /api/referral?action=partner-*. All money
 * facts (balances, commissions, statuses) are server-authoritative — the
 * client only displays them.
 */
import { authedFetch } from "./api";
export function fetchPartnerInfo() {
    return authedFetch("/api/referral?action=partner-info");
}
export function submitPartnerApplication(payload) {
    return authedFetch("/api/referral?action=partner-apply", payload);
}
export function requestPartnerWithdrawal(payload) {
    return authedFetch("/api/referral?action=partner-withdraw", payload);
}
/** Fire-and-forget click ping for a public ?ref=CODE landing (no auth). */
export function pingPartnerClick(code) {
    try {
        const url = `/api/referral?action=partner-click&code=${encodeURIComponent(code)}`;
        if (typeof navigator !== "undefined" && "sendBeacon" in navigator) {
            navigator.sendBeacon(url);
        }
        else {
            void fetch(url, { keepalive: true }).catch(() => { });
        }
    }
    catch {
        // best-effort — a lost click ping never breaks the landing
    }
}
