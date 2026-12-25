/**
 * P250 — expose $500K and $1M in the actual customer Custom-Prop interface.
 *
 * ROOT CAUSE of the P247 follow-up: the pricing tables (shared/wallet) were
 * extended, but the CUSTOM ACCOUNT BUILDER UI kept a HARDCODED six-stop size
 * list (SIZE_STOPS = [5K…200K]) — so $500K/$1M were priced server-side yet
 * unreachable for customers. The builder now imports PROP_SIZES (single
 * source of truth), so the slider offers exactly the sizes the server
 * validates and prices.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { computePropPriceUsd, PROP_SIZES, validatePropSpec } from "../shared/wallet.ts";

const STANDARD = { maxDrawdownPct: 6, dailyDrawdownPct: 3, profitTargetPct: 10, profitSplitPct: 80, burnAfterPayout: true };

test("P250 — the builder UI uses the server size list (no hardcoded stops)", () => {
  const s = readFileSync(new URL("../client/src/components/prop/CustomAccountBuilder.tsx", import.meta.url), "utf8");
  assert.ok(s.includes("PROP_SIZES"), "builder imports PROP_SIZES from shared/wallet");
  assert.ok(!s.includes("[5000, 10000, 25000, 50000, 100000, 200000]"), "hardcoded stop list removed");
});

test("P250 — all six customer combinations price exactly", () => {
  const six = [
    { size: 500_000, kind: "2step", expect: 1400 },
    { size: 500_000, kind: "1step", expect: 2300 },
    { size: 500_000, kind: "instant", expect: 6100 },
    { size: 1_000_000, kind: "2step", expect: 2550 },
    { size: 1_000_000, kind: "1step", expect: 4350 },
    { size: 1_000_000, kind: "instant", expect: 11100 },
  ] as const;
  for (const { size, kind, expect } of six) {
    const v = validatePropSpec({ ...STANDARD, size, kind });
    assert.ok(v.ok);
    const p = computePropPriceUsd(v.value as any);
    assert.equal(p.priceUsd, expect, `${kind} $${size}`);
    assert.deepEqual(p.modifiers, []);
  }
});

test("P250 — existing sizes still selectable first (slider unchanged below 500K)", () => {
  assert.deepEqual([...PROP_SIZES].slice(0, 6), [5000, 10000, 25000, 50000, 100000, 200000]);
  assert.equal(computePropPriceUsd({ ...STANDARD, size: 100000, kind: "2step" } as any).priceUsd, 350);
});
