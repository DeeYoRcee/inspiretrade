/**
 * P113 — the evaluate write-skip: idle accounts stop burning a Firestore
 * write per 10s heartbeat / cron pass. Pure-decision unit tests + source pins.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeMetrics, metricsWriteSkippable } from "../shared/trading-engine.ts";

const M = (over: Partial<{ balance: number; floatingPnl: number; equity: number; usedMargin: number; freeMargin: number; marginLevel: number | null; openCount: number; updatedAt: number }> = {}) => ({
  balance: 10_000, floatingPnl: 0, equity: 10_000, usedMargin: 0, freeMargin: 10_000,
  marginLevel: null, openCount: 0, updatedAt: 1_000_000, ...over,
}) as any;

test("P113 skip: identical metrics + young stamp → write skipped", () => {
  assert.equal(metricsWriteSkippable(M(), M(), 1_030_000), true);
});

test("P113 skip: NaN metrics in the same degenerate state still skip", () => {
  const nan = M({ usedMargin: NaN, freeMargin: NaN });
  assert.equal(metricsWriteSkippable(nan, { ...nan, updatedAt: 1_000_000 }, 1_030_000), true);
});

test("P113 skip: any metric movement (equity/floatingPnl/marginLevel) → write", () => {
  const base = M();
  assert.equal(metricsWriteSkippable(base, M({ equity: 10_000.01 }), 1_061_000), false);
  assert.equal(metricsWriteSkippable(base, M({ floatingPnl: -0.01 }), 1_061_000), false);
  assert.equal(metricsWriteSkippable(base, M({ marginLevel: 250 }), 1_061_000), false);
  assert.equal(metricsWriteSkippable(base, M({ openCount: 1 }), 1_061_000), false);
});

test("P113 skip: no persisted baseline or stale stamp → write", () => {
  const next = M();
  assert.equal(metricsWriteSkippable(null, next, 1_061_000), false);
  assert.equal(metricsWriteSkippable({ ...M(), updatedAt: undefined }, next, 1_061_000), false);
  assert.equal(metricsWriteSkippable(M({ updatedAt: 900_000 }), next, 1_061_000), false); // >60s old
});

test("P113 premise: computeMetrics is deterministic → exact float equality holds", () => {
  const quotes = { XAUUSDT: { bid: 3746.5, ask: 3747.1, live: true, time: 1 } };
  const positions = [{ id: "p1", symbol: "XAUUSDT", side: "buy", lots: 0.7, entry: 3740, sl: null, tp: null }] as any;
  const a = computeMetrics(10_000, positions, quotes, { XAUUSDT: 3746.8 }, 100);
  const b = computeMetrics(10_000, positions, quotes, { XAUUSDT: 3746.8 }, 100);
  assert.deepEqual(a, b);
  assert.equal(metricsWriteSkippable({ ...a, updatedAt: 5 }, b, 30), true);
});

test("P113 pins: evaluate forces the write on closes/breaches; persist consults the skip", () => {
  const src = readFileSync(new URL("../api/_src/trading/store.ts", import.meta.url), "utf8");
  assert.ok(src.includes("const statusBefore = state.account.status;"), "evaluate captures the pre-evaluation status");
  assert.ok(src.includes("const force = closed.length > 0 || state.account.status !== statusBefore || (state.account.failedReason ?? null) !== failedBefore;"), "closes/breaches force the write");
  assert.ok(src.includes("if (!force && metricsWriteSkippable(state.account.metrics, metrics, Date.now())) return metrics;"), "persistAccountTx consults the skip");
  const eng = readFileSync(new URL("../shared/trading-engine.ts", import.meta.url), "utf8");
  assert.ok(eng.includes("export function metricsWriteSkippable("), "pure helper lives in the shared engine");
});
