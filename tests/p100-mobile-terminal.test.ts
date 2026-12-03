/**
 * PHASE 100 — mobile terminal: MT5-style execution bar + collapsed book strip.
 * The shell stays chart-first; execution rides the SAME server path as every
 * other ticket (tradingApi.placeOrder, requestId duplicate protection) and
 * shares the confirm preference with the P61 chart overlay.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("P100 execution bar uses the canonical server order path with duplicate protection", () => {
  const bar = read("../client/src/components/terminal/mobile/ExecutionBar.tsx");
  assert.ok(bar.includes("tradingApi.placeOrder"), "same placeOrder endpoint as the ticket");
  assert.ok(bar.includes("requestId"), "idempotency key on every submit");
  assert.ok(bar.includes("quoteFresh"), "fresh two-sided server quote required");
  assert.ok(bar.includes("marketHoursInfo"), "market-closed guard parity with the ticket");
  assert.ok(bar.includes('LS_KEY = "it_chart_trade_prefs_v1"'), "confirm pref SHARED with ChartTradeOverlay");
  assert.ok(bar.includes("eventGuard"), "event guard forces the arm step");
  assert.ok(bar.includes("parsePriceDraft"), "SL/TP validated like the ticket");
  assert.ok(bar.includes('kind: "market"'), "one-tap = market orders only");
});

test("P100 shell: execution bar + collapsed strip in live mode, replay disables execution", () => {
  const shell = read("../client/src/components/terminal/mobile/MobileTerminalShell.tsx");
  assert.ok(shell.includes("<ExecutionBar"), "bar mounted in the shell");
  assert.ok(shell.includes("!replayActive && ("), "bar skipped during replay sessions");
  assert.ok(shell.includes('setSheet((s) => (s === "book" ? null : "book"))'), "strip opens the existing book sheet");
  assert.ok(shell.includes("useTrading()"), "positions/orders counts from the singleton store");
  assert.ok(shell.includes("safe-area-inset-bottom"), "safe area preserved on the action bar");
  const desktop = read("../client/src/components/terminal/TerminalShell.tsx");
  assert.ok(!desktop.includes("ExecutionBar"), "desktop shell untouched");
  const page = read("../client/src/pages/TerminalPage.tsx");
  assert.ok(page.includes("eventGuard={eventGuard}"), "TerminalPage wires the event guard through");
});

test("P100 the floating chart overlay no longer duplicates execution on phones", () => {
  const chart = read("../client/src/components/terminal/PriceChart.tsx");
  assert.ok(chart.includes("accountId && !coarseUI && !phoneViewport && <ChartTradeOverlay"), "overlay hidden on coarse pointers AND phone viewports");
  const overlay = read("../client/src/components/terminal/chart/ChartTradeOverlay.tsx");
  assert.ok(overlay.includes("it_chart_trade_prefs_v1"), "desktop overlay keeps its pref (same key)");
});
