/**
 * Trading API client — typed access to the server-authoritative trading
 * engine (/api/trading). Every call carries the caller's Firebase ID token
 * (via authedFetch); the server verifies it and enforces account ownership.
 * Clients have NO direct Firestore access to the trading domain.
 */
import { authedFetch } from "@/lib/api";
import type { Quote, Side, OrderKind, PropRules, RuleEvaluation, AccountStatus } from "@shared/trading-engine";
import type { TargetInfo } from "@shared/prop-target";
import type { PayoutCertificate } from "@shared/prop-payout-core";

export interface TradingMetrics {
  balance: number;
  floatingPnl: number;
  equity: number;
  usedMargin: number;
  freeMargin: number;
  marginLevel: number | null;
  openCount: number;
  updatedAt?: number;
}

export interface ServerPosition {
  id: string;
  symbol: string;
  side: Side;
  lots: number;
  entry: number;
  sl: number | null;
  tp: number | null;
  /** trailing-stop distance in % of price (0 = off) — P54 §4 */
  tsPct?: number;
  openedAt: number;
  /** accumulated overnight swap (USD, signed) — server-settled */
  swapAccrued?: number;
  comment?: string | null;
}

export interface ServerOrder {
  id: string;
  symbol: string;
  side: Side;
  kind: "limit" | "stop";
  lots: number;
  price: number;
  sl: number | null;
  tp: number | null;
  tsPct?: number;
  expiryAt?: number | null;
  createdAt: number;
}

export interface ServerAccount {
  id: string;
  label: string;
  /** P99.4 — custom display name (metadata only; `label` stays the fallback) */
  customName?: string | null;
  type: "DEMO" | "CHALLENGE";
  /** challenge template this account was assigned from (admin-managed) */
  challengeTypeId: string | null;
  challengeName: string | null;
  balance: number;
  startingBalance: number;
  leverage: number;
  createdAt: number;
  /** challenge period start (admin reset restarts it) */
  startedAt: number | null;
  status: AccountStatus;
  rules: PropRules | null;
  failedReason: string | null;
  /** P248e — one-time finish stamp (failed / payout_burned); legacy finished
   * accounts may lack it and then stay visible. */
  finishedAt?: number | null;
  /** admin freeze — trading blocked while set */
  adminSuspended: boolean;
  peakEquity: number;
  /** distinct UTC days with closed trades */
  tradingDays: number;
  /** running win/loss counters (server-side) */
  stats: { totalTrades: number; wins: number; losses: number };
  dayStart: Record<string, number>;
  /** live rule evaluation (null for DEMO accounts) */
  ruleState: RuleEvaluation | null;
  positions: ServerPosition[];
  orders: ServerOrder[];
  metrics: TradingMetrics;
  quotes: Record<string, Quote>;
  /** P90.5 — payout flow (user request + admin settlement) */
  payoutSettled?: boolean;
  payoutRequest?: { at: number; balance: number; profit: number; status: string } | null;
  /** PHASE 91 — persisted purchase facts the payout engine reads */
  kind?: "1step" | "2step" | "instant" | null;
  burnAfterPayout?: boolean;
  payoutSplitPct?: number | null;
  payoutReservation?: { pid: string; amountUsd: number; at: number } | null;
  lastPayoutAt?: number | null;
  paidTotal?: number | null;
  /** P92 — 2-Step phase machine + server-authoritative target info */
  phase?: "phase1" | "phase2" | null;
  phaseStartBalance?: number | null;
  targetInfo?: TargetInfo;
}

/** PHASE 91 — server-authoritative payout surface for one account */
export interface PayoutSummaryPayload {
  summary: {
    kind: "1step" | "2step" | "instant" | null;
    eligible: boolean;
    reason: string | null;
    realizedProfit: number;
    splitPct: number;
    traderShare: number;
    firmShare: number;
    paidTotal: number;
    reservedUsd: number;
    availableUsd: number;
    minPayoutUsd: number;
    nextEligibleAt: number | null;
    burnAfterPayout: boolean;
  };
  certificates?: Record<string, PayoutCertificate>;
  history: Array<{
    id: string; status: string; amountUsd: number; createdAt: number; paidAt?: number | null;
    reference?: string | null; note?: string | null; kind?: string | null;
  }>;
}

export interface ServerTrade {
  id: string;
  positionId: string;
  symbol: string;
  side: Side;
  lots: number;
  entry: number;
  exit: number;
  pnl: number;
  /** overnight swap charged over the life of the position (USD) */
  swap: number;
  reason: string;
  openedAt: number;
  closedAt: number;
}

export interface PlaceOrderArgs {
  accountId: string;
  symbol: string;
  side: Side;
  lots: number;
  kind: OrderKind;
  price?: number | null;
  sl?: number | null;
  tp?: number | null;
  /** P54 §2 — optional pending-order expiry (UNIX ms); GTC omits it */
  expiryAt?: number | null;
  /** PHASE 61 §10 — trailing-stop percent for pending orders (0-10) */
  tsPct?: number | null;
  /** PHASE 61 §3/§10 — idempotency key (server rejects exact duplicate submits) */
  requestId?: string | null;
  comment?: string;
}

export interface CreateAccountArgs {
  label?: string;
  startingBalance?: number;
  /** leverage for margin math (clamped server-side, default 100) */
  leverage?: number;
  /** prop-firm rules → CHALLENGE account; omit for a plain DEMO */
  rules?: PropRules | null;
}

/** End of the current UTC day (UNIX ms) — the ticket's "Day" expiry. */
export function endOfUtcDay(): number {
  const d = new Date();
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - 1;
}

export const tradingApi = {
  getAccounts: () => authedFetch<{ accounts: ServerAccount[] }>("/api/trading?action=accounts").then((r) => r.accounts),

  createAccount: (args: CreateAccountArgs = {}) =>
    authedFetch<{ account: ServerAccount }>("/api/trading?action=create", args).then((r) => r.account),

  placeOrder: (args: PlaceOrderArgs) =>
    authedFetch<{ position: ServerPosition | null; order: ServerOrder | null; entry: number; quote: Quote }>(
      "/api/trading?action=order",
      args as unknown as Record<string, unknown>,
    ),

  closePosition: (accountId: string, positionId: string, lots?: number) =>
    authedFetch<{ closed: ServerTrade; metrics: TradingMetrics }>(
      "/api/trading?action=close", { accountId, positionId, lots: lots ?? null },
    ),

  closeAll: (accountId: string) =>
    authedFetch<{ closed: ServerTrade[]; metrics: TradingMetrics }>(
      "/api/trading?action=close-all", { accountId },
    ),

  /** P81 §1 — post-purchase leverage edit (server re-validates the whitelist
      and refuses when the account has open positions/orders). */
  setLeverage: (accountId: string, leverage: number) =>
    authedFetch<{ id: string; leverage: number }>(
      "/api/trading?action=set-leverage", { accountId, leverage },
    ),

  /** P99.7 — make one of the user's HELD usernames the primary profile handle */
  selectUsername: (key: string) =>
    authedFetch<{ username: string; usernameKey: string }>(
      "/api/trading?action=username-select", { key },
    ),

  /** P99.4 — custom account name (metadata only; server validates + writes one
   *  field atomically). null = explicit reset (fall back to the original label). */
  renameAccount: (accountId: string, name: string | null) =>
    authedFetch<{ id: string; customName: string | null }>(
      "/api/trading?action=rename-account", { accountId, name },
    ),

  modifyPosition: (accountId: string, positionId: string, patch: { sl?: number | null; tp?: number | null; tsPct?: number }) =>
    authedFetch<{ ok: boolean }>("/api/trading?action=modify", { accountId, positionId, ...patch }),

  modifyOrder: (accountId: string, orderId: string, patch: { price?: number; lots?: number; sl?: number | null; tp?: number | null; tsPct?: number; expiryAt?: number | null }) =>
    authedFetch<{ ok: boolean }>("/api/trading?action=modify-order", { accountId, orderId, ...patch }),

  cancelOrder: (accountId: string, orderId: string) =>
    authedFetch<{ ok: boolean }>("/api/trading?action=cancel", { accountId, orderId }),

  /** P115-CPU §2 — withAccounts:true piggybacks the full accounts payload
   *  (same listAccounts() computation) onto the evaluate response, so the
   *  heartbeat needs ONE round trip per 10s tick instead of two. */
  evaluate: (accountId: string, withAccounts = false) =>
    authedFetch<{ metrics: TradingMetrics; realized: number; closed: ServerTrade[]; accounts?: ServerAccount[] }>(
      "/api/trading?action=evaluate", { accountId, ...(withAccounts ? { withAccounts: true } : {}) },
    ),

  resetAccount: (accountId: string) =>
    authedFetch<{ balance: number }>("/api/trading?action=reset", { accountId }),

  getHistory: (accountId: string, limit = 100) =>
    authedFetch<{ trades: ServerTrade[] }>(`/api/trading?action=history&accountId=${encodeURIComponent(accountId)}&limit=${limit}`)
      .then((r) => r.trades),
};

// ---------------------------------------------------------------------------
// Prop-firm platform (Phase 6) — challenge types, leaderboard, admin
// ---------------------------------------------------------------------------

export interface ChallengeTypeInfo {
  id: string;
  name: string;
  size: number;
  profitTargetPct: number | null;
  dailyLossLimitPct: number | null;
  maxDrawdownPct: number | null;
  minTradingDays: number;
  maxTradingDays: number | null;
  maxLotsPerOrder: number | null;
  maxLotsTotal: number | null;
  maxOpenPositions: number | null;
  leverage: number;
  active: boolean;
  description: string;
  createdAt?: number;
  updatedAt?: number;
}

export interface LeaderboardRow {
  rank: number;
  name: string;
  profitPct: number;
  profitUsd: number;
  winRate: number | null;
  trades: number;
  status: string;
  size: number;
  challengeName: string | null;
}

export interface AdminAccountRow {
  uid: string;
  aid: string;
  label: string;
  challengeName: string | null;
  challengeTypeId: string | null;
  balance: number;
  startingBalance: number;
  profitPct: number;
  status: AccountStatus;
  adminSuspended: boolean;
  failedReason: string | null;
  stats: { totalTrades: number; wins: number; losses: number };
  tradingDays: number;
  startedAt: number | null;
  createdAt: number;
  traderName: string;
  /** P90.5 — payout flow surfaced in the admin table */
  payoutSettled?: boolean;
  payoutRequest?: { at: number; balance: number; profit: number; status: string } | null;
}

export interface AdminAuditEntry {
  id: string;
  at: number;
  by: string;
  action: string;
  uid?: string;
  aid?: string;
  challengeTypeId?: string;
  name?: string;
  size?: number;
  enabled?: boolean;
  closed?: number;
}

export const propApi = {
  listChallengeTypes: () =>
    authedFetch<{ types: ChallengeTypeInfo[] }>("/api/trading?action=challenge-types").then((r) => r.types),

  getLeaderboard: (period: string) =>
    authedFetch<{ enabled: boolean; period: string; rows: LeaderboardRow[] }>(
      `/api/trading?action=leaderboard&period=${encodeURIComponent(period)}`,
    ),

  // ---- admin ----
  adminListChallengeTypes: () =>
    authedFetch<{ types: ChallengeTypeInfo[] }>("/api/trading?action=admin-challenge-types").then((r) => r.types),

  adminSaveChallengeType: (body: Partial<ChallengeTypeInfo> & { id?: string }) =>
    authedFetch<ChallengeTypeInfo>("/api/trading?action=admin-challenge-type-save", body),

  adminDeleteChallengeType: (id: string) =>
    authedFetch<{ ok: boolean }>("/api/trading?action=admin-challenge-type-delete", { id }),

  adminAssignAccount: (args: { target?: string; uid?: string; username?: string; typeId: string }) =>
    authedFetch<{ uid: string; account: { id: string; label: string } }>("/api/trading?action=admin-assign", args),

  adminListAccounts: (status = "all") =>
    authedFetch<{ accounts: AdminAccountRow[] }>(`/api/trading?action=admin-accounts&status=${encodeURIComponent(status)}`)
      .then((r) => r.accounts),

  adminAccountDetail: (uid: string, aid: string) =>
    authedFetch<any>(`/api/trading?action=admin-account-detail&uid=${encodeURIComponent(uid)}&aid=${encodeURIComponent(aid)}`),

  adminAccountAction: (uid: string, aid: string, action: "suspend" | "reactivate" | "reset") =>
    authedFetch<{ ok: boolean }>("/api/trading?action=admin-account-action", { uid, aid, action }),

  adminLeaderboardToggle: (enabled: boolean) =>
    authedFetch<{ enabled: boolean }>("/api/trading?action=admin-leaderboard-toggle", { enabled }),

  adminAudit: (filter: { uid?: string; aid?: string } = {}) => {
    const q = new URLSearchParams();
    if (filter.uid) q.set("uid", filter.uid);
    if (filter.aid) q.set("aid", filter.aid);
    return authedFetch<{ entries: AdminAuditEntry[] }>(`/api/trading?action=admin-audit&${q.toString()}`).then((r) => r.entries);
  },

  /** PHASE 91 — payout surface for one account (summary + history) */
  payoutSummary: (accountId: string) =>
    authedFetch<PayoutSummaryPayload>(`/api/trading?action=payout-summary&accountId=${encodeURIComponent(accountId)}`),

  /** PHASE 91 — request a payout (amountUsd null = the full available amount) */
  payoutRequest: (accountId: string, amountUsd: number | null, requestId: string) =>
    authedFetch<{ ok: boolean; duplicate: boolean; payout: { id: string; amountUsd: number; status: string } }>("/api/trading?action=payout-request", { accountId, amountUsd, requestId }),

  /** PHASE 91 — cancel own pending payout (releases the reserved amount) */
  payoutCancel: (accountId: string, payoutId: string) =>
    authedFetch<{ ok: boolean }>("/api/trading?action=payout-cancel", { accountId, payoutId }),

  /** P112.4 — payout certificate HISTORY across all of the user's accounts */
  payoutCertificates: () =>
    authedFetch<{ certificates: Array<PayoutCertificate & { accountName: string }> }>("/api/trading?action=certificates"),

  /** P116 (owner request) — GLOBAL payout history: every payout row (all
   *  statuses) + certificates across ALL the user's accounts */
  payoutHistory: () =>
    authedFetch<{
      ok: boolean;
      rows: Array<{ id: string; aid: string; accountName: string; kindLabel: string; status: string; amountUsd: number; createdAt: number; paidAt: number | null }>;
      certificates: Array<PayoutCertificate & { accountName: string }>;
    }>("/api/trading?action=payout-history"),

  /** P90.5 — the ADMIN settles (or the burn flag fires inside) */
  adminPayoutSettled: (args: { uid: string; aid: string; note?: string }) =>
    authedFetch<{ ok: boolean; burn: boolean; status: string }>("/api/trading?action=admin-payout-settled", args),

  /** PHASE 91 — admin payout management */
  adminListPayouts: (status = "all") =>
    authedFetch<{ payouts: Array<{ id: string; uid: string; aid: string; status: string; amountUsd: number; kind: string | null; createdAt: number; updatedAt: number; paidAt: number | null; reference: string | null; note: string | null }> }>(`/api/trading?action=admin-payouts&status=${encodeURIComponent(status)}`).then((r) => r.payouts),

  adminPayoutApprove: (args: { uid: string; aid: string; pid: string; note?: string }) =>
    authedFetch<{ ok: boolean }>("/api/trading?action=admin-payout-approve", args),

  adminPayoutReject: (args: { uid: string; aid: string; pid: string; note: string }) =>
    authedFetch<{ ok: boolean }>("/api/trading?action=admin-payout-reject", args),

  adminPayoutPaid: (args: { uid: string; aid: string; pid: string; reference: string; note?: string }) =>
    authedFetch<{ ok: boolean }>("/api/trading?action=admin-payout-paid", args),

  adminTrades: (uid: string, aid: string, limit = 200) =>
    authedFetch<{ trades: ServerTrade[] }>(
      `/api/trading?action=admin-trades&uid=${encodeURIComponent(uid)}&aid=${encodeURIComponent(aid)}&limit=${limit}`,
    ).then((r) => r.trades),
};
