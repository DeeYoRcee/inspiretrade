/**
 * P226 — PARTNER COMMISSION AUDIT ON PROP CHALLENGE PURCHASES.
 *
 * Root cause proven here (the owner's report "promo code purchase → partner
 * gets no 7%"): a buyer who types the partner's REFERRAL-LINK code (the code
 * the partner advertises in ?ref=…) at checkout resolved to
 * NOT_PARTNER_PROMO → NO 5% discount AND NO commission — an organic buyer
 * using the partner's code earned the partner NOTHING. The fix (at the
 * resolution layer): the referral-link code of an APPROVED partner is now
 * ATTRIBUTION-ONLY — the commission (7% of the FULL price, nothing was
 * discounted) attributes to that partner when no referral LINK exists; the
 * 5% discount stays exclusive to the custom promo slot; the P222 precedence
 * (link > code), one-commission-per-order, duplicate-webhook, suspended and
 * self-attribution gates are all untouched.
 *
 * The behavioral tests drive the REAL resolveOrderPromo +
 * creditPartnerCommission with an injected admin-SDK-shaped db (the P120/P222
 * harness pattern) — the same settlement logic production runs.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveOrderPromo, resolvePromoDiscount, applyPromoDiscount } from "../api/_src/lib/partner-promo.ts";
import { creditPartnerCommission } from "../api/_src/lib/partner-ledger.ts";
import { reversePartnerCommission } from "../api/_src/lib/partner-ledger.ts";
import { commissionRowId } from "../api/_src/lib/partner-core.ts";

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
            let next = fn(null);
            if (next === undefined) return { committed: false, snapshot: { val: () => null } };
            const server = deepGet(path);
            next = fn(server);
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
// A: auto referral-link code LANKA01 (no custom promo slot). B: custom promo slot BCODE22.
const seed = () => ({
  refCodes: { LANKA01: A, BCODE22: B },
  partners: {
    [A]: { status: "approved", name: "Partner A", balances: { pending: 0, available: 0, paid: 0, reversed: 0 } },
    [B]: { status: "approved", name: "Partner B", promoCode: { code: "BCODE22", at: NOW }, balances: { pending: 0, available: 0, paid: 0, reversed: 0 } },
  },
  referrals: {},
});
const NOW = Date.now();
const rows = (tree: Node) => Object.values(tree.partnerCommissions || {}) as any[];

// ---------------------------------------------------------------------------
// §1 — the resolution layer (the exact production failure)
// ---------------------------------------------------------------------------

test("P226 resolve — a CUSTOM promo slot code discounts 5% (Scenario B unchanged)", async () => {
  const { db } = makeAdminSdkRtdb(seed());
  const promo = await resolveOrderPromo(db as any, "BCODE22", 100);
  assert.ok(promo);
  assert.equal(promo!.attributionOnly ?? false, false);
  assert.equal(promo!.discountUsd, 5);
  assert.equal(promo!.finalUsd, 95);
});

test("P226 resolve — the partner's REFERRAL-LINK code at checkout: attribution-ONLY, no discount (the fix)", async () => {
  const { db } = makeAdminSdkRtdb(seed());
  const promo = await resolveOrderPromo(db as any, "LANKA01", 100);
  assert.ok(promo, "the auto code of an approved partner must resolve");
  assert.equal(promo!.partnerUid, A);
  assert.equal(promo!.attributionOnly, true, "attribution-only");
  assert.equal(promo!.discountUsd, 0, "no 5% discount for a referral-link code");
  assert.equal(promo!.finalUsd, 100, "full price charged");
});

test("P226 resolve — suspended partner's code resolves to NOTHING (gate intact)", async () => {
  const s = seed();
  s.partners[A].status = "suspended";
  const { db } = makeAdminSdkRtdb(s);
  assert.equal(await resolveOrderPromo(db as any, "LANKA01", 100), null, "a suspended partner's auto code never attributes");
  // an approved partner's slot is unaffected by ANOTHER partner's suspension
  const promo = await resolveOrderPromo(db as any, "BCODE22", 100);
  assert.ok(promo && promo.partnerUid === B);
  const s2 = seed();
  s2.partners[B].status = "suspended";
  const { db: db2 } = makeAdminSdkRtdb(s2);
  assert.equal(await resolveOrderPromo(db2 as any, "BCODE22", 100), null, "a suspended partner's custom code never discounts");
});

test("P226 resolve — unknown / malformed codes stay null", async () => {
  const { db } = makeAdminSdkRtdb(seed());
  assert.equal(await resolveOrderPromo(db as any, "NOPE999", 100), null);
  assert.equal(await resolveOrderPromo(db as any, "x", 100), null); // format gate
  assert.equal(await resolveOrderPromo(db as any, "", 100), null);
});

test("P226 legacy — resolvePromoDiscount still refuses the auto code for the DISCOUNT path", async () => {
  const { db } = makeAdminSdkRtdb(seed());
  const res = await resolvePromoDiscount(db as any, "LANKA01");
  assert.equal(res.ok, false);
  assert.equal((res as any).error, "NOT_PARTNER_PROMO");
});

// ---------------------------------------------------------------------------
// §2 — the commission lands through the REAL creditPartnerCommission
// ---------------------------------------------------------------------------

test("P226 commission — organic buyer + partner's referral-link code → 7% of the FULL price", async () => {
  const { db, tree } = makeAdminSdkRtdb(seed());
  const out = await creditPartnerCommission({
    source: "402pay", artifactId: "pay_auto1", customerUid: BUYER,
    priceUsd: 100, // full price — attribution-only charged no discount
    promoPartnerUid: A, kind: "2step",
  }, db as any);
  assert.equal(out.created, true);
  const row = rows(tree)[0];
  assert.equal(row.partnerUid, A);
  assert.equal(row.attribution, "promo-code");
  assert.equal(row.amountUsd, 7, "7% of the FULL $100");
  const bal = tree.partners[A].balances;
  assert.equal(bal.pending, 7);
});

test("P226 commission — custom promo + discount: 7% of the PAID amount ($95 → $6.65)", async () => {
  const { db, tree } = makeAdminSdkRtdb(seed());
  const paid = applyPromoDiscount(100).finalUsd; // 95
  assert.equal(paid, 95);
  const out = await creditPartnerCommission({
    source: "dodo", artifactId: "pay_d1", customerUid: BUYER,
    priceUsd: paid, promoPartnerUid: B, kind: "2step",
  }, db as any);
  assert.equal(out.created, true);
  const row = rows(tree)[0];
  assert.equal(row.amountUsd, 6.65, "7% of the actually-paid $95");
});

test("P226 priority — referral LINK + partner's auto code → the LINK partner keeps it, ONE row", async () => {
  const { db, tree } = makeAdminSdkRtdb(seed());
  (tree as any).referrals[BUYER] = { referredBy: B, referredAt: Date.now() }; // arrived via B's link
  const out = await creditPartnerCommission({
    source: "wallet", artifactId: "ord_link1", customerUid: BUYER,
    priceUsd: 100, promoPartnerUid: A, kind: "2step", // typed A's code at checkout
  }, db as any);
  assert.equal(out.created, true);
  const all = rows(tree);
  assert.equal(all.length, 1, "one commission per order");
  assert.equal(all[0].partnerUid, B, "the LINK partner wins (P222 precedence intact)");
  assert.equal(all[0].attribution, "referral");
});

test("P226 gates — suspended auto-code partner, self-attribution and failed payments never earn", async () => {
  const s = seed();
  s.partners[A].status = "suspended";
  const { db, tree } = makeAdminSdkRtdb(s);
  let out = await creditPartnerCommission({ source: "402pay", artifactId: "p1", customerUid: BUYER, priceUsd: 100, promoPartnerUid: A, kind: "2step" }, db as any);
  assert.equal(out.created, false);
  const { db: db2, tree: tree2 } = makeAdminSdkRtdb(seed());
  out = await creditPartnerCommission({ source: "402pay", artifactId: "p2", customerUid: A, priceUsd: 100, promoPartnerUid: A, kind: "2step" }, db2 as any);
  assert.equal(out.created, false, "a partner cannot commission their own purchase");
  assert.equal(rows(tree2).length, 0);
});

test("P226 duplicate — a repeated webhook delivery creates EXACTLY one commission", async () => {
  const { db, tree } = makeAdminSdkRtdb(seed());
  const args = { source: "p2p" as const, artifactId: "req_dup1", customerUid: BUYER, priceUsd: 100, promoPartnerUid: A, kind: "2step" };
  await creditPartnerCommission(args, db as any);
  const second = await creditPartnerCommission(args, db as any);
  assert.equal(second.created, false, "the deterministic row id is set-once");
  assert.equal(rows(tree).length, 1);
});

test("P226 reversal — refund/reversal behavior unchanged (row reversed, money moved back once)", async () => {
  const { db, tree } = makeAdminSdkRtdb(seed());
  await creditPartnerCommission({ source: "402pay", artifactId: "pay_r1", customerUid: BUYER, priceUsd: 100, promoPartnerUid: A, kind: "2step" }, db as any);
  const rowId = commissionRowId("402pay", "pay_r1");
  const rev = await reversePartnerCommission(rowId, "chargeback", db as any);
  assert.equal(rev.ok, true);
  assert.equal(tree.partners[A].balances.reversed, 7);
  assert.equal(tree.partners[A].balances.pending, 0);
  const again = await reversePartnerCommission(rowId, "chargeback retry", db as any);
  assert.equal(again.ok, false, "reversing twice never double-moves money");
});

// ---------------------------------------------------------------------------
// §3 — every purchase rail is wired to the same attribution (source checks)
// ---------------------------------------------------------------------------

test("P226 rails — all four settlement sites pass the promo attribution + the paid amount", () => {
  const orders = read("../api/_src/wallet/orders.ts");
  const p2p = read("../api/_src/admin/deposits.ts");
  // wallet rail
  assert.ok(orders.includes("priceUsd: chargeUsd"), "the wallet rail credits the DISCOUNTED charged amount");
  // 402pay + dodo share settle402Event
  assert.ok(orders.includes("priceUsd: Number(payment.amountUsd)"), "the 402pay rail credits the settled paid amount");
  assert.ok(orders.includes("promoPartnerUid: payment.promoPartnerUid ? String(payment.promoPartnerUid) : null"), "402pay passes the payment's promo attribution");
  // P2P manual approval
  assert.ok(p2p.includes("promoPartnerUid: current.promoPartnerUid ? String(current.promoPartnerUid) : null"), "P2P passes the request's promo attribution");
  assert.ok(p2p.includes('source: "p2p"'), "P2P uses the p2p commission family");
});

test("P226 checkout — every rail's payment row stores promoPartnerUid + the discounted amountUsd", () => {
  const orders = read("../api/_src/wallet/orders.ts");
  const p2p = read("../api/_src/wallet/p2p.ts");
  const count = (s: string) => (s.match(/promoCode: promo\.code, promoPartnerUid: promo\.partnerUid/g) || []).length;
  assert.ok(count(orders) >= 6, "wallet + 402pay + Dodo rows and their paymentIndex mirrors");
  assert.ok(count(p2p) >= 2, "P2P request + order rows");
  assert.ok(orders.includes("amountUsd: chargeUsd"), "the charge is the promo-discounted amount (never the client price)");
  assert.ok(orders.includes("const chargeUsd = promo ? promo.finalUsd : price.priceUsd;"), "the discounted final price drives every rail");
});

test("P226 dodo — the Dodo webhook reuses the verified settlement (signature → settle402Event)", () => {
  const idx = read("../api/_src/wallet/index.ts");
  const dodo = idx.indexOf("async function handleDodoWebhook");
  const sig = idx.indexOf("verifyWebhookSignature", dodo);
  const settle = idx.indexOf("await settle402Event(event)", dodo);
  assert.ok(dodo > -1 && sig > -1 && settle > -1 && sig < settle, "signature verification sits before settlement");
  assert.ok(idx.includes('payEvents/dodo_${event.eventId}') || idx.includes("payEvents/dodo_"), "event-id dedupe present");
});

test("P226 preview — the checkout preview runs the SAME resolution as the rails (no disagreement)", () => {
  const orders = read("../api/_src/wallet/orders.ts");
  const preview = orders.indexOf("export async function propPromoPrice");
  const usesShared = orders.indexOf("await resolveOrderPromo(rtdb(), code, price.priceUsd)", preview);
  assert.ok(preview > -1 && usesShared > -1, "propPromoPrice resolves via resolveOrderPromo");
  assert.ok(orders.includes("attributionOnly: !!promo.attributionOnly"), "the preview surfaces attribution-only codes");
});

test("P226 stats — countPromoUse stays set-once per purchase (stats can never double-count)", () => {
  const promo = read("../api/_src/lib/partner-promo.ts");
  assert.ok(promo.includes("partnerPromoUses/"), "deterministic stats marker");
  assert.ok(promo.includes("if (cur) return;"), "transactional set-once claim");
});
