// Simulates the exact loadBinanceRange paging (client/src/lib/history-loader.ts)
// against the public Binance REST mirrors the app uses — the BTCUSD replay path.
const BINANCE = { BTCUSD: "BTCUSDT" };
const TF_SEC = { "5m": 300, "1h": 3600 };

async function fetchRecent(inst, tf, limit, endTime) {
  const endQ = endTime != null ? `&endTime=${endTime}` : "";
  const url = `https://data-api.binance.vision/api/v3/klines?symbol=${inst}&interval=${tf}&limit=${limit}${endQ}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()).map((k) => ({ time: Math.floor(k[0] / 1000), open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));
}

async function loadOlder(inst, tf, beforeTime, limit = 1000) {
  const raw = await fetchRecent(inst, tf, limit, beforeTime * 1000 - 1);
  return raw.filter((b) => b.time < beforeTime);
}

async function loadBinanceRange(symbol, tf, fromSec, toSec) {
  const collected = [];
  let endExclusive = toSec;
  let pages = 0;
  while (endExclusive > fromSec && collected.length < 20000 && pages < 30) {
    const older = await loadOlder(BINANCE[symbol], tf, endExclusive, 1000);
    pages++;
    if (!older.length) break;
    collected.push(...older);
    const oldest = older[0].time;
    if (older.length < 1000 || oldest <= fromSec) break;
    endExclusive = oldest;
  }
  const map = new Map();
  for (const b of collected) map.set(b.time, b);
  const bars = [...map.values()].sort((a, b) => a.time - b.time).filter((b) => b.time >= fromSec && b.time <= toSec);
  return { bars, pages };
}

(async () => {
  const now = Math.floor(Date.now() / 1000);
  const start = now - 14 * 86400; // the launcher's default 14-day window
  for (const tf of ["5m", "1h"]) {
    const { bars, pages } = await loadBinanceRange("BTCUSD", tf, start, now);
    console.log(tf, "bars:", bars.length, "pages:", pages, "first:", new Date(bars[0]?.time * 1000).toISOString(), "last:", new Date(bars[bars.length - 1]?.time * 1000).toISOString());
  }
})();
