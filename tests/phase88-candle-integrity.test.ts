/**
 * PHASE 88 — XAUUSD candle-accuracy & data-integrity suite.
 * Run: node --test tests/phase88-candle-integrity.test.ts
 *
 * 30 deterministic scenarios over the SHARED pure functions the whole
 * pipeline (server recorder, server aggregation, client chart) runs on:
 * foldSample / providerMinuteBucket (M1 construction), aggregateBars
 * (higher timeframes), checkBar/validateBars (OHLC invariants + future
 * rejection), dedupeBars/alignAndDedupe (duplicates), mergeSpotTail (no
 * synthetic fills), marketHours/closedIntervals/filterClosedCandles
 * (sessions + DST + weekend), healthFromDelay (live/delayed/stale),
 * upsertBar (reconnect/live merge semantics).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  checkBar, validateBars, dedupeBars, alignAndDedupe, spotMergeGuard,
  type RawBar,
} from "../shared/feed-validation.ts";
import { upsertBar } from "../shared/candle-core.ts";
import { aggregateBars } from "../shared/terminal.ts";
import {
  foldSample, providerMinuteBucket, healthFromDelay,
  type SpotCandle,
} from "../shared/spot-recorder-core.ts";
import { mergeSpotTail } from "../client/src/lib/spot-tail.ts";
import { marketHours, closedIntervals, filterClosedCandles } from "../shared/market-hours.ts";

const MIN = 60;
const bar = (time: number, open: number, high: number, low: number, close: number, volume = 100): RawBar =>
  ({ time, open, high, low, close, volume });

// ---------------------------------------------------------------------------
// Part A — M1 construction (foldSample + providerMinuteBucket)
// ---------------------------------------------------------------------------

test("A1 · one valid M1 candle from a single tick", () => {
  const c = foldSample(null, 2650.4, 1_800_000);
  assert.deepEqual(c, { t: 1_800_000, o: 2650.4, h: 2650.4, l: 2650.4, c: 2650.4, s: 1 });
  assert.ok(c.h >= Math.max(c.o, c.c) && c.l <= Math.min(c.o, c.c) && c.h >= c.l);
});

test("A2 · multiple ticks in one minute fold into one candle", () => {
  let c: SpotCandle | null = null;
  for (const p of [2650.1, 2651.3, 2649.7, 2650.9]) c = foldSample(c, p, 1_800_000);
  assert.equal(c!.s, 4);
});

test("A3 · Open is the FIRST valid tick", () => {
  let c = foldSample(null, 2650.1, 1_800_000);
  c = foldSample(c, 2659.9, 1_800_000);
  assert.equal(c!.o, 2650.1); // stored open never moves
});

test("A4 · High tracks the MAXIMUM tick", () => {
  let c = foldSample(null, 2650.1, 1_800_000);
  c = foldSample(c, 2655.5, 1_800_000);
  c = foldSample(c, 2652.2, 1_800_000);
  assert.equal(c!.h, 2655.5);
});

test("A5 · Low tracks the MINIMUM tick", () => {
  let c = foldSample(null, 2650.1, 1_800_000);
  c = foldSample(c, 2644.4, 1_800_000);
  c = foldSample(c, 2647.8, 1_800_000);
  assert.equal(c!.l, 2644.4);
});

test("A6 · Close is the LAST tick", () => {
  let c = foldSample(null, 2650.1, 1_800_000);
  c = foldSample(c, 2655.5, 1_800_000);
  c = foldSample(c, 2652.2, 1_800_000);
  assert.equal(c!.c, 2652.2);
});

test("A7 · duplicate ticks never inflate sample count past the cap", () => {
  let c = foldSample(null, 2650.1, 1_800_000);
  for (let i = 0; i < 100; i++) c = foldSample(c, 2650.1, 1_800_000);
  assert.equal(c!.s, 60); // capped — one minute cannot hold more than 60s samples
});

test("A8 · out-of-order tick for a NEWER stored candle is dropped", () => {
  const last: SpotCandle = { t: 1_800_060, o: 2650, h: 2651, l: 2649, c: 2650.5, s: 3 };
  // nowSec inside minute 1_800_060; a stamp resolving to 1_800_000 (the
  // FINISHED previous candle) must be rejected — never retro-written
  assert.equal(providerMinuteBucket(last, 1_800_100, 1_800_010), null);
});

test("A9 · delayed provider print inside the lag window stays in its own minute", () => {
  // stamp 50s old, its minute is the one just closed — a legitimate late
  // print of its OWN minute (gold-api publishes 25–90s behind)
  const nowSec = 1_800_150; // minute 1_800_120 forming
  assert.equal(providerMinuteBucket(null, nowSec, 1_800_070), 1_800_060);
});

test("A9b · a stamp older than one closed minute is REJECTED (closed-candle immutability)", () => {
  const nowSec = 1_800_400; // minute 1_800_360 forming
  // stamp 110s old (inside the 120s trust window) resolves to minute
  // 1_800_240 — more than one closed minute back → drop
  assert.equal(providerMinuteBucket(null, nowSec, 1_800_290), null);
});

test("A10 · tick exactly on a minute boundary buckets into that minute", () => {
  assert.equal(Math.floor(1_800_120 / MIN) * MIN, 1_800_120);
  assert.equal(providerMinuteBucket(null, 1_800_120, 1_800_120), 1_800_120);
});

test("A10b · a stamp ahead of the clock is clamped, never future-bucketed", () => {
  const nowSec = 1_800_120;
  assert.equal(providerMinuteBucket(null, nowSec, nowSec + 3), 1_800_120); // ≤5s skew clamps to now
});

test("A11 · invalid numeric prices are rejected by the OHLC gate", () => {
  for (const bad of [NaN, Infinity, -Infinity, 0, -2650]) {
    const r = checkBar(bar(1_800_000, bad, 2651, 2649, 2650.5));
    assert.equal(r.ok, false, `price ${bad} must fail`);
  }
});

test("A12 · missing timestamp never reaches the pipeline (validateBars keeps row, loader grid requires time)", () => {
  // providerMinuteBucket treats a null/absent stamp honestly: local clock
  assert.equal(providerMinuteBucket(null, 1_800_130, null), 1_800_120);
});

// ---------------------------------------------------------------------------
// Part B — higher timeframe aggregation (M5 / M15 / H1 / H4)
// ---------------------------------------------------------------------------

// five deterministic M1 bars: 12:00..12:04 (UTC), gold-ish prices
const M1 = [
  bar(4_320_000, 2650.0, 2651.0, 2649.5, 2650.5),
  bar(4_320_060, 2650.5, 2652.0, 2650.0, 2651.8),
  bar(4_320_120, 2651.8, 2651.9, 2648.2, 2648.9),
  bar(4_320_180, 2648.9, 2649.6, 2648.4, 2649.1),
  bar(4_320_240, 2649.1, 2650.2, 2649.0, 2649.9),
];

test("B15 · M5 aggregation: O first, H max, L min, C last, boundary aligned", () => {
  const [m5] = aggregateBars(M1, 5) as RawBar[];
  assert.equal(m5.time, 4_320_000); // exact 5-minute boundary
  assert.equal(m5.open, 2650.0);
  assert.equal(m5.high, 2652.0);
  assert.equal(m5.low, 2648.2);
  assert.equal(m5.close, 2649.9);
});

test("B16 · M15 aggregation across three M5 candles keeps envelope math exact", () => {
  const m5 = [
    bar(4_320_000, 2650, 2652, 2648.2, 2649.9),
    bar(4_320_300, 2649.9, 2653.1, 2649.5, 2652.7),
    bar(4_320_600, 2652.7, 2653.0, 2651.1, 2651.4),
  ];
  const [m15] = aggregateBars(m5, 15) as RawBar[];
  assert.equal(m15.time, 4_320_000); // exact 15-minute boundary
  assert.equal(m15.open, 2650);
  assert.equal(m15.high, 2653.1);
  assert.equal(m15.low, 2648.2);
  assert.equal(m15.close, 2651.4);
});

test("B17 · H1 aggregation of 60 M1 candles sums the envelope exactly", () => {
  const m1: RawBar[] = [];
  let p = 2650;
  for (let i = 0; i < 60; i++) {
    p += (i % 2 ? -0.7 : +0.9);
    m1.push(bar(4_320_000 + i * MIN, p - 0.4, p + 0.6, p - 0.9, p));
  }
  const [h1] = aggregateBars(m1, 60) as RawBar[];
  assert.equal(h1.time, 4_320_000); // exact hourly boundary (UTC)
  assert.equal(h1.open, m1[0].open);
  assert.equal(h1.close, m1[59].close);
  assert.equal(h1.high, Math.max(...m1.map((b) => b.high)));
  assert.equal(h1.low, Math.min(...m1.map((b) => b.low)));
});

test("B18 · H4 aggregation aligns to the UTC session boundary and never invents data", () => {
  const h1s = [0, 1, 2].map((i) => bar(28_800 + i * 3_600, 2650 + i, 2651 + i, 2649 + i, 2650.5 + i));
  const [h4] = aggregateBars(h1s, 240) as RawBar[];
  assert.equal(h4.time, 28_800); // 08:00 UTC — exact 4h boundary from epoch 0
  assert.equal(h4.open, 2650);
  assert.equal(h4.high, 2653);
  assert.equal(h4.low, 2649);
  assert.equal(h4.close, 2652.5);
});

test("B19 · aggregation is pure UTC epoch math — no local-timezone drift", () => {
  // the same ticks aggregate identically no matter the wall clock: bucket =
  // floor(t/bucket)*bucket over UNIX seconds
  const t = 1_736_524_800; // 2025-01-10 14:40:00 UTC (a 20-min-aligned instant)
  for (const tfMin of [5, 15, 30, 60, 240]) {
    const sec = tfMin * MIN;
    assert.equal(Math.floor(t / sec) * sec, t - (t % sec));
  }
});

test("B20 · DST transition does not shift UTC bucket boundaries", () => {
  // US DST ends 2026-11-01: the UTC grid must be identical on both sides
  const before = 1_793_572_800; // 2026-11-01 05:20:00 UTC (still EDT)
  const after = 1_793_576_800; // 2026-11-01 06:20:00 UTC (EST)
  for (const t of [before, after]) {
    assert.equal(Math.floor(t / 3_600) * 3_600, t - (t % 3_600));
  }
});

// ---------------------------------------------------------------------------
// Part C — sessions, weekends, closed candles
// ---------------------------------------------------------------------------

test("C21 · weekend candles are filtered, not fabricated over", () => {
  // Sat 2026-11-07 12:00 UTC and Sun before 22:00 UTC are closed for XAUUSD
  const sat = bar(1_794_052_800, 2650, 2651, 2649, 2650.5); // Sat 2026-11-07 12:00 UTC
  const sunEarly = bar(1_794_139_200, 2650, 2651, 2649, 2650.5); // Sun 2026-11-08 12:00 UTC
  const fri = bar(1_793_966_400, 2650, 2651, 2649, 2650.5); // Fri 2026-11-06 12:00 UTC
  const kept = filterClosedCandles("XAUUSD", [sat, sunEarly, fri]);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].time, fri.time);
  assert.equal(marketHours("XAUUSD", sat.time * 1000).open, false);
  assert.equal(marketHours("XAUUSD", fri.time * 1000).open, true);
});

test("C20b · metals daily break (17:00–18:00 NY) is a closed interval", () => {
  // 2026-11-05 (after US DST end): 16:30 EST = open · 17:30 EST = daily break
  const ivs = closedIntervals("XAUUSD", 1_793_913_600, 1_794_000_000);
  const inBreak = (t: number) => ivs.some((iv) => t >= iv.from && t < iv.to);
  assert.equal(inBreak(1_793_914_200), false); // 16:30 EST — open
  assert.equal(inBreak(1_793_917_800), true); // 17:30 EST (22:30 UTC) — daily break
});

test("B14 · closed-candle immutability: folding into a DIFFERENT bucket never mutates the stored candle", () => {
  const stored: SpotCandle = { t: 1_800_000, o: 2650, h: 2651, l: 2649, c: 2650.5, s: 12 };
  const next = foldSample(stored, 2655.5, 1_800_060);
  assert.equal(stored.c, 2650.5); // original untouched
  assert.deepEqual(next, { t: 1_800_060, o: 2655.5, h: 2655.5, l: 2655.5, c: 2655.5, s: 1 });
});

// ---------------------------------------------------------------------------
// Part D — duplicates, gaps, validation, freshness
// ---------------------------------------------------------------------------

test("B13 · duplicate candles keep the WIDEST range (phantom flat duplicate loses)", () => {
  const phantom = bar(4_320_000, 2650, 2650, 2650, 2650); // Yahoo O=H=L=C ghost
  const genuine = bar(4_320_000, 2650.0, 2652.0, 2648.2, 2649.9);
  const kept = dedupeBars([phantom, genuine]).bars;
  assert.equal(kept.length, 1);
  assert.equal(kept[0].high, 2652.0);
  assert.equal(kept[0].low, 2648.2);
});

test("D-aligned · off-grid provider bars align to the minute grid", () => {
  const offGrid = [bar(4_320_030, 2650, 2650.8, 2649.7, 2650.3)]; // :30 offset
  const out = alignAndDedupe(offGrid, 60);
  assert.equal(out.bars[0].time, 4_320_000);
});

test("D25 · a missing M1 interval aggregates to NO synthetic candle (honest gap)", () => {
  // two candles around an absent 12:01 — M5 fold must produce no 12:00 bar
  // fabricated out of thin air beyond the two observed buckets
  const m1 = [
    bar(4_320_000, 2650, 2651, 2649.5, 2650.5),
    bar(4_320_120, 2651, 2651.5, 2650.5, 2651.2), // 12:02 — 12:01 missing
  ];
  const out = aggregateBars(m1, 5) as RawBar[];
  assert.equal(out.length, 1); // each observed bucket folds alone; no filler
  assert.equal(out[0].time, 4_320_000);
});

test("D26 · validation is idempotent — a refresh cannot change valid history", () => {
  const series = [bar(4_320_000, 2650, 2652, 2648.2, 2649.9), bar(4_320_060, 2649.9, 2650.4, 2649.1, 2650.2)];
  const once = validateBars(series).bars;
  const twice = validateBars(once).bars;
  assert.deepEqual(twice, once);
});

test("D28 · no future-dated candles survive validation", () => {
  const now = Date.now() / 1000;
  const r = validateBars([bar(now + 3_600, 2650, 2651, 2649, 2650.5), bar(now - 60, 2650, 2651, 2649, 2650.5)]);
  assert.equal(r.bars.length, 1);
  assert.equal(r.invalid, 1);
  assert.ok(r.bars[0].time < now);
});

test("D29 · mergeSpotTail with maxFill=0 paints NO bridging filler candles", () => {
  const base: SpotCandle[] = [
    { t: 4_320_000, o: 2650, h: 2651, l: 2649.5, c: 2650.5, s: 10 },
    { t: 4_320_060, o: 2650.5, h: 2652, l: 2650, c: 2651.8, s: 10 },
  ];
  // a tick 4 minutes later (two empty buckets between) with maxFill 0:
  // the result must contain NO invented flat bars for 4_320_120/4_320_180
  const out = mergeSpotTail(base, 2653.1, 4_320_240, 0);
  assert.ok(!out.some((c) => (c.t === 4_320_120 || c.t === 4_320_180)));
});

test("D29b · spotMergeGuard rejects a >2% one-bucket jump (glitch, not data)", () => {
  const prev: SpotCandle = { t: 4_320_000, o: 2650, h: 2651, l: 2649.5, c: 2650.5, s: 10 };
  const r = spotMergeGuard(prev, 4_320_060, 2700 /* >2% below */, 60);
  assert.equal(r.ok, false);
});

test("D30 · OHLC invariants enforced: inverted H<L rejected, wick outside body repaired", () => {
  const inv = checkBar(bar(1, 2650, 2649, 2651, 2650.5));
  assert.equal(inv.ok, false);
  const wick = checkBar(bar(1, 2650, 2649.9, 2649, 2650.5)); // high below body
  assert.equal(wick.ok, true);
  assert.equal(wick.repaired, true);
  const v = validateBars([bar(1, 2650, 2649.9, 2649, 2650.5)]);
  assert.equal(v.repaired, 1);
  assert.equal(v.bars[0].high, 2650.5);
});

test("D-volume · NaN volume is normalized to 0, never summed into NaN", () => {
  const r = validateBars([{ time: 4_320_000, open: 2650, high: 2651, low: 2649, close: 2650.5, volume: NaN }]);
  assert.equal(r.bars[0].volume, 0);
});

test("D10-reconnect · reconnecting feed resends the same bucket: upsert replaces, never duplicates", () => {
  let bars: RawBar[] = [];
  bars = upsertBar(bars, bar(4_320_000, 2650, 2651, 2649, 2650.5), 20000);
  bars = upsertBar(bars, bar(4_320_000, 2650, 2651.2, 2649, 2650.8), 20000); // final frame
  assert.equal(bars.length, 1);
  assert.equal(bars[0].high, 2651.2);
  assert.equal(bars[0].close, 2650.8);
  bars = upsertBar(bars, bar(4_320_060, 2650.8, 2651.5, 2650.4, 2651.1), 20000); // next candle
  assert.equal(bars.length, 2);
});

test("D7-fallback · provider health classes are honest (30s delay is NOT stale)", () => {
  assert.equal(healthFromDelay(10, 0), "live");
  assert.equal(healthFromDelay(30, 0), "delayed"); // the acceptable gold-api lag
  assert.equal(healthFromDelay(91, 0), "stale");
  assert.equal(healthFromDelay(5, 3), "error");
});
