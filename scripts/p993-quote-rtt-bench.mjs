/**
 * P99.3 — real round-trip benchmark of the three upstream quote providers the
 * trading engine executes against. This is the dominant VARIABLE cost of the
 * server-side order stage (the in-module cache hides it only within TTL:
 * spot/crypto 5s, Yahoo 45s). Run from the sandbox network; production lambda
 * RTTs are typically lower (same-region egress).
 */
const N = 10;

async function timeOne(name, fn) {
  const t0 = process.hrtime.bigint();
  try {
    await fn();
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    return { name, ms, ok: true };
  } catch (e) {
    return { name, ms: Number(process.hrtime.bigint() - t0) / 1e6, ok: false, err: String(e?.message || e).slice(0, 80) };
  }
}

function stats(rows) {
  const xs = rows.filter((r) => r.ok).map((r) => r.ms).sort((a, b) => a - b);
  if (!xs.length) return { p50: null, p95: null, n: 0 };
  const p50 = xs[Math.floor((xs.length - 1) * 0.5)];
  const p95 = xs[Math.min(xs.length - 1, Math.ceil((xs.length - 1) * 0.95))];
  return { p50: +p50.toFixed(0), p95: +p95.toFixed(0), n: xs.length };
}

const providers = {
  "gold-api XAU (XAUUSD exec)": async () => {
    const c = new AbortController(); const t = setTimeout(() => c.abort(), 6000);
    try {
      const r = await fetch("https://api.gold-api.com/price/XAU", { signal: c.signal });
      if (!r.ok) throw new Error(`upstream ${r.status}`);
      const j = await r.json();
      if (!(Number(j?.price) > 0)) throw new Error("bad price");
    } finally { clearTimeout(t); }
  },
  "binance ticker (BTCUSD exec)": async () => {
    const c = new AbortController(); const t = setTimeout(() => c.abort(), 6000);
    try {
      const r = await fetch("https://api.binance.com/api/v3/ticker/price?symbols=%5B%22BTCUSDT%22%5D", { signal: c.signal });
      if (!r.ok) throw new Error(`upstream ${r.status}`);
      const j = await r.json();
      if (!(Array.isArray(j) && Number(j[0]?.price) > 0)) throw new Error("bad price");
    } finally { clearTimeout(t); }
  },
  "yahoo chart meta (EURUSD exec)": async () => {
    const c = new AbortController(); const t = setTimeout(() => c.abort(), 8000);
    try {
      const r = await fetch("https://query1.finance.yahoo.com/v8/finance/chart/EURUSD=X?range=1d&interval=1d", { signal: c.signal, headers: { "User-Agent": "Mozilla/5.0" } });
      if (!r.ok) throw new Error(`upstream ${r.status}`);
      const j = await r.json();
      if (!(Number(j?.chart?.result?.[0]?.meta?.regularMarketPrice) > 0)) throw new Error("bad price");
    } finally { clearTimeout(t); }
  },
};

const out = {};
for (const [name, fn] of Object.entries(providers)) {
  const rows = [];
  for (let i = 0; i < N; i++) {
    rows.push(await timeOne(name, fn));
    await new Promise((r) => setTimeout(r, 300));
  }
  out[name] = { ...stats(rows), samples: rows.map((r) => +r.ms.toFixed(0)) };
}
console.log(JSON.stringify(out, null, 1));
