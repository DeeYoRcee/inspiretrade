import { createRequire as __cR } from 'module';
const require = __cR(import.meta.url);

// api/_src/lib/firebase.ts
import * as adminNamespace from "firebase-admin";
var admin = adminNamespace.default ?? adminNamespace;
var HttpError = class extends Error {
  constructor(status, code, message) {
    super(message || code);
    this.status = status;
    this.code = code;
  }
};
var app = null;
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
        res.status(500).json({ error: "INTERNAL", message: "Unexpected server error" });
      }
    }
  };
}
function assertPost(req) {
  if (req.method !== "POST") throw new HttpError(405, "METHOD_NOT_ALLOWED", "POST only");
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

// api/_src/wallet/withdraw.ts
var MIN_WITHDRAW = 5;
var METHODS = {
  crypto: "Crypto (USDT TRC20)"
};
var withdraw_default = handle(async (req, res) => {
  assertPost(req);
  const user = await requireUser(req);
  const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
  const amount = Math.floor(Number(body.amount) || 0);
  const method = String(body.method || "crypto");
  const details = String(body.details || "").trim().slice(0, 200);
  if (!METHODS[method]) {
    throw new HttpError(400, "INVALID_METHOD", "Withdrawals are paid out in crypto (USDT TRC20)");
  }
  if (amount < MIN_WITHDRAW) {
    throw new HttpError(400, "AMOUNT_TOO_SMALL", `Minimum withdrawal is $${MIN_WITHDRAW} (USD)`);
  }
  if (!details) {
    throw new HttpError(400, "MISSING_DETAILS", "Provide your USDT (TRC20) wallet address");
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
    status: "processing",
    at: Date.now()
  };
  await requestRef.set(request);
  await logLedger({ type: "withdraw_request", uid: user.uid, amount, method, instant: true });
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
var METHODS2 = {
  crypto: "Crypto (USDT / USD)",
  other: "Other (card / manual)"
};
var MIN_DEPOSIT = 10;
var MAX_DEPOSIT = 1e5;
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
  if (!METHODS2[method]) throw new HttpError(400, "INVALID_METHOD", "Choose a deposit method");
  if (amount < MIN_DEPOSIT) throw new HttpError(400, "AMOUNT_TOO_SMALL", `Minimum deposit is $${MIN_DEPOSIT} (USD)`);
  if (amount > MAX_DEPOSIT) throw new HttpError(400, "AMOUNT_TOO_LARGE", `Maximum deposit is $${MAX_DEPOSIT} (USD)`);
  if (details.length < 4) throw new HttpError(400, "MISSING_DETAILS", "Provide payment details (txid / contact)");
  const requestRef = rtdb().ref(`depositRequests/${user.uid}`).push();
  const request = {
    id: requestRef.key,
    uid: user.uid,
    amount,
    method,
    methodLabel: METHODS2[method],
    details,
    status: "pending",
    at: Date.now()
  };
  await requestRef.set(request);
  await logLedger({ type: "deposit_request", uid: user.uid, amount, method });
  res.status(200).json({ ok: true, request });
});

// shared/roles.ts
var PLATFORM_SETTINGS_DEFAULTS = {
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
  allowedLeverages: [10, 20, 30, 50, 100, 200, 500],
  defaultLeverage: 100,
  maxLotPerOrder: null,
  commissionPerLotUsd: 0,
  spreadMultiplier: 1,
  updatedAt: null,
  updatedBy: null
};
var num = (v, lo, hi, fallback) => {
  const n = Number(v);
  if (v == null || v === "" || !Number.isFinite(n)) return fallback;
  return Math.min(hi, Math.max(lo, n));
};
var optNum = (v, lo, hi) => {
  const n = Number(v);
  if (v == null || v === "" || !Number.isFinite(n)) return null;
  return Math.min(hi, Math.max(lo, n));
};
var KNOWN_LEVERAGES = [10, 20, 30, 50, 100, 200, 500];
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
    commissionPerLotUsd: num(raw?.commissionPerLotUsd, 0, 100, base.commissionPerLotUsd),
    spreadMultiplier: num(raw?.spreadMultiplier, 0.5, 5, base.spreadMultiplier),
    updatedAt: Date.now(),
    updatedBy: null
  };
}

// api/_src/lib/platform.ts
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
  { symbol: "XAUUSD", name: "Gold Spot / U.S. Dollar", assetClass: "metal", digits: 2, pipSize: 0.1, contractSize: 100, quote: "USD", feed: "quotes", yahoo: "GC=F", spotCode: "XAU", underlier: "spot", session: "Sun 22:00 \u2013 Fri 21:00 UTC (24/5)", tickSize: 0.01, priceBand: [1e3, 2e4], feedLabel: "gold-api spot (chart + execution) \xB7 history stooq (spot)" },
  { symbol: "XAGUSD", name: "Silver Spot / U.S. Dollar", assetClass: "metal", digits: 3, pipSize: 0.01, contractSize: 5e3, quote: "USD", feed: "quotes", yahoo: "SI=F", spotCode: "XAG", underlier: "spot", session: "Sun 22:00 \u2013 Fri 21:00 UTC (24/5)", tickSize: 1e-3, priceBand: [5, 200], feedLabel: "gold-api spot (chart + execution) \xB7 history stooq (spot)" },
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

// api/_src/trading/prices.ts
var ALL_SYMBOLS = INSTRUMENTS.map((i) => i.symbol);

// api/_src/trading/store.ts
var MAX_ACCOUNTS = 10;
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
var PROP_PURCHASE_XP = {
  5e3: 30,
  1e4: 50,
  25e3: 80,
  5e4: 150,
  1e5: 250,
  2e5: 400
};
function propXpForSize(size) {
  const xp = PROP_PURCHASE_XP[Math.round(Number(size) || 0)];
  return Number.isFinite(xp) ? xp : 0;
}
function rewardsForLevel(level) {
  const l = Math.floor(Number(level) || 0);
  if (l >= 1 && l <= 4) return { inspire: 1, gold: 0, trading: 0 };
  if (l >= 5 && l <= 9) return { inspire: 1, gold: 1, trading: 0 };
  if (l >= 10 && l <= 14) return { inspire: 1, gold: 1, trading: 1 };
  if (l >= 15 && l <= 19) return { inspire: 2, gold: 1, trading: 1 };
  if (l >= 20 && l <= 24) return { inspire: 2, gold: 2, trading: 1 };
  if (l >= 25 && l <= 29) return { inspire: 2, gold: 2, trading: 2 };
  return null;
}
var REWARD_SCHEDULE_MAX_LEVEL = 29;

// api/_src/lib/xp-server.ts
async function grantXpOnce(db2, uid, source, refKey, xp, now, log) {
  const gained = Math.max(0, Math.round(Number(xp) || 0));
  const ref = db2.ref(`economy/${uid}`);
  const result = await ref.transaction((eco) => {
    const e = eco || {};
    const grants = e.xpGrants || {};
    if (gained > 0 && grants[source]?.[refKey]) return e;
    const prevLevel = levelForXp(Number(e.xp) || 0);
    const newXp = (Number(e.xp) || 0) + gained;
    const newLevel = levelForXp(newXp);
    const levelRewards = [];
    let cases = Number(e.cases) || 0;
    let goldCases = Number(e.goldCases) || 0;
    let tradingCases = Number(e.tradingCases) || 0;
    const levelRewardMarkers = { ...grants.levelRewards || {} };
    for (let L = prevLevel + 1; L <= Math.min(newLevel, REWARD_SCHEDULE_MAX_LEVEL); L++) {
      if (levelRewardMarkers[L]) continue;
      const bundle = rewardsForLevel(L);
      if (!bundle) continue;
      cases += bundle.inspire;
      goldCases += bundle.gold;
      tradingCases += bundle.trading;
      levelRewardMarkers[L] = { at: now };
      levelRewards.push({ level: L, ...bundle });
    }
    const nextGrants = { ...grants };
    if (gained > 0) nextGrants[source] = { ...nextGrants[source] || {}, [refKey]: { xp: gained, at: now } };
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
  return out;
}

// shared/wallet.ts
var PROP_SIZES = [5e3, 1e4, 25e3, 5e4, 1e5, 2e5];
var PROP_PRICE_TABLES = {
  "2step": { 5e3: 20, 1e4: 40, 25e3: 100, 5e4: 189, 1e5: 350, 2e5: 650 },
  "1step": { 5e3: 40, 1e4: 75, 25e3: 180, 5e4: 300, 1e5: 550, 2e5: 1e3 },
  instant: { 5e3: null, 1e4: null, 25e3: null, 5e4: null, 1e5: 3e3, 2e5: null }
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
var clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
function ruleFactor(value, baseline, sensitivity, clampRange, label, skip, inverted) {
  const v = Number(value);
  if (skip || !Number.isFinite(v) || v === baseline) return { factor: 1, modifier: null };
  const delta = v - baseline;
  const raw = 1 + (inverted ? -1 : 1) * delta * sensitivity;
  const factor = clamp(raw, clampRange[0], clampRange[1]);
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
  const factor = clamp(Math.round(rawFactor * 1e4) / 1e4, TOTAL_FACTOR_CLAMP[0], TOTAL_FACTOR_CLAMP[1]);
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
function amountsMatchUsd(a, b, toleranceUsd = 0.01) {
  return Math.abs(Number(a) - Number(b)) <= toleranceUsd;
}

// api/_src/wallet/pay402-core.ts
import crypto from "crypto";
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
  const expected = crypto.createHmac("sha256", secret).update(signedContent, "utf8").digest("base64");
  const provided = String(signatureHeader);
  for (const candidate of provided.split(/[,\s]+/)) {
    const sig = candidate.trim().replace(/^v1,/, "");
    if (!sig) continue;
    const a = Buffer.from(sig, "utf8");
    const b = Buffer.from(expected, "utf8");
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) return true;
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
      reference: String(args.reference).slice(0, 64),
      description: String(args.description).slice(0, 300),
      success_url: args.successUrl,
      ...args.cancelUrl ? { cancel_url: args.cancelUrl } : {},
      metadata: args.metadata
    }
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
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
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
    throw new HttpError(res.status === 401 || res.status === 403 ? 502 : res.status, "PAYMENT_PROVIDER_ERROR", "Payment provider rejected the request");
  }
  const parsed = parseCheckoutResponse(data);
  if (!parsed.checkoutUrl) {
    throw new HttpError(502, "PAYMENT_PROVIDER_ERROR", "Payment provider returned no checkout URL");
  }
  return { checkoutUrl: parsed.checkoutUrl, providerPaymentId: parsed.paymentId };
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
    rules,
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
  await decrementAmount(
    rtdb().ref(`economy/${uid}/coins`),
    price.priceUsd,
    new HttpError(400, "INSUFFICIENT_BALANCE", `Not enough funds \u2014 this challenge costs $${price.priceUsd.toFixed(2)}`)
  );
  const opts = {
    leverage: challenge.leverage,
    rules: challenge.rules,
    challengeTypeId: challenge.challengeTypeId,
    challengeName: challenge.challengeName,
    burnAfterPayout: challenge.priceSpec.burnAfterPayout
  };
  const account = await createAccount(uid, challenge.label, challenge.size, opts);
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
    amountUsd: price.priceUsd,
    status: "paid",
    payWith: "wallet",
    burnAfterPayout: order.burnAfterPayout,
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
  const purchaseXp = propXpForSize(challenge.size);
  if (purchaseXp > 0) {
    await grantXpOnce(rtdb(), uid, "prop_purchase", order.id, purchaseXp, Date.now(), (e) => logLedger(e)).catch(() => {
    });
  } else {
    await logLedger({ type: "prop_xp_unlisted", uid, orderId: order.id, size: challenge.size }).catch(() => {
    });
  }
  return { ok: true, order, account, checkoutUrl: null };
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
  const paymentRef = rtdb().ref(`payments/${uid}`).push();
  const paymentId = paymentRef.key;
  const reference = makePaymentReference("PROP");
  const payment = {
    id: paymentId,
    uid,
    kind: "prop",
    label: challenge.label,
    size: challenge.size,
    amountUsd: price.priceUsd,
    burnAfterPayout: challenge.priceSpec.burnAfterPayout,
    challenge: { typeId: challenge.challengeTypeId, name: challenge.challengeName, rules: challenge.rules, leverage: challenge.leverage },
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
    amountUsd: price.priceUsd,
    status: "pending",
    payWith: "402pay",
    burnAfterPayout: payment.burnAfterPayout,
    reference,
    createdAt: payment.createdAt
  });
  const checkout = await createCheckout({
    amountUsd: price.priceUsd,
    reference,
    description: `InspireTrade ${challenge.label} challenge`,
    successUrl: `${APP_URL}/wallet?payment=success&ref=${encodeURIComponent(reference)}`,
    cancelUrl: `${APP_URL}/wallet?payment=cancelled`,
    metadata: { uid, paymentId }
  });
  await paymentRef.child("checkoutUrl").set(checkout.checkoutUrl);
  if (checkout.providerPaymentId) await paymentRef.child("providerPaymentId").set(checkout.providerPaymentId);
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
  return { ok: true, order, checkoutUrl: checkout.checkoutUrl, reference };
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
  return { ok: true, paymentId, checkoutUrl: checkout.checkoutUrl, reference };
}
async function settle402Event(event) {
  const db2 = rtdb();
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
    await logLedger({ type: "payment_failed", uid: payment.uid, reference: event.reference, provider: "402pay", paymentId: event.paymentId });
    return { ok: true, action: "marked-failed" };
  }
  if (event.status !== "paid") return { ok: true, action: "ignored:pending" };
  const expected = Number(payment.amountUsd);
  if (event.currency != null && event.currency !== "USD") {
    await payRef.child("status").set("mismatch");
    await payRef.child("webhookCurrency").set(event.currency);
    await payRef.child("webhookAt").set(Date.now());
    await setIndexStatus("mismatch", { webhookCurrency: event.currency });
    await logLedger({ type: "payment_currency_mismatch", uid: payment.uid, reference: event.reference, expected: "USD", received: event.currency, provider: "402pay" });
    return { ok: true, action: "currency-mismatch-parked" };
  }
  if (event.amountUsd != null && !amountsMatchUsd(event.amountUsd, expected)) {
    await payRef.child("status").set("mismatch");
    await payRef.child("webhookAmountUsd").set(event.amountUsd);
    await payRef.child("webhookAt").set(Date.now());
    if (event.overpaidUsd != null) await payRef.child("webhookOverpaidUsd").set(event.overpaidUsd);
    await setIndexStatus("mismatch", { webhookAmountUsd: event.amountUsd });
    await logLedger({ type: "payment_mismatch", uid: payment.uid, reference: event.reference, expected, received: event.amountUsd, overpaid: event.overpaidUsd ?? void 0, provider: "402pay" });
    return { ok: true, action: "mismatch-parked" };
  }
  if (payment.kind === "deposit") {
    await db2.ref(`economy/${payment.uid}/coins`).transaction((cur) => Math.round(((Number(cur) || 0) + Number(payment.amountUsd)) * 100) / 100);
    await payRef.child("status").set("paid");
    await payRef.child("settledAt").set(Date.now());
    if (event.paymentId) await payRef.child("providerPaymentId").set(event.paymentId);
    await setIndexStatus("paid", { accountId: null, providerPaymentId: event.paymentId || null });
    await logLedger({ type: "deposit_settled", uid: payment.uid, amountUsd: payment.amountUsd, reference: event.reference, provider: "402pay", providerPaymentId: event.paymentId });
    return { ok: true, action: "deposit-credited" };
  }
  if (payment.kind === "prop") {
    const ch = payment.challenge || {};
    const account = await createAccount(payment.uid, payment.label || "CHALLENGE", payment.size, {
      leverage: ch.leverage ?? null,
      rules: ch.rules ?? null,
      challengeTypeId: ch.typeId ?? null,
      challengeName: ch.name ?? null,
      burnAfterPayout: !!payment.burnAfterPayout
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
    const settleXp = propXpForSize(payment.size);
    if (settleXp > 0) {
      await grantXpOnce(db2, payment.uid, "prop_purchase", refRow.paymentId, settleXp, Date.now(), (e) => logLedger(e)).catch(() => {
      });
    } else {
      await logLedger({ type: "prop_xp_unlisted", uid: payment.uid, paymentId: refRow.paymentId, size: payment.size }).catch(() => {
      });
    }
    return { ok: true, action: "prop-created" };
  }
  return { ok: true, action: "ignored:unknown-kind" };
}

// api/_src/wallet/index.ts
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
async function guardUser(req, res, run) {
  assertPost(req);
  const user = await requireUser(req);
  const body = typeof req.body === "string" ? safeParse3(req.body) : req.body || {};
  const result = await run(user.uid, body);
  return res.status(200).json(result);
}
async function handler(req, res) {
  const action = getAction(req);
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
        return await guardUser(req, res, createDepositCheckout);
      case "order-prop":
        return await guardUser(req, res, createPropOrderWallet);
      case "order-checkout":
        return await guardUser(req, res, createPropCheckout);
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
