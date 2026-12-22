/**
 * Platform management API client (Phase 7) — /api/admin?action=… surface.
 * The server resolves the caller's role and enforces the permission matrix;
 * these helpers only shape the requests.
 */
import { authedFetch } from "./api";
const qs = (params) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params))
        if (v !== undefined && v !== "")
            q.set(k, String(v));
    return q.toString();
};
export const platformApi = {
    usersList: (q = "", status = "all") => authedFetch(`/api/admin?action=users-list&${qs({ q, status })}`),
    userDetail: (uid) => authedFetch(`/api/admin?action=user-detail&${qs({ uid })}`),
    setUserState: (uid, action) => authedFetch(`/api/admin?action=user-set-state`, { uid, action }),
    addNote: (uid, text) => authedFetch(`/api/admin?action=user-note`, { uid, text }),
    createAccount: (uid, label, startingBalance, leverage) => authedFetch(`/api/admin?action=admin-account-create`, {
        uid, label, startingBalance, leverage,
    }),
    analytics: () => authedFetch(`/api/admin?action=analytics`),
    liveMonitor: () => authedFetch(`/api/admin?action=live-monitor`),
    alerts: () => authedFetch(`/api/admin?action=admin-alerts`),
    markAlertsRead: (ids) => authedFetch(`/api/admin?action=admin-alerts-read`, { ids: ids ?? [] }),
    getSettings: () => authedFetch(`/api/admin?action=admin-settings-get`),
    saveSettings: (settings) => authedFetch(`/api/admin?action=admin-settings-save`, { settings }),
    getRoles: () => authedFetch(`/api/admin?action=admin-roles-get`),
    setRole: (uid, role) => authedFetch(`/api/admin?action=admin-roles-set`, { uid, role }),
};
