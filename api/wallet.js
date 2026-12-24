import { createRequire as __cR } from 'module';
const require = __cR(import.meta.url);
var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res) => function __init() {
  return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// shared/roles.ts
function str(v, max) {
  return String(typeof v === "string" ? v : "").trim().slice(0, max);
}
function sanitizePlatformSettings(raw, current) {
  const base = current || PLATFORM_SETTINGS_DEFAULTS;
  const allowed = Array.isArray(raw?.allowedLeverages) ? KNOWN_LEVERAGES.filter((l) => raw.allowedLeverages.includes(l)) : base.allowedLeverages;
  const custom = Array.isArray(raw?.customSymbols) ? Array.from(new Set(raw.customSymbols.map((s) => String(s).trim().toUpperCase()).filter(Boolean))).slice(0, 60) : base.customSymbols;
  const dc = raw?.defaultChallenge || {};
  return {
    maintenanceMode: raw?.maintenanceMode === void 0 ? base.maintenanceMode : !!raw.maintenanceMode,
    registrationOpen: raw?.registrationOpen === void 0 ? base.registrationOpen : !!raw.registrationOpen,
    symbolsMode: raw?.symbolsMode === "custom" ? "custom" : raw?.symbolsMode === "all" ? "all" : base.symbolsMode,
    customSymbols: custom,
    defaultAccountBalance: num(raw?.defaultAccountBalance, 5e3, 1e6, base.defaultAccountBalance),
    defaultChallenge: {
      profitTargetPct: dc.profitTargetPct === void 0 ? base.defaultChallenge.profitTargetPct : optNum(dc.profitTargetPct, 0.5, 100),
      dailyLossLimitPct: dc.dailyLossLimitPct === void 0 ? base.defaultChallenge.dailyLossLimitPct : optNum(dc.dailyLossLimitPct, 0.5, 50),
      maxDrawdownPct: dc.maxDrawdownPct === void 0 ? base.defaultChallenge.maxDrawdownPct : optNum(dc.maxDrawdownPct, 0.5, 50),
      minTradingDays: num(dc.minTradingDays, 0, 60, base.defaultChallenge.minTradingDays),
      maxTradingDays: dc.maxTradingDays === void 0 ? base.defaultChallenge.maxTradingDays : optNum(dc.maxTradingDays, 0, 365),
      maxOpenPositions: dc.maxOpenPositions === void 0 ? base.defaultChallenge.maxOpenPositions : optNum(dc.maxOpenPositions, 1, 30)
    },
    allowedLeverages: allowed.length ? allowed : base.allowedLeverages,
    defaultLeverage: allowed.includes(Number(raw?.defaultLeverage)) ? Number(raw.defaultLeverage) : allowed.includes(base.defaultLeverage) ? base.defaultLeverage : base.defaultLeverage,
    maxLotPerOrder: raw?.maxLotPerOrder === void 0 ? base.maxLotPerOrder : optNum(raw.maxLotPerOrder, 0.01, 100),
    propPayout: {
      minPayoutUsd: num(raw?.propPayout?.minPayoutUsd, 0, 1e4, base.propPayout.minPayoutUsd),
      cooldownDays: num(raw?.propPayout?.cooldownDays, 0, 365, base.propPayout.cooldownDays),
      defaultProfitSplitPct: num(raw?.propPayout?.defaultProfitSplitPct, 70, 95, base.propPayout.defaultProfitSplitPct)
    },
    commissionPerLotUsd: num(raw?.commissionPerLotUsd, 0, 100, base.commissionPerLotUsd),
    spreadMultiplier: num(raw?.spreadMultiplier, 0.5, 5, base.spreadMultiplier),
    // P134 — display strings only, trimmed + length-capped; a malformed
    // patch can never inject markup beyond the cap or break the shape
    p2pDeposit: {
      visaCard: str(raw?.p2pDeposit?.visaCard, 34),
      visaHolder: str(raw?.p2pDeposit?.visaHolder, 64),
      uzcardCard: str(raw?.p2pDeposit?.uzcardCard, 34),
      uzcardHolder: str(raw?.p2pDeposit?.uzcardHolder, 64),
      instructions: str(raw?.p2pDeposit?.instructions, 500)
    },
    updatedAt: Date.now(),
    updatedBy: null
  };
}
var ADMIN_ROLES, PLATFORM_SETTINGS_DEFAULTS, num, optNum, KNOWN_LEVERAGES;
var init_roles = __esm({
  "shared/roles.ts"() {
    "use strict";
    ADMIN_ROLES = ["analyst", "moderator", "admin", "super_admin"];
    PLATFORM_SETTINGS_DEFAULTS = {
      maintenanceMode: false,
      registrationOpen: true,
      symbolsMode: "all",
      customSymbols: [],
      defaultAccountBalance: 1e4,
      defaultChallenge: {
        profitTargetPct: 10,
        dailyLossLimitPct: 5,
        maxDrawdownPct: 10,
        minTradingDays: 3,
        maxTradingDays: 30,
        maxOpenPositions: 10
      },
      propPayout: { minPayoutUsd: 50, cooldownDays: 14, defaultProfitSplitPct: 80 },
      allowedLeverages: [10, 20, 30, 50, 100, 200, 500],
      defaultLeverage: 100,
      maxLotPerOrder: null,
      commissionPerLotUsd: 0,
      spreadMultiplier: 1,
      p2pDeposit: { visaCard: "", visaHolder: "", uzcardCard: "", uzcardHolder: "", instructions: "" },
      updatedAt: null,
      updatedBy: null
    };
    num = (v, lo, hi, fallback) => {
      const n = Number(v);
      if (v == null || v === "" || !Number.isFinite(n)) return fallback;
      return Math.min(hi, Math.max(lo, n));
    };
    optNum = (v, lo, hi) => {
      const n = Number(v);
      if (v == null || v === "" || !Number.isFinite(n)) return null;
      return Math.min(hi, Math.max(lo, n));
    };
    KNOWN_LEVERAGES = [10, 20, 30, 50, 100, 200, 500];
  }
});

// shared/owner.ts
function resolveRoleFrom(uid, email, inputs) {
  const em = String(email || "").trim().toLowerCase();
  if (typeof inputs.rtdbRole === "string" && ADMIN_ROLES.includes(inputs.rtdbRole)) {
    return inputs.rtdbRole;
  }
  if (uid === OWNER_UID && (!em || em === OWNER_EMAIL)) return "super_admin";
  if (inputs.adminsFlag === true) return "admin";
  const listed = parseAdminEmails(inputs.adminEmails);
  if (em) {
    const at = listed.indexOf(em);
    if (at >= 0) return at === 0 ? "super_admin" : "admin";
  }
  return null;
}
function parseAdminEmails(raw) {
  return String(raw || "").toLowerCase().split(",").map((s) => s.trim()).filter(Boolean);
}
var OWNER_UID, OWNER_EMAIL;
var init_owner = __esm({
  "shared/owner.ts"() {
    "use strict";
    init_roles();
    OWNER_UID = "67oikpFvivNDrqNpXnekm26kEXL2";
    OWNER_EMAIL = "inspireisback7@gmail.com";
  }
});

// api/_src/lib/firebase.ts
var firebase_exports = {};
__export(firebase_exports, {
  HttpError: () => HttpError,
  adminAuth: () => adminAuth,
  assertPost: () => assertPost,
  decrementAmount: () => decrementAmount,
  decrementCounter: () => decrementCounter,
  firestore: () => firestore,
  handle: () => handle,
  indexReadyError: () => indexReadyError,
  json: () => json,
  localDate: () => localDate,
  logLedger: () => logLedger,
  previousDate: () => previousDate,
  requireAdmin: () => requireAdmin,
  requireUser: () => requireUser,
  resolveAdminRole: () => resolveAdminRole,
  rtdb: () => rtdb,
  safeSecretCompare: () => safeSecretCompare
});
import * as adminNamespace from "firebase-admin";
import { timingSafeEqual } from "node:crypto";
function safeSecretCompare(got, secret) {
  try {
    const a = Buffer.from(got);
    const b = Buffer.from(secret);
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
function getServiceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed.project_id && parsed.client_email && parsed.private_key) {
        return {
          projectId: parsed.project_id,
          clientEmail: parsed.client_email,
          privateKey: String(parsed.private_key).replace(/\\n/g, "\n")
        };
      }
    } catch {
      throw new Error("FIREBASE_SERVICE_ACCOUNT is set but is not valid JSON");
    }
  }
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;
  if (projectId && clientEmail && privateKey) {
    return {
      projectId,
      clientEmail,
      privateKey: privateKey.replace(/\\n/g, "\n")
    };
  }
  return null;
}
function ensureApp() {
  if (app) return app;
  const account = getServiceAccount();
  if (!account) {
    throw new HttpError(
      500,
      "SERVER_NOT_CONFIGURED",
      "Missing FIREBASE_SERVICE_ACCOUNT (or FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY) environment variables on the server."
    );
  }
  app = admin.initializeApp({
    credential: admin.credential.cert({
      projectId: account.projectId,
      clientEmail: account.clientEmail,
      privateKey: account.privateKey
    }),
    databaseURL: process.env.FIREBASE_DATABASE_URL || `https://${account.projectId}-default-rtdb.firebaseio.com`
  });
  return app;
}
async function requireUser(req) {
  const header = req.headers?.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : null;
  if (!token) throw new HttpError(401, "MISSING_TOKEN", "Missing Authorization bearer token");
  ensureApp();
  let decoded;
  try {
    decoded = await admin.auth().verifyIdToken(token);
  } catch {
    throw new HttpError(401, "INVALID_TOKEN", "Invalid or expired token");
  }
  if (!decoded?.uid) throw new HttpError(401, "INVALID_TOKEN", "Invalid token payload");
  return { uid: decoded.uid, email: decoded.email, name: decoded.name };
}
async function resolveAdminRole(user) {
  let rtdbRole = null;
  let adminsFlag = null;
  try {
    rtdbRole = (await rtdb().ref(`adminRoles/${user.uid}`).once("value")).val() ?? null;
  } catch {
  }
  try {
    adminsFlag = (await rtdb().ref(`admins/${user.uid}`).once("value")).val() === true;
  } catch {
  }
  return resolveRoleFrom(user.uid, String(user.email || ""), {
    rtdbRole,
    adminsFlag,
    adminEmails: process.env.ADMIN_EMAILS || ""
  });
}
async function requireAdmin(req) {
  const user = await requireUser(req);
  const role = await resolveAdminRole(user);
  if (!role) {
    try {
      await logLedger({
        type: "admin_forbidden",
        target: user.uid,
        email: String(user.email || "").slice(0, 120),
        adminEmailsConfigured: parseAdminEmails(process.env.ADMIN_EMAILS).length > 0,
        adminsFlag: false
      });
    } catch {
    }
    throw new HttpError(403, "FORBIDDEN", "Owner access required");
  }
  return user;
}
function rtdb() {
  ensureApp();
  return admin.database();
}
function json(res, status, data) {
  res.status(status).json(data);
}
function handle(fn) {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.code, message: err.message });
      } else {
        console.error("[api] unexpected error:", err);
        const msg = String(err?.message || err);
        const quota = /RESOURCE_EXHAUSTED|Quota exceeded|resource-exhausted/i.test(msg) || err?.code === 8;
        try {
          await rtdb().ref("ledger").push({
            type: quota ? "quota_blocked" : "api_unexpected_error",
            path: String(req?.url || "").slice(0, 120),
            message: msg.slice(0, 300),
            stack: quota ? "" : String(err?.stack || "").slice(0, 600),
            service: quota ? "firestore (gRPC code 8)" : null,
            at: Date.now()
          });
        } catch {
        }
        if (quota) {
          res.status(503).json({ error: "QUOTA_EXHAUSTED", message: "Firebase quota exceeded \u2014 operations will work again after the quota resets (or upgrade the Firebase plan)" });
        } else {
          res.status(500).json({ error: "INTERNAL", message: "Unexpected server error" });
        }
      }
    }
  };
}
function assertPost(req) {
  if (req.method !== "POST") throw new HttpError(405, "METHOD_NOT_ALLOWED", "POST only");
}
function indexReadyError(e) {
  const msg = String(e?.message || e || "");
  if (e?.code === 9 || /FAILED_PRECONDITION|requires (a|an) .*index/i.test(msg)) {
    const pid = adminNamespace.apps?.[0]?.options?.projectId || "inspiretrade";
    return new HttpError(
      503,
      "INDEX_BUILDING",
      `Firestore single-field COLLECTION_GROUP index missing \u2014 create it: Firebase console \u2192 Firestore \u2192 Indexes \u2192 Single-field \u2192 Add exemption \u2192 https://console.firebase.google.com/project/${pid}/firestore/indexes (or deploy firestore.indexes.json). Retries are fine while it builds.`
    );
  }
  return e;
}
async function decrementCounter(ref, insufficientError) {
  const before = (await ref.get()).val() || 0;
  const tx = await ref.transaction((c) => {
    const v = c || 0;
    return v >= 1 ? v - 1 : v;
  });
  const after = tx?.snapshot?.val?.() ?? 0;
  if (!tx?.committed || after >= before) {
    throw insufficientError;
  }
  return after;
}
async function decrementAmount(ref, amount, insufficientError) {
  if (!Number.isFinite(amount) || amount <= 0) throw insufficientError;
  const before = (await ref.get()).val() || 0;
  const tx = await ref.transaction((c) => {
    const v = c || 0;
    return v >= amount ? v - amount : v;
  });
  const after = tx?.snapshot?.val?.() ?? 0;
  if (!tx?.committed || after >= before) {
    throw insufficientError;
  }
  return after;
}
function localDate(offsetHours = 5, d = /* @__PURE__ */ new Date()) {
  return new Date(d.getTime() + offsetHours * 3600 * 1e3).toISOString().slice(0, 10);
}
function previousDate(dateStr) {
  const d = /* @__PURE__ */ new Date(dateStr + "T00:00:00Z");
  return new Date(d.getTime() - 864e5).toISOString().slice(0, 10);
}
async function logLedger(entry) {
  try {
    await rtdb().ref("ledger").push({ ...entry, at: Date.now() });
  } catch (e) {
    console.error("[api] ledger write failed", e);
  }
}
function firestore() {
  ensureApp();
  return admin.firestore();
}
function adminAuth() {
  ensureApp();
  return admin.auth();
}
var admin, HttpError, app;
var init_firebase = __esm({
  "api/_src/lib/firebase.ts"() {
    "use strict";
    init_owner();
    admin = adminNamespace.default ?? adminNamespace;
    HttpError = class extends Error {
      constructor(status, code, message) {
        super(message || code);
        this.status = status;
        this.code = code;
      }
    };
    app = null;
  }
});

// api/_src/lib/platform.ts
var platform_exports = {};
__export(platform_exports, {
  getAdminRole: () => getAdminRole,
  getPlatformSettings: () => getPlatformSettings,
  invalidateSettingsCache: () => invalidateSettingsCache,
  writeAdminAlert: () => writeAdminAlert
});
async function getAdminRole(user) {
  return resolveAdminRole(user);
}
async function writeAdminAlert(alert, throttleKey, cooldownMs = 10 * 6e4) {
  try {
    if (throttleKey) {
      const stateRef = rtdb().ref(`adminAlertsState/${throttleKey.replace(/[.#$/[\]]/g, "_")}`);
      const last = (await stateRef.once("value")).val();
      if (typeof last === "number" && Date.now() - last < cooldownMs) return false;
      await stateRef.set(Date.now());
    }
    await rtdb().ref("adminAlerts").push({ ...alert, at: Date.now(), read: false });
    return true;
  } catch (e) {
    console.error("[api] admin alert write failed", e);
    return false;
  }
}
async function getPlatformSettings(force = false) {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache.settings;
  let settings = PLATFORM_SETTINGS_DEFAULTS;
  try {
    const snap = await firestore().collection("platformSettings").doc("global").get();
    if (snap.exists) {
      const raw = snap.data() || {};
      settings = sanitizePlatformSettings({ ...PLATFORM_SETTINGS_DEFAULTS, ...raw });
    }
  } catch (e) {
    console.error("[api] platform settings read failed \u2014 using defaults", e);
  }
  cache = { at: Date.now(), settings };
  return settings;
}
function invalidateSettingsCache() {
  cache = null;
}
var cache, CACHE_MS;
var init_platform = __esm({
  "api/_src/lib/platform.ts"() {
    "use strict";
    init_firebase();
    init_roles();
    cache = null;
    CACHE_MS = 6e4;
  }
});

// api/_src/lib/notify.ts
function notifRecord(p) {
  return {
    category: p.category,
    title: String(p.title).slice(0, 200),
    body: p.body ? String(p.body).slice(0, 400) : null,
    url: p.url || null,
    priority: p.priority || "normal",
    at: p.at ?? Date.now(),
    readAt: null
  };
}
async function pushNotif(db2, uid, notifId, p) {
  const key = notifId.length > 700 ? notifId.slice(0, 700) : notifId;
  await db2.ref(`notifications/${uid}/${key}`).update(notifRecord(p)).catch(() => {
  });
}
async function pushTradeDigestNotif(db2, uid, notifId, addCount, addNetUsd, url = "/prop-firm") {
  const key = notifId.length > 700 ? notifId.slice(0, 700) : notifId;
  await db2.ref(`notifications/${uid}/${key}`).transaction((cur) => {
    const base = notifRecord({ category: "trading", title: "", body: "", url, priority: "normal" });
    const count = Math.max(0, Math.round(Number(cur?.count) || 0)) + Math.max(0, Math.round(Number(addCount) || 0));
    const net = r2(Number(cur?.netUsd) || 0) + r2(Number(addNetUsd) || 0);
    const sign = net >= 0 ? "+" : "-";
    return {
      ...base,
      count,
      netUsd: r2(net),
      title: `${count} trade${count === 1 ? "" : "s"} closed today`,
      body: `Net PnL ${sign}$${Math.abs(net).toFixed(2)} across ${count} closed trade${count === 1 ? "" : "s"} today (realized, prop account).`,
      at: Date.now()
    };
  }).catch(() => {
  });
}
function utcDayKey(now) {
  return new Date(now).toISOString().slice(0, 10).replace(/-/g, "");
}
function r2(v) {
  return Math.round((Number(v) || 0) * 100) / 100;
}
var init_notify = __esm({
  "api/_src/lib/notify.ts"() {
    "use strict";
  }
});

// shared/terminal.ts
function getInstrument(symbol) {
  return INSTRUMENTS.find((i) => i.symbol === symbol.toUpperCase());
}
var INSTRUMENTS, VISIBLE_INSTRUMENTS, SPOT_PRICE_BANDS;
var init_terminal = __esm({
  "shared/terminal.ts"() {
    "use strict";
    INSTRUMENTS = [
      // ---- Metals — SPOT prices only. Yahoo has no spot gold/silver symbol
      // (XAUUSD=X 404s), so history comes from stooq's spot CSV (primary) with
      // Yahoo's COMEX contract as a LAST-RESORT fallback that the badge labels
      // explicitly as futures. The live tail is gold-api's keyless spot feed.
      // PAXGUSDT / XAUTUSDT are tokenized assets (~0.4% below spot) and are
      // deliberately NOT used — they are different financial instruments.
      // P110 (owner) — TEMPORARILY DELISTED: hidden from every user-facing picker
      // (the gold instrument users trade is the Binance XAUUSDT perp below, shown
      // as "XAUUSD"). The config stays so existing XAUUSD positions/watchlist
      // entries still resolve and price — restore by deleting the hidden flag.
      { symbol: "XAUUSD", hidden: true, name: "Gold Spot / U.S. Dollar", assetClass: "metal", digits: 2, pipSize: 0.1, contractSize: 100, quote: "USD", feed: "quotes", yahoo: "GC=F", spotCode: "XAU", underlier: "spot", session: "Sun 22:00 \u2013 Fri 21:00 UTC (24/5)", tickSize: 0.01, priceBand: [1e3, 2e4], feedLabel: "gold-api spot (chart + execution) \xB7 history stooq (spot)" },
      // PHASE 99 — temporary gold market-data solution: Binance USDⓈ-M Futures
      // XAUUSDT Perpetual (audited live: bookTicker/klines REST+WS, 24/7 candles,
      // M1 history from 2025-12-11). A DISTINCT instrument — never merged with
      // XAUUSD spot (different underlier, different price convention: Binance
      // LAST price; gold-api spot keeps powering XAUUSD untouched). Simulated
      // trading only — no orders ever reach Binance. contractSize 100 mirrors the
      // XAUUSD lot convention so sizing/P&L feel identical to gold traders.
      { symbol: "XAUUSDT", name: "Gold Perpetual / TetherUS (Binance Futures)", assetClass: "metal", digits: 2, pipSize: 0.1, contractSize: 100, quote: "USDT", feed: "binance", binance: "XAUUSDT", underlier: "futures", session: "24/7", tickSize: 0.01, priceBand: [1e3, 2e4], feedLabel: "Binance XAUUSDT Perpetual \xB7 LAST price (chart + execution)" },
      { symbol: "XAGUSD", name: "Silver Spot / U.S. Dollar", hidden: true, assetClass: "metal", digits: 3, pipSize: 0.01, contractSize: 5e3, quote: "USD", feed: "quotes", yahoo: "SI=F", spotCode: "XAG", underlier: "spot", session: "Sun 22:00 \u2013 Fri 21:00 UTC (24/5)", tickSize: 1e-3, priceBand: [5, 200], feedLabel: "gold-api spot (chart + execution) \xB7 history stooq (spot)" },
      // ---- Forex majors — TrueFX prices the 10 majors LIVE (genuine bid/ask:
      // the chart paints BID to match Dukascopy's BID-side history, execution
      // quotes take the mid). Yahoo's FX identifiers are the genuine interbank
      // spot market but delayed by Yahoo's distribution — they supply history
      // and the execution fallback for pairs TrueFX does not carry (NZDUSD).
      { symbol: "EURUSD", name: "Euro / U.S. Dollar", assetClass: "forex", digits: 5, pipSize: 1e-4, contractSize: 1e5, quote: "USD", feed: "quotes", yahoo: "EURUSD=X", underlier: "spot", session: "Sun 22:00 \u2013 Fri 21:00 UTC (24/5)", tickSize: 1e-5, priceBand: [0.5, 2], feedLabel: "TrueFX live \xB7 Yahoo history (delayed)" },
      { symbol: "GBPUSD", name: "British Pound / U.S. Dollar", assetClass: "forex", digits: 5, pipSize: 1e-4, contractSize: 1e5, quote: "USD", feed: "quotes", yahoo: "GBPUSD=X", underlier: "spot", session: "Sun 22:00 \u2013 Fri 21:00 UTC (24/5)", tickSize: 1e-5, priceBand: [0.9, 2.2], feedLabel: "TrueFX live \xB7 Yahoo history (delayed)" },
      { symbol: "USDJPY", name: "U.S. Dollar / Japanese Yen", assetClass: "forex", digits: 3, pipSize: 0.01, contractSize: 1e5, quote: "JPY", feed: "quotes", yahoo: "USDJPY=X", underlier: "spot", session: "Sun 22:00 \u2013 Fri 21:00 UTC (24/5)", tickSize: 1e-3, priceBand: [80, 250], feedLabel: "TrueFX live \xB7 Yahoo history (delayed)" },
      { symbol: "AUDUSD", name: "Australian Dollar / U.S. Dollar", assetClass: "forex", digits: 5, pipSize: 1e-4, contractSize: 1e5, quote: "USD", feed: "quotes", yahoo: "AUDUSD=X", underlier: "spot", session: "Sun 22:00 \u2013 Fri 21:00 UTC (24/5)", tickSize: 1e-5, priceBand: [0.4, 1.3], feedLabel: "TrueFX live \xB7 Yahoo history (delayed)" },
      { symbol: "NZDUSD", name: "New Zealand Dollar / U.S. Dollar", assetClass: "forex", digits: 5, pipSize: 1e-4, contractSize: 1e5, quote: "USD", feed: "quotes", yahoo: "NZDUSD=X", underlier: "spot", session: "Sun 22:00 \u2013 Fri 21:00 UTC (24/5)", tickSize: 1e-5, priceBand: [0.4, 1.2], feedLabel: "Yahoo FX spot (delayed)" },
      { symbol: "USDCAD", name: "U.S. Dollar / Canadian Dollar", assetClass: "forex", digits: 5, pipSize: 1e-4, contractSize: 1e5, quote: "CAD", feed: "quotes", yahoo: "USDCAD=X", underlier: "spot", session: "Sun 22:00 \u2013 Fri 21:00 UTC (24/5)", tickSize: 1e-5, priceBand: [0.9, 2], feedLabel: "TrueFX live \xB7 Yahoo history (delayed)" },
      { symbol: "USDCHF", name: "U.S. Dollar / Swiss Franc", assetClass: "forex", digits: 5, pipSize: 1e-4, contractSize: 1e5, quote: "CHF", feed: "quotes", yahoo: "USDCHF=X", underlier: "spot", session: "Sun 22:00 \u2013 Fri 21:00 UTC (24/5)", tickSize: 1e-5, priceBand: [0.6, 1.6], feedLabel: "TrueFX live \xB7 Yahoo history (delayed)" },
      // ---- Crypto — Binance is the industry-standard price venue. Binance
      // quotes USDT pairs (BTC/USDT), the badge discloses that basis (USDT ≈ USD).
      { symbol: "BTCUSD", name: "Bitcoin / U.S. Dollar", assetClass: "crypto", digits: 2, pipSize: 0.01, contractSize: 1, quote: "USD", feed: "binance", binance: "BTCUSDT", underlier: "spot", session: "24/7", tickSize: 0.01, priceBand: [5e3, 5e5], feedLabel: "Binance \xB7 BTC/USDT (USDT \u2248 USD)" },
      { symbol: "ETHUSD", name: "Ethereum / U.S. Dollar", assetClass: "crypto", digits: 2, pipSize: 0.01, contractSize: 1, quote: "USD", feed: "binance", binance: "ETHUSDT", underlier: "spot", session: "24/7", tickSize: 0.01, priceBand: [100, 2e4], feedLabel: "Binance \xB7 ETH/USDT (USDT \u2248 USD)" },
      { symbol: "SOLUSD", name: "Solana / U.S. Dollar", assetClass: "crypto", digits: 2, pipSize: 0.01, contractSize: 1, quote: "USD", feed: "binance", binance: "SOLUSDT", underlier: "spot", session: "24/7", tickSize: 0.01, priceBand: [5, 2e3], feedLabel: "Binance \xB7 SOL/USDT (USDT \u2248 USD)" },
      { symbol: "XRPUSD", name: "XRP / U.S. Dollar", assetClass: "crypto", digits: 4, pipSize: 1e-4, contractSize: 1, quote: "USD", feed: "binance", binance: "XRPUSDT", underlier: "spot", session: "24/7", tickSize: 1e-4, priceBand: [0.05, 20], feedLabel: "Binance \xB7 XRP/USDT (USDT \u2248 USD)" },
      // ---- Indices — CFD reference levels tracked from the underlying index.
      { symbol: "NAS100", name: "US Tech 100 (NDX)", assetClass: "index", digits: 1, pipSize: 1, contractSize: 1, quote: "USD", feed: "quotes", yahoo: "^NDX", underlier: "index", session: "Mon\u2013Fri 13:30\u201320:00 UTC (US cash)", tickSize: 0.25, priceBand: [3e3, 4e4], feedLabel: "Yahoo index (delayed)" },
      { symbol: "US30", name: "Wall Street 30 (DJI)", assetClass: "index", digits: 1, pipSize: 1, contractSize: 1, quote: "USD", feed: "quotes", yahoo: "^DJI", underlier: "index", session: "Mon\u2013Fri 13:30\u201320:00 UTC (US cash)", tickSize: 1, priceBand: [1e4, 8e4], feedLabel: "Yahoo index (delayed)" },
      { symbol: "SPX500", name: "US 500 (S&P 500)", assetClass: "index", digits: 1, pipSize: 1, contractSize: 1, quote: "USD", feed: "quotes", yahoo: "^GSPC", underlier: "index", session: "Mon\u2013Fri 13:30\u201320:00 UTC (US cash)", tickSize: 0.25, priceBand: [1500, 15e3], feedLabel: "Yahoo index (delayed)" },
      { symbol: "GER40", name: "Germany 40 (DAX)", assetClass: "index", digits: 1, pipSize: 1, contractSize: 1, quote: "EUR", feed: "quotes", yahoo: "^GDAXI", underlier: "index", session: "Mon\u2013Fri 08:00\u201321:00 UTC (Xetra)", tickSize: 1, priceBand: [5e3, 5e4], feedLabel: "Yahoo index (delayed)" },
      { symbol: "UK100", name: "UK 100 (FTSE 100)", assetClass: "index", digits: 1, pipSize: 1, contractSize: 1, quote: "GBP", feed: "quotes", yahoo: "^FTSE", underlier: "index", session: "Mon\u2013Fri 08:00\u201316:30 UTC (LSE)", tickSize: 0.5, priceBand: [3e3, 2e4], feedLabel: "Yahoo index (delayed)" }
    ];
    VISIBLE_INSTRUMENTS = INSTRUMENTS.filter((i) => !i.hidden);
    SPOT_PRICE_BANDS = {
      XAU: getInstrument("XAUUSD")?.priceBand ?? [1e3, 2e4],
      XAG: getInstrument("XAGUSD")?.priceBand ?? [5, 200]
    };
  }
});

// shared/sessions.ts
function tzWallClock(tz, instant) {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    weekday: "short"
  });
  const parts = dtf.formatToParts(new Date(instant));
  const get = (t) => parts.find((p) => p.type === t)?.value ?? "";
  const h = Number(get("hour")) % 24;
  return {
    y: Number(get("year")),
    mo: Number(get("month")),
    d: Number(get("day")),
    h,
    mi: Number(get("minute")),
    s: Number(get("second")),
    weekday: Math.max(0, WEEKDAYS.indexOf(get("weekday")))
  };
}
var SESSIONS, WEEKDAYS;
var init_sessions = __esm({
  "shared/sessions.ts"() {
    "use strict";
    SESSIONS = [
      { id: "sydney", city: "Sydney", tz: "Australia/Sydney", flag: "\u{1F1E6}\u{1F1FA}", openMin: 7 * 60, closeMin: 16 * 60 },
      { id: "tokyo", city: "Tokyo", tz: "Asia/Tokyo", flag: "\u{1F1EF}\u{1F1F5}", openMin: 9 * 60, closeMin: 18 * 60 },
      { id: "london", city: "London", tz: "Europe/London", flag: "\u{1F1EC}\u{1F1E7}", openMin: 8 * 60, closeMin: 17 * 60 },
      { id: "newyork", city: "New York", tz: "America/New_York", flag: "\u{1F1FA}\u{1F1F8}", openMin: 8 * 60, closeMin: 17 * 60 }
    ];
    WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  }
});

// shared/market-hours.ts
function earlyCloseMin(symbol, w) {
  const days = EARLY_CLOSES[symbol];
  if (!days) return null;
  const iso = `${String(w.y).padStart(4, "0")}-${String(w.mo).padStart(2, "0")}-${String(w.d).padStart(2, "0")}`;
  return days[iso] ?? null;
}
function isHoliday(symbol, at) {
  const days = HOLIDAYS[symbol];
  if (!days || !days.length) return false;
  const d = tzWallClock("UTC", at);
  const iso = `${String(d.y).padStart(4, "0")}-${String(d.mo).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`;
  return days.includes(iso);
}
function fxWindow(symbol, inst, at) {
  const w = tzWallClock(NY, at);
  const mins = w.h * 60 + w.mi;
  const metal = inst.assetClass === "metal";
  if (w.weekday === 6) return { open: false, reason: "weekend" };
  if (w.weekday === FX_CLOSE_DOW && mins >= FX_CLOSE_MIN) return { open: false, reason: "weekend" };
  if (w.weekday === FX_OPEN_DOW && mins < (metal ? METAL_OPEN_MIN : FX_OPEN_MIN)) {
    return { open: false, reason: "weekend" };
  }
  if (metal) {
    const ec = earlyCloseMin(symbol, w);
    if (ec != null && mins >= ec) return { open: false, reason: "holiday" };
  }
  if (metal && w.weekday >= 1 && w.weekday <= 4 && mins >= METAL_BREAK_FROM && mins < METAL_BREAK_TO) {
    return { open: false, reason: "daily-break" };
  }
  return { open: true, reason: "open" };
}
function windowAt(symbol, inst, at) {
  if (!inst) return { open: false, reason: "unknown" };
  if (inst.session === "24/7") return { open: true, reason: "open" };
  if (inst.assetClass === "crypto") return { open: true, reason: "open" };
  if (isHoliday(symbol, at)) return { open: false, reason: "holiday" };
  if (inst.assetClass === "index") {
    const s = INDEX_SESSIONS[symbol];
    if (!s) return { open: true, reason: "open" };
    const w = tzWallClock(s.tz, at);
    const mins = w.h * 60 + w.mi;
    const open = w.weekday >= 1 && w.weekday <= 5 && mins >= s.fromMin && mins < s.toMin;
    return { open, reason: open ? "open" : "weekend" };
  }
  if (inst.assetClass === "forex" || inst.assetClass === "metal") return fxWindow(symbol, inst, at);
  return { open: true, reason: "open" };
}
function marketHours(symbol, at = Date.now()) {
  const inst = getInstrument(symbol);
  const w = windowAt(symbol, inst, at);
  return { ...w, nextOpenMs: w.open ? null : nextOpen(symbol, at) };
}
function nextOpen(symbol, at = Date.now()) {
  const inst = getInstrument(symbol);
  if (windowAt(symbol, inst, at).open) return null;
  const step = 15 * 6e4;
  for (let t = Math.ceil(at / step) * step, n = 0; n < 9 * 96; n++, t += step) {
    if (windowAt(symbol, inst, t).open) return t;
  }
  return null;
}
var HOLIDAYS, EARLY_CLOSES, NY, FX_OPEN_DOW, FX_OPEN_MIN, FX_CLOSE_DOW, FX_CLOSE_MIN, METAL_OPEN_MIN, METAL_BREAK_FROM, METAL_BREAK_TO, INDEX_SESSIONS;
var init_market_hours = __esm({
  "shared/market-hours.ts"() {
    "use strict";
    init_sessions();
    init_terminal();
    HOLIDAYS = {};
    EARLY_CLOSES = {
      XAUUSD: { "2026-11-26": 13 * 60 + 30, "2026-11-27": 13 * 60 + 30 },
      XAGUSD: { "2026-11-26": 13 * 60 + 30, "2026-11-27": 13 * 60 + 30 }
    };
    NY = "America/New_York";
    FX_OPEN_DOW = 0;
    FX_OPEN_MIN = 17 * 60;
    FX_CLOSE_DOW = 5;
    FX_CLOSE_MIN = 17 * 60;
    METAL_OPEN_MIN = 18 * 60;
    METAL_BREAK_FROM = 17 * 60;
    METAL_BREAK_TO = 18 * 60;
    INDEX_SESSIONS = {
      NAS100: { tz: "America/New_York", fromMin: 9 * 60 + 30, toMin: 16 * 60 },
      US30: { tz: "America/New_York", fromMin: 9 * 60 + 30, toMin: 16 * 60 },
      SPX500: { tz: "America/New_York", fromMin: 9 * 60 + 30, toMin: 16 * 60 },
      GER40: { tz: "Europe/Berlin", fromMin: 9 * 60, toMin: 17 * 60 + 30 },
      UK100: { tz: "Europe/London", fromMin: 8 * 60, toMin: 16 * 60 + 30 }
    };
  }
});

// shared/account-name.ts
function sanitizeAccountName(raw) {
  if (typeof raw !== "string") return { ok: false, reason: "EMPTY" };
  const cleaned = raw.normalize("NFKC").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (!cleaned) return { ok: false, reason: "EMPTY" };
  if (cleaned.length > ACCOUNT_NAME_MAX) return { ok: false, reason: "TOO_LONG" };
  if (/[<>`]/.test(cleaned)) return { ok: false, reason: "BAD_CHARS" };
  if (!/^[\p{L}\p{N}][\p{L}\p{N} .,'!?()&+:#/@_\-']*$/u.test(cleaned)) return { ok: false, reason: "BAD_CHARS" };
  return { ok: true, name: cleaned };
}
var ACCOUNT_NAME_MAX;
var init_account_name = __esm({
  "shared/account-name.ts"() {
    "use strict";
    ACCOUNT_NAME_MAX = 30;
  }
});

// shared/trading-engine.ts
function quoteFromMid(mid, spec, source, live, time = Date.now()) {
  const spread = (SPREAD_PIPS[spec.symbol] ?? 2) * spec.pipSize;
  return { mid, bid: mid - spread / 2, ask: mid + spread / 2, time, source, live };
}
function quoteFromTwoSided(bid, ask, mult, source, live, time = Date.now()) {
  const mid = (bid + ask) / 2;
  const half = (ask - bid) / 2 * Math.max(1, mult);
  return { mid, bid: mid - half, ask: mid + half, time, source, live };
}
function convQuoteToUsd(quoteCcy, prices) {
  if (!quoteCcy || quoteCcy === "USD") return 1;
  const px = (sym) => prices[sym] || 0;
  switch (quoteCcy) {
    // P101.3 FIX — the Binance-feed instruments quote in USDT (XAUUSDT Gold
    // Perpetual, crypto pairs): a stablecoin is 1:1 USD. Missing here, every
    // XAUUSDT position fell to `default: return 0` → floating P/L stuck at
    // +$0.00 while the price moved, USED MARGIN $0.00 and every chart trade
    // line label (BUY/SL/TP) showed +$0.00.
    case "USDT":
    case "USDC":
      return 1;
    case "JPY":
      return px("USDJPY") ? 1 / px("USDJPY") : 0;
    case "CHF":
      return px("USDCHF") ? 1 / px("USDCHF") : 0;
    case "CAD":
      return px("USDCAD") ? 1 / px("USDCAD") : 0;
    case "EUR":
      return px("EURUSD");
    case "GBP":
      return px("GBPUSD");
    default:
      return 0;
  }
}
function positionPnlUsd(spec, side, lots, entry, exit, prices) {
  const diff = side === "buy" ? exit - entry : entry - exit;
  const conv = convQuoteToUsd(spec.quote, prices);
  const v = diff * lots * spec.contractSize * conv;
  return Math.round(v * 100) / 100;
}
function marginUsdFor(spec, lots, price, prices, leverage = DEFAULT_LEVERAGE) {
  const size = lots * spec.contractSize;
  const notionalUsd = spec.assetClass === "forex" && spec.symbol.startsWith("USD") ? size : size * price * convQuoteToUsd(spec.quote, prices);
  const v = notionalUsd / Math.max(1, leverage);
  return Math.round(v * 100) / 100;
}
function exitPriceFor(side, q) {
  return side === "buy" ? q.bid : q.ask;
}
function roundToTick(spec, price) {
  if (!Number.isFinite(price)) return price;
  const tick = spec.tickSize && spec.tickSize > 0 ? spec.tickSize : null;
  if (tick) {
    const snapped = Math.round(price / tick) * tick;
    const digits2 = spec.digits ?? 8;
    return Number(snapped.toFixed(Math.min(digits2, 8)));
  }
  const digits = Math.min(Math.max(spec.digits ?? 2, 0), 8);
  return Number(price.toFixed(digits));
}
function floatingPnlUsd(pos, q, prices) {
  const spec = getInstrument(pos.symbol);
  if (!spec) return 0;
  return positionPnlUsd(spec, pos.side, pos.lots, pos.entry, exitPriceFor(pos.side, q), prices);
}
function metricsWriteSkippable(prev, next, now, minWriteIntervalMs = 6e4) {
  const same = (x, y) => Number.isNaN(x) && Number.isNaN(y) || x === y;
  if (!prev || typeof prev.updatedAt !== "number") return false;
  if (!same(prev.balance, next.balance)) return false;
  if (!same(prev.floatingPnl, next.floatingPnl)) return false;
  if (!same(prev.equity, next.equity)) return false;
  if (!same(prev.usedMargin, next.usedMargin)) return false;
  if (!same(prev.freeMargin, next.freeMargin)) return false;
  if (!same(prev.openCount, next.openCount)) return false;
  const pml = prev.marginLevel ?? null, nml = next.marginLevel ?? null;
  if (!(Number.isNaN(pml) && Number.isNaN(nml)) && pml !== nml) return false;
  return now - prev.updatedAt < minWriteIntervalMs;
}
function computeMetrics(balance, positions, quotes, prices, leverage = DEFAULT_LEVERAGE) {
  let floating = 0;
  let used = 0;
  let openCount = 0;
  for (const p of positions) {
    const q = quotes[p.symbol];
    const spec = getInstrument(p.symbol);
    if (!spec) continue;
    openCount++;
    used += marginUsdFor(spec, p.lots, q ? q.mid : p.entry, prices, leverage);
    if (q) floating += floatingPnlUsd(p, q, prices);
  }
  const equity = balance + floating;
  const r24 = (x) => Math.round(x * 100) / 100;
  return {
    balance: r24(balance),
    floatingPnl: r24(floating),
    equity: r24(equity),
    usedMargin: r24(used),
    freeMargin: r24(equity - used),
    marginLevel: used > 0 ? r24(equity / used * 100) : null,
    openCount
  };
}
function checkExitTrigger(pos, q) {
  const closePx = exitPriceFor(pos.side, q);
  if (pos.side === "buy") {
    if (pos.sl != null && closePx <= pos.sl) return "sl";
    if (pos.tp != null && closePx >= pos.tp) return "tp";
  } else {
    if (pos.sl != null && closePx >= pos.sl) return "sl";
    if (pos.tp != null && closePx <= pos.tp) return "tp";
  }
  return null;
}
function checkPendingTrigger(order, q) {
  return order.side === "buy" ? order.kind === "limit" ? q.ask <= order.price : q.ask >= order.price : order.kind === "limit" ? q.bid >= order.price : q.bid <= order.price;
}
function validateNewOrder(args) {
  const { spec, side, kind, lots, price, sl, tp, quote, balance, floatingPnl, usedMargin, prices } = args;
  const leverage = args.leverage ?? DEFAULT_LEVERAGE;
  if (!Number.isFinite(lots) || lots < MIN_LOTS) return { ok: false, error: `Minimum size is ${MIN_LOTS} lots` };
  if (lots > MAX_LOTS) return { ok: false, error: `Maximum size is ${MAX_LOTS} lots` };
  if (kind !== "market" && (!price || !Number.isFinite(price) || price <= 0)) {
    return { ok: false, error: "Pending order needs a valid trigger price" };
  }
  const entry = kind === "market" ? side === "buy" ? quote.ask : quote.bid : price;
  if (sl != null) {
    if (side === "buy" && sl >= entry) return { ok: false, error: "For a BUY, Stop Loss must be below the entry price" };
    if (side === "sell" && sl <= entry) return { ok: false, error: "For a SELL, Stop Loss must be above the entry price" };
  }
  if (tp != null) {
    if (side === "buy" && tp <= entry) return { ok: false, error: "For a BUY, Take Profit must be above the entry price" };
    if (side === "sell" && tp >= entry) return { ok: false, error: "For a SELL, Take Profit must be below the entry price" };
  }
  if (kind === "limit") {
    if (side === "buy" && entry >= quote.ask) return { ok: false, error: "Buy limit must be below the current price (use Buy stop above)" };
    if (side === "sell" && entry <= quote.bid) return { ok: false, error: "Sell limit must be above the current price (use Sell stop below)" };
  }
  if (kind === "stop") {
    if (side === "buy" && entry <= quote.ask) return { ok: false, error: "Buy stop must be above the current price (use Buy limit below)" };
    if (side === "sell" && entry >= quote.bid) return { ok: false, error: "Sell stop must be below the current price (use Sell limit below)" };
  }
  const margin = marginUsdFor(spec, lots, entry, prices, leverage);
  const equity = balance + floatingPnl;
  if (usedMargin + margin > equity) {
    return { ok: false, error: `Not enough free margin: need $${margin.toFixed(2)}, available $${(equity - usedMargin).toFixed(2)}` };
  }
  return { ok: true, entry, margin };
}
function evaluateAccount(args) {
  const { balance, positions, orders, quotes } = args;
  const prices = args.prices ?? {};
  const leverage = args.leverage ?? DEFAULT_LEVERAGE;
  const out = { fills: [], exits: [], stopOut: false, stopOutIds: [], slUpdates: [], expired: [] };
  const metrics = computeMetrics(balance, positions, quotes, prices, leverage);
  if (metrics.usedMargin > 0 && metrics.marginLevel != null && metrics.marginLevel <= STOP_OUT_LEVEL_PCT) {
    out.stopOut = true;
    out.stopOutIds = positions.map((p) => p.id);
    return out;
  }
  out.expired = orders.filter((o) => o.expiryAt != null && o.expiryAt <= Date.now()).map((o) => o.id);
  for (const o of orders) {
    if (o.expiryAt != null && o.expiryAt <= Date.now()) continue;
    const q = quotes[o.symbol];
    if (q && checkPendingTrigger(o, q)) out.fills.push({ orderId: o.id, entry: o.side === "buy" ? q.ask : q.bid, quoteTime: q.time });
  }
  out.slUpdates = [];
  for (const p of positions) {
    const q = quotes[p.symbol];
    if (!q) continue;
    const ts = Number(p.tsPct) || 0;
    if (ts > 0 && ts <= 10) {
      const candidate = Math.round((p.side === "buy" ? q.bid * (1 - ts / 100) : q.ask * (1 + ts / 100)) * 100) / 100;
      if (trailingSlCandidate(p, candidate)) out.slUpdates.push({ positionId: p.id, sl: candidate });
    }
    const reason = checkExitTrigger(p, q);
    if (reason) out.exits.push({ positionId: p.id, exit: exitPriceFor(p.side, q), reason, quoteTime: q.time });
  }
  return out;
}
function trailingSlCandidate(pos, candidate) {
  if (!Number.isFinite(candidate) || candidate <= 0) return false;
  if (pos.sl == null) return true;
  return pos.side === "buy" ? candidate > pos.sl : candidate < pos.sl;
}
function dayKey(ts = Date.now()) {
  return new Date(ts).toISOString().slice(0, 10);
}
function nightsHeld(openedAt, now) {
  if (!(now > openedAt)) return 0;
  const d1 = new Date(openedAt);
  const d2 = new Date(now);
  const u1 = Date.UTC(d1.getUTCFullYear(), d1.getUTCMonth(), d1.getUTCDate());
  const u2 = Date.UTC(d2.getUTCFullYear(), d2.getUTCMonth(), d2.getUTCDate());
  return Math.floor((u2 - u1) / 864e5);
}
function swapForPosition(spec, side, lots, openedAt, now = Date.now()) {
  const rate = SWAP_USD_PER_LOT_NIGHT[spec.symbol];
  if (!rate) return 0;
  const nights = nightsHeld(openedAt, now);
  if (nights <= 0) return 0;
  const perNight = side === "buy" ? rate.long : rate.short;
  return Math.round(perNight * lots * nights * 100) / 100;
}
function evaluatePropRules(args) {
  const { rules, startingBalance, equity, dayStartBalance, tradingDays, openPositions } = args;
  const r24 = (x) => Math.round(x * 100) / 100;
  const peakEquity = Math.max(args.peakEquity, equity);
  const out = {
    status: args.status,
    failedReason: null,
    hardBreach: false,
    dailyBreach: false,
    overallBreach: false,
    targetReached: false,
    canPass: false,
    dailyLossUsd: 0,
    dailyLossLimitUsd: null,
    drawdownUsd: 0,
    maxDrawdownUsd: null,
    targetUsd: null,
    tradingDays,
    peakEquity: r24(peakEquity),
    dailyLossUsed: 0,
    drawdownUsed: 0,
    targetProgress: 0
  };
  if (!rules) return out;
  if (rules.dailyLossLimitPct != null && rules.dailyLossLimitPct > 0) {
    const limit = r24(dayStartBalance * (rules.dailyLossLimitPct / 100));
    const loss = r24(dayStartBalance - equity);
    out.dailyLossUsd = loss;
    out.dailyLossLimitUsd = limit;
    out.dailyLossUsed = limit > 0 ? Math.max(0, loss / limit) : 0;
    if (loss >= limit && limit > 0) {
      out.dailyBreach = true;
      out.failedReason = `Daily loss limit breached: -$${loss.toFixed(2)} of -$${limit.toFixed(2)} allowed today`;
    }
  }
  if (rules.maxDrawdownPct != null && rules.maxDrawdownPct > 0) {
    const limit = r24(startingBalance * (rules.maxDrawdownPct / 100));
    const dd = r24(startingBalance - equity);
    out.drawdownUsd = dd;
    out.maxDrawdownUsd = limit;
    out.drawdownUsed = limit > 0 ? Math.max(0, dd / limit) : 0;
    if (dd >= limit && limit > 0) {
      out.overallBreach = true;
      out.failedReason = `Maximum drawdown breached: -$${dd.toFixed(2)} of -$${limit.toFixed(2)} allowed overall`;
    }
  }
  if (rules.profitTargetPct != null && rules.profitTargetPct > 0) {
    const profitBase = Number.isFinite(args.targetBaseBalance) && args.targetBaseBalance > 0 ? args.targetBaseBalance : startingBalance;
    const target = r24(startingBalance * (rules.profitTargetPct / 100));
    out.targetUsd = target;
    out.targetReached = equity >= profitBase + target;
    out.targetProgress = target > 0 ? Math.max(0, (equity - profitBase) / target) : 0;
    out.canPass = out.targetReached && tradingDays >= Math.max(0, rules.minTradingDays) && openPositions === 0;
  }
  if (args.periodExpired && !out.hardBreach) {
    out.failedReason = `Trading period expired (${rules.maxTradingDays} days) without reaching the profit target`;
    out.status = "failed";
    out.hardBreach = true;
    out.canPass = false;
    return out;
  }
  out.hardBreach = out.dailyBreach || out.overallBreach;
  if (out.hardBreach) {
    out.status = "failed";
    out.canPass = false;
  } else if (out.canPass && args.status !== "failed") {
    out.status = "passed";
  } else if (args.status !== "failed") {
    out.status = args.status === "passed" ? "passed" : "active";
  }
  return out;
}
function periodExpired(rules, startedAt, now = Date.now()) {
  if (!rules || rules.maxTradingDays == null || rules.maxTradingDays <= 0) return false;
  const start = Number(startedAt) || 0;
  if (!start) return false;
  return now >= start + rules.maxTradingDays * 864e5;
}
function tradeBlockReason(rules, status, failedReason) {
  if (!rules) return null;
  if (status === "failed") {
    return `Challenge failed: ${failedReason || "rule breached"} \u2014 trading is disabled`;
  }
  if (status && status !== "active") {
    return "Challenge passed \u2014 trading is disabled";
  }
  return null;
}
function bumpTradeStats(stats, pnl) {
  const s = stats && typeof stats === "object" ? { ...stats } : { totalTrades: 0, wins: 0, losses: 0 };
  s.totalTrades = (s.totalTrades || 0) + 1;
  if (pnl > 0) s.wins = (s.wins || 0) + 1;
  else if (pnl < 0) s.losses = (s.losses || 0) + 1;
  return s;
}
function validatePositionModify(args) {
  const { pos, quote } = args;
  const closePx = exitPriceFor(pos.side, quote);
  const sl = args.sl ?? null;
  const tp = args.tp ?? null;
  if (sl != null && (!Number.isFinite(sl) || sl <= 0)) return { ok: false, error: "Invalid Stop Loss" };
  if (tp != null && (!Number.isFinite(tp) || tp <= 0)) return { ok: false, error: "Invalid Take Profit" };
  if (pos.side === "buy") {
    if (sl != null && sl >= closePx) return { ok: false, error: "For a BUY, Stop Loss must be below the current Bid price" };
    if (tp != null && tp <= closePx) return { ok: false, error: "For a BUY, Take Profit must be above the current Bid price" };
  } else {
    if (sl != null && sl <= closePx) return { ok: false, error: "For a SELL, Stop Loss must be above the current Ask price" };
    if (tp != null && tp >= closePx) return { ok: false, error: "For a SELL, Take Profit must be below the current Ask price" };
  }
  return { ok: true };
}
function validateOrderModify(args) {
  const { order, quote } = args;
  const price = args.price != null ? Number(args.price) : order.price;
  if (!Number.isFinite(price) || price <= 0) return { ok: false, error: "Invalid trigger price" };
  if (order.kind === "limit") {
    if (order.side === "buy" && price >= quote.ask) return { ok: false, error: "Buy limit must stay below the current price" };
    if (order.side === "sell" && price <= quote.bid) return { ok: false, error: "Sell limit must stay above the current price" };
  } else {
    if (order.side === "buy" && price <= quote.ask) return { ok: false, error: "Buy stop must stay above the current price" };
    if (order.side === "sell" && price >= quote.bid) return { ok: false, error: "Sell stop must stay below the current price" };
  }
  const ref = { side: order.side, entry: price };
  const v = validatePositionModify({ pos: ref, quote, sl: args.sl ?? null, tp: args.tp ?? null });
  return v;
}
function validateAgainstRules(args) {
  const { rules } = args;
  if (!rules) return { ok: true };
  if (rules.maxLotsPerOrder != null && args.lots > rules.maxLotsPerOrder) {
    return { ok: false, error: `Max lot size per order is ${rules.maxLotsPerOrder}` };
  }
  if (rules.maxLotsTotal != null && args.openLots + args.lots > rules.maxLotsTotal + 1e-9) {
    return { ok: false, error: `Max combined volume is ${rules.maxLotsTotal} lots (you have ${Math.round(args.openLots * 100) / 100})` };
  }
  if (rules.maxOpenPositions != null && args.openPositions + args.openOrders + 1 > rules.maxOpenPositions) {
    return { ok: false, error: `Max ${rules.maxOpenPositions} open positions/orders allowed` };
  }
  return { ok: true };
}
var SPREAD_PIPS, DEFAULT_LEVERAGE, STOP_OUT_LEVEL_PCT, MIN_LOTS, MAX_LOTS, SWAP_USD_PER_LOT_NIGHT;
var init_trading_engine = __esm({
  "shared/trading-engine.ts"() {
    "use strict";
    init_terminal();
    SPREAD_PIPS = {
      XAUUSD: 2.5,
      XAGUSD: 3,
      EURUSD: 0.8,
      GBPUSD: 1,
      USDJPY: 1,
      AUDUSD: 1.2,
      NZDUSD: 1.5,
      USDCAD: 1.5,
      USDCHF: 1.5,
      BTCUSD: 12,
      ETHUSD: 2,
      SOLUSD: 0.5,
      XRPUSD: 0.3,
      NAS100: 1.5,
      US30: 2.5,
      SPX500: 0.5,
      GER40: 1.5,
      UK100: 1.5
    };
    DEFAULT_LEVERAGE = 100;
    STOP_OUT_LEVEL_PCT = 20;
    MIN_LOTS = 0.01;
    MAX_LOTS = 100;
    SWAP_USD_PER_LOT_NIGHT = {
      XAUUSD: { long: -8.4, short: 1.6 },
      XAGUSD: { long: -7.5, short: -1 },
      EURUSD: { long: -5.3, short: 3.1 },
      GBPUSD: { long: -3.8, short: 1.4 },
      USDJPY: { long: 8.9, short: -13 },
      AUDUSD: { long: -6.6, short: 4 },
      NZDUSD: { long: -5.9, short: 2.9 },
      USDCAD: { long: -2.1, short: -7.9 },
      USDCHF: { long: 6.4, short: -11.2 },
      BTCUSD: { long: -32, short: -18 },
      ETHUSD: { long: -21, short: -12 },
      SOLUSD: { long: -8, short: -5 },
      XRPUSD: { long: -5, short: -3 },
      NAS100: { long: -2.9, short: 1.1 },
      US30: { long: -3.7, short: 1.3 },
      SPX500: { long: -1.9, short: 0.7 },
      GER40: { long: -1.6, short: -0.7 },
      UK100: { long: -8.3, short: -2.4 }
    };
  }
});

// api/_src/lib/truefx.ts
function parseTrueFxRow(f, ctx) {
  if (f.length < 8) return null;
  const pair = f[0]?.trim();
  if (!pair || !pair.includes("/")) return null;
  const code = pair.replace("/", "");
  if (!TRUEFX_BIG_FIGURE_RE.test(String(f[2])) || !TRUEFX_BIG_FIGURE_RE.test(String(f[4]))) return null;
  const bid = Number.parseFloat(String(f[2]) + String(f[3]));
  const ask = Number.parseFloat(String(f[4]) + String(f[5]));
  if (!Number.isFinite(bid) || !Number.isFinite(ask) || bid <= 0 || ask < bid) return null;
  const last = ctx?.lastGood?.[code];
  if (last && last > 0 && Math.abs(bid / last - 1) > 0.015) {
    const nowMs = ctx?.nowMs ?? Date.now();
    const acceptedAt = ctx?.lastGoodAt?.[code] ?? 0;
    if (nowMs - acceptedAt < 3e5) return null;
  }
  const ts = Number(f[1]);
  const open = Number.isFinite(Number(f[8])) ? Number(f[8]) : null;
  return { code, quote: { bid, ask, mid: (bid + ask) / 2, ts: Number.isFinite(ts) ? ts : 0, open } };
}
var TRUEFX_URL, UA, TRUEFX_BIG_FIGURE_RE, CACHE_TTL_MS, cache2, inflight, truefxQuotes;
var init_truefx = __esm({
  "api/_src/lib/truefx.ts"() {
    "use strict";
    TRUEFX_URL = "https://webrates.truefx.com/rates/connect.html?f=csv";
    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
    TRUEFX_BIG_FIGURE_RE = /^\d+\.(?:\d{2})?$/;
    CACHE_TTL_MS = 2e3;
    cache2 = null;
    inflight = null;
    truefxQuotes = async () => {
      const now = Date.now();
      if (cache2 && now - cache2.at < CACHE_TTL_MS) return cache2.quotes;
      if (inflight) return inflight;
      inflight = (async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8e3);
        try {
          const res = await fetch(TRUEFX_URL, { headers: { "User-Agent": UA, Accept: "text/csv" }, signal: controller.signal });
          if (!res.ok) return cache2?.quotes ?? {};
          const text = await res.text();
          const out = {};
          const lg = {};
          const lga = {};
          for (const [code, q] of Object.entries(cache2?.quotes ?? {})) {
            lg[code] = q.bid;
            lga[code] = cache2?.at ?? 0;
          }
          for (const line of text.split("\n")) {
            const parsed = parseTrueFxRow(line.split(","), { lastGood: lg, lastGoodAt: lga, nowMs: Date.now() });
            if (!parsed) continue;
            out[parsed.code] = parsed.quote;
            lg[parsed.code] = parsed.quote.bid;
            lga[parsed.code] = Date.now();
          }
          if (Object.keys(out).length) cache2 = { at: Date.now(), quotes: out };
          return out;
        } catch {
          return cache2?.quotes ?? {};
        } finally {
          clearTimeout(timer);
          inflight = null;
        }
      })();
      return inflight;
    };
  }
});

// api/_src/trading/price-crypto.ts
function createCryptoPriceService(fetchJson2, now = () => Date.now()) {
  let circuitOpenUntil = 0;
  let failStreak = 0;
  return {
    get circuitOpenUntil() {
      return circuitOpenUntil;
    },
    async fetchMids(futSyms, spotSyms) {
      if (now() < circuitOpenUntil) throw new Error("binance circuit-open");
      const out = {};
      let lastErr = null;
      if (futSyms.length) {
        try {
          const settled = await Promise.allSettled(
            futSyms.map((s) => fetchJson2(`https://fapi.binance.com/fapi/v1/ticker/price?symbol=${encodeURIComponent(s)}`))
          );
          let fetched = 0;
          for (let i = 0; i < futSyms.length; i++) {
            const r = settled[i];
            if (r.status !== "fulfilled") {
              lastErr = lastErr ?? r.reason;
              continue;
            }
            const j = r.value;
            const rows = Array.isArray(j) ? j : [j];
            for (const row of rows) {
              const sym = String(row?.symbol || futSyms[i]);
              const p = Number(row?.price);
              if (futSyms.includes(sym) && Number.isFinite(p) && p > 0) {
                out[sym] = p;
                fetched++;
              }
            }
          }
          if (fetched < futSyms.length && !lastErr) lastErr = new Error("fapi partial batch");
        } catch (e) {
          lastErr = lastErr ?? e;
        }
      }
      if (spotSyms.length) {
        const q = encodeURIComponent(JSON.stringify(spotSyms));
        for (const host of SPOT_HOSTS) {
          try {
            const arr = await fetchJson2(`https://${host}/api/v3/ticker/price?symbols=${q}`);
            for (const row of arr) if (Number.isFinite(+row.price)) out[row.symbol] = +row.price;
            lastErr = null;
            break;
          } catch (e) {
            lastErr = lastErr ?? e;
          }
        }
      }
      if (!Object.keys(out).length) {
        failStreak += 1;
        circuitOpenUntil = now() + Math.min(6e4 * 2 ** (failStreak - 1), 6e5);
        throw lastErr ?? new Error("binance unreachable");
      }
      failStreak = 0;
      circuitOpenUntil = 0;
      return out;
    }
  };
}
var SPOT_HOSTS;
var init_price_crypto = __esm({
  "api/_src/trading/price-crypto.ts"() {
    "use strict";
    SPOT_HOSTS = ["api.binance.com", "data-api.binance.vision"];
  }
});

// api/_src/trading/prices.ts
async function fetchJson(url, timeoutMs = 6e3, headers = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, headers });
    if (!res.ok) throw new Error(`upstream ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}
async function fetchSpot(code) {
  const res = await fetchJson(`https://api.gold-api.com/price/${code}`);
  const price = Number(res?.price);
  if (!Number.isFinite(price) || price <= 0) throw new Error("BAD_SPOT");
  return price;
}
async function fetchYahooMid(yahooSym) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSym)}?range=1d&interval=1d`;
  const json2 = await fetchJson(url, 8e3, { "User-Agent": UA2 });
  const meta = json2?.chart?.result?.[0]?.meta;
  const price = Number(meta?.regularMarketPrice);
  if (!Number.isFinite(price) || price <= 0) throw new Error("BAD_YAHOO");
  return price;
}
async function getMids(symbols) {
  const out = {};
  const now = Date.now();
  const want = [];
  for (const s of symbols) {
    const cached = cache3.get(s);
    if (cached && now - cached.time < (cached.live ? Math.min(CRYPTO_TTL, SPOT_TTL) : YAHOO_TTL)) out[s] = cached;
    else want.push(s);
  }
  if (want.length) {
    const crypto3 = want.filter((s) => getInstrument(s)?.feed === "binance");
    const spot = want.filter((s) => GOLD_CODES[s]);
    const yahoo = want.filter((s) => {
      const inst = getInstrument(s);
      return inst && inst.feed !== "binance" && !GOLD_CODES[s];
    });
    await Promise.all([
      (async () => {
        if (!crypto3.length) return;
        const binanceSyms = crypto3.map((s) => getInstrument(s).binance);
        const futSyms = binanceSyms.filter((b) => b === "XAUUSDT" || getInstrument(b)?.underlier === "futures");
        const spotSyms = binanceSyms.filter((b) => !futSyms.includes(b));
        try {
          const byBinance = await cryptoPrices.fetchMids(futSyms, spotSyms);
          for (const s of crypto3) {
            const p = byBinance[getInstrument(s).binance];
            if (Number.isFinite(p)) {
              out[s] = { mid: p, source: "binance", live: true, time: Date.now() };
              cache3.set(s, out[s]);
            }
          }
        } catch {
          for (const s of crypto3) {
            if (out[s]) continue;
            const last = cache3.get(s);
            if (last) out[s] = { ...last, live: false, stale: true };
          }
        }
      })(),
      (async () => {
        for (const s of spot) {
          try {
            const p = await fetchSpot(GOLD_CODES[s]);
            out[s] = { mid: p, source: "gold-api", live: true, time: Date.now() };
            cache3.set(s, out[s]);
          } catch {
          }
        }
      })(),
      (async () => {
        const fxSyms = yahoo.filter((s) => getInstrument(s)?.assetClass === "forex");
        const rest = yahoo.filter((s) => !fxSyms.includes(s));
        let tfx = {};
        if (fxSyms.length) {
          try {
            tfx = await truefxQuotes();
          } catch {
          }
        }
        for (const s of fxSyms) {
          const bare = s.replace(/=X$/i, "");
          const t = tfx[bare];
          if (t && t.ts > 0 && Date.now() - t.ts < 9e4 && t.ask > t.bid && t.bid > 0) {
            out[s] = { mid: t.mid, bid: t.bid, ask: t.ask, source: "truefx", live: true, time: Date.now() };
            cache3.set(s, out[s]);
            continue;
          }
          await fetchYahooFor(s, out, true);
        }
        for (const s of rest) await fetchYahooFor(s, out);
      })()
    ]);
  }
  return out;
}
async function fetchYahooFor(sym, out, stale = false) {
  const inst = getInstrument(sym);
  if (!inst?.yahoo) return;
  try {
    const p = await fetchYahooMid(inst.yahoo);
    const info = { mid: p, source: "yahoo", live: false, stale, time: Date.now() };
    out[sym] = info;
    cache3.set(sym, info);
  } catch {
  }
}
function withConversionSymbols(symbols) {
  const set = new Set(symbols);
  for (const s of symbols) {
    const inst = getInstrument(s);
    if (!inst || inst.quote === "USD") continue;
    if (inst.quote === "EUR") set.add("EURUSD");
    else if (inst.quote === "GBP") set.add("GBPUSD");
    else if (inst.quote === "JPY") set.add("USDJPY");
    else if (inst.quote === "CHF") set.add("USDCHF");
    else if (inst.quote === "CAD") set.add("USDCAD");
  }
  return [...set];
}
async function getQuotes(symbols) {
  const mids = await getMids(withConversionSymbols(symbols));
  const settings = await getPlatformSettings();
  const mult = settings.spreadMultiplier || 1;
  const out = {};
  for (const [sym, info] of Object.entries(mids)) {
    const inst = getInstrument(sym);
    if (!inst) continue;
    let q;
    if (info.bid != null && info.ask != null && info.ask > info.bid) {
      q = quoteFromTwoSided(info.bid, info.ask, mult, info.source, info.live, info.time);
    } else {
      q = quoteFromMid(info.mid, inst, info.source, info.live, info.time);
      if (mult !== 1) {
        const spread = (q.ask - q.bid) * mult;
        q.bid = q.mid - spread / 2;
        q.ask = q.mid + spread / 2;
      }
    }
    out[sym] = q;
  }
  return out;
}
var UA2, CRYPTO_TTL, SPOT_TTL, YAHOO_TTL, cache3, cryptoPrices, GOLD_CODES, ALL_SYMBOLS;
var init_prices = __esm({
  "api/_src/trading/prices.ts"() {
    "use strict";
    init_terminal();
    init_trading_engine();
    init_platform();
    init_truefx();
    init_price_crypto();
    UA2 = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
    CRYPTO_TTL = 3e3;
    SPOT_TTL = 5e3;
    YAHOO_TTL = 45e3;
    cache3 = /* @__PURE__ */ new Map();
    cryptoPrices = createCryptoPriceService(fetchJson);
    GOLD_CODES = { XAUUSD: "XAU", XAGUSD: "XAG" };
    ALL_SYMBOLS = INSTRUMENTS.map((i) => i.symbol);
  }
});

// shared/plan-benefits.ts
var plan_benefits_exports = {};
__export(plan_benefits_exports, {
  PLAN_PRICES: () => PLAN_PRICES,
  PREMIUM_RECURRING_XP: () => PREMIUM_RECURRING_XP,
  TIER_CASES_PER_TYPE: () => TIER_CASES_PER_TYPE,
  TIER_INITIAL_XP: () => TIER_INITIAL_XP,
  TIER_LABEL: () => TIER_LABEL,
  TIER_ORDER: () => TIER_ORDER,
  TIER_USERNAME_CAP: () => TIER_USERNAME_CAP,
  TIER_XP_MULTIPLIER: () => TIER_XP_MULTIPLIER,
  WHOP_CHECKOUT_LINKS: () => WHOP_CHECKOUT_LINKS,
  WHOP_PLAN_INTERVAL_BY_ID: () => WHOP_PLAN_INTERVAL_BY_ID,
  WHOP_PLAN_TIER_BY_ID: () => WHOP_PLAN_TIER_BY_ID,
  computePremiumPeriods: () => computePremiumPeriods,
  intervalFromTitle: () => intervalFromTitle,
  tierForPlanValue: () => tierForPlanValue,
  tierFromPlanTitle: () => tierFromPlanTitle,
  tierMultiplierFor: () => tierMultiplierFor,
  usernameCapFor: () => usernameCapFor
});
function tierForPlanValue(plan) {
  if (plan === "pro_plus") return "pro_plus";
  if (plan === "premium") return "premium";
  return "pro";
}
function tierMultiplierFor(plan) {
  return TIER_XP_MULTIPLIER[tierForPlanValue(plan)];
}
function usernameCapFor(plan, isVip) {
  return isVip ? TIER_USERNAME_CAP[tierForPlanValue(plan)] : 1;
}
function computePremiumPeriods(startMs, endMs, maxPeriods = 36) {
  const s = Number(startMs);
  const e = Number(endMs);
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) return [];
  const start = new Date(s);
  const out = [];
  for (let i = 1; i <= maxPeriods; i++) {
    const anchor = new Date(start);
    const day = start.getUTCDate();
    anchor.setUTCDate(1);
    anchor.setUTCMonth(anchor.getUTCMonth() + i);
    const daysInMonth = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + 1, 0)).getUTCDate();
    anchor.setUTCDate(Math.min(day, daysInMonth));
    anchor.setUTCHours(start.getUTCHours(), start.getUTCMinutes(), start.getUTCSeconds(), 0);
    if (anchor.getTime() > e) break;
    out.push(i);
  }
  return out;
}
function tierFromPlanTitle(title) {
  const t = String(title || "").toLowerCase();
  if (!t) return null;
  if (/pro\s*\+|pro\s*plus/.test(t)) return "pro_plus";
  if (/premium/.test(t)) return "premium";
  if (/\bpro\b/.test(t)) return "pro";
  return null;
}
function intervalFromTitle(title) {
  const t = String(title || "").toLowerCase();
  if (/year|annual|\/\s*yr/.test(t)) return "yearly";
  if (/month|\/\s*mo/.test(t)) return "monthly";
  return null;
}
var TIER_ORDER, TIER_LABEL, TIER_XP_MULTIPLIER, TIER_INITIAL_XP, TIER_CASES_PER_TYPE, TIER_USERNAME_CAP, PREMIUM_RECURRING_XP, PLAN_PRICES, WHOP_CHECKOUT_LINKS, WHOP_PLAN_TIER_BY_ID, WHOP_PLAN_INTERVAL_BY_ID;
var init_plan_benefits = __esm({
  "shared/plan-benefits.ts"() {
    "use strict";
    TIER_ORDER = ["pro", "pro_plus", "premium"];
    TIER_LABEL = {
      pro: "Pro",
      pro_plus: "Pro+",
      premium: "Premium"
    };
    TIER_XP_MULTIPLIER = {
      pro: 1.2,
      pro_plus: 1.5,
      premium: 2
    };
    TIER_INITIAL_XP = {
      pro: 500,
      pro_plus: 1e3,
      premium: 2e3
    };
    TIER_CASES_PER_TYPE = {
      pro: 1,
      pro_plus: 3,
      premium: 5
    };
    TIER_USERNAME_CAP = {
      pro: 2,
      pro_plus: 3,
      premium: 5
    };
    PREMIUM_RECURRING_XP = 500;
    PLAN_PRICES = {
      monthly: { pro: 4.99, pro_plus: 6.99, premium: 9.99 },
      yearly: { pro: 49.99, pro_plus: 69.99, premium: 99.99 }
    };
    WHOP_CHECKOUT_LINKS = {
      pro: {
        monthly: "https://whop.com/checkout/plan_52Mtr4TTs0xit",
        yearly: "https://whop.com/checkout/plan_NRZsRwd0VgKR4"
      },
      // P184 (owner) — the Pro+ and Premium checkout products were recreated on
      // Whop; these are the EXACT new official checkout URLs (the Pro links above
      // stay untouched).
      pro_plus: {
        monthly: "https://whop.com/checkout/plan_VSP4vlb146kGS",
        yearly: "https://whop.com/checkout/plan_DoyBtrraJuSik"
      },
      premium: {
        monthly: "https://whop.com/checkout/plan_af1bdR4PLt03r",
        yearly: "https://whop.com/checkout/plan_PyI0jt8vusseb"
      }
    };
    WHOP_PLAN_TIER_BY_ID = {
      plan_52Mtr4TTs0xit: "pro",
      // legacy "$4.99 Premium" → renamed Pro (monthly)
      plan_NRZsRwd0VgKR4: "pro",
      // legacy "$49.99 Premium" → renamed Pro (yearly)
      plan_OloGrVT1gLT5y: "pro",
      // legacy lifetime — honored, never sold
      plan_VSP4vlb146kGS: "pro_plus",
      // P184 — Monthly Pro+ $6.99
      plan_DoyBtrraJuSik: "pro_plus",
      // P184 — Yearly Pro+ $69.99
      plan_af1bdR4PLt03r: "premium",
      // P184 — Monthly Premium $9.99
      plan_PyI0jt8vusseb: "premium"
      // P184 — Yearly Premium $99.99
    };
    WHOP_PLAN_INTERVAL_BY_ID = {
      plan_52Mtr4TTs0xit: "monthly",
      plan_NRZsRwd0VgKR4: "yearly",
      plan_VSP4vlb146kGS: "monthly",
      // P184
      plan_DoyBtrraJuSik: "yearly",
      // P184
      plan_af1bdR4PLt03r: "monthly",
      // P184
      plan_PyI0jt8vusseb: "yearly"
      // P184
    };
  }
});

// shared/xp.ts
function buildCumTable() {
  const cum = new Array(MAX_LEVEL + 1).fill(0);
  for (let L = 1; L <= 9; L++) cum[L] = 10 * L * (L + 9);
  cum[9] = ANCHOR_CUM[9];
  const aA = (ANCHOR_CUM[26] - ANCHOR_CUM[9] - 280 * 17) / (17 * 17);
  for (let L = 10; L <= 26; L++) {
    const d = L - 9;
    cum[L] = Math.round(ANCHOR_CUM[9] + 280 * d + aA * d * d);
  }
  cum[26] = ANCHOR_CUM[26];
  const s26 = ANCHOR_CUM[26] - cum[25];
  const aB = (ANCHOR_CUM[29] - ANCHOR_CUM[26] - 3 * s26) / (1 + 2 + 3);
  for (let L = 27; L <= 29; L++) {
    const d = L - 26;
    cum[L] = Math.round(ANCHOR_CUM[26] + s26 * d + aB * d * d);
  }
  cum[29] = ANCHOR_CUM[29];
  let s = cum[29] - cum[28];
  for (let L = 30; L <= MAX_LEVEL; L++) {
    s = Math.min(STEP_CAP, s + 2 * aB);
    cum[L] = cum[L - 1] + Math.max(1, Math.round(s));
  }
  return cum;
}
function levelForXp(xp) {
  const x = Math.max(0, Math.floor(xp));
  let lo = 0;
  let hi = MAX_LEVEL;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi + 1) / 2);
    if (CUM_TABLE[mid] <= x) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}
function buildTiers() {
  const tiers = [];
  for (const [id, name, color, min, text] of FOUNDATION) {
    tiers.push({ id, name, color, minLevel: min, maxLevel: min + 9, text, kind: "foundation" });
  }
  tiers.push({
    id: "tradingLegend",
    name: "Trading Legend",
    color: "#fbbf24",
    minLevel: 100,
    maxLevel: 100,
    text: "#451a03",
    gradient: "linear-gradient(135deg,#fde68a,#fbbf24 45%,#f59e0b)",
    animated: true,
    kind: "milestone"
  });
  for (const [id, name, color, min, text] of PRESTIGE) {
    tiers.push({ id, name, color, minLevel: min, maxLevel: min === 101 ? min + 98 : min + 99, text, kind: "prestige" });
  }
  tiers.push({
    id: "infiniteLegend",
    name: "Infinite Legend",
    color: "#fbbf24",
    minLevel: 1e3,
    maxLevel: MAX_LEVEL,
    text: "#451a03",
    gradient: "linear-gradient(135deg,#ffd700,#fbbf24 25%,#f0abfc 50%,#7dd3fc 75%,#ffd700)",
    animated: true,
    kind: "ultimate"
  });
  return tiers;
}
function propXpForSize(size) {
  const xp = PROP_PURCHASE_XP[Math.round(Number(size) || 0)];
  return Number.isFinite(xp) ? xp : 0;
}
function propXpForPurchase(size) {
  return Math.round(propXpForSize(size) * PROP_PURCHASE_XP_MULTIPLIER);
}
function boostedXpByTier(baseXp, tier) {
  const base = Math.max(0, Math.round(Number(baseXp) || 0));
  if (!tier) return base;
  return Math.round(base * TIER_XP_MULTIPLIER[tier]);
}
function rewardsForLevel(level) {
  const l = Math.floor(Number(level) || 0);
  if (l >= 1 && l <= 4) return { inspire: 1, gold: 0, trading: 0 };
  if (l >= 5 && l <= 9) return { inspire: 1, gold: 1, trading: 0 };
  if (l >= 10 && l <= 14) return { inspire: 1, gold: 1, trading: 1 };
  if (l >= 15 && l <= 19) return { inspire: 2, gold: 1, trading: 1 };
  if (l >= 20 && l <= 24) return { inspire: 2, gold: 2, trading: 1 };
  if (l >= 25 && l <= 29) return { inspire: 2, gold: 2, trading: 2 };
  if (l >= 30 && l <= 39) return { inspire: 3, gold: 3, trading: 0 };
  if (l >= 40 && l <= 49) return { inspire: 3, gold: 3, trading: 3 };
  if (l >= 50 && l <= 50) return { inspire: 4, gold: 4, trading: 4 };
  return null;
}
var MAX_LEVEL, STEP_CAP, ANCHOR_CUM, CUM_TABLE, FOUNDATION, PRESTIGE, LEVEL_STYLES, PROP_PURCHASE_XP, PROP_PURCHASE_XP_MULTIPLIER, REWARD_SCHEDULE_MAX_LEVEL, LEVEL_TITLES, COSMETIC_MILESTONES;
var init_xp = __esm({
  "shared/xp.ts"() {
    "use strict";
    init_plan_benefits();
    MAX_LEVEL = 1e3;
    STEP_CAP = 5e4;
    ANCHOR_CUM = {
      1: 100,
      2: 220,
      3: 360,
      9: 1620,
      26: 13280,
      29: 17420
    };
    CUM_TABLE = buildCumTable();
    FOUNDATION = [
      // [id, name, color, minLevel, dark-text override for light fills]
      // P188 (owner) — the 0-9 tier is just "Rookie" now
      ["rookie", "Rookie", "#f8fafc", 0, "#0f172a"],
      ["skilled", "Skilled Trader", "#ef4444", 10, void 0],
      ["elite", "Elite Trader", "#3b82f6", 20, void 0],
      ["professional", "Professional Trader", "#facc15", 30, "#1c1917"],
      ["expert", "Expert Trader", "#a855f7", 40, void 0],
      ["master", "Master Trader", "#ea580c", 50, void 0],
      ["senior", "Senior Trader", "#16a34a", 60, void 0],
      ["grandmaster", "Grandmaster Trader", "#22d3ee", 70, "#083344"],
      ["legendary", "Legendary Trader", "#ec4899", 80, void 0],
      ["eliteGrandmaster", "Elite Grandmaster", "#cbd5e1", 90, "#0f172a"]
    ];
    PRESTIGE = [
      ["eliteLegend", "Elite Legend", "#dc2626", 101, void 0],
      ["mythic", "Mythic Trader", "#8b5cf6", 200, void 0],
      ["immortal", "Immortal Trader", "#2e90fa", 300, void 0],
      ["supreme", "Supreme Trader", "#059669", 400, void 0],
      ["titan", "Titan Trader", "#fbbf24", 500, "#451a03"],
      ["ascendant", "Ascendant Trader", "#22d3ee", 600, "#083344"],
      ["celestial", "Celestial Trader", "#cbd5e1", 700, "#0f172a"],
      ["eternal", "Eternal Trader", "#d946ef", 800, void 0],
      // Godlike — diamond/iridescent: gradient fill, dark text keeps the label legible
      ["godlike", "Godlike Trader", "#c084fc", 900, "#1e1b4b"]
    ];
    LEVEL_STYLES = buildTiers();
    PROP_PURCHASE_XP = {
      5e3: 50,
      1e4: 100,
      25e3: 250,
      5e4: 500,
      1e5: 1e3,
      2e5: 2e3
    };
    PROP_PURCHASE_XP_MULTIPLIER = 1.2;
    REWARD_SCHEDULE_MAX_LEVEL = 50;
    LEVEL_TITLES = [
      { id: "rookie", level: 10, name: "Rookie", frame: "rookie" },
      { id: "contender", level: 20, name: "Contender", frame: "contender" },
      { id: "apex", level: 30, name: "Apex", frame: "apex" },
      { id: "expert", level: 40, name: "Expert", frame: "expert" },
      { id: "pro", level: 50, name: "Pro", frame: "pro" }
    ];
    COSMETIC_MILESTONES = LEVEL_TITLES.map((t) => t.level);
  }
});

// shared/level-rewards.ts
function applyLevelBundles(prevLevel, newLevel, existingMarkers, cases, goldCases, tradingCases, now) {
  const markers = { ...existingMarkers || {} };
  const levelRewards = [];
  let c = cases;
  let g = goldCases;
  let t = tradingCases;
  const credit = (L, backfill) => {
    if (markers[L]) return;
    const bundle = rewardsForLevel(L);
    if (!bundle) return;
    c += bundle.inspire;
    g += bundle.gold;
    t += bundle.trading;
    markers[L] = backfill ? { at: now, backfill: true } : { at: now };
    levelRewards.push({ level: L, ...bundle });
  };
  for (let L = prevLevel + 1; L <= Math.min(newLevel, REWARD_SCHEDULE_MAX_LEVEL); L++) credit(L, false);
  for (let L = BACKFILL_FROM; L <= Math.min(newLevel, REWARD_SCHEDULE_MAX_LEVEL); L++) credit(L, true);
  return { cases: c, goldCases: g, tradingCases: t, markers, levelRewards };
}
var BACKFILL_FROM;
var init_level_rewards = __esm({
  "shared/level-rewards.ts"() {
    "use strict";
    init_xp();
    BACKFILL_FROM = 30;
  }
});

// api/_src/lib/vip.ts
function isVipActive(p) {
  if (!p) return false;
  if (p.ceo === true) return true;
  if (p.isPremium !== true) return false;
  const until = typeof p.premiumUntil === "number" ? p.premiumUntil : 0;
  return until === 0 || until > Date.now();
}
async function vipTierEntitlement(uid) {
  const { rtdb: rtdb2 } = await Promise.resolve().then(() => (init_firebase(), firebase_exports));
  const { tierForPlanValue: tierForPlanValue2, TIER_XP_MULTIPLIER: TIER_XP_MULTIPLIER2 } = await Promise.resolve().then(() => (init_plan_benefits(), plan_benefits_exports));
  const [profileSnap, adminSnap] = await Promise.all([
    rtdb2().ref(`users/${uid}/profile`).get().catch(() => null),
    rtdb2().ref(`admins/${uid}`).get().catch(() => null)
  ]);
  const profile = profileSnap?.val?.() ?? null;
  const isAdmin = (adminSnap?.val?.() ?? null) === true;
  const isVip = isAdmin || isVipActive(profile);
  if (!isVip) return { isVip: false, tier: null, mult: 1 };
  const tier = profile?.ceo === true ? "premium" : isAdmin ? "pro_plus" : tierForPlanValue2(typeof profile?.premiumPlan === "string" ? profile.premiumPlan : null);
  return { isVip: true, tier, mult: TIER_XP_MULTIPLIER2[tier] };
}
var init_vip = __esm({
  "api/_src/lib/vip.ts"() {
    "use strict";
  }
});

// api/_src/lib/xp-server.ts
async function grantXpOnce(db2, uid, source, refKey, xp, now, log) {
  let tier = null;
  let mult = 1;
  try {
    const ent = await vipTierEntitlement(uid);
    tier = ent.tier;
    mult = ent.mult;
  } catch {
    tier = null;
    mult = 1;
  }
  const gained = boostedXpByTier(xp, tier);
  const ref = db2.ref(`economy/${uid}`);
  const result = await ref.transaction((eco) => {
    const e = eco || {};
    const grants = e.xpGrants || {};
    if (gained > 0 && grants[source]?.[refKey]) return e;
    const prevLevel = levelForXp(Number(e.xp) || 0);
    const newXp = (Number(e.xp) || 0) + gained;
    const newLevel = levelForXp(newXp);
    let cases = Number(e.cases) || 0;
    let goldCases = Number(e.goldCases) || 0;
    let tradingCases = Number(e.tradingCases) || 0;
    const bundles = applyLevelBundles(prevLevel, newLevel, grants.levelRewards, cases, goldCases, tradingCases, now);
    cases = bundles.cases;
    goldCases = bundles.goldCases;
    tradingCases = bundles.tradingCases;
    const levelRewardMarkers = bundles.markers;
    const levelRewards = bundles.levelRewards;
    const nextGrants = { ...grants };
    if (gained > 0) nextGrants[source] = { ...nextGrants[source] || {}, [refKey]: { xp: gained, at: now, mult } };
    if (levelRewards.length) nextGrants.levelRewards = levelRewardMarkers;
    return {
      ...e,
      coins: e.coins || 0,
      cases,
      goldCases,
      tradingCases,
      xp: newXp,
      level: newLevel,
      xpGrants: nextGrants,
      updatedAt: now,
      __xpGained: gained,
      __levelUp: newLevel > prevLevel
    };
  });
  if (!result?.committed) {
    return { granted: false, gained: 0, xp: 0, level: 0, levelUp: false, levelRewards: [], reason: "conflict" };
  }
  const raw = result.snapshot.val() || {};
  const gainedActual = Number(raw.__xpGained) || 0;
  const out = {
    granted: gainedActual > 0,
    gained: gainedActual,
    xp: Number(raw.xp) || 0,
    level: levelForXp(Number(raw.xp) || 0),
    levelUp: raw.__levelUp === true,
    levelRewards: [],
    reason: gainedActual === 0 ? "already_granted" : void 0
  };
  if (out.granted && log) {
    await log({ type: `xp_${source}`, uid, refKey, xp: out.gained, level: out.level, levelUp: out.levelUp, at: now }).catch(() => {
    });
  }
  if (out.granted && (source === "vip_first" || source === "daily" || source === "weekly" || source === "trade_profit")) {
    void db2.ref(`notifications/${uid}/xp_${source}_${refKey}`).update({
      category: "rewards",
      priority: "normal",
      title: `+${out.gained} XP earned`,
      body: source === "vip_first" ? "VIP activity credited to your level progress." : source === "trade_profit" ? "You earned this XP from your prop trading profit." : "Reward claim credited to your level progress.",
      url: "/profile",
      priorityFallback: void 0,
      at: now,
      readAt: null
    }).catch(() => {
    });
  }
  if (out.levelUp) {
    void db2.ref(`notifications/${uid}/levelup_${out.level}`).update({
      category: "rewards",
      priority: "important",
      title: `Level up \u2014 you reached Level ${out.level}`,
      body: "New level rewards have been added to your account. Check the Rewards page.",
      url: "/rewards",
      at: now,
      readAt: null
    }).catch(() => {
    });
  }
  if (out.levelUp && out.level >= FREE_PROP_LEVEL) {
    await grantFreePropLevel(db2, uid, now).catch((e) => console.error("[xp] free prop grant failed", e));
  }
  return out;
}
async function grantFreePropLevel(db2, uid, now) {
  const markerRef = db2.ref(`economy/${uid}/xpGrants/freeProp30`);
  const claimTx = await markerRef.transaction((cur) => {
    if (cur) return;
    return { at: now, pending: true };
  });
  if (!claimTx.committed) return;
  try {
    const { createAccount: createAccount2 } = await Promise.resolve().then(() => (init_store(), store_exports));
    const account = await createAccount2(uid, "Level 30 Reward", 1e4, {
      rules: {
        profitTargetPct: 10,
        maxDrawdownPct: 6,
        dailyLossLimitPct: 3,
        minTradingDays: null,
        maxLotsTotal: null,
        maxLotsPerOrder: null,
        maxOpenPositions: null,
        maxTradingDays: null
      },
      challengeName: "Level 30 reward \u2014 free 2-Step $10K",
      burnAfterPayout: true,
      kind: "2step",
      profitSplitPct: 80
    });
    await markerRef.set({ at: now, accountId: account.id });
    await logLedger({ type: "free_prop_level30", uid, accountId: account.id, level: FREE_PROP_LEVEL, size: 1e4 }).catch(() => {
    });
  } catch (e) {
    await markerRef.set(null).catch(() => {
    });
    throw e;
  }
}
var FREE_PROP_LEVEL;
var init_xp_server = __esm({
  "api/_src/lib/xp-server.ts"() {
    "use strict";
    init_xp();
    init_level_rewards();
    init_firebase();
    init_vip();
    init_plan_benefits();
    FREE_PROP_LEVEL = 30;
  }
});

// shared/trade-xp.ts
function tradeProfitXpEligible(accountType, pnl) {
  if (accountType !== "CHALLENGE") return false;
  const v = Number(pnl);
  return Number.isFinite(v) && v >= 1;
}
function tradeProfitBaseXp(pnl) {
  return Math.floor(Number(pnl) * TRADE_PROFIT_XP_PER_DOLLAR);
}
var TRADE_PROFIT_XP_PER_DOLLAR;
var init_trade_xp = __esm({
  "shared/trade-xp.ts"() {
    "use strict";
    TRADE_PROFIT_XP_PER_DOLLAR = 1;
  }
});

// api/_src/lib/trade-xp.ts
async function awardTradeProfitXp(uid, candidates) {
  const eligible = (candidates || []).filter((c) => c && tradeProfitXpEligible(c.accountType, c.pnl) && c.tradeId);
  if (eligible.length === 0) return null;
  const now = Date.now();
  const award = { baseTotal: 0, gainedTotal: 0, trades: 0 };
  for (const c of eligible) {
    const base = tradeProfitBaseXp(c.pnl);
    if (base < 1) continue;
    try {
      const res = await grantXpOnce(rtdb(), uid, "trade_profit", `trade:${c.tradeId}`, base, now, (e) => logLedger(e));
      if (res.granted) {
        award.baseTotal += base;
        award.gainedTotal += res.gained;
        award.trades += 1;
      }
    } catch (e) {
      console.error("[trade-xp] grant failed:", c.tradeId, e);
    }
  }
  return award.trades > 0 ? award : null;
}
var init_trade_xp2 = __esm({
  "api/_src/lib/trade-xp.ts"() {
    "use strict";
    init_firebase();
    init_xp_server();
    init_trade_xp();
  }
});

// shared/prop-target.ts
function phase2TargetPct(phase1Pct) {
  return Math.round(phase1Pct * PHASE2_FACTOR * 100) / 100;
}
function targetInfoFor(acc, equity) {
  const eq = equity != null && Number.isFinite(equity) ? equity : acc.balance;
  const start = Number(acc.startingBalance) || 0;
  const info = {
    hasTarget: false,
    noTargetReason: null,
    phase: acc.phase ?? null,
    targetPct: null,
    targetUsd: null,
    targetBalance: null,
    eligibleProfit: r22(eq - start),
    progress: 0,
    progressClamped: 0
  };
  if (acc.type !== "CHALLENGE" || !acc.rules) {
    info.noTargetReason = "config";
    return info;
  }
  if (acc.status === "passed") {
    info.noTargetReason = "funded";
    return info;
  }
  const stored = Number(acc.rules.profitTargetPct);
  if (acc.kind === "instant" || stored === 100 && acc.rules.maxTradingDays === 365) {
    info.noTargetReason = "instant";
    return info;
  }
  if (!Number.isFinite(stored) || stored <= 0) {
    info.noTargetReason = "config";
    return info;
  }
  const is2step = acc.kind === "2step";
  const phase = is2step ? acc.phase === "phase2" ? "phase2" : "phase1" : "phase1";
  const pct = stored;
  const phaseBase = is2step && phase === "phase2" && Number(acc.phaseStartBalance) > 0 ? Number(acc.phaseStartBalance) : start;
  const targetUsd = floor2(start * (pct / 100));
  const eligibleProfit = r22(eq - phaseBase);
  const progress = targetUsd > 0 ? eligibleProfit / targetUsd : 0;
  return {
    hasTarget: true,
    noTargetReason: null,
    phase,
    targetPct: pct,
    targetUsd,
    targetBalance: r22(phaseBase + targetUsd),
    eligibleProfit,
    progress,
    progressClamped: Math.min(1, Math.max(0, progress))
  };
}
function transitionToPhase2(acc) {
  if (acc.kind !== "2step" || acc.phase === "phase2") return null;
  const stored = Number(acc.rules?.profitTargetPct);
  if (!Number.isFinite(stored) || stored <= 0) return null;
  if (!acc.rules) return null;
  return {
    phase: "phase2",
    phaseStartBalance: r22(Number(acc.balance) || 0),
    rules: { ...acc.rules, profitTargetPct: phase2TargetPct(stored) }
  };
}
var PHASE2_FACTOR, r22, floor2;
var init_prop_target = __esm({
  "shared/prop-target.ts"() {
    "use strict";
    PHASE2_FACTOR = 0.5;
    r22 = (v) => Math.round(v * 100) / 100;
    floor2 = (v) => Math.floor(v * 100) / 100;
  }
});

// shared/prop-payout-core.ts
function matchesInstantSignature(rules) {
  return !!rules && rules.profitTargetPct === 100 && rules.maxTradingDays === 365 && rules.minTradingDays === 0;
}
function inferAccountKind(acc) {
  if (acc.kind === "1step" || acc.kind === "2step" || acc.kind === "instant") return acc.kind;
  if (acc.rules && matchesInstantSignature(acc.rules)) return "instant";
  const label = String(acc.label || "");
  if (label.startsWith("Instant")) return "instant";
  if (label.startsWith("1-Step")) return "1step";
  if (label.startsWith("2-Step")) return "2step";
  return null;
}
function resolveSplitPct(acc, settings) {
  const v = Number(acc.payoutSplitPct);
  if (Number.isFinite(v) && v > 0) return clamp(Math.round(v), 70, 95);
  return clamp(Math.round(Number(settings.defaultProfitSplitPct) || PAYOUT_SETTINGS_DEFAULTS.defaultProfitSplitPct), 70, 95);
}
function payoutSummary(acc, ledger, settings, now = Date.now()) {
  const kind = inferAccountKind(acc);
  const realizedProfit = r23(Number(acc.balance) - Number(acc.startingBalance));
  const splitPct = resolveSplitPct(acc, settings);
  const traderShare = floor22(realizedProfit * splitPct / 100);
  const firmShare = r23(realizedProfit - traderShare);
  const paidTotal = floor22(ledger.filter((l) => l.status === "paid").reduce((s, l) => s + Number(l.amountUsd || 0), 0));
  const reserved = ledger.filter((l) => l.status === "pending" || l.status === "approved");
  const reservedUsd = floor22(reserved.reduce((s, l) => s + Number(l.amountUsd || 0), 0));
  const availableUsd = Math.max(0, floor22(traderShare - paidTotal - reservedUsd));
  const lastPaidAt = ledger.filter((l) => l.status === "paid" && l.paidAt).reduce((m, l) => Math.max(m, Number(l.paidAt)), 0);
  const cooldownMs = Math.max(0, Number(settings.cooldownDays) || 0) * 864e5;
  const nextEligibleAt = lastPaidAt && cooldownMs ? lastPaidAt + cooldownMs : null;
  let reason = null;
  if (acc.type !== "CHALLENGE" || !acc.rules) reason = "DEMO_ACCOUNTS_NO_PAYOUT";
  else if (acc.payoutSettled) reason = "LEGACY_SETTLED";
  else if (acc.adminSuspended) reason = "SUSPENDED";
  else if (acc.status === "failed") reason = "FAILED_ACCOUNT";
  else if (acc.status === "payout_burned") reason = "BURNED_ACCOUNT";
  else if (kind === "instant") {
    if (acc.status !== "active") reason = "NOT_FUNDED";
  } else if (acc.status !== "passed") {
    reason = acc.status === "active" ? "CHALLENGE_NOT_COMPLETED" : "NOT_FUNDED";
  }
  if (!reason && nextEligibleAt && now < nextEligibleAt) reason = "COOLDOWN";
  return {
    kind,
    eligible: reason === null,
    reason,
    realizedProfit,
    splitPct,
    traderShare,
    firmShare,
    paidTotal,
    reservedUsd,
    availableUsd,
    minPayoutUsd: Math.max(0, Number(settings.minPayoutUsd) || 0),
    nextEligibleAt,
    burnAfterPayout: !!acc.burnAfterPayout
  };
}
function validatePayoutRequest(summary, requestedUsd) {
  if (!summary.eligible) return { ok: false, amountUsd: 0, error: summary.reason || "NOT_ELIGIBLE" };
  const n = Number(requestedUsd);
  const wantsMax = requestedUsd == null || !Number.isFinite(n);
  if (wantsMax) {
    const amountUsd = floor22(summary.availableUsd);
    if (amountUsd < summary.minPayoutUsd) {
      return { ok: false, amountUsd, error: "BELOW_MIN_PAYOUT" };
    }
    return { ok: true, amountUsd, error: null };
  }
  const usd = Math.floor(n * 100) / 100;
  if (usd <= 0) return { ok: false, amountUsd: 0, error: "BAD_AMOUNT" };
  if (usd > summary.availableUsd) return { ok: false, amountUsd: 0, error: "EXCEEDS_AVAILABLE" };
  if (usd < summary.minPayoutUsd) return { ok: false, amountUsd: 0, error: "BELOW_MIN_PAYOUT" };
  return { ok: true, amountUsd: usd, error: null };
}
function canTransition(from, to) {
  return TRANSITIONS[from]?.includes(to) ?? false;
}
function transitionPayout(payout, to, opts) {
  const now = Number(opts.now) || Date.now();
  if (!canTransition(payout.status, to)) {
    if (payout.status === "paid" && to === "paid") return { ok: false, error: "ALREADY_PAID" };
    return { ok: false, error: "BAD_TRANSITION" };
  }
  if (to === "paid") {
    const reference = String(opts.reference || "").trim();
    if (!reference) return { ok: false, error: "REFERENCE_REQUIRED" };
    const account = opts.account;
    if (!account) return { ok: false, error: "ACCOUNT_REQUIRED" };
    if (account.payoutSettled) return { ok: false, error: "LEGACY_SETTLED" };
    if (account.status === "payout_burned") return { ok: false, error: "BURNED_ACCOUNT" };
    const next2 = {
      ...payout,
      status: "paid",
      reference,
      note: opts.note ?? payout.note,
      paidAt: now,
      updatedAt: now,
      history: [...payout.history, { at: now, from: payout.status, to, by: opts.by, note: opts.note ?? null }]
    };
    const burn = !!account.burnAfterPayout;
    const accountPatch = {
      payoutReservation: null,
      lastPayoutAt: now,
      payoutSettled: burn,
      // burn accounts are one-shot (legacy-compatible)
      ...burn ? { status: "payout_burned", burnedAt: now } : { status: "active" }
    };
    return { ok: true, error: null, payout: next2, accountPatch };
  }
  const next = {
    ...payout,
    status: to,
    note: opts.note ?? payout.note,
    updatedAt: now,
    history: [...payout.history, { at: now, from: payout.status, to, by: opts.by, note: opts.note ?? null }]
  };
  return {
    ok: true,
    error: null,
    payout: next,
    // approved keeps the reservation; rejected/cancelled release it
    accountPatch: to === "approved" ? void 0 : { payoutReservation: null }
  };
}
function payoutCertRecord(payout, traderName, kindLabel, accountSizeUsd) {
  const st = payout.status === "paid" ? "Paid" : payout.status === "approved" ? "Approved" : payout.status === "rejected" ? "Rejected" : "Pending";
  return {
    pid: payout.id,
    uid: payout.uid,
    aid: payout.aid,
    kindLabel,
    accountSizeUsd,
    amountUsd: payout.amountUsd,
    currency: "USD",
    traderName,
    status: st,
    createdAt: payout.createdAt,
    paidAt: payout.paidAt ?? null,
    reference: payout.reference ?? null
  };
}
var PAYOUT_SETTINGS_DEFAULTS, r23, floor22, clamp, TRANSITIONS;
var init_prop_payout_core = __esm({
  "shared/prop-payout-core.ts"() {
    "use strict";
    PAYOUT_SETTINGS_DEFAULTS = {
      minPayoutUsd: 50,
      cooldownDays: 14,
      defaultProfitSplitPct: 80
    };
    r23 = (v) => Math.round(v * 100) / 100;
    floor22 = (x) => Math.floor(Number((x * 100).toFixed(4))) / 100;
    clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    TRANSITIONS = {
      pending: ["approved", "rejected", "cancelled", "paid"],
      approved: ["paid", "rejected"],
      paid: [],
      rejected: [],
      cancelled: []
    };
  }
});

// api/_src/lib/mail.ts
function render(kind, d, name, email) {
  const when = new Date(d.createdAt).toUTCString();
  const rows = [
    ["Trader", name],
    ["Prop account type", d.kindLabel],
    ["Account size", money(d.accountSizeUsd)],
    ["Requested amount", money(d.amountUsd)],
    ["Currency", "USD"],
    ["Request ID", d.pid],
    ["Submitted", when],
    ["Status", d.status]
  ];
  const titles = {
    payout_request_received: "Your payout request has been received.",
    payout_approved: "Your payout request has been approved.",
    payout_rejected: "Your payout request has been rejected.",
    payout_paid: "Your payout has been sent."
  };
  const notes = {
    payout_request_received: "We have received your payout request and it is awaiting processing. You do NOT need to do anything \u2014 this email confirms receipt only; the money has not been transferred yet.",
    payout_approved: "Your payout request was approved and is now queued for transfer processing.",
    payout_rejected: `Your payout request was rejected and the reserved profit has been released back to your account.${d.reference ? ` Note: ${d.reference}` : ""}`,
    payout_paid: `Your payout has been transferred.${d.reference ? ` Transaction reference: ${d.reference}.` : ""}`
  };
  const subject = titles[kind];
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;background:#0b0f14;color:#e8eef5;border:1px solid #1d2733;border-radius:14px;overflow:hidden">
  <div style="background:linear-gradient(90deg,#1a2b1f,#0b0f14);padding:20px 24px;border-bottom:1px solid #1d2733">
    <h1 style="margin:0;font-size:19px;color:#7be495">InspireTrade \u2014 Payout</h1>
  </div>
  <div style="padding:22px 24px">
    <p style="margin:0 0 14px;font-size:15px;line-height:1.5">${titles[kind]}</p>
    <p style="margin:0 0 18px;font-size:13px;line-height:1.6;color:#9fb0c3">${notes[kind]}</p>
    <table style="width:100%;border-collapse:collapse;font-size:13px">
      ${rows.map(([k, v]) => `<tr><td style="padding:7px 0;color:#9fb0c3;border-bottom:1px solid #141c26">${k}</td><td style="padding:7px 0;text-align:right;font-weight:bold;border-bottom:1px solid #141c26">${v}</td></tr>`).join("")}
    </table>
    <p style="margin:18px 0 0;font-size:11px;color:#5b6b7d">This is an automated message from InspireTrade. Reference: ${d.pid}</p>
  </div>
</div>`;
  return { to: email, subject, html };
}
async function sendPayoutEmail(kind, d, name, email) {
  try {
    if (!email || !name || name === "Trader") {
      const doc = await firestore().collection("users").doc(d.uid).get().catch(() => null);
      const prof = doc?.data() || {};
      const em = prof.email || prof.profile?.email || prof.contactEmail || "";
      const nm = prof.displayName || prof.profile?.displayName || prof.name || "";
      email = email || em;
      name = !name || name === "Trader" ? nm || "Trader" : name;
    }
    if (!email) {
      await rtdb().ref(`mailOutbox/pm-${d.pid}-${kind}`).update({ status: "queued", lastError: "no email on file", uid: d.uid, pid: d.pid, kind, updatedAt: Date.now() }).catch(() => {
      });
      return;
    }
    const mid = `pm-${d.pid}-${kind}`;
    const ref = rtdb().ref(`mailOutbox/${mid}`);
    const rendered = render(kind, d, name, email);
    const row = { mid, kind, ...d, traderName: name, ...rendered, status: "queued", tries: 0, lastError: null, updatedAt: Date.now() };
    await ref.set(row);
    const key = process.env.RESEND_API_KEY;
    if (!key) return;
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: process.env.MAIL_FROM || "InspireTrade <noreply@inspiretrade.site>", to: [email], subject: rendered.subject, html: rendered.html })
      });
      if (res.ok) await ref.update({ status: "sent", sentAt: Date.now(), tries: 1 });
      else await ref.update({ status: "failed", tries: 1, lastError: `HTTP ${res.status}`, updatedAt: Date.now() });
    } catch (e) {
      await ref.update({ status: "failed", tries: 1, lastError: String(e?.message || e).slice(0, 200), updatedAt: Date.now() }).catch(() => {
      });
    }
  } catch {
  }
}
var money;
var init_mail = __esm({
  "api/_src/lib/mail.ts"() {
    "use strict";
    init_firebase();
    money = (v) => `$${v.toFixed(2)}`;
  }
});

// shared/prestige.ts
var PRESTIGE_TIERS;
var init_prestige = __esm({
  "shared/prestige.ts"() {
    "use strict";
    PRESTIGE_TIERS = [
      {
        id: "elite",
        order: 1,
        titleId: "prestige-elite",
        frameId: "frame-prestige-elite",
        ringId: "ring-prestige-elite",
        titleName: "Elite",
        frameName: "Elite Aegis",
        ringName: "Elite Halo",
        tagline: "Polished platinum, refined silver and a quiet blue energy \u2014 earned precision."
      },
      {
        id: "sovereign",
        order: 2,
        titleId: "prestige-sovereign",
        frameId: "frame-prestige-sovereign",
        ringId: "ring-prestige-sovereign",
        titleName: "Sovereign",
        frameName: "Sovereign Sanctum",
        ringName: "Sovereign Orbit",
        tagline: "Rich gold over dark titanium, layered regal geometry with a commanding presence."
      },
      {
        id: "mythic",
        order: 3,
        titleId: "prestige-mythic",
        frameId: "frame-prestige-mythic",
        ringId: "ring-prestige-mythic",
        titleName: "Mythic",
        frameName: "Mythic Obelisk",
        ringName: "Mythic Halo",
        tagline: "Obsidian, luminous crystal and controlled electric energy \u2014 the rarest tier."
      }
    ];
  }
});

// api/_src/lib/prestige.ts
var prestige_exports = {};
__export(prestige_exports, {
  PRESTIGE_THRESHOLDS: () => PRESTIGE_THRESHOLDS,
  prestigeStatus: () => prestigeStatus,
  prestigeTiersForProfit: () => prestigeTiersForProfit,
  prestigeUnlocked: () => prestigeUnlocked,
  syncPrestigeUnlocks: () => syncPrestigeUnlocks
});
function prestigeTiersForProfit(totalProfit) {
  return PRESTIGE_TIERS.filter((t) => totalProfit >= PRESTIGE_THRESHOLDS[t.id]).map((t) => t.id);
}
async function qualifiedProfit(uid) {
  const snap = await firestore().collection("prestigeProfit").doc(uid).get();
  return Number(snap.data()?.total) || 0;
}
async function syncPrestigeUnlocks(uid) {
  const [total, ecoSnap] = await Promise.all([
    qualifiedProfit(uid),
    rtdb().ref(`economy/${uid}/xpGrants/prestige`).get()
  ]);
  const markers = ecoSnap.val() || {};
  const qualified = new Set(prestigeTiersForProfit(total));
  for (const tier of PRESTIGE_TIERS) {
    if (!qualified.has(tier.id) || markers[tier.id]) continue;
    const at = Date.now();
    const result = await rtdb().ref(`economy/${uid}/xpGrants/prestige/${tier.id}`).transaction((cur) => cur ? void 0 : at);
    if (result?.committed) {
      await logLedger({
        type: "prestige_unlock",
        uid,
        tier: tier.id,
        titleId: tier.titleId,
        frameId: tier.frameId,
        ringId: tier.ringId,
        at
      });
    }
  }
  return prestigeStatus(uid);
}
async function prestigeStatus(uid) {
  const [total, ecoSnap] = await Promise.all([
    qualifiedProfit(uid),
    rtdb().ref(`economy/${uid}/xpGrants/prestige`).get()
  ]);
  const markers = ecoSnap.val() || {};
  const qualified = new Set(prestigeTiersForProfit(total));
  return PRESTIGE_TIERS.map((t) => ({
    id: t.id,
    order: t.order,
    titleId: t.titleId,
    frameId: t.frameId,
    ringId: t.ringId,
    titleName: t.titleName,
    frameName: t.frameName,
    ringName: t.ringName,
    tagline: t.tagline,
    unlocked: qualified.has(t.id) || !!markers[t.id],
    at: markers[t.id] ? Number(markers[t.id]) || null : null
  }));
}
async function prestigeUnlocked(uid, tier) {
  const snap = await rtdb().ref(`economy/${uid}/xpGrants/prestige/${tier}`).get();
  return snap.exists() && !!snap.val();
}
var PRESTIGE_THRESHOLDS;
var init_prestige2 = __esm({
  "api/_src/lib/prestige.ts"() {
    "use strict";
    init_firebase();
    init_prestige();
    PRESTIGE_THRESHOLDS = {
      elite: 1e4,
      sovereign: 1e5,
      mythic: 1e6
    };
  }
});

// api/_src/trading/store.ts
var store_exports = {};
__export(store_exports, {
  EXEC_STALE_MS: () => EXEC_STALE_MS,
  cancelOrder: () => cancelOrder,
  clearLeaderboardLog: () => clearLeaderboardLog,
  closeAll: () => closeAll,
  closePosition: () => closePosition,
  createAccount: () => createAccount,
  evaluate: () => evaluate,
  filterExecutableQuotes: () => filterExecutableQuotes,
  history: () => history,
  listAccounts: () => listAccounts,
  modifyOrder: () => modifyOrder,
  modifyPosition: () => modifyPosition,
  payoutCancel: () => payoutCancel,
  payoutCertificatesRead: () => payoutCertificatesRead,
  payoutHistoryRead: () => payoutHistoryRead,
  payoutRequest: () => payoutRequest,
  payoutSummaryRead: () => payoutSummaryRead,
  placeOrder: () => placeOrder,
  renameAccount: () => renameAccount,
  resetAccount: () => resetAccount,
  selectUsername: () => selectUsername,
  setLeverage: () => setLeverage
});
import * as adminNamespace2 from "firebase-admin";
function writeEventTx(tx, uid, aid, type, data = {}) {
  tx.set(eventCol(uid, aid).doc(), {
    type,
    at: Date.now(),
    ...data
  });
}
async function quotesForState(state, extra = []) {
  const symbols = withConversionSymbols([
    ...state.positions.map((p) => p.symbol),
    ...state.orders.map((o) => o.symbol),
    ...extra
  ]);
  const quotes = await getQuotes(symbols).catch(() => ({}));
  const prices = {};
  for (const [sym, q] of Object.entries(quotes)) prices[sym] = q.mid;
  return { quotes, prices };
}
function requireQuoteForClose(quotes, symbol) {
  const fresh = filterExecutableQuotes(quotes, Date.now())[symbol];
  if (fresh) return fresh;
  const last = quotes[symbol];
  if (!last || !(last.mid > 0)) throw new HttpError(503, "NO_QUOTE", `No executable price for ${symbol} right now \u2014 try again`);
  console.warn(`[exec] close on degraded quote: ${symbol} (age ${Date.now() - (last.time || 0)}ms, stale=${last.stale === true})`);
  return { ...last, bid: last.bid > 0 ? last.bid : last.mid, ask: last.ask > 0 ? last.ask : last.mid };
}
function requireQuote(quotes, symbol) {
  const q = filterExecutableQuotes(quotes, Date.now())[symbol];
  if (!q) throw new HttpError(503, "NO_QUOTE", `No executable price for ${symbol} right now \u2014 try again`);
  return q;
}
function filterExecutableQuotes(quotes, now) {
  const out = {};
  for (const [sym, q] of Object.entries(quotes)) {
    if (!q || !(q.mid > 0)) continue;
    if (q.live === true && now - (q.time || 0) > EXEC_STALE_MS) continue;
    if (q.stale === true) continue;
    out[sym] = q;
  }
  return out;
}
function writeTradeDoc(tx, uid, aid, o) {
  const tid = tradeCol(uid, aid).doc().id;
  tx.set(tradeCol(uid, aid).doc(tid), { ...o });
  return tid;
}
function recordClose(state, tx, uid, aid, o) {
  const commission = Math.round((o.lots || 0) * (state.commissionRate || 0) * 100) / 100;
  if (commission > 0) {
    o.commission = commission;
    state.account.balance = Math.round((state.account.balance - commission) * 100) / 100;
  }
  const tradeId = writeTradeDoc(tx, uid, aid, o);
  writeEventTx(tx, uid, aid, "position_closed", {
    positionId: o.positionId ?? null,
    symbol: o.symbol,
    side: o.side,
    lots: o.lots,
    entry: o.entry,
    exit: o.exit,
    pnl: o.pnl,
    swap: o.swap,
    commission: o.commission ?? 0,
    reason: o.reason,
    openedAt: o.openedAt,
    closedAt: o.closedAt,
    trigger: o.trigger ?? null
    // P222 — trigger-to-settlement latency
  });
  bumpTradingDay(state.account, o.closedAt);
  state.account.stats = bumpTradeStats(state.account.stats, o.pnl);
  void pushTradeDigestNotif(rtdb(), uid, `trade_digest_${aid}_${utcDayKey(o.closedAt)}`, 1, r2(o.pnl + o.swap));
  if (state.account.type === "CHALLENGE") {
    tx.set(firestore().collection("leaderboardLog").doc(), {
      at: o.closedAt,
      uid,
      aid,
      net: Math.round((o.pnl + o.swap - (o.commission || 0)) * 100) / 100
    });
  }
  if (state.account.type === "CHALLENGE" && o.pnl > 0) {
    tx.set(
      firestore().collection("prestigeProfit").doc(uid),
      // P205 — admin here is the firebase-admin NAMESPACE object (never
      // callable): admin() threw "TypeError: admin is not a function" inside
      // the close transaction, aborting EVERY profitable CHALLENGE close
      // (balance settlement rolled back, position stayed open, the client
      // saw the generic "Unexpected server error"). Plain property access.
      { total: admin2.firestore.FieldValue.increment(o.pnl), updatedAt: o.closedAt },
      { merge: true }
    );
  }
  return tradeId;
}
async function clearLeaderboardLog(aid) {
  const snap = await firestore().collection("leaderboardLog").where("aid", "==", aid).limit(500).get();
  if (snap.empty) return;
  const batch = firestore().batch();
  for (const d of snap.docs) batch.delete(d.ref);
  await batch.commit();
}
function settleSwap(state, pos, now) {
  const spec = getInstrument(pos.symbol);
  if (!spec) return pos.swapAccrued ?? 0;
  const nights = Math.max(nightsHeld(pos.openedAt, now), 0);
  const charged = pos.swapNights ?? 0;
  if (nights <= charged) return pos.swapAccrued ?? 0;
  const owed = swapForPosition(spec, pos.side, pos.lots, pos.openedAt + charged * 864e5, now);
  state.account.balance = Math.round((state.account.balance + owed) * 100) / 100;
  pos.swapAccrued = Math.round(((pos.swapAccrued ?? 0) + owed) * 100) / 100;
  pos.swapNights = nights;
  return pos.swapAccrued;
}
function applyEvaluationTx(tx, uid, aid, state, quotes, prices) {
  const leverage = state.account.leverage || DEFAULT_LEVERAGE;
  const now = Date.now();
  const exec = filterExecutableQuotes(quotes, now);
  const diag = { skipped: 0, delayed: 0 };
  for (const sym of Object.keys(quotes)) {
    if (!exec[sym]) diag.skipped++;
  }
  const result = evaluateAccount({
    balance: state.account.balance,
    positions: state.positions,
    orders: state.orders,
    quotes: exec,
    prices,
    leverage
  });
  const closed = [];
  const xpCloses = [];
  const toClose = [];
  if (result.stopOut) {
    for (const p of state.positions) {
      const q = exec[p.symbol];
      if (!q) {
        diag.skipped++;
        writeEventTx(tx, uid, aid, "evaluation_skipped", { positionId: p.id, symbol: p.symbol, reason: "stopout_no_quote" });
        continue;
      }
      toClose.push({ pos: p, exit: exitPriceFor(p.side, q), reason: "stopout" });
    }
  } else {
    for (const e of result.exits) {
      const pos = state.positions.find((p) => p.id === e.positionId);
      if (pos) toClose.push({ pos, exit: e.exit, reason: e.reason });
    }
  }
  for (const t of toClose) {
    if (quotes[t.pos.symbol]?.source === "yahoo") {
      diag.delayed++;
      void writeAdminAlert({
        type: "engine_error",
        severity: "warning",
        text: `Executed ${t.reason} on a DELAYED quote for ${t.pos.symbol}`,
        uid,
        details: { aid, symbol: t.pos.symbol }
      }, `delayed_execution:${t.pos.symbol}`, 30 * 6e4);
    }
  }
  for (const { pos, exit, reason } of toClose) {
    const spec = getInstrument(pos.symbol);
    const swap = settleSwap(state, pos, now);
    const pnl = positionPnlUsd(spec, pos.side, pos.lots, pos.entry, exit, prices);
    state.account.balance = Math.round((state.account.balance + pnl) * 100) / 100;
    const triggerQuote = exec[pos.symbol];
    closed.push({
      symbol: pos.symbol,
      side: pos.side,
      lots: pos.lots,
      entry: pos.entry,
      exit,
      pnl,
      swap,
      reason,
      openedAt: pos.openedAt,
      closedAt: now,
      positionId: pos.id,
      trigger: {
        quoteAt: triggerQuote?.time ?? null,
        detectedAt: now,
        detectionLagMs: triggerQuote?.time ? Math.max(0, now - triggerQuote.time) : null
      }
    });
    tx.delete(posCol(uid, aid).doc(pos.id));
    state.positions = state.positions.filter((p) => p.id !== pos.id);
  }
  for (const o of closed) {
    const tid = recordClose(state, tx, uid, aid, o);
    if (state.account.type === "CHALLENGE" && o.pnl >= 1) {
      xpCloses.push({ tradeId: tid, positionId: o.positionId, pnl: o.pnl, accountType: state.account.type });
    }
  }
  for (const u of result.slUpdates || []) {
    const pos = state.positions.find((p) => p.id === u.positionId);
    if (!pos || pos.sl === u.sl) continue;
    pos.sl = u.sl;
    pos.slModifiedAt = now;
    tx.update(posCol(uid, aid).doc(pos.id), { sl: u.sl, slModifiedAt: now });
    writeEventTx(tx, uid, aid, "trailing_updated", {
      positionId: pos.id,
      symbol: pos.symbol,
      sl: u.sl
    });
  }
  result.fills = result.fills.filter((f) => {
    const order = state.orders.find((o) => o.id === f.orderId);
    if (!order) return false;
    return marketHours(order.symbol).open;
  });
  for (const oid of result.expired || []) {
    const order = state.orders.find((o) => o.id === oid);
    if (!order) continue;
    tx.delete(ordCol(uid, aid).doc(oid));
    writeEventTx(tx, uid, aid, "order_expired", { orderId: oid, symbol: order.symbol });
    state.orders = state.orders.filter((o) => o.id !== oid);
  }
  for (const f of result.fills) {
    const order = state.orders.find((o) => o.id === f.orderId);
    if (!order) continue;
    const posRef = posCol(uid, aid).doc();
    const pos = {
      id: posRef.id,
      symbol: order.symbol,
      side: order.side,
      lots: order.lots,
      entry: f.entry,
      sl: order.sl,
      tp: order.tp,
      tsPct: order.tsPct ?? 0,
      openedAt: now,
      swapAccrued: 0,
      swapNights: 0
    };
    tx.set(posRef, { symbol: pos.symbol, side: pos.side, lots: pos.lots, entry: pos.entry, sl: pos.sl, tp: pos.tp, tsPct: pos.tsPct, openedAt: pos.openedAt, swapAccrued: 0, swapNights: 0 });
    tx.delete(ordCol(uid, aid).doc(order.id));
    writeEventTx(tx, uid, aid, "pending_filled", {
      orderId: order.id,
      positionId: posRef.id,
      symbol: order.symbol,
      side: order.side,
      lots: order.lots,
      entry: f.entry,
      kind: order.kind,
      trigger: order.price
    });
    state.orders = state.orders.filter((o) => o.id !== order.id);
    state.positions.push(pos);
  }
  for (const p of state.positions) {
    const spec = getInstrument(p.symbol);
    if (!spec) continue;
    const nights = Math.max(nightsHeld(p.openedAt, now), 0);
    if (nights > (p.swapNights ?? 0)) {
      const chargedNights = nights - (p.swapNights ?? 0);
      const swapBefore = p.swapAccrued ?? 0;
      settleSwap(state, p, now);
      tx.update(posCol(uid, aid).doc(p.id), { swapAccrued: p.swapAccrued, swapNights: p.swapNights });
      writeEventTx(tx, uid, aid, "swap_charged", {
        positionId: p.id,
        symbol: p.symbol,
        nights: chargedNights,
        amount: Math.round(((p.swapAccrued ?? 0) - swapBefore) * 100) / 100
      });
    }
  }
  const today = dayKey();
  const dayStart = { ...state.account.dayStart || {} };
  if (dayStart[today] == null) {
    const m0 = computeMetrics(state.account.balance, state.positions, exec, prices, leverage);
    dayStart[today] = Math.round(m0.equity * 100) / 100;
  }
  const dayKeys = Object.keys(dayStart).sort();
  if (dayKeys.length > 8) for (const k of dayKeys.slice(0, dayKeys.length - 8)) delete dayStart[k];
  state.account.dayStart = dayStart;
  let rules = state.account.rules ?? null;
  if (rules && state.account.status !== "failed") {
    const prevStatus = state.account.status || "active";
    const leverage2 = state.account.leverage || DEFAULT_LEVERAGE;
    const metrics = computeMetrics(state.account.balance, state.positions, quotes, prices, leverage2);
    const kind2step = state.account.kind === "2step";
    const prePhase2 = kind2step && state.account.phase !== "phase2";
    const preRules = prePhase2 ? rules : rules;
    const preEval = prePhase2 ? evaluatePropRules({
      rules: preRules,
      status: state.account.status || "active",
      balance: state.account.balance,
      equity: metrics.equity,
      startingBalance: state.account.startingBalance,
      dayStartBalance: dayStart[today] ?? state.account.balance,
      peakEquity: state.account.peakEquity ?? state.account.balance,
      tradingDays: Object.keys(state.account.tradingDays || {}).length,
      openPositions: state.positions.length,
      openLots: state.positions.reduce((s, p) => s + p.lots, 0),
      periodExpired: false
      // phase transitions never fire the expiry path
    }) : null;
    if (preEval?.canPass) {
      const tr = transitionToPhase2(state.account);
      if (tr) {
        state.account.phase = tr.phase;
        state.account.phaseStartBalance = tr.phaseStartBalance;
        state.account.rules = tr.rules;
        rules = tr.rules;
        writeEventTx(tx, uid, aid, "phase2_entered", {
          phase1TargetUsd: Math.round((metrics.equity - state.account.startingBalance) * 100) / 100,
          phase2TargetPct: tr.rules.profitTargetPct,
          phaseStartBalance: tr.phaseStartBalance
        });
        void writeAdminAlert({
          type: "account_state",
          severity: "info",
          text: `2-Step PHASE 2 entered \u2014 account ${aid} (${uid}); target now ${tr.rules.profitTargetPct}%`
        }).catch(() => {
        });
      }
    }
    const ruleState = evaluatePropRules({
      rules,
      status: state.account.status || "active",
      balance: state.account.balance,
      equity: metrics.equity,
      startingBalance: state.account.startingBalance,
      targetBaseBalance: state.account.phase === "phase2" ? state.account.phaseStartBalance || state.account.startingBalance : void 0,
      dayStartBalance: dayStart[today] ?? state.account.balance,
      peakEquity: state.account.peakEquity ?? state.account.balance,
      tradingDays: Object.keys(state.account.tradingDays || {}).length,
      openPositions: state.positions.length,
      openLots: state.positions.reduce((s, p) => s + p.lots, 0),
      periodExpired: periodExpired(rules, state.account.startedAt || state.account.createdAt, now)
    });
    state.account.peakEquity = ruleState.peakEquity;
    state.account.status = ruleState.status;
    state.account.failedReason = ruleState.status === "failed" ? ruleState.failedReason : null;
    if (ruleState.status !== prevStatus && ruleState.status === "passed") {
      void writeAdminAlert({
        type: "challenge_passed",
        severity: "info",
        text: `Challenge PASSED \u2014 profit target reached on ${state.account.challengeName || state.account.label}`,
        uid,
        details: { aid, balance: state.account.balance }
      });
    } else if (ruleState.status !== prevStatus && ruleState.status === "failed") {
      void writeAdminAlert({
        type: "challenge_failed",
        severity: "critical",
        text: `Challenge FAILED \u2014 ${state.account.failedReason || "rule breached"}`,
        uid,
        details: { aid, reason: state.account.failedReason }
      });
    }
    if (ruleState.status !== prevStatus && (ruleState.status === "failed" || ruleState.status === "passed")) {
      const failed = ruleState.status === "failed";
      rtdb().ref(`notifications/${uid}/challenge_${ruleState.status}_${aid}`).update({
        category: "challenges",
        priority: "important",
        // P155 — challenge status is an important event
        title: failed ? `Challenge failed \u2014 ${state.account.challengeName || state.account.label}` : `Challenge passed \u2014 ${state.account.challengeName || state.account.label}`,
        body: failed ? `${state.account.failedReason || "A risk rule was breached"} \u2014 trading on this account is disabled.` : "Congratulations \u2014 the profit target was reached and your funded account is activated. Payout options are unlocked on the Prop Firm page.",
        url: "/prop-firm",
        at: Date.now(),
        readAt: null
      }).catch(() => {
      });
    }
    if (ruleState.status === "active" || !ruleState.status) {
      const dayKey2 = utcDayKey(Date.now());
      if (Number(ruleState.dailyLossLimitUsd) > 0 && Number(ruleState.dailyLossUsed) >= 0.8) {
        void pushNotif(rtdb(), uid, `warn_dailyloss_${aid}_${dayKey2}`, {
          category: "trading",
          priority: "important",
          title: `Daily loss limit approaching \u2014 ${state.account.challengeName || state.account.label}`,
          body: `Today's loss is $${Math.abs(Number(ruleState.dailyLossUsd)).toFixed(2)} of the -$${Number(ruleState.dailyLossLimitUsd).toFixed(2)} limit (${Math.round(Number(ruleState.dailyLossUsed) * 100)}% used). Consider pausing trading today.`,
          url: "/prop-firm"
        });
      }
      if (Number(ruleState.maxDrawdownUsd) > 0 && Number(ruleState.drawdownUsed) >= 0.8) {
        void pushNotif(rtdb(), uid, `warn_maxdd_${aid}`, {
          category: "trading",
          priority: "critical",
          title: `Maximum drawdown warning \u2014 ${state.account.challengeName || state.account.label}`,
          body: `Drawdown is $${Math.abs(Number(ruleState.drawdownUsd ?? 0)).toFixed(2)} of the -$${Number(ruleState.maxDrawdownUsd).toFixed(2)} maximum (${Math.round(Number(ruleState.drawdownUsed) * 100)}% used). Trading further risks failing the challenge.`,
          url: "/prop-firm"
        });
      }
    }
    if (ruleState.hardBreach) {
      writeEventTx(tx, uid, aid, "challenge_breached", {
        reason: ruleState.failedReason || null,
        status: ruleState.status
      });
      const remaining = [];
      for (const p of state.positions) {
        const q = exec[p.symbol];
        if (!q) {
          diag.skipped++;
          writeEventTx(tx, uid, aid, "evaluation_skipped", { positionId: p.id, symbol: p.symbol, reason: "breach_no_quote" });
          remaining.push(p);
          continue;
        }
        const spec = getInstrument(p.symbol);
        const swap = settleSwap(state, p, now);
        const exit = exitPriceFor(p.side, q);
        const pnl = positionPnlUsd(spec, p.side, p.lots, p.entry, exit, prices);
        state.account.balance = Math.round((state.account.balance + pnl) * 100) / 100;
        const outcome = {
          symbol: p.symbol,
          side: p.side,
          lots: p.lots,
          entry: p.entry,
          exit,
          pnl,
          swap,
          reason: "rule-breach",
          openedAt: p.openedAt,
          closedAt: now,
          positionId: p.id
        };
        closed.push(outcome);
        const breachTid = recordClose(state, tx, uid, aid, outcome);
        if (state.account.type === "CHALLENGE" && outcome.pnl >= 1) {
          xpCloses.push({ tradeId: breachTid, positionId: outcome.positionId, pnl: outcome.pnl, accountType: state.account.type });
        }
        tx.delete(posCol(uid, aid).doc(p.id));
      }
      state.positions = remaining;
      for (const o of state.orders) tx.delete(ordCol(uid, aid).doc(o.id));
      state.orders = [];
    }
    diag.lagSamples = closed.filter((c) => c.trigger?.detectionLagMs != null).map((c) => c.trigger.detectionLagMs);
    return { closed, filled: result.fills.length, ruleState, diag, xpCloses };
  }
  diag.lagSamples = closed.filter((c) => c.trigger?.detectionLagMs != null).map((c) => c.trigger.detectionLagMs);
  return { closed, filled: result.fills.length, ruleState: null, diag, xpCloses };
}
function bumpTradingDay(account, closedAt) {
  const key = dayKey(closedAt);
  const days = { ...account.tradingDays || {} };
  days[key] = (days[key] || 0) + 1;
  account.tradingDays = days;
}
function persistAccountTx(tx, uid, aid, state, quotes, prices, force = false) {
  const leverage = state.account.leverage || DEFAULT_LEVERAGE;
  const metrics = computeMetrics(state.account.balance, state.positions, quotes, prices, leverage);
  if (!force && metricsWriteSkippable(state.account.metrics, metrics, Date.now())) return metrics;
  tx.update(accountsCol(uid).doc(aid), {
    // PHASE 64 §12 — per-account freshness: the monitoring surface can list
    // accounts the scheduler has not reached for too long.
    lastEvaluatedAt: Date.now(),
    balance: state.account.balance,
    dayStart: state.account.dayStart,
    status: state.account.status || "active",
    rules: state.account.rules ?? null,
    failedReason: state.account.failedReason ?? null,
    peakEquity: state.account.peakEquity ?? state.account.balance,
    tradingDays: state.account.tradingDays || {},
    stats: state.account.stats || { totalTrades: 0, wins: 0, losses: 0 },
    adminSuspended: !!state.account.adminSuspended,
    startedAt: state.account.startedAt || state.account.createdAt || Date.now(),
    challengeTypeId: state.account.challengeTypeId ?? null,
    challengeName: state.account.challengeName ?? null,
    balanceUpdatedAt: Date.now(),
    metrics: { ...metrics, updatedAt: Date.now() }
  });
  return metrics;
}
async function readState(uid, aid) {
  const accSnap = await accountsCol(uid).doc(aid).get();
  if (!accSnap.exists) throw new HttpError(404, "NO_ACCOUNT", "Account not found");
  const [posSnap, ordSnap, settings] = await Promise.all([
    posCol(uid, aid).get(),
    ordCol(uid, aid).get(),
    getPlatformSettings()
  ]);
  const positions = posSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const orders = ordSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  return {
    id: aid,
    account: accSnap.data(),
    positions,
    orders,
    commissionRate: settings.commissionPerLotUsd || 0
  };
}
function payoutSettingsOf(s) {
  return {
    minPayoutUsd: s.propPayout?.minPayoutUsd ?? PAYOUT_SETTINGS_DEFAULTS.minPayoutUsd,
    cooldownDays: s.propPayout?.cooldownDays ?? PAYOUT_SETTINGS_DEFAULTS.cooldownDays,
    defaultProfitSplitPct: s.propPayout?.defaultProfitSplitPct ?? PAYOUT_SETTINGS_DEFAULTS.defaultProfitSplitPct
  };
}
async function payoutLedger(uid, aid) {
  const snap = await payoutCol(uid, aid).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
async function mirrorPayout(payout, extra = {}) {
  await payoutMirror(payout.id).set({
    pid: payout.id,
    uid: payout.uid,
    aid: payout.aid,
    status: payout.status,
    amountUsd: payout.amountUsd,
    kind: payout.kind,
    reference: payout.reference ?? null,
    note: payout.note ?? null,
    createdAt: payout.createdAt,
    updatedAt: payout.updatedAt,
    paidAt: payout.paidAt,
    ...extra
  }).catch(() => {
  });
}
async function payoutSummaryRead(uid, aid) {
  const [accSnap, settings] = await Promise.all([
    accountsCol(uid).doc(aid).get(),
    getPlatformSettings()
  ]);
  if (!accSnap.exists) throw new HttpError(404, "NO_ACCOUNT", "Account not found");
  const acc = accSnap.data() || {};
  const ledger = await payoutLedger(uid, aid);
  const certificates = {};
  let trader = String(acc.displayName || acc.challengeName || "");
  if (!trader) {
    try {
      const prof = await rtdb().ref(`users/${uid}/profile`).get();
      const v = prof?.val?.() || {};
      trader = typeof v.displayName === "string" ? v.displayName.trim() : "";
      if (!trader) {
        const uname = v.username ?? v.usernameKey;
        if (typeof uname === "string" && uname.trim()) trader = uname.trim();
      }
    } catch {
    }
  }
  if (!trader) trader = "Trader";
  for (const p of ledger) {
    if (p.status !== "approved" && p.status !== "paid") continue;
    const kl = p.kind === "instant" ? "Instant" : p.kind === "1step" ? "1-Step" : p.kind === "2step" ? "2-Step" : "Custom";
    certificates[p.id] = payoutCertRecord(p, trader, kl, Number(p.snapshot?.startingBalance ?? acc.startingBalance) || 0);
  }
  const summary = payoutSummary(acc, ledger, payoutSettingsOf(settings));
  return { summary, history: ledger.sort((a, b) => b.createdAt - a.createdAt), certificates };
}
async function payoutCertificatesRead(uid) {
  const accs = await accountsCol(uid).get();
  let siteName = "";
  try {
    const prof = await rtdb().ref(`users/${uid}/profile`).get();
    const v = prof?.val?.() || {};
    siteName = typeof v.displayName === "string" ? v.displayName.trim() : "";
    if (!siteName && typeof v.username === "string") siteName = v.username.trim();
  } catch {
  }
  const out = [];
  for (const d of accs.docs) {
    const acc = d.data() || {};
    const ledger = await payoutLedger(uid, d.id);
    const name = String(acc.displayName || acc.challengeName || siteName || "Trader");
    for (const p of ledger) {
      if (p.status !== "approved" && p.status !== "paid") continue;
      const kl = p.kind === "instant" ? "Instant" : p.kind === "1step" ? "1-Step" : p.kind === "2step" ? "2-Step" : "Custom";
      out.push({
        ...payoutCertRecord(p, name, kl, Number(p.snapshot?.startingBalance ?? acc.startingBalance) || 0),
        accountName: name
      });
    }
  }
  out.sort((a, b) => b.createdAt - a.createdAt);
  return { certificates: out };
}
async function payoutHistoryRead(uid) {
  const accs = await accountsCol(uid).get();
  const rows = [];
  for (const d of accs.docs) {
    const acc = d.data() || {};
    const ledger = await payoutLedger(uid, d.id);
    for (const p of ledger) {
      rows.push({
        id: String(p.id),
        aid: d.id,
        accountName: String(acc.displayName || acc.challengeName || "Account"),
        kindLabel: p.kind === "instant" ? "Instant" : p.kind === "1step" ? "1-Step" : p.kind === "2step" ? "2-Step" : "Custom",
        status: String(p.status || "pending"),
        amountUsd: Math.round((Number(p.amountUsd) || 0) * 100) / 100,
        createdAt: Number(p.createdAt) || 0,
        paidAt: p.paidAt ?? null
      });
    }
  }
  rows.sort((a, b) => b.createdAt - a.createdAt);
  const certs = await payoutCertificatesRead(uid);
  return { ok: true, rows: rows.slice(0, 100), certificates: certs.certificates };
}
async function payoutRequest(uid, aid, amountUsd, requestId) {
  const settings = await getPlatformSettings();
  const ps = payoutSettingsOf(settings);
  const now = Date.now();
  const outcome = await firestore().runTransaction(async (tx) => {
    const accRef = accountsCol(uid).doc(aid);
    const accSnap = await tx.get(accRef);
    if (!accSnap.exists) throw new HttpError(404, "NO_ACCOUNT", "Account not found");
    const acc = accSnap.data() || {};
    const rows = await tx.get(payoutCol(uid, aid));
    let ledger = rows.docs.map((d) => ({ id: d.id, ...d.data() }));
    const legacy = acc.payoutRequest || null;
    const hasOpenRow = ledger.some((l) => l.status === "pending" || l.status === "approved");
    if (legacy?.status === "open" && !hasOpenRow) {
      const legacySummary = payoutSummary(acc, ledger, ps, now);
      const v2 = validatePayoutRequest(legacySummary, null);
      if (v2.ok) {
        const pid2 = payoutCol(uid, aid).doc().id;
        const doc2 = {
          id: pid2,
          uid,
          aid,
          status: "pending",
          amountUsd: v2.amountUsd,
          kind: legacySummary.kind,
          snapshot: {
            balanceAtRequest: Number(acc.balance) || 0,
            startingBalance: Number(acc.startingBalance) || 0,
            realizedProfit: legacySummary.realizedProfit,
            splitPct: legacySummary.splitPct,
            traderShare: legacySummary.traderShare,
            firmShare: legacySummary.firmShare,
            availableAtRequest: legacySummary.availableUsd,
            burnAfterPayout: !!acc.burnAfterPayout
          },
          requestId: null,
          reference: null,
          note: "migrated from the P90.5 request",
          createdAt: Number(legacy.at) || now,
          updatedAt: now,
          paidAt: null,
          history: [{ at: Number(legacy.at) || now, from: "pending", to: "pending", by: uid, note: "requested (legacy)" }]
        };
        tx.set(payoutCol(uid, aid).doc(pid2), doc2);
        tx.update(accRef, { payoutRequest: null, payoutReservation: { pid: pid2, amountUsd: v2.amountUsd, at: now } });
        return { ok: true, duplicate: false, payout: doc2 };
      }
      tx.update(accRef, { payoutRequest: null });
      ledger = ledger;
    }
    if (requestId) {
      const dup = ledger.find((l) => l.requestId === requestId && (l.status === "pending" || l.status === "approved"));
      if (dup) return { ok: true, duplicate: true, payout: dup };
    }
    const summary = payoutSummary(acc, ledger, ps, now);
    const v = validatePayoutRequest(summary, amountUsd);
    if (!v.ok) {
      throw new HttpError(409, v.error || "NOT_ELIGIBLE", PAYOUT_ERROR_TEXT[v.error || "NOT_ELIGIBLE"] || "Payout not available");
    }
    const pid = payoutCol(uid, aid).doc().id;
    const doc = {
      id: pid,
      uid,
      aid,
      status: "pending",
      amountUsd: v.amountUsd,
      kind: summary.kind,
      snapshot: {
        balanceAtRequest: Number(acc.balance) || 0,
        startingBalance: Number(acc.startingBalance) || 0,
        realizedProfit: summary.realizedProfit,
        splitPct: summary.splitPct,
        traderShare: summary.traderShare,
        firmShare: summary.firmShare,
        availableAtRequest: summary.availableUsd,
        burnAfterPayout: !!acc.burnAfterPayout
      },
      requestId: requestId || null,
      reference: null,
      note: null,
      createdAt: now,
      updatedAt: now,
      paidAt: null,
      history: [{ at: now, from: "pending", to: "pending", by: uid, note: "requested" }]
    };
    tx.set(payoutCol(uid, aid).doc(pid), doc);
    tx.update(accRef, { payoutRequest: null, payoutReservation: { pid, amountUsd: v.amountUsd, at: now } });
    return { ok: true, duplicate: false, payout: doc };
  });
  const payout = outcome.payout;
  if (payout && !outcome.duplicate) {
    await mirrorPayout(payout, { accountLabel: null });
    await logLedger({ type: "prop_payout_request", uid, aid, pid: payout.id, amountUsd: payout.amountUsd });
    await writeAdminAlert({
      type: "account_state",
      severity: "info",
      text: `Prop payout REQUEST \u2014 $${payout.amountUsd.toLocaleString("en-US")} (account ${aid}, user ${uid})`
    }).catch(() => {
    });
  }
  if (outcome.ok && !outcome.duplicate) {
    const p = outcome.payout;
    const kl = p.kind === "instant" ? "Instant" : p.kind === "1step" ? "1-Step" : p.kind === "2step" ? "2-Step" : "Custom";
    void sendPayoutEmail("payout_request_received", {
      uid,
      pid: p.id,
      kindLabel: kl,
      accountSizeUsd: p.snapshot.startingBalance,
      amountUsd: p.amountUsd,
      reference: null,
      status: "Pending",
      createdAt: p.createdAt
    }, String(p.traderName || "Trader"), "").catch(() => {
    });
  }
  return { ok: true, duplicate: outcome.duplicate, payout };
}
async function payoutCancel(uid, aid, pid) {
  const settings = await getPlatformSettings();
  void settings;
  const now = Date.now();
  await firestore().runTransaction(async (tx) => {
    const ref = payoutCol(uid, aid).doc(pid);
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpError(404, "NO_PAYOUT", "Payout not found");
    const payout = snap.data();
    if (payout.uid !== uid) throw new HttpError(403, "FORBIDDEN", "Not your payout");
    const accSnap = await tx.get(accountsCol(uid).doc(aid));
    const res = transitionPayout(payout, "cancelled", { by: uid, now, account: accSnap.data() || {} });
    if (!res.ok) throw new HttpError(409, res.error || "BAD_TRANSITION", "This payout can no longer be cancelled");
    tx.set(ref, res.payout);
    if (res.accountPatch) tx.update(accountsCol(uid).doc(aid), res.accountPatch);
  });
  await payoutMirror(pid).child("status").set("cancelled").catch(() => {
  });
  await logLedger({ type: "prop_payout_cancel", uid, aid, pid });
  return { ok: true };
}
async function listAccounts(uid) {
  const snap = await accountsCol(uid).orderBy("createdAt", "asc").get();
  const today = dayKey();
  const out = [];
  for (const doc of snap.docs) {
    const state = await readState(uid, doc.id);
    const { quotes, prices } = await quotesForState(state);
    const leverage = state.account.leverage || DEFAULT_LEVERAGE;
    const metrics = computeMetrics(state.account.balance, state.positions, quotes, prices, leverage);
    const acc = state.account;
    const ruleState = acc.rules ? evaluatePropRules({
      rules: acc.rules,
      status: acc.status || "active",
      balance: acc.balance,
      equity: metrics.equity,
      startingBalance: acc.startingBalance,
      dayStartBalance: acc.dayStart?.[today] ?? acc.balance,
      peakEquity: acc.peakEquity ?? acc.balance,
      tradingDays: Object.keys(acc.tradingDays || {}).length,
      openPositions: state.positions.length,
      openLots: state.positions.reduce((s, p) => s + p.lots, 0),
      periodExpired: periodExpired(acc.rules, acc.startedAt || acc.createdAt, Date.now())
    }) : null;
    out.push({
      id: doc.id,
      label: acc.label,
      type: acc.type,
      // P99.4 — custom display name (metadata only; label stays the fallback)
      customName: acc.customName ?? null,
      challengeTypeId: acc.challengeTypeId ?? null,
      challengeName: acc.challengeName ?? null,
      balance: acc.balance,
      startingBalance: acc.startingBalance,
      leverage: acc.leverage,
      createdAt: acc.createdAt,
      status: acc.status || "active",
      rules: acc.rules ?? null,
      failedReason: acc.failedReason ?? null,
      adminSuspended: !!acc.adminSuspended,
      startedAt: acc.startedAt ?? acc.createdAt ?? null,
      phase: acc.phase ?? null,
      phaseStartBalance: acc.phaseStartBalance ?? null,
      targetInfo: targetInfoFor({ ...acc, balance: acc.balance }, metrics.equity),
      peakEquity: acc.peakEquity ?? acc.balance,
      tradingDays: Object.keys(acc.tradingDays || {}).length,
      stats: acc.stats || { totalTrades: 0, wins: 0, losses: 0 },
      dayStart: acc.dayStart ?? {},
      ruleState,
      positions: state.positions,
      orders: state.orders,
      metrics,
      quotes: Object.fromEntries(Object.entries(quotes).filter(([s]) => state.positions.some((p) => p.symbol === s) || state.orders.some((o) => o.symbol === s)))
    });
  }
  return out;
}
async function history(uid, aid, limit = 100) {
  const snap = await tradeCol(uid, aid).orderBy("closedAt", "desc").limit(Math.min(200, Math.max(1, limit))).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
function sanitizeRules(raw) {
  if (!raw || typeof raw !== "object") return null;
  const pct = (v, lo, hi) => {
    const n = Number(v);
    if (v == null || v === "" || !Number.isFinite(n)) return null;
    return Math.min(hi, Math.max(lo, n));
  };
  const rules = {
    dailyLossLimitPct: pct(raw.dailyLossLimitPct, 1, 50),
    maxDrawdownPct: pct(raw.maxDrawdownPct, 1, 50),
    profitTargetPct: pct(raw.profitTargetPct, 1, 100),
    minTradingDays: Math.min(60, Math.max(0, Math.floor(Number(raw.minTradingDays) || 0))),
    maxLotsTotal: pct(raw.maxLotsTotal, 0.01, 100),
    maxLotsPerOrder: pct(raw.maxLotsPerOrder, 0.01, 100),
    maxOpenPositions: raw.maxOpenPositions == null ? null : Math.min(30, Math.max(1, Math.floor(Number(raw.maxOpenPositions) || 1))),
    maxTradingDays: pct(raw.maxTradingDays, 0, 365)
  };
  const hasAny = rules.dailyLossLimitPct != null || rules.maxDrawdownPct != null || rules.profitTargetPct != null || rules.minTradingDays > 0 || rules.maxLotsTotal != null || rules.maxLotsPerOrder != null || rules.maxOpenPositions != null || rules.maxTradingDays != null;
  return hasAny ? rules : null;
}
async function createAccount(uid, label, startingBalance, opts = {}) {
  const existing = await accountsCol(uid).get();
  if (existing.size >= MAX_ACCOUNTS) throw new HttpError(409, "TOO_MANY_ACCOUNTS", `Maximum ${MAX_ACCOUNTS} accounts`);
  const settings = await getPlatformSettings();
  const balance = Math.round(Math.min(5e6, Math.max(5e3, Number(startingBalance) || settings.defaultAccountBalance)) * 100) / 100;
  const rules = sanitizeRules(opts.rules);
  const leverageRaw = Number(opts.leverage) || settings.defaultLeverage;
  const allowed = settings.allowedLeverages?.length ? settings.allowedLeverages : ALLOWED_LEVERAGES;
  const leverage = allowed.includes(leverageRaw) ? leverageRaw : allowed.includes(settings.defaultLeverage) ? settings.defaultLeverage : DEFAULT_LEVERAGE;
  const today = dayKey();
  const doc = {
    label: String(label || (rules ? "CHALLENGE" : "DEMO")).slice(0, 32) || "DEMO",
    type: rules ? "CHALLENGE" : "DEMO",
    challengeTypeId: opts.challengeTypeId ?? null,
    challengeName: String(opts.challengeName || "").slice(0, 60) || null,
    balance,
    startingBalance: balance,
    leverage,
    status: "active",
    rules,
    failedReason: null,
    adminSuspended: false,
    // P75 — burn-after-payout purchase option rides the account document
    burnAfterPayout: !!opts.burnAfterPayout,
    payoutSettled: false,
    orderId: opts.orderId ?? null,
    // PHASE 91 — payout-relevant purchase facts persist on the account
    kind: opts.kind ?? null,
    // P92 — 2-Step accounts start in phase 1 (10%); phase 2 (×0.5) unlocks
    // via the evaluation transition
    phase: opts.kind === "2step" ? "phase1" : null,
    phaseStartBalance: null,
    payoutSplitPct: opts.profitSplitPct != null && Number.isFinite(Number(opts.profitSplitPct)) ? Math.min(95, Math.max(70, Math.round(Number(opts.profitSplitPct)))) : null,
    startedAt: Date.now(),
    peakEquity: balance,
    tradingDays: {},
    stats: { totalTrades: 0, wins: 0, losses: 0 },
    createdAt: Date.now(),
    dayStart: { [today]: balance }
  };
  const ref = await accountsCol(uid).add(doc);
  return { id: ref.id, ...doc, metrics: computeMetrics(balance, [], {}, {}, leverage), positions: [], orders: [] };
}
async function setLeverage(uid, aid, leverageRaw) {
  const accRef = accountsCol(uid).doc(aid);
  const accSnap = await accRef.get();
  if (!accSnap.exists) throw new HttpError(404, "NO_ACCOUNT", "Account not found");
  const account = accSnap.data();
  if (account.status !== "active") {
    throw new HttpError(409, "ACCOUNT_NOT_ACTIVE", "Leverage can only be changed on an active account");
  }
  const [posSnap, ordSnap] = await Promise.all([posCol(uid, aid).get(), ordCol(uid, aid).get()]);
  if (posSnap.size || ordSnap.size) {
    throw new HttpError(409, "ACCOUNT_BUSY", "Close all positions and pending orders before changing leverage");
  }
  const settings = await getPlatformSettings();
  const allowed = settings.allowedLeverages?.length ? settings.allowedLeverages : ALLOWED_LEVERAGES;
  const leverage = Math.floor(Number(leverageRaw));
  if (!allowed.includes(leverage)) {
    throw new HttpError(400, "BAD_LEVERAGE", `Leverage must be one of: ${allowed.join(", ")}`);
  }
  await accRef.update({ leverage, updatedAt: Date.now() });
  return { id: aid, leverage };
}
async function selectUsername(uid, rawKey) {
  const key = String(rawKey || "").trim().toLowerCase();
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(key)) throw new HttpError(400, "BAD_KEY", "Invalid username");
  const owner = (await rtdb().ref(`usernames/${key}`).get()).val() || null;
  if (owner !== uid) throw new HttpError(403, "NOT_OWNED", "That username is not yours");
  const profRef = rtdb().ref(`users/${uid}/profile`);
  const out = await profRef.transaction((profile) => {
    if (!profile) return profile;
    const entry = profile.usernames?.[key] || null;
    if (!entry || typeof entry !== "object") throw new HttpError(404, "NOT_HELD", "That username is not in your collection");
    profile.username = String(entry.username || key);
    profile.usernameKey = key;
    return profile;
  });
  if (!out) throw new HttpError(409, "PROFILE_BUSY", "Profile is not loaded \u2014 try again in a moment");
  return out;
}
async function renameAccount(uid, aid, rawName) {
  if (rawName === null) {
    const accRef2 = accountsCol(uid).doc(aid);
    const dbRef2 = db();
    await dbRef2.runTransaction(async (tx) => {
      const snap = await tx.get(accRef2);
      if (!snap.exists) throw new HttpError(404, "NO_ACCOUNT", "Account not found");
      tx.update(accRef2, { customName: null });
    });
    return { id: aid, customName: null };
  }
  const verdict = sanitizeAccountName(rawName);
  if (!verdict.ok) {
    const why = verdict.reason === "EMPTY" ? "The account name cannot be empty" : verdict.reason === "TOO_LONG" ? `The account name cannot exceed ${ACCOUNT_NAME_MAX} characters` : "The account name contains unsupported characters (<, > and backticks are not allowed)";
    throw new HttpError(400, "BAD_ACCOUNT_NAME", why);
  }
  const accRef = accountsCol(uid).doc(aid);
  const dbRef = db();
  await dbRef.runTransaction(async (tx) => {
    const snap = await tx.get(accRef);
    if (!snap.exists) throw new HttpError(404, "NO_ACCOUNT", "Account not found");
    tx.update(accRef, { customName: verdict.name });
  });
  return { id: aid, customName: verdict.name };
}
async function resetAccount(uid, aid) {
  const dbRef = db();
  const accRef = accountsCol(uid).doc(aid);
  await clearLeaderboardLog(aid);
  return dbRef.runTransaction(async (tx) => {
    const accSnap = await tx.get(accRef);
    if (!accSnap.exists) throw new HttpError(404, "NO_ACCOUNT", "Account not found");
    const [posSnap, ordSnap, tradeSnap] = await Promise.all([
      tx.get(posCol(uid, aid)),
      tx.get(ordCol(uid, aid)),
      tx.get(tradeCol(uid, aid).limit(TRADE_HISTORY_KEEP + 1))
    ]);
    if (posSnap.size || ordSnap.size) {
      throw new HttpError(409, "ACCOUNT_BUSY", "Close all positions and pending orders before resetting");
    }
    if (tradeSnap.size > TRADE_HISTORY_KEEP) throw new HttpError(409, "TOO_MANY_TRADES", "Reset keeps the last 500 trades \u2014 this account has more");
    for (const d of tradeSnap.docs) tx.delete(d.ref);
    const account = accSnap.data();
    const balance = account.startingBalance;
    tx.update(accRef, {
      balance,
      // a reset starts a fresh attempt: challenge status back to active
      status: "active",
      failedReason: null,
      adminSuspended: false,
      startedAt: Date.now(),
      peakEquity: balance,
      tradingDays: {},
      stats: { totalTrades: 0, wins: 0, losses: 0 },
      dayStart: { [dayKey()]: balance },
      metrics: { ...computeMetrics(balance, [], {}, {}, account.leverage || DEFAULT_LEVERAGE), updatedAt: Date.now() },
      balanceUpdatedAt: Date.now()
    });
    return { balance };
  });
}
async function evaluate(uid, aid) {
  const dbRef = db();
  const accRef = accountsCol(uid).doc(aid);
  return withTradeXp(uid, dbRef.runTransaction(async (tx) => {
    const state = await txGetState(tx, uid, aid);
    const { quotes, prices } = await quotesForState(state);
    const before = state.account.balance;
    const statusBefore = state.account.status;
    const failedBefore = state.account.failedReason ?? null;
    const { closed, diag, xpCloses } = applyEvaluationTx(tx, uid, aid, state, quotes, prices);
    const force = closed.length > 0 || state.account.status !== statusBefore || (state.account.failedReason ?? null) !== failedBefore;
    const metrics = persistAccountTx(tx, uid, aid, state, quotes, prices, force);
    return { metrics, realized: Math.round((state.account.balance - before) * 100) / 100, closed, diag, xpCloses };
  }));
}
async function txGetState(tx, uid, aid) {
  const accRef = accountsCol(uid).doc(aid);
  const [accSnap, posSnap, ordSnap] = await Promise.all([
    tx.get(accRef),
    tx.get(posCol(uid, aid)),
    tx.get(ordCol(uid, aid))
  ]);
  if (!accSnap.exists) throw new HttpError(404, "NO_ACCOUNT", "Account not found");
  const settings = await getPlatformSettings();
  return {
    id: aid,
    account: accSnap.data(),
    positions: posSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    orders: ordSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    commissionRate: settings.commissionPerLotUsd || 0
  };
}
async function placeOrder(uid, req) {
  const spec = getInstrument(req.symbol || "");
  if (!spec) throw new HttpError(400, "BAD_SYMBOL", `Unknown instrument: ${req.symbol}`);
  if (req.side !== "buy" && req.side !== "sell") throw new HttpError(400, "BAD_SIDE", "side must be buy or sell");
  const mh = marketHours(spec.symbol);
  if (!mh.open) {
    throw new HttpError(422, "MARKET_CLOSED", "MARKET_CLOSED: Trading is unavailable for this instrument at the moment.");
  }
  const kind = req.kind === "limit" || req.kind === "stop" ? req.kind : "market";
  const dbRef = db();
  const accRef = accountsCol(uid).doc(req.accountId);
  const t0 = Date.now();
  const [settings, restrictedSnap] = await Promise.all([
    getPlatformSettings(),
    rtdb().ref(`restricted/${uid}`).once("value")
  ]);
  const checksMs = Date.now() - t0;
  if (settings.maintenanceMode) {
    throw new HttpError(503, "MAINTENANCE", "Trading is temporarily disabled for platform maintenance");
  }
  if (restrictedSnap.val()) {
    throw new HttpError(403, "ACCOUNT_RESTRICTED", "Trading is restricted for this account by an administrator");
  }
  if (settings.symbolsMode === "custom" && !settings.customSymbols.includes(spec.symbol)) {
    throw new HttpError(403, "SYMBOL_DISABLED", `${spec.symbol} is not enabled on the platform right now`);
  }
  if (settings.maxLotPerOrder != null && Number(req.lots) > settings.maxLotPerOrder) {
    throw new HttpError(403, "LOT_LIMIT", `Max lot per order is ${settings.maxLotPerOrder}`);
  }
  const quoteT0 = Date.now();
  const quotePrefetch = getQuotes(withConversionSymbols([spec.symbol])).catch(() => null);
  return withTradeXp(uid, dbRef.runTransaction(async (tx) => {
    const txT0 = Date.now();
    const state = await txGetState(tx, uid, req.accountId);
    await quotePrefetch;
    const quotesT0 = Date.now();
    const { quotes, prices } = await quotesForState(state, [spec.symbol]);
    const quotesMs = Date.now() - quotesT0;
    if (!quotes[spec.symbol]) {
      void writeAdminAlert({
        type: "engine_error",
        severity: "warning",
        text: `No executable price for ${spec.symbol}`,
        uid,
        details: { aid: req.accountId, symbol: spec.symbol }
      }, `no_quote:${spec.symbol}`, 30 * 6e4);
    }
    const placeXp = applyEvaluationTx(tx, uid, req.accountId, state, quotes, prices).xpCloses;
    if (req.requestId) {
      const dup = state.orders.find((o) => o.requestId === req.requestId) ?? state.positions.find((p) => p.requestId === req.requestId);
      if (dup) throw new HttpError(409, "DUPLICATE_REQUEST", "This exact order was already submitted moments ago \u2014 check your open positions and orders");
      const reqKey = String(req.requestId).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 120);
      if (reqKey && reqKey === String(req.requestId)) {
        const reqRef = firestore().collection("requestIds").doc(`${uid}_${req.accountId}_${reqKey}`);
        const reqSnap = await tx.get(reqRef);
        if (reqSnap.exists && Date.now() - (reqSnap.get("at") || 0) < 7 * 864e5) {
          throw new HttpError(409, "DUPLICATE_REQUEST", "This exact order was already submitted \u2014 check your open positions and orders");
        }
        tx.set(reqRef, { at: Date.now(), symbol: req.symbol, kind, lots: req.lots });
      }
    }
    const leverage = state.account.leverage || DEFAULT_LEVERAGE;
    const metrics = computeMetrics(state.account.balance, state.positions, quotes, prices, leverage);
    const block = tradeBlockReason(state.account.rules, state.account.status, state.account.failedReason);
    if (block) throw new HttpError(403, "ACCOUNT_NOT_ACTIVE", block);
    if (state.account.rules && state.account.adminSuspended) {
      throw new HttpError(403, "ACCOUNT_SUSPENDED", "Account suspended by an administrator \u2014 trading is disabled");
    }
    const lots = Number(req.lots);
    const quote = requireQuote(quotes, spec.symbol);
    const rules = state.account.rules ?? null;
    const rulesCheck = validateAgainstRules({
      rules,
      lots,
      openPositions: state.positions.length,
      openOrders: state.orders.length,
      openLots: state.positions.reduce((s, p) => s + p.lots, 0) + state.orders.reduce((s, o) => s + o.lots, 0)
    });
    if (!rulesCheck.ok) {
      void writeAdminAlert({
        type: "order_rejected",
        severity: "warning",
        text: `Order rejected by prop rules: ${rulesCheck.error}`,
        uid,
        details: { aid: req.accountId, symbol: spec.symbol, lots }
      }, `order_reject:${uid}`);
      throw new HttpError(403, "RULE_REJECTED", rulesCheck.error || "Prop rule breached");
    }
    const slR = req.sl != null ? roundToTick(spec, Number(req.sl)) : null;
    const tpR = req.tp != null ? roundToTick(spec, Number(req.tp)) : null;
    const priceR = req.price != null ? roundToTick(spec, Number(req.price)) : null;
    const v = validateNewOrder({
      spec,
      side: req.side,
      kind,
      lots,
      price: priceR,
      sl: slR,
      tp: tpR,
      quote,
      balance: state.account.balance,
      floatingPnl: metrics.floatingPnl,
      usedMargin: metrics.usedMargin,
      prices,
      leverage
    });
    if (!v.ok) throw new HttpError(400, "ORDER_REJECTED", v.error || "Order rejected");
    if (kind === "market") {
      if (state.positions.length >= MAX_OPEN_POSITIONS) {
        throw new HttpError(409, "TOO_MANY_POSITIONS", `Maximum ${MAX_OPEN_POSITIONS} open positions`);
      }
      const posRef = posCol(uid, req.accountId).doc();
      const pos = {
        symbol: spec.symbol,
        side: req.side,
        lots,
        entry: v.entry,
        sl: slR,
        tp: tpR,
        openedAt: Date.now(),
        comment: String(req.comment || "").slice(0, 120) || null,
        swapAccrued: 0,
        swapNights: 0,
        requestId: req.requestId ?? null
      };
      tx.set(posRef, pos);
      state.positions = [...state.positions, { id: posRef.id, ...pos }];
      const metricsOut2 = persistAccountTx(tx, uid, req.accountId, state, quotes, prices);
      writeEventTx(tx, uid, req.accountId, "position_opened", {
        positionId: posRef.id,
        symbol: spec.symbol,
        side: req.side,
        lots,
        entry: v.entry,
        sl: pos.sl,
        tp: pos.tp,
        requestId: req.requestId ?? null
      });
      return { position: { id: posRef.id, ...pos }, order: null, entry: v.entry, quote, closed: [], metrics: metricsOut2, xpCloses: placeXp, timing: { checksMs, quotesMs, txMs: Date.now() - txT0, totalMs: Date.now() - t0 } };
    }
    if (state.orders.length >= MAX_PENDING_ORDERS) {
      throw new HttpError(409, "TOO_MANY_ORDERS", `Maximum ${MAX_PENDING_ORDERS} pending orders`);
    }
    const ordRef = ordCol(uid, req.accountId).doc();
    const order = {
      symbol: spec.symbol,
      side: req.side,
      kind,
      lots,
      price: priceR,
      sl: slR,
      tp: tpR,
      tsPct: Math.min(10, Math.max(0, Number(req.tsPct) || 0)),
      // P54 §2 — optional expiry: "Day" dies at the end of the current UTC
      // day; GTC omits it. Server-enforced at evaluation time.
      expiryAt: Number.isFinite(Number(req.expiryAt)) && Number(req.expiryAt) > Date.now() ? Math.min(Number(req.expiryAt), Date.now() + 31 * 864e5) : null,
      createdAt: Date.now(),
      requestId: req.requestId ?? null
    };
    tx.set(ordRef, order);
    const metricsOut = persistAccountTx(tx, uid, req.accountId, state, quotes, prices);
    writeEventTx(tx, uid, req.accountId, "order_placed", {
      orderId: ordRef.id,
      symbol: spec.symbol,
      side: req.side,
      kind,
      lots,
      price: order.price,
      sl: order.sl,
      tp: order.tp,
      expiryAt: order.expiryAt,
      requestId: req.requestId ?? null
    });
    return { position: null, order: { id: ordRef.id, ...order }, entry: v.entry, quote, closed: [], metrics: metricsOut, xpCloses: placeXp, timing: { checksMs, quotesMs, txMs: Date.now() - txT0, totalMs: Date.now() - t0 } };
  }));
}
async function withTradeXp(uid, p) {
  const result = await p;
  const xpAwarded = await awardTradeProfitXp(uid, result?.xpCloses ?? []).catch(() => null);
  if (result?.xpCloses?.some((c) => c.accountType === "CHALLENGE" && c.pnl > 0)) {
    void Promise.resolve().then(() => (init_prestige2(), prestige_exports)).then((m) => m.syncPrestigeUnlocks(uid)).catch(() => null);
  }
  return { ...result, xpAwarded };
}
async function closePosition(uid, accountId, positionId, lots) {
  const spec = getInstrument((await posCol(uid, accountId).doc(positionId).get()).data()?.symbol || "");
  if (!spec) throw new HttpError(404, "NO_POSITION", "Position not found");
  return withTradeXp(uid, db().runTransaction(async (tx) => {
    const state = await txGetState(tx, uid, accountId);
    const { quotes, prices } = await quotesForState(state);
    applyEvaluationTx(tx, uid, accountId, state, quotes, prices);
    const pos = state.positions.find((p) => p.id === positionId);
    if (!pos) throw new HttpError(404, "NO_POSITION", "Position not found (maybe SL/TP already closed it)");
    const quote = requireQuoteForClose(quotes, pos.symbol);
    const exit = exitPriceFor(pos.side, quote);
    const closeLots = lots == null ? pos.lots : Math.round(Number(lots) * 100) / 100;
    if (!Number.isFinite(closeLots) || closeLots < MIN_LOTS) throw new HttpError(400, "BAD_LOTS", `Minimum close size ${MIN_LOTS}`);
    if (closeLots > pos.lots) throw new HttpError(400, "BAD_LOTS", `Position holds ${pos.lots} lots`);
    const lotsBefore = pos.lots;
    const swapTotal = settleSwap(state, pos, Date.now());
    const swapShare = closeLots === lotsBefore ? swapTotal : Math.round(swapTotal * (closeLots / lotsBefore) * 100) / 100;
    const pnl = positionPnlUsd(spec, pos.side, closeLots, pos.entry, exit, prices);
    state.account.balance = Math.round((state.account.balance + pnl) * 100) / 100;
    const outcome = {
      symbol: pos.symbol,
      side: pos.side,
      lots: closeLots,
      entry: pos.entry,
      exit,
      pnl,
      swap: swapShare,
      reason: "manual",
      openedAt: pos.openedAt,
      closedAt: Date.now(),
      positionId: pos.id
    };
    const closeTid = recordClose(state, tx, uid, accountId, outcome);
    const xpCloses = state.account.type === "CHALLENGE" && outcome.pnl >= 1 ? [{ tradeId: closeTid, positionId: outcome.positionId, pnl: outcome.pnl, accountType: state.account.type }] : [];
    if (closeLots === pos.lots) {
      tx.delete(posCol(uid, accountId).doc(pos.id));
      state.positions = state.positions.filter((p) => p.id !== pos.id);
    } else {
      const remaining = Math.round((pos.lots - closeLots) * 100) / 100;
      tx.update(posCol(uid, accountId).doc(pos.id), {
        lots: remaining,
        swapAccrued: Math.round((swapTotal - swapShare) * 100) / 100,
        swapNights: pos.swapNights ?? 0
      });
      pos.lots = remaining;
    }
    const metrics = persistAccountTx(tx, uid, accountId, state, quotes, prices);
    return { closed: outcome, metrics, exit, quote, xpCloses };
  }));
}
async function modifyPosition(uid, accountId, positionId, sl, tp, tsPct) {
  return db().runTransaction(async (tx) => {
    const state = await txGetState(tx, uid, accountId);
    const { quotes, prices } = await quotesForState(state);
    applyEvaluationTx(tx, uid, accountId, state, quotes, prices);
    if (state.account.rules && state.account.status === "failed") {
      throw new HttpError(403, "ACCOUNT_NOT_ACTIVE", "Challenge failed \u2014 this account is read-only, SL/TP changes are disabled");
    }
    const pos = state.positions.find((p) => p.id === positionId);
    if (!pos) throw new HttpError(404, "NO_POSITION", "Position not found (maybe SL/TP already closed it)");
    const spec = getInstrument(pos.symbol);
    if (!spec) throw new HttpError(400, "BAD_SYMBOL", `Unknown instrument: ${pos.symbol}`);
    const quote = requireQuoteForClose(quotes, pos.symbol);
    const num2 = (x) => x == null || x === "" ? null : Number(x);
    const rawSl = sl !== void 0 ? num2(sl) : null;
    const rawTp = tp !== void 0 ? num2(tp) : null;
    const slNum = sl !== void 0 ? rawSl == null ? null : roundToTick(spec, rawSl) : pos.sl;
    const tpNum = tp !== void 0 ? rawTp == null ? null : roundToTick(spec, rawTp) : pos.tp;
    const v = validatePositionModify({ pos, quote, sl: slNum, tp: tpNum });
    if (!v.ok) throw new HttpError(400, "BAD_SLTP", v.error || "Invalid SL/TP");
    const tsNum = tsPct === void 0 ? pos.tsPct ?? 0 : Number(tsPct) || 0;
    if (!Number.isFinite(tsNum) || tsNum < 0 || tsNum > 10) {
      throw new HttpError(400, "BAD_SLTP", "Trailing stop distance must be 0\u201310%");
    }
    tx.update(posCol(uid, accountId).doc(positionId), { sl: slNum, tp: tpNum, tsPct: tsNum, slModifiedAt: Date.now() });
    const metrics = persistAccountTx(tx, uid, accountId, state, quotes, prices);
    return { ok: true, sl: slNum, tp: tpNum, tsPct: tsNum, metrics };
  });
}
async function modifyOrder(uid, accountId, orderId, patch) {
  return db().runTransaction(async (tx) => {
    const state = await txGetState(tx, uid, accountId);
    const { quotes, prices } = await quotesForState(state);
    applyEvaluationTx(tx, uid, accountId, state, quotes, prices);
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) throw new HttpError(404, "NO_ORDER", "Order not found (maybe it already filled)");
    const spec = getInstrument(order.symbol);
    if (!spec) throw new HttpError(400, "BAD_SYMBOL", `Unknown instrument: ${order.symbol}`);
    if (state.account.rules && state.account.status === "failed") {
      throw new HttpError(403, "ACCOUNT_NOT_ACTIVE", "Challenge failed \u2014 this account is read-only, order changes are disabled");
    }
    const quote = requireQuoteForClose(quotes, order.symbol);
    const num2 = (x, fallback) => x == null || x === "" ? fallback : Number(x);
    const newPrice = patch.price != null ? roundToTick(spec, Number(patch.price)) : order.price;
    const newLots = patch.lots != null ? Math.round(Number(patch.lots) * 100) / 100 : order.lots;
    const rawSl = num2(patch.sl, order.sl);
    const rawTp = num2(patch.tp, order.tp);
    const newSl = patch.sl !== void 0 && rawSl != null ? roundToTick(spec, rawSl) : rawSl;
    const newTp = patch.tp !== void 0 && rawTp != null ? roundToTick(spec, rawTp) : rawTp;
    if (!Number.isFinite(newLots) || newLots < MIN_LOTS || newLots > MAX_LOTS) {
      throw new HttpError(400, "BAD_LOTS", `Volume must be ${MIN_LOTS}\u2013${MAX_LOTS} lots`);
    }
    const rules = state.account.rules ?? null;
    const othersLots = state.orders.filter((o) => o.id !== orderId).reduce((s, o) => s + o.lots, 0) + state.positions.reduce((s, p) => s + p.lots, 0);
    const rulesCheck = validateAgainstRules({ rules, lots: newLots, openPositions: state.positions.length, openOrders: state.orders.length - 1, openLots: othersLots });
    if (!rulesCheck.ok) throw new HttpError(403, "RULE_REJECTED", rulesCheck.error || "Prop rule breached");
    const v = validateOrderModify({ order, quote, price: newPrice, sl: newSl, tp: newTp });
    if (!v.ok) throw new HttpError(400, "BAD_ORDER", v.error || "Invalid order modification");
    const newTs = patch.tsPct != null ? Math.min(10, Math.max(0, Number(patch.tsPct) || 0)) : order.tsPct ?? 0;
    let newExpiry = order.expiryAt ?? null;
    if (patch.expiryAt !== void 0) {
      if (patch.expiryAt == null) newExpiry = null;
      else {
        const n = Number(patch.expiryAt);
        if (!Number.isFinite(n) || n <= Date.now()) throw new HttpError(400, "BAD_EXPIRY", "Order expiry must be a future time (or empty for GTC)");
        newExpiry = Math.min(n, Date.now() + 31 * 864e5);
      }
    }
    const updated = { price: newPrice, lots: newLots, sl: newSl, tp: newTp, tsPct: newTs, expiryAt: newExpiry, modifiedAt: Date.now() };
    tx.update(ordCol(uid, accountId).doc(orderId), updated);
    const metrics = persistAccountTx(tx, uid, accountId, state, quotes, prices);
    return { ok: true, order: { ...order, ...updated, modifiedAt: void 0 }, metrics };
  });
}
async function closeAll(uid, accountId) {
  const evalXp = [];
  return withTradeXp(uid, db().runTransaction(async (tx) => {
    const state = await txGetState(tx, uid, accountId);
    const { quotes, prices } = await quotesForState(state);
    const ev = applyEvaluationTx(tx, uid, accountId, state, quotes, prices);
    evalXp.push(...ev.xpCloses);
    const closed = [];
    const now = Date.now();
    for (const pos of [...state.positions]) {
      const spec = getInstrument(pos.symbol);
      const quote = requireQuoteForClose(quotes, pos.symbol);
      const exit = exitPriceFor(pos.side, quote);
      const swap = settleSwap(state, pos, now);
      const pnl = positionPnlUsd(spec, pos.side, pos.lots, pos.entry, exit, prices);
      state.account.balance = Math.round((state.account.balance + pnl) * 100) / 100;
      const outcome = {
        symbol: pos.symbol,
        side: pos.side,
        lots: pos.lots,
        entry: pos.entry,
        exit,
        pnl,
        swap,
        reason: "manual",
        openedAt: pos.openedAt,
        closedAt: now,
        positionId: pos.id
      };
      closed.push(outcome);
      const closeTid = recordClose(state, tx, uid, accountId, outcome);
      if (state.account.type === "CHALLENGE" && outcome.pnl >= 1) {
        evalXp.push({ tradeId: closeTid, positionId: outcome.positionId, pnl: outcome.pnl, accountType: state.account.type });
      }
      tx.delete(posCol(uid, accountId).doc(pos.id));
    }
    state.positions = [];
    const metrics = persistAccountTx(tx, uid, accountId, state, quotes, prices);
    return { closed, metrics, xpCloses: evalXp };
  }));
}
async function cancelOrder(uid, accountId, orderId) {
  return db().runTransaction(async (tx) => {
    const state = await txGetState(tx, uid, accountId);
    const { quotes, prices } = await quotesForState(state);
    applyEvaluationTx(tx, uid, accountId, state, quotes, prices);
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) throw new HttpError(404, "NO_ORDER", "Order not found (it may have already filled, expired or been cancelled)");
    tx.delete(ordCol(uid, accountId).doc(orderId));
    writeEventTx(tx, uid, accountId, "order_cancelled", {
      orderId,
      symbol: order.symbol,
      kind: order.kind,
      side: order.side,
      lots: order.lots
    });
    persistAccountTx(tx, uid, accountId, state, quotes, prices);
    return { ok: true };
  });
}
var admin2, MAX_ACCOUNTS, MAX_OPEN_POSITIONS, MAX_PENDING_ORDERS, TRADE_HISTORY_KEEP, ALLOWED_LEVERAGES, db, accountsCol, posCol, ordCol, tradeCol, eventCol, EXEC_STALE_MS, payoutCol, payoutMirror, PAYOUT_ERROR_TEXT;
var init_store = __esm({
  "api/_src/trading/store.ts"() {
    "use strict";
    init_firebase();
    init_notify();
    init_platform();
    init_terminal();
    init_market_hours();
    init_account_name();
    init_trading_engine();
    init_prices();
    init_trade_xp2();
    init_prop_target();
    init_prop_payout_core();
    init_mail();
    init_prop_payout_core();
    admin2 = adminNamespace2.default ?? adminNamespace2;
    MAX_ACCOUNTS = 100;
    MAX_OPEN_POSITIONS = 30;
    MAX_PENDING_ORDERS = 30;
    TRADE_HISTORY_KEEP = 500;
    ALLOWED_LEVERAGES = [10, 20, 30, 50, 100, 200, 500];
    db = () => firestore();
    accountsCol = (uid) => db().collection("users").doc(uid).collection("accounts");
    posCol = (uid, aid) => accountsCol(uid).doc(aid).collection("positions");
    ordCol = (uid, aid) => accountsCol(uid).doc(aid).collection("orders");
    tradeCol = (uid, aid) => accountsCol(uid).doc(aid).collection("trades");
    eventCol = (uid, aid) => accountsCol(uid).doc(aid).collection("events");
    EXEC_STALE_MS = 12e4;
    payoutCol = (uid, aid) => accountsCol(uid).doc(aid).collection("payouts");
    payoutMirror = (pid) => rtdb().ref(`propPayoutIndex/${pid}`);
    PAYOUT_ERROR_TEXT = {
      CHALLENGE_NOT_COMPLETED: "Payout unlocks after the challenge evaluation completes (funded).",
      NOT_FUNDED: "The account is not funded \u2014 complete the challenge first.",
      FAILED_ACCOUNT: "Failed accounts cannot request payouts.",
      BURNED_ACCOUNT: "This account was burned after a payout \u2014 no further payouts.",
      SUSPENDED: "The account is suspended by an administrator.",
      DEMO_ACCOUNTS_NO_PAYOUT: "Demo accounts carry no payout.",
      LEGACY_SETTLED: "This account already received its one-time payout.",
      COOLDOWN: "The next payout unlocks after the cooldown between payouts.",
      EXCEEDS_AVAILABLE: "The requested amount exceeds the available payout.",
      BELOW_MIN_PAYOUT: "The requested amount is below the minimum payout.",
      BAD_AMOUNT: "Enter a valid payout amount.",
      NOT_ELIGIBLE: "The account is not eligible for a payout yet."
    };
  }
});

// api/_src/wallet/withdraw.ts
init_firebase();
var MIN_WITHDRAW = 10;
var METHODS = {
  crypto: "Crypto (USDT TRC20)",
  crypto_bep20: "Crypto (USDT BEP20)",
  card: "Card (Visa/Mastercard)"
};
var withdraw_default = handle(async (req, res) => {
  assertPost(req);
  const user = await requireUser(req);
  const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
  const amount = Math.floor(Number(body.amount) || 0);
  const method = String(body.method || "crypto");
  const details = String(body.details || "").trim().slice(0, 200);
  if (!METHODS[method]) {
    throw new HttpError(400, "INVALID_METHOD", "Choose a payout method: USDT TRC20, USDT BEP20 or Card");
  }
  if (amount < MIN_WITHDRAW) {
    throw new HttpError(400, "AMOUNT_TOO_SMALL", `Minimum withdrawal is $${MIN_WITHDRAW} (USD)`);
  }
  if (!details) {
    throw new HttpError(400, "MISSING_DETAILS", "Provide payout details (wallet address or card number)");
  }
  const coinsRef = rtdb().ref(`economy/${user.uid}/coins`);
  await decrementAmount(coinsRef, amount, new HttpError(400, "INSUFFICIENT_BALANCE", "Not enough USD on the balance"));
  const requestRef = rtdb().ref(`withdrawals/${user.uid}`).push();
  const request = {
    id: requestRef.key,
    uid: user.uid,
    amount,
    method,
    methodLabel: METHODS[method],
    details,
    status: "pending",
    at: Date.now()
  };
  await requestRef.set(request);
  await logLedger({ type: "withdraw_request", uid: user.uid, amount, method });
  res.status(200).json({ ok: true, request });
});
function safeParse(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

// api/_src/wallet/deposit.ts
init_firebase();

// api/_src/wallet/p2p.ts
init_firebase();
init_platform();
import { createHash } from "node:crypto";

// api/_src/wallet/orders.ts
init_firebase();
init_store();
init_notify();
init_xp_server();
init_xp();

// api/_src/lib/partner-ledger.ts
init_firebase();

// api/_src/lib/partner-core.ts
import crypto from "crypto";
var COMMISSION_PCT = 7;
var PARTNER_PENDING_MS = 72 * 60 * 60 * 1e3;
var ATTRIBUTION_WINDOW_MS = 30 * 24 * 60 * 60 * 1e3;
var ELIGIBLE_KINDS = /* @__PURE__ */ new Set(["1step", "2step", "instant", "custom"]);
function computeCommission(priceUsd) {
  const p = Number(priceUsd);
  if (!Number.isFinite(p) || p <= 0) return { pct: COMMISSION_PCT, amountUsd: 0 };
  return { pct: COMMISSION_PCT, amountUsd: Math.round(p * COMMISSION_PCT) / 100 };
}
function isEligiblePurchase(kind, priceUsd) {
  const p = Number(priceUsd);
  if (!Number.isFinite(p) || p <= 0) return false;
  if (kind == null || kind === "") return true;
  return ELIGIBLE_KINDS.has(String(kind).toLowerCase());
}
function shouldCreateCommission(args) {
  const { referrerUid, referrerStatus, customerUid, priceUsd, kind, promoPartnerUid, promoPartnerStatus } = args;
  if (!referrerUid || typeof referrerUid !== "string") {
    if (promoPartnerUid && typeof promoPartnerUid === "string" && promoPartnerUid !== customerUid && promoPartnerStatus === "approved") {
      if (!isEligiblePurchase(kind, priceUsd)) return { create: false, reason: "ineligible-purchase" };
      const promo = computeCommission(priceUsd);
      if (!(promo.amountUsd > 0)) return { create: false, reason: "zero-commission" };
      return { create: true, pct: COMMISSION_PCT, amountUsd: promo.amountUsd, partnerUid: promoPartnerUid, attribution: "promo-code" };
    }
    return { create: false, reason: "no-referrer" };
  }
  if (referrerUid === customerUid) return { create: false, reason: "self-referral" };
  if (referrerStatus !== "approved") return { create: false, reason: referrerStatus ? `partner-${referrerStatus}` : "no-partner" };
  if (!isEligiblePurchase(kind, priceUsd)) return { create: false, reason: "ineligible-purchase" };
  const { amountUsd } = computeCommission(priceUsd);
  if (!(amountUsd > 0)) return { create: false, reason: "zero-commission" };
  return { create: true, pct: COMMISSION_PCT, amountUsd, partnerUid: referrerUid, attribution: "referral" };
}
function commissionKey(source, artifactId) {
  return `${source}:${String(artifactId).slice(0, 120)}`;
}
function commissionRowId(source, artifactId) {
  const raw = commissionKey(source, artifactId);
  return crypto.createHash("sha256").update(raw).digest("hex").slice(0, 32);
}

// api/_src/lib/partner-ledger.ts
async function creditPartnerCommission(args, dbOverride) {
  const db2 = dbOverride ?? rtdb();
  const refNode = (await db2.ref(`referrals/${args.customerUid}`).get()).val();
  const referrerUid = refNode?.referredBy ? String(refNode.referredBy) : null;
  const partner = referrerUid ? (await db2.ref(`partners/${referrerUid}`).get()).val() : null;
  const promoPartnerUid = !referrerUid && args.promoPartnerUid && args.promoPartnerUid !== args.customerUid ? String(args.promoPartnerUid) : null;
  const promoPartner = promoPartnerUid ? (await db2.ref(`partners/${promoPartnerUid}`).get()).val() : null;
  const decision = shouldCreateCommission({
    referrerUid,
    referrerStatus: partner?.status ?? null,
    customerUid: args.customerUid,
    priceUsd: args.priceUsd,
    kind: args.kind,
    promoPartnerUid,
    promoPartnerStatus: promoPartner?.status ?? null
  });
  if (!decision.create) return { created: false, reason: decision.reason };
  const commissionPartnerUid = decision.partnerUid;
  const rowId = commissionRowId(args.source, args.artifactId);
  const rowRef = db2.ref(`partnerCommissions/${rowId}`);
  const now = Date.now();
  const { pct, amountUsd } = decision;
  const token = `${now}-${Math.floor(Math.random() * 1e9)}`;
  const createTx = await rowRef.transaction((cur) => {
    if (cur) return cur;
    return {
      key: `${args.source}:${args.artifactId}`,
      partnerUid: commissionPartnerUid,
      customerUid: args.customerUid,
      source: args.source,
      artifactId: String(args.artifactId),
      paymentId: args.paymentId ?? null,
      reference: args.reference ?? null,
      providerPaymentId: args.providerPaymentId ?? null,
      orderRowId: args.orderRowId ?? null,
      kind: args.kind ?? null,
      attribution: decision.attribution,
      // P222 — "referral" | "promo-code"
      priceUsd: Math.round(Number(args.priceUsd) * 100) / 100,
      pct,
      amountUsd,
      currency: "USD",
      status: "pending",
      createdAt: now,
      settledAt: now,
      token
    };
  });
  const after = createTx?.snapshot?.val?.() || null;
  if (!createTx.committed || after?.token !== token) {
    return { created: false, reason: "duplicate-commission" };
  }
  const balTx = await db2.ref(`partners/${commissionPartnerUid}/balances`).transaction((cur) => {
    const b = { pending: 0, available: 0, paid: 0, reversed: 0, ...cur || {} };
    const next = Math.round((b.pending + amountUsd) * 100) / 100;
    if (!(next >= amountUsd - 1e-9)) return cur ?? b;
    return { ...b, pending: next };
  });
  await db2.ref(`partners/${commissionPartnerUid}/counters/purchases`).transaction((cur) => (Number(cur) || 0) + 1);
  await logLedger({
    type: "partner_commission",
    partnerUid: commissionPartnerUid,
    customerUid: args.customerUid,
    source: args.source,
    artifactId: String(args.artifactId),
    priceUsd: Math.round(Number(args.priceUsd) * 100) / 100,
    pct,
    amountUsd,
    rowId,
    status: balTx.committed ? "pending" : "balance-missing"
  });
  return { created: true };
}

// shared/partner-codes.ts
var PROMO_CODE_RE = /^[A-Z0-9]{4,10}$/;
var RESERVED_EXACT = /* @__PURE__ */ new Set([
  "ADMIN",
  "ADMINISTRATOR",
  "ADMINPANEL",
  "INSPIRETRADE",
  "INSPIRETRADE1",
  "SUPPORT",
  "HELPDESK",
  "OFFICIAL",
  "STAFF",
  "OWNER",
  "SYSTEM",
  "API",
  "ROOT",
  "MODERATOR",
  "MODERATORS",
  "TEAM",
  "SECURITY",
  "HELP",
  "MOD",
  "WALLET",
  "DEPOSIT",
  "WITHDRAW",
  "PREMIUM",
  "LOGIN",
  "SIGNIN",
  "SIGNUP",
  "REGISTER",
  "REGISTRATION",
  "ACCOUNT",
  "TERMINAL",
  "DASHBOARD",
  "PARTNERS",
  "PARTNERPROGRAM",
  "REWARDS",
  "MARKET",
  "NEWS",
  "REFERRAL"
]);
var RESERVED_SUBSTRING = ["INSPIRETRADE", "ADMIN", "ADMINISTRAT", "MODERATOR", "OFFICIAL"];
var OFFENSIVE_SUBSTRING = [
  "FUCK",
  "SHIT",
  "CUNT",
  "NIGGER",
  "NIGGA",
  "ASSHOLE",
  "BITCH",
  "DICK",
  "PUSSY",
  "PORN",
  "NAZI",
  "RAPE",
  "WHORE",
  "SLUT"
];
function normalizePromoCode(v) {
  return String(v ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}
function validatePromoCode(raw) {
  const code = normalizePromoCode(raw);
  if (!PROMO_CODE_RE.test(code)) return { ok: false, error: "BAD_FORMAT" };
  if (RESERVED_EXACT.has(code)) return { ok: false, error: "RESERVED" };
  if (RESERVED_SUBSTRING.some((w) => code.includes(w))) return { ok: false, error: "RESERVED" };
  if (OFFENSIVE_SUBSTRING.some((w) => code.includes(w))) return { ok: false, error: "OFFENSIVE" };
  return { ok: true, code };
}

// api/_src/lib/partner-promo.ts
var PROMO_DISCOUNT_PCT = 5;
function roundMoney2(x) {
  return Math.round((Number(x) + Number.EPSILON) * 100) / 100;
}
function applyPromoDiscount(priceUsd, pct = PROMO_DISCOUNT_PCT) {
  const originalUsd = roundMoney2(Number(priceUsd) || 0);
  const discountUsd = originalUsd > 0 ? roundMoney2(originalUsd * pct / 100) : 0;
  const finalUsd = roundMoney2(originalUsd - discountUsd);
  return { originalUsd, discountUsd, finalUsd };
}
async function resolvePromoDiscount(db2, rawCode) {
  const check = validatePromoCode(String(rawCode || ""));
  if (!check.ok) return { ok: false, error: check.error };
  const code = check.code;
  const owner = (await db2.ref(`refCodes/${code}`).get()).val();
  if (!owner || typeof owner !== "string") return { ok: false, error: "NOT_FOUND" };
  const partner = (await db2.ref(`partners/${owner}`).get()).val();
  if (!partner || partner.status !== "approved" || String(partner?.promoCode?.code || "") !== code) {
    return { ok: false, error: "NOT_PARTNER_PROMO" };
  }
  return { ok: true, code, partnerUid: owner, partnerName: String(partner?.name || "").slice(0, 60) || null };
}
async function resolveOrderPromo(db2, rawCode, priceUsd) {
  const code = String(rawCode || "").trim();
  if (!code) return null;
  const res = await resolvePromoDiscount(db2, code);
  if (!res.ok) return null;
  const { originalUsd, discountUsd, finalUsd } = applyPromoDiscount(priceUsd);
  return { code: res.code, partnerUid: res.partnerUid, partnerName: res.partnerName, originalUsd, discountUsd, finalUsd };
}
async function countPromoUse(db2, source, artifactId, partnerUid, paidUsd) {
  const key = `${source}:${artifactId}`;
  const markerRef = db2.ref(`partnerPromoUses/${key}`);
  const claim = await markerRef.transaction((cur) => {
    if (cur) return;
    return { partnerUid, paidUsd: roundMoney2(Number(paidUsd) || 0), at: Date.now() };
  });
  if (!claim.committed) return;
  await db2.ref(`partners/${partnerUid}/counters/promoPurchases`).transaction((c) => (Number(c) || 0) + 1);
  await db2.ref(`partners/${partnerUid}/counters/promoVolumeUsd`).transaction((c) => roundMoney2((Number(c) || 0) + (Number(paidUsd) || 0)));
}

// shared/wallet.ts
var PROP_SIZES = [5e3, 1e4, 25e3, 5e4, 1e5, 2e5];
var PROP_PRICE_TABLES = {
  "2step": { 5e3: 20, 1e4: 40, 25e3: 100, 5e4: 189, 1e5: 350, 2e5: 650 },
  "1step": { 5e3: 40, 1e4: 75, 25e3: 180, 5e4: 300, 1e5: 550, 2e5: 1e3 },
  instant: { 5e3: 109, 1e4: 199, 25e3: 439, 5e4: 859, 1e5: 1489, 2e5: 2899 }
};
var BURN_SURCHARGE_PCT = 25;
var MIN_DEPOSIT_USD = 10;
var MAX_DEPOSIT_USD = 1e5;
var CUSTOM_RULE_BASELINE = {
  profitTargetPct: 10,
  maxDrawdownPct: 6,
  dailyDrawdownPct: 3,
  profitSplitPct: 80
};
var RULE_SENSITIVITY = {
  maxDrawdownPct: 0.025,
  // ±2.5% price per ±1% Max DD (range 4–10 → ±10%)
  dailyDrawdownPct: 0.04,
  // ±4% price per ±1% Daily DD (range 2–6 → ±12%)
  profitTargetPct: 0.015,
  // ∓1.5% price per ±1% target (easier = pricier)
  profitSplitPct: 75e-4
  // ±0.75% price per ±1% split (range 70–95 → ±11%)
};
var RULE_FACTOR_CLAMP = {
  maxDrawdownPct: [0.85, 1.3],
  dailyDrawdownPct: [0.82, 1.3],
  profitTargetPct: [0.85, 1.2],
  profitSplitPct: [0.9, 1.15]
};
var TOTAL_FACTOR_CLAMP = [0.7, 1.6];
var round2 = (v) => Math.round(v * 100) / 100;
var clamp2 = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
function ruleFactor(value, baseline, sensitivity, clampRange, label, skip, inverted) {
  const v = Number(value);
  if (skip || !Number.isFinite(v) || v === baseline) return { factor: 1, modifier: null };
  const delta = v - baseline;
  const raw = 1 + (inverted ? -1 : 1) * delta * sensitivity;
  const factor = clamp2(raw, clampRange[0], clampRange[1]);
  const pct = Math.round((factor - 1) * 1e3) / 10;
  const sign = factor >= 1 ? "+" : "";
  return { factor, modifier: `${label} ${v}% (baseline ${baseline}%) ${sign}${pct}%` };
}
function computePropPriceUsd(spec) {
  const size = Math.round(Number(spec.size) || 0);
  const base = PROP_PRICE_TABLES[spec.kind]?.[size] ?? 0;
  const pinned = Number(spec.challengeTypePriceUsd);
  const effectiveBase = Number.isFinite(pinned) && pinned > 0 ? pinned : base;
  const isInstant = spec.kind === "instant";
  const parts = [
    ruleFactor(spec.maxDrawdownPct, CUSTOM_RULE_BASELINE.maxDrawdownPct, RULE_SENSITIVITY.maxDrawdownPct, RULE_FACTOR_CLAMP.maxDrawdownPct, "Max. Drawdown", false, false),
    ruleFactor(spec.dailyDrawdownPct, CUSTOM_RULE_BASELINE.dailyDrawdownPct, RULE_SENSITIVITY.dailyDrawdownPct, RULE_FACTOR_CLAMP.dailyDrawdownPct, "Daily Drawdown", false, false),
    ruleFactor(spec.profitTargetPct, CUSTOM_RULE_BASELINE.profitTargetPct, RULE_SENSITIVITY.profitTargetPct, RULE_FACTOR_CLAMP.profitTargetPct, "Profit Target", isInstant, true),
    ruleFactor(spec.profitSplitPct, CUSTOM_RULE_BASELINE.profitSplitPct, RULE_SENSITIVITY.profitSplitPct, RULE_FACTOR_CLAMP.profitSplitPct, "Profit Split", false, false)
  ];
  const rawFactor = parts.reduce((acc, p) => acc * p.factor, 1);
  const factor = clamp2(Math.round(rawFactor * 1e4) / 1e4, TOTAL_FACTOR_CLAMP[0], TOTAL_FACTOR_CLAMP[1]);
  const modifiers = parts.map((p) => p.modifier).filter((m) => m != null);
  if (factor !== 1) modifiers.unshift(`Custom rules \xD7${factor.toFixed(2)}`);
  const ruledBase = round2(effectiveBase * factor);
  const burnSurchargeUsd = spec.burnAfterPayout ? 0 : round2(ruledBase * (BURN_SURCHARGE_PCT / 100));
  const priceUsd = effectiveBase > 0 ? Math.max(5, round2(ruledBase + burnSurchargeUsd)) : 0;
  if (burnSurchargeUsd > 0) modifiers.push(`Keep after payout +${BURN_SURCHARGE_PCT}%`);
  return { baseUsd: effectiveBase, factor, modifiers, priceUsd, burnSurchargeUsd };
}
function validatePropSpec(spec) {
  const size = Math.round(Number(spec?.size));
  if (!PROP_SIZES.includes(size)) return { ok: false, error: "BAD_SIZE" };
  const kind = String(spec?.kind || "");
  if (!["2step", "1step", "instant"].includes(kind)) return { ok: false, error: "BAD_KIND" };
  if (typeof spec?.burnAfterPayout !== "boolean") return { ok: false, error: "BAD_BURN_CHOICE" };
  const clampRule = (v, lo, hi) => v == null ? null : Math.min(hi, Math.max(lo, Number(v)));
  const split = clampRule(spec?.profitSplitPct, 70, 95);
  const dd = clampRule(spec?.maxDrawdownPct, 4, 10);
  const dailyDd = clampRule(spec?.dailyDrawdownPct, 2, 6);
  const target = clampRule(spec?.profitTargetPct, 5, 20);
  const pinned = spec?.challengeTypePriceUsd == null ? null : Math.min(1e5, Math.max(0, Number(spec.challengeTypePriceUsd)));
  return {
    ok: true,
    value: {
      size,
      kind,
      profitTargetPct: target,
      maxDrawdownPct: dd,
      dailyDrawdownPct: dailyDd,
      profitSplitPct: split,
      challengeTypePriceUsd: pinned,
      burnAfterPayout: spec.burnAfterPayout
    }
  };
}
function storedRulesFromSpec(spec, clientRules) {
  const passthrough = clientRules && typeof clientRules === "object" ? clientRules : {};
  const instant = spec.kind === "instant";
  const num2 = (v) => v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v);
  const int = (v) => num2(v) == null ? null : Math.floor(Number(v));
  return {
    dailyLossLimitPct: spec.dailyDrawdownPct ?? null,
    maxDrawdownPct: spec.maxDrawdownPct ?? null,
    profitTargetPct: instant ? 100 : spec.profitTargetPct ?? null,
    minTradingDays: instant ? 0 : Math.max(0, int(passthrough.minTradingDays) ?? 0),
    maxLotsTotal: num2(passthrough.maxLotsTotal),
    maxLotsPerOrder: num2(passthrough.maxLotsPerOrder),
    maxOpenPositions: int(passthrough.maxOpenPositions),
    maxTradingDays: instant ? 365 : num2(passthrough.maxTradingDays)
  };
}
function amountsMatchUsd(a, b, toleranceUsd = 0.01) {
  return Math.abs(Number(a) - Number(b)) <= toleranceUsd;
}

// api/_src/wallet/pay402.ts
init_firebase();

// api/_src/wallet/pay402-core.ts
import crypto2 from "crypto";
var PAY402_API_BASE = "https://api.402pay.co/api/v1";
function readPay402Config(env = process.env) {
  const apiKey = String(env.PAY402_SECRET_KEY || env.PAY402_API_KEY || "");
  const apiUrl = String(env.PAY402_API_URL || PAY402_API_BASE).replace(/\/+$/, "");
  const webhookSecret = String(env.PAY402_WEBHOOK_SECRET || "");
  if (!apiKey || !webhookSecret) return null;
  return { apiKey, apiUrl, webhookSecret };
}
function verifyWebhookSignature(rawBody, signatureHeader, secret, webhookId, webhookTimestamp) {
  if (!rawBody || !signatureHeader || !secret || !webhookId || !webhookTimestamp) return false;
  const signedContent = `${webhookId}.${webhookTimestamp}.${rawBody}`;
  const expected = crypto2.createHmac("sha256", secret).update(signedContent, "utf8").digest("base64");
  const provided = String(signatureHeader);
  for (const candidate of provided.split(/[,\s]+/)) {
    const sig = candidate.trim().replace(/^v1,/, "");
    if (!sig) continue;
    const a = Buffer.from(sig, "utf8");
    const b = Buffer.from(expected, "utf8");
    if (a.length === b.length && crypto2.timingSafeEqual(a, b)) return true;
  }
  return false;
}
var PAID_TYPES = /* @__PURE__ */ new Set(["payment.succeeded"]);
var FAILED_TYPES = /* @__PURE__ */ new Set(["payment.canceled", "payment.cancelled", "payment.expired", "payment.failed"]);
function normalizeWebhookEvent(body) {
  const b = body && typeof body === "object" ? body : {};
  const data = b.data && typeof b.data === "object" ? b.data : {};
  const type = String(b.type || "").toLowerCase().trim();
  let status = "pending";
  if (PAID_TYPES.has(type)) status = "paid";
  else if (FAILED_TYPES.has(type)) status = "failed";
  const statusField = String(data.status || "").toLowerCase();
  if (statusField === "succeeded") status = "paid";
  else if (["canceled", "cancelled", "expired", "failed"].includes(statusField)) status = "failed";
  const overpaidRaw = data.method?.overpaid_amount ?? data.overpaid_amount;
  const overpaidNum = Number(overpaidRaw);
  return {
    status,
    reference: String(data.reference || ""),
    paymentId: String(data.id || ""),
    amountUsd: Number.isFinite(Number(data.amount)) ? Number(data.amount) : null,
    currency: String(data.currency || "").toUpperCase() || null,
    overpaidUsd: Number.isFinite(overpaidNum) && overpaidNum > 0 ? overpaidNum : null,
    feeFacts: parseFeeFacts(data),
    eventId: String(b.id || ""),
    raw: body
  };
}
function buildCheckoutRequest(cfg, args) {
  const amount = (Math.round(args.amountUsd * 100) / 100).toFixed(2);
  return {
    url: `${cfg.apiUrl}/payments`,
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
      "Content-Type": "application/json"
    },
    body: {
      amount,
      currency: "USD",
      // P84 §1 — the platform absorbs the processing fee: the customer pays
      // exactly the product price and checkout never adds a surcharge. The
      // documented default is the account checkout settings — we pin
      // "business" explicitly so a settings drift can never pass fees on.
      fee_payer: "business",
      reference: String(args.reference).slice(0, 64),
      description: String(args.description).slice(0, 300),
      success_url: args.successUrl,
      ...args.cancelUrl ? { cancel_url: args.cancelUrl } : {},
      metadata: args.metadata
    }
  };
}
var numOrNull = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
function parseFeeFacts(data) {
  const d = data && typeof data === "object" ? data : {};
  const rep = d.reporting && typeof d.reporting === "object" ? d.reporting : {};
  return {
    feePayer: typeof d.fee_payer === "string" && d.fee_payer ? d.fee_payer : null,
    customerFee: numOrNull(d.customer_fee ?? rep.customer_fee),
    fee: numOrNull(rep.fee),
    transactionFee: numOrNull(rep.transaction_fee),
    net: numOrNull(rep.net)
  };
}
function parseCheckoutResponse(data) {
  const d = data && typeof data === "object" ? data : {};
  const inner = d.data && typeof d.data === "object" ? d.data : d;
  const url = inner.url || inner.checkoutUrl || inner.paymentUrl || null;
  const paymentId = inner.id || inner.paymentId || null;
  return {
    checkoutUrl: typeof url === "string" && /^https:\/\//i.test(url) ? url : null,
    paymentId: paymentId == null ? null : String(paymentId)
  };
}
function makePaymentReference(prefix) {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${crypto2.randomBytes(3).toString("hex").toUpperCase()}`;
}
function feeArrangementProblem(f) {
  if (!f) return null;
  if (f.customerFee != null && f.customerFee > 0) return "customer-fee-charged";
  if (f.feePayer && f.feePayer !== "business") return `payer-echo-${f.feePayer}`;
  return null;
}
function pickCheckoutSettings(data) {
  const s = (data && typeof data === "object" && data.data && typeof data.data === "object" ? data.data : data) || {};
  return {
    card_available: s.card_available ?? null,
    accepted_rails: Array.isArray(s.accepted_rails) ? s.accepted_rails : null,
    fee_payer: s.fee_payer ?? null,
    fees_waived: s.fees_waived ?? null,
    quote_minutes: s.quote_minutes ?? null,
    direct_crypto_enabled: s.direct_crypto_enabled ?? null,
    p2p_enabled: s.p2p_enabled ?? null
  };
}
function cardPartnerVerdict(trace) {
  const host = String(trace.finalHost || "").toLowerCase();
  const dead = host.includes("meldcrypto.com") && trace.deadLinkText === true;
  return dead ? { ok: false, checkedAt: Date.now(), detail: `card partner ${trace.finalHost} answers "no longer supported" (fresh checkout traced live)` } : { ok: true, checkedAt: Date.now(), detail: trace.finalHost ? `card partner page reachable (${trace.finalHost})` : "card partner page reachable" };
}
var CARD_PROBE_TTL_MS = 10 * 60 * 1e3;
function nextRailsAction(rails, health, removedByUs) {
  const hasCard = Array.isArray(rails) && rails.includes("card");
  if (!health.ok && hasCard) return "remove-card";
  if (health.ok && removedByUs) return "restore-card";
  return "none";
}
var RAILS_CRYPTO_ONLY = ["crypto"];
var RAILS_CRYPTO_CARD = ["crypto", "card"];
function railsGuardDecision(rails, cachedRails, removedByUs, ownerOverride, verdictOk) {
  const cardLive = Array.isArray(rails) && rails.includes("card");
  const cardInCache = Array.isArray(cachedRails) && cachedRails.includes("card");
  const ownerReenabled = cardLive && !cardInCache;
  const staleRemoval = removedByUs === true && !cardLive;
  const override = ownerOverride === true || ownerReenabled || removedByUs && cardLive || staleRemoval && verdictOk === true;
  return {
    override,
    healPatchWithCard: override && !cardLive,
    ownerReenabled
  };
}

// api/_src/wallet/provider-error.ts
function providerErrorText(data) {
  const d = data && typeof data === "object" ? data : {};
  const candidates = [
    d.error?.message,
    d.error,
    d.message,
    d.detail,
    d.reason,
    d.data?.message,
    d.data?.error?.message,
    d.data?.error
  ];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim()) {
      const t = c.trim().slice(0, 160);
      if (/^(sk_|whsec_|rx_live_|Bearer\s)/i.test(t)) return null;
      return t;
    }
  }
  return null;
}
function friendlyProviderError(provider, status, detail) {
  if (status >= 500) {
    return `${provider} is temporarily unreachable (HTTP ${status}) \u2014 this is the provider's server, not your account. Please try again in a few minutes.`;
  }
  return `${provider} rejected the payment request: ${detail || `HTTP ${status}`}`;
}

// api/_src/wallet/pay402.ts
function pay402Configured() {
  return readPay402Config() != null;
}
async function createCheckout(args) {
  const cfg = readPay402Config();
  if (!cfg) throw new HttpError(503, "PAYMENT_UNAVAILABLE", "Card payments are not configured yet \u2014 use the manual request or the wallet balance");
  const req = buildCheckoutRequest(cfg, args);
  let res;
  try {
    res = await fetch(req.url, { method: "POST", headers: req.headers, body: JSON.stringify(req.body) });
  } catch {
    throw new HttpError(502, "PAYMENT_PROVIDER_ERROR", "Payment provider is unreachable, try again shortly");
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const detail = providerErrorText(data) || `HTTP ${res.status}`;
    try {
      await logLedger({ type: "payment_provider_rejected", provider: "402pay", status: res.status, detail, reference: String(args.reference) });
    } catch {
    }
    throw new HttpError(res.status === 401 || res.status === 403 ? 502 : res.status, "PAYMENT_PROVIDER_ERROR", friendlyProviderError("402pay", res.status, detail));
  }
  const parsed = parseCheckoutResponse(data);
  if (!parsed.checkoutUrl) {
    throw new HttpError(502, "PAYMENT_PROVIDER_ERROR", "Payment provider returned no checkout URL");
  }
  const feeFacts = parseFeeFacts(data?.data ?? data);
  if (feeFacts.feePayer && feeFacts.feePayer !== "business") {
    try {
      await logLedger({
        type: "fee_payer_echo_create",
        reference: String(args.reference),
        paymentId: parsed.paymentId,
        feePayerEcho: feeFacts.feePayer,
        customerFee: feeFacts.customerFee,
        provider: "402pay"
      });
    } catch {
    }
  }
  return { checkoutUrl: parsed.checkoutUrl, providerPaymentId: parsed.paymentId, feeFacts };
}
async function probeCardPartner() {
  const cfg = readPay402Config();
  if (!cfg) return { ok: true, checkedAt: 0, detail: "payments not configured \u2014 probe skipped" };
  const reference = `PROBE-${Date.now().toString(36).toUpperCase()}`;
  let paymentId = null;
  let checkoutUrl = null;
  try {
    const create = await fetch(`${cfg.apiUrl}/payments`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        amount: "10.00",
        currency: "USD",
        fee_payer: "business",
        reference,
        description: "InspireTrade card-route health probe (canceled immediately)",
        success_url: `${process.env.APP_URL || "https://inspiretrade.app"}/wallet?payment=probe`,
        metadata: { probe: reference }
      }),
      signal: AbortSignal.timeout(15e3)
    });
    const body = await create.json().catch(() => null);
    const inner = body?.data ?? body ?? {};
    paymentId = inner.id ?? null;
    checkoutUrl = inner.url ?? inner.checkoutUrl ?? null;
    if (!create.ok || !checkoutUrl) {
      return { ok: true, checkedAt: Date.now(), detail: `probe create failed (HTTP ${create.status}) \u2014 assuming healthy to avoid false negatives` };
    }
    const code = String(new URL(checkoutUrl).pathname).split("/").filter(Boolean).pop() || "";
    const chk = await fetch(`${cfg.apiUrl}/checkouts`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `probe-card-${reference}`
      },
      body: JSON.stringify({ payment_code: code, rail: "card", email: "probe@inspiretrade.site", country: "US" }),
      signal: AbortSignal.timeout(15e3)
    });
    const chkBody = await chk.json().catch(() => null);
    const chkInner = chkBody?.data ?? chkBody ?? {};
    const rawCardUrl = chkInner?.card?.payment_url ?? null;
    if (!chk.ok || !rawCardUrl) {
      return { ok: true, checkedAt: Date.now(), detail: `card checkout probe failed (HTTP ${chk.status}) \u2014 assuming healthy to avoid false negatives` };
    }
    const cardUrl = rawCardUrl.startsWith("http") ? rawCardUrl : new URL(rawCardUrl, cfg.apiUrl).toString();
    let current = cardUrl;
    let finalHost = null;
    let deadLinkText = false;
    for (let i = 0; i < 3; i++) {
      const res = await fetch(current, { redirect: "manual", headers: { "User-Agent": "Mozilla/5.0 (InspireTrade health probe)" }, signal: AbortSignal.timeout(15e3) });
      const loc = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && loc) {
        current = loc.startsWith("http") ? loc : new URL(current).origin + loc;
        continue;
      }
      finalHost = new URL(current).host;
      try {
        deadLinkText = /no longer supported/i.test(await res.text());
      } catch {
      }
      break;
    }
    return cardPartnerVerdict({ finalHost, deadLinkText });
  } catch (e) {
    return { ok: true, checkedAt: Date.now(), detail: `probe error: ${String(e?.message || e).slice(0, 80)} \u2014 assuming healthy` };
  } finally {
    if (paymentId) {
      try {
        await fetch(`${cfg.apiUrl}/payments/${encodeURIComponent(paymentId)}/cancel`, {
          method: "POST",
          headers: { Authorization: `Bearer ${cfg.apiKey}` },
          signal: AbortSignal.timeout(1e4)
        });
      } catch {
      }
    }
  }
}
async function patchAcceptedRails(withCard) {
  const cfg = readPay402Config();
  if (!cfg) return false;
  try {
    const res = await fetch(`${cfg.apiUrl}/settings/checkout`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ accepted_rails: withCard ? RAILS_CRYPTO_CARD : RAILS_CRYPTO_ONLY }),
      signal: AbortSignal.timeout(1e4)
    });
    return res.ok;
  } catch {
    return false;
  }
}
async function fetchAcceptedRails() {
  const cfg = readPay402Config();
  if (!cfg) return null;
  try {
    const r = await fetch(`${cfg.apiUrl}/settings/checkout`, { headers: { Authorization: `Bearer ${cfg.apiKey}` }, signal: AbortSignal.timeout(1e4) });
    if (!r.ok) return null;
    const body = await r.json().catch(() => null);
    const inner = body?.data ?? body ?? {};
    return Array.isArray(inner.accepted_rails) ? inner.accepted_rails.map(String) : null;
  } catch {
    return null;
  }
}

// api/_src/wallet/dodo-core.ts
function dodoConfigMissing() {
  const missing = [];
  if (!process.env.DODO_PAYMENTS_API_KEY) missing.push("DODO_PAYMENTS_API_KEY");
  if (!process.env.DODO_PAYMENTS_WEBHOOK_KEY) missing.push("DODO_PAYMENTS_WEBHOOK_KEY");
  if (!process.env.DODO_PRODUCT_ID) missing.push("DODO_PRODUCT_ID (a one-time product with Pay-What-You-Want enabled)");
  return missing.length ? `Dodo Payments provider requires ${missing.join(", ")} on this deployment` : null;
}
function readDodoConfig() {
  if (dodoConfigMissing()) return null;
  const env = String(process.env.DODO_PAYMENTS_ENVIRONMENT || "live_mode").trim();
  const base = env === "test_mode" ? "https://test.dodopayments.com" : "https://live.dodopayments.com";
  return {
    apiKey: String(process.env.DODO_PAYMENTS_API_KEY),
    webhookSecret: String(process.env.DODO_PAYMENTS_WEBHOOK_KEY),
    productId: String(process.env.DODO_PRODUCT_ID),
    base,
    env
  };
}
function dodoConfigured() {
  return readDodoConfig() != null;
}
async function createDodoCheckoutSession(args) {
  const cfg = readDodoConfig();
  const missing = dodoConfigMissing();
  if (!cfg || missing) {
    throw Object.assign(new Error(missing || "Dodo Payments is not configured"), { statusCode: 503, code: "PAYMENT_UNAVAILABLE" });
  }
  const amountCents = Math.round(Number(args.amountUsd) * 100);
  if (!Number.isFinite(amountCents) || amountCents <= 0) {
    throw Object.assign(new Error("Invalid checkout amount"), { statusCode: 400, code: "INVALID_AMOUNT" });
  }
  const res = await fetch(`${cfg.base}/checkouts`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      product_cart: [{ product_id: cfg.productId, quantity: 1, amount: amountCents }],
      return_url: args.returnUrl,
      metadata: args.metadata,
      billing_currency: "USD"
    })
  });
  if (!res.ok) {
    throw Object.assign(new Error(`Dodo checkout failed (${res.status})`), { statusCode: 502, code: "CHECKOUT_FAILED" });
  }
  const json2 = await res.json().catch(() => null);
  const checkoutUrl = typeof json2?.checkout_url === "string" ? json2.checkout_url : "";
  const sessionId = typeof json2?.session_id === "string" ? json2.session_id : "";
  if (!checkoutUrl) {
    throw Object.assign(new Error("Dodo checkout response had no checkout_url"), { statusCode: 502, code: "CHECKOUT_FAILED" });
  }
  return { sessionId, checkoutUrl };
}
var DODO_PAID_TYPES = /* @__PURE__ */ new Set(["payment.succeeded"]);
var DODO_FAILED_TYPES = /* @__PURE__ */ new Set(["payment.failed", "payment.cancelled", "payment.canceled", "payment.expired"]);
function normalizeDodoEvent(body) {
  const envelope = body && typeof body === "object" ? body : {};
  const data = envelope.data && typeof envelope.data === "object" ? envelope.data : {};
  const meta = data.metadata && typeof data.metadata === "object" ? data.metadata : {};
  const type = String(envelope.type || "").toLowerCase().trim();
  let status = "pending";
  if (DODO_PAID_TYPES.has(type)) status = "paid";
  else if (DODO_FAILED_TYPES.has(type)) status = "failed";
  const statusField = String(data.status || "").toLowerCase();
  if (statusField === "succeeded" || statusField === "completed") status = "paid";
  else if (["failed", "cancelled", "canceled", "expired"].includes(statusField)) status = "failed";
  const totalCents = Number(data.total_amount);
  return {
    status,
    // our internal reference travels in the checkout metadata
    reference: String(meta.reference || ""),
    paymentId: String(data.payment_id || data.id || ""),
    amountUsd: Number.isFinite(totalCents) ? Math.round(totalCents) / 100 : null,
    currency: String(data.currency || "").toUpperCase() || null,
    // Dodo never reports the 402pay overpaid/fee reporting block
    overpaidUsd: null,
    feeFacts: { feePayer: null, providerFeeUsd: null, transactionFeeUsd: null, netSettlementUsd: null },
    provider: "dodo",
    eventId: String(envelope.id || data.payment_id || ""),
    raw: envelope
  };
}

// api/_src/wallet/orders.ts
var APP_URL = process.env.APP_URL || "https://inspiretrade.vercel.app";
async function resolveChallenge(body) {
  const typeId = String(body.challengeTypeId || "").trim();
  if (typeId) {
    throw new HttpError(403, "CUSTOM_ONLY", "Standard challenges are not purchasable \u2014 build your challenge in the Custom builder");
  }
  const rules = body.rules && typeof body.rules === "object" ? body.rules : null;
  const spec = validatePropSpec({
    ...body,
    profitTargetPct: body.profitTargetPct ?? rules?.profitTargetPct ?? null,
    dailyDrawdownPct: body.dailyDrawdownPct ?? rules?.dailyLossLimitPct ?? null
  });
  if (!spec.ok) throw new HttpError(400, spec.error, "Invalid challenge configuration");
  const kindLabel = spec.value.kind === "instant" ? "Instant" : spec.value.kind === "1step" ? "1-Step" : "2-Step";
  return {
    label: `${kindLabel} $${spec.value.size.toLocaleString("en-US")}`,
    size: spec.value.size,
    leverage: Number(body.leverage) || null,
    rules: storedRulesFromSpec(spec.value, rules),
    challengeTypeId: null,
    challengeName: null,
    priceSpec: spec.value
  };
}
async function orderKeyGuard(uid, orderKey) {
  if (!orderKey) return;
  const ref = rtdb().ref(`orderKeys/${uid}/${orderKey}`);
  const existing = (await ref.get()).val();
  if (existing) throw new HttpError(409, "ORDER_EXISTS", "This order was already submitted");
  await ref.set({ at: Date.now() });
}
async function createPropOrderWallet(uid, body) {
  const orderKey = String(body.orderKey || "").slice(0, 64);
  await orderKeyGuard(uid, orderKey);
  const challenge = await resolveChallenge(body);
  const price = computePropPriceUsd(challenge.priceSpec);
  if (!(price.priceUsd > 0)) {
    throw new HttpError(400, "PRICE_UNSET", "This account size has no agreed price yet \u2014 choose another size or contact support");
  }
  const promo = await resolveOrderPromo(rtdb(), body?.promoCode, price.priceUsd);
  const chargeUsd = promo ? promo.finalUsd : price.priceUsd;
  await decrementAmount(
    rtdb().ref(`economy/${uid}/coins`),
    chargeUsd,
    new HttpError(400, "INSUFFICIENT_BALANCE", `Not enough funds \u2014 this challenge costs $${chargeUsd.toFixed(2)}`)
  );
  const opts = {
    leverage: challenge.leverage,
    rules: challenge.rules,
    challengeTypeId: challenge.challengeTypeId,
    challengeName: challenge.challengeName,
    burnAfterPayout: challenge.priceSpec.burnAfterPayout,
    // PHASE 91 — the payout engine needs the purchased kind + split stored
    kind: challenge.priceSpec.kind,
    profitSplitPct: challenge.priceSpec.profitSplitPct ?? null
  };
  const account = await createAccount(uid, challenge.label, challenge.size, opts);
  void pushNotif(rtdb(), uid, `challenge_purchased_${account.id}`, {
    category: "challenges",
    priority: "important",
    title: `Challenge purchased \u2014 ${challenge.label} $${challenge.size.toLocaleString("en-US")}`,
    body: "Your new evaluation account is live. Trading rules and progress are on the Prop Firm page.",
    url: "/prop-firm"
  });
  const orderRef = rtdb().ref(`orders/${uid}`).push();
  const order = {
    id: orderRef.key,
    uid,
    orderKey: orderKey || null,
    kind: "prop",
    label: challenge.label,
    challengeTypeId: challenge.challengeTypeId,
    size: challenge.size,
    priceUsd: price.priceUsd,
    burnSurchargeUsd: price.burnSurchargeUsd,
    burnAfterPayout: challenge.priceSpec.burnAfterPayout,
    // P221 — the promo audit fields (absent when no code was applied)
    finalUsd: chargeUsd,
    ...promo ? { promoCode: promo.code, promoPartnerUid: promo.partnerUid, originalUsd: promo.originalUsd, discountUsd: promo.discountUsd } : {},
    payWith: "wallet",
    status: "paid",
    accountId: account.id,
    reference: makePaymentReference("PROP"),
    createdAt: Date.now(),
    paidAt: Date.now()
  };
  await orderRef.set(order);
  await rtdb().ref(`paymentIndex/${order.id}`).set({
    uid,
    kind: "prop",
    label: challenge.label,
    amountUsd: chargeUsd,
    status: "paid",
    payWith: "wallet",
    burnAfterPayout: order.burnAfterPayout,
    ...promo ? { promoCode: promo.code, promoPartnerUid: promo.partnerUid, discountUsd: promo.discountUsd } : {},
    accountId: account.id,
    reference: order.reference,
    createdAt: order.createdAt
  });
  await logLedger({
    type: "prop_order",
    uid,
    priceUsd: price.priceUsd,
    payWith: "wallet",
    accountId: account.id,
    size: challenge.size,
    burnAfterPayout: order.burnAfterPayout
  });
  if (promo) await countPromoUse(rtdb(), "wallet", String(order.id), promo.partnerUid, chargeUsd).catch(() => {
  });
  await creditPartnerCommission({
    source: "wallet",
    artifactId: String(order.id),
    customerUid: uid,
    priceUsd: chargeUsd,
    promoPartnerUid: promo?.partnerUid ?? null,
    // P222 HOLAT B attribution fallback
    kind: challenge.priceSpec.kind ?? null,
    paymentId: null,
    reference: order.reference,
    providerPaymentId: null,
    orderRowId: String(order.id)
  }).catch((e) => {
    void logLedger({ type: "partner_commission_error", source: "wallet", orderId: String(order.id), detail: String(e?.message || e).slice(0, 200) });
  });
  const purchaseXp = propXpForPurchase(challenge.size);
  if (purchaseXp > 0) {
    await grantXpOnce(rtdb(), uid, "prop_purchase", order.id, purchaseXp, Date.now(), (e) => logLedger(e)).catch(() => {
    });
  } else {
    await logLedger({ type: "prop_xp_unlisted", uid, orderId: order.id, size: challenge.size }).catch(() => {
    });
  }
  return { ok: true, order, account, checkoutUrl: null };
}
var HEALTH_NODE = "payHealth/cardPartner";
async function readCardHealth() {
  const snap = await rtdb().ref(HEALTH_NODE).get();
  const v = snap.val() || {};
  const health = v?.checkedAt ? { ok: v.ok === true, checkedAt: Number(v.checkedAt), detail: String(v.detail || "") } : null;
  return { health, rails: Array.isArray(v?.rails) ? v.rails : null, removedByUs: v?.removedByUs === true, ownerOverride: v?.ownerOverride === true };
}
async function cardHealthAndRails() {
  try {
    const cached = await readCardHealth();
    const { health } = cached;
    const fresh = health && Date.now() - health.checkedAt < CARD_PROBE_TTL_MS;
    if (!fresh) {
      const claim = await rtdb().ref(`${HEALTH_NODE}/probeClaim`).transaction((cur) => {
        const at = Number(cur) || 0;
        if (at && Date.now() - at < 6e4) return void 0;
        return Date.now();
      });
      if (claim.committed) {
        const verdict = await probeCardPartner();
        const { rails: cachedRails, removedByUs, ownerOverride } = await readCardHealth();
        const liveRails = await fetchAcceptedRails();
        const rails = liveRails ?? cachedRails;
        const d = railsGuardDecision(rails, cachedRails, removedByUs, ownerOverride, verdict.ok);
        if (d.override) {
          let patched = null;
          if (d.healPatchWithCard) patched = await patchAcceptedRails(true);
          await rtdb().ref(HEALTH_NODE).update({
            ok: verdict.ok,
            checkedAt: verdict.checkedAt,
            detail: verdict.detail,
            rails: d.healPatchWithCard && patched ? RAILS_CRYPTO_CARD : rails,
            removedByUs: false,
            ownerOverride: true
          });
          await logLedger({
            type: d.ownerReenabled ? "card_rails_owner_reenabled" : "card_rails_owner_override",
            detail: d.ownerReenabled ? `owner dashboard toggle detected (live accepted_rails=${JSON.stringify(rails)}) \u2014 guard stands down from provider writes; probe verdict: ${verdict.detail}` : verdict.detail,
            patched: patched ?? void 0
          }).catch(() => {
          });
        } else {
          const action = nextRailsAction(rails, verdict, removedByUs);
          if (action === "remove-card") {
            const patched = await patchAcceptedRails(false);
            await rtdb().ref(HEALTH_NODE).update({ removedByUs: patched ? true : removedByUs, rails: patched ? RAILS_CRYPTO_ONLY : rails });
            await logLedger({ type: "card_rails_disabled_by_guard", detail: verdict.detail, patched }).catch(() => {
            });
          } else if (action === "restore-card") {
            const patched = await patchAcceptedRails(true);
            await rtdb().ref(HEALTH_NODE).update({ removedByUs: patched ? false : removedByUs, rails: patched ? RAILS_CRYPTO_CARD : rails });
            await logLedger({ type: "card_rails_restored_by_guard", detail: verdict.detail, patched }).catch(() => {
            });
          } else {
            await rtdb().ref(HEALTH_NODE).update({ ok: verdict.ok, checkedAt: verdict.checkedAt, detail: verdict.detail, rails: rails || null });
          }
        }
      }
    }
    const { health: after } = await readCardHealth();
    return { cardRouteOk: after ? after.ok : null };
  } catch {
    return { cardRouteOk: null };
  }
}
async function createPropCheckout(uid, body) {
  if (!pay402Configured()) {
    throw new HttpError(503, "PAYMENT_UNAVAILABLE", "Card payments are not configured yet \u2014 use the wallet balance");
  }
  const orderKey = String(body.orderKey || "").slice(0, 64);
  await orderKeyGuard(uid, orderKey);
  const challenge = await resolveChallenge(body);
  const price = computePropPriceUsd(challenge.priceSpec);
  if (!(price.priceUsd > 0)) {
    throw new HttpError(400, "PRICE_UNSET", "This account size has no agreed price yet \u2014 choose another size or contact support");
  }
  const promo = await resolveOrderPromo(rtdb(), body?.promoCode, price.priceUsd);
  const chargeUsd = promo ? promo.finalUsd : price.priceUsd;
  const paymentRef = rtdb().ref(`payments/${uid}`).push();
  const paymentId = paymentRef.key;
  const reference = makePaymentReference("PROP");
  const payment = {
    id: paymentId,
    uid,
    kind: "prop",
    label: challenge.label,
    size: challenge.size,
    amountUsd: chargeUsd,
    burnAfterPayout: challenge.priceSpec.burnAfterPayout,
    challenge: { typeId: challenge.challengeTypeId, name: challenge.challengeName, rules: challenge.rules, leverage: challenge.leverage, kind: challenge.priceSpec.kind, profitSplitPct: challenge.priceSpec.profitSplitPct ?? null },
    ...promo ? { promoCode: promo.code, promoPartnerUid: promo.partnerUid, originalUsd: promo.originalUsd, discountUsd: promo.discountUsd } : {},
    provider: "402pay",
    reference,
    status: "pending",
    createdAt: Date.now()
  };
  await paymentRef.set(payment);
  await rtdb().ref(`payRefs/${reference}`).set({ uid, paymentId, kind: "prop", at: Date.now() });
  await rtdb().ref(`paymentIndex/${paymentId}`).set({
    uid,
    kind: "prop",
    label: payment.label,
    amountUsd: chargeUsd,
    status: "pending",
    payWith: "402pay",
    burnAfterPayout: payment.burnAfterPayout,
    ...promo ? { promoCode: promo.code, promoPartnerUid: promo.partnerUid, discountUsd: promo.discountUsd } : {},
    reference,
    createdAt: payment.createdAt
  });
  const cardRoute = await cardHealthAndRails();
  const checkout = await createCheckout({
    amountUsd: chargeUsd,
    reference,
    description: `InspireTrade ${challenge.label} challenge`,
    successUrl: `${APP_URL}/wallet?payment=success&ref=${encodeURIComponent(reference)}`,
    cancelUrl: `${APP_URL}/wallet?payment=cancelled`,
    metadata: { uid, paymentId }
  });
  await paymentRef.child("checkoutUrl").set(checkout.checkoutUrl);
  if (checkout.providerPaymentId) await paymentRef.child("providerPaymentId").set(checkout.providerPaymentId);
  if (checkout.feeFacts.feePayer) await paymentRef.child("feePayer").set(checkout.feeFacts.feePayer);
  await supersedeOlderPending(uid, "prop", paymentId);
  const orderRef = rtdb().ref(`orders/${uid}`).push();
  const order = {
    id: orderRef.key,
    uid,
    orderKey: orderKey || null,
    kind: "prop",
    label: challenge.label,
    challengeTypeId: challenge.challengeTypeId,
    size: challenge.size,
    priceUsd: price.priceUsd,
    burnSurchargeUsd: price.burnSurchargeUsd,
    burnAfterPayout: challenge.priceSpec.burnAfterPayout,
    payWith: "402pay",
    status: "pending",
    paymentId,
    reference,
    createdAt: Date.now()
  };
  await orderRef.set(order);
  return { ok: true, order, checkoutUrl: checkout.checkoutUrl, reference, cardRouteOk: cardRoute.cardRouteOk };
}
var RESUME_FRESH_MS = 60 * 60 * 1e3;
async function supersedeOlderPending(uid, kind, currentId) {
  try {
    const snap = await rtdb().ref(`payments/${uid}`).get();
    const val = snap.val() || {};
    for (const [id, p] of Object.entries(val)) {
      if (id === currentId || p?.kind !== kind || p?.status !== "pending" || p?.supersededBy) continue;
      await rtdb().ref(`payments/${uid}/${id}/supersededBy`).set(currentId);
    }
  } catch {
  }
}
async function createDepositCheckout(uid, body) {
  if (!pay402Configured()) {
    throw new HttpError(503, "PAYMENT_UNAVAILABLE", "Card payments are not configured yet \u2014 use the manual request");
  }
  const amount = Math.round(Number(body.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount < MIN_DEPOSIT_USD) {
    throw new HttpError(400, "AMOUNT_TOO_SMALL", `Minimum deposit is $${MIN_DEPOSIT_USD}`);
  }
  if (amount > MAX_DEPOSIT_USD) {
    throw new HttpError(400, "AMOUNT_TOO_LARGE", `Maximum deposit is $${MAX_DEPOSIT_USD.toLocaleString("en-US")}`);
  }
  const paymentRef = rtdb().ref(`payments/${uid}`).push();
  const paymentId = paymentRef.key;
  const reference = makePaymentReference("DEP");
  await paymentRef.set({
    id: paymentId,
    uid,
    kind: "deposit",
    amountUsd: amount,
    provider: "402pay",
    reference,
    status: "pending",
    createdAt: Date.now()
  });
  await rtdb().ref(`payRefs/${reference}`).set({ uid, paymentId, kind: "deposit", at: Date.now() });
  await rtdb().ref(`paymentIndex/${paymentId}`).set({
    uid,
    kind: "deposit",
    amountUsd: amount,
    status: "pending",
    payWith: "402pay",
    reference,
    createdAt: Date.now()
  });
  const cardRoute = await cardHealthAndRails();
  const checkout = await createCheckout({
    amountUsd: amount,
    reference,
    description: "InspireTrade wallet deposit",
    successUrl: `${APP_URL}/wallet?payment=success&ref=${encodeURIComponent(reference)}`,
    cancelUrl: `${APP_URL}/wallet?payment=cancelled`,
    metadata: { uid, paymentId }
  });
  await paymentRef.child("checkoutUrl").set(checkout.checkoutUrl);
  if (checkout.providerPaymentId) await paymentRef.child("providerPaymentId").set(checkout.providerPaymentId);
  if (checkout.feeFacts.feePayer) await paymentRef.child("feePayer").set(checkout.feeFacts.feePayer);
  await supersedeOlderPending(uid, "deposit", paymentId);
  return { ok: true, paymentId, checkoutUrl: checkout.checkoutUrl, reference, cardRouteOk: cardRoute.cardRouteOk };
}
async function createDodoDepositCheckout(uid, body) {
  if (!dodoConfigured()) {
    throw new HttpError(503, "PAYMENT_UNAVAILABLE", "Card payments are not configured yet \u2014 use the manual request");
  }
  const amount = Math.round(Number(body.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount < MIN_DEPOSIT_USD) {
    throw new HttpError(400, "AMOUNT_TOO_SMALL", `Minimum deposit is $${MIN_DEPOSIT_USD}`);
  }
  if (amount > MAX_DEPOSIT_USD) {
    throw new HttpError(400, "AMOUNT_TOO_LARGE", `Maximum deposit is $${MAX_DEPOSIT_USD.toLocaleString("en-US")}`);
  }
  const paymentRef = rtdb().ref(`payments/${uid}`).push();
  const paymentId = paymentRef.key;
  const reference = makePaymentReference("DEP");
  await paymentRef.set({
    id: paymentId,
    uid,
    kind: "deposit",
    amountUsd: amount,
    provider: "dodo",
    reference,
    status: "pending",
    createdAt: Date.now()
  });
  await rtdb().ref(`payRefs/${reference}`).set({ uid, paymentId, kind: "deposit", at: Date.now() });
  await rtdb().ref(`paymentIndex/${paymentId}`).set({
    uid,
    kind: "deposit",
    amountUsd: amount,
    status: "pending",
    payWith: "card",
    reference,
    createdAt: Date.now()
  });
  const session = await createDodoCheckoutSession({
    amountUsd: amount,
    metadata: { uid, paymentId, reference, kind: "deposit", purpose: "wallet_deposit" },
    returnUrl: `${APP_URL}/wallet?payment=success&ref=${encodeURIComponent(reference)}`
  });
  await paymentRef.child("checkoutUrl").set(session.checkoutUrl);
  if (session.sessionId) await paymentRef.child("providerPaymentId").set(session.sessionId);
  await supersedeOlderPending(uid, "deposit", paymentId);
  return { ok: true, paymentId, checkoutUrl: session.checkoutUrl, reference };
}
async function createDodoPropCheckout(uid, body) {
  if (!dodoConfigured()) {
    throw new HttpError(503, "PAYMENT_UNAVAILABLE", "Card payments are not configured yet \u2014 use the wallet balance");
  }
  const orderKey = String(body.orderKey || "").slice(0, 64);
  await orderKeyGuard(uid, orderKey);
  const challenge = await resolveChallenge(body);
  const price = computePropPriceUsd(challenge.priceSpec);
  if (!(price.priceUsd > 0)) {
    throw new HttpError(400, "PRICE_UNSET", "This account size has no agreed price yet \u2014 choose another size or contact support");
  }
  const promo = await resolveOrderPromo(rtdb(), body?.promoCode, price.priceUsd);
  const chargeUsd = promo ? promo.finalUsd : price.priceUsd;
  const paymentRef = rtdb().ref(`payments/${uid}`).push();
  const paymentId = paymentRef.key;
  const reference = makePaymentReference("PROP");
  const payment = {
    id: paymentId,
    uid,
    kind: "prop",
    label: challenge.label,
    size: challenge.size,
    amountUsd: chargeUsd,
    burnAfterPayout: challenge.priceSpec.burnAfterPayout,
    challenge: { typeId: challenge.challengeTypeId, name: challenge.challengeName, rules: challenge.rules, leverage: challenge.leverage, kind: challenge.priceSpec.kind, profitSplitPct: challenge.priceSpec.profitSplitPct ?? null },
    ...promo ? { promoCode: promo.code, promoPartnerUid: promo.partnerUid, originalUsd: promo.originalUsd, discountUsd: promo.discountUsd } : {},
    provider: "dodo",
    reference,
    status: "pending",
    createdAt: Date.now()
  };
  await paymentRef.set(payment);
  await rtdb().ref(`payRefs/${reference}`).set({ uid, paymentId, kind: "prop", at: Date.now() });
  await rtdb().ref(`paymentIndex/${paymentId}`).set({
    uid,
    kind: "prop",
    label: payment.label,
    amountUsd: chargeUsd,
    status: "pending",
    payWith: "card",
    burnAfterPayout: payment.burnAfterPayout,
    ...promo ? { promoCode: promo.code, promoPartnerUid: promo.partnerUid, discountUsd: promo.discountUsd } : {},
    reference,
    createdAt: payment.createdAt
  });
  const session = await createDodoCheckoutSession({
    amountUsd: chargeUsd,
    metadata: { uid, paymentId, reference, kind: "prop", purpose: "challenge_purchase" },
    returnUrl: `${APP_URL}/wallet?payment=success&ref=${encodeURIComponent(reference)}`
  });
  await paymentRef.child("checkoutUrl").set(session.checkoutUrl);
  if (session.sessionId) await paymentRef.child("providerPaymentId").set(session.sessionId);
  await supersedeOlderPending(uid, "prop", paymentId);
  const orderRef = rtdb().ref(`orders/${uid}`).push();
  const order = {
    id: orderRef.key,
    uid,
    orderKey: orderKey || null,
    kind: "prop",
    label: challenge.label,
    challengeTypeId: challenge.challengeTypeId,
    size: challenge.size,
    priceUsd: price.priceUsd,
    burnSurchargeUsd: price.burnSurchargeUsd,
    burnAfterPayout: challenge.priceSpec.burnAfterPayout,
    ...promo ? { finalUsd: chargeUsd, promoCode: promo.code, promoPartnerUid: promo.partnerUid, originalUsd: promo.originalUsd, discountUsd: promo.discountUsd } : {},
    payWith: "card",
    status: "pending",
    paymentId,
    reference,
    createdAt: Date.now()
  };
  await orderRef.set(order);
  return { ok: true, order, checkoutUrl: session.checkoutUrl, reference };
}
async function propPromoPrice(uid, body) {
  void uid;
  const challenge = await resolveChallenge(body);
  const price = computePropPriceUsd(challenge.priceSpec);
  if (!(price.priceUsd > 0)) {
    throw new HttpError(400, "PRICE_UNSET", "This account size has no agreed price yet \u2014 choose another size or contact support");
  }
  const code = String(body?.promoCode || "").trim();
  if (!code) return { valid: false, error: "EMPTY" };
  const res = await resolvePromoDiscount(rtdb(), code);
  if (!res.ok) return { valid: false, error: res.error };
  const { originalUsd, discountUsd, finalUsd } = applyPromoDiscount(price.priceUsd);
  return {
    valid: true,
    code: res.code,
    partnerName: res.partnerName,
    kind: challenge.priceSpec.kind ?? null,
    label: challenge.label,
    size: challenge.size,
    originalUsd,
    discountUsd,
    finalUsd
  };
}
async function listUserPayments(uid) {
  const snap = await rtdb().ref(`payments/${uid}`).get();
  const val = snap.val() || {};
  const rows = Object.entries(val).map(([id, p]) => ({
    id,
    kind: String(p?.kind || ""),
    label: p?.label ?? null,
    amountUsd: Math.round((Number(p?.amountUsd) || 0) * 100) / 100,
    status: String(p?.status || "pending"),
    reference: String(p?.reference || ""),
    // P84.1 — resume ONLY a fresh pending attempt that no newer attempt has
    // superseded: a stale hosted checkout reopens a dead card session
    checkoutUrl: p?.status === "pending" && !p?.supersededBy && (Number(p?.createdAt) || 0) > Date.now() - RESUME_FRESH_MS ? String(p?.checkoutUrl || "") : "",
    superseded: p?.supersededBy ? true : void 0,
    createdAt: Number(p?.createdAt) || 0
  })).filter((r) => r.kind === "deposit" || r.kind === "prop").sort((a, b) => b.createdAt - a.createdAt).slice(0, 50);
  const health = await readCardHealth().catch(() => ({ health: null, rails: null, removedByUs: false }));
  const providers = await paymentProvidersInfo().catch(() => ({ pay402: pay402Configured() }));
  return {
    ok: true,
    payments: rows,
    cardRouteOk: health.health ? health.health.ok : null,
    cardRouteDetail: health.health && !health.health.ok ? health.health.detail : null,
    // which rails the client may offer (booleans only; P134 — Rampex removed)
    providers
  };
}
var STALE_CLAIM_MS = 10 * 60 * 1e3;
async function claimSettlement(payRef) {
  const claim = await payRef.child("settleClaim").transaction((cur) => {
    const at = Number(cur) || 0;
    if (at && Date.now() - at < STALE_CLAIM_MS) return void 0;
    return Date.now();
  });
  return claim.committed === true;
}
async function recordFeeFacts(db2, paymentId, payRef, f) {
  const facts = {};
  if (f.fee != null) facts.providerFeeUsd = f.fee;
  if (f.transactionFee != null) facts.providerTransactionFeeUsd = f.transactionFee;
  if (f.net != null) facts.netSettlementUsd = f.net;
  if (f.customerFee != null) facts.customerFeeUsd = f.customerFee;
  for (const [k, v] of Object.entries(facts)) {
    await payRef.child(k).set(v);
    await db2.ref(`paymentIndex/${paymentId}/${k}`).set(v);
  }
}
async function settle402Event(event) {
  const db2 = rtdb();
  const provider = event.provider === "dodo" ? "dodo" : "402pay";
  if (!event.reference) return { ok: true, action: "ignored:no-reference" };
  const refRow = (await db2.ref(`payRefs/${event.reference}`).get()).val();
  if (!refRow?.uid || !refRow?.paymentId) return { ok: true, action: "ignored:unknown-reference" };
  const payRef = db2.ref(`payments/${refRow.uid}/${refRow.paymentId}`);
  const payment = (await payRef.get()).val();
  if (!payment) return { ok: true, action: "ignored:unknown-payment" };
  if (payment.status === "paid") return { ok: true, action: "already-settled" };
  const setIndexStatus = async (status, extra = {}) => {
    await db2.ref(`paymentIndex/${refRow.paymentId}/status`).set(status);
    for (const [k, v] of Object.entries(extra)) await db2.ref(`paymentIndex/${refRow.paymentId}/${k}`).set(v);
  };
  if (event.status === "failed") {
    await payRef.child("status").set("failed");
    await payRef.child("failedAt").set(Date.now());
    await setIndexStatus("failed");
    await logLedger({ type: "payment_failed", uid: payment.uid, reference: event.reference, provider, paymentId: event.paymentId });
    return { ok: true, action: "marked-failed" };
  }
  if (event.status !== "paid") return { ok: true, action: "ignored:pending" };
  const expected = Number(payment.amountUsd);
  if (event.currency != null && event.currency !== "USD") {
    await payRef.child("status").set("mismatch");
    await payRef.child("webhookCurrency").set(event.currency);
    await payRef.child("webhookAt").set(Date.now());
    await setIndexStatus("mismatch", { webhookCurrency: event.currency });
    await logLedger({ type: "payment_currency_mismatch", uid: payment.uid, reference: event.reference, expected: "USD", received: event.currency, provider });
    return { ok: true, action: "currency-mismatch-parked" };
  }
  if (event.amountUsd != null && !amountsMatchUsd(event.amountUsd, expected)) {
    await payRef.child("status").set("mismatch");
    await payRef.child("webhookAmountUsd").set(event.amountUsd);
    await payRef.child("webhookAt").set(Date.now());
    if (event.overpaidUsd != null) await payRef.child("webhookOverpaidUsd").set(event.overpaidUsd);
    await setIndexStatus("mismatch", { webhookAmountUsd: event.amountUsd });
    await logLedger({ type: "payment_mismatch", uid: payment.uid, reference: event.reference, expected, received: event.amountUsd, overpaid: event.overpaidUsd ?? void 0, provider });
    return { ok: true, action: "mismatch-parked" };
  }
  const exclusive = await claimSettlement(payRef);
  if (!exclusive) return { ok: true, action: "already-settled" };
  await recordFeeFacts(db2, refRow.paymentId, payRef, event.feeFacts).catch(() => {
  });
  const feeProblem = feeArrangementProblem(event.feeFacts);
  if (feeProblem) {
    if (event.feeFacts.customerFee != null && event.feeFacts.customerFee > 0) {
      await payRef.child("customerFeeUsd").set(event.feeFacts.customerFee);
    }
    await payRef.child("feeReview").set(feeProblem);
    await logLedger({
      type: feeProblem === "customer-fee-charged" ? "fee_customer_charged" : "fee_payer_echo",
      uid: payment.uid,
      reference: event.reference,
      paymentId: event.paymentId,
      customerFee: event.feeFacts.customerFee ?? void 0,
      feePayerEcho: event.feeFacts.feePayer,
      provider
    });
  }
  if (payment.kind === "deposit") {
    await db2.ref(`economy/${payment.uid}/coins`).transaction((cur) => Math.round(((Number(cur) || 0) + Number(payment.amountUsd)) * 100) / 100);
    await payRef.child("status").set("paid");
    await payRef.child("settledAt").set(Date.now());
    if (event.paymentId) await payRef.child("providerPaymentId").set(event.paymentId);
    await setIndexStatus("paid", { accountId: null, providerPaymentId: event.paymentId || null });
    await logLedger({ type: "deposit_settled", uid: payment.uid, amountUsd: payment.amountUsd, reference: event.reference, provider, providerPaymentId: event.paymentId });
    return { ok: true, action: "deposit-credited" };
  }
  if (payment.kind === "prop") {
    const ch = payment.challenge || {};
    const account = await createAccount(payment.uid, payment.label || "CHALLENGE", payment.size, {
      leverage: ch.leverage ?? null,
      rules: ch.rules ?? null,
      challengeTypeId: ch.typeId ?? null,
      challengeName: ch.name ?? null,
      burnAfterPayout: !!payment.burnAfterPayout,
      kind: ch.kind ?? null,
      profitSplitPct: ch.profitSplitPct ?? null
    });
    await payRef.child("status").set("paid");
    await payRef.child("settledAt").set(Date.now());
    await payRef.child("accountId").set(account.id);
    if (event.paymentId) await payRef.child("providerPaymentId").set(event.paymentId);
    const ordersSnap = await db2.ref(`orders/${payment.uid}`).orderByChild("paymentId").equalTo(refRow.paymentId).once("value").catch(() => null);
    const rows = ordersSnap?.val() || {};
    for (const [id, row] of Object.entries(rows)) {
      await db2.ref(`orders/${payment.uid}/${id}/status`).set("paid");
      await db2.ref(`orders/${payment.uid}/${id}/accountId`).set(account.id);
      await db2.ref(`orders/${payment.uid}/${id}/paidAt`).set(Date.now());
      void row;
    }
    await setIndexStatus("paid", { accountId: account.id, providerPaymentId: event.paymentId || null });
    await logLedger({ type: "prop_order", uid: payment.uid, priceUsd: payment.amountUsd, payWith: "402pay", accountId: account.id, size: payment.size, burnAfterPayout: !!payment.burnAfterPayout });
    const settleXp = propXpForPurchase(payment.size);
    if (settleXp > 0) {
      await grantXpOnce(db2, payment.uid, "prop_purchase", refRow.paymentId, settleXp, Date.now(), (e) => logLedger(e)).catch(() => {
      });
    } else {
      await logLedger({ type: "prop_xp_unlisted", uid: payment.uid, paymentId: refRow.paymentId, size: payment.size }).catch(() => {
      });
    }
    await creditPartnerCommission({
      source: "402pay",
      artifactId: refRow.paymentId,
      customerUid: payment.uid,
      priceUsd: Number(payment.amountUsd),
      promoPartnerUid: payment.promoPartnerUid ? String(payment.promoPartnerUid) : null,
      // P222 HOLAT B
      kind: ch.kind ?? null,
      paymentId: refRow.paymentId,
      reference: event.reference,
      providerPaymentId: event.paymentId || null
    }).catch((e) => {
      void logLedger({ type: "partner_commission_error", source: "402pay", paymentId: refRow.paymentId, detail: String(e?.message || e).slice(0, 200) });
    });
    if (payment.promoPartnerUid) {
      await countPromoUse(db2, "402pay", refRow.paymentId, String(payment.promoPartnerUid), Number(payment.amountUsd)).catch(() => {
      });
    }
    return { ok: true, action: "prop-created" };
  }
  return { ok: true, action: "ignored:unknown-kind" };
}
async function paymentProvidersInfo() {
  return { pay402: pay402Configured(), dodo: dodoConfigured() };
}

// api/_src/lib/fx.ts
init_firebase();
var FX_RATE_TTL = 60 * 60 * 1e3;
var FX_STALE_AFTER = 26 * 60 * 60 * 1e3;
var FX_RATE_MIN = 1e3;
var FX_RATE_MAX = 1e6;
var FX_TIMEOUT_MS = 2500;
var FX_SOURCES = [
  {
    name: "open.er-api.com",
    url: "https://open.er-api.com/v6/latest/USD",
    parse: (j) => Number(j?.rates?.UZS)
  },
  {
    name: "fawazahmed0/currency-api",
    url: "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json",
    parse: (j) => Number(j?.usd?.uzs)
  }
];
async function fetchFromSource(src) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FX_TIMEOUT_MS);
  try {
    const res = await fetch(src.url, { signal: controller.signal });
    if (!res.ok) return null;
    const j = await res.json();
    const rate = src.parse(j);
    if (!Number.isFinite(rate) || rate < FX_RATE_MIN || rate > FX_RATE_MAX) return null;
    return rate;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
var memo = null;
async function getUsdUzsRate() {
  const now = Date.now();
  if (memo && now - memo.at < FX_RATE_TTL && !memo.stale) return memo;
  let cached = null;
  try {
    cached = (await rtdb().ref("fxCache/usdUzs").get()).val();
  } catch {
  }
  if (cached?.rate && now - Number(cached.at) < FX_RATE_TTL) {
    memo = { rate: Number(cached.rate), at: Number(cached.at), source: String(cached.source || ""), stale: now - Number(cached.at) > FX_STALE_AFTER };
    return memo;
  }
  for (const src of FX_SOURCES) {
    const rate = await fetchFromSource(src);
    if (rate === null) continue;
    const fresh = { rate, at: now, source: src.name, stale: false };
    memo = fresh;
    try {
      await rtdb().ref("fxCache/usdUzs").set({ rate, at: now, source: src.name });
    } catch {
    }
    return fresh;
  }
  if (cached?.rate) {
    memo = { rate: Number(cached.rate), at: Number(cached.at), source: String(cached.source || ""), stale: true };
    return memo;
  }
  return null;
}

// api/_src/wallet/p2p.ts
var P2P_METHOD_LABEL = "P2P Credit Card Transfer";
var P2P_RECEIPT_MAX_BYTES = 3 * 1024 * 1024;
var P2P_PLANS = {
  visa: "Visa (International)",
  uzcard: "Uzcard (Uzbekistan)"
};
function sniffImageMime(b) {
  if (b.length >= 3 && b[0] === 255 && b[1] === 216 && b[2] === 255) return "image/jpeg";
  if (b.length >= 8 && b[0] === 137 && b[1] === 80 && b[2] === 78 && b[3] === 71) return "image/png";
  if (b.length >= 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}
function parseDataUrl(data) {
  const m = /^data:[^,;]+;base64,([A-Za-z0-9+/=\s]+)$/.exec(String(data || ""));
  if (!m) return null;
  try {
    return Buffer.from(m[1], "base64");
  } catch {
    return null;
  }
}
async function readP2pConfig() {
  const settings = await getPlatformSettings();
  const cfg = settings?.p2pDeposit || {};
  const visaCard = String(cfg.visaCard || "").trim();
  const visaHolder = String(cfg.visaHolder || "").trim();
  const uzcardCard = String(cfg.uzcardCard || "").trim();
  const uzcardHolder = String(cfg.uzcardHolder || "").trim();
  return {
    visa: visaCard && visaHolder ? { card: visaCard, holder: visaHolder } : null,
    uzcard: uzcardCard && uzcardHolder ? { card: uzcardCard, holder: uzcardHolder } : null,
    instructions: String(cfg.instructions || "").trim().slice(0, 500)
  };
}
async function p2pConfigAction(_uid, _body, country) {
  const cfg = await readP2pConfig();
  const fx = await getUsdUzsRate().catch(() => null);
  return {
    ok: true,
    configured: !!(cfg.visa || cfg.uzcard),
    visa: cfg.visa,
    uzcard: cfg.uzcard,
    instructions: cfg.instructions,
    fx,
    country: country || null
  };
}
async function p2pUploadAction(uid, body) {
  const buf = parseDataUrl(String(body?.data || ""));
  if (!buf) throw new HttpError(400, "BAD_IMAGE", "Upload the receipt as a JPG, PNG or WEBP image");
  if (buf.length < 1024) throw new HttpError(400, "IMAGE_TOO_SMALL", "That image looks empty \u2014 upload the real receipt");
  if (buf.length > P2P_RECEIPT_MAX_BYTES) throw new HttpError(413, "IMAGE_TOO_LARGE", "Receipt is too large \u2014 keep it under 3 MB");
  const mime = sniffImageMime(buf);
  if (!mime) throw new HttpError(415, "UNSUPPORTED_TYPE", "Only JPG, JPEG, PNG and WEBP images are accepted");
  const hash = createHash("sha256").update(buf).digest("hex");
  const dataUrl = `data:${mime};base64,${buf.toString("base64")}`;
  await rtdb().ref(`depositReceipts/${hash}`).set({
    dataUrl,
    mime,
    bytes: buf.length,
    uid,
    at: Date.now()
  });
  await rtdb().ref(`depositReceiptsIndex/${hash}`).set({ mime, bytes: buf.length, uid, at: Date.now() });
  return { ok: true, id: hash, mime, bytes: buf.length };
}
async function p2pPropSubmitAction(uid, body) {
  const plan = String(body?.plan || "").trim();
  const receiptId = String(body?.receiptId || "").trim();
  const note = String(body?.note || "").trim().slice(0, 300);
  if (!P2P_PLANS[plan]) throw new HttpError(400, "INVALID_PLAN", "Choose Visa (International) or Uzcard (Uzbekistan)");
  if (!/^[a-f0-9]{8,64}$/.test(receiptId)) throw new HttpError(400, "RECEIPT_REQUIRED", "Upload your payment receipt screenshot first");
  const receipt = (await rtdb().ref(`depositReceipts/${receiptId}`).get()).val();
  if (!receipt?.dataUrl) throw new HttpError(400, "RECEIPT_NOT_FOUND", "Receipt not found \u2014 upload it again");
  if (receipt.uid !== uid) throw new HttpError(403, "RECEIPT_OWNER", "Receipt does not belong to this account");
  const orderKey = String(body?.orderKey || "").slice(0, 64);
  await orderKeyGuard(uid, orderKey);
  const challenge = await resolveChallenge(body || {});
  const price = computePropPriceUsd(challenge.priceSpec);
  if (!(price.priceUsd > 0)) {
    throw new HttpError(400, "PRICE_UNSET", "This account size has no agreed price yet \u2014 choose another size or contact support");
  }
  const promo = await resolveOrderPromo(rtdb(), body?.promoCode, price.priceUsd);
  const chargeUsd = promo ? promo.finalUsd : price.priceUsd;
  const prof = (await rtdb().ref(`users/${uid}/profile`).get()).val();
  const username = String(prof?.username || prof?.usernameKey || prof?.displayName || "").slice(0, 60);
  const requestRef = rtdb().ref(`depositRequests/${uid}`).push();
  const id = requestRef.key;
  const hex = (n) => Math.floor(Math.random() * 65535).toString(16).padStart(4, "0").slice(0, n);
  const reference = `P2P-${hex(4)}${hex(4)}`.toUpperCase();
  const orderRef = rtdb().ref(`orders/${uid}`).push();
  const orderId = orderRef.key;
  const request = {
    id,
    uid,
    username,
    kind: "prop",
    amount: chargeUsd,
    ...promo ? { promoCode: promo.code, promoPartnerUid: promo.partnerUid, originalUsd: promo.originalUsd, discountUsd: promo.discountUsd } : {},
    method: "p2p",
    methodLabel: P2P_METHOD_LABEL,
    details: challenge.label,
    plan,
    receiptId,
    note,
    reference,
    status: "pending",
    at: Date.now(),
    orderId,
    prop: {
      label: challenge.label,
      size: challenge.size,
      leverage: challenge.leverage,
      rules: challenge.rules,
      challengeTypeId: challenge.challengeTypeId,
      challengeName: challenge.challengeName,
      kind: challenge.priceSpec.kind,
      profitSplitPct: challenge.priceSpec.profitSplitPct ?? null,
      burnAfterPayout: challenge.priceSpec.burnAfterPayout,
      burnSurchargeUsd: price.burnSurchargeUsd,
      orderKey: orderKey || null
    }
  };
  await requestRef.set(request);
  await orderRef.set({
    id: orderId,
    uid,
    orderKey: orderKey || null,
    kind: "prop",
    label: challenge.label,
    size: challenge.size,
    priceUsd: price.priceUsd,
    burnSurchargeUsd: price.burnSurchargeUsd,
    burnAfterPayout: challenge.priceSpec.burnAfterPayout,
    ...promo ? { finalUsd: chargeUsd, promoCode: promo.code, promoPartnerUid: promo.partnerUid, originalUsd: promo.originalUsd, discountUsd: promo.discountUsd } : {},
    payWith: "p2p",
    status: "pending",
    requestId: id,
    reference,
    createdAt: Date.now()
  });
  await rtdb().ref(`supportInbox/${uid}`).push({
    uid,
    name: "InspireTrade Support",
    from: "support",
    requestId: id,
    receiptId,
    text: `Purchase request ${reference} received \u2014 ${challenge.label} ($${price.priceUsd}) via ${P2P_PLANS[plan]}. Status: PENDING. We will verify your receipt and set up your account here shortly.`,
    at: Date.now()
  });
  return { ok: true, request, orderId };
}
async function p2pReceiptAction(uid, body) {
  const id = String(body?.id || "");
  if (!/^[a-f0-9]{8,64}$/.test(id)) throw new HttpError(400, "BAD_ID", "Invalid receipt id");
  const row = (await rtdb().ref(`depositReceipts/${id}`).get()).val();
  if (!row?.dataUrl) throw new HttpError(404, "NOT_FOUND", "Receipt not found");
  if (row.uid !== uid) throw new HttpError(403, "FORBIDDEN", "You can only view your own receipt");
  return { ok: true, id, dataUrl: row.dataUrl, mime: String(row.mime || ""), bytes: Number(row.bytes) || 0 };
}

// api/_src/wallet/deposit.ts
var METHODS2 = {
  crypto: "Crypto (USDT / USD)",
  other: "Other (card / manual)",
  p2p: P2P_METHOD_LABEL
};
var P2P_PLANS2 = {
  visa: "Visa (International)",
  uzcard: "Uzcard (Uzbekistan)"
};
var MIN_DEPOSIT = 10;
var MAX_DEPOSIT = 1e5;
function makeP2pReference() {
  const hex = (n) => Math.floor(Math.random() * 65535).toString(16).padStart(4, "0").slice(0, n);
  return `P2P-${hex(4)}${hex(4)}`.toUpperCase();
}
function safeParse2(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}
var deposit_default = handle(async (req, res) => {
  const user = await requireUser(req);
  if (req.method !== "POST") throw new HttpError(405, "METHOD_NOT_ALLOWED", "POST only");
  const body = typeof req.body === "string" ? safeParse2(req.body) : req.body || {};
  const amount = Math.floor(Number(body.amount) || 0);
  const method = String(body.method || "");
  const details = String(body.details || "").trim().slice(0, 300);
  const plan = String(body.plan || "").trim();
  const receiptId = String(body.receiptId || "").trim();
  const note = String(body.note || "").trim().slice(0, 300);
  if (!METHODS2[method]) throw new HttpError(400, "INVALID_METHOD", "Choose a deposit method");
  if (amount < MIN_DEPOSIT) throw new HttpError(400, "AMOUNT_TOO_SMALL", `Minimum deposit is $${MIN_DEPOSIT} (USD)`);
  if (amount > MAX_DEPOSIT) throw new HttpError(400, "AMOUNT_TOO_LARGE", `Maximum deposit is $${MAX_DEPOSIT} (USD)`);
  let username = "";
  const request = {
    id: "",
    uid: user.uid,
    amount,
    method,
    methodLabel: METHODS2[method],
    details,
    status: "pending",
    at: Date.now()
  };
  if (method === "p2p") {
    if (!P2P_PLANS2[plan]) throw new HttpError(400, "INVALID_PLAN", "Choose Visa (International) or Uzcard (Uzbekistan)");
    if (!/^[a-f0-9]{8,64}$/.test(receiptId)) throw new HttpError(400, "RECEIPT_REQUIRED", "Upload your payment receipt screenshot first");
    const receipt = (await rtdb().ref(`depositReceipts/${receiptId}`).get()).val();
    if (!receipt?.dataUrl) throw new HttpError(400, "RECEIPT_NOT_FOUND", "Receipt not found \u2014 upload it again");
    if (receipt.uid !== user.uid) throw new HttpError(403, "RECEIPT_OWNER", "Receipt does not belong to this account");
    if (Number(receipt.bytes) > P2P_RECEIPT_MAX_BYTES) throw new HttpError(413, "RECEIPT_TOO_LARGE", "Receipt image too large");
    const prof = (await rtdb().ref(`users/${user.uid}/profile`).get()).val();
    username = String(prof?.username || prof?.usernameKey || prof?.displayName || user.email?.split("@")[0] || "trader").slice(0, 60);
    request.username = username;
    request.plan = plan;
    request.details = P2P_PLANS2[plan];
    request.receiptId = receiptId;
    request.note = note;
    request.reference = makeP2pReference();
  } else if (details.length < 4) {
    throw new HttpError(400, "MISSING_DETAILS", "Provide payment details (txid / contact)");
  }
  const requestRef = rtdb().ref(`depositRequests/${user.uid}`).push();
  request.id = requestRef.key;
  await requestRef.set(request);
  await logLedger({ type: "deposit_request", uid: user.uid, amount, method, reference: request.reference || null });
  if (method === "p2p") {
    await rtdb().ref(`supportInbox/${user.uid}`).push({
      uid: user.uid,
      name: "InspireTrade Support",
      from: "support",
      requestId: request.id,
      receiptId,
      text: `Payment request ${request.reference} received \u2014 $${amount} via ${P2P_PLANS2[plan]}. Status: PENDING. We will verify your receipt and reply here shortly.`,
      at: Date.now()
    });
  }
  res.status(200).json({ ok: true, request });
});

// api/_src/wallet/payout-stats.ts
init_firebase();

// api/_src/lib/payout-stats-core.ts
var COMPLETED_PAYOUT_STATUS = "paid";
function isCompletedPayout(row) {
  if (!row || row.status !== COMPLETED_PAYOUT_STATUS) return false;
  const amount = Number(row.amount);
  return Number.isFinite(amount) && amount > 0;
}
function payoutAmountCents(row) {
  return Math.round(Number(row.amount) * 100);
}
function seedStatsFromWithdrawals(all) {
  const node = { totalPaidUsdCents: 0, successfulCount: 0, updatedAt: Date.now(), paidIds: {} };
  for (const requests of Object.values(all || {})) {
    for (const [id, row] of Object.entries(requests || {})) {
      if (!isCompletedPayout(row)) continue;
      const cents = payoutAmountCents(row);
      node.totalPaidUsdCents += cents;
      node.successfulCount += 1;
      node.paidIds[id] = cents;
    }
  }
  return node;
}
function applySeedToStats(cur, seed) {
  return cur ? void 0 : seed;
}
function publicView(node) {
  return {
    ok: true,
    totalPaidUsd: Math.round(node?.totalPaidUsdCents || 0) / 100,
    successfulCount: node?.successfulCount || 0,
    updatedAt: node?.updatedAt ?? null
  };
}

// api/_src/wallet/payout-stats.ts
var STATS_TTL_MS = 3e4;
var statsCache = null;
async function payoutStatsAction(req, res) {
  const now = Date.now();
  if (statsCache && now - statsCache.at < STATS_TTL_MS) {
    res.setHeader("Cache-Control", "public, max-age=15, s-maxage=30, stale-while-revalidate=60");
    return res.status(200).json(statsCache.payload);
  }
  const db2 = rtdb();
  const statsRef = db2.ref("publicStats/payouts");
  let node = (await statsRef.get()).val();
  if (!node) {
    const all = (await db2.ref("withdrawals").once("value")).val() || {};
    const seed = seedStatsFromWithdrawals(all);
    const seeded = await statsRef.transaction((cur) => applySeedToStats(cur, seed));
    node = (seeded.committed ? seeded.snapshot.val() : (await statsRef.get()).val()) || seed;
  }
  const payload = publicView(node);
  statsCache = { at: now, payload };
  res.setHeader("Cache-Control", "public, max-age=15, s-maxage=30, stale-while-revalidate=60");
  return res.status(200).json(payload);
}

// api/_src/wallet/index.ts
init_firebase();
function safeParse3(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}
function getAction(req) {
  try {
    const url = new URL(req.url || "/", "http://localhost");
    const q = url.searchParams.get("action");
    if (q) return String(q);
  } catch {
  }
  const body = typeof req.body === "string" ? safeParse3(req.body) : req.body;
  return String(body?.action || "withdraw");
}
async function readRawBody(req) {
  try {
    if (typeof req.body === "string" && req.body) return req.body;
    if (req.body === void 0 || req.body === null) {
      if (req.readableEnded) return null;
      const chunks = [];
      for await (const ch of req) chunks.push(ch);
      return Buffer.concat(chunks).toString("utf8");
    }
    return null;
  } catch {
    return null;
  }
}
async function handlePayWebhook(req, res) {
  const cfg = readPay402Config();
  if (!cfg) return res.status(503).json({ error: "PAYMENT_UNAVAILABLE", message: "Payment provider is not configured" });
  const raw = await readRawBody(req);
  const candidates = [];
  if (raw) candidates.push(raw);
  if (req.body && typeof req.body === "object") {
    const s = JSON.stringify(req.body);
    if (s && !candidates.includes(s)) candidates.push(s);
  }
  const webhookId = String(req.headers?.["webhook-id"] || "");
  const webhookTs = String(req.headers?.["webhook-timestamp"] || "");
  const sigHeader = String(req.headers?.["webhook-signature"] || "");
  const verified = candidates.some((c) => verifyWebhookSignature(c, sigHeader, cfg.webhookSecret, webhookId, webhookTs));
  if (!verified) {
    return res.status(401).json({ error: "BAD_SIGNATURE", message: "Webhook signature verification failed" });
  }
  const event = normalizeWebhookEvent(safeParse3(raw || JSON.stringify(req.body || {})));
  if (event.eventId) {
    const evRef = rtdb().ref(`payEvents/${event.eventId}`);
    const seen = (await evRef.get()).val();
    if (seen) return res.status(200).json({ ok: true, action: "already-processed" });
    await evRef.set({ at: Date.now() }).catch(() => {
    });
  }
  const result = await settle402Event(event);
  return res.status(200).json({ ok: true, action: result.action });
}
async function handleDodoWebhook(req, res) {
  const cfg = readDodoConfig();
  if (!cfg) return res.status(503).json({ error: "PAYMENT_UNAVAILABLE", message: "Payment provider is not configured" });
  const raw = await readRawBody(req);
  const webhookId = String(req.headers?.["webhook-id"] || "");
  const webhookTs = String(req.headers?.["webhook-timestamp"] || "");
  const sigHeader = String(req.headers?.["webhook-signature"] || "");
  const verified = verifyWebhookSignature(raw || "", sigHeader, cfg.webhookSecret, webhookId, webhookTs);
  if (!verified) {
    return res.status(401).json({ error: "BAD_SIGNATURE", message: "Webhook signature verification failed" });
  }
  const event = normalizeDodoEvent(safeParse3(raw || "{}"));
  if (event.eventId) {
    const evRef = rtdb().ref(`payEvents/dodo_${event.eventId}`);
    const seen = (await evRef.get()).val();
    if (seen) return res.status(200).json({ ok: true, action: "already-processed" });
    await evRef.set({ at: Date.now() }).catch(() => {
    });
  }
  const result = await settle402Event(event);
  return res.status(200).json({ ok: true, action: result.action });
}
async function guardUser(req, res, run) {
  assertPost(req);
  const user = await requireUser(req);
  const body = typeof req.body === "string" ? safeParse3(req.body) : req.body || {};
  const result = await run(user.uid, body);
  return res.status(200).json(result);
}
async function paySettingsProbe(req, res) {
  const { HttpError: HttpError2 } = await Promise.resolve().then(() => (init_firebase(), firebase_exports));
  const { getAdminRole: getAdminRole2 } = await Promise.resolve().then(() => (init_platform(), platform_exports));
  const user = await requireUser(req);
  if (await getAdminRole2(user) !== "super_admin") {
    throw new HttpError2(403, "FORBIDDEN", "Owner only");
  }
  const cfg = readPay402Config();
  if (!cfg) throw new HttpError2(503, "PAYMENT_UNAVAILABLE", "Payments not configured");
  let data = null;
  try {
    const r = await fetch(`${cfg.apiUrl}/settings/checkout`, {
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
      signal: AbortSignal.timeout(1e4)
    });
    data = await r.json().catch(() => null);
    if (!r.ok) throw new Error(`settings ${r.status}`);
  } catch {
    throw new HttpError2(502, "PAYMENT_PROVIDER_ERROR", "Could not read checkout settings");
  }
  return res.status(200).json({ ok: true, checkout: pickCheckoutSettings(data) });
}
async function handler(req, res) {
  const action = getAction(req);
  if (action === "payout-stats") {
    try {
      return await payoutStatsAction(req, res);
    } catch (e) {
      console.log("[wallet.payout-stats] stage=error", JSON.stringify({ message: String(e?.message || e).slice(0, 200) }));
      return res.status(503).json({ error: "STATS_UNAVAILABLE", message: "Payout statistics are temporarily unavailable" });
    }
  }
  if (action === "pay-webhook") {
    try {
      return await handlePayWebhook(req, res);
    } catch (e) {
      const status = e?.status || e?.statusCode || 500;
      return res.status(status).json({ error: e?.code || "INTERNAL", message: e?.message || "server error" });
    }
  }
  try {
    switch (action) {
      case "withdraw":
        return await withdraw_default(req, res);
      case "deposit":
        return await deposit_default(req, res);
      case "checkout":
        return await guardUser(req, res, (uid, body) => String(body?.payWith || "card") === "card" ? createDodoDepositCheckout(uid, body) : createDepositCheckout(uid, body));
      case "order-prop":
        return await guardUser(req, res, createPropOrderWallet);
      // P221 — partner promo preview for the prop purchase dialog
      case "promo-price":
        return await guardUser(req, res, propPromoPrice);
      case "order-checkout":
        return await guardUser(req, res, (uid, body) => String(body?.payWith || "card") === "card" ? createDodoPropCheckout(uid, body) : createPropCheckout(uid, body));
      case "dodo-webhook":
        return await handleDodoWebhook(req, res);
      case "pay-status":
        return await guardUser(req, res, listUserPayments);
      case "pay-settings":
        return await paySettingsProbe(req, res);
      // P134 — P2P Credit Card Transfer: public display config (owner-managed,
      // served authed-only; P136 adds the display-only USD→UZS rate + geo),
      // private receipt upload, owner-only receipt read
      case "p2p-config":
        return await guardUser(req, res, (uid, body) => p2pConfigAction(uid, body, String(req.headers["x-vercel-ip-country"] || "")));
      case "p2p-upload":
        return await guardUser(req, res, p2pUploadAction);
      case "p2p-receipt":
        return await guardUser(req, res, p2pReceiptAction);
      case "p2p-prop":
        return await guardUser(req, res, p2pPropSubmitAction);
      default:
        return res.status(400).json({ error: "BAD_ACTION", message: "Unknown wallet action (use ?action=withdraw|deposit|checkout|order-prop|order-checkout)" });
    }
  } catch (e) {
    const status = e?.status || e?.statusCode || (String(e?.message || "").includes("token") ? 401 : 500);
    return res.status(status).json({ error: e?.code || "INTERNAL", message: e?.message || "server error" });
  }
}
export {
  handler as default
};
