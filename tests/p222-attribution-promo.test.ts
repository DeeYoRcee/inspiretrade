/**
 * P222 — PARTNER ATTRIBUTION & PROMO CODE AUDIT (owner PART 1 + PART 3)
 * and SL/TP OFFLINE RELIABILITY deltas (owner PART 2).
 *
 * Attribution priority rule (owner-defined, now explicit in code):
 *   · HOLAT A — arrive via a partner LINK/promo → referrals/{uid}/referredBy
 *     claims at registration (30-day window, untouched) → EVERY purchase
 *     commissions that partner via the ledger, even with NO code at checkout.
 *   · HOLAT B — arrive with NO attribution → a VALID approved-partner promo
 *     code applied at checkout attributes THIS purchase's commission to the
 *     code's partner (7% of the actually-paid, i.e. DISCOUNTED, price).
 *   · A link + ANY checkout promo → the LINK partner keeps the commission;
 *     the promo only discounts. ONE commission per order, never two
 *     (deterministic set-once row id survives duplicate webhooks).
 *
 * The behavioral tests drive the REAL creditPartnerCommission with an
 * injected admin-SDK-shaped db (the P120 harness pattern) — the same
 * settlement logic production runs.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { evaluateAccount, checkExitTrigger, type PositionLike, type Quote } from "../shared/trading-engine.ts";

type Node = Record<string, any>;
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

function makeAdminSdkRtdb(seed: Node = {}) {
  const tree: Node = JSON.parse(JSON.stringify(seed));
  const deepGet = (path: string): any =>
    path.split("/").reduce<any>((acc, k) => (acc == null ? undefined : acc[k]), tree) ?? null;
  const deepSet = (path: string, v: any) => {
    const keys = path.split("/");
    const last = keys.pop()!;
    let cur: any = tree;
    for (const k of keys) { if (typeof cur[k] !== "object" || cur[k] === null) cur[k] = {}; cur = cur[k]; }
    cur[last] = v;
  };
  return {
    tree,
    db: {
      ref(path: string) {
        return {
          get: async () => ({ val: () => deepGet(path), exists: () => deepGet(path) != null }),
          once: async () => ({ val: () => deepGet(path) }),
          set: async (v: any) => { deepSet(path, v); },
          transaction: async (fn: (cur: any) => any) => {
            let next = fn(null); // locally-null speculative pass
            if (next === undefined) return { committed: false, snapshot: { val: () => null } };
            const server = deepGet(path);
            next = fn(server); // honest server round
            if (next === undefined) return { committed: false, snapshot: { val: () => server } };
            if (JSON.stringify(next) === JSON.stringify(server)) return { committed: false, snapshot: { val: () => server } };
            deepSet(path, next);
            return { committed: true, snapshot: { val: () => next } };
          },
        };
      },
    },
  };
}

const A = "partnerA", B = "partnerB", BUYER = "buyerUid";
const NOW = Date.now();
const seed = () => ({
  refCodes: { LANKA01: A, BCODE22: B },
  partners: {
    [A]: { status: "approved", name: "Partner A", balances: { pending: 0, available: 0, paid: 0, reversed: 0 } },
    [B]: { status: "approved", name: "Partner B", balances: { pending: 0, available: 0, paid: 0, reversed: 0 } },
  },
  referrals: {},
});
const rows = (tree: Node) => Object.values(tree.partnerCommissions || {}) as any[];

// ---------------------------------------------------------------------------
// PART 1 §1 — HOLAT A: link attribution survives a codeless checkout
// ---------------------------------------------------------------------------
test("P222 HOLAT A — A-link arrival, purchase WITHOUT a code → A earns 7%", async () => {
  const { creditPartnerCommission } = await import("../api/_src/lib/partner-ledger.ts");
  const s = seed(); s.referrals = { [BUYER]: { referredBy: A, referredAt: NOW - 3 * 86400e3 } };
  const { db, tree } = makeAdminSdkRtdb(s);
  const r = await creditPartnerCommission({ source: "402pay", artifactId: "pay_a1", customerUid: BUYER, priceUsd: 100, kind: "1step" } as any, db);
  assert.deepEqual(r, { created: true });
  const list = rows(tree);
  assert.equal(list.length, 1);
  assert.equal(list[0].partnerUid, A, "the ORIGINAL link partner keeps the purchase");
  assert.equal(list[0].amountUsd, 7, "7% of the paid price");
  assert.equal(list[0].attribution, "referral");
  assert.equal(tree.partners[A].balances.pending, 7);
});

// ---------------------------------------------------------------------------
// PART 1 §1 — HOLAT B: no attribution, promo code at checkout → B earns 7%
// ---------------------------------------------------------------------------
test("P222 HOLAT B — no referral, B's code at checkout → B earns 7% of the DISCOUNTED price", async () => {
  const { creditPartnerCommission } = await import("../api/_src/lib/partner-ledger.ts");
  const { db, tree } = makeAdminSdkRtdb(seed()); // buyer has NO referrals node
  // the caller (orders.ts) passes the SERVER-resolved promo partner and the
  // actually-paid (discounted) price: $100 original → $95 charged
  const r = await creditPartnerCommission({ source: "wallet", artifactId: "ord_b1", customerUid: BUYER, priceUsd: 95, kind: "1step", promoPartnerUid: B } as any, db);
  assert.deepEqual(r, { created: true });
  const list = rows(tree);
  assert.equal(list.length, 1);
  assert.equal(list[0].partnerUid, B, "the CODE's partner gets the commission");
  assert.equal(list[0].amountUsd, 6.65, "7% of the discounted $95 (2dp)");
  assert.equal(list[0].attribution, "promo-code");
  assert.equal(tree.partners[B].balances.pending, 6.65);
  assert.equal(tree.partners[A].balances.pending, 0, "A untouched");
});

// ---------------------------------------------------------------------------
// PART 1 §2 — priority: link + same/different partner code → ONE commission
// ---------------------------------------------------------------------------
test("P222 priority — A-link + A's code: ONE commission, attribution stays referral", async () => {
  const { creditPartnerCommission } = await import("../api/_src/lib/partner-ledger.ts");
  const s = seed(); s.referrals = { [BUYER]: { referredBy: A, referredAt: NOW - DAY0() } };
  const { db, tree } = makeAdminSdkRtdb(s);
  await creditPartnerCommission({ source: "402pay", artifactId: "pay_same", customerUid: BUYER, priceUsd: 95, kind: "1step", promoPartnerUid: A } as any, db);
  const list = rows(tree);
  assert.equal(list.length, 1, "ONE row — the promo never duplicates");
  assert.equal(list[0].partnerUid, A);
  assert.equal(list[0].attribution, "referral", "the LINK attribution wins");
  assert.equal(list[0].amountUsd, 6.65, "7% of the actually-paid (discounted) price");
});
test("P222 priority — A-link + B's code: A keeps the commission, B gets NOTHING", async () => {
  const { creditPartnerCommission } = await import("../api/_src/lib/partner-ledger.ts");
  const s = seed(); s.referrals = { [BUYER]: { referredBy: A, referredAt: NOW - DAY0() } };
  const { db, tree } = makeAdminSdkRtdb(s);
  await creditPartnerCommission({ source: "402pay", artifactId: "pay_mix", customerUid: BUYER, priceUsd: 95, kind: "2step", promoPartnerUid: B } as any, db);
  const list = rows(tree);
  assert.equal(list.length, 1);
  assert.equal(list[0].partnerUid, A, "referral attribution > checkout promo (owner-defined)");
  assert.equal(tree.partners[B].balances.pending, 0, "no second commission for the promo partner");
});

// ---------------------------------------------------------------------------
// PART 3 table — invalid code, duplicates, failed payments
// ---------------------------------------------------------------------------
test("P222 invalid code — an unresolvable code carries NO promo partner → no-referrer", async () => {
  const { creditPartnerCommission } = await import("../api/_src/lib/partner-ledger.ts");
  const { db, tree } = makeAdminSdkRtdb(seed());
  // resolveOrderPromo returned null (invalid) → the caller passes promoPartnerUid: null
  const r = await creditPartnerCommission({ source: "wallet", artifactId: "ord_bad", customerUid: BUYER, priceUsd: 95, kind: "1step", promoPartnerUid: null } as any, db);
  assert.deepEqual(r, { created: false, reason: "no-referrer" });
  assert.equal(rows(tree).length, 0);
});
test("P222 suspended promo partner never earns (HOLAT B requires approved)", async () => {
  const { creditPartnerCommission } = await import("../api/_src/lib/partner-ledger.ts");
  const s = seed(); s.partners[B].status = "suspended";
  const { db, tree } = makeAdminSdkRtdb(s);
  const r = await creditPartnerCommission({ source: "wallet", artifactId: "ord_susp", customerUid: BUYER, priceUsd: 95, kind: "1step", promoPartnerUid: B } as any, db);
  assert.deepEqual(r, { created: false, reason: "no-referrer" });
  assert.equal(rows(tree).length, 0);
});
test("P222 duplicate webhook — the deterministic row id pays EXACTLY once", async () => {
  const { creditPartnerCommission } = await import("../api/_src/lib/partner-ledger.ts");
  const { db, tree } = makeAdminSdkRtdb(seed());
  const args = { source: "402pay", artifactId: "pay_dup", customerUid: BUYER, priceUsd: 95, kind: "1step", promoPartnerUid: B } as any;
  assert.deepEqual(await creditPartnerCommission(args, db), { created: true });
  const second = await creditPartnerCommission({ ...args }, db);
  assert.equal(second.created, false);
  assert.equal(second.reason, "duplicate-commission");
  assert.equal(rows(tree).length, 1);
  assert.equal(tree.partners[B].balances.pending, 6.65, "credited exactly once");
});
test("P222 self-attribution blocked — a buyer cannot use their OWN promo code", async () => {
  const { creditPartnerCommission } = await import("../api/_src/lib/partner-ledger.ts");
  const s = seed(); s.partners[BUYER] = { status: "approved", balances: { pending: 0, available: 0, paid: 0, reversed: 0 } };
  const { db, tree } = makeAdminSdkRtdb(s);
  const r = await creditPartnerCommission({ source: "wallet", artifactId: "ord_self", customerUid: BUYER, priceUsd: 95, kind: "1step", promoPartnerUid: BUYER } as any, db);
  assert.deepEqual(r, { created: false, reason: "no-referrer" });
  assert.equal(rows(tree).length, 0);
});

// ---------------------------------------------------------------------------
// PART 2 — SL/TP offline reliability (the wiring that removes the delay)
// ---------------------------------------------------------------------------
const q = (bid: number, ask: number, age = 0): Quote =>
  ({ mid: (bid + ask) / 2, bid, ask, time: Date.now() - age, source: "test", live: true } as Quote);
const pos = (o: Partial<PositionLike> & { id: string; side: "buy" | "sell"; entry: number }): PositionLike =>
  ({ lots: 0.1, sl: null, tp: null, tsPct: 0, symbol: "BTCUSD", openedAt: Date.now() - 1000, ...o } as PositionLike);

test("P222 PART 2 — an OFFLINE overshoot triggers on the FIRST server evaluation", () => {
  // the trader is offline for hours; the price gapped far past the levels —
  // the moment ANY trusted evaluation runs, the correct sides must close
  const evalAt = (positions: PositionLike[], bid: number, ask: number) => {
    // a huge balance keeps stop-out out of the way so the trigger matrix is
    // exercised pure (stop-out has its own P206 coverage)
    return evaluateAccount({ balance: 1e9, positions, orders: [], quotes: { BTCUSD: q(bid, ask) }, prices: {}, leverage: 100 });
  };
  // crash gap (50) — far below the BUY levels and the SELL TP
  const crash = evalAt([
    pos({ id: "a", side: "buy", entry: 100, sl: 95 }),
    pos({ id: "b", side: "buy", entry: 100, tp: 105 }),
    pos({ id: "d", side: "sell", entry: 100, tp: 95 }),
  ], 50, 50.5);
  const crashById = new Map(crash.exits.map((e: any) => [e.positionId, e.reason]));
  assert.equal(crashById.get("a"), "sl", "BUY + SL fires on the first evaluation after the gap");
  assert.equal(crashById.get("b"), undefined, "BUY + TP cannot fire below the target (bid < tp)");
  assert.equal(crashById.get("d"), "tp", "SELL + TP fires (ask <= tp) on the same tick");
  assert.equal(checkExitTrigger(pos({ id: "c", side: "sell", entry: 100, sl: 105 }), q(105.5, 106)), "sl", "SELL + SL fires on the ask rising past it");
  // rally gap (110) — far above the SELL SL and the BUY TP
  const rally = evalAt([
    pos({ id: "b", side: "buy", entry: 100, tp: 105 }),
    pos({ id: "c", side: "sell", entry: 100, sl: 105 }),
  ], 110, 110.5);
  const rallyById = new Map(rally.exits.map((e: any) => [e.positionId, e.reason]));
  assert.equal(rallyById.get("b"), "tp", "BUY + TP fires on the first evaluation after the gap (bid >= tp)");
  assert.equal(rallyById.get("c"), "sl", "SELL + SL fires on the same tick (ask >= sl)");
});

test("P222 PART 2 — the chain transport is hardened (bypass header + visible blocks)", () => {
  const cron = read("../api/_src/trading/cron.ts");
  assert.ok(cron.includes("x-vercel-protection-bypass"), "the hop carries the Deployment-Protection bypass when configured");
  assert.ok(cron.includes("VERCEL_PROTECTION_BYPASS"), "the bypass secret comes from env (owner sets it in the Vercel dashboard)");
  assert.ok(cron.includes("chain_hop_blocked"), "a blocked hop raises a THROTTLED admin alert (never silent)");
  assert.ok(cron.includes("lagMeanMs") && cron.includes("lagMaxMs"), "the monitoring doc aggregates trigger-detection lag");
  const index = read("../api/_src/trading/index.ts");
  assert.ok(index.includes("kickAfterMutation(req); // P222 — new exposure wakes the chain immediately"), "order placement re-seeds the chain");
  assert.ok(index.includes("kickAfterMutation(req); // P222 — exposure changed, keep the chain warm"), "manual close re-seeds the chain");
  const store = read("../api/_src/trading/store.ts");
  assert.ok(store.includes("detectionLagMs") && store.includes("quoteAt"), "automated closes carry lastQuoteAt/triggerDetectedAt/detectionLagMs");
  assert.ok(store.includes("lagSamples"), "evaluate returns the lag samples for cron aggregation");
});

test("P222 PART 2 — the settlement points credit the RESOLVED partner + pass the promo (source wiring)", () => {
  const orders = read("../api/_src/wallet/orders.ts");
  const deposits = read("../api/_src/admin/deposits.ts");
  assert.ok(orders.includes("promoPartnerUid: promo?.partnerUid ?? null"), "wallet rail passes the promo partner");
  assert.ok(orders.includes("promoPartnerUid: payment.promoPartnerUid ? String(payment.promoPartnerUid) : null"), "webhook rail passes the promo partner");
  assert.ok(deposits.includes("promoPartnerUid: current.promoPartnerUid ? String(current.promoPartnerUid) : null"), "p2p rail passes the promo partner");
  assert.ok(orders.includes("const exclusive = await claimSettlement(payRef);"), "webhook settlement stays exclusively-claimed (failed payments never reach the credit)");
  assert.ok(read("../api/_src/lib/partner-core.ts").includes('attribution: "promo-code"'), "the decision carries the attribution audit field");
});

function DAY0(): number { return 3 * 86400e3; }
