import { createRequire as __cR } from 'module';
const require = __cR(import.meta.url);
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res) => function __init() {
  return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
};

// shared/roles.ts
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
    payments: {
      // boolean, OFF by default — only an explicit admin patch can flip the
      // emergency switch; a malformed patch can never disable a rail by
      // accident. (The retired `rampexEnabled` field is simply ignored.)
      rampexEmergencyOff: raw?.payments?.rampexEmergencyOff === void 0 ? base.payments.rampexEmergencyOff : raw.payments.rampexEmergencyOff === true
    },
    updatedAt: Date.now(),
    updatedBy: null
  };
}
var PLATFORM_SETTINGS_DEFAULTS, num, optNum, KNOWN_LEVERAGES;
var init_roles = __esm({
  "shared/roles.ts"() {
    "use strict";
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
      payments: { rampexEmergencyOff: false },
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
var init_owner = __esm({
  "shared/owner.ts"() {
    "use strict";
    init_roles();
  }
});

// api/_src/lib/firebase.ts
import * as adminNamespace from "firebase-admin";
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
function rtdb() {
  ensureApp();
  return admin.database();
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
        try {
          await rtdb().ref("ledger").push({
            type: "api_unexpected_error",
            path: String(req?.url || "").slice(0, 120),
            message: String(err?.message || err).slice(0, 300),
            stack: String(err?.stack || "").slice(0, 600),
            at: Date.now()
          });
        } catch {
        }
        res.status(500).json({ error: "INTERNAL", message: "Unexpected server error" });
      }
    }
  };
}
function assertPost(req) {
  if (req.method !== "POST") throw new HttpError(405, "METHOD_NOT_ALLOWED", "POST only");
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

// api/_src/lib/vip.ts
function isVipActive(p) {
  if (!p) return false;
  if (p.ceo === true) return true;
  if (p.isPremium !== true) return false;
  const until = typeof p.premiumUntil === "number" ? p.premiumUntil : 0;
  return until === 0 || until > Date.now();
}

// api/_src/trading/store.ts
init_firebase();

// api/_src/lib/platform.ts
init_firebase();
init_roles();
var cache = null;
var CACHE_MS = 6e4;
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

// shared/terminal.ts
var INSTRUMENTS = [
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
var VISIBLE_INSTRUMENTS = INSTRUMENTS.filter((i) => !i.hidden);
function getInstrument(symbol) {
  return INSTRUMENTS.find((i) => i.symbol === symbol.toUpperCase());
}
var SPOT_PRICE_BANDS = {
  XAU: getInstrument("XAUUSD")?.priceBand ?? [1e3, 2e4],
  XAG: getInstrument("XAGUSD")?.priceBand ?? [5, 200]
};

// shared/sessions.ts
var SESSIONS = [
  { id: "sydney", city: "Sydney", tz: "Australia/Sydney", flag: "\u{1F1E6}\u{1F1FA}", openMin: 7 * 60, closeMin: 16 * 60 },
  { id: "tokyo", city: "Tokyo", tz: "Asia/Tokyo", flag: "\u{1F1EF}\u{1F1F5}", openMin: 9 * 60, closeMin: 18 * 60 },
  { id: "london", city: "London", tz: "Europe/London", flag: "\u{1F1EC}\u{1F1E7}", openMin: 8 * 60, closeMin: 17 * 60 },
  { id: "newyork", city: "New York", tz: "America/New_York", flag: "\u{1F1FA}\u{1F1F8}", openMin: 8 * 60, closeMin: 17 * 60 }
];

// shared/market-hours.ts
var EARLY_CLOSES = {
  XAUUSD: { "2026-11-26": 13 * 60 + 30, "2026-11-27": 13 * 60 + 30 },
  XAGUSD: { "2026-11-26": 13 * 60 + 30, "2026-11-27": 13 * 60 + 30 }
};
var FX_OPEN_MIN = 17 * 60;
var FX_CLOSE_MIN = 17 * 60;
var METAL_OPEN_MIN = 18 * 60;
var METAL_BREAK_FROM = 17 * 60;
var METAL_BREAK_TO = 18 * 60;
var INDEX_SESSIONS = {
  NAS100: { tz: "America/New_York", fromMin: 9 * 60 + 30, toMin: 16 * 60 },
  US30: { tz: "America/New_York", fromMin: 9 * 60 + 30, toMin: 16 * 60 },
  SPX500: { tz: "America/New_York", fromMin: 9 * 60 + 30, toMin: 16 * 60 },
  GER40: { tz: "Europe/Berlin", fromMin: 9 * 60, toMin: 17 * 60 + 30 },
  UK100: { tz: "Europe/London", fromMin: 8 * 60, toMin: 16 * 60 + 30 }
};

// shared/trading-engine.ts
var DEFAULT_LEVERAGE = 100;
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
function floatingPnlUsd(pos, q, prices) {
  const spec = getInstrument(pos.symbol);
  if (!spec) return 0;
  return positionPnlUsd(spec, pos.side, pos.lots, pos.entry, exitPriceFor(pos.side, q), prices);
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
  const r2 = (x) => Math.round(x * 100) / 100;
  return {
    balance: r2(balance),
    floatingPnl: r2(floating),
    equity: r2(equity),
    usedMargin: r2(used),
    freeMargin: r2(equity - used),
    marginLevel: used > 0 ? r2(equity / used * 100) : null,
    openCount
  };
}
function dayKey(ts = Date.now()) {
  return new Date(ts).toISOString().slice(0, 10);
}
var DEFAULT_PROP_RULES = {
  dailyLossLimitPct: 5,
  maxDrawdownPct: 10,
  profitTargetPct: 10,
  minTradingDays: 3,
  maxLotsTotal: 10,
  maxLotsPerOrder: 5,
  maxOpenPositions: 10,
  maxTradingDays: 30
};

// api/_src/trading/price-crypto.ts
var SPOT_HOSTS = ["api.binance.com", "data-api.binance.vision"];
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

// api/_src/trading/prices.ts
var cryptoPrices = createCryptoPriceService(fetchJson);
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
var ALL_SYMBOLS = INSTRUMENTS.map((i) => i.symbol);

// api/_src/lib/mail.ts
init_firebase();

// api/_src/trading/store.ts
var MAX_ACCOUNTS = 20;
var ALLOWED_LEVERAGES = [10, 20, 30, 50, 100, 200, 500];
var db = () => firestore();
var accountsCol = (uid) => db().collection("users").doc(uid).collection("accounts");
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

// api/_src/wallet/pay402-core.ts
import crypto from "crypto";
function makePaymentReference(prefix) {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
}
var CARD_PROBE_TTL_MS = 10 * 60 * 1e3;

// shared/xp.ts
var MAX_LEVEL = 1e3;
var STEP_CAP = 5e4;
var ANCHOR_CUM = {
  1: 100,
  2: 220,
  3: 360,
  9: 1620,
  26: 13280,
  29: 17420
};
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
var CUM_TABLE = buildCumTable();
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
var FOUNDATION = [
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
var PRESTIGE = [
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
var LEVEL_STYLES = buildTiers();
function levelStyleFor(level) {
  const l = Math.max(0, Math.min(MAX_LEVEL, Math.floor(level)));
  let style = LEVEL_STYLES[0];
  for (const s of LEVEL_STYLES) if (l >= s.minLevel) style = s;
  return style;
}
var XP_RULES = {
  dailyClaim: { xp: 10 },
  // daily login claim — +10 XP once per calendar day
  caseOpen: { inspire: 15, gold: 25, trading: 40 },
  // per successful case opening
  vipFirst: { xp: 500 },
  // FIRST successful VIP purchase in the lifetime
  referral: { xp: 20 }
  // per valid completed referral (once per referred user)
};
var LEVEL_TITLES = [
  { id: "rookie", level: 10, name: "Rookie", frame: "rookie" },
  { id: "contender", level: 20, name: "Contender", frame: "contender" },
  { id: "apex", level: 30, name: "Apex", frame: "apex" },
  { id: "expert", level: 40, name: "Expert", frame: "expert" },
  { id: "pro", level: 50, name: "Pro", frame: "pro" }
];
function levelTitleById(id) {
  return LEVEL_TITLES.find((t) => t.id === id);
}
var COSMETIC_MILESTONES = LEVEL_TITLES.map((t) => t.level);

// api/_src/rewards/claim.ts
var AUTO_PROP_REWARDS = [
  { id: "prop5000", minLevel: 20, weekly: false, label: "2-Step $5,000", size: 5e3, ledger: "reward_prop5000_granted" },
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
      rules: { ...DEFAULT_PROP_RULES },
      challengeName: def.weekly ? `Weekly Reward \u2014 ${def.label}` : `Level-20 Reward \u2014 ${def.label}`,
      burnAfterPayout: true,
      orderId: null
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
      note: def.weekly ? `weekly reward (auto-granted, ${scopedId})` : "level-20 reward (auto-granted)"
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
  if (action === "title-equip") {
    const user2 = await requireUser(req);
    const titleId = String(body?.titleId || "");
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
    const gainedXp = XP_RULES.dailyClaim.xp;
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
      xpGrants: { ...eco.xpGrants || {}, daily: { ...eco.xpGrants?.daily || {}, [today]: { xp: gainedXp, at: now, day: today } } },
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
