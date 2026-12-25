/**
 * P111 — Binance price service circuit breaker: a Binance outage / IP ban
 * (HTTP 418, code -1003 "banned until …") must never 5xx the trading reads
 * again. The service throws to the caller (prices.ts serves the stale cache),
 * opens the circuit on failure so a banned IP is not re-hit by every request,
 * and resets cleanly on recovery.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createCryptoPriceService, type FetchJson } from "../api/_src/trading/price-crypto.ts";

const FUT = ["XAUUSDT"];
const SPOT = ["BTCUSDT", "ETHUSDT"];

function okFetch(perpPrices: Record<string, number>, spotPrices: Record<string, number>): FetchJson {
  return async (url: string) => {
    if (url.includes("fapi.binance.com")) {
      return Object.entries(perpPrices).map(([symbol, price]) => ({ symbol, price: String(price) }));
    }
    return Object.entries(spotPrices).map(([symbol, price]) => ({ symbol, price: String(price) }));
  };
}

test("fetchMids merges perp + spot batches", async () => {
  const svc = createCryptoPriceService(okFetch({ XAUUSDT: 3764.5 }, { BTCUSDT: 50184, ETHUSDT: 3123.4 }));
  const mids = await svc.fetchMids(FUT, SPOT);
  assert.equal(mids.XAUUSDT, 3764.5);
  assert.equal(mids.BTCUSDT, 50184);
  assert.equal(mids.ETHUSDT, 3123.4);
  assert.equal(svc.circuitOpenUntil, 0);
});

test("perp failure does not block the spot batch (partial success still returns)", async () => {
  const calls: string[] = [];
  const svc = createCryptoPriceService(async (url: string) => {
    calls.push(url);
    if (url.includes("fapi.binance.com")) throw new Error("upstream 418");
    return [
      { symbol: "BTCUSDT", price: "50184" },
      { symbol: "ETHUSDT", price: "3123.4" },
    ];
  });
  const mids = await svc.fetchMids(FUT, SPOT);
  assert.equal(mids.BTCUSDT, 50184);
  assert.equal(mids.XAUUSDT, undefined);
  assert.equal(svc.circuitOpenUntil, 0); // partial success never opens the circuit
  assert.equal(calls.length, 2);
});

test("total failure throws, opens the circuit (60s base), and no fetch happens while open", async () => {
  let calls = 0;
  let t = 1_000_000;
  const svc = createCryptoPriceService(async () => {
    calls += 1;
    throw new Error("upstream 418");
  }, () => t);
  await assert.rejects(() => svc.fetchMids(FUT, SPOT), /upstream 418/);
  assert.equal(svc.circuitOpenUntil, t + 60_000);
  const afterFirst = calls;
  await assert.rejects(() => svc.fetchMids(FUT, SPOT), /circuit-open/);
  assert.equal(calls, afterFirst, "open circuit must not hit Binance");
  // escalation ×2 per consecutive failure once the window passes
  t = svc.circuitOpenUntil + 1;
  await assert.rejects(() => svc.fetchMids(FUT, SPOT), /upstream 418/);
  assert.equal(svc.circuitOpenUntil, t + 120_000);
  // cap at 10 minutes even after many consecutive failures
  t = svc.circuitOpenUntil + 1;
  for (let i = 0; i < 6; i++) {
    await assert.rejects(() => svc.fetchMids(FUT, SPOT), /upstream 418/);
    t = svc.circuitOpenUntil + 1;
  }
  assert.ok(svc.circuitOpenUntil - t <= 600_000);
});

test("recovery resets the circuit and the fail streak", async () => {
  let t = 5_000_000;
  let fail = true;
  const svc = createCryptoPriceService(async (url: string) => {
    if (fail) throw new Error("upstream 429");
    return okFetch({ XAUUSDT: 3765 }, {})(url);
  }, () => t);
  await assert.rejects(() => svc.fetchMids(FUT, []));
  t = svc.circuitOpenUntil + 1;
  fail = false;
  const mids = await svc.fetchMids(FUT, []);
  assert.equal(mids.XAUUSDT, 3765);
  assert.equal(svc.circuitOpenUntil, 0);
  // a failure AFTER recovery starts the streak fresh (60s, not escalated)
  fail = true;
  await assert.rejects(() => svc.fetchMids(FUT, []));
  assert.equal(svc.circuitOpenUntil, t + 60_000);
});

test("P206 — fapi uses per-symbol LAST-price calls (weight 2), not the all-symbols batch", async () => {
  const calls: string[] = [];
  const svc = createCryptoPriceService(async (url: string) => {
    calls.push(url);
    if (url.includes("fapi.binance.com")) {
      if (!url.includes("symbol=")) throw new Error("must request per-symbol (?symbol=…)");
      return { symbol: "XAUUSDT", price: "3623.6" }; // per-symbol shape
    }
    return [];
  });
  const mids = await svc.fetchMids(["XAUUSDT"], []);
  assert.equal(mids.XAUUSDT, 3623.6);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].endsWith("symbol=XAUUSDT"));
});
