/**
 * P179 — partner WITHDRAWAL SETTLEMENT regression tests (the P0 fund-loss fix).
 *
 * Incident: the owner-rejection refund transaction carried a nonsense solvency
 * guard (`available < amount → abort`) — a refund ADDS reserved money and can
 * never be "insufficient". When concurrent withdrawals had drained the
 * available bucket, the refund silently aborted while the row already read
 * `rejected` and the endpoint answered 200: a permanent, invisible fund loss.
 *
 * These tests drive the REAL settleBalanceMove (exported from
 * api/_src/admin/partners.ts) against a fake admin-SDK RTDB whose transaction()
 * reproduces the REAL firebase-admin semantics documented in
 * tests/p120-partner-financial.test.ts: a locally-null speculative pass, then
 * the server round; undefined aborts; an unchanged value commits with the OLD
 * snapshot.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { settleBalanceMove } from "../api/_src/admin/partners.ts";

function mkDb(tree: Record<string, any>) {
  const deepGet = (path: string) => path.split("/").filter(Boolean).reduce((acc, k) => (acc == null ? acc : acc[k]), tree as any);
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
        transaction: async (fn: (cur: any) => any) => {
          let next = fn(null); // locally-null speculative pass (fresh instance)
          if (next === undefined) return { committed: false, snapshot: { val: () => null } };
          const server = deepGet(path);
          next = fn(server); // server round with the REAL value
          if (next === undefined) return { committed: false, snapshot: { val: () => server } };
          if (JSON.stringify(next) === JSON.stringify(server)) {
            return { committed: false, snapshot: { val: () => server } };
          }
          deepSet(path, next);
          return { committed: true, snapshot: { val: () => next } };
        },
        get: async () => ({ val: () => deepGet(path), exists: () => deepGet(path) != null }),
      }),
    },
    tree,
  };
}

test("P179 §1 — reject-refund works with a DRAINED available bucket (the P0: old code silently aborted)", async () => {
  // partner had $100, requested $60 + $40; owner rejected the $60 AFTER the
  // $40 was already settled → available sits at 0
  const { db, tree } = mkDb({ partners: { p1: { balances: { pending: 20, available: 0, paid: 40, reversed: 0 } } } });
  const ok = await settleBalanceMove(db, "p1", "wd-rejected", "rejected", 60);
  assert.equal(ok, true, "the refund must commit");
  const b = tree.partners.p1.balances;
  assert.equal(b.available, 60, "the full rejected amount returns to available");
  assert.equal(b.settled["wd-rejected"], "rejected", "the exactly-once stamp lands with the money");
  assert.equal(b.paid, 40, "the other settled withdrawal is untouched");
});

test("P179 §2 — exactly once: a replayed settlement is a no-op (no double refund)", async () => {
  const { db, tree } = mkDb({ partners: { p1: { balances: { available: 0, paid: 0, reversed: 0 } } } });
  assert.equal(await settleBalanceMove(db, "p1", "wd1", "rejected", 60), true);
  assert.equal(await settleBalanceMove(db, "p1", "wd1", "rejected", 60), true, "replay reports settled (stamp present)");
  assert.equal(tree.partners.p1.balances.available, 60, "the balance moved exactly once");
});

test("P179 §3 — paid settlement moves the reserve into the paid bucket exactly once", async () => {
  const { db, tree } = mkDb({ partners: { p1: { balances: { available: 25, paid: 0, reversed: 0 } } } });
  assert.equal(await settleBalanceMove(db, "p1", "wd2", "paid", 25), true);
  const b = tree.partners.p1.balances;
  assert.equal(b.paid, 25);
  assert.equal(b.available, 25, "paid comes out of the OWNER's transfer, not from available");
  assert.equal(b.settled["wd2"], "paid");
});

test("P179 §4 — a settlement killed between the old two writes is RESUMABLE", async () => {
  // simulate the crash window: row already flipped to "rejected" (status claim
  // committed) but no stamp + no refund yet — re-invoking settleBalanceMove
  // (the resume path in admin/partners.ts) completes the money move.
  const { db, tree } = mkDb({
    partnerWithdrawals: { p1: { wdX: { amount: 60, status: "rejected" } } },
    partners: { p1: { balances: { available: 0, paid: 0, reversed: 0 } } },
  });
  assert.equal(await settleBalanceMove(db, "p1", "wdX", "rejected", 60), true);
  assert.equal(tree.partners.p1.balances.available, 60, "the resumed refund lands");
  assert.equal(tree.partners.p1.balances.settled["wdX"], "rejected");
});
