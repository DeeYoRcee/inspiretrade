/**
 * P184 R2 (owner) — BUY PREMIUM WITH THE SITE BALANCE.
 *
 * /api/whop?action=balance-subscribe  POST { tier, interval }
 *
 * The owner asked for a second payment option next to Whop: the user pays
 * from their InspireTrade USD balance (economy/{uid}/coins — the SAME wallet
 * that buys prop accounts) and gets the entitlement INSTANTLY, no 402
 * payment wall. Whop stays fully available; this is an additional path.
 *
 * Server rules:
 *   · price comes from the SHARED catalog (shared/plan-benefits.ts) — the
 *     client never names an amount;
 *   · the debit is an RTDB transaction on economy/{uid}/coins (atomic — no
 *     double charge, no negative balance);
 *   · the entitlement write mirrors the Whop webhook grant EXACTLY (same
 *     profile fields, same tier welcome bundle, same per-tier initial XP —
 *     the grant helpers are idempotent by their own markers);
 *   · premiumSource = "balance" (owner/admin tooling can tell the paths
 *     apart); the membership record lands in whopMemberships/{uid} with a
 *     `balance:` id so expiry sweeps keep working;
 *   · re-buying the SAME tier+interval while one is ACTIVE is rejected (use
 *     Whop's manage flow or wait for expiry — same policy as Whop).
 */
import { rtdb, logLedger } from "../lib/firebase.ts";
import { PLAN_PRICES, TIER_USERNAME_CAP, TIER_INITIAL_XP, type VipTier, type BillingInterval } from "../../../shared/plan-benefits.ts";
import { grantVipWelcomeBundle } from "./welcome.ts";
import { grantXpOnce } from "../lib/xp-server.ts";
import { grantPremiumRecurringXp } from "./recurring";

const TIERS: VipTier[] = ["pro", "pro_plus", "premium"];
const INTERVALS: BillingInterval[] = ["monthly", "yearly"];

function periodEnd(interval: BillingInterval): number {
  return Date.now() + (interval === "yearly" ? 365 : 30) * 86400_000;
}

export default async function balanceSubscribe(req: any, res: any, user: { uid: string }) {
  const body = typeof req.body === "string" ? safeJson(req.body) : (req.body || {});
  const tier = String(body?.tier || "");
  const interval = String(body?.interval || "") as BillingInterval;
  if (!TIERS.includes(tier as VipTier)) throw bad(400, "BAD_TIER", "Unknown tier");
  if (!INTERVALS.includes(interval)) throw bad(400, "BAD_INTERVAL", "Unknown billing interval");

  const price = PLAN_PRICES[interval][tier as VipTier];
  const coinsRef = rtdb().ref(`economy/${user.uid}/coins`);

  // the SAME atomic debit the market/prop purchases use
  const payTx = await coinsRef.transaction((c: any) => {
    const v = c || 0;
    return v >= price ? Math.round((v - price) * 100) / 100 : v; // never negative
  });
  const before = (await coinsRef.get()).val() || 0;
  const after = payTx?.snapshot?.val?.() ?? 0;
  if (!payTx?.committed || after >= before) {
    throw bad(402, "INSUFFICIENT_BALANCE", "Not enough USD on the balance");
  }

  const now = Date.now();
  const membershipId = `balance:${tier}:${interval}:${now}`;
  const profileRef = rtdb().ref(`users/${user.uid}/profile`);

  // refuse a duplicate while the same plan is already active (from any source)
  const profSnap = await profileRef.get();
  const prof = profSnap.val() || {};
  if (prof.isPremium && prof.premiumPlan === tier && prof.premiumInterval === interval) {
    // refund — the click was a duplicate, never charge twice
    await coinsRef.transaction((c: any) => Math.round(((c || 0) + price) * 100) / 100);
    throw bad(409, "ALREADY_ACTIVE", "This plan is already active on your account");
  }

  const since = typeof prof.premiumSince === "number" ? prof.premiumSince : now;
  await profileRef.update({
    isPremium: true,
    premiumPlan: tier,
    premiumInterval: interval,
    premiumSince: since,
    premiumSource: "balance",
    whopMembershipId: membershipId,
    usernameCap: TIER_USERNAME_CAP[tier as VipTier],
  });

  await rtdb().ref(`whopMemberships/${user.uid}`).update({
    membershipId,
    planId: `balance:${tier}:${interval}`,
    planKey: interval,
    tier,
    interval,
    status: "active",
    valid: true,
    cancelAtPeriodEnd: false,
    canceledAt: null,
    renewalPeriodStart: now,
    renewalPeriodEnd: periodEnd(interval),
    manageUrl: null,
    source: "balance",
    lastEvent: "balance_subscribe",
    subscribedAt: now,
    updatedAt: now,
  });

  await logLedger({ type: "premium_balance_purchase", uid: user.uid, tier, interval, price: String(price), membershipId, at: now });

  // identical rewards to the Whop path — idempotent by their own markers
  await grantVipWelcomeBundle(user.uid, membershipId, tier as VipTier).catch(() => { /* never break the grant */ });
  await grantXpOnce(rtdb(), user.uid, "vip_first", `first:${tier}`, TIER_INITIAL_XP[tier as VipTier], now, (e: any) => logLedger(e as any)).catch(() => { /* never break the grant */ });
  await grantPremiumRecurringXp(user.uid, { membershipId, tier: tier as VipTier, valid: true, status: "active", canceledAt: null, subscribedAt: now, renewalPeriodStart: String(now) }).catch(() => { /* never break the grant */ });

  const balanceAfter = (await coinsRef.get()).val() ?? 0;
  return res.status(200).json({
    ok: true,
    tier,
    interval,
    price,
    balance: balanceAfter,
    membershipId,
  });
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
