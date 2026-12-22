/**
 * P206 PRIORITY 1 — SL/TP reliability: deterministic trigger matrix for the
 * REAL shared engine (the exact code the server evaluator runs on every
 * tick). Every BUY/SELL × TP/SL combination, boundary semantics, precision,
 * stale/missing-quote skipping and trailing-stop tightening.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  checkExitTrigger, evaluateAccount, exitPriceFor, roundToTick, validatePositionModify,
  type PositionLike, type Quote,
} from "../shared/trading-engine.ts";

const q = (bid: number, ask: number, opts: { live?: boolean; age?: number; stale?: boolean } = {}): Quote =>
  ({ mid: (bid + ask) / 2, bid, ask, time: Date.now() - (opts.age ?? 0), source: "test", live: opts.live ?? true, ...(opts.stale ? { stale: true } : {}) } as Quote);

const pos = (o: Partial<PositionLike> & { id: string; side: "buy" | "sell"; entry: number }): PositionLike =>
  ({ lots: 0.1, sl: null, tp: null, tsPct: 0, symbol: "BTCUSD", openedAt: Date.now() - 1000, ...o } as PositionLike);

// ---------------------------------------------------------------------------
// 1) the full 4-combination trigger matrix (exact comparison operators)
// ---------------------------------------------------------------------------

test("P206 SL/TP matrix — BUY + Take Profit triggers on bid >= tp", () => {
  const p = pos({ id: "b", side: "buy", entry: 60000, tp: 61000 });
  assert.equal(checkExitTrigger(p, q(60999.99, 61000.49)), null); // bid below tp
  assert.equal(checkExitTrigger(p, q(61000, 61000.5)), "tp");      // bid == tp (>=)
  assert.equal(checkExitTrigger(p, q(61001, 61001.5)), "tp");      // bid past tp
});

test("P206 SL/TP matrix — BUY + Stop Loss triggers on bid <= sl", () => {
  const p = pos({ id: "b", side: "buy", entry: 60000, sl: 59000 });
  assert.equal(checkExitTrigger(p, q(59000.01, 59000.51)), null);  // bid above sl
  assert.equal(checkExitTrigger(p, q(59000, 59000.5)), "sl");      // bid == sl (<=)
  assert.equal(checkExitTrigger(p, q(58999, 58999.5)), "sl");
});

test("P206 SL/TP matrix — SELL + Take Profit triggers on ask <= tp", () => {
  const p = pos({ id: "s", side: "sell", entry: 60000, tp: 59000 });
  assert.equal(checkExitTrigger(p, q(58999.51, 59000.01)), null);  // ask above tp
  assert.equal(checkExitTrigger(p, q(58999.5, 59000)), "tp");      // ask == tp (<=)
  assert.equal(checkExitTrigger(p, q(58998, 58998.5)), "tp");
});

test("P206 SL/TP matrix — SELL + Stop Loss triggers on ask >= sl", () => {
  const p = pos({ id: "s", side: "sell", entry: 60000, sl: 61000 });
  assert.equal(checkExitTrigger(p, q(60999.49, 60999.99)), null);  // ask below sl
  assert.equal(checkExitTrigger(p, q(60999.5, 61000)), "sl");      // ask == sl (>=)
  assert.equal(checkExitTrigger(p, q(61001, 61001.5)), "sl");
});

test("P206 SL/TP — both levels set: the actually breached one wins", () => {
  const buy = pos({ id: "b2", side: "buy", entry: 60000, sl: 59000, tp: 61000 });
  assert.equal(checkExitTrigger(buy, q(58999.5, 59000)), "sl");
  assert.equal(checkExitTrigger(buy, q(61000.2, 61000.7)), "tp");
});

test("P206 SL/TP — the exit price is the position's CLOSE side (buy→bid, sell→ask)", () => {
  const quote = q(61000, 61000.5);
  assert.equal(exitPriceFor("buy", quote), 61000);
  assert.equal(exitPriceFor("sell", quote), 61000.5);
});

// ---------------------------------------------------------------------------
// 2) evaluateAccount — missing / stale data never fabricates an exit
// ---------------------------------------------------------------------------

test("P206 evaluateAccount — a position with NO quote is skipped, never closed", () => {
  const r = evaluateAccount({ balance: 10000, positions: [pos({ id: "p1", side: "buy", entry: 60000, tp: 61000 })], orders: [], quotes: {} });
  assert.equal(r.exits.length, 0);
  assert.equal(r.stopOut, false);
});

test("P206 evaluateAccount — trigger exit carries the CURRENT exit price and reason", () => {
  const r = evaluateAccount({ balance: 10000, positions: [pos({ id: "p1", side: "sell", entry: 60000, tp: 59000 })], orders: [], quotes: { BTCUSD: q(58998.5, 58999) } });
  assert.equal(r.exits.length, 1);
  assert.equal(r.exits[0].reason, "tp");
  assert.equal(r.exits[0].exit, 58999);
});

test("P206 trailing stop — the candidate only ever TIGHTENS the stop", () => {
  const r1 = evaluateAccount({ balance: 10000, positions: [pos({ id: "t1", side: "buy", entry: 60000, sl: 59000, tsPct: 2 })], orders: [], quotes: { BTCUSD: q(61000, 61000.5) } });
  assert.equal(r1.slUpdates.length, 1);
  assert.equal(r1.slUpdates[0].sl, Math.round(61000 * 0.98 * 100) / 100); // 59780 — raised
  const r2 = evaluateAccount({ balance: 10000, positions: [pos({ id: "t2", side: "buy", entry: 60000, sl: 59900, tsPct: 2 })], orders: [], quotes: { BTCUSD: q(61000, 61000.5) } });
  assert.equal(r2.slUpdates.length, 0); // 59780 < 59900 would LOOSEN → rejected
});

// ---------------------------------------------------------------------------
// 3) modify/remove validation + tick precision (the values the UI sends)
// ---------------------------------------------------------------------------

test("P206 modify — SL/TP must sit on the valid side of the CURRENT close price", () => {
  const bid60k = q(60000, 60000.5);
  // BUY: sl must stay below the Bid, tp above it
  assert.equal(validatePositionModify({ pos: { side: "buy", entry: 60000 }, quote: bid60k, sl: 59500 }).ok, true);
  assert.equal(validatePositionModify({ pos: { side: "buy", entry: 60000 }, quote: bid60k, sl: 60000 }).ok, false);
  assert.equal(validatePositionModify({ pos: { side: "buy", entry: 60000 }, quote: bid60k, tp: 60500 }).ok, true);
  assert.equal(validatePositionModify({ pos: { side: "buy", entry: 60000 }, quote: bid60k, tp: 59900 }).ok, false);
  // SELL: sl must stay above the Ask, tp below it
  assert.equal(validatePositionModify({ pos: { side: "sell", entry: 60000 }, quote: bid60k, sl: 60500 }).ok, true);
  assert.equal(validatePositionModify({ pos: { side: "sell", entry: 60000 }, quote: bid60k, tp: 59500 }).ok, true);
  assert.equal(validatePositionModify({ pos: { side: "sell", entry: 60000 }, quote: bid60k, tp: 60000.5 }).ok, false);
  // remove = null passes through cleanly
  assert.equal(validatePositionModify({ pos: { side: "buy", entry: 60000 }, quote: bid60k, sl: null, tp: null }).ok, true);
});

test("P206 precision — saved levels snap to the instrument tick", () => {
  const xau = { digits: 2, tickSize: 0.01 };
  assert.equal(roundToTick(xau, 4180.5 + 0.004), 4180.5);
  const eur = { digits: 5, tickSize: 0.00001 };
  assert.equal(roundToTick(eur, 1.0851234567), 1.08512);
});
