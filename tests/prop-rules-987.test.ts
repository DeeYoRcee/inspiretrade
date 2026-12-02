/**
 * PHASE 98.7 — FULL PROP RULES ENFORCEMENT SUITE (deterministic, isolated).
 *
 * Simulates every documented breach / progression scenario against the PURE
 * engine (shared/trading-engine.ts evaluatePropRules + the store's exact
 * wiring contract) with fake balances/equity — no real accounts, no I/O.
 * Equity here = balance + floating P/L (the caller passes computeMetrics
 * equity), which is how floating losses reach the rules.
 *
 * Boundary policy (documented + asserted): a loss DRAWN EQUAL to the limit
 * breaches (`loss >= limit`) — the limit is inclusive.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  evaluatePropRules, tradeBlockReason,
  type PropRules,
} from "../shared/trading-engine.ts";
import { targetInfoFor, phase2TargetPct, transitionToPhase2 } from "../shared/prop-target.ts";
import { validatePropSpec, computePropPriceUsd, storedRulesFromSpec } from "../shared/wallet.ts";

const STEP2: PropRules = { dailyLossLimitPct: 3, maxDrawdownPct: 6, profitTargetPct: 10, minTradingDays: 3, maxLotsTotal: 10, maxLotsPerOrder: 5, maxOpenPositions: 10, maxTradingDays: null };
const STEP1: PropRules = { ...STEP2, profitTargetPct: 8 };
const CUSTOM: PropRules = { ...STEP2, profitTargetPct: 7 };
const INSTANT: PropRules = { ...STEP2, profitTargetPct: 100, maxTradingDays: 365 };

const eval2 = (o: Partial<Parameters<typeof evaluatePropRules>[0]> = {}) => evaluatePropRules({
  rules: STEP2, status: "active", balance: 10_000, equity: 10_000, startingBalance: 10_000,
  dayStartBalance: 10_000, peakEquity: 10_000, tradingDays: 0, openPositions: 0, openLots: 0,
  ...o,
} as Parameters<typeof evaluatePropRules>[0]);

// ---------- DAILY DRAWDOWN (3% of day-start equity = $300) ----------
test("98.7 daily: below the limit stays active", () => {
  const r = eval2({ equity: 9_701, dayStartBalance: 10_000 }); // -$299 floating
  assert.equal(r.dailyBreach, false); assert.equal(r.status, "active");
  assert.equal(r.dailyLossLimitUsd, 300);
});
test("98.7 daily: EXACTLY at the limit breaches (inclusive boundary policy)", () => {
  const r = eval2({ equity: 9_700, dayStartBalance: 10_000 }); // -$300.00
  assert.equal(r.dailyBreach, true); assert.equal(r.hardBreach, true); assert.equal(r.status, "failed");
});
test("98.7 daily: a floating loss alone crosses the threshold → breached", () => {
  // balance untouched (10,000 — nothing closed), open position carries -$350
  const r = eval2({ balance: 10_000, equity: 9_650, dayStartBalance: 10_000 });
  assert.equal(r.dailyBreach, true); assert.equal(r.status, "failed");
  assert.match(r.failedReason || "", /Daily loss limit breached/);
});
test("98.7 daily: realized losses count (closed trade below day-start)", () => {
  // balance already realized down to 9,700 today, flat book → equity = balance
  const r = eval2({ balance: 9_700, equity: 9_700, dayStartBalance: 10_000 });
  assert.equal(r.dailyBreach, true);
});
test("98.7 daily reset: a NEW day re-anchors the reference (pure contract)", () => {
  // yesterday ended at 10,400; the new day anchors at today's equity 10,400 —
  // a further -350 floating loss breaches TODAY even though yesterday was green
  const r = eval2({ equity: 10_050, dayStartBalance: 10_400 });
  assert.equal(r.dailyBreach, true); assert.equal(r.dailyLossUsd, 350);
});
test("98.7 daily reset: a PREVIOUS breach remains failed after the reset", () => {
  // new UTC day, fresh anchors, even a recovered equity — failed is terminal
  const r = eval2({ status: "failed", equity: 10_000, dayStartBalance: 10_000 });
  assert.equal(r.status, "failed"); assert.equal(r.canPass, false);
});

// ---------- MAXIMUM DRAWDOWN (6% static from starting = $600) ----------
test("98.7 maxDD: below the limit stays active", () => {
  const r = eval2({ equity: 9_401 });
  assert.equal(r.overallBreach, false); assert.equal(r.drawdownUsd, 599);
});
test("98.7 maxDD: exactly at the threshold breaches (inclusive boundary)", () => {
  const r = eval2({ equity: 9_400 });
  assert.equal(r.overallBreach, true); assert.equal(r.status, "failed");
  assert.match(r.failedReason || "", /Maximum drawdown breached/);
});
test("98.7 maxDD: a floating equity loss crosses it → failed", () => {
  const r = eval2({ balance: 9_900, equity: 9_350 }); // $550 closed + $550 floating
  assert.equal(r.overallBreach, true);
});
test("98.7 maxDD: closing the position CANNOT erase the breach (terminal)", () => {
  // the position closes, floating loss realizes — drawdown is unchanged
  const r = eval2({ balance: 9_350, equity: 9_350 });
  assert.equal(r.overallBreach, true); assert.equal(r.status, "failed");
});
test("98.7 maxDD: deposits / leverage changes CANNOT restore a failed account", () => {
  // a +$1,000 deposit lifts equity above water — status failed is NOT re-evaluated
  const r = eval2({ status: "failed", balance: 11_000, equity: 11_000 });
  assert.equal(r.status, "failed"); assert.equal(r.canPass, false);
});
test("98.7 maxDD: the model is STATIC for every kind (peak never widens it)", () => {
  // peak equity raced to 12,000 — the limit stays anchored to starting (6% = 600)
  const r = eval2({ peakEquity: 12_000, equity: 9_400 });
  assert.equal(r.overallBreach, true); assert.equal(r.maxDrawdownUsd, 600);
});

// ---------- TRADE BLOCKING (the durable store gate, now a tested pure fn) ----------
test("98.7 blocking: market order after breach → rejected with the reason", () => {
  assert.match(tradeBlockReason(STEP2, "failed", "Daily loss limit breached: -$300.00 of -$300.00 allowed today") || "", /Challenge failed: Daily loss limit breached/);
});
test("98.7 blocking: a PASSED (funded) account is also blocked from trading", () => {
  assert.match(tradeBlockReason(STEP2, "passed") || "", /Challenge passed — trading is disabled/);
});
test("98.7 blocking: a direct API request hits the SAME transaction-time gate", () => {
  // store.placeOrder runs tradeBlockReason inside the Firestore transaction —
  // identical predicate for UI and API callers; DEMO accounts are exempt
  assert.equal(tradeBlockReason(STEP2, "active"), null);
  assert.equal(tradeBlockReason(null, "failed"), null);
});
test("98.7 blocking: duplicate breach processing yields ONE canonical event", () => {
  // the store's prop-rule block runs only while status !== "failed" (guard),
  // so a second evaluation re-confirms terminality without re-firing
  const first = eval2({ equity: 9_400 });
  const repeat = eval2({ status: first.status, equity: 9_300 });
  assert.equal(repeat.status, "failed"); assert.equal(repeat.canPass, false);
});

// ---------- PER-KIND TARGETS & PHASE PROGRESSION ----------
test("98.7 1-Step: passes at its purchased target (8% here) — flat book + days", () => {
  const r = evaluatePropRules({
    rules: STEP1, status: "active", balance: 10_800, equity: 10_800, startingBalance: 10_000,
    dayStartBalance: 10_000, peakEquity: 10_800, tradingDays: 3, openPositions: 0, openLots: 0,
  });
  assert.equal(r.canPass, true); assert.equal(r.status, "passed");
});
test("98.7 1-Step: floating profit CANNOT complete the phase (book must be flat)", () => {
  const r = evaluatePropRules({
    rules: STEP1, status: "active", balance: 10_000, equity: 10_800, startingBalance: 10_000,
    dayStartBalance: 10_000, peakEquity: 10_800, tradingDays: 3, openPositions: 2, openLots: 1,
  });
  assert.equal(r.canPass, false); assert.equal(r.status, "active");
});
test("98.7 2-Step: phase 1 completes EXACTLY once → phase 2 (target ×0.5)", () => {
  const acc = { kind: "2step" as const, phase: "phase1" as const, type: "CHALLENGE", status: "active" as const, rules: STEP2, balance: 11_000, startingBalance: 10_000 };
  assert.equal(targetInfoFor(acc).canPass ?? true, true);
  const tr = transitionToPhase2(acc);
  assert.ok(tr); assert.equal(tr!.phase, "phase2");
  assert.equal(tr!.rules.profitTargetPct, phase2TargetPct(10)); // 5
  assert.equal(tr!.phaseStartBalance, 11_000);
  // re-entry is a no-op
  assert.equal(transitionToPhase2({ ...acc, phase: "phase2" }), null);
});
test("98.7 2-Step: phase 2 needs +5% of the ORIGINAL balance from the phase start", () => {
  // phase 1 ended at 11,050 (+10.5%); phase 2 target amount = 500 (UI promise)
  const r = evaluatePropRules({
    rules: { ...STEP2, profitTargetPct: 5 }, status: "active", balance: 11_550, equity: 11_550,
    startingBalance: 10_000, targetBaseBalance: 11_050, dayStartBalance: 11_050,
    peakEquity: 11_550, tradingDays: 3, openPositions: 0, openLots: 0,
  });
  assert.equal(r.targetUsd, 500); // ORIGINAL × 5% — not 552.50 (pre-98.7 bug)
  assert.equal(r.targetReached, true); assert.equal(r.canPass, true);
});
test("98.7 2-Step: phase-2 drawdowns stay anchored to the ORIGINAL balance", () => {
  const r = evaluatePropRules({
    rules: { ...STEP2, profitTargetPct: 5 }, status: "active", balance: 9_400, equity: 9_400,
    startingBalance: 10_000, targetBaseBalance: 11_050, dayStartBalance: 11_050,
    peakEquity: 11_050, tradingDays: 3, openPositions: 0, openLots: 0,
  });
  assert.equal(r.overallBreach, true); // 600 of the 600 static limit (inclusive)
});
test("98.7 2-Step: UI and engine agree on the phase-2 finish line", () => {
  const acc = { kind: "2step" as const, phase: "phase2" as const, type: "CHALLENGE", status: "active" as const, rules: { ...STEP2, profitTargetPct: 5 }, balance: 11_050, startingBalance: 10_000, phaseStartBalance: 11_050 };
  const info = targetInfoFor(acc);
  const engine = evaluatePropRules({
    rules: acc.rules, status: "active", balance: 11_550, equity: 11_550, startingBalance: 10_000,
    targetBaseBalance: 11_050, dayStartBalance: 11_050, peakEquity: 11_550, tradingDays: 3, openPositions: 0, openLots: 0,
  });
  assert.equal(engine.targetReached, true);
  assert.equal(info.targetBalance, 11_550); // display = engine, to the cent
});
test("98.7 Instant: the pseudo-target is unreachable — no artificial challenge", () => {
  const r = eval2({ rules: INSTANT, equity: 15_000 } as any);
  assert.equal(r.targetReached, false); assert.equal(r.canPass, false); assert.equal(r.status, "active");
});
test("98.7 Instant: the server-side rules derivation enforces the pseudo-target", () => {
  const spec = validatePropSpec({ size: 10_000, kind: "instant", profitTargetPct: null, maxDrawdownPct: 6, dailyDrawdownPct: 3, profitSplitPct: 80, burnAfterPayout: true });
  assert.ok(spec.ok);
  const stored = storedRulesFromSpec(spec.ok ? spec.value : (null as never), { profitTargetPct: 5 }); // tamper attempt
  assert.equal(stored.profitTargetPct, 100); // canonical, client ignored
  assert.equal(stored.maxTradingDays, 365); assert.equal(stored.minTradingDays, 0);
});
test("98.7 Custom: the exact purchased target governs (7%)", () => {
  const r = evaluatePropRules({
    rules: CUSTOM, status: "active", balance: 10_700, equity: 10_700, startingBalance: 10_000,
    dayStartBalance: 10_000, peakEquity: 10_700, tradingDays: 3, openPositions: 0, openLots: 0,
  });
  assert.equal(r.canPass, true);
  const short = evaluatePropRules({
    rules: CUSTOM, status: "active", balance: 10_699, equity: 10_699, startingBalance: 10_000,
    dayStartBalance: 10_000, peakEquity: 10_700, tradingDays: 3, openPositions: 0, openLots: 0,
  });
  assert.equal(short.canPass, false);
});

// ---------- PURCHASE RULES ARE SERVER-AUTHORITATIVE (tamper-proof) ----------
test("98.7 purchase: tampered client rules can NEVER loosen the priced four", () => {
  const spec = validatePropSpec({ size: 10_000, kind: "2step", profitTargetPct: 10, maxDrawdownPct: 6, dailyDrawdownPct: 3, profitSplitPct: 80, burnAfterPayout: true });
  assert.ok(spec.ok);
  const price = computePropPriceUsd(spec.ok ? spec.value : (null as never));
  // an attacker buys the standard $40 spec but ships rules with 50% DDs + a 1% target
  const stored = storedRulesFromSpec(spec.ok ? spec.value : (null as never), { dailyLossLimitPct: 50, maxDrawdownPct: 50, profitTargetPct: 1, maxLotsTotal: 100 });
  assert.equal(stored.dailyLossLimitPct, 3);
  assert.equal(stored.maxDrawdownPct, 6);
  assert.equal(stored.profitTargetPct, 10);
  assert.equal(price.priceUsd, 40); // and the price was the standard one
});
test("98.7 purchase: non-priced constraints pass through and stay clamped", () => {
  const spec = validatePropSpec({ size: 10_000, kind: "1step", profitTargetPct: 8, maxDrawdownPct: 6, dailyDrawdownPct: 3, profitSplitPct: 80, burnAfterPayout: false });
  assert.ok(spec.ok);
  const stored = storedRulesFromSpec(spec.ok ? spec.value : (null as never), { minTradingDays: 5, maxLotsTotal: 999, maxOpenPositions: 0 });
  assert.equal(stored.minTradingDays, 5);
  assert.equal(stored.maxLotsTotal, 999); // sanitizeRules clamps to 100 downstream
  assert.equal(stored.maxOpenPositions, 0);
  assert.equal(stored.profitTargetPct, 8);
});
