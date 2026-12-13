/**
 * P80 §1 — the mandatory M1 weekend scenario matrix (owner's exact list)
 * for XAUUSD + XAGUSD, run against the REAL shared session engine
 * (marketHours / closedIntervals / filterClosedCandles — the same gates the
 * live spot-candle merge and the historical fold/shard paths apply).
 *
 * Session facts encoded here (spot gold/silver, NY wall clock, DST-safe):
 *   · Monday–Thursday: continuous except the 17:00–18:00 NY maintenance break
 *   · Friday: open until 17:00 NY, then closed for the weekend
 *   · Saturday: fully closed
 *   · Sunday: closed until 18:00 NY (metals) / 17:00 NY (forex), then open
 * Winter (EST, UTC−5): Fri close 22:00 UTC · Sun metal open 23:00 UTC.
 * Summer (EDT, UTC−4): Fri close 21:00 UTC · Sun metal open 22:00 UTC.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { marketHours, filterClosedCandles, closedIntervals } from "../shared/market-hours.ts";

const bar = (time: number, price = 2000) => ({ time, open: price, high: price, low: price, close: price });

test("matrix 1 — Friday BEFORE close (winter): XAUUSD open 21:59 NY", () => {
  // Fri (regular, non-holiday) 2026-12-04 16:59 NY (EST) = 21:59 UTC — one minute before the close
  const t = Date.parse("2026-12-04T21:59:00Z");
  for (const s of ["XAUUSD", "XAGUSD"]) {
    const h = marketHours(s, t);
    assert.equal(h.open, true, `${s} must be open Friday 16:59 NY`);
    assert.equal(h.reason, "open");
  }
});

test("matrix 2 — Friday close boundary: open at 16:59, closed from 17:00 NY", () => {
  for (const s of ["XAUUSD", "XAGUSD"]) {
    assert.equal(marketHours(s, Date.parse("2026-12-04T21:59:00Z")).open, true);
    const closed = marketHours(s, Date.parse("2026-12-04T22:00:00Z"));
    assert.equal(closed.open, false, `${s} must close at Friday 17:00 NY`);
    assert.equal(closed.reason, "weekend");
    assert.ok(closed.nextOpenMs != null);
  }
});

test("matrix 3 — Saturday throughout: closed at every hour", () => {
  for (const s of ["XAUUSD", "XAGUSD"]) {
    for (const iso of ["2026-12-05T00:30:00Z", "2026-12-05T06:00:00Z", "2026-12-05T12:00:00Z", "2026-12-05T18:00:00Z", "2026-12-05T23:59:00Z"]) {
      const h = marketHours(s, Date.parse(iso));
      assert.equal(h.open, false, `${s} must be closed Saturday ${iso}`);
      assert.equal(h.reason, "weekend");
    }
  }
});

test("matrix 4 — Sunday BEFORE reopening: closed at 17:59 NY (22:59 UTC)", () => {
  // Sun 2026-11-29 17:59 NY (EST) = 22:59 UTC — metals reopen at 18:00 NY
  for (const s of ["XAUUSD", "XAGUSD"]) {
    const h = marketHours(s, Date.parse("2026-12-06T22:59:00Z"));
    assert.equal(h.open, false, `${s} must stay closed Sunday 17:59 NY`);
    assert.equal(h.reason, "weekend");
  }
});

test("matrix 5 — Sunday AFTER reopening: metals open from 18:00 NY (23:00 UTC)", () => {
  for (const s of ["XAUUSD", "XAGUSD"]) {
    const h = marketHours(s, Date.parse("2026-12-06T23:00:00Z"));
    assert.equal(h.open, true, `${s} must reopen Sunday 18:00 NY (EST week)`);
    assert.equal(h.reason, "open");
  }
  // forex opens an hour earlier (17:00 NY) — sanity cross-check
  assert.equal(marketHours("EURUSD", Date.parse("2026-12-06T22:00:00Z")).open, true);
  assert.equal(marketHours("EURUSD", Date.parse("2026-12-06T21:59:00Z")).open, false);
});

test("matrix 6 — Monday normal trading: open, incl. outside the metal daily break", () => {
  for (const s of ["XAUUSD", "XAGUSD"]) {
    assert.equal(marketHours(s, Date.parse("2026-12-07T02:00:00Z")).open, true);
    assert.equal(marketHours(s, Date.parse("2026-12-07T14:30:00Z")).open, true);
    // the Mon–Thu 17:00–18:00 NY maintenance pause is still respected
    const brk = marketHours(s, Date.parse("2026-12-07T22:30:00Z")); // 17:30 NY
    assert.equal(brk.open, false, `${s} must pause 17:00–18:00 NY`);
    assert.equal(brk.reason, "daily-break");
  }
});

test("matrix 7 — historical weekend: filterClosedCandles purges fake Sat/Sun candles, keeps Friday and Sunday-reopen candles", () => {
  // Winter week: Fri 2026-11-27 … Sun 2026-11-29
  const fri1659 = Date.parse("2026-12-04T21:59:00Z") / 1000;
  const sat1200 = Date.parse("2026-12-05T12:00:00Z") / 1000;
  const sat1800 = Date.parse("2026-12-05T18:00:00Z") / 1000;
  const sun1200 = Date.parse("2026-12-06T12:00:00Z") / 1000;
  const sun2305 = Date.parse("2026-12-06T23:05:00Z") / 1000;
  const fake = [bar(fri1659), bar(sat1200, 2001), bar(sat1800, 2002), bar(sun1200, 2003), bar(sun2305)];
  for (const s of ["XAUUSD", "XAGUSD"]) {
    const kept = filterClosedCandles(s, fake);
    const times = kept.map((c) => c.time);
    assert.ok(times.includes(fri1659), `${s}: Friday pre-close candle survives`);
    assert.ok(!times.includes(sat1200), `${s}: Saturday candle purged`);
    assert.ok(!times.includes(sat1800), `${s}: Saturday evening candle purged`);
    assert.ok(!times.includes(sun1200), `${s}: Sunday pre-reopen candle purged`);
    assert.ok(times.includes(sun2305), `${s}: Sunday post-reopen candle survives`);
  }
});

test("matrix 8 — live M1: closedIntervals must cover the whole weekend span and DST variants", () => {
  // every Saturday/Sunday minute of the week falls inside a closed interval
  for (const s of ["XAUUSD", "XAGUSD"]) {
    const ivs = closedIntervals(s, Date.parse("2026-12-04T00:00:00Z") / 1000, Date.parse("2026-12-07T00:00:00Z") / 1000);
    assert.ok(ivs.length >= 2, `${s}: weekend closed intervals exist`);
    const inside = (probe: number) => ivs.some((iv) => probe >= iv.from && probe < iv.to);
    for (const probe of [Date.parse("2026-12-05T00:00:00Z") / 1000, Date.parse("2026-12-05T23:59:00Z") / 1000, Date.parse("2026-12-06T12:00:00Z") / 1000, Date.parse("2026-12-06T22:59:00Z") / 1000]) {
      assert.equal(inside(probe), true, `${s}: ${new Date(probe * 1000).toISOString()} must sit inside a closed interval`);
    }
    // summer variant (EDT): Friday close 21:00 UTC — 16:59 open, 17:01 closed
    const ivsSummer = closedIntervals(s, Date.parse("2026-07-10T00:00:00Z") / 1000, Date.parse("2026-07-13T00:00:00Z") / 1000);
    const friSummerClosed = Date.parse("2026-07-10T21:01:00Z") / 1000;
    assert.equal(ivsSummer.some((iv) => friSummerClosed >= iv.from && friSummerClosed < iv.to), true, `${s}: summer Friday close covered`);
  }
});

test("matrix 8b — a closed-session stamp can never survive the gate (duplicates included)", () => {
  // the session filter is the LAST gate before paint: no closed stamp —
  // duplicated, out-of-order or fresh — may reach the chart
  const s = "XAUUSD";
  const fri = Date.parse("2026-12-04T21:00:00Z") / 1000;
  const sat = Date.parse("2026-12-05T10:00:00Z") / 1000;
  const out = filterClosedCandles(s, [bar(fri, 2000), bar(fri, 2010), bar(sat, 2020)]);
  assert.equal(out.every((c) => c.time === fri), true, "only open-session stamps survive (dedupe happens at the merge key)");
  assert.ok(!out.some((c) => c.time === sat), "the closed Saturday stamp is purged");
});
