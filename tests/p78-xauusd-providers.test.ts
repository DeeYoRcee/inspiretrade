/**
 * Phase 78 — XAUUSD provider stack tests (pure cores).
 * biquote.io = live tick source (client normalizer), AlgoSpecial =
 * historical OHLC source (this module), gold-api = fallback (unchanged).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ALGO_TF_MAP, parseAlgoSpecialTimestamp, usDstOffsetSec, detectOffsetByOverlap,
  parseAlgoSpecialBars, algoRequestWindows, isWeekendDay,
} from "../shared/algospecial-core.ts";

test("algospecial: every terminal timeframe maps to the API's tf values", () => {
  assert.deepEqual(Object.keys(ALGO_TF_MAP), ["1m", "5m", "15m", "30m", "1h", "4h", "1d", "1W", "1M"]);
  assert.equal(ALGO_TF_MAP["1m"], "M1");
  assert.equal(ALGO_TF_MAP["1M"], "MN1");
  assert.equal(ALGO_TF_MAP["4h"], "H4");
});

test("algospecial: broker timestamp parser (YYYY.MM.DD HH:MM:SS)", () => {
  assert.equal(parseAlgoSpecialTimestamp("2026.03.10 14:35:00"), Date.UTC(2026, 2, 10, 14, 35, 0) / 1000);
  assert.equal(parseAlgoSpecialTimestamp("2026.11.02 00:00:00"), Date.UTC(2026, 10, 2) / 1000);
  assert.equal(parseAlgoSpecialTimestamp("2026-03-10 14:35:00"), null);  // wrong separator
  assert.equal(parseAlgoSpecialTimestamp(""), null);
  assert.equal(parseAlgoSpecialTimestamp("garbage"), null);
});

test("algospecial: US-DST broker offset (+3 summer, +2 winter)", () => {
  // 2026 US DST: Mar 8 → Nov 1
  assert.equal(usDstOffsetSec(Date.UTC(2026, 5, 15) / 1000), 3 * 3600);  // June
  assert.equal(usDstOffsetSec(Date.UTC(2026, 0, 15) / 1000), 2 * 3600);  // January
  assert.equal(usDstOffsetSec(Date.UTC(2026, 11, 15) / 1000), 2 * 3600); // December
  assert.equal(usDstOffsetSec(Date.UTC(2026, 2, 20) / 1000), 3 * 3600);  // late March
});

test("algospecial: overlap counting finds the real offset and rejects noise", () => {
  const base = Date.UTC(2026, 10, 27, 9, 0, 0) / 1000; // a Friday 09:00 UTC
  // broker clock = UTC+3: pseudo stamp = real + 3h
  const algoPseudo: number[] = [];
  const real: number[] = [];
  for (let i = 0; i < 10; i++) {
    const t = base + i * 60;
    real.push(t);
    algoPseudo.push(t + 3 * 3600);
  }
  assert.equal(detectOffsetByOverlap(algoPseudo, real), 3 * 3600);
  assert.equal(detectOffsetByOverlap(algoPseudo.slice(0, 2), real), null); // too few aligned bars
  assert.equal(detectOffsetByOverlap([], real), null);
});

test("algospecial: bar parser validates OHLC and converts to the UTC grid", () => {
  const payload = {
    data: [
      { Timestamp: "2026.11.27 12:00:00", Open: 3650.5, High: 3652, Low: 3649, Close: 3651.25, TickVolume: 4123 },
      { Timestamp: "2026.11.27 12:01:00", Open: 3651.25, High: 3651.5, Low: 3648.9, Close: 3649.1, TickVolume: 2210 },
      { Timestamp: "2026.11.27 12:02:00", Open: 3649.1, High: 3650, Low: 3640, Close: 3655 }, // H < C → violation
      { Timestamp: "bad stamp", Open: 1, High: 2, Low: 0.5, Close: 1.5 },
      { Timestamp: "2026.11.27 12:03:00", Open: -5, High: 1, Low: -9, Close: 1 }, // non-positive
    ],
  };
  const bars = parseAlgoSpecialBars(payload, 3 * 3600);
  assert.equal(bars.length, 2); // the other three rows are rejected
  assert.equal(bars[0].time, Date.UTC(2026, 10, 27, 12, 0, 0) / 1000 - 3 * 3600);
  assert.equal(bars[0].close, 3651.25);
  assert.equal(bars[0].volume, 4123);
  assert.ok(bars[0].time < bars[1].time); // sorted
});

test("algospecial: parser accepts a bare array payload too", () => {
  const bars = parseAlgoSpecialBars([{ Timestamp: "2026.11.27 00:00:00", Open: 100, High: 110, Low: 99, Close: 105 }], 0);
  assert.equal(bars.length, 1);
  assert.equal(bars[0].high, 110);
});

test("algospecial: request windows are contiguous, ≤366 days and weekend-free inputs pass through", () => {
  const w = algoRequestWindows(["2026-03-01", "2026-03-02", "2026-03-03"]);
  assert.deepEqual(w, [{ from: "2026-03-01", to: "2026-03-03" }]);
  // a >366-day gap splits into two windows
  const w2 = algoRequestWindows(["2017-01-19", "2026-11-27"]);
  assert.equal(w2.length, 2);
  // malformed rows are dropped
  assert.deepEqual(algoRequestWindows(["nope", "2026-03-01"]), [{ from: "2026-03-01", to: "2026-03-01" }]);
});

test("algospecial: weekend days never spend a gap-fill request", () => {
  assert.equal(isWeekendDay("2026-11-28"), true);  // Saturday
  assert.equal(isWeekendDay("2026-11-29"), true);  // Sunday
  assert.equal(isWeekendDay("2026-11-27"), false); // Friday
});
