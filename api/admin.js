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
function bucketByDay(timestamps, days, now = Date.now()) {
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  const buckets = [];
  for (let i = days - 1; i >= 0; i--) {
    const from = start.getTime() - i * 864e5;
    buckets.push({
      day: new Date(from).toISOString().slice(5, 10),
      count: 0,
      from
    });
  }
  for (const ts of timestamps) {
    const t = Number(ts);
    if (!Number.isFinite(t)) continue;
    for (let i = 0; i < buckets.length; i++) {
      const b = buckets[i];
      const until = i + 1 < buckets.length ? buckets[i + 1].from : b.from + 864e5;
      if (t >= b.from && t < until) {
        b.count += 1;
        break;
      }
    }
  }
  return buckets.map(({ day, count }) => ({ day, count }));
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
  return null;
}
var MAX_LEVEL, STEP_CAP, ANCHOR_CUM, CUM_TABLE, FOUNDATION, PRESTIGE, LEVEL_STYLES, XP_RULES, PROP_PURCHASE_XP, PROP_PURCHASE_XP_MULTIPLIER, REWARD_SCHEDULE_MAX_LEVEL, LEVEL_TITLES, COSMETIC_MILESTONES;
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
      ["rookie", "Rookie Trader", "#f8fafc", 0, "#0f172a"],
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
      vipFirst: { xp: 500 },
      // FIRST successful VIP purchase in the lifetime
      referral: { xp: 20 }
      // per valid completed referral (once per referred user)
    };
    PROP_PURCHASE_XP = {
      5e3: 30,
      1e4: 50,
      25e3: 80,
      5e4: 150,
      1e5: 250,
      2e5: 400
    };
    PROP_PURCHASE_XP_MULTIPLIER = 1.2;
    REWARD_SCHEDULE_MAX_LEVEL = 39;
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
          const arr = await fetchJson2(`https://fapi.binance.com/fapi/v1/ticker/price`);
          for (const row of arr) {
            if (futSyms.includes(row.symbol) && Number.isFinite(+row.price)) out[row.symbol] = +row.price;
          }
        } catch (e) {
          lastErr = e;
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
    closedAt: o.closedAt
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
      { total: admin2().firestore.FieldValue.increment(o.pnl), updatedAt: o.closedAt },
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
      positionId: pos.id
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
    return { closed, filled: result.fills.length, ruleState, diag, xpCloses };
  }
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
    const quote = requireQuote(quotes, pos.symbol);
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
    const quote = requireQuote(quotes, pos.symbol);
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
    const quote = requireQuote(quotes, order.symbol);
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
      const quote = requireQuote(quotes, pos.symbol);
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
    MAX_ACCOUNTS = 20;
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
  if (out.granted && (source === "vip_first" || source === "daily" || source === "weekly")) {
    void db3.ref(`notifications/${uid}/xp_${source}_${refKey}`).update({
      category: "rewards",
      priority: "normal",
      title: `+${out.gained} XP earned`,
      body: source === "vip_first" ? "VIP activity credited to your level progress." : "Reward claim credited to your level progress.",
      url: "/profile",
      priorityFallback: void 0,
      at: now,
      readAt: null
    }).catch(() => {
    });
  }
  if (out.levelUp) {
    void db3.ref(`notifications/${uid}/levelup_${out.level}`).update({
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
    init_firebase();
    init_vip();
    FREE_PROP_LEVEL = 30;
  }
});

// api/_src/admin/gift.ts
init_firebase();
var gift_default = handle(async (req, res) => {
  assertPost(req);
  const admin3 = await requireAdmin(req);
  const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
  const coins = Math.floor(Number(body.coins) || 0);
  const cases = Math.floor(Number(body.cases) || 0);
  const goldCases = Math.floor(Number(body.goldCases) || 0);
  const tradingCases = Math.floor(Number(body.tradingCases) || 0);
  const note = String(body.note || "").slice(0, 200);
  if (coins === 0 && cases <= 0 && goldCases <= 0 && tradingCases <= 0) {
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
var grant_vip_default = handle(async (req, res) => {
  assertPost(req);
  const admin3 = await requireAdmin(req);
  const body = typeof req.body === "string" ? safeParse2(req.body) : req.body || {};
  const vip = body.vip === true || body.vip === "true";
  const PLAN_DAYS = { monthly: 30, yearly: 365 };
  const plan = String(body.plan || "").trim().slice(0, 40) || (vip ? "owner-grant" : "");
  const grantDays = PLAN_DAYS[plan] ?? 0;
  const premiumUntil = vip && grantDays > 0 ? Date.now() + grantDays * 864e5 : null;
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
    premiumPlan: vip ? plan : null,
    vip,
    premiumSince: vip ? Date.now() : null,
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
    grantDays,
    premiumUntil,
    by: admin3.email || admin3.uid
  });
  res.status(200).json({ ok: true, targetUid, vip, plan, grantDays, premiumUntil });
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
    body: action === "paid" ? `$${current.amount} payout via ${rail} has been sent${current.payoutRef ? ` \u2014 reference: ${current.payoutRef}` : ""}.` : `Your $${current.amount} withdrawal request was rejected: ${current.reason}. The full amount has been returned to your balance.`,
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
var ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function newPartnerCode() {
  let s = "";
  for (let i = 0; i < 7; i++) s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return s;
}
function shouldCreateCommission(args) {
  const { referrerUid, referrerStatus, customerUid, priceUsd, kind } = args;
  if (!referrerUid || typeof referrerUid !== "string") return { create: false, reason: "no-referrer" };
  if (referrerUid === customerUid) return { create: false, reason: "self-referral" };
  if (referrerStatus !== "approved") return { create: false, reason: referrerStatus ? `partner-${referrerStatus}` : "no-partner" };
  if (!isEligiblePurchase(kind, priceUsd)) return { create: false, reason: "ineligible-purchase" };
  const { amountUsd } = computeCommission(priceUsd);
  if (!(amountUsd > 0)) return { create: false, reason: "zero-commission" };
  return { create: true, pct: COMMISSION_PCT, amountUsd };
}
function commissionKey(source, artifactId) {
  return `${source}:${String(artifactId).slice(0, 120)}`;
}
function commissionRowId(source, artifactId) {
  const raw = commissionKey(source, artifactId);
  return crypto.createHash("sha256").update(raw).digest("hex").slice(0, 32);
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
  const decision = shouldCreateCommission({
    referrerUid,
    referrerStatus: partner?.status ?? null,
    customerUid: args.customerUid,
    priceUsd: args.priceUsd,
    kind: args.kind
  });
  if (!decision.create) return { created: false, reason: decision.reason };
  const rowId = commissionRowId(args.source, args.artifactId);
  const rowRef = db3.ref(`partnerCommissions/${rowId}`);
  const now = Date.now();
  const { pct, amountUsd } = decision;
  const token = `${now}-${Math.floor(Math.random() * 1e9)}`;
  const createTx = await rowRef.transaction((cur) => {
    if (cur) return cur;
    return {
      key: `${args.source}:${args.artifactId}`,
      partnerUid: referrerUid,
      customerUid: args.customerUid,
      source: args.source,
      artifactId: String(args.artifactId),
      paymentId: args.paymentId ?? null,
      reference: args.reference ?? null,
      providerPaymentId: args.providerPaymentId ?? null,
      orderRowId: args.orderRowId ?? null,
      kind: args.kind ?? null,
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
  const balTx = await db3.ref(`partners/${referrerUid}/balances`).transaction((cur) => {
    const b = { pending: 0, available: 0, paid: 0, reversed: 0, ...cur || {} };
    const next = Math.round((b.pending + amountUsd) * 100) / 100;
    if (!(next >= amountUsd - 1e-9)) return cur ?? b;
    return { ...b, pending: next };
  });
  await db3.ref(`partners/${referrerUid}/counters/purchases`).transaction((cur) => (Number(cur) || 0) + 1);
  await logLedger({
    type: "partner_commission",
    partnerUid: referrerUid,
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
      kind: ch.kind ?? null,
      paymentId: current.orderId || null,
      reference: current.reference || null,
      orderRowId: current.orderId || null
    }).catch((e) => {
      void logLedger({ type: "partner_commission_error", source: "p2p", paymentId: id, detail: String(e?.message || e).slice(0, 200) });
    });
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
    const [pend, appr] = await Promise.all([
      fdb.collectionGroup("payouts").where("status", "==", "pending").limit(100).get(),
      fdb.collectionGroup("payouts").where("status", "==", "approved").limit(100).get()
    ]).catch((e) => {
      throw indexReadyError(e);
    });
    const rows = [];
    const seenUid = /* @__PURE__ */ new Set();
    const profiles = {};
    for (const d of [...pend.docs, ...appr.docs]) {
      const v = d.data();
      const row = { payoutId: d.id, ...v };
      rows.push(row);
      if (v.uid && !seenUid.has(v.uid)) seenUid.add(v.uid);
    }
    await Promise.all([...seenUid].map(async (uid2) => {
      try {
        const u = await fdb.collection("users").doc(uid2).get();
        profiles[uid2] = { email: u.get("email") || null, name: u.get("displayName") || null };
      } catch {
        profiles[uid2] = { email: null, name: null };
      }
    }));
    rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const payload = { ok: true, asOf: Date.now(), payouts: rows.slice(0, 100).map((r) => ({ ...r, trader: profiles[r.uid] || null })) };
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
        if (acc.burnAfterPayout) patch.status = "payout_burned";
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
    const name = u.get("displayName") || "Trader";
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
  const dataUrl = (await rtdb().ref(`publicMedia/${id}`).once("value")).val();
  if (typeof dataUrl !== "string") return res.status(404).json({ ok: false, error: "NOT_FOUND" });
  const m = DATAURL_RE.exec(dataUrl);
  if (!m) return res.status(500).json({ ok: false, error: "CORRUPT" });
  const buf = Buffer.from(m[2].replace(/\s+/g, ""), "base64");
  res.setHeader("Content-Type", m[1]);
  res.setHeader("Content-Length", String(buf.length));
  res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  res.status(200).send(buf);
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
  // --- P181 — RINGS (owner): a second cosmetics family living INSIDE the
  //     Frames area as its own "Rings" section. Rings are premium circular
  //     avatar rings rendered by the SAME ProfileFrame "ring" variant — the
  //     visual identity comes entirely from these CSS values (gradients only,
  //     no images), matching the brand: deep blacks + electric blue #1677FF.
  //     Equip/gates ride the unchanged frame pipeline (frames/<uid>,
  //     /api/admin frame-equip) — the exclusive CEO ring is server-gated to
  //     super_admin exactly like the CEO frame.
  {
    id: "ring-crystal-bloom",
    rarity: "rare",
    name: "Crystal Bloom",
    kind: "ring",
    desc: "Faceted ice-blue crystal ring \u2014 layered conic facets over deep navy with a slow light sweep.",
    ring: "conic-gradient(from 0deg, #e0f2fe 0deg 20deg, #38bdf8 20deg 45deg, #0c4a6e 45deg 60deg, #7dd3fc 60deg 90deg, #1677ff 90deg 115deg, #082f49 115deg 135deg, #bae6fd 135deg 165deg, #1d4ed8 165deg 190deg, #e0f2fe 190deg 215deg, #0ea5e9 215deg 240deg, #0c4a6e 240deg 260deg, #93c5fd 260deg 290deg, #1677ff 290deg 315deg, #072a44 315deg 335deg, #7dd3fc 335deg 360deg)",
    innerRing: "conic-gradient(from 90deg, #e0f2fe 0%, #1e3a8a 25%, #bae6fd 50%, #0c4a6e 75%, #e0f2fe 100%)",
    edge: "#041220",
    glow: "rgba(22, 119, 255, 0.38)",
    shimmer: true,
    labelText: "#bae6fd",
    labelBorder: "rgba(56, 189, 248, 0.6)",
    corners: ""
  },
  {
    id: "ring-sapphire-crown",
    rarity: "epic",
    name: "Sapphire Crown",
    kind: "ring",
    desc: "Deep sapphire gem segments framed by polished silver \u2014 a regal crown of blue crystals.",
    ring: "conic-gradient(from 15deg, #f1f5f9 0deg 14deg, #64748b 14deg 26deg, #2563eb 26deg 52deg, #1e3a8a 52deg 64deg, #dbeafe 64deg 78deg, #3b82f6 78deg 104deg, #172554 104deg 118deg, #e2e8f0 118deg 132deg, #1d4ed8 132deg 158deg, #0b1c46 158deg 172deg, #cbd5e1 172deg 186deg, #2563eb 186deg 212deg, #101c3f 212deg 226deg, #f1f5f9 226deg 240deg, #1e40af 240deg 266deg, #0b1c46 266deg 280deg, #e2e8f0 280deg 294deg, #3b82f6 294deg 320deg, #172554 320deg 334deg, #cbd5e1 334deg 348deg, #2563eb 348deg 360deg)",
    innerRing: "conic-gradient(from 45deg, #f1f5f9 0%, #1e3a8a 30%, #dbeafe 55%, #172554 80%, #f1f5f9 100%)",
    edge: "#050a18",
    glow: "rgba(59, 130, 246, 0.34)",
    labelText: "#bfdbfe",
    labelBorder: "rgba(96, 165, 250, 0.6)",
    corners: ""
  },
  {
    id: "ring-emperor-gold",
    rarity: "legendary",
    name: "Emperor Gold",
    kind: "ring",
    desc: "Royal gold bezel holding sapphire crystal gems \u2014 the emperor's crown ring.",
    ring: "conic-gradient(from 0deg, #fff7cf 0deg 12deg, #d4af37 12deg 24deg, #8a6a1f 24deg 36deg, #f6e2a0 36deg 48deg, #b8860b 48deg 60deg, #2563eb 60deg 84deg, #1e3a8a 84deg 96deg, #fde68a 96deg 108deg, #d4af37 108deg 126deg, #6b5313 126deg 138deg, #fff7cf 138deg 150deg, #d4af37 150deg 162deg, #8a6a1f 162deg 174deg, #f6e2a0 174deg 186deg, #b8860b 186deg 198deg, #3b82f6 198deg 222deg, #172554 222deg 234deg, #fde68a 234deg 246deg, #d4af37 246deg 264deg, #6b5313 264deg 276deg, #fff7cf 276deg 288deg, #d4af37 288deg 300deg, #8a6a1f 300deg 312deg, #f6e2a0 312deg 324deg, #b8860b 324deg 336deg, #1e40af 336deg 354deg, #172554 354deg 360deg)",
    innerRing: "conic-gradient(from 60deg, #fde68a 0%, #8a6a1f 30%, #fff3c4 55%, #a5791c 80%, #fde68a 100%)",
    edge: "#160f02",
    glow: "rgba(250, 204, 21, 0.4)",
    labelText: "#ffd66b",
    labelBorder: "rgba(255, 214, 107, 0.65)",
    corners: ""
  },
  {
    id: "ring-neon-pulse",
    rarity: "common",
    name: "Neon Pulse",
    kind: "ring",
    desc: "Brushed dark steel split by a pulsing electric-blue neon line \u2014 the terminal aesthetic.",
    ring: "conic-gradient(from 0deg, #1f2937 0deg 40deg, #1677ff 40deg 52deg, #1f2937 52deg 90deg, #60a5fa 90deg 100deg, #1f2937 100deg 140deg, #1677ff 140deg 152deg, #111827 152deg 190deg, #60a5fa 190deg 200deg, #1f2937 200deg 240deg, #1677ff 240deg 252deg, #111827 252deg 290deg, #60a5fa 290deg 300deg, #1f2937 300deg 340deg, #1677ff 340deg 352deg, #1f2937 352deg 360deg)",
    innerRing: "conic-gradient(from 180deg, #374151 0%, #111827 30%, #4b5563 55%, #0b0f1a 80%, #374151 100%)",
    edge: "#04070d",
    glow: "rgba(22, 119, 255, 0.45)",
    labelText: "#93c5fd",
    labelBorder: "rgba(22, 119, 255, 0.65)",
    corners: ""
  },
  //     CEO SIGNET — the exclusive ring: only the CEO account (super_admin,
  //     server-enforced via the same exclusive gate as the CEO frame).
  {
    id: "ring-ceo-signet",
    rarity: "exclusive",
    name: "CEO Signet",
    kind: "ring",
    desc: "The CEO's exclusive signet ring \u2014 engraved 24k gold over black graphite with an electric-blue crystal core and a slow champagne gleam. Exclusive to the platform's CEO account.",
    ring: "repeating-conic-gradient(from 0deg, rgba(255, 243, 199, 0.14) 0deg 2deg, rgba(52, 38, 6, 0.32) 2deg 4deg), conic-gradient(from 0deg, #fff7cf 0deg 14deg, #d4af37 14deg 28deg, #0b0b0d 28deg 46deg, #f6e2a0 46deg 60deg, #d4af37 60deg 74deg, #4a3a10 74deg 92deg, #1677ff 92deg 112deg, #60a5fa 112deg 122deg, #0b0b0d 122deg 140deg, #facc15 140deg 154deg, #7c611c 154deg 172deg, #fde68a 172deg 186deg, #d4af37 186deg 200deg, #0b0b0d 200deg 218deg, #1677ff 218deg 238deg, #93c5fd 238deg 248deg, #14120c 248deg 266deg, #f6e2a0 266deg 280deg, #d4af37 280deg 294deg, #6b5313 294deg 312deg, #fff7cf 312deg 326deg, #1e3a8a 326deg 344deg, #60a5fa 344deg 354deg, #fff7cf 354deg 360deg)",
    innerRing: "conic-gradient(from 60deg, #2b2b30 0%, #0b0b0d 25%, #3d3524 50%, #0b0b0d 75%, #2b2b30 100%)",
    innerRing2: "conic-gradient(from 30deg, #fde68a 0%, #1e3a8a 25%, #60a5fa 45%, #8a6a1f 70%, #fde68a 100%)",
    edge: "#120f08",
    glow: "rgba(250, 204, 21, 0.42)",
    shimmer: true,
    labelText: "#ffd66b",
    labelBorder: "rgba(255, 214, 107, 0.65)",
    corners: "",
    exclusive: true
  },
  // ═══════════ P184 (owner) — LIFETIME PROFIT PRESTIGE COLLECTION ═══════════
  //     Three tiers — Elite / Sovereign / Mythic — each granting one TITLE,
  //     one FRAME and one RING at once (server-gated by the prestige grant
  //     marker; see shared/prestige.ts + api/_src/lib/prestige.ts). Every
  //     tier has its own original shape, materials and visual language.
  {
    id: "frame-prestige-elite",
    name: "Elite Aegis",
    prestige: "elite",
    rarity: "epic",
    desc: "Polished platinum bezel with brushed-silver inner rails and a sapphire edge \u2014 precise, restrained, earned.",
    ring: "linear-gradient(135deg, #f8fafc 0%, #cbd5e1 22%, #64748b 48%, #e2e8f0 62%, #475569 85%, #94a3b8 100%)",
    innerRing: "linear-gradient(135deg, #e2e8f0 0%, #94a3b8 30%, #f1f5f9 55%, #64748b 80%, #e2e8f0 100%)",
    edge: "#1e3a8a",
    glow: "rgba(96, 165, 250, 0.45)",
    labelText: "#dbeafe",
    labelBorder: "rgba(96, 165, 250, 0.65)",
    corners: "#93c5fd",
    innerRing2: "linear-gradient(90deg, #bfdbfe 0%, #1e3a8a 30%, #dbeafe 60%, #1e40af 100%)",
    shimmer: true
  },
  {
    id: "frame-prestige-sovereign",
    name: "Sovereign Sanctum",
    prestige: "sovereign",
    rarity: "legendary",
    desc: "Rich gold plates over a dark titanium core \u2014 layered regal geometry with double crown rails.",
    ring: "linear-gradient(135deg, #fde68a 0%, #d4af37 20%, #6b5313 40%, #f6e2a0 55%, #3d3d44 68%, #d4af37 82%, #8a6a1f 100%)",
    innerRing: "linear-gradient(135deg, #4a4a52 0%, #d4af37 25%, #1f1f24 50%, #f6e2a0 75%, #4a4a52 100%)",
    innerRing2: "linear-gradient(90deg, #fde68a 0%, #8a6a1f 30%, #fff7cf 60%, #b8860b 100%)",
    edge: "#160f02",
    glow: "rgba(250, 204, 21, 0.42)",
    labelText: "#ffd66b",
    labelBorder: "rgba(255, 214, 107, 0.7)",
    corners: "#facc15",
    shimmer: true
  },
  {
    id: "frame-prestige-mythic",
    name: "Mythic Obelisk",
    prestige: "mythic",
    rarity: "exclusive",
    desc: "Obsidian slab veined with luminous crystal, edged in chrome and live electric blue \u2014 the rarest frame on the platform.",
    ring: "linear-gradient(135deg, #0b0b0d 0%, #2b2b33 18%, #67e8f9 30%, #0b0b0d 45%, #e0f2fe 52%, #0b0b0d 62%, #22d3ee 74%, #1c1917 88%, #38bdf8 100%)",
    innerRing: "linear-gradient(135deg, #0ea5e9 0%, #0b0b0d 30%, #a5f3fc 55%, #0b0b0d 78%, #0ea5e9 100%)",
    innerRing2: "linear-gradient(90deg, #67e8f9 0%, #164e63 35%, #e0f2fe 65%, #0e7490 100%)",
    edge: "#67e8f9",
    glow: "rgba(34, 211, 238, 0.5)",
    labelText: "#a5f3fc",
    labelBorder: "rgba(34, 211, 238, 0.7)",
    corners: "#22d3ee",
    shimmer: true
  },
  {
    id: "ring-prestige-elite",
    name: "Elite Halo",
    kind: "ring",
    prestige: "elite",
    rarity: "epic",
    desc: "A refined platinum halo \u2014 twin silver bands, four sapphire studs and a quiet blue energy line.",
    ring: "conic-gradient(from 0deg, #f8fafc 0deg 40deg, #94a3b8 40deg 80deg, #e2e8f0 80deg 130deg, #475569 130deg 170deg, #cbd5e1 170deg 220deg, #64748b 220deg 260deg, #f1f5f9 260deg 310deg, #94a3b8 310deg 360deg)",
    innerRing: "conic-gradient(from 90deg, #e2e8f0 0%, #475569 25%, #f1f5f9 50%, #334155 75%, #e2e8f0 100%)",
    edge: "#0f1c3d",
    glow: "rgba(96, 165, 250, 0.4)",
    labelText: "#dbeafe",
    labelBorder: "rgba(96, 165, 250, 0.6)",
    corners: ""
  },
  {
    id: "ring-prestige-sovereign",
    name: "Sovereign Orbit",
    kind: "ring",
    prestige: "sovereign",
    rarity: "legendary",
    desc: "A layered gold-and-titanium orbit \u2014 chunky crowned bezel, laurel plates and warm royal gleam.",
    ring: "conic-gradient(from 0deg, #fde68a 0deg 14deg, #b8860b 14deg 30deg, #3d3d44 30deg 52deg, #d4af37 52deg 70deg, #f6e2a0 70deg 84deg, #4a3a10 84deg 104deg, #d4af37 104deg 128deg, #6b5313 128deg 142deg, #fde68a 142deg 160deg, #8a6a1f 160deg 184deg, #2b2b30 184deg 206deg, #fff7cf 206deg 220deg, #d4af37 220deg 246deg, #4a3a10 246deg 262deg, #f6e2a0 262deg 284deg, #b8860b 284deg 304deg, #3d3d44 304deg 326deg, #fde68a 326deg 344deg, #d4af37 344deg 360deg)",
    innerRing: "conic-gradient(from 45deg, #f6e2a0 0%, #4a4a52 25%, #d4af37 50%, #1f1f24 75%, #f6e2a0 100%)",
    edge: "#160f02",
    glow: "rgba(250, 204, 21, 0.42)",
    labelText: "#ffd66b",
    labelBorder: "rgba(255, 214, 107, 0.65)",
    corners: ""
  },
  {
    id: "ring-prestige-mythic",
    name: "Mythic Halo",
    kind: "ring",
    prestige: "mythic",
    rarity: "exclusive",
    desc: "An obsidian halo cut with luminous crystal facets, wrapped in chrome and live electric energy \u2014 the ultimate prestige ring.",
    ring: "repeating-conic-gradient(from 0deg, rgba(103, 232, 249, 0.16) 0deg 3deg, rgba(11, 11, 13, 0.5) 3deg 6deg), conic-gradient(from 0deg, #0b0b0d 0deg 24deg, #22d3ee 24deg 36deg, #0b0b0d 36deg 60deg, #a5f3fc 60deg 70deg, #1c1917 70deg 96deg, #67e8f9 96deg 108deg, #0b0b0d 108deg 132deg, #38bdf8 132deg 144deg, #18181b 144deg 170deg, #e0f2fe 170deg 180deg, #0b0b0d 180deg 206deg, #0ea5e9 206deg 218deg, #1c1917 218deg 244deg, #a5f3fc 244deg 254deg, #0b0b0d 254deg 278deg, #22d3ee 278deg 290deg, #18181b 290deg 316deg, #67e8f9 316deg 328deg, #0b0b0d 328deg 352deg, #38bdf8 352deg 360deg)",
    innerRing: "conic-gradient(from 60deg, #164e63 0%, #0b0b0d 22%, #67e8f9 40%, #0b0b0d 58%, #0ea5e9 76%, #164e63 100%)",
    innerRing2: "conic-gradient(from 30deg, #a5f3fc 0%, #1e3a8a 25%, #67e8f9 50%, #083344 75%, #a5f3fc 100%)",
    edge: "#67e8f9",
    glow: "rgba(34, 211, 238, 0.55)",
    labelText: "#a5f3fc",
    labelBorder: "rgba(34, 211, 238, 0.7)",
    corners: "",
    shimmer: true
  }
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
init_prices();
init_terminal();
init_trading_engine();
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
async function analytics(admin3, role) {
  assertRole(role, "analytics.read");
  const now = Date.now();
  const d30 = 30 * 864e5;
  const users = await fetchAuthUsers();
  void flagNewUsers(users);
  const creationTimes = users.map((u) => new Date(u.metadata?.creationTime || 0).getTime());
  const lastSignIns = users.map((u) => u.metadata?.lastSignInTime ? new Date(u.metadata.lastSignInTime).getTime() : 0);
  const accSnap = await db2().collectionGroup("accounts").limit(500).get();
  const accounts = accSnap.docs.map((d) => d.data() || {});
  const challenges = accounts.filter((a) => a.type === "CHALLENGE");
  const tradesSnap = await db2().collectionGroup("trades").limit(3e3).get();
  const trades = tradesSnap.docs.map((d) => d.data() || {});
  const tradeTimes = trades.map((t) => Number(t.closedAt) || 0);
  const convSymbols = ["USDJPY", "USDCHF", "USDCAD", "EURUSD", "GBPUSD"];
  const convQuotes = await getQuotes(convSymbols);
  const convPrices = {};
  for (const [sym, q] of Object.entries(convQuotes)) convPrices[sym] = q.mid;
  const volume = trades.reduce((sum, t) => {
    const spec = getInstrument(String(t.symbol || ""));
    if (!spec) return sum;
    const notional = (Number(t.lots) || 0) * spec.contractSize * (Number(t.entry) || 0);
    return sum + notional * (convQuoteToUsd(spec.quote, convPrices) || 1);
  }, 0);
  const posSnap = await db2().collectionGroup("positions").limit(1e3).get();
  return {
    users: {
      total: users.length,
      new30d: creationTimes.filter((t) => now - t < d30).length,
      active30d: lastSignIns.filter((t) => t && now - t < d30).length,
      suspended: users.filter((u) => u.disabled).length,
      registrationsByDay: bucketByDay(creationTimes.filter((t) => now - t < d30), 30, now)
    },
    accounts: {
      total: accounts.length,
      demo: accounts.filter((a) => a.type !== "CHALLENGE").length,
      challenge: challenges.length,
      challengeActive: challenges.filter((a) => a.status === "active" && !a.adminSuspended).length,
      challengePassed: challenges.filter((a) => a.status === "passed").length,
      challengeFailed: challenges.filter((a) => a.status === "failed").length,
      challengeSuspended: challenges.filter((a) => a.adminSuspended).length
    },
    trading: {
      closedTrades: trades.length,
      openPositions: posSnap.size,
      volumeUsd: Math.round(volume)
    },
    activity: { tradesByDay: bucketByDay(tradeTimes.filter((t) => t && now - t < d30), 30, now) }
  };
}
async function liveMonitor(admin3, role) {
  assertRole(role, "monitor.read");
  const accSnap = await db2().collectionGroup("accounts").limit(300).get();
  const names = await traderNames();
  const flagged = [];
  const exposure = {};
  const candidates = [];
  for (const doc of accSnap.docs) {
    const uid = doc.ref.parent.parent?.id;
    const a = doc.data() || {};
    if (!uid) continue;
    const openCount = a.metrics?.openCount || 0;
    if (openCount > 0) candidates.push({ uid, aid: doc.id, data: a });
  }
  const cap = candidates.slice(0, 50);
  const posSnaps = await Promise.all(cap.map((c) => db2().collection(`users/${c.uid}/accounts/${c.aid}/positions`).get()));
  const symbolSet = /* @__PURE__ */ new Set();
  for (const ps of posSnaps) for (const d of ps.docs) symbolSet.add(String(d.data()?.symbol || ""));
  const symbols = [...symbolSet].filter(Boolean);
  const quotes = symbols.length ? await getQuotes(symbols) : {};
  const prices = {};
  for (const [sym, q] of Object.entries(quotes)) prices[sym] = q.mid;
  const recentTrades = [];
  for (let i = 0; i < cap.length; i++) {
    const { uid, aid, data: a } = cap[i];
    const positions = posSnaps[i].docs.map((d) => {
      const p = d.data() || {};
      const spec = getInstrument(String(p.symbol || ""));
      const notional = spec ? (Number(p.lots) || 0) * spec.contractSize * (Number(p.entry) || 0) * (convQuoteToUsd(spec.quote, prices) || 1) : 0;
      return { id: d.id, symbol: p.symbol, side: p.side, lots: p.lots, entry: p.entry, sl: p.sl ?? null, tp: p.tp ?? null, openedAt: p.openedAt, notionalUsd: Math.round(notional) };
    });
    for (const p of positions) {
      const e = exposure[p.symbol] || { lots: 0, notional: 0 };
      e.lots += p.lots || 0;
      e.notional += p.notionalUsd || 0;
      exposure[p.symbol] = e;
    }
    const starting = Number(a.startingBalance) || 0;
    const balance = Number(a.balance) || 0;
    const equity = Number(a.metrics?.equity) || balance;
    const rules = a.rules || null;
    const flags = [];
    if (rules?.maxDrawdownPct && starting > 0 && (balance - starting) / starting <= -(0.6 * rules.maxDrawdownPct) / 100) flags.push("risk");
    if (positions.length >= 10) flags.push("heavy_book");
    const notionalSum = positions.reduce((s, p) => s + p.notionalUsd, 0);
    if (equity > 0 && notionalSum > 5 * equity) flags.push("high_exposure");
    if (a.adminSuspended) flags.push("suspended");
    if (a.status === "failed") flags.push("failed");
    flagged.push({
      uid,
      aid,
      traderName: names[uid] ? `@${names[uid]}` : `trader ${uid.slice(0, 6)}`,
      label: a.label || "DEMO",
      type: a.type || "DEMO",
      challengeName: a.challengeName ?? null,
      balance,
      startingBalance: starting,
      equity,
      floatingPnl: Number(a.metrics?.floatingPnl) || 0,
      status: a.status || "active",
      adminSuspended: !!a.adminSuspended,
      rules,
      flags,
      positions
    });
    const ts = await db2().collection(`users/${uid}/accounts/${aid}/trades`).orderBy("closedAt", "desc").limit(5).get();
    for (const d of ts.docs) {
      const t = d.data() || {};
      recentTrades.push({ uid, aid, traderName: names[uid] ? `@${names[uid]}` : uid.slice(0, 6), id: d.id, ...t });
    }
  }
  recentTrades.sort((a, b) => (b.closedAt || 0) - (a.closedAt || 0));
  return {
    accounts: flagged,
    exposure: Object.entries(exposure).map(([symbol, e]) => ({ symbol, lots: Math.round(e.lots * 100) / 100, notionalUsd: Math.round(e.notional) })).sort((a, b) => b.notionalUsd - a.notionalUsd),
    recentTrades: recentTrades.slice(0, 30),
    openAccounts: candidates.length
  };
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
        success_url: `${process.env.APP_URL || "https://inspiretrade.site"}/wallet?payment=probe`,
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
        success_url: "https://inspiretrade.site/wallet?payment=probe",
        cancel_url: "https://inspiretrade.site/wallet?payment=probe",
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
        await logLedger({ type: `partner_withdrawal_${settled.status}`, uid, requestId: wid, amount: amount2, resumed: true });
        return res.status(200).json({ ok: true, status: settled.status, resumed: true });
      }
      const amount = Math.round(Number(after.amount) * 100) / 100;
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new HttpError(400, "BAD_AMOUNT", "Withdrawal row carries an invalid amount");
      }
      const moved = await settleBalanceMove(db3, uid, wid, act, amount);
      if (!moved) throw new HttpError(503, "SETTLEMENT_RETRY", "Settlement unfinished \u2014 retry in a moment");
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
  "analytics": { GET: true, run: (_q, res, a, r) => analytics(a, r).then((x) => res.json(x)) },
  "live-monitor": { GET: true, run: (_q, res, a, r) => liveMonitor(a, r).then((x) => res.json(x)) },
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
