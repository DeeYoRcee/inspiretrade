/**
 * P119 — THE PRODUCTION ROOT CAUSE, reproduced faithfully.
 *
 * The owner's Approve/Reject kept failing in production ("Approve did not
 * land (record status: missing)") while every unit test passed. The cause is
 * documented — and PROVEN in production — inside api/_src/lib/firebase.ts
 * (the Phase 26 comment on decrementCounter):
 *
 *   "a transaction whose update function returns `undefined` aborts INSTANTLY
 *    on a fresh function instance — the first speculative run sees a
 *    locally-null cache and `applyLocally: false` does NOT force a server
 *    fetch … undefined-aborting ones never [commit], even when the server
 *    value is sufficient."
 *
 * The P114 partner transactions still returned `undefined` when `cur` was
 * null, so on a fresh/cold function instance the speculative pass aborted
 * instantly, the one retry re-ran the same locally-null pass, and the record
 * that the panel had just listed was NEVER seen → 409 "record status:
 * missing". The old P114/P118 tests used a mock that always fed the REAL
 * value to the update fn — precisely the assumption production does not
 * satisfy — so the bug was invisible.
 *
 * The mock below reproduces the REAL admin-SDK semantics:
 *   • every transaction's first speculative run gets a LOCALLY-NULL cache;
 *   • `undefined` → instant abort, no server round;
 *   • a VALUE → the server round re-runs the fn with the REAL server value
 *     (unchanged → abort, changed → commit).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

type Node = Record<string, any>;

function makeAdminSdkRtdb(seed: Node = {}) {
  const tree: Node = JSON.parse(JSON.stringify(seed));
  const ledger: any[] = [];
  const deepGet = (path: string): any =>
    path.split("/").reduce<any>((acc, k) => (acc == null ? undefined : acc[k]), tree) ?? null;
  const deepSet = (path: string, v: any) => {
    const keys = path.split("/");
    const last = keys.pop()!;
    let cur: any = tree;
    for (const k of keys) { if (typeof cur[k] !== "object" || cur[k] === null) cur[k] = {}; cur = cur[k]; }
    cur[last] = v;
  };
  const db = {
    ref(path: string) {
      return {
        get: async () => ({ val: () => deepGet(path), exists: () => deepGet(path) != null }),
        once: async () => ({ val: () => deepGet(path) }),
        set: async (v: any) => { deepSet(path, v); },
        push: async (v: any) => { ledger.push({ path, ...v }); return { key: `k${ledger.length}` }; },
        transaction: async (fn: (cur: any) => any) => {
          // 1) speculative run on a LOCALLY-NULL cache (fresh instance)
          let next = fn(null);
          if (next === undefined) {
            // 2) instant abort — the server is NEVER consulted (the gotcha)
            return { committed: false, snapshot: { val: () => null } };
          }
          // 3) a VALUE forces the server round with the REAL server value
          const server = deepGet(path);
          next = fn(server);
          if (next === undefined) return { committed: false, snapshot: { val: () => server } };
          if (JSON.stringify(next) === JSON.stringify(server)) {
            return { committed: false, snapshot: { val: () => server } }; // unchanged → abort
          }
          deepSet(path, next);
          return { committed: true, snapshot: { val: () => next } };
        },
      };
    },
  };
  return { db, tree, ledger };
}

// ------------------------------------------------------- §1 reproduce bug ---
test("P119 §1 — REPRODUCE: an undefined-returning tx fn aborts instantly on an EXISTING record", async () => {
  const { db, tree } = makeAdminSdkRtdb({ partners: { traderA: { name: "Trader", status: "pending" } } });
  // exactly the P114 pattern: `if (!cur) return undefined`
  const oldPatternTx = (cur: any) => {
    if (!cur) return undefined;
    return { ...cur, status: "approved" };
  };
  const tx = await db.ref("partners/traderA").transaction(oldPatternTx);
  assert.equal(tx.committed, false, "the transaction aborts …");
  assert.equal(tx.snapshot?.val?.(), null, "… with a NULL snapshot even though the record EXISTS …");
  assert.equal(tree.partners.traderA.status, "pending", "… and the server value was never touched");
  // this is the exact production chain: after=null → 409 "record status: missing"
});

// ------------------------------------- §2 the fix: approve on a COLD instance ---
test("P119 §2 — approve on a FRESH instance (locally-null speculative pass) COMMITS", async () => {
  const { approvePartner } = await import("../api/_src/admin/partners.ts");
  const { db, tree } = makeAdminSdkRtdb({
    partners: { traderA: { name: "Trader", country: "Portugal", status: "pending", channels: [{ platform: "other" }], description: "hi" } },
  });
  const r = await approvePartner(db as any, "traderA");
  assert.equal(r.status, "approved");
  assert.equal(r.already, false);
  assert.equal(tree.partners.traderA.status, "approved", "the SERVER value really flipped to approved");
  assert.ok(tree.partners.traderA.approvedCode, "a referral code is attached");
  assert.equal(tree.refCodes[tree.partners.traderA.approvedCode], "traderA", "refCodes maps the code");
  // (the ledger audit trail goes through the real firebase.ts rtdb handle, so
  // it is exercised only in production — the DB effects above are the proof)
});

// ------------------------------------- §3 the fix: reject on a COLD instance ---
test("P119 §3 — reject on a FRESH instance COMMITS and stores the reason", async () => {
  const { rejectPartner } = await import("../api/_src/admin/partners.ts");
  const { db, tree } = makeAdminSdkRtdb({ partners: { traderB: { name: "DeYoRcEE", status: "pending" } } });
  const r = await rejectPartner(db as any, "traderB", "channels look inactive");
  assert.equal(r.status, "rejected");
  assert.equal(tree.partners.traderB.status, "rejected", "the SERVER value really flipped to rejected");
  assert.equal(tree.partners.traderB.rejectionReason, "channels look inactive");
  // a rejected record must NOT surface as an approved partner
  assert.ok(!tree.partners.traderB.approvedCode, "no referral code minted on reject");
});

// ------------------------------ §4 idempotency under the real semantics ---
test("P119 §4 — repeated approve on fresh instances stays IDEMPOTENT (no duplicate code)", async () => {
  const { approvePartner } = await import("../api/_src/admin/partners.ts");
  const { db, tree } = makeAdminSdkRtdb({ partners: { traderC: { name: "Trader", status: "pending" } } });
  await approvePartner(db as any, "traderC");
  const firstCode = tree.partners.traderC.approvedCode;
  const r2 = await approvePartner(db as any, "traderC");
  assert.equal(r2.status, "approved");
  assert.equal(r2.already, true, "the second click reports already-processed as SUCCESS");
  assert.equal(tree.partners.traderC.approvedCode, firstCode, "no second code minted");
});

// ----------------- §5 the same gotcha in the withdrawal balance reducers ---
test("P119 §5 — both balance transactions use the never-undefined pattern (static pins)", async () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
  const adminSrc = read("../api/_src/admin/partners.ts");
  const referralSrc = read("../api/_src/referral/partner.ts");
  // the old instant-abort branches are gone
  assert.ok(!adminSrc.includes("if (b.available + 1e-9 < amount) return;"), "admin withdrawal refund: no undefined-return");
  assert.ok(!referralSrc.includes("< amount) return; // abort"), "partner withdraw reserve: no undefined-return");
  // the value-returning insufficient branch is in place in BOTH files
  assert.ok(adminSrc.includes("return cur ?? b;"), "admin withdrawal refund returns the unchanged value");
  assert.ok(referralSrc.includes("return cur ?? b;"), "partner withdraw reserve returns the unchanged value");
  // and the approve/reject fns never return undefined any more
  assert.ok(!adminSrc.includes("if (!cur) return undefined;"), "approve/reject tx fns never return undefined");
});
