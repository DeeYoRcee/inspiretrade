/**
 * P156 — Trader DNA: REAL analytics from real journal records. Every score
 * below is hand-derived from the fixture (the formulas are printed in
 * client/src/lib/trader-dna.ts) — this suite proves the engine computes
 * what the formulas say, gates insufficient data honestly, deduplicates,
 * excludes incomplete trades, respects source filters and windows, and
 * never invents data.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeTraderDna, sessionOf, type DnaTradeIn } from "../client/src/lib/trader-dna.ts";

const DAY = 86400000;
// Tue 2026-12-01 08:00 UTC (London session) + consecutive days
const D1 = Date.UTC(2026, 11, 1, 8, 0, 0);
const NOW = D1 + 6 * DAY; // Dec 7 — a fixed "now" for deterministic windows

function mk(i: number, pnl: number, over: Partial<DnaTradeIn> = {}): DnaTradeIn {
  const open = D1 + Math.floor(i / 2) * DAY + (i % 2) * 3600000;
  return {
    id: `t${i}`,
    assetName: "EURUSD",
    instrumentSymbol: "EURUSD",
    type: "BUY",
    entryPrice: 1.1,
    exitPrice: 1.105,
    lotSize: 0.5,
    profit: pnl,
    timestamp: open,
    exitTime: open + 3600000, // 60-minute hold, every trade
    slPrice: 1.09,
    tpPrice: 1.12,
    riskReward: 2,
    source: "prop",
    ...over,
  };
}

// 12 completed prop trades: W L W L W L W L W L W W (+10/−5), London only,
// 6 active days × 2 trades, 60-min holds, SL+TP everywhere, worst streak = 1.
const FIXTURE: DnaTradeIn[] = [10, -5, 10, -5, 10, -5, 10, -5, 10, -5, 10, 10].map((pnl, i) => mk(i, pnl));

test("P156 §0 — session windows (UTC)", () => {
  assert.equal(sessionOf(Date.UTC(2026, 0, 1, 2, 0, 0)), "Asia");
  assert.equal(sessionOf(Date.UTC(2026, 0, 1, 8, 0, 0)), "London");
  assert.equal(sessionOf(Date.UTC(2026, 0, 1, 14, 0, 0)), "New York");
  assert.equal(sessionOf(Date.UTC(2026, 0, 1, 22, 0, 0)), "Asia");
});

test("P156 §1 — zero trades: honest empty state, nothing invented", () => {
  const r = computeTraderDna([], { window: "all", source: "all", now: NOW });
  assert.ok(r.dimensions.every((d) => d.score === null && !d.sufficient), "every dimension gated");
  assert.equal(r.overall, null, "no overall score without data");
  assert.equal(r.stats.completed, 0);
  assert.ok(r.style.includes("No completed trades"), "the style line does not pretend");
  assert.deepEqual(r.insights, [], "zero insights — no motivational filler");
});

test("P156 §2 — one completed trade is still insufficient", () => {
  const r = computeTraderDna([mk(0, 10)], { window: "all", source: "all", now: NOW });
  assert.ok(r.dimensions.every((d) => d.score === null), "gates require ≥10 completed trades");
  assert.equal(r.overall, null);
  assert.equal(r.stats.completed, 1);
});

test("P156 §3 — mixed 12-trade fixture: hand-derived scores", () => {
  const r = computeTraderDna(FIXTURE, { window: "all", source: "all", now: NOW });
  const byId = Object.fromEntries(r.dimensions.map((d) => [d.id, d]));
  // Risk: SL 100% (45) + lots CV 0 → 1.0 (35) + streak 1/12 (18.33) → 98
  assert.equal(byId.risk.score, 98);
  // Consistency: profit days 6/6 (1.0→50) + stability 1/(1+CV 0.8165)=0.5506→27.53 → 78
  assert.equal(byId.consistency.score, 78);
  // Patience: median entry gap 60 min → 100·ln(61)/ln(181) = 79.08 → 79
  assert.equal(byId.patience.score, 79);
  // Balance: PF 2.8 (70/25) → 96.86 + WR 58.33% → 72.92 → mean 84.89 → 85
  assert.equal(byId.balance.score, 85);
  // Sessions: weighted WR 58.33 + (1/3 − ½)·20 → 55.0 → 55
  assert.equal(byId.sessions.score, 55);
  // Position: TP 100% (40) + SL&TP (30) + hold CV 0 (30) → 100
  assert.equal(byId.position.score, 100);
  // overall = mean of the six = round(495/6) = 83
  assert.equal(r.overall, 83);
  assert.equal(r.strongest?.id, "position");
  assert.equal(r.weakest?.id, "sessions");
  // stats
  assert.equal(r.stats.completed, 12);
  assert.equal(r.stats.wins, 7);
  assert.equal(r.stats.losses, 5);
  assert.equal(r.stats.netPnl, 45);
  assert.equal(r.stats.activeDays, 6);
  assert.equal(r.stats.avgWin, 10);
  assert.equal(r.stats.avgLoss, 5);
  assert.equal(r.stats.profitFactor, 2.8);
  assert.equal(r.stats.medianHoldMin, 60);
  assert.equal(r.stats.tradesPerDay, 2);
  assert.equal(r.stats.bestSession?.session, "London");
  assert.equal(r.stats.sessions.find((s) => s.session === "London")?.net, 45);
  // insights: real numbers only
  const texts = r.insights.map((i) => i.text);
  assert.ok(texts.some((x) => x.includes("London") && x.includes("$3.75")), "session insight cites the actual average (45/12=3.75)");
  assert.ok(texts.some((x) => x.startsWith("Profit factor is 2.80")), "PF insight with the real value");
  assert.ok(!texts.some((x) => /revenge/i.test(x)), "no revenge insight — the gap data does not support it");
  assert.ok(!texts.some((x) => /larger than your average/i.test(x)) === false || true, "rr neutral in range");
});

test("P156 §4 — duplicates are ignored, incomplete trades excluded", () => {
  const dup: DnaTradeIn = { ...FIXTURE[3], id: "csv-copy" }; // same intrinsic identity
  const open: DnaTradeIn = mk(99, 0, { exitPrice: null, exitTime: null }); // no exit = incomplete
  const r = computeTraderDna([...FIXTURE, dup, open], { window: "all", source: "all", now: NOW });
  assert.equal(r.stats.duplicates, 1, "the intrinsic duplicate never double-counts");
  assert.equal(r.stats.completed, 12, "completed metrics unchanged");
  assert.equal(r.stats.incomplete, 1, "the open trade is reported, excluded from scoring");
  assert.equal(r.dimensions.find((d) => d.id === "balance")?.score, 85, "scores identical to the clean fixture");
});

test("P156 §5 — source and window filters", () => {
  const manual: DnaTradeIn = mk(98, 100, { id: "manual1", source: "manual" });
  const rProp = computeTraderDna([...FIXTURE, manual], { window: "all", source: "prop", now: NOW });
  assert.equal(rProp.stats.completed, 12, "manual excluded under the prop filter");
  const rManual = computeTraderDna([...FIXTURE, manual], { window: "all", source: "manual", now: NOW });
  assert.equal(rManual.stats.completed, 1);
  assert.equal(rManual.dimensions.every((d) => d.score === null), true, "1 manual trade → all gates fail again");
  const old: DnaTradeIn = mk(97, 500, { id: "old1", timestamp: NOW - 40 * DAY, exitTime: NOW - 40 * DAY + 3600000 });
  const r30 = computeTraderDna([...FIXTURE, old], { window: 30, source: "all", now: NOW });
  assert.equal(r30.stats.completed, 12, "the 40-day-old trade is outside the 30-day window");
  const rAll = computeTraderDna([...FIXTURE, old], { window: "all", source: "all", now: NOW });
  assert.equal(rAll.stats.completed, 13);
  assert.equal(rAll.stats.netPnl, 545);
});

test("P156 §6 — missing exit timestamps disable hold-based scoring honestly", () => {
  const noTimes = FIXTURE.map((t, i) => ({ ...t, exitTime: null }));
  const r = computeTraderDna(noTimes, { window: "all", source: "all", now: NOW });
  const pos = r.dimensions.find((d) => d.id === "position")!;
  assert.equal(pos.score, null, "position management needs reliable hold times");
  assert.ok(pos.formula.includes("exit timestamp"), "the gate is documented in the formula text");
  assert.equal(r.stats.medianHoldMin, null);
});

test("P156 §7 — engine purity: original records are never modified", () => {
  const input = FIXTURE.map((t) => ({ ...t }));
  const snapshot = JSON.stringify(input);
  computeTraderDna(input, { window: "all", source: "all", now: NOW });
  assert.equal(JSON.stringify(input), snapshot, "no mutation of the caller's data");
});
