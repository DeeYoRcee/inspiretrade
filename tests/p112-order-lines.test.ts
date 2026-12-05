/**
 * P112 — the chart SL/TP line session store: single active session, ticket
 * toggles, modify commits carry the target, prices flow through setPrice.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { chartOrderLines } from "../client/src/lib/chart-order-lines.ts";

test("P112 order lines: ticket toggle creates/keeps/clears the session", () => {
  chartOrderLines.stop();
  chartOrderLines.setTicketLine("XAUUSDT", "sl", true, null);
  assert.equal(chartOrderLines.get()?.scope, "ticket");
  assert.equal(chartOrderLines.get()?.lines.length, 1);
  chartOrderLines.setTicketLine("XAUUSDT", "tp", true, null);
  assert.equal(chartOrderLines.get()?.lines.length, 2);
  chartOrderLines.setPrice("sl", 3700);
  assert.equal(chartOrderLines.get()?.lines.find((l) => l.field === "sl")?.price, 3700);
  chartOrderLines.setTicketLine("XAUUSDT", "sl", false, null);
  assert.equal(chartOrderLines.get()?.lines.length, 1);
  chartOrderLines.setTicketLine("XAUUSDT", "tp", false, null);
  assert.equal(chartOrderLines.get(), null);
});

test("P112 order lines: a different symbol replaces the session; modify carries the target", () => {
  chartOrderLines.setTicketLine("XAUUSDT", "sl", true, 3700);
  chartOrderLines.startModify("BTCUSDT", { kind: "position", targetId: "pos1", accountId: "acc1", field: "tp", price: null });
  const s = chartOrderLines.get();
  assert.equal(s?.scope, "modify");
  assert.equal(s?.symbol, "BTCUSDT");
  assert.equal(s?.kind, "position");
  assert.equal(s?.targetId, "pos1");
  assert.equal(s?.lines[0].field, "tp");
  chartOrderLines.setPrice("tp", 51234.5);
  assert.equal(chartOrderLines.get()?.lines[0].price, 51234.5);
  chartOrderLines.stop();
  assert.equal(chartOrderLines.get(), null);
});

test("P112 order lines: subscribers fire on every transition", () => {
  chartOrderLines.stop();
  let fires = 0;
  const unsub = chartOrderLines.subscribe(() => { fires += 1; });
  chartOrderLines.setTicketLine("XAUUSDT", "sl", true, 3700);
  chartOrderLines.stop();
  unsub();
  chartOrderLines.setTicketLine("XAUUSDT", "tp", true, null); // after unsub — no fire
  assert.equal(fires, 2);
  chartOrderLines.stop();
});
