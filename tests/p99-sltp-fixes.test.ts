/**
 * PHASE 99.2 — SL/TP reliability regression suite.
 *
 * Root causes fixed this phase (all user-reported "cannot set SL/TP"):
 *  1. comma-decimal inputs silently cleared levels or did nothing;
 *  2. chart drags persisted full float dust (2357.8399999999997);
 *  3. server rejections surfaced as a generic message (real reason hidden);
 *  4. no way to create an SL/TP by dragging when the position had none;
 *  5. failed challenge accounts could still modify SL/TP server-side.
 *
 * Pure + structural tests only (no Firebase): the store gates are locked by
 * reading the source, exactly like tests/p64-server-engine.test.ts.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  validatePositionModify, validateOrderModify, roundToTick,
} from "../shared/trading-engine.ts";
import { parsePriceDraft } from "../client/src/lib/price-input.ts";

const q = { mid: 2050, bid: 2049.9, ask: 2050.1, time: Date.now(), source: "test", live: true } as any;

// ---------------------------------------------------------------------------
// 1. roundToTick — the value the preview shows is the value the server saves
// ---------------------------------------------------------------------------

test("P99.2 roundToTick: drag float dust snaps to the instrument tick", () => {
  const xau = { digits: 2, tickSize: 0.01 };
  assert.equal(roundToTick(xau, 2357.8399999999997), 2357.84);
  assert.equal(roundToTick(xau, 2357.835), 2357.84); // nearest tick, not floor
  const eur = { digits: 5, tickSize: 0.00001 };
  assert.equal(roundToTick(eur, 1.0851234567), 1.08512);
});

test("P99.2 roundToTick: digits fallback when no tickSize is declared", () => {
  assert.equal(roundToTick({ digits: 3 }, 2012.34567), 2012.346);
  assert.equal(roundToTick({}, 2012.34567), 2012.35); // default 2
});

test("P99.2 roundToTick: non-finite input passes through (server 400s on it)", () => {
  assert.equal(roundToTick({ digits: 2 }, NaN), NaN);
  assert.equal(roundToTick({ digits: 2 }, Infinity), Infinity);
});

// ---------------------------------------------------------------------------
// 2. parsePriceDraft — comma decimals never again clear a live level
// ---------------------------------------------------------------------------

test("P99.2 parsePriceDraft: comma decimal + spaced thousands parse", () => {
  assert.deepEqual(parsePriceDraft("4180,5"), { kind: "ok", value: 4180.5 });
  assert.deepEqual(parsePriceDraft("1 074,50"), { kind: "ok", value: 1074.5 });
  assert.deepEqual(parsePriceDraft("1\u00a0074,50"), { kind: "ok", value: 1074.5 });
  assert.deepEqual(parsePriceDraft("2012."), { kind: "ok", value: 2012 });
  assert.deepEqual(parsePriceDraft("2012.45"), { kind: "ok", value: 2012.45 });
});

test("P99.2 parsePriceDraft: empty = deliberate clear, junk = invalid (restore)", () => {
  assert.deepEqual(parsePriceDraft(""), { kind: "empty" });
  assert.deepEqual(parsePriceDraft("   "), { kind: "empty" });
  assert.deepEqual(parsePriceDraft("4180.50.1"), { kind: "invalid" });
  assert.deepEqual(parsePriceDraft("abc"), { kind: "invalid" });
  assert.deepEqual(parsePriceDraft(".,,"), { kind: "invalid" });
});

// ---------------------------------------------------------------------------
// 3. direction matrix — the server's BUY/SELL SL/TP semantics stay exact
// ---------------------------------------------------------------------------

test("P99.2 validatePositionModify: full BUY/SELL direction matrix", () => {
  // BUY closes at BID 2049.9: SL below, TP above
  assert.equal(validatePositionModify({ pos: { side: "buy", entry: 2000 }, quote: q, sl: 2049.9 }).ok, false);
  assert.equal(validatePositionModify({ pos: { side: "buy", entry: 2000 }, quote: q, sl: 2049.89 }).ok, true);
  assert.equal(validatePositionModify({ pos: { side: "buy", entry: 2000 }, quote: q, tp: 2049.9 }).ok, false);
  assert.equal(validatePositionModify({ pos: { side: "buy", entry: 2000 }, quote: q, tp: 2049.91 }).ok, true);
  // SELL closes at ASK 2050.1: SL above, TP below
  assert.equal(validatePositionModify({ pos: { side: "sell", entry: 2100 }, quote: q, sl: 2050.1 }).ok, false);
  assert.equal(validatePositionModify({ pos: { side: "sell", entry: 2100 }, quote: q, sl: 2050.11 }).ok, true);
  assert.equal(validatePositionModify({ pos: { side: "sell", entry: 2100 }, quote: q, tp: 2050.1 }).ok, false);
  assert.equal(validatePositionModify({ pos: { side: "sell", entry: 2100 }, quote: q, tp: 2050.09 }).ok, true);
  // clearing both levels is always legal
  assert.equal(validatePositionModify({ pos: { side: "buy", entry: 2000 }, quote: q, sl: null, tp: null }).ok, true);
  // non-positive / non-finite levels reject
  assert.equal(validatePositionModify({ pos: { side: "buy", entry: 2000 }, quote: q, sl: 0 }).ok, false);
  assert.equal(validatePositionModify({ pos: { side: "buy", entry: 2000 }, quote: q, sl: NaN }).ok, false);
});

test("P99.2 validateOrderModify: pending SL/TP may be cleared and re-set", () => {
  const order = { side: "buy" as const, kind: "limit" as const, price: 2040 };
  assert.equal(validateOrderModify({ order, quote: q, sl: 2035, tp: 2060 }).ok, true);
  assert.equal(validateOrderModify({ order, quote: q, sl: null, tp: null }).ok, true);
  assert.equal(validateOrderModify({ order, quote: q, sl: 2050 }).ok, false); // buy limit SL above trigger is still legal? no — SL vs TRIGGER price semantics
});

// ---------------------------------------------------------------------------
// 4. structural locks — the server keeps the gates it gained this phase
// ---------------------------------------------------------------------------

test("P99.2 structural: modifyPosition is tick-rounded and failed-account gated", () => {
  const src = readFileSync(new URL("../api/_src/trading/store.ts", import.meta.url), "utf8");
  // failed challenge accounts are read-only on BOTH modify paths, enforced
  // inside the transaction (a direct API request cannot bypass the UI)
  const modifyPos = src.slice(src.indexOf("export async function modifyPosition"), src.indexOf("export async function modifyOrder"));
  assert.ok(modifyPos.includes('state.account.status === "failed"'), "modifyPosition gates FAILED accounts");
  assert.ok(modifyPos.includes("roundToTick(spec, rawSl)") && modifyPos.includes("roundToTick(spec, rawTp)"), "modifyPosition snaps SL/TP to tradable precision");
  const modifyOrd = src.slice(src.indexOf("export async function modifyOrder"), src.indexOf("export async function closeAll"));
  assert.ok(modifyOrd.includes('state.account.status === "failed"'), "modifyOrder gates FAILED accounts");
  assert.ok(modifyOrd.includes("roundToTick(spec, rawSl)"), "modifyOrder snaps SL to precision");
});

test("P99.2 structural: placeOrder persists rounded SL/TP, never raw floats", () => {
  const src = readFileSync(new URL("../api/_src/trading/store.ts", import.meta.url), "utf8");
  const place = src.slice(src.indexOf("export async function placeOrder"), src.indexOf("export async function closePosition"));
  assert.ok(place.includes("const slR = req.sl != null ? roundToTick(spec, Number(req.sl)) : null;"), "SL rounded before validation");
  assert.ok(place.includes("const tpR = req.tp != null ? roundToTick(spec, Number(req.tp)) : null;"), "TP rounded before validation");
  assert.ok(place.includes("sl: slR, tp: tpR"), "market position persists the rounded values");
  assert.ok(place.includes("price: priceR, sl: slR, tp: tpR"), "pending order persists the rounded values");
});

test("P99.2 structural: the client sends the parsed/rounded value it previews", () => {
  const chart = readFileSync(new URL("../client/src/components/terminal/PriceChart.tsx", import.meta.url), "utf8");
  assert.ok(chart.includes("const snapped = inst ? roundToTick(inst, price) : price;"), "drag release snaps before the request");
  assert.ok(chart.includes("beginPendingTradeLine"), "drag-to-create exists");
  assert.ok(chart.includes('pendingTradeLine.kind === "sl" ? "red SL" : "green TP"'), "cancel affordance names the armed line");
  const blotter = readFileSync(new URL("../client/src/components/terminal/TradingBlotter.tsx", import.meta.url), "utf8");
  assert.ok(blotter.includes("parsePriceDraft"), "blotter inputs share the honest parser");
  const hook = readFileSync(new URL("../client/src/hooks/use-trading.ts", import.meta.url), "utf8");
  assert.ok(hook.includes("runThrow"), "modify actions rethrow the server's real error");
});

test("P99.2 structural: failed-account trading block text unchanged (P98.7 semantics)", () => {
  const eng = readFileSync(new URL("../shared/trading-engine.ts", import.meta.url), "utf8");
  assert.ok(eng.includes("Challenge failed: "), "failed message intact");
  assert.ok(eng.includes("Challenge passed — trading is disabled"), "passed message intact");
});
