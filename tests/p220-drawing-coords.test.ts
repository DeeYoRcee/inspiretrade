/**
 * P220 — DRAWING TIMEFRAME SCALING & COORDINATE CONSISTENCY (owner).
 *
 * ROOT CAUSE (verified in a real browser via the dev chart harness):
 * lightweight-charts' TimeScale.logicalToCoordinate → _internal_indexToCoordinate
 * REJECTS non-integer indexes (`!isInteger(index)` → null). Drawings are
 * stored in MARKET coordinates (P90.5: time in seconds + price) — the CORRECT
 * model — but an anchor drawn on one timeframe almost never lands ON the bar
 * grid of another (a 15m anchor at 00:45 sits 0.75 bars past 00:00 on the 1h
 * grid). The old converter chain returned null for those anchors and the
 * renderer silently dropped them (`if (x == null) continue`): drawings
 * vanished or broke on every timeframe switch.
 *
 * FIX: fractionalLogicalToX() — LC's index→pixel mapping is linear in the
 * index, so a fractional logical converts EXACTLY by interpolating between
 * two integer reference indexes. One call site (PriceChart conv.x), pure and
 * unit-tested here.
 *
 * Tool semantics are untouched: every renderer keeps its own behavior
 * (segment/ray/extended/hline/vline/rect/fib) — only the shared coordinate
 * conversion was broken, not the tools.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { timeToLogical, logicalToTime, anchorLogical, fractionalLogicalToX } from "../client/src/lib/chart-coords.ts";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const bar = (t: number, c: number) => ({ time: t, open: c, high: c + 1, low: c - 1, close: c } as any);

// ---- §4: the owner's exact scenario — M15 → H1 → M15 anchors are invariant --
test("P220 §4 — 15m trend anchors survive 15m → 1h → 15m exactly", () => {
  const T0 = 1734800400;
  const m15 = Array.from({ length: 24 }, (_, i) => bar(T0 + i * 900, 100 + i));
  const h1 = Array.from({ length: 6 }, (_, i) => bar(T0 + i * 3600, 100 + i * 4));
  const a = { time: T0, price: 100 };
  const b = { time: T0 + 3 * 900, price: 103 }; // 4 candles apart on M15

  // on H1 the second anchor sits 0.75 BARS past the first — NOT 4 bars
  const span = anchorLogical(h1, 3600, b.time)! - anchorLogical(h1, 3600, a.time)!;
  assert.ok(Math.abs(span - 0.75) < 1e-9, `H1 span must be 0.75 bars, got ${span}`);

  // back on M15: both anchors round-trip EXACTLY
  for (const p of [a, b]) {
    const back = logicalToTime(m15, 900, timeToLogical(m15, 900, p.time)!);
    assert.equal(back, p.time, "anchor time must survive the round trip");
  }
});

// ---- §4: the owner's chain — M15 → H4 → M5 → D1 -------------------------------
test("P220 §4 — anchor times exact across M5 / H4 / D1 grids", () => {
  const T0 = 1734800400;
  const anchor = T0 + 2700; // a time BETWEEN bars of every coarser grid
  for (const [tf, n] of [[300, 72], [14400, 2], [86400, 2]] as const) {
    const data = Array.from({ length: n }, (_, i) => bar(T0 + i * tf, 100 + i));
    const back = logicalToTime(data, tf, timeToLogical(data, tf, anchor)!);
    assert.equal(back, anchor, `${tf}s grid must round-trip the anchor`);
  }
});

// ---- §2: the fix — fractional logical → pixel ---------------------------------
test("P220 §2 — fractional logical converts exactly (LC rejects non-integers)", () => {
  const xs = [100, 140, 180, 220]; // 4px per bar (LC index→px is linear)
  const f = (i: number) => xs[i] ?? null;
  assert.equal(fractionalLogicalToX(0.75, f, 3), 130, "0.75 bars at 4px/bar → x0+30");
  assert.equal(fractionalLogicalToX(1.5, f, 3), 160, "midpoint between bars");
  assert.equal(fractionalLogicalToX(2, f, 3), 180, "integer logical → exact bar x");
  assert.equal(fractionalLogicalToX(3, f, 3), 220, "last index");
  // extrapolation along the edge segment (anchor older than the series)
  assert.equal(fractionalLogicalToX(-1, f, 3), 60, "one bar left of the series");
  assert.equal(fractionalLogicalToX(4.25, f, 3), 270, "extrapolate right (last-segment slope 40/bar)");
  // degenerate series (a single bar) degrades to that bar's coordinate
  assert.equal(fractionalLogicalToX(0.5, (i) => (i === 0 ? 100 : null), 0), 100);
  assert.equal(fractionalLogicalToX(NaN, f, 3), null);
  assert.equal(fractionalLogicalToX(1, () => null, 3), null, "LC nulls propagate");
});

// ---- §1: the fix is wired into the ONE central converter call site ------------
test("P220 §1 — PriceChart conv.x uses the fractional-safe conversion", () => {
  const chart = read("../client/src/components/terminal/PriceChart.tsx");
  assert.ok(chart.includes("fractionalLogicalToX(logical, (i) => ts.logicalToCoordinate(i as any)"), "conv.x interpolates instead of calling LC with a fractional logical");
  assert.ok(chart.includes("anchorLogical(barsRef.current, tfSecRef.current, time)"), "left-edge pinning (P99.8) preserved");
  const coords = read("../client/src/lib/chart-coords.ts");
  assert.ok(coords.includes("non-integer"), "the root cause is documented");
});

// ---- §3/§5: tool semantics + storage model untouched ---------------------------
test("P220 §3 — market-coordinate model and tool semantics untouched", () => {
  const drawings = read("../client/src/lib/drawings.ts");
  assert.ok(drawings.includes("Anchors are stored in MARKET coordinates"), "time-in-seconds + price anchors (P90.5)");
  assert.ok(drawings.includes("export interface DrawingPoint { time: number; price: number }"), "anchor schema unchanged");
  const canvas = read("../client/src/components/terminal/chart/DrawingCanvas.tsx");
  assert.ok(canvas.includes('"trend", "ray", "extended"'), "line-family tools keep their definitions");
  // the render loop still skips only truly-unconvertible anchors — the fix
  // removed the systematic null for every cross-TF anchor
  assert.ok(canvas.includes("if (x == null) continue;"), "degenerate guard unchanged");
  const harness = read("../client/src/dev/ChartHarness.tsx");
  assert.ok(harness.includes("mockTfSec"), "dev harness mocks follow the ACTIVE tf grid (reproduction enabler)");
});
