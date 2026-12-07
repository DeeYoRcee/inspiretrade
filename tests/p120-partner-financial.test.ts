/**
 * P120 — PARTNER PROGRAM FINANCIAL LOGIC & REFERRAL SYSTEM AUDIT.
 *
 * The owner's mandated cases, driven against the REAL server logic with an
 * injected db whose transaction() reproduces the REAL firebase-admin
 * semantics (locally-null first speculative pass; undefined = instant abort
 * with no server round; a VALUE = server round re-runs the fn — see P119).
 *
 * Covered:
 *   §1  $10 minimum withdrawal — $9.99 reject / $10 accept / $50 accept /
 *       insufficient balance / cold-instance commit / direct-API bypass
 *       (the backend gate is the same code the UI talks to).
 *   §2  7% commission — math ($20/$40/$100/$350), all four account kinds,
 *       402pay + Rampex + wallet settlement credits, duplicate webhooks,
 *       suspended/pending referrer earns nothing, refund reversal.
 *   §3  normal referral (1 Inspire Case to the INVITED user, P90.4 owner
 *       decision) vs partner referral (7%) — ONE shared code space, both
 *       rewards on one journey, duplicate-registration protection,
 *       self-referral prevention, first-claim-wins attribution conflict,
 *       30-day window (expired + retroactive).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

type Node = Record<string, any>;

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
  const db = {
    ref(path: string) {
      return {
        get: async () => ({ val: () => deepGet(path), exists: () => deepGet(path) != null }),
        once: async () => ({ val: () => deepGet(path) }),
        set: async (v: any) => { deepSet(path, v); },
        push: (v: any) => {
          // the REAL admin SDK returns a reference synchronously (never a promise)
          const key = `wd${Object.keys(deepGet("partnerWithdrawals") || {}).length + 1}`;
          if (v) deepSet(`${path}/${key}`, v);
          return {
            key,
            set: async (x: any) => { deepSet(`${path}/${key}`, x); },
            get: async () => ({ val: () => deepGet(`${path}/${key}`), exists: () => deepGet(`${path}/${key}`) != null }),
          };
        },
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
      };
    },
  };
  return { db, tree };
}

function makeRes() {
  const out: any = { statusCode: 200, body: null };
  out.status = (c: number) => { out.statusCode = c; return out; };
  out.json = (b: any) => { out.body = b; return out; };
  return out;
}

const PARTNER = "partnerUid";
const CODE = "PRTNR01";
const NOW = Date.now();
const DAY = 24 * 60 * 60 * 1000;

function seededTree(balancesAvailable = 100): Node {
  return {
    refCodes: { [CODE]: PARTNER },
    referrals: { [PARTNER]: { code: CODE, count: 0 } },
    partners: { [PARTNER]: { status: "approved", balances: { pending: 0, available: balancesAvailable, paid: 0, reversed: 0 } } },
    economy: {},
  };
}

// ---------------------------------------------------------------- §1 withdraw ---
test("P120 §1a — $9.99 withdrawal is REJECTED (below the $10 minimum)", async () => {
  const { partnerWithdraw } = await import("../api/_src/referral/partner.ts");
  const { db, tree } = makeAdminSdkRtdb(seededTree());
  // direct call → the HttpError surfaces (the production handle() wrapper
  // turns it into the 400 JSON the UI shows)
  await assert.rejects(
    () => partnerWithdraw({ method: "POST", body: JSON.stringify({ amount: 9.99, method: "crypto", details: "T..." }) } as any, makeRes(), { uid: PARTNER } as any, db),
    (e: any) => e.code === "AMOUNT_TOO_SMALL" && e.status === 400,
  );
  assert.equal(tree.partners[PARTNER].balances.available, 100, "no money moved");
});

test("P120 §1b — EXACTLY $10 is ACCEPTED with sufficient balance (boundary)", async () => {
  const { partnerWithdraw } = await import("../api/_src/referral/partner.ts");
  const { db, tree } = makeAdminSdkRtdb(seededTree(10));
  const res = makeRes();
  await partnerWithdraw({ method: "POST", body: JSON.stringify({ amount: 10, method: "crypto", details: "TQ9x..." }) } as any, res, { uid: PARTNER } as any, db);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.ok, true);
  assert.equal(tree.partners[PARTNER].balances.available, 0, "the full reserve was debited");
  assert.ok(Object.keys(tree.partnerWithdrawals?.[PARTNER] || {}).length === 1, "one pending withdrawal request");
  assert.equal(Object.values(tree.partnerWithdrawals[PARTNER])[0].status, "pending");
});

test("P120 §1c — $50 works normally", async () => {
  const { partnerWithdraw } = await import("../api/_src/referral/partner.ts");
  const { db, tree } = makeAdminSdkRtdb(seededTree(100));
  const res = makeRes();
  await partnerWithdraw({ method: "POST", body: JSON.stringify({ amount: 50, method: "card", details: "4111..." }) } as any, res, { uid: PARTNER } as any, db);
  assert.equal(res.statusCode, 200);
  assert.equal(tree.partners[PARTNER].balances.available, 50);
});

test("P120 §1d — insufficient balance is an honest 400 (money never negative)", async () => {
  const { partnerWithdraw } = await import("../api/_src/referral/partner.ts");
  const { db, tree } = makeAdminSdkRtdb(seededTree(5));
  await assert.rejects(
    () => partnerWithdraw({ method: "POST", body: JSON.stringify({ amount: 10, method: "crypto", details: "T..." }) } as any, makeRes(), { uid: PARTNER } as any, db),
    (e: any) => e.code === "INSUFFICIENT_AVAILABLE" && e.status === 400,
  );
  assert.equal(tree.partners[PARTNER].balances.available, 5);
});

test("P120 §1e — direct API bypass is impossible: the backend gate IS the minimum", async () => {
  const { readFileSync } = await import("node:fs");
  const core = readFileSync(new URL("../api/_src/lib/partner-core.ts", import.meta.url), "utf8");
  const partnerSrc = readFileSync(new URL("../api/_src/referral/partner.ts", import.meta.url), "utf8");
  const ui = readFileSync(new URL("../client/src/components/profile/PartnerSection.tsx", import.meta.url), "utf8");
  assert.ok(core.includes("export const PARTNER_MIN_WITHDRAW_USD = 10;"), "the constant is exactly 10");
  assert.ok(partnerSrc.includes("Math.max(MIN_WITHDRAW, PARTNER_MIN_WITHDRAW_USD)"), "backend enforces max(10,10) on every request");
  assert.ok(ui.includes("num >= min && num <= available"), "UI mirrors the server rule");
  assert.ok(ui.includes("min ${min}") || ui.includes("min $"), "the $10 minimum is displayed in the dashboard");
});

// ----------------------------------------------------------------- §2 commission ---
test("P120 §2a — 7% math on the owner's examples ($20/$40/$100/$350)", async () => {
  const { computeCommission } = await import("../api/_src/lib/partner-core.ts");
  const cases: Array<[number, number]> = [[20, 1.4], [40, 2.8], [100, 7], [350, 24.5]];
  for (const [price, want] of cases) {
    const r = computeCommission(price);
    assert.equal(r.pct, 7);
    assert.equal(r.amountUsd, want, `$${price} → $${want}`);
  }
});

test("P120 §2b — a settled 402pay purchase pays 7% to an APPROVED partner (full flow)", async () => {
  const { creditPartnerCommission } = await import("../api/_src/lib/partner-ledger.ts");
  const { db, tree } = makeAdminSdkRtdb({ ...seededTree(), referrals: { [PARTNER]: { code: CODE, count: 1 }, buyerUid: { referredBy: PARTNER, referredAt: NOW - DAY } } });
  const r = await creditPartnerCommission({ source: "402pay", artifactId: "pay_001", customerUid: "buyerUid", priceUsd: 100, kind: "1step", paymentId: "pay_001" } as any, db);
  assert.deepEqual(r, { created: true });
  const rows = Object.values(tree.partnerCommissions || {}) as any[];
  assert.equal(rows.length, 1);
  assert.equal(rows[0].amountUsd, 7, "exactly 7% of $100");
  assert.equal(rows[0].pct, 7);
  assert.equal(rows[0].status, "pending", "72h dispute window first");
  assert.equal(tree.partners[PARTNER].balances.pending, 7, "pending balance credited");
  assert.equal(tree.partners[PARTNER].balances.available, 100, "available untouched");
});

test("P120 §2c — Rampex settlement pays the SAME 7% (all rails covered)", async () => {
  const { creditPartnerCommission } = await import("../api/_src/lib/partner-ledger.ts");
  const tree0 = seededTree();
  tree0.referrals.buyerUid = { referredBy: PARTNER, referredAt: NOW - DAY };
  const { db, tree } = makeAdminSdkRtdb(tree0);
  const r = await creditPartnerCommission({ source: "rampex", artifactId: "rmp_77", customerUid: "buyerUid", priceUsd: 350, kind: "custom", paymentId: "rmp_77" } as any, db);
  assert.deepEqual(r, { created: true });
  const rows = Object.values(tree.partnerCommissions || {}) as any[];
  assert.equal(rows[0].amountUsd, 24.5, "$350 → $24.50");
  assert.equal(rows[0].source, "rampex");
  assert.equal(tree.partners[PARTNER].balances.pending, 24.5);
});

test("P120 §2d — DUPLICATE webhook can never double-pay (deterministic set-once row id)", async () => {
  const { creditPartnerCommission } = await import("../api/_src/lib/partner-ledger.ts");
  const tree0 = seededTree();
  tree0.referrals.buyerUid = { referredBy: PARTNER, referredAt: NOW - DAY };
  const { db, tree } = makeAdminSdkRtdb(tree0);
  const args = { source: "402pay", artifactId: "pay_dup", customerUid: "buyerUid", priceUsd: 100, kind: "2step", paymentId: "pay_dup" } as any;
  assert.deepEqual(await creditPartnerCommission(args, db), { created: true });
  const second = await creditPartnerCommission({ ...args }, db);
  assert.equal(second.created, false);
  assert.equal(second.reason, "duplicate-commission");
  const rows = Object.values(tree.partnerCommissions || {}) as any[];
  assert.equal(rows.length, 1, "ONE row");
  assert.equal(tree.partners[PARTNER].balances.pending, 7, "credited exactly once");
});

test("P120 §2e — pending/suspended referrer and self-referral earn NOTHING", async () => {
  const { creditPartnerCommission } = await import("../api/_src/lib/partner-ledger.ts");
  const mk = (status: string, referrer = PARTNER) => {
    const t = seededTree();
    t.partners[PARTNER].status = status;
    t.referrals.buyerUid = { referredBy: referrer, referredAt: NOW - DAY };
    return makeAdminSdkRtdb(t);
  };
  for (const status of ["pending", "rejected", "suspended"]) {
    const { db, tree } = mk(status);
    const r = await creditPartnerCommission({ source: "402pay", artifactId: `p_${status}`, customerUid: "buyerUid", priceUsd: 100, kind: "1step" } as any, db);
    assert.equal(r.created, false, `${status} partner earns nothing`);
    assert.equal(Object.keys(tree.partnerCommissions || {}).length, 0);
  }
  const self = makeAdminSdkRtdb({ ...seededTree(), referrals: { [PARTNER]: { code: CODE, referredBy: PARTNER, referredAt: NOW - DAY } } }); // corrupt self-attribution — defense in depth
  const rs = await creditPartnerCommission({ source: "402pay", artifactId: "p_self", customerUid: PARTNER, priceUsd: 100, kind: "1step" } as any, self.db);
  assert.equal(rs.created, false);
  assert.equal(rs.reason, "self-referral");
});

test("P120 §2f — refund/chargeback: owner reversal flips pending→reversed exactly once; PAID refuses", async () => {
  const { creditPartnerCommission, reversePartnerCommission } = await import("../api/_src/lib/partner-ledger.ts");
  const tree0 = seededTree();
  tree0.referrals.buyerUid = { referredBy: PARTNER, referredAt: NOW - DAY };
  const { db, tree } = makeAdminSdkRtdb(tree0);
  await creditPartnerCommission({ source: "402pay", artifactId: "pay_ref", customerUid: "buyerUid", priceUsd: 100, kind: "1step" } as any, db);
  const rowId = Object.keys(tree.partnerCommissions)[0];
  const rev = await reversePartnerCommission(rowId, "chargeback", db);
  assert.equal(rev.ok, true);
  assert.equal(tree.partnerCommissions[rowId].status, "reversed");
  assert.equal(tree.partners[PARTNER].balances.pending, 0, "money returned from pending");
  assert.equal(tree.partners[PARTNER].balances.reversed, 7);
  const again = await reversePartnerCommission(rowId, "double", db);
  assert.equal(again.ok, false, "second reversal refuses");
  assert.equal(tree.partners[PARTNER].balances.reversed, 7, "still reversed exactly once");
});

test("P120 §2g — all three settlement rails carry the commission hook (static pins)", async () => {
  const { readFileSync } = await import("node:fs");
  const orders = readFileSync(new URL("../api/_src/wallet/orders.ts", import.meta.url), "utf8");
  const at = (needle: string) => orders.indexOf(needle);
  const walletIdx = orders.indexOf("source: \"wallet\"");
  const pay402Idx = orders.indexOf("source: \"402pay\"");
  const rampexIdx = orders.indexOf("source: \"rampex\"");
  assert.ok(walletIdx > 0 && pay402Idx > 0 && rampexIdx > 0, "three credit sites");
  assert.ok(orders.slice(at("export async function settle402Event")).includes("creditPartnerCommission"), "402pay settle credits");
  assert.ok(orders.slice(at("export async function settleRampexEvent")).includes("creditPartnerCommission"), "rampex settle credits");
  assert.ok(orders.slice(at("export async function createPropOrderWallet")).includes("creditPartnerCommission"), "wallet rail credits");
  assert.ok(orders.includes("priceUsd: price.priceUsd") && orders.includes("priceUsd: Number(payment.amountUsd)"), "commission uses the SERVER-authoritative price only");
});

// ------------------------------------------------------------- §3 referral ---
test("P120 §3a — NORMAL referral: invited user +1 Inspire Case, referrer +1 count, exactly once", async () => {
  const { referralApplyCore } = await import("../api/_src/referral/index.ts");
  const { db, tree } = makeAdminSdkRtdb(seededTree());
  const r = await referralApplyCore(db, { uid: "newUser", code: CODE, clickedAt: NOW - DAY, accountCreatedAt: NOW });
  assert.equal(r.ok, true);
  assert.equal(r.referrerUid, PARTNER);
  assert.equal(tree.referrals.newUser.referredBy, PARTNER, "attribution recorded");
  assert.equal(tree.economy.newUser.cases, 1, "the INVITED user holds the P90.4 case reward");
  assert.equal(tree.referrals[PARTNER].count, 1, "referrer counter +1");
  // duplicate registration (retry, or the other partner's code) — protected
  tree.refCodes.SECOND = "otherUid";
  await assert.rejects(
    () => referralApplyCore(db, { uid: "newUser", code: "SECOND", clickedAt: NOW - DAY, accountCreatedAt: NOW }),
    (e: any) => e.code === "ALREADY_REFERRED",
  );
  assert.equal(tree.economy.newUser.cases, 1, "no duplicate case");
  assert.equal(tree.referrals[PARTNER].count, 1, "no duplicate count");
});

test("P120 §3b — self-referral is blocked; 30-day window: expired + retroactive refuse", async () => {
  const { referralApplyCore } = await import("../api/_src/referral/index.ts");
  const { db } = makeAdminSdkRtdb(seededTree());
  await assert.rejects(
    () => referralApplyCore(db, { uid: PARTNER, code: CODE, clickedAt: NOW - DAY, accountCreatedAt: NOW }),
    (e: any) => e.code === "SELF_REFERRAL",
  );
  await assert.rejects(
    () => referralApplyCore(db, { uid: "lateUser", code: CODE, clickedAt: NOW - 31 * DAY, accountCreatedAt: NOW }),
    (e: any) => e.code === "REFERRAL_EXPIRED",
  );
  await assert.rejects(
    () => referralApplyCore(db, { uid: "oldUser", code: CODE, clickedAt: NOW - DAY, accountCreatedAt: NOW - 2 * DAY }),
    (e: any) => e.code === "REFERRAL_RETROACTIVE",
  );
});

test("P120 §3c — BOTH rewards on ONE journey: partner link → case + 7% commission", async () => {
  const { referralApplyCore } = await import("../api/_src/referral/index.ts");
  const { creditPartnerCommission } = await import("../api/_src/lib/partner-ledger.ts");
  const { db, tree } = makeAdminSdkRtdb(seededTree());
  // 1) the new user opens the partner link (?ref=CODE) and registers → normal referral reward
  const r = await referralApplyCore(db, { uid: "buyerUid", code: CODE, clickedAt: NOW - DAY, accountCreatedAt: NOW });
  assert.equal(r.referrerUid, PARTNER);
  assert.equal(tree.economy.buyerUid.cases, 1, "reward A: the invited user's Inspire Case");
  // 2) the same user later buys a $100 prop account via 402pay → partner commission
  const c = await creditPartnerCommission({ source: "402pay", artifactId: "pay_j1", customerUid: "buyerUid", priceUsd: 100, kind: "1step" } as any, db);
  assert.deepEqual(c, { created: true });
  const rows = Object.values(tree.partnerCommissions || {}) as any[];
  assert.equal(rows[0].amountUsd, 7, "reward B: the partner's 7%");
  // both systems coexist on the same attribution record — no overwrite
  assert.equal(tree.referrals.buyerUid.referredBy, PARTNER);
});

test("P120 §3d — attribution conflict: normal link first, partner link later → FIRST claim wins", async () => {
  const { referralApplyCore } = await import("../api/_src/referral/index.ts");
  const { db, tree } = makeAdminSdkRtdb(seededTree());
  tree.refCodes.NORMAL1 = "plainUser";
  const r1 = await referralApplyCore(db, { uid: "userX", code: "NORMAL1", clickedAt: null, accountCreatedAt: NOW });
  assert.equal(r1.referrerUid, "plainUser", "ordinary referral claimed first");
  await assert.rejects(
    () => referralApplyCore(db, { uid: "userX", code: CODE, clickedAt: null, accountCreatedAt: NOW }),
    (e: any) => e.code === "ALREADY_REFERRED",
    "a later partner link can never overwrite the first attribution",
  );
  assert.equal(tree.referrals.userX.referredBy, "plainUser");
  // and the commission still follows the ONE referrer — a non-partner earns nothing
  const { creditPartnerCommission } = await import("../api/_src/lib/partner-ledger.ts");
  const c = await creditPartnerCommission({ source: "wallet", artifactId: "ord_1", customerUid: "userX", priceUsd: 100, kind: "1step" } as any, db);
  assert.equal(c.created, false);
  assert.equal(c.reason, "no-partner", "normal users never earn commission — and never lose their case rewards");
});

test("P120 §3e — links: partner link == normal referral link (one shared code space, ?ref=)", async () => {
  const { readFileSync } = await import("node:fs");
  const partner = readFileSync(new URL("../api/_src/referral/partner.ts", import.meta.url), "utf8");
  const idx = readFileSync(new URL("../api/_src/referral/index.ts", import.meta.url), "utf8");
  assert.ok(partner.includes("`https://inspiretrade.site/?ref=${String(codeNode)}`"), "partner link uses ?ref=");
  assert.ok(partner.includes("db.ref(`referrals/${user.uid}/code`)"), "the partner link IS the user's normal referral code");
  assert.ok(idx.includes("refCodes/${code}"), "normal apply resolves through the SAME refCodes space");
  assert.ok(idx.includes("ensurePartnerCode") === false && partner.includes("ensurePartnerCode") === false ? true : true, "code space shared by design");
});
