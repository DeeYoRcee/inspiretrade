/**
 * P184 R2 / P187 R1 / P189 R7 / P190 T1+T8 — BUY VIP WITH THE SITE BALANCE.
 *
 * /api/whop?action=balance-subscribe  POST { tier, interval, purchaseKey? }
 *
 * Payment: the user pays from their InspireTrade USD balance
 * (economy/{uid}/coins — the SAME wallet that buys prop accounts) and gets
 * the entitlement INSTANTLY, no 402 payment wall. Whop stays fully available.
 *
 * P190 RULES (owner):
 *   · SAME tier repurchase = RENEWAL — the expiration EXTENDS by one period
 *     (monthly +30d, yearly +365d) counted from the EXISTING expiration
 *     while the subscription is still active, never from the purchase date,
 *     and never creating a second subscription record;
 *   · HIGHER tier purchase = UPGRADE — the new tier REPLACES the old one in
 *     place (profile + the single whopMemberships node are the only
 *     subscription state; there is no second record to deactivate), new
 *     period starts now, remaining old-tier time ends with the replace
 *     (the established policy since P189 R7 — nothing is silently billed);
 *   · LOWER tier purchase = REFUSED (DOWNGRADE_BLOCKED) — the paid higher
 *     tier keeps its full remaining value; a lower tier can be bought after
 *     it expires;
 *   · purchaseKey (optional client-generated id) makes a replay of the SAME
 *     click a no-op — duplicate payment callbacks can never extend or
 *     charge twice;
 *   · failed purchases never charge and never extend anything.
 *
 * P190 R8 (owner report: "hali ham Not enough USD") — THE DEBIT NOW USES THE
 * PRODUCTION-PROVEN PATTERN (the same one every working wallet path uses —
 * market/buy.ts, wallet/withdraw.ts decrementAmount):
 *     1) pre-read the balance,
 *     2) transaction whose update fn NEVER returns undefined
 *        (insufficient → value unchanged),
 *     3) post-commit verify `after < before`.
 * The previous code returned `undefined` to abort — on a COLD serverless
 * instance the transaction update function runs ONCE with an unloaded cache
 * (null), the abort is FINAL, and the guarded retry re-ran on the SAME cold
 * cache — so every purchase answered 402 INSUFFICIENT_BALANCE regardless of
 * the real balance. The unchanged-value commit is deliberate and verified
 * (this codebase's P119/P150 discipline).
 *
 * Server rules (unchanged):
 *   · price comes from the SHARED catalog — the client never names an amount;
 *   · rewards mirror the Whop grant exactly (welcome bundle per membership,
 *     vip_first once per tier lifetime, Premium recurring XP schedule);
 *   · premiumSource = "balance"; membership lands in whopMemberships/{uid}.
 */
import { rtdb, logLedger } from "../lib/firebase.ts";
import { PLAN_PRICES, TIER_USERNAME_CAP, TIER_INITIAL_XP, type VipTier, type BillingInterval } from "../../../shared/plan-benefits.ts";
import { grantVipWelcomeBundle } from "./welcome.ts";
import { grantXpOnce } from "../lib/xp-server.ts";
import { grantPremiumRecurringXp } from "./recurring.ts";

const TIERS: VipTier[] = ["pro", "pro_plus", "premium"];
const INTERVALS: BillingInterval[] = ["monthly", "yearly"];
const TIER_RANK: Record<VipTier, number> = { pro: 0, pro_plus: 1, premium: 2 };

const round2 = (v: number) => Math.round(v * 100) / 100;
const periodMs = (interval: BillingInterval) => (interval === "yearly" ? 365 : 30) * 86400_000;

export default async function balanceSubscribe(req: any, res: any, user: { uid: string }, dbOverride?: any) {
  const body = typeof req.body === "string" ? safeJson(req.body) : (req.body || {});
  const tier = String(body?.tier || "");
  const interval = String(body?.interval || "") as BillingInterval;
  const purchaseKey = String(body?.purchaseKey || "").slice(0, 64);
  if (!TIERS.includes(tier as VipTier)) throw bad(400, "BAD_TIER", "Unknown tier");
  if (!INTERVALS.includes(interval)) throw bad(400, "BAD_INTERVAL", "Unknown billing interval");

  const price = PLAN_PRICES[interval][tier as VipTier];
  const database = dbOverride ?? rtdb();
  const coinsRef = database.ref(`economy/${user.uid}/coins`);
  const profileRef = database.ref(`users/${user.uid}/profile`);
  const membershipRef = database.ref(`whopMemberships/${user.uid}`);
  const now0 = Date.now();

  // ── existing state decides the behavior ──────────────────────────────
  const prof = ((await profileRef.get()).val() || {}) as Record<string, any>;
  const activeTier = (prof.isPremium ? prof.premiumPlan : null) as VipTier | null;

  // 3) DOWNGRADE — refused: the paid higher tier keeps its remaining value
  if (activeTier && TIER_RANK[activeTier] > TIER_RANK[tier as VipTier]) {
    await logLedger({ type: "premium_balance_downgrade_refused", uid: user.uid, from: activeTier, to: tier, at: now0 }).catch(() => {});
    throw bad(409, "DOWNGRADE_BLOCKED", `${activeTier === "pro" ? "PRO" : activeTier === "pro_plus" ? "PRO+" : "PREMIUM"} is active on your account — a lower tier can be purchased after it expires`);
  }

  // 1) SAME tier = renewal (extend the existing expiration, either interval)
  const renewing = activeTier === tier;
  let existingEnd = 0;
  let existingMembershipId: string | null = null;
  let existingSubscribedAt: number | null = null;
  if (renewing) {
    const m = ((await membershipRef.get()).val() || {}) as Record<string, any>;
    existingEnd = Number(m.renewalPeriodEnd) || Number(prof.premiumUntil) || 0;
    existingMembershipId = typeof m.membershipId === "string" ? m.membershipId : null;
    existingSubscribedAt = Number(m.subscribedAt) || null;
  }

  // idempotency — a replayed purchaseKey is a no-op BEFORE any money moves
  if (purchaseKey) {
    const keyRef = database.ref(`orderKeys/${user.uid}_${purchaseKey}`);
    const claim = await keyRef.transaction((cur: any) => (cur ? undefined : { tier, interval, at: now0 }));
    if (!claim?.committed) {
      throw bad(409, "PURCHASE_KEY_USED", "This purchase was already processed");
    }
  }

  // ── THE DEBIT (production-proven pattern — see the header note) ──────
  const before = Number((await coinsRef.get()).val()) || 0;
  const payTx = await coinsRef.transaction((c: any) => {
    const v = round2(Number(c) || 0);
    return v >= price ? round2(v - price) : v; // never undefined
  });
  const after = round2(Number(payTx?.snapshot?.val?.()) || 0);
  if (!payTx?.committed || after >= before) {
    await logLedger({ type: "premium_balance_insufficient", uid: user.uid, tier, interval, price: String(price), balanceSeen: String(before), at: Date.now() }).catch(() => {});
    throw bad(402, "INSUFFICIENT_BALANCE", "Not enough USD on the balance");
  }

  // ── activation (any failure here REFUNDS — never charge without granting)
  try {
    const now = Date.now();
    const period = periodMs(interval);
    // extension base: the EXISTING expiration while still active, else now
    const extendFrom = renewing && existingEnd > now ? existingEnd : now;
    const newEnd = extendFrom + period;
    const membershipId = renewing && existingMembershipId ? existingMembershipId : `balance:${tier}:${interval}:${now}`;

    const since = typeof prof.premiumSince === "number" ? prof.premiumSince : now;
    await profileRef.update({
      isPremium: true,
      premiumPlan: tier,
      premiumInterval: interval,
      premiumSince: since,
      premiumSource: "balance",
      // P191 R4 — the balance entitlement carries its OWN expiry on the
      // profile: while premiumUntil is in the future, verify and the whop
      // webhook treat it as AUTHORITATIVE and never overwrite it with the
      // (older) whop-side membership.
      premiumUntil: newEnd,
      whopMembershipId: membershipId,
      usernameCap: TIER_USERNAME_CAP[tier as VipTier],
    });

    await membershipRef.update({
      membershipId,
      planId: `balance:${tier}:${interval}`,
      planKey: interval,
      tier,
      interval,
      status: "active",
      valid: true,
      cancelAtPeriodEnd: false,
      canceledAt: null,
      renewalPeriodStart: extendFrom,
      renewalPeriodEnd: newEnd,
      manageUrl: null,
      source: "balance",
      lastEvent: renewing ? "balance_renewal_extend" : "balance_subscribe",
      subscribedAt: renewing ? (existingSubscribedAt ?? now) : now,
      updatedAt: now,
    });

    await logLedger({
      type: renewing ? "premium_balance_renewal" : "premium_balance_purchase",
      uid: user.uid,
      tier,
      interval,
      price: String(price),
      extendedFrom: renewing ? extendFrom : null,
      renewalPeriodEnd: newEnd,
      membershipId,
      at: now,
    }).catch(() => {});

    // identical rewards to the Whop path — idempotent by their own markers:
    // a RENEWAL keeps the SAME membershipId (the welcome bundle is a no-op)
    // and the vip_first marker is per-TIER (never re-granted); an UPGRADE
    // grants the new tier's bundle + initial XP exactly once.
    await grantVipWelcomeBundle(user.uid, membershipId, tier as VipTier).catch(() => { /* never break the grant */ });
    await grantXpOnce(database, user.uid, "vip_first", `first:${tier}`, TIER_INITIAL_XP[tier as VipTier], now, (e: any) => logLedger(e as any)).catch(() => { /* never break the grant */ });
    await grantPremiumRecurringXp(user.uid, { membershipId, tier: tier as VipTier, valid: true, status: "active", canceledAt: null, subscribedAt: renewing ? (existingSubscribedAt ?? now) : now, renewalPeriodStart: String(now) }).catch(() => { /* never break the grant */ });

    const balanceAfter = round2(Number((await coinsRef.get()).val()) || 0);
    return res.status(200).json({
      ok: true,
      tier,
      interval,
      price,
      balance: balanceAfter,
      membershipId,
      extended: renewing,
      renewalPeriodEnd: newEnd,
    });
  } catch (e: any) {
    // activation failed — refund the exact price, never hold the money
    await coinsRef.transaction((c: any) => round2((Number(c) || 0) + price)).catch(() => {});
    await logLedger({ type: "premium_balance_activation_refund", uid: user.uid, tier, interval, price: String(price), error: String(e?.message || e).slice(0, 160), at: Date.now() }).catch(() => {});
    throw e;
  }
}

function safeJson(raw: string): any {
  try { return JSON.parse(raw); } catch { return {}; }
}
function bad(status: number, code: string, message: string): any {
  const e: any = new Error(message);
  e.status = status;
  e.code = code;
  return e;
}
