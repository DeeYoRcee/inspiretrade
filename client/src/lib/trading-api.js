/**
 * Trading API client — typed access to the server-authoritative trading
 * engine (/api/trading). Every call carries the caller's Firebase ID token
 * (via authedFetch); the server verifies it and enforces account ownership.
 * Clients have NO direct Firestore access to the trading domain.
 */
import { authedFetch } from "@/lib/api";
/** End of the current UTC day (UNIX ms) — the ticket's "Day" expiry. */
export function endOfUtcDay() {
    const d = new Date();
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - 1;
}
export const tradingApi = {
    getAccounts: () => authedFetch("/api/trading?action=accounts").then((r) => r.accounts),
    createAccount: (args = {}) => authedFetch("/api/trading?action=create", args).then((r) => r.account),
    placeOrder: (args) => authedFetch("/api/trading?action=order", args),
    closePosition: (accountId, positionId, lots) => authedFetch("/api/trading?action=close", { accountId, positionId, lots: lots ?? null }),
    closeAll: (accountId) => authedFetch("/api/trading?action=close-all", { accountId }),
    /** P81 §1 — post-purchase leverage edit (server re-validates the whitelist
        and refuses when the account has open positions/orders). */
    setLeverage: (accountId, leverage) => authedFetch("/api/trading?action=set-leverage", { accountId, leverage }),
    /** P99.7 — make one of the user's HELD usernames the primary profile handle */
    selectUsername: (key) => authedFetch("/api/trading?action=username-select", { key }),
    /** P99.4 — custom account name (metadata only; server validates + writes one
     *  field atomically). null = explicit reset (fall back to the original label). */
    renameAccount: (accountId, name) => authedFetch("/api/trading?action=rename-account", { accountId, name }),
    modifyPosition: (accountId, positionId, patch) => authedFetch("/api/trading?action=modify", { accountId, positionId, ...patch }),
    modifyOrder: (accountId, orderId, patch) => authedFetch("/api/trading?action=modify-order", { accountId, orderId, ...patch }),
    cancelOrder: (accountId, orderId) => authedFetch("/api/trading?action=cancel", { accountId, orderId }),
    /** P115-CPU §2 — withAccounts:true piggybacks the full accounts payload
     *  (same listAccounts() computation) onto the evaluate response, so the
     *  heartbeat needs ONE round trip per 10s tick instead of two. */
    evaluate: (accountId, withAccounts = false) => authedFetch("/api/trading?action=evaluate", { accountId, ...(withAccounts ? { withAccounts: true } : {}) }),
    resetAccount: (accountId) => authedFetch("/api/trading?action=reset", { accountId }),
    getHistory: (accountId, limit = 100) => authedFetch(`/api/trading?action=history&accountId=${encodeURIComponent(accountId)}&limit=${limit}`)
        .then((r) => r.trades),
};
export const propApi = {
    listChallengeTypes: () => authedFetch("/api/trading?action=challenge-types").then((r) => r.types),
    getLeaderboard: (period) => authedFetch(`/api/trading?action=leaderboard&period=${encodeURIComponent(period)}`),
    // ---- admin ----
    adminListChallengeTypes: () => authedFetch("/api/trading?action=admin-challenge-types").then((r) => r.types),
    adminSaveChallengeType: (body) => authedFetch("/api/trading?action=admin-challenge-type-save", body),
    adminDeleteChallengeType: (id) => authedFetch("/api/trading?action=admin-challenge-type-delete", { id }),
    adminAssignAccount: (args) => authedFetch("/api/trading?action=admin-assign", args),
    adminListAccounts: (status = "all") => authedFetch(`/api/trading?action=admin-accounts&status=${encodeURIComponent(status)}`)
        .then((r) => r.accounts),
    adminAccountDetail: (uid, aid) => authedFetch(`/api/trading?action=admin-account-detail&uid=${encodeURIComponent(uid)}&aid=${encodeURIComponent(aid)}`),
    adminAccountAction: (uid, aid, action) => authedFetch("/api/trading?action=admin-account-action", { uid, aid, action }),
    adminLeaderboardToggle: (enabled) => authedFetch("/api/trading?action=admin-leaderboard-toggle", { enabled }),
    adminAudit: (filter = {}) => {
        const q = new URLSearchParams();
        if (filter.uid)
            q.set("uid", filter.uid);
        if (filter.aid)
            q.set("aid", filter.aid);
        return authedFetch(`/api/trading?action=admin-audit&${q.toString()}`).then((r) => r.entries);
    },
    /** PHASE 91 — payout surface for one account (summary + history) */
    payoutSummary: (accountId) => authedFetch(`/api/trading?action=payout-summary&accountId=${encodeURIComponent(accountId)}`),
    /** PHASE 91 — request a payout (amountUsd null = the full available amount) */
    payoutRequest: (accountId, amountUsd, requestId) => authedFetch("/api/trading?action=payout-request", { accountId, amountUsd, requestId }),
    /** PHASE 91 — cancel own pending payout (releases the reserved amount) */
    payoutCancel: (accountId, payoutId) => authedFetch("/api/trading?action=payout-cancel", { accountId, payoutId }),
    /** P112.4 — payout certificate HISTORY across all of the user's accounts */
    payoutCertificates: () => authedFetch("/api/trading?action=certificates"),
    /** P116 (owner request) — GLOBAL payout history: every payout row (all
     *  statuses) + certificates across ALL the user's accounts */
    payoutHistory: () => authedFetch("/api/trading?action=payout-history"),
    /** P90.5 — the ADMIN settles (or the burn flag fires inside) */
    adminPayoutSettled: (args) => authedFetch("/api/trading?action=admin-payout-settled", args),
    /** PHASE 91 — admin payout management */
    adminListPayouts: (status = "all") => authedFetch(`/api/trading?action=admin-payouts&status=${encodeURIComponent(status)}`).then((r) => r.payouts),
    adminPayoutApprove: (args) => authedFetch("/api/trading?action=admin-payout-approve", args),
    adminPayoutReject: (args) => authedFetch("/api/trading?action=admin-payout-reject", args),
    adminPayoutPaid: (args) => authedFetch("/api/trading?action=admin-payout-paid", args),
    adminTrades: (uid, aid, limit = 200) => authedFetch(`/api/trading?action=admin-trades&uid=${encodeURIComponent(uid)}&aid=${encodeURIComponent(aid)}&limit=${limit}`).then((r) => r.trades),
};
