/**
 * PHASE 99.4 — verified holiday/early-close schedule (Thanksgiving week 2026).
 * The generic FX/metals session model kept metals open until the regular
 * 18:00 NY close on Thu Nov 26 / Fri Nov 27 2026 (CME half days), so both
 * recorders folded gold-api spot into ~4.5h of FALSE evening candles — the
 * flat fabricated tail users saw spanning into the Nov 28–Dec 1 window.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { marketHours, closedIntervals } from "../shared/market-hours.ts";

const NY = (iso: string) => Date.parse(`${iso}-05:00`); // NY = EST (UTC-5) in late Nov / early Dec

test("P99.4 metals early close: Thu Nov 26 2026 closes at 13:30 NY as 'holiday'", () => {
  assert.equal(marketHours("XAUUSD", NY("2026-11-26T13:29:00")).open, true, "one minute before the early close still trades");
  const after = marketHours("XAUUSD", NY("2026-11-26T13:30:00"));
  assert.equal(after.open, false);
  assert.equal(after.reason, "holiday");
  assert.equal(marketHours("XAGUSD", NY("2026-11-26T14:30:00")).reason, "holiday");
});

test("P99.4 metals early close: Fri Nov 27 2026 (half day) closes at 13:30 NY", () => {
  assert.equal(marketHours("XAUUSD", NY("2026-11-27T13:00:00")).open, true);
  const after = marketHours("XAUUSD", NY("2026-11-27T13:31:00"));
  assert.equal(after.open, false, "the false Friday-evening session is gone");
  assert.equal(after.reason, "holiday");
});

test("P99.4 the named problem window: Sat Nov 28 closed, Mon Nov 30 open, Tue Dec 1 open", () => {
  assert.equal(marketHours("XAUUSD", NY("2026-11-28T12:00:00")).open, false, "Saturday");
  assert.equal(marketHours("XAUUSD", NY("2026-11-30T10:00:00")).open, true, "Monday session");
  assert.equal(marketHours("XAUUSD", NY("2026-12-01T10:00:00")).open, true, "Tuesday session");
});

test("P99.4 spot FX is untouched: EURUSD keeps the regular Friday close", () => {
  assert.equal(marketHours("EURUSD", NY("2026-11-27T14:00:00")).open, true, "no invented FX early close");
  assert.equal(marketHours("EURUSD", NY("2026-11-27T16:59:00")).open, true);
  assert.equal(marketHours("EURUSD", NY("2026-11-27T17:01:00")).open, false);
});

test("P99.4 nextOpen after the Friday early close = Sunday 18:00 NY reopen", () => {
  const t = marketHours("XAUUSD", NY("2026-11-27T13:35:00"));
  assert.equal(t.open, false);
  assert.equal(t.nextOpenMs, Date.parse("2026-11-29T18:00:00-05:00"));
});

test("P99.4 purge engine sees the early-close interval (removes the false candles)", () => {
  const day = Math.floor(NY("2026-11-27T12:00:00") / 1000);
  const from = day - 3600, to = day + 86400;
  const ivs = closedIntervals("XAUUSD", from, to);
  const earlyCloseSec = Math.floor(NY("2026-11-27T13:30:00") / 1000);
  const covered = ivs.some((iv) => earlyCloseSec >= iv.from && earlyCloseSec < iv.to);
  assert.equal(covered, true, "a 13:30 NY candle timestamp falls inside a closed interval → purge deletes it");
  // a genuine 13:29 candle is NOT inside any closed interval
  const realSec = Math.floor(NY("2026-11-27T13:29:00") / 1000);
  assert.equal(ivs.some((iv) => realSec >= iv.from && realSec < iv.to), false, "genuine candles are never touched");
});

test("P99.4 regression: a regular Friday (Dec 4) keeps the normal 17:00 close", () => {
  assert.equal(marketHours("XAUUSD", NY("2026-12-04T16:00:00")).open, true);
  const closed = marketHours("XAUUSD", NY("2026-12-04T17:01:00"));
  assert.equal(closed.open, false);
  assert.equal(closed.reason, "weekend");
});
