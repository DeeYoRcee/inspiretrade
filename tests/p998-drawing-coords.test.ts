/**
 * P99.8 — drawing anchor geometry across timeframe switches.
 * The reported bug: a trendline drawn on M5 stretches when the user reloads
 * the site and switches the timeframe. This test exercises the REAL
 * chart-coords mapping (timeToLogical / logicalToTime — the same functions
 * PriceChart's converter uses) over realistic series:
 *   · gapless crypto-style M5 → H1;
 *   · metals XAUUSD M5 → H1 WITH a weekend gap;
 *   · anchors beyond the loaded range (extrapolation);
 *   · a single-bar series (the blank window during a TF switch).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { timeToLogical, logicalToTime, anchorLogical } from "../client/src/lib/chart-coords.ts";

type Bar = { time: number; open: number; high: number; low: number; close: number };
const mk = (times: number[]): Bar[] => times.map((t) => ({ time: t, open: 1, high: 2, low: 0.5, close: 1.5 }));

const MIN = 60, H = 3600;
const m5Times: number[] = [];
// Mon 2026-11-30 00:00 UTC + 960 M5 bars ending Tue 23:55 (gapless crypto-like)
for (let i = 0; i < 960; i++) m5Times.push(Date.parse("2026-11-30T00:00:00Z") / 1000 + i * 300);
// metals: Fri 2026-11-27 00:00 .. 21:00 UTC then Sun 22:00 reopen (weekend gap)
const metalM5: number[] = [];
for (let t = Date.parse("2026-11-27T00:00:00Z") / 1000; t <= Date.parse("2026-11-27T21:00:00Z") / 1000; t += 300) metalM5.push(t);
for (let t = Date.parse("2026-11-29T22:00:00Z") / 1000; t <= Date.parse("2026-11-30T21:55:00Z") / 1000; t += 300) metalM5.push(t);
const h1FromM5 = (m5: number[]): number[] => {
  const out: number[] = [];
  const seen = new Set<number>();
  for (const t of m5) { const h = Math.floor(t / H) * H; if (!seen.has(h)) { seen.add(h); out.push(h); } }
  return out;
};

test("P99.8 gapless M5→H1: anchor pixel-fraction is timeframe-consistent", () => {
  const m5 = mk(m5Times);
  const h1 = mk(h1FromM5(m5Times));
  const anchor = m5Times[400]; // drawn on M5
  const frac = (bars: Bar[]) => {
    const l = timeToLogical(bars, 300, anchor)!;
    return l / (bars.length - 1); // relative position in the series
  };
  const f1 = frac(m5), f2 = frac(h1);
  assert.ok(Math.abs(f1 - f2) < 0.02, `relative position drift ${f1} vs ${f2} (gapless)`);
});

test("P99.8 metals M5→H1 across the weekend gap: anchor stays at the RIGHT bar", () => {
  const m5 = mk(metalM5);
  const h1 = mk(h1FromM5(metalM5));
  // anchor Fri 20:30 (inside the pre-gap span) — on H1 it must sit at/near
  // the Fri 20:00 bar, NOT snap past the gap into Sunday
  const anchor = Date.parse("2026-11-27T20:30:00Z") / 1000;
  const li = timeToLogical(h1, H, anchor)!;
  const fri20 = h1.findIndex((b) => b.time === Date.parse("2026-11-27T20:00:00Z") / 1000);
  assert.ok(Math.abs(li - fri20) < 0.6, `anchor ${li} should sit at the Fri-20:00 bar (${fri20})`);
  // and the round trip must be exact
  const back = logicalToTime(h1, H, li)!;
  assert.equal(Math.abs(back - anchor) < 1800, true, `round-trip drift ${back - anchor}s`);
});

test("P99.8 anchors beyond the loaded edge extrapolate linearly (never null)", () => {
  const m5 = mk(m5Times);
  const past = m5Times[0] - 3600;
  const l = timeToLogical(m5, 300, past)!;
  assert.ok(l < 0, "left extrapolation");
  const back = logicalToTime(m5, 300, l)!;
  assert.ok(Math.abs(back - past) < 1, `left extrapolation round-trip ${back - past}`);
});

test("P99.8 single-bar series (TF-switch blank window) does not produce a wild logical", () => {
  const one = mk([m5Times[m5Times.length - 1]]);
  const anchor = m5Times[400];
  const l = timeToLogical(one, 300, anchor)!;
  // the map is still the exact inverse — no index explosion
  const back = logicalToTime(one, 300, l)!;
  assert.ok(Math.abs(back - anchor) < 1, `single-bar round-trip drift ${back - anchor}`);
  // and the converter's null-guard (PriceChart x()) returns null for empty series
  assert.equal(timeToLogical([], 300, anchor), null);
});

test("P99.8 FIX: anchors older than the loaded series PIN to the left edge (no stretch)", () => {
  // H1 series whose deep history has NOT backfilled yet (starts Tue 00:00)
  const shallow = mk(h1FromM5(m5Times).filter((t) => t >= Date.parse("2026-11-30T00:00:00Z") / 1000));
  // an anchor drawn two days earlier on the M5 chart
  const oldAnchor = Date.parse("2026-11-28T12:00:00Z") / 1000;
  const l = anchorLogical(shallow, H, oldAnchor)!;
  assert.equal(l, 0, "pins to index 0 instead of extrapolating off-pane");
  // genuinely adjacent anchors stay exact
  const near = shallow[10].time - 0.3 * H;
  const l2 = anchorLogical(shallow, H, near)!;
  assert.ok(l2 > 8 && l2 < 12, `near-edge anchor stays continuous (${l2})`);
  assert.equal(anchorLogical([], H, oldAnchor), null, "empty series → null (blank render)");
});
