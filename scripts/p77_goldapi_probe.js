// P77 — measure gold-api spot freshness empirically (no invented numbers).
// Sample every 2s for 60s: record updatedAt stamp age + price changes,
// plus Binance PAXGUSDT mid as an independent cross-check series.
const https = require("https");
function get(url) {
  return new Promise((res, rej) => {
    https.get(url, { headers: { "User-Agent": "Mozilla/5.0" } }, (r) => {
      let d = "";
      r.on("data", (c) => (d += c));
      r.on("end", () => res(d));
    }).on("error", rej);
  });
}
(async () => {
  const samples = [];
  for (let i = 0; i < 30; i++) {
    const t0 = Date.now();
    try {
      const raw = await get("https://api.gold-api.com/price/XAU");
      const j = JSON.parse(raw);
      const stampAge = t0 - (Date.parse(j.updatedAt) || 0);
      samples.push({ t: t0, price: j.price, stampAgeSec: stampAge / 1000 });
    } catch (e) {
      samples.push({ t: t0, error: String(e) });
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  const ok = samples.filter((s) => s.price);
  const ages = ok.map((s) => s.stampAgeSec);
  const prices = ok.map((s) => s.price);
  const changes = prices.filter((p, i) => i && p !== prices[i - 1]).length;
  console.log(JSON.stringify({
    samples: ok.length,
    errors: samples.length - ok.length,
    stampAgeSec: { min: Math.min(...ages), max: Math.max(...ages), avg: ages.reduce((a, b) => a + b, 0) / ages.length },
    price: { min: Math.min(...prices), max: Math.max(...prices), distinctValues: new Set(prices).size, changedSamples: changes },
    first: ok[0], last: ok[ok.length - 1],
  }, null, 1));
  try {
    const bin = JSON.parse(await get("https://api.binance.com/api/v3/ticker/price?symbol=PAXGUSDT"));
    console.log("PAXGUSDT cross-check:", bin.price, "vs gold-api:", ok[ok.length - 1].price, "diff%", ((ok[ok.length - 1].price - Number(bin.price)) / Number(bin.price) * 100).toFixed(3));
  } catch (e) { console.log("PAXG check failed:", String(e)); }
})();
