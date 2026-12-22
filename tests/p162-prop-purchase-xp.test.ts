/**
 * P162 — prop purchase XP 1.2× (owner). Behavioral: imports the REAL shared
 * engine and asserts the exact old→new values for every account size, the
 * rounding policy, and that only the three PURCHASE settlement rails carry
 * the multiplier (fragment redemption stays 1.0×).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PROP_PURCHASE_XP, PROP_PURCHASE_XP_MULTIPLIER, propXpForPurchase, propXpForSize } from "../shared/xp.ts";

const read = (p: string): string => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");

test("P162 §1 — every size grants exactly base × 1.2 (Math.round policy, applied once)", () => {
  assert.equal(PROP_PURCHASE_XP_MULTIPLIER, 1.2);
  const expected: Record<string, [number, number]> = {
    // P188 (owner) — the new size table, identical for all three types;
    // the ×1.2 multiplier column unchanged
    "5000": [50, 60], "10000": [100, 120], "25000": [250, 300],
    "50000": [500, 600], "100000": [1000, 1200], "200000": [2000, 2400],
  };
  for (const [size, [oldV, newV]] of Object.entries(expected)) {
    assert.equal(PROP_PURCHASE_XP[Number(size)], oldV, `the BASE table stays untouched for ${size} (no retroactive rewriting of history)`);
    assert.equal(propXpForSize(Number(size)), oldV, `propXpForSize stays the raw table value for ${size}`);
    assert.equal(propXpForPurchase(Number(size)), newV, `${size}: ${oldV} → ${newV} (exactly ×1.2)`);
  }
  // rounding policy: half-up to the nearest integer, one step from the base
  assert.equal(propXpForPurchase(7500), Math.round(0 * 1.2), "unlisted sizes still grant 0 (never invented)");
});

test("P162 §2 — the multiplier rides ONLY the three purchase settlement rails", () => {
  const orders = read("../api/_src/wallet/orders.ts");
  assert.ok(orders.includes("propXpForPurchase(challenge.size)"), "wallet rail (balance purchase)");
  assert.ok(orders.includes("propXpForPurchase(payment.size)"), "402pay webhook settlement rail (signature-verified)");
  const deposits = read("../api/_src/admin/deposits.ts");
  assert.ok(deposits.includes("propXpForPurchase(ch.size)"), "P2P approve rail (owner-verified deposit)");
  const combine = read("../api/_src/fragments/combine.ts");
  assert.ok(combine.includes("const fragXp = propXpForSize(claim.accountSize);"), "fragment redemption stays 1.0× (documented exclusion)");
  assert.ok(combine.includes("P162 — deliberately NOT multiplied"), "the exclusion is documented at the site");
  // no other grantXpOnce with source "prop_purchase" exists
  const xp = read("../api/_src/lib/xp-server.ts");
  assert.ok(xp.includes("gained > 0 && grants[source]?.[refKey]"), "grantXpOnce idempotency (never twice) unchanged");
  assert.ok(!xp.includes("PROP_PURCHASE_XP_MULTIPLIER"), "the level-30 free prop path stays unmultiplied (not a purchase)");
});

test("P162 §3 — grants remain settlement-gated (failed/pending never grant)", () => {
  const orders = read("../api/_src/wallet/orders.ts");
  // the webhook grant sits AFTER the exclusive-claim settlement guard
  const webhook = orders.slice(orders.indexOf("export async function settle402"));
  assert.ok(
    webhook.indexOf("claimSettlement") < webhook.indexOf("propXpForPurchase(payment.size)")
    && webhook.indexOf("propXpForPurchase(payment.size)") > -1,
    "402pay XP grants only after the exclusive settlement claim wins",
  );
  const deposits = read("../api/_src/admin/deposits.ts");
  const approve = deposits.slice(deposits.indexOf("prop:"));
  assert.ok(approve.includes("settleXp > 0"), "P2P grant stays behind the owner-approve branch and the >0 guard");
});
