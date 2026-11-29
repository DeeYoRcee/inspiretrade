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
var LEVEL_STYLES = [
  { id: "white", name: "Rookie", color: "#e2e8f0", minLevel: 0 },
  { id: "red", name: "Red Trader", color: "#ef4444", minLevel: 9 },
  { id: "amber", name: "Gold Trader", color: "#f59e0b", minLevel: 24 },
  { id: "violet", name: "Elite", color: "#a855f7", minLevel: 50 },
  { id: "cyan", name: "Legend", color: "#22d3ee", minLevel: 100 },
  { id: "black", name: "Mythic", color: "#fbbf24", minLevel: 500 }
];
function levelStyleFor(level) {
  const l = Math.max(0, Math.min(MAX_LEVEL, Math.floor(level)));
  let style = LEVEL_STYLES[0];
  for (const s of LEVEL_STYLES) if (l >= s.minLevel) style = s;
  return style;
}
var XP_RULES = {
  journal: { xp: 15, dailyCap: 10 },
  // per journal entry (trade documented)
  replay: { xp: 20, dailyCap: 5 },
  // per finished replay session
  backtest: { xp: 20, dailyCap: 5 },
  // per saved backtest
  dailyClaim: { xp: 10 },
  // daily login claim — +10 XP once per calendar day
  caseOpen: { inspire: 15, gold: 25, trading: 40 },
  // per successful case opening
  vipFirst: { xp: 500 },
  // FIRST successful VIP purchase in the lifetime
  referral: { xp: 20 },
  // per valid completed referral (once per referred user)
  weeklyBonus: { xp: 100, minDays: 5 }
  // ≥5 distinct days with journal XP this week
};
var LEVEL_REWARDS = [
  { id: "prop5000", level: 20, kind: "prop_eligibility", labelKey: "rewardProp5000" },
  { id: "prop_weekly", level: 100, kind: "weekly_prop_eligibility", labelKey: "rewardPropWeekly" }
];
function levelRewardById(id) {
  return LEVEL_REWARDS.find((r) => r.id === id);
}
var LEVEL_TITLES = [
  { id: "rookie", level: 10, name: "Rookie", frame: "rookie" },
  { id: "contender", level: 20, name: "Contender", frame: "contender" },
  { id: "apex", level: 30, name: "Apex", frame: "apex" }
];
function levelTitleById(id) {
  return LEVEL_TITLES.find((t) => t.id === id);
}

// api/_src/rewards/claim.ts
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
var XP_SOURCE_NODE = {
  journal: "trades",
  replay: "replaySessions",
  backtest: "backtests"
};
async function grantActivityXp(uid, body, now, res) {
  const db = rtdb();
  const source = String(body?.source || "");
  if (!(source in XP_SOURCE_NODE) && source !== "weekly") {
    throw new HttpError(400, "BAD_XP_SOURCE", "Unknown XP activity");
  }
  const today = localDate();
  const ecoRef = db.ref(`economy/${uid}`);
  const ecoRefBefore = (await ecoRef.get()).val() || {};
  if (source === "weekly") {
    const last7 = Array.from({ length: 7 }, (_, i) => localDate(5, new Date(now - i * 864e5)));
    const weekId = `w-${[...last7].sort()[0]}`;
    const meta = ecoRefBefore.xpMeta || {};
    const journalDays = last7.filter((d) => Number(meta?.[d]?.journal) > 0).length;
    if (ecoRefBefore.xpGrants?.weekly?.[weekId]) {
      return res.status(200).json({ ok: true, granted: false, reason: "already_claimed", ...xpBlock(Number(ecoRefBefore.xp) || 0, 0, false) });
    }
    if (journalDays < XP_RULES.weeklyBonus.minDays) {
      return res.status(200).json({ ok: true, granted: false, reason: "not_ready", days: journalDays, needed: XP_RULES.weeklyBonus.minDays, ...xpBlock(Number(ecoRefBefore.xp) || 0, 0, false) });
    }
    const result2 = await ecoRef.transaction((eco3) => {
      const e = eco3 || {};
      if (e.xpGrants?.weekly?.[weekId]) return e;
      const gained2 = XP_RULES.weeklyBonus.xp;
      const prevLevel = levelForXp(Number(e.xp) || 0);
      const xp = (Number(e.xp) || 0) + gained2;
      return {
        ...e,
        xp,
        level: levelForXp(xp),
        xpGrants: { ...e.xpGrants || {}, weekly: { ...e.xpGrants?.weekly || {}, [weekId]: { xp: gained2, at: now, days: journalDays } } },
        updatedAt: now,
        __levelUp: levelForXp(xp) > prevLevel
      };
    });
    if (!result2.committed) throw new HttpError(409, "XP_CONFLICT", "XP grant conflict, retry");
    const raw2 = result2.snapshot.val();
    const { __levelUp: __levelUp2, ...eco2 } = raw2;
    const gained = Math.max(0, (Number(eco2.xp) || 0) - (Number(ecoRefBefore.xp) || 0));
    await logLedger({ type: "xp_weekly", uid, weekId, days: journalDays, xp: gained, level: eco2.level });
    return res.status(200).json({ ok: true, granted: gained > 0, reason: gained > 0 ? void 0 : "already_claimed", ...xpBlock(Number(eco2.xp) || 0, gained, !!__levelUp2 && gained > 0) });
  }
  const refId = String(body?.refId || "").slice(0, 120);
  if (!refId) throw new HttpError(400, "MISSING_REF", "Missing activity reference");
  const node = XP_SOURCE_NODE[source];
  if (!(await db.ref(`${node}/${uid}/${refId}`).get()).exists()) {
    throw new HttpError(400, "INVALID_REF", "Referenced activity not found");
  }
  const rule = XP_RULES[source];
  const beforeXp = Number(ecoRefBefore.xp) || 0;
  const result = await ecoRef.transaction((eco2) => {
    const e = eco2 || {};
    if (e.xpGrants?.[source]?.[refId]) return e;
    const meta = e.xpMeta?.[today] || {};
    if (Number(meta[source]) >= rule.dailyCap) return e;
    const gained = rule.xp;
    const prevLevel = levelForXp(Number(e.xp) || 0);
    const xp = (Number(e.xp) || 0) + gained;
    return {
      ...e,
      xp,
      level: levelForXp(xp),
      xpGrants: { ...e.xpGrants || {}, [source]: { ...e.xpGrants?.[source] || {}, [refId]: { xp: gained, at: now, day: today } } },
      xpMeta: { ...e.xpMeta || {}, [today]: { ...meta, [source]: Number(meta[source]) + 1 } },
      updatedAt: now,
      __levelUp: levelForXp(xp) > prevLevel
    };
  });
  if (!result.committed) throw new HttpError(409, "XP_CONFLICT", "XP grant conflict, retry");
  const raw = result.snapshot.val();
  const { __levelUp, ...eco } = raw;
  const afterXp = Number(eco.xp) || 0;
  const granted = afterXp > beforeXp;
  const reason = !granted ? eco.xpGrants?.[source]?.[refId] ? "already_claimed" : Number(eco.xpMeta?.[today]?.[source]) >= rule.dailyCap ? "daily_cap" : "unknown" : void 0;
  await logLedger({ type: "xp_grant", uid, source, refId, xp: granted ? rule.xp : 0, level: eco.level, day: today });
  return res.status(200).json({ ok: true, granted, reason, ...xpBlock(afterXp, granted ? rule.xp : 0, granted && !!__levelUp) });
}
async function requestPropReward(uid, body, now, res) {
  const db = rtdb();
  const rewardId = String(body?.rewardId || "");
  const def = levelRewardById(rewardId);
  if (!def) throw new HttpError(400, "BAD_REWARD", "Unknown reward");
  const last7 = Array.from({ length: 7 }, (_, i) => localDate(5, new Date(now - i * 864e5)));
  const weekId = `w-${[...last7].sort()[0]}`;
  const scopedId = def.kind === "weekly_prop_eligibility" ? `${rewardId}:${weekId}` : rewardId;
  const ecoRef = db.ref(`economy/${uid}`);
  const eco = (await ecoRef.get()).val() || {};
  const level = levelForXp(Number(eco.xp) || 0);
  if (level < def.level) {
    return res.status(200).json({ ok: true, granted: false, reason: "locked", requiredLevel: def.level, level });
  }
  const existing = eco.rewardClaims?.[scopedId];
  if (existing && existing.status !== "rejected") {
    return res.status(200).json({ ok: true, granted: false, reason: "already", status: existing.status });
  }
  const requestId = db.ref("rewardRequests").push().key;
  const result = await ecoRef.transaction((e) => {
    const x = e || {};
    if (x.rewardClaims?.[scopedId] && x.rewardClaims[scopedId].status !== "rejected") return x;
    return {
      ...x,
      rewardClaims: { ...x.rewardClaims || {}, [scopedId]: { status: "pending_review", requestedAt: now, requestId, level } },
      updatedAt: now
    };
  });
  if (!result.committed) throw new HttpError(409, "REWARD_CONFLICT", "Reward request conflict, retry");
  await db.ref(`rewardRequests/${requestId}`).set({
    uid,
    rewardId,
    scopedId,
    status: "pending_review",
    requestedAt: now,
    levelAtRequest: level,
    ...def.kind === "weekly_prop_eligibility" ? { weekId } : {},
    history: [{ status: "pending_review", at: now }]
  });
  await logLedger({ type: "reward_request", uid, rewardId: scopedId, requestId, level });
  return res.status(200).json({ ok: true, granted: true, status: "pending_review", requestId });
}
var claim_default = handle(async (req, res) => {
  assertPost(req);
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const action = String(body.action || req.query?.action || "claim");
  if (action === "xp") {
    const user2 = await requireUser(req);
    return grantActivityXp(user2.uid, body, Date.now(), res);
  }
  if (action === "prop-reward") {
    const user2 = await requireUser(req);
    return requestPropReward(user2.uid, body, Date.now(), res);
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
    await rtdb().ref(`frames/${user2.uid}`).set({ frame: title.frame, at: Date.now() });
    await logLedger({ type: "title_equip", uid: user2.uid, titleId, frame: title.frame, level });
    return res.status(200).json({ ok: true, titleId, frame: title.frame, level });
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
      xpMeta: { ...eco.xpMeta || {}, [today]: { ...eco.xpMeta?.[today] || {}, daily: Number(eco.xpMeta?.[today]?.daily) + 1 } },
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
