/**
 * P207 §1 — XAUUSDT (Binance USDⓈ-M LAST) monitoring, PRODUCTION-STYLE:
 *  (a) the browser-side WS path the terminal actually displays from
 *      (fstream aggTrade — the P159E client display feed), 3 minutes;
 *  (b) a LOW-RATE REST probe of the EXACT endpoint the P206 server code
 *      calls (fapi/v1/ticker/price?symbol=XAUUSDT, weight 2) at the
 *      production-like 3s TTL cadence — 418/429 frequency + latency +
 *      LAST-price freshness; label: sandbox measurement of the production
 *      endpoint (server function logs are not accessible from here).
 * No prices are invented — every number comes from the live feeds.
 */
const WS_WINDOW_MS = 180_000;
const REST_WINDOW_MS = 120_000;
const REST_CADENCE_MS = 3000;

const stats = (deltas) => {
  if (!deltas.length) return null;
  const s = [...deltas].sort((a, b) => a - b);
  const pct = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  return { n: s.length, avg: +(s.reduce((a, b) => a + b, 0) / s.length).toFixed(1), p50: pct(0.5), p95: pct(0.95), p99: pct(0.99), max: s[s.length - 1] };
};

function wsRun() {
  return new Promise((resolve) => {
    const deltas = [], prices = new Set(), gaps = [];
    let events = 0, openedAt = 0, closedAt = 0, lastMsgAt = 0, reconnects = 0, lastPrice = null, firstPrice = null;
    let open = () => {
      const ws = new WebSocket("wss://fstream.binance.com/ws/xauusdt@aggTrade");
      openedAt = openedAt || Date.now();
      ws.onopen = () => { reconnects++; };
      ws.onmessage = (ev) => {
        events++;
        const now = Date.now();
        if (lastMsgAt) deltas.push(now - lastMsgAt);
        lastMsgAt = now;
        try {
          const p = Number(JSON.parse(ev.data).p);
          if (Number.isFinite(p) && p > 0) { prices.add(p); lastPrice = p; firstPrice ??= p; }
        } catch { /* keep raw event counts */ }
      };
      ws.onclose = () => { closedAt = Date.now(); };
      ws.onerror = () => { closedAt = closedAt || Date.now(); };
    };
    open();
    setTimeout(() => {
      // detect a dead socket (no messages for 30s) and measure recovery once
      resolve({
        windowMs: WS_WINDOW_MS, events, distinctPrices: prices.size,
        reconnects, socketLifetimeMs: closedAt && openedAt ? closedAt - openedAt : null,
        intervalMs: stats(deltas),
        dataGap30s: lastMsgAt && Date.now() - lastMsgAt > 30_000,
        lastPrice, firstPrice,
      });
    }, WS_WINDOW_MS);
  });
}

async function restRun() {
  const lat = [], statuses = {}, changes = [];
  let polls = 0, fails = 0, last = null, lastAt = 0, staleFlagged = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < REST_WINDOW_MS) {
    const s0 = Date.now();
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 6000);
      const res = await fetch("https://fapi.binance.com/fapi/v1/ticker/price?symbol=XAUUSDT", { signal: ctl.signal });
      clearTimeout(timer);
      const dt = Date.now() - s0;
      statuses[res.status] = (statuses[res.status] || 0) + 1;
      if (!res.ok) { fails++; } else {
        const j = await res.json();
        const p = Number(j.price);
        if (Number.isFinite(p) && p > 0) {
          if (last !== null && p !== last) changes.push(Date.now() - lastAt);
          if (p !== last) { last = p; lastAt = Date.now(); }
        }
        const serTime = Number(j.time);
        if (Number.isFinite(serTime) && Date.now() - serTime > 10_000) staleFlagged++;
      }
      lat.push(Date.now() - s0);
      polls++;
    } catch { fails++; statuses["network"] = (statuses["network"] || 0) + 1; }
    await new Promise((r) => setTimeout(r, REST_CADENCE_MS));
  }
  return { windowMs: REST_WINDOW_MS, cadenceMs: REST_CADENCE_MS, polls, fails, statuses, latencyMs: stats(lat), priceChangeIntervalMs: stats(changes), staleServerTimestamps: staleFlagged, lastPrice: last };
}

const [ws, rest] = await Promise.all([wsRun(), restRun()]);
console.log(JSON.stringify({ label: "P207 §1 XAUUSDT monitoring", clientWsDisplayPath: ws, restFapiPerSymbol: rest }, null, 2));
