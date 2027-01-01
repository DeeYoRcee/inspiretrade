/**
 * Platform management API client (Phase 7) — /api/admin?action=… surface.
 * The server resolves the caller's role and enforces the permission matrix;
 * these helpers only shape the requests.
 */
import { authedFetch } from "./api";

export interface AdminUserRow {
  uid: string;
  email: string;
  displayName: string;
  username: string | null;
  emailVerified: boolean;
  disabled: boolean;
  restricted: boolean;
  creationTime: number;
  lastSignInTime: number | null;
  coins: number | null;
  role: string | null;
}

export interface AdminAccountSummary {
  aid: string;
  label: string;
  type: "DEMO" | "CHALLENGE";
  challengeName: string | null;
  balance: number;
  startingBalance: number;
  profitPct: number;
  status: string;
  adminSuspended: boolean;
  leverage: number;
  stats: { totalTrades: number; wins: number; losses: number };
  tradingDays: number;
  createdAt: number | null;
  rules: Record<string, unknown> | null;
  failedReason: string | null;
}

export interface AdminUserDetail extends AdminUserRow {
  ceo: boolean;
  provider: string[];
  economy: { coins: number | null; cases: number | null; goldCases: number | null; totalClaimed: number | null };
  profileBio: string | null;
  accounts: AdminAccountSummary[];
  challengeProgress: { assigned: number; passed: number; failed: number; active: number; totalTrades: number; wins: number };
  notes: { id: string; at: number; by: string; text: string }[];
  activity: { id: string; at: number; type?: string; amount?: number; note?: string }[];
}

/**
 * P329 — live Monitor surface response (user ACTIVITY, not trading):
 * online/active/new/returning + feature chips + recently-active rows.
 * Emails arrive masked for the analyst role (server-side). cacheAgeSec/cached
 * accompany every response (the 90s server cache).
 */
export interface LiveActivityRow {
  uid: string;
  email: string | null;
  name: string | null;
  feature: string;
  at: number;
  online: boolean;
}

export interface LiveActivityData {
  onlineCount: number;
  dau: number;
  newToday: number;
  returningToday: number;
  onlineByFeature: Record<string, number>;
  recent: LiveActivityRow[];
  trackingSince: string | null;
  cacheAgeSec: number;
  cached: boolean;
}

/**
 * P329 — product-intelligence analytics response. Windows carry
 * windowCovered:false until real history exists — the UI renders "—" then,
 * never a fabricated zero. Retention blocks are status:"insufficient" with
 * a note until cohorts genuinely age into their windows.
 */
export interface RetentionBlock {
  status: "ok" | "insufficient";
  note: string | null;
  cohorts: number;
  averagePct: number | null;
}

export interface PlatformAnalyticsData {
  users: { total: number; suspended: number };
  dau: { count: number; windowCovered: boolean };
  wau: { count: number; windowCovered: boolean };
  mau: { count: number; windowCovered: boolean };
  registrations: {
    today: number;
    yesterday: number;
    last7d: number;
    last30d: number;
    byDay30: { day: string; count: number }[];
    byWeek12: { day: string; count: number }[];
    byMonth12: { month: string; count: number }[];
  };
  dauTrend: { day: string; count: number }[];
  features: {
    distribution: Record<string, number>;
    mostUsed: string | null;
    leastUsed: string | null;
    windowCovered: boolean;
  };
  retention: { d1: RetentionBlock; d7: RetentionBlock; d30: RetentionBlock };
  trackingSince: string | null;
  cacheAgeSec: number;
  cached: boolean;
}

export interface AdminAlert {
  id: string;
  at: number;
  type: string;
  severity: string;
  text: string;
  uid?: string;
  read?: boolean;
}

export interface PlatformSettingsShape {
  maintenanceMode: boolean;
  registrationOpen: boolean;
  symbolsMode: "all" | "custom";
  customSymbols: string[];
  defaultAccountBalance: number;
  defaultChallenge: { profitTargetPct: number | null; dailyLossLimitPct: number | null; maxDrawdownPct: number | null; minTradingDays: number; maxTradingDays: number | null; maxOpenPositions: number | null };
  allowedLeverages: number[];
  defaultLeverage: number;
  maxLotPerOrder: number | null;
  commissionPerLotUsd: number;
  spreadMultiplier: number;
  /** P134 — owner-managed P2P card display config (Visa/Uzcard). Stored
   *  server-side only (Firestore platformSettings/global, denied to clients
   *  by rules) and served to the deposit page via the authed p2p-config
   *  endpoint. The owner enters the real card values in the Owner Panel. */
  p2pDeposit: { visaCard: string; visaHolder: string; uzcardCard: string; uzcardHolder: string; instructions: string };
}

export interface PlatformRoles {
  roles: { uid: string; role: string; name: string | null }[];
  myRole: string | null;
}

const qs = (params: Record<string, string | number | undefined>) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") q.set(k, String(v));
  return q.toString();
};

export const platformApi = {
  usersList: (q = "", status = "all") =>
    authedFetch<{ users: AdminUserRow[]; total: number; filtered: number }>(
      `/api/admin?action=users-list&${qs({ q, status })}`,
    ),
  userDetail: (uid: string) =>
    authedFetch<AdminUserDetail>(`/api/admin?action=user-detail&${qs({ uid })}`),
  setUserState: (uid: string, action: "suspend" | "reactivate" | "restrict" | "unrestrict") =>
    authedFetch<{ ok: boolean }>(`/api/admin?action=user-set-state`, { uid, action }),
  addNote: (uid: string, text: string) =>
    authedFetch<{ ok: boolean; id: string }>(`/api/admin?action=user-note`, { uid, text }),
  createAccount: (uid: string, label: string, startingBalance: number, leverage: number) =>
    authedFetch<{ uid: string; account: { id: string } }>(`/api/admin?action=admin-account-create`, {
      uid, label, startingBalance, leverage,
    }),
  // P329 — user-activity surfaces. `fresh` (manual refresh) forces the
  // server to bypass its cache (?fresh=1) and recompute.
  platformAnalytics: (fresh?: boolean) =>
    authedFetch<PlatformAnalyticsData>(`/api/admin?action=platform-analytics${fresh ? "&fresh=1" : ""}`),
  liveActivity: (fresh?: boolean) =>
    authedFetch<LiveActivityData>(`/api/admin?action=live-activity${fresh ? "&fresh=1" : ""}`),
  alerts: () => authedFetch<{ alerts: AdminAlert[]; unread: number }>(`/api/admin?action=admin-alerts`),
  markAlertsRead: (ids?: string[]) =>
    authedFetch<{ ok: boolean; marked: number }>(`/api/admin?action=admin-alerts-read`, { ids: ids ?? [] }),
  getSettings: () => authedFetch<{ settings: PlatformSettingsShape }>(`/api/admin?action=admin-settings-get`),
  saveSettings: (settings: Partial<PlatformSettingsShape>) =>
    authedFetch<{ settings: PlatformSettingsShape }>(`/api/admin?action=admin-settings-save`, { settings }),
  getRoles: () => authedFetch<PlatformRoles>(`/api/admin?action=admin-roles-get`),
  setRole: (uid: string, role: string) =>
    authedFetch<{ ok: boolean }>(`/api/admin?action=admin-roles-set`, { uid, role }),
};
