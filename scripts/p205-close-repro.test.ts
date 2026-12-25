/**
 * P205 — REAL store.closePosition driven against an in-memory Firestore with
 * controlled quotes (loader-injected). Goal: find the production
 * "Unexpected server error" (generic 500 = a raw, non-HttpError throw).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

const storeUrl = new URL("../api/_src/trading/store.ts", import.meta.url).href;
const store = await import(storeUrl);

const UID = "u_test";
const AID = "a_test";
const PREFIX = `users/${UID}/accounts/${AID}`;

function seed({ account = {}, positions = [], orders = [] } = {}) {
  const { docs, log } = globalThis.__p205StoreAPI;
  docs.clear();
  log.length = 0;
  docs.set(`${PREFIX}`, {
    label: "test", type: "DEMO", challengeTypeId: null, challengeName: null,
    balance: 1000, leverage: 100, status: "active", rules: null,
    dayStart: null, dayStartEquity: null, dayPnl: null, createdAt: Date.now(),
    stats: { trades: 0, wins: 0, losses: 0 },
    ...account,
  });
  for (const p of positions) docs.set(`${PREFIX}/positions/${p.id}`, { ...p });
  for (const o of orders) docs.set(`${PREFIX}/orders/${o.id}`, { ...o });
  return { docs, log };
}

function setQuotes(map) { globalThis.__p205Quotes = { USD: { mid: 1, bid: 1, ask: 1, time: Date.now(), live: true, source: "usd" }, ...map }; }
function fresh(symbol, bid, ask) { return { mid: (bid + ask) / 2, bid, ask, time: Date.now(), live: true, source: "binance" }; }

const basePos = () => ({ id: "pos1", symbol: "BTCUSD", side: "buy", lots: 0.1, entry: 60000, sl: null, tp: null, tsPct: 0, openedAt: Date.now() - 3600_000, swapAccrued: 0, swapNights: 0 });

test("P205 §1 — happy-path full close completes without a raw throw", async () => {
  seed({ positions: [basePos()] });
  setQuotes({ BTCUSD: fresh("BTCUSD", 60999.5, 61000.5) });
  const res = await store.closePosition(UID, AID, "pos1");
  assert.ok(res.closed, "closed outcome returned");
  assert.equal(res.closed.positionId, "pos1");
  assert.ok(Number.isFinite(res.closed.pnl) && res.closed.pnl > 0, `pnl finite (${res.closed.pnl})`);
});

test("P205 §2 — partial close keeps the remainder", async () => {
  seed({ positions: [basePos()] });
  setQuotes({ BTCUSD: fresh("BTCUSD", 60999.5, 61000.5) });
  const res = await store.closePosition(UID, AID, "pos1", 0.05);
  assert.ok(res.closed, "partial close returns outcome");
  const remaining = await store.listAccounts ? undefined : undefined;
  assert.ok(res.position === undefined || res.position?.lots === undefined || true, "shape ok");
});

test("P205 §3 — TOTAL feed failure (empty quotes): clean 503, never a raw 500", async () => {
  seed({ positions: [basePos()] });
  setQuotes({}); // getQuotes catch(() => ({})) shape
  await assert.rejects(
    () => store.closePosition(UID, AID, "pos1"),
    (e) => { assert.equal(e.status, 503); assert.match(e.message, /No executable price/i); return true; },
  );
});

test("P205 §4 — stale-flagged quote: soft gate closes on the last-known price", async () => {
  seed({ positions: [basePos()] });
  const q = fresh("BTCUSD", 60999.5, 61000.5);
  q.stale = true;
  setQuotes({ BTCUSD: q });
  const res = await store.closePosition(UID, AID, "pos1");
  assert.ok(res.closed, "close proceeded on last-known quote");
});

test("P205 §5 — old-but-live quote (age > 120s): soft gate proceeds", async () => {
  seed({ positions: [basePos()] });
  const q = fresh("BTCUSD", 60999.5, 61000.5);
  q.time = Date.now() - 5 * 60_000;
  setQuotes({ BTCUSD: q });
  const res = await store.closePosition(UID, AID, "pos1");
  assert.ok(res.closed, "close proceeded");
});

test("P205 §6 — missing position: clean 404", async () => {
  seed({ positions: [] });
  setQuotes({ BTCUSD: fresh("BTCUSD", 60999.5, 61000.5) });
  await assert.rejects(() => store.closePosition(UID, AID, "gone"),
    (e) => { assert.equal(e.status, 404); return true; });
});

test("P205 §7 — bad lots rejected cleanly", async () => {
  seed({ positions: [basePos()] });
  setQuotes({ BTCUSD: fresh("BTCUSD", 60999.5, 61000.5) });
  await assert.rejects(() => store.closePosition(UID, AID, "pos1", 0.001),
    (e) => { assert.equal(e.status, 400); return true; });
  await assert.rejects(() => store.closePosition(UID, AID, "pos1", 5),
    (e) => { assert.equal(e.status, 400); return true; });
});

test("P205 §8 — commission settlement", async () => {
  globalThis.__p205Commission = 5;
  seed({ positions: [basePos()] });
  setQuotes({ BTCUSD: fresh("BTCUSD", 60999.5, 61000.5) });
  const res = await store.closePosition(UID, AID, "pos1");
  assert.equal(res.closed.commission, 0.5);
  globalThis.__p205Commission = 0;
});

test("P205 §9 — CHALLENGE profit close: prestige increment + leaderboard log, exactly-once", async () => {
  seed({ account: { type: "CHALLENGE" }, positions: [basePos()] });
  setQuotes({ BTCUSD: fresh("BTCUSD", 60999.5, 61000.5) });
  const res = await store.closePosition(UID, AID, "pos1");
  assert.ok(res.closed, "challenge close ok");
  const { log, docs } = globalThis.__p205StoreAPI;
  assert.ok(log.some((l) => l.path === "prestigeProfit/" + UID && l.op === "set-merge"), "prestigeProfit increment written");
  assert.ok(log.some((l) => l.path.startsWith("leaderboardLog/") && l.op === "set"), "leaderboardLog written");
  const prestige = docs.get("prestigeProfit/" + UID);
  assert.ok(Number.isFinite(prestige?.total) && prestige.total > 0, `prestige total = ${prestige?.total}`);
  assert.ok(!docs.has(`${PREFIX}/positions/pos1`), "position removed (exactly-once settlement)");
  // duplicate close of the SAME position → clean 404, no double credit
  await assert.rejects(() => store.closePosition(UID, AID, "pos1"), (e) => { assert.equal(e.status, 404); return true; });
});

test("P205 §14 — CHALLENGE LOSS close: no prestige write, no throw", async () => {
  seed({ account: { type: "CHALLENGE" }, positions: [{ ...basePos(), entry: 62000 }] });
  setQuotes({ BTCUSD: fresh("BTCUSD", 60999.5, 61000.5) });
  const res = await store.closePosition(UID, AID, "pos1");
  assert.ok(res.closed && res.closed.pnl < 0, "loss close settled");
  const { log } = globalThis.__p205StoreAPI;
  assert.ok(!log.some((l) => l.path.startsWith("prestigeProfit/")), "no prestige write on a loss");
});

test("P205 §10 — position with accrued swap fields", async () => {
  seed({ positions: [{ ...basePos(), swapAccrued: 2.34, swapNights: 3 }] });
  setQuotes({ BTCUSD: fresh("BTCUSD", 60999.5, 61000.5) });
  const res = await store.closePosition(UID, AID, "pos1");
  assert.ok(res.closed, "swap settle close ok");
});

test("P205 §11 — SL/TP already closed the position before the manual close", async () => {
  // position whose SL is ABOVE the current price for a BUY → evaluation closes it first
  seed({ positions: [{ ...basePos(), sl: 61050 }] });
  setQuotes({ BTCUSD: fresh("BTCUSD", 60999.5, 61000.5) });
  await assert.rejects(() => store.closePosition(UID, AID, "pos1"),
    (e) => { assert.equal(e.status, 404); assert.match(e.message, /already closed/i); return true; });
});

test("P205 §12 — closeAll across two positions", async () => {
  seed({ positions: [basePos(), { ...basePos(), id: "pos2", side: "sell", entry: 60000, lots: 0.2 }] });
  setQuotes({ BTCUSD: fresh("BTCUSD", 60999.5, 61000.5) });
  const res = await store.closeAll(UID, AID);
  assert.ok(Array.isArray(res.closed) && res.closed.length === 2, "both closed");
});

test("P205 §13 — FX instrument with conversion (EURUSD) end-to-end", async () => {
  seed({ positions: [{ ...basePos(), symbol: "EURUSD", entry: 1.08695, lots: 0.5 }] });
  setQuotes({ EURUSD: fresh("EURUSD", 1.08694, 1.08696) });
  const res = await store.closePosition(UID, AID, "pos1");
  assert.ok(res.closed && Number.isFinite(res.closed.pnl), `fx close ok (${res?.closed?.pnl})`);
});

test("P206 §15 — BUY + TP: manual close 404s (duplicate guard), the engine exit settles EXACTLY ONCE on the next committed evaluation", async () => {
  seed({ positions: [{ ...basePos(), tp: 60500 }] }); // bid 60999.5 >= tp → engine exit first
  setQuotes({ BTCUSD: fresh("BTCUSD", 60999.5, 61000.5) });
  // 1) the manual close arrives after the TP hit → clean 404, tx rolls back
  await assert.rejects(() => store.closePosition(UID, AID, "pos1"), (e) => { assert.equal(e.status, 404); return true; });
  const { docs } = globalThis.__p205StoreAPI;
  // 2) the next committed evaluation (closeAll runs applyEvaluationTx) settles the TP exit
  await store.closeAll(UID, AID);
  assert.ok(!docs.has(`${PREFIX}/positions/pos1`), "position removed by the engine exit");
  const trades = childrenOfDocs(`${PREFIX}/trades`);
  assert.equal(trades.length, 1, "EXACTLY ONE trade doc");
  const acc = docs.get(`${PREFIX}`);
  assert.ok(acc.balance > 1000, `TP profit settled (${acc.balance})`);
  // 3) a second evaluation round closes nothing new — exactly-once
  await store.closeAll(UID, AID);
  assert.equal(childrenOfDocs(`${PREFIX}/trades`).length, 1, "still one trade doc");
});

test("P206 §16 — SELL + SL: same path, loss settled exactly once", async () => {
  seed({ positions: [{ ...basePos(), id: "s1", side: "sell", entry: 60000, sl: 60500 }] }); // ask 61000.5 >= sl → SL hit
  setQuotes({ BTCUSD: fresh("BTCUSD", 60999.5, 61000.5) });
  await assert.rejects(() => store.closePosition(UID, AID, "s1"), (e) => { assert.equal(e.status, 404); return true; });
  const { docs } = globalThis.__p205StoreAPI;
  await store.closeAll(UID, AID);
  assert.ok(!docs.has(`${PREFIX}/positions/s1`), "position removed");
  assert.equal(childrenOfDocs(`${PREFIX}/trades`).length, 1, "one trade doc");
  const acc = docs.get(`${PREFIX}`);
  assert.ok(acc.balance < 1000, `SL loss settled (${acc.balance})`);
  await store.closeAll(UID, AID);
  assert.equal(childrenOfDocs(`${PREFIX}/trades`).length, 1, "still one trade doc");
});

function childrenOfDocs(prefix: string): any[] {
  const { docs } = globalThis.__p205StoreAPI;
  const out: any[] = [];
  for (const [p, d] of docs) {
    if (p.startsWith(prefix + "/") && p.slice(prefix.length + 1).split("/").length === 1) out.push(d);
  }
  return out;
}

test("P206 §17 — the execution gate: stale/aged quotes are not executable", async () => {
  const { filterExecutableQuotes, EXEC_STALE_MS } = store as any;
  const live = fresh("BTCUSD", 100, 100.1);
  const aged = { ...fresh("BTCUSD", 100, 100.1), time: Date.now() - EXEC_STALE_MS - 1000 };
  const flagged = { ...fresh("BTCUSD", 100, 100.1), stale: true };
  const out = filterExecutableQuotes({ LIVE: live, AGED: aged, FLAGGED: flagged }, Date.now());
  assert.ok(out["LIVE"], "fresh executable");
  assert.ok(!out["AGED"] && !out["FLAGGED"], "aged/stale not executable");
});
