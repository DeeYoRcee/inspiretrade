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
  const { tierForPlanValue: tierForPlanValue2, TIER_XP_MULTIPLIER: TIER_XP_MULTIPLIER3 } = await Promise.resolve().then(() => (init_plan_benefits(), plan_benefits_exports));
  const [profileSnap, adminSnap] = await Promise.all([
    rtdb2().ref(`users/${uid}/profile`).get().catch(() => null),
    rtdb2().ref(`admins/${uid}`).get().catch(() => null)
  ]);
  const profile = profileSnap?.val?.() ?? null;
  const isAdmin = (adminSnap?.val?.() ?? null) === true;
  const isVip = isAdmin || isVipActive(profile);
  if (!isVip) return { isVip: false, tier: null, mult: 1 };
  const tier = profile?.ceo === true ? "premium" : isAdmin ? "pro_plus" : tierForPlanValue2(typeof profile?.premiumPlan === "string" ? profile.premiumPlan : null);
  return { isVip: true, tier, mult: TIER_XP_MULTIPLIER3[tier] };
}
var init_vip = __esm({
  "api/_src/lib/vip.ts"() {
    "use strict";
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

// api/_src/lib/platform.ts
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
    const crypto2 = want.filter((s) => getInstrument(s)?.feed === "binance");
    const spot = want.filter((s) => GOLD_CODES[s]);
    const yahoo = want.filter((s) => {
      const inst = getInstrument(s);
      return inst && inst.feed !== "binance" && !GOLD_CODES[s];
    });
    await Promise.all([
      (async () => {
        if (!crypto2.length) return;
        const binanceSyms = crypto2.map((s) => getInstrument(s).binance);
        const futSyms = binanceSyms.filter((b) => b === "XAUUSDT" || getInstrument(b)?.underlier === "futures");
        const spotSyms = binanceSyms.filter((b) => !futSyms.includes(b));
        try {
          const byBinance = await cryptoPrices.fetchMids(futSyms, spotSyms);
          for (const s of crypto2) {
            const p = byBinance[getInstrument(s).binance];
            if (Number.isFinite(p)) {
              out[s] = { mid: p, source: "binance", live: true, time: Date.now() };
              cache3.set(s, out[s]);
            }
          }
        } catch {
          for (const s of crypto2) {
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
function xpForNextLevel(level) {
  const l = Math.max(0, Math.min(MAX_LEVEL, Math.floor(level)));
  return l >= MAX_LEVEL ? 0 : CUM_TABLE[l + 1] - CUM_TABLE[l];
}
function totalXpForLevel(level) {
  const l = Math.max(0, Math.min(MAX_LEVEL, Math.floor(level)));
  return CUM_TABLE[l];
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
function levelStyleFor(level) {
  const l = Math.max(0, Math.min(MAX_LEVEL, Math.floor(level)));
  let style = LEVEL_STYLES[0];
  for (const s of LEVEL_STYLES) if (l >= s.minLevel) style = s;
  return style;
}
function boostedXp(baseXp, isVip) {
  const base = Math.max(0, Math.round(Number(baseXp) || 0));
  return isVip ? Math.round(base * VIP_XP_MULTIPLIER) : base;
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
function levelTitleById(id) {
  return LEVEL_TITLES.find((t) => t.id === id);
}
var MAX_LEVEL, STEP_CAP, ANCHOR_CUM, CUM_TABLE, FOUNDATION, PRESTIGE, LEVEL_STYLES, XP_RULES, VIP_XP_MULTIPLIER, REWARD_SCHEDULE_MAX_LEVEL, LEVEL_TITLES, COSMETIC_MILESTONES;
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
    VIP_XP_MULTIPLIER = 1.5;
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
var PRESTIGE_TIERS, prestigeTierByTitle;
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
    prestigeTierByTitle = (titleId) => PRESTIGE_TIERS.find((t) => t.titleId === titleId);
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

// api/_src/rewards/claim.ts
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
var REWARD_CYCLE_DAYS = 7;
var GOLD_CASE_DAY = REWARD_CYCLE_DAYS;
function cycleDayOf(streak) {
  return (Math.max(1, streak) - 1) % REWARD_CYCLE_DAYS + 1;
}
function caseTypeForCycleDay(day) {
  return day >= GOLD_CASE_DAY ? "gold" : "inspire";
}

// api/_src/rewards/claim.ts
init_vip();
init_store();

// api/_src/wallet/pay402-core.ts
import crypto from "crypto";
function makePaymentReference(prefix) {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
}
var CARD_PROBE_TTL_MS = 10 * 60 * 1e3;

// api/_src/rewards/claim.ts
init_xp_server();
init_notify();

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

// api/_src/rewards/task-seed.ts
var SEED_TASK = {
  id: "ig-follow-inspiretrade",
  title: "Follow InspireTrade on Instagram",
  desc: "Follow our official Instagram account and complete this task to earn XP.",
  platform: "instagram",
  url: "https://www.instagram.com/inspiretrade.app/",
  xp: 20,
  active: true,
  createdAt: 0,
  updatedAt: 0
};
var LEGACY_SEED_URLS = ["https://www.instagram.com/inspiretrade.site/"];
var TASKS = { seed: SEED_TASK };

// api/_src/rewards/claim.ts
init_xp();
init_prestige2();
init_prestige();
init_plan_benefits();
var AUTO_PROP_REWARDS = [
  { id: "prop5000", minLevel: 20, weekly: false, label: "2-Step $5,000", size: 5e3, ledger: "reward_prop5000_granted" },
  // P172 (owner) — the roadmap grows: a one-ever $25,000 2-Step at level 40
  // and a one-ever $50,000 2-Step at level 50 (same idempotent mechanism).
  // The level-30 $10,000 grant stays in xp-server.ts grantFreePropLevel.
  { id: "prop25000", minLevel: 40, weekly: false, label: "2-Step $25,000", size: 25e3, ledger: "reward_prop25000_granted" },
  { id: "prop50000", minLevel: 50, weekly: false, label: "2-Step $50,000", size: 5e4, ledger: "reward_prop50000_granted" },
  { id: "prop_weekly", minLevel: 100, weekly: true, label: "2-Step $5,000", size: 5e3, ledger: "reward_prop_weekly_granted" }
];
function weeklyScopeId(now) {
  const last7 = Array.from({ length: 7 }, (_, i) => localDate(5, new Date(now - i * 864e5)));
  return `w-${[...last7].sort()[0]}`;
}
async function autoGrantPropReward(uid, def, economy, now) {
  const db2 = rtdb();
  const level = levelForXp(Number(economy?.xp) || 0);
  if (level < def.minLevel) return null;
  const scopedId = def.weekly ? `${def.id}:${weeklyScopeId(now)}` : def.id;
  const ecoRef = db2.ref(`economy/${uid}/rewardClaims/${scopedId}`);
  const claim = await ecoRef.transaction((cur) => {
    if (cur && cur.status === "granted") return void 0;
    return { status: "granted", grantedAt: now, level, rewardId: def.id };
  });
  if (!claim.committed) return null;
  try {
    const account = await createAccount(uid, def.label, def.size, {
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
      challengeName: def.weekly ? `Weekly Reward \u2014 ${def.label}` : `Level-${def.minLevel} Reward \u2014 ${def.label}`,
      burnAfterPayout: true,
      orderId: null,
      kind: "2step",
      profitSplitPct: 80
    });
    const orderRef = db2.ref(`orders/${uid}`).push();
    await orderRef.set({
      id: orderRef.key,
      uid,
      kind: "prop",
      label: def.label,
      size: def.size,
      priceUsd: 20,
      burnAfterPayout: true,
      payWith: "reward",
      status: "paid",
      accountId: account.id,
      reference: makePaymentReference("PROP"),
      createdAt: now,
      paidAt: now,
      note: def.weekly ? `weekly reward (auto-granted, ${scopedId})` : `level-${def.minLevel} reward (auto-granted)`
    });
    await logLedger({ type: def.ledger, uid, level, accountId: account.id, scopedId });
    return account.id;
  } catch (e) {
    await ecoRef.set(null).catch(() => {
    });
    await logLedger({ type: `${def.id}_failed`, uid, scopedId, error: String(e?.code || e?.message || "error") }).catch(() => {
    });
    return null;
  }
}
async function autoGrantPropRewards(uid, economy, now) {
  for (const def of AUTO_PROP_REWARDS) await autoGrantPropReward(uid, def, economy, now);
}
function xpBlock(totalXp, gained, levelUp) {
  const level = levelForXp(totalXp);
  const style = levelStyleFor(level);
  return {
    gained,
    xp: totalXp,
    level,
    levelUp,
    style: { id: style.id, name: style.name, color: style.color },
    nextLevelXp: totalXpForLevel(level + 1),
    xpForNext: xpForNextLevel(level),
    levelStartXp: totalXpForLevel(level)
  };
}
async function syncPropRewards(uid, body, now, res) {
  const eco = (await rtdb().ref(`economy/${uid}`).get()).val() || {};
  const level = levelForXp(Number(eco.xp) || 0);
  const defs = AUTO_PROP_REWARDS.filter((d) => !body?.rewardId || d.id === String(body.rewardId));
  if (!defs.length) throw new HttpError(400, "BAD_REWARD", "Unknown reward");
  const granted = [];
  for (const def of defs) {
    if (level < def.minLevel) continue;
    const accountId = await autoGrantPropReward(uid, def, eco, now);
    if (accountId) granted.push({ rewardId: def.id, accountId });
  }
  return res.status(200).json({
    ok: true,
    granted: granted.length > 0,
    status: granted.length ? "granted" : "already",
    grantedNow: granted,
    level
  });
}
var claim_default = handle(async (req, res) => {
  assertPost(req);
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const action = String(body.action || req.query?.action || "claim");
  if (action === "xp") {
    throw new HttpError(400, "XP_DISABLED", "Activity XP was retired in Phase 77 \u2014 XP now comes from the daily claim, cases, VIP, referrals and prop purchases only.");
  }
  if (action === "prop-reward") {
    const user2 = await requireUser(req);
    return syncPropRewards(user2.uid, body, Date.now(), res);
  }
  if (action === "task-list") {
    const user2 = await requireUser(req);
    const now2 = Date.now();
    const seedRef = rtdb().ref(`tasks/${TASKS.seed.id}`);
    await seedRef.transaction((cur) => {
      if (!cur) return { ...sanitizeTask(TASKS.seed, null), updatedAt: now2 };
      if (LEGACY_SEED_URLS.includes(String(cur.url || ""))) {
        return { ...cur, url: TASKS.seed.url, updatedAt: now2 };
      }
      return void 0;
    });
    const snap = await rtdb().ref("tasks").get();
    const raw = snap.val() || {};
    const tasks = Object.values(raw).filter((t) => t && typeof t === "object").sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    const eco = (await rtdb().ref(`economy/${user2.uid}/xpGrants/task`).get()).val() || {};
    return res.status(200).json({ ok: true, tasks, claimed: eco });
  }
  if (action === "task-claim") {
    const user2 = await requireUser(req);
    const taskId = String(body?.taskId || "");
    if (!/^[a-z0-9][a-z0-9-]{2,48}$/.test(taskId)) {
      throw new HttpError(400, "BAD_TASK", "Unknown task");
    }
    const now2 = Date.now();
    const task = (await rtdb().ref(`tasks/${taskId}`).get()).val();
    if (!task || typeof task !== "object") throw new HttpError(404, "TASK_NOT_FOUND", "Unknown task");
    if (task.active !== true) throw new HttpError(403, "TASK_INACTIVE", "This task is not active");
    const reward = Math.round(Number(task.xp) || 0);
    if (reward <= 0) throw new HttpError(409, "TASK_BROKEN", "Task reward misconfigured");
    const grant = await grantXpOnce(rtdb(), user2.uid, "task", taskId, reward, now2, async (entry) => logLedger(entry));
    if (!grant.granted) {
      return res.status(200).json({ ok: true, granted: false, reason: "already_claimed" });
    }
    await rtdb().ref(`taskClaims/${taskId}/${user2.uid}`).set({ at: now2, xp: grant.gained }).catch(() => {
    });
    void pushNotif(rtdb(), user2.uid, `task_${taskId}`, {
      category: "rewards",
      priority: "normal",
      title: `Task completed \u2014 +${grant.gained} XP`,
      body: grant.levelUp ? `You completed "${task.title || taskId}" and leveled up to ${grant.level}.` : `You completed "${task.title || taskId}".`,
      url: "/rewards",
      at: now2
    });
    return res.status(200).json({
      ok: true,
      granted: true,
      gained: grant.gained,
      xp: grant.xp,
      level: grant.level,
      levelUp: grant.levelUp
    });
  }
  if (action === "prestige-sync") {
    const user2 = await requireUser(req);
    const tiers = await syncPrestigeUnlocks(user2.uid);
    return res.status(200).json({ ok: true, tiers });
  }
  if (action === "title-equip") {
    const user2 = await requireUser(req);
    const titleId = String(body?.titleId || "");
    const prestigeTier = prestigeTierByTitle(titleId);
    if (prestigeTier) {
      if (!await prestigeUnlocked(user2.uid, prestigeTier.id)) {
        throw new HttpError(403, "TITLE_LOCKED", "This prestige title is not unlocked yet");
      }
      await rtdb().ref(`economy/${user2.uid}/equippedTitle`).set(titleId);
      await logLedger({ type: "title_equip", uid: user2.uid, titleId, frame: null, prestige: prestigeTier.id });
      return res.status(200).json({ ok: true, titleId, frame: null, prestige: prestigeTier.id });
    }
    const title = levelTitleById(titleId);
    if (!title) throw new HttpError(400, "BAD_TITLE", "Unknown title");
    const eco = (await rtdb().ref(`economy/${user2.uid}`).get()).val() || {};
    const level = levelForXp(Number(eco.xp) || 0);
    if (level < title.level) {
      throw new HttpError(403, "TITLE_LOCKED", `This title unlocks at level ${title.level}`);
    }
    await rtdb().ref(`economy/${user2.uid}/equippedTitle`).set(titleId);
    if (title.frame) {
      await rtdb().ref(`frames/${user2.uid}`).set({ frame: title.frame, at: Date.now() });
    }
    await logLedger({ type: "title_equip", uid: user2.uid, titleId, frame: title.frame ?? null, level });
    return res.status(200).json({ ok: true, titleId, frame: title.frame ?? null, level });
  }
  const user = await requireUser(req);
  const now = Date.now();
  const today = localDate();
  const [profile, adminFlag] = await Promise.all([
    rtdb().ref(`users/${user.uid}/profile`).get(),
    rtdb().ref(`admins/${user.uid}`).get()
  ]);
  const p = profile.val() || {};
  const isVip = isVipActive(p) || adminFlag.val() === true;
  const dailyTier = isVip ? p?.ceo === true ? "premium" : adminFlag.val() === true ? "pro_plus" : tierForPlanValue(typeof p?.premiumPlan === "string" ? p.premiumPlan : null) : null;
  const result = await rtdb().ref(`economy/${user.uid}`).transaction((current) => {
    let eco = current || { coins: 0, cases: 0, goldCases: 0, streak: 0, totalClaimed: 0 };
    if (eco.lastClaimDate === today) return void 0;
    const continued = eco.lastClaimDate === previousDate(today);
    const streak = continued ? Math.floor(Number(eco.streak) || 0) + 1 : 1;
    const cycleDay2 = cycleDayOf(streak);
    const caseType2 = caseTypeForCycleDay(cycleDay2);
    let vipCaseType = null;
    if (isVip) {
      const vipContinued = eco.vipLastClaimDate === previousDate(today);
      const vipStreak = vipContinued ? Math.floor(Number(eco.vipStreak) || 0) + 1 : 1;
      const vipCycleDay2 = cycleDayOf(vipStreak);
      vipCaseType = vipCycleDay2 >= REWARD_CYCLE_DAYS ? "trading" : "gold";
      eco = {
        ...eco,
        vipStreak,
        vipLastClaimDate: today,
        goldCases: (eco.goldCases || 0) + (vipCaseType === "gold" ? 1 : 0),
        tradingCases: (eco.tradingCases || 0) + (vipCaseType === "trading" ? 1 : 0)
      };
    }
    const prevXp = Number(eco.xp) || 0;
    const prevLevel = levelForXp(prevXp);
    const gainedXp = boostedXp(XP_RULES.dailyClaim.xp, isVip);
    const newXp = prevXp + gainedXp;
    return {
      ...eco,
      coins: eco.coins || 0,
      cases: (eco.cases || 0) + (caseType2 === "inspire" ? 1 : 0),
      goldCases: (eco.goldCases || 0) + (caseType2 === "gold" ? 1 : 0),
      streak,
      lastClaimDate: today,
      totalClaimed: (eco.totalClaimed || 0) + 1,
      xp: newXp,
      level: levelForXp(newXp),
      xpGrants: { ...eco.xpGrants || {}, daily: { ...eco.xpGrants?.daily || {}, [today]: { xp: gainedXp, at: now, day: today, mult: isVip ? VIP_XP_MULTIPLIER : 1 } } },
      // P84 — the daily counter MUST fall back to 0 before incrementing:
      // Number(undefined) + 1 = NaN, and the RTDB rejects NaN on write —
      // the whole claim transaction threw and surfaced as "Unexpected
      // server error" for every user whose day had no xpMeta row yet.
      xpMeta: { ...eco.xpMeta || {}, [today]: { ...eco.xpMeta?.[today] || {}, daily: (Math.floor(Number(eco.xpMeta?.[today]?.daily)) || 0) + 1 } },
      updatedAt: now,
      __xpGained: gainedXp,
      __levelUp: levelForXp(newXp) > prevLevel
    };
  });
  if (!result.committed) {
    const ecoSnap = await rtdb().ref(`economy/${user.uid}`).get();
    const economyRaw2 = ecoSnap.val() || {};
    const { __xpGained: _g, __levelUp: _u, ...economy2 } = economyRaw2;
    const cycleDay2 = cycleDayOf(Number(economy2.streak) || 1);
    const caseType2 = caseTypeForCycleDay(cycleDay2);
    const vipCycleDay2 = isVip ? cycleDayOf(Math.floor(Number(economy2.vipStreak) || 1)) : 0;
    await logLedger({ type: "daily_claim_duplicate", uid: user.uid, day: today, streak: Number(economy2.streak) || 1, vip: isVip });
    await autoGrantPropRewards(user.uid, economy2, Date.now());
    return res.status(200).json({
      ok: true,
      already: true,
      economy: economy2,
      reward: { cycleDay: cycleDay2, caseType: caseType2, caseName: CASES[caseType2].name },
      vipReward: isVip ? { cycleDay: vipCycleDay2, caseType: vipCycleDay2 >= REWARD_CYCLE_DAYS ? "trading" : "gold", caseName: vipCycleDay2 >= REWARD_CYCLE_DAYS ? CASES.trading.name : CASES.gold.name } : null,
      xp: xpBlock(Number(economy2.xp) || 0, 0, false)
    });
  }
  const economyRaw = result.snapshot.val();
  const { __xpGained, __levelUp, ...economy } = economyRaw;
  const cycleDay = cycleDayOf(economy.streak);
  const caseType = caseTypeForCycleDay(cycleDay);
  const vipCycleDay = isVip ? cycleDayOf(Math.floor(Number(economy.vipStreak) || 1)) : 0;
  await logLedger({
    type: "daily_claim",
    uid: user.uid,
    streak: economy.streak,
    day: today,
    cycleDay,
    caseType,
    vip: isVip,
    vipCycleDay: vipCycleDay || void 0,
    vipCaseType: isVip ? vipCycleDay >= REWARD_CYCLE_DAYS ? "trading" : "gold" : void 0,
    xpGained: __xpGained
  });
  await autoGrantPropRewards(user.uid, economy, Date.now());
  res.status(200).json({
    ok: true,
    economy,
    reward: { cycleDay, caseType, caseName: CASES[caseType].name },
    vipReward: isVip ? { cycleDay: vipCycleDay, caseType: vipCycleDay >= REWARD_CYCLE_DAYS ? "trading" : "gold", caseName: vipCycleDay >= REWARD_CYCLE_DAYS ? CASES.trading.name : CASES.gold.name } : null,
    xp: xpBlock(Number(economy.xp) || 0, Number(__xpGained) || 0, !!__levelUp)
  });
});
export {
  claim_default as default
};
