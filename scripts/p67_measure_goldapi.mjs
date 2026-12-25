#!/usr/bin/env node
/**
 * PHASE 67 §1/§12 — gold-api provider measurement (honest before/after basis).
 *
 * Polls https://api.gold-api.com/price/XAU once per second for ~2 minutes and
 * records, per sample: price, the provider's own updatedAt stamp age
 * (providerDelaySec), the interval between DISTINCT prices (the provider's
 * real cadence), and failures. Writes JSON to
 * /home/z/my-project/download/P67_goldapi_measurement.json and prints a
 * summary. This is the latency/delay evidence for the phase report — the
 * provider is retained (no approved replacement), so these numbers ARE the
 * documented "after" as well; the phase's responsiveness gains come from
 * the server recorder + tail-read + dedupe changes, not from a provider swap.
 */
const SAMPLES = 120;
const INTERVAL_MS = 1000;
const out = [];
let lastPrice = 0;
let lastChangeAt = 0;
const intervals = [];
const delays = [];
let fails = 0;

for (let i = 0; i < SAMPLES; i++) {
  const t0 = Date.now();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch("https://api.gold-api.com/price/XAU", { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const d = await res.json();
    const price = Number(d?.price);
    const updatedAt = Date.parse(String(d?.updatedAt || "")) || 0;
    if (!Number.isFinite(price) || price <= 0) throw new Error("BAD_PRICE");
    const delaySec = updatedAt ? Math.max(0, (Date.now() - updatedAt) / 1000) : null;
    const ms = Date.now() - t0;
    if (lastPrice && price !== lastPrice && lastChangeAt) intervals.push(t0 - lastChangeAt);
    if (price !== lastPrice) { lastPrice = price; lastChangeAt = t0; }
    if (delaySec != null) delays.push(delaySec);
    out.push({ i, at: new Date(t0).toISOString(), price, providerDelaySec: delaySec == null ? null : Math.round(delaySec * 10) / 10, rttMs: ms });
  } catch (e) {
    fails++;
    out.push({ i, at: new Date(t0).toISOString(), error: String(e?.message || e) });
  }
  await new Promise((r) => setTimeout(r, INTERVAL_MS));
}

const ok = out.filter((s) => s.price != null);
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const p = (arr, q) => { const s = [...arr].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))] : null; };
const summary = {
  provider: "gold-api.com (XAU spot, keyless)",
  samples: SAMPLES,
  okSamples: ok.length,
  fails,
  providerDelaySec: {
    mean: mean(delays) && Math.round(mean(delays) * 10) / 10,
    p50: p(delays, 0.5) != null ? Math.round(p(delays, 0.5) * 10) / 10 : null,
    p90: p(delays, 0.9) != null ? Math.round(p(delays, 0.9) * 10) / 10 : null,
    max: delays.length ? Math.round(Math.max(...delays) * 10) / 10 : null,
  },
  distinctPriceIntervalSec: {
    count: intervals.length,
    mean: mean(intervals) && Math.round(mean(intervals) / 100) / 10,
    p50: p(intervals, 0.5) != null ? Math.round(p(intervals, 0.5) / 100) / 10 : null,
    max: intervals.length ? Math.round(Math.max(...intervals) / 100) / 10 : null,
  },
  httpRttMs: { mean: mean(ok.map((s) => s.rttMs)) && Math.round(mean(ok.map((s) => s.rttMs))), p90: p(ok.map((s) => s.rttMs), 0.9) },
  priceRange: ok.length ? [Math.min(...ok.map((s) => s.price)), Math.max(...ok.map((s) => s.price))] : null,
  note: "providerDelaySec = the provider's own updatedAt stamp age at receipt (honest upstream lag); distinctPriceInterval = how often the published price actually changes (poll cadence ≠ provider cadence)",
};
import { writeFileSync } from "node:fs";
writeFileSync("/home/z/my-project/download/P67_goldapi_measurement.json", JSON.stringify({ summary, samples: out }, null, 1));
console.log(JSON.stringify(summary, null, 1));
