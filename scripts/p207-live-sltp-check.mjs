/**
 * P207 §2 — SL/TP trigger correctness against LIVE market data (read-only:
 * no Firebase, no user data, no positions touched — synthetic positions are
 * evaluated in-memory by the REAL shared engine). Demonstrates the exact
 * trigger operators working on real quotes at this moment.
 */
import { checkExitTrigger, exitPriceFor, roundToTick } from "../shared/trading-engine.ts";

async function liveQuote(sym) {
  // fapi first (the production source), Binance spot as the demo fallback
  try {
    const r = await fetch(`https://fapi.binance.com/fapi/v1/ticker/price?symbol=${sym}`, { signal: AbortSignal.timeout(6000) });
    if (r.ok) { const p = Number((await r.json()).price); if (p > 0) return { bid: p, ask: p, src: "fapi LAST" }; }
  } catch { /* fall through */ }
  try {
    const r = await fetch(`https://api.binance.com/api/v3/ticker/bookTicker?symbol=${sym}`, { signal: AbortSignal.timeout(6000) });
    if (r.ok) { const j = await r.json(); const b = Number(j.bidPrice), a = Number(j.askPrice); if (b > 0 && a > 0) return { bid: b, ask: a, src: "spot bookTicker" }; }
  } catch { /* fall through */ }
  return null;
}

const mk = (bid, ask, src) => ({ mid: (bid + ask) / 2, bid, ask, time: Date.now(), source: src, live: true });
const spec = { digits: 2, tickSize: 0.01 };

const results = [];
for (const sym of ["BTCUSDT", "ETHUSDT"]) {
  const q0 = await liveQuote(sym);
  if (!q0) { results.push({ sym, note: "no live quote (rate-limited) — skipped, nothing fabricated" }); continue; }
  const q = mk(q0.bid, q0.ask, q0.src);
  const p = roundToTick(spec, (q0.bid + q0.ask) / 2);
  const cases = [
    { side: "buy", kind: "TP", sl: null, tp: roundToTick(spec, p * 1.001), expect: null },   // tp ABOVE price → no trigger
    { side: "buy", kind: "TP-hit", sl: null, tp: q0.bid, expect: "tp" },                   // bid >= tp at the bid itself → triggers
    { side: "buy", kind: "SL-hit", sl: p, tp: null, expect: "sl" },                            // bid == sl → triggers
    { side: "sell", kind: "TP", sl: null, tp: roundToTick(spec, p * 0.999), expect: null },  // tp BELOW price → no trigger
    { side: "sell", kind: "TP-hit", sl: null, tp: p, expect: "tp" },                            // ask == tp → triggers
    { side: "sell", kind: "SL-hit", sl: p, tp: null, expect: "sl" },                            // ask == sl → triggers
    ];
  for (const c of cases) {
    const pos = { id: "t", symbol: sym, side: c.side, entry: p, lots: 0.1, sl: c.sl, tp: c.tp, tsPct: 0, openedAt: Date.now() - 60_000 };
    const got = checkExitTrigger(pos, q);
    results.push({ sym, side: c.side, kind: c.kind, quoteSource: q0.src, livePrice: p, expected: c.expect, actual: got, pass: got === c.expect, exit: got ? exitPriceFor(c.side, q) : null });
  }
}
const failed = results.filter((r) => r.pass === false);
console.log(JSON.stringify({ label: "P207 §2 SL/TP live-data trigger check", timestamp: new Date().toISOString(), cases: results, failed: failed.length, total: results.length }, null, 2));
if (failed.length) process.exit(1);
