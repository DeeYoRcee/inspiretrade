import { createRequire as __cR } from 'module';
const require = __cR(import.meta.url);
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
  get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
}) : x)(function(x) {
  if (typeof require !== "undefined") return require.apply(this, arguments);
  throw Error('Dynamic require of "' + x + '" is not supported');
});
var __esm = (fn, res) => function __init() {
  return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
};
var __commonJS = (cb, mod) => function __require2() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// shared/roles.ts
function roleAtLeast(role, minRank) {
  if (!role) return false;
  return (ROLE_RANK[role] || 0) >= minRank;
}
function can(role, action) {
  const min = ACTION_MIN_RANK[action];
  return roleAtLeast(role, min === void 0 ? 99 : min);
}
function maskEmail(email) {
  const e = String(email || "");
  if (!e || !e.includes("@")) return "hidden";
  const [local, domain] = e.split("@");
  const head = local.slice(0, 1);
  return `${head}${"*".repeat(Math.max(2, Math.min(8, local.length - 1)))}@${domain}`;
}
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
var ROLE_RANK, ADMIN_ROLES, ACTION_MIN_RANK, PLATFORM_SETTINGS_DEFAULTS, num, optNum, KNOWN_LEVERAGES;
var init_roles = __esm({
  "shared/roles.ts"() {
    "use strict";
    ROLE_RANK = {
      analyst: 1,
      moderator: 2,
      admin: 3,
      super_admin: 4
    };
    ADMIN_ROLES = ["analyst", "moderator", "admin", "super_admin"];
    ACTION_MIN_RANK = {
      // read-only surface — every admin role
      "users.read": 1,
      "analytics.read": 1,
      "monitor.read": 1,
      "audit.read": 1,
      "alerts.read": 1,
      "trades.read": 1,
      "settings.read": 1,
      "roles.read": 1,
      // moderator-level — account freezes + notes
      "account.suspend": 2,
      "user.note": 2,
      "alerts.manage": 2,
      // admin-level — mutations, assignments, destructive resets
      "user.suspend": 3,
      "account.assign": 3,
      "account.create": 3,
      "account.reset": 3,
      "challenge.write": 3,
      "leaderboard.toggle": 3,
      "settings.write": 3,
      "tasks.read": 1,
      "tasks.write": 3,
      // super-admin only — role management
      "roles.write": 4
    };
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
async function pushNotif(db3, uid, notifId, p) {
  const key = notifId.length > 700 ? notifId.slice(0, 700) : notifId;
  await db3.ref(`notifications/${uid}/${key}`).update(notifRecord(p)).catch(() => {
  });
}
async function pushTradeDigestNotif(db3, uid, notifId, addCount, addNetUsd, url = "/prop-firm") {
  const key = notifId.length > 700 ? notifId.slice(0, 700) : notifId;
  await db3.ref(`notifications/${uid}/${key}`).transaction((cur) => {
    const base = notifRecord({ category: "trading", title: "", body: "", url, priority: "normal" });
    const count = Math.max(0, Math.round(Number(cur?.count) || 0)) + Math.max(0, Math.round(Number(addCount) || 0));
    const net3 = r2(Number(cur?.netUsd) || 0) + r2(Number(addNetUsd) || 0);
    const sign = net3 >= 0 ? "+" : "-";
    return {
      ...base,
      count,
      netUsd: r2(net3),
      title: `${count} trade${count === 1 ? "" : "s"} closed today`,
      body: `Net PnL ${sign}$${Math.abs(net3).toFixed(2)} across ${count} closed trade${count === 1 ? "" : "s"} today (realized, prop account).`,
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
    const crypto5 = want.filter((s) => getInstrument(s)?.feed === "binance");
    const spot = want.filter((s) => GOLD_CODES[s]);
    const yahoo = want.filter((s) => {
      const inst = getInstrument(s);
      return inst && inst.feed !== "binance" && !GOLD_CODES[s];
    });
    await Promise.all([
      (async () => {
        if (!crypto5.length) return;
        const binanceSyms = crypto5.map((s) => getInstrument(s).binance);
        const futSyms = binanceSyms.filter((b) => b === "XAUUSDT" || getInstrument(b)?.underlier === "futures");
        const spotSyms = binanceSyms.filter((b) => !futSyms.includes(b));
        try {
          const byBinance = await cryptoPrices.fetchMids(futSyms, spotSyms);
          for (const s of crypto5) {
            const p = byBinance[getInstrument(s).binance];
            if (Number.isFinite(p)) {
              out[s] = { mid: p, source: "binance", live: true, time: Date.now() };
              cache3.set(s, out[s]);
            }
          }
        } catch {
          for (const s of crypto5) {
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
  return propXpForSize(size);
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
var MAX_LEVEL, STEP_CAP, ANCHOR_CUM, CUM_TABLE, FOUNDATION, PRESTIGE, LEVEL_STYLES, XP_RULES, PROP_PURCHASE_XP, REWARD_SCHEDULE_MAX_LEVEL, LEVEL_TITLES, COSMETIC_MILESTONES;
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
      ["expert", "Expert", "#a855f7", 40, void 0],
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
    XP_RULES = {
      dailyClaim: { xp: 10 },
      // daily login claim — +10 XP once per calendar day
      caseOpen: { inspire: 15, gold: 25, trading: 40 },
      // per successful case opening
      // P188 (owner) — the FIRST successful VIP purchase now grants +2000 XP
      vipFirst: { xp: 2e3 },
      referral: { xp: 20 }
      // per valid completed referral (once per referred user)
    };
    PROP_PURCHASE_XP = {
      5e3: 50,
      1e4: 100,
      25e3: 250,
      5e4: 500,
      1e5: 1e3,
      2e5: 2e3,
      25e4: 2500,
      5e5: 5e3,
      1e6: 1e4
    };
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

// shared/trader-pass.ts
function traderPassLevelForXp(xp) {
  return Math.min(TRADER_PASS_MAX_LEVEL, Math.floor(Math.max(0, Number(xp) || 0) / TRADER_PASS_XP_PER_LEVEL));
}
function traderPassSeasonForDate(now) {
  const base = new Date(TRADER_PASS_BASE_STARTS_AT);
  const date = new Date(now);
  const monthsFromBase = (date.getUTCFullYear() - base.getUTCFullYear()) * 12 + date.getUTCMonth() - base.getUTCMonth();
  const number = Math.max(1, monthsFromBase + 1);
  const monthIndex = number - 1;
  const startsAt = Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + monthIndex, 1);
  const endsAt = Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + monthIndex + 1, 1);
  return {
    id: `season-${number}`,
    number,
    name: `SEASON ${number}`,
    startsAt,
    endsAt
  };
}
function traderPassSeasonStatus(season, now) {
  if (now < season.startsAt) return "upcoming";
  if (now >= season.endsAt) return "ended";
  return "active";
}
function applyTraderPassXp(progressBySeason, season, source, eventKey, xp, now) {
  if (traderPassSeasonStatus(season, now) !== "active" || !Number.isFinite(xp) || xp <= 0) return progressBySeason;
  const previous = progressBySeason[season.id] || {
    seasonId: season.id,
    seasonName: season.name,
    startsAt: season.startsAt,
    endsAt: season.endsAt,
    seasonXp: 0,
    level: 0,
    events: {},
    notifications: {}
  };
  if (previous.events?.[eventKey]) return progressBySeason;
  const amount = Math.floor(xp);
  if (amount <= 0) return progressBySeason;
  const seasonXp = Math.max(0, Number(previous.seasonXp) || 0) + amount;
  const level = traderPassLevelForXp(seasonXp);
  const notifications = { ...previous.notifications || {} };
  const previousLevel = traderPassLevelForXp(Number(previous.seasonXp) || 0);
  for (let unlocked = previousLevel + 1; unlocked <= level; unlocked += 1) {
    notifications[String(unlocked)] = notifications[String(unlocked)] || { status: "pending", createdAt: now };
  }
  return {
    ...progressBySeason,
    [season.id]: {
      ...previous,
      seasonId: season.id,
      seasonName: season.name,
      startsAt: season.startsAt,
      endsAt: season.endsAt,
      seasonXp,
      level,
      events: { ...previous.events || {}, [eventKey]: { source, at: now, xp: amount } },
      notifications
    }
  };
}
function traderPassRewardLabel(reward) {
  if (reward.kind === "case") {
    const names = {
      trading: "Trading Case",
      inspire: "Inspire Case",
      gold: "Gold Case"
    };
    return `${reward.quantity} ${names[reward.caseType]}${reward.quantity === 1 ? "" : "s"}`;
  }
  if (reward.kind === "fragment") {
    return `1/${reward.denominator} fragment of a $${reward.accountSize.toLocaleString("en-US")} Prop Account (2-Step)`;
  }
  return `Complete $${reward.accountSize.toLocaleString("en-US")} Prop Account \u2014 2-Step (Default Rules)`;
}
var caseReward, fragmentReward, propReward, TRADER_PASS_REWARDS, TRADER_PASS_MAX_LEVEL, TRADER_PASS_XP_PER_LEVEL, TRADER_PASS_BASE_STARTS_AT;
var init_trader_pass = __esm({
  "shared/trader-pass.ts"() {
    "use strict";
    caseReward = (caseType, quantity = 1) => ({
      kind: "case",
      caseType,
      quantity
    });
    fragmentReward = (accountSize, denominator) => ({ kind: "fragment", accountSize, denominator, quantity: 1 });
    propReward = (accountSize) => ({ kind: "prop", accountSize });
    TRADER_PASS_REWARDS = [
      { level: 1, xp: 100, reward: caseReward("trading") },
      { level: 2, xp: 200, reward: caseReward("inspire") },
      { level: 3, xp: 300, reward: caseReward("gold") },
      { level: 4, xp: 400, reward: caseReward("trading") },
      { level: 5, xp: 500, reward: fragmentReward(5e3, 7) },
      { level: 6, xp: 600, reward: caseReward("inspire") },
      { level: 7, xp: 700, reward: caseReward("gold") },
      { level: 8, xp: 800, reward: caseReward("trading") },
      { level: 9, xp: 900, reward: caseReward("inspire") },
      { level: 10, xp: 1e3, reward: fragmentReward(1e4, 7) },
      { level: 11, xp: 1100, reward: caseReward("gold") },
      { level: 12, xp: 1200, reward: caseReward("trading") },
      { level: 13, xp: 1300, reward: caseReward("inspire") },
      { level: 14, xp: 1400, reward: caseReward("gold") },
      { level: 15, xp: 1500, reward: fragmentReward(25e3, 7) },
      { level: 16, xp: 1600, reward: caseReward("trading", 2) },
      { level: 17, xp: 1700, reward: caseReward("inspire", 2) },
      { level: 18, xp: 1800, reward: caseReward("gold", 2) },
      { level: 19, xp: 1900, reward: caseReward("trading", 2) },
      { level: 20, xp: 2e3, reward: fragmentReward(5e3, 8) },
      { level: 21, xp: 2100, reward: caseReward("inspire", 2) },
      { level: 22, xp: 2200, reward: caseReward("gold", 2) },
      { level: 23, xp: 2300, reward: caseReward("trading", 2) },
      { level: 24, xp: 2400, reward: caseReward("inspire", 2) },
      { level: 25, xp: 2500, reward: fragmentReward(1e4, 8) },
      { level: 26, xp: 2600, reward: caseReward("gold", 3) },
      { level: 27, xp: 2700, reward: caseReward("trading", 3) },
      { level: 28, xp: 2800, reward: caseReward("inspire", 3) },
      { level: 29, xp: 2900, reward: caseReward("gold", 3) },
      { level: 30, xp: 3e3, reward: propReward(5e3) },
      { level: 31, xp: 3100, reward: caseReward("trading", 3) },
      { level: 32, xp: 3200, reward: caseReward("inspire", 3) },
      { level: 33, xp: 3300, reward: caseReward("gold", 3) },
      { level: 34, xp: 3400, reward: caseReward("trading", 3) },
      { level: 35, xp: 3500, reward: fragmentReward(25e3, 8) },
      { level: 36, xp: 3600, reward: caseReward("inspire", 4) },
      { level: 37, xp: 3700, reward: caseReward("gold", 4) },
      { level: 38, xp: 3800, reward: caseReward("trading", 4) },
      { level: 39, xp: 3900, reward: caseReward("inspire", 4) },
      { level: 40, xp: 4e3, reward: caseReward("inspire", 10) },
      { level: 41, xp: 4100, reward: caseReward("gold", 4) },
      { level: 42, xp: 4200, reward: caseReward("trading", 4) },
      { level: 43, xp: 4300, reward: caseReward("inspire", 4) },
      { level: 44, xp: 4400, reward: caseReward("gold", 4) },
      { level: 45, xp: 4500, reward: caseReward("gold", 10) },
      { level: 46, xp: 4600, reward: caseReward("trading", 5) },
      { level: 47, xp: 4700, reward: caseReward("inspire", 5) },
      { level: 48, xp: 4800, reward: caseReward("gold", 5) },
      { level: 49, xp: 4900, reward: caseReward("trading", 5) },
      { level: 50, xp: 5e3, reward: propReward(25e3) }
    ];
    TRADER_PASS_MAX_LEVEL = 50;
    TRADER_PASS_XP_PER_LEVEL = 100;
    TRADER_PASS_BASE_STARTS_AT = Date.UTC(2027, 0, 1);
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
async function vipEntitlement(uid) {
  const { rtdb: rtdb2 } = await Promise.resolve().then(() => (init_firebase(), firebase_exports));
  const [profileSnap, adminSnap] = await Promise.all([
    rtdb2().ref(`users/${uid}/profile`).get().catch(() => null),
    rtdb2().ref(`admins/${uid}`).get().catch(() => null)
  ]);
  const profile = profileSnap?.val?.() ?? null;
  const isAdmin = (adminSnap?.val?.() ?? null) === true;
  return isAdmin || isVipActive(profile);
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

// api/_src/lib/trader-pass-xp.ts
import crypto from "crypto";
function asSeason(raw, fallback) {
  const startsAt = Number(raw?.startsAt);
  const endsAt = Number(raw?.endsAt);
  if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt) || endsAt <= startsAt) return fallback;
  return {
    id: fallback.id,
    number: fallback.number,
    name: typeof raw?.name === "string" && raw.name.trim() ? raw.name.trim().slice(0, 40) : fallback.name,
    startsAt,
    endsAt
  };
}
async function resolveTraderPassSeason(db3, now) {
  const fallback = traderPassSeasonForDate(now);
  const configured = (await db3.ref(`traderPassSeasons/${fallback.id}`).get()).val();
  return asSeason(configured, fallback);
}
function traderPassEventKey(source, refKey) {
  return crypto.createHash("sha256").update(`${source}\0${refKey}`).digest("hex");
}
async function notifyPendingTraderPassLevels(db3, uid, season, progress, now) {
  for (const [levelKey, notification] of Object.entries(progress?.notifications || {})) {
    if (notification?.status !== "pending") continue;
    const level = Number(levelKey);
    const entry = TRADER_PASS_REWARDS[level - 1];
    if (!entry) continue;
    await pushNotif(db3, uid, `traderpass_${season.id}_level_${level}`, {
      category: "levels",
      priority: "important",
      title: `TRADER PASS LEVEL ${level} UNLOCKED`,
      body: `${traderPassRewardLabel(entry.reward)} is unlocked on your Premium reward track.`,
      url: "/rewards",
      at: Number(notification.createdAt) || now
    });
  }
}
var init_trader_pass_xp = __esm({
  "api/_src/lib/trader-pass-xp.ts"() {
    "use strict";
    init_trader_pass();
    init_notify();
  }
});

// node_modules/ms/index.js
var require_ms = __commonJS({
  "node_modules/ms/index.js"(exports, module) {
    var s = 1e3;
    var m = s * 60;
    var h = m * 60;
    var d = h * 24;
    var w = d * 7;
    var y = d * 365.25;
    module.exports = function(val, options) {
      options = options || {};
      var type = typeof val;
      if (type === "string" && val.length > 0) {
        return parse(val);
      } else if (type === "number" && isFinite(val)) {
        return options.long ? fmtLong(val) : fmtShort(val);
      }
      throw new Error(
        "val is not a non-empty string or a valid number. val=" + JSON.stringify(val)
      );
    };
    function parse(str2) {
      str2 = String(str2);
      if (str2.length > 100) {
        return;
      }
      var match = /^(-?(?:\d+)?\.?\d+) *(milliseconds?|msecs?|ms|seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|w|years?|yrs?|y)?$/i.exec(
        str2
      );
      if (!match) {
        return;
      }
      var n = parseFloat(match[1]);
      var type = (match[2] || "ms").toLowerCase();
      switch (type) {
        case "years":
        case "year":
        case "yrs":
        case "yr":
        case "y":
          return n * y;
        case "weeks":
        case "week":
        case "w":
          return n * w;
        case "days":
        case "day":
        case "d":
          return n * d;
        case "hours":
        case "hour":
        case "hrs":
        case "hr":
        case "h":
          return n * h;
        case "minutes":
        case "minute":
        case "mins":
        case "min":
        case "m":
          return n * m;
        case "seconds":
        case "second":
        case "secs":
        case "sec":
        case "s":
          return n * s;
        case "milliseconds":
        case "millisecond":
        case "msecs":
        case "msec":
        case "ms":
          return n;
        default:
          return void 0;
      }
    }
    function fmtShort(ms) {
      var msAbs = Math.abs(ms);
      if (msAbs >= d) {
        return Math.round(ms / d) + "d";
      }
      if (msAbs >= h) {
        return Math.round(ms / h) + "h";
      }
      if (msAbs >= m) {
        return Math.round(ms / m) + "m";
      }
      if (msAbs >= s) {
        return Math.round(ms / s) + "s";
      }
      return ms + "ms";
    }
    function fmtLong(ms) {
      var msAbs = Math.abs(ms);
      if (msAbs >= d) {
        return plural(ms, msAbs, d, "day");
      }
      if (msAbs >= h) {
        return plural(ms, msAbs, h, "hour");
      }
      if (msAbs >= m) {
        return plural(ms, msAbs, m, "minute");
      }
      if (msAbs >= s) {
        return plural(ms, msAbs, s, "second");
      }
      return ms + " ms";
    }
    function plural(ms, msAbs, n, name) {
      var isPlural = msAbs >= n * 1.5;
      return Math.round(ms / n) + " " + name + (isPlural ? "s" : "");
    }
  }
});

// node_modules/debug/src/common.js
var require_common = __commonJS({
  "node_modules/debug/src/common.js"(exports, module) {
    function setup(env) {
      createDebug3.debug = createDebug3;
      createDebug3.default = createDebug3;
      createDebug3.coerce = coerce;
      createDebug3.disable = disable;
      createDebug3.enable = enable;
      createDebug3.enabled = enabled;
      createDebug3.humanize = require_ms();
      createDebug3.destroy = destroy;
      Object.keys(env).forEach((key) => {
        createDebug3[key] = env[key];
      });
      createDebug3.names = [];
      createDebug3.skips = [];
      createDebug3.formatters = {};
      function selectColor(namespace) {
        let hash = 0;
        for (let i = 0; i < namespace.length; i++) {
          hash = (hash << 5) - hash + namespace.charCodeAt(i);
          hash |= 0;
        }
        return createDebug3.colors[Math.abs(hash) % createDebug3.colors.length];
      }
      createDebug3.selectColor = selectColor;
      function createDebug3(namespace) {
        let prevTime;
        let enableOverride = null;
        let namespacesCache;
        let enabledCache;
        function debug3(...args) {
          if (!debug3.enabled) {
            return;
          }
          const self = debug3;
          const curr = Number(/* @__PURE__ */ new Date());
          const ms = curr - (prevTime || curr);
          self.diff = ms;
          self.prev = prevTime;
          self.curr = curr;
          prevTime = curr;
          args[0] = createDebug3.coerce(args[0]);
          if (typeof args[0] !== "string") {
            args.unshift("%O");
          }
          let index = 0;
          args[0] = args[0].replace(/%([a-zA-Z%])/g, (match, format) => {
            if (match === "%%") {
              return "%";
            }
            index++;
            const formatter = createDebug3.formatters[format];
            if (typeof formatter === "function") {
              const val = args[index];
              match = formatter.call(self, val);
              args.splice(index, 1);
              index--;
            }
            return match;
          });
          createDebug3.formatArgs.call(self, args);
          const logFn = self.log || createDebug3.log;
          logFn.apply(self, args);
        }
        debug3.namespace = namespace;
        debug3.useColors = createDebug3.useColors();
        debug3.color = createDebug3.selectColor(namespace);
        debug3.extend = extend;
        debug3.destroy = createDebug3.destroy;
        Object.defineProperty(debug3, "enabled", {
          enumerable: true,
          configurable: false,
          get: () => {
            if (enableOverride !== null) {
              return enableOverride;
            }
            if (namespacesCache !== createDebug3.namespaces) {
              namespacesCache = createDebug3.namespaces;
              enabledCache = createDebug3.enabled(namespace);
            }
            return enabledCache;
          },
          set: (v) => {
            enableOverride = v;
          }
        });
        if (typeof createDebug3.init === "function") {
          createDebug3.init(debug3);
        }
        return debug3;
      }
      function extend(namespace, delimiter) {
        const newDebug = createDebug3(this.namespace + (typeof delimiter === "undefined" ? ":" : delimiter) + namespace);
        newDebug.log = this.log;
        return newDebug;
      }
      function enable(namespaces) {
        createDebug3.save(namespaces);
        createDebug3.namespaces = namespaces;
        createDebug3.names = [];
        createDebug3.skips = [];
        const split = (typeof namespaces === "string" ? namespaces : "").trim().replace(/\s+/g, ",").split(",").filter(Boolean);
        for (const ns of split) {
          if (ns[0] === "-") {
            createDebug3.skips.push(ns.slice(1));
          } else {
            createDebug3.names.push(ns);
          }
        }
      }
      function matchesTemplate(search, template) {
        let searchIndex = 0;
        let templateIndex = 0;
        let starIndex = -1;
        let matchIndex = 0;
        while (searchIndex < search.length) {
          if (templateIndex < template.length && (template[templateIndex] === search[searchIndex] || template[templateIndex] === "*")) {
            if (template[templateIndex] === "*") {
              starIndex = templateIndex;
              matchIndex = searchIndex;
              templateIndex++;
            } else {
              searchIndex++;
              templateIndex++;
            }
          } else if (starIndex !== -1) {
            templateIndex = starIndex + 1;
            matchIndex++;
            searchIndex = matchIndex;
          } else {
            return false;
          }
        }
        while (templateIndex < template.length && template[templateIndex] === "*") {
          templateIndex++;
        }
        return templateIndex === template.length;
      }
      function disable() {
        const namespaces = [
          ...createDebug3.names,
          ...createDebug3.skips.map((namespace) => "-" + namespace)
        ].join(",");
        createDebug3.enable("");
        return namespaces;
      }
      function enabled(name) {
        for (const skip of createDebug3.skips) {
          if (matchesTemplate(name, skip)) {
            return false;
          }
        }
        for (const ns of createDebug3.names) {
          if (matchesTemplate(name, ns)) {
            return true;
          }
        }
        return false;
      }
      function coerce(val) {
        if (val instanceof Error) {
          return val.stack || val.message;
        }
        return val;
      }
      function destroy() {
        console.warn("Instance method `debug.destroy()` is deprecated and no longer does anything. It will be removed in the next major version of `debug`.");
      }
      createDebug3.enable(createDebug3.load());
      return createDebug3;
    }
    module.exports = setup;
  }
});

// node_modules/debug/src/browser.js
var require_browser = __commonJS({
  "node_modules/debug/src/browser.js"(exports, module) {
    exports.formatArgs = formatArgs;
    exports.save = save;
    exports.load = load;
    exports.useColors = useColors;
    exports.storage = localstorage();
    exports.destroy = /* @__PURE__ */ (() => {
      let warned = false;
      return () => {
        if (!warned) {
          warned = true;
          console.warn("Instance method `debug.destroy()` is deprecated and no longer does anything. It will be removed in the next major version of `debug`.");
        }
      };
    })();
    exports.colors = [
      "#0000CC",
      "#0000FF",
      "#0033CC",
      "#0033FF",
      "#0066CC",
      "#0066FF",
      "#0099CC",
      "#0099FF",
      "#00CC00",
      "#00CC33",
      "#00CC66",
      "#00CC99",
      "#00CCCC",
      "#00CCFF",
      "#3300CC",
      "#3300FF",
      "#3333CC",
      "#3333FF",
      "#3366CC",
      "#3366FF",
      "#3399CC",
      "#3399FF",
      "#33CC00",
      "#33CC33",
      "#33CC66",
      "#33CC99",
      "#33CCCC",
      "#33CCFF",
      "#6600CC",
      "#6600FF",
      "#6633CC",
      "#6633FF",
      "#66CC00",
      "#66CC33",
      "#9900CC",
      "#9900FF",
      "#9933CC",
      "#9933FF",
      "#99CC00",
      "#99CC33",
      "#CC0000",
      "#CC0033",
      "#CC0066",
      "#CC0099",
      "#CC00CC",
      "#CC00FF",
      "#CC3300",
      "#CC3333",
      "#CC3366",
      "#CC3399",
      "#CC33CC",
      "#CC33FF",
      "#CC6600",
      "#CC6633",
      "#CC9900",
      "#CC9933",
      "#CCCC00",
      "#CCCC33",
      "#FF0000",
      "#FF0033",
      "#FF0066",
      "#FF0099",
      "#FF00CC",
      "#FF00FF",
      "#FF3300",
      "#FF3333",
      "#FF3366",
      "#FF3399",
      "#FF33CC",
      "#FF33FF",
      "#FF6600",
      "#FF6633",
      "#FF9900",
      "#FF9933",
      "#FFCC00",
      "#FFCC33"
    ];
    function useColors() {
      if (typeof window !== "undefined" && window.process && (window.process.type === "renderer" || window.process.__nwjs)) {
        return true;
      }
      if (typeof navigator !== "undefined" && navigator.userAgent && navigator.userAgent.toLowerCase().match(/(edge|trident)\/(\d+)/)) {
        return false;
      }
      let m;
      return typeof document !== "undefined" && document.documentElement && document.documentElement.style && document.documentElement.style.WebkitAppearance || // Is firebug? http://stackoverflow.com/a/398120/376773
      typeof window !== "undefined" && window.console && (window.console.firebug || window.console.exception && window.console.table) || // Is firefox >= v31?
      // https://developer.mozilla.org/en-US/docs/Tools/Web_Console#Styling_messages
      typeof navigator !== "undefined" && navigator.userAgent && (m = navigator.userAgent.toLowerCase().match(/firefox\/(\d+)/)) && parseInt(m[1], 10) >= 31 || // Double check webkit in userAgent just in case we are in a worker
      typeof navigator !== "undefined" && navigator.userAgent && navigator.userAgent.toLowerCase().match(/applewebkit\/(\d+)/);
    }
    function formatArgs(args) {
      args[0] = (this.useColors ? "%c" : "") + this.namespace + (this.useColors ? " %c" : " ") + args[0] + (this.useColors ? "%c " : " ") + "+" + module.exports.humanize(this.diff);
      if (!this.useColors) {
        return;
      }
      const c = "color: " + this.color;
      args.splice(1, 0, c, "color: inherit");
      let index = 0;
      let lastC = 0;
      args[0].replace(/%[a-zA-Z%]/g, (match) => {
        if (match === "%%") {
          return;
        }
        index++;
        if (match === "%c") {
          lastC = index;
        }
      });
      args.splice(lastC, 0, c);
    }
    exports.log = console.debug || console.log || (() => {
    });
    function save(namespaces) {
      try {
        if (namespaces) {
          exports.storage.setItem("debug", namespaces);
        } else {
          exports.storage.removeItem("debug");
        }
      } catch (error) {
      }
    }
    function load() {
      let r;
      try {
        r = exports.storage.getItem("debug") || exports.storage.getItem("DEBUG");
      } catch (error) {
      }
      if (!r && typeof process !== "undefined" && "env" in process) {
        r = process.env.DEBUG;
      }
      return r;
    }
    function localstorage() {
      try {
        return localStorage;
      } catch (error) {
      }
    }
    module.exports = require_common()(exports);
    var { formatters } = module.exports;
    formatters.j = function(v) {
      try {
        return JSON.stringify(v);
      } catch (error) {
        return "[UnexpectedJSONParseError]: " + error.message;
      }
    };
  }
});

// node_modules/debug/src/node.js
var require_node = __commonJS({
  "node_modules/debug/src/node.js"(exports, module) {
    var tty = __require("tty");
    var util = __require("util");
    exports.init = init;
    exports.log = log;
    exports.formatArgs = formatArgs;
    exports.save = save;
    exports.load = load;
    exports.useColors = useColors;
    exports.destroy = util.deprecate(
      () => {
      },
      "Instance method `debug.destroy()` is deprecated and no longer does anything. It will be removed in the next major version of `debug`."
    );
    exports.colors = [6, 2, 3, 4, 5, 1];
    try {
      const supportsColor = __require("supports-color");
      if (supportsColor && (supportsColor.stderr || supportsColor).level >= 2) {
        exports.colors = [
          20,
          21,
          26,
          27,
          32,
          33,
          38,
          39,
          40,
          41,
          42,
          43,
          44,
          45,
          56,
          57,
          62,
          63,
          68,
          69,
          74,
          75,
          76,
          77,
          78,
          79,
          80,
          81,
          92,
          93,
          98,
          99,
          112,
          113,
          128,
          129,
          134,
          135,
          148,
          149,
          160,
          161,
          162,
          163,
          164,
          165,
          166,
          167,
          168,
          169,
          170,
          171,
          172,
          173,
          178,
          179,
          184,
          185,
          196,
          197,
          198,
          199,
          200,
          201,
          202,
          203,
          204,
          205,
          206,
          207,
          208,
          209,
          214,
          215,
          220,
          221
        ];
      }
    } catch (error) {
    }
    exports.inspectOpts = Object.keys(process.env).filter((key) => {
      return /^debug_/i.test(key);
    }).reduce((obj, key) => {
      const prop = key.substring(6).toLowerCase().replace(/_([a-z])/g, (_, k) => {
        return k.toUpperCase();
      });
      let val = process.env[key];
      if (/^(yes|on|true|enabled)$/i.test(val)) {
        val = true;
      } else if (/^(no|off|false|disabled)$/i.test(val)) {
        val = false;
      } else if (val === "null") {
        val = null;
      } else {
        val = Number(val);
      }
      obj[prop] = val;
      return obj;
    }, {});
    function useColors() {
      return "colors" in exports.inspectOpts ? Boolean(exports.inspectOpts.colors) : tty.isatty(process.stderr.fd);
    }
    function formatArgs(args) {
      const { namespace: name, useColors: useColors2 } = this;
      if (useColors2) {
        const c = this.color;
        const colorCode = "\x1B[3" + (c < 8 ? c : "8;5;" + c);
        const prefix = `  ${colorCode};1m${name} \x1B[0m`;
        args[0] = prefix + args[0].split("\n").join("\n" + prefix);
        args.push(colorCode + "m+" + module.exports.humanize(this.diff) + "\x1B[0m");
      } else {
        args[0] = getDate() + name + " " + args[0];
      }
    }
    function getDate() {
      if (exports.inspectOpts.hideDate) {
        return "";
      }
      return (/* @__PURE__ */ new Date()).toISOString() + " ";
    }
    function log(...args) {
      return process.stderr.write(util.formatWithOptions(exports.inspectOpts, ...args) + "\n");
    }
    function save(namespaces) {
      if (namespaces) {
        process.env.DEBUG = namespaces;
      } else {
        delete process.env.DEBUG;
      }
    }
    function load() {
      return process.env.DEBUG;
    }
    function init(debug3) {
      debug3.inspectOpts = {};
      const keys = Object.keys(exports.inspectOpts);
      for (let i = 0; i < keys.length; i++) {
        debug3.inspectOpts[keys[i]] = exports.inspectOpts[keys[i]];
      }
    }
    module.exports = require_common()(exports);
    var { formatters } = module.exports;
    formatters.o = function(v) {
      this.inspectOpts.colors = this.useColors;
      return util.inspect(v, this.inspectOpts).split("\n").map((str2) => str2.trim()).join(" ");
    };
    formatters.O = function(v) {
      this.inspectOpts.colors = this.useColors;
      return util.inspect(v, this.inspectOpts);
    };
  }
});

// node_modules/debug/src/index.js
var require_src = __commonJS({
  "node_modules/debug/src/index.js"(exports, module) {
    if (typeof process === "undefined" || process.type === "renderer" || process.browser === true || process.__nwjs) {
      module.exports = require_browser();
    } else {
      module.exports = require_node();
    }
  }
});

// node_modules/agent-base/dist/helpers.js
var init_helpers = __esm({
  "node_modules/agent-base/dist/helpers.js"() {
  }
});

// node_modules/agent-base/dist/index.js
import * as net from "net";
import * as http from "http";
import { Agent as HttpsAgent } from "https";
var INTERNAL, Agent2;
var init_dist = __esm({
  "node_modules/agent-base/dist/index.js"() {
    init_helpers();
    INTERNAL = Symbol("AgentBaseInternalState");
    Agent2 = class extends http.Agent {
      constructor(opts) {
        super(opts);
        this[INTERNAL] = {};
      }
      /**
       * Determine whether this is an `http` or `https` request.
       */
      isSecureEndpoint(options) {
        if (options) {
          if (typeof options.secureEndpoint === "boolean") {
            return options.secureEndpoint;
          }
          if (typeof options.protocol === "string") {
            return options.protocol === "https:";
          }
        }
        const { stack } = new Error();
        if (typeof stack !== "string")
          return false;
        return stack.split("\n").some((l) => l.indexOf("(https.js:") !== -1 || l.indexOf("node:https:") !== -1);
      }
      // In order to support async signatures in `connect()` and Node's native
      // connection pooling in `http.Agent`, the array of sockets for each origin
      // has to be updated synchronously. This is so the length of the array is
      // accurate when `addRequest()` is next called. We achieve this by creating a
      // fake socket and adding it to `sockets[origin]` and incrementing
      // `totalSocketCount`.
      incrementSockets(name) {
        if (this.maxSockets === Infinity && this.maxTotalSockets === Infinity) {
          return null;
        }
        if (!this.sockets[name]) {
          this.sockets[name] = [];
        }
        const fakeSocket = new net.Socket({ writable: false });
        this.sockets[name].push(fakeSocket);
        this.totalSocketCount++;
        return fakeSocket;
      }
      decrementSockets(name, socket) {
        if (!this.sockets[name] || socket === null) {
          return;
        }
        const sockets = this.sockets[name];
        const index = sockets.indexOf(socket);
        if (index !== -1) {
          sockets.splice(index, 1);
          this.totalSocketCount--;
          if (sockets.length === 0) {
            delete this.sockets[name];
          }
        }
      }
      // In order to properly update the socket pool, we need to call `getName()` on
      // the core `https.Agent` if it is a secureEndpoint.
      getName(options) {
        const secureEndpoint = this.isSecureEndpoint(options);
        if (secureEndpoint) {
          return HttpsAgent.prototype.getName.call(this, options);
        }
        return super.getName(options);
      }
      createSocket(req, options, cb) {
        const connectOpts = {
          ...options,
          secureEndpoint: this.isSecureEndpoint(options)
        };
        const name = this.getName(connectOpts);
        const fakeSocket = this.incrementSockets(name);
        Promise.resolve().then(() => this.connect(req, connectOpts)).then((socket) => {
          this.decrementSockets(name, fakeSocket);
          if (typeof socket.addRequest === "function") {
            try {
              return socket.addRequest(req, connectOpts);
            } catch (err) {
              return cb(err);
            }
          }
          this[INTERNAL].currentSocket = socket;
          super.createSocket(req, options, cb);
        }, (err) => {
          this.decrementSockets(name, fakeSocket);
          cb(err);
        });
      }
      createConnection() {
        const socket = this[INTERNAL].currentSocket;
        this[INTERNAL].currentSocket = void 0;
        if (!socket) {
          throw new Error("No socket was returned in the `connect()` function");
        }
        return socket;
      }
      get defaultPort() {
        return this[INTERNAL].defaultPort ?? (this.protocol === "https:" ? 443 : 80);
      }
      set defaultPort(v) {
        if (this[INTERNAL]) {
          this[INTERNAL].defaultPort = v;
        }
      }
      get protocol() {
        return this[INTERNAL].protocol ?? (this.isSecureEndpoint() ? "https:" : "http:");
      }
      set protocol(v) {
        if (this[INTERNAL]) {
          this[INTERNAL].protocol = v;
        }
      }
    };
  }
});

// node_modules/https-proxy-agent/dist/parse-proxy-response.js
function parseProxyResponse(socket) {
  return new Promise((resolve, reject) => {
    let buffersLength = 0;
    const buffers = [];
    function read() {
      const b = socket.read();
      if (b)
        ondata(b);
      else
        socket.once("readable", read);
    }
    function cleanup() {
      socket.removeListener("end", onend);
      socket.removeListener("error", onerror);
      socket.removeListener("readable", read);
    }
    function onend() {
      cleanup();
      debug("onend");
      reject(new Error("Proxy connection ended before receiving CONNECT response"));
    }
    function onerror(err) {
      cleanup();
      debug("onerror %o", err);
      reject(err);
    }
    function ondata(b) {
      buffers.push(b);
      buffersLength += b.length;
      const buffered = Buffer.concat(buffers, buffersLength);
      const endOfHeaders = buffered.indexOf("\r\n\r\n");
      if (endOfHeaders === -1) {
        debug("have not received end of HTTP headers yet...");
        read();
        return;
      }
      const headerParts = buffered.slice(0, endOfHeaders).toString("ascii").split("\r\n");
      const firstLine = headerParts.shift();
      if (!firstLine) {
        socket.destroy();
        return reject(new Error("No header received from proxy CONNECT response"));
      }
      const firstLineParts = firstLine.split(" ");
      const statusCode = +firstLineParts[1];
      const statusText = firstLineParts.slice(2).join(" ");
      const headers = {};
      for (const header of headerParts) {
        if (!header)
          continue;
        const firstColon = header.indexOf(":");
        if (firstColon === -1) {
          socket.destroy();
          return reject(new Error(`Invalid header from proxy CONNECT response: "${header}"`));
        }
        const key = header.slice(0, firstColon).toLowerCase();
        const value = header.slice(firstColon + 1).trimStart();
        const current = headers[key];
        if (typeof current === "string") {
          headers[key] = [current, value];
        } else if (Array.isArray(current)) {
          current.push(value);
        } else {
          headers[key] = value;
        }
      }
      debug("got proxy server response: %o %o", firstLine, headers);
      cleanup();
      resolve({
        connect: {
          statusCode,
          statusText,
          headers
        },
        buffered
      });
    }
    socket.on("error", onerror);
    socket.on("end", onend);
    read();
  });
}
var import_debug, debug;
var init_parse_proxy_response = __esm({
  "node_modules/https-proxy-agent/dist/parse-proxy-response.js"() {
    import_debug = __toESM(require_src(), 1);
    debug = (0, import_debug.default)("https-proxy-agent:parse-proxy-response");
  }
});

// node_modules/proxy-agent-negotiate/dist/index.js
function createNegotiateAuth() {
  return async ({ response, scheme }) => {
    if (scheme.toLowerCase() !== "negotiate") {
      throw new Error(`Expected Negotiate scheme but got "${scheme}"`);
    }
    let kerberos;
    try {
      kerberos = await import("kerberos");
    } catch {
      throw new Error('The "kerberos" package is required for Negotiate proxy authentication. Install it with: npm install kerberos');
    }
    const proxyAuthenticate = response.headers["proxy-authenticate"] || "";
    const challengeHeader = Array.isArray(proxyAuthenticate) ? proxyAuthenticate[0] : proxyAuthenticate;
    const serverToken = typeof challengeHeader === "string" && challengeHeader.includes(" ") ? challengeHeader.split(" ").slice(1).join(" ") : void 0;
    const client = await kerberos.initializeClient("HTTP@proxy", {
      mechOID: kerberos.GSS_MECH_OID_SPNEGO
    });
    const token = await client.step(serverToken || "");
    if (!token) {
      throw new Error("Kerberos client.step() returned no token");
    }
    return {
      headers: {
        "Proxy-Authorization": `Negotiate ${token}`
      }
    };
  };
}
var init_dist2 = __esm({
  "node_modules/proxy-agent-negotiate/dist/index.js"() {
  }
});

// node_modules/https-proxy-agent/dist/index.js
import * as net2 from "net";
import * as tls from "tls";
import assert from "assert";
import { URL as URL2 } from "url";
function resume(socket) {
  setImmediate(() => {
    socket.resume();
  });
}
function omit(obj, ...keys) {
  const ret = {};
  let key;
  for (key in obj) {
    if (!keys.includes(key)) {
      ret[key] = obj[key];
    }
  }
  return ret;
}
var import_debug2, debug2, setServernameFromNonIpHost, HttpsProxyAgent;
var init_dist3 = __esm({
  "node_modules/https-proxy-agent/dist/index.js"() {
    import_debug2 = __toESM(require_src(), 1);
    init_dist();
    init_parse_proxy_response();
    init_dist2();
    debug2 = (0, import_debug2.default)("https-proxy-agent");
    setServernameFromNonIpHost = (options) => {
      if (options.servername === void 0 && options.host && !net2.isIP(options.host)) {
        return {
          ...options,
          servername: options.host
        };
      }
      return options;
    };
    HttpsProxyAgent = class extends Agent2 {
      constructor(proxy, opts) {
        super(opts);
        this.options = { path: void 0 };
        this.proxy = typeof proxy === "string" ? new URL2(proxy) : proxy;
        this.proxyHeaders = opts?.headers ?? {};
        debug2("Creating new HttpsProxyAgent instance: %o", this.proxy.href);
        if (opts?.negotiate) {
          this.onProxyAuth = createNegotiateAuth();
        } else if (opts?.onProxyAuth) {
          this.onProxyAuth = opts.onProxyAuth;
        }
        const host = (this.proxy.hostname || this.proxy.host).replace(/^\[|\]$/g, "");
        const port = this.proxy.port ? parseInt(this.proxy.port, 10) : this.proxy.protocol === "https:" ? 443 : 80;
        this.connectOpts = {
          // Attempt to negotiate http/1.1 for proxy servers that support http/2
          ALPNProtocols: ["http/1.1"],
          ...opts ? omit(opts, "headers", "onProxyAuth", "negotiate") : null,
          host,
          port
        };
      }
      /**
       * Called when the node-core HTTP client library is creating a
       * new HTTP request.
       */
      async connect(req, opts) {
        const { proxy } = this;
        if (!opts.host) {
          throw new TypeError('No "host" provided');
        }
        let socket;
        if (proxy.protocol === "https:") {
          debug2("Creating `tls.Socket`: %o", this.connectOpts);
          socket = tls.connect(setServernameFromNonIpHost(this.connectOpts));
        } else {
          debug2("Creating `net.Socket`: %o", this.connectOpts);
          socket = net2.connect(this.connectOpts);
        }
        const headers = typeof this.proxyHeaders === "function" ? this.proxyHeaders() : { ...this.proxyHeaders };
        const host = net2.isIPv6(opts.host) ? `[${opts.host}]` : opts.host;
        let payload = `CONNECT ${host}:${opts.port} HTTP/1.1\r
`;
        if (proxy.username || proxy.password) {
          const auth = `${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`;
          headers["Proxy-Authorization"] = `Basic ${Buffer.from(auth).toString("base64")}`;
        }
        headers.Host = `${host}:${opts.port}`;
        if (!headers["Proxy-Connection"]) {
          headers["Proxy-Connection"] = this.keepAlive ? "Keep-Alive" : "close";
        }
        for (const name of Object.keys(headers)) {
          payload += `${name}: ${headers[name]}\r
`;
        }
        const proxyResponsePromise = parseProxyResponse(socket);
        socket.write(`${payload}\r
`);
        const { connect: connect3, buffered } = await proxyResponsePromise;
        req.emit("proxyConnect", connect3);
        this.emit("proxyConnect", connect3, req);
        req.emit("proxy", { proxy: this.proxy.href, socket });
        if (connect3.statusCode === 200) {
          req.once("socket", resume);
          if (opts.secureEndpoint) {
            debug2("Upgrading socket connection to TLS");
            return tls.connect({
              ...omit(setServernameFromNonIpHost(opts), "host", "path", "port"),
              socket
            });
          }
          return socket;
        }
        if (connect3.statusCode === 407 && this.onProxyAuth) {
          debug2("Got 407 response, invoking onProxyAuth callback");
          socket.destroy();
          const proxyAuthenticate = connect3.headers["proxy-authenticate"] || "";
          const scheme = Array.isArray(proxyAuthenticate) ? proxyAuthenticate[0].split(/\s/)[0] : proxyAuthenticate.split(/\s/)[0];
          const authResponse = await this.onProxyAuth({
            response: connect3,
            scheme
          });
          return this._connectWithAuth(req, opts, authResponse.headers);
        }
        socket.destroy();
        const fakeSocket = new net2.Socket({ writable: false });
        fakeSocket.readable = true;
        req.once("socket", (s) => {
          debug2("Replaying proxy buffer for failed request");
          assert(s.listenerCount("data") > 0);
          s.push(buffered);
          s.push(null);
        });
        return fakeSocket;
      }
      /**
       * Retry a CONNECT request with additional auth headers.
       */
      async _connectWithAuth(req, opts, authHeaders) {
        const { proxy } = this;
        let socket;
        if (proxy.protocol === "https:") {
          socket = tls.connect(setServernameFromNonIpHost(this.connectOpts));
        } else {
          socket = net2.connect(this.connectOpts);
        }
        const headers = typeof this.proxyHeaders === "function" ? this.proxyHeaders() : { ...this.proxyHeaders };
        const host = net2.isIPv6(opts.host) ? `[${opts.host}]` : opts.host;
        let payload = `CONNECT ${host}:${opts.port} HTTP/1.1\r
`;
        if (proxy.username || proxy.password) {
          const auth = `${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`;
          headers["Proxy-Authorization"] = `Basic ${Buffer.from(auth).toString("base64")}`;
        }
        Object.assign(headers, authHeaders);
        headers.Host = `${host}:${opts.port}`;
        if (!headers["Proxy-Connection"]) {
          headers["Proxy-Connection"] = this.keepAlive ? "Keep-Alive" : "close";
        }
        for (const name of Object.keys(headers)) {
          payload += `${name}: ${headers[name]}\r
`;
        }
        const proxyResponsePromise = parseProxyResponse(socket);
        socket.write(`${payload}\r
`);
        const { connect: connect3 } = await proxyResponsePromise;
        req.emit("proxyConnect", connect3);
        this.emit("proxyConnect", connect3, req);
        if (connect3.statusCode === 200) {
          req.once("socket", resume);
          if (opts.secureEndpoint) {
            debug2("Upgrading socket connection to TLS");
            return tls.connect({
              ...omit(setServernameFromNonIpHost(opts), "host", "path", "port"),
              socket
            });
          }
          return socket;
        }
        socket.destroy();
        throw new Error(`Proxy authentication failed with status ${connect3.statusCode} after retry`);
      }
    };
    HttpsProxyAgent.protocols = ["http", "https"];
  }
});

// node_modules/web-push/src/web-push-error.js
var WebPushError;
var init_web_push_error = __esm({
  "node_modules/web-push/src/web-push-error.js"() {
    WebPushError = class extends Error {
      constructor(message, statusCode, headers, body, endpoint) {
        super(message);
        this.name = "WebPushError";
        this.statusCode = statusCode;
        this.headers = headers;
        this.body = body;
        this.endpoint = endpoint;
      }
    };
  }
});

// node_modules/bn.js/lib/bn.js
var require_bn = __commonJS({
  "node_modules/bn.js/lib/bn.js"(exports, module) {
    (function(module2, exports2) {
      "use strict";
      function assert2(val, msg) {
        if (!val) throw new Error(msg || "Assertion failed");
      }
      function inherits(ctor, superCtor) {
        ctor.super_ = superCtor;
        var TempCtor = function() {
        };
        TempCtor.prototype = superCtor.prototype;
        ctor.prototype = new TempCtor();
        ctor.prototype.constructor = ctor;
      }
      function BN(number, base, endian) {
        if (BN.isBN(number)) {
          return number;
        }
        this.negative = 0;
        this.words = null;
        this.length = 0;
        this.red = null;
        if (number !== null) {
          if (base === "le" || base === "be") {
            endian = base;
            base = 10;
          }
          this._init(number || 0, base || 10, endian || "be");
        }
      }
      if (typeof module2 === "object") {
        module2.exports = BN;
      } else {
        exports2.BN = BN;
      }
      BN.BN = BN;
      BN.wordSize = 26;
      var Buffer2;
      try {
        if (typeof window !== "undefined" && typeof window.Buffer !== "undefined") {
          Buffer2 = window.Buffer;
        } else {
          Buffer2 = __require("buffer").Buffer;
        }
      } catch (e) {
      }
      BN.isBN = function isBN(num2) {
        if (num2 instanceof BN) {
          return true;
        }
        return num2 !== null && typeof num2 === "object" && num2.constructor.wordSize === BN.wordSize && Array.isArray(num2.words);
      };
      BN.max = function max(left, right) {
        if (left.cmp(right) > 0) return left;
        return right;
      };
      BN.min = function min(left, right) {
        if (left.cmp(right) < 0) return left;
        return right;
      };
      BN.prototype._init = function init(number, base, endian) {
        if (typeof number === "number") {
          return this._initNumber(number, base, endian);
        }
        if (typeof number === "object") {
          return this._initArray(number, base, endian);
        }
        if (base === "hex") {
          base = 16;
        }
        assert2(base === (base | 0) && base >= 2 && base <= 36);
        number = number.toString().replace(/\s+/g, "");
        var start = 0;
        if (number[0] === "-") {
          start++;
          this.negative = 1;
        }
        if (start < number.length) {
          if (base === 16) {
            this._parseHex(number, start, endian);
          } else {
            this._parseBase(number, base, start);
            if (endian === "le") {
              this._initArray(this.toArray(), base, endian);
            }
          }
        }
      };
      BN.prototype._initNumber = function _initNumber(number, base, endian) {
        if (number < 0) {
          this.negative = 1;
          number = -number;
        }
        if (number < 67108864) {
          this.words = [number & 67108863];
          this.length = 1;
        } else if (number < 4503599627370496) {
          this.words = [
            number & 67108863,
            number / 67108864 & 67108863
          ];
          this.length = 2;
        } else {
          assert2(number < 9007199254740992);
          this.words = [
            number & 67108863,
            number / 67108864 & 67108863,
            1
          ];
          this.length = 3;
        }
        if (endian !== "le") return;
        this._initArray(this.toArray(), base, endian);
      };
      BN.prototype._initArray = function _initArray(number, base, endian) {
        assert2(typeof number.length === "number");
        if (number.length <= 0) {
          this.words = [0];
          this.length = 1;
          return this;
        }
        this.length = Math.ceil(number.length / 3);
        this.words = new Array(this.length);
        for (var i = 0; i < this.length; i++) {
          this.words[i] = 0;
        }
        var j, w;
        var off = 0;
        if (endian === "be") {
          for (i = number.length - 1, j = 0; i >= 0; i -= 3) {
            w = number[i] | number[i - 1] << 8 | number[i - 2] << 16;
            this.words[j] |= w << off & 67108863;
            this.words[j + 1] = w >>> 26 - off & 67108863;
            off += 24;
            if (off >= 26) {
              off -= 26;
              j++;
            }
          }
        } else if (endian === "le") {
          for (i = 0, j = 0; i < number.length; i += 3) {
            w = number[i] | number[i + 1] << 8 | number[i + 2] << 16;
            this.words[j] |= w << off & 67108863;
            this.words[j + 1] = w >>> 26 - off & 67108863;
            off += 24;
            if (off >= 26) {
              off -= 26;
              j++;
            }
          }
        }
        return this.strip();
      };
      function parseHex4Bits(string, index) {
        var c = string.charCodeAt(index);
        if (c >= 65 && c <= 70) {
          return c - 55;
        } else if (c >= 97 && c <= 102) {
          return c - 87;
        } else {
          return c - 48 & 15;
        }
      }
      function parseHexByte(string, lowerBound, index) {
        var r = parseHex4Bits(string, index);
        if (index - 1 >= lowerBound) {
          r |= parseHex4Bits(string, index - 1) << 4;
        }
        return r;
      }
      BN.prototype._parseHex = function _parseHex(number, start, endian) {
        this.length = Math.ceil((number.length - start) / 6);
        this.words = new Array(this.length);
        for (var i = 0; i < this.length; i++) {
          this.words[i] = 0;
        }
        var off = 0;
        var j = 0;
        var w;
        if (endian === "be") {
          for (i = number.length - 1; i >= start; i -= 2) {
            w = parseHexByte(number, start, i) << off;
            this.words[j] |= w & 67108863;
            if (off >= 18) {
              off -= 18;
              j += 1;
              this.words[j] |= w >>> 26;
            } else {
              off += 8;
            }
          }
        } else {
          var parseLength = number.length - start;
          for (i = parseLength % 2 === 0 ? start + 1 : start; i < number.length; i += 2) {
            w = parseHexByte(number, start, i) << off;
            this.words[j] |= w & 67108863;
            if (off >= 18) {
              off -= 18;
              j += 1;
              this.words[j] |= w >>> 26;
            } else {
              off += 8;
            }
          }
        }
        this.strip();
      };
      function parseBase(str2, start, end, mul) {
        var r = 0;
        var len = Math.min(str2.length, end);
        for (var i = start; i < len; i++) {
          var c = str2.charCodeAt(i) - 48;
          r *= mul;
          if (c >= 49) {
            r += c - 49 + 10;
          } else if (c >= 17) {
            r += c - 17 + 10;
          } else {
            r += c;
          }
        }
        return r;
      }
      BN.prototype._parseBase = function _parseBase(number, base, start) {
        this.words = [0];
        this.length = 1;
        for (var limbLen = 0, limbPow = 1; limbPow <= 67108863; limbPow *= base) {
          limbLen++;
        }
        limbLen--;
        limbPow = limbPow / base | 0;
        var total = number.length - start;
        var mod = total % limbLen;
        var end = Math.min(total, total - mod) + start;
        var word = 0;
        for (var i = start; i < end; i += limbLen) {
          word = parseBase(number, i, i + limbLen, base);
          this.imuln(limbPow);
          if (this.words[0] + word < 67108864) {
            this.words[0] += word;
          } else {
            this._iaddn(word);
          }
        }
        if (mod !== 0) {
          var pow = 1;
          word = parseBase(number, i, number.length, base);
          for (i = 0; i < mod; i++) {
            pow *= base;
          }
          this.imuln(pow);
          if (this.words[0] + word < 67108864) {
            this.words[0] += word;
          } else {
            this._iaddn(word);
          }
        }
        this.strip();
      };
      BN.prototype.copy = function copy(dest) {
        dest.words = new Array(this.length);
        for (var i = 0; i < this.length; i++) {
          dest.words[i] = this.words[i];
        }
        dest.length = this.length;
        dest.negative = this.negative;
        dest.red = this.red;
      };
      BN.prototype.clone = function clone() {
        var r = new BN(null);
        this.copy(r);
        return r;
      };
      BN.prototype._expand = function _expand(size) {
        while (this.length < size) {
          this.words[this.length++] = 0;
        }
        return this;
      };
      BN.prototype.strip = function strip() {
        while (this.length > 1 && this.words[this.length - 1] === 0) {
          this.length--;
        }
        return this._normSign();
      };
      BN.prototype._normSign = function _normSign() {
        if (this.length === 1 && this.words[0] === 0) {
          this.negative = 0;
        }
        return this;
      };
      BN.prototype.inspect = function inspect() {
        return (this.red ? "<BN-R: " : "<BN: ") + this.toString(16) + ">";
      };
      var zeros = [
        "",
        "0",
        "00",
        "000",
        "0000",
        "00000",
        "000000",
        "0000000",
        "00000000",
        "000000000",
        "0000000000",
        "00000000000",
        "000000000000",
        "0000000000000",
        "00000000000000",
        "000000000000000",
        "0000000000000000",
        "00000000000000000",
        "000000000000000000",
        "0000000000000000000",
        "00000000000000000000",
        "000000000000000000000",
        "0000000000000000000000",
        "00000000000000000000000",
        "000000000000000000000000",
        "0000000000000000000000000"
      ];
      var groupSizes = [
        0,
        0,
        25,
        16,
        12,
        11,
        10,
        9,
        8,
        8,
        7,
        7,
        7,
        7,
        6,
        6,
        6,
        6,
        6,
        6,
        6,
        5,
        5,
        5,
        5,
        5,
        5,
        5,
        5,
        5,
        5,
        5,
        5,
        5,
        5,
        5,
        5
      ];
      var groupBases = [
        0,
        0,
        33554432,
        43046721,
        16777216,
        48828125,
        60466176,
        40353607,
        16777216,
        43046721,
        1e7,
        19487171,
        35831808,
        62748517,
        7529536,
        11390625,
        16777216,
        24137569,
        34012224,
        47045881,
        64e6,
        4084101,
        5153632,
        6436343,
        7962624,
        9765625,
        11881376,
        14348907,
        17210368,
        20511149,
        243e5,
        28629151,
        33554432,
        39135393,
        45435424,
        52521875,
        60466176
      ];
      BN.prototype.toString = function toString(base, padding) {
        base = base || 10;
        padding = padding | 0 || 1;
        var out;
        if (base === 16 || base === "hex") {
          out = "";
          var off = 0;
          var carry = 0;
          for (var i = 0; i < this.length; i++) {
            var w = this.words[i];
            var word = ((w << off | carry) & 16777215).toString(16);
            carry = w >>> 24 - off & 16777215;
            off += 2;
            if (off >= 26) {
              off -= 26;
              i--;
            }
            if (carry !== 0 || i !== this.length - 1) {
              out = zeros[6 - word.length] + word + out;
            } else {
              out = word + out;
            }
          }
          if (carry !== 0) {
            out = carry.toString(16) + out;
          }
          while (out.length % padding !== 0) {
            out = "0" + out;
          }
          if (this.negative !== 0) {
            out = "-" + out;
          }
          return out;
        }
        if (base === (base | 0) && base >= 2 && base <= 36) {
          var groupSize = groupSizes[base];
          var groupBase = groupBases[base];
          out = "";
          var c = this.clone();
          c.negative = 0;
          while (!c.isZero()) {
            var r = c.modn(groupBase).toString(base);
            c = c.idivn(groupBase);
            if (!c.isZero()) {
              out = zeros[groupSize - r.length] + r + out;
            } else {
              out = r + out;
            }
          }
          if (this.isZero()) {
            out = "0" + out;
          }
          while (out.length % padding !== 0) {
            out = "0" + out;
          }
          if (this.negative !== 0) {
            out = "-" + out;
          }
          return out;
        }
        assert2(false, "Base should be between 2 and 36");
      };
      BN.prototype.toNumber = function toNumber() {
        var ret = this.words[0];
        if (this.length === 2) {
          ret += this.words[1] * 67108864;
        } else if (this.length === 3 && this.words[2] === 1) {
          ret += 4503599627370496 + this.words[1] * 67108864;
        } else if (this.length > 2) {
          assert2(false, "Number can only safely store up to 53 bits");
        }
        return this.negative !== 0 ? -ret : ret;
      };
      BN.prototype.toJSON = function toJSON() {
        return this.toString(16);
      };
      BN.prototype.toBuffer = function toBuffer(endian, length) {
        assert2(typeof Buffer2 !== "undefined");
        return this.toArrayLike(Buffer2, endian, length);
      };
      BN.prototype.toArray = function toArray(endian, length) {
        return this.toArrayLike(Array, endian, length);
      };
      BN.prototype.toArrayLike = function toArrayLike(ArrayType, endian, length) {
        var byteLength = this.byteLength();
        var reqLength = length || Math.max(1, byteLength);
        assert2(byteLength <= reqLength, "byte array longer than desired length");
        assert2(reqLength > 0, "Requested array length <= 0");
        this.strip();
        var littleEndian = endian === "le";
        var res = new ArrayType(reqLength);
        var b, i;
        var q = this.clone();
        if (!littleEndian) {
          for (i = 0; i < reqLength - byteLength; i++) {
            res[i] = 0;
          }
          for (i = 0; !q.isZero(); i++) {
            b = q.andln(255);
            q.iushrn(8);
            res[reqLength - i - 1] = b;
          }
        } else {
          for (i = 0; !q.isZero(); i++) {
            b = q.andln(255);
            q.iushrn(8);
            res[i] = b;
          }
          for (; i < reqLength; i++) {
            res[i] = 0;
          }
        }
        return res;
      };
      if (Math.clz32) {
        BN.prototype._countBits = function _countBits(w) {
          return 32 - Math.clz32(w);
        };
      } else {
        BN.prototype._countBits = function _countBits(w) {
          var t = w;
          var r = 0;
          if (t >= 4096) {
            r += 13;
            t >>>= 13;
          }
          if (t >= 64) {
            r += 7;
            t >>>= 7;
          }
          if (t >= 8) {
            r += 4;
            t >>>= 4;
          }
          if (t >= 2) {
            r += 2;
            t >>>= 2;
          }
          return r + t;
        };
      }
      BN.prototype._zeroBits = function _zeroBits(w) {
        if (w === 0) return 26;
        var t = w;
        var r = 0;
        if ((t & 8191) === 0) {
          r += 13;
          t >>>= 13;
        }
        if ((t & 127) === 0) {
          r += 7;
          t >>>= 7;
        }
        if ((t & 15) === 0) {
          r += 4;
          t >>>= 4;
        }
        if ((t & 3) === 0) {
          r += 2;
          t >>>= 2;
        }
        if ((t & 1) === 0) {
          r++;
        }
        return r;
      };
      BN.prototype.bitLength = function bitLength() {
        var w = this.words[this.length - 1];
        var hi = this._countBits(w);
        return (this.length - 1) * 26 + hi;
      };
      function toBitArray(num2) {
        var w = new Array(num2.bitLength());
        for (var bit = 0; bit < w.length; bit++) {
          var off = bit / 26 | 0;
          var wbit = bit % 26;
          w[bit] = (num2.words[off] & 1 << wbit) >>> wbit;
        }
        return w;
      }
      BN.prototype.zeroBits = function zeroBits() {
        if (this.isZero()) return 0;
        var r = 0;
        for (var i = 0; i < this.length; i++) {
          var b = this._zeroBits(this.words[i]);
          r += b;
          if (b !== 26) break;
        }
        return r;
      };
      BN.prototype.byteLength = function byteLength() {
        return Math.ceil(this.bitLength() / 8);
      };
      BN.prototype.toTwos = function toTwos(width) {
        if (this.negative !== 0) {
          return this.abs().inotn(width).iaddn(1);
        }
        return this.clone();
      };
      BN.prototype.fromTwos = function fromTwos(width) {
        if (this.testn(width - 1)) {
          return this.notn(width).iaddn(1).ineg();
        }
        return this.clone();
      };
      BN.prototype.isNeg = function isNeg() {
        return this.negative !== 0;
      };
      BN.prototype.neg = function neg() {
        return this.clone().ineg();
      };
      BN.prototype.ineg = function ineg() {
        if (!this.isZero()) {
          this.negative ^= 1;
        }
        return this;
      };
      BN.prototype.iuor = function iuor(num2) {
        while (this.length < num2.length) {
          this.words[this.length++] = 0;
        }
        for (var i = 0; i < num2.length; i++) {
          this.words[i] = this.words[i] | num2.words[i];
        }
        return this.strip();
      };
      BN.prototype.ior = function ior(num2) {
        assert2((this.negative | num2.negative) === 0);
        return this.iuor(num2);
      };
      BN.prototype.or = function or(num2) {
        if (this.length > num2.length) return this.clone().ior(num2);
        return num2.clone().ior(this);
      };
      BN.prototype.uor = function uor(num2) {
        if (this.length > num2.length) return this.clone().iuor(num2);
        return num2.clone().iuor(this);
      };
      BN.prototype.iuand = function iuand(num2) {
        var b;
        if (this.length > num2.length) {
          b = num2;
        } else {
          b = this;
        }
        for (var i = 0; i < b.length; i++) {
          this.words[i] = this.words[i] & num2.words[i];
        }
        this.length = b.length;
        return this.strip();
      };
      BN.prototype.iand = function iand(num2) {
        assert2((this.negative | num2.negative) === 0);
        return this.iuand(num2);
      };
      BN.prototype.and = function and(num2) {
        if (this.length > num2.length) return this.clone().iand(num2);
        return num2.clone().iand(this);
      };
      BN.prototype.uand = function uand(num2) {
        if (this.length > num2.length) return this.clone().iuand(num2);
        return num2.clone().iuand(this);
      };
      BN.prototype.iuxor = function iuxor(num2) {
        var a;
        var b;
        if (this.length > num2.length) {
          a = this;
          b = num2;
        } else {
          a = num2;
          b = this;
        }
        for (var i = 0; i < b.length; i++) {
          this.words[i] = a.words[i] ^ b.words[i];
        }
        if (this !== a) {
          for (; i < a.length; i++) {
            this.words[i] = a.words[i];
          }
        }
        this.length = a.length;
        return this.strip();
      };
      BN.prototype.ixor = function ixor(num2) {
        assert2((this.negative | num2.negative) === 0);
        return this.iuxor(num2);
      };
      BN.prototype.xor = function xor(num2) {
        if (this.length > num2.length) return this.clone().ixor(num2);
        return num2.clone().ixor(this);
      };
      BN.prototype.uxor = function uxor(num2) {
        if (this.length > num2.length) return this.clone().iuxor(num2);
        return num2.clone().iuxor(this);
      };
      BN.prototype.inotn = function inotn(width) {
        assert2(typeof width === "number" && width >= 0);
        var bytesNeeded = Math.ceil(width / 26) | 0;
        var bitsLeft = width % 26;
        this._expand(bytesNeeded);
        if (bitsLeft > 0) {
          bytesNeeded--;
        }
        for (var i = 0; i < bytesNeeded; i++) {
          this.words[i] = ~this.words[i] & 67108863;
        }
        if (bitsLeft > 0) {
          this.words[i] = ~this.words[i] & 67108863 >> 26 - bitsLeft;
          i++;
        }
        for (; i < this.length; i++) {
          this.words[i] = 0;
        }
        return this.strip();
      };
      BN.prototype.notn = function notn(width) {
        return this.clone().inotn(width);
      };
      BN.prototype.setn = function setn(bit, val) {
        assert2(typeof bit === "number" && bit >= 0);
        var off = bit / 26 | 0;
        var wbit = bit % 26;
        this._expand(off + 1);
        if (val) {
          this.words[off] = this.words[off] | 1 << wbit;
        } else {
          this.words[off] = this.words[off] & ~(1 << wbit);
        }
        return this.strip();
      };
      BN.prototype.iadd = function iadd(num2) {
        var r;
        if (this.negative !== 0 && num2.negative === 0) {
          this.negative = 0;
          r = this.isub(num2);
          this.negative ^= 1;
          return this._normSign();
        } else if (this.negative === 0 && num2.negative !== 0) {
          num2.negative = 0;
          r = this.isub(num2);
          num2.negative = 1;
          return r._normSign();
        }
        var a, b;
        if (this.length > num2.length) {
          a = this;
          b = num2;
        } else {
          a = num2;
          b = this;
        }
        var carry = 0;
        for (var i = 0; i < b.length; i++) {
          r = (a.words[i] | 0) + (b.words[i] | 0) + carry;
          this.words[i] = r & 67108863;
          carry = r >>> 26;
        }
        for (; carry !== 0 && i < a.length; i++) {
          r = (a.words[i] | 0) + carry;
          this.words[i] = r & 67108863;
          carry = r >>> 26;
        }
        this.length = a.length;
        if (carry !== 0) {
          this.words[this.length] = carry;
          this.length++;
        } else if (a !== this) {
          for (; i < a.length; i++) {
            this.words[i] = a.words[i];
          }
        }
        return this;
      };
      BN.prototype.add = function add(num2) {
        var res;
        if (num2.negative !== 0 && this.negative === 0) {
          num2.negative = 0;
          res = this.sub(num2);
          num2.negative ^= 1;
          return res;
        } else if (num2.negative === 0 && this.negative !== 0) {
          this.negative = 0;
          res = num2.sub(this);
          this.negative = 1;
          return res;
        }
        if (this.length > num2.length) return this.clone().iadd(num2);
        return num2.clone().iadd(this);
      };
      BN.prototype.isub = function isub(num2) {
        if (num2.negative !== 0) {
          num2.negative = 0;
          var r = this.iadd(num2);
          num2.negative = 1;
          return r._normSign();
        } else if (this.negative !== 0) {
          this.negative = 0;
          this.iadd(num2);
          this.negative = 1;
          return this._normSign();
        }
        var cmp = this.cmp(num2);
        if (cmp === 0) {
          this.negative = 0;
          this.length = 1;
          this.words[0] = 0;
          return this;
        }
        var a, b;
        if (cmp > 0) {
          a = this;
          b = num2;
        } else {
          a = num2;
          b = this;
        }
        var carry = 0;
        for (var i = 0; i < b.length; i++) {
          r = (a.words[i] | 0) - (b.words[i] | 0) + carry;
          carry = r >> 26;
          this.words[i] = r & 67108863;
        }
        for (; carry !== 0 && i < a.length; i++) {
          r = (a.words[i] | 0) + carry;
          carry = r >> 26;
          this.words[i] = r & 67108863;
        }
        if (carry === 0 && i < a.length && a !== this) {
          for (; i < a.length; i++) {
            this.words[i] = a.words[i];
          }
        }
        this.length = Math.max(this.length, i);
        if (a !== this) {
          this.negative = 1;
        }
        return this.strip();
      };
      BN.prototype.sub = function sub(num2) {
        return this.clone().isub(num2);
      };
      function smallMulTo(self, num2, out) {
        out.negative = num2.negative ^ self.negative;
        var len = self.length + num2.length | 0;
        out.length = len;
        len = len - 1 | 0;
        var a = self.words[0] | 0;
        var b = num2.words[0] | 0;
        var r = a * b;
        var lo = r & 67108863;
        var carry = r / 67108864 | 0;
        out.words[0] = lo;
        for (var k = 1; k < len; k++) {
          var ncarry = carry >>> 26;
          var rword = carry & 67108863;
          var maxJ = Math.min(k, num2.length - 1);
          for (var j = Math.max(0, k - self.length + 1); j <= maxJ; j++) {
            var i = k - j | 0;
            a = self.words[i] | 0;
            b = num2.words[j] | 0;
            r = a * b + rword;
            ncarry += r / 67108864 | 0;
            rword = r & 67108863;
          }
          out.words[k] = rword | 0;
          carry = ncarry | 0;
        }
        if (carry !== 0) {
          out.words[k] = carry | 0;
        } else {
          out.length--;
        }
        return out.strip();
      }
      var comb10MulTo = function comb10MulTo2(self, num2, out) {
        var a = self.words;
        var b = num2.words;
        var o = out.words;
        var c = 0;
        var lo;
        var mid;
        var hi;
        var a0 = a[0] | 0;
        var al0 = a0 & 8191;
        var ah0 = a0 >>> 13;
        var a1 = a[1] | 0;
        var al1 = a1 & 8191;
        var ah1 = a1 >>> 13;
        var a2 = a[2] | 0;
        var al2 = a2 & 8191;
        var ah2 = a2 >>> 13;
        var a3 = a[3] | 0;
        var al3 = a3 & 8191;
        var ah3 = a3 >>> 13;
        var a4 = a[4] | 0;
        var al4 = a4 & 8191;
        var ah4 = a4 >>> 13;
        var a5 = a[5] | 0;
        var al5 = a5 & 8191;
        var ah5 = a5 >>> 13;
        var a6 = a[6] | 0;
        var al6 = a6 & 8191;
        var ah6 = a6 >>> 13;
        var a7 = a[7] | 0;
        var al7 = a7 & 8191;
        var ah7 = a7 >>> 13;
        var a8 = a[8] | 0;
        var al8 = a8 & 8191;
        var ah8 = a8 >>> 13;
        var a9 = a[9] | 0;
        var al9 = a9 & 8191;
        var ah9 = a9 >>> 13;
        var b0 = b[0] | 0;
        var bl0 = b0 & 8191;
        var bh0 = b0 >>> 13;
        var b1 = b[1] | 0;
        var bl1 = b1 & 8191;
        var bh1 = b1 >>> 13;
        var b2 = b[2] | 0;
        var bl2 = b2 & 8191;
        var bh2 = b2 >>> 13;
        var b3 = b[3] | 0;
        var bl3 = b3 & 8191;
        var bh3 = b3 >>> 13;
        var b4 = b[4] | 0;
        var bl4 = b4 & 8191;
        var bh4 = b4 >>> 13;
        var b5 = b[5] | 0;
        var bl5 = b5 & 8191;
        var bh5 = b5 >>> 13;
        var b6 = b[6] | 0;
        var bl6 = b6 & 8191;
        var bh6 = b6 >>> 13;
        var b7 = b[7] | 0;
        var bl7 = b7 & 8191;
        var bh7 = b7 >>> 13;
        var b8 = b[8] | 0;
        var bl8 = b8 & 8191;
        var bh8 = b8 >>> 13;
        var b9 = b[9] | 0;
        var bl9 = b9 & 8191;
        var bh9 = b9 >>> 13;
        out.negative = self.negative ^ num2.negative;
        out.length = 19;
        lo = Math.imul(al0, bl0);
        mid = Math.imul(al0, bh0);
        mid = mid + Math.imul(ah0, bl0) | 0;
        hi = Math.imul(ah0, bh0);
        var w0 = (c + lo | 0) + ((mid & 8191) << 13) | 0;
        c = (hi + (mid >>> 13) | 0) + (w0 >>> 26) | 0;
        w0 &= 67108863;
        lo = Math.imul(al1, bl0);
        mid = Math.imul(al1, bh0);
        mid = mid + Math.imul(ah1, bl0) | 0;
        hi = Math.imul(ah1, bh0);
        lo = lo + Math.imul(al0, bl1) | 0;
        mid = mid + Math.imul(al0, bh1) | 0;
        mid = mid + Math.imul(ah0, bl1) | 0;
        hi = hi + Math.imul(ah0, bh1) | 0;
        var w1 = (c + lo | 0) + ((mid & 8191) << 13) | 0;
        c = (hi + (mid >>> 13) | 0) + (w1 >>> 26) | 0;
        w1 &= 67108863;
        lo = Math.imul(al2, bl0);
        mid = Math.imul(al2, bh0);
        mid = mid + Math.imul(ah2, bl0) | 0;
        hi = Math.imul(ah2, bh0);
        lo = lo + Math.imul(al1, bl1) | 0;
        mid = mid + Math.imul(al1, bh1) | 0;
        mid = mid + Math.imul(ah1, bl1) | 0;
        hi = hi + Math.imul(ah1, bh1) | 0;
        lo = lo + Math.imul(al0, bl2) | 0;
        mid = mid + Math.imul(al0, bh2) | 0;
        mid = mid + Math.imul(ah0, bl2) | 0;
        hi = hi + Math.imul(ah0, bh2) | 0;
        var w2 = (c + lo | 0) + ((mid & 8191) << 13) | 0;
        c = (hi + (mid >>> 13) | 0) + (w2 >>> 26) | 0;
        w2 &= 67108863;
        lo = Math.imul(al3, bl0);
        mid = Math.imul(al3, bh0);
        mid = mid + Math.imul(ah3, bl0) | 0;
        hi = Math.imul(ah3, bh0);
        lo = lo + Math.imul(al2, bl1) | 0;
        mid = mid + Math.imul(al2, bh1) | 0;
        mid = mid + Math.imul(ah2, bl1) | 0;
        hi = hi + Math.imul(ah2, bh1) | 0;
        lo = lo + Math.imul(al1, bl2) | 0;
        mid = mid + Math.imul(al1, bh2) | 0;
        mid = mid + Math.imul(ah1, bl2) | 0;
        hi = hi + Math.imul(ah1, bh2) | 0;
        lo = lo + Math.imul(al0, bl3) | 0;
        mid = mid + Math.imul(al0, bh3) | 0;
        mid = mid + Math.imul(ah0, bl3) | 0;
        hi = hi + Math.imul(ah0, bh3) | 0;
        var w3 = (c + lo | 0) + ((mid & 8191) << 13) | 0;
        c = (hi + (mid >>> 13) | 0) + (w3 >>> 26) | 0;
        w3 &= 67108863;
        lo = Math.imul(al4, bl0);
        mid = Math.imul(al4, bh0);
        mid = mid + Math.imul(ah4, bl0) | 0;
        hi = Math.imul(ah4, bh0);
        lo = lo + Math.imul(al3, bl1) | 0;
        mid = mid + Math.imul(al3, bh1) | 0;
        mid = mid + Math.imul(ah3, bl1) | 0;
        hi = hi + Math.imul(ah3, bh1) | 0;
        lo = lo + Math.imul(al2, bl2) | 0;
        mid = mid + Math.imul(al2, bh2) | 0;
        mid = mid + Math.imul(ah2, bl2) | 0;
        hi = hi + Math.imul(ah2, bh2) | 0;
        lo = lo + Math.imul(al1, bl3) | 0;
        mid = mid + Math.imul(al1, bh3) | 0;
        mid = mid + Math.imul(ah1, bl3) | 0;
        hi = hi + Math.imul(ah1, bh3) | 0;
        lo = lo + Math.imul(al0, bl4) | 0;
        mid = mid + Math.imul(al0, bh4) | 0;
        mid = mid + Math.imul(ah0, bl4) | 0;
        hi = hi + Math.imul(ah0, bh4) | 0;
        var w4 = (c + lo | 0) + ((mid & 8191) << 13) | 0;
        c = (hi + (mid >>> 13) | 0) + (w4 >>> 26) | 0;
        w4 &= 67108863;
        lo = Math.imul(al5, bl0);
        mid = Math.imul(al5, bh0);
        mid = mid + Math.imul(ah5, bl0) | 0;
        hi = Math.imul(ah5, bh0);
        lo = lo + Math.imul(al4, bl1) | 0;
        mid = mid + Math.imul(al4, bh1) | 0;
        mid = mid + Math.imul(ah4, bl1) | 0;
        hi = hi + Math.imul(ah4, bh1) | 0;
        lo = lo + Math.imul(al3, bl2) | 0;
        mid = mid + Math.imul(al3, bh2) | 0;
        mid = mid + Math.imul(ah3, bl2) | 0;
        hi = hi + Math.imul(ah3, bh2) | 0;
        lo = lo + Math.imul(al2, bl3) | 0;
        mid = mid + Math.imul(al2, bh3) | 0;
        mid = mid + Math.imul(ah2, bl3) | 0;
        hi = hi + Math.imul(ah2, bh3) | 0;
        lo = lo + Math.imul(al1, bl4) | 0;
        mid = mid + Math.imul(al1, bh4) | 0;
        mid = mid + Math.imul(ah1, bl4) | 0;
        hi = hi + Math.imul(ah1, bh4) | 0;
        lo = lo + Math.imul(al0, bl5) | 0;
        mid = mid + Math.imul(al0, bh5) | 0;
        mid = mid + Math.imul(ah0, bl5) | 0;
        hi = hi + Math.imul(ah0, bh5) | 0;
        var w5 = (c + lo | 0) + ((mid & 8191) << 13) | 0;
        c = (hi + (mid >>> 13) | 0) + (w5 >>> 26) | 0;
        w5 &= 67108863;
        lo = Math.imul(al6, bl0);
        mid = Math.imul(al6, bh0);
        mid = mid + Math.imul(ah6, bl0) | 0;
        hi = Math.imul(ah6, bh0);
        lo = lo + Math.imul(al5, bl1) | 0;
        mid = mid + Math.imul(al5, bh1) | 0;
        mid = mid + Math.imul(ah5, bl1) | 0;
        hi = hi + Math.imul(ah5, bh1) | 0;
        lo = lo + Math.imul(al4, bl2) | 0;
        mid = mid + Math.imul(al4, bh2) | 0;
        mid = mid + Math.imul(ah4, bl2) | 0;
        hi = hi + Math.imul(ah4, bh2) | 0;
        lo = lo + Math.imul(al3, bl3) | 0;
        mid = mid + Math.imul(al3, bh3) | 0;
        mid = mid + Math.imul(ah3, bl3) | 0;
        hi = hi + Math.imul(ah3, bh3) | 0;
        lo = lo + Math.imul(al2, bl4) | 0;
        mid = mid + Math.imul(al2, bh4) | 0;
        mid = mid + Math.imul(ah2, bl4) | 0;
        hi = hi + Math.imul(ah2, bh4) | 0;
        lo = lo + Math.imul(al1, bl5) | 0;
        mid = mid + Math.imul(al1, bh5) | 0;
        mid = mid + Math.imul(ah1, bl5) | 0;
        hi = hi + Math.imul(ah1, bh5) | 0;
        lo = lo + Math.imul(al0, bl6) | 0;
        mid = mid + Math.imul(al0, bh6) | 0;
        mid = mid + Math.imul(ah0, bl6) | 0;
        hi = hi + Math.imul(ah0, bh6) | 0;
        var w6 = (c + lo | 0) + ((mid & 8191) << 13) | 0;
        c = (hi + (mid >>> 13) | 0) + (w6 >>> 26) | 0;
        w6 &= 67108863;
        lo = Math.imul(al7, bl0);
        mid = Math.imul(al7, bh0);
        mid = mid + Math.imul(ah7, bl0) | 0;
        hi = Math.imul(ah7, bh0);
        lo = lo + Math.imul(al6, bl1) | 0;
        mid = mid + Math.imul(al6, bh1) | 0;
        mid = mid + Math.imul(ah6, bl1) | 0;
        hi = hi + Math.imul(ah6, bh1) | 0;
        lo = lo + Math.imul(al5, bl2) | 0;
        mid = mid + Math.imul(al5, bh2) | 0;
        mid = mid + Math.imul(ah5, bl2) | 0;
        hi = hi + Math.imul(ah5, bh2) | 0;
        lo = lo + Math.imul(al4, bl3) | 0;
        mid = mid + Math.imul(al4, bh3) | 0;
        mid = mid + Math.imul(ah4, bl3) | 0;
        hi = hi + Math.imul(ah4, bh3) | 0;
        lo = lo + Math.imul(al3, bl4) | 0;
        mid = mid + Math.imul(al3, bh4) | 0;
        mid = mid + Math.imul(ah3, bl4) | 0;
        hi = hi + Math.imul(ah3, bh4) | 0;
        lo = lo + Math.imul(al2, bl5) | 0;
        mid = mid + Math.imul(al2, bh5) | 0;
        mid = mid + Math.imul(ah2, bl5) | 0;
        hi = hi + Math.imul(ah2, bh5) | 0;
        lo = lo + Math.imul(al1, bl6) | 0;
        mid = mid + Math.imul(al1, bh6) | 0;
        mid = mid + Math.imul(ah1, bl6) | 0;
        hi = hi + Math.imul(ah1, bh6) | 0;
        lo = lo + Math.imul(al0, bl7) | 0;
        mid = mid + Math.imul(al0, bh7) | 0;
        mid = mid + Math.imul(ah0, bl7) | 0;
        hi = hi + Math.imul(ah0, bh7) | 0;
        var w7 = (c + lo | 0) + ((mid & 8191) << 13) | 0;
        c = (hi + (mid >>> 13) | 0) + (w7 >>> 26) | 0;
        w7 &= 67108863;
        lo = Math.imul(al8, bl0);
        mid = Math.imul(al8, bh0);
        mid = mid + Math.imul(ah8, bl0) | 0;
        hi = Math.imul(ah8, bh0);
        lo = lo + Math.imul(al7, bl1) | 0;
        mid = mid + Math.imul(al7, bh1) | 0;
        mid = mid + Math.imul(ah7, bl1) | 0;
        hi = hi + Math.imul(ah7, bh1) | 0;
        lo = lo + Math.imul(al6, bl2) | 0;
        mid = mid + Math.imul(al6, bh2) | 0;
        mid = mid + Math.imul(ah6, bl2) | 0;
        hi = hi + Math.imul(ah6, bh2) | 0;
        lo = lo + Math.imul(al5, bl3) | 0;
        mid = mid + Math.imul(al5, bh3) | 0;
        mid = mid + Math.imul(ah5, bl3) | 0;
        hi = hi + Math.imul(ah5, bh3) | 0;
        lo = lo + Math.imul(al4, bl4) | 0;
        mid = mid + Math.imul(al4, bh4) | 0;
        mid = mid + Math.imul(ah4, bl4) | 0;
        hi = hi + Math.imul(ah4, bh4) | 0;
        lo = lo + Math.imul(al3, bl5) | 0;
        mid = mid + Math.imul(al3, bh5) | 0;
        mid = mid + Math.imul(ah3, bl5) | 0;
        hi = hi + Math.imul(ah3, bh5) | 0;
        lo = lo + Math.imul(al2, bl6) | 0;
        mid = mid + Math.imul(al2, bh6) | 0;
        mid = mid + Math.imul(ah2, bl6) | 0;
        hi = hi + Math.imul(ah2, bh6) | 0;
        lo = lo + Math.imul(al1, bl7) | 0;
        mid = mid + Math.imul(al1, bh7) | 0;
        mid = mid + Math.imul(ah1, bl7) | 0;
        hi = hi + Math.imul(ah1, bh7) | 0;
        lo = lo + Math.imul(al0, bl8) | 0;
        mid = mid + Math.imul(al0, bh8) | 0;
        mid = mid + Math.imul(ah0, bl8) | 0;
        hi = hi + Math.imul(ah0, bh8) | 0;
        var w8 = (c + lo | 0) + ((mid & 8191) << 13) | 0;
        c = (hi + (mid >>> 13) | 0) + (w8 >>> 26) | 0;
        w8 &= 67108863;
        lo = Math.imul(al9, bl0);
        mid = Math.imul(al9, bh0);
        mid = mid + Math.imul(ah9, bl0) | 0;
        hi = Math.imul(ah9, bh0);
        lo = lo + Math.imul(al8, bl1) | 0;
        mid = mid + Math.imul(al8, bh1) | 0;
        mid = mid + Math.imul(ah8, bl1) | 0;
        hi = hi + Math.imul(ah8, bh1) | 0;
        lo = lo + Math.imul(al7, bl2) | 0;
        mid = mid + Math.imul(al7, bh2) | 0;
        mid = mid + Math.imul(ah7, bl2) | 0;
        hi = hi + Math.imul(ah7, bh2) | 0;
        lo = lo + Math.imul(al6, bl3) | 0;
        mid = mid + Math.imul(al6, bh3) | 0;
        mid = mid + Math.imul(ah6, bl3) | 0;
        hi = hi + Math.imul(ah6, bh3) | 0;
        lo = lo + Math.imul(al5, bl4) | 0;
        mid = mid + Math.imul(al5, bh4) | 0;
        mid = mid + Math.imul(ah5, bl4) | 0;
        hi = hi + Math.imul(ah5, bh4) | 0;
        lo = lo + Math.imul(al4, bl5) | 0;
        mid = mid + Math.imul(al4, bh5) | 0;
        mid = mid + Math.imul(ah4, bl5) | 0;
        hi = hi + Math.imul(ah4, bh5) | 0;
        lo = lo + Math.imul(al3, bl6) | 0;
        mid = mid + Math.imul(al3, bh6) | 0;
        mid = mid + Math.imul(ah3, bl6) | 0;
        hi = hi + Math.imul(ah3, bh6) | 0;
        lo = lo + Math.imul(al2, bl7) | 0;
        mid = mid + Math.imul(al2, bh7) | 0;
        mid = mid + Math.imul(ah2, bl7) | 0;
        hi = hi + Math.imul(ah2, bh7) | 0;
        lo = lo + Math.imul(al1, bl8) | 0;
        mid = mid + Math.imul(al1, bh8) | 0;
        mid = mid + Math.imul(ah1, bl8) | 0;
        hi = hi + Math.imul(ah1, bh8) | 0;
        lo = lo + Math.imul(al0, bl9) | 0;
        mid = mid + Math.imul(al0, bh9) | 0;
        mid = mid + Math.imul(ah0, bl9) | 0;
        hi = hi + Math.imul(ah0, bh9) | 0;
        var w9 = (c + lo | 0) + ((mid & 8191) << 13) | 0;
        c = (hi + (mid >>> 13) | 0) + (w9 >>> 26) | 0;
        w9 &= 67108863;
        lo = Math.imul(al9, bl1);
        mid = Math.imul(al9, bh1);
        mid = mid + Math.imul(ah9, bl1) | 0;
        hi = Math.imul(ah9, bh1);
        lo = lo + Math.imul(al8, bl2) | 0;
        mid = mid + Math.imul(al8, bh2) | 0;
        mid = mid + Math.imul(ah8, bl2) | 0;
        hi = hi + Math.imul(ah8, bh2) | 0;
        lo = lo + Math.imul(al7, bl3) | 0;
        mid = mid + Math.imul(al7, bh3) | 0;
        mid = mid + Math.imul(ah7, bl3) | 0;
        hi = hi + Math.imul(ah7, bh3) | 0;
        lo = lo + Math.imul(al6, bl4) | 0;
        mid = mid + Math.imul(al6, bh4) | 0;
        mid = mid + Math.imul(ah6, bl4) | 0;
        hi = hi + Math.imul(ah6, bh4) | 0;
        lo = lo + Math.imul(al5, bl5) | 0;
        mid = mid + Math.imul(al5, bh5) | 0;
        mid = mid + Math.imul(ah5, bl5) | 0;
        hi = hi + Math.imul(ah5, bh5) | 0;
        lo = lo + Math.imul(al4, bl6) | 0;
        mid = mid + Math.imul(al4, bh6) | 0;
        mid = mid + Math.imul(ah4, bl6) | 0;
        hi = hi + Math.imul(ah4, bh6) | 0;
        lo = lo + Math.imul(al3, bl7) | 0;
        mid = mid + Math.imul(al3, bh7) | 0;
        mid = mid + Math.imul(ah3, bl7) | 0;
        hi = hi + Math.imul(ah3, bh7) | 0;
        lo = lo + Math.imul(al2, bl8) | 0;
        mid = mid + Math.imul(al2, bh8) | 0;
        mid = mid + Math.imul(ah2, bl8) | 0;
        hi = hi + Math.imul(ah2, bh8) | 0;
        lo = lo + Math.imul(al1, bl9) | 0;
        mid = mid + Math.imul(al1, bh9) | 0;
        mid = mid + Math.imul(ah1, bl9) | 0;
        hi = hi + Math.imul(ah1, bh9) | 0;
        var w10 = (c + lo | 0) + ((mid & 8191) << 13) | 0;
        c = (hi + (mid >>> 13) | 0) + (w10 >>> 26) | 0;
        w10 &= 67108863;
        lo = Math.imul(al9, bl2);
        mid = Math.imul(al9, bh2);
        mid = mid + Math.imul(ah9, bl2) | 0;
        hi = Math.imul(ah9, bh2);
        lo = lo + Math.imul(al8, bl3) | 0;
        mid = mid + Math.imul(al8, bh3) | 0;
        mid = mid + Math.imul(ah8, bl3) | 0;
        hi = hi + Math.imul(ah8, bh3) | 0;
        lo = lo + Math.imul(al7, bl4) | 0;
        mid = mid + Math.imul(al7, bh4) | 0;
        mid = mid + Math.imul(ah7, bl4) | 0;
        hi = hi + Math.imul(ah7, bh4) | 0;
        lo = lo + Math.imul(al6, bl5) | 0;
        mid = mid + Math.imul(al6, bh5) | 0;
        mid = mid + Math.imul(ah6, bl5) | 0;
        hi = hi + Math.imul(ah6, bh5) | 0;
        lo = lo + Math.imul(al5, bl6) | 0;
        mid = mid + Math.imul(al5, bh6) | 0;
        mid = mid + Math.imul(ah5, bl6) | 0;
        hi = hi + Math.imul(ah5, bh6) | 0;
        lo = lo + Math.imul(al4, bl7) | 0;
        mid = mid + Math.imul(al4, bh7) | 0;
        mid = mid + Math.imul(ah4, bl7) | 0;
        hi = hi + Math.imul(ah4, bh7) | 0;
        lo = lo + Math.imul(al3, bl8) | 0;
        mid = mid + Math.imul(al3, bh8) | 0;
        mid = mid + Math.imul(ah3, bl8) | 0;
        hi = hi + Math.imul(ah3, bh8) | 0;
        lo = lo + Math.imul(al2, bl9) | 0;
        mid = mid + Math.imul(al2, bh9) | 0;
        mid = mid + Math.imul(ah2, bl9) | 0;
        hi = hi + Math.imul(ah2, bh9) | 0;
        var w11 = (c + lo | 0) + ((mid & 8191) << 13) | 0;
        c = (hi + (mid >>> 13) | 0) + (w11 >>> 26) | 0;
        w11 &= 67108863;
        lo = Math.imul(al9, bl3);
        mid = Math.imul(al9, bh3);
        mid = mid + Math.imul(ah9, bl3) | 0;
        hi = Math.imul(ah9, bh3);
        lo = lo + Math.imul(al8, bl4) | 0;
        mid = mid + Math.imul(al8, bh4) | 0;
        mid = mid + Math.imul(ah8, bl4) | 0;
        hi = hi + Math.imul(ah8, bh4) | 0;
        lo = lo + Math.imul(al7, bl5) | 0;
        mid = mid + Math.imul(al7, bh5) | 0;
        mid = mid + Math.imul(ah7, bl5) | 0;
        hi = hi + Math.imul(ah7, bh5) | 0;
        lo = lo + Math.imul(al6, bl6) | 0;
        mid = mid + Math.imul(al6, bh6) | 0;
        mid = mid + Math.imul(ah6, bl6) | 0;
        hi = hi + Math.imul(ah6, bh6) | 0;
        lo = lo + Math.imul(al5, bl7) | 0;
        mid = mid + Math.imul(al5, bh7) | 0;
        mid = mid + Math.imul(ah5, bl7) | 0;
        hi = hi + Math.imul(ah5, bh7) | 0;
        lo = lo + Math.imul(al4, bl8) | 0;
        mid = mid + Math.imul(al4, bh8) | 0;
        mid = mid + Math.imul(ah4, bl8) | 0;
        hi = hi + Math.imul(ah4, bh8) | 0;
        lo = lo + Math.imul(al3, bl9) | 0;
        mid = mid + Math.imul(al3, bh9) | 0;
        mid = mid + Math.imul(ah3, bl9) | 0;
        hi = hi + Math.imul(ah3, bh9) | 0;
        var w12 = (c + lo | 0) + ((mid & 8191) << 13) | 0;
        c = (hi + (mid >>> 13) | 0) + (w12 >>> 26) | 0;
        w12 &= 67108863;
        lo = Math.imul(al9, bl4);
        mid = Math.imul(al9, bh4);
        mid = mid + Math.imul(ah9, bl4) | 0;
        hi = Math.imul(ah9, bh4);
        lo = lo + Math.imul(al8, bl5) | 0;
        mid = mid + Math.imul(al8, bh5) | 0;
        mid = mid + Math.imul(ah8, bl5) | 0;
        hi = hi + Math.imul(ah8, bh5) | 0;
        lo = lo + Math.imul(al7, bl6) | 0;
        mid = mid + Math.imul(al7, bh6) | 0;
        mid = mid + Math.imul(ah7, bl6) | 0;
        hi = hi + Math.imul(ah7, bh6) | 0;
        lo = lo + Math.imul(al6, bl7) | 0;
        mid = mid + Math.imul(al6, bh7) | 0;
        mid = mid + Math.imul(ah6, bl7) | 0;
        hi = hi + Math.imul(ah6, bh7) | 0;
        lo = lo + Math.imul(al5, bl8) | 0;
        mid = mid + Math.imul(al5, bh8) | 0;
        mid = mid + Math.imul(ah5, bl8) | 0;
        hi = hi + Math.imul(ah5, bh8) | 0;
        lo = lo + Math.imul(al4, bl9) | 0;
        mid = mid + Math.imul(al4, bh9) | 0;
        mid = mid + Math.imul(ah4, bl9) | 0;
        hi = hi + Math.imul(ah4, bh9) | 0;
        var w13 = (c + lo | 0) + ((mid & 8191) << 13) | 0;
        c = (hi + (mid >>> 13) | 0) + (w13 >>> 26) | 0;
        w13 &= 67108863;
        lo = Math.imul(al9, bl5);
        mid = Math.imul(al9, bh5);
        mid = mid + Math.imul(ah9, bl5) | 0;
        hi = Math.imul(ah9, bh5);
        lo = lo + Math.imul(al8, bl6) | 0;
        mid = mid + Math.imul(al8, bh6) | 0;
        mid = mid + Math.imul(ah8, bl6) | 0;
        hi = hi + Math.imul(ah8, bh6) | 0;
        lo = lo + Math.imul(al7, bl7) | 0;
        mid = mid + Math.imul(al7, bh7) | 0;
        mid = mid + Math.imul(ah7, bl7) | 0;
        hi = hi + Math.imul(ah7, bh7) | 0;
        lo = lo + Math.imul(al6, bl8) | 0;
        mid = mid + Math.imul(al6, bh8) | 0;
        mid = mid + Math.imul(ah6, bl8) | 0;
        hi = hi + Math.imul(ah6, bh8) | 0;
        lo = lo + Math.imul(al5, bl9) | 0;
        mid = mid + Math.imul(al5, bh9) | 0;
        mid = mid + Math.imul(ah5, bl9) | 0;
        hi = hi + Math.imul(ah5, bh9) | 0;
        var w14 = (c + lo | 0) + ((mid & 8191) << 13) | 0;
        c = (hi + (mid >>> 13) | 0) + (w14 >>> 26) | 0;
        w14 &= 67108863;
        lo = Math.imul(al9, bl6);
        mid = Math.imul(al9, bh6);
        mid = mid + Math.imul(ah9, bl6) | 0;
        hi = Math.imul(ah9, bh6);
        lo = lo + Math.imul(al8, bl7) | 0;
        mid = mid + Math.imul(al8, bh7) | 0;
        mid = mid + Math.imul(ah8, bl7) | 0;
        hi = hi + Math.imul(ah8, bh7) | 0;
        lo = lo + Math.imul(al7, bl8) | 0;
        mid = mid + Math.imul(al7, bh8) | 0;
        mid = mid + Math.imul(ah7, bl8) | 0;
        hi = hi + Math.imul(ah7, bh8) | 0;
        lo = lo + Math.imul(al6, bl9) | 0;
        mid = mid + Math.imul(al6, bh9) | 0;
        mid = mid + Math.imul(ah6, bl9) | 0;
        hi = hi + Math.imul(ah6, bh9) | 0;
        var w15 = (c + lo | 0) + ((mid & 8191) << 13) | 0;
        c = (hi + (mid >>> 13) | 0) + (w15 >>> 26) | 0;
        w15 &= 67108863;
        lo = Math.imul(al9, bl7);
        mid = Math.imul(al9, bh7);
        mid = mid + Math.imul(ah9, bl7) | 0;
        hi = Math.imul(ah9, bh7);
        lo = lo + Math.imul(al8, bl8) | 0;
        mid = mid + Math.imul(al8, bh8) | 0;
        mid = mid + Math.imul(ah8, bl8) | 0;
        hi = hi + Math.imul(ah8, bh8) | 0;
        lo = lo + Math.imul(al7, bl9) | 0;
        mid = mid + Math.imul(al7, bh9) | 0;
        mid = mid + Math.imul(ah7, bl9) | 0;
        hi = hi + Math.imul(ah7, bh9) | 0;
        var w16 = (c + lo | 0) + ((mid & 8191) << 13) | 0;
        c = (hi + (mid >>> 13) | 0) + (w16 >>> 26) | 0;
        w16 &= 67108863;
        lo = Math.imul(al9, bl8);
        mid = Math.imul(al9, bh8);
        mid = mid + Math.imul(ah9, bl8) | 0;
        hi = Math.imul(ah9, bh8);
        lo = lo + Math.imul(al8, bl9) | 0;
        mid = mid + Math.imul(al8, bh9) | 0;
        mid = mid + Math.imul(ah8, bl9) | 0;
        hi = hi + Math.imul(ah8, bh9) | 0;
        var w17 = (c + lo | 0) + ((mid & 8191) << 13) | 0;
        c = (hi + (mid >>> 13) | 0) + (w17 >>> 26) | 0;
        w17 &= 67108863;
        lo = Math.imul(al9, bl9);
        mid = Math.imul(al9, bh9);
        mid = mid + Math.imul(ah9, bl9) | 0;
        hi = Math.imul(ah9, bh9);
        var w18 = (c + lo | 0) + ((mid & 8191) << 13) | 0;
        c = (hi + (mid >>> 13) | 0) + (w18 >>> 26) | 0;
        w18 &= 67108863;
        o[0] = w0;
        o[1] = w1;
        o[2] = w2;
        o[3] = w3;
        o[4] = w4;
        o[5] = w5;
        o[6] = w6;
        o[7] = w7;
        o[8] = w8;
        o[9] = w9;
        o[10] = w10;
        o[11] = w11;
        o[12] = w12;
        o[13] = w13;
        o[14] = w14;
        o[15] = w15;
        o[16] = w16;
        o[17] = w17;
        o[18] = w18;
        if (c !== 0) {
          o[19] = c;
          out.length++;
        }
        return out;
      };
      if (!Math.imul) {
        comb10MulTo = smallMulTo;
      }
      function bigMulTo(self, num2, out) {
        out.negative = num2.negative ^ self.negative;
        out.length = self.length + num2.length;
        var carry = 0;
        var hncarry = 0;
        for (var k = 0; k < out.length - 1; k++) {
          var ncarry = hncarry;
          hncarry = 0;
          var rword = carry & 67108863;
          var maxJ = Math.min(k, num2.length - 1);
          for (var j = Math.max(0, k - self.length + 1); j <= maxJ; j++) {
            var i = k - j;
            var a = self.words[i] | 0;
            var b = num2.words[j] | 0;
            var r = a * b;
            var lo = r & 67108863;
            ncarry = ncarry + (r / 67108864 | 0) | 0;
            lo = lo + rword | 0;
            rword = lo & 67108863;
            ncarry = ncarry + (lo >>> 26) | 0;
            hncarry += ncarry >>> 26;
            ncarry &= 67108863;
          }
          out.words[k] = rword;
          carry = ncarry;
          ncarry = hncarry;
        }
        if (carry !== 0) {
          out.words[k] = carry;
        } else {
          out.length--;
        }
        return out.strip();
      }
      function jumboMulTo(self, num2, out) {
        var fftm = new FFTM();
        return fftm.mulp(self, num2, out);
      }
      BN.prototype.mulTo = function mulTo(num2, out) {
        var res;
        var len = this.length + num2.length;
        if (this.length === 10 && num2.length === 10) {
          res = comb10MulTo(this, num2, out);
        } else if (len < 63) {
          res = smallMulTo(this, num2, out);
        } else if (len < 1024) {
          res = bigMulTo(this, num2, out);
        } else {
          res = jumboMulTo(this, num2, out);
        }
        return res;
      };
      function FFTM(x, y) {
        this.x = x;
        this.y = y;
      }
      FFTM.prototype.makeRBT = function makeRBT(N) {
        var t = new Array(N);
        var l = BN.prototype._countBits(N) - 1;
        for (var i = 0; i < N; i++) {
          t[i] = this.revBin(i, l, N);
        }
        return t;
      };
      FFTM.prototype.revBin = function revBin(x, l, N) {
        if (x === 0 || x === N - 1) return x;
        var rb = 0;
        for (var i = 0; i < l; i++) {
          rb |= (x & 1) << l - i - 1;
          x >>= 1;
        }
        return rb;
      };
      FFTM.prototype.permute = function permute(rbt, rws, iws, rtws, itws, N) {
        for (var i = 0; i < N; i++) {
          rtws[i] = rws[rbt[i]];
          itws[i] = iws[rbt[i]];
        }
      };
      FFTM.prototype.transform = function transform(rws, iws, rtws, itws, N, rbt) {
        this.permute(rbt, rws, iws, rtws, itws, N);
        for (var s = 1; s < N; s <<= 1) {
          var l = s << 1;
          var rtwdf = Math.cos(2 * Math.PI / l);
          var itwdf = Math.sin(2 * Math.PI / l);
          for (var p = 0; p < N; p += l) {
            var rtwdf_ = rtwdf;
            var itwdf_ = itwdf;
            for (var j = 0; j < s; j++) {
              var re = rtws[p + j];
              var ie = itws[p + j];
              var ro = rtws[p + j + s];
              var io = itws[p + j + s];
              var rx = rtwdf_ * ro - itwdf_ * io;
              io = rtwdf_ * io + itwdf_ * ro;
              ro = rx;
              rtws[p + j] = re + ro;
              itws[p + j] = ie + io;
              rtws[p + j + s] = re - ro;
              itws[p + j + s] = ie - io;
              if (j !== l) {
                rx = rtwdf * rtwdf_ - itwdf * itwdf_;
                itwdf_ = rtwdf * itwdf_ + itwdf * rtwdf_;
                rtwdf_ = rx;
              }
            }
          }
        }
      };
      FFTM.prototype.guessLen13b = function guessLen13b(n, m) {
        var N = Math.max(m, n) | 1;
        var odd = N & 1;
        var i = 0;
        for (N = N / 2 | 0; N; N = N >>> 1) {
          i++;
        }
        return 1 << i + 1 + odd;
      };
      FFTM.prototype.conjugate = function conjugate(rws, iws, N) {
        if (N <= 1) return;
        for (var i = 0; i < N / 2; i++) {
          var t = rws[i];
          rws[i] = rws[N - i - 1];
          rws[N - i - 1] = t;
          t = iws[i];
          iws[i] = -iws[N - i - 1];
          iws[N - i - 1] = -t;
        }
      };
      FFTM.prototype.normalize13b = function normalize13b(ws, N) {
        var carry = 0;
        for (var i = 0; i < N / 2; i++) {
          var w = Math.round(ws[2 * i + 1] / N) * 8192 + Math.round(ws[2 * i] / N) + carry;
          ws[i] = w & 67108863;
          if (w < 67108864) {
            carry = 0;
          } else {
            carry = w / 67108864 | 0;
          }
        }
        return ws;
      };
      FFTM.prototype.convert13b = function convert13b(ws, len, rws, N) {
        var carry = 0;
        for (var i = 0; i < len; i++) {
          carry = carry + (ws[i] | 0);
          rws[2 * i] = carry & 8191;
          carry = carry >>> 13;
          rws[2 * i + 1] = carry & 8191;
          carry = carry >>> 13;
        }
        for (i = 2 * len; i < N; ++i) {
          rws[i] = 0;
        }
        assert2(carry === 0);
        assert2((carry & ~8191) === 0);
      };
      FFTM.prototype.stub = function stub(N) {
        var ph = new Array(N);
        for (var i = 0; i < N; i++) {
          ph[i] = 0;
        }
        return ph;
      };
      FFTM.prototype.mulp = function mulp(x, y, out) {
        var N = 2 * this.guessLen13b(x.length, y.length);
        var rbt = this.makeRBT(N);
        var _ = this.stub(N);
        var rws = new Array(N);
        var rwst = new Array(N);
        var iwst = new Array(N);
        var nrws = new Array(N);
        var nrwst = new Array(N);
        var niwst = new Array(N);
        var rmws = out.words;
        rmws.length = N;
        this.convert13b(x.words, x.length, rws, N);
        this.convert13b(y.words, y.length, nrws, N);
        this.transform(rws, _, rwst, iwst, N, rbt);
        this.transform(nrws, _, nrwst, niwst, N, rbt);
        for (var i = 0; i < N; i++) {
          var rx = rwst[i] * nrwst[i] - iwst[i] * niwst[i];
          iwst[i] = rwst[i] * niwst[i] + iwst[i] * nrwst[i];
          rwst[i] = rx;
        }
        this.conjugate(rwst, iwst, N);
        this.transform(rwst, iwst, rmws, _, N, rbt);
        this.conjugate(rmws, _, N);
        this.normalize13b(rmws, N);
        out.negative = x.negative ^ y.negative;
        out.length = x.length + y.length;
        return out.strip();
      };
      BN.prototype.mul = function mul(num2) {
        var out = new BN(null);
        out.words = new Array(this.length + num2.length);
        return this.mulTo(num2, out);
      };
      BN.prototype.mulf = function mulf(num2) {
        var out = new BN(null);
        out.words = new Array(this.length + num2.length);
        return jumboMulTo(this, num2, out);
      };
      BN.prototype.imul = function imul(num2) {
        return this.clone().mulTo(num2, this);
      };
      BN.prototype.imuln = function imuln(num2) {
        assert2(typeof num2 === "number");
        assert2(num2 < 67108864);
        var carry = 0;
        for (var i = 0; i < this.length; i++) {
          var w = (this.words[i] | 0) * num2;
          var lo = (w & 67108863) + (carry & 67108863);
          carry >>= 26;
          carry += w / 67108864 | 0;
          carry += lo >>> 26;
          this.words[i] = lo & 67108863;
        }
        if (carry !== 0) {
          this.words[i] = carry;
          this.length++;
        }
        if (num2 === 0) {
          this.length = 1;
          this._normSign();
        }
        return this;
      };
      BN.prototype.muln = function muln(num2) {
        return this.clone().imuln(num2);
      };
      BN.prototype.sqr = function sqr() {
        return this.mul(this);
      };
      BN.prototype.isqr = function isqr() {
        return this.imul(this.clone());
      };
      BN.prototype.pow = function pow(num2) {
        var w = toBitArray(num2);
        if (w.length === 0) return new BN(1);
        var res = this;
        for (var i = 0; i < w.length; i++, res = res.sqr()) {
          if (w[i] !== 0) break;
        }
        if (++i < w.length) {
          for (var q = res.sqr(); i < w.length; i++, q = q.sqr()) {
            if (w[i] === 0) continue;
            res = res.mul(q);
          }
        }
        return res;
      };
      BN.prototype.iushln = function iushln(bits) {
        assert2(typeof bits === "number" && bits >= 0);
        var r = bits % 26;
        var s = (bits - r) / 26;
        var carryMask = 67108863 >>> 26 - r << 26 - r;
        var i;
        if (r !== 0) {
          var carry = 0;
          for (i = 0; i < this.length; i++) {
            var newCarry = this.words[i] & carryMask;
            var c = (this.words[i] | 0) - newCarry << r;
            this.words[i] = c | carry;
            carry = newCarry >>> 26 - r;
          }
          if (carry) {
            this.words[i] = carry;
            this.length++;
          }
        }
        if (s !== 0) {
          for (i = this.length - 1; i >= 0; i--) {
            this.words[i + s] = this.words[i];
          }
          for (i = 0; i < s; i++) {
            this.words[i] = 0;
          }
          this.length += s;
        }
        return this.strip();
      };
      BN.prototype.ishln = function ishln(bits) {
        assert2(this.negative === 0);
        return this.iushln(bits);
      };
      BN.prototype.iushrn = function iushrn(bits, hint, extended) {
        assert2(typeof bits === "number" && bits >= 0);
        var h;
        if (hint) {
          h = (hint - hint % 26) / 26;
        } else {
          h = 0;
        }
        var r = bits % 26;
        var s = Math.min((bits - r) / 26, this.length);
        var mask = 67108863 ^ 67108863 >>> r << r;
        var maskedWords = extended;
        h -= s;
        h = Math.max(0, h);
        if (maskedWords) {
          for (var i = 0; i < s; i++) {
            maskedWords.words[i] = this.words[i];
          }
          maskedWords.length = s;
        }
        if (s === 0) {
        } else if (this.length > s) {
          this.length -= s;
          for (i = 0; i < this.length; i++) {
            this.words[i] = this.words[i + s];
          }
        } else {
          this.words[0] = 0;
          this.length = 1;
        }
        var carry = 0;
        for (i = this.length - 1; i >= 0 && (carry !== 0 || i >= h); i--) {
          var word = this.words[i] | 0;
          this.words[i] = carry << 26 - r | word >>> r;
          carry = word & mask;
        }
        if (maskedWords && carry !== 0) {
          maskedWords.words[maskedWords.length++] = carry;
        }
        if (this.length === 0) {
          this.words[0] = 0;
          this.length = 1;
        }
        return this.strip();
      };
      BN.prototype.ishrn = function ishrn(bits, hint, extended) {
        assert2(this.negative === 0);
        return this.iushrn(bits, hint, extended);
      };
      BN.prototype.shln = function shln(bits) {
        return this.clone().ishln(bits);
      };
      BN.prototype.ushln = function ushln(bits) {
        return this.clone().iushln(bits);
      };
      BN.prototype.shrn = function shrn(bits) {
        return this.clone().ishrn(bits);
      };
      BN.prototype.ushrn = function ushrn(bits) {
        return this.clone().iushrn(bits);
      };
      BN.prototype.testn = function testn(bit) {
        assert2(typeof bit === "number" && bit >= 0);
        var r = bit % 26;
        var s = (bit - r) / 26;
        var q = 1 << r;
        if (this.length <= s) return false;
        var w = this.words[s];
        return !!(w & q);
      };
      BN.prototype.imaskn = function imaskn(bits) {
        assert2(typeof bits === "number" && bits >= 0);
        var r = bits % 26;
        var s = (bits - r) / 26;
        assert2(this.negative === 0, "imaskn works only with positive numbers");
        if (this.length <= s) {
          return this;
        }
        if (r !== 0) {
          s++;
        }
        this.length = Math.min(s, this.length);
        if (r !== 0) {
          var mask = 67108863 ^ 67108863 >>> r << r;
          this.words[this.length - 1] &= mask;
        }
        if (this.length === 0) {
          this.words[0] = 0;
          this.length = 1;
        }
        return this.strip();
      };
      BN.prototype.maskn = function maskn(bits) {
        return this.clone().imaskn(bits);
      };
      BN.prototype.iaddn = function iaddn(num2) {
        assert2(typeof num2 === "number");
        assert2(num2 < 67108864);
        if (num2 < 0) return this.isubn(-num2);
        if (this.negative !== 0) {
          if (this.length === 1 && (this.words[0] | 0) < num2) {
            this.words[0] = num2 - (this.words[0] | 0);
            this.negative = 0;
            return this;
          }
          this.negative = 0;
          this.isubn(num2);
          this.negative = 1;
          return this;
        }
        return this._iaddn(num2);
      };
      BN.prototype._iaddn = function _iaddn(num2) {
        this.words[0] += num2;
        for (var i = 0; i < this.length && this.words[i] >= 67108864; i++) {
          this.words[i] -= 67108864;
          if (i === this.length - 1) {
            this.words[i + 1] = 1;
          } else {
            this.words[i + 1]++;
          }
        }
        this.length = Math.max(this.length, i + 1);
        return this;
      };
      BN.prototype.isubn = function isubn(num2) {
        assert2(typeof num2 === "number");
        assert2(num2 < 67108864);
        if (num2 < 0) return this.iaddn(-num2);
        if (this.negative !== 0) {
          this.negative = 0;
          this.iaddn(num2);
          this.negative = 1;
          return this;
        }
        this.words[0] -= num2;
        if (this.length === 1 && this.words[0] < 0) {
          this.words[0] = -this.words[0];
          this.negative = 1;
        } else {
          for (var i = 0; i < this.length && this.words[i] < 0; i++) {
            this.words[i] += 67108864;
            this.words[i + 1] -= 1;
          }
        }
        return this.strip();
      };
      BN.prototype.addn = function addn(num2) {
        return this.clone().iaddn(num2);
      };
      BN.prototype.subn = function subn(num2) {
        return this.clone().isubn(num2);
      };
      BN.prototype.iabs = function iabs() {
        this.negative = 0;
        return this;
      };
      BN.prototype.abs = function abs() {
        return this.clone().iabs();
      };
      BN.prototype._ishlnsubmul = function _ishlnsubmul(num2, mul, shift) {
        var len = num2.length + shift;
        var i;
        this._expand(len);
        var w;
        var carry = 0;
        for (i = 0; i < num2.length; i++) {
          w = (this.words[i + shift] | 0) + carry;
          var right = (num2.words[i] | 0) * mul;
          w -= right & 67108863;
          carry = (w >> 26) - (right / 67108864 | 0);
          this.words[i + shift] = w & 67108863;
        }
        for (; i < this.length - shift; i++) {
          w = (this.words[i + shift] | 0) + carry;
          carry = w >> 26;
          this.words[i + shift] = w & 67108863;
        }
        if (carry === 0) return this.strip();
        assert2(carry === -1);
        carry = 0;
        for (i = 0; i < this.length; i++) {
          w = -(this.words[i] | 0) + carry;
          carry = w >> 26;
          this.words[i] = w & 67108863;
        }
        this.negative = 1;
        return this.strip();
      };
      BN.prototype._wordDiv = function _wordDiv(num2, mode) {
        var shift = this.length - num2.length;
        var a = this.clone();
        var b = num2;
        var bhi = b.words[b.length - 1] | 0;
        var bhiBits = this._countBits(bhi);
        shift = 26 - bhiBits;
        if (shift !== 0) {
          b = b.ushln(shift);
          a.iushln(shift);
          bhi = b.words[b.length - 1] | 0;
        }
        var m = a.length - b.length;
        var q;
        if (mode !== "mod") {
          q = new BN(null);
          q.length = m + 1;
          q.words = new Array(q.length);
          for (var i = 0; i < q.length; i++) {
            q.words[i] = 0;
          }
        }
        var diff = a.clone()._ishlnsubmul(b, 1, m);
        if (diff.negative === 0) {
          a = diff;
          if (q) {
            q.words[m] = 1;
          }
        }
        for (var j = m - 1; j >= 0; j--) {
          var qj = (a.words[b.length + j] | 0) * 67108864 + (a.words[b.length + j - 1] | 0);
          qj = Math.min(qj / bhi | 0, 67108863);
          a._ishlnsubmul(b, qj, j);
          while (a.negative !== 0) {
            qj--;
            a.negative = 0;
            a._ishlnsubmul(b, 1, j);
            if (!a.isZero()) {
              a.negative ^= 1;
            }
          }
          if (q) {
            q.words[j] = qj;
          }
        }
        if (q) {
          q.strip();
        }
        a.strip();
        if (mode !== "div" && shift !== 0) {
          a.iushrn(shift);
        }
        return {
          div: q || null,
          mod: a
        };
      };
      BN.prototype.divmod = function divmod(num2, mode, positive) {
        assert2(!num2.isZero());
        if (this.isZero()) {
          return {
            div: new BN(0),
            mod: new BN(0)
          };
        }
        var div, mod, res;
        if (this.negative !== 0 && num2.negative === 0) {
          res = this.neg().divmod(num2, mode);
          if (mode !== "mod") {
            div = res.div.neg();
          }
          if (mode !== "div") {
            mod = res.mod.neg();
            if (positive && mod.negative !== 0) {
              mod.iadd(num2);
            }
          }
          return {
            div,
            mod
          };
        }
        if (this.negative === 0 && num2.negative !== 0) {
          res = this.divmod(num2.neg(), mode);
          if (mode !== "mod") {
            div = res.div.neg();
          }
          return {
            div,
            mod: res.mod
          };
        }
        if ((this.negative & num2.negative) !== 0) {
          res = this.neg().divmod(num2.neg(), mode);
          if (mode !== "div") {
            mod = res.mod.neg();
            if (positive && mod.negative !== 0) {
              mod.isub(num2);
            }
          }
          return {
            div: res.div,
            mod
          };
        }
        if (num2.length > this.length || this.cmp(num2) < 0) {
          return {
            div: new BN(0),
            mod: this
          };
        }
        if (num2.length === 1) {
          if (mode === "div") {
            return {
              div: this.divn(num2.words[0]),
              mod: null
            };
          }
          if (mode === "mod") {
            return {
              div: null,
              mod: new BN(this.modn(num2.words[0]))
            };
          }
          return {
            div: this.divn(num2.words[0]),
            mod: new BN(this.modn(num2.words[0]))
          };
        }
        return this._wordDiv(num2, mode);
      };
      BN.prototype.div = function div(num2) {
        return this.divmod(num2, "div", false).div;
      };
      BN.prototype.mod = function mod(num2) {
        return this.divmod(num2, "mod", false).mod;
      };
      BN.prototype.umod = function umod(num2) {
        return this.divmod(num2, "mod", true).mod;
      };
      BN.prototype.divRound = function divRound(num2) {
        var dm = this.divmod(num2);
        if (dm.mod.isZero()) return dm.div;
        var mod = dm.mod.abs();
        var half = num2.abs().iushrn(1);
        var r24 = num2.words[0] & 1;
        var cmp = mod.cmp(half);
        if (cmp < 0 || r24 === 1 && cmp === 0) return dm.div;
        var up = new BN(1);
        up.negative = this.negative ^ num2.negative;
        return dm.div.iadd(up);
      };
      BN.prototype.modn = function modn(num2) {
        assert2(num2 <= 67108863);
        var p = (1 << 26) % num2;
        var acc = 0;
        for (var i = this.length - 1; i >= 0; i--) {
          acc = (p * acc + (this.words[i] | 0)) % num2;
        }
        return acc;
      };
      BN.prototype.idivn = function idivn(num2) {
        assert2(num2 <= 67108863);
        var carry = 0;
        for (var i = this.length - 1; i >= 0; i--) {
          var w = (this.words[i] | 0) + carry * 67108864;
          this.words[i] = w / num2 | 0;
          carry = w % num2;
        }
        return this.strip();
      };
      BN.prototype.divn = function divn(num2) {
        return this.clone().idivn(num2);
      };
      BN.prototype.egcd = function egcd(p) {
        assert2(p.negative === 0);
        assert2(!p.isZero());
        var x = this;
        var y = p.clone();
        if (x.negative !== 0) {
          x = x.umod(p);
        } else {
          x = x.clone();
        }
        var A = new BN(1);
        var B = new BN(0);
        var C = new BN(0);
        var D = new BN(1);
        var g = 0;
        while (x.isEven() && y.isEven()) {
          x.iushrn(1);
          y.iushrn(1);
          ++g;
        }
        var yp = y.clone();
        var xp = x.clone();
        while (!x.isZero()) {
          for (var i = 0, im = 1; (x.words[0] & im) === 0 && i < 26; ++i, im <<= 1) ;
          if (i > 0) {
            x.iushrn(i);
            while (i-- > 0) {
              if (A.isOdd() || B.isOdd()) {
                A.iadd(yp);
                B.isub(xp);
              }
              A.iushrn(1);
              B.iushrn(1);
            }
          }
          for (var j = 0, jm = 1; (y.words[0] & jm) === 0 && j < 26; ++j, jm <<= 1) ;
          if (j > 0) {
            y.iushrn(j);
            while (j-- > 0) {
              if (C.isOdd() || D.isOdd()) {
                C.iadd(yp);
                D.isub(xp);
              }
              C.iushrn(1);
              D.iushrn(1);
            }
          }
          if (x.cmp(y) >= 0) {
            x.isub(y);
            A.isub(C);
            B.isub(D);
          } else {
            y.isub(x);
            C.isub(A);
            D.isub(B);
          }
        }
        return {
          a: C,
          b: D,
          gcd: y.iushln(g)
        };
      };
      BN.prototype._invmp = function _invmp(p) {
        assert2(p.negative === 0);
        assert2(!p.isZero());
        var a = this;
        var b = p.clone();
        if (a.negative !== 0) {
          a = a.umod(p);
        } else {
          a = a.clone();
        }
        var x1 = new BN(1);
        var x2 = new BN(0);
        var delta = b.clone();
        while (a.cmpn(1) > 0 && b.cmpn(1) > 0) {
          for (var i = 0, im = 1; (a.words[0] & im) === 0 && i < 26; ++i, im <<= 1) ;
          if (i > 0) {
            a.iushrn(i);
            while (i-- > 0) {
              if (x1.isOdd()) {
                x1.iadd(delta);
              }
              x1.iushrn(1);
            }
          }
          for (var j = 0, jm = 1; (b.words[0] & jm) === 0 && j < 26; ++j, jm <<= 1) ;
          if (j > 0) {
            b.iushrn(j);
            while (j-- > 0) {
              if (x2.isOdd()) {
                x2.iadd(delta);
              }
              x2.iushrn(1);
            }
          }
          if (a.cmp(b) >= 0) {
            a.isub(b);
            x1.isub(x2);
          } else {
            b.isub(a);
            x2.isub(x1);
          }
        }
        var res;
        if (a.cmpn(1) === 0) {
          res = x1;
        } else {
          res = x2;
        }
        if (res.cmpn(0) < 0) {
          res.iadd(p);
        }
        return res;
      };
      BN.prototype.gcd = function gcd(num2) {
        if (this.isZero()) return num2.abs();
        if (num2.isZero()) return this.abs();
        var a = this.clone();
        var b = num2.clone();
        a.negative = 0;
        b.negative = 0;
        for (var shift = 0; a.isEven() && b.isEven(); shift++) {
          a.iushrn(1);
          b.iushrn(1);
        }
        do {
          while (a.isEven()) {
            a.iushrn(1);
          }
          while (b.isEven()) {
            b.iushrn(1);
          }
          var r = a.cmp(b);
          if (r < 0) {
            var t = a;
            a = b;
            b = t;
          } else if (r === 0 || b.cmpn(1) === 0) {
            break;
          }
          a.isub(b);
        } while (true);
        return b.iushln(shift);
      };
      BN.prototype.invm = function invm(num2) {
        return this.egcd(num2).a.umod(num2);
      };
      BN.prototype.isEven = function isEven() {
        return (this.words[0] & 1) === 0;
      };
      BN.prototype.isOdd = function isOdd() {
        return (this.words[0] & 1) === 1;
      };
      BN.prototype.andln = function andln(num2) {
        return this.words[0] & num2;
      };
      BN.prototype.bincn = function bincn(bit) {
        assert2(typeof bit === "number");
        var r = bit % 26;
        var s = (bit - r) / 26;
        var q = 1 << r;
        if (this.length <= s) {
          this._expand(s + 1);
          this.words[s] |= q;
          return this;
        }
        var carry = q;
        for (var i = s; carry !== 0 && i < this.length; i++) {
          var w = this.words[i] | 0;
          w += carry;
          carry = w >>> 26;
          w &= 67108863;
          this.words[i] = w;
        }
        if (carry !== 0) {
          this.words[i] = carry;
          this.length++;
        }
        return this;
      };
      BN.prototype.isZero = function isZero() {
        return this.length === 1 && this.words[0] === 0;
      };
      BN.prototype.cmpn = function cmpn(num2) {
        var negative = num2 < 0;
        if (this.negative !== 0 && !negative) return -1;
        if (this.negative === 0 && negative) return 1;
        this.strip();
        var res;
        if (this.length > 1) {
          res = 1;
        } else {
          if (negative) {
            num2 = -num2;
          }
          assert2(num2 <= 67108863, "Number is too big");
          var w = this.words[0] | 0;
          res = w === num2 ? 0 : w < num2 ? -1 : 1;
        }
        if (this.negative !== 0) return -res | 0;
        return res;
      };
      BN.prototype.cmp = function cmp(num2) {
        if (this.negative !== 0 && num2.negative === 0) return -1;
        if (this.negative === 0 && num2.negative !== 0) return 1;
        var res = this.ucmp(num2);
        if (this.negative !== 0) return -res | 0;
        return res;
      };
      BN.prototype.ucmp = function ucmp(num2) {
        if (this.length > num2.length) return 1;
        if (this.length < num2.length) return -1;
        var res = 0;
        for (var i = this.length - 1; i >= 0; i--) {
          var a = this.words[i] | 0;
          var b = num2.words[i] | 0;
          if (a === b) continue;
          if (a < b) {
            res = -1;
          } else if (a > b) {
            res = 1;
          }
          break;
        }
        return res;
      };
      BN.prototype.gtn = function gtn(num2) {
        return this.cmpn(num2) === 1;
      };
      BN.prototype.gt = function gt(num2) {
        return this.cmp(num2) === 1;
      };
      BN.prototype.gten = function gten(num2) {
        return this.cmpn(num2) >= 0;
      };
      BN.prototype.gte = function gte(num2) {
        return this.cmp(num2) >= 0;
      };
      BN.prototype.ltn = function ltn(num2) {
        return this.cmpn(num2) === -1;
      };
      BN.prototype.lt = function lt(num2) {
        return this.cmp(num2) === -1;
      };
      BN.prototype.lten = function lten(num2) {
        return this.cmpn(num2) <= 0;
      };
      BN.prototype.lte = function lte(num2) {
        return this.cmp(num2) <= 0;
      };
      BN.prototype.eqn = function eqn(num2) {
        return this.cmpn(num2) === 0;
      };
      BN.prototype.eq = function eq(num2) {
        return this.cmp(num2) === 0;
      };
      BN.red = function red(num2) {
        return new Red(num2);
      };
      BN.prototype.toRed = function toRed(ctx) {
        assert2(!this.red, "Already a number in reduction context");
        assert2(this.negative === 0, "red works only with positives");
        return ctx.convertTo(this)._forceRed(ctx);
      };
      BN.prototype.fromRed = function fromRed() {
        assert2(this.red, "fromRed works only with numbers in reduction context");
        return this.red.convertFrom(this);
      };
      BN.prototype._forceRed = function _forceRed(ctx) {
        this.red = ctx;
        return this;
      };
      BN.prototype.forceRed = function forceRed(ctx) {
        assert2(!this.red, "Already a number in reduction context");
        return this._forceRed(ctx);
      };
      BN.prototype.redAdd = function redAdd(num2) {
        assert2(this.red, "redAdd works only with red numbers");
        return this.red.add(this, num2);
      };
      BN.prototype.redIAdd = function redIAdd(num2) {
        assert2(this.red, "redIAdd works only with red numbers");
        return this.red.iadd(this, num2);
      };
      BN.prototype.redSub = function redSub(num2) {
        assert2(this.red, "redSub works only with red numbers");
        return this.red.sub(this, num2);
      };
      BN.prototype.redISub = function redISub(num2) {
        assert2(this.red, "redISub works only with red numbers");
        return this.red.isub(this, num2);
      };
      BN.prototype.redShl = function redShl(num2) {
        assert2(this.red, "redShl works only with red numbers");
        return this.red.shl(this, num2);
      };
      BN.prototype.redMul = function redMul(num2) {
        assert2(this.red, "redMul works only with red numbers");
        this.red._verify2(this, num2);
        return this.red.mul(this, num2);
      };
      BN.prototype.redIMul = function redIMul(num2) {
        assert2(this.red, "redMul works only with red numbers");
        this.red._verify2(this, num2);
        return this.red.imul(this, num2);
      };
      BN.prototype.redSqr = function redSqr() {
        assert2(this.red, "redSqr works only with red numbers");
        this.red._verify1(this);
        return this.red.sqr(this);
      };
      BN.prototype.redISqr = function redISqr() {
        assert2(this.red, "redISqr works only with red numbers");
        this.red._verify1(this);
        return this.red.isqr(this);
      };
      BN.prototype.redSqrt = function redSqrt() {
        assert2(this.red, "redSqrt works only with red numbers");
        this.red._verify1(this);
        return this.red.sqrt(this);
      };
      BN.prototype.redInvm = function redInvm() {
        assert2(this.red, "redInvm works only with red numbers");
        this.red._verify1(this);
        return this.red.invm(this);
      };
      BN.prototype.redNeg = function redNeg() {
        assert2(this.red, "redNeg works only with red numbers");
        this.red._verify1(this);
        return this.red.neg(this);
      };
      BN.prototype.redPow = function redPow(num2) {
        assert2(this.red && !num2.red, "redPow(normalNum)");
        this.red._verify1(this);
        return this.red.pow(this, num2);
      };
      var primes = {
        k256: null,
        p224: null,
        p192: null,
        p25519: null
      };
      function MPrime(name, p) {
        this.name = name;
        this.p = new BN(p, 16);
        this.n = this.p.bitLength();
        this.k = new BN(1).iushln(this.n).isub(this.p);
        this.tmp = this._tmp();
      }
      MPrime.prototype._tmp = function _tmp() {
        var tmp = new BN(null);
        tmp.words = new Array(Math.ceil(this.n / 13));
        return tmp;
      };
      MPrime.prototype.ireduce = function ireduce(num2) {
        var r = num2;
        var rlen;
        do {
          this.split(r, this.tmp);
          r = this.imulK(r);
          r = r.iadd(this.tmp);
          rlen = r.bitLength();
        } while (rlen > this.n);
        var cmp = rlen < this.n ? -1 : r.ucmp(this.p);
        if (cmp === 0) {
          r.words[0] = 0;
          r.length = 1;
        } else if (cmp > 0) {
          r.isub(this.p);
        } else {
          if (r.strip !== void 0) {
            r.strip();
          } else {
            r._strip();
          }
        }
        return r;
      };
      MPrime.prototype.split = function split(input, out) {
        input.iushrn(this.n, 0, out);
      };
      MPrime.prototype.imulK = function imulK(num2) {
        return num2.imul(this.k);
      };
      function K256() {
        MPrime.call(
          this,
          "k256",
          "ffffffff ffffffff ffffffff ffffffff ffffffff ffffffff fffffffe fffffc2f"
        );
      }
      inherits(K256, MPrime);
      K256.prototype.split = function split(input, output) {
        var mask = 4194303;
        var outLen = Math.min(input.length, 9);
        for (var i = 0; i < outLen; i++) {
          output.words[i] = input.words[i];
        }
        output.length = outLen;
        if (input.length <= 9) {
          input.words[0] = 0;
          input.length = 1;
          return;
        }
        var prev = input.words[9];
        output.words[output.length++] = prev & mask;
        for (i = 10; i < input.length; i++) {
          var next = input.words[i] | 0;
          input.words[i - 10] = (next & mask) << 4 | prev >>> 22;
          prev = next;
        }
        prev >>>= 22;
        input.words[i - 10] = prev;
        if (prev === 0 && input.length > 10) {
          input.length -= 10;
        } else {
          input.length -= 9;
        }
      };
      K256.prototype.imulK = function imulK(num2) {
        num2.words[num2.length] = 0;
        num2.words[num2.length + 1] = 0;
        num2.length += 2;
        var lo = 0;
        for (var i = 0; i < num2.length; i++) {
          var w = num2.words[i] | 0;
          lo += w * 977;
          num2.words[i] = lo & 67108863;
          lo = w * 64 + (lo / 67108864 | 0);
        }
        if (num2.words[num2.length - 1] === 0) {
          num2.length--;
          if (num2.words[num2.length - 1] === 0) {
            num2.length--;
          }
        }
        return num2;
      };
      function P224() {
        MPrime.call(
          this,
          "p224",
          "ffffffff ffffffff ffffffff ffffffff 00000000 00000000 00000001"
        );
      }
      inherits(P224, MPrime);
      function P192() {
        MPrime.call(
          this,
          "p192",
          "ffffffff ffffffff ffffffff fffffffe ffffffff ffffffff"
        );
      }
      inherits(P192, MPrime);
      function P25519() {
        MPrime.call(
          this,
          "25519",
          "7fffffffffffffff ffffffffffffffff ffffffffffffffff ffffffffffffffed"
        );
      }
      inherits(P25519, MPrime);
      P25519.prototype.imulK = function imulK(num2) {
        var carry = 0;
        for (var i = 0; i < num2.length; i++) {
          var hi = (num2.words[i] | 0) * 19 + carry;
          var lo = hi & 67108863;
          hi >>>= 26;
          num2.words[i] = lo;
          carry = hi;
        }
        if (carry !== 0) {
          num2.words[num2.length++] = carry;
        }
        return num2;
      };
      BN._prime = function prime(name) {
        if (primes[name]) return primes[name];
        var prime2;
        if (name === "k256") {
          prime2 = new K256();
        } else if (name === "p224") {
          prime2 = new P224();
        } else if (name === "p192") {
          prime2 = new P192();
        } else if (name === "p25519") {
          prime2 = new P25519();
        } else {
          throw new Error("Unknown prime " + name);
        }
        primes[name] = prime2;
        return prime2;
      };
      function Red(m) {
        if (typeof m === "string") {
          var prime = BN._prime(m);
          this.m = prime.p;
          this.prime = prime;
        } else {
          assert2(m.gtn(1), "modulus must be greater than 1");
          this.m = m;
          this.prime = null;
        }
      }
      Red.prototype._verify1 = function _verify1(a) {
        assert2(a.negative === 0, "red works only with positives");
        assert2(a.red, "red works only with red numbers");
      };
      Red.prototype._verify2 = function _verify2(a, b) {
        assert2((a.negative | b.negative) === 0, "red works only with positives");
        assert2(
          a.red && a.red === b.red,
          "red works only with red numbers"
        );
      };
      Red.prototype.imod = function imod(a) {
        if (this.prime) return this.prime.ireduce(a)._forceRed(this);
        return a.umod(this.m)._forceRed(this);
      };
      Red.prototype.neg = function neg(a) {
        if (a.isZero()) {
          return a.clone();
        }
        return this.m.sub(a)._forceRed(this);
      };
      Red.prototype.add = function add(a, b) {
        this._verify2(a, b);
        var res = a.add(b);
        if (res.cmp(this.m) >= 0) {
          res.isub(this.m);
        }
        return res._forceRed(this);
      };
      Red.prototype.iadd = function iadd(a, b) {
        this._verify2(a, b);
        var res = a.iadd(b);
        if (res.cmp(this.m) >= 0) {
          res.isub(this.m);
        }
        return res;
      };
      Red.prototype.sub = function sub(a, b) {
        this._verify2(a, b);
        var res = a.sub(b);
        if (res.cmpn(0) < 0) {
          res.iadd(this.m);
        }
        return res._forceRed(this);
      };
      Red.prototype.isub = function isub(a, b) {
        this._verify2(a, b);
        var res = a.isub(b);
        if (res.cmpn(0) < 0) {
          res.iadd(this.m);
        }
        return res;
      };
      Red.prototype.shl = function shl(a, num2) {
        this._verify1(a);
        return this.imod(a.ushln(num2));
      };
      Red.prototype.imul = function imul(a, b) {
        this._verify2(a, b);
        return this.imod(a.imul(b));
      };
      Red.prototype.mul = function mul(a, b) {
        this._verify2(a, b);
        return this.imod(a.mul(b));
      };
      Red.prototype.isqr = function isqr(a) {
        return this.imul(a, a.clone());
      };
      Red.prototype.sqr = function sqr(a) {
        return this.mul(a, a);
      };
      Red.prototype.sqrt = function sqrt(a) {
        if (a.isZero()) return a.clone();
        var mod3 = this.m.andln(3);
        assert2(mod3 % 2 === 1);
        if (mod3 === 3) {
          var pow = this.m.add(new BN(1)).iushrn(2);
          return this.pow(a, pow);
        }
        var q = this.m.subn(1);
        var s = 0;
        while (!q.isZero() && q.andln(1) === 0) {
          s++;
          q.iushrn(1);
        }
        assert2(!q.isZero());
        var one = new BN(1).toRed(this);
        var nOne = one.redNeg();
        var lpow = this.m.subn(1).iushrn(1);
        var z = this.m.bitLength();
        z = new BN(2 * z * z).toRed(this);
        while (this.pow(z, lpow).cmp(nOne) !== 0) {
          z.redIAdd(nOne);
        }
        var c = this.pow(z, q);
        var r = this.pow(a, q.addn(1).iushrn(1));
        var t = this.pow(a, q);
        var m = s;
        while (t.cmp(one) !== 0) {
          var tmp = t;
          for (var i = 0; tmp.cmp(one) !== 0; i++) {
            tmp = tmp.redSqr();
          }
          assert2(i < m);
          var b = this.pow(c, new BN(1).iushln(m - i - 1));
          r = r.redMul(b);
          c = b.redSqr();
          t = t.redMul(c);
          m = i;
        }
        return r;
      };
      Red.prototype.invm = function invm(a) {
        var inv = a._invmp(this.m);
        if (inv.negative !== 0) {
          inv.negative = 0;
          return this.imod(inv).redNeg();
        } else {
          return this.imod(inv);
        }
      };
      Red.prototype.pow = function pow(a, num2) {
        if (num2.isZero()) return new BN(1).toRed(this);
        if (num2.cmpn(1) === 0) return a.clone();
        var windowSize = 4;
        var wnd = new Array(1 << windowSize);
        wnd[0] = new BN(1).toRed(this);
        wnd[1] = a;
        for (var i = 2; i < wnd.length; i++) {
          wnd[i] = this.mul(wnd[i - 1], a);
        }
        var res = wnd[0];
        var current = 0;
        var currentLen = 0;
        var start = num2.bitLength() % 26;
        if (start === 0) {
          start = 26;
        }
        for (i = num2.length - 1; i >= 0; i--) {
          var word = num2.words[i];
          for (var j = start - 1; j >= 0; j--) {
            var bit = word >> j & 1;
            if (res !== wnd[0]) {
              res = this.sqr(res);
            }
            if (bit === 0 && current === 0) {
              currentLen = 0;
              continue;
            }
            current <<= 1;
            current |= bit;
            currentLen++;
            if (currentLen !== windowSize && (i !== 0 || j !== 0)) continue;
            res = this.mul(res, wnd[current]);
            currentLen = 0;
            current = 0;
          }
          start = 26;
        }
        return res;
      };
      Red.prototype.convertTo = function convertTo(num2) {
        var r = num2.umod(this.m);
        return r === num2 ? r.clone() : r;
      };
      Red.prototype.convertFrom = function convertFrom(num2) {
        var res = num2.clone();
        res.red = null;
        return res;
      };
      BN.mont = function mont(num2) {
        return new Mont(num2);
      };
      function Mont(m) {
        Red.call(this, m);
        this.shift = this.m.bitLength();
        if (this.shift % 26 !== 0) {
          this.shift += 26 - this.shift % 26;
        }
        this.r = new BN(1).iushln(this.shift);
        this.r2 = this.imod(this.r.sqr());
        this.rinv = this.r._invmp(this.m);
        this.minv = this.rinv.mul(this.r).isubn(1).div(this.m);
        this.minv = this.minv.umod(this.r);
        this.minv = this.r.sub(this.minv);
      }
      inherits(Mont, Red);
      Mont.prototype.convertTo = function convertTo(num2) {
        return this.imod(num2.ushln(this.shift));
      };
      Mont.prototype.convertFrom = function convertFrom(num2) {
        var r = this.imod(num2.mul(this.rinv));
        r.red = null;
        return r;
      };
      Mont.prototype.imul = function imul(a, b) {
        if (a.isZero() || b.isZero()) {
          a.words[0] = 0;
          a.length = 1;
          return a;
        }
        var t = a.imul(b);
        var c = t.maskn(this.shift).mul(this.minv).imaskn(this.shift).mul(this.m);
        var u = t.isub(c).iushrn(this.shift);
        var res = u;
        if (u.cmp(this.m) >= 0) {
          res = u.isub(this.m);
        } else if (u.cmpn(0) < 0) {
          res = u.iadd(this.m);
        }
        return res._forceRed(this);
      };
      Mont.prototype.mul = function mul(a, b) {
        if (a.isZero() || b.isZero()) return new BN(0)._forceRed(this);
        var t = a.mul(b);
        var c = t.maskn(this.shift).mul(this.minv).imaskn(this.shift).mul(this.m);
        var u = t.isub(c).iushrn(this.shift);
        var res = u;
        if (u.cmp(this.m) >= 0) {
          res = u.isub(this.m);
        } else if (u.cmpn(0) < 0) {
          res = u.iadd(this.m);
        }
        return res._forceRed(this);
      };
      Mont.prototype.invm = function invm(a) {
        var res = this.imod(a._invmp(this.m).mul(this.r2));
        return res._forceRed(this);
      };
    })(typeof module === "undefined" || module, exports);
  }
});

// node_modules/inherits/inherits_browser.js
var require_inherits_browser = __commonJS({
  "node_modules/inherits/inherits_browser.js"(exports, module) {
    if (typeof Object.create === "function") {
      module.exports = function inherits(ctor, superCtor) {
        if (superCtor) {
          ctor.super_ = superCtor;
          ctor.prototype = Object.create(superCtor.prototype, {
            constructor: {
              value: ctor,
              enumerable: false,
              writable: true,
              configurable: true
            }
          });
        }
      };
    } else {
      module.exports = function inherits(ctor, superCtor) {
        if (superCtor) {
          ctor.super_ = superCtor;
          var TempCtor = function() {
          };
          TempCtor.prototype = superCtor.prototype;
          ctor.prototype = new TempCtor();
          ctor.prototype.constructor = ctor;
        }
      };
    }
  }
});

// node_modules/inherits/inherits.js
var require_inherits = __commonJS({
  "node_modules/inherits/inherits.js"(exports, module) {
    try {
      util = __require("util");
      if (typeof util.inherits !== "function") throw "";
      module.exports = util.inherits;
    } catch (e) {
      module.exports = require_inherits_browser();
    }
    var util;
  }
});

// node_modules/safer-buffer/safer.js
var require_safer = __commonJS({
  "node_modules/safer-buffer/safer.js"(exports, module) {
    "use strict";
    var buffer = __require("buffer");
    var Buffer2 = buffer.Buffer;
    var safer = {};
    var key;
    for (key in buffer) {
      if (!buffer.hasOwnProperty(key)) continue;
      if (key === "SlowBuffer" || key === "Buffer") continue;
      safer[key] = buffer[key];
    }
    var Safer = safer.Buffer = {};
    for (key in Buffer2) {
      if (!Buffer2.hasOwnProperty(key)) continue;
      if (key === "allocUnsafe" || key === "allocUnsafeSlow") continue;
      Safer[key] = Buffer2[key];
    }
    safer.Buffer.prototype = Buffer2.prototype;
    if (!Safer.from || Safer.from === Uint8Array.from) {
      Safer.from = function(value, encodingOrOffset, length) {
        if (typeof value === "number") {
          throw new TypeError('The "value" argument must not be of type number. Received type ' + typeof value);
        }
        if (value && typeof value.length === "undefined") {
          throw new TypeError("The first argument must be one of type string, Buffer, ArrayBuffer, Array, or Array-like Object. Received type " + typeof value);
        }
        return Buffer2(value, encodingOrOffset, length);
      };
    }
    if (!Safer.alloc) {
      Safer.alloc = function(size, fill, encoding) {
        if (typeof size !== "number") {
          throw new TypeError('The "size" argument must be of type number. Received type ' + typeof size);
        }
        if (size < 0 || size >= 2 * (1 << 30)) {
          throw new RangeError('The value "' + size + '" is invalid for option "size"');
        }
        var buf = Buffer2(size);
        if (!fill || fill.length === 0) {
          buf.fill(0);
        } else if (typeof encoding === "string") {
          buf.fill(fill, encoding);
        } else {
          buf.fill(fill);
        }
        return buf;
      };
    }
    if (!safer.kStringMaxLength) {
      try {
        safer.kStringMaxLength = process.binding("buffer").kStringMaxLength;
      } catch (e) {
      }
    }
    if (!safer.constants) {
      safer.constants = {
        MAX_LENGTH: safer.kMaxLength
      };
      if (safer.kStringMaxLength) {
        safer.constants.MAX_STRING_LENGTH = safer.kStringMaxLength;
      }
    }
    module.exports = safer;
  }
});

// node_modules/asn1.js/lib/asn1/base/reporter.js
var require_reporter = __commonJS({
  "node_modules/asn1.js/lib/asn1/base/reporter.js"(exports) {
    "use strict";
    var inherits = require_inherits();
    function Reporter(options) {
      this._reporterState = {
        obj: null,
        path: [],
        options: options || {},
        errors: []
      };
    }
    exports.Reporter = Reporter;
    Reporter.prototype.isError = function isError(obj) {
      return obj instanceof ReporterError;
    };
    Reporter.prototype.save = function save() {
      const state = this._reporterState;
      return { obj: state.obj, pathLen: state.path.length };
    };
    Reporter.prototype.restore = function restore(data) {
      const state = this._reporterState;
      state.obj = data.obj;
      state.path = state.path.slice(0, data.pathLen);
    };
    Reporter.prototype.enterKey = function enterKey(key) {
      return this._reporterState.path.push(key);
    };
    Reporter.prototype.exitKey = function exitKey(index) {
      const state = this._reporterState;
      state.path = state.path.slice(0, index - 1);
    };
    Reporter.prototype.leaveKey = function leaveKey(index, key, value) {
      const state = this._reporterState;
      this.exitKey(index);
      if (state.obj !== null)
        state.obj[key] = value;
    };
    Reporter.prototype.path = function path() {
      return this._reporterState.path.join("/");
    };
    Reporter.prototype.enterObject = function enterObject() {
      const state = this._reporterState;
      const prev = state.obj;
      state.obj = {};
      return prev;
    };
    Reporter.prototype.leaveObject = function leaveObject(prev) {
      const state = this._reporterState;
      const now = state.obj;
      state.obj = prev;
      return now;
    };
    Reporter.prototype.error = function error(msg) {
      let err;
      const state = this._reporterState;
      const inherited = msg instanceof ReporterError;
      if (inherited) {
        err = msg;
      } else {
        err = new ReporterError(state.path.map(function(elem) {
          return "[" + JSON.stringify(elem) + "]";
        }).join(""), msg.message || msg, msg.stack);
      }
      if (!state.options.partial)
        throw err;
      if (!inherited)
        state.errors.push(err);
      return err;
    };
    Reporter.prototype.wrapResult = function wrapResult(result) {
      const state = this._reporterState;
      if (!state.options.partial)
        return result;
      return {
        result: this.isError(result) ? null : result,
        errors: state.errors
      };
    };
    function ReporterError(path, msg) {
      this.path = path;
      this.rethrow(msg);
    }
    inherits(ReporterError, Error);
    ReporterError.prototype.rethrow = function rethrow(msg) {
      this.message = msg + " at: " + (this.path || "(shallow)");
      if (Error.captureStackTrace)
        Error.captureStackTrace(this, ReporterError);
      if (!this.stack) {
        try {
          throw new Error(this.message);
        } catch (e) {
          this.stack = e.stack;
        }
      }
      return this;
    };
  }
});

// node_modules/asn1.js/lib/asn1/base/buffer.js
var require_buffer = __commonJS({
  "node_modules/asn1.js/lib/asn1/base/buffer.js"(exports) {
    "use strict";
    var inherits = require_inherits();
    var Reporter = require_reporter().Reporter;
    var Buffer2 = require_safer().Buffer;
    function DecoderBuffer(base, options) {
      Reporter.call(this, options);
      if (!Buffer2.isBuffer(base)) {
        this.error("Input not Buffer");
        return;
      }
      this.base = base;
      this.offset = 0;
      this.length = base.length;
    }
    inherits(DecoderBuffer, Reporter);
    exports.DecoderBuffer = DecoderBuffer;
    DecoderBuffer.isDecoderBuffer = function isDecoderBuffer(data) {
      if (data instanceof DecoderBuffer) {
        return true;
      }
      const isCompatible = typeof data === "object" && Buffer2.isBuffer(data.base) && data.constructor.name === "DecoderBuffer" && typeof data.offset === "number" && typeof data.length === "number" && typeof data.save === "function" && typeof data.restore === "function" && typeof data.isEmpty === "function" && typeof data.readUInt8 === "function" && typeof data.skip === "function" && typeof data.raw === "function";
      return isCompatible;
    };
    DecoderBuffer.prototype.save = function save() {
      return { offset: this.offset, reporter: Reporter.prototype.save.call(this) };
    };
    DecoderBuffer.prototype.restore = function restore(save) {
      const res = new DecoderBuffer(this.base);
      res.offset = save.offset;
      res.length = this.offset;
      this.offset = save.offset;
      Reporter.prototype.restore.call(this, save.reporter);
      return res;
    };
    DecoderBuffer.prototype.isEmpty = function isEmpty() {
      return this.offset === this.length;
    };
    DecoderBuffer.prototype.readUInt8 = function readUInt8(fail) {
      if (this.offset + 1 <= this.length)
        return this.base.readUInt8(this.offset++, true);
      else
        return this.error(fail || "DecoderBuffer overrun");
    };
    DecoderBuffer.prototype.skip = function skip(bytes, fail) {
      if (!(this.offset + bytes <= this.length))
        return this.error(fail || "DecoderBuffer overrun");
      const res = new DecoderBuffer(this.base);
      res._reporterState = this._reporterState;
      res.offset = this.offset;
      res.length = this.offset + bytes;
      this.offset += bytes;
      return res;
    };
    DecoderBuffer.prototype.raw = function raw(save) {
      return this.base.slice(save ? save.offset : this.offset, this.length);
    };
    function EncoderBuffer(value, reporter) {
      if (Array.isArray(value)) {
        this.length = 0;
        this.value = value.map(function(item) {
          if (!EncoderBuffer.isEncoderBuffer(item))
            item = new EncoderBuffer(item, reporter);
          this.length += item.length;
          return item;
        }, this);
      } else if (typeof value === "number") {
        if (!(0 <= value && value <= 255))
          return reporter.error("non-byte EncoderBuffer value");
        this.value = value;
        this.length = 1;
      } else if (typeof value === "string") {
        this.value = value;
        this.length = Buffer2.byteLength(value);
      } else if (Buffer2.isBuffer(value)) {
        this.value = value;
        this.length = value.length;
      } else {
        return reporter.error("Unsupported type: " + typeof value);
      }
    }
    exports.EncoderBuffer = EncoderBuffer;
    EncoderBuffer.isEncoderBuffer = function isEncoderBuffer(data) {
      if (data instanceof EncoderBuffer) {
        return true;
      }
      const isCompatible = typeof data === "object" && data.constructor.name === "EncoderBuffer" && typeof data.length === "number" && typeof data.join === "function";
      return isCompatible;
    };
    EncoderBuffer.prototype.join = function join(out, offset) {
      if (!out)
        out = Buffer2.alloc(this.length);
      if (!offset)
        offset = 0;
      if (this.length === 0)
        return out;
      if (Array.isArray(this.value)) {
        this.value.forEach(function(item) {
          item.join(out, offset);
          offset += item.length;
        });
      } else {
        if (typeof this.value === "number")
          out[offset] = this.value;
        else if (typeof this.value === "string")
          out.write(this.value, offset);
        else if (Buffer2.isBuffer(this.value))
          this.value.copy(out, offset);
        offset += this.length;
      }
      return out;
    };
  }
});

// node_modules/minimalistic-assert/index.js
var require_minimalistic_assert = __commonJS({
  "node_modules/minimalistic-assert/index.js"(exports, module) {
    module.exports = assert2;
    function assert2(val, msg) {
      if (!val)
        throw new Error(msg || "Assertion failed");
    }
    assert2.equal = function assertEqual(l, r, msg) {
      if (l != r)
        throw new Error(msg || "Assertion failed: " + l + " != " + r);
    };
  }
});

// node_modules/asn1.js/lib/asn1/base/node.js
var require_node2 = __commonJS({
  "node_modules/asn1.js/lib/asn1/base/node.js"(exports, module) {
    "use strict";
    var Reporter = require_reporter().Reporter;
    var EncoderBuffer = require_buffer().EncoderBuffer;
    var DecoderBuffer = require_buffer().DecoderBuffer;
    var assert2 = require_minimalistic_assert();
    var tags = [
      "seq",
      "seqof",
      "set",
      "setof",
      "objid",
      "bool",
      "gentime",
      "utctime",
      "null_",
      "enum",
      "int",
      "objDesc",
      "bitstr",
      "bmpstr",
      "charstr",
      "genstr",
      "graphstr",
      "ia5str",
      "iso646str",
      "numstr",
      "octstr",
      "printstr",
      "t61str",
      "unistr",
      "utf8str",
      "videostr"
    ];
    var methods = [
      "key",
      "obj",
      "use",
      "optional",
      "explicit",
      "implicit",
      "def",
      "choice",
      "any",
      "contains"
    ].concat(tags);
    var overrided = [
      "_peekTag",
      "_decodeTag",
      "_use",
      "_decodeStr",
      "_decodeObjid",
      "_decodeTime",
      "_decodeNull",
      "_decodeInt",
      "_decodeBool",
      "_decodeList",
      "_encodeComposite",
      "_encodeStr",
      "_encodeObjid",
      "_encodeTime",
      "_encodeNull",
      "_encodeInt",
      "_encodeBool"
    ];
    function Node(enc, parent, name) {
      const state = {};
      this._baseState = state;
      state.name = name;
      state.enc = enc;
      state.parent = parent || null;
      state.children = null;
      state.tag = null;
      state.args = null;
      state.reverseArgs = null;
      state.choice = null;
      state.optional = false;
      state.any = false;
      state.obj = false;
      state.use = null;
      state.useDecoder = null;
      state.key = null;
      state["default"] = null;
      state.explicit = null;
      state.implicit = null;
      state.contains = null;
      if (!state.parent) {
        state.children = [];
        this._wrap();
      }
    }
    module.exports = Node;
    var stateProps = [
      "enc",
      "parent",
      "children",
      "tag",
      "args",
      "reverseArgs",
      "choice",
      "optional",
      "any",
      "obj",
      "use",
      "alteredUse",
      "key",
      "default",
      "explicit",
      "implicit",
      "contains"
    ];
    Node.prototype.clone = function clone() {
      const state = this._baseState;
      const cstate = {};
      stateProps.forEach(function(prop) {
        cstate[prop] = state[prop];
      });
      const res = new this.constructor(cstate.parent);
      res._baseState = cstate;
      return res;
    };
    Node.prototype._wrap = function wrap() {
      const state = this._baseState;
      methods.forEach(function(method) {
        this[method] = function _wrappedMethod() {
          const clone = new this.constructor(this);
          state.children.push(clone);
          return clone[method].apply(clone, arguments);
        };
      }, this);
    };
    Node.prototype._init = function init(body) {
      const state = this._baseState;
      assert2(state.parent === null);
      body.call(this);
      state.children = state.children.filter(function(child) {
        return child._baseState.parent === this;
      }, this);
      assert2.equal(state.children.length, 1, "Root node can have only one child");
    };
    Node.prototype._useArgs = function useArgs(args) {
      const state = this._baseState;
      const children = args.filter(function(arg) {
        return arg instanceof this.constructor;
      }, this);
      args = args.filter(function(arg) {
        return !(arg instanceof this.constructor);
      }, this);
      if (children.length !== 0) {
        assert2(state.children === null);
        state.children = children;
        children.forEach(function(child) {
          child._baseState.parent = this;
        }, this);
      }
      if (args.length !== 0) {
        assert2(state.args === null);
        state.args = args;
        state.reverseArgs = args.map(function(arg) {
          if (typeof arg !== "object" || arg.constructor !== Object)
            return arg;
          const res = {};
          Object.keys(arg).forEach(function(key) {
            if (key == (key | 0))
              key |= 0;
            const value = arg[key];
            res[value] = key;
          });
          return res;
        });
      }
    };
    overrided.forEach(function(method) {
      Node.prototype[method] = function _overrided() {
        const state = this._baseState;
        throw new Error(method + " not implemented for encoding: " + state.enc);
      };
    });
    tags.forEach(function(tag) {
      Node.prototype[tag] = function _tagMethod() {
        const state = this._baseState;
        const args = Array.prototype.slice.call(arguments);
        assert2(state.tag === null);
        state.tag = tag;
        this._useArgs(args);
        return this;
      };
    });
    Node.prototype.use = function use(item) {
      assert2(item);
      const state = this._baseState;
      assert2(state.use === null);
      state.use = item;
      return this;
    };
    Node.prototype.optional = function optional() {
      const state = this._baseState;
      state.optional = true;
      return this;
    };
    Node.prototype.def = function def(val) {
      const state = this._baseState;
      assert2(state["default"] === null);
      state["default"] = val;
      state.optional = true;
      return this;
    };
    Node.prototype.explicit = function explicit(num2) {
      const state = this._baseState;
      assert2(state.explicit === null && state.implicit === null);
      state.explicit = num2;
      return this;
    };
    Node.prototype.implicit = function implicit(num2) {
      const state = this._baseState;
      assert2(state.explicit === null && state.implicit === null);
      state.implicit = num2;
      return this;
    };
    Node.prototype.obj = function obj() {
      const state = this._baseState;
      const args = Array.prototype.slice.call(arguments);
      state.obj = true;
      if (args.length !== 0)
        this._useArgs(args);
      return this;
    };
    Node.prototype.key = function key(newKey) {
      const state = this._baseState;
      assert2(state.key === null);
      state.key = newKey;
      return this;
    };
    Node.prototype.any = function any() {
      const state = this._baseState;
      state.any = true;
      return this;
    };
    Node.prototype.choice = function choice(obj) {
      const state = this._baseState;
      assert2(state.choice === null);
      state.choice = obj;
      this._useArgs(Object.keys(obj).map(function(key) {
        return obj[key];
      }));
      return this;
    };
    Node.prototype.contains = function contains(item) {
      const state = this._baseState;
      assert2(state.use === null);
      state.contains = item;
      return this;
    };
    Node.prototype._decode = function decode(input, options) {
      const state = this._baseState;
      if (state.parent === null)
        return input.wrapResult(state.children[0]._decode(input, options));
      let result = state["default"];
      let present = true;
      let prevKey = null;
      if (state.key !== null)
        prevKey = input.enterKey(state.key);
      if (state.optional) {
        let tag = null;
        if (state.explicit !== null)
          tag = state.explicit;
        else if (state.implicit !== null)
          tag = state.implicit;
        else if (state.tag !== null)
          tag = state.tag;
        if (tag === null && !state.any) {
          const save = input.save();
          try {
            if (state.choice === null)
              this._decodeGeneric(state.tag, input, options);
            else
              this._decodeChoice(input, options);
            present = true;
          } catch (e) {
            present = false;
          }
          input.restore(save);
        } else {
          present = this._peekTag(input, tag, state.any);
          if (input.isError(present))
            return present;
        }
      }
      let prevObj;
      if (state.obj && present)
        prevObj = input.enterObject();
      if (present) {
        if (state.explicit !== null) {
          const explicit = this._decodeTag(input, state.explicit);
          if (input.isError(explicit))
            return explicit;
          input = explicit;
        }
        const start = input.offset;
        if (state.use === null && state.choice === null) {
          let save;
          if (state.any)
            save = input.save();
          const body = this._decodeTag(
            input,
            state.implicit !== null ? state.implicit : state.tag,
            state.any
          );
          if (input.isError(body))
            return body;
          if (state.any)
            result = input.raw(save);
          else
            input = body;
        }
        if (options && options.track && state.tag !== null)
          options.track(input.path(), start, input.length, "tagged");
        if (options && options.track && state.tag !== null)
          options.track(input.path(), input.offset, input.length, "content");
        if (state.any) {
        } else if (state.choice === null) {
          result = this._decodeGeneric(state.tag, input, options);
        } else {
          result = this._decodeChoice(input, options);
        }
        if (input.isError(result))
          return result;
        if (!state.any && state.choice === null && state.children !== null) {
          state.children.forEach(function decodeChildren(child) {
            child._decode(input, options);
          });
        }
        if (state.contains && (state.tag === "octstr" || state.tag === "bitstr")) {
          const data = new DecoderBuffer(result);
          result = this._getUse(state.contains, input._reporterState.obj)._decode(data, options);
        }
      }
      if (state.obj && present)
        result = input.leaveObject(prevObj);
      if (state.key !== null && (result !== null || present === true))
        input.leaveKey(prevKey, state.key, result);
      else if (prevKey !== null)
        input.exitKey(prevKey);
      return result;
    };
    Node.prototype._decodeGeneric = function decodeGeneric(tag, input, options) {
      const state = this._baseState;
      if (tag === "seq" || tag === "set")
        return null;
      if (tag === "seqof" || tag === "setof")
        return this._decodeList(input, tag, state.args[0], options);
      else if (/str$/.test(tag))
        return this._decodeStr(input, tag, options);
      else if (tag === "objid" && state.args)
        return this._decodeObjid(input, state.args[0], state.args[1], options);
      else if (tag === "objid")
        return this._decodeObjid(input, null, null, options);
      else if (tag === "gentime" || tag === "utctime")
        return this._decodeTime(input, tag, options);
      else if (tag === "null_")
        return this._decodeNull(input, options);
      else if (tag === "bool")
        return this._decodeBool(input, options);
      else if (tag === "objDesc")
        return this._decodeStr(input, tag, options);
      else if (tag === "int" || tag === "enum")
        return this._decodeInt(input, state.args && state.args[0], options);
      if (state.use !== null) {
        return this._getUse(state.use, input._reporterState.obj)._decode(input, options);
      } else {
        return input.error("unknown tag: " + tag);
      }
    };
    Node.prototype._getUse = function _getUse(entity, obj) {
      const state = this._baseState;
      state.useDecoder = this._use(entity, obj);
      assert2(state.useDecoder._baseState.parent === null);
      state.useDecoder = state.useDecoder._baseState.children[0];
      if (state.implicit !== state.useDecoder._baseState.implicit) {
        state.useDecoder = state.useDecoder.clone();
        state.useDecoder._baseState.implicit = state.implicit;
      }
      return state.useDecoder;
    };
    Node.prototype._decodeChoice = function decodeChoice(input, options) {
      const state = this._baseState;
      let result = null;
      let match = false;
      Object.keys(state.choice).some(function(key) {
        const save = input.save();
        const node = state.choice[key];
        try {
          const value = node._decode(input, options);
          if (input.isError(value))
            return false;
          result = { type: key, value };
          match = true;
        } catch (e) {
          input.restore(save);
          return false;
        }
        return true;
      }, this);
      if (!match)
        return input.error("Choice not matched");
      return result;
    };
    Node.prototype._createEncoderBuffer = function createEncoderBuffer(data) {
      return new EncoderBuffer(data, this.reporter);
    };
    Node.prototype._encode = function encode(data, reporter, parent) {
      const state = this._baseState;
      if (state["default"] !== null && state["default"] === data)
        return;
      const result = this._encodeValue(data, reporter, parent);
      if (result === void 0)
        return;
      if (this._skipDefault(result, reporter, parent))
        return;
      return result;
    };
    Node.prototype._encodeValue = function encode(data, reporter, parent) {
      const state = this._baseState;
      if (state.parent === null)
        return state.children[0]._encode(data, reporter || new Reporter());
      let result = null;
      this.reporter = reporter;
      if (state.optional && data === void 0) {
        if (state["default"] !== null)
          data = state["default"];
        else
          return;
      }
      let content = null;
      let primitive = false;
      if (state.any) {
        result = this._createEncoderBuffer(data);
      } else if (state.choice) {
        result = this._encodeChoice(data, reporter);
      } else if (state.contains) {
        content = this._getUse(state.contains, parent)._encode(data, reporter);
        primitive = true;
      } else if (state.children) {
        content = state.children.map(function(child) {
          if (child._baseState.tag === "null_")
            return child._encode(null, reporter, data);
          if (child._baseState.key === null)
            return reporter.error("Child should have a key");
          const prevKey = reporter.enterKey(child._baseState.key);
          if (typeof data !== "object")
            return reporter.error("Child expected, but input is not object");
          const res = child._encode(data[child._baseState.key], reporter, data);
          reporter.leaveKey(prevKey);
          return res;
        }, this).filter(function(child) {
          return child;
        });
        content = this._createEncoderBuffer(content);
      } else {
        if (state.tag === "seqof" || state.tag === "setof") {
          if (!(state.args && state.args.length === 1))
            return reporter.error("Too many args for : " + state.tag);
          if (!Array.isArray(data))
            return reporter.error("seqof/setof, but data is not Array");
          const child = this.clone();
          child._baseState.implicit = null;
          content = this._createEncoderBuffer(data.map(function(item) {
            const state2 = this._baseState;
            return this._getUse(state2.args[0], data)._encode(item, reporter);
          }, child));
        } else if (state.use !== null) {
          result = this._getUse(state.use, parent)._encode(data, reporter);
        } else {
          content = this._encodePrimitive(state.tag, data);
          primitive = true;
        }
      }
      if (!state.any && state.choice === null) {
        const tag = state.implicit !== null ? state.implicit : state.tag;
        const cls = state.implicit === null ? "universal" : "context";
        if (tag === null) {
          if (state.use === null)
            reporter.error("Tag could be omitted only for .use()");
        } else {
          if (state.use === null)
            result = this._encodeComposite(tag, primitive, cls, content);
        }
      }
      if (state.explicit !== null)
        result = this._encodeComposite(state.explicit, false, "context", result);
      return result;
    };
    Node.prototype._encodeChoice = function encodeChoice(data, reporter) {
      const state = this._baseState;
      const node = state.choice[data.type];
      if (!node) {
        assert2(
          false,
          data.type + " not found in " + JSON.stringify(Object.keys(state.choice))
        );
      }
      return node._encode(data.value, reporter);
    };
    Node.prototype._encodePrimitive = function encodePrimitive(tag, data) {
      const state = this._baseState;
      if (/str$/.test(tag))
        return this._encodeStr(data, tag);
      else if (tag === "objid" && state.args)
        return this._encodeObjid(data, state.reverseArgs[0], state.args[1]);
      else if (tag === "objid")
        return this._encodeObjid(data, null, null);
      else if (tag === "gentime" || tag === "utctime")
        return this._encodeTime(data, tag);
      else if (tag === "null_")
        return this._encodeNull();
      else if (tag === "int" || tag === "enum")
        return this._encodeInt(data, state.args && state.reverseArgs[0]);
      else if (tag === "bool")
        return this._encodeBool(data);
      else if (tag === "objDesc")
        return this._encodeStr(data, tag);
      else
        throw new Error("Unsupported tag: " + tag);
    };
    Node.prototype._isNumstr = function isNumstr(str2) {
      return /^[0-9 ]*$/.test(str2);
    };
    Node.prototype._isPrintstr = function isPrintstr(str2) {
      return /^[A-Za-z0-9 '()+,-./:=?]*$/.test(str2);
    };
  }
});

// node_modules/asn1.js/lib/asn1/constants/der.js
var require_der = __commonJS({
  "node_modules/asn1.js/lib/asn1/constants/der.js"(exports) {
    "use strict";
    function reverse(map) {
      const res = {};
      Object.keys(map).forEach(function(key) {
        if ((key | 0) == key)
          key = key | 0;
        const value = map[key];
        res[value] = key;
      });
      return res;
    }
    exports.tagClass = {
      0: "universal",
      1: "application",
      2: "context",
      3: "private"
    };
    exports.tagClassByName = reverse(exports.tagClass);
    exports.tag = {
      0: "end",
      1: "bool",
      2: "int",
      3: "bitstr",
      4: "octstr",
      5: "null_",
      6: "objid",
      7: "objDesc",
      8: "external",
      9: "real",
      10: "enum",
      11: "embed",
      12: "utf8str",
      13: "relativeOid",
      16: "seq",
      17: "set",
      18: "numstr",
      19: "printstr",
      20: "t61str",
      21: "videostr",
      22: "ia5str",
      23: "utctime",
      24: "gentime",
      25: "graphstr",
      26: "iso646str",
      27: "genstr",
      28: "unistr",
      29: "charstr",
      30: "bmpstr"
    };
    exports.tagByName = reverse(exports.tag);
  }
});

// node_modules/asn1.js/lib/asn1/encoders/der.js
var require_der2 = __commonJS({
  "node_modules/asn1.js/lib/asn1/encoders/der.js"(exports, module) {
    "use strict";
    var inherits = require_inherits();
    var Buffer2 = require_safer().Buffer;
    var Node = require_node2();
    var der = require_der();
    function DEREncoder(entity) {
      this.enc = "der";
      this.name = entity.name;
      this.entity = entity;
      this.tree = new DERNode();
      this.tree._init(entity.body);
    }
    module.exports = DEREncoder;
    DEREncoder.prototype.encode = function encode(data, reporter) {
      return this.tree._encode(data, reporter).join();
    };
    function DERNode(parent) {
      Node.call(this, "der", parent);
    }
    inherits(DERNode, Node);
    DERNode.prototype._encodeComposite = function encodeComposite(tag, primitive, cls, content) {
      const encodedTag = encodeTag(tag, primitive, cls, this.reporter);
      if (content.length < 128) {
        const header2 = Buffer2.alloc(2);
        header2[0] = encodedTag;
        header2[1] = content.length;
        return this._createEncoderBuffer([header2, content]);
      }
      let lenOctets = 1;
      for (let i = content.length; i >= 256; i >>= 8)
        lenOctets++;
      const header = Buffer2.alloc(1 + 1 + lenOctets);
      header[0] = encodedTag;
      header[1] = 128 | lenOctets;
      for (let i = 1 + lenOctets, j = content.length; j > 0; i--, j >>= 8)
        header[i] = j & 255;
      return this._createEncoderBuffer([header, content]);
    };
    DERNode.prototype._encodeStr = function encodeStr(str2, tag) {
      if (tag === "bitstr") {
        return this._createEncoderBuffer([str2.unused | 0, str2.data]);
      } else if (tag === "bmpstr") {
        const buf = Buffer2.alloc(str2.length * 2);
        for (let i = 0; i < str2.length; i++) {
          buf.writeUInt16BE(str2.charCodeAt(i), i * 2);
        }
        return this._createEncoderBuffer(buf);
      } else if (tag === "numstr") {
        if (!this._isNumstr(str2)) {
          return this.reporter.error("Encoding of string type: numstr supports only digits and space");
        }
        return this._createEncoderBuffer(str2);
      } else if (tag === "printstr") {
        if (!this._isPrintstr(str2)) {
          return this.reporter.error("Encoding of string type: printstr supports only latin upper and lower case letters, digits, space, apostrophe, left and rigth parenthesis, plus sign, comma, hyphen, dot, slash, colon, equal sign, question mark");
        }
        return this._createEncoderBuffer(str2);
      } else if (/str$/.test(tag)) {
        return this._createEncoderBuffer(str2);
      } else if (tag === "objDesc") {
        return this._createEncoderBuffer(str2);
      } else {
        return this.reporter.error("Encoding of string type: " + tag + " unsupported");
      }
    };
    DERNode.prototype._encodeObjid = function encodeObjid(id, values, relative) {
      if (typeof id === "string") {
        if (!values)
          return this.reporter.error("string objid given, but no values map found");
        if (!values.hasOwnProperty(id))
          return this.reporter.error("objid not found in values map");
        id = values[id].split(/[\s.]+/g);
        for (let i = 0; i < id.length; i++)
          id[i] |= 0;
      } else if (Array.isArray(id)) {
        id = id.slice();
        for (let i = 0; i < id.length; i++)
          id[i] |= 0;
      }
      if (!Array.isArray(id)) {
        return this.reporter.error("objid() should be either array or string, got: " + JSON.stringify(id));
      }
      if (!relative) {
        if (id[1] >= 40)
          return this.reporter.error("Second objid identifier OOB");
        id.splice(0, 2, id[0] * 40 + id[1]);
      }
      let size = 0;
      for (let i = 0; i < id.length; i++) {
        let ident = id[i];
        for (size++; ident >= 128; ident >>= 7)
          size++;
      }
      const objid = Buffer2.alloc(size);
      let offset = objid.length - 1;
      for (let i = id.length - 1; i >= 0; i--) {
        let ident = id[i];
        objid[offset--] = ident & 127;
        while ((ident >>= 7) > 0)
          objid[offset--] = 128 | ident & 127;
      }
      return this._createEncoderBuffer(objid);
    };
    function two(num2) {
      if (num2 < 10)
        return "0" + num2;
      else
        return num2;
    }
    DERNode.prototype._encodeTime = function encodeTime(time, tag) {
      let str2;
      const date = new Date(time);
      if (tag === "gentime") {
        str2 = [
          two(date.getUTCFullYear()),
          two(date.getUTCMonth() + 1),
          two(date.getUTCDate()),
          two(date.getUTCHours()),
          two(date.getUTCMinutes()),
          two(date.getUTCSeconds()),
          "Z"
        ].join("");
      } else if (tag === "utctime") {
        str2 = [
          two(date.getUTCFullYear() % 100),
          two(date.getUTCMonth() + 1),
          two(date.getUTCDate()),
          two(date.getUTCHours()),
          two(date.getUTCMinutes()),
          two(date.getUTCSeconds()),
          "Z"
        ].join("");
      } else {
        this.reporter.error("Encoding " + tag + " time is not supported yet");
      }
      return this._encodeStr(str2, "octstr");
    };
    DERNode.prototype._encodeNull = function encodeNull() {
      return this._createEncoderBuffer("");
    };
    DERNode.prototype._encodeInt = function encodeInt(num2, values) {
      if (typeof num2 === "string") {
        if (!values)
          return this.reporter.error("String int or enum given, but no values map");
        if (!values.hasOwnProperty(num2)) {
          return this.reporter.error("Values map doesn't contain: " + JSON.stringify(num2));
        }
        num2 = values[num2];
      }
      if (typeof num2 !== "number" && !Buffer2.isBuffer(num2)) {
        const numArray = num2.toArray();
        if (!num2.sign && numArray[0] & 128) {
          numArray.unshift(0);
        }
        num2 = Buffer2.from(numArray);
      }
      if (Buffer2.isBuffer(num2)) {
        let size2 = num2.length;
        if (num2.length === 0)
          size2++;
        const out2 = Buffer2.alloc(size2);
        num2.copy(out2);
        if (num2.length === 0)
          out2[0] = 0;
        return this._createEncoderBuffer(out2);
      }
      if (num2 < 128)
        return this._createEncoderBuffer(num2);
      if (num2 < 256)
        return this._createEncoderBuffer([0, num2]);
      let size = 1;
      for (let i = num2; i >= 256; i >>= 8)
        size++;
      const out = new Array(size);
      for (let i = out.length - 1; i >= 0; i--) {
        out[i] = num2 & 255;
        num2 >>= 8;
      }
      if (out[0] & 128) {
        out.unshift(0);
      }
      return this._createEncoderBuffer(Buffer2.from(out));
    };
    DERNode.prototype._encodeBool = function encodeBool(value) {
      return this._createEncoderBuffer(value ? 255 : 0);
    };
    DERNode.prototype._use = function use(entity, obj) {
      if (typeof entity === "function")
        entity = entity(obj);
      return entity._getEncoder("der").tree;
    };
    DERNode.prototype._skipDefault = function skipDefault(dataBuffer, reporter, parent) {
      const state = this._baseState;
      let i;
      if (state["default"] === null)
        return false;
      const data = dataBuffer.join();
      if (state.defaultBuffer === void 0)
        state.defaultBuffer = this._encodeValue(state["default"], reporter, parent).join();
      if (data.length !== state.defaultBuffer.length)
        return false;
      for (i = 0; i < data.length; i++)
        if (data[i] !== state.defaultBuffer[i])
          return false;
      return true;
    };
    function encodeTag(tag, primitive, cls, reporter) {
      let res;
      if (tag === "seqof")
        tag = "seq";
      else if (tag === "setof")
        tag = "set";
      if (der.tagByName.hasOwnProperty(tag))
        res = der.tagByName[tag];
      else if (typeof tag === "number" && (tag | 0) === tag)
        res = tag;
      else
        return reporter.error("Unknown tag: " + tag);
      if (res >= 31)
        return reporter.error("Multi-octet tag encoding unsupported");
      if (!primitive)
        res |= 32;
      res |= der.tagClassByName[cls || "universal"] << 6;
      return res;
    }
  }
});

// node_modules/asn1.js/lib/asn1/encoders/pem.js
var require_pem = __commonJS({
  "node_modules/asn1.js/lib/asn1/encoders/pem.js"(exports, module) {
    "use strict";
    var inherits = require_inherits();
    var DEREncoder = require_der2();
    function PEMEncoder(entity) {
      DEREncoder.call(this, entity);
      this.enc = "pem";
    }
    inherits(PEMEncoder, DEREncoder);
    module.exports = PEMEncoder;
    PEMEncoder.prototype.encode = function encode(data, options) {
      const buf = DEREncoder.prototype.encode.call(this, data);
      const p = buf.toString("base64");
      const out = ["-----BEGIN " + options.label + "-----"];
      for (let i = 0; i < p.length; i += 64)
        out.push(p.slice(i, i + 64));
      out.push("-----END " + options.label + "-----");
      return out.join("\n");
    };
  }
});

// node_modules/asn1.js/lib/asn1/encoders/index.js
var require_encoders = __commonJS({
  "node_modules/asn1.js/lib/asn1/encoders/index.js"(exports) {
    "use strict";
    var encoders = exports;
    encoders.der = require_der2();
    encoders.pem = require_pem();
  }
});

// node_modules/asn1.js/lib/asn1/decoders/der.js
var require_der3 = __commonJS({
  "node_modules/asn1.js/lib/asn1/decoders/der.js"(exports, module) {
    "use strict";
    var inherits = require_inherits();
    var bignum = require_bn();
    var DecoderBuffer = require_buffer().DecoderBuffer;
    var Node = require_node2();
    var der = require_der();
    function DERDecoder(entity) {
      this.enc = "der";
      this.name = entity.name;
      this.entity = entity;
      this.tree = new DERNode();
      this.tree._init(entity.body);
    }
    module.exports = DERDecoder;
    DERDecoder.prototype.decode = function decode(data, options) {
      if (!DecoderBuffer.isDecoderBuffer(data)) {
        data = new DecoderBuffer(data, options);
      }
      return this.tree._decode(data, options);
    };
    function DERNode(parent) {
      Node.call(this, "der", parent);
    }
    inherits(DERNode, Node);
    DERNode.prototype._peekTag = function peekTag(buffer, tag, any) {
      if (buffer.isEmpty())
        return false;
      const state = buffer.save();
      const decodedTag = derDecodeTag(buffer, 'Failed to peek tag: "' + tag + '"');
      if (buffer.isError(decodedTag))
        return decodedTag;
      buffer.restore(state);
      return decodedTag.tag === tag || decodedTag.tagStr === tag || decodedTag.tagStr + "of" === tag || any;
    };
    DERNode.prototype._decodeTag = function decodeTag(buffer, tag, any) {
      const decodedTag = derDecodeTag(
        buffer,
        'Failed to decode tag of "' + tag + '"'
      );
      if (buffer.isError(decodedTag))
        return decodedTag;
      let len = derDecodeLen(
        buffer,
        decodedTag.primitive,
        'Failed to get length of "' + tag + '"'
      );
      if (buffer.isError(len))
        return len;
      if (!any && decodedTag.tag !== tag && decodedTag.tagStr !== tag && decodedTag.tagStr + "of" !== tag) {
        return buffer.error('Failed to match tag: "' + tag + '"');
      }
      if (decodedTag.primitive || len !== null)
        return buffer.skip(len, 'Failed to match body of: "' + tag + '"');
      const state = buffer.save();
      const res = this._skipUntilEnd(
        buffer,
        'Failed to skip indefinite length body: "' + this.tag + '"'
      );
      if (buffer.isError(res))
        return res;
      len = buffer.offset - state.offset;
      buffer.restore(state);
      return buffer.skip(len, 'Failed to match body of: "' + tag + '"');
    };
    DERNode.prototype._skipUntilEnd = function skipUntilEnd(buffer, fail) {
      for (; ; ) {
        const tag = derDecodeTag(buffer, fail);
        if (buffer.isError(tag))
          return tag;
        const len = derDecodeLen(buffer, tag.primitive, fail);
        if (buffer.isError(len))
          return len;
        let res;
        if (tag.primitive || len !== null)
          res = buffer.skip(len);
        else
          res = this._skipUntilEnd(buffer, fail);
        if (buffer.isError(res))
          return res;
        if (tag.tagStr === "end")
          break;
      }
    };
    DERNode.prototype._decodeList = function decodeList(buffer, tag, decoder, options) {
      const result = [];
      while (!buffer.isEmpty()) {
        const possibleEnd = this._peekTag(buffer, "end");
        if (buffer.isError(possibleEnd))
          return possibleEnd;
        const res = decoder.decode(buffer, "der", options);
        if (buffer.isError(res) && possibleEnd)
          break;
        result.push(res);
      }
      return result;
    };
    DERNode.prototype._decodeStr = function decodeStr(buffer, tag) {
      if (tag === "bitstr") {
        const unused = buffer.readUInt8();
        if (buffer.isError(unused))
          return unused;
        return { unused, data: buffer.raw() };
      } else if (tag === "bmpstr") {
        const raw = buffer.raw();
        if (raw.length % 2 === 1)
          return buffer.error("Decoding of string type: bmpstr length mismatch");
        let str2 = "";
        for (let i = 0; i < raw.length / 2; i++) {
          str2 += String.fromCharCode(raw.readUInt16BE(i * 2));
        }
        return str2;
      } else if (tag === "numstr") {
        const numstr = buffer.raw().toString("ascii");
        if (!this._isNumstr(numstr)) {
          return buffer.error("Decoding of string type: numstr unsupported characters");
        }
        return numstr;
      } else if (tag === "octstr") {
        return buffer.raw();
      } else if (tag === "objDesc") {
        return buffer.raw();
      } else if (tag === "printstr") {
        const printstr = buffer.raw().toString("ascii");
        if (!this._isPrintstr(printstr)) {
          return buffer.error("Decoding of string type: printstr unsupported characters");
        }
        return printstr;
      } else if (/str$/.test(tag)) {
        return buffer.raw().toString();
      } else {
        return buffer.error("Decoding of string type: " + tag + " unsupported");
      }
    };
    DERNode.prototype._decodeObjid = function decodeObjid(buffer, values, relative) {
      let result;
      const identifiers = [];
      let ident = 0;
      let subident = 0;
      while (!buffer.isEmpty()) {
        subident = buffer.readUInt8();
        ident <<= 7;
        ident |= subident & 127;
        if ((subident & 128) === 0) {
          identifiers.push(ident);
          ident = 0;
        }
      }
      if (subident & 128)
        identifiers.push(ident);
      const first = identifiers[0] / 40 | 0;
      const second = identifiers[0] % 40;
      if (relative)
        result = identifiers;
      else
        result = [first, second].concat(identifiers.slice(1));
      if (values) {
        let tmp = values[result.join(" ")];
        if (tmp === void 0)
          tmp = values[result.join(".")];
        if (tmp !== void 0)
          result = tmp;
      }
      return result;
    };
    DERNode.prototype._decodeTime = function decodeTime(buffer, tag) {
      const str2 = buffer.raw().toString();
      let year;
      let mon;
      let day;
      let hour;
      let min;
      let sec;
      if (tag === "gentime") {
        year = str2.slice(0, 4) | 0;
        mon = str2.slice(4, 6) | 0;
        day = str2.slice(6, 8) | 0;
        hour = str2.slice(8, 10) | 0;
        min = str2.slice(10, 12) | 0;
        sec = str2.slice(12, 14) | 0;
      } else if (tag === "utctime") {
        year = str2.slice(0, 2) | 0;
        mon = str2.slice(2, 4) | 0;
        day = str2.slice(4, 6) | 0;
        hour = str2.slice(6, 8) | 0;
        min = str2.slice(8, 10) | 0;
        sec = str2.slice(10, 12) | 0;
        if (year < 70)
          year = 2e3 + year;
        else
          year = 1900 + year;
      } else {
        return buffer.error("Decoding " + tag + " time is not supported yet");
      }
      return Date.UTC(year, mon - 1, day, hour, min, sec, 0);
    };
    DERNode.prototype._decodeNull = function decodeNull() {
      return null;
    };
    DERNode.prototype._decodeBool = function decodeBool(buffer) {
      const res = buffer.readUInt8();
      if (buffer.isError(res))
        return res;
      else
        return res !== 0;
    };
    DERNode.prototype._decodeInt = function decodeInt(buffer, values) {
      const raw = buffer.raw();
      let res = new bignum(raw);
      if (values)
        res = values[res.toString(10)] || res;
      return res;
    };
    DERNode.prototype._use = function use(entity, obj) {
      if (typeof entity === "function")
        entity = entity(obj);
      return entity._getDecoder("der").tree;
    };
    function derDecodeTag(buf, fail) {
      let tag = buf.readUInt8(fail);
      if (buf.isError(tag))
        return tag;
      const cls = der.tagClass[tag >> 6];
      const primitive = (tag & 32) === 0;
      if ((tag & 31) === 31) {
        let oct = tag;
        tag = 0;
        while ((oct & 128) === 128) {
          oct = buf.readUInt8(fail);
          if (buf.isError(oct))
            return oct;
          tag <<= 7;
          tag |= oct & 127;
        }
      } else {
        tag &= 31;
      }
      const tagStr = der.tag[tag];
      return {
        cls,
        primitive,
        tag,
        tagStr
      };
    }
    function derDecodeLen(buf, primitive, fail) {
      let len = buf.readUInt8(fail);
      if (buf.isError(len))
        return len;
      if (!primitive && len === 128)
        return null;
      if ((len & 128) === 0) {
        return len;
      }
      const num2 = len & 127;
      if (num2 > 4)
        return buf.error("length octect is too long");
      len = 0;
      for (let i = 0; i < num2; i++) {
        len <<= 8;
        const j = buf.readUInt8(fail);
        if (buf.isError(j))
          return j;
        len |= j;
      }
      return len;
    }
  }
});

// node_modules/asn1.js/lib/asn1/decoders/pem.js
var require_pem2 = __commonJS({
  "node_modules/asn1.js/lib/asn1/decoders/pem.js"(exports, module) {
    "use strict";
    var inherits = require_inherits();
    var Buffer2 = require_safer().Buffer;
    var DERDecoder = require_der3();
    function PEMDecoder(entity) {
      DERDecoder.call(this, entity);
      this.enc = "pem";
    }
    inherits(PEMDecoder, DERDecoder);
    module.exports = PEMDecoder;
    PEMDecoder.prototype.decode = function decode(data, options) {
      const lines = data.toString().split(/[\r\n]+/g);
      const label = options.label.toUpperCase();
      const re = /^-----(BEGIN|END) ([^-]+)-----$/;
      let start = -1;
      let end = -1;
      for (let i = 0; i < lines.length; i++) {
        const match = lines[i].match(re);
        if (match === null)
          continue;
        if (match[2] !== label)
          continue;
        if (start === -1) {
          if (match[1] !== "BEGIN")
            break;
          start = i;
        } else {
          if (match[1] !== "END")
            break;
          end = i;
          break;
        }
      }
      if (start === -1 || end === -1)
        throw new Error("PEM section not found for: " + label);
      const base64 = lines.slice(start + 1, end).join("");
      base64.replace(/[^a-z0-9+/=]+/gi, "");
      const input = Buffer2.from(base64, "base64");
      return DERDecoder.prototype.decode.call(this, input, options);
    };
  }
});

// node_modules/asn1.js/lib/asn1/decoders/index.js
var require_decoders = __commonJS({
  "node_modules/asn1.js/lib/asn1/decoders/index.js"(exports) {
    "use strict";
    var decoders = exports;
    decoders.der = require_der3();
    decoders.pem = require_pem2();
  }
});

// node_modules/asn1.js/lib/asn1/api.js
var require_api = __commonJS({
  "node_modules/asn1.js/lib/asn1/api.js"(exports) {
    "use strict";
    var encoders = require_encoders();
    var decoders = require_decoders();
    var inherits = require_inherits();
    var api = exports;
    api.define = function define(name, body) {
      return new Entity(name, body);
    };
    function Entity(name, body) {
      this.name = name;
      this.body = body;
      this.decoders = {};
      this.encoders = {};
    }
    Entity.prototype._createNamed = function createNamed(Base) {
      const name = this.name;
      function Generated(entity) {
        this._initNamed(entity, name);
      }
      inherits(Generated, Base);
      Generated.prototype._initNamed = function _initNamed(entity, name2) {
        Base.call(this, entity, name2);
      };
      return new Generated(this);
    };
    Entity.prototype._getDecoder = function _getDecoder(enc) {
      enc = enc || "der";
      if (!this.decoders.hasOwnProperty(enc))
        this.decoders[enc] = this._createNamed(decoders[enc]);
      return this.decoders[enc];
    };
    Entity.prototype.decode = function decode(data, enc, options) {
      return this._getDecoder(enc).decode(data, options);
    };
    Entity.prototype._getEncoder = function _getEncoder(enc) {
      enc = enc || "der";
      if (!this.encoders.hasOwnProperty(enc))
        this.encoders[enc] = this._createNamed(encoders[enc]);
      return this.encoders[enc];
    };
    Entity.prototype.encode = function encode(data, enc, reporter) {
      return this._getEncoder(enc).encode(data, reporter);
    };
  }
});

// node_modules/asn1.js/lib/asn1/base/index.js
var require_base = __commonJS({
  "node_modules/asn1.js/lib/asn1/base/index.js"(exports) {
    "use strict";
    var base = exports;
    base.Reporter = require_reporter().Reporter;
    base.DecoderBuffer = require_buffer().DecoderBuffer;
    base.EncoderBuffer = require_buffer().EncoderBuffer;
    base.Node = require_node2();
  }
});

// node_modules/asn1.js/lib/asn1/constants/index.js
var require_constants = __commonJS({
  "node_modules/asn1.js/lib/asn1/constants/index.js"(exports) {
    "use strict";
    var constants = exports;
    constants._reverse = function reverse(map) {
      const res = {};
      Object.keys(map).forEach(function(key) {
        if ((key | 0) == key)
          key = key | 0;
        const value = map[key];
        res[value] = key;
      });
      return res;
    };
    constants.der = require_der();
  }
});

// node_modules/asn1.js/lib/asn1.js
var require_asn1 = __commonJS({
  "node_modules/asn1.js/lib/asn1.js"(exports) {
    "use strict";
    var asn12 = exports;
    asn12.bignum = require_bn();
    asn12.define = require_api().define;
    asn12.base = require_base();
    asn12.constants = require_constants();
    asn12.decoders = require_decoders();
    asn12.encoders = require_encoders();
  }
});

// node_modules/safe-buffer/index.js
var require_safe_buffer = __commonJS({
  "node_modules/safe-buffer/index.js"(exports, module) {
    var buffer = __require("buffer");
    var Buffer2 = buffer.Buffer;
    function copyProps(src, dst) {
      for (var key in src) {
        dst[key] = src[key];
      }
    }
    if (Buffer2.from && Buffer2.alloc && Buffer2.allocUnsafe && Buffer2.allocUnsafeSlow) {
      module.exports = buffer;
    } else {
      copyProps(buffer, exports);
      exports.Buffer = SafeBuffer;
    }
    function SafeBuffer(arg, encodingOrOffset, length) {
      return Buffer2(arg, encodingOrOffset, length);
    }
    SafeBuffer.prototype = Object.create(Buffer2.prototype);
    copyProps(Buffer2, SafeBuffer);
    SafeBuffer.from = function(arg, encodingOrOffset, length) {
      if (typeof arg === "number") {
        throw new TypeError("Argument must not be a number");
      }
      return Buffer2(arg, encodingOrOffset, length);
    };
    SafeBuffer.alloc = function(size, fill, encoding) {
      if (typeof size !== "number") {
        throw new TypeError("Argument must be a number");
      }
      var buf = Buffer2(size);
      if (fill !== void 0) {
        if (typeof encoding === "string") {
          buf.fill(fill, encoding);
        } else {
          buf.fill(fill);
        }
      } else {
        buf.fill(0);
      }
      return buf;
    };
    SafeBuffer.allocUnsafe = function(size) {
      if (typeof size !== "number") {
        throw new TypeError("Argument must be a number");
      }
      return Buffer2(size);
    };
    SafeBuffer.allocUnsafeSlow = function(size) {
      if (typeof size !== "number") {
        throw new TypeError("Argument must be a number");
      }
      return buffer.SlowBuffer(size);
    };
  }
});

// node_modules/jws/lib/data-stream.js
var require_data_stream = __commonJS({
  "node_modules/jws/lib/data-stream.js"(exports, module) {
    var Buffer2 = require_safe_buffer().Buffer;
    var Stream = __require("stream");
    var util = __require("util");
    function DataStream(data) {
      this.buffer = null;
      this.writable = true;
      this.readable = true;
      if (!data) {
        this.buffer = Buffer2.alloc(0);
        return this;
      }
      if (typeof data.pipe === "function") {
        this.buffer = Buffer2.alloc(0);
        data.pipe(this);
        return this;
      }
      if (data.length || typeof data === "object") {
        this.buffer = data;
        this.writable = false;
        process.nextTick(function() {
          this.emit("end", data);
          this.readable = false;
          this.emit("close");
        }.bind(this));
        return this;
      }
      throw new TypeError("Unexpected data type (" + typeof data + ")");
    }
    util.inherits(DataStream, Stream);
    DataStream.prototype.write = function write(data) {
      this.buffer = Buffer2.concat([this.buffer, Buffer2.from(data)]);
      this.emit("data", data);
    };
    DataStream.prototype.end = function end(data) {
      if (data)
        this.write(data);
      this.emit("end", data);
      this.emit("close");
      this.writable = false;
      this.readable = false;
    };
    module.exports = DataStream;
  }
});

// node_modules/ecdsa-sig-formatter/src/param-bytes-for-alg.js
var require_param_bytes_for_alg = __commonJS({
  "node_modules/ecdsa-sig-formatter/src/param-bytes-for-alg.js"(exports, module) {
    "use strict";
    function getParamSize(keySize) {
      var result = (keySize / 8 | 0) + (keySize % 8 === 0 ? 0 : 1);
      return result;
    }
    var paramBytesForAlg = {
      ES256: getParamSize(256),
      ES384: getParamSize(384),
      ES512: getParamSize(521)
    };
    function getParamBytesForAlg(alg) {
      var paramBytes = paramBytesForAlg[alg];
      if (paramBytes) {
        return paramBytes;
      }
      throw new Error('Unknown algorithm "' + alg + '"');
    }
    module.exports = getParamBytesForAlg;
  }
});

// node_modules/ecdsa-sig-formatter/src/ecdsa-sig-formatter.js
var require_ecdsa_sig_formatter = __commonJS({
  "node_modules/ecdsa-sig-formatter/src/ecdsa-sig-formatter.js"(exports, module) {
    "use strict";
    var Buffer2 = require_safe_buffer().Buffer;
    var getParamBytesForAlg = require_param_bytes_for_alg();
    var MAX_OCTET = 128;
    var CLASS_UNIVERSAL = 0;
    var PRIMITIVE_BIT = 32;
    var TAG_SEQ = 16;
    var TAG_INT = 2;
    var ENCODED_TAG_SEQ = TAG_SEQ | PRIMITIVE_BIT | CLASS_UNIVERSAL << 6;
    var ENCODED_TAG_INT = TAG_INT | CLASS_UNIVERSAL << 6;
    function base64Url(base64) {
      return base64.replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
    }
    function signatureAsBuffer(signature) {
      if (Buffer2.isBuffer(signature)) {
        return signature;
      } else if ("string" === typeof signature) {
        return Buffer2.from(signature, "base64");
      }
      throw new TypeError("ECDSA signature must be a Base64 string or a Buffer");
    }
    function derToJose(signature, alg) {
      signature = signatureAsBuffer(signature);
      var paramBytes = getParamBytesForAlg(alg);
      var maxEncodedParamLength = paramBytes + 1;
      var inputLength = signature.length;
      var offset = 0;
      if (signature[offset++] !== ENCODED_TAG_SEQ) {
        throw new Error('Could not find expected "seq"');
      }
      var seqLength = signature[offset++];
      if (seqLength === (MAX_OCTET | 1)) {
        seqLength = signature[offset++];
      }
      if (inputLength - offset < seqLength) {
        throw new Error('"seq" specified length of "' + seqLength + '", only "' + (inputLength - offset) + '" remaining');
      }
      if (signature[offset++] !== ENCODED_TAG_INT) {
        throw new Error('Could not find expected "int" for "r"');
      }
      var rLength = signature[offset++];
      if (inputLength - offset - 2 < rLength) {
        throw new Error('"r" specified length of "' + rLength + '", only "' + (inputLength - offset - 2) + '" available');
      }
      if (maxEncodedParamLength < rLength) {
        throw new Error('"r" specified length of "' + rLength + '", max of "' + maxEncodedParamLength + '" is acceptable');
      }
      var rOffset = offset;
      offset += rLength;
      if (signature[offset++] !== ENCODED_TAG_INT) {
        throw new Error('Could not find expected "int" for "s"');
      }
      var sLength = signature[offset++];
      if (inputLength - offset !== sLength) {
        throw new Error('"s" specified length of "' + sLength + '", expected "' + (inputLength - offset) + '"');
      }
      if (maxEncodedParamLength < sLength) {
        throw new Error('"s" specified length of "' + sLength + '", max of "' + maxEncodedParamLength + '" is acceptable');
      }
      var sOffset = offset;
      offset += sLength;
      if (offset !== inputLength) {
        throw new Error('Expected to consume entire buffer, but "' + (inputLength - offset) + '" bytes remain');
      }
      var rPadding = paramBytes - rLength, sPadding = paramBytes - sLength;
      var dst = Buffer2.allocUnsafe(rPadding + rLength + sPadding + sLength);
      for (offset = 0; offset < rPadding; ++offset) {
        dst[offset] = 0;
      }
      signature.copy(dst, offset, rOffset + Math.max(-rPadding, 0), rOffset + rLength);
      offset = paramBytes;
      for (var o = offset; offset < o + sPadding; ++offset) {
        dst[offset] = 0;
      }
      signature.copy(dst, offset, sOffset + Math.max(-sPadding, 0), sOffset + sLength);
      dst = dst.toString("base64");
      dst = base64Url(dst);
      return dst;
    }
    function countPadding(buf, start, stop) {
      var padding = 0;
      while (start + padding < stop && buf[start + padding] === 0) {
        ++padding;
      }
      var needsSign = buf[start + padding] >= MAX_OCTET;
      if (needsSign) {
        --padding;
      }
      return padding;
    }
    function joseToDer(signature, alg) {
      signature = signatureAsBuffer(signature);
      var paramBytes = getParamBytesForAlg(alg);
      var signatureBytes = signature.length;
      if (signatureBytes !== paramBytes * 2) {
        throw new TypeError('"' + alg + '" signatures must be "' + paramBytes * 2 + '" bytes, saw "' + signatureBytes + '"');
      }
      var rPadding = countPadding(signature, 0, paramBytes);
      var sPadding = countPadding(signature, paramBytes, signature.length);
      var rLength = paramBytes - rPadding;
      var sLength = paramBytes - sPadding;
      var rsBytes = 1 + 1 + rLength + 1 + 1 + sLength;
      var shortLength = rsBytes < MAX_OCTET;
      var dst = Buffer2.allocUnsafe((shortLength ? 2 : 3) + rsBytes);
      var offset = 0;
      dst[offset++] = ENCODED_TAG_SEQ;
      if (shortLength) {
        dst[offset++] = rsBytes;
      } else {
        dst[offset++] = MAX_OCTET | 1;
        dst[offset++] = rsBytes & 255;
      }
      dst[offset++] = ENCODED_TAG_INT;
      dst[offset++] = rLength;
      if (rPadding < 0) {
        dst[offset++] = 0;
        offset += signature.copy(dst, offset, 0, paramBytes);
      } else {
        offset += signature.copy(dst, offset, rPadding, paramBytes);
      }
      dst[offset++] = ENCODED_TAG_INT;
      dst[offset++] = sLength;
      if (sPadding < 0) {
        dst[offset++] = 0;
        signature.copy(dst, offset, paramBytes);
      } else {
        signature.copy(dst, offset, paramBytes + sPadding);
      }
      return dst;
    }
    module.exports = {
      derToJose,
      joseToDer
    };
  }
});

// node_modules/buffer-equal-constant-time/index.js
var require_buffer_equal_constant_time = __commonJS({
  "node_modules/buffer-equal-constant-time/index.js"(exports, module) {
    "use strict";
    var Buffer2 = __require("buffer").Buffer;
    var SlowBuffer = __require("buffer").SlowBuffer;
    module.exports = bufferEq;
    function bufferEq(a, b) {
      if (!Buffer2.isBuffer(a) || !Buffer2.isBuffer(b)) {
        return false;
      }
      if (a.length !== b.length) {
        return false;
      }
      var c = 0;
      for (var i = 0; i < a.length; i++) {
        c |= a[i] ^ b[i];
      }
      return c === 0;
    }
    bufferEq.install = function() {
      Buffer2.prototype.equal = SlowBuffer.prototype.equal = function equal(that) {
        return bufferEq(this, that);
      };
    };
    var origBufEqual = Buffer2.prototype.equal;
    var origSlowBufEqual = SlowBuffer.prototype.equal;
    bufferEq.restore = function() {
      Buffer2.prototype.equal = origBufEqual;
      SlowBuffer.prototype.equal = origSlowBufEqual;
    };
  }
});

// node_modules/jwa/index.js
var require_jwa = __commonJS({
  "node_modules/jwa/index.js"(exports, module) {
    var Buffer2 = require_safe_buffer().Buffer;
    var crypto5 = __require("crypto");
    var formatEcdsa = require_ecdsa_sig_formatter();
    var util = __require("util");
    var MSG_INVALID_ALGORITHM = '"%s" is not a valid algorithm.\n  Supported algorithms are:\n  "HS256", "HS384", "HS512", "RS256", "RS384", "RS512", "PS256", "PS384", "PS512", "ES256", "ES384", "ES512" and "none".';
    var MSG_INVALID_SECRET = "secret must be a string or buffer";
    var MSG_INVALID_VERIFIER_KEY = "key must be a string or a buffer";
    var MSG_INVALID_SIGNER_KEY = "key must be a string, a buffer or an object";
    var supportsKeyObjects = typeof crypto5.createPublicKey === "function";
    if (supportsKeyObjects) {
      MSG_INVALID_VERIFIER_KEY += " or a KeyObject";
      MSG_INVALID_SECRET += "or a KeyObject";
    }
    function checkIsPublicKey(key) {
      if (Buffer2.isBuffer(key)) {
        return;
      }
      if (typeof key === "string") {
        return;
      }
      if (!supportsKeyObjects) {
        throw typeError(MSG_INVALID_VERIFIER_KEY);
      }
      if (typeof key !== "object") {
        throw typeError(MSG_INVALID_VERIFIER_KEY);
      }
      if (typeof key.type !== "string") {
        throw typeError(MSG_INVALID_VERIFIER_KEY);
      }
      if (typeof key.asymmetricKeyType !== "string") {
        throw typeError(MSG_INVALID_VERIFIER_KEY);
      }
      if (typeof key.export !== "function") {
        throw typeError(MSG_INVALID_VERIFIER_KEY);
      }
    }
    function checkIsPrivateKey(key) {
      if (Buffer2.isBuffer(key)) {
        return;
      }
      if (typeof key === "string") {
        return;
      }
      if (typeof key === "object") {
        return;
      }
      throw typeError(MSG_INVALID_SIGNER_KEY);
    }
    function checkIsSecretKey(key) {
      if (Buffer2.isBuffer(key)) {
        return;
      }
      if (typeof key === "string") {
        return key;
      }
      if (!supportsKeyObjects) {
        throw typeError(MSG_INVALID_SECRET);
      }
      if (typeof key !== "object") {
        throw typeError(MSG_INVALID_SECRET);
      }
      if (key.type !== "secret") {
        throw typeError(MSG_INVALID_SECRET);
      }
      if (typeof key.export !== "function") {
        throw typeError(MSG_INVALID_SECRET);
      }
    }
    function fromBase64(base64) {
      return base64.replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
    }
    function toBase64(base64url) {
      base64url = base64url.toString();
      var padding = 4 - base64url.length % 4;
      if (padding !== 4) {
        for (var i = 0; i < padding; ++i) {
          base64url += "=";
        }
      }
      return base64url.replace(/\-/g, "+").replace(/_/g, "/");
    }
    function typeError(template) {
      var args = [].slice.call(arguments, 1);
      var errMsg = util.format.bind(util, template).apply(null, args);
      return new TypeError(errMsg);
    }
    function bufferOrString(obj) {
      return Buffer2.isBuffer(obj) || typeof obj === "string";
    }
    function normalizeInput(thing) {
      if (!bufferOrString(thing))
        thing = JSON.stringify(thing);
      return thing;
    }
    function createHmacSigner(bits) {
      return function sign(thing, secret) {
        checkIsSecretKey(secret);
        thing = normalizeInput(thing);
        var hmac = crypto5.createHmac("sha" + bits, secret);
        var sig = (hmac.update(thing), hmac.digest("base64"));
        return fromBase64(sig);
      };
    }
    var bufferEqual;
    var timingSafeEqual2 = "timingSafeEqual" in crypto5 ? function timingSafeEqual3(a, b) {
      if (a.byteLength !== b.byteLength) {
        return false;
      }
      return crypto5.timingSafeEqual(a, b);
    } : function timingSafeEqual3(a, b) {
      if (!bufferEqual) {
        bufferEqual = require_buffer_equal_constant_time();
      }
      return bufferEqual(a, b);
    };
    function createHmacVerifier(bits) {
      return function verify(thing, signature, secret) {
        var computedSig = createHmacSigner(bits)(thing, secret);
        return timingSafeEqual2(Buffer2.from(signature), Buffer2.from(computedSig));
      };
    }
    function createKeySigner(bits) {
      return function sign(thing, privateKey) {
        checkIsPrivateKey(privateKey);
        thing = normalizeInput(thing);
        var signer = crypto5.createSign("RSA-SHA" + bits);
        var sig = (signer.update(thing), signer.sign(privateKey, "base64"));
        return fromBase64(sig);
      };
    }
    function createKeyVerifier(bits) {
      return function verify(thing, signature, publicKey) {
        checkIsPublicKey(publicKey);
        thing = normalizeInput(thing);
        signature = toBase64(signature);
        var verifier = crypto5.createVerify("RSA-SHA" + bits);
        verifier.update(thing);
        return verifier.verify(publicKey, signature, "base64");
      };
    }
    function createPSSKeySigner(bits) {
      return function sign(thing, privateKey) {
        checkIsPrivateKey(privateKey);
        thing = normalizeInput(thing);
        var signer = crypto5.createSign("RSA-SHA" + bits);
        var sig = (signer.update(thing), signer.sign({
          key: privateKey,
          padding: crypto5.constants.RSA_PKCS1_PSS_PADDING,
          saltLength: crypto5.constants.RSA_PSS_SALTLEN_DIGEST
        }, "base64"));
        return fromBase64(sig);
      };
    }
    function createPSSKeyVerifier(bits) {
      return function verify(thing, signature, publicKey) {
        checkIsPublicKey(publicKey);
        thing = normalizeInput(thing);
        signature = toBase64(signature);
        var verifier = crypto5.createVerify("RSA-SHA" + bits);
        verifier.update(thing);
        return verifier.verify({
          key: publicKey,
          padding: crypto5.constants.RSA_PKCS1_PSS_PADDING,
          saltLength: crypto5.constants.RSA_PSS_SALTLEN_DIGEST
        }, signature, "base64");
      };
    }
    function createECDSASigner(bits) {
      var inner = createKeySigner(bits);
      return function sign() {
        var signature = inner.apply(null, arguments);
        signature = formatEcdsa.derToJose(signature, "ES" + bits);
        return signature;
      };
    }
    function createECDSAVerifer(bits) {
      var inner = createKeyVerifier(bits);
      return function verify(thing, signature, publicKey) {
        signature = formatEcdsa.joseToDer(signature, "ES" + bits).toString("base64");
        var result = inner(thing, signature, publicKey);
        return result;
      };
    }
    function createNoneSigner() {
      return function sign() {
        return "";
      };
    }
    function createNoneVerifier() {
      return function verify(thing, signature) {
        return signature === "";
      };
    }
    module.exports = function jwa(algorithm) {
      var signerFactories = {
        hs: createHmacSigner,
        rs: createKeySigner,
        ps: createPSSKeySigner,
        es: createECDSASigner,
        none: createNoneSigner
      };
      var verifierFactories = {
        hs: createHmacVerifier,
        rs: createKeyVerifier,
        ps: createPSSKeyVerifier,
        es: createECDSAVerifer,
        none: createNoneVerifier
      };
      var match = algorithm.match(/^(RS|PS|ES|HS)(256|384|512)$|^(none)$/);
      if (!match)
        throw typeError(MSG_INVALID_ALGORITHM, algorithm);
      var algo = (match[1] || match[3]).toLowerCase();
      var bits = match[2];
      return {
        sign: signerFactories[algo](bits),
        verify: verifierFactories[algo](bits)
      };
    };
  }
});

// node_modules/jws/lib/tostring.js
var require_tostring = __commonJS({
  "node_modules/jws/lib/tostring.js"(exports, module) {
    var Buffer2 = __require("buffer").Buffer;
    module.exports = function toString(obj) {
      if (typeof obj === "string")
        return obj;
      if (typeof obj === "number" || Buffer2.isBuffer(obj))
        return obj.toString();
      return JSON.stringify(obj);
    };
  }
});

// node_modules/jws/lib/sign-stream.js
var require_sign_stream = __commonJS({
  "node_modules/jws/lib/sign-stream.js"(exports, module) {
    var Buffer2 = require_safe_buffer().Buffer;
    var DataStream = require_data_stream();
    var jwa = require_jwa();
    var Stream = __require("stream");
    var toString = require_tostring();
    var util = __require("util");
    function base64url(string, encoding) {
      return Buffer2.from(string, encoding).toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
    }
    function jwsSecuredInput(header, payload, encoding) {
      encoding = encoding || "utf8";
      var encodedHeader = base64url(toString(header), "binary");
      var encodedPayload = base64url(toString(payload), encoding);
      return util.format("%s.%s", encodedHeader, encodedPayload);
    }
    function jwsSign(opts) {
      var header = opts.header;
      var payload = opts.payload;
      var secretOrKey = opts.secret || opts.privateKey;
      var encoding = opts.encoding;
      var algo = jwa(header.alg);
      var securedInput = jwsSecuredInput(header, payload, encoding);
      var signature = algo.sign(securedInput, secretOrKey);
      return util.format("%s.%s", securedInput, signature);
    }
    function SignStream(opts) {
      var secret = opts.secret;
      secret = secret == null ? opts.privateKey : secret;
      secret = secret == null ? opts.key : secret;
      if (/^hs/i.test(opts.header.alg) === true && secret == null) {
        throw new TypeError("secret must be a string or buffer or a KeyObject");
      }
      var secretStream = new DataStream(secret);
      this.readable = true;
      this.header = opts.header;
      this.encoding = opts.encoding;
      this.secret = this.privateKey = this.key = secretStream;
      this.payload = new DataStream(opts.payload);
      this.secret.once("close", function() {
        if (!this.payload.writable && this.readable)
          this.sign();
      }.bind(this));
      this.payload.once("close", function() {
        if (!this.secret.writable && this.readable)
          this.sign();
      }.bind(this));
    }
    util.inherits(SignStream, Stream);
    SignStream.prototype.sign = function sign() {
      try {
        var signature = jwsSign({
          header: this.header,
          payload: this.payload.buffer,
          secret: this.secret.buffer,
          encoding: this.encoding
        });
        this.emit("done", signature);
        this.emit("data", signature);
        this.emit("end");
        this.readable = false;
        return signature;
      } catch (e) {
        this.readable = false;
        this.emit("error", e);
        this.emit("close");
      }
    };
    SignStream.sign = jwsSign;
    module.exports = SignStream;
  }
});

// node_modules/jws/lib/verify-stream.js
var require_verify_stream = __commonJS({
  "node_modules/jws/lib/verify-stream.js"(exports, module) {
    var Buffer2 = require_safe_buffer().Buffer;
    var DataStream = require_data_stream();
    var jwa = require_jwa();
    var Stream = __require("stream");
    var toString = require_tostring();
    var util = __require("util");
    var JWS_REGEX = /^[a-zA-Z0-9\-_]+?\.[a-zA-Z0-9\-_]+?\.([a-zA-Z0-9\-_]+)?$/;
    function isObject(thing) {
      return Object.prototype.toString.call(thing) === "[object Object]";
    }
    function safeJsonParse(thing) {
      if (isObject(thing))
        return thing;
      try {
        return JSON.parse(thing);
      } catch (e) {
        return void 0;
      }
    }
    function headerFromJWS(jwsSig) {
      var encodedHeader = jwsSig.split(".", 1)[0];
      return safeJsonParse(Buffer2.from(encodedHeader, "base64").toString("binary"));
    }
    function securedInputFromJWS(jwsSig) {
      return jwsSig.split(".", 2).join(".");
    }
    function signatureFromJWS(jwsSig) {
      return jwsSig.split(".")[2];
    }
    function payloadFromJWS(jwsSig, encoding) {
      encoding = encoding || "utf8";
      var payload = jwsSig.split(".")[1];
      return Buffer2.from(payload, "base64").toString(encoding);
    }
    function isValidJws(string) {
      return JWS_REGEX.test(string) && !!headerFromJWS(string);
    }
    function jwsVerify(jwsSig, algorithm, secretOrKey) {
      if (!algorithm) {
        var err = new Error("Missing algorithm parameter for jws.verify");
        err.code = "MISSING_ALGORITHM";
        throw err;
      }
      jwsSig = toString(jwsSig);
      var signature = signatureFromJWS(jwsSig);
      var securedInput = securedInputFromJWS(jwsSig);
      var algo = jwa(algorithm);
      return algo.verify(securedInput, signature, secretOrKey);
    }
    function jwsDecode(jwsSig, opts) {
      opts = opts || {};
      jwsSig = toString(jwsSig);
      if (!isValidJws(jwsSig))
        return null;
      var header = headerFromJWS(jwsSig);
      if (!header)
        return null;
      var payload = payloadFromJWS(jwsSig);
      if (header.typ === "JWT" || opts.json)
        payload = JSON.parse(payload, opts.encoding);
      return {
        header,
        payload,
        signature: signatureFromJWS(jwsSig)
      };
    }
    function VerifyStream(opts) {
      opts = opts || {};
      var secretOrKey = opts.secret;
      secretOrKey = secretOrKey == null ? opts.publicKey : secretOrKey;
      secretOrKey = secretOrKey == null ? opts.key : secretOrKey;
      if (/^hs/i.test(opts.algorithm) === true && secretOrKey == null) {
        throw new TypeError("secret must be a string or buffer or a KeyObject");
      }
      var secretStream = new DataStream(secretOrKey);
      this.readable = true;
      this.algorithm = opts.algorithm;
      this.encoding = opts.encoding;
      this.secret = this.publicKey = this.key = secretStream;
      this.signature = new DataStream(opts.signature);
      this.secret.once("close", function() {
        if (!this.signature.writable && this.readable)
          this.verify();
      }.bind(this));
      this.signature.once("close", function() {
        if (!this.secret.writable && this.readable)
          this.verify();
      }.bind(this));
    }
    util.inherits(VerifyStream, Stream);
    VerifyStream.prototype.verify = function verify() {
      try {
        var valid = jwsVerify(this.signature.buffer, this.algorithm, this.key.buffer);
        var obj = jwsDecode(this.signature.buffer, this.encoding);
        this.emit("done", valid, obj);
        this.emit("data", valid);
        this.emit("end");
        this.readable = false;
        return valid;
      } catch (e) {
        this.readable = false;
        this.emit("error", e);
        this.emit("close");
      }
    };
    VerifyStream.decode = jwsDecode;
    VerifyStream.isValid = isValidJws;
    VerifyStream.verify = jwsVerify;
    module.exports = VerifyStream;
  }
});

// node_modules/jws/index.js
var require_jws = __commonJS({
  "node_modules/jws/index.js"(exports) {
    var SignStream = require_sign_stream();
    var VerifyStream = require_verify_stream();
    var ALGORITHMS = [
      "HS256",
      "HS384",
      "HS512",
      "RS256",
      "RS384",
      "RS512",
      "PS256",
      "PS384",
      "PS512",
      "ES256",
      "ES384",
      "ES512"
    ];
    exports.ALGORITHMS = ALGORITHMS;
    exports.sign = SignStream.sign;
    exports.verify = VerifyStream.verify;
    exports.decode = VerifyStream.decode;
    exports.isValid = VerifyStream.isValid;
    exports.createSign = function createSign(opts) {
      return new SignStream(opts);
    };
    exports.createVerify = function createVerify(opts) {
      return new VerifyStream(opts);
    };
  }
});

// node_modules/web-push/src/web-push-constants.js
var supportedContentEncodings, supportedUrgency;
var init_web_push_constants = __esm({
  "node_modules/web-push/src/web-push-constants.js"() {
    supportedContentEncodings = {
      AES_GCM: "aesgcm",
      AES_128_GCM: "aes128gcm"
    };
    supportedUrgency = {
      VERY_LOW: "very-low",
      LOW: "low",
      NORMAL: "normal",
      HIGH: "high"
    };
  }
});

// node_modules/web-push/src/urlsafe-base64-helper.js
function validate(base64) {
  return /^[A-Za-z0-9\-_]+$/.test(base64);
}
var init_urlsafe_base64_helper = __esm({
  "node_modules/web-push/src/urlsafe-base64-helper.js"() {
  }
});

// node_modules/web-push/src/vapid-helper.js
import { URL as URL3 } from "node:url";
function toPEM(key) {
  return ECPrivateKeyASN.encode({
    version: 1,
    privateKey: key,
    parameters: [1, 2, 840, 10045, 3, 1, 7]
    // prime256v1
  }, "pem", {
    label: "EC PRIVATE KEY"
  });
}
function validateSubject(subject) {
  if (!subject) {
    throw new Error("No subject set in vapidDetails.subject.");
  }
  if (typeof subject !== "string" || subject.length === 0) {
    throw new Error("The subject value must be a string containing an https: URL or mailto: address. " + subject);
  }
  let subjectParseResult;
  try {
    subjectParseResult = new URL3(subject);
  } catch (err) {
    throw new Error(
      "Vapid subject is not a valid URL. " + subject,
      {
        cause: err
      }
    );
  }
  if (!["https:", "mailto:"].includes(subjectParseResult.protocol)) {
    throw new Error("Vapid subject is not an https: or mailto: URL. " + subject);
  }
  if (subjectParseResult.hostname === "localhost") {
    console.warn("Vapid subject points to a localhost web URI, which is unsupported by Apple's push notification server and will result in a BadJwtToken error when sending notifications.");
  }
}
function validatePublicKey(publicKey) {
  if (!publicKey) {
    throw new Error("No key set vapidDetails.publicKey");
  }
  if (typeof publicKey !== "string") {
    throw new Error("Vapid public key is must be a URL safe Base 64 encoded string.");
  }
  if (!validate(publicKey)) {
    throw new Error('Vapid public key must be a URL safe Base 64 (without "=")');
  }
  publicKey = Buffer.from(publicKey, "base64url");
  if (publicKey.length !== 65) {
    throw new Error("Vapid public key should be 65 bytes long when decoded.");
  }
}
function validatePrivateKey(privateKey) {
  if (!privateKey) {
    throw new Error("No key set in vapidDetails.privateKey");
  }
  if (typeof privateKey !== "string") {
    throw new Error("Vapid private key must be a URL safe Base 64 encoded string.");
  }
  if (!validate(privateKey)) {
    throw new Error('Vapid private key must be a URL safe Base 64 (without "=")');
  }
  privateKey = Buffer.from(privateKey, "base64url");
  if (privateKey.length !== 32) {
    throw new Error("Vapid private key should be 32 bytes long when decoded.");
  }
}
function getFutureExpirationTimestamp(numSeconds) {
  const futureExp = /* @__PURE__ */ new Date();
  futureExp.setSeconds(futureExp.getSeconds() + numSeconds);
  return Math.floor(futureExp.getTime() / 1e3);
}
function validateExpiration(expiration) {
  if (!Number.isInteger(expiration)) {
    throw new Error("`expiration` value must be a number");
  }
  if (expiration < 0) {
    throw new Error("`expiration` must be a positive integer");
  }
  const maxExpirationTimestamp = getFutureExpirationTimestamp(MAX_EXPIRATION_SECONDS);
  if (expiration >= maxExpirationTimestamp) {
    throw new Error("`expiration` value is greater than maximum of 24 hours");
  }
}
function getVapidHeaders(audience, subject, publicKey, privateKey, contentEncoding, expiration) {
  if (!audience) {
    throw new Error("No audience could be generated for VAPID.");
  }
  if (typeof audience !== "string" || audience.length === 0) {
    throw new Error("The audience value must be a string containing the origin of a push service. " + audience);
  }
  try {
    new URL3(audience);
  } catch (err) {
    throw new Error(
      "VAPID audience is not a url. " + audience,
      {
        cause: err
      }
    );
  }
  validateSubject(subject);
  validatePublicKey(publicKey);
  validatePrivateKey(privateKey);
  privateKey = Buffer.from(privateKey, "base64url");
  if (expiration) {
    validateExpiration(expiration);
  } else {
    expiration = getFutureExpirationTimestamp(DEFAULT_EXPIRATION_SECONDS);
  }
  const header = {
    typ: "JWT",
    alg: "ES256"
  };
  const jwtPayload = {
    aud: audience,
    exp: expiration,
    sub: subject
  };
  const jwt = import_jws.default.sign({
    header,
    payload: jwtPayload,
    privateKey: toPEM(privateKey)
  });
  if (contentEncoding === supportedContentEncodings.AES_128_GCM) {
    return {
      Authorization: "vapid t=" + jwt + ", k=" + publicKey
    };
  }
  if (contentEncoding === supportedContentEncodings.AES_GCM) {
    return {
      Authorization: "WebPush " + jwt,
      "Crypto-Key": "p256ecdsa=" + publicKey
    };
  }
  throw new Error("Unsupported encoding type specified.");
}
var import_asn1, import_jws, DEFAULT_EXPIRATION_SECONDS, MAX_EXPIRATION_SECONDS, ECPrivateKeyASN;
var init_vapid_helper = __esm({
  "node_modules/web-push/src/vapid-helper.js"() {
    import_asn1 = __toESM(require_asn1(), 1);
    import_jws = __toESM(require_jws(), 1);
    init_web_push_constants();
    init_urlsafe_base64_helper();
    DEFAULT_EXPIRATION_SECONDS = 12 * 60 * 60;
    MAX_EXPIRATION_SECONDS = 24 * 60 * 60;
    ECPrivateKeyASN = import_asn1.default.define("ECPrivateKey", function() {
      this.seq().obj(
        this.key("version").int(),
        this.key("privateKey").octstr(),
        this.key("parameters").explicit(0).objid().optional(),
        this.key("publicKey").explicit(1).bitstr().optional()
      );
    });
  }
});

// node_modules/http_ece/ece.js
var require_ece = __commonJS({
  "node_modules/http_ece/ece.js"(exports, module) {
    "use strict";
    var crypto5 = __require("crypto");
    var AES_GCM = "aes-128-gcm";
    var PAD_SIZE = { "aes128gcm": 1, "aesgcm": 2 };
    var TAG_LENGTH = 16;
    var KEY_LENGTH = 16;
    var NONCE_LENGTH = 12;
    var SHA_256_LENGTH = 32;
    var MODE_ENCRYPT = "encrypt";
    var MODE_DECRYPT = "decrypt";
    var keylog;
    if (process.env.ECE_KEYLOG === "1") {
      keylog = function(m, k) {
        console.warn(m + " [" + k.length + "]: " + k.toString("base64url"));
        return k;
      };
    } else {
      keylog = function(m, k) {
        return k;
      };
    }
    function decode(b) {
      if (typeof b === "string") {
        return Buffer.from(b, "base64url");
      }
      return b;
    }
    function HMAC_hash(key, input) {
      var hmac = crypto5.createHmac("sha256", key);
      hmac.update(input);
      return hmac.digest();
    }
    function HKDF_extract(salt, ikm) {
      keylog("salt", salt);
      keylog("ikm", ikm);
      return keylog("extract", HMAC_hash(salt, ikm));
    }
    function HKDF_expand(prk, info2, l) {
      keylog("prk", prk);
      keylog("info", info2);
      var output = Buffer.alloc(0);
      var T = Buffer.alloc(0);
      info2 = Buffer.from(info2, "ascii");
      var counter = 0;
      var cbuf = Buffer.alloc(1);
      while (output.length < l) {
        cbuf.writeUIntBE(++counter, 0, 1);
        T = HMAC_hash(prk, Buffer.concat([T, info2, cbuf]));
        output = Buffer.concat([output, T]);
      }
      return keylog("expand", output.slice(0, l));
    }
    function HKDF(salt, ikm, info2, len) {
      return HKDF_expand(HKDF_extract(salt, ikm), info2, len);
    }
    function info(base, context) {
      var result = Buffer.concat([
        Buffer.from("Content-Encoding: " + base + "\0", "ascii"),
        context
      ]);
      keylog("info " + base, result);
      return result;
    }
    function lengthPrefix(buffer) {
      var b = Buffer.concat([Buffer.alloc(2), buffer]);
      b.writeUIntBE(buffer.length, 0, 2);
      return b;
    }
    function extractDH(header, mode) {
      var key = header.privateKey;
      var senderPubKey, receiverPubKey;
      if (mode === MODE_ENCRYPT) {
        senderPubKey = key.getPublicKey();
        receiverPubKey = header.dh;
      } else if (mode === MODE_DECRYPT) {
        senderPubKey = header.dh;
        receiverPubKey = key.getPublicKey();
      } else {
        throw new Error("Unknown mode only " + MODE_ENCRYPT + " and " + MODE_DECRYPT + " supported");
      }
      return {
        secret: key.computeSecret(header.dh),
        context: Buffer.concat([
          Buffer.from(header.keylabel, "ascii"),
          Buffer.from([0]),
          lengthPrefix(receiverPubKey),
          // user agent
          lengthPrefix(senderPubKey)
          // application server
        ])
      };
    }
    function extractSecretAndContext(header, mode) {
      var result = { secret: null, context: Buffer.alloc(0) };
      if (header.key) {
        result.secret = header.key;
        if (result.secret.length !== KEY_LENGTH) {
          throw new Error("An explicit key must be " + KEY_LENGTH + " bytes");
        }
      } else if (header.dh) {
        result = extractDH(header, mode);
      } else if (typeof header.keyid !== void 0) {
        result.secret = header.keymap[header.keyid];
      }
      if (!result.secret) {
        throw new Error("Unable to determine key");
      }
      keylog("secret", result.secret);
      keylog("context", result.context);
      if (header.authSecret) {
        result.secret = HKDF(
          header.authSecret,
          result.secret,
          info("auth", Buffer.alloc(0)),
          SHA_256_LENGTH
        );
        keylog("authsecret", result.secret);
      }
      return result;
    }
    function webpushSecret(header, mode) {
      if (!header.authSecret) {
        throw new Error("No authentication secret for webpush");
      }
      keylog("authsecret", header.authSecret);
      var remotePubKey, senderPubKey, receiverPubKey;
      if (mode === MODE_ENCRYPT) {
        senderPubKey = header.privateKey.getPublicKey();
        remotePubKey = receiverPubKey = header.dh;
      } else if (mode === MODE_DECRYPT) {
        remotePubKey = senderPubKey = header.keyid;
        receiverPubKey = header.privateKey.getPublicKey();
      } else {
        throw new Error("Unknown mode only " + MODE_ENCRYPT + " and " + MODE_DECRYPT + " supported");
      }
      keylog("remote pubkey", remotePubKey);
      keylog("sender pubkey", senderPubKey);
      keylog("receiver pubkey", receiverPubKey);
      return keylog(
        "secret dh",
        HKDF(
          header.authSecret,
          header.privateKey.computeSecret(remotePubKey),
          Buffer.concat([
            Buffer.from("WebPush: info\0"),
            receiverPubKey,
            senderPubKey
          ]),
          SHA_256_LENGTH
        )
      );
    }
    function extractSecret(header, mode, keyLookupCallback) {
      if (keyLookupCallback) {
        if (!isFunction(keyLookupCallback)) {
          throw new Error("Callback is not a function");
        }
      }
      if (header.key) {
        if (header.key.length !== KEY_LENGTH) {
          throw new Error("An explicit key must be " + KEY_LENGTH + " bytes");
        }
        return keylog("secret key", header.key);
      }
      if (!header.privateKey) {
        if (!keyLookupCallback) {
          var key = header.keymap && header.keymap[header.keyid];
        } else {
          var key = keyLookupCallback(header.keyid);
        }
        if (!key) {
          throw new Error('No saved key (keyid: "' + header.keyid + '")');
        }
        return key;
      }
      return webpushSecret(header, mode);
    }
    function deriveKeyAndNonce(header, mode, lookupKeyCallback) {
      if (!header.salt) {
        throw new Error("must include a salt parameter for " + header.version);
      }
      var keyInfo;
      var nonceInfo;
      var secret;
      if (header.version === "aesgcm") {
        var s = extractSecretAndContext(header, mode, lookupKeyCallback);
        keyInfo = info("aesgcm", s.context);
        nonceInfo = info("nonce", s.context);
        secret = s.secret;
      } else if (header.version === "aes128gcm") {
        keyInfo = Buffer.from("Content-Encoding: aes128gcm\0");
        nonceInfo = Buffer.from("Content-Encoding: nonce\0");
        secret = extractSecret(header, mode, lookupKeyCallback);
      } else {
        throw new Error("Unable to set context for mode " + header.version);
      }
      var prk = HKDF_extract(header.salt, secret);
      var result = {
        key: HKDF_expand(prk, keyInfo, KEY_LENGTH),
        nonce: HKDF_expand(prk, nonceInfo, NONCE_LENGTH)
      };
      keylog("key", result.key);
      keylog("nonce base", result.nonce);
      return result;
    }
    function parseParams(params) {
      var header = {};
      header.version = params.version || "aes128gcm";
      header.rs = parseInt(params.rs, 10);
      if (isNaN(header.rs)) {
        header.rs = 4096;
      }
      var overhead = PAD_SIZE[header.version];
      if (header.version === "aes128gcm") {
        overhead += TAG_LENGTH;
      }
      if (header.rs <= overhead) {
        throw new Error("The rs parameter has to be greater than " + overhead);
      }
      if (params.salt) {
        header.salt = decode(params.salt);
        if (header.salt.length !== KEY_LENGTH) {
          throw new Error("The salt parameter must be " + KEY_LENGTH + " bytes");
        }
      }
      header.keyid = params.keyid;
      if (params.key) {
        header.key = decode(params.key);
      } else {
        header.privateKey = params.privateKey;
        if (!header.privateKey) {
          header.keymap = params.keymap;
        }
        if (header.version !== "aes128gcm") {
          header.keylabel = params.keylabel || "P-256";
        }
        if (params.dh) {
          header.dh = decode(params.dh);
        }
      }
      if (params.authSecret) {
        header.authSecret = decode(params.authSecret);
      }
      return header;
    }
    function generateNonce(base, counter) {
      var nonce = Buffer.from(base);
      var m = nonce.readUIntBE(nonce.length - 6, 6);
      var x = ((m ^ counter) & 16777215) + ((m / 16777216 ^ counter / 16777216) & 16777215) * 16777216;
      nonce.writeUIntBE(x, nonce.length - 6, 6);
      keylog("nonce" + counter, nonce);
      return nonce;
    }
    function readHeader(buffer, header) {
      var idsz = buffer.readUIntBE(20, 1);
      header.salt = buffer.slice(0, KEY_LENGTH);
      header.rs = buffer.readUIntBE(KEY_LENGTH, 4);
      header.keyid = buffer.slice(21, 21 + idsz);
      return 21 + idsz;
    }
    function unpadLegacy(data, version) {
      var padSize = PAD_SIZE[version];
      var pad = data.readUIntBE(0, padSize);
      if (pad + padSize > data.length) {
        throw new Error("padding exceeds block size");
      }
      keylog("padding", data.slice(0, padSize + pad));
      var padCheck = Buffer.alloc(pad);
      padCheck.fill(0);
      if (padCheck.compare(data.slice(padSize, padSize + pad)) !== 0) {
        throw new Error("invalid padding");
      }
      return data.slice(padSize + pad);
    }
    function unpad(data, last) {
      var i = data.length - 1;
      while (i >= 0) {
        if (data[i]) {
          if (last) {
            if (data[i] !== 2) {
              throw new Error("last record needs to start padding with a 2");
            }
          } else {
            if (data[i] !== 1) {
              throw new Error("last record needs to start padding with a 2");
            }
          }
          return data.slice(0, i);
        }
        --i;
      }
      throw new Error("all zero plaintext");
    }
    function decryptRecord(key, counter, buffer, header, last) {
      keylog("decrypt", buffer);
      var nonce = generateNonce(key.nonce, counter);
      var gcm = crypto5.createDecipheriv(AES_GCM, key.key, nonce);
      gcm.setAuthTag(buffer.slice(buffer.length - TAG_LENGTH));
      var data = gcm.update(buffer.slice(0, buffer.length - TAG_LENGTH));
      data = Buffer.concat([data, gcm.final()]);
      keylog("decrypted", data);
      if (header.version !== "aes128gcm") {
        return unpadLegacy(data, header.version);
      }
      return unpad(data, last);
    }
    function decrypt(buffer, params, keyLookupCallback) {
      var header = parseParams(params);
      if (header.version === "aes128gcm") {
        var headerLength = readHeader(buffer, header);
        buffer = buffer.slice(headerLength);
      }
      var key = deriveKeyAndNonce(header, MODE_DECRYPT, keyLookupCallback);
      var start = 0;
      var result = Buffer.alloc(0);
      var chunkSize = header.rs;
      if (header.version !== "aes128gcm") {
        chunkSize += TAG_LENGTH;
      }
      for (var i = 0; start < buffer.length; ++i) {
        var end = start + chunkSize;
        if (header.version !== "aes128gcm" && end === buffer.length) {
          throw new Error("Truncated payload");
        }
        end = Math.min(end, buffer.length);
        if (end - start <= TAG_LENGTH) {
          throw new Error("Invalid block: too small at " + i);
        }
        var block = decryptRecord(
          key,
          i,
          buffer.slice(start, end),
          header,
          end >= buffer.length
        );
        result = Buffer.concat([result, block]);
        start = end;
      }
      return result;
    }
    function encryptRecord(key, counter, buffer, pad, header, last) {
      keylog("encrypt", buffer);
      pad = pad || 0;
      var nonce = generateNonce(key.nonce, counter);
      var gcm = crypto5.createCipheriv(AES_GCM, key.key, nonce);
      var ciphertext = [];
      var padSize = PAD_SIZE[header.version];
      var padding = Buffer.alloc(pad + padSize);
      padding.fill(0);
      if (header.version !== "aes128gcm") {
        padding.writeUIntBE(pad, 0, padSize);
        keylog("padding", padding);
        ciphertext.push(gcm.update(padding));
        ciphertext.push(gcm.update(buffer));
        if (!last && padding.length + buffer.length < header.rs) {
          throw new Error("Unable to pad to record size");
        }
      } else {
        ciphertext.push(gcm.update(buffer));
        padding.writeUIntBE(last ? 2 : 1, 0, 1);
        keylog("padding", padding);
        ciphertext.push(gcm.update(padding));
      }
      gcm.final();
      var tag = gcm.getAuthTag();
      if (tag.length !== TAG_LENGTH) {
        throw new Error("invalid tag generated");
      }
      ciphertext.push(tag);
      return keylog("encrypted", Buffer.concat(ciphertext));
    }
    function writeHeader(header) {
      var ints = Buffer.alloc(5);
      var keyid = Buffer.from(header.keyid || []);
      if (keyid.length > 255) {
        throw new Error("keyid is too large");
      }
      ints.writeUIntBE(header.rs, 0, 4);
      ints.writeUIntBE(keyid.length, 4, 1);
      return Buffer.concat([header.salt, ints, keyid]);
    }
    function encrypt2(buffer, params, keyLookupCallback) {
      if (!Buffer.isBuffer(buffer)) {
        throw new Error("buffer argument must be a Buffer");
      }
      var header = parseParams(params);
      if (!header.salt) {
        header.salt = crypto5.randomBytes(KEY_LENGTH);
      }
      var result;
      if (header.version === "aes128gcm") {
        if (header.privateKey && !header.keyid) {
          header.keyid = header.privateKey.getPublicKey();
        }
        result = writeHeader(header);
      } else {
        result = Buffer.alloc(0);
      }
      var key = deriveKeyAndNonce(header, MODE_ENCRYPT, keyLookupCallback);
      var start = 0;
      var padSize = PAD_SIZE[header.version];
      var overhead = padSize;
      if (header.version === "aes128gcm") {
        overhead += TAG_LENGTH;
      }
      var pad = isNaN(parseInt(params.pad, 10)) ? 0 : parseInt(params.pad, 10);
      var counter = 0;
      var last = false;
      while (!last) {
        var recordPad = Math.min(header.rs - overhead - 1, pad);
        if (header.version !== "aes128gcm") {
          recordPad = Math.min((1 << padSize * 8) - 1, recordPad);
        }
        if (pad > 0 && recordPad === 0) {
          ++recordPad;
        }
        pad -= recordPad;
        var end = start + header.rs - overhead - recordPad;
        if (header.version !== "aes128gcm") {
          last = end > buffer.length;
        } else {
          last = end >= buffer.length;
        }
        last = last && pad <= 0;
        var block = encryptRecord(
          key,
          counter,
          buffer.slice(start, end),
          recordPad,
          header,
          last
        );
        result = Buffer.concat([result, block]);
        start = end;
        ++counter;
      }
      return result;
    }
    function isFunction(object) {
      return typeof object === "function";
    }
    module.exports = {
      decrypt,
      encrypt: encrypt2
    };
  }
});

// node_modules/web-push/src/encryption-helper.js
import crypto2 from "node:crypto";
function encrypt(userPublicKey, userAuth, payload, contentEncoding) {
  if (!userPublicKey) {
    throw new Error("No user public key provided for encryption.");
  }
  if (typeof userPublicKey !== "string") {
    throw new Error("The subscription p256dh value must be a string.");
  }
  if (Buffer.from(userPublicKey, "base64url").length !== 65) {
    throw new Error("The subscription p256dh value should be 65 bytes long.");
  }
  if (!userAuth) {
    throw new Error("No user auth provided for encryption.");
  }
  if (typeof userAuth !== "string") {
    throw new Error("The subscription auth key must be a string.");
  }
  if (Buffer.from(userAuth, "base64url").length < 16) {
    throw new Error("The subscription auth key should be at least 16 bytes long");
  }
  if (typeof payload !== "string" && !Buffer.isBuffer(payload)) {
    throw new Error("Payload must be either a string or a Node Buffer.");
  }
  if (typeof payload === "string" || payload instanceof String) {
    payload = Buffer.from(payload);
  }
  const localCurve = crypto2.createECDH("prime256v1");
  const localPublicKey = localCurve.generateKeys();
  const salt = crypto2.randomBytes(16).toString("base64url");
  const cipherText = import_http_ece.default.encrypt(payload, {
    version: contentEncoding,
    dh: userPublicKey,
    privateKey: localCurve,
    salt,
    authSecret: userAuth
  });
  return {
    localPublicKey,
    salt,
    cipherText
  };
}
var import_http_ece;
var init_encryption_helper = __esm({
  "node_modules/web-push/src/encryption-helper.js"() {
    import_http_ece = __toESM(require_ece(), 1);
  }
});

// node_modules/web-push/src/web-push-lib.js
import https from "node:https";
var DEFAULT_TTL, gcmAPIKey, vapidDetails, WebPushLib;
var init_web_push_lib = __esm({
  "node_modules/web-push/src/web-push-lib.js"() {
    init_dist3();
    init_web_push_error();
    init_vapid_helper();
    init_encryption_helper();
    init_web_push_constants();
    init_urlsafe_base64_helper();
    DEFAULT_TTL = 2419200;
    gcmAPIKey = "";
    WebPushLib = class {
      /**
       * When sending messages to a GCM endpoint you need to set the GCM API key
       * by either calling setGMAPIKey() or passing in the API key as an option
       * to sendNotification().
       * @param  {string} apiKey The API key to send with the GCM request.
       */
      setGCMAPIKey(apiKey) {
        if (apiKey === null) {
          gcmAPIKey = null;
          return;
        }
        if (typeof apiKey === "undefined" || typeof apiKey !== "string" || apiKey.length === 0) {
          throw new Error("The GCM API Key should be a non-empty string or null.");
        }
        gcmAPIKey = apiKey;
      }
      /**
       * When making requests where you want to define VAPID details, call this
       * method before sendNotification() or pass in the details and options to
       * sendNotification.
       * @param  {string} subject    This must be either a URL or a 'mailto:'
       * address. For example: 'https://my-site.com/contact' or
       * 'mailto: contact@my-site.com'
       * @param  {string} publicKey  The public VAPID key, a URL safe, base64 encoded string
       * @param  {string} privateKey The private VAPID key, a URL safe, base64 encoded string.
       */
      setVapidDetails(subject, publicKey, privateKey) {
        if (arguments.length === 1 && arguments[0] === null) {
          vapidDetails = null;
          return;
        }
        validateSubject(subject);
        validatePublicKey(publicKey);
        validatePrivateKey(privateKey);
        vapidDetails = {
          subject,
          publicKey,
          privateKey
        };
      }
      /**
       * To get the details of a request to trigger a push message, without sending
       * a push notification call this method.
       *
       * This method will throw an error if there is an issue with the input.
       * @param  {PushSubscription} subscription The PushSubscription you wish to
       * send the notification to.
       * @param  {string|Buffer} [payload]       The payload you wish to send to the
       * the user.
       * @param  {Object} [options]              Options for the GCM API key and
       * vapid keys can be passed in if they are unique for each notification you
       * wish to send.
       * @return {Object}                       This method returns an Object which
       * contains 'endpoint', 'method', 'headers' and 'payload'.
       */
      generateRequestDetails(subscription, payload, options) {
        if (!subscription || !subscription.endpoint) {
          throw new Error("You must pass in a subscription with at least an endpoint.");
        }
        if (typeof subscription.endpoint !== "string" || subscription.endpoint.length === 0) {
          throw new Error("The subscription endpoint must be a string with a valid URL.");
        }
        if (payload) {
          if (typeof subscription !== "object" || !subscription.keys || !subscription.keys.p256dh || !subscription.keys.auth) {
            throw new Error("To send a message with a payload, the subscription must have 'auth' and 'p256dh' keys.");
          }
        }
        let currentGCMAPIKey = gcmAPIKey;
        let currentVapidDetails = vapidDetails;
        let timeToLive = DEFAULT_TTL;
        let extraHeaders = {};
        let contentEncoding = supportedContentEncodings.AES_128_GCM;
        let urgency = supportedUrgency.NORMAL;
        let topic;
        let proxy;
        let agent;
        let timeout;
        if (options) {
          const validOptionKeys = [
            "headers",
            "gcmAPIKey",
            "vapidDetails",
            "TTL",
            "contentEncoding",
            "urgency",
            "topic",
            "proxy",
            "agent",
            "timeout"
          ];
          const optionKeys = Object.keys(options);
          for (let i = 0; i < optionKeys.length; i += 1) {
            const optionKey = optionKeys[i];
            if (!validOptionKeys.includes(optionKey)) {
              throw new Error("'" + optionKey + "' is an invalid option. The valid options are ['" + validOptionKeys.join("', '") + "'].");
            }
          }
          if (options.headers) {
            extraHeaders = options.headers;
            let duplicates = Object.keys(extraHeaders).filter(function(header) {
              return typeof options[header] !== "undefined";
            });
            if (duplicates.length > 0) {
              throw new Error("Duplicated headers defined [" + duplicates.join(",") + "]. Please either define the header in thetop level options OR in the 'headers' key.");
            }
          }
          if (options.gcmAPIKey) {
            currentGCMAPIKey = options.gcmAPIKey;
          }
          if (options.vapidDetails !== void 0) {
            currentVapidDetails = options.vapidDetails;
          }
          if (options.TTL !== void 0) {
            timeToLive = Number(options.TTL);
            if (timeToLive < 0) {
              throw new Error("TTL should be a number and should be at least 0");
            }
          }
          if (options.contentEncoding) {
            if (options.contentEncoding === supportedContentEncodings.AES_128_GCM || options.contentEncoding === supportedContentEncodings.AES_GCM) {
              contentEncoding = options.contentEncoding;
            } else {
              throw new Error("Unsupported content encoding specified.");
            }
          }
          if (options.urgency) {
            if (options.urgency === supportedUrgency.VERY_LOW || options.urgency === supportedUrgency.LOW || options.urgency === supportedUrgency.NORMAL || options.urgency === supportedUrgency.HIGH) {
              urgency = options.urgency;
            } else {
              throw new Error("Unsupported urgency specified.");
            }
          }
          if (options.topic) {
            if (!validate(options.topic)) {
              throw new Error("Unsupported characters set use the URL or filename-safe Base64 characters set");
            }
            if (options.topic.length > 32) {
              throw new Error("use maximum of 32 characters from the URL or filename-safe Base64 characters set");
            }
            topic = options.topic;
          }
          if (options.proxy) {
            if (typeof options.proxy === "string" || typeof options.proxy.host === "string") {
              proxy = options.proxy;
            } else {
              console.warn("Attempt to use proxy option, but invalid type it should be a string or proxy options object.");
            }
          }
          if (options.agent) {
            if (options.agent instanceof https.Agent) {
              if (proxy) {
                console.warn("Agent option will be ignored because proxy option is defined.");
              }
              agent = options.agent;
            } else {
              console.warn("Wrong type for the agent option, it should be an instance of https.Agent.");
            }
          }
          if (typeof options.timeout === "number") {
            timeout = options.timeout;
          }
        }
        if (typeof timeToLive === "undefined") {
          timeToLive = DEFAULT_TTL;
        }
        const requestDetails = {
          method: "POST",
          headers: {
            TTL: timeToLive
          }
        };
        Object.keys(extraHeaders).forEach(function(header) {
          requestDetails.headers[header] = extraHeaders[header];
        });
        let requestPayload = null;
        if (payload) {
          const encrypted = encrypt(subscription.keys.p256dh, subscription.keys.auth, payload, contentEncoding);
          requestDetails.headers["Content-Length"] = encrypted.cipherText.length;
          requestDetails.headers["Content-Type"] = "application/octet-stream";
          if (contentEncoding === supportedContentEncodings.AES_128_GCM) {
            requestDetails.headers["Content-Encoding"] = supportedContentEncodings.AES_128_GCM;
          } else if (contentEncoding === supportedContentEncodings.AES_GCM) {
            requestDetails.headers["Content-Encoding"] = supportedContentEncodings.AES_GCM;
            requestDetails.headers.Encryption = "salt=" + encrypted.salt;
            requestDetails.headers["Crypto-Key"] = "dh=" + encrypted.localPublicKey.toString("base64url");
          }
          requestPayload = encrypted.cipherText;
        } else {
          requestDetails.headers["Content-Length"] = 0;
        }
        const isGCM = subscription.endpoint.startsWith("https://android.googleapis.com/gcm/send");
        const isFCM = subscription.endpoint.startsWith("https://fcm.googleapis.com/fcm/send");
        if (isGCM) {
          if (!currentGCMAPIKey) {
            console.warn("Attempt to send push notification to GCM endpoint, but no GCM key is defined. Please use setGCMApiKey() or add 'gcmAPIKey' as an option.");
          } else {
            requestDetails.headers.Authorization = "key=" + currentGCMAPIKey;
          }
        } else if (currentVapidDetails) {
          const parsedUrl = new URL(subscription.endpoint);
          const audience = parsedUrl.protocol + "//" + parsedUrl.host;
          const vapidHeaders = getVapidHeaders(
            audience,
            currentVapidDetails.subject,
            currentVapidDetails.publicKey,
            currentVapidDetails.privateKey,
            contentEncoding
          );
          requestDetails.headers.Authorization = vapidHeaders.Authorization;
          if (contentEncoding === supportedContentEncodings.AES_GCM) {
            if (requestDetails.headers["Crypto-Key"]) {
              requestDetails.headers["Crypto-Key"] += ";" + vapidHeaders["Crypto-Key"];
            } else {
              requestDetails.headers["Crypto-Key"] = vapidHeaders["Crypto-Key"];
            }
          }
        } else if (isFCM && currentGCMAPIKey) {
          requestDetails.headers.Authorization = "key=" + currentGCMAPIKey;
        }
        requestDetails.headers.Urgency = urgency;
        if (topic) {
          requestDetails.headers.Topic = topic;
        }
        requestDetails.body = requestPayload;
        requestDetails.endpoint = subscription.endpoint;
        if (proxy) {
          requestDetails.proxy = proxy;
        }
        if (agent) {
          requestDetails.agent = agent;
        }
        if (timeout) {
          requestDetails.timeout = timeout;
        }
        return requestDetails;
      }
      /**
       * To send a push notification call this method with a subscription, optional
       * payload and any options.
       * @param  {PushSubscription} subscription The PushSubscription you wish to
       * send the notification to.
       * @param  {string|Buffer} [payload]       The payload you wish to send to the
       * the user.
       * @param  {Object} [options]              Options for the GCM API key and
       * vapid keys can be passed in if they are unique for each notification you
       * wish to send.
       * @return {Promise}                       This method returns a Promise which
       * resolves if the sending of the notification was successful, otherwise it
       * rejects.
       */
      sendNotification(subscription, payload, options) {
        let requestDetails;
        try {
          requestDetails = this.generateRequestDetails(subscription, payload, options);
        } catch (err) {
          return Promise.reject(err);
        }
        return new Promise(function(resolve, reject) {
          const httpsOptions = {};
          const urlParts = new URL(requestDetails.endpoint);
          httpsOptions.hostname = urlParts.hostname;
          httpsOptions.port = urlParts.port;
          httpsOptions.path = urlParts.pathname + urlParts.search;
          httpsOptions.headers = requestDetails.headers;
          httpsOptions.method = requestDetails.method;
          if (requestDetails.timeout) {
            httpsOptions.timeout = requestDetails.timeout;
          }
          if (requestDetails.agent) {
            httpsOptions.agent = requestDetails.agent;
          }
          if (requestDetails.proxy) {
            httpsOptions.agent = new HttpsProxyAgent(requestDetails.proxy);
          }
          const pushRequest = https.request(httpsOptions, function(pushResponse) {
            let responseText = "";
            pushResponse.on("data", function(chunk) {
              responseText += chunk;
            });
            pushResponse.on("end", function() {
              if (pushResponse.statusCode < 200 || pushResponse.statusCode > 299) {
                reject(new WebPushError(
                  "Received unexpected response code",
                  pushResponse.statusCode,
                  pushResponse.headers,
                  responseText,
                  requestDetails.endpoint
                ));
              } else {
                resolve({
                  statusCode: pushResponse.statusCode,
                  body: responseText,
                  headers: pushResponse.headers
                });
              }
            });
          });
          if (requestDetails.timeout) {
            pushRequest.on("timeout", function() {
              pushRequest.destroy(new Error("Socket timeout"));
            });
          }
          pushRequest.on("error", function(e) {
            reject(e);
          });
          if (requestDetails.body) {
            pushRequest.write(requestDetails.body);
          }
          pushRequest.end();
        });
      }
    };
  }
});

// node_modules/web-push/src/index.js
var webPush, setGCMAPIKey, setVapidDetails, generateRequestDetails, sendNotification;
var init_src = __esm({
  "node_modules/web-push/src/index.js"() {
    init_web_push_lib();
    init_web_push_error();
    init_encryption_helper();
    init_vapid_helper();
    init_web_push_constants();
    webPush = new WebPushLib();
    setGCMAPIKey = webPush.setGCMAPIKey;
    setVapidDetails = webPush.setVapidDetails;
    generateRequestDetails = webPush.generateRequestDetails;
    sendNotification = webPush.sendNotification.bind(webPush);
  }
});

// api/_src/lib/webpush-server.ts
var webpush_server_exports = {};
__export(webpush_server_exports, {
  pushConfigured: () => pushConfigured,
  pushEnabledFor: () => pushEnabledFor,
  sendUserPush: () => sendUserPush
});
function pushConfigured() {
  return !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}
async function sendUserPush(uid, payload) {
  if (!pushConfigured()) return 0;
  try {
    setVapidDetails(VAPID_SUBJECT, process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
  } catch {
    return 0;
  }
  const snap = await rtdb().ref(`pushSubs/${uid}`).once("value").catch(() => null);
  const subs = snap?.val() || {};
  let sent = 0;
  await Promise.allSettled(Object.entries(subs).map(async ([key, row]) => {
    if (!row?.sub?.endpoint) return;
    try {
      await sendNotification(row.sub, JSON.stringify(payload), {
        vapidDetails: { subject: VAPID_SUBJECT, publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY }
      });
      sent++;
    } catch (err) {
      if (err?.statusCode === 404 || err?.statusCode === 410) {
        await rtdb().ref(`pushSubs/${uid}/${key}`).remove().catch(() => {
        });
      }
    }
  }));
  return sent;
}
async function pushEnabledFor(uid, flag) {
  const prefs = await rtdb().ref(`pushSettings/${uid}`).get().catch(() => null);
  const v = prefs?.val()?.[flag];
  return v !== false;
}
var VAPID_SUBJECT;
var init_webpush_server = __esm({
  "api/_src/lib/webpush-server.ts"() {
    "use strict";
    init_src();
    init_firebase();
    VAPID_SUBJECT = "mailto:support@inspiretrade.app";
  }
});

// api/_src/lib/xp-server.ts
async function grantXpOnce(db3, uid, source, refKey, xp, now, log) {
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
  const ref = db3.ref(`economy/${uid}`);
  let passSeason = traderPassSeasonForDate(now);
  try {
    passSeason = await resolveTraderPassSeason(db3, now);
  } catch (error) {
    console.error("[xp] Trader Pass season config read failed; using the monthly default", error);
  }
  const passSeasonActive = traderPassSeasonStatus(passSeason, now) === "active";
  const passEventKey = traderPassEventKey(source, refKey);
  const withTraderPassXp = (economy, amount, eventAt) => {
    if (!passSeasonActive || amount <= 0 || eventAt < passSeason.startsAt || eventAt >= passSeason.endsAt) return economy;
    const progressBySeason = economy.traderPassSeasons || {};
    const nextProgress = applyTraderPassXp(
      progressBySeason,
      passSeason,
      source,
      passEventKey,
      amount,
      eventAt
    );
    return nextProgress === progressBySeason ? economy : { ...economy, traderPassSeasons: nextProgress };
  };
  let grantedRewardRows = [];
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
    grantedRewardRows = bundles.levelRewards;
    cases = bundles.cases;
    goldCases = bundles.goldCases;
    tradingCases = bundles.tradingCases;
    const levelRewardMarkers = bundles.markers;
    const levelRewards = bundles.levelRewards;
    const nextGrants = { ...grants };
    if (gained > 0) nextGrants[source] = { ...nextGrants[source] || {}, [refKey]: { xp: gained, at: now, mult } };
    if (levelRewards.length) nextGrants.levelRewards = levelRewardMarkers;
    return withTraderPassXp({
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
    }, gained, now);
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
  if (passSeasonActive) {
    await notifyPendingTraderPassLevels(
      db3,
      uid,
      passSeason,
      raw.traderPassSeasons?.[passSeason.id],
      now
    );
  }
  if (out.granted && log) {
    await log({ type: `xp_${source}`, uid, refKey, xp: out.gained, level: out.level, levelUp: out.levelUp, at: now }).catch(() => {
    });
  }
  if (out.granted && (source === "vip_first" || source === "daily" || source === "weekly" || source === "trade_profit" || source === "prop_purchase")) {
    void db3.ref(`notifications/${uid}/xp_${source}_${refKey}`).update({
      category: "rewards",
      priority: "normal",
      title: `+${out.gained} XP earned`,
      body: source === "vip_first" ? "VIP activity credited to your level progress." : source === "trade_profit" ? "You earned this XP from your prop trading profit." : source === "prop_purchase" ? "XP from your prop account purchase was credited to your level progress." : "Reward claim credited to your level progress.",
      url: "/profile",
      at: now,
      readAt: null
    }).catch(() => {
    });
  }
  if (out.levelUp) {
    const prevLevel = levelForXp(Math.max(0, (Number(raw.xp) || 0) - gainedActual));
    const rewardText = grantedRewardRows.length ? `Rewards credited: ` + grantedRewardRows.map((r) => `L${r.level} (${[r.inspire ? `${r.inspire} INSP` : "", r.gold ? `${r.gold} gold` : "", r.trading ? `${r.trading} trading case${r.trading === 1 ? "" : "s"}` : ""].filter(Boolean).join(" + ") || "bundle"})`).join(", ") : "You reached a new Level without an additional reward.";
    const luTitle = `LEVEL UP! You reached Level ${out.level}`;
    const luBody = [
      `Previous Level: ${prevLevel} \xB7 New Level: ${out.level}`,
      `XP earned: +${gainedActual.toLocaleString("en-US")} \xB7 Total XP: ${(Number(raw.xp) || 0).toLocaleString("en-US")}`,
      rewardText
    ].join("\n");
    void db3.ref(`notifications/${uid}/levelup_${out.level}`).update({
      category: "levels",
      priority: "important",
      title: luTitle,
      prevLevel,
      newLevel: out.level,
      body: luBody,
      url: "/rewards",
      at: now,
      readAt: null
    }).catch(() => {
    });
    void (async () => {
      try {
        const { sendUserPush: sendUserPush2, pushEnabledFor: pushEnabledFor2 } = await Promise.resolve().then(() => (init_webpush_server(), webpush_server_exports));
        if (await pushEnabledFor2(uid, "systemNotifs")) {
          await sendUserPush2(uid, { title: luTitle, body: luBody, url: "/rewards", tag: `levelup_${out.level}` });
        }
      } catch {
      }
    })();
  }
  if (out.levelUp && out.level >= FREE_PROP_LEVEL) {
    await grantFreePropLevel(db3, uid, now).catch((e) => console.error("[xp] free prop grant failed", e));
  }
  return out;
}
async function grantFreePropLevel(db3, uid, now) {
  const markerRef = db3.ref(`economy/${uid}/xpGrants/freeProp30`);
  const claimTx = await markerRef.transaction((cur) => {
    if (cur) return;
    return { at: now, pending: true };
  });
  if (!claimTx.committed) return;
  try {
    const { createAccount: createAccount3 } = await Promise.resolve().then(() => (init_store(), store_exports));
    const account = await createAccount3(uid, "Level 30 Reward", 1e4, {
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
    init_trader_pass();
    init_firebase();
    init_vip();
    init_trader_pass_xp();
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
function payoutCertRecord(payout, traderName, kindLabel2, accountSizeUsd) {
  const st = payout.status === "paid" ? "Paid" : payout.status === "approved" ? "Approved" : payout.status === "rejected" ? "Rejected" : "Pending";
  return {
    pid: payout.id,
    uid: payout.uid,
    aid: payout.aid,
    kindLabel: kindLabel2,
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
  if (o.reason === "sl" || o.reason === "tp") {
    const hit = o.reason === "tp" ? "Take Profit Hit!" : "Stop Loss Hit!";
    const net3 = r2(o.pnl + o.swap - (o.commission || 0));
    const sign = net3 >= 0 ? "+" : "-";
    const entry = Number(o.entry), exit = Number(o.exit);
    const body = [
      `${String(o.symbol).toUpperCase()} ${String(o.side).toUpperCase()} position closed ${o.reason === "tp" ? "successfully" : "automatically"}.`,
      `Entry: ${Number.isFinite(entry) ? entry.toFixed(2) : String(o.entry)} | Exit: ${Number.isFinite(exit) ? exit.toFixed(2) : String(o.exit)}`,
      // P245 — the closing record also reports the position size
      `Size: ${Number(o.lots).toFixed(2)} lots`,
      `Realized PnL: ${sign}$${Math.abs(net3).toFixed(2)}`
    ].join("\n");
    const title = `${String(o.symbol).toUpperCase()} \u2014 ${hit}`;
    void pushNotif(rtdb(), uid, `sltp_${tradeId}`, {
      category: "trading",
      priority: "important",
      title,
      body,
      url: "/terminal",
      at: o.closedAt
    });
    void (async () => {
      try {
        const { sendUserPush: sendUserPush2, pushEnabledFor: pushEnabledFor2 } = await Promise.resolve().then(() => (init_webpush_server(), webpush_server_exports));
        if (await pushEnabledFor2(uid, "tradeNotifs")) {
          await sendUserPush2(uid, { title, body, url: "/terminal", tag: `sltp_${tradeId}` });
        }
      } catch {
      }
    })();
  }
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
      sl: pos.sl ?? null,
      tp: pos.tp ?? null,
      // P238 — trigger level vs fill price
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
      state.account.finishedAt = Date.now();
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
    finishedAt: state.account.finishedAt ?? null,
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
function cachedPayout(key, run) {
  const hit = payoutCache.get(key);
  if (hit && Date.now() - hit.at < PAYOUT_CACHE_TTL) return Promise.resolve(hit.val);
  return run().then((val) => {
    payoutCache.set(key, { at: Date.now(), val });
    if (payoutCache.size > 400) {
      const cutoff = Date.now() - PAYOUT_CACHE_TTL;
      for (const [k, v] of payoutCache) if (v.at < cutoff) payoutCache.delete(k);
    }
    return val;
  });
}
async function payoutSummaryReadInner(uid, aid) {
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
function payoutSummaryRead(uid, aid) {
  return cachedPayout(`sum:${uid}:${aid}`, () => payoutSummaryReadInner(uid, aid));
}
async function payoutCertificatesReadInner(uid) {
  const accs = await accountsCol(uid).get();
  let siteName = "";
  try {
    const prof = await rtdb().ref(`users/${uid}/profile`).get();
    const v = prof?.val?.() || {};
    siteName = typeof v.displayName === "string" ? v.displayName.trim() : "";
    if (!siteName && typeof v.username === "string") siteName = v.username.trim();
  } catch {
  }
  const rows = await Promise.all(accs.docs.map(async (d) => {
    const acc = d.data() || {};
    const ledger = await payoutLedger(uid, d.id);
    const name = String(acc.displayName || acc.challengeName || siteName || "Trader");
    return ledger.filter((p) => p.status === "approved" || p.status === "paid").map((p) => {
      const kl = p.kind === "instant" ? "Instant" : p.kind === "1step" ? "1-Step" : p.kind === "2step" ? "2-Step" : "Custom";
      return {
        ...payoutCertRecord(p, name, kl, Number(p.snapshot?.startingBalance ?? acc.startingBalance) || 0),
        accountName: name
      };
    });
  }));
  const out = rows.flat();
  out.sort((a, b) => b.createdAt - a.createdAt);
  return { certificates: out };
}
function payoutCertificatesRead(uid) {
  return cachedPayout(`certs:${uid}`, () => payoutCertificatesReadInner(uid));
}
async function payoutHistoryReadInner(uid) {
  const accs = await accountsCol(uid).get();
  const rows = [];
  const batches = await Promise.all(accs.docs.map(async (d) => {
    const acc = d.data() || {};
    const ledger = await payoutLedger(uid, d.id);
    return ledger.map((p) => ({
      id: String(p.id),
      aid: d.id,
      accountName: String(acc.displayName || acc.challengeName || "Account"),
      kindLabel: p.kind === "instant" ? "Instant" : p.kind === "1step" ? "1-Step" : p.kind === "2step" ? "2-Step" : "Custom",
      status: String(p.status || "pending"),
      amountUsd: Math.round((Number(p.amountUsd) || 0) * 100) / 100,
      createdAt: Number(p.createdAt) || 0,
      paidAt: p.paidAt ?? null
    }));
  }));
  for (const b of batches) rows.push(...b);
  rows.sort((a, b) => b.createdAt - a.createdAt);
  const certs = await payoutCertificatesRead(uid);
  return { ok: true, rows: rows.slice(0, 100), certificates: certs.certificates };
}
function payoutHistoryRead(uid) {
  return cachedPayout(`hist:${uid}`, () => payoutHistoryReadInner(uid));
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
  const deterministicId = typeof opts.idempotencyKey === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(opts.idempotencyKey) ? opts.idempotencyKey : null;
  const deterministicRef = deterministicId ? accountsCol(uid).doc(deterministicId) : null;
  if (deterministicRef) {
    const existingAccount = await deterministicRef.get();
    if (existingAccount.exists) {
      const account = existingAccount.data();
      return {
        id: existingAccount.id,
        ...account,
        metrics: computeMetrics(account.balance, [], {}, {}, account.leverage),
        positions: [],
        orders: []
      };
    }
  }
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
  if (deterministicRef) {
    const stored = await db().runTransaction(async (tx) => {
      const snap = await tx.get(deterministicRef);
      if (snap.exists) return snap.data();
      tx.create(deterministicRef, doc);
      return doc;
    });
    return {
      id: deterministicRef.id,
      ...stored,
      metrics: computeMetrics(stored.balance, [], {}, {}, stored.leverage),
      positions: [],
      orders: []
    };
  }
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
var admin2, MAX_ACCOUNTS, MAX_OPEN_POSITIONS, MAX_PENDING_ORDERS, TRADE_HISTORY_KEEP, ALLOWED_LEVERAGES, db, accountsCol, posCol, ordCol, tradeCol, eventCol, EXEC_STALE_MS, payoutCol, payoutMirror, PAYOUT_ERROR_TEXT, payoutCache, PAYOUT_CACHE_TTL;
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
    payoutCache = /* @__PURE__ */ new Map();
    PAYOUT_CACHE_TTL = 6e4;
  }
});

// api/_src/admin/gift.ts
init_firebase();
init_store();
init_platform();
init_notify();
var gift_default = handle(async (req, res) => {
  assertPost(req);
  const admin3 = await requireAdmin(req);
  const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
  const coins = Math.floor(Number(body.coins) || 0);
  const cases = Math.floor(Number(body.cases) || 0);
  const goldCases = Math.floor(Number(body.goldCases) || 0);
  const tradingCases = Math.floor(Number(body.tradingCases) || 0);
  const note = String(body.note || "").slice(0, 200);
  const prop = body.prop && typeof body.prop === "object" ? body.prop : null;
  if (!prop && coins === 0 && cases <= 0 && goldCases <= 0 && tradingCases <= 0) {
    throw new HttpError(400, "INVALID_AMOUNT", "Provide a positive coins and/or cases amount");
  }
  let targetUid = String(body.uid || "").trim();
  if (!targetUid) {
    const username = String(body.username || "").trim().toLowerCase();
    if (!username) throw new HttpError(400, "MISSING_TARGET", "Provide uid or username");
    const resolved = (await rtdb().ref(`usernames/${username}`).once("value")).val();
    if (typeof resolved !== "string" || !resolved) {
      throw new HttpError(404, "USER_NOT_FOUND", `No user with username "${username}"`);
    }
    targetUid = resolved;
  }
  const self = targetUid === admin3.uid;
  if (!self && coins < 0) throw new HttpError(400, "INVALID_AMOUNT", "Coins must be positive for other users");
  if (coins > (self ? 2e6 : 1e5)) {
    throw new HttpError(400, "AMOUNT_TOO_LARGE", self ? "Self-gift cap is 2,000,000" : "Gift exceeds limits (coins<=100000)");
  }
  if (cases > 1e3 || goldCases > 1e3 || tradingCases > 1e3) {
    throw new HttpError(400, "AMOUNT_TOO_LARGE", "Gift exceeds limits (cases<=1000, goldCases<=1000, tradingCases<=1000)");
  }
  if (prop) {
    const size = Math.round(Number(prop.size) || 0);
    if (size < 5e3 || size > 1e6) {
      throw new HttpError(400, "PROP_SIZE_INVALID", "Prop account size must be between $5,000 and $1,000,000");
    }
    const kind = ["1step", "2step", "instant"].includes(prop.kind) ? prop.kind : null;
    const settings = await getPlatformSettings();
    const dc = settings.defaultChallenge;
    const explicit = prop.rules && typeof prop.rules === "object" ? prop.rules : null;
    const rules = explicit ?? {
      profitTargetPct: dc.profitTargetPct,
      dailyLossLimitPct: dc.dailyLossLimitPct,
      maxDrawdownPct: dc.maxDrawdownPct,
      minTradingDays: dc.minTradingDays,
      maxTradingDays: dc.maxTradingDays,
      maxOpenPositions: dc.maxOpenPositions
    };
    const acc = await createAccount(targetUid, String(prop.label || `Gifted $${size.toLocaleString("en-US")}`).slice(0, 32), size, {
      rules,
      kind,
      challengeTypeId: typeof prop.challengeTypeId === "string" && prop.challengeTypeId.trim() ? prop.challengeTypeId.trim() : null,
      challengeName: String(prop.challengeName || `Gifted $${size.toLocaleString("en-US")} challenge`).slice(0, 60),
      burnAfterPayout: prop.burnAfterPayout === true,
      profitSplitPct: Number(prop.profitSplitPct) || null
    });
    await logLedger({
      type: "admin_gift_prop",
      target: targetUid,
      accountId: acc.id,
      size,
      kind,
      note,
      by: admin3.email || admin3.uid
    });
    void pushNotif(rtdb(), targetUid, `gift_prop_${acc.id}`, {
      category: "rewards",
      priority: "important",
      title: `Prop account gifted \u2014 $${size.toLocaleString("en-US")}`,
      body: `${kind ? `${kind.toUpperCase()} challenge` : "Custom challenge"} \xB7 activate it on the Prop Firm page.`,
      url: "/prop-firm",
      at: Date.now()
    });
    return res.status(200).json({ ok: true, targetUid, prop: { accountId: acc.id, size, kind } });
  }
  const tx = await rtdb().ref(`economy/${targetUid}`).transaction((current) => {
    const eco = current || { coins: 0, cases: 0, streak: 0, totalClaimed: 0 };
    return {
      ...eco,
      coins: Math.max(0, (eco.coins || 0) + coins),
      // never negative
      cases: (eco.cases || 0) + cases,
      goldCases: (eco.goldCases || 0) + goldCases,
      tradingCases: (eco.tradingCases || 0) + tradingCases,
      updatedAt: Date.now()
    };
  });
  if (!tx.committed) throw new HttpError(500, "TX_FAILED", "Could not update economy");
  await logLedger({
    type: "admin_gift",
    target: targetUid,
    coins,
    cases,
    goldCases,
    tradingCases,
    note,
    by: admin3.email || admin3.uid
  });
  await pushNotif(rtdb(), targetUid, `admin_gift_${Date.now()}`, {
    category: "rewards",
    priority: "important",
    title: "Reward credited to your account",
    body: [
      coins ? `+${coins.toLocaleString("en-US")} INSP` : "",
      cases ? `${cases} Inspire Case${cases === 1 ? "" : "s"}` : "",
      goldCases ? `${goldCases} Gold Case${goldCases === 1 ? "" : "s"}` : "",
      tradingCases ? `${tradingCases} Trading Case${tradingCases === 1 ? "" : "s"}` : ""
    ].filter(Boolean).join(" \xB7 ") + (note ? ` \u2014 ${note}` : ""),
    url: "/inventory",
    at: Date.now()
  }).catch(() => {
  });
  res.status(200).json({ ok: true, targetUid, coins: tx.snapshot.val().coins, cases: tx.snapshot.val().cases });
});
function safeParse(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

// api/_src/admin/grant-vip.ts
init_firebase();
init_xp_server();
init_xp();
init_plan_benefits();
var TIERS = ["pro", "pro_plus", "premium"];
var grant_vip_default = handle(async (req, res) => {
  assertPost(req);
  const admin3 = await requireAdmin(req);
  const body = typeof req.body === "string" ? safeParse2(req.body) : req.body || {};
  const vip = body.vip === true || body.vip === "true";
  const PLAN_DAYS = { monthly: 30, yearly: 365 };
  const plan = String(body.plan || "").trim().slice(0, 40) || (vip ? "owner-grant" : "");
  const grantDays = PLAN_DAYS[plan] ?? 0;
  const premiumUntil = vip && grantDays > 0 ? Date.now() + grantDays * 864e5 : null;
  const tierRaw = String(body.tier || "").trim();
  const tier = TIERS.includes(tierRaw) ? tierRaw : null;
  const premiumPlan = tier ?? (vip ? plan : null);
  const premiumInterval = tier && (plan === "monthly" || plan === "yearly") ? plan : null;
  const usernameCap = tier ? TIER_USERNAME_CAP[tier] : null;
  let targetUid = String(body.uid || "").trim();
  let targetEmail = "";
  if (!targetUid) {
    const username = String(body.username || "").trim().toLowerCase();
    if (!username) throw new HttpError(400, "MISSING_TARGET", "Provide uid or username");
    const resolved = (await rtdb().ref(`usernames/${username}`).once("value")).val();
    if (typeof resolved !== "string" || !resolved) {
      throw new HttpError(404, "USER_NOT_FOUND", `No user with username "${username}"`);
    }
    targetUid = resolved;
  }
  try {
    targetEmail = String((await rtdb().ref(`users/${targetUid}/email`).once("value")).val() || "");
  } catch {
  }
  if (!vip) {
    try {
      const frSnap = await rtdb().ref(`frames/${targetUid}`).get();
      if (frSnap.val()?.frame === "vip") await rtdb().ref(`frames/${targetUid}`).remove();
    } catch {
    }
  }
  await rtdb().ref(`users/${targetUid}/profile`).update({
    isPremium: vip,
    premiumPlan: vip ? premiumPlan : null,
    vip,
    premiumSince: vip ? Date.now() : null,
    premiumSource: vip && tier ? "owner" : null,
    premiumInterval: vip ? premiumInterval : null,
    usernameCap: vip ? usernameCap : null,
    // null clears a previous duration on revoke or on a permanent grant
    premiumUntil
  });
  if (vip) {
    await grantXpOnce(rtdb(), targetUid, "vip_first", "first", XP_RULES.vipFirst.xp, Date.now(), (e) => logLedger(e)).catch(() => {
    });
  }
  await logLedger({
    type: "admin_grant_vip",
    target: targetUid,
    email: targetEmail,
    vip,
    plan,
    tier,
    grantDays,
    premiumUntil,
    by: admin3.email || admin3.uid
  });
  res.status(200).json({ ok: true, targetUid, vip, plan, tier, grantDays, premiumUntil });
});
function safeParse2(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

// api/_src/admin/withdrawals.ts
init_firebase();

// api/_src/lib/payout-stats-core.ts
function applyPayoutToStats(cur, id, amountCents) {
  if (!Number.isFinite(amountCents) || amountCents <= 0) return void 0;
  const c = cur || { totalPaidUsdCents: 0, successfulCount: 0, updatedAt: null };
  if (c.paidIds && c.paidIds[id] !== void 0) return void 0;
  return {
    totalPaidUsdCents: (c.totalPaidUsdCents || 0) + amountCents,
    successfulCount: (c.successfulCount || 0) + 1,
    updatedAt: Date.now(),
    paidIds: { ...c.paidIds || {}, [id]: amountCents }
  };
}

// api/_src/admin/withdraw-state.ts
function interpretWithdrawalClaim({ committed, hadError, row, action }) {
  if (committed) return { kind: "proceed" };
  if (hadError) return { kind: "retry" };
  if (!row) return { kind: "missing" };
  if (row.status === "pending" || row.status === "processing") return { kind: "retry" };
  if (row.status === action) return { kind: "resume" };
  return { kind: "processed", status: String(row.status) };
}
var refundStampKey = (id) => `wd:${id}`;

// api/_src/admin/withdrawals.ts
var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
var withdrawals_default = handle(async (req, res) => {
  const admin3 = await requireAdmin(req);
  const db3 = rtdb();
  if (req.method === "GET") {
    const snap = await db3.ref("withdrawals").once("value");
    const all = snap.val() || {};
    const list = [];
    for (const [uid, requests] of Object.entries(all)) {
      for (const [id2, request] of Object.entries(requests || {})) {
        list.push({ ...request, uid, id: id2 });
      }
    }
    list.sort((a, b) => (b.at || 0) - (a.at || 0));
    return res.status(200).json({ ok: true, withdrawals: list.slice(0, 100) });
  }
  const body = typeof req.body === "string" ? safeParse3(req.body) : req.body || {};
  const targetUid = String(body.uid || "");
  const id = String(body.id || "");
  const action = String(body.action || "");
  if (!targetUid || !id || !["paid", "rejected"].includes(action)) {
    throw new HttpError(400, "INVALID_REQUEST", "Provide uid, id and action (paid|rejected)");
  }
  const reason = String(body.reason || "").trim().slice(0, 300);
  const payoutRef = String(body.ref || "").trim().slice(0, 120);
  if (action === "rejected" && reason.length < 3) {
    throw new HttpError(400, "REASON_REQUIRED", "A rejection reason is required");
  }
  console.log("[admin.withdrawals] stage=received", JSON.stringify({ action, id: id.slice(0, 40), uid: targetUid.slice(0, 8) }));
  const requestRef = db3.ref(`withdrawals/${targetUid}/${id}`);
  const claimPath = `withdrawals/${targetUid}/${id}`;
  let statusBefore = null;
  let rowFound = false;
  let listenErr = null;
  await new Promise((resolve) => {
    const onValue = (snap) => {
      const v = snap.val();
      rowFound = !!v;
      statusBefore = v?.status ?? null;
      console.log("[admin.withdrawals] stage=pre-read", JSON.stringify({ action, path: claimPath, rowFound, statusBefore, via: "listen" }));
      resolve();
    };
    const onCancel = (e) => {
      listenErr = e;
      console.log("[admin.withdrawals] stage=pre-read-error", JSON.stringify({ action, path: claimPath, ...dbErrDetail(e) }));
      resolve();
    };
    requestRef.on("value", onValue, onCancel);
  });
  if (listenErr) {
    const detail = dbErrDetail(listenErr);
    requestRef.off("value");
    throw new HttpError(503, "CLAIM_RETRY_EXHAUSTED", `The database pre-read failed \u2014 the request is untouched and still pending. Original database error: ${detail.code}: ${detail.message}`);
  }
  let cbRuns = 0;
  const runClaim = () => requestRef.transaction((cur) => {
    cbRuns++;
    console.log("[admin.withdrawals] stage=claim-cb", JSON.stringify({ run: cbRuns, curNull: cur == null, curStatus: cur == null ? null : String(cur?.status ?? null) }));
    if (!cur || !["pending", "processing"].includes(cur.status)) return void 0;
    return {
      ...cur,
      status: action,
      reason: action === "rejected" ? reason : null,
      payoutRef: action === "paid" && payoutRef ? payoutRef : null,
      processedAt: Date.now(),
      processedBy: admin3.email || admin3.uid
    };
  }, false);
  let claim = await runClaim();
  let attempts = 1;
  let current = null;
  while (!claim.committed && attempts < 3) {
    current = (await requestRef.once("value")).val();
    const midVerdict = interpretWithdrawalClaim({ committed: false, hadError: !!claim.error, row: current, action });
    if (claim.error) {
      console.log("[admin.withdrawals] stage=claim-error", JSON.stringify({ attempt: attempts, path: claimPath, ...dbErrDetail(claim.error) }));
    } else {
      console.log("[admin.withdrawals] stage=claim-abort", JSON.stringify({ attempt: attempts, path: claimPath, midStatus: current?.status ?? null, cbRuns }));
    }
    if (midVerdict.kind !== "retry") break;
    await sleep(900 * attempts);
    claim = await runClaim();
    attempts++;
  }
  if (claim.committed) {
    current = claim.snapshot.val();
    console.log("[admin.withdrawals] stage=claimed", JSON.stringify({ action, id: id.slice(0, 40), amount: Number(current.amount || 0), refund: action === "rejected", attempt: attempts, cbRuns, statusBefore }));
  } else if (!current) {
    current = (await requestRef.once("value")).val();
  }
  requestRef.off("value");
  const verdict = interpretWithdrawalClaim({ committed: claim.committed, hadError: !!claim.error, row: current, action });
  if (verdict.kind === "retry") {
    const detail = claim.error ? dbErrDetail(claim.error) : null;
    console.log("[admin.withdrawals] stage=claim-unconfirmed", JSON.stringify({ attempt: attempts, path: claimPath, committed: claim.committed, cbRuns, rowFound, statusBefore, statusAfter: current?.status ?? null, error: detail }));
    throw new HttpError(503, "CLAIM_RETRY_EXHAUSTED", `The status claim did not commit after ${attempts} attempt(s) \u2014 the request is untouched and still pending.${detail ? ` Original database error: ${detail.code}: ${detail.message}.` : ""} Try again in a few seconds.`);
  }
  if (verdict.kind === "missing") {
    throw new HttpError(409, "ALREADY_PROCESSED", "Request not found \u2014 refresh the panel and retry");
  }
  if (verdict.kind === "processed") {
    throw new HttpError(409, "ALREADY_PROCESSED", `Request is already ${verdict.status}`);
  }
  const resumed = verdict.kind === "resume";
  if (resumed && current?.settledAt) {
    console.log("[admin.withdrawals] stage=resume-complete", JSON.stringify({ action, id: id.slice(0, 40) }));
    return res.status(200).json({ ok: true, status: action, resumed: true });
  }
  if (resumed) {
    console.log("[admin.withdrawals] stage=resume", JSON.stringify({ action, id: id.slice(0, 40), amount: Number(current.amount || 0) }));
  }
  if (action === "paid") {
    try {
      const statsRes = await db3.ref("publicStats/payouts").transaction((cur) => applyPayoutToStats(cur, id, Math.round(Number(current.amount || 0) * 100)));
      console.log("[admin.withdrawals] stage=payout-stats", JSON.stringify({ id: id.slice(0, 40), counted: !!statsRes.committed, total: statsRes.snapshot?.val()?.successfulCount }));
    } catch (statsErr) {
      console.log("[admin.withdrawals] stage=payout-stats-error", JSON.stringify({ id: id.slice(0, 40), message: String(statsErr?.message || statsErr).slice(0, 200) }));
    }
  }
  if (action === "rejected") {
    const amount = Number(current.amount || 0);
    const refund = await db3.ref(`economy/${targetUid}`).transaction((eco) => {
      if (eco?.refunds?.[refundStampKey(id)]) return void 0;
      return {
        ...eco || { coins: 0, cases: 0 },
        coins: (eco?.coins || 0) + amount,
        refunds: { ...eco?.refunds || {}, [refundStampKey(id)]: { amount, at: Date.now(), by: admin3.email || admin3.uid } },
        updatedAt: Date.now()
      };
    });
    if (refund.error) {
      console.log("[admin.withdrawals] stage=refund-error", JSON.stringify({ id: id.slice(0, 40), detail: String(refund.error?.code || refund.error?.message || refund.error).slice(0, 120) }));
      throw new HttpError(503, "REFUND_RETRY_EXHAUSTED", "The refund could not be confirmed \u2014 it will complete on the next attempt. Try again in a few seconds.");
    }
    if (!refund.committed) {
      console.log("[admin.withdrawals] stage=refund-idempotent", JSON.stringify({ id: id.slice(0, 40) }));
    }
  }
  await requestRef.child("settledAt").set(Date.now()).catch(() => {
  });
  const rail = current.methodLabel || current.method || "crypto";
  await db3.ref(`notifications/${targetUid}/withdraw_${id}`).set({
    category: "wallet",
    priority: action === "paid" ? "critical" : "important",
    title: action === "paid" ? "Withdrawal approved" : "Withdrawal rejected",
    body: action === "paid" ? `Your withdrawal request has been approved and your payment has been sent. $${current.amount} via ${rail}${current.payoutRef ? ` \u2014 reference: ${current.payoutRef}` : ""}.` : `Your $${current.amount} withdrawal request was rejected: ${current.reason}. The full amount has been returned to your balance.`,
    bodyUz: action === "paid" ? `Sizning pul yechish so\u2018rovingiz tasdiqlandi va to\u2018lov amalga oshirildi. $${current.amount} \xB7 ${rail}${current.payoutRef ? ` \u2014 havola: ${current.payoutRef}` : ""}.` : `Sizning $${current.amount} pul yechish so\u2018rovingiz rad etildi: ${current.reason}. To\u2018liq summa balansingizga qaytarildi.`,
    url: "/wallet",
    at: Date.now(),
    readAt: null
  }).catch(() => {
  });
  await db3.ref(`supportInbox/${targetUid}`).push({
    uid: targetUid,
    name: "InspireTrade Support",
    from: "support",
    requestId: id,
    text: action === "paid" ? `\u2705 Withdrawal request ${id} APPROVED \u2014 $${current.amount} via ${rail}${current.payoutRef ? `, payout reference: ${current.payoutRef}` : ""}.` : `\u274C Withdrawal request ${id} REJECTED \u2014 reason: ${current.reason}. The full $${current.amount} has been refunded to your balance. If you believe this is a mistake, reply here.`,
    at: Date.now()
  }).catch(() => {
  });
  await logLedger({
    type: action === "paid" ? "withdraw_paid" : "withdraw_rejected",
    target: targetUid,
    amount: current.amount,
    by: admin3.email || admin3.uid,
    payoutRef: current.payoutRef || null,
    reason: action === "rejected" ? current.reason : void 0
  });
  console.log("[admin.withdrawals] stage=done", JSON.stringify({ action, id: id.slice(0, 40), attempt: attempts, resumed }));
  res.status(200).json({ ok: true, status: action, resumed });
});
function safeParse3(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}
function dbErrDetail(e) {
  return {
    code: String(e?.code || e?.name || "unknown").slice(0, 60),
    message: String(e?.message || e).slice(0, 240),
    stack: String(e?.stack || "").split("\n").slice(0, 4).join(" | ").slice(0, 400)
  };
}

// api/_src/admin/deposits.ts
init_firebase();
init_store();
init_xp_server();
init_xp();

// api/_src/lib/partner-ledger.ts
init_firebase();

// api/_src/lib/partner-core.ts
import crypto3 from "crypto";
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
var ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function newPartnerCode() {
  let s = "";
  for (let i = 0; i < 7; i++) s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return s;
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
  return crypto3.createHash("sha256").update(raw).digest("hex").slice(0, 32);
}
function applyCommissionTransition(balances, from, to, amountUsd) {
  const b = { ...balances };
  const amt = Math.round(Number(amountUsd) * 100) / 100;
  if (!(amt > 0)) return null;
  const take = (k) => {
    if (b[k] + 1e-9 < amt) return false;
    b[k] = Math.round((b[k] - amt) * 100) / 100;
    return true;
  };
  const give = (k) => {
    b[k] = Math.round((b[k] + amt) * 100) / 100;
  };
  if (from === "pending" && to === "available") {
    if (!take("pending")) return null;
    give("available");
    return b;
  }
  if (from === "pending" && to === "reversed") {
    if (!take("pending")) return null;
    give("reversed");
    return b;
  }
  if (from === "available" && to === "reversed") {
    if (!take("available")) return null;
    give("reversed");
    return b;
  }
  if (from === "available" && to === "paid") {
    if (!take("available")) return null;
    give("paid");
    return b;
  }
  return null;
}

// api/_src/lib/partner-ledger.ts
async function creditPartnerCommission(args, dbOverride) {
  const db3 = dbOverride ?? rtdb();
  const refNode = (await db3.ref(`referrals/${args.customerUid}`).get()).val();
  const referrerUid = refNode?.referredBy ? String(refNode.referredBy) : null;
  const partner = referrerUid ? (await db3.ref(`partners/${referrerUid}`).get()).val() : null;
  const promoPartnerUid = !referrerUid && args.promoPartnerUid && args.promoPartnerUid !== args.customerUid ? String(args.promoPartnerUid) : null;
  const promoPartner = promoPartnerUid ? (await db3.ref(`partners/${promoPartnerUid}`).get()).val() : null;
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
  const rowRef = db3.ref(`partnerCommissions/${rowId}`);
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
  const balTx = await db3.ref(`partners/${commissionPartnerUid}/balances`).transaction((cur) => {
    const b = { pending: 0, available: 0, paid: 0, reversed: 0, ...cur || {} };
    const next = Math.round((b.pending + amountUsd) * 100) / 100;
    if (!(next >= amountUsd - 1e-9)) return cur ?? b;
    return { ...b, pending: next };
  });
  await db3.ref(`partners/${commissionPartnerUid}/counters/purchases`).transaction((cur) => (Number(cur) || 0) + 1);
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
async function reversePartnerCommission(rowId, reason, dbOverride) {
  const db3 = dbOverride ?? rtdb();
  const rowRef = db3.ref(`partnerCommissions/${rowId}`);
  const token = `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
  const tx = await rowRef.transaction((cur) => {
    if (!cur) return cur;
    if (cur.status === "paid" || cur.status === "reversed") return;
    return { ...cur, status: "reversed", reversedAt: Date.now(), reverseReason: String(reason || "").slice(0, 300), reverseToken: token };
  });
  const after = tx?.snapshot?.val?.() || null;
  if (!tx.committed || after?.reverseToken !== token) {
    return { ok: false, error: after?.status === "paid" ? "ALREADY_PAID" : "NOT_REVERSIBLE" };
  }
  const row = after;
  const from = row.createdAt && row.promotedAt ? "available" : "pending";
  const balTx = await db3.ref(`partners/${row.partnerUid}/balances`).transaction((cur) => {
    const b = { pending: 0, available: 0, paid: 0, reversed: 0, ...cur || {} };
    const moved = applyCommissionTransition(b, from, "reversed", Number(row.amountUsd));
    return moved ?? cur ?? b;
  });
  await logLedger({
    type: "partner_commission_reversed",
    partnerUid: row.partnerUid,
    rowId,
    amountUsd: row.amountUsd,
    from,
    reason: String(reason || "").slice(0, 300),
    balanceCommitted: balTx.committed
  });
  return { ok: true };
}
async function releasePartnerCommission(rowId) {
  const db3 = rtdb();
  const rowRef = db3.ref(`partnerCommissions/${rowId}`);
  const token = `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
  const tx = await rowRef.transaction((cur) => {
    if (!cur || cur.status !== "pending") return cur;
    return { ...cur, status: "available", promotedAt: Date.now(), promoteToken: token, releasedByOwner: true };
  });
  const after = tx?.snapshot?.val?.() || null;
  if (!tx.committed || after?.promoteToken !== token) return { ok: false, error: "NOT_PENDING" };
  const balTx = await db3.ref(`partners/${after.partnerUid}/balances`).transaction((cur) => {
    const b = { pending: 0, available: 0, paid: 0, reversed: 0, ...cur || {} };
    const moved = applyCommissionTransition(b, "pending", "available", Number(after.amountUsd));
    return moved ?? cur ?? b;
  });
  await logLedger({ type: "partner_commission_released", partnerUid: after.partnerUid, rowId, amountUsd: after.amountUsd, balanceCommitted: balTx.committed });
  return { ok: true };
}

// api/_src/lib/partner-promo.ts
function roundMoney2(x) {
  return Math.round((Number(x) + Number.EPSILON) * 100) / 100;
}
async function countPromoUse(db3, source, artifactId, partnerUid, paidUsd) {
  const key = `${source}:${artifactId}`;
  const markerRef = db3.ref(`partnerPromoUses/${key}`);
  const claim = await markerRef.transaction((cur) => {
    if (cur) return;
    return { partnerUid, paidUsd: roundMoney2(Number(paidUsd) || 0), at: Date.now() };
  });
  if (!claim.committed) return;
  await db3.ref(`partners/${partnerUid}/counters/promoPurchases`).transaction((c) => (Number(c) || 0) + 1);
  await db3.ref(`partners/${partnerUid}/counters/promoVolumeUsd`).transaction((c) => roundMoney2((Number(c) || 0) + (Number(paidUsd) || 0)));
}

// api/_src/admin/deposit-state.ts
function interpretClaim({ committed, hadError, row, action }) {
  if (committed) return { kind: "proceed" };
  if (hadError) return { kind: "retry" };
  if (!row) return { kind: "missing" };
  if (row.status === "pending") return { kind: "retry" };
  const resumable = action === "approve" && row.status === "approved" && (row.kind !== "prop" || !row.transactionRef);
  return resumable ? { kind: "resume" } : { kind: "processed", status: String(row.status) };
}
var creditStampKey = (id) => `dep:${id}`;

// api/_src/admin/deposits.ts
var sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
var deposits_default = handle(async (req, res) => {
  const admin3 = await requireAdmin(req);
  const db3 = rtdb();
  if (req.method === "GET") {
    const snap = await db3.ref("depositRequests").once("value");
    const all = snap.val() || {};
    const list = [];
    for (const [uid, requests] of Object.entries(all)) {
      for (const [id2, request] of Object.entries(requests || {})) {
        list.push({ ...request, uid, id: id2 });
      }
    }
    list.sort((a, b) => (b.at || 0) - (a.at || 0));
    const rows = list.slice(0, 200);
    await Promise.all(rows.map(async (row) => {
      if (row.username) return;
      try {
        const prof = (await db3.ref(`users/${row.uid}/profile`).get()).val();
        row.username = String(prof?.username || prof?.usernameKey || prof?.displayName || "").slice(0, 60) || null;
      } catch {
        row.username = row.username ?? null;
      }
    }));
    return res.status(200).json({ ok: true, deposits: rows });
  }
  const body = typeof req.body === "string" ? safeParse4(req.body) : req.body || {};
  const targetUid = String(body.uid || "");
  const id = String(body.id || "");
  const action = String(body.action || "");
  const reason = String(body.reason || "").trim().slice(0, 300);
  if (!targetUid || !id || !["approve", "reject"].includes(action)) {
    throw new HttpError(400, "INVALID_REQUEST", "Provide uid, id and action (approve|reject)");
  }
  if (action === "reject" && reason.length < 3) {
    throw new HttpError(400, "REASON_REQUIRED", "A rejection reason is required");
  }
  console.log("[admin.deposits] stage=received", JSON.stringify({ action, id: id.slice(0, 40), uid: targetUid.slice(0, 8) }));
  const requestRef = db3.ref(`depositRequests/${targetUid}/${id}`);
  const claimPath = `depositRequests/${targetUid}/${id}`;
  let statusBefore = null;
  let rowFound = false;
  let listenErr = null;
  await new Promise((resolve) => {
    const onValue = (snap) => {
      const v = snap.val();
      rowFound = !!v;
      statusBefore = v?.status ?? null;
      console.log("[admin.deposits] stage=pre-read", JSON.stringify({ action, path: claimPath, rowFound, statusBefore, via: "listen" }));
      resolve();
    };
    const onCancel = (e) => {
      listenErr = e;
      console.log("[admin.deposits] stage=pre-read-error", JSON.stringify({ action, path: claimPath, ...dbErrDetail2(e) }));
      resolve();
    };
    requestRef.on("value", onValue, onCancel);
  });
  if (listenErr) {
    const detail = dbErrDetail2(listenErr);
    requestRef.off("value");
    throw new HttpError(503, "CLAIM_RETRY_EXHAUSTED", `The database pre-read failed \u2014 the request is untouched and still pending. Original database error: ${detail.code}: ${detail.message}`);
  }
  const rowFoundCaptured = rowFound;
  const statusBeforeCaptured = statusBefore;
  let cbRuns = 0;
  const runClaim = () => requestRef.transaction((cur) => {
    cbRuns++;
    console.log("[admin.deposits] stage=claim-cb", JSON.stringify({ run: cbRuns, curNull: cur == null, curStatus: cur == null ? null : String(cur?.status ?? null) }));
    if (!cur || cur.status !== "pending") return void 0;
    return {
      ...cur,
      status: action === "approve" ? "approved" : "rejected",
      reason: action === "reject" ? reason : null,
      processedAt: Date.now(),
      processedBy: admin3.email || admin3.uid,
      // P138 fix — read the callback's own value (cur): the old expression
      // referenced `current`, which is declared only AFTER the transaction
      // (TDZ ReferenceError), so EVERY approve/reject of a pending request
      // threw a 500 and the owner could neither approve nor reject.
      transactionRef: action === "approve" && cur?.kind !== "prop" ? `deposit:${id}` : null
    };
  }, false);
  let claim = await runClaim();
  let attempts = 1;
  let current = null;
  while (!claim.committed && attempts < 3) {
    current = (await requestRef.once("value")).val();
    const midVerdict = interpretClaim({ committed: false, hadError: false, row: current, action });
    if (claim.error) {
      console.log("[admin.deposits] stage=claim-error", JSON.stringify({ attempt: attempts, path: claimPath, ...dbErrDetail2(claim.error) }));
    } else {
      console.log("[admin.deposits] stage=claim-abort", JSON.stringify({ attempt: attempts, path: claimPath, midStatus: current?.status ?? null, cbRuns }));
    }
    if (midVerdict.kind !== "retry") break;
    await sleep2(900 * attempts);
    claim = await runClaim();
    attempts++;
  }
  if (claim.committed) {
    current = claim.snapshot.val();
    console.log("[admin.deposits] stage=claimed", JSON.stringify({ action, id: id.slice(0, 40), kind: String(current.kind || "deposit"), amount: Number(current.amount || 0), attempt: attempts, cbRuns, statusBefore: statusBeforeCaptured }));
  } else if (!current) {
    current = (await requestRef.once("value")).val();
  }
  requestRef.off("value");
  const verdict = interpretClaim({ committed: claim.committed, hadError: !!claim.error, row: current, action });
  if (verdict.kind === "retry") {
    const detail = claim.error ? dbErrDetail2(claim.error) : null;
    console.log("[admin.deposits] stage=claim-unconfirmed", JSON.stringify({ attempt: attempts, path: claimPath, committed: claim.committed, cbRuns, rowFound: rowFoundCaptured, statusBefore: statusBeforeCaptured, statusAfter: current?.status ?? null, error: detail }));
    throw new HttpError(503, "CLAIM_RETRY_EXHAUSTED", `The status claim did not commit after ${attempts} attempt(s) \u2014 the request is untouched and still pending.${detail ? ` Original database error: ${detail.code}: ${detail.message}.` : ""} Try again in a few seconds.`);
  }
  if (verdict.kind === "missing") {
    throw new HttpError(409, "ALREADY_PROCESSED", "Request not found \u2014 refresh the panel and retry");
  }
  if (verdict.kind === "processed") {
    throw new HttpError(409, "ALREADY_PROCESSED", `Request is already ${verdict.status}`);
  }
  const resumed = verdict.kind === "resume";
  if (resumed) {
    console.log("[admin.deposits] stage=resume", JSON.stringify({ action, id: id.slice(0, 40), kind: String(current.kind || "deposit") }));
  }
  const isProp = current.kind === "prop";
  if (action === "approve" && isProp) {
    const ch = current.prop || {};
    const settle = await requestRef.transaction((cur2) => {
      if (!cur2 || cur2.transactionRef) return void 0;
      return { ...cur2, settlementStartedAt: Date.now() };
    });
    if (!settle.committed) {
      throw new HttpError(409, "ALREADY_PROCESSED", "Settlement already started \u2014 refresh to see the account");
    }
    const account = await createAccount(targetUid, ch.label || "CHALLENGE", ch.size, {
      leverage: ch.leverage ?? null,
      rules: ch.rules ?? null,
      challengeTypeId: ch.challengeTypeId ?? null,
      challengeName: ch.challengeName ?? null,
      burnAfterPayout: !!ch.burnAfterPayout,
      kind: ch.kind ?? null,
      profitSplitPct: ch.profitSplitPct ?? null
    });
    await requestRef.child("transactionRef").set(`prop:${account.id}`);
    if (current.orderId) {
      await db3.ref(`orders/${targetUid}/${current.orderId}/status`).set("paid");
      await db3.ref(`orders/${targetUid}/${current.orderId}/accountId`).set(account.id);
      await db3.ref(`orders/${targetUid}/${current.orderId}/paidAt`).set(Date.now());
    }
    await logLedger({ type: "prop_order", uid: targetUid, priceUsd: current.amount, payWith: "p2p", accountId: account.id, size: ch.size, burnAfterPayout: !!ch.burnAfterPayout });
    const settleXp = propXpForPurchase(ch.size);
    if (settleXp > 0) {
      await grantXpOnce(db3, targetUid, "prop_purchase", id, settleXp, Date.now(), (e) => logLedger(e)).catch(() => {
      });
    }
    await creditPartnerCommission({
      source: "p2p",
      artifactId: id,
      customerUid: targetUid,
      priceUsd: Number(current.amount),
      promoPartnerUid: current.promoPartnerUid ? String(current.promoPartnerUid) : null,
      // P222 HOLAT B
      kind: ch.kind ?? null,
      paymentId: current.orderId || null,
      reference: current.reference || null,
      orderRowId: current.orderId || null
    }).catch((e) => {
      void logLedger({ type: "partner_commission_error", source: "p2p", paymentId: id, detail: String(e?.message || e).slice(0, 200) });
    });
    if (current.promoPartnerUid) {
      await countPromoUse(db3, "p2p", id, String(current.promoPartnerUid), Number(current.amount)).catch(() => {
      });
    }
    await db3.ref(`notifications/${targetUid}/deposit_${id}`).set({
      category: "wallet",
      priority: "important",
      title: "Purchase approved",
      body: `Your ${ch.label || "challenge"} account is ready \u2014 it is now visible in your dashboard.`,
      url: "/dashboard",
      at: Date.now(),
      readAt: null
    }).catch(() => {
    });
    await db3.ref(`supportInbox/${targetUid}`).push({
      uid: targetUid,
      name: "InspireTrade Support",
      from: "support",
      requestId: id,
      text: `\u2705 Purchase request ${current.reference || id} APPROVED \u2014 your ${ch.label || "challenge"} account has been created and is ready to trade.`,
      at: Date.now()
    }).catch(() => {
    });
  } else if (action === "approve") {
    const stampKey = creditStampKey(id);
    const credit = await db3.ref(`economy/${targetUid}`).transaction((eco) => {
      if (eco?.credits?.[stampKey]) return void 0;
      return {
        ...eco || { coins: 0, cases: 0 },
        coins: (eco?.coins || 0) + (current.amount || 0),
        credits: { ...eco?.credits || {}, [stampKey]: { amount: current.amount || 0, at: Date.now(), by: admin3.email || admin3.uid } },
        updatedAt: Date.now()
      };
    });
    if (credit.error) {
      console.log("[admin.deposits] stage=credit-error", JSON.stringify({ id: id.slice(0, 40), detail: String(credit.error?.code || credit.error?.message || credit.error).slice(0, 120) }));
      throw new HttpError(503, "CREDIT_RETRY_EXHAUSTED", "The credit could not be confirmed \u2014 it will complete on the next Approve. Try again in a few seconds.");
    }
    if (!credit.committed) {
      console.log("[admin.deposits] stage=credit-idempotent", JSON.stringify({ id: id.slice(0, 40) }));
    }
    await db3.ref(`notifications/${targetUid}/deposit_${id}`).set({
      category: "wallet",
      priority: "critical",
      title: "Deposit approved",
      body: `$${current.amount} has been credited to your balance.`,
      url: "/wallet",
      at: Date.now(),
      readAt: null
    }).catch(() => {
    });
    await db3.ref(`supportInbox/${targetUid}`).push({
      uid: targetUid,
      name: "InspireTrade Support",
      from: "support",
      requestId: id,
      text: `\u2705 Deposit request ${current.reference || id} APPROVED \u2014 $${current.amount} has been credited to your balance.`,
      at: Date.now()
    }).catch(() => {
    });
  } else {
    await db3.ref(`notifications/${targetUid}/deposit_${id}`).set({
      category: "wallet",
      priority: "important",
      title: isProp ? "Purchase rejected" : "Deposit rejected",
      body: reason,
      url: isProp ? "/dashboard" : "/wallet",
      at: Date.now(),
      readAt: null
    }).catch(() => {
    });
    await db3.ref(`supportInbox/${targetUid}`).push({
      uid: targetUid,
      name: "InspireTrade Support",
      from: "support",
      requestId: id,
      text: `\u274C ${isProp ? "Purchase" : "Deposit"} request ${current.reference || id} REJECTED \u2014 reason: ${reason}. If you believe this is a mistake, reply here.`,
      at: Date.now()
    }).catch(() => {
    });
  }
  await logLedger({
    type: action === "approve" ? "deposit_approved" : "deposit_rejected",
    target: targetUid,
    amount: current.amount,
    by: admin3.email || admin3.uid,
    reference: current.reference || null,
    reason: action === "reject" ? reason : void 0,
    transactionRef: current.transactionRef || null
  });
  console.log("[admin.deposits] stage=done", JSON.stringify({ action, id: id.slice(0, 40), attempt: attempts, credited: action === "approve" && !isProp, ledgerLogged: true, statusBefore }));
  res.status(200).json({ ok: true, status: action });
});
function safeParse4(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}
function dbErrDetail2(e) {
  return {
    code: String(e?.code || e?.name || "unknown").slice(0, 60),
    message: String(e?.message || e).slice(0, 240),
    stack: String(e?.stack || "").split("\n").slice(0, 4).join(" | ").slice(0, 400)
  };
}

// api/_src/admin/deposit-receipt.ts
init_firebase();
init_platform();
var deposit_receipt_default = handle(async (req, res) => {
  const user = await requireUser(req);
  if (!await getAdminRole(user)) throw new HttpError(403, "FORBIDDEN", "Admins only");
  if (req.method !== "POST" && req.method !== "GET") throw new HttpError(405, "METHOD_NOT_ALLOWED", "POST or GET only");
  const raw = typeof req.body === "string" ? (() => {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  })() : req.body || {};
  const url = new URL(req.url || "/", "http://localhost");
  const id = String(raw?.id || url.searchParams.get("id") || "");
  if (!/^[a-f0-9]{8,64}$/.test(id)) throw new HttpError(400, "BAD_ID", "Invalid receipt id");
  const row = (await rtdb().ref(`depositReceipts/${id}`).get()).val();
  if (!row?.dataUrl) throw new HttpError(404, "NOT_FOUND", "Receipt not found");
  return res.status(200).json({ ok: true, id, dataUrl: row.dataUrl, mime: String(row.mime || ""), bytes: Number(row.bytes) || 0 });
});

// api/_src/admin/payouts.ts
init_firebase();
init_firebase();
init_prop_payout_core();
init_mail();
var PAYOUTS_TTL_MS = 45e3;
var payoutsCache = null;
var kindLabel = (k) => k === "instant" ? "Instant" : k === "1step" ? "1-Step" : k === "2step" ? "2-Step" : "Custom";
async function creditPayoutOnce(db3, uid, payoutId, amountUsd) {
  const tx = await db3.ref(`economy/${uid}`).transaction((eco) => {
    const e = { ...eco || { coins: 0, cases: 0 } };
    if (e.payoutCredits?.[payoutId]) return e;
    e.coins = Math.round(((Number(e.coins) || 0) + amountUsd) * 100) / 100;
    e.payoutCredits = { ...e.payoutCredits || {}, [payoutId]: { amountUsd, at: Date.now() } };
    e.updatedAt = Date.now();
    return e;
  });
  const after = tx?.snapshot?.val?.() || null;
  return !!(tx.committed && after?.payoutCredits?.[payoutId]);
}
var payouts_default = handle(async (req, res) => {
  const admin3 = await requireAdmin(req);
  const db3 = rtdb();
  const fdb = firestore();
  if (req.method === "GET") {
    const fresh = new URL(req.url || "/", "http://localhost").searchParams.get("fresh") === "1";
    if (!fresh && payoutsCache && Date.now() - payoutsCache.at < PAYOUTS_TTL_MS) {
      return res.status(200).json(payoutsCache.payload);
    }
    const [pend, appr, paid] = await Promise.all([
      fdb.collectionGroup("payouts").where("status", "==", "pending").limit(100).get(),
      fdb.collectionGroup("payouts").where("status", "==", "approved").limit(100).get(),
      fdb.collectionGroup("payouts").where("status", "==", "paid").limit(60).get()
    ]).catch((e) => {
      throw indexReadyError(e);
    });
    const rows = [];
    const seenUid = /* @__PURE__ */ new Set();
    const profiles = {};
    for (const d of [...pend.docs, ...appr.docs, ...paid.docs]) {
      const v = d.data();
      const row = { payoutId: d.id, ...v };
      rows.push(row);
      if (v.uid && !seenUid.has(v.uid)) seenUid.add(v.uid);
    }
    await Promise.all([...seenUid].map(async (uid2) => {
      try {
        const u = await fdb.collection("users").doc(uid2).get();
        profiles[uid2] = { email: u.get("email") || null, name: u.get("displayName") || null, nickname: null };
      } catch {
        profiles[uid2] = { email: null, name: null, nickname: null };
      }
    }));
    await Promise.all([...seenUid].map(async (uid2) => {
      try {
        const p = await db3.ref(`users/${uid2}/profile/username`).get();
        const nick = typeof p.val() === "string" ? p.val() : "";
        if (nick) profiles[uid2].nickname = nick;
      } catch {
      }
    }));
    await Promise.all(rows.map(async (row) => {
      if (row.status !== "paid" && row.status !== "approved") return;
      try {
        const cert = await fdb.collection("payoutCertificates").doc(row.uid).collection("certs").doc(row.payoutId).get();
        if (cert.exists) row.certificate = cert.data();
      } catch {
      }
    }));
    rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const payload = { ok: true, asOf: Date.now(), payouts: rows.slice(0, 160).map((r) => ({ ...r, trader: profiles[r.uid] || null })) };
    payoutsCache = { at: Date.now(), payload };
    return res.status(200).json(payload);
  }
  const body = typeof req.body === "string" ? safeParse5(req.body) : req.body || {};
  const uid = String(body.uid || "");
  const aid = String(body.aid || "");
  const payoutId = String(body.payoutId || "");
  const action = String(body.action || "");
  const note = body.note ? String(body.note).slice(0, 300) : null;
  if (!uid || !aid || !payoutId || !["approve", "reject"].includes(action)) {
    throw new HttpError(400, "INVALID_REQUEST", "Provide uid, aid, payoutId and action (approve|reject)");
  }
  const payoutRef = fdb.collection("users").doc(uid).collection("accounts").doc(aid).collection("payouts").doc(payoutId);
  const accRef = fdb.collection("users").doc(uid).collection("accounts").doc(aid);
  let claim;
  try {
    claim = await fdb.runTransaction(async (tx) => {
      const snap = await tx.get(payoutRef);
      if (!snap.exists) throw new HttpError(404, "NO_PAYOUT", "Payout not found");
      const payout2 = { id: payoutId, ...snap.data() };
      const to = action === "approve" ? "paid" : "rejected";
      if (payout2.status === to) throw new HttpError(409, "ALREADY_PROCESSED", `Already ${to}`);
      if (!canTransition(payout2.status, to)) {
        throw new HttpError(409, "BAD_TRANSITION", `Cannot go ${payout2.status} \u2192 ${to}`);
      }
      if (action === "approve") {
        const accSnap = await tx.get(accRef);
        if (!accSnap.exists) throw new HttpError(404, "NO_ACCOUNT", "Account not found");
        const acc = accSnap.data();
        const res3 = transitionPayout(payout2, "paid", {
          by: admin3.email || admin3.uid,
          now: Date.now(),
          // the payout is credited internally — the reference IS the credit
          reference: `site-balance:${payoutId}`,
          note: note ?? "Credited to the trader's InspireTrade balance",
          account: acc
        });
        if (!res3.ok) throw new HttpError(409, res3.error || "BAD_TRANSITION", "Payout cannot be paid");
        tx.set(payoutRef, res3.payout);
        const patch = { payoutReservation: null, ...res3.accountPatch || {} };
        if (acc.burnAfterPayout) {
          patch.status = "payout_burned";
          patch.finishedAt = Date.now();
        }
        tx.update(accRef, patch);
        return { payout: payout2, account: acc, next: res3.payout };
      }
      const res2 = transitionPayout(payout2, "rejected", { by: admin3.email || admin3.uid, now: Date.now(), note });
      if (!res2.ok) throw new HttpError(409, res2.error || "BAD_TRANSITION", "Payout cannot be rejected");
      tx.set(payoutRef, res2.payout);
      if (res2.accountPatch) tx.update(accRef, res2.accountPatch);
      return { payout: payout2, account: null, next: res2.payout };
    });
  } catch (e) {
    const isAlready = e instanceof HttpError ? e.code === "ALREADY_PROCESSED" : String(e?.message || e).includes("ALREADY_PROCESSED");
    if (!(action === "approve" && isAlready)) throw e;
    const snap = await payoutRef.get().catch(() => null);
    const row = snap?.exists ? snap.data() : null;
    if (!row || row.status !== "paid") throw e;
    const stamped = (await db3.ref(`economy/${uid}/payoutCredits/${payoutId}`).get().catch(() => null))?.val();
    if (stamped) throw e;
    const amount = Math.round((Number(row.amountUsd) || 0) * 100) / 100;
    if (!await creditPayoutOnce(db3, uid, payoutId, amount)) {
      throw new HttpError(503, "CREDIT_RETRY", "Credit unfinished \u2014 retry in a moment");
    }
    return res.status(200).json({ ok: true, status: "paid", resumed: true });
  }
  const { payout, account, next } = claim;
  const amountUsd = Number(next.amountUsd) || 0;
  if (action === "approve") {
    await creditPayoutOnce(db3, uid, payoutId, amountUsd);
  }
  const kind = next.kind;
  const kindL = kindLabel(kind);
  try {
    const u = await fdb.collection("users").doc(uid).get();
    const email = u.get("email") || null;
    let name = u.get("displayName") || "Trader";
    try {
      const p = await db3.ref(`users/${uid}/profile/username`).get();
      const nick = typeof p.val() === "string" ? p.val() : "";
      if (nick) name = nick;
    } catch {
    }
    if (email) {
      await sendPayoutEmail(
        action === "approve" ? "payout_approved" : "payout_rejected",
        {
          uid,
          pid: payoutId,
          kindLabel: kindL,
          accountSizeUsd: Number(payout.snapshot?.startingBalance) || 0,
          amountUsd,
          reference: next.reference || null,
          status: action === "approve" ? "Paid" : "Rejected",
          createdAt: Number(payout.createdAt) || Date.now()
        },
        name,
        email
      );
    }
    if (action === "approve") {
      fdb.collection("payoutCertificates").doc(uid).collection("certs").doc(payoutId).set(payoutCertRecord(next, name, kindL, Number(payout.snapshot?.startingBalance) || 0)).catch(() => {
      });
    }
  } catch {
  }
  const notifId = `payout_${payoutId}_${action}`;
  try {
    await db3.ref(`notifications/${uid}/${notifId}`).update({
      category: "wallet",
      priority: "important",
      // P155
      title: action === "approve" ? `Payout approved \u2014 $${amountUsd.toFixed(2)} credited` : `Payout request rejected \u2014 $${amountUsd.toFixed(2)}`,
      body: action === "approve" ? `Your ${kindL} payout of $${amountUsd.toFixed(2)} was approved and credited to your InspireTrade balance.` : `Your ${kindL} payout request of $${amountUsd.toFixed(2)} was rejected.${note ? ` Note: ${note}` : ""}`,
      url: action === "approve" ? "/wallet" : "/prop-firm",
      at: Date.now(),
      readAt: null
    });
  } catch {
  }
  await logLedger({
    type: action === "approve" ? "payout_paid_credited" : "payout_rejected",
    target: uid,
    account: aid,
    payoutId,
    amount: amountUsd,
    by: admin3.email || admin3.uid
  });
  payoutsCache = null;
  res.status(200).json({ ok: true, status: next.status, amountUsd });
});
function safeParse5(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

// api/_src/admin/diag.ts
init_firebase();
init_owner();
var diag_default = handle(async (req, res) => {
  const user = await requireUser(req);
  const db3 = rtdb();
  let role = null;
  let adminsFlag = false;
  let rtdbOk = true;
  try {
    role = (await db3.ref(`adminRoles/${user.uid}`).once("value")).val() ?? null;
  } catch {
    rtdbOk = false;
  }
  try {
    adminsFlag = (await db3.ref(`admins/${user.uid}`).once("value")).val() === true;
  } catch {
    rtdbOk = false;
  }
  const email = String(user.email || "").toLowerCase();
  const envList = String(process.env.ADMIN_EMAILS || "").toLowerCase().split(",").map((s) => s.trim()).filter(Boolean);
  const adminEmailsConfigured = envList.length > 0;
  const emailListedInEnv = !!email && envList.includes(email);
  const isFirstEnvEmail = emailListedInEnv && envList[0] === email;
  const resolvedRole = resolveRoleFrom(user.uid, email, { rtdbRole: role, adminsFlag, adminEmails: process.env.ADMIN_EMAILS || "" });
  const unexpected = [];
  const types = {};
  try {
    const snap = await db3.ref("ledger").limitToLast(200).once("value");
    const all = snap.val() || {};
    for (const row of Object.values(all)) {
      const t = String(row?.type || "unknown");
      types[t] = (types[t] || 0) + 1;
      if (t === "api_unexpected_error" || t === "quota_blocked") {
        unexpected.push({
          path: row?.path ?? null,
          message: row?.message ?? null,
          stack: row?.stack ?? null,
          at: Number(row?.at) || null
        });
      }
    }
    unexpected.sort((a, b) => (b.at || 0) - (a.at || 0));
  } catch {
    rtdbOk = false;
  }
  return res.status(200).json({
    ok: true,
    you: {
      uid: user.uid,
      email: user.email || null,
      role: typeof role === "string" ? role : null,
      resolvedRole,
      adminsFlag,
      adminEmailsConfigured,
      emailListedInEnv,
      isFirstEnvEmail,
      rtdbOk
    },
    unexpected: unexpected.slice(0, 20),
    ledgerTypes: types
  });
});

// api/_src/admin/chat-delete.ts
init_firebase();
var chat_delete_default = handle(async (req, res) => {
  assertPost(req);
  await requireAdmin(req);
  const body = typeof req.body === "string" ? safeParse6(req.body) : req.body || {};
  const messageId = String(body.messageId || "").trim();
  if (!messageId || !/^[A-Za-z0-9_-]{1,64}$/.test(messageId)) {
    throw new HttpError(400, "INVALID_ID", "Provide a valid messageId");
  }
  await rtdb().ref(`chat/global/${messageId}`).remove();
  res.status(200).json({ ok: true });
});
function safeParse6(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

// api/_src/admin/chat-send.ts
init_firebase();
var chat_send_default = handle(async (req, res) => {
  assertPost(req);
  const admin3 = await requireAdmin(req);
  const body = typeof req.body === "string" ? safeParse7(req.body) : req.body || {};
  const text = String(body.text || "").trim().slice(0, 300);
  if (!text) throw new HttpError(400, "EMPTY_TEXT", "Provide a message text");
  const snap = await rtdb().ref(`users/${admin3.uid}/profile`).transaction((profile) => ({
    ...profile || {},
    uid: admin3.uid,
    ceo: true
  }));
  const username = typeof snap.value?.username === "string" ? snap.value.username : void 0;
  const rtRaw = body?.replyTo;
  const replyTo = rtRaw && typeof rtRaw === "object" ? {
    id: String(rtRaw.id ?? "").slice(0, 40),
    author: String(rtRaw.author ?? "CEO").slice(0, 60) || "CEO",
    text: String(rtRaw.text ?? "").slice(0, 120)
  } : null;
  const message = {
    uid: admin3.uid,
    name: "CEO",
    ...username ? { username } : {},
    ceo: true,
    text,
    at: Date.now(),
    ...replyTo && replyTo.id ? { replyTo } : {}
  };
  await rtdb().ref("chat/global").push(message);
  res.status(200).json({ ok: true, message });
});
function safeParse7(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

// api/_src/admin/support.ts
init_firebase();
var support_default = handle(async (req, res) => {
  assertPost(req);
  await requireAdmin(req);
  const body = typeof req.body === "string" ? safeParse8(req.body) : req.body || {};
  const op = String(body.op || "threads");
  if (op === "threads") {
    const snap = await rtdb().ref("supportInbox").get();
    const val = snap.val() || {};
    const threads = [];
    for (const [uid, msgs] of Object.entries(val)) {
      const list = Object.values(msgs || {}).filter((m) => m && typeof m.text === "string");
      if (!list.length) continue;
      list.sort((a, b) => (a.at || 0) - (b.at || 0));
      const last = list[list.length - 1];
      threads.push({
        uid,
        name: last.from === "user" ? last.name || null : null,
        lastText: String(last.text || "").slice(0, 160),
        lastAt: last.at || 0,
        fromLast: last.from || null,
        total: list.length,
        awaitingReply: last.from === "user"
      });
    }
    threads.sort((a, b) => b.lastAt - a.lastAt);
    return res.status(200).json({ ok: true, threads });
  }
  if (op === "thread") {
    const uid = String(body.uid || "").trim();
    if (!uid) throw new HttpError(400, "BAD_INPUT", "uid is required");
    const snap = await rtdb().ref(`supportInbox/${uid}`).get();
    const val = snap.val() || {};
    const msgs = Object.entries(val).map(([id, m]) => ({ id, ...m })).filter((m) => m.text).sort((a, b) => (a.at || 0) - (b.at || 0)).slice(-200);
    return res.status(200).json({ ok: true, uid, messages: msgs });
  }
  if (op === "reply") {
    const uid = String(body.uid || "").trim();
    const text = String(body.text || "").trim().slice(0, 1e3);
    if (!uid || !text) throw new HttpError(400, "BAD_INPUT", "uid and text are required");
    const exists = await rtdb().ref(`supportInbox/${uid}`).limitToFirst(1).get();
    if (!exists.exists()) throw new HttpError(404, "NO_THREAD", "No support thread for this uid");
    await rtdb().ref(`supportInbox/${uid}`).push({
      uid,
      name: "InspireTrade Support",
      text,
      at: Date.now(),
      from: "support"
    });
    return res.status(200).json({ ok: true });
  }
  throw new HttpError(400, "BAD_OP", "op must be threads|thread|reply");
});
function safeParse8(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

// api/_src/admin/set-username.ts
init_firebase();
var USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;
var set_username_default = handle(async (req, res) => {
  assertPost(req);
  const admin3 = await requireAdmin(req);
  const body = typeof req.body === "string" ? safeParse9(req.body) : req.body || {};
  const username = String(body.username || "").trim();
  if (!USERNAME_RE.test(username)) {
    throw new HttpError(400, "INVALID_USERNAME", "3-20 chars: letters, digits, underscore");
  }
  const key = username.toLowerCase();
  const db3 = rtdb();
  const profileSnap = await db3.ref(`users/${admin3.uid}/profile`).once("value");
  const profile = profileSnap.val() || {};
  const oldKey = typeof profile.username === "string" ? profile.username.toLowerCase() : "";
  const changedKey = oldKey !== key;
  if (changedKey) {
    await db3.ref(`usernames/${key}`).set(admin3.uid);
  }
  await db3.ref(`users/${admin3.uid}/profile`).transaction((p) => ({
    ...p || {},
    uid: admin3.uid,
    username,
    ceo: true,
    usernames: { ...p && p.usernames || {}, [key]: { username, at: Date.now() } }
  }));
  if (changedKey && oldKey) {
    const oldSnap = await db3.ref(`publicProfiles/${oldKey}`).once("value");
    if (oldSnap.exists()) {
      await db3.ref(`publicProfiles/${key}`).set({ ...oldSnap.val(), username: key, usernameKey: key, ceo: true, updatedAt: Date.now() });
    }
  }
  const live = (await db3.ref(`publicProfiles/${key}`).once("value")).val();
  if (live && live.uid) {
    await db3.ref(`publicProfiles/${key}/ceo`).set(true);
  }
  await db3.ref(`privatePublicProfileSettings/${admin3.uid}`).transaction((s) => {
    if (!s) return s;
    return { ...s, publishedUsername: key, updatedAt: Date.now() };
  });
  await logLedger({ type: "owner_set_username", target: admin3.uid, username, by: admin3.email || admin3.uid });
  res.status(200).json({ ok: true, username, key });
});
function safeParse9(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

// api/_src/admin/media.ts
init_firebase();
init_vip();
import { createHash } from "crypto";
var MAX_BYTES = 6 * 1024 * 1024;
var MIME_ALLOWED = /* @__PURE__ */ new Set(["video/mp4", "image/png", "image/jpeg", "image/webp", "image/gif"]);
var DATAURL_RE = /^data:([a-z0-9/+.-]+);base64,([A-Za-z0-9+/=\s]+)$/i;
var MEDIA_CACHE_BYTES = 24 * 1024 * 1024;
var MEDIA_CACHE_TTL = 5 * 6e4;
var mediaCache = /* @__PURE__ */ new Map();
var mediaPending = /* @__PURE__ */ new Map();
var mediaCacheBytes = 0;
function pruneMediaCache() {
  for (const [key, item] of mediaCache) {
    if (item.expires <= Date.now()) {
      mediaCacheBytes -= item.buf.length;
      mediaCache.delete(key);
    }
  }
}
async function readPublicMedia(id) {
  pruneMediaCache();
  const hit = mediaCache.get(id);
  if (hit) {
    mediaCache.delete(id);
    mediaCache.set(id, hit);
    return hit;
  }
  const pending = mediaPending.get(id);
  if (pending) return pending;
  const read = (async () => {
    const dataUrl = (await rtdb().ref(`publicMedia/${id}`).once("value")).val();
    if (typeof dataUrl !== "string") return null;
    const m = DATAURL_RE.exec(dataUrl);
    if (!m) throw new HttpError(500, "CORRUPT", "Invalid stored media");
    const buf = Buffer.from(m[2].replace(/\s+/g, ""), "base64");
    const item = { mime: m[1], buf, etag: `"${createHash("sha256").update(buf).digest("hex")}"`, expires: Date.now() + MEDIA_CACHE_TTL };
    if (buf.length <= MEDIA_CACHE_BYTES) {
      pruneMediaCache();
      while (mediaCacheBytes + buf.length > MEDIA_CACHE_BYTES && mediaCache.size) {
        const oldest = mediaCache.keys().next().value;
        mediaCacheBytes -= mediaCache.get(oldest).buf.length;
        mediaCache.delete(oldest);
      }
      mediaCache.set(id, item);
      mediaCacheBytes += buf.length;
    }
    return item;
  })();
  mediaPending.set(id, read);
  try {
    return await read;
  } finally {
    mediaPending.delete(id);
  }
}
function safeParse10(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}
async function mediaUpload(req, res) {
  assertPost(req);
  let uploader = "admin";
  try {
    const admin3 = await requireAdmin(req);
    uploader = String(admin3?.uid || "admin");
  } catch {
    const user = await requireUser(req);
    const [profile, adminFlag] = await Promise.all([
      rtdb().ref(`users/${user.uid}/profile`).get(),
      rtdb().ref(`admins/${user.uid}`).get()
    ]);
    const p = profile.val() || {};
    const isVip = isVipActive(p) || adminFlag.val() === true;
    if (!isVip) throw new HttpError(403, "VIP_ONLY", "Profile media upload is a VIP feature");
    uploader = user.uid;
  }
  const body = typeof req.body === "string" ? safeParse10(req.body) : req.body || {};
  const data = String(body?.data || "");
  const m = DATAURL_RE.exec(data);
  if (!m) return res.status(400).json({ ok: false, error: "BAD_DATA_URL" });
  const mime = m[1].toLowerCase();
  if (!MIME_ALLOWED.has(mime)) return res.status(400).json({ ok: false, error: "UNSUPPORTED_TYPE", mime });
  const buf = Buffer.from(m[2].replace(/\s+/g, ""), "base64");
  if (!buf.length) return res.status(400).json({ ok: false, error: "EMPTY" });
  if (buf.length > MAX_BYTES) return res.status(413).json({ ok: false, error: "TOO_LARGE", max: MAX_BYTES });
  const hash = createHash("sha256").update(buf).digest("hex").slice(0, 32);
  await rtdb().ref(`publicMedia/${hash}`).set(`data:${mime};base64,${buf.toString("base64")}`);
  await rtdb().ref(`publicMediaIndex/${hash}`).set({
    mime,
    bytes: buf.length,
    by: uploader,
    at: Date.now()
  });
  res.status(200).json({ ok: true, id: hash, mime, bytes: buf.length });
}
async function mediaGet(req, res) {
  const id = String(new URL(req.url || "/", "http://localhost").searchParams.get("id") || "");
  if (!/^[a-f0-9]{8,64}$/.test(id)) return res.status(400).json({ ok: false, error: "BAD_ID" });
  let media;
  try {
    media = await readPublicMedia(id);
  } catch (error) {
    if (error?.code === "CORRUPT") return res.status(500).json({ ok: false, error: "CORRUPT" });
    throw error;
  }
  if (!media) return res.status(404).json({ ok: false, error: "NOT_FOUND" });
  res.setHeader("Content-Type", media.mime);
  res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  res.setHeader("ETag", media.etag);
  const validator = String(req.headers?.["if-none-match"] || "");
  if (validator.split(",").some((value) => {
    const tag = value.trim().replace(/^W\//, "");
    return tag === media.etag || tag === "*";
  })) {
    res.status(304).end();
    return;
  }
  res.setHeader("Content-Length", String(media.buf.length));
  res.status(200).send(media.buf);
}

// api/_src/admin/publish-profile.ts
init_firebase();
init_firebase();
var USERNAME_RE2 = /^[a-zA-Z0-9_]{3,20}$/;
function safeParse11(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}
var publish_profile_default = handle(async (req, res) => {
  assertPost(req);
  const user = await requireUser(req);
  const body = typeof req.body === "string" ? safeParse11(req.body) : req.body || {};
  const key = String(body?.key || "").toLowerCase();
  const snapshot = body?.snapshot || {};
  const settings = body?.settings || {};
  if (!USERNAME_RE2.test(key)) return res.status(400).json({ ok: false, error: "BAD_KEY" });
  if (snapshot.uid !== user.uid) return res.status(403).json({ ok: false, error: "NOT_YOUR_SNAPSHOT" });
  if (snapshot.usernameKey !== key || String(snapshot.username).toLowerCase() !== key) {
    return res.status(400).json({ ok: false, error: "KEY_MISMATCH" });
  }
  const profile = (await rtdb().ref(`users/${user.uid}/profile`).once("value")).val() || {};
  const primary = String(profile.username || "").toLowerCase();
  const held = profile.usernames && typeof profile.usernames === "object" ? Object.keys(profile.usernames) : [];
  if (primary !== key && !held.includes(key)) {
    return res.status(403).json({ ok: false, error: "HANDLE_NOT_OWNED" });
  }
  const now = Date.now();
  const updates = {
    [`privatePublicProfileSettings/${user.uid}`]: {
      ...typeof settings === "object" ? settings : {},
      publishedUsername: snapshot.enabled === false ? null : key,
      updatedAt: now
    }
  };
  if (snapshot.enabled === false) {
    updates[`publicProfiles/${key}`] = null;
  } else {
    updates[`publicProfiles/${key}`] = { ...snapshot, updatedAt: now };
  }
  await rtdb().ref().update(updates);
  await logLedger({ type: "publish_profile", target: user.uid, username: key, by: user.email || user.uid });
  res.status(200).json({ ok: true, key, enabled: snapshot.enabled !== false });
});

// api/_src/admin/profile-repair.ts
init_firebase();
var KEY_RE = /^[a-z0-9_]{3,20}$/;
var profile_repair_default = handle(async (req, res) => {
  assertPost(req);
  const user = await requireUser(req);
  const body = typeof req.body === "string" ? safeParse12(req.body) : req.body || {};
  const uid = user.uid;
  const db3 = rtdb();
  const requested = String(body?.key || "").toLowerCase();
  if (requested && !KEY_RE.test(requested)) {
    throw new HttpError(400, "INVALID_KEY", "handle must be 3-20 chars: a-z 0-9 _");
  }
  const [registrySnap, heldSnap, settingsSnap] = await Promise.all([
    db3.ref("usernames").once("value"),
    db3.ref(`users/${uid}/profile/usernames`).once("value"),
    db3.ref(`privatePublicProfileSettings/${uid}`).once("value")
  ]);
  const registry = registrySnap.val() || {};
  const held = Object.keys(heldSnap.val() || {});
  const published = String(settingsSnap.val()?.publishedUsername || "").toLowerCase();
  const ownedKeys = new Set(
    [
      ...Object.entries(registry).filter(([, owner]) => owner === uid).map(([k]) => k),
      ...held,
      ...published ? [published] : []
    ].map((k) => String(k).toLowerCase())
  );
  if (requested && !ownedKeys.has(requested)) {
    let key = requested;
    for (let hops = 0; hops < 3; hops++) {
      const s = (await db3.ref(`publicProfiles/${key}`).once("value")).val() || {};
      if (s.uid === uid) {
        ownedKeys.add(requested);
        break;
      }
      if (!s.uid && typeof s.redirect === "string" && KEY_RE.test(String(s.redirect).toLowerCase())) {
        key = String(s.redirect).toLowerCase();
        continue;
      }
      break;
    }
  }
  const targets = requested ? [requested] : [...ownedKeys];
  const purged = [];
  for (const key of targets) {
    if (!KEY_RE.test(key) || !ownedKeys.has(key)) continue;
    const snap = await db3.ref(`publicProfiles/${key}`).once("value");
    if (!snap.exists()) continue;
    const val = snap.val() || {};
    if (val.uid && val.uid !== uid) continue;
    const isStub = typeof val.redirect === "string" && !val.uid;
    const brokenOwnSnapshot = !!val.uid && !(val.username && val.usernameKey && val.displayName);
    const orphanOwned = !val.uid && !val.redirect;
    if (isStub || brokenOwnSnapshot || orphanOwned) {
      await db3.ref(`publicProfiles/${key}`).remove();
      purged.push(key);
    }
  }
  await logLedger({ type: "profile_stub_repair", target: uid, purged, by: user.email || uid });
  res.status(200).json({ ok: true, uid, purged });
});
function safeParse12(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

// api/_src/admin/username-market.ts
init_firebase();

// shared/fragments.ts
var FRAGMENTS = [
  { id: "discipline", name: "5k$ 1", icon: "ShieldCheck", rarity: "common", dropPercent: 35 },
  { id: "patience", name: "5k$ 2", icon: "Hourglass", rarity: "common", dropPercent: 35 },
  { id: "risk-management", name: "5k$ 3", icon: "Scale", rarity: "rare", dropPercent: 8 },
  { id: "backtesting", name: "5k$ 4", icon: "FlaskConical", rarity: "rare", dropPercent: 8 },
  { id: "trading-plan", name: "5k$ 5", icon: "ClipboardList", rarity: "epic", dropPercent: 5 },
  { id: "psychology", name: "5k$ 6", icon: "Brain", rarity: "epic", dropPercent: 5 },
  { id: "consistency", name: "5k$ 7", icon: "Repeat", rarity: "covert", dropPercent: 2.9995 },
  { id: "execution", name: "5k$ 8", icon: "Crosshair", rarity: "covert", dropPercent: 2.9995 },
  { id: "master-trader", name: "5k$ 9", icon: "Crown", rarity: "mythic", dropPercent: 1e-3 }
];
var GOLD_FRAGMENTS = [
  { id: "gold-1", name: "10k$ 1", icon: "Gem", rarity: "common", dropPercent: 35 },
  { id: "gold-2", name: "10k$ 2", icon: "Zap", rarity: "common", dropPercent: 35 },
  { id: "gold-3", name: "10k$ 3", icon: "Star", rarity: "rare", dropPercent: 8 },
  { id: "gold-4", name: "10k$ 4", icon: "Target", rarity: "rare", dropPercent: 8 },
  { id: "gold-5", name: "10k$ 5", icon: "Medal", rarity: "epic", dropPercent: 5 },
  { id: "gold-6", name: "10k$ 6", icon: "Trophy", rarity: "epic", dropPercent: 5 },
  { id: "gold-7", name: "10k$ 7", icon: "Rocket", rarity: "covert", dropPercent: 2.9995 },
  { id: "gold-8", name: "10k$ 8", icon: "Diamond", rarity: "covert", dropPercent: 2.9995 },
  { id: "gold-9", name: "10k$ 9", icon: "Crown", rarity: "mythic", dropPercent: 1e-3 }
];
var BLACK_DROP_PERCENT = 1e-8;
var TRADING_FRAGMENTS = [
  { id: "trade-1", name: "25k$ 1", icon: "Briefcase", rarity: "common", dropPercent: 35 },
  { id: "trade-2", name: "25k$ 2", icon: "Gauge", rarity: "common", dropPercent: 35 },
  { id: "trade-3", name: "25k$ 3", icon: "LineChart", rarity: "rare", dropPercent: 8 },
  { id: "trade-4", name: "25k$ 4", icon: "PieChart", rarity: "rare", dropPercent: 8 },
  { id: "trade-5", name: "25k$ 5", icon: "Activity", rarity: "epic", dropPercent: 5 },
  { id: "trade-6", name: "25k$ 6", icon: "BarChart3", rarity: "epic", dropPercent: 5 },
  { id: "trade-7", name: "25k$ 7", icon: "Waves", rarity: "covert", dropPercent: 2.9995 },
  { id: "trade-8", name: "25k$ 8", icon: "Landmark", rarity: "covert", dropPercent: 2.9995 },
  { id: "trade-9", name: "25k$ 9", icon: "Crown", rarity: "mythic", dropPercent: 1e-3 }
];
var CASES = {
  inspire: {
    id: "inspire",
    name: "Inspire Case",
    accountSize: 5e3,
    fragments: FRAGMENTS,
    blackDrop: { label: "5k$ Prop Account", accountSize: 5e3, dropPercent: BLACK_DROP_PERCENT }
  },
  gold: {
    id: "gold",
    name: "Gold Case",
    accountSize: 1e4,
    fragments: GOLD_FRAGMENTS,
    blackDrop: { label: "10k$ Prop Account", accountSize: 1e4, dropPercent: BLACK_DROP_PERCENT }
  },
  trading: {
    id: "trading",
    name: "Trading Case",
    accountSize: 25e3,
    fragments: TRADING_FRAGMENTS,
    blackDrop: { label: "25k$ Prop Account", accountSize: 25e3, dropPercent: BLACK_DROP_PERCENT }
  }
};
var ALL_FRAGMENTS = [...FRAGMENTS, ...GOLD_FRAGMENTS, ...TRADING_FRAGMENTS];
var FRAGMENT_IDS = FRAGMENTS.map((f) => f.id);
var TOTAL_DROP_WEIGHT = FRAGMENTS.reduce((s, f) => s + f.dropPercent, 0);
var TOTAL_DROP_WEIGHT_GOLD = GOLD_FRAGMENTS.reduce((s, f) => s + f.dropPercent, 0);
var TOTAL_DROP_WEIGHT_TRADING = TRADING_FRAGMENTS.reduce((s, f) => s + f.dropPercent, 0);
var MIN_LISTING_PRICE = 0.01;
var MAX_LISTING_PRICE = 1e6;

// api/_src/admin/username-market.ts
var USERNAME_RE3 = /^[a-zA-Z0-9_]{3,20}$/;
var username_market_default = handle(async (req, res) => {
  assertPost(req);
  const admin3 = await requireAdmin(req);
  const body = typeof req.body === "string" ? safeParse13(req.body) : req.body || {};
  const action = new URL(req.url || "/", "http://localhost").searchParams.get("action") || "";
  const db3 = rtdb();
  if (action === "usernameUnlist") {
    const listingId = String(body.listingId || "");
    const snap = await db3.ref(`market/${listingId}`).get();
    const listing2 = snap.val();
    if (!listing2 || listing2.kind !== "username") throw new HttpError(404, "NO_LISTING", "Listing not found");
    await db3.ref(`market/${listingId}`).set(null);
    await logLedger({ type: "username_unlist", listingId, usernameKey: listing2.usernameKey, by: admin3.email || admin3.uid });
    res.status(200).json({ ok: true });
    return;
  }
  const username = String(body.username || "").trim();
  if (!USERNAME_RE3.test(username)) {
    throw new HttpError(400, "INVALID_USERNAME", "3-20 chars: letters, digits, underscore");
  }
  const key = username.toLowerCase();
  const rawPrice = Number(body.price);
  const priceCents = Math.round(rawPrice * 100);
  const price = priceCents / 100;
  if (!Number.isFinite(rawPrice) || Math.abs(rawPrice - price) > 1e-9 || price < MIN_LISTING_PRICE || price > MAX_LISTING_PRICE) {
    throw new HttpError(400, "BAD_PRICE", `Price must be between $${MIN_LISTING_PRICE} and $${MAX_LISTING_PRICE} (USD, up to 2 decimals)`);
  }
  const ownerUid = (await db3.ref(`usernames/${key}`).get()).val() || null;
  if (ownerUid && ownerUid !== admin3.uid) {
    throw new HttpError(409, "USERNAME_TAKEN", "That username belongs to another user");
  }
  if (ownerUid === admin3.uid) {
    const profile = (await db3.ref(`users/${admin3.uid}/profile`).get()).val() || {};
    if (String(profile.username || "").toLowerCase() === key) {
      throw new HttpError(409, "PRIMARY_HANDLE", "Switch to another username first \u2014 the primary handle can't be sold from under the profile");
    }
  }
  const all = (await db3.ref("market").get()).val() || {};
  for (const [id, l] of Object.entries(all)) {
    if (l && l.kind === "username" && l.usernameKey === key) await db3.ref(`market/${id}`).set(null);
  }
  const listingRef = db3.ref("market").push();
  const listing = {
    id: listingRef.key,
    kind: "username",
    username,
    usernameKey: key,
    sellerUid: admin3.uid,
    sellerName: "InspireTrade",
    itemName: `@${username}`,
    fragmentId: "",
    price,
    status: "active",
    listedAt: Date.now()
  };
  await listingRef.set(listing);
  await logLedger({ type: "username_list", listingId: listingRef.key, usernameKey: key, price, by: admin3.email || admin3.uid });
  res.status(200).json({ ok: true, listing });
});
function safeParse13(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

// api/_src/admin/cases.ts
init_firebase();
var CASE_ID_RE = /^[a-z0-9][a-z0-9-]{2,23}$/;
function safeParse14(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}
function getBody(req) {
  const body = typeof req.body === "string" ? safeParse14(req.body) : req.body;
  return body || {};
}
function getAction(req) {
  try {
    const url = new URL(req.url || "/", "http://localhost");
    const q = url.searchParams.get("action");
    if (q) return String(q);
  } catch {
  }
  return String(getBody(req)?.action || "");
}
function slugifyCaseId(name) {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24);
  return slug.length >= 3 ? slug : `case-${Math.random().toString(36).slice(2, 7)}`;
}
async function caseCounterRef(db3, uid, caseId) {
  if (caseId === "inspire") return { ref: db3.ref(`economy/${uid}/cases`), name: CASES.inspire.name };
  if (caseId === "gold") return { ref: db3.ref(`economy/${uid}/goldCases`), name: CASES.gold.name };
  if (caseId === "trading") return { ref: db3.ref(`economy/${uid}/tradingCases`), name: CASES.trading.name };
  if (!CASE_ID_RE.test(caseId)) throw new HttpError(400, "BAD_CASE", "Unknown case id");
  const def = (await db3.ref(`economyConfig/cases/${caseId}`).get()).val();
  if (!def) throw new HttpError(404, "CASE_NOT_FOUND", `Case "${caseId}" does not exist`);
  return { ref: db3.ref(`economy/${uid}/customCases/${caseId}`), name: String(def.name || caseId) };
}
var cases_default = handle(async (req, res) => {
  assertPost(req);
  const admin3 = await requireAdmin(req);
  const db3 = rtdb();
  const action = getAction(req);
  const body = getBody(req);
  const now = Date.now();
  if (action === "caseCreate") {
    const name = String(body.name || "").trim().slice(0, 40);
    if (name.length < 2) throw new HttpError(400, "BAD_NAME", "Case name must be 2-40 characters");
    const caseId = slugifyCaseId(String(body.caseId || name));
    if (!CASE_ID_RE.test(caseId)) throw new HttpError(400, "BAD_CASE_ID", "Case id must be 3-24 chars of a-z 0-9 -");
    if ((await db3.ref(`economyConfig/cases/${caseId}`).get()).exists()) {
      throw new HttpError(409, "CASE_EXISTS", `A case with id "${caseId}" already exists`);
    }
    const rows = Array.isArray(body.fragments) ? body.fragments : [];
    if (rows.length < 1 || rows.length > 12) {
      throw new HttpError(400, "BAD_POOL", "Pick between 1 and 12 fragments for the pool");
    }
    const seen = /* @__PURE__ */ new Set();
    const fragments = [];
    let total = 0;
    for (const row of rows) {
      const id = String(row?.id || "");
      if (!ALL_FRAGMENTS.some((f) => f.id === id) || seen.has(id)) continue;
      const weight = Math.round(Number(row?.weight) * 1e4) / 1e4;
      if (!Number.isFinite(weight) || weight <= 0 || weight > 1e3) {
        throw new HttpError(400, "BAD_WEIGHT", "Weights must be > 0 and <= 1000");
      }
      const qty = Math.floor(Number(row?.qty) || 1);
      if (!Number.isFinite(qty) || qty < 1 || qty > 100) {
        throw new HttpError(400, "BAD_QTY", "Copies must be between 1 and 100");
      }
      seen.add(id);
      fragments.push({ id, weight, qty });
      total += weight * qty;
    }
    if (fragments.length < 1 || total <= 0 || total > 1e3) {
      throw new HttpError(400, "BAD_POOL", "The pool needs at least one fragment (total weight <= 1000)");
    }
    const def = { name, fragments, createdBy: admin3.uid, createdAt: now };
    await db3.ref(`economyConfig/cases/${caseId}`).set(def);
    await logLedger({ type: "case_create", uid: admin3.uid, caseId, name, fragments });
    res.status(200).json({ ok: true, caseId, def });
    return;
  }
  if (action === "caseDelete") {
    const caseId = String(body.caseId || "");
    if (caseId === "inspire" || caseId === "gold") {
      throw new HttpError(400, "BUILTIN_CASE", "The Inspire and Gold cases cannot be deleted");
    }
    if (!CASE_ID_RE.test(caseId)) throw new HttpError(400, "BAD_CASE", "Unknown case id");
    if (!(await db3.ref(`economyConfig/cases/${caseId}`).get()).exists()) {
      throw new HttpError(404, "CASE_NOT_FOUND", `Case "${caseId}" does not exist`);
    }
    await db3.ref(`economyConfig/cases/${caseId}`).remove();
    await logLedger({ type: "case_delete", uid: admin3.uid, caseId });
    res.status(200).json({ ok: true });
    return;
  }
  if (action === "caseGrant") {
    const caseId = String(body.caseId || "");
    const count = Math.floor(Number(body.count) || 0);
    if (count <= 0 || count > 1e3) throw new HttpError(400, "INVALID_AMOUNT", "count must be 1..1000");
    let targetUid = String(body.uid || "").trim();
    if (!targetUid) {
      const username = String(body.username || "").trim().toLowerCase().replace("@", "");
      if (!username) throw new HttpError(400, "MISSING_TARGET", "Provide uid or username");
      const resolved = (await db3.ref(`usernames/${username}`).get()).val();
      if (typeof resolved !== "string" || !resolved) {
        throw new HttpError(404, "USER_NOT_FOUND", `No user with username "${username}"`);
      }
      targetUid = resolved;
    }
    const counter = await caseCounterRef(db3, targetUid, caseId);
    await counter.ref.transaction((c) => (c || 0) + count);
    await logLedger({ type: "case_grant", uid: admin3.uid, targetUid, caseId, count });
    res.status(200).json({ ok: true, caseName: counter.name });
    return;
  }
  throw new HttpError(400, "BAD_ACTION", "Unknown case action (use caseCreate|caseDelete|caseGrant)");
});

// api/_src/admin/frame.ts
init_firebase();
init_platform();
init_vip();

// shared/frames.ts
function frameLockedForLevel(def, level) {
  return !!def?.minLevel && level < def.minLevel;
}
var FRAMES_LIST = [
  // --- P76 level-title progression, P112 RECOLOR: every milestone frame now
  //     speaks its LEVEL-BAND color (shared/xp.ts LEVEL_STYLES: 10-19 red
  //     #ef4444, 20-29 blue #3b82f6, 30-39 yellow #facc15, 40-49 purple
  //     #a855f7, 50-59 orange #ea580c) so title + frame + badge always match.
  {
    id: "rookie",
    name: "Rookie",
    desc: "Level 10 milestone frame \u2014 the Skilled band's red, a clean steel-and-red ring for new traders.",
    ring: "linear-gradient(135deg, #f87171 0%, #ef4444 45%, #7f1d1d 100%)",
    edge: "#1c0a0a",
    glow: "rgba(239, 68, 68, 0.22)",
    labelText: "#fca5a5",
    labelBorder: "rgba(239, 68, 68, 0.55)",
    corners: "",
    minLevel: 10
  },
  {
    id: "contender",
    name: "Contender",
    desc: "Level 20 milestone frame \u2014 the Elite band's blue metalwork, clearly a step up.",
    ring: "conic-gradient(from 30deg, #60a5fa 0%, #3b82f6 25%, #93c5fd 50%, #1e3a8a 75%, #60a5fa 100%)",
    edge: "#0a1228",
    glow: "rgba(59, 130, 246, 0.24)",
    labelText: "#93c5fd",
    labelBorder: "rgba(59, 130, 246, 0.55)",
    corners: "",
    minLevel: 20
  },
  {
    id: "apex",
    name: "Apex",
    desc: "Level 30 milestone frame \u2014 the Professional band's yellow-gold sweep, the top of the first family.",
    ring: "conic-gradient(from 200deg, #facc15 0%, #a16207 14%, #fef08a 30%, #ca8a04 46%, #a16207 58%, #fef08a 74%, #a16207 86%, #facc15 100%)",
    edge: "#231a02",
    glow: "rgba(250, 204, 21, 0.28)",
    labelText: "#fde047",
    labelBorder: "rgba(250, 204, 21, 0.55)",
    corners: "#fef9c3",
    minLevel: 30
  },
  // --- P112 — the completed 10/20/30/40/50 milestone family ---
  {
    id: "expert",
    name: "Expert",
    desc: "Level 40 milestone frame \u2014 the Expert band's violet plasma, earned deep in the progression.",
    ring: "conic-gradient(from 120deg, #c084fc 0%, #a855f7 22%, #d8b4fe 40%, #7e22ce 58%, #581c87 74%, #d8b4fe 88%, #c084fc 100%)",
    edge: "#1a0d2e",
    glow: "rgba(168, 85, 247, 0.28)",
    labelText: "#d8b4fe",
    labelBorder: "rgba(168, 85, 247, 0.55)",
    corners: "#e9d5ff",
    minLevel: 40
  },
  {
    id: "pro",
    name: "Pro",
    desc: "Level 50 milestone frame \u2014 the Master band's molten orange, the cap of the milestone family.",
    ring: "conic-gradient(from 60deg, #fb923c 0%, #7c2d12 20%, #fdba74 38%, #ea580c 56%, #7c2d12 72%, #fdba74 88%, #fb923c 100%)",
    edge: "#2a0f04",
    glow: "rgba(234, 88, 12, 0.30)",
    labelText: "#fdba74",
    labelBorder: "rgba(234, 88, 12, 0.55)",
    corners: "#ffedd5",
    minLevel: 50
  },
  // --- P89 — membership frame: lives only while Premium is active ---
  {
    id: "vip",
    name: "VIP",
    desc: "Premium membership frame \u2014 stays on the profile while Premium is active and is removed automatically when it ends.",
    ring: "linear-gradient(135deg, #fef08a 0%, #f59e0b 45%, #fde047 70%, #b45309 100%)",
    edge: "#451a03",
    glow: "rgba(250, 204, 21, 0.32)",
    labelText: "#ffd66b",
    labelBorder: "rgba(255, 214, 107, 0.55)",
    corners: "#fde68a",
    vipOnly: true
  },
  // --- CEO bezel: exclusive, server-gated, NOT shown in the general gallery ---
  // P178 (owner) — LUXURY REDESIGN, the frame only: layered engraved gold over
  // deep graphite. THREE CSS layers paint the metal — a repeating-conic
  // micro-facet engraving over a 12-stop deep-gold/anthracite conic — plus a
  // graphite engraved hairline (innerRing) and a bright champagne bezel
  // (innerRing2, the trader-year 2+2+1+9 footprint — sizing unchanged), the
  // masked championship sheen (shimmer) for the slow metallic reflections, a
  // warmer outer glow and near-white gold corner brackets. The CEO-only CSS
  // layer in index.css adds the band engraving on the card variant and the
  // occasional four-point gold glint on both variants. Ownership, gating and
  // the exclusive flag are untouched.
  {
    id: "ceo",
    name: "CEO",
    desc: "Official InspireTrade CEO frame \u2014 engraved 24k gold over deep black graphite, ornamental corners and a slow champagne gleam. Exclusive to the platform's CEO account.",
    ring: "repeating-conic-gradient(from 0deg, rgba(255, 243, 199, 0.14) 0deg 2deg, rgba(52, 38, 6, 0.32) 2deg 4deg), conic-gradient(from 90deg, #fff7cf 0%, #d4af37 7%, #6b5313 14%, #0b0b0d 22%, #f6e2a0 33%, #d4af37 41%, #4a3a10 50%, #0b0b0d 58%, #facc15 67%, #7c611c 75%, #fde68a 84%, #14120c 92%, #fff7cf 100%)",
    innerRing: "conic-gradient(from 60deg, #2b2b30 0%, #0b0b0d 25%, #3d3524 50%, #0b0b0d 75%, #2b2b30 100%)",
    innerRing2: "conic-gradient(from 30deg, #fde68a 0%, #8a6a1f 30%, #fff3c4 55%, #a5791c 80%, #fde68a 100%)",
    edge: "#120f08",
    glow: "rgba(250, 204, 21, 0.38)",
    shimmer: true,
    labelText: "#ffd66b",
    labelBorder: "rgba(255, 214, 107, 0.65)",
    corners: "#fef3c7",
    exclusive: true
  },
  // --- P121 — ELITE TRADER AWARDS (owner brief): three DISTINCT identities,
  //     previewable everywhere, granted only by the owner (awards/<uid>).
  //     WEEK — restrained brushed-platinum with a single ice-cyan gleam.
  {
    id: "trader-week",
    name: "Trader of the Week",
    desc: "Special award frame \u2014 brushed platinum with an ice-cyan gleam, granted by InspireTrade for the strongest trading week. Preview only until granted.",
    ring: "conic-gradient(from 45deg, #dbe7f3 0%, #5b6b7d 10%, #eef4fa 22%, #334155 34%, #c7d6e4 47%, #0ea5e9 53%, #e2e8f0 61%, #475569 76%, #f1f5f9 88%, #dbe7f3 100%)",
    edge: "#0b1220",
    glow: "rgba(14, 165, 233, 0.24)",
    labelText: "#bae6fd",
    labelBorder: "rgba(56, 189, 248, 0.55)",
    corners: "",
    award: true
  },
  //     MONTH — layered rose-gold and copper with an inner garnet hairline.
  {
    id: "trader-month",
    name: "Trader of the Month",
    desc: "Special award frame \u2014 layered rose-gold and copper around an inner garnet hairline, granted by InspireTrade to the champion of the month. Preview only until granted.",
    ring: "conic-gradient(from 90deg, #fde68a 0%, #d97706 9%, #fca5a5 18%, #be123c 28%, #fecdd3 38%, #fb7182 46%, #fbbf24 56%, #9f1239 66%, #fdba74 76%, #fde68a 86%, #fff1f2 94%, #fde68a 100%)",
    innerRing: "conic-gradient(from 30deg, #fbbf24 0%, #be123c 30%, #fbbf24 55%, #f59e0b 80%, #fbbf24 100%)",
    edge: "#2a0a0f",
    glow: "rgba(244, 63, 94, 0.34)",
    labelText: "#fecdd3",
    labelBorder: "rgba(253, 164, 175, 0.6)",
    corners: "#fecdd3",
    award: true
  },
  //     YEAR — the championship bezel (P121.2 upgraded): rich 15-stop gold
  //     conic, a gold hairline INSIDE the platinum ring (three metals total),
  //     the deepest glow of the whole catalog, corner brackets and the slow
  //     masked light sweep — clearly richer than trader-month.
  {
    id: "trader-year",
    name: "Trader of the Year",
    desc: "Special award frame \u2014 the championship bezel: rich gold with layered platinum and gold hairlines, corner brackets and a slow light sweep, granted by InspireTrade to the trader of the year. Preview only until granted.",
    ring: "conic-gradient(from 0deg, #fffbeb 0%, #fef9c3 5%, #d4af37 11%, #fffbeb 18%, #a16207 26%, #fde047 35%, #78350f 44%, #fbbf24 54%, #fef3c7 62%, #b45309 70%, #fde047 78%, #92400e 86%, #fef08a 92%, #fef9c3 97%, #fffbeb 100%)",
    innerRing: "conic-gradient(from 60deg, #e5e4e2 0%, #d4af37 30%, #e5e4e2 55%, #fbbf24 80%, #e5e4e2 100%)",
    innerRing2: "conic-gradient(from 150deg, #d4af37 0%, #fffbeb 25%, #d4af37 50%, #fef3c7 75%, #d4af37 100%)",
    edge: "#1c1400",
    glow: "rgba(250, 204, 21, 0.5)",
    labelText: "#fef3c7",
    labelBorder: "rgba(250, 204, 21, 0.7)",
    corners: "#fef9c3",
    award: true,
    shimmer: true
  },
  // --- P187 R4 (owner) — COMPLETE RING SYSTEM REPLACEMENT: every previous
  //     ring design is REMOVED (neon-pulse, crystal-bloom, sapphire-crown,
  //     emperor-gold, the old CSS CEO Signet). ONE new design exists: the
  //     static CEO Sovereign Crest (layered SVG — see RingArt.tsx), rendered
  //     to REPLACE the avatar's circular border, strictly without animation.
  //     Equip/gates ride the unchanged frame pipeline (frames/<uid>,
  //     /api/admin frame-equip) — the ring is server-gated to super_admin
  //     exactly like the CEO frame.
  {
    id: "ring-ceo-signet",
    rarity: "exclusive",
    name: "CEO Sovereign Crest",
    kind: "ring",
    art: "ceo-crest",
    desc: "The CEO's exclusive ring \u2014 sculpted gold and platinum, engraved detailing and a royal crystal crest. Static artwork, exclusively the platform CEO's.",
    ring: "linear-gradient(180deg, #fdf3c0 0%, #ecc967 35%, #b8860b 70%, #6e5313 100%)",
    edge: "#241a04",
    glow: "rgba(250, 204, 21, 0.35)",
    labelText: "#ffd66b",
    labelBorder: "rgba(255, 214, 107, 0.65)",
    corners: "",
    exclusive: true
  }
  // P188 R7 (owner) — the three LIFETIME PROFIT PRESTIGE FRAME designs
  // (Elite Aegis · Sovereign Sanctum · Mythic Obelisk) are REMOVED from the
  // catalog. The prestige grant records keep their historical frameId (see
  // shared/prestige.ts); the display no longer previews frames — the prestige
  // tiers show their tagline + unlock state only.
];
var FRAMES = FRAMES_LIST;
var FRAMES_ONLY = FRAMES_LIST.filter((f) => (f.kind ?? "frame") === "frame");
var RINGS = FRAMES_LIST.filter((f) => f.kind === "ring");
var FRAME_IDS = FRAMES_LIST.map((f) => f.id);

// api/_src/admin/frame.ts
init_prestige2();
init_xp();
function safeParse15(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}
function getBody2(req) {
  const body = typeof req.body === "string" ? safeParse15(req.body) : req.body;
  return body || {};
}
function getAction2(req) {
  try {
    const url = new URL(req.url || "/", "http://localhost");
    const q = url.searchParams.get("action");
    if (q) return String(q);
  } catch {
  }
  return String(getBody2(req)?.action || "");
}
var frame_default = handle(async (req, res) => {
  const user = await requireUser(req);
  const action = getAction2(req);
  const body = getBody2(req);
  if (action === "frame-role") {
    const role = await getAdminRole(user);
    res.status(200).json({ ok: true, superAdmin: role === "super_admin" });
    return;
  }
  assertPost(req);
  if (action === "frame-clear") {
    const slot = body?.slot === "ring" || body?.slot === "frame" ? body.slot : null;
    if (slot) {
      await rtdb().ref(`frames/${user.uid}/${slot}`).remove();
      await logLedger({ type: "frame_clear", uid: user.uid, slot });
      res.status(200).json({ ok: true, frame: null, slot });
      return;
    }
    await rtdb().ref(`frames/${user.uid}`).remove();
    await logLedger({ type: "frame_clear", uid: user.uid });
    res.status(200).json({ ok: true, frame: null });
    return;
  }
  if (action === "frame-equip") {
    const id = String(body?.frame || "");
    const def = FRAMES.find((f) => f.id === id);
    if (!def) throw new HttpError(400, "BAD_FRAME", "Unknown frame");
    if (frameLockedForLevel(def, levelForXp(Number((await rtdb().ref(`economy/${user.uid}`).get()).val()?.xp) || 0))) {
      await writeAdminAlert(
        {
          type: "suspicious_activity",
          severity: "warning",
          uid: user.uid,
          text: `Below-level attempt to equip the level-${def.minLevel} "${def.id}" frame`
        },
        `frame-${def.id}-${user.uid}`
      );
      throw new HttpError(403, "FRAME_LOCKED", `This frame unlocks at trader level ${def.minLevel}`);
    }
    if (def.prestige && !await prestigeUnlocked(user.uid, def.prestige)) {
      await writeAdminAlert(
        {
          type: "suspicious_activity",
          severity: "warning",
          uid: user.uid,
          text: `Attempt to equip the locked prestige "${def.id}" without the grant`
        },
        `frame-${def.id}-${user.uid}`
      );
      throw new HttpError(403, "FRAME_LOCKED", "This prestige cosmetic is not unlocked yet");
    }
    if (def.vipOnly && !await vipEntitlement(user.uid)) {
      await writeAdminAlert(
        {
          type: "suspicious_activity",
          severity: "warning",
          uid: user.uid,
          text: `Non-VIP attempted to equip the membership-only "${def.id}" frame`
        },
        `frame-${def.id}-${user.uid}`
      );
      throw new HttpError(403, "FRAME_FORBIDDEN", "This frame requires an active Premium membership");
    }
    if (def.exclusive) {
      const role = await getAdminRole(user);
      if (role !== "super_admin") {
        await writeAdminAlert(
          {
            type: "suspicious_activity",
            severity: "warning",
            uid: user.uid,
            text: `Non-super-admin attempted to equip the exclusive "${def.id}" frame`
          },
          `frame-${def.id}-${user.uid}`
        );
        throw new HttpError(403, "FRAME_FORBIDDEN", "This frame is exclusive to the InspireTrade CEO account");
      }
    }
    if (def.award) {
      const granted = (await rtdb().ref(`awards/${user.uid}/${def.id}`).get()).val();
      if (!granted) {
        await writeAdminAlert(
          {
            type: "suspicious_activity",
            severity: "warning",
            uid: user.uid,
            text: `Non-granted attempt to equip the award "${def.id}" frame`
          },
          `frame-${def.id}-${user.uid}`
        );
        throw new HttpError(403, "AWARD_NOT_GRANTED", "This award frame has not been granted to your account");
      }
    }
    const slot = def.kind === "ring" ? "ring" : "frame";
    const prev = (await rtdb().ref(`frames/${user.uid}`).get()).val() || {};
    const fixed = { ...prev };
    if (typeof fixed.frame === "string" && fixed.frame) {
      const fd = FRAMES.find((f) => f.id === fixed.frame);
      if ((fd?.kind ?? "frame") !== "frame") {
        if (!fixed.ring) fixed.ring = fixed.frame;
        fixed.frame = null;
      }
    }
    if (typeof fixed.ring === "string" && fixed.ring) {
      const rd = FRAMES.find((f) => f.id === fixed.ring);
      if ((rd?.kind ?? "frame") === "frame") {
        if (!fixed.frame) fixed.frame = fixed.ring;
        fixed.ring = null;
      }
    }
    await rtdb().ref(`frames/${user.uid}`).set({
      ...fixed,
      [slot]: def.id,
      updatedAt: Date.now()
    });
    await logLedger({ type: "frame_equip", uid: user.uid, frame: def.id, slot, kind: def.kind ?? "frame" });
    res.status(200).json({ ok: true, frame: def.id, slot });
    return;
  }
  throw new HttpError(400, "BAD_ACTION", "Unknown frame action (use frame-equip|frame-clear|frame-role)");
});
var frame_default2 = frame_default;

// api/_src/admin/tasks.ts
init_firebase();

// api/_src/admin/platform-guard.ts
init_firebase();
init_roles();
function assertRole(role, action) {
  if (!role || !can(role, action)) {
    throw new HttpError(403, "FORBIDDEN", `Action "${action}" requires elevated admin permissions`);
  }
}

// shared/tasks.ts
var TASK_XP_MIN = 1;
var TASK_XP_MAX = 1e4;
var TASK_TITLE_MAX = 90;
var TASK_DESC_MAX = 400;
var TASK_PLATFORMS = [
  "instagram",
  "telegram",
  "youtube",
  "website",
  "x",
  "custom"
];
function taskPlatformValid(p) {
  return typeof p === "string" && TASK_PLATFORMS.includes(p);
}
function taskUrlValid(url) {
  if (typeof url !== "string") return false;
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}
function slugifyTaskId(title) {
  const base = String(title || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
  return base || "task";
}
function sanitizeTask(raw, existing) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw;
  const now = Date.now();
  const title = typeof r.title === "string" ? r.title.trim() : "";
  const desc = typeof r.desc === "string" ? r.desc.trim() : "";
  const platform = r.platform;
  const url = r.url;
  const active = r.active === void 0 ? existing?.active ?? true : r.active === true;
  const id = typeof r.id === "string" && /^[a-z0-9][a-z0-9-]{2,48}$/.test(r.id) ? r.id : existing?.id ?? slugifyTaskId(title);
  if (!title || title.length > TASK_TITLE_MAX) return null;
  if (desc.length > TASK_DESC_MAX) return null;
  if (!taskPlatformValid(platform)) return null;
  if (!taskUrlValid(url)) return null;
  if (typeof r.xp !== "number" || !Number.isInteger(r.xp) || r.xp < TASK_XP_MIN || r.xp > TASK_XP_MAX) return null;
  const xp = r.xp;
  return {
    id,
    title,
    desc,
    platform,
    url,
    xp,
    active,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now
  };
}

// api/_src/admin/tasks.ts
function bodyOf(req) {
  const raw = typeof req.body === "string" ? (() => {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  })() : req.body;
  return raw || {};
}
async function readTasks() {
  return (await rtdb().ref("tasks").get()).val() || {};
}
var tasks_default = handle(async (req, res) => {
  const action = String(
    new URL(req.url || "/", "http://localhost").searchParams.get("action") || bodyOf(req)?.action || ""
  );
  if (action === "tasks-list") {
    const user = await requireUser(req);
    const role = await (await Promise.resolve().then(() => (init_platform(), platform_exports))).getAdminRole(user);
    assertRole(role, "tasks.read");
    const tasks = await readTasks();
    const claims = (await rtdb().ref("taskClaims").get()).val() || {};
    const stats = {};
    for (const [taskId, users] of Object.entries(claims || {})) {
      const usersMap = users || {};
      stats[taskId] = {
        claims: Object.keys(usersMap).length,
        xpPaid: Object.values(usersMap).reduce((s, c) => s + (Number(c?.xp) || 0), 0)
      };
    }
    return res.status(200).json({ ok: true, tasks, stats });
  }
  assertPost(req);
  if (action === "task-save") {
    const user = await requireUser(req);
    const role = await (await Promise.resolve().then(() => (init_platform(), platform_exports))).getAdminRole(user);
    assertRole(role, "tasks.write");
    const body = bodyOf(req);
    const existingId = typeof body?.id === "string" && body.id ? body.id : null;
    const existing = existingId ? (await rtdb().ref(`tasks/${existingId}`).get()).val() : null;
    if (existingId && !existing) throw new HttpError(404, "TASK_NOT_FOUND", "Unknown task");
    const clean = sanitizeTask(body, existing);
    if (!clean) throw new HttpError(400, "BAD_TASK", "Invalid task payload (title/url/platform/xp out of range)");
    const id = existing ? existing.id : typeof body?.id === "string" && body.id ? body.id : slugifyTaskId(clean.title);
    const collision = !existing && (await rtdb().ref(`tasks/${id}`).get()).val();
    if (collision) throw new HttpError(409, "TASK_EXISTS", "A task with this id already exists");
    await rtdb().ref(`tasks/${id}`).set({ ...clean, id });
    return res.status(200).json({ ok: true, task: { ...clean, id } });
  }
  if (action === "task-delete") {
    const user = await requireUser(req);
    const role = await (await Promise.resolve().then(() => (init_platform(), platform_exports))).getAdminRole(user);
    assertRole(role, "tasks.write");
    const id = String(bodyOf(req)?.id || "");
    if (!/^[a-z0-9][a-z0-9-]{2,48}$/.test(id)) throw new HttpError(400, "BAD_TASK", "Unknown task");
    await rtdb().ref(`tasks/${id}`).remove();
    return res.status(200).json({ ok: true });
  }
  throw new HttpError(400, "BAD_ACTION", "Unknown tasks action");
});

// api/_src/admin/platform.ts
init_firebase();
init_platform();
import * as adminNamespace3 from "firebase-admin";
init_store();
init_roles();
var adminPkg = adminNamespace3.default ?? adminNamespace3;
var MAX_LIST_USERS = 1e3;
function db2() {
  return firestore();
}
function adminAuth2() {
  return adminPkg.auth();
}
async function traderNames() {
  try {
    const snap = await rtdb().ref("usernames").once("value");
    const map = snap.val() || {};
    const out = {};
    for (const [name, uid] of Object.entries(map)) if (typeof uid === "string") out[uid] = name;
    return out;
  } catch {
    return {};
  }
}
async function audit(admin3, action, details = {}) {
  try {
    await db2().collection("propAudit").add({
      at: Date.now(),
      by: admin3.email || admin3.uid,
      byUid: admin3.uid,
      action,
      ...details
    });
  } catch (e) {
    console.error("[admin] audit write failed", e);
  }
}
async function fetchAuthUsers() {
  const out = [];
  let pageToken;
  for (let page = 0; page < 3 && out.length < MAX_LIST_USERS; page++) {
    const res = await adminAuth2().listUsers(1e3, pageToken);
    out.push(...res.users);
    pageToken = res.pageToken;
    if (!pageToken) break;
  }
  return out;
}
async function flagNewUsers(users) {
  try {
    const knownRef = rtdb().ref("adminState/knownUsers");
    const known = (await knownRef.once("value")).val() || {};
    const fresh = users.filter((u) => !known[u.uid]);
    for (const u of fresh.slice(0, 10)) {
      await writeAdminAlert({
        type: "new_user",
        severity: "info",
        text: `New registration: ${u.email || u.uid}`,
        uid: u.uid,
        details: { email: u.email || null }
      });
    }
    if (fresh.length) {
      const patch = {};
      for (const u of fresh) patch[u.uid] = true;
      await knownRef.update(patch);
    }
  } catch (e) {
    console.error("[admin] registration diff failed", e);
  }
}
async function listUsers(admin3, role, body) {
  assertRole(role, "users.read");
  const q = String(body?.q || body?.query || "").trim().toLowerCase();
  const status = String(body?.status || "all");
  const [users, names, rolesSnap, restrictedSnap, ecoSnap] = await Promise.all([
    fetchAuthUsers(),
    traderNames(),
    rtdb().ref("adminRoles").once("value"),
    rtdb().ref("restricted").once("value"),
    rtdb().ref("economy").once("value")
  ]);
  const roles = rolesSnap.val() || {};
  const restricted = restrictedSnap.val() || {};
  const economy = ecoSnap.val() || {};
  void flagNewUsers(users);
  const rows = users.map((u) => {
    const email = String(u.email || "");
    return {
      uid: u.uid,
      email: role === "analyst" ? maskEmail(email) : email,
      displayName: names[u.uid] ? `@${names[u.uid]}` : email.split("@")[0] || u.uid.slice(0, 8),
      username: names[u.uid] || null,
      emailVerified: !!u.emailVerified,
      disabled: !!u.disabled,
      restricted: !!restricted[u.uid],
      creationTime: new Date(u.metadata?.creationTime || 0).getTime(),
      lastSignInTime: u.metadata?.lastSignInTime ? new Date(u.metadata.lastSignInTime).getTime() : null,
      coins: typeof economy[u.uid]?.coins === "number" ? economy[u.uid].coins : null,
      role: roles[u.uid] || null
    };
  });
  let filtered = rows;
  if (q) {
    filtered = filtered.filter(
      (r) => r.email.toLowerCase().includes(q) || r.uid.toLowerCase().includes(q) || (r.username || "").toLowerCase().includes(q) || r.displayName.toLowerCase().includes(q)
    );
  }
  const now = Date.now();
  if (status === "suspended") filtered = filtered.filter((r) => r.disabled);
  else if (status === "active") filtered = filtered.filter((r) => !r.disabled);
  else if (status === "recent") filtered = filtered.filter((r) => now - r.creationTime < 30 * 864e5);
  filtered.sort((a, b) => b.creationTime - a.creationTime);
  return { users: filtered.slice(0, 300), total: rows.length, filtered: filtered.length };
}
async function userDetail(admin3, role, body) {
  assertRole(role, "users.read");
  const uid = String(body?.uid || "").trim();
  if (!uid) throw new HttpError(400, "MISSING_UID", "uid is required");
  const showFull = role !== "analyst";
  const [authRec, profileSnap, ecoSnap, accSnap, notesSnap, ledgerSnap, names] = await Promise.all([
    adminAuth2().getUser(uid).catch(() => null),
    rtdb().ref(`users/${uid}/profile`).once("value"),
    rtdb().ref(`economy/${uid}`).once("value"),
    db2().collection(`users/${uid}/accounts`).get(),
    rtdb().ref(`adminNotes/${uid}`).limitToLast(50).once("value"),
    rtdb().ref("ledger").orderByChild("uid").equalTo(uid).limitToLast(40).once("value"),
    traderNames()
  ]);
  if (!authRec) throw new HttpError(404, "USER_NOT_FOUND", "User not found");
  const profile = profileSnap.val() || {};
  const eco = ecoSnap.val() || {};
  const accounts = accSnap.docs.map((d) => {
    const a = d.data() || {};
    const starting = Number(a.startingBalance) || 0;
    const balance = Number(a.balance) || 0;
    return {
      aid: d.id,
      label: a.label || "DEMO",
      type: a.type || "DEMO",
      challengeName: a.challengeName ?? null,
      balance,
      startingBalance: starting,
      profitPct: starting > 0 ? Math.round((balance - starting) / starting * 1e4) / 100 : 0,
      status: a.status || "active",
      adminSuspended: !!a.adminSuspended,
      leverage: a.leverage || 100,
      stats: a.stats || { totalTrades: 0, wins: 0, losses: 0 },
      tradingDays: Object.keys(a.tradingDays || {}).length,
      createdAt: a.createdAt || null,
      rules: a.rules || null,
      failedReason: a.failedReason ?? null
    };
  });
  const challengeAccounts = accounts.filter((a) => a.type === "CHALLENGE");
  const notes = [];
  const notesVal = notesSnap.val() || {};
  for (const [id, n] of Object.entries(notesVal)) notes.push({ id, ...n });
  notes.sort((a, b) => (b.at || 0) - (a.at || 0));
  const activity = [];
  const ledgerVal = ledgerSnap.val() || {};
  for (const [id, e] of Object.entries(ledgerVal)) activity.push({ id, ...e });
  activity.sort((a, b) => (b.at || 0) - (a.at || 0));
  const email = String(authRec.email || "");
  return {
    uid,
    email: showFull ? email : maskEmail(email),
    displayName: names[uid] ? `@${names[uid]}` : email.split("@")[0] || uid.slice(0, 8),
    username: profile.username || names[uid] || null,
    ceo: !!profile.ceo,
    emailVerified: !!authRec.emailVerified,
    disabled: !!authRec.disabled,
    restricted: !!(await rtdb().ref(`restricted/${uid}`).once("value")).val(),
    creationTime: new Date(authRec.metadata?.creationTime || 0).getTime(),
    lastSignInTime: authRec.metadata?.lastSignInTime ? new Date(authRec.metadata.lastSignInTime).getTime() : null,
    provider: (authRec.providerData || []).map((p) => p.providerId).filter(Boolean),
    economy: { coins: eco.coins ?? null, cases: eco.cases ?? null, goldCases: eco.goldCases ?? null, totalClaimed: eco.totalClaimed ?? null },
    profileBio: String(profile.bio || "").slice(0, 200) || null,
    accounts,
    challengeProgress: {
      assigned: challengeAccounts.length,
      passed: challengeAccounts.filter((a) => a.status === "passed").length,
      failed: challengeAccounts.filter((a) => a.status === "failed").length,
      active: challengeAccounts.filter((a) => a.status === "active").length,
      totalTrades: accounts.reduce((s, a) => s + (a.stats?.totalTrades || 0), 0),
      wins: accounts.reduce((s, a) => s + (a.stats?.wins || 0), 0)
    },
    notes,
    activity
  };
}
async function setUserState(admin3, role, body) {
  assertRole(role, "user.suspend");
  const uid = String(body?.uid || "").trim();
  const action = String(body?.action || "");
  if (!uid) throw new HttpError(400, "MISSING_UID", "uid is required");
  if (uid === admin3.uid) throw new HttpError(400, "SELF_ACTION", "Administrators cannot change their own access state");
  if (action === "suspend" || action === "reactivate") {
    const disabled = action === "suspend";
    await adminAuth2().updateUser(uid, { disabled });
    await rtdb().ref(`restricted/${uid}`).set(disabled);
    await writeAdminAlert({
      type: "user_state",
      severity: disabled ? "warning" : "info",
      text: `User ${disabled ? "suspended" : "reactivated"} (${uid.slice(0, 8)}\u2026) by ${admin3.email || admin3.uid}`,
      uid
    });
    await audit(admin3, `user_${action}`, { uid });
    return { ok: true, disabled, restricted: disabled };
  }
  if (action === "restrict" || action === "unrestrict") {
    const restricted = action === "restrict";
    await rtdb().ref(`restricted/${uid}`).set(restricted);
    await writeAdminAlert({
      type: "user_state",
      severity: restricted ? "warning" : "info",
      text: `Trading ${restricted ? "restricted" : "unrestricted"} for ${uid.slice(0, 8)}\u2026 by ${admin3.email || admin3.uid}`,
      uid
    });
    await audit(admin3, `user_${action}`, { uid });
    return { ok: true, restricted };
  }
  throw new HttpError(400, "BAD_ACTION", "action must be suspend | reactivate | restrict | unrestrict");
}
async function purgeProfileStubs(admin3, role, body) {
  assertRole(role, "user.note");
  const uid = String(body?.uid || admin3.uid).trim();
  if (!uid) throw new HttpError(400, "MISSING_UID", "uid is required");
  const dbR = rtdb();
  const registry = (await dbR.ref("usernames").once("value")).val() || {};
  const owned = Object.entries(registry).filter(([, owner]) => owner === uid).map(([k]) => k);
  const settingsSnap = await dbR.ref(`privatePublicProfileSettings/${uid}`).once("value");
  const published = String(settingsSnap.val()?.publishedUsername || "").toLowerCase();
  const targets = Array.from(/* @__PURE__ */ new Set([...owned, ...published ? [published] : []]));
  const purged = [];
  for (const key of targets) {
    const snap = await dbR.ref(`publicProfiles/${key}`).once("value");
    if (!snap.exists()) continue;
    const val = snap.val() || {};
    const isStub = typeof val.redirect === "string" && !val.uid;
    const brokenSnapshot = !!val.uid && val.uid === uid && !(val.username && val.usernameKey && val.displayName);
    const orphanOwned = !val.uid && !val.redirect;
    const foreignSnapshot = !!val.uid && val.uid !== uid;
    if (foreignSnapshot) continue;
    if (isStub || brokenSnapshot || orphanOwned) {
      await dbR.ref(`publicProfiles/${key}`).remove();
      purged.push(key);
    }
  }
  await writeAdminAlert({
    type: "platform",
    severity: "info",
    text: `Purged ${purged.length} public-profile stub(s) for ${uid.slice(0, 8)}\u2026 by ${admin3.email || admin3.uid}`,
    uid
  });
  await audit(admin3, "profile_stub_purge", { uid, purged });
  return { ok: true, uid, owned: targets, purged };
}
async function addNote(admin3, role, body) {
  assertRole(role, "user.note");
  const uid = String(body?.uid || "").trim();
  const text = String(body?.text || "").trim().slice(0, 500);
  if (!uid || !text) throw new HttpError(400, "BAD_INPUT", "uid and text are required");
  const ref = await rtdb().ref(`adminNotes/${uid}`).push({ at: Date.now(), by: admin3.email || admin3.uid, text });
  await audit(admin3, "user_note", { uid });
  return { ok: true, id: ref.key, text };
}
async function createAccount2(admin3, role, body) {
  assertRole(role, "account.create");
  const uid = String(body?.uid || "").trim();
  if (!uid) throw new HttpError(400, "MISSING_UID", "uid is required");
  const settings = await getPlatformSettings();
  const balance = Math.max(1e3, Math.min(1e6, Math.floor(Number(body?.startingBalance) || settings.defaultAccountBalance)));
  const account = await createAccount(uid, String(body?.label || "DEMO").slice(0, 32), balance, {
    leverage: Number(body?.leverage) || settings.defaultLeverage,
    rules: null
  });
  await writeAdminAlert({
    type: "account_state",
    severity: "info",
    text: `DEMO account ${account.id.slice(0, 8)}\u2026 (${balance} USD) created for ${uid.slice(0, 8)}\u2026`,
    uid
  });
  await audit(admin3, "account_create", { uid, aid: account.id, balance });
  return { uid, account };
}
async function listAlerts(admin3, role) {
  assertRole(role, "alerts.read");
  const snap = await rtdb().ref("adminAlerts").orderByChild("at").limitToLast(100).once("value");
  const val = snap.val() || {};
  const alerts = Object.entries(val).map(([id, a]) => ({ id, ...a })).sort((a, b) => (b.at || 0) - (a.at || 0));
  const unread = alerts.filter((a) => !a.read).length;
  return { alerts, unread };
}
async function markAlertsRead(admin3, role, body) {
  assertRole(role, "alerts.manage");
  const ids = Array.isArray(body?.ids) ? body.ids.slice(0, 100) : [];
  const snap = await rtdb().ref("adminAlerts").orderByChild("read").equalTo(false).once("value").catch(() => null);
  const updates = {};
  if (ids.length) {
    for (const id of ids) updates[id] = true;
  } else if (snap) {
    const val = snap.val() || {};
    for (const id of Object.keys(val)) updates[id] = true;
  }
  if (Object.keys(updates).length) await rtdb().ref("adminAlerts").update(Object.fromEntries(Object.keys(updates).map((id) => [`${id}/read`, true])));
  return { ok: true, marked: Object.keys(updates).length };
}
async function listRewardRequests(admin3, role, body) {
  assertRole(role, "users.read");
  const snap = await rtdb().ref("rewardRequests").limitToLast(200).once("value").catch(() => null);
  const val = snap?.val() || {};
  const names = await traderNames();
  const requests = Object.entries(val).map(([id, r]) => ({ id, ...r, username: names[r?.uid] || null })).sort((a, b) => (b.requestedAt || 0) - (a.requestedAt || 0));
  return { ok: true, requests };
}
async function reviewReward(admin3, role, body) {
  assertRole(role, "challenge.write");
  const requestId = String(body?.requestId || "");
  const decision = String(body?.decision || "");
  if (!requestId) throw new HttpError(400, "MISSING_REQUEST", "Missing request id");
  if (!["approved", "rejected", "delivered"].includes(decision)) throw new HttpError(400, "BAD_DECISION", "Invalid decision");
  const ref = rtdb().ref(`rewardRequests/${requestId}`);
  const record = (await ref.once("value")).val();
  if (!record?.uid || !record?.rewardId) throw new HttpError(404, "NOT_FOUND", "Reward request not found");
  const now = Date.now();
  const scopedId = String(record.scopedId || record.rewardId);
  await rtdb().ref(`economy/${record.uid}/rewardClaims/${scopedId}/status`).set(decision);
  await ref.child("status").set(decision);
  await ref.child("history").push({ status: decision, at: now, by: admin3.uid, note: String(body?.note || "") || null });
  await db2().collection("propAudit").add({
    kind: "reward-review",
    adminUid: admin3.uid,
    at: now,
    requestId,
    decision,
    targetUid: record.uid,
    rewardId: scopedId
  });
  return { ok: true, requestId, decision };
}
async function listPaymentOrders(admin3, role, body) {
  assertRole(role, "users.read");
  const snap = await rtdb().ref("paymentIndex").limitToLast(200).once("value").catch(() => null);
  const val = snap?.val() || {};
  const names = await traderNames();
  const rows = Object.entries(val).map(([id, r]) => ({ id, ...r, username: names[r?.uid] || null })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const propRows = rows.filter((r) => r.kind === "prop" && r.uid).slice(0, 50);
  await Promise.all(propRows.map(async (r) => {
    try {
      const ch = (await rtdb().ref(`payments/${r.uid}/${r.id}/challenge`).get()).val();
      if (ch) r.challenge = ch;
      const feePayer = (await rtdb().ref(`payments/${r.uid}/${r.id}/feePayer`).get()).val();
      if (feePayer) r.feePayer = feePayer;
    } catch {
    }
  }));
  return { ok: true, payments: rows };
}
async function getSettings(admin3, role) {
  assertRole(role, "settings.read");
  const snap = await db2().collection("platformSettings").doc("global").get();
  const raw = snap.exists ? snap.data() || {} : {};
  const settings = sanitizePlatformSettings({ ...raw });
  return { settings };
}
async function saveSettings(admin3, role, body) {
  assertRole(role, "settings.write");
  const snap = await db2().collection("platformSettings").doc("global").get();
  const current = snap.exists ? sanitizePlatformSettings(snap.data() || {}) : void 0;
  const next = sanitizePlatformSettings(body?.settings || body || {}, current);
  next.updatedBy = admin3.email || admin3.uid;
  await db2().collection("platformSettings").doc("global").set(next);
  invalidateSettingsCache();
  await writeAdminAlert({
    type: "settings_changed",
    severity: next.maintenanceMode ? "warning" : "info",
    text: `Platform settings updated by ${admin3.email || admin3.uid}${next.maintenanceMode ? " \u2014 MAINTENANCE MODE ON" : ""}`,
    details: { maintenance: next.maintenanceMode, symbolsMode: next.symbolsMode }
  });
  await audit(admin3, "settings_save", { maintenance: next.maintenanceMode, symbolsMode: next.symbolsMode });
  return { settings: next };
}
async function getRoles(admin3, role) {
  assertRole(role, "roles.read");
  const snap = await rtdb().ref("adminRoles").once("value");
  const val = snap.val() || {};
  const names = await traderNames();
  const users = Object.entries(val).map(([uid, r]) => ({
    uid,
    role: r,
    name: names[uid] ? `@${names[uid]}` : null
  }));
  return { roles: users, myRole: role };
}
async function setRole(admin3, role, body) {
  assertRole(role, "roles.write");
  const uid = String(body?.uid || "").trim();
  const target = String(body?.role || "");
  if (!uid || !ADMIN_ROLES.includes(target)) {
    throw new HttpError(400, "BAD_INPUT", `role must be one of ${ADMIN_ROLES.join(", ")}`);
  }
  if (uid === admin3.uid) throw new HttpError(400, "SELF_ROLE", "Administrators cannot change their own role");
  await rtdb().ref(`adminRoles/${uid}`).set(target);
  await writeAdminAlert({
    type: "roles_changed",
    severity: "warning",
    text: `Role ${target} granted to ${uid.slice(0, 8)}\u2026 by ${admin3.email || admin3.uid}`,
    uid,
    details: { role: target }
  });
  await audit(admin3, "role_set", { uid, role: target });
  return { ok: true, uid, role: target };
}

// api/_src/admin/activity.ts
init_firebase();
import * as adminNamespace4 from "firebase-admin";
init_roles();

// api/_src/admin/activity-core.ts
var ACTIVITY_FEATURES = [
  "journal",
  "terminal",
  "prop",
  "rewards",
  "market",
  "news",
  "other"
];
var FEATURE_MAX_LEN = 20;
function normalizeFeature(raw) {
  const s = String(typeof raw === "string" ? raw : "").trim().toLowerCase().slice(0, FEATURE_MAX_LEN);
  return ACTIVITY_FEATURES.includes(s) ? s : "other";
}
function utcDayKey2(ts) {
  return new Date(ts).toISOString().slice(0, 10);
}
function dayStartTs(dayKey2) {
  return (/* @__PURE__ */ new Date(`${dayKey2}T00:00:00.000Z`)).getTime();
}
function addDays(dayKey2, n) {
  return new Date(dayStartTs(dayKey2) + n * 864e5).toISOString().slice(0, 10);
}
function daysBetween(fromDay, toDay) {
  return Math.round((dayStartTs(toDay) - dayStartTs(fromDay)) / 864e5);
}
function rowsFromNodeMap(node, now = Date.now(), staleMs = 12e4) {
  const out = [];
  if (!node || typeof node !== "object") return out;
  for (const [uid, row] of Object.entries(node)) {
    if (!row || typeof row !== "object") continue;
    const at = Number(row.at) || 0;
    out.push({
      uid,
      f: normalizeFeature(row.f),
      at,
      online: at > 0 && now - at >= 0 && now - at < staleMs
    });
  }
  return out;
}
function unionUids(sets) {
  const out = /* @__PURE__ */ new Set();
  for (const s of sets) {
    if (!s || typeof s !== "object") continue;
    for (const k of Object.keys(s)) out.add(k);
  }
  return out;
}
function countByFeature(rows) {
  const dist = emptyDistribution();
  for (const r of rows) dist[r.f] += 1;
  return dist;
}
function featureUsage(sets) {
  const dist = emptyDistribution();
  for (const set of sets) {
    if (!set || typeof set !== "object") continue;
    for (const row of Object.values(set)) {
      dist[normalizeFeature(row?.f)] += 1;
    }
  }
  return dist;
}
function emptyDistribution() {
  const dist = {};
  for (const f of ACTIVITY_FEATURES) dist[f] = 0;
  return dist;
}
function featureExtremes(dist) {
  let most = null;
  let least = null;
  for (const f of ACTIVITY_FEATURES) {
    if (most === null || dist[f] > dist[most]) most = f;
    if (least === null || dist[f] < dist[least]) least = f;
  }
  return { mostUsed: most, leastUsed: least };
}
function isWindowCovered(trackingStart, today, windowDays) {
  if (!trackingStart) return false;
  return daysBetween(trackingStart, today) >= windowDays - 1;
}
function newVsReturning(activeTodayUids, creationTsByUid, now) {
  const todayStart = dayStartTs(utcDayKey2(now));
  let newToday = 0;
  let returningToday = 0;
  for (const uid of activeTodayUids) {
    const ct = creationTsByUid[uid] ?? 0;
    if (ct >= todayStart) newToday += 1;
    else returningToday += 1;
  }
  return { newToday, returningToday };
}
function recentRows(presence, todayRows, cap) {
  const byUid = /* @__PURE__ */ new Map();
  for (const r of presence) {
    const cur = byUid.get(r.uid);
    if (!cur || r.at > cur.at || r.online && !cur.online) byUid.set(r.uid, r);
  }
  for (const r of todayRows) {
    const cur = byUid.get(r.uid);
    if (!cur) byUid.set(r.uid, { ...r, online: false });
    else if (r.at > cur.at) byUid.set(r.uid, { ...cur, at: r.at });
  }
  return [...byUid.values()].sort((a, b) => b.at - a.at).slice(0, Math.max(0, cap));
}
function registrationBuckets(creationTimes, now) {
  const today = utcDayKey2(now);
  const todayStart = dayStartTs(today);
  const tomorrowStart = todayStart + 864e5;
  const inRange = (ts, from, until) => Number.isFinite(ts) && ts >= from && ts < until;
  const byDay30 = [];
  for (let i = 29; i >= 0; i--) {
    const from = todayStart - i * 864e5;
    byDay30.push({
      day: new Date(from).toISOString().slice(5, 10),
      count: creationTimes.filter((t) => inRange(t, from, from + 864e5)).length
    });
  }
  const byWeek12 = [];
  for (let i = 11; i >= 0; i--) {
    const until = tomorrowStart - i * 7 * 864e5;
    const from = until - 7 * 864e5;
    byWeek12.push({
      day: new Date(from).toISOString().slice(0, 10),
      count: creationTimes.filter((t) => inRange(t, from, until)).length
    });
  }
  const byMonth12 = [];
  const nowD = new Date(now);
  for (let i = 11; i >= 0; i--) {
    const from = new Date(Date.UTC(nowD.getUTCFullYear(), nowD.getUTCMonth() - i, 1));
    const until = new Date(Date.UTC(nowD.getUTCFullYear(), nowD.getUTCMonth() - i + 1, 1));
    byMonth12.push({
      month: `${from.getUTCFullYear()}-${String(from.getUTCMonth() + 1).padStart(2, "0")}`,
      count: creationTimes.filter((t) => inRange(t, from.getTime(), until.getTime())).length
    });
  }
  return {
    today: creationTimes.filter((t) => inRange(t, todayStart, tomorrowStart)).length,
    yesterday: creationTimes.filter((t) => inRange(t, todayStart - 864e5, todayStart)).length,
    last7d: creationTimes.filter((t) => inRange(t, todayStart - 6 * 864e5, tomorrowStart)).length,
    last30d: creationTimes.filter((t) => inRange(t, todayStart - 29 * 864e5, tomorrowStart)).length,
    byDay30,
    byWeek12,
    byMonth12
  };
}
function trackedDayTrend(daySetFor, trackingStart, today, maxDays = 30) {
  if (!trackingStart || daysBetween(trackingStart, today) < 0) return [];
  const from = daysBetween(trackingStart, today) >= maxDays - 1 ? addDays(today, -(maxDays - 1)) : trackingStart;
  const out = [];
  for (let d = from; daysBetween(d, today) >= 0; d = addDays(d, 1)) {
    const set = daySetFor(d);
    out.push({ day: d.slice(5, 10), count: set ? Object.keys(set).length : 0 });
  }
  return out;
}
function cohortRetention(daySetFor, trackingStart, today, offset) {
  const insufficient = (note) => ({
    status: "insufficient",
    note,
    cohorts: 0,
    averagePct: null,
    perCohort: []
  });
  if (!trackingStart) return insufficient("tracking-not-started");
  if (daysBetween(trackingStart, today) < 0) return insufficient("tracking-not-started");
  const per = [];
  let notElapsed = 0;
  let missingTarget = 0;
  for (let d = trackingStart; daysBetween(d, today) >= 0; d = addDays(d, 1)) {
    if (daysBetween(d, today) < offset) {
      notElapsed += 1;
      continue;
    }
    const cohortSet = daySetFor(d);
    if (!cohortSet || Object.keys(cohortSet).length === 0) continue;
    const targetSet = daySetFor(addDays(d, offset));
    if (targetSet == null) {
      missingTarget += 1;
      continue;
    }
    const uids = Object.keys(cohortSet);
    const returned = uids.filter((u) => targetSet[u] != null).length;
    per.push({
      cohort: d,
      cohortSize: uids.length,
      returned,
      pct: Math.round(returned / uids.length * 1e3) / 10
    });
  }
  if (per.length === 0) {
    return insufficient(
      missingTarget > 0 ? "target-day-missing" : notElapsed > 0 ? "window-not-elapsed" : "no-cohorts"
    );
  }
  const averagePct = Math.round(per.reduce((s, c) => s + c.pct, 0) / per.length * 10) / 10;
  return { status: "ok", note: null, cohorts: per.length, averagePct, perCohort: per };
}

// api/_src/admin/activity.ts
var adminPkg2 = adminNamespace4.default ?? adminNamespace4;
var ONLINE_STALE_MS = 12e4;
var PRESENCE_TTL_MS = 24 * 60 * 6e4;
var PRESENCE_SWEEP_MAX = 200;
var AUTH_USERS_CACHE_TTL_MS = 6e5;
var LIVE_CACHE_TTL_MS = 9e4;
var ANALYTICS_CACHE_TTL_MS = 6e5;
var MAX_RECENT_ROWS = 20;
async function nodeVal(path) {
  try {
    return (await rtdb().ref(path).once("value")).val();
  } catch {
    return null;
  }
}
var authSnapshot = null;
async function fetchAuthUsersCached() {
  if (authSnapshot && Date.now() - authSnapshot.at < AUTH_USERS_CACHE_TTL_MS) {
    return authSnapshot.users;
  }
  const out = [];
  let pageToken;
  for (let page = 0; page < 3 && out.length < 3e3; page++) {
    const res = await adminPkg2.auth().listUsers(1e3, pageToken);
    out.push(...res.users);
    pageToken = res.pageToken;
    if (!pageToken) break;
  }
  authSnapshot = { at: Date.now(), users: out };
  return out;
}
async function sweepStalePresence(presence, now) {
  if (!presence || typeof presence !== "object") return;
  const stale = [];
  for (const [uid, row] of Object.entries(presence)) {
    const at = Number(row?.at) || 0;
    if (at <= 0 || now - at >= PRESENCE_TTL_MS) stale.push(uid);
  }
  const slice = stale.slice(0, PRESENCE_SWEEP_MAX);
  if (slice.length === 0) return;
  const patch = {};
  for (const uid of slice) patch[uid] = null;
  try {
    await rtdb().ref("presence").update(patch);
  } catch {
  }
}
async function ensureTrackingStart(today, hasActivity, known) {
  if (known) return known;
  if (!hasActivity) return null;
  try {
    await rtdb().ref("activityMeta/firstActivityKey").set(today);
  } catch {
    return null;
  }
  return today;
}
var liveCache = null;
var analyticsCache = null;
function cacheHit(entry, ttlMs, wantsFresh2) {
  if (wantsFresh2 || !entry) return null;
  const age = Date.now() - entry.at;
  if (age >= ttlMs) return null;
  return { ...entry.data, cacheAgeSec: Math.round(age / 1e3), cached: true };
}
function wantsFresh(body) {
  return body?.fresh === 1 || String(body?.fresh ?? "") === "1" || String(body?.fresh ?? "").toLowerCase() === "true";
}
function stamp(entry, data) {
  return { ...data, cacheAgeSec: Math.round((Date.now() - entry.at) / 1e3), cached: false };
}
function registrationTsMap(users) {
  const out = {};
  for (const u of users) out[u.uid] = new Date(u.metadata?.creationTime || 0).getTime() || 0;
  return out;
}
async function liveActivity(_admin, role, body) {
  assertRole(role, "monitor.read");
  const fresh = wantsFresh(body);
  const hit = cacheHit(liveCache, LIVE_CACHE_TTL_MS, fresh);
  if (hit) return hit;
  const now = Date.now();
  const today = utcDayKey2(now);
  const [presenceRaw, todayRaw, metaRaw] = await Promise.all([
    nodeVal("presence"),
    nodeVal(`activityDays/${today}`),
    nodeVal("activityMeta/firstActivityKey")
  ]);
  const presence = rowsFromNodeMap(presenceRaw, now, ONLINE_STALE_MS);
  await sweepStalePresence(presenceRaw, now);
  const online = presence.filter((r) => r.online);
  const onlineByFeature = countByFeature(online);
  const todayRows = rowsFromNodeMap(todayRaw, now, ONLINE_STALE_MS).map(
    ({ uid, f, at }) => ({ uid, f, at })
  );
  const dauUids = unionUids([todayRaw, {}]);
  for (const r of online) dauUids.add(r.uid);
  const users = await fetchAuthUsersCached();
  const split = newVsReturning(dauUids, registrationTsMap(users), now);
  const emailByUid = /* @__PURE__ */ new Map();
  const nameByUid = /* @__PURE__ */ new Map();
  for (const u of users) {
    if (u.email) emailByUid.set(u.uid, String(u.email));
    if (u.displayName) nameByUid.set(u.uid, String(u.displayName));
  }
  const mask = role === "analyst";
  const recent = recentRows(presence, todayRows, MAX_RECENT_ROWS).map((r) => ({
    uid: r.uid,
    email: mask ? maskEmail(emailByUid.get(r.uid) ?? null) : emailByUid.get(r.uid) ?? null,
    name: nameByUid.get(r.uid) ?? null,
    feature: r.f,
    at: r.at,
    online: r.online
  }));
  const hasActivity = presence.length > 0 || todayRows.length > 0;
  const trackingSince = await ensureTrackingStart(
    today,
    hasActivity,
    typeof metaRaw === "string" ? metaRaw : null
  );
  const data = {
    onlineCount: online.length,
    dau: dauUids.size,
    newToday: split.newToday,
    returningToday: split.returningToday,
    onlineByFeature,
    recent,
    trackingSince
  };
  liveCache = { at: Date.now(), data };
  return stamp(liveCache, data);
}
var ANALYTICS_LOOKBACK_DAYS = 30;
async function platformAnalytics(_admin, role, body) {
  assertRole(role, "analytics.read");
  const fresh = wantsFresh(body);
  const hit = cacheHit(analyticsCache, ANALYTICS_CACHE_TTL_MS, fresh);
  if (hit) return hit;
  const now = Date.now();
  const today = utcDayKey2(now);
  const days = [];
  for (let i = ANALYTICS_LOOKBACK_DAYS; i >= 0; i--) days.push(addDays(today, -i));
  const [dayVals, metaRaw] = await Promise.all([
    Promise.all(days.map((d) => nodeVal(`activityDays/${d}`))),
    nodeVal("activityMeta/firstActivityKey")
  ]);
  const setFor = /* @__PURE__ */ new Map();
  days.forEach((d, i) => setFor.set(d, dayVals[i] && typeof dayVals[i] === "object" ? dayVals[i] : null));
  const daySetFor = (d) => setFor.get(d) ?? null;
  const trackingSince = typeof metaRaw === "string" ? metaRaw : null;
  const users = await fetchAuthUsersCached();
  const dauSet = unionUids([daySetFor(today)]);
  const wauSet = unionUids(days.slice(-7).map(daySetFor));
  const mauSet = unionUids(days.map(daySetFor));
  const registrations = registrationBuckets(
    users.map((u) => new Date(u.metadata?.creationTime || 0).getTime() || 0),
    now
  );
  const dist = featureUsage(days.map(daySetFor));
  const extremes = featureExtremes(dist);
  const data = {
    users: {
      total: users.length,
      suspended: users.filter((u) => u.disabled).length
    },
    dau: { count: dauSet.size, windowCovered: isWindowCovered(trackingSince, today, 1) },
    wau: { count: wauSet.size, windowCovered: isWindowCovered(trackingSince, today, 7) },
    mau: { count: mauSet.size, windowCovered: isWindowCovered(trackingSince, today, 30) },
    registrations,
    dauTrend: trackedDayTrend(daySetFor, trackingSince, today, 30),
    features: {
      distribution: dist,
      mostUsed: extremes.mostUsed,
      leastUsed: extremes.leastUsed,
      windowCovered: isWindowCovered(trackingSince, today, 30)
    },
    retention: {
      d1: cohortRetention(daySetFor, trackingSince, today, 1),
      d7: cohortRetention(daySetFor, trackingSince, today, 7),
      d30: cohortRetention(daySetFor, trackingSince, today, 30)
    },
    trackingSince
  };
  void ensureTrackingStart(today, dauSet.size > 0, trackingSince);
  analyticsCache = { at: Date.now(), data };
  return stamp(analyticsCache, data);
}

// api/_src/wallet/pay402-core.ts
var PAY402_API_BASE = "https://api.402pay.co/api/v1";
function readPay402Config(env = process.env) {
  const apiKey = String(env.PAY402_SECRET_KEY || env.PAY402_API_KEY || "");
  const apiUrl = String(env.PAY402_API_URL || PAY402_API_BASE).replace(/\/+$/, "");
  const webhookSecret = String(env.PAY402_WEBHOOK_SECRET || "");
  if (!apiKey || !webhookSecret) return null;
  return { apiKey, apiUrl, webhookSecret };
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

// api/_src/wallet/orders.ts
init_firebase();
init_store();
init_notify();
init_xp_server();
init_xp();

// api/_src/wallet/pay402.ts
init_firebase();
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

// api/_src/wallet/orders.ts
var APP_URL = process.env.APP_URL || "https://inspiretrade.vercel.app";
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
var RESUME_FRESH_MS = 60 * 60 * 1e3;
var STALE_CLAIM_MS = 10 * 60 * 1e3;

// api/_src/admin/pay-probe.ts
init_firebase();
var hostOf = (u) => {
  if (!u) return null;
  try {
    return new URL(u).host + new URL(u).pathname.slice(0, 24);
  } catch {
    return "invalid-url";
  }
};
async function traceRedirects(url) {
  const hops = [];
  let current = url;
  let finalHost = null;
  let deadLinkText = false;
  let title = null;
  for (let i = 0; i < 5; i++) {
    let res = null;
    try {
      res = await fetch(current, { redirect: "manual", headers: { "User-Agent": "Mozilla/5.0 (InspireTrade health probe)" }, signal: AbortSignal.timeout(15e3) });
    } catch (e) {
      hops.push({ status: -1, location: `fetch-error:${String(e?.message || e).slice(0, 60)}` });
      break;
    }
    const loc = res.headers.get("location");
    hops.push({ status: res.status, location: loc ? hostOf(loc.startsWith("http") ? loc : new URL(current).origin + loc) : null });
    if (res.status >= 300 && res.status < 400 && loc) {
      current = loc.startsWith("http") ? loc : new URL(current).origin + loc;
      continue;
    }
    finalHost = hostOf(current);
    try {
      const html = await res.text();
      deadLinkText = /no longer supported/i.test(html);
      const t = html.match(/<title[^>]*>([^<]{0,120})<\/title>/i);
      title = t ? t[1].trim() : null;
    } catch {
    }
    break;
  }
  return { hops, finalHost, deadLinkText, title };
}
async function payProbe(role, res) {
  assertRole(role, "pay-probe");
  const cfg = readPay402Config();
  if (!cfg) {
    res.status(503).json({ ok: false, error: "PAY402_NOT_CONFIGURED", has: { key: !!String(process.env.PAY402_SECRET_KEY || process.env.PAY402_API_KEY || ""), webhook: !!String(process.env.PAY402_WEBHOOK_SECRET || "") } });
    return;
  }
  const out = { ok: true, apiBase: cfg.apiUrl, now: (/* @__PURE__ */ new Date()).toISOString() };
  try {
    const r = await fetch(`${cfg.apiUrl}/settings/checkout`, { headers: { Authorization: `Bearer ${cfg.apiKey}` }, signal: AbortSignal.timeout(1e4) });
    out.settings = { httpStatus: r.status, body: r.ok ? pickCheckoutSettings(await r.json().catch(() => null)) : (await r.text()).slice(0, 300) };
  } catch (e) {
    out.settings = { error: String(e?.message || e).slice(0, 120) };
  }
  const reference = `PROBE-${Date.now().toString(36).toUpperCase()}`;
  try {
    const r = await fetch(`${cfg.apiUrl}/payments`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        amount: "10.00",
        currency: "USD",
        fee_payer: "business",
        reference,
        description: "InspireTrade pay-probe (canceled immediately)",
        success_url: "https://inspiretrade.app/wallet?payment=probe",
        cancel_url: "https://inspiretrade.app/wallet?payment=probe",
        metadata: { probe: reference }
      }),
      signal: AbortSignal.timeout(15e3)
    });
    const text = await r.text();
    let body = null;
    try {
      body = JSON.parse(text);
    } catch {
    }
    const inner = body?.data ?? body ?? {};
    const checkoutUrl = inner.url || inner.checkoutUrl || null;
    const create = {
      httpStatus: r.status,
      paymentId: inner.id ?? null,
      checkoutUrlHost: hostOf(checkoutUrl),
      feePayerEcho: inner.fee_payer ?? null,
      errorBody: r.ok ? null : text.slice(0, 400)
    };
    if (r.ok && checkoutUrl && inner.id) {
      try {
        const code = String(new URL(checkoutUrl).pathname).split("/").filter(Boolean).pop() || "";
        const c = await fetch(`${cfg.apiUrl}/checkouts`, {
          method: "POST",
          headers: { Authorization: `Bearer ${cfg.apiKey}`, "Content-Type": "application/json", "Idempotency-Key": `probe-card-${reference}` },
          body: JSON.stringify({ payment_code: code, rail: "card", email: "probe@inspiretrade.site", country: "US" }),
          signal: AbortSignal.timeout(15e3)
        });
        const cText = await c.text();
        let cBody = null;
        try {
          cBody = JSON.parse(cText);
        } catch {
        }
        const cInner = cBody?.data ?? cBody ?? {};
        const cardObj = cInner?.card ?? null;
        const rawCardUrl = cardObj?.payment_url ?? cardObj?.paymentUrl ?? null;
        const cardUrl = rawCardUrl ? rawCardUrl.startsWith("http") ? rawCardUrl : new URL(rawCardUrl, cfg.apiUrl).toString() : null;
        create.cardCheckout = {
          httpStatus: c.status,
          checkoutId: cInner?.id ?? null,
          rail: cInner?.rail ?? null,
          cardObjPresent: !!cardObj,
          cardObjFields: cardObj ? Object.keys(cardObj) : null,
          cardPaymentUrlHost: hostOf(cardUrl),
          errorBody: c.ok ? null : cText.slice(0, 300)
        };
        if (cardUrl) create.cardCheckout.redirectTrace = await traceRedirects(cardUrl);
      } catch (e) {
        create.cardCheckout = { error: String(e?.message || e).slice(0, 160) };
      }
      try {
        const cc = await fetch(`${cfg.apiUrl}/payments/${encodeURIComponent(String(inner.id))}/cancel`, {
          method: "POST",
          headers: { Authorization: `Bearer ${cfg.apiKey}` },
          signal: AbortSignal.timeout(1e4)
        });
        create.cancelStatus = cc.status;
      } catch (e) {
        create.cancelStatus = `error:${String(e?.message || e).slice(0, 60)}`;
      }
    }
    out.create = create;
  } catch (e) {
    out.create = { error: String(e?.message || e).slice(0, 160) };
  }
  try {
    const snap = await rtdb().ref("payHealth/cardPartner").get();
    const v = snap.val() || {};
    out.guardBefore = {
      ok: v?.ok === true ? "yes" : v?.ok === false ? "no" : "unknown",
      checkedAt: v?.checkedAt ? new Date(Number(v.checkedAt)).toISOString() : null,
      detail: String(v?.detail || "").slice(0, 160) || null,
      rails: Array.isArray(v?.rails) ? v.rails : null,
      removedByUs: v?.removedByUs === true,
      ownerOverride: v?.ownerOverride === true
    };
    out.guard = await cardHealthAndRails();
    const r = await fetch(`${cfg.apiUrl}/settings/checkout`, { headers: { Authorization: `Bearer ${cfg.apiKey}` }, signal: AbortSignal.timeout(1e4) });
    out.settingsAfterGuard = { httpStatus: r.status, body: r.ok ? pickCheckoutSettings(await r.json().catch(() => null)) : null };
  } catch (e) {
    out.guardError = String(e?.message || e).slice(0, 120);
  }
  res.status(200).json(out);
}

// api/_src/admin/partners.ts
init_firebase();
function safeParse16(raw) {
  try {
    return typeof raw === "string" ? JSON.parse(raw) : raw || {};
  } catch {
    return {};
  }
}
async function settleBalanceMove(db3, uid, wid, act, amount) {
  const tx = await db3.ref(`partners/${uid}/balances`).transaction((cur) => {
    const b = { pending: 0, available: 0, paid: 0, reversed: 0, settled: {}, ...cur || {} };
    if (b.settled?.[wid]) return cur ?? b;
    const next = { ...b, settled: { ...b.settled || {}, [wid]: act } };
    if (act === "paid") {
      next.paid = Math.round((b.paid + amount) * 100) / 100;
    } else {
      next.available = Math.round((b.available + amount) * 100) / 100;
    }
    return next;
  });
  const after = tx?.snapshot?.val?.() || null;
  return !!after && after?.settled?.[wid] === act;
}
async function ensurePartnerCode(db3, uid) {
  const node = (await db3.ref(`referrals/${uid}`).get()).val();
  if (node?.code) return String(node.code);
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newPartnerCode();
    const taken = (await db3.ref(`refCodes/${code}`).get()).val();
    if (taken && taken !== uid) continue;
    const tx = await db3.ref(`referrals/${uid}`).transaction((cur) => {
      if (cur?.code) return cur;
      return { ...cur || {}, code, createdAt: Date.now() };
    });
    const committed = tx?.snapshot?.val?.()?.code;
    if (!tx.committed || !committed) continue;
    if (taken !== uid) await db3.ref(`refCodes/${code}`).set(uid);
    return String(committed);
  }
  throw new HttpError(500, "CODE_GEN_FAILED", "Could not create a referral code, try again");
}
async function resolveEmails(db3, uids) {
  const out = {};
  await Promise.all(uids.slice(0, 120).map(async (uid) => {
    try {
      const prof = (await db3.ref(`users/${uid}`).get()).val();
      out[uid] = {
        email: typeof prof?.email === "string" ? prof.email : null,
        name: typeof prof?.name === "string" ? prof.name : null,
        username: typeof prof?.username === "string" ? prof.username : null
      };
    } catch {
      out[uid] = { email: null, name: null, username: null };
    }
  }));
  return out;
}
async function txRead(db3, path) {
  try {
    return await db3.ref(path).get();
  } catch (e) {
    throw new HttpError(500, "PARTNER_READ_FAILED", `Partners read failed: ${String(e?.message || e).slice(0, 140)}`);
  }
}
async function txRun(db3, path, fn) {
  try {
    return await db3.ref(path).transaction(fn);
  } catch (e) {
    throw new HttpError(500, "PARTNER_TX_FAILED", `Partners transaction failed: ${String(e?.message || e).slice(0, 140)}`);
  }
}
async function approvePartner(db3, uid) {
  const pre = (await txRead(db3, `partners/${uid}`)).val();
  if (!pre) {
    await logLedger({ type: "partner_action_aborted", uid, action: "approve", reason: "record-missing" }).catch(() => {
    });
    throw new HttpError(404, "PARTNER_NOT_FOUND", "No partner application for this uid \u2014 press Refresh and try again");
  }
  const code = await ensurePartnerCode(db3, uid);
  const token = `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
  const approveTx = (cur) => {
    if (cur?.status === "approved") return cur;
    return { ...cur || pre, status: "approved", reviewedAt: Date.now(), reviewedBy: "owner", rejectionReason: null, approvedCode: code, approveToken: token };
  };
  let tx = await txRun(db3, `partners/${uid}`, approveTx);
  if (!tx?.committed) tx = await txRun(db3, `partners/${uid}`, approveTx);
  const after = tx?.snapshot?.val?.() || null;
  if (after?.status === "approved") {
    const already = !(tx?.committed && after?.approveToken === token);
    if (!already) await logLedger({ type: "partner_approved", uid, code, by: "owner" });
    return { status: "approved", code, already };
  }
  await logLedger({ type: "partner_action_aborted", uid, action: "approve", storedStatus: String(after?.status ?? "missing") }).catch(() => {
  });
  throw new HttpError(409, "ALREADY_PROCESSED", `Approve did not land (record status: ${String(after?.status || "missing")}) \u2014 press Refresh and try again`);
}
async function rejectPartner(db3, uid, reason) {
  const existing = await txRead(db3, `partners/${uid}`);
  if (!existing.val()) throw new HttpError(404, "PARTNER_NOT_FOUND", "No partner application for this uid");
  if (existing.val()?.status === "rejected") {
    return { status: "rejected", already: true };
  }
  const token = `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
  const rejectTx = (cur) => {
    if (cur?.status === "rejected") return cur;
    return { ...cur || existing.val(), status: "rejected", reviewedAt: Date.now(), reviewedBy: "owner", rejectionReason: reason || null, rejectToken: token };
  };
  let tx = await txRun(db3, `partners/${uid}`, rejectTx);
  if (!tx?.committed) tx = await txRun(db3, `partners/${uid}`, rejectTx);
  const after = tx?.snapshot?.val?.() || null;
  if (after?.status === "rejected") {
    if (tx?.committed && after?.rejectToken === token) await logLedger({ type: "partner_rejected", uid, reason: reason || null });
    return { status: "rejected" };
  }
  await logLedger({ type: "partner_action_aborted", uid, action: "reject", storedStatus: String(after?.status ?? "missing") }).catch(() => {
  });
  throw new HttpError(409, "ALREADY_PROCESSED", `Reject did not land (record status: ${String(after?.status || "missing")}) \u2014 press Refresh and try again`);
}
var partners_default = handle(async (req, res) => {
  const admin3 = await requireAdmin(req);
  void admin3;
  const db3 = rtdb();
  const body = safeParse16(req.body);
  const url = new URL(req.url || "/", "http://localhost");
  const method = req.method === "POST" ? "POST" : "GET";
  const action = String(body?.action || url.searchParams.get("action") || "");
  if (method === "POST") {
    const uid = String(body?.uid || "").trim();
    if (!uid) throw new HttpError(400, "UID_REQUIRED", "Partner uid required");
    await logLedger({ type: "partner_action_attempt", uid, action }).catch(() => {
    });
    if (action === "approve") {
      const r = await approvePartner(db3, uid);
      return res.status(200).json({ ok: true, ...r });
    }
    if (action === "reject") {
      const reason = String(body?.reason || "").trim().slice(0, 500);
      const r = await rejectPartner(db3, uid, reason);
      return res.status(200).json({ ok: true, ...r });
    }
    if (action === "allow-reapply") {
      await db3.ref(`partners/${uid}/allowReapply`).set(true);
      await logLedger({ type: "partner_reapply_allowed", uid });
      return res.status(200).json({ ok: true });
    }
    if (action === "suspend" || action === "reactivate") {
      const to = action === "suspend" ? "suspended" : "approved";
      const from = action === "suspend" ? "approved" : "suspended";
      const token = `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
      const tx = await db3.ref(`partners/${uid}`).transaction((cur) => {
        if (!cur || cur.status !== from) return cur;
        return { ...cur, status: to, reviewedAt: Date.now(), reviewedBy: "owner", stateToken: token };
      });
      const after = tx?.snapshot?.val?.() || null;
      if (!tx.committed || after?.stateToken !== token) {
        throw new HttpError(409, "ALREADY_PROCESSED", `Partner is not ${from}`);
      }
      await logLedger({ type: `partner_${action}`, uid });
      return res.status(200).json({ ok: true, status: to });
    }
    if (action === "release") {
      const r = await releasePartnerCommission(String(body?.rowId || ""));
      if (!r.ok) throw new HttpError(409, r.error || "NOT_PENDING", "Commission cannot be released");
      return res.status(200).json({ ok: true });
    }
    if (action === "reverse") {
      const r = await reversePartnerCommission(String(body?.rowId || ""), String(body?.reason || ""));
      if (!r.ok) throw new HttpError(409, r.error || "NOT_REVERSIBLE", r.error === "ALREADY_PAID" ? "Commission was already paid \u2014 record it manually" : "Commission cannot be reversed");
      return res.status(200).json({ ok: true });
    }
    if (action === "withdrawal") {
      const wid = String(body?.wid || "");
      const act = String(body?.widAction || body?.subAction || "");
      if (!wid || !["paid", "rejected"].includes(act)) {
        throw new HttpError(400, "BAD_REQUEST", "wid + widAction (paid|rejected) required");
      }
      const token = `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
      const tx = await db3.ref(`partnerWithdrawals/${uid}/${wid}`).transaction((cur) => {
        if (!cur || cur.status !== "pending") return cur;
        return { ...cur, status: act === "paid" ? "paid" : "rejected", reviewedAt: Date.now(), reviewToken: token };
      });
      const after = tx?.snapshot?.val?.() || null;
      if (!tx.committed || after?.reviewToken !== token) {
        const settled = after && (after.status === "paid" || after.status === "rejected") ? after : null;
        if (!settled) throw new HttpError(409, "ALREADY_PROCESSED", "This withdrawal was already processed");
        const amount2 = Math.round(Number(settled.amount) * 100) / 100;
        if (!Number.isFinite(amount2) || amount2 <= 0) {
          throw new HttpError(400, "BAD_AMOUNT", "Withdrawal row carries an invalid amount");
        }
        const moved2 = await settleBalanceMove(db3, uid, wid, settled.status, amount2);
        if (!moved2) throw new HttpError(503, "SETTLEMENT_RETRY", "Settlement unfinished \u2014 retry in a moment");
        await notifyPartnerWithdrawalSettled(db3, uid, wid, settled.status, amount2, settled.methodLabel || settled.method || null);
        await logLedger({ type: `partner_withdrawal_${settled.status}`, uid, requestId: wid, amount: amount2, resumed: true });
        return res.status(200).json({ ok: true, status: settled.status, resumed: true });
      }
      const amount = Math.round(Number(after.amount) * 100) / 100;
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new HttpError(400, "BAD_AMOUNT", "Withdrawal row carries an invalid amount");
      }
      const moved = await settleBalanceMove(db3, uid, wid, act, amount);
      if (!moved) throw new HttpError(503, "SETTLEMENT_RETRY", "Settlement unfinished \u2014 retry in a moment");
      await notifyPartnerWithdrawalSettled(db3, uid, wid, act, amount, after.methodLabel || after.method || null);
      await logLedger({ type: `partner_withdrawal_${act}`, uid, requestId: wid, amount, resumed: false });
      return res.status(200).json({ ok: true, status: act });
    }
    throw new HttpError(400, "BAD_ACTION", "Unknown partners action");
  }
  const detailUid = String(body?.detail || url.searchParams.get("detail") || "");
  if (detailUid) {
    const snap = await db3.ref("partnerCommissions").orderByChild("partnerUid").equalTo(detailUid).limitToLast(100).get().catch(() => null);
    const rows = snap?.val() || {};
    const commissions = Object.values(rows).sort((a, b) => (b?.createdAt || 0) - (a?.createdAt || 0)).map((row) => ({
      rowId: row.key ?? null,
      createdAt: row.createdAt,
      kind: row.kind ?? null,
      priceUsd: row.priceUsd,
      pct: row.pct,
      amountUsd: row.amountUsd,
      status: row.status,
      customerUid: row.customerUid,
      source: row.source
    }));
    const wdSnap = await db3.ref(`partnerWithdrawals/${detailUid}`).get().catch(() => null);
    const wdRows = Object.entries(wdSnap?.val() || {}).map(([wid, w]) => ({
      wid,
      amount: w.amount,
      method: w.method,
      methodLabel: w.methodLabel,
      status: w.status,
      at: w.at,
      reviewedAt: w.reviewedAt ?? null
    })).sort((a, b) => b.at - a.at);
    return res.status(200).json({ ok: true, commissions, withdrawals: wdRows });
  }
  const [partnersSnap, withdrawalsSnap] = await Promise.all([
    db3.ref("partners").get(),
    db3.ref("partnerWithdrawals").get().catch(() => null)
  ]);
  const partnersVal = partnersSnap.val() || {};
  const applications = [];
  const approvedRows = [];
  const uidList = [];
  const referralCounts = /* @__PURE__ */ new Map();
  await Promise.all(Object.entries(partnersVal).filter(([, p]) => p.status === "approved" || p.status === "suspended").map(async ([rUid]) => {
    const c = await db3.ref(`referrals/${rUid}/count`).get().catch(() => null);
    const n = Number(c?.val()) || 0;
    if (n > 0) referralCounts.set(rUid, n);
  }));
  for (const [uid, p] of Object.entries(partnersVal)) {
    uidList.push(uid);
    const row = {
      uid,
      name: p.name,
      country: p.country,
      // PHASE 103 — the owner's panel must never crash on odd record shapes:
      // channels written as an object instead of an array (script-created test
      // applications) used to break the applications section client-side.
      channels: Array.isArray(p.channels) ? p.channels : p.channels && typeof p.channels === "object" ? Object.values(p.channels) : [],
      description: typeof p.description === "string" ? p.description : "",
      status: p.status,
      appliedAt: p.appliedAt ?? null,
      reviewedAt: p.reviewedAt ?? null,
      rejectionReason: p.rejectionReason ?? null,
      allowReapply: p.allowReapply === true,
      referralCode: p.approvedCode ?? null,
      counters: {
        clicks: Number(p.counters?.clicks) || 0,
        registered: Math.max(Number(p.counters?.registered) || 0, referralCounts.get(uid) || 0),
        purchases: Number(p.counters?.purchases) || 0
      },
      balances: { pending: Number(p.balances?.pending) || 0, available: Number(p.balances?.available) || 0, paid: Number(p.balances?.paid) || 0, reversed: Number(p.balances?.reversed) || 0 }
    };
    if (p.status === "approved" || p.status === "suspended") approvedRows.push(row);
    else applications.push(row);
  }
  applications.sort((a, b) => (b.appliedAt || 0) - (a.appliedAt || 0));
  approvedRows.sort((a, b) => (b.reviewedAt || 0) - (a.reviewedAt || 0));
  const wRows = [];
  const wVal = withdrawalsSnap?.val() || {};
  for (const [uid, reqs] of Object.entries(wVal)) {
    for (const [id, w] of Object.entries(reqs || {})) {
      wRows.push({ uid, wid: id, amount: w.amount, method: w.method, methodLabel: w.methodLabel, details: w.details, status: w.status, at: w.at, reviewedAt: w.reviewedAt ?? null });
    }
  }
  wRows.sort((a, b) => (a.status === "pending" ? 0 : 1) - (b.status === "pending" ? 0 : 1) || b.at - a.at);
  const emails = await resolveEmails(db3, uidList);
  return res.status(200).json({
    ok: true,
    applications,
    partners: approvedRows,
    withdrawals: wRows.slice(0, 200),
    emails
  });
});
async function notifyPartnerWithdrawalSettled(db3, uid, wid, status, amount, methodLabel) {
  const rail = methodLabel ? ` via ${methodLabel}` : "";
  const amountStr = `$${amount.toFixed(2).replace(/\\.00$/, "")}`;
  await db3.ref(`notifications/${uid}/partnerwd_${wid}`).set({
    category: "wallet",
    priority: status === "paid" ? "critical" : "important",
    title: status === "paid" ? "Withdrawal approved" : "Withdrawal rejected",
    body: status === "paid" ? `Your withdrawal request has been approved and your payment has been sent. ${amountStr}${rail}.` : `Your commission withdrawal request was rejected \u2014 the full ${amountStr} has been returned to your available balance.`,
    bodyUz: status === "paid" ? `Sizning pul yechish so\u2018rovingiz tasdiqlandi va to\u2018lov amalga oshirildi. ${amountStr}${rail}.` : `Komissiya yechish so\u2018rovingiz rad etildi \u2014 to\u2018liq ${amountStr} balansingizga qaytarildi.`,
    url: "/wallet",
    at: Date.now(),
    readAt: null
  }).catch(() => {
  });
}

// api/_src/admin/giveaway.ts
init_firebase();
init_store();
import crypto4 from "crypto";
var GIVEAWAY_POOL_USD = 725e3;
var PRIZE_PLAN = [
  { size: 5e3, count: 25, label: "$5,000 \xB7 2-Step" },
  { size: 1e4, count: 10, label: "$10,000 \xB7 2-Step" },
  { size: 25e3, count: 10, label: "$25,000 \xB7 2-Step" },
  { size: 5e4, count: 5, label: "$50,000 \xB7 2-Step" }
];
var WINNER_COUNT = 50;
var DEFAULT_DEADLINE_MS = Date.UTC(2027, 0, 25, 23, 59, 59);
var DEFAULT_TZ_LABEL = "UTC";
var CONFIG_ID = "main";
var DRAW_ID = "main";
function configRef() {
  return firestore().collection("giveaway").doc(CONFIG_ID);
}
function drawRef() {
  return firestore().collection("giveawayDraw").doc(DRAW_ID);
}
function entriesCol() {
  return firestore().collection("giveawayEntries");
}
var CFG_TTL_MS = 6e4;
var ENTRY_TTL_MS = 10 * 6e4;
var cfgCache = null;
var entryCache = /* @__PURE__ */ new Map();
function defaultConfig() {
  return { deadlineMs: DEFAULT_DEADLINE_MS, tzLabel: DEFAULT_TZ_LABEL, closed: false, drawn: false, approved: false, granted: false, entries: 0 };
}
var configRead = null;
async function readConfig() {
  if (cfgCache && Date.now() - cfgCache.at < CFG_TTL_MS) return cfgCache.cfg;
  if (configRead) return configRead;
  configRead = loadConfig();
  try {
    return await configRead;
  } finally {
    configRead = null;
  }
}
async function loadConfig() {
  try {
    const snap = await configRef().get();
    const stored = snap.exists ? snap.data() : null;
    const cfg = { ...defaultConfig(), ...stored || {} };
    const ms = Number(cfg.deadlineMs);
    if (!Number.isFinite(ms) || ms <= 0) cfg.deadlineMs = DEFAULT_DEADLINE_MS;
    cfg.entries = Number(cfg.entries) || 0;
    cfg.closed = cfg.closed === true;
    cfg.drawn = cfg.drawn === true;
    cfgCache = { at: Date.now(), cfg };
    return cfg;
  } catch (e) {
    console.error("[giveaway] config read failed:", e?.code || e?.message);
    throw e;
  }
}
async function giveawayStatus(req, res) {
  try {
    const cfg = await readConfig();
    const now = Date.now();
    const ended = now >= Number(cfg.deadlineMs);
    let entered = null;
    let username = null;
    const header = req.headers?.authorization || "";
    if (header.startsWith("Bearer ")) {
      try {
        const u = await requireUser(req);
        const hit = entryCache.get(u.uid);
        if (hit?.entered === true && Date.now() - hit.at < ENTRY_TTL_MS) {
          entered = hit.entered;
          username = hit.username || null;
        } else {
          const e = await entriesCol().doc(u.uid).get();
          entered = e.exists === true;
          username = (entered ? await profileUsername(u.uid) : "") || null;
          entryCache.set(u.uid, { at: Date.now(), entered: entered === true, username: username || "" });
        }
      } catch {
        entered = null;
      }
    }
    return json(res, 200, {
      ok: true,
      event: "Christmas Giveaway 2026",
      poolUsd: GIVEAWAY_POOL_USD,
      winners: WINNER_COUNT,
      distribution: PRIZE_PLAN.map((p) => ({ size: p.size, count: p.count, label: p.label })),
      deadlineMs: Number(cfg.deadlineMs),
      tzLabel: String(cfg.tzLabel || DEFAULT_TZ_LABEL),
      closed: cfg.closed === true || ended,
      drawn: cfg.drawn === true,
      ended,
      entrantCount: Number(cfg.entries) || 0,
      entered,
      username,
      usernameRequired: entered === false && !username
    });
  } catch (e) {
    const quota = e?.code === 8 || /RESOURCE_EXHAUSTED|Quota exceeded/i.test(String(e?.message || e));
    return json(res, quota ? 503 : 500, { ok: false, error: quota ? "QUOTA_EXHAUSTED" : "INTERNAL", message: quota ? "Giveaway data is temporarily unavailable because database quota is exhausted. Please try again later." : "Giveaway data could not be verified. Please retry." });
  }
}
var USERNAME_RE4 = /^[a-zA-Z0-9_]{3,20}$/;
async function profileUsername(uid) {
  try {
    const snap = await rtdb().ref(`users/${uid}/profile`).get();
    const v = snap?.val?.() || {};
    const u = typeof v.username === "string" ? v.username.trim() : "";
    return u;
  } catch {
    return "";
  }
}
async function giveawayEnter(req, res, user) {
  try {
    const cfg = await readConfig();
    const now = Date.now();
    if (now >= Number(cfg.deadlineMs)) return json(res, 409, { ok: false, error: "EVENT_ENDED", message: "The giveaway has ended." });
    if (cfg.closed === true) return json(res, 409, { ok: false, error: "ENTRIES_CLOSED", message: "Entries are closed." });
    const uname = await profileUsername(user.uid);
    if (!uname || !USERNAME_RE4.test(uname)) {
      return json(res, 403, { ok: false, error: "USERNAME_REQUIRED", message: "Set your InspireTrade username to participate in the Christmas Giveaway." });
    }
    const entryRef = entriesCol().doc(user.uid);
    const result = await firestore().runTransaction(async (tx) => {
      const cfgRef = configRef();
      const [cur, cfgSnap] = await Promise.all([tx.get(entryRef), tx.get(cfgRef)]);
      if (cur.exists) {
        entryCache.set(user.uid, { at: Date.now(), entered: true, username: uname });
        return { firstTime: false, count: Number(cur.data()?.entrantCountAfter) || void 0 };
      }
      tx.set(entryRef, {
        uid: user.uid,
        username: uname,
        emailVerified: true,
        // Firebase ID tokens only verify after email verification on this app's flows
        enteredAt: now,
        source: "app"
      });
      const next = Number((cfgSnap?.data ? cfgSnap.data() : null)?.entries || 0) + 1;
      const storedDeadline = Number((cfgSnap?.data ? cfgSnap.data() : null)?.deadlineMs);
      tx.set(cfgRef, {
        entries: next,
        updatedAt: now,
        deadlineMs: Number.isFinite(storedDeadline) && storedDeadline > 0 ? storedDeadline : DEFAULT_DEADLINE_MS
      }, { merge: true });
      return { firstTime: true, count: next };
    });
    entryCache.set(user.uid, { at: Date.now(), entered: true, username: uname });
    return json(res, 200, { ok: true, entered: true, firstTime: result.firstTime, entrantCount: result.count ?? void 0 });
  } catch (e) {
    const quota = e?.code === 8 || /RESOURCE_EXHAUSTED|Quota exceeded/i.test(String(e?.message || e));
    return json(res, quota ? 503 : 500, { ok: false, error: quota ? "QUOTA_EXHAUSTED" : "INTERNAL", message: quota ? "Giveaway data is temporarily unavailable because database quota is exhausted. Please try again later." : "Giveaway data could not be verified. Please retry." });
  }
}
async function giveawayEntrants(req, res, user) {
  try {
    const cfg = await readConfig();
    const snap = await entriesCol().orderBy("enteredAt", "desc").limit(50).get();
    const entrants = [];
    snap.forEach((d) => {
      const v = d.data() || {};
      entrants.push({ username: typeof v.username === "string" ? v.username : null, enteredAt: Number(v.enteredAt) || 0 });
    });
    void user;
    return json(res, 200, {
      ok: true,
      count: Number(cfg.entries) || entrants.length,
      entrants
    });
  } catch (e) {
    const quota = e?.code === 8 || /RESOURCE_EXHAUSTED|Quota exceeded/i.test(String(e?.message || e));
    return json(res, quota ? 503 : 500, { ok: false, error: quota ? "QUOTA_EXHAUSTED" : "INTERNAL", message: quota ? "Giveaway data is temporarily unavailable because database quota is exhausted. Please try again later." : "Giveaway data could not be verified. Please retry." });
  }
}
function prizePool() {
  const out = [];
  for (const p of PRIZE_PLAN) for (let i = 0; i < p.count; i++) out.push({ size: p.size, label: p.label });
  return out;
}
function secureShuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto4.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}
async function giveawayAdmin(req, res, _admin, body) {
  const op = String(body?.op || "");
  const now = Date.now();
  const cfgRef = configRef();
  if (op === "status") {
    const cfg = await readConfig();
    const drawSnap = await drawRef().get();
    const draw = drawSnap.exists ? drawSnap.data() : null;
    const entrantsSnap = await entriesCol().orderBy("enteredAt", "desc").limit(100).get();
    const entrants = entrantsSnap.docs.map((d) => {
      const v = d.data() || {};
      return { uid: d.id, username: v.username || null, emailVerified: v.emailVerified === true, enteredAt: Number(v.enteredAt) || 0 };
    });
    const total = Number(cfg.entries) || 0;
    const eligibleEstimate = entrants.filter((x) => x.emailVerified).length;
    return json(res, 200, {
      ok: true,
      config: cfg,
      entrantCount: total,
      eligibleCount: total <= entrants.length ? eligibleEstimate : null,
      // exact only when ≤ page size; the draw computes the real one
      entrants,
      draw: draw ? { ...draw, winners: draw.winners?.map((w) => ({ ...w })) } : null
    });
  }
  if (op === "config") {
    const patch = { updatedAt: now };
    if (body?.deadlineMs != null) {
      const ms = Number(body.deadlineMs);
      if (!Number.isFinite(ms) || ms < now) return json(res, 400, { ok: false, error: "BAD_DEADLINE", message: "deadline must be in the future" });
      patch.deadlineMs = Math.floor(ms);
    }
    if (body?.tzLabel != null) patch.tzLabel = String(body.tzLabel).slice(0, 40);
    if (body?.closed != null) patch.closed = body.closed === true;
    await cfgRef.set(patch, { merge: true });
    return json(res, 200, { ok: true, config: await readConfig() });
  }
  if (op === "draw") {
    const cfg = await readConfig();
    if (cfg.drawn === true) return json(res, 409, { ok: false, error: "ALREADY_DRAWN", message: "The draw already ran." });
    if (now < Number(cfg.deadlineMs) && body?.force !== true) {
      return json(res, 409, { ok: false, error: "STILL_ACTIVE", message: "The campaign is still running \u2014 close entries or wait for the deadline." });
    }
    const snap = await entriesCol().get();
    const eligible = [];
    snap.forEach((d) => {
      const v = d.data() || {};
      if (v.emailVerified === true) eligible.push({ uid: d.id, username: v.username || null, enteredAt: Number(v.enteredAt) || 0 });
    });
    if (eligible.length < WINNER_COUNT) {
      return json(res, 200, { ok: false, needResolution: true, eligibleCount: eligible.length, required: WINNER_COUNT, message: `Only ${eligible.length} eligible entrants \u2014 resolve manually (extend the campaign or adjust eligibility) before drawing.` });
    }
    secureShuffle(eligible);
    const prizes = prizePool();
    secureShuffle(prizes);
    const winners = prizes.map((p, i) => ({
      uid: eligible[i].uid,
      username: eligible[i].username,
      prizeSize: p.size,
      prizeLabel: p.label,
      kind: "2step"
    }));
    const seed = crypto4.randomBytes(32).toString("hex");
    const seedHash = crypto4.createHash("sha256").update(seed + "|" + now + "|" + eligible.length).digest("hex");
    const draw = {
      status: "proposed",
      createdAt: now,
      seedHash,
      eligibleCount: eligible.length,
      entrantCount: Number(cfg.entries) || eligible.length,
      distribution: PRIZE_PLAN,
      winners,
      audit: [{ at: now, op: "draw", by: _admin.uid, eligibleCount: eligible.length }]
    };
    await drawRef().set(draw);
    await cfgRef.set({ drawn: true, updatedAt: now }, { merge: true });
    return json(res, 200, { ok: true, draw });
  }
  if (op === "approve") {
    const drawSnap = await drawRef().get();
    const draw = drawSnap.exists ? drawSnap.data() : null;
    if (!draw) return json(res, 404, { ok: false, error: "NO_DRAW" });
    if (draw.status !== "proposed") return json(res, 409, { ok: false, error: "BAD_STATE", message: `Draw is ${draw.status}.` });
    const winners = body?.winners || draw.winners;
    if (body?.winners) {
      const proposed = [...draw.winners].sort((a, b) => a.uid.localeCompare(b.uid));
      const reviewed = [...winners].sort((a, b) => a.uid.localeCompare(b.uid));
      if (JSON.stringify(proposed) !== JSON.stringify(reviewed)) {
        return json(res, 409, { ok: false, error: "WINNERS_MUTATED", message: "The reviewed winner table does not match the drawn record." });
      }
    }
    const audit2 = [...draw.audit || [], { at: now, op: "approve", by: _admin.uid }];
    await drawRef().set({ status: "approved", approvedAt: now, approvedBy: _admin.uid, winners: draw.winners, audit: audit2 }, { merge: true });
    return json(res, 200, { ok: true, status: "approved" });
  }
  if (op === "grant") {
    const drawSnap = await drawRef().get();
    const draw = drawSnap.exists ? drawSnap.data() : null;
    if (!draw) return json(res, 404, { ok: false, error: "NO_DRAW" });
    if (draw.status !== "approved") return json(res, 409, { ok: false, error: "NOT_APPROVED", message: "Approve the draw before granting accounts." });
    const granted = draw.grants || [];
    const grantedUids = new Set(granted.map((g) => g.uid));
    const failures = [];
    for (const w of draw.winners) {
      if (grantedUids.has(w.uid)) continue;
      try {
        const account = await createAccount(w.uid, String(w.prizeLabel || "Giveaway").replace(/[^\w$ ]/g, "").slice(0, 32) || "Giveaway", Number(w.prizeSize), {
          kind: "2step",
          challengeName: `Christmas Giveaway \u2014 ${w.prizeLabel}`,
          rules: { profitTargetPct: 10, maxDrawdownPct: 6, dailyLossLimitPct: 3, minTradingDays: null, maxLotsTotal: null, maxLotsPerOrder: null, maxOpenPositions: null, maxTradingDays: null },
          profitSplitPct: 80
        });
        granted.push({ uid: w.uid, prizeSize: w.prizeSize, accountId: account.id });
      } catch (e) {
        failures.push({ uid: w.uid, error: String(e?.message || e) });
      }
    }
    const audit2 = [...draw.audit || [], { at: now, op: "grant", by: _admin.uid, grantedNow: granted.length, failures }];
    await drawRef().set({ status: "granted", grantedAt: now, grantedBy: _admin.uid, grants: granted, audit: audit2 }, { merge: true });
    await cfgRef.set({ granted: true, updatedAt: now }, { merge: true });
    return json(res, 200, { ok: failures.length === 0, granted: granted.length, failures });
  }
  return json(res, 400, { ok: false, error: "BAD_OP", message: `Unknown giveaway op: ${op}` });
}

// api/_src/admin/index.ts
init_platform();
init_firebase();
function safeParse17(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}
function getAction3(req) {
  try {
    const url = new URL(req.url || "/", "http://localhost");
    const q = url.searchParams.get("action");
    if (q) return String(q);
  } catch {
  }
  const body = typeof req.body === "string" ? safeParse17(req.body) : req.body;
  return String(body?.action || "");
}
var PLATFORM_ACTIONS = {
  "users-list": { GET: true, run: (_q, res, a, r, b) => listUsers(a, r, b).then((x) => res.json(x)) },
  "user-detail": { GET: true, run: (_q, res, a, r, b) => userDetail(a, r, b).then((x) => res.json(x)) },
  // P329 — the activity surfaces replaced the trading-collection sweeps
  // (the old ?action=analytics / ?action=live-monitor actions are GONE —
  // breaking change by design; see ./activity.ts).
  "platform-analytics": { GET: true, run: (_q, res, a, r, b) => platformAnalytics(a, r, b).then((x) => res.json(x)) },
  "live-activity": { GET: true, run: (_q, res, a, r, b) => liveActivity(a, r, b).then((x) => res.json(x)) },
  "admin-alerts": { GET: true, run: (_q, res, a, r) => listAlerts(a, r).then((x) => res.json(x)) },
  "admin-settings-get": { GET: true, run: (_q, res, a, r) => getSettings(a, r).then((x) => res.json(x)) },
  "admin-roles-get": { GET: true, run: (_q, res, a, r) => getRoles(a, r).then((x) => res.json(x)) },
  "user-set-state": { GET: false, run: (_q, res, a, r, b) => setUserState(a, r, b).then((x) => res.json(x)) },
  "purge-profile-stubs": { GET: false, run: (_q, res, a, r, b) => purgeProfileStubs(a, r, b).then((x) => res.json(x)) },
  "user-note": { GET: false, run: (_q, res, a, r, b) => addNote(a, r, b).then((x) => res.json(x)) },
  "admin-account-create": { GET: false, run: (_q, res, a, r, b) => createAccount2(a, r, b).then((x) => res.json(x)) },
  "admin-alerts-read": { GET: false, run: (_q, res, a, r, b) => markAlertsRead(a, r, b).then((x) => res.json(x)) },
  "admin-settings-save": { GET: false, run: (_q, res, a, r, b) => saveSettings(a, r, b).then((x) => res.json(x)) },
  "admin-roles-set": { GET: false, run: (_q, res, a, r, b) => setRole(a, r, b).then((x) => res.json(x)) },
  // P74 — level reward requests: queue + owner review (approved/rejected/delivered)
  "reward-pending": { GET: true, run: (_q, res, a, r, b) => listRewardRequests(a, r, b).then((x) => res.json(x)) },
  "reward-review": { GET: false, run: (_q, res, a, r, b) => reviewReward(a, r, b).then((x) => res.json(x)) },
  // P75 — deposits + prop purchases (server-written paymentIndex mirror)
  "payment-orders": { GET: true, run: (_q, res, a, r, b) => listPaymentOrders(a, r, b).then((x) => res.json(x)) },
  // P98.5 — super_admin-only 402pay probe: live GET /settings/checkout +
  // fresh card-checkout redirect trace (probe payment canceled, no charge)
  // + guard state before/after. See ./pay-probe.ts.
  "pay-probe": { GET: true, run: (_q, res, _a, r) => payProbe(r, res) }
};
async function handler(req, res) {
  const action = getAction3(req);
  if (action === "media-get" && req.method === "GET") return mediaGet(req, res);
  if (action === "giveaway-status" && req.method === "GET") return giveawayStatus(req, res);
  if (action === "giveaway-entrants" && req.method === "GET") {
    try {
      const u = await requireUser(req);
      return await giveawayEntrants(req, res, u);
    } catch (e) {
      const status = e?.status || e?.statusCode || 500;
      return res.status(status).json({ error: e?.code || "INTERNAL", message: e?.message || "server error" });
    }
  }
  if (action === "giveaway-enter") {
    try {
      const u = await requireUser(req);
      const body = typeof req.body === "string" ? safeParse17(req.body) : req.body || {};
      return await giveawayEnter(req, res, u);
    } catch (e) {
      const status = e?.status || e?.statusCode || 500;
      return res.status(status).json({ error: e?.code || "INTERNAL", message: e?.message || "server error" });
    }
  }
  if (action === "giveaway") {
    try {
      const adminUser = await requireAdmin(req);
      const body = typeof req.body === "string" ? safeParse17(req.body) : req.body || {};
      return await giveawayAdmin(req, res, adminUser, body);
    } catch (e) {
      const status = e?.status || e?.statusCode || (String(e?.message || "").includes("token") ? 401 : 500);
      return res.status(status).json({ error: e?.code || "INTERNAL", message: e?.message || "server error" });
    }
  }
  const platformEntry = PLATFORM_ACTIONS[action];
  if (platformEntry) {
    try {
      const admin3 = await requireUser(req);
      const role = await getAdminRole(admin3);
      let body = {};
      if (platformEntry.GET) {
        const url = new URL(req.url || "/", "http://localhost");
        body = Object.fromEntries(url.searchParams.entries());
      } else {
        body = typeof req.body === "string" ? safeParse17(req.body) : req.body || {};
      }
      return await platformEntry.run(req, res, admin3, role, body);
    } catch (e) {
      const status = e?.status || e?.statusCode || (String(e?.message || "").includes("token") ? 401 : 500);
      return res.status(status).json({ error: e?.code || "INTERNAL", message: e?.message || "server error" });
    }
  }
  switch (action) {
    case "gift":
      return gift_default(req, res);
    case "grant-vip":
      return grant_vip_default(req, res);
    case "withdrawals":
      return withdrawals_default(req, res);
    case "deposits":
      return deposits_default(req, res);
    case "deposit-receipt":
      return deposit_receipt_default(req, res);
    case "payouts":
      return payouts_default(req, res);
    case "partners":
      return partners_default(req, res);
    case "diag":
      return diag_default(req, res);
    case "chat-delete":
      return chat_delete_default(req, res);
    case "chat-send":
      return chat_send_default(req, res);
    case "support":
      return support_default(req, res);
    case "set-username":
      return set_username_default(req, res);
    case "media-upload":
      return mediaUpload(req, res);
    case "publish-profile":
      return publish_profile_default(req, res);
    case "repair-profile-stub":
      return profile_repair_default(req, res);
    case "usernameList":
    case "usernameUnlist":
      return username_market_default(req, res);
    case "caseCreate":
    case "caseDelete":
    case "caseGrant":
      return cases_default(req, res);
    case "frame-equip":
    case "frame-clear":
    case "frame-role":
      return frame_default2(req, res);
    case "tasks-list":
    case "task-save":
    case "task-delete":
      return tasks_default(req, res);
    default:
      return res.status(400).json({ error: "BAD_ACTION", message: "Unknown admin action (use ?action=gift|withdrawals|deposits|chat-delete|chat-send|set-username|caseCreate|caseDelete|caseGrant)" });
  }
}
export {
  handler as default
};
/*! Bundled license information:

safe-buffer/index.js:
  (*! safe-buffer. MIT License. Feross Aboukhadijeh <https://feross.org/opensource> *)
*/
