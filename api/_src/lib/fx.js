/**
 * P136 — live USD→UZS exchange rate for the P2P Credit Card Transfer flow.
 *
 * DISPLAY-ONLY: nothing financial multiplies by this rate — balances,
 * deposits, pricing and credits stay in USD exactly as before. The rate is
 * fetched from public, key-less, VERIFIED sources (in order):
 *   1. open.er-api.com            (exchangerate-api open endpoint)
 *   2. @fawazahmed0/currency-api  (jsDelivr CDN mirror)
 * and cached in RTDB at `fxCache/usdUzs` for one hour. If every source
 * fails, the LAST SUCCESSFULLY RETRIEVED rate is served flagged `stale`
 * (the UI warns loudly); if there is no cache at all this returns null and
 * the UI shows nothing — a rate is NEVER fabricated.
 */
import { rtdb } from "./firebase";
/** re-fetch at most hourly (both sources update at most daily) */
const FX_RATE_TTL = 60 * 60 * 1000;
/** older than this (> one missed daily update) → always flagged stale */
export const FX_STALE_AFTER = 26 * 60 * 60 * 1000;
/** sanity bounds — a source returning garbage never poisons the cache */
const FX_RATE_MIN = 1000;
const FX_RATE_MAX = 1000000;
const FX_TIMEOUT_MS = 2500;
const FX_SOURCES = [
    {
        name: "open.er-api.com",
        url: "https://open.er-api.com/v6/latest/USD",
        parse: (j) => Number(j?.rates?.UZS),
    },
    {
        name: "fawazahmed0/currency-api",
        url: "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json",
        parse: (j) => Number(j?.usd?.uzs),
    },
];
/** per-source fetch with a hard timeout + sanity bounds */
async function fetchFromSource(src) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FX_TIMEOUT_MS);
    try {
        const res = await fetch(src.url, { signal: controller.signal });
        if (!res.ok)
            return null;
        const j = await res.json();
        const rate = src.parse(j);
        if (!Number.isFinite(rate) || rate < FX_RATE_MIN || rate > FX_RATE_MAX)
            return null;
        return rate;
    }
    catch {
        return null;
    }
    finally {
        clearTimeout(timer);
    }
}
let memo = null;
/** the (only) entry point — never throws; null means "show no UZS line" */
export async function getUsdUzsRate() {
    const now = Date.now();
    if (memo && now - memo.at < FX_RATE_TTL && !memo.stale)
        return memo;
    // 1) fresh-enough cached rate wins (RTDB survives cold starts)
    let cached = null;
    try {
        cached = (await rtdb().ref("fxCache/usdUzs").get()).val();
    }
    catch { /* cache is best-effort */ }
    if (cached?.rate && now - Number(cached.at) < FX_RATE_TTL) {
        memo = { rate: Number(cached.rate), at: Number(cached.at), source: String(cached.source || ""), stale: now - Number(cached.at) > FX_STALE_AFTER };
        return memo;
    }
    // 2) refresh from the source chain (first success wins)
    for (const src of FX_SOURCES) {
        const rate = await fetchFromSource(src);
        if (rate === null)
            continue;
        const fresh = { rate, at: now, source: src.name, stale: false };
        memo = fresh;
        try {
            await rtdb().ref("fxCache/usdUzs").set({ rate, at: now, source: src.name });
        }
        catch { /* cache write is best-effort */ }
        return fresh;
    }
    // 3) every source failed — serve the last retrieved rate, clearly stale
    if (cached?.rate) {
        memo = { rate: Number(cached.rate), at: Number(cached.at), source: String(cached.source || ""), stale: true };
        return memo;
    }
    // no cache ever → no display value (NEVER a fabricated rate)
    return null;
}
