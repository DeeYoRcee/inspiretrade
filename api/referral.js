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
var ALL_FRAGMENTS = [...FRAGMENTS, ...GOLD_FRAGMENTS, ...TRADING_FRAGMENTS];
var FRAGMENT_IDS = FRAGMENTS.map((f) => f.id);
var TOTAL_DROP_WEIGHT = FRAGMENTS.reduce((s, f) => s + f.dropPercent, 0);
var TOTAL_DROP_WEIGHT_GOLD = GOLD_FRAGMENTS.reduce((s, f) => s + f.dropPercent, 0);
var TOTAL_DROP_WEIGHT_TRADING = TRADING_FRAGMENTS.reduce((s, f) => s + f.dropPercent, 0);
var REFERRAL_MILESTONES = [
  { invited: 3, cases: 1, goldCases: 0, insp: 0 },
  { invited: 10, cases: 3, goldCases: 0, insp: 0 },
  { invited: 25, cases: 5, goldCases: 1, insp: 0 },
  { invited: 50, cases: 7, goldCases: 3, insp: 5 },
  { invited: 100, cases: 10, goldCases: 5, insp: 10 }
];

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
async function grantXpOnce(db, uid, source, refKey, xp, now, log) {
  const gained = Math.max(0, Math.round(Number(xp) || 0));
  const ref = db.ref(`economy/${uid}`);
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

// api/_src/referral/index.ts
var BONUS_NEW = 0;
var REFERRAL_CASES = 0;
var ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function newCode() {
  let s = "";
  for (let i = 0; i < 7; i++) s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return s;
}
function safeParse(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}
function bodyCode(req) {
  const url = new URL(req.url || "/", "http://localhost");
  const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
  return String(body?.code || url.searchParams.get("code") || "").trim().toUpperCase();
}
async function ensureCode(uid) {
  const nodeRef = rtdb().ref(`referrals/${uid}`);
  const existing = (await nodeRef.get()).val();
  if (existing?.code) return String(existing.code);
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newCode();
    const codeVal = (await rtdb().ref(`refCodes/${code}`).get()).val();
    if (codeVal && codeVal !== uid) continue;
    const tx = await nodeRef.transaction((cur) => {
      if (cur?.code) return cur;
      return { ...cur || {}, code, createdAt: Date.now() };
    });
    const committedCode = tx?.snapshot?.val?.()?.code;
    if (!tx.committed || !committedCode) continue;
    if (codeVal !== uid) await rtdb().ref(`refCodes/${committedCode}`).set(uid);
    return String(committedCode);
  }
  throw new HttpError(500, "CODE_GEN_FAILED", "Could not create a referral code, try again");
}
var index_default = handle(async (req, res) => {
  if (req.method !== "GET" && req.method !== "POST") {
    throw new HttpError(405, "METHOD_NOT_ALLOWED", "GET or POST only");
  }
  const user = await requireUser(req);
  const url = new URL(req.url || "/", "http://localhost");
  const action = url.searchParams.get("action") || "info";
  if (action === "info") {
    const code = await ensureCode(user.uid);
    const node = (await rtdb().ref(`referrals/${user.uid}`).get()).val() || {};
    const claimed = (await rtdb().ref(`referralMilestones/${user.uid}`).get()).val() || {};
    return res.status(200).json({
      ok: true,
      code,
      invited: node.count || 0,
      earned: node.earned || 0,
      referredByCode: node.referredByCode || null,
      bonuses: { new: BONUS_NEW, referrerCase: REFERRAL_CASES },
      milestones: REFERRAL_MILESTONES,
      claimedMilestones: Object.keys(claimed).filter((k) => claimed[k] === true).map(Number)
    });
  }
  if (action === "milestone") {
    const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
    const tierIdx = Number(body?.tier);
    const tier = REFERRAL_MILESTONES[tierIdx];
    if (!tier) throw new HttpError(400, "BAD_TIER", "Unknown milestone tier");
    const node = (await rtdb().ref(`referrals/${user.uid}`).get()).val() || {};
    if ((node.count || 0) < tier.invited) {
      throw new HttpError(409, "NOT_REACHED", `You need ${tier.invited} invited users to claim this reward`);
    }
    const token = `${user.uid}-${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
    const now = Date.now();
    const ecoTx = await rtdb().ref(`economy/${user.uid}`).transaction((eco) => {
      const e = { ...eco || {} };
      const milestones = { ...e.milestones || {} };
      const existing = milestones[tierIdx];
      if (existing?.claimed === true) return e;
      milestones[tierIdx] = { claimed: true, token, at: now };
      return {
        ...e,
        milestones,
        coins: (e.coins || 0) + tier.insp,
        cases: (e.cases || 0) + tier.cases,
        goldCases: (e.goldCases || 0) + tier.goldCases,
        updatedAt: now
      };
    });
    const after = ecoTx?.snapshot?.val?.() || {};
    const won = ecoTx.committed && after?.milestones?.[tierIdx]?.token === token;
    if (!won) {
      throw new HttpError(409, "ALREADY_CLAIMED", "This milestone reward has already been claimed");
    }
    await logLedger({ type: "referral_milestone", uid: user.uid, tier: tierIdx, invited: tier.invited, cases: tier.cases, goldCases: tier.goldCases, insp: tier.insp });
    return res.status(200).json({ ok: true, tier: tierIdx, reward: { cases: tier.cases, goldCases: tier.goldCases, insp: tier.insp } });
  }
  if (action === "apply") {
    const code = bodyCode(req);
    if (!/^[A-Z0-9]{4,10}$/.test(code)) {
      throw new HttpError(400, "BAD_CODE", "Invalid referral code format");
    }
    const referrerUid = (await rtdb().ref(`refCodes/${code}`).get()).val();
    if (!referrerUid || typeof referrerUid !== "string") {
      throw new HttpError(404, "CODE_NOT_FOUND", "Referral code not found");
    }
    if (referrerUid === user.uid) {
      throw new HttpError(400, "SELF_REFERRAL", "You cannot use your own referral code");
    }
    const now = Date.now();
    const tx = await rtdb().ref(`referrals/${user.uid}`).transaction((cur) => {
      if (cur?.referredBy) return cur;
      return { ...cur || {}, referredBy: referrerUid, referredByCode: code, referredAt: now };
    });
    const after = tx?.snapshot?.val?.() || {};
    if (!tx.committed || after.referredBy !== referrerUid) {
      throw new HttpError(409, "ALREADY_REFERRED", "This account already has a referrer");
    }
    await rtdb().ref(`referrals/${referrerUid}`).transaction((cur) => ({
      ...cur || {},
      count: (cur?.count || 0) + 1,
      lastInviteAt: now
    }));
    await logLedger({
      type: "referral_apply",
      newUid: user.uid,
      referrerUid,
      code,
      bonusNew: BONUS_NEW,
      referralCases: REFERRAL_CASES
    });
    await grantXpOnce(rtdb(), referrerUid, "referral", user.uid, XP_RULES.referral.xp, Date.now(), (e) => logLedger(e)).catch(() => {
    });
    return res.status(200).json({ ok: true, bonusNew: BONUS_NEW, referralCases: REFERRAL_CASES });
  }
  throw new HttpError(400, "BAD_ACTION", "Unknown referral action (use info|apply)");
});
export {
  index_default as default
};
