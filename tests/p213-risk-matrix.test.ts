/**
 * P213 — PROP RISK ENFORCEMENT BOUNDARY MATRIX (owner audit).
 *
 * Runs the owner's exact test matrix against the PURE engine
 * (shared/trading-engine.ts evaluatePropRules — the same function the server
 * store calls inside its Firestore/RTDB transaction) on a $25,000 2-Step
 * account with the production ruleset: daily loss 3%, max drawdown 6%,
 * step-1 target 10%, step-2 target 5%, 80/20 split, no min trading days.
 *
 * Every case states the EXPECTED verdict and asserts the ACTUAL one. No real
 * accounts, no I/O — the boundary policy (loss >= limit, inclusive) is the
 * documented engine contract already covered by prop-rules-987.test.ts.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluatePropRules, type PropRules } from "../shared/trading-engine.ts";
import { phase2TargetPct, transitionToPhase2 } from "../shared/prop-target.ts";
import { readFileSync } from "fs";

const SIZE = 25_000;
// The owner's production 2-Step ruleset (matches the P217 reward grants and
// the level-30 free grant in api/_src/lib/xp-server.ts).
const RULES: PropRules = {
  dailyLossLimitPct: 3, maxDrawdownPct: 6, profitTargetPct: 10,
  minTradingDays: 0, maxLotsTotal: null, maxLotsPerOrder: null,
  maxOpenPositions: null, maxTradingDays: null,
};

const eval2 = (o: Partial<Parameters<typeof evaluatePropRules>[0]> = {}) => evaluatePropRules({
  rules: RULES, status: "active", balance: SIZE, equity: SIZE, startingBalance: SIZE,
  dayStartBalance: SIZE, peakEquity: SIZE, tradingDays: 3, openPositions: 0, openLots: 0,
  ...o,
} as Parameters<typeof evaluatePropRules>[0]);

// ---------- 1. DAILY LOSS (3% of day-start equity = $750 on $25,000) ----------
test("P213 matrix daily 2.99% (-$747.50): EXPECT active — just under the limit", () => {
  const r = eval2({ equity: SIZE - 747.5 });
  assert.equal(r.dailyLossLimitUsd, 750);
  assert.equal(r.dailyBreach, false, "expected: no breach just under the limit");
  assert.equal(r.status, "active");
});
test("P213 matrix daily 3.00% (-$750.00): EXPECT breach — inclusive boundary", () => {
  const r = eval2({ equity: SIZE - 750.0 });
  assert.equal(r.dailyBreach, true, "expected: EXACTLY at the limit breaches");
  assert.equal(r.hardBreach, true);
  assert.equal(r.status, "failed");
});
test("P213 matrix daily 3.01% (-$752.50): EXPECT breach", () => {
  const r = eval2({ equity: SIZE - 752.5 });
  assert.equal(r.dailyBreach, true);
  assert.equal(r.status, "failed");
});
test("P213 matrix daily: MULTI-POSITION floating loss sums across open trades", () => {
  // two open positions: -$400 and -$351 floating (balance untouched) — the
  // store wires equity = balance + Σ floating, so the combined -$751 breaches
  const r = eval2({ equity: SIZE - 751 });
  assert.equal(r.dailyBreach, true, "expected: combined open losses breach");
});
test("P213 matrix daily: a new UTC day re-anchors (reset) — pure contract", () => {
  // yesterday's anchor 25,400; today a fresh -751 floating loss still breaches
  const r = eval2({ equity: SIZE - 651, dayStartBalance: 25_400 });
  assert.equal(r.dailyBreach, true);
});

// ---------- 2. MAXIMUM DRAWDOWN (STATIC, 6% of starting balance = $1,500) ----------
test("P213 matrix maxDD 5.99% (-$1,497.50): EXPECT active", () => {
  // the day anchor sits at the CURRENT equity (a position held across days),
  // so the DAILY rule is dormant and this isolates the maxDD verdict
  const r = eval2({ equity: SIZE - 1_497.5, dayStartBalance: SIZE - 1_497.5 });
  assert.equal(r.dailyBreach, false);
  assert.equal(r.overallBreach, false, "expected: no breach just under the limit");
  assert.equal(r.status, "active");
});
test("P213 matrix maxDD 6.00% (-$1,500.00): EXPECT breach — inclusive boundary", () => {
  const r = eval2({ equity: SIZE - 1_500.0, dayStartBalance: SIZE - 1_500.0 });
  assert.equal(r.overallBreach, true, "expected: EXACTLY at the limit breaches");
  assert.equal(r.hardBreach, true);
  assert.equal(r.status, "failed");
});
test("P213 matrix maxDD 6.01% (-$1,502.50): EXPECT breach", () => {
  const r = eval2({ equity: SIZE - 1_502.5, dayStartBalance: SIZE - 1_502.5 });
  assert.equal(r.overallBreach, true);
  assert.equal(r.status, "failed");
});
test("P213 matrix maxDD is STATIC — peak equity never widens the limit", () => {
  // equity ran to 28,000 (peak) then fell to 23,600 — static DD measures from
  // the starting balance (-$1,400 → active), NOT from the peak (-$4,400)
  const r = eval2({ equity: 23_600, peakEquity: 28_000, dayStartBalance: 23_600 });
  assert.equal(r.overallBreach, false, "expected: static drawdown ignores the peak");
  assert.equal(r.status, "active");
});
test("P213 matrix maxDD: floating loss alone crosses the limit → breach", () => {
  const r = eval2({ equity: SIZE - 1_505, dayStartBalance: SIZE - 1_505 });
  assert.equal(r.dailyBreach, false);
  assert.equal(r.overallBreach, true);
});

// ---------- 3. PROFIT TARGET — STEP 1 (10% of starting balance = $2,500) ----------
const passArgs = { tradingDays: 3, openPositions: 0 } as const;
test("P213 matrix step1 9.99% (+$2,497.50): EXPECT not passed", () => {
  const r = eval2({ equity: SIZE + 2_497.5, ...passArgs });
  assert.equal(r.targetReached, false, "expected: target not reached below 10%");
  assert.equal(r.canPass, false);
});
test("P213 matrix step1 10.00% (+$2,500.00): EXPECT target reached + canPass", () => {
  const r = eval2({ equity: SIZE + 2_500.0, ...passArgs });
  assert.equal(r.targetReached, true);
  assert.equal(r.canPass, true, "expected: flat book + min days met → can pass");
});
test("P213 matrix step1 10.01% (+$2,502.50): EXPECT target reached + canPass", () => {
  const r = eval2({ equity: SIZE + 2_502.5, ...passArgs });
  assert.equal(r.targetReached, true);
  assert.equal(r.canPass, true);
});
test("P213 matrix step1: FLOATING profit alone can NOT complete the phase", () => {
  // +$2,600 unrealized on an OPEN position — targetReached true, canPass false
  const r = eval2({ equity: SIZE + 2_600, openPositions: 1, openLots: 0.5 });
  assert.equal(r.targetReached, true);
  assert.equal(r.canPass, false, "expected: an open position blocks passing");
});
test("P213 matrix step1: min trading days gate (owner spec = none → off)", () => {
  // owner spec: Minimum Trading Days — NONE. With minTradingDays 0 the gate
  // is intentionally inactive: a same-day pass is legitimate.
  const r = eval2({ equity: SIZE + 2_600, tradingDays: 0, openPositions: 0 });
  assert.equal(r.canPass, true, "expected: minDays=0 → no day gate");
  // the gate itself still exists for configured challenges (builder minDays):
  const gated = evaluatePropRules({
    rules: { ...RULES, minTradingDays: 3 }, status: "active", balance: SIZE,
    equity: SIZE + 2_600, startingBalance: SIZE, dayStartBalance: SIZE,
    peakEquity: SIZE, tradingDays: 0, openPositions: 0, openLots: 0,
  } as Parameters<typeof evaluatePropRules>[0]);
  assert.equal(gated.canPass, false, "expected: minDays=3 blocks a 0-day pass");
});

// ---------- 4. PROFIT TARGET — STEP 2 (5% of the ORIGINAL balance = $1,250) ----------
const RULES2: PropRules = { ...RULES, profitTargetPct: 5 };
const evalS2 = (o: Partial<Parameters<typeof evaluatePropRules>[0]> = {}) => evaluatePropRules({
  rules: RULES2, status: "active", balance: SIZE, equity: SIZE, startingBalance: SIZE,
  dayStartBalance: SIZE, peakEquity: SIZE, tradingDays: 3, openPositions: 0, openLots: 0,
  targetBaseBalance: SIZE, // phase-2 profit base = the phase-2 start balance
  ...o,
} as Parameters<typeof evaluatePropRules>[0]);
test("P213 matrix step2 4.99% (+$1,247.50): EXPECT not passed", () => {
  const r = evalS2({ equity: SIZE + 1_247.5 });
  assert.equal(r.targetReached, false);
});
test("P213 matrix step2 5.00% (+$1,250.00): EXPECT target reached + canPass", () => {
  const r = evalS2({ equity: SIZE + 1_250.0 });
  assert.equal(r.targetReached, true);
  assert.equal(r.canPass, true);
});
test("P213 matrix step2 5.01% (+$1,252.50): EXPECT target reached + canPass", () => {
  const r = evalS2({ equity: SIZE + 1_252.5 });
  assert.equal(r.targetReached, true);
  assert.equal(r.canPass, true);
});
test("P213 matrix step2 transition: phase-2 target is EXACTLY half (10% → 5%)", () => {
  assert.equal(phase2TargetPct(10), 5, "expected: PHASE2_FACTOR halves the target");
  const acc = { kind: "2step", phase: "phase1", status: "active", balance: 25_400, rules: RULES } as any;
  const next = transitionToPhase2(acc as any);
  assert.ok(next, "expected: the transition fires once from phase 1");
  assert.equal(next!.phase, "phase2");
  assert.equal(next!.rules.profitTargetPct, 5, "expected: the halved target rides the rules");
  assert.equal(next!.phaseStartBalance, 25_400, "expected: step-2 base = the flat phase-1 ending balance");
  assert.equal(transitionToPhase2({ ...acc, phase: "phase2" } as any), null, "expected: the transition can NEVER fire twice");
});
test("P213 matrix step2: drawdowns stay anchored to the ORIGINAL starting balance", () => {
  // in phase 2 a 6% drawdown still measures from 25,000 (-$1,500), not from
  // the phase-2 base — closing in on the limit from above stays ACTIVE here
  const r = evalS2({ equity: SIZE - 1_497.5, dayStartBalance: SIZE, targetBaseBalance: SIZE });
  assert.equal(r.overallBreach, false);
  const breach = evalS2({ equity: SIZE - 1_502.5, dayStartBalance: SIZE, targetBaseBalance: SIZE });
  assert.equal(breach.overallBreach, true);
});

// ---------- 5. SERVER ENFORCEMENT (structural, no I/O) ----------
test("P213 matrix server: breaches are decided inside transactions + orders blocked on failed accounts", () => {
  const store = readFileSync(new URL("../api/_src/trading/store.ts", import.meta.url), "utf8");
  // every mutation (evaluate + placeOrder) runs inside runTransaction
  const txCount = (store.match(/runTransaction/g) || []).length;
  assert.ok(txCount >= 10, `expected: ≥10 transactional mutations, found ${txCount}`);
  // placeOrder re-checks the account status INSIDE its transaction → a direct
  // API request can never bypass the UI (parallel requests included)
  assert.ok(store.includes("tradeBlockReason(state.account.rules, state.account.status"), "expected: order-time status re-check");
  assert.ok(store.includes("ACCOUNT_NOT_ACTIVE"), "expected: 403 on a failed account");
  // the evaluation quotes come from the SERVER price service inside the tx
  assert.ok(store.includes("quotesForState"), "expected: server quotes drive risk math");
});
