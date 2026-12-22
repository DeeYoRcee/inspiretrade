/**
 * PHASE 101 — Partner Program unit tests (pure core + integration source
 * checks). No real money, no real DB: the financial reducer runs against
 * plain objects; the wiring checks assert the settlement hooks and owner
 * gates exist exactly where they must.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

// the pure module is imported straight from the TypeScript source via the
// repo's node --test TS loader (same pattern as the other API tests)
import {
  computeCommission, isEligiblePurchase, validateApplication, shouldCreateCommission,
  applyCommissionTransition, isAttributionFresh, commissionRowId, commissionKey,
  COMMISSION_PCT, PARTNER_PENDING_MS, ATTRIBUTION_WINDOW_MS,
} from "../api/_src/lib/partner-core.ts";

test("P101 commission is exactly 7% of the server-authoritative price", () => {
  const cases: Array<[number, number]> = [
    [20, 1.4], [40, 2.8], [100, 7], [189, 13.23], [350, 24.5], [650, 45.5],
  ];
  for (const [price, expected] of cases) {
    const r = computeCommission(price);
    assert.equal(r.pct, COMMISSION_PCT);
    assert.equal(r.pct, 7, "percent is hard-locked at 7");
    assert.ok(Math.abs(r.amountUsd - expected) < 1e-9, `$${price} → $${expected} (got $${r.amountUsd})`);
  }
  assert.equal(computeCommission(0).amountUsd, 0);
  assert.equal(computeCommission(-5).amountUsd, 0);
  assert.equal(computeCommission(NaN).amountUsd, 0);
});

test("P101 only the four purchasable account kinds are eligible", () => {
  for (const kind of ["1step", "2step", "instant", "custom", null, ""]) {
    assert.equal(isEligiblePurchase(kind, 100), true, String(kind));
  }
  assert.equal(isEligiblePurchase("unknown-kind", 100), false);
  assert.equal(isEligiblePurchase("1step", 0), false, "no price = no commission");
});

test("P101 application validation: required fields, URL format, channels", () => {
  const good = validateApplication({
    name: "Jane Trader", country: "Uzbekistan", description: "I will publish weekly strategy reviews.",
    channels: [{ platform: "youtube", username: "@jane", url: "https://youtube.com/@jane", audience: 12000 }],
  });
  assert.ok(good.ok);
  if (good.ok) assert.equal(good.value.channels.length, 1);

  assert.equal(validateApplication({ name: "J", country: "X", description: "x".repeat(30), channels: [{ platform: "youtube", username: "a", url: "https://a.com", audience: 1 }] }).ok, false, "short name refused");
  assert.equal(validateApplication({ name: "Jane", country: "UZ", description: "short", channels: [] }).ok, false, "short description refused");
  assert.equal(validateApplication({ name: "Jane", country: "UZ", description: "x".repeat(30), channels: [] }).ok, false, "no channels refused");
  const badUrl = validateApplication({ name: "Jane", country: "UZ", description: "x".repeat(30), channels: [{ platform: "youtube", username: "a", url: "notaurl", audience: 0 }] });
  assert.equal(badUrl.ok, false, "malformed URL refused");
  const badPlatform = validateApplication({ name: "Jane", country: "UZ", description: "x".repeat(30), channels: [{ platform: "hackz", username: "a", url: "https://a.com", audience: 0 }] });
  assert.equal(badPlatform.ok, false, "unknown platform refused");
});

test("P101 commission decision: self-referral, suspended and non-partners never earn", () => {
  const ok = shouldCreateCommission({ referrerUid: "partner1", referrerStatus: "approved", customerUid: "cust1", priceUsd: 100, kind: "2step" });
  assert.ok(ok.create && ok.amountUsd === 7);
  const noRef = shouldCreateCommission({ referrerUid: null, referrerStatus: null, customerUid: "c", priceUsd: 100, kind: "2step" });
  assert.equal(noRef.create, false);
  assert.equal(shouldCreateCommission({ referrerUid: "p", referrerStatus: "pending", customerUid: "c", priceUsd: 100, kind: "2step" }).create, false, "pending partner earns nothing");
  assert.equal(shouldCreateCommission({ referrerUid: "p", referrerStatus: "rejected", customerUid: "c", priceUsd: 100, kind: "2step" }).create, false, "rejected partner earns nothing");
  assert.equal(shouldCreateCommission({ referrerUid: "p", referrerStatus: "suspended", customerUid: "c", priceUsd: 100, kind: "2step" }).create, false, "suspended partner earns nothing");
  const self = shouldCreateCommission({ referrerUid: "same", referrerStatus: "approved", customerUid: "same", priceUsd: 100, kind: "2step" });
  assert.equal(self.create, false, "self-referral blocked at the decision point");
  assert.equal(shouldCreateCommission({ referrerUid: "p", referrerStatus: "approved", customerUid: "c", priceUsd: 100, kind: "mystery" }).create, false);
});

test("P101 balance transitions refuse impossible moves (no double withdraw, no negative)", () => {
  const b = { pending: 5, available: 10, paid: 0, reversed: 0 };
  assert.ok(applyCommissionTransition(b, "available", "paid", 10), "exact withdraw works");
  assert.equal(applyCommissionTransition(b, "available", "paid", 10.01), null, "over-withdraw refused");
  assert.equal(applyCommissionTransition(b, "paid", "reversed", 10), null, "paid commission cannot be reversed");
  assert.equal(applyCommissionTransition(b, "reversed", "available", 5), null, "reversed cannot return");
  const promoted = applyCommissionTransition(b, "pending", "available", 5);
  assert.ok(promoted);
  if (promoted) {
    assert.equal(promoted.pending, 0);
    assert.equal(promoted.available, 15, "10 available + 5 promoted");
  }
  const reversed = applyCommissionTransition(b, "available", "reversed", 2.5);
  assert.ok(reversed);
  if (reversed) assert.ok(Math.abs(reversed.reversed - 2.5) < 1e-9);
});

test("P101 attribution window is 30 days", () => {
  assert.equal(ATTRIBUTION_WINDOW_MS, 30 * 24 * 60 * 60 * 1000);
  const now = Date.now();
  assert.equal(isAttributionFresh(now - 1000, now), true, "fresh click");
  assert.equal(isAttributionFresh(now - 29 * 24 * 3600e3, now), true, "day 29 still fresh");
  assert.equal(isAttributionFresh(now - 31 * 24 * 3600e3, now), false, "day 31 expired");
  assert.equal(isAttributionFresh(0, now), false, "no timestamp = not fresh");
  assert.equal(PARTNER_PENDING_MS, 72 * 3600 * 1000, "72h dispute window before Available");
});

test("P101 deterministic commission row id makes repeated webhooks idempotent", () => {
  const a = commissionRowId("402pay", "payment-123");
  const b = commissionRowId("402pay", "payment-123");
  assert.equal(a, b, "same artifact = same row id");
  assert.notEqual(commissionRowId("402pay", "payment-124"), a);
  assert.notEqual(commissionRowId("wallet", "payment-123"), a, "rails are separated");
  assert.ok(commissionKey("402pay", "x").startsWith("402pay:"));
});

test("P101 settlement hooks exist on BOTH purchase rails with exclusive-claim ordering", () => {
  const orders = read("../api/_src/wallet/orders.ts");
  assert.ok(orders.includes("creditPartnerCommission"), "hook imported");
  const settle = orders.slice(orders.indexOf("export async function settle402Event"));
  const claimIdx = settle.indexOf("claimSettlement(payRef)");
  const commIdx = settle.indexOf("creditPartnerCommission({");
  assert.ok(claimIdx > 0 && commIdx > claimIdx, "commission created ONLY after the exclusive settlement claim");
  const wallet = orders.slice(orders.indexOf("export async function createPropOrderWallet"), orders.indexOf("export async function cardHealthAndRails"));
  assert.ok(wallet.includes("creditPartnerCommission"), "wallet rail hooks too");
  assert.ok(wallet.indexOf("decrementAmount") < wallet.indexOf("creditPartnerCommission"), "balance debit precedes commission");
});

test("P101 owner endpoints are requireAdmin-gated and transaction-guarded", () => {
  const admin = read("../api/_src/admin/partners.ts");
  assert.ok(admin.includes("requireAdmin(req)"), "owner-only gate");
  const guardCount = (admin.match(/ALREADY_PROCESSED/g) || []).length;
  assert.ok(guardCount >= 4, "every money transition carries an exactly-once guard");
  assert.ok(admin.includes("withdrawToken") === false, "withdrawal reserve token lives in the user module");
  const dispatcher = read("../api/_src/admin/index.ts");
  assert.ok(dispatcher.includes('case "partners"'), "wired into the admin dispatcher");
  const referral = read("../api/_src/referral/index.ts");
  assert.ok(referral.includes('"partner-click"') && referral.indexOf('"partner-click"') < referral.indexOf("requireUser(req)"), "click recorder is PUBLIC (before auth)");
});

test("P101 users can never grant themselves partner status or money client-side", () => {
  const partner = read("../api/_src/referral/partner.ts");
  assert.ok(partner.includes("uid: user.uid"), "uid is a server-side fact on apply");
  // every balance write the user surface makes must be an atomic transaction
  // (a plain .set() would let a concurrent request over-withdraw)
  const balWrites = [...partner.matchAll(/partners\/\$\{user\.uid\}\/balances\`\)\.(\w+)/g)].map((m) => m[1]);
  assert.ok(balWrites.length >= 1, "the reserve writes the balance at least once");
  assert.ok(balWrites.every((w) => w === "transaction"), `all balance writes are transactions: ${balWrites.join(",")}`);
  assert.ok(partner.includes("ALREADY_APPLIED"), "duplicate applications refused");
  assert.ok(partner.includes("REAPPLY_BLOCKED"), "rejected users need the owner's permission to re-apply");
  assert.ok(partner.includes("Math.max(MIN_WITHDRAW"), "withdrawal minimum mirrors production");
});
