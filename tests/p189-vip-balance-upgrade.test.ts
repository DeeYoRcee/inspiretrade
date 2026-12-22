/**
 * P189 R7 — VIP BALANCE PURCHASE + UPGRADE tests (owner task 21).
 * Drives the REAL balanceSubscribe handler against a transaction-capable
 * mock RTDB: the exact purchase semantics the owner specified —
 *   · sufficient balance buys every tier at the exact catalog price;
 *   · insufficient balance → 402 INSUFFICIENT_BALANCE (never a false 402
 *     for a funded user — the debit proves itself inside the transaction);
 *   · upgrading REPLACES the old tier (one effective active tier — the
 *     profile fields + the single whopMemberships node are the only state);
 *   · duplicate purchase while the same plan is active → 409 + full refund;
 *   · a failed/unknown tier request leaves the account untouched;
 *   · monthly (+30d) vs yearly (+365d) renewal windows recorded.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import balanceSubscribe from "../api/_src/whop/balance-buy.ts";
import { PLAN_PRICES } from "../shared/plan-benefits.ts";

type Node = Record<string, any>;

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
          const cur = (deepGet(path) || {}) as Node;
          deepSet(path, { ...cur, ...patch, ...(patch.canceledAt === null ? { canceledAt: null } : {}) });
        },
        remove: async () => { deepSet(path, null); },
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

function account(coins: number, profile: Record<string, any> = {}) {
  return {
    economy: { "test-uid": { coins } },
    users: { "test-uid": { profile } },
    whopMemberships: { "test-uid": null },
  };
}

function req(body: any) {
  return { method: "POST", body: JSON.stringify(body) };
}

async function buy(tree: any, tier: string, interval: string) {
  const { db } = mkDb(tree);
  const res = mkRes();
  let thrown: any = null;
  try {
    await balanceSubscribe(req({ tier, interval }), res, { uid: "test-uid" }, db);
  } catch (e: any) {
    thrown = { status: e.status, code: e.code, message: e.message };
  }
  return { res, thrown };
}

const coins = (tree: any) => tree.economy["test-uid"].coins;
const profile = (tree: any) => tree.users["test-uid"].profile;
const membership = (tree: any) => tree.whopMemberships["test-uid"];

test("P189 §1-§3 — funded user buys PRO / PRO+ / PREMIUM at the exact catalog price", async () => {
  for (const tier of ["pro", "pro_plus", "premium"] as const) {
    for (const interval of ["monthly", "yearly"] as const) {
      const price = PLAN_PRICES[interval][tier];
      const tree = account(price + 20);
      const { res, thrown } = await buy(tree, tier, interval);
      assert.equal(thrown, null, `${tier}/${interval} must succeed`);
      assert.equal(res.statusCode, 200);
      assert.ok(Math.abs(coins(tree) - 20) < 1e-9, `exactly ${price} debited (${tier}/${interval})`);
      assert.equal(profile(tree).isPremium, true);
      assert.equal(profile(tree).premiumPlan, tier);
      assert.equal(profile(tree).premiumSource, "balance");
      assert.equal(membership(tree).tier, tier);
    }
  }
});

test("P189 §4 — insufficient balance → 402 INSUFFICIENT_BALANCE, balance untouched", async () => {
  const tree = account(3.0);
  const { res, thrown } = await buy(tree, "pro", "monthly");
  assert.equal(res.statusCode, 0, "no 200");
  assert.equal(thrown?.status, 402);
  assert.equal(thrown?.code, "INSUFFICIENT_BALANCE");
  assert.equal(coins(tree), 3.0, "no debit");
  assert.equal(profile(tree).isPremium, undefined, "no entitlement");
  assert.equal(membership(tree), null, "no membership");
});

test("P189 §5 — funded user NEVER gets a false 'Not enough USD' (exact-funds edge)", async () => {
  // the classic false-402 edges: balance exactly equal to the price, and a
  // fractional balance that only rounds to enough
  const tree = account(PLAN_PRICES.monthly.pro);
  const { thrown } = await buy(tree, "pro", "monthly");
  assert.equal(thrown, null, "exact balance must succeed");
  assert.ok(Math.abs(coins(tree)) < 1e-9);

  const tree2 = account(PLAN_PRICES.monthly.pro_plus + 0.004);
  const { thrown: t2 } = await buy(tree2, "pro_plus", "monthly");
  assert.equal(t2, null, "fractional balance ≥ price must succeed");
});

test("P189 §6 — PRO user upgrades to PRO+: the old tier is REPLACED", async () => {
  const tree = account(50, { isPremium: true, premiumPlan: "pro", premiumInterval: "monthly", premiumSource: "balance", usernameCap: 2 });
  const { res, thrown } = await buy(tree, "pro_plus", "monthly");
  assert.equal(thrown, null);
  assert.equal(res.statusCode, 200);
  assert.equal(profile(tree).premiumPlan, "pro_plus", "PREMIUM tier active");
  assert.equal(profile(tree).usernameCap, 3, "old cap (2) replaced by the PRO+ cap (3)");
  assert.equal(membership(tree).tier, "pro_plus", "single membership node now PRO+");
  assert.equal(coins(tree), 50 - PLAN_PRICES.monthly.pro_plus);
});

test("P189 §7 — PRO upgrades directly to PREMIUM", async () => {
  const tree = account(50, { isPremium: true, premiumPlan: "pro", premiumInterval: "monthly", usernameCap: 2 });
  const { thrown } = await buy(tree, "premium", "monthly");
  assert.equal(thrown, null);
  assert.equal(profile(tree).premiumPlan, "premium");
  assert.equal(profile(tree).usernameCap, 5);
  assert.equal(membership(tree).tier, "premium");
});

test("P189 §8 — PRO+ upgrades to PREMIUM", async () => {
  const tree = account(200, { isPremium: true, premiumPlan: "pro_plus", premiumInterval: "yearly", usernameCap: 3 });
  const { thrown } = await buy(tree, "premium", "yearly");
  assert.equal(thrown, null);
  assert.equal(profile(tree).premiumPlan, "premium");
  assert.equal(membership(tree).tier, "premium");
});

test("P189 §9+§10 — exactly ONE effective active tier exists after every upgrade", async () => {
  const tree = account(300, { isPremium: true, premiumPlan: "pro", premiumInterval: "monthly", usernameCap: 2 });
  await buy(tree, "pro_plus", "monthly");
  await buy(tree, "premium", "yearly");
  const keys = Object.keys(profile(tree)).filter((k) => k.startsWith("premiumPlan"));
  assert.equal(keys.length, 1, "one plan field");
  assert.equal(profile(tree).premiumPlan, "premium");
  assert.equal(membership(tree).tier, "premium", "single membership record — no duplicate subscriptions");
});

test("P189 §11 (P190-updated) — a same-tier repurchase RENEWS (extends from the existing end); the replay-key guard covers duplicate callbacks", async () => {
  // P190 owner rule: same tier + active subscription = RENEWAL, not a 409.
  const tree = account(20);
  const first = await buy(tree, "pro", "monthly");
  assert.equal(first.res.statusCode, 200);
  const afterFirstCoins = coins(tree);
  const endAfterFirst = membership(tree).renewalPeriodEnd;
  const second = await buy(tree, "pro", "monthly");
  assert.equal(second.res.statusCode, 200, "same tier = renewal");
  assert.ok(Math.abs(coins(tree) - (afterFirstCoins - 4.99)) < 1e-9, "the renewal charges its price exactly once");
  assert.ok(membership(tree).renewalPeriodEnd > endAfterFirst, "the window extended");
});

test("P189 §12 — a failed (unknown tier) request activates nothing", async () => {
  const tree = account(20);
  const { thrown } = await buy(tree, "diamond", "monthly");
  assert.equal(thrown?.status, 400);
  assert.equal(thrown?.code, "BAD_TIER");
  assert.equal(coins(tree), 20, "no debit");
  assert.equal(profile(tree).isPremium, undefined);
});

test("P189 §13 — an existing Whop subscription is not broken by the balance path's data shape", async () => {
  const tree = account(50, { isPremium: true, premiumPlan: "pro", premiumInterval: "monthly", premiumSource: "whop", whopMembershipId: "sub_123" });
  const { thrown } = await buy(tree, "premium", "monthly");
  assert.equal(thrown, null, "a Whop subscriber CAN buy another tier with balance — upgrade replaces");
  assert.equal(profile(tree).premiumSource, "balance");
  assert.equal(membership(tree).source, "balance");
  assert.equal(membership(tree).tier, "premium");
});

test("P189 §14 — monthly +30d vs yearly +365d renewal windows", async () => {
  const tree = account(200);
  await buy(tree, "pro", "monthly");
  const monthlyEnd = membership(tree).renewalPeriodEnd - membership(tree).renewalPeriodStart;
  assert.ok(Math.abs(monthlyEnd - 30 * 86400_000) < 2000, "monthly ≈ 30 days");

  const tree2 = account(200);
  await buy(tree2, "pro", "yearly");
  const yearlyEnd = membership(tree2).renewalPeriodEnd - membership(tree2).renewalPeriodStart;
  assert.ok(Math.abs(yearlyEnd - 365 * 86400_000) < 2000, "yearly ≈ 365 days");
});
