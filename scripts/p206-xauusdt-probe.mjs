/**
 * P206 PRIORITY 2 — measured XAUUSDT (Binance USDⓈ-M LAST) + XAU spot
 * (gold-api) freshness probe. 60s window, 500ms poll cadence, native
 * WebSocket aggTrade reference. Outputs update-interval stats (avg/P50/P95/
 * max), fetch latencies, stale/failed counts and the perp-vs-spot basis.
 */
const WINDOW_MS = 30_000;
const POLL_MS = 3000; // production-like cadence (per-instance TTL 3s)

const stats = (deltas) => {
  if (!deltas.length) return null;
  const s = [...deltas].sort((a, b) => a - b);
  const pct = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  return { n: s.length, avg: s.reduce((a, b) => a + b, 0) / s.length, p50: pct(0.5), p95: pct(0.95), max: s[s.length - 1] };
};

async function pollPrice(url, timeoutMs = 5000) {
  const t0 = Date.now();
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctl.signal });
    const dt = Date.now() - t0;
    if (!res.ok) return { ok: false, dt };
    const j = await res.json();
    return { ok: true, dt, price: Number(j.price ?? j?.data?.price) };
  } catch {
    return { ok: false, dt: Date.now() - t0 };
  } finally { clearTimeout(timer); }
}

const FAPI = "https://fapi.binance.com/fapi/v1/ticker/price?symbol=XAUUSDT";
const GOLD = "https://api.gold-api.com/price/XAU";

async function run() {
  const report = {
    fapi: { polls: 0, fails: 0, lat: [], changes: [], last: null, lastChangeAt: 0, values: new Set() },
    gold: { polls: 0, fails: 0, lat: [], changes: [], last: null, lastChangeAt: 0, values: new Set() },
  };
  const t0 = Date.now();
  let fapiLatSum = 0;
  while (Date.now() - t0 < WINDOW_MS) {
    const [a, b] = await Promise.all([pollPrice(FAPI), pollPrice(GOLD)]);
    const now = Date.now();
    for (const [key, r] of [["fapi", a], ["gold", b]]) {
      const S = report[key];
      S.polls++;
      if (!r.ok || !Number.isFinite(r.price) || r.price <= 0) { S.fails++; continue; }
      S.lat.push(r.dt);
      if (r.price !== S.last) {
        S.values.add(r.price);
        if (S.last !== null) S.changes.push(now - S.lastChangeAt);
        S.last = r.price;
        S.lastChangeAt = now;
      }
    }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }

  // WS aggTrade reference (trade events drive the LAST price)
  let wsEvents = 0, wsOpen = false, wsOpenAt = 0, wsClosedAt = 0, wsMsgLast = 0, wsMsgDeltas = [];
  await new Promise((resolve) => {
    try {
      const ws = new WebSocket("wss://fstream.binance.com/ws/xauusdt@aggTrade");
      ws.onopen = () => { wsOpen = true; wsOpenAt = Date.now(); };
      ws.onmessage = (ev) => {
        wsEvents++;
        const now = Date.now();
        if (wsMsgLast) wsMsgDeltas.push(now - wsMsgLast);
        wsMsgLast = now;
      };
      ws.onclose = () => { wsClosedAt = Date.now(); resolve(); };
      ws.onerror = () => { wsClosedAt = Date.now(); resolve(); };
      setTimeout(() => { try { ws.close(); } catch {} wsClosedAt = Date.now(); resolve(); }, 20_000);
    } catch { resolve(); }
  });

  const fapiS = stats(report.fapi.changes), goldS = stats(report.gold.changes), wsS = stats(wsMsgDeltas);
  const lat = (arr) => { const s = [...arr].sort((x, y) => x - y); return s.length ? { p50: s[Math.floor(s.length / 2)], p95: s[Math.floor(s.length * 0.95)] } : null; };
  console.log(JSON.stringify({
    windowMs: WINDOW_MS,
    fapi: { polls: report.fapi.polls, fails: report.fapi.fails, distinctPrices: report.fapi.values.size, updateIntervalMs: fapiS, fetchLatencyMs: lat(report.fapi.lat), lastPrice: report.fapi.last },
    goldApiSpot: { polls: report.gold.polls, fails: report.gold.fails, distinctPrices: report.gold.values.size, updateIntervalMs: goldS, fetchLatencyMs: lat(report.gold.lat), lastPrice: report.gold.last },
    wsAggTradeReference: { open: wsOpen, eventsInWindow: wsEvents, msgIntervalMs: wsS, reconnectMs: wsClosedAt && wsOpenAt ? wsClosedAt - wsOpenAt : null },
    perpVsSpotBasisUsd: Number.isFinite(report.fapi.last) && Number.isFinite(report.gold.last) ? +(report.fapi.last - report.gold.last).toFixed(2) : null,
  }, null, 2));
}
run();
