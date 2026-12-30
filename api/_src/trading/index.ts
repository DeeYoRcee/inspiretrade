/**
 * POST/GET /api/trading?action=…
 *
 * Single serverless function for the whole simulated trading domain. Vercel
 * Hobby allows max 12 Serverless Functions per deployment, so this replaces
 * the old health.ts slot: when called without an action it serves the health
 * payload (vercel.json rewrites /api/health → /api/trading).
 *
 * Auth: every trading action requires a Firebase ID token (Bearer). The user
 * can only ever touch their own account subtree; ALL Firestore writes for
 * trading happen here with the Admin SDK — clients have no direct access
 * (firestore.rules denies the domain to clients).
 *
 *   GET  ?action=accounts                 → accounts + live metrics + quotes
 *   GET  ?action=history&accountId=&limit → immutable fills ledger
 *   POST ?action=create                   { label?, startingBalance?, leverage?, rules? }
 *   POST ?action=order                    { accountId, symbol, side, lots, kind: market|limit|stop, price?, sl?, tp? }
 *   POST ?action=close                    { accountId, positionId, lots? }   (lots? = partial close)
 *   POST ?action=close-all                { accountId }                      (close every open position)
 *   POST ?action=modify                   { accountId, positionId, sl?, tp? }
 *   POST ?action=modify-order             { accountId, orderId, price?, lots?, sl?, tp? }
 *   POST ?action=cancel                   { accountId, orderId }
 *   POST ?action=evaluate                 { accountId }   — SL/TP/pending/stop-out/rules (idempotent)
 *   POST ?action=reset                    { accountId }   — reset to starting balance (fresh challenge attempt)
 *   GET  ?action=quote&symbol=            → the engine's current two-sided quote
 *                                           (the trading ticket mirrors it)
 *   GET  ?action=challenge-types          → active challenge formats (prop-firm marketplace)
 *   GET  ?action=leaderboard&period=      → daily|weekly|monthly|all verified rankings
 *   GET/POST ?action=admin-*              → admin surface (requireAdmin): challenge type
 *                                          CRUD, assignment, monitoring, suspend/
 *                                          reactivate/reset, audit log, leaderboard switch
 *   (no action)                           → health probe
 */
import { handle, requireUser, json, assertPost, type AuthedUser, rtdb, safeSecretCompare } from "../lib/firebase";
import { levelForXp } from "../../../shared/xp";
import { getAdminRole, getPlatformSettings } from "../lib/platform";
import { CHALLENGES_ENABLED } from "../../../shared/roles";
import { HttpError } from "../lib/firebase";
import { assertRole } from "../admin/platform-guard";
import * as store from "./store";
import { orderBodyToPlaceOrderRequest, modifyOrderBodyToPatch } from "./route-bodies";
import { rateLimit } from "../lib/rate-limit";
import { runTradingChain, kickCronChainIfStale } from "./cron";

/** P222 (owner PART 2) — a MUTATION (place order / manual close) also
 *  re-seeds the 24/7 chain when it has gone quiet: the browser is a seed,
 *  never the authority, and the first server-side check of a freshly opened
 *  position must not wait for the idle backoff. Same best-effort contract
 *  as the evaluate route's kick — never blocks or fails the mutation. */
function kickAfterMutation(req: any): void {
  try {
    const proto = String(req.headers["x-forwarded-proto"] || "https").split(",")[0].trim();
    const host = String(req.headers.host || "localhost");
    void kickCronChainIfStale(`${proto}://${host}`);
  } catch { /* diagnostics only */ }
}
import { getQuotes } from "./prices";
import * as propAdmin from "./admin";
import * as leaderboard from "./leaderboard";

// P115-CPU §5 — levels display cache (see the levels route below). Module-
// level so every invocation on a warm instance shares one computation.
const LEVELS_TTL_MS = 45_000;
const levelsCache = new Map<string, { at: number; rows: Array<{ name: string | null; level: number; xp: number }> }>();

function safeParse(raw: string): any {
  try { return JSON.parse(raw); } catch { return {}; }
}

function getAction(req: any): string {
  try {
    const url = new URL(req.url || "/", "http://localhost");
    const q = url.searchParams.get("action");
    if (q) return String(q);
  } catch { /* fall through to body */ }
  const body = typeof req.body === "string" ? safeParse(req.body) : req.body;
  return String(body?.action || "");
}

function bodyOf(req: any): any {
  return typeof req.body === "string" ? safeParse(req.body) : req.body || {};
}

function requireAccountId(body: any): string {
  const id = String(body?.accountId || "");
  if (!id) throw Object.assign(new Error("accountId is required"), { status: 400 });
  return id;
}

// P99.1 — per-IP window for the public binance egress probe (bounded)
const binProbeHits = new Map<string, number[]>();

async function health(res: any) {
  json(res, 200, { status: "ok", version: "trading-1", functions: 12, time: new Date().toISOString() });
}

async function requireAccountAccess(_user: AuthedUser, uid: string, accountId: string) {
  // Account ownership is structural: every query is rooted at users/{uid}/…
  // so a wrong accountId resolves to "not found" rather than another user's
  // data. This helper documents the invariant and guards empty ids.
  if (!accountId) throw Object.assign(new Error("accountId is required"), { status: 400 });
  void _user;
}

// PHASE 62 §7 — per-user sliding-window rate limits on the mutation routes
// (in-process, per instance — blunts abuse and runaway loops).
const RL = {
  order: [30, 60_000] as const,
  close: [30, 60_000] as const,
  closeAll: [6, 60_000] as const,
  modify: [60, 60_000] as const,
  modifyOrder: [60, 60_000] as const,
  cancel: [30, 60_000] as const,
  create: [5, 60_000] as const,
};
function rlGuard(user: AuthedUser, kind: keyof typeof RL) {
  const [limit, windowMs] = RL[kind];
  if (!rateLimit(`${user.uid}:${kind}`, limit, windowMs)) {
    throw Object.assign(new HttpError(429, "RATE_LIMITED", `Too many ${kind} requests — slow down and try again shortly`), { status: 429 });
  }
}

const routes: Record<string, (req: any, res: any, user: AuthedUser, body: any) => Promise<void>> = {
  async quote(req, res) {
    // Phase 19 §1: the ticket's PRE-trade bid/ask must mirror the engine —
    // same price service, same genuine/synthetic spread model (the old
    // client-side SPREAD_PIPS estimate diverged from TrueFX-based fills).
    const url = new URL(req.url || "/", "http://localhost");
    const symbol = String(url.searchParams.get("symbol") || "").toUpperCase();
    const quotes = await getQuotes(symbol ? [symbol] : []);
    json(res, 200, { quote: quotes[symbol] ?? null });
  },
  async accounts(_req, res, user) {
    json(res, 200, { accounts: await store.listAccounts(user.uid) });
  },
  async history(req, res, user, body) {
    const url = new URL(req.url || "/", "http://localhost");
    const accountId = String(url.searchParams.get("accountId") || body.accountId || "");
    await requireAccountAccess(user, user.uid, accountId);
    const limit = Number(url.searchParams.get("limit") || body.limit || 100);
    json(res, 200, { trades: await store.history(user.uid, accountId, limit) });
  },
  async create(_req, res, user, body) {
    rlGuard(user, "create");
    // P75 — challenge purchases run through the PAID-ORDER flow
    // (/api/wallet?action=order-prop with wallet balance, or order-checkout +
    // webhook settlement). The free creation path is closed for CHALLENGE
    // accounts: DEMO onboarding (rules === null) keeps working, and
    // admin-gifted challenges + order settlement call store.createAccount
    // directly so they are unaffected.
    if (body.rules != null) {
      throw new HttpError(403, "CHALLENGE_ORDER_REQUIRED", "Challenges are purchased — open the Prop Firm page or Wallet to buy one.");
    }
    json(res, 200, { account: await store.createAccount(user.uid, body.label, body.startingBalance, {
      leverage: body.leverage != null ? Number(body.leverage) : null,
      rules: body.rules ?? null,
    }) });
  },
  async order(req, res, user, body) {
    rlGuard(user, "order");
    await requireAccountAccess(user, user.uid, requireAccountId(body));
    // PHASE 61 §10 — body normalization lives in route-bodies.ts (pure,
    // regression-tested): expiryAt / tsPct / requestId must reach the store.
    const result = await store.placeOrder(user.uid, orderBodyToPlaceOrderRequest(body));
    json(res, 200, result);
    kickAfterMutation(req); // P222 — new exposure wakes the chain immediately
  },
  async close(req, res, user, body) {
    rlGuard(user, "close");
    await requireAccountAccess(user, user.uid, requireAccountId(body));
    if (!body.positionId) throw Object.assign(new Error("positionId is required"), { status: 400 });
    const result = await store.closePosition(
      user.uid, String(body.accountId), String(body.positionId),
      body.lots != null ? Number(body.lots) : null,
    );
    json(res, 200, result);
    kickAfterMutation(req); // P222 — exposure changed, keep the chain warm
  },
  async "payout-request"(_req, res, user, body) {
    // PHASE 91 — prop profit payout request (amount = trader USD; null = max).
    // Ownership re-checked inside the transaction; all numbers re-derived
    // server-side from the Firestore account doc — client values never win.
    rlGuard(user, "create");
    const aid = requireAccountId(body);
    await requireAccountAccess(user, user.uid, aid);
    const amountUsd = body.amountUsd == null ? null : Number(body.amountUsd);
    const requestId = body.requestId ? String(body.requestId).slice(0, 64) : null;
    json(res, 200, await store.payoutRequest(user.uid, aid, amountUsd, requestId));
  },
  async "payout-summary"(req, res, user) {
    // PHASE 91 — GET ?action=payout-summary&accountId=… (read-only surface)
    const url = new URL(req.url || "/", "http://localhost");
    const aid = String(url.searchParams.get("accountId") || "");
    if (!aid) throw Object.assign(new Error("accountId is required"), { status: 400 });
    await requireAccountAccess(user, user.uid, aid);
    json(res, 200, await store.payoutSummaryRead(user.uid, aid));
  },
  async certificates(req, res, user) {
    // P112.4 — GET ?action=certificates — the user's payout certificate
    // history across ALL their accounts (read-only, own-subtree only)
    json(res, 200, await store.payoutCertificatesRead(user.uid));
  },
  async "payout-history"(req, res, user) {
    // P116 (owner request) — GET ?action=payout-history — EVERY payout row
    // (all statuses) + certificates across ALL the user's accounts
    json(res, 200, await store.payoutHistoryRead(user.uid));
  },
  async "payout-cancel"(_req, res, user, body) {
    // PHASE 91 — the user cancels their own pending payout (releases the hold)
    rlGuard(user, "create");
    const aid = requireAccountId(body);
    await requireAccountAccess(user, user.uid, aid);
    if (!body.payoutId) throw Object.assign(new Error("payoutId is required"), { status: 400 });
    json(res, 200, await store.payoutCancel(user.uid, aid, String(body.payoutId)));
  },
  async "close-all"(req, res, user, body) {
    rlGuard(user, "closeAll");
    await requireAccountAccess(user, user.uid, requireAccountId(body));
    json(res, 200, await store.closeAll(user.uid, String(body.accountId)));
  },
  async "set-leverage"(_req, res, user, body) {
    // P81 §1 — post-purchase leverage edit (ownership re-checked inside)
    rlGuard(user, "modify");
    await requireAccountAccess(user, user.uid, requireAccountId(body));
    json(res, 200, await store.setLeverage(user.uid, String(body.accountId), Number(body.leverage)));
  },
  async "username-select"(_req, res, user, body) {
    // P99.7 — switch the PRIMARY profile handle among the user's OWN held
    // usernames (registry + collection verified server-side, atomic flip)
    rlGuard(user, "modify");
    json(res, 200, await store.selectUsername(user.uid, String(body?.key || "")));
  },
  async "rename-account"(_req, res, user, body) {
    // P99.4 — custom account name: METADATA ONLY. Ownership is enforced here
    // (requireAccountAccess) and the store transaction reads the EXACT account
    // doc before writing exactly one field — a user can never rename another
    // user's account, and no balance/rules/status field is ever touched.
    rlGuard(user, "modify");
    await requireAccountAccess(user, user.uid, requireAccountId(body));
    json(res, 200, await store.renameAccount(user.uid, String(body.accountId), body.name));
  },
  async modify(_req, res, user, body) {
    rlGuard(user, "modify");
    await requireAccountAccess(user, user.uid, requireAccountId(body));
    if (!body.positionId) throw Object.assign(new Error("positionId is required"), { status: 400 });
    const result = await store.modifyPosition(
      user.uid, String(body.accountId), String(body.positionId),
      body.sl !== undefined ? body.sl : undefined,
      body.tp !== undefined ? body.tp : undefined,
      body.tsPct !== undefined ? body.tsPct : undefined,
    );
    json(res, 200, result);
  },
  async "modify-order"(req, res, user, body) {
    rlGuard(user, "modifyOrder");
    await requireAccountAccess(user, user.uid, requireAccountId(body));
    if (!body.orderId) throw Object.assign(new Error("orderId is required"), { status: 400 });
    const numOrNull = (v: unknown) => (v == null || v === "" ? null : Number(v));
    const numOrUndef = (v: unknown) => (v == null || v === "" ? undefined : Number(v));
    json(res, 200, await store.modifyOrder(user.uid, String(body.accountId), String(body.orderId), modifyOrderBodyToPatch(body)));
  },
  async cancel(_req, res, user, body) {
    rlGuard(user, "cancel");
    await requireAccountAccess(user, user.uid, requireAccountId(body));
    if (!body.orderId) throw Object.assign(new Error("orderId is required"), { status: 400 });
    json(res, 200, await store.cancelOrder(user.uid, String(body.accountId), String(body.orderId)));
  },
  async evaluate(req, res, user, body) {
    await requireAccountAccess(user, user.uid, requireAccountId(body));
    const out: any = await store.evaluate(user.uid, String(body.accountId));
    // P115-CPU §2 — the client heartbeat used to follow every evaluate with
    // a separate GET accounts (2 invocations per 10s tick). With
    // withAccounts:true the SAME response also carries the full accounts
    // payload computed by the UNCHANGED listAccounts() code, so the client
    // makes one request per tick. Additive field only — every other consumer
    // of evaluate is unaffected; the risk-evaluation cadence is untouched.
    if (body?.withAccounts === true || body?.withAccounts === 1) {
      try {
        out.accounts = await store.listAccounts(user.uid);
      } catch { /* the merged payload is best-effort — evaluate itself already succeeded */ }
    }
    json(res, 200, out);
    // PHASE 64 §3 — the browser is a SEED, never the authority: when the
    // 24/7 monitoring chain has gone quiet (no successful pass for 90s), an
    // online user's evaluate request re-seeds it. Financial execution is
    // always the shared transactional engine either way.
    try {
      const proto = String(req.headers["x-forwarded-proto"] || "https").split(",")[0].trim();
      const host = String(req.headers.host || "localhost");
      await kickCronChainIfStale(`${proto}://${host}`);
    } catch { /* diagnostics only */ }
  },
  async reset(_req, res, user, body) {
    await requireAccountAccess(user, user.uid, requireAccountId(body));
    json(res, 200, await store.resetAccount(user.uid, String(body.accountId)));
  },
  // ---- user-facing prop-firm surface ---------------------------------------
  async "challenge-types"(_req, res) {
    json(res, 200, { types: await propAdmin.listChallengeTypes(true) });
  },
  async leaderboard(req, res) {
    const url = new URL(req.url || "/", "http://localhost");
    const periodRaw = String(url.searchParams.get("period") || "all");
    const period = leaderboard.isPeriod(periodRaw) ? periodRaw : "all";
    try {
      json(res, 200, await leaderboard.getLeaderboard(period));
    } catch (e: any) {
      // read-only endpoint — surface the failure code so ops can diagnose
      console.error("[api] leaderboard failed:", e?.code, e?.message);
      json(res, 500, { error: "INTERNAL", code: e?.code || null, message: e?.message || "leaderboard failed" });
    }
  },
};

// ---- admin routes (role-resolved; POST unless listed in ADMIN_GET_ACTIONS) ---
const ADMIN_GET_ACTIONS = new Set(["admin-challenge-types", "admin-accounts", "admin-account-detail", "admin-audit", "admin-trades", "admin-payouts"]);

/** Minimum-role action per admin route (shared/roles.ts matrix, server-enforced). */
const ADMIN_MIN_ACTION: Record<string, string> = {
  "admin-challenge-types": "settings.read",
  "admin-challenge-type-save": "challenge.write",
  "admin-challenge-type-delete": "challenge.write",
  "admin-payout-settled": "challenge.write",
  "admin-payouts": "challenge.read",
  "admin-payout-approve": "challenge.write",
  "admin-payout-reject": "challenge.write",
  "admin-payout-paid": "challenge.write",
  "admin-accounts": "analytics.read",
  "admin-account-detail": "users.read",
  "admin-assign": "account.assign",
  "admin-leaderboard-toggle": "leaderboard.toggle",
  "admin-audit": "audit.read",
  "admin-trades": "trades.read",
};

const adminRoutes: Record<string, (req: any, res: any, admin: AuthedUser, body: any) => Promise<void>> = {
  async "admin-challenge-types"(_req, res) {
    json(res, 200, { types: await propAdmin.listChallengeTypes(false) });
  },
  async "admin-challenge-type-save"(_req, res, admin, body) {
    json(res, 200, await propAdmin.saveChallengeType(body, admin));
  },
  async "admin-challenge-type-delete"(_req, res, admin, body) {
    json(res, 200, await propAdmin.deleteChallengeType(String(body?.id || ""), admin));
  },
  async "admin-accounts"(req, res) {
    const url = new URL(req.url || "/", "http://localhost");
    json(res, 200, { accounts: await propAdmin.listAllChallengeAccounts(url.searchParams.get("status") || "all") });
  },
  async "admin-account-detail"(req, res) {
    const url = new URL(req.url || "/", "http://localhost");
    const uid = String(url.searchParams.get("uid") || "");
    const aid = String(url.searchParams.get("aid") || "");
    if (!uid || !aid) throw Object.assign(new Error("uid and aid are required"), { status: 400 });
    json(res, 200, await propAdmin.accountDetail(uid, aid));
  },
  async "admin-assign"(_req, res, admin, body) {
    json(res, 200, await propAdmin.assignChallengeAccount(admin, body));
  },
  async "admin-payout-settled"(_req, res, admin, body) {
    json(res, 200, await propAdmin.payoutSettle(admin, body));
  },
  async "admin-payouts"(req, res) {
    // PHASE 91 — the payout mirror list (RTDB propPayoutIndex), filterable
    const url = new URL(req.url || "/", "http://localhost");
    json(res, 200, { payouts: await propAdmin.listPayouts(url.searchParams.get("status") || "all") });
  },
  async "admin-payout-approve"(_req, res, admin, body) {
    json(res, 200, await propAdmin.payoutApprove(admin, body));
  },
  async "admin-payout-reject"(_req, res, admin, body) {
    json(res, 200, await propAdmin.payoutReject(admin, body));
  },
  async "admin-payout-paid"(_req, res, admin, body) {
    json(res, 200, await propAdmin.payoutMarkPaid(admin, body));
  },
  async "admin-account-action"(_req, res, admin, body) {
    json(res, 200, await propAdmin.setAccountState(admin, body));
  },
  async "admin-leaderboard-toggle"(_req, res, admin, body) {
    json(res, 200, await propAdmin.setLeaderboardEnabled(!!body?.enabled, admin));
  },
  async "admin-audit"(req, res) {
    const url = new URL(req.url || "/", "http://localhost");
    json(res, 200, { entries: await propAdmin.listAudit({
      uid: url.searchParams.get("uid") || undefined,
      aid: url.searchParams.get("aid") || undefined,
    }, Number(url.searchParams.get("limit") || 100)) });
  },
  async "admin-trades"(req, res) {
    const url = new URL(req.url || "/", "http://localhost");
    const uid = String(url.searchParams.get("uid") || "");
    const aid = String(url.searchParams.get("aid") || "");
    if (!uid || !aid) throw Object.assign(new Error("uid and aid are required"), { status: 400 });
    const limit = Number(url.searchParams.get("limit") || 200);
    // complete trading activity of any account (audit view)
    const db = (await import("../lib/firebase")).firestore();
    const snap = await db.collection("users").doc(uid).collection("accounts").doc(aid)
      .collection("trades").orderBy("closedAt", "desc").limit(Math.min(500, Math.max(1, limit))).get();
    json(res, 200, { trades: snap.docs.map((d: any) => ({ id: d.id, ...d.data() })) });
  },
};

/** P95 — read-only actions routable via GET. Exported for the dispatch
 *  contract test (a missing entry here silently 405s the client query). */
export const TRADING_GET_ACTIONS = new Set([
  "history", "challenge-types", "leaderboard", "accounts", "quote", "payout-summary",
  "certificates", // P112.4 — user's payout-certificate history (read-only)
  "payout-history", // P116 — all-account payout rows + certificates (read-only)
]);

const siteStatsCache = new Map<string, { at: number; val: any }>();

export default handle(async (req, res) => {
  const action = getAction(req);
  if (!action) return health(res);

  // P99.1 — Binance egress diagnostic (public, per-IP rate-limited, returns
  // ONLY upstream status codes + latency — no market data, no secrets). This
  // settles "can the Vercel runtime reach fapi.binance.com" from production:
  // the gold-perp proxy + execution quotes both depend on it.
  if (action === "bin-probe") {
    const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "direct";
    const now = Date.now();
    const hits = (binProbeHits.get(ip) || []).filter((t) => now - t < 60_000);
    if (hits.length >= 5) return json(res, 429, { ok: false, error: "probe rate limit (5/min/IP)" });
    hits.push(now);
    binProbeHits.set(ip, hits);
    const probe = async (url: string) => {
      const t0 = Date.now();
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 8000);
        try {
          const r = await fetch(url, { signal: ctrl.signal });
          return { status: r.status, ms: Date.now() - t0 };
        } finally { clearTimeout(timer); }
      } catch (e: any) {
        return { status: 0, ms: Date.now() - t0, error: String(e?.message || e).slice(0, 80) };
      }
    };
    const [fapi, spot] = await Promise.all([
      probe("https://fapi.binance.com/fapi/v1/ticker/price?symbol=XAUUSDT"),
      probe("https://api.binance.com/api/v3/ticker/price?symbol=BTCUSDT"),
    ]);
    return json(res, 200, { ok: true, at: now, egress: { fapi, spot } });
  }

  // P265 — PUBLIC site stats aggregate (no auth): the landing page used to
  // read the FULL siteStats/users node PER VISITOR; this cached (60s)
  // server-side aggregate reads it ONCE per minute per instance instead.
  if (action === "site-stats") {
    try {
      const rows = siteStatsCache.get("agg");
      if (rows && Date.now() - rows.at < 60_000) {
        res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=120");
        return json(res, 200, { ok: true, ...rows.val });
      }
      const db = rtdb();
      const snap = await db.ref("siteStats/users").get();
      const all = (snap?.val?.() || {}) as Record<string, Record<string, { totalTrades?: number; wins?: number; pnl?: number }>>;
      let totalTrades = 0, wins = 0, totalUsers = 0, netPnl = 0;
      for (const per of Object.values(all)) {
        const a = per?.allTime;
        if (!a) continue;
        totalTrades += a.totalTrades || 0;
        wins += a.wins || 0;
        netPnl += a.pnl || 0;
        if ((a.totalTrades || 0) > 0) totalUsers += 1;
      }
      const val = {
        totalTrades, wins, totalUsers,
        winRate: totalTrades > 0 ? +((wins / totalTrades) * 100).toFixed(1) : 0,
        netPnl: Math.round(netPnl * 100) / 100,
      };
      siteStatsCache.set("agg", { at: Date.now(), val });
      res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=120");
      return json(res, 200, { ok: true, ...val });
    } catch (e: any) {
      return json(res, 200, { ok: false, error: "STATS_UNAVAILABLE", message: String(e?.message || e) });
    }
  }

  // public platform-status probe (no auth) — maintenance/registration flags
  if (action === "platform-status") {
    const settings = await getPlatformSettings();
    // PHASE 64 §12 — public-safe health summary: only "is monitoring alive"
    // counters, never account data. Full diagnostics stay admin-only.
    let cron: { ageSec: number; processed: number; failed: number; remaining: number; lastError: string | null;
      lagCount: number | null; lagMeanMs: number | null; lagMaxMs: number | null;
      kickAgeSec: number | null; lastKickOk: boolean | null; lastKickError: string | null;
      nextHopInSec: number | null; idleStreak: number | null;
      lastHopAgeSec: number | null; lastHopDispatched: boolean | null; lastHopOk: boolean | null; lastHopError: string | null;
      // P238 — scheduler evidence for the offline-SL/TP repair: age of the
      // last AUTHENTICATED scheduler hit (browser-independent monitoring)
      schedulerAgeSec: number | null; schedulerVia: string | null } | null = null;
    try {
      const db = (await import("../lib/firebase")).firestore();
      const mon = (await db.collection("platformMonitoring").doc("tradingCron").get()).data() as any;
      // P225 — kick diagnostics: WHY the last re-seed attempt failed. These
      // are operator-level counters (no account/position data) so a dead
      // chain's cause is visible from the public probe.
      cron = {
        ageSec: mon?.lastRunAt ? Math.round((Date.now() - mon.lastRunAt) / 1000) : -1,
        processed: mon?.processed ?? 0, failed: mon?.failed ?? 0,
        remaining: mon?.remaining ?? 0, lastError: mon?.lastError ?? null,
        // P223 PART 4 — public-safe trigger-detection lag aggregates
        // (mean/max over THIS pass's automated sl/tp/stopout closes —
        // aggregate counters only, never account or position data)
        lagCount: mon?.lagCount ?? null, lagMeanMs: mon?.lagMeanMs ?? null, lagMaxMs: mon?.lagMaxMs ?? null,
        kickAgeSec: mon?.lastKickAt ? Math.round((Date.now() - mon.lastKickAt) / 1000) : null,
        lastKickOk: mon?.lastKickOk ?? null,
        lastKickError: mon?.lastKickError ?? null,
        // P227 — chain pacing + hop transport, all operator-level counters:
        // nextHopInSec > 0 = the chain is INTENTIONALLY resting (idle backoff,
        // P141) until that many seconds from now; lastHop* = the CONTINUATION
        // hop's transport outcome (the pass truth stays in ageSec/processed).
        nextHopInSec: mon?.nextHopAt ? Math.max(0, Math.round((mon.nextHopAt - Date.now()) / 1000)) : null,
        idleStreak: mon?.idleStreak ?? null,
        lastHopAgeSec: mon?.lastHopAt ? Math.round((Date.now() - mon.lastHopAt) / 1000) : null,
        lastHopDispatched: mon?.lastHopDispatched ?? null,
        lastHopOk: mon?.lastHopOk ?? null,
        lastHopError: mon?.lastHopError ?? null,
        // P238 — how long ago did an authenticated scheduler (Vercel cron /
        // external minute scheduler / GHA) actually hit cron-evaluate
        schedulerAgeSec: mon?.lastSchedulerHit?.at ? Math.round((Date.now() - mon.lastSchedulerHit.at) / 1000) : null,
        schedulerVia: mon?.lastSchedulerHit?.via ?? null,
      };
    } catch { /* monitoring read is best-effort */ }
    return json(res, 200, { maintenance: settings.maintenanceMode, registrationOpen: settings.registrationOpen, challengesEnabled: CHALLENGES_ENABLED, cron });
  }

  // P83 §5 — public level leaderboard: traders ranked by economy.xp/level
  // (the dashboard card moved from win-rate ranking to levels per the owner).
  // No new Vercel function — rides the trading dispatcher (Hobby 12/12 limit).
  if (action === "levels") {
    // P115-CPU §5 — bounded display cache (45s): the handler reads the FULL
    // economy + usernames RTDB nodes and sorts in memory on every request,
    // and the client polls it every 60s (multiple tabs/users multiply the
    // whole-node reads). The board is display-only data; the cached rows are
    // the exact result of the same computation, so ordering, tie-breaking
    // and privacy are unchanged — only the refresh cadence is bounded.
    const cachedLevels = levelsCache.get("rows");
    if (cachedLevels && Date.now() - cachedLevels.at < LEVELS_TTL_MS) {
      res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=120");
      return json(res, 200, { rows: cachedLevels.rows });
    }
    const db = rtdb();
    // Whole-node read + in-memory sort: orderByChild("xp") requires a
    // ".indexOn": "xp" rule deployed in the DB — the 83R hotfix can't reach
    // the rules console, so the economy node is fetched once and sorted here
    // (same whole-node pattern the client leaderboard used on siteStats).
    const snap = await db.ref("economy").get();
    const val = (snap.val() || {}) as Record<string, any>;
    const rows: Array<{ uid: string; name: string | null; level: number; xp: number }> = [];
    for (const [uid, eco] of Object.entries(val)) {
      if (!eco || typeof eco !== "object") continue;
      const xp = Math.floor(Number(eco.xp) || 0);
      const level = Math.min(Math.floor(Number(eco.level) || levelForXp(xp)) || 0, 100);
      if (level < 1 || xp <= 0) continue;
      rows.push({ uid, name: null, level, xp });
    }
    rows.sort((a, b) => b.xp - a.xp || b.level - a.level);
    const top = rows.slice(0, 50);
    try {
      const namesSnap = await db.ref("usernames").once("value");
      const map = (namesSnap.val() || {}) as Record<string, string>;
      const byUid: Record<string, string> = {};
      for (const [name, uid] of Object.entries(map)) if (typeof uid === "string") byUid[uid] = name;
      for (const r of top) r.name = byUid[r.uid] || null;
    } catch { /* anonymous rows */ }
    levelsCache.set("rows", { at: Date.now(), rows: top.map(({ uid: _uid, name, level, xp }) => ({ name, level, xp })) });
    res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=120");
    return json(res, 200, { rows: top.map(({ uid: _uid, name, level, xp }) => ({ name, level, xp })) });
  }

  // PHASE 62 §3 — server-authoritative trade-lifecycle evaluation entry
  // point. Runs WITHOUT a user token: guarded by the same CRON_SECRET
  // Bearer pattern as alerts-cron (Vercel Cron sends it natively). An
  // external minute-level scheduler (Upstash QStash / cron-job.org) hits
  // /api/trading?action=cron-evaluate; the vercel.json daily cron is the
  // guaranteed catch-up floor.
  if (action === "cron-evaluate") {
    // PHASE 64 §3 — the chain hop MUST be authenticated. On Vercel an unset
    // CRON_SECRET would leave the endpoint wide open to anyone (it triggers
    // evaluation of every account) — hard-fail in production instead.
    const secret = process.env.CRON_SECRET;
    if (!secret && process.env.VERCEL === "1") {
      return json(res, 401, { ok: false, error: "CRON_SECRET_NOT_CONFIGURED" });
    }
    if (secret) {
      const got = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
      if (!safeSecretCompare(got, secret)) return json(res, 401, { ok: false, error: "UNAUTHORIZED" });
    }
    // P238 — INDEPENDENT scheduler evidence: every authenticated scheduler
    // hit (Vercel cron or an external minute scheduler) stamps the monitor
    // doc, so "monitoring ran without a browser" is VERIFIABLE from the
    // public platform-status probe instead of just claimed. Merge-write so
    // the chain's own fields are never clobbered; best-effort (a
    // instrumentation failure must never block the sweep).
    void (async () => {
      try {
        const fdb = (await import("../lib/firebase")).firestore();
        await fdb.collection("platformMonitoring").doc("tradingCron").set({
          lastSchedulerHit: {
            at: Date.now(),
            via: req.headers["x-vercel-cron"] ? "vercel-cron" : String(req.headers["user-agent"] || "external").split(" ")[0].slice(0, 40),
          },
        }, { merge: true });
      } catch { /* instrumentation is best-effort */ }
    })();
    try {
      // P229 — the hop invocation now runs a bounded IN-PROCESS sequence of
      // passes (runTradingChain) instead of a single pass that then tried to
      // HTTP-self-chain (three proven failure modes, see runTradingChain).
      // The caller (kick) awaits this response, so the invocation stays
      // alive — the freeze/disconnect hazards never apply. The kick caps the
      // hang at ~4 passes; the request body may lower it, never raise it
      // past 10 (the floor uses 10 with no user waiting).
      // default 3: the caller is usually the client heartbeat (15s fetch
      // timeout) — 3 passes ≈ 9s keeps the hang safely inside it
      const asked = Number((req.body as { passes?: number } | undefined)?.passes) || 3;
      const passes = Math.max(1, Math.min(10, Math.floor(asked)));
      const result = await runTradingChain(50_000, passes);
      return json(res, result.ok ? 200 : 503, result);
    } catch (e) {
      return json(res, 500, { ok: false, error: e instanceof Error ? e.message : String(e) });
    }
  }

  // PHASE 67 — manual/ops lever for the server-side spot recorder: one
  // gold-api sample per code folded into the shared spotTicks store (the
  // transaction claim inside recorderStep makes concurrent calls idempotent).
  // Same CRON_SECRET Bearer guard as cron-evaluate — this writes SHARED
  // market data and must never be anonymously callable. The normal driver is
  // the trading-cron chain itself; this action exists for backfills after an
  // outage and for external health checks.
  if (action === "recorder-step") {
    const secret = process.env.CRON_SECRET;
    if (!secret && process.env.VERCEL === "1") {
      return json(res, 401, { ok: false, error: "CRON_SECRET_NOT_CONFIGURED" });
    }
    if (secret) {
      const got = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
      if (!safeSecretCompare(got, secret)) return json(res, 401, { ok: false, error: "UNAUTHORIZED" });
    }
    try {
      const { recorderStep } = await import("../lib/spot-recorder");
      const diag = await recorderStep();
      return json(res, 200, diag);
    } catch (e) {
      return json(res, 500, { ok: false, error: e instanceof Error ? e.message : String(e) });
    }
  }

  // admin surface — role matrix enforced server-side (never frontend checks)
  if (action.startsWith("admin-")) {
    const route = adminRoutes[action];
    if (!route) return json(res, 400, { error: "BAD_ACTION", message: "Unknown admin action" });
    if (!ADMIN_GET_ACTIONS.has(action)) assertPost(req);
    const admin = await requireUser(req);
    const role = await getAdminRole(admin);
    const body = bodyOf(req);
    if (action === "admin-account-action") {
      assertRole(role, body?.action === "reset" ? "account.reset" : "account.suspend");
    } else {
      assertRole(role, ADMIN_MIN_ACTION[action] || "settings.write");
    }
    return route(req, res, admin, body);
  }

  const route = routes[action];
  if (!route) {
    return json(res, 400, { error: "BAD_ACTION", message: "Unknown trading action" });
  }
  // read-only actions accept GET — everything else is POST-only (state changes)
    // P95: payout-summary added — its absence made the GET query 405 and the
  // payout panel render the generic "Something went wrong" for every account
  // type (Instant included). Set hoisted to module scope + exported below.
  const GET_ACTIONS = TRADING_GET_ACTIONS;
  if (GET_ACTIONS.has(action)) {
    // GET with bearer token (read-only)
    const user = await requireUser(req);
    return route(req, res, user, {});
  }
  assertPost(req);
  const user = await requireUser(req);
  return route(req, res, user, bodyOf(req));
});
