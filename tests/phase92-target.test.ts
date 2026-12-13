/** PHASE 92 — profit-target logic (spec PART 5) against the PURE engine. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { targetInfoFor, phase2TargetPct, transitionToPhase2, type TargetAccount } from "../shared/prop-target.ts";
import { evaluatePropRules } from "../shared/trading-engine.ts";

const RULES = { dailyLossLimitPct: 5, maxDrawdownPct: 10, profitTargetPct: 10, minTradingDays: 3, maxLotsTotal: 10, maxLotsPerOrder: 5, maxOpenPositions: 10, maxTradingDays: 30 };
const acc = (o: Partial<TargetAccount> = {}): TargetAccount => ({
  type: "CHALLENGE", status: "active", rules: RULES, balance: 10_000, startingBalance: 10_000, ...o,
});

test("92.1 · 1-Step target retrieval (stored 10%)", () => {
  const t = targetInfoFor(acc({ kind: "1step" }));
  assert.equal(t.hasTarget, true); assert.equal(t.targetPct, 10);
});
test("92.2 · 1-Step progress", () => {
  const t = targetInfoFor(acc({ kind: "1step", balance: 10_500 }));
  assert.equal(t.eligibleProfit, 500); assert.ok(Math.abs(t.progress - 0.5) < 1e-9);
});
test("92.3 · 2-Step phase 1 = 10%", () => {
  const t = targetInfoFor(acc({ kind: "2step", phase: "phase1" }));
  assert.equal(t.targetPct, 10); assert.equal(t.targetUsd, 1000); assert.equal(t.targetBalance, 11000);
});
test("92.4 · 2-Step phase 2 = 5%", () => {
  // P98.7 — the account shows its REAL post-transition state: transitionToPhase2
  // already wrote the halved target (5) into rules.profitTargetPct, so the
  // display uses the stored value as-is (the old code halved AGAIN → 2.5%)
  const t = targetInfoFor(acc({ kind: "2step", phase: "phase2", phaseStartBalance: 11_000, balance: 11_000, rules: { ...RULES, profitTargetPct: 5 } }));
  assert.equal(t.targetPct, 5); assert.equal(t.targetUsd, 500); // amount from the ORIGINAL balance
  // P98.7 — the balance to reach = the phase-2 profit base + the target
  // amount (profit counts from the phase-2 start balance: 11,000 + 500)
  assert.equal(t.targetBalance, 11_500);
});
test("92.5 · automatic phase transition", () => {
  const tr = transitionToPhase2(acc({ kind: "2step", phase: "phase1", balance: 11_000 }));
  assert.ok(tr); assert.equal(tr.phase, "phase2"); assert.equal(tr.phaseStartBalance, 11_000);
  assert.equal(tr.rules.profitTargetPct, 5);
  // engine: phase-2 pass requires the phase-2 target over the phase-2 base
  const out = evaluatePropRules({ rules: tr.rules, status: "active", balance: 11_600, equity: 11_600, startingBalance: 10_000, targetBaseBalance: 11_000, dayStartBalance: 11_600, peakEquity: 11_600, tradingDays: 5, openPositions: 0, openLots: 0 });
  assert.equal(out.targetReached, true); assert.equal(out.canPass, true);
  // phase 1 (10%) does NOT pass into funded mid-flight: transition fires first (store), never "passed"
});
test("92.6 · instant has no challenge target", () => {
  const t = targetInfoFor(acc({ kind: "instant", status: "active", rules: { ...RULES, profitTargetPct: 100, minTradingDays: 0, maxTradingDays: 365 } }));
  assert.equal(t.hasTarget, false); assert.equal(t.noTargetReason, "instant");
});
test("92.7 · custom account keeps its purchased target", () => {
  const t = targetInfoFor(acc({ kind: "1step", rules: { ...RULES, profitTargetPct: 7 } }));
  assert.equal(t.targetPct, 7); assert.equal(t.targetUsd, 700);
});
test("92.8 · sizes scale the target amount", () => {
  assert.equal(targetInfoFor(acc({ kind: "1step", startingBalance: 50_000, balance: 50_000 })).targetUsd, 5000);
  assert.equal(targetInfoFor(acc({ kind: "1step", startingBalance: 100_000, balance: 100_000 })).targetUsd, 10_000);
});
test("92.9 · original balance is the base (never the current)", () => {
  const t = targetInfoFor(acc({ kind: "1step", balance: 20_000 })); // doubled, but phase-1 target stays 10% of 10k
  assert.equal(t.targetUsd, 1000);
});
test("92.10 · funded accounts show no stale target", () => {
  const t = targetInfoFor(acc({ kind: "2step", status: "passed", phase: "phase2", balance: 11_600 }));
  assert.equal(t.hasTarget, false); assert.equal(t.noTargetReason, "funded");
});
test("92.11 · client cannot manipulate (info derives from stored rules only)", () => {
  const a = acc({ kind: "1step" });
  const t = targetInfoFor(a); // no pct input exists on the API surface at all
  assert.equal(t.targetPct, 10);
  // stored rule is the ONLY input; no client field can override it
  assert.equal(targetInfoFor({ ...a }, 999_999).targetPct, 10);
});
test("92.12 · phase-2 profit counts from phase-2 start", () => {
  // P98.7 — real post-transition state: stored target is already 5 (halved at
  // the transition; the display must NOT halve again)
  const t = targetInfoFor(acc({ kind: "2step", phase: "phase2", phaseStartBalance: 11_000, balance: 11_300, rules: { ...RULES, profitTargetPct: 5 } }));
  assert.equal(t.eligibleProfit, 300); assert.ok(Math.abs(t.progress - 0.6) < 1e-9);
  assert.equal(t.progressClamped, 0.6);
});
test("92.13 · drawdown rules unchanged (still anchored to the original balance)", () => {
  const out = evaluatePropRules({ rules: RULES, status: "active", balance: 8_950, equity: 8_950, startingBalance: 10_000, targetBaseBalance: 11_000, dayStartBalance: 10_000, peakEquity: 11_000, tradingDays: 3, openPositions: 0, openLots: 0 });
  assert.equal(out.maxDrawdownUsd, 1000); // 10% of the ORIGINAL 10k
  assert.equal(out.overallBreach, true);
});
test("92.14 · funded is never demoted + pricing unchanged", () => {
  const out = evaluatePropRules({ rules: RULES, status: "passed", balance: 10_200, equity: 10_200, startingBalance: 10_000, dayStartBalance: 10_200, peakEquity: 11_000, tradingDays: 5, openPositions: 2, openLots: 2 });
  assert.equal(out.status, "passed"); // the P92 demote fix
  assert.equal(phase2TargetPct(10), 5); assert.equal(phase2TargetPct(7), 3.5);
});
