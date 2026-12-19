/**
 * P190 T6 — VIP RENEWALS, EXTENSIONS AND UPGRADES tests (owner-required
 * scenarios). Drives the REAL balanceSubscribe handler against a
 * transaction-capable mock RTDB:
 *   §1  active PREMIUM (1 month left) + monthly PREMIUM  = 2 months left
 *   §2  active PRO (1 month left) + monthly PRO          = 2 months left
 *   §3  active PRO+ (1 month left) + monthly PRO+        = 2 months left
 *   §4  active yearly PREMIUM + yearly PREMIUM           = +1 year
 *   §5  active PRO + PREMIUM purchase                    = PREMIUM only
 *   §6  active PRO+ + PREMIUM purchase                   = PREMIUM only
 *   §7  duplicate payment callback (same purchaseKey)    = no second extend
 *   §8  failed purchases                                 = nothing changes
 * Plus the P189 regression set: exact-price debits on every tier/interval,
 * no false 402 with exact funds, downgrade refused, whop source replaced,
 * one effective active tier, monthly/yearly windows.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import balanceSubscribe from "../api/_src/whop/balance-buy.ts";
import { PLAN_PRICES } from "../shared/plan-benefits.ts";

const DAY = 86400_000;
const MONTH = 30 * DAY;
const YEAR = 365 * DAY;

function mkDb(tree: Record<string, any>) {
  const deepGet = (path: string) =>
    path.split("/").filter(Boolean).reduce((acc: any, k: string) => (acc == null ? acc : acc[k]), tree as any);
  const deepSet = (path: string, v: any) => {
    const parts = path.split("/").filter(Boolean);
    let acc = tree as any;
    for (let i = 0; i < parts.length - 1; i++) {
      if (typeof acc[parts[i]] !== "object" || acc[parts[i]] === null) acc[parts[i]] = {};
      acc = acc[parts[i]];
    }
    acc[parts[parts.length - 1]] = v;
  };
  return {
    db: {
      ref: (path: string) => ({
        get: async () => ({ val: () => deepGet(path), exists: () => deepGet(path) != null }),
        set: async (v: any) => { deepSet(path, v); },
        update: async (patch: Record<string, any>) => {
          const cur = (deepGet(path) || {}) as Record<string, any>;
          deepSet(path, { ...cur, ...patch });
        },
        remove: async () => { deepSet(path, null); },
        // P190 proven pattern semantics: the update fn NEVER aborts for the
        // debit (unchanged value = commit); it DOES abort (undefined) for the
        // orderKey replay guard — both honored here.
        transaction: async (fn: (cur: any) => any) => {
          const cur = deepGet(path);
          const next = fn(cur);
          if (next === undefined) return { committed: false, snapshot: { val: () => cur } };
          deepSet(path, next);
          return { committed: true, snapshot: { val: () => next } };
        },
      }),
    },
    tree,
  };
}

function mkRes() {
  const res: any = { statusCode: 0, body: null };
  res.status = (code: number) => { res.statusCode = code; return res; };
  res.json = (payload: any) => { res.body = payload; return res; };
  return res;
}

function funded(coins: number, profile: Record<string, any> = {}, membership: Record<string, any> | null = null) {
  return {
    economy: { "test-uid": { coins } },
    users: { "test-uid": { profile } },
    whopMemberships: { "test-uid": membership },
  };
}

async function buy(tree: any, tier: string, interval: string, purchaseKey?: string) {
  const { db } = mkDb(tree);
  const res = mkRes();
  let thrown: any = null;
  try {
    await balanceSubscribe({ method: "POST", body: JSON.stringify({ tier, interval, purchaseKey }) }, res, { uid: "test-uid" }, db);
  } catch (e: any) {
    thrown = { status: e.status, code: e.code, message: e.message };
  }
  return { res, thrown, body: res.body };
}

const coins = (t: any) => t.economy["test-uid"].coins;
const profile = (t: any) => t.users["test-uid"].profile;
const membership = (t: any) => t.whopMemberships["test-uid"];

// ── §1-§3: same-tier monthly renewal = +1 month FROM THE EXISTING END ──
for (const [n, tier] of [["§1", "premium"], ["§2", "pro"], ["§3", "pro_plus"]] as const) {
  test(`P190 ${n} — active ${tier} (1 month left) + monthly ${tier} = 2 months left`, async () => {
    const end = Date.now() + MONTH; // 1 month remaining
    const tree = funded(PLAN_PRICES.monthly[tier as "pro"], { isPremium: true, premiumPlan: tier, premiumInterval: "monthly" }, { membershipId: "balance:orig", tier, interval: "monthly", renewalPeriodEnd: end, subscribedAt: end - MONTH });
    const { thrown, body } = await buy(tree, tier, "monthly");
    assert.equal(thrown, null);
    assert.equal(body.extended, true, "renewal flag");
    assert.ok(Math.abs(membership(tree).renewalPeriodEnd - (end + MONTH)) < 2000, "extended from the EXISTING end (+1 month), not from now");
    assert.equal(membership(tree).tier, tier);
    assert.equal(membership(tree).membershipId, "balance:orig", "no second subscription record");
    assert.ok(Math.abs(coins(tree) - 0) < 1e-9, "exactly one monthly price charged");
    assert.equal(profile(tree).premiumPlan, tier);
  });
}

// ── §4: yearly renewal = +1 year ──
test("P190 §4 — active yearly PREMIUM + another yearly PREMIUM = expiration extends by one year", async () => {
  const end = Date.now() + YEAR;
  const tree = funded(PLAN_PRICES.yearly.premium, { isPremium: true, premiumPlan: "premium", premiumInterval: "yearly" }, { membershipId: "balance:orig-y", tier: "premium", interval: "yearly", renewalPeriodEnd: end, subscribedAt: end - YEAR });
  const { thrown } = await buy(tree, "premium", "yearly");
  assert.equal(thrown, null);
  assert.ok(Math.abs(membership(tree).renewalPeriodEnd - (end + YEAR)) < 3000, "+1 year from the existing end");
});

// ── §5/§6: upgrades replace the old tier ──
for (const [n, from] of [["§5", "pro"], ["§6", "pro_plus"]] as const) {
  test(`P190 ${n} — active ${from.toUpperCase()} + PREMIUM purchase = PREMIUM becomes the only effective active tier`, async () => {
    const tree = funded(PLAN_PRICES.monthly.premium, { isPremium: true, premiumPlan: from, premiumInterval: "monthly", usernameCap: from === "pro" ? 2 : 3 }, { membershipId: `balance:${from}`, tier: from, interval: "monthly", renewalPeriodEnd: Date.now() + MONTH });
    const { thrown, body } = await buy(tree, "premium", "monthly");
    assert.equal(thrown, null);
    assert.equal(body.extended, false, "an upgrade is a fresh period, not an extension");
    assert.equal(profile(tree).premiumPlan, "premium");
    assert.equal(profile(tree).usernameCap, 5);
    assert.equal(membership(tree).tier, "premium");
    const planFields = Object.keys(profile(tree)).filter((k) => k.startsWith("premiumPlan"));
    assert.equal(planFields.length, 1, "one plan field — old tier fully replaced");
  });
}

// ── §7: duplicate payment callback = no second extend ──
test("P190 §7 — duplicate payment callback (same purchaseKey) never extends the expiration twice", async () => {
  const tree = funded(PLAN_PRICES.monthly.pro * 2, {}, null);
  const key = "dup-callback-key-1";
  const first = await buy(tree, "pro", "monthly", key);
  assert.equal(first.thrown, null);
  const endAfterFirst = membership(tree).renewalPeriodEnd;
  const coinsAfterFirst = coins(tree);
  const second = await buy(tree, "pro", "monthly", key); // the SAME callback replayed
  assert.equal(second.thrown?.status, 409);
  assert.equal(second.thrown?.code, "PURCHASE_KEY_USED");
  assert.equal(membership(tree).renewalPeriodEnd, endAfterFirst, "expiration NOT extended twice");
  assert.equal(coins(tree), coinsAfterFirst, "no second charge");
});

// ── §8: failed purchases never extend / never charge ──
test("P190 §8 — failed purchases never extend subscription expiration (insufficient funds)", async () => {
  const end = Date.now() + MONTH;
  const tree = funded(1.0, { isPremium: true, premiumPlan: "pro", premiumInterval: "monthly" }, { membershipId: "balance:orig", tier: "pro", interval: "monthly", renewalPeriodEnd: end });
  const { thrown } = await buy(tree, "pro", "monthly");
  assert.equal(thrown?.status, 402);
  assert.equal(thrown?.code, "INSUFFICIENT_BALANCE");
  assert.equal(membership(tree).renewalPeriodEnd, end, "expiration untouched");
  assert.equal(coins(tree), 1.0, "no debit");
});

test("P190 §8b — a failed (unknown tier) request activates nothing", async () => {
  const tree = funded(20);
  const { thrown } = await buy(tree, "diamond", "monthly");
  assert.equal(thrown?.status, 400);
  assert.equal(thrown?.code, "BAD_TIER");
  assert.equal(coins(tree), 20);
  assert.equal(profile(tree).isPremium, undefined);
});

// ── P189 regression set ──
test("P190 R-a — every tier/interval debits the EXACT catalog price", async () => {
  for (const tier of ["pro", "pro_plus", "premium"] as const) {
    for (const interval of ["monthly", "yearly"] as const) {
      const price = PLAN_PRICES[interval][tier];
      const tree = funded(price + 20);
      const { thrown } = await buy(tree, tier, interval);
      assert.equal(thrown, null, `${tier}/${interval}`);
      assert.ok(Math.abs(coins(tree) - 20) < 1e-9, `exactly ${price} (${tier}/${interval})`);
      assert.equal(profile(tree).isPremium, true);
    }
  }
});

test("P190 R-b — funded user NEVER gets a false 'Not enough USD' (exact-funds + fractional edges)", async () => {
  const tree = funded(PLAN_PRICES.monthly.pro);
  const { thrown } = await buy(tree, "pro", "monthly");
  assert.equal(thrown, null, "exact balance succeeds");
  assert.ok(Math.abs(coins(tree)) < 1e-9);
  const tree2 = funded(PLAN_PRICES.monthly.pro_plus + 0.004);
  const { thrown: t2 } = await buy(tree2, "pro_plus", "monthly");
  assert.equal(t2, null, "fractional balance ≥ price succeeds");
});

test("P190 R-c — downgrade purchase is REFUSED: the paid higher tier keeps its remaining time", async () => {
  const end = Date.now() + MONTH;
  const tree = funded(PLAN_PRICES.monthly.pro, { isPremium: true, premiumPlan: "premium", premiumInterval: "monthly", usernameCap: 5 }, { membershipId: "balance:prem", tier: "premium", interval: "monthly", renewalPeriodEnd: end });
  const { thrown } = await buy(tree, "pro", "monthly");
  assert.equal(thrown?.status, 409);
  assert.equal(thrown?.code, "DOWNGRADE_BLOCKED");
  assert.equal(membership(tree).tier, "premium", "the higher tier survives untouched");
  assert.equal(membership(tree).renewalPeriodEnd, end);
  assert.equal(coins(tree), PLAN_PRICES.monthly.pro, "no charge");
});

test("P190 R-d — an existing Whop subscription is replaced, not duplicated, on a balance upgrade", async () => {
  const tree = funded(PLAN_PRICES.monthly.premium, { isPremium: true, premiumPlan: "pro", premiumInterval: "monthly", premiumSource: "whop", whopMembershipId: "sub_123" }, { membershipId: "sub_123", tier: "pro", interval: "monthly", renewalPeriodEnd: Date.now() + MONTH, source: "whop" });
  const { thrown } = await buy(tree, "premium", "monthly");
  assert.equal(thrown, null);
  assert.equal(profile(tree).premiumSource, "balance");
  assert.equal(membership(tree).source, "balance");
  assert.equal(membership(tree).tier, "premium", "single membership node now PREMIUM");
});

test("P190 R-e — monthly +30d vs yearly +365d windows for NEW subscriptions", async () => {
  const tree = funded(200);
  await buy(tree, "pro", "monthly");
  const m = membership(tree).renewalPeriodEnd - membership(tree).renewalPeriodStart;
  assert.ok(Math.abs(m - MONTH) < 2000);
  const tree2 = funded(200);
  await buy(tree2, "pro", "yearly");
  const y = membership(tree2).renewalPeriodEnd - membership(tree2).renewalPeriodStart;
  assert.ok(Math.abs(y - YEAR) < 3000);
});

test("P190 R-f — cross-interval same-tier renewal also extends the existing end", async () => {
  const end = Date.now() + MONTH; // monthly active
  const tree = funded(PLAN_PRICES.yearly.premium, { isPremium: true, premiumPlan: "premium", premiumInterval: "monthly" }, { membershipId: "balance:orig", tier: "premium", interval: "monthly", renewalPeriodEnd: end });
  const { thrown, body } = await buy(tree, "premium", "yearly");
  assert.equal(thrown, null);
  assert.equal(body.extended, true);
  assert.ok(Math.abs(membership(tree).renewalPeriodEnd - (end + YEAR)) < 3000, "yearly purchase extends the active monthly by one year from its end — no paid time is discarded");
});
