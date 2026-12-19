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
import { grantPremiumRecurringXp } from "./recurring.ts";

const TIERS: VipTier[] = ["pro", "pro_plus", "premium"];
const INTERVALS: BillingInterval[] = ["monthly", "yearly"];

function periodEnd(interval: BillingInterval): number {
  return Date.now() + (interval === "yearly" ? 365 : 30) * 86400_000;
}

// P189 R7 — optional dbOverride: production always calls rtdb(); the handler
// tests (tests/vip-balance-upgrade.test.ts) drive the REAL handler against a
// transaction-capable mock — the same discipline as the banner pipeline.
export default async function balanceSubscribe(req: any, res: any, user: { uid: string }, dbOverride?: any) {
  const body = typeof req.body === "string" ? safeJson(req.body) : (req.body || {});
  const tier = String(body?.tier || "");
  const interval = String(body?.interval || "") as BillingInterval;
  if (!TIERS.includes(tier as VipTier)) throw bad(400, "BAD_TIER", "Unknown tier");
  if (!INTERVALS.includes(interval)) throw bad(400, "BAD_INTERVAL", "Unknown billing interval");

  const price = PLAN_PRICES[interval][tier as VipTier];
  const database = dbOverride ?? rtdb();
  const coinsRef = database.ref(`economy/${user.uid}/coins`);

  // P187 R1 — THE "NOT ENOUGH BALANCE" BUG, fixed at the root: the old code
  // read `before` AFTER the transaction had already committed, so
  // `after >= before` was ALWAYS true and every purchase — even one with a
  // funded balance — answered 402 INSUFFICIENT_BALANCE. The debit now proves
  // itself inside the transaction: an insufficient balance ABORTS the
  // transaction (committed:false), a sufficient one debits exactly the price.
  // P150 discipline applies verbatim (same bundled SDK): applyLocally:false —
  // the callback must evaluate SERVER data, never a cold local cache — and a
  // single guarded retry whose fresh re-read still shows the balance covers
  // the price (a financial op is never retried blindly).
  const coverRead = async () => Math.round((Number((await coinsRef.get()).val()) || 0) * 100) / 100;
  const runDebit = () => {
    let debited = false;
    const tx = coinsRef.transaction((c: any) => {
      const v = Math.round((Number(c) || 0) * 100) / 100;
      if (v >= price) {
        debited = true;
        return Math.round((v - price) * 100) / 100;
      }
      debited = false;
      return undefined; // clean abort — the row is untouched
    }, false);
    return { tx, debited: () => debited };
  };
  let attempt = runDebit();
  let payTx = await attempt.tx;
  if ((!payTx?.committed || !attempt.debited()) && (await coverRead()) >= price) {
    attempt = runDebit();
    payTx = await attempt.tx;
  }
  const after = Math.round((Number(payTx?.snapshot?.val?.()) || 0) * 100) / 100;
  if (!payTx?.committed || !attempt.debited() || after < 0) {
    throw bad(402, "INSUFFICIENT_BALANCE", "Not enough USD on the balance");
  }

  const now = Date.now();
  const membershipId = `balance:${tier}:${interval}:${now}`;
  const profileRef = database.ref(`users/${user.uid}/profile`);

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

  await database.ref(`whopMemberships/${user.uid}`).update({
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
  await grantXpOnce(database, user.uid, "vip_first", `first:${tier}`, TIER_INITIAL_XP[tier as VipTier], now, (e: any) => logLedger(e as any)).catch(() => { /* never break the grant */ });
  await grantPremiumRecurringXp(user.uid, { membershipId, tier: tier as VipTier, valid: true, status: "active", canceledAt: null, subscribedAt: now, renewalPeriodStart: String(now) }).catch(() => { /* never break the grant */ });

  const balanceAfter = (await coinsRef.get()).val() ?? 0;
  // P189 R7 — UPGRADE discipline: the profile update above REPLACES the old
  // tier in place (one active tier per user — profile + the single
  // whopMemberships node are the only subscription state; there is no second
  // record to deactivate). The xp_first marker is per-TIER (`first:{tier}`),
  // so upgrading grants the new tier's initial XP exactly once — and never
  // re-grants the old tier's.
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
