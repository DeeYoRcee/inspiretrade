// P77 — prove Dukascopy serves the exact MISSING days (2026-03-12 …) by
// fetching + decoding real day files with the same format the server uses.
// Mirrors api/quotes.js decodeDukaDay (LZMA bi5, 24-byte records).
const https = require("https");
const lzma = require("/home/z/my-project/InspireTrade/node_modules/lzma-native");
function get(url) {
  return new Promise((res, rej) => {
    https.get(url, { headers: { "User-Agent": "Mozilla/5.0" } }, (r) => {
      if (r.statusCode !== 200) return res(null);
      const chunks = [];
      r.on("data", (c) => chunks.push(c));
      r.on("end", () => res(Buffer.concat(chunks)));
    }).on("error", rej);
  });
}
const DIV = { XAUUSD: 1000, XAGUSD: 1000, EURUSD: 1e5 }["XAUUSD"];
function decode(raw, dayStart) {
  return new Promise((resolve) => {
    lzma.decompress(raw, (result) => {
      const buf = Buffer.isBuffer(result) ? result : Buffer.from(result);
      const out = [];
      for (let off = 0; off + 24 <= buf.length; off += 24) {
        const t = dayStart + buf.readInt32BE(off);
        const o = buf.readInt32BE(off + 4) / DIV;
        const c = buf.readInt32BE(off + 8) / DIV;
        const l = buf.readInt32BE(off + 12) / DIV;
        const h = buf.readInt32BE(off + 16) / DIV;
        const v = buf.readFloatBE(off + 20);
        if (![o, h, l, c].every(Number.isFinite)) continue;
        if (h < Math.max(o, c) || l > Math.min(o, c) || h < l || o <= 0) continue;
        if (t % 60 !== 0) continue;
        out.push({ t, o, h, l, c, v: Math.round(v * 100) / 100 });
      }
      resolve(out);
    });
  });
}
(async () => {
  // missing-gap weekdays: Mar 12 (Thu), Mar 16 (Mon), Nov 21 (Fri, last week)
  const days = [[2026, 2, 12], [2026, 2, 16], [2026, 10, 20], [2026, 10, 24]];
  for (const [y, m, d] of days) {
    const url = `https://datafeed.dukascopy.com/datafeed/XAUUSD/${y}/${String(m + 1).padStart(2, "0")}/${String(d).padStart(2, "0")}/BID_candles_min_1.bi5`;
    const buf = await get(url);
    if (!buf) { console.log(`${y}-${m + 1}-${d}: no file (status != 200)`); continue; }
    const dayStart = Math.floor(Date.UTC(y, m, d) / 1000);
    const bars = await decode(buf, dayStart);
    const hhmm = (t) => new Date(t * 1000).toISOString().slice(11, 16);
    console.log(`${y}-${m + 1}-${d}: ${buf.length}B -> ${bars.length} M1 bars`,
      bars.length ? `first ${hhmm(bars[0].t)} O=${bars[0].o} | last ${hhmm(bars[bars.length - 1].t)} C=${bars[bars.length - 1].c}` : "");
  }
})();
