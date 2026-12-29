import crypto from "crypto";
import {
  TRADER_PASS_MAX_LEVEL,
  TRADER_PASS_PRICE_USD,
  TRADER_PASS_REWARDS,
  traderPassLevelForXp,
  traderPassPaymentMatches,
  traderPassSeasonStatus,
  type TraderPassLevelReward,
  type TraderPassSeason,
} from "../../../shared/trader-pass";
import { HttpError, rtdb, logLedger } from "../lib/firebase";
import { pushNotif } from "../lib/notify";
import { resolveTraderPassSeason } from "../lib/trader-pass-xp";

type Db = { ref: (path: string) => any };

function safeKey(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function seasonPath(uid: string, seasonId: string): string {
  return `traderPass/${uid}/seasons/${seasonId}`;
}

function seasonForPaymentDate(season: TraderPassSeason, paidAt: number): boolean {
  return Number.isFinite(paidAt) && paidAt >= season.startsAt && paidAt < season.endsAt;
}

function paidAtMs(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value < 1e12 ? value * 1000 : value;
  if (typeof value === "string") {
    const n = Number(value);
    if (Number.isFinite(n) && n > 0) return n < 1e12 ? n * 1000 : n;
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function safePaymentKey(id: string): string {
  return /^[A-Za-z0-9_-]{1,128}$/.test(id) ? id : safeKey(id);
}

export interface TraderPassState {
  season: TraderPassSeason;
  seasonStatus: "upcoming" | "active" | "ended";
  seasonXp: number;
  level: number;
  premium: boolean;
  claims: Record<string, { status: "claimed"; claimedAt: number; reward: TraderPassLevelReward["reward"]; accountId?: string }>;
  notifications: Record<string, { status: "pending" | "seen"; createdAt: number; seenAt?: number }>;
  pendingCelebrations: { seasonId: string; seasonName: string; level: number; createdAt: number }[];
  history: {
    seasonId: string;
    seasonName: string;
    seasonXp: number;
    level: number;
    premium: boolean;
    endedAt: number;
    claims: { level: number; claimedAt: number; reward: TraderPassLevelReward["reward"]; accountId?: string }[];
  }[];
  fragmentProgress: Record<string, { count: number; denominator: number; label: string }>;
  purchaseConfigured: boolean;
}

const PASS_FRAGMENT_META: Record<string, { denominator: number; label: string }> = {
  "trader-pass-5000-7": { denominator: 7, label: "$5,000 Prop (1/7)" },
  "trader-pass-10000-7": { denominator: 7, label: "$10,000 Prop (1/7)" },
  "trader-pass-25000-7": { denominator: 7, label: "$25,000 Prop (1/7)" },
  "trader-pass-5000-8": { denominator: 8, label: "$5,000 Prop (1/8)" },
  "trader-pass-10000-8": { denominator: 8, label: "$10,000 Prop (1/8)" },
  "trader-pass-25000-8": { denominator: 8, label: "$25,000 Prop (1/8)" },
};

function passFragmentId(size: number, denominator: number): string {
  return `trader-pass-${size}-${denominator}`;
}

export async function getTraderPassState(uid: string, now = Date.now()): Promise<TraderPassState> {
  const db = rtdb();
  const season = await resolveTraderPassSeason(db, now);
  const [seasonSnap, allSeasonsSnap, inventorySnap, economySnap] = await Promise.all([
    db.ref(seasonPath(uid, season.id)).get(),
    db.ref(`traderPass/${uid}/seasons`).get(),
    db.ref(`inventory/${uid}`).get(),
    db.ref(`economy/${uid}/traderPassSeasons`).get(),
  ]);
  const purchased = seasonSnap.val() || {};
  const allSeasons = allSeasonsSnap.val() || {};
  const inventory = inventorySnap.val() || {};
  const progressBySeason = economySnap.val() || {};
  const progress = progressBySeason[season.id] || {};
  const claims = purchased.claims && typeof purchased.claims === "object" ? purchased.claims : {};
  const notifications = progress.notifications && typeof progress.notifications === "object" ? progress.notifications : {};
  const seasonIds = new Set([...Object.keys(allSeasons), ...Object.keys(progressBySeason)]);
  const history = [...seasonIds]
    .filter((id) => id !== season.id)
    .map((seasonId) => {
      const value = allSeasons[seasonId] || {};
      const seasonProgress = progressBySeason[seasonId] || {};
      return {
      seasonId,
      seasonName: String(seasonProgress.seasonName || value?.seasonName || seasonId),
      seasonXp: Math.max(0, Number(seasonProgress.seasonXp) || 0),
      level: Math.min(TRADER_PASS_MAX_LEVEL, Math.max(0, Number(seasonProgress.level) || traderPassLevelForXp(Number(seasonProgress.seasonXp) || 0))),
      premium: value?.premium === true,
      endedAt: Number(seasonProgress.endsAt) || Number(value?.endsAt) || 0,
      claims: Object.entries<any>(value?.claims || {}).map(([level, claim]) => ({
        level: Number(level),
        claimedAt: Number(claim?.claimedAt) || 0,
        reward: claim?.reward as TraderPassLevelReward["reward"],
        ...(typeof claim?.accountId === "string" ? { accountId: claim.accountId } : {}),
      })).filter((claim) => Number.isInteger(claim.level) && claim.level >= 1 && claim.level <= TRADER_PASS_MAX_LEVEL && !!claim.reward),
    }; })
    .sort((a, b) => b.endedAt - a.endedAt);
  const pendingCelebrations = Object.entries<any>(progressBySeason)
    .flatMap(([seasonId, value]) => Object.entries<any>(value?.notifications || {})
      .filter(([, notification]) => notification?.status === "pending")
      .map(([level, notification]) => ({
        seasonId,
        seasonName: String(value?.seasonName || allSeasons[seasonId]?.seasonName || seasonId),
        level: Number(level),
        createdAt: Number(notification?.createdAt) || 0,
      }))
      .filter((notification) => Number.isInteger(notification.level) && notification.level >= 1 && notification.level <= TRADER_PASS_MAX_LEVEL))
    .sort((a, b) => a.createdAt - b.createdAt || a.level - b.level);
  const fragmentProgress = Object.fromEntries(
    Object.entries(PASS_FRAGMENT_META).map(([id, meta]) => [
      id,
      { count: Math.max(0, Number(inventory[id]?.count) || 0), ...meta },
    ]),
  );
  return {
    season,
    seasonStatus: traderPassSeasonStatus(season, now),
    seasonXp: Math.max(0, Number(progress.seasonXp) || 0),
    level: Math.min(TRADER_PASS_MAX_LEVEL, Math.max(0,
      Number.isFinite(Number(progress.level)) ? Number(progress.level) : traderPassLevelForXp(Number(progress.seasonXp) || 0),
    )),
    premium: purchased.premium === true,
    claims,
    notifications,
    pendingCelebrations,
    history,
    fragmentProgress,
    purchaseConfigured: !!process.env.WHOP_TRADER_PASS_VARIANT_ID,
  };
}

export async function markTraderPassCelebrationSeen(uid: string, seasonId: string, level: number, now = Date.now()) {
  const seasonNumber = /^season-(\d{1,4})$/.exec(seasonId)?.[1];
  const number = Number(seasonNumber);
  const season = Number.isInteger(number) && number > 0
    ? await resolveTraderPassSeason(rtdb(), Date.UTC(2027, number - 1, 15))
    : null;
  if (!season || season.id !== seasonId || !Number.isInteger(level) || level < 1 || level > TRADER_PASS_MAX_LEVEL) {
    throw new HttpError(400, "BAD_PASS_NOTIFICATION", "Unknown Trader Pass notification");
  }
  const ref = rtdb().ref(`economy/${uid}/traderPassSeasons/${seasonId}/notifications/${level}`);
  let updated = false;
  await ref.transaction((current: any) => {
    updated = false;
    if (!current) return current;
    if (current.status === "seen") return current;
    updated = true;
    return { ...current, status: "seen", seenAt: now };
  });
  return { ok: true, seen: updated };
}

async function validateClaimEligibility(uid: string, level: number, now: number) {
  if (!Number.isInteger(level) || level < 1 || level > TRADER_PASS_MAX_LEVEL) {
    throw new HttpError(400, "BAD_PASS_LEVEL", "Unknown Trader Pass level");
  }
  const db = rtdb();
  const season = await resolveTraderPassSeason(db, now);
  if (traderPassSeasonStatus(season, now) !== "active") {
    throw new HttpError(409, "PASS_SEASON_CLOSED", "Trader Pass rewards can only be claimed during the active season");
  }
  const [purchaseSnap, economySnap] = await Promise.all([
    db.ref(seasonPath(uid, season.id)).get(),
    db.ref(`economy/${uid}/traderPassSeasons/${season.id}`).get(),
  ]);
  if (purchaseSnap.val()?.premium !== true) throw new HttpError(403, "PASS_PREMIUM_REQUIRED", "Purchase the verified Premium Trader Pass to claim these rewards");
  if (traderPassLevelForXp(Number(economySnap.val()?.seasonXp) || 0) < level) {
    throw new HttpError(403, "PASS_REWARD_LOCKED", "This level reward is still locked");
  }
  return { db, season, reward: TRADER_PASS_REWARDS[level - 1] };
}

export async function claimTraderPassReward(uid: string, level: number, now = Date.now()) {
  const { db, season, reward } = await validateClaimEligibility(uid, level, now);
  const passRef = db.ref(seasonPath(uid, season.id));
  let accountId: string | undefined;

  if (reward.reward.kind === "case") {
    const caseReward = reward.reward;
    const field = caseReward.caseType === "inspire" ? "cases"
      : caseReward.caseType === "gold" ? "goldCases" : "tradingCases";
    let granted = false;
    const ref = db.ref(`economy/${uid}`);
    const tx = await ref.transaction((current: any) => {
      const state = current || {};
      granted = false;
      if (state.traderPassClaims?.[season.id]?.[level]) return state;
      granted = true;
      return {
        ...state,
        [field]: (Number(state[field]) || 0) + caseReward.quantity,
        traderPassClaims: {
          ...(state.traderPassClaims || {}),
          [season.id]: { ...(state.traderPassClaims?.[season.id] || {}), [level]: { claimedAt: now } },
        },
        updatedAt: now,
      };
    });
    if (!tx.committed) throw new HttpError(409, "PASS_CLAIM_CONFLICT", "The reward claim could not be completed");
    if (!granted) {
      const currentClaim = (await passRef.child("claims").child(String(level)).get()).val();
      if (currentClaim?.status === "claimed") return { ok: true, alreadyClaimed: true, reward: reward.reward };
    }
  } else if (reward.reward.kind === "fragment") {
    const fragmentReward = reward.reward;
    const fragmentId = passFragmentId(fragmentReward.accountSize, fragmentReward.denominator);
    let granted = false;
    const ref = db.ref(`inventory/${uid}`);
    const tx = await ref.transaction((current: any) => {
      const inventory = current || {};
      granted = false;
      if (inventory.traderPassClaims?.[season.id]?.[level]) return inventory;
      granted = true;
      const item = inventory[fragmentId] || {};
      return {
        ...inventory,
        [fragmentId]: {
          ...item,
          count: (Number(item.count) || 0) + fragmentReward.quantity,
          passFragment: true,
          accountSize: fragmentReward.accountSize,
          denominator: fragmentReward.denominator,
          updatedAt: now,
        },
        traderPassClaims: {
          ...(inventory.traderPassClaims || {}),
          [season.id]: { ...(inventory.traderPassClaims?.[season.id] || {}), [level]: { claimedAt: now } },
        },
      };
    });
    if (!tx.committed) throw new HttpError(409, "PASS_CLAIM_CONFLICT", "The reward claim could not be completed");
    if (!granted) {
      const currentClaim = (await passRef.child("claims").child(String(level)).get()).val();
      if (currentClaim?.status === "claimed") return { ok: true, alreadyClaimed: true, reward: reward.reward };
    }
  } else {
    const size = reward.reward.accountSize;
    const { createAccount } = await import("../trading/store");
    const account = await createAccount(uid, `Trader Pass $${size.toLocaleString("en-US")} 2-Step`, size, {
      rules: {
        profitTargetPct: 10,
        maxDrawdownPct: 6,
        dailyLossLimitPct: 3,
        minTradingDays: 0,
        maxLotsTotal: null,
        maxLotsPerOrder: null,
        maxOpenPositions: null,
        maxTradingDays: null,
      },
      challengeName: `Trader Pass Season ${season.number} Level ${level} — $${size.toLocaleString("en-US")} 2-Step`,
      burnAfterPayout: true,
      kind: "2step",
      profitSplitPct: 80,
      idempotencyKey: `trader-pass-${season.id}-level-${level}`,
    });
    accountId = account.id;
  }

  const claim = {
    status: "claimed",
    claimedAt: now,
    reward: reward.reward,
    ...(accountId ? { accountId } : {}),
  };
  await passRef.child("claims").child(String(level)).transaction((current: any) => current || claim);
  await passRef.update({
    seasonId: season.id,
    seasonName: season.name,
    startsAt: season.startsAt,
    endsAt: season.endsAt,
    updatedAt: now,
  });
  await logLedger({
    type: "trader_pass_reward_claimed",
    uid,
    seasonId: season.id,
    level,
    reward: reward.reward,
    ...(accountId ? { accountId } : {}),
    at: now,
  });
  return { ok: true, alreadyClaimed: false, reward: reward.reward, accountId };
}

export async function createTraderPassCheckout(whop: any, uid: string, requestedSeasonId: string, now = Date.now()) {
  const variantId = process.env.WHOP_TRADER_PASS_VARIANT_ID;
  if (!variantId) throw new HttpError(503, "PASS_PAYMENT_NOT_CONFIGURED", "Trader Pass checkout is not configured in Whop");
  const db = rtdb();
  const season = await resolveTraderPassSeason(db, now);
  if (requestedSeasonId !== season.id || traderPassSeasonStatus(season, now) !== "active") {
    throw new HttpError(409, "PASS_SEASON_CLOSED", "Trader Pass checkout is only available during the active season");
  }
  const passRef = db.ref(seasonPath(uid, season.id));
  const plan = await whop.plans.retrieve(variantId);
  if (plan?.plan_type !== "one_time" || plan?.currency?.toLowerCase() !== "usd" || Number(plan?.initial_price) !== TRADER_PASS_PRICE_USD) {
    throw new HttpError(503, "PASS_PAYMENT_CONFIGURATION_INVALID", "Whop Trader Pass variant must be a one-time USD plan priced at exactly $9.99");
  }
  const lockToken = crypto.randomUUID();
  let reserved = false;
  const lockTx = await passRef.transaction((current: any) => {
    const state = current || {};
    reserved = false;
    if (state.premium === true) return state;
    const existing = state.checkout || {};
    if (existing.status === "creating" && now - (Number(existing.createdAt) || now) < 10 * 60_000) return state;
    if (existing.status === "pending" && typeof existing.purchaseUrl === "string") return state;
    reserved = true;
    return { ...state, checkout: { status: "creating", token: lockToken, createdAt: now } };
  });
  if (!reserved || !lockTx.committed) {
    const current = lockTx.snapshot?.val?.() || {};
    if (current.premium === true) {
      throw new HttpError(409, "PASS_ALREADY_OWNED", "You already own this season's Premium Trader Pass");
    }
    if (current.checkout?.status === "pending" && typeof current.checkout.purchaseUrl === "string") {
      return { checkoutUrl: current.checkout.purchaseUrl };
    }
    throw new HttpError(409, "PASS_CHECKOUT_IN_PROGRESS", "A Trader Pass checkout is already in progress");
  }

  try {
    const appUrl = process.env.APP_URL;
    const redirectUrl = appUrl?.startsWith("https://")
      ? `${appUrl.replace(/\/$/, "")}/rewards?traderPass=success`
      : undefined;
    const checkout = await whop.checkoutConfigurations.create({
      account_id: process.env.WHOP_COMPANY_ID || "biz_lYc5Z0SFSvie4m",
      variant_id: variantId,
      mode: "payment",
      allow_promo_codes: false,
      metadata: { product: "trader_pass", firebaseUid: uid, traderPassSeasonId: season.id },
      ...(redirectUrl ? { redirect_url: redirectUrl } : {}),
    });
    if (!checkout?.purchase_url || !checkout?.id) {
      throw new HttpError(502, "PASS_CHECKOUT_FAILED", "Whop did not return a valid Trader Pass checkout");
    }
    await passRef.transaction((current: any) => {
      if (current?.checkout?.token !== lockToken) return current;
      return { ...current, checkout: { status: "pending", token: lockToken, checkoutId: checkout.id, purchaseUrl: checkout.purchase_url, createdAt: now } };
    });
    return { checkoutUrl: checkout.purchase_url };
  } catch (error) {
    await passRef.transaction((current: any) => {
      if (current?.checkout?.token !== lockToken) return current;
      const { checkout: _checkout, ...rest } = current;
      return rest;
    }).catch(() => {});
    throw error;
  }
}

export async function verifyAndGrantTraderPassPayment(whop: any, paymentId: string, webhookEventId: string) {
  const variantId = process.env.WHOP_TRADER_PASS_VARIANT_ID;
  if (!variantId) return { handled: false, reason: "variant_not_configured" };
  const payment = await whop.payments.retrieve(paymentId);
  if (payment?.id !== paymentId || payment?.status !== "paid") return { handled: false, reason: "payment_not_paid" };
  const checkoutId = String(payment.checkout_configuration_id || "");
  if (!checkoutId) return { handled: false, reason: "checkout_configuration_missing" };
  const checkout = await whop.checkoutConfigurations.retrieve(checkoutId);
  if (!traderPassPaymentMatches(payment, checkout, variantId)) {
    return { handled: false, reason: "payment_or_checkout_validation_failed" };
  }
  const metadata = checkout?.metadata || {};
  const uid = typeof metadata.firebaseUid === "string" ? metadata.firebaseUid : "";
  const seasonId = typeof metadata.traderPassSeasonId === "string" ? metadata.traderPassSeasonId : "";

  const db = rtdb();
  const paidAt = paidAtMs(payment.paid_at);
  const season = await resolveTraderPassSeason(db, paidAt);
  if (season.id !== seasonId || !seasonForPaymentDate(season, paidAt)) {
    return { handled: false, reason: "season_mismatch" };
  }
  const paymentKey = safePaymentKey(paymentId);
  const ref = db.ref(seasonPath(uid, seasonId));
  let applied = false;
  const tx = await ref.transaction((current: any) => {
    const state = current || {};
    applied = false;
    if (state.payments?.[paymentKey]) return state;
    applied = true;
    return {
      ...state,
      seasonId,
      seasonName: season.name,
      startsAt: season.startsAt,
      endsAt: season.endsAt,
      premium: true,
      premiumAt: paidAt || Date.now(),
      premiumPaymentId: paymentId,
      payments: { ...(state.payments || {}), [paymentKey]: { webhookEventId, at: Date.now(), amount: payment.total, currency: payment.currency } },
      checkout: { status: "purchased", checkoutId, paymentId, purchasedAt: paidAt || Date.now() },
      updatedAt: Date.now(),
    };
  });
  if (!tx.committed) throw new HttpError(409, "PASS_PAYMENT_CONFLICT", "Could not record verified Trader Pass payment");
  if (applied) {
    await logLedger({ type: "trader_pass_purchase_verified", uid, seasonId, paymentId, webhookEventId, amount: payment.total, currency: payment.currency, at: Date.now() });
    await pushNotif(db, uid, `traderpass_purchase_${seasonId}`, {
      category: "rewards",
      priority: "important",
      title: "Premium Trader Pass unlocked",
      body: `${season.name} Premium rewards are now available to claim.`,
      url: "/rewards",
    });
  }
  return { handled: true, uid, seasonId, applied };
}
