/**
 * P247 — $500,000 and $1,000,000 join the Custom Prop Challenge system.
 *
 * The six standard-configuration base prices MUST match the owner's table
 * exactly (2-Step 1400/2550 · 1-Step 2300/4350 · Instant 6100/11100). The
 * existing P79 engine prices everything: standard config = exact base, every
 * deviating custom rule moves the price through the documented capped
 * factors, and the server re-prices independently (validatePropSpec).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { computePropPriceUsd, validatePropSpec, PROP_SIZES, PROP_PRICE_TABLES } from "../shared/wallet.ts";

const STANDARD = {
  maxDrawdownPct: 6,
  dailyDrawdownPct: 3,
  profitTargetPct: 10,
  profitSplitPct: 80,
  burnAfterPayout: true, // burn = base price (no keep-alive surcharge)
};

const SIX = [
  { size: 500_000, kind: "2step", expect: 1400 },
  { size: 1_000_000, kind: "2step", expect: 2550 },
  { size: 500_000, kind: "1step", expect: 2300 },
  { size: 1_000_000, kind: "1step", expect: 4350 },
  { size: 500_000, kind: "instant", expect: 6100 },
  { size: 1_000_000, kind: "instant", expect: 11100 },
] as const;

test("P247 — the six standard base prices match the owner's table exactly", () => {
  for (const { size, kind, expect } of SIX) {
    const p = computePropPriceUsd({ ...STANDARD, size, kind } as any);
    assert.equal(p.baseUsd, expect, `${kind} $${size} base`);
    assert.equal(p.priceUsd, expect, `${kind} $${size} standard price`);
    assert.deepEqual(p.modifiers, [], "no modifiers on the standard configuration");
  }
});

test("P247 — existing sizes and prices are unchanged (spot checks)", () => {
  assert.equal(PROP_PRICE_TABLES["2step"][200000], 650);
  assert.equal(PROP_PRICE_TABLES["1step"][200000], 1000);
  assert.equal(PROP_PRICE_TABLES.instant[100000], 1489);
  assert.equal(computePropPriceUsd({ ...STANDARD, size: 200000, kind: "2step" } as any).priceUsd, 650);
});

test("P247 — custom parameter changes recalculate; standard restores the base", () => {
  const base = computePropPriceUsd({ ...STANDARD, size: 500_000, kind: "2step" } as any);
  // Max DD 6→10: factor = 1 + 4 × 0.025 = 1.1
  const loosened = computePropPriceUsd({ ...STANDARD, size: 500_000, kind: "2step", maxDrawdownPct: 10 } as any);
  assert.equal(loosened.factor, 1.1);
  assert.equal(loosened.priceUsd, Math.round(base.baseUsd * 1.1 * 100) / 100);
  assert.ok(loosened.modifiers.some((m) => m.includes("Max. Drawdown")), "modifier line present");
  // daily loss 3→2 ⇒ factor = 1 + (−1) × 0.04 = 0.96 (the engine prices
  // daily drawdown NON-inverted — only the profit target is inverted)
  const tight = computePropPriceUsd({ ...STANDARD, size: 500_000, kind: "2step", dailyDrawdownPct: 2 } as any);
  assert.equal(tight.factor, 0.96);
  // restoring the standard configuration returns the EXACT base price
  const restored = computePropPriceUsd({ ...STANDARD, size: 500_000, kind: "2step" } as any);
  assert.equal(restored.priceUsd, base.priceUsd);
  // Instant does not price the profit target
  const inst = computePropPriceUsd({ ...STANDARD, size: 1_000_000, kind: "instant", profitTargetPct: 15 } as any);
  assert.equal(inst.factor, 1);
  assert.equal(inst.priceUsd, 11100);
});

test("P247 — backend validation: new sizes accepted, manipulated specs rejected", () => {
  for (const { size, kind } of SIX) {
    const v = validatePropSpec({ ...STANDARD, size, kind });
    assert.ok(v.ok, `${kind} ${size} accepted`);
  }
  assert.equal(PROP_SIZES.includes(750000 as any), false);
  assert.deepEqual(validatePropSpec({ ...STANDARD, size: 750000, kind: "2step" }), { ok: false, error: "BAD_SIZE" });
  assert.deepEqual(validatePropSpec({ ...STANDARD, size: 500000, kind: "3step" }), { ok: false, error: "BAD_KIND" });
  assert.deepEqual(
    validatePropSpec({ ...STANDARD, size: 500000, kind: "2step", burnAfterPayout: "yes" }),
    { ok: false, error: "BAD_BURN_CHOICE" },
  );
  // out-of-range rules are CLAMPED into the documented range (4–10% DD) by
  // the server-side validator — the priced rules always come from the
  // validated spec, never from the raw client payload (PHASE 98.7).
  const clamped = validatePropSpec({ ...STANDARD, size: 500000, kind: "2step", maxDrawdownPct: 99 });
  assert.ok(clamped.ok && clamped.value.maxDrawdownPct === 10);
});

test("P247 — keep-after-payout surcharge applies to the new sizes too", () => {
  const p = computePropPriceUsd({ ...STANDARD, size: 1_000_000, kind: "2step", burnAfterPayout: false } as any);
  // keep alive = +25% of the ruled base
  assert.equal(p.burnSurchargeUsd, Math.round(2550 * 0.25 * 100) / 100);
  assert.equal(p.priceUsd, Math.max(5, Math.round((2550 * 1.25) * 100) / 100));
});
