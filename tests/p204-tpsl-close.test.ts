/**
 * P204 — terminal TP/SL & manual-close regression pins.
 * Read-only: pins the soft-gate wiring, truthful UI failures and the engine's
 * SL/TP trigger directions with deterministic prices (no live data touched).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { checkExitTrigger, validatePositionModify } from "../shared/trading-engine.js";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("P204 §1 — TP/SL trigger directions are correct for BUY and SELL", () => {
  const quote = (bid: number, ask: number) => ({ mid: (bid + ask) / 2, bid, ask, time: 1_700_000_000_000, live: true } as any);
  const buy = { id: "b", symbol: "XAUUSD", side: "buy", lots: 0.1, entry: 2000, sl: 1990, tp: 2020, openedAt: 0 };
  const sell = { id: "s", symbol: "XAUUSD", side: "sell", lots: 0.1, entry: 2000, sl: 2010, tp: 1980, openedAt: 0 };
  // BUY exits at the BID: SL when bid ≤ sl, TP when bid ≥ tp
  assert.equal(checkExitTrigger(buy as any, quote(1989, 1991)), "sl", "BUY SL on bid ≤ sl");
  assert.equal(checkExitTrigger(buy as any, quote(2020, 2022)), "tp", "BUY TP on bid ≥ tp");
  assert.equal(checkExitTrigger(buy as any, quote(1995, 1997)), null, "BUY inside the corridor stays open");
  // SELL exits at the ASK: SL when ask ≥ sl, TP when ask ≤ tp
  assert.equal(checkExitTrigger(sell as any, quote(2009, 2011)), "sl", "SELL SL on ask ≥ sl");
  assert.equal(checkExitTrigger(sell as any, quote(1978, 1980)), "tp", "SELL TP on ask ≤ tp");
  assert.equal(checkExitTrigger(sell as any, quote(1990, 1992)), null, "SELL inside the corridor stays open");
});

test("P204 §2 — SL/TP modify validation keeps the BUY/SELL direction sanity", () => {
  const q = (bid: number, ask: number) => ({ mid: (bid + ask) / 2, bid, ask, time: 1_700_000_000_000, live: true } as any);
  const pos = { side: "buy", entry: 2000 } as any;
  assert.ok(validatePositionModify({ pos, quote: q(1999, 2001), sl: 1990 }).ok, "BUY SL below bid ok");
  assert.ok(!validatePositionModify({ pos, quote: q(1999, 2001), sl: 2005 }).ok, "BUY SL above bid rejected");
  assert.ok(validatePositionModify({ pos, quote: q(1999, 2001), tp: 2050 }).ok, "BUY TP above bid ok");
  assert.ok(!validatePositionModify({ pos, quote: q(1999, 2001), tp: 1995 }).ok, "BUY TP below bid rejected");
  const sellPos = { side: "sell", entry: 2000 } as any;
  assert.ok(validatePositionModify({ pos: sellPos, quote: q(1999, 2001), sl: 2010 } as any).ok, "SELL SL above ask ok");
  assert.ok(!validatePositionModify({ pos: sellPos, quote: q(1999, 2001), sl: 1995 } as any).ok, "SELL SL below ask rejected");
});

test("P204 §3 — TP/SL edits + closes use the SOFT quote gate; order ENTRY stays strict", () => {
  const store = read("../api/_src/trading/store.ts");
  assert.equal((store.match(/= requireQuoteForClose\(/g) || []).length, 4, "manual close, closeAll, modifyPosition, modifyOrder");
  assert.equal((store.match(/requireQuote\(quotes/g) || []).length, 2, "definition + order ENTRY only");
  assert.ok(store.includes("risk-REDUCING close must never be trapped"), "the soft-gate contract is documented");
});

test("P204 §4 — close / closeAll / cancel / order entry fail TRUTHFULLY in the UI", () => {
  const hook = read("../client/src/hooks/use-trading.ts");
  assert.ok(hook.includes("runThrow(() => tradingApi.closePosition"), "closePosition rethrows");
  assert.ok(hook.includes("runThrow(() => tradingApi.closeAll"), "closeAll rethrows");
  assert.ok(hook.includes("runThrow(() => tradingApi.cancelOrder"), "cancelOrder rethrows");
  assert.ok(hook.includes("// P204 — rethrow: the ticket's catch toasts the real rejection"), "placeOrder rethrows");
  const blotter = read("../client/src/components/terminal/TradingBlotter.tsx");
  assert.ok(blotter.includes('title: `Close failed — ${displaySymbol(p.symbol)}`'), "close failure toast");
  assert.ok(blotter.includes('title: `Partial close failed'), "close-half failure toast");
  assert.ok(blotter.includes('title: "Close all failed"'), "close-all failure toast");
  assert.ok(blotter.includes('title: "Cancel failed"'), "cancel failure toast");
  const panel = read("../client/src/components/terminal/TradingPanel.tsx");
  assert.ok(panel.includes('title: "Order rejected"'), "ticket rejection toast");
});

test("P204 §5 — unrelated safety stays untouched", () => {
  const store = read("../api/_src/trading/store.ts");
  assert.ok(store.includes("stale === true) continue"), "stale-flagged quotes still never execute (PHASE 64 §9)");
  assert.ok(store.includes("EXEC_STALE_MS = 120_000"), "the 120s freshness window is unchanged");
  const engine = read("../shared/trading-engine.ts");
  assert.ok(engine.includes("side === \"buy\" && sl >= entry") || engine.includes('side === "buy" && sl >= entry'), "entry-side SL validation unchanged");
});
