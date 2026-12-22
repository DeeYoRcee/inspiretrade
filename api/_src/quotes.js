/**
 * GET /api/quotes?symbol=EURUSD=X&range=5d&interval=1m
 *
 * Server-side proxy for real (sometimes delayed) market data. Primary source:
 * the public Yahoo Finance chart API — Yahoo blocks browser CORS, so the
 * client cannot call it directly, and provider credentials (TwelveData /
 * AlphaVantage) are not configured in this deployment.
 *
 * Fallback source: stooq.com CSV (free, no key, generous to datacenter IPs).
 * Yahoo regularly rate-limits Vercel serverless IPs (HTTP 429/999), which made
 * every non-crypto instrument fail. When Yahoo errors, we transparently fall
 * back to stooq — same bars shape, marked source:"stooq", delayed:true.
 * Responses are cached at the edge (s-maxage) to keep upstream request volume
 * low and stay inside Vercel Hobby function limits.
 */
import { handle, requireUser, requireAdmin, rtdb } from "./lib/firebase";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
// PHASE 99 — 20s response cache for the Binance futures proxy (bounded)
const binKlineCache = new Map();
/** yahoo symbol → stooq symbol (verified against stooq's CSV endpoints). */
const STOOQ_MAP = {
    "GC=F": "xauusd",
    "SI=F": "xagusd",
    "EURUSD=X": "eurusd",
    "GBPUSD=X": "gbpusd",
    "USDJPY=X": "usdjpy",
    "AUDUSD=X": "audusd",
    "NZDUSD=X": "nzdusd",
    "USDCAD=X": "usdcad",
    "USDCHF=X": "usdchf",
    "^NDX": "^ndq",
    "^DJI": "^dji",
    "^GSPC": "^spx",
    "^GDAXI": "^dax",
    "^FTSE": "^ukx",
};
/**
 * Phase 18: cash-index futures fallback. Yahoo's cash-index intraday feed
 * (^NDX etc.) can serve day-old bars from datacenter IPs while the INDEX
 * FUTURES contracts on the same API stay fresh (verified: ^NDX 944 min vs
 * NQ=F 10 min). A futures contract is a different instrument, so the
 * fallback result carries identity:"futures" and the badge says Futures
 * fallback — never silently mixed into a spot chart.
 */
const INDEX_FUTURES_FALLBACK = {
    "^NDX": "NQ=F",
    "^DJI": "YM=F",
    "^GSPC": "ES=F",
};
const stooqOf = (sym) => STOOQ_MAP[sym] ?? (sym.endsWith("=X") ? sym.slice(0, -2).toLowerCase() : null);
function csvToQuotes(csv) {
    const out = {};
    const lines = csv.trim().split(/\r?\n/);
    for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(",");
        if (cols.length < 7)
            continue;
        const close = Number(cols[6]);
        const open = Number(cols[3]);
        out[cols[0].toLowerCase()] = {
            price: Number.isFinite(close) && close > 0 ? close : null,
            previousClose: Number.isFinite(open) && open > 0 ? open : null,
        };
    }
    return out;
}
/** stooq intraday/daily CSV → bars. Intraday timestamps are German local
 * wall time (CET in winter, CEST in summer) — the offset is resolved per bar
 * date via the Intl timezone DB, never hardcoded (a fixed +1h shifted every
 * candle by one hour across the whole summer half of the year). */
function stooqCsvToBars(csv) {
    const bars = [];
    const lines = csv.trim().split(/\r?\n/);
    // Europe/Berlin UTC offset (ms) at 12:00 UTC of the given date (CET/CEST aware)
    const tzOffsetMs = (dateStr) => {
        try {
            const noonUTC = Date.parse(`${dateStr}T12:00:00Z`);
            const parts = new Intl.DateTimeFormat("en-US", {
                timeZone: "Europe/Berlin", hour12: false,
                year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
            }).formatToParts(new Date(noonUTC));
            const get = (k) => Number(parts.find((p) => p.type === k)?.value ?? 0);
            const asUTC = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
            return asUTC - noonUTC;
        }
        catch {
            return 3600000; // fall back to CET
        }
    };
    for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(",");
        if (cols.length < 5)
            continue;
        const [d, t, o, h, l, c, v] = cols;
        const open = Number(o), high = Number(h), low = Number(l), close = Number(c);
        if (![open, high, low, close].every((x) => Number.isFinite(x) && x > 0))
            continue;
        let time;
        if (t && /^\d{2}:\d{2}$/.test(t)) {
            time = Math.floor((Date.parse(`${d}T${t}:00Z`) - tzOffsetMs(d)) / 1000);
        }
        else {
            time = Math.floor(Date.parse(`${d}T00:00:00Z`) / 1000);
        }
        bars.push({ time, open, high, low, close, volume: Number(v) || 0 });
    }
    return bars;
}
const STOOQ_INTERVAL = { "1m": "5", "5m": "5", "15m": "15", "30m": "30", "1h": "60", "1d": "d" };
const barsCache = new Map();
const batchCache = new Map();
const inflight = new Map();
const BARS_FRESH_MS = 12000; // client polls every 10s → every 2nd poll served from cache
const BARS_STALE_MS = 60000; // beyond this revalidate in place; stale still beats an error
const BATCH_FRESH_MS = 30000;
const BATCH_STALE_MS = 120000;
function pruneCache(cache, staleMs) {
    if (cache.size < 64)
        return;
    const cutoff = Date.now() - staleMs * 2;
    for (const [k, v] of cache)
        if (v.at < cutoff)
            cache.delete(k);
}
// ---- P115-CPU §3c — spot-history tf>60 fold cache --------------------------
// The deep-timeframe spot-history branch reads the FULL spotTicks store and
// runs map/filter/sort/validate/aggregate/repair over up to ~90k rows per
// request. The client's metals deep layer (deepenSpotHistory →
// loadServerAggCached) re-requests it on every load AND every 30s resync, so
// a warm fold cache removes nearly all of that repeated computation. Safety:
// within the TTL the newest minutes may be missing from the cached fold —
// the client merge applies RECORDED data last (P88 later-wins), so the live
// tail and any trading decision never read from this cache; backfill writes
// bump a generation counter so repaired history is served exactly.
const spotFoldCache = new Map();
const SPOT_FOLD_TTL_MS = 300000;
let spotFoldGeneration = 0;
// ---- P115-CPU §3a — tail closed-session filter memo ------------------------
// The live-tail repaint runs filterClosedCandles over the WHOLE bars array on
// every 2s request. The array comes from barsCache — the SAME reference for
// all requests inside one 12s cache generation (the paint path is
// copy-on-write and never mutates it). Memoizing by array identity is then
// exactly equivalent: the filter is a pure function of the array contents.
const closedFilterMemo = new WeakMap();
// ---- P115-CPU §3b — identical-bid recorder dedupe --------------------------
// recordFxLiveBids fires on every 2s chart poll; N concurrent users watching
// the same pair produced N identical RTDB transactions per cache window. The
// TrueFX lib caches quotes for 2s (truefx.ts CACHE_TTL_MS), so every caller
// inside one window folds the SAME bid into the SAME minute bucket — the
// transaction recomputed identical o/h/l/c and only inflated the sample
// counter. Collapsing exact duplicates loses nothing on price; `s` (used as
// display volume) may undercount duplicate ticks of a quiet market.
const lastBidWrite = new Map();
// ---- P115-CPU §7 — atomic backfill cooldown gate ---------------------------
// The cooldown gates were read-then-set: two concurrent requests both read
// the old stamp and BOTH proceeded, multiplying the heaviest backfill work
// (LZMA day-file walks, provider pagination, 2000-key chunked writes). An
// RTDB transaction claims the gate atomically — exactly one concurrent
// caller wins; the rest get the honest cooldown answer. Response shapes are
// unchanged ({ ok:false, reason:"cooldown", retryInSec }).
async function claimBackfillGate(ref, cooldownMs) {
    const nowMs = Date.now();
    const res = await ref.transaction((cur) => {
        const last = Number(cur) || 0;
        if (nowMs - last < cooldownMs)
            return undefined; // abort — keep the current stamp
        return nowMs;
    });
    const committed = res?.committed === true;
    const lastAt = Number(res?.snapshot?.val()) || 0;
    return { ok: committed, lastAt, nowMs };
}
/** Coalesced upstream fetch: one request per key regardless of caller count. */
async function doFetch(cache, key, fetcher) {
    let p = inflight.get(key);
    if (!p) {
        p = (async () => {
            const payload = await fetcher();
            cache.set(key, { at: Date.now(), payload });
            return payload;
        })().finally(() => { inflight.delete(key); });
        inflight.set(key, p);
    }
    return p;
}
/**
 * fresh → serve as-is; stale → serve immediately + background revalidate;
 * miss → fetch (falling back to the last known payload instead of an error
 * when both upstream sources die).
 */
async function cachedPayload(cache, key, freshMs, staleMs, fetcher) {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < freshMs)
        return hit.payload;
    if (hit && Date.now() - hit.at < staleMs) {
        if (!inflight.has(key))
            void doFetch(cache, key, fetcher).catch(() => { });
        pruneCache(cache, staleMs);
        return hit.payload;
    }
    try {
        const payload = await doFetch(cache, key, fetcher);
        pruneCache(cache, staleMs);
        return payload;
    }
    catch (e) {
        if (hit)
            return hit.payload; // old data beats an error state
        throw e;
    }
}
// ---------------------------------------------------------------------------
// Live spot overlay for precious metals (gold / silver).
//
// Yahoo's own chart candles trail 5-15 min behind the market — that is the
// whole "gold chart always lags" complaint. gold-api.com serves a free,
// keyless spot price that (verified live) matches Yahoo's GC=F
// regularMarketPrice to the cent, refreshing within seconds. We paint that
// spot onto the current bar so the tail of the chart is live while older
// bars stay Yahoo's. Fail-open everywhere: if the spot service is down,
// stale, or the interval is unknown, we simply return plain Yahoo data.
// ---------------------------------------------------------------------------
const SPOT_API_MAP = { "GC=F": "XAU", "SI=F": "XAG" };
const SPOT_TTL_MS = 30000; // spot refresh window (gold-api updates every few seconds)
const SPOT_MAX_AGE_MS = 600000; // spot older than 10 min = closed market — never paint it
const spotCache = new Map();
async function fetchSpot(code) {
    const cached = spotCache.get(code);
    if (cached && Date.now() - cached.at < SPOT_TTL_MS)
        return cached.price;
    try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 6000);
        const res = await fetch(`https://api.gold-api.com/price/${code}`, { signal: controller.signal });
        clearTimeout(timer);
        if (!res.ok)
            throw new Error(String(res.status));
        const data = await res.json();
        const price = Number(data?.price);
        const updatedAt = Date.parse(data?.updatedAt || "") || 0;
        if (!Number.isFinite(price) || price <= 0)
            throw new Error("BAD_SPOT");
        if (updatedAt && Date.now() - updatedAt > SPOT_MAX_AGE_MS)
            throw new Error("STALE_SPOT"); // weekend / closed
        spotCache.set(code, { at: Date.now(), price });
        return price;
    }
    catch {
        // P88 — a transient error may fall back to the cached spot ONLY while the
        // cached value itself is within the freshness window; a frozen provider
        // price must not keep painting the forming bucket
        if (cached && Date.now() - cached.at <= SPOT_MAX_AGE_MS)
            return cached.price;
        return null;
    }
}
import { validateBars, alignAndDedupe, spotMergeGuard, bucketStart, minuteIslandFilter, flatShare, repairOutlierExtremes, staleRunFilter, parseShardRow, } from "../../shared/feed-validation";
import { aggregateBars, SPOT_PRICE_BANDS, normalizeDailyAnchors, mergeFxStoreDaily } from "../../shared/terminal";
import { marketHours, filterClosedCandles, closedIntervals } from "../../shared/market-hours";
import { DUKA_MAP, DUKA_METALS, fetchDukaDay, decodeDukaDay } from "./lib/duka";
import { MAX_STAMP_SKEW_SEC, computeBidSpotOffset, MIN_OVERLAP_SAMPLES, healthFromDelay, filterWickOutliers } from "../../shared/spot-recorder-core";
import { runBackfillStep, foldBackfillStep, readRange, coverageReport, writeShards, fetchStooqBars, HIST_STOOQ, HIST_MONTHS_CAP, bumpHistGeneration } from "./lib/hist";
/**
 * TrueFX free real-time feed (Phase 17, moved to lib/truefx.ts in Phase 18) —
 * no key, anonymous CSV, covers the 10 majors live. The lib exposes the
 * genuine BID and ASK plus MID; the CHART paints BID (Dukascopy's free
 * history is BID-side, broker charts plot bid) while execution quotes use
 * MID. Format: PAIR,ts_ms,bigBid,pipsBid,bigAsk,pipsAsk,high,low,open —
 * price = bigFigure concatenated with points ("1.09"+"921" → 1.09921).
 */
import { truefxQuotes } from "./lib/truefx";
const FXLIVE_MAX_AGE_SEC = 3 * 86400;
const fxLiveCache = new Map();
async function fxLiveMinutes(code) {
    const nowMs = Date.now();
    const hit = fxLiveCache.get(code);
    if (hit && nowMs - hit.at < 60000)
        return hit.minutes;
    const minutes = new Map();
    try {
        const snap = await rtdb().ref(`fxLive/${code}`).once("value");
        const obj = snap.val() || {};
        const cutoff = Math.floor(nowMs / 1000) - FXLIVE_MAX_AGE_SEC;
        for (const [k, v] of Object.entries(obj)) {
            const t = Number(k);
            const o = Number(v?.o), h = Number(v?.h), l = Number(v?.l), c = Number(v?.c), s = Number(v?.s || 1);
            if (!Number.isFinite(t) || t < cutoff || t % 60 !== 0)
                continue;
            if (![o, h, l, c].every(Number.isFinite) || o <= 0)
                continue;
            minutes.set(t, { o, h, l, c, s: Number.isFinite(s) ? s : 1 });
        }
    }
    catch { /* RTDB hiccup — the recorder continues with an empty map */ }
    fxLiveCache.set(code, { at: nowMs, minutes });
    return minutes;
}
/** Fold observed TrueFX BIDs into the live-minute recorder (best-effort —
 * a recording failure must never block the market-data response). */
async function recordFxLiveBids(bids, providerTsMs) {
    // P88 — the bucket is resolved PER WRITE (the old pre-loop fetch-time
    // bucket silently folded a boundary-crossing loop into a just-closed
    // minute). A sane TrueFX provider stamp (within MAX_STAMP_SKEW_SEC of the
    // local clock) is the market time and wins; the local clock is the
    // fallback. A resolved bucket older than the PREVIOUS minute can only be
    // a stale buffer replay → dropped (closed-candle immutability).
    const touched = [];
    let latestBucket = Math.floor(Date.now() / 1000 / 60) * 60; // prune anchor
    try {
        for (const [code, bidRaw] of Object.entries(bids)) {
            const bid = Number(bidRaw);
            if (!DUKA_MAP[code] || !(bid > 0))
                continue;
            const nowSec = Math.floor(Date.now() / 1000);
            const nowBucket = Math.floor(nowSec / 60) * 60;
            let t = nowBucket;
            if (providerTsMs && Number.isFinite(providerTsMs) && providerTsMs > 0) {
                const providerAtSec = Math.floor(providerTsMs / 1000);
                const skewed = Math.abs(nowSec - providerAtSec) <= MAX_STAMP_SKEW_SEC;
                if (skewed)
                    t = Math.floor(Math.min(providerAtSec, nowSec + 5) / 60) * 60;
            }
            if (t < nowBucket - 60)
                continue; // late print beyond the provider-lag window — drop
            // Phase 31: gate the RECORDER itself. The batch Market Watch poll
            // called this function with NO market check, so TrueFX's stale
            // weekend BIDs kept folding minute candles all Saturday — 799 closed-
            // session minutes live-verified in fxLive/EURUSD+GBPUSD for Nov 21.
            // Every call site is now safe by construction; crypto never reaches
            // this loop (DUKA_MAP is forex-only) and the NY-wall-clock session
            // engine handles DST on the Fri-close / Sun-open boundaries.
            if (!marketHours(code).open)
                continue;
            // P115-CPU §3b — identical-bid dedupe: every caller within one TrueFX
            // cache window (2s TTL) folds the SAME bid into the SAME bucket, so
            // N concurrent chart polls collapsed into N identical transactions.
            // Skipping an exact duplicate is a no-op for o/h/l/c; only the sample
            // counter stops inflating. A different bid (next cache window) or a
            // new minute bucket always writes.
            const dupKey = `${code}:${t}`;
            const prevWrite = lastBidWrite.get(dupKey);
            if (prevWrite && prevWrite.bid === bid && Date.now() - prevWrite.at < 2100)
                continue;
            lastBidWrite.set(dupKey, { bid, at: Date.now() });
            if (lastBidWrite.size > 128) {
                const cutoff2 = Date.now() - 120000;
                for (const [k, v] of lastBidWrite)
                    if (v.at < cutoff2)
                        lastBidWrite.delete(k);
            }
            // Phase 23 BUG-3: merge against the REMOTE minute via a transaction —
            // concurrent instances all fold their extremes in, nobody's write can
            // erase another's high/low.
            await rtdb().ref(`fxLive/${code}/${t}`).transaction((cur) => {
                const o = Number(cur?.o), h = Number(cur?.h), l = Number(cur?.l), s = Number(cur?.s || 1);
                if (cur && [o, h, l, Number(cur.c)].every(Number.isFinite) && o > 0) {
                    return { o, c: bid, h: Math.max(h, bid), l: Math.min(l, bid), s: s + 1 };
                }
                return { o: bid, c: bid, h: bid, l: bid, s: 1 };
            });
            touched.push(code);
            latestBucket = t;
            // best-effort local-cache sync so reads within the 60s TTL see it too
            try {
                const minutes = await fxLiveMinutes(code);
                const ex = minutes.get(t);
                const merged = ex
                    ? { o: ex.o, c: bid, h: Math.max(ex.h, bid), l: Math.min(ex.l, bid), s: ex.s + 1 }
                    : { o: bid, c: bid, h: bid, l: bid, s: 1 };
                minutes.set(t, merged);
            }
            catch { /* cache is best-effort */ }
        }
        // occasional lazy prune — the recorder only ever reads the last 3 days
        if (touched.length && Math.random() < 0.05) {
            const cutoff = String(latestBucket - FXLIVE_MAX_AGE_SEC);
            for (const code of touched) {
                void rtdb().ref(`fxLive/${code}`).orderByKey().endAt(cutoff).limitToFirst(2000).remove().catch(() => { });
            }
        }
    }
    catch { /* recording is best-effort */ }
}
const INTERVAL_SECONDS = {
    "1m": 60, "2m": 120, "3m": 180, "5m": 300, "15m": 900, "30m": 1800,
    "60m": 3600, "1h": 3600, "90m": 5400, "1d": 86400,
};
/** Paint the live spot onto the current bar: update the open bucket in place,
 * or open the next bucket (open = previous close — the candle body stays
 * continuous, no seam jump even if the basis moves).
 *
 * Phase 10 guards (root cause of the "thin last candles + abnormally long
 * wicks" defect): Yahoo's REST history can lag minutes behind — painting the
 * CURRENT spot bucket then fabricated a bar spanning |spot − delayed close|
 * (giant wick) plus a run of empty buckets on the time axis. We now refuse
 * to paint unless the history is at most ONE bucket behind, and reject spot
 * outliers (|spot/lastClose − 1| > 2% — corrupted tick; metals cannot move
 * 2% inside one candle). Genuine prices are never modified. */
export function mergeSpotBars(bars, spot, interval) {
    const sec = INTERVAL_SECONDS[interval];
    if (!sec)
        return false;
    const guard = spotMergeGuard(bars, spot, { sec });
    if (!guard.ok)
        return false;
    const now = Math.floor(Date.now() / 1000);
    const bucket = bucketStart(now, sec);
    const last = bars[bars.length - 1];
    if (last.time === bucket) {
        last.close = spot;
        if (spot > last.high)
            last.high = spot;
        if (spot < last.low)
            last.low = spot;
        return true;
    }
    if (bucket > last.time) {
        bars.push({ time: bucket, open: last.close, high: Math.max(last.close, spot), low: Math.min(last.close, spot), close: spot, volume: 0 });
        return true;
    }
    return false; // spot bucket precedes the last bar (clock skew) — leave bars untouched
}
// ---- Twelve Data shared budget (Phase 16c) ---------------------------------
// The repo is public — the key lives only in RTDB config/providerKeys/
// twelvedata or the TWELVE_DATA_API_KEY env var. A daily RTDB counter keeps
// the free tier (8 req/min, 800 credits/day) from being drained by history
// fallbacks and backfills; both spend from the same daily budget.
const TD_DAILY_BUDGET = 260;
const tdDayRef = () => rtdb().ref(`config/tdUsage/${new Date().toISOString().slice(0, 10)}`);
const tdSpend = async (n = 1) => {
    try {
        await tdDayRef().transaction((cur) => Number(cur || 0) + n);
    }
    catch { /* budget tracking is best-effort */ }
};
const tdKey = async () => {
    const env = String(process.env.TWELVE_DATA_API_KEY || "");
    if (/^[a-f0-9]{32}$/i.test(env))
        return env;
    const stored = String((await rtdb().ref("config/providerKeys/twelvedata").once("value")).val() || "");
    return /^[a-f0-9]{32}$/i.test(stored) ? stored : "";
};
// P115-CPU §6 — the handler body is a named const so the consolidated
// snapshot-daily action can re-enter the SAME per-symbol code path
// in-process (identical caches, provider precedence and payloads) instead
// of the client firing one Vercel invocation per instrument.
const quotesHandler = async (req, res) => {
    await requireUser(req);
    const url = new URL(req.url || "/", "http://localhost");
    const batch = (url.searchParams.get("symbols") || "").trim();
    let symbols = (url.searchParams.get("symbol") || "").trim();
    // Phase 17: the catalog's yahoo identifiers carry an "=X" suffix for forex
    // (EURUSD=X) — the Dukascopy/TrueFX/TD integrations key on the bare code,
    // so normalize once at the front door. Yahoo itself accepts both spellings.
    const bareCode = symbols.replace(/=X$/i, "");
    const range = (url.searchParams.get("range") || "5d").trim();
    const interval = (url.searchParams.get("interval") || "1m").trim();
    // Optional arbitrary epoch window (replay/backtest history loader). Accepts
    // seconds or milliseconds; Yahoo's chart API takes seconds.
    const toSec = (v) => {
        if (!v)
            return null;
        const n = Number(v);
        if (!Number.isFinite(n) || n <= 0)
            return null;
        return Math.floor(n > 1e11 ? n / 1000 : n);
    };
    const period1 = toSec(url.searchParams.get("period1"));
    const period2 = toSec(url.searchParams.get("period2"));
    const periodMode = period1 != null && period2 != null && period2 > period1;
    // ---- Phase 16: self-recorded spot candles (XAU / XAG) ------------------
    // There is no free keyless provider of genuine XAUUSD-SPOT 1m OHLC history
    // (Yahoo spot symbols are delisted, stooq sits behind a browser PoW
    // challenge, institutional feeds need credentials), and Yahoo's GC=F is a
    // COMEX futures contract — a DIFFERENT instrument that must never be mixed
    // into a spot chart. Instead the terminal records its own real spot
    // candles: every 1s gold-api tick observed by any client is folded into a
    // minute candle and merged here (o=earliest, c=latest, h/l envelope,
    // samples=max). Gaps stay gaps — nothing is fabricated.
    const action = (url.searchParams.get("action") || "").trim();
    // ---- PHASE 99 — Binance USDⓈ-M futures proxy (XAUUSDT Perpetual) ------
    // The chart reads fapi.binance.com DIRECTLY from the browser; this cached
    // proxy is the fallback for networks/regions that cannot reach fapi.
    // Public market data only, no keys, no trading. Hardened: the symbol is
    // pinned to XAUUSDT, intervals whitelisted, limit clamped to 1500, the
    // route sits behind requireUser, responses cache 20s, and 418/429 replies
    // get exactly one backoff retry before an honest ok:false.
    const BIN_FAPI = "https://fapi.binance.com";
    const binFetch = async (path, tries = 2) => {
        let lastErr;
        for (let i = 0; i < tries; i++) {
            try {
                const ctrl = new AbortController();
                const timer = setTimeout(() => ctrl.abort(), 8000);
                try {
                    const r = await fetch(`${BIN_FAPI}${path}`, { signal: ctrl.signal });
                    if (!r.ok)
                        throw new Error(`fapi ${r.status}`);
                    return await r.json();
                }
                finally {
                    clearTimeout(timer);
                }
            }
            catch (e) {
                lastErr = e;
                const st = String(e?.message || e);
                if (!st.includes("418") && !st.includes("429"))
                    break; // backoff only on rate/abuse replies
                await new Promise((r2) => setTimeout(r2, 1500 * (i + 1)));
            }
        }
        throw lastErr ?? new Error("fapi unreachable");
    };
    if (action === "bin-klines") {
        const sym = /^XAUUSDT$/i.test(url.searchParams.get("symbol") || "") ? "XAUUSDT" : null;
        const iv = url.searchParams.get("interval") || "1m";
        const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 500, 1), 1500);
        // P99.1 FIX — the client paginates with endTime in MILLISECONDS (Binance
        // klines take ms). The old toSec() mangled it to seconds → every proxied
        // scroll-back page came back empty. Accept ms epoch only.
        const rawEnd = Number(url.searchParams.get("endTime"));
        const endMs = Number.isFinite(rawEnd) && rawEnd > 1e11 ? rawEnd : 0;
        if (!sym || !["1m", "3m", "5m", "15m", "30m", "1h", "2h", "4h", "1d", "1w", "1M"].includes(iv)) {
            return res.json({ ok: false, error: "bad symbol/interval" });
        }
        const key = `${sym}:${iv}:${limit}:${endMs ?? 0}:${Math.floor(Date.now() / 20000)}`;
        const hit = binKlineCache.get(key);
        if (hit)
            return res.json(hit.body);
        try {
            const klines = await binFetch(`/fapi/v1/klines?symbol=${sym}&interval=${iv}&limit=${limit}${endMs ? `&endTime=${endMs}` : ""}`);
            const body = { ok: true, klines };
            if (binKlineCache.size > 400)
                binKlineCache.clear();
            binKlineCache.set(key, { at: Date.now(), body });
            return res.json(body);
        }
        catch (e) {
            return res.json({ ok: false, error: String(e?.message || e).slice(0, 120) });
        }
    }
    if (action === "bin-ticker24") {
        const sym = /^XAUUSDT$/i.test(url.searchParams.get("symbol") || "") ? "XAUUSDT" : null;
        if (!sym)
            return res.json({ ok: false, error: "bad symbol" });
        try {
            return res.json({ ok: true, ticker: await binFetch(`/fapi/v1/ticker/24hr?symbol=${sym}`) });
        }
        catch (e) {
            return res.json({ ok: false, error: String(e?.message || e).slice(0, 120) });
        }
    }
    if (action === "spot-history") {
        const code = (url.searchParams.get("code") || "XAU").toUpperCase() === "XAG" ? "XAG" : "XAU";
        const now = Math.floor(Date.now() / 1000);
        // PHASE 67 §8 (MEDIUM-10) — tail reads: the resync path only needs the
        // newest minutes, but the old code read the ENTIRE store (up to ~90k
        // keys / 65 days) on every 30s poll. `from=<epoch sec>` serves only the
        // rows at/after that minute via an ordered RTDB query — the caller
        // merges them into its cached full window (client serverSpotCache).
        // Omitted → full store (first load / deep refresh, unchanged contract).
        const fromParam = toSec(url.searchParams.get("from"));
        const snap = fromParam != null
            ? await rtdb().ref(`spotTicks/${code}`).orderByKey().startAt(String(fromParam)).once("value")
            : await rtdb().ref(`spotTicks/${code}`).once("value");
        const obj = snap.val() || {};
        // Phase 23: the old 8-day floor hid even the deep TwelveData bars. The
        // 30-day floor that replaced it became the NEW "history starts Oct 22"
        // wall (Phase 28): now−30d landed exactly on the recording start and the
        // client refused everything older. Phase 28 contract:
        //   tf=60 (default, backward compatible) → minute grain, last 65 days
        //     (the Twelve Data backfill depth — the honest store window);
        //   tf>60 → server folds the FULL store (no floor: retention is the
        //     store's own start) up to the requested bucket and serves ≤4000
        //     bars — deep hourly/daily history in one small payload.
        const tfSec = Math.max(60, Math.min(2592000, Math.floor(Number(url.searchParams.get("tf")) || 60)));
        const minT = tfSec > 60 ? 0 : now - 65 * 86400;
        let rawCandles = Object.entries(obj)
            .map(([t, c]) => ({ t: Number(t), o: Number(c?.o), h: Number(c?.h), l: Number(c?.l), c: Number(c?.c), s: Number(c?.s || 0), time: Number(t) }))
            .filter((c) => Number.isFinite(c.t) && Number.isFinite(c.o) && c.t >= minT && c.t <= now)
            .sort((a, b) => a.t - b.t);
        // Phase 28 §3/§6: closed-session (weekend) candles are provably false —
        // drop them BEFORE validation/aggregation so no timeframe fold can
        // inherit a false weekend sample. Historical corrections to genuine
        // open-session candles are unaffected.
        rawCandles = filterClosedCandles(code === "XAU" ? "XAUUSD" : "XAGUSD", rawCandles);
        // P90 — wick-sanity: rows whose wick towers over the local neighbourhood
        // are poisoned (off-level provider episodes folded mid-minute) and are
        // dropped before validation/aggregation, so no timeframe fold inherits one
        rawCandles = filterWickOutliers(rawCandles.map((c) => ({ t: c.t, o: c.o, h: c.h, l: c.l, c: c.c, s: c.s })))
            .map((c) => ({ ...c, time: c.t }));
        const checked = validateBars(rawCandles.map((c) => ({ time: c.t, open: c.o, high: c.h, low: c.l, close: c.c, volume: c.s })));
        if (tfSec > 60) {
            // P115-CPU §3c — warm fold: full-store folds are recomputed at most
            // once per TTL per (code, tf); everything in between is served from
            // the cached array. Only the FULL-store path caches (tail reads with
            // from= never enter this branch from the client deep layer).
            if (fromParam == null) {
                const hit = spotFoldCache.get(`${code}:${tfSec}`);
                if (hit && hit.generation === spotFoldGeneration && Date.now() - hit.at < SPOT_FOLD_TTL_MS) {
                    return res.json({ ok: true, code, tf: tfSec, bars: hit.bars, count: hit.bars.length, tail: false });
                }
            }
            const agg = aggregateBars(checked.bars, tfSec / 60);
            const bars = repairOutlierExtremes(agg.slice(-4000)).bars;
            if (fromParam == null) {
                spotFoldCache.set(`${code}:${tfSec}`, { at: Date.now(), generation: spotFoldGeneration, bars });
                if (spotFoldCache.size > 16) {
                    const oldest = [...spotFoldCache.entries()].sort((a, b) => a[1].at - b[1].at)[0];
                    if (oldest)
                        spotFoldCache.delete(oldest[0]);
                }
            }
            return res.json({ ok: true, code, tf: tfSec, bars, count: bars.length, tail: fromParam != null });
        }
        const candles = checked.bars
            .map((b) => ({ t: b.time, o: b.open, h: b.high, l: b.low, c: b.close, s: Number(b.volume || 0) }));
        return res.json({ ok: true, code, tf: tfSec, candles, tail: fromParam != null });
    }
    // ---- PHASE 67 §7 — provider diagnostics / feed-status --------------------
    // One authed action that answers "how trustworthy is the XAUUSD pipeline
    // right now": recorder freshness (server-side chain), the newest store
    // minutes vs the OPEN-session expectation (honest missing-candle count),
    // the MEASURED Duka-BID↔gold-api-spot boundary offset (real overlapping
    // minutes only — never a guessed constant), and the Twelve Data budget
    // state. No secrets are ever included. The frontend maps this onto the
    // LIVE / DELAYED / STALE / PROVIDER-ERROR / HISTORICAL badge states.
    if (action === "feed-status") {
        const codes = ["XAU", "XAG"];
        const now = Math.floor(Date.now() / 1000);
        const out = {};
        const { recorderDiag } = await import("./lib/spot-recorder");
        const rec = await recorderDiag(codes);
        for (const code of codes) {
            const symbol = code === "XAU" ? "XAUUSD" : "XAGUSD";
            // newest minutes — an ORDERED tail read (≤120 keys), never the full store
            const tailSnap = await rtdb().ref(`spotTicks/${code}`)
                .orderByKey().limitToLast(120).once("value");
            const obj = tailSnap.val() || {};
            const minutes = Object.entries(obj)
                .map(([t, c]) => ({ t: Number(t), o: Number(c?.o), h: Number(c?.h), l: Number(c?.l), c: Number(c?.c), s: Number(c?.s || 0) }))
                .filter((c) => Number.isFinite(c.t) && Number.isFinite(c.o))
                .sort((a, b) => a.t - b.t);
            const newestMin = minutes.length ? minutes[minutes.length - 1].t : 0;
            // missing OPEN-SESSION minutes in the last 2h (closed sessions are
            // honest gaps and are excluded by the DST-aware engine — the old
            // fixed-UTC estimate miscounted across DST boundaries)
            let missing = 0;
            const windowFrom = now - 2 * 3600;
            if (minutes.length) {
                const ivs = closedIntervals(symbol, windowFrom - 86400, now);
                const closedAt = (t) => {
                    for (const iv of ivs) {
                        if (t >= iv.from && t < iv.to)
                            return true;
                        if (iv.from > t)
                            break;
                    }
                    return false;
                };
                const have = new Set(minutes.map((m) => m.t));
                for (let t = Math.floor(windowFrom / 60) * 60; t <= now - 60; t += 60) {
                    if (!closedAt(t) && !have.has(t))
                        missing++;
                }
            }
            out[code] = {
                symbol,
                recorder: rec[code] ? {
                    lastOkAt: Number(rec[code]?.lastOkAt || 0),
                    price: Number(rec[code]?.price || 0) || null,
                    providerDelaySec: rec[code]?.providerDelaySec != null ? Number(rec[code].providerDelaySec) : null,
                    fails: Number(rec[code]?.fails || 0),
                    lastError: rec[code]?.lastError || null,
                } : null,
                store: {
                    newestMinute: newestMin,
                    ageSec: newestMin ? Math.max(0, now - newestMin - 60) : null,
                    minutesInTail: minutes.length,
                    missingOpenSessionMinutes2h: missing,
                },
            };
        }
        // ---- measured BID↔spot boundary offset (PHASE 67 §2) -----------------
        // Where the deep Dukascopy BID shard window and the recorded spot store
        // OVERLAP in time, the mean close difference is the honest boundary
        // number. Read cost is bounded: only the newest shard day(s) that touch
        // the store's first day are opened (≤2 blob reads per code), and the
        // result is cached in RTDB for 6h (the measurement is recomputed on a
        // schedule, not per chart poll).
        const offsets = {};
        for (const symbol of ["XAUUSD", "XAGUSD"]) {
            const code = symbol === "XAUUSD" ? "XAU" : "XAG";
            try {
                const cacheRef = rtdb().ref(`diag/spotOffset/${symbol}`);
                const cached = (await cacheRef.once("value")).val();
                if (cached && now - Number(cached.at || 0) < 6 * 3600) {
                    offsets[symbol] = cached;
                    continue;
                }
                const firstMinSnap = await rtdb().ref(`spotTicks/${code}`)
                    .orderByKey().limitToFirst(1).once("value");
                const firstKey = Object.keys(firstMinSnap.val() || {})[0];
                if (!firstKey) {
                    offsets[symbol] = null;
                    continue;
                }
                // the store's earliest day ± the shard publication boundary
                const dayStart = Math.floor(Number(firstKey) / 86400) * 86400;
                const dayIso = new Date(dayStart * 1000).toISOString().slice(0, 10);
                const blob = (await rtdb().ref(`hist/${symbol}/1m/${dayIso}`).once("value")).val();
                if (typeof blob !== "string" || !blob) {
                    offsets[symbol] = null;
                    continue;
                }
                const rows = blob.split("|").map((r) => parseShardRow(r)).filter((a) => !!a);
                const byT = new Map();
                for (const a of rows)
                    byT.set(a[0], a[4]); // a[0]=time, a[4]=close
                const firstT = Number(firstKey);
                const overlap = Object.entries((await rtdb().ref(`spotTicks/${code}`)
                    .orderByKey().startAt(String(firstT)).endAt(String(firstT + 86400)).once("value")).val() || {})
                    .map(([t, c]) => ({ t: Number(t), c: Number(c?.c) }));
                const samples = overlap
                    .filter((r) => byT.has(r.t) && r.c > 0)
                    .map((r) => ({ spotClose: r.c, bidClose: byT.get(r.t) }));
                const off = computeBidSpotOffset(samples);
                const payload = off
                    ? { ...off, day: dayIso, at: now, note: "mean(spotClose − dukaBidClose) over genuine overlapping minutes — boundary disclosure, never applied to prices" }
                    : { n: samples.length, day: dayIso, at: now, note: `insufficient overlap (${samples.length} < ${MIN_OVERLAP_SAMPLES}) — no offset number is reported` };
                await cacheRef.set(payload);
                offsets[symbol] = payload;
            }
            catch {
                offsets[symbol] = null;
            }
        }
        const tdUsed = Number((await tdDayRef().once("value")).val() || 0);
        return res.json({
            ok: true,
            at: now,
            metals: out,
            offset: offsets,
            twelvedata: { used: tdUsed, budget: TD_DAILY_BUDGET },
            providers: {
                spot: "gold-api.com (keyless, spot, provider-stamped)",
                deepHistory: "Dukascopy BID 1m shards + stooq spot daily + TwelveData (budgeted)",
                note: "sources are disclosed, never welded silently — see offset/delay fields",
            },
        });
    }
    if (action === "spot-record" && req.method === "POST") {
        const raw = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
        const records = Array.isArray(raw?.records) ? raw.records.slice(0, 4) : [];
        const now = Math.floor(Date.now() / 1000);
        const minuteNow = Math.floor(now / 60) * 60;
        let accepted = 0;
        for (const rec of records) {
            const code = rec?.code === "XAG" ? "XAG" : rec?.code === "XAU" ? "XAU" : null;
            if (!code)
                continue;
            // Phase 26 §S4: identity price-band — the recorded-store write path was
            // the only ingest without one (a $0.01 "gold" candle poisoned the chart).
            const [loBand, hiBand] = SPOT_PRICE_BANDS[code];
            // Phase 28 §3: session gate at the WRITE door — a candle whose open
            // timestamp falls in a closed FX/metals session (weekend) is provably
            // false and is never merged into spotTicks, no matter which client
            // version sends it. Crypto is exempt via its empty closed-interval list.
            const recSymbol = code === "XAU" ? "XAUUSD" : "XAGUSD";
            const recIntervals = closedIntervals(recSymbol, now - 8 * 86400, minuteNow);
            const closedAtRec = (t) => {
                let lo = 0, hi = recIntervals.length - 1;
                while (lo <= hi) {
                    const mid = (lo + hi) >> 1;
                    const iv = recIntervals[mid];
                    if (t < iv.from)
                        hi = mid - 1;
                    else if (t >= iv.to)
                        lo = mid + 1;
                    else
                        return true;
                }
                return false;
            };
            const incoming = (Array.isArray(rec?.candles) ? rec.candles.slice(0, 40) : [])
                .map((c) => ({ t: Number(c?.t), o: Number(c?.o), h: Number(c?.h), l: Number(c?.l), c: Number(c?.c), s: Number(c?.s || 1) }))
                .filter((c) => {
                // same validity rules as the client (shared/spot-tail logic, inlined
                // for the bundled function): aligned, sane envelope, ≤ 8 days old
                if (!Number.isFinite(c.t) || c.t % 60 !== 0 || c.t > minuteNow || c.t < now - 8 * 86400)
                    return false;
                if (closedAtRec(c.t))
                    return false; // Phase 28 §3: closed session — reject
                if (![c.o, c.h, c.l, c.c].every((v) => Number.isFinite(v) && v > 0))
                    return false;
                if (c.h < Math.max(c.o, c.c) || c.l > Math.min(c.o, c.c) || c.h < c.l)
                    return false;
                // P88 — the band now covers H/L too: a candle with o/c in band and
                // a 1e9 wick used to sail straight into the shared store
                if (c.o < loBand || c.o > hiBand || c.c < loBand || c.c > hiBand)
                    return false;
                if (c.h > hiBand || c.l < loBand)
                    return false;
                if (!Number.isFinite(c.s) || c.s < 1 || c.s > 60)
                    return false;
                return true;
            });
            if (!incoming.length)
                continue;
            // P88 — CLOSED-CANDLE IMMUTABILITY: a client buffer may only feed the
            // FORMING minute. The old path accepted candles up to 8 days old and
            // blind-updated the stored close — a delayed/replayed buffer rewrote
            // candles the server recorder had already finalized (quote-back), and
            // the read-then-update race let two instances erase each other's
            // extremes. Offline history stays the recorder's and backfill's job —
            // those are the controlled correction paths.
            const fresh = incoming.filter((c) => c.t >= minuteNow);
            if (!fresh.length)
                continue;
            for (const inc of fresh) {
                // per-minute RTDB transaction: concurrent folds merge their envelopes,
                // nobody's write can erase another's high/low/close (same semantics as
                // the server recorder's foldSample). The stored candle holds the
                // earlier open, the incoming one the newest close; a PROVIDER bar
                // (s = 0 — genuine Twelve Data minute OHLC) is not degraded by a
                // 1-2 sample recorded dot: only its envelope expands.
                const tx = await rtdb().ref(`spotTicks/${code}/${inc.t}`).transaction((cur) => {
                    const exO = Number(cur?.o), exH = Number(cur?.h), exL = Number(cur?.l), exC = Number(cur?.c), exS = Number(cur?.s || 0);
                    if (cur && [exO, exH, exL, exC].every(Number.isFinite) && exO > 0) {
                        return exS === 0 && inc.s < 3
                            ? { o: exO, c: exC, h: Math.max(inc.h, exH), l: Math.min(inc.l, exL), s: Math.max(inc.s, exS) }
                            : { o: exO, c: inc.c, h: Math.max(inc.h, exH), l: Math.min(inc.l, exL), s: Math.max(inc.s, exS) };
                    }
                    return { o: inc.o, h: inc.h, l: inc.l, c: inc.c, s: inc.s };
                });
                if (tx.committed)
                    accepted += 1;
            }
        }
        return res.json({ ok: true, accepted });
    }
    // ---- Twelve Data spot backfill (Phase 16) -------------------------------
    // The repo is PUBLIC, so the provider key must never be committed. It lives
    // server-side only: RTDB `config/providerKeys/twelvedata` (written by an
    // admin via set-provider-key) or the TWELVE_DATA_API_KEY env var. A caller
    // may also pass the key for a single call (transit over HTTPS, not stored
    // unless the caller is an admin and store=true).
    if (action === "set-provider-key" && req.method === "POST") {
        const adminUser = await requireAdmin(req);
        const raw = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
        const key = String(raw?.key || "").trim();
        if (!/^[a-f0-9]{32}$/i.test(key))
            return res.status(400).json({ ok: false, error: "BAD_KEY" });
        await rtdb().ref("config/providerKeys/twelvedata").set(key);
        return res.json({ ok: true, stored: true });
    }
    if (action === "backfill-spot" && req.method === "POST") {
        const raw = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
        const code = raw?.code === "XAG" ? "XAG" : "XAU";
        const pages = Math.min(Math.max(Number(raw?.pages) || 8, 1), 8); // TD free tier: 8 req/min
        // resolve the key: explicit (this call only) → stored config → env
        let key = /^[a-f0-9]{32}$/i.test(String(raw?.key || "")) ? String(raw.key) : "";
        if (!key) {
            key = String((await rtdb().ref("config/providerKeys/twelvedata").once("value")).val() || "");
            if (!key)
                key = String(process.env.TWELVE_DATA_API_KEY || "");
        }
        if (!/^[a-f0-9]{32}$/i.test(key))
            return res.json({ ok: false, reason: "no-key" });
        // store only on an explicit admin request — never persist caller-supplied keys silently
        if (raw?.store === true) {
            try {
                await requireAdmin(req);
                if (/^[a-f0-9]{32}$/i.test(String(raw?.key || "")))
                    await rtdb().ref("config/providerKeys/twelvedata").set(String(raw.key));
            }
            catch { /* non-admin: key is used for this call only */ }
        }
        // cooldown: one backfill per code per 2 min (protects the 8 req/min budget)
        // P115-CPU — atomic claim: concurrent callers can no longer both pass.
        const gateRef = rtdb().ref(`config/backfillAt/${code}`);
        const gate = await claimBackfillGate(gateRef, 120000);
        if (!gate.ok) {
            const waitMs = Math.max(1, 120000 - (Date.now() - gate.lastAt));
            return res.json({ ok: false, reason: "cooldown", retryInSec: Math.ceil(waitMs / 1000) });
        }
        const symbol = code === "XAG" ? "XAG/USD" : "XAU/USD";
        const used = Number((await tdDayRef().once("value")).val() || 0);
        if (used >= TD_DAILY_BUDGET)
            return res.json({ ok: false, reason: "td-budget-exhausted" });
        const nowSec = Math.floor(Date.now() / 1000);
        const minuteNow = Math.floor(nowSec / 60) * 60;
        const oldestAllowed = nowSec - 60 * 86400; // 60 days of 1m is plenty for M1→D1
        const [loPrice, hiPrice] = SPOT_PRICE_BANDS[code] ?? [100, 20000]; // price-band identity
        // existing minutes with self-recorded ticks (s ≥ 1) WIN over provider bars
        const recordedSnap = await rtdb().ref(`spotTicks/${code}`).once("value");
        const recorded = recordedSnap.val() || {};
        // Phase 20.4 — seam protection. gold-api's live feed lags ~16-30s
        // (measured 2026-11-19), but TD's own newest 1m bar can lag by minutes on
        // the free tier. A provider bar for a minute the recorder never observed,
        // landing right next to the live candle, renders minutes-old prices as if
        // current — the user sees the chart tail "3-4 candles behind" the real
        // market (TradingView). Rule: when TD's newest bar is stale (>2 min old)
        // AND the recorder's own freshest observation is recent (≤15 min — the
        // seam zone), provider bars NEWER than that observation are dropped and
        // the seam stays a short honest gap; the live 1s tail continues fresh.
        // When TD is fresh, or the recorder is long absent (tab closed for
        // hours), the provider fills the seam normally — continuity beats a
        // giant hole.
        let lastRecordedMin = null;
        for (const k of Object.keys(recorded)) {
            const t = Number(k);
            if (Number.isFinite(t) && Number(recorded[k]?.s || 0) >= 1 && (lastRecordedMin == null || t > lastRecordedMin))
                lastRecordedMin = t;
        }
        let newestTdSeen = 0;
        let seamCap = null;
        let written = 0;
        let oldest = null;
        let endDate = "";
        for (let p = 0; p < pages; p++) {
            const qs = new URLSearchParams({ symbol, interval: "1min", outputsize: "5000", timezone: "UTC", apikey: key });
            if (endDate)
                qs.set("end_date", endDate);
            let d = null;
            try {
                const controller = new AbortController();
                const timer = setTimeout(() => controller.abort(), 15000);
                const r = await fetch(`https://api.twelvedata.com/time_series?${qs.toString()}`, { signal: controller.signal });
                clearTimeout(timer);
                d = await r.json();
                await tdSpend(1);
            }
            catch {
                break;
            }
            const values = Array.isArray(d?.values) ? d.values : [];
            if (!values.length)
                break;
            const valid = [];
            for (const v of values) {
                // datetime "YYYY-MM-DD HH:MM:SS" in UTC (timezone=UTC param)
                const t = Math.floor(Date.parse(String(v?.datetime || "").replace(" ", "T") + "Z") / 1000);
                const o = Number(v?.open), h = Number(v?.high), l = Number(v?.low), c = Number(v?.close);
                if (!Number.isFinite(t) || t % 60 !== 0 || t > minuteNow || t < oldestAllowed)
                    continue;
                if (![o, h, l, c].every((x) => Number.isFinite(x) && x > 0))
                    continue;
                if (h < Math.max(o, c) || l > Math.min(o, c) || h < l)
                    continue;
                if (o < loPrice || o > hiPrice)
                    continue;
                if (t > newestTdSeen)
                    newestTdSeen = t;
                valid.push({ t, o, h, l, c });
            }
            if (seamCap == null && valid.length) {
                const tdDelayed = minuteNow - newestTdSeen > 120;
                seamCap = tdDelayed && lastRecordedMin != null && minuteNow - lastRecordedMin <= 15 * 60 ? lastRecordedMin : null;
            }
            const update = {};
            for (const b of valid) {
                if (seamCap != null && b.t > seamCap)
                    continue; // seam protection (above)
                const t = b.t, o = b.o, h = b.h, l = b.l, c = b.c;
                const existing = recorded[String(t)];
                if (!existing) {
                    // no self-recorded observation for this minute → genuine provider OHLC
                    update[String(t)] = { o, h, l, c, s: 0 };
                }
                else if (Number(existing.s || 0) > 2 &&
                    (Math.abs(c / Number(existing.c) - 1) > 0.02 || Math.abs(Number(existing.o) / c - 1) > 0.02)) {
                    // Phase 20.3: the recorded bar DISAGREES with the provider's real
                    // minute by >2% — a stuck-price glitch (gold-api served a stale
                    // price stamped fresh for hours on 2026-11-19; envelope-expanding
                    // such bars kept the corruption alive). The provider's genuine
                    // minute OHLC replaces the corrupted observations; the sample count
                    // survives so the volume block keeps its honest meaning.
                    update[String(t)] = { o, h, l, c, s: Number(existing.s || 1) };
                }
                else if (Number(existing.s || 0) <= 2) {
                    // sparse recorded bar (1-2 observed samples ≈ a dot): replace the
                    // sampled OHLC with the provider's genuine minute OHLC, but the
                    // observed price is still real — keep it inside the envelope
                    update[String(t)] = { o, h: Math.max(h, Number(existing.h) || h), l: Math.min(l, Number(existing.l) || l), c, s: Number(existing.s || 1) };
                }
                else if (Number(existing.h) < h || Number(existing.l) > l) {
                    // well-recorded bar (s ≥ 3, price-consistent): the observations are
                    // real, but the provider sees intra-minute extremes a 1s poll can
                    // miss — expand the envelope only; observed open/close stay untouched
                    update[String(t)] = {
                        o: Number(existing.o), c: Number(existing.c), s: Number(existing.s || 1),
                        h: Math.max(Number(existing.h) || h, h), l: Math.min(Number(existing.l) || l, l),
                    };
                }
                // else: recorded envelope already covers the provider bar — keep it
                if (oldest == null || t < oldest)
                    oldest = t;
            }
            if (Object.keys(update).length) {
                const entries = Object.entries(update);
                const ref = rtdb().ref(`spotTicks/${code}`);
                for (let i = 0; i < entries.length; i += 2000) {
                    await ref.update(Object.fromEntries(entries.slice(i, i + 2000)));
                }
                written += entries.length;
                // P115-CPU — bulk provider rows invalidate the deep-fold cache so
                // repaired history is served exactly on the next request.
                spotFoldGeneration++;
            }
            if (values.length < 5000)
                break; // provider history exhausted
            endDate = String(values[values.length - 1].datetime); // walk further back
            await new Promise((r) => setTimeout(r, 250)); // stay inside 8 req/min
        }
        return res.json({ ok: true, code, written, oldest });
    }
    // ---- Dukascopy deep forex backfill (Phase 17) ----------------------------
    // Free, key-less, months-deep 1m forex history — one LZMA file per UTC day
    // per pair (publication lag ≈ 1–2 days, weekends 404). Bars land in
    // RTDB fxBars/{code}/{minute} = {o,h,l,c,v} and serve charts/replay via
    // fromFxStore. No credits to burn — just a cooldown + a light daily file
    // cap as an abuse guard.
    if (action === "backfill-fx" && req.method === "POST") {
        const raw = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
        const code = String(raw?.code || "").toUpperCase();
        const dukaSym = DUKA_MAP[code];
        if (!dukaSym)
            return res.json({ ok: false, reason: "not-on-duka" });
        // Phase 25: days cap raised 35 → 400 (the import band identity limit) so
        // ONE admin call can repair/refill the whole stored window. Safety comes
        // from the wall-clock deadline below + the 90s cooldown + the 600-file
        // daily cap — a deep run simply stops mid-way and repeats after cooldown.
        const days = Math.min(Math.max(Number(raw?.days) || 30, 1), 400);
        // P115-CPU — atomic claim (concurrent fire used to both pass the gate).
        const gate = rtdb().ref(`config/dukaBackfillAt/${code}`);
        const gateClaim = await claimBackfillGate(gate, 30000);
        if (!gateClaim.ok) {
            const waitMs = Math.max(1, 30000 - (Date.now() - gateClaim.lastAt));
            return res.json({ ok: false, reason: "cooldown", retryInSec: Math.ceil(waitMs / 1000) });
        }
        const usageRef = rtdb().ref(`config/dukaUsage/${new Date().toISOString().slice(0, 10)}`);
        let filesUsed = Number((await usageRef.once("value")).val() || 0);
        if (filesUsed >= 600)
            return res.json({ ok: false, reason: "daily-cap" });
        // walk back day by day, starting 2 days ago (publication lag), parallel
        // batches of 5 to stay well inside the function time budget
        const startedAt = Date.now();
        const WALK_DEADLINE_MS = 45000; // Phase 25: bound the function wall-clock; resumes via cooldown/repeat
        const today = new Date();
        const wanted = [];
        for (let i = 2; i < days + 2 && wanted.length < days; i++)
            wanted.push(new Date(today.getTime() - i * 86400000));
        const update = {};
        let filesFetched = 0;
        let oldest = null;
        let newest = null;
        let hitDeadline = false;
        for (let i = 0; i < wanted.length; i += 5) {
            if (Date.now() - startedAt > WALK_DEADLINE_MS) {
                hitDeadline = true;
                break;
            }
            const chunk = wanted.slice(i, i + 5);
            const files = await Promise.all(chunk.map((d) => fetchDukaDay(dukaSym, d)));
            filesUsed += files.filter(Boolean).length;
            // CDN unreachable? bail after the first empty batch — the function has
            // a hard wall-clock budget and must answer before Vercel kills it
            if (oldest == null && newest == null && files.every((f) => f == null) && i >= 5)
                break;
            for (let k = 0; k < chunk.length; k++) {
                const buf = files[k];
                if (!buf)
                    continue;
                filesFetched += 1;
                const bars = await decodeDukaDay(buf, code, chunk[k]);
                for (const b of bars) {
                    update[String(b.t)] = { o: b.o, h: b.h, l: b.l, c: b.c, v: b.v };
                    if (oldest == null || b.t < oldest)
                        oldest = b.t;
                    if (newest == null || b.t > newest)
                        newest = b.t;
                }
            }
        }
        await usageRef.set(filesUsed);
        let written = 0;
        const entries = Object.entries(update);
        if (entries.length) {
            const ref = rtdb().ref(`fxBars/${code}`);
            for (let i = 0; i < entries.length; i += 2000) {
                await ref.update(Object.fromEntries(entries.slice(i, i + 2000)));
            }
            written = entries.length;
            const meta = (await rtdb().ref(`fxMeta/${code}`).once("value")).val() || {};
            await rtdb().ref(`fxMeta/${code}`).set({
                oldest: meta.oldest && oldest ? Math.min(meta.oldest, oldest) : (oldest ?? meta.oldest ?? 0),
                newest: meta.newest && newest ? Math.max(meta.newest, newest) : (newest ?? meta.newest ?? 0),
                updatedAt: Date.now(),
            });
        }
        return res.json({ ok: true, code, written, oldest, newest, files: filesFetched, note: hitDeadline ? "wall-clock budget reached — repeat after the 90s cooldown to continue" : undefined });
    }
    // ---- Phase 26: user-level deep-history fill for METALS -------------------
    // The metals charts read the hist day-shard store, but only an admin could
    // fill it — ordinary users were stuck at the 30-day recorded window and
    // their XAUUSD chart showed nothing above ~Oct 23. Dukascopy metals are
    // keyless and free; the SAME abuse guards as the forex self-heal apply
    // (90s per-symbol cooldown + wall-clock deadline + 90-day window + the 600
    // files/day global cap), so each call simply walks ~90 more days deeper and
    // the resume cursor (histState) continues on the next call. forex keeps its
    // own backfill-fx; crypto needs none (Binance is natively deep).
    if (action === "backfill-metals" && req.method === "POST") {
        const raw = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
        const symbol = String(raw?.symbol || "").toUpperCase();
        if (symbol !== "XAUUSD" && symbol !== "XAGUSD")
            return res.json({ ok: false, reason: "not-a-metal" });
        const tf = String(raw?.tf || "1m");
        const gateRef = rtdb().ref(`config/metalsBackfillAt/${symbol}/${tf}`);
        // P78b — 30s → 3s: the admin UI now drives SMALL resumable batches in a
        // loop, so the gate only needs to stop concurrent double-fire.
        // P115-CPU — atomic claim: two concurrent fires can no longer both pass.
        const gateClaim = await claimBackfillGate(gateRef, 3000);
        if (!gateClaim.ok) {
            const waitMs = Math.max(1, 3000 - (Date.now() - gateClaim.lastAt));
            return res.json({ ok: false, reason: "cooldown", retryInSec: Math.ceil(waitMs / 1000) });
        }
        const step = await runBackfillStep({
            symbol,
            tf,
            months: raw?.months != null ? Number(raw.months) : 240, // full genuine Dukascopy depth
            // P78b — SMALL BATCH: every request is bounded (~8 day files, 7 s wall
            // clock) so a step always finishes INSIDE the client's 15 s fetch
            // timeout and the serverless limit. The cursor persists after each
            // step — the admin UI loops calls and the walk simply resumes.
            maxDays: Math.min(Number(raw?.maxDays) || 240, 8),
            deadlineMs: Math.min(Number(raw?.deadlineMs) || 7000, 7000),
        });
        return res.json(step);
    }
    // ---- P78 — three-provider feed probe (admin) ----------------------------
    // The honest same-instant comparison the owner asked for: gold-api (the
    // production live source + fallback), biquote.io (the new primary tick
    // source) and AlgoSpecial (the historical OHLC source, latest D1 bars).
    // All three are fetched server-side (Vercel egress — the dev sandbox
    // cannot reach biquote/algospecial) and returned with per-provider
    // latency, the timestamp age and the pairwise mid-price delta in USD.
    if (action === "feed-probe" && req.method === "POST") {
        const adminUser = await requireAdmin(req);
        if (!adminUser)
            return res.status(403).json({ ok: false, error: "admin-only" });
        const probe = async (url) => {
            const t0 = Date.now();
            try {
                const r = await fetch(url, { signal: AbortSignal.timeout(9000), headers: { "User-Agent": "InspireTrade/1.0 (feed-probe)" } });
                const ms = Date.now() - t0;
                if (!r.ok)
                    return { ok: false, status: r.status, ms };
                return { ok: true, ms, json: await r.json() };
            }
            catch (err) {
                return { ok: false, error: String(err?.message || err).slice(0, 120), ms: Date.now() - t0 };
            }
        };
        const [gold, biq, algo] = await Promise.all([
            probe("https://api.gold-api.com/price/XAU"),
            probe("https://biquote.io/api/XAUUSD"),
            probe("https://www.algospecial.com/api/ohlc.php?symbol=XAUUSD&tf=D1&from=2026-11-20&to=2026-11-29&format=json"),
        ]);
        const goldPrice = gold.ok ? Math.round(Number(gold.json?.price) * 100) / 100 : null;
        const goldAt = gold.ok ? Date.parse(gold.json?.updatedAt || "") || null : null;
        const biqMid = biq.ok ? Math.round(Number(biq.json?.mid) * 100) / 100 : null;
        const biqAt = biq.ok ? Date.parse(biq.json?.timestamp || "") || null : null;
        const algoRows = algo.ok && Array.isArray(algo.json?.data) ? algo.json.data : [];
        const algoLast = algoRows.length ? algoRows[algoRows.length - 1] : null;
        const out = {
            ok: true, at: new Date().toISOString(), marketOpen: marketHours("XAUUSD").open,
            "gold-api": gold.ok ? { priceUsd: goldPrice, updatedAt: gold.json?.updatedAt ?? null, ageSec: goldAt ? Math.round((Date.now() - goldAt) / 1000) : null, ms: gold.ms } : { ...gold },
            biquote: biq.ok ? { bid: biq.json?.bid ?? null, ask: biq.json?.ask ?? null, mid: biqMid, timestamp: biq.json?.timestamp ?? null, ageSec: biqAt ? Math.round((Date.now() - biqAt) / 1000) : null, marketState: biq.json?.marketState ?? null, stale: biq.json?.stale ?? null, ms: biq.ms } : { ...biq },
            "algospecial-D1": algo.ok ? { lastBar: algoLast ? { timestamp: algoLast.Timestamp, close: Number(algoLast.Close) } : null, rows: algoRows.length, ms: algo.ms } : { ...algo },
        };
        if (goldPrice != null && biqMid != null) {
            out.deltas = {
                "biquote-minus-goldapi-usd": Math.round((biqMid - goldPrice) * 100) / 100,
                "biquote-minus-goldapi-pct": Math.round(((biqMid - goldPrice) / goldPrice) * 100000) / 1000,
            };
        }
        return res.json(out);
    }
    // ---- Phase 31: user-level DEEP backfill for the three Phase 31 symbols --
    // hist-backfill is admin-only (ADMIN_EMAILS / admins/{uid}) and the forex
    // deep store was EMPTY (live-verified: EURUSD/GBPUSD count=0 on every tf),
    // so no session could ever start the Dukascopy forex walk. This mirrors
    // backfill-metals for exactly the Phase 31 scope — XAUUSD / EURUSD /
    // GBPUSD — with a per-symbol+tf 30s cooldown: tf=1m runs the resumable
    // Dukascopy BID walk; any higher tf runs the shard FOLD engine (1m →
    // 3m/5m/15m/30m/1h/2h/4h/1d, 1d → 1W), so one deep 1m store powers every
    // timeframe. The admin hist-backfill stays open for everything else.
    if (action === "backfill-deep" && req.method === "POST") {
        const user = await requireUser(req);
        if (!user)
            return res.status(401).json({ ok: false, error: "auth-required" });
        const raw = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
        const symbol = String(raw?.symbol || "").toUpperCase();
        const DEEP_SYMBOLS = new Set(["XAUUSD", "EURUSD", "GBPUSD"]);
        if (!DEEP_SYMBOLS.has(symbol))
            return res.json({ ok: false, reason: "not-in-phase31-scope" });
        const tf = String(raw?.tf || "1m");
        if (!["1m", "3m", "5m", "15m", "30m", "1h", "2h", "4h", "1d", "1W"].includes(tf))
            return res.json({ ok: false, reason: "bad-tf" });
        const gateRef = rtdb().ref(`config/deepBackfillAt/${symbol}/${tf}`);
        // P78b — 30s → 3s: small resumable batches are looped by the caller.
        // P115-CPU — atomic claim (concurrent double-fire previously passed).
        const gateClaim = await claimBackfillGate(gateRef, 3000);
        if (!gateClaim.ok) {
            const waitMs = Math.max(1, 3000 - (Date.now() - gateClaim.lastAt));
            return res.json({ ok: false, reason: "cooldown", retryInSec: Math.ceil(waitMs / 1000) });
        }
        const step = tf === "1m"
            // P78b — SMALL BATCH (see backfill-metals): bounded inside every
            // client/serverless timeout; the cursor resumes where it stopped.
            ? await runBackfillStep({ symbol, tf, months: raw?.months != null ? Number(raw.months) : 240, maxDays: Math.min(Number(raw?.maxDays) || 240, 8), deadlineMs: Math.min(Number(raw?.deadlineMs) || 7000, 7000) })
            : await foldBackfillStep({ symbol, tf, force: !!raw?.force });
        return res.json(step);
    }
    // ---- Bulk forex-store ingest (Phase 17) ----------------------------------
    // The Dukascopy CDN is flaky per network: when an environment CAN reach it,
    // it decodes day files locally and pushes the decoded bars here instead of
    // letting every function call hammer the CDN. Same validation contract as
    // backfill-fx; capped at 50k bars per call.
    // ---- Phase 23: deep historical data engine -------------------------------
    // §2 backfill (admin, resumable, budgeted) · §4 day-shard store with
    // provenance · §5 frontend history reads (chart scroll-back) · §9 panel
    // data. Every write is validated (§8); rejections are counted, never
    // silently dropped.
    if (action === "hist-backfill" && req.method === "POST") {
        const adminUser = await requireAdmin(req);
        if (!adminUser)
            return res.status(403).json({ ok: false, error: "admin-only" });
        const raw = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
        const symbol = String(raw?.symbol || "").toUpperCase().replace(/=X$/i, "");
        const tf = String(raw?.tf || "");
        if (!symbol || !tf)
            return res.json({ ok: false, error: "symbol+tf required" });
        const step = await runBackfillStep({
            symbol,
            tf,
            months: raw?.months != null ? Number(raw.months) : undefined,
            maxPages: raw?.maxPages != null ? Number(raw.maxPages) : undefined,
            force: !!raw?.force,
        });
        return res.json(step);
    }
    if (action === "snapshot-daily") {
        // P115-CPU §6 — see the export block below for the design rationale.
        // (The outer handler has already required a signed-in user.)
        const syms = (url.searchParams.get("syms") || "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 30);
        if (!syms.length)
            return res.json({ ok: false, error: "syms required" });
        const results = {};
        await Promise.all(syms.map(async (sym) => {
            if (!/^[A-Z0-9^.=\-]{1,20}$/i.test(sym)) {
                results[sym] = { ok: false, error: "BAD_SYMBOL" };
                return;
            }
            try {
                let captured = null;
                const subRes = {
                    setHeader: () => { },
                    status(_code) { return this; },
                    json(payload) { captured = payload; return this; },
                };
                // Phase 26 §M5 parity — metals day-change must stay SPOT-based: the
                // old client path fetched hist 1d shards (stooq SPOT) for metals and
                // only fell back to the Yahoo futures identifier when empty. The
                // re-entry therefore uses the SAME route the client used per class.
                const isMetal = sym === "XAUUSD" || sym === "XAGUSD";
                const nowSec = Math.floor(Date.now() / 1000);
                const subUrl = isMetal
                    ? `/api/quotes?action=hist-range&symbol=${encodeURIComponent(sym)}&tf=1d&from=${nowSec - 30 * 86400}&to=${nowSec}`
                    : `/api/quotes?symbol=${encodeURIComponent(sym)}&range=1mo&interval=1d`;
                await quotesHandler({ ...req, url: subUrl }, subRes);
                if (captured && Array.isArray(captured.bars) && captured.bars.length)
                    results[sym] = { ok: true, bars: captured.bars };
                else
                    results[sym] = { ok: false, error: String(captured?.error || "NO_BARS") };
            }
            catch (e) {
                results[sym] = { ok: false, error: String(e?.message || e).slice(0, 160) };
            }
        }));
        res.setHeader("Cache-Control", "no-store");
        return res.status(200).json({ ok: true, results });
    }
    if (action === "hist-range") {
        const sym = (symbols || bareCode).toUpperCase().replace(/=X$/i, "");
        const tf = (url.searchParams.get("tf") || "").trim();
        const from = toSec(url.searchParams.get("from"));
        const to = toSec(url.searchParams.get("to"));
        if (!sym || !tf || from == null || to == null || to <= from) {
            return res.json({ ok: false, error: "symbol, tf, from, to (epoch sec) required" });
        }
        const range = await readRange(sym, tf, from, Math.min(to, Math.floor(Date.now() / 1000)));
        return res.json(range);
    }
    if (action === "hist-status") {
        const sym = (symbols || bareCode).toUpperCase().replace(/=X$/i, "");
        const tfs = (url.searchParams.get("tfs") || "1m,5m,15m,30m,1h,4h,1d").split(",").map((s) => s.trim()).filter(Boolean);
        if (!sym)
            return res.json({ ok: false, error: "symbol required" });
        const rows = await coverageReport(sym, tfs);
        return res.json({ ok: true, symbol: sym, rows });
    }
    // ---- PHASE 88 §12: admin-only XAUUSD feed diagnostics -------------------
    // One payload answering: is the recorder alive, how fresh is the newest
    // candle, is anything glitching, and how much history do we actually have?
    // Ordinary users never see this (requireAdmin) — internals stay internal.
    if (action === "feed-diag") {
        const adminUser = await requireAdmin(req);
        if (!adminUser)
            return res.status(403).json({ ok: false, error: "admin-only" });
        const sym = (symbols || bareCode).toUpperCase().replace(/=X$/i, "") || "XAUUSD";
        const code = sym === "XAGUSD" ? "XAG" : "XAU";
        const now = Math.floor(Date.now() / 1000);
        const [diagSnap, tailSnap, offsetSnap, coverage] = await Promise.all([
            rtdb().ref(`diag/spotRecorder/${code}`).get(),
            rtdb().ref(`spotTicks/${code}`).orderByKey().limitToLast(1440).get(),
            rtdb().ref(`diag/spotOffset/${sym}`).get(),
            coverageReport(sym, ["1m", "5m", "15m", "30m", "1h", "4h", "1d"]).catch(() => []),
        ]);
        const diag = (diagSnap.val() || {});
        const tail = (tailSnap.val() || {});
        const keys = Object.keys(tail).map(Number).sort((a, b) => a - b);
        const newestKey = keys.length ? keys[keys.length - 1] : null;
        const raw = newestKey != null ? tail[String(newestKey)] : null;
        const newest = raw
            ? { t: newestKey, o: Number(raw.o), h: Number(raw.h), l: Number(raw.l), c: Number(raw.c), s: Number(raw.s || 0) }
            : null;
        const delaySec = newest ? Math.max(0, now - newest.t - 60) : null; // minus the forming minute
        // missing open-session minutes over the covered window (bounded read)
        const windowFrom = keys.length ? keys[0] : now;
        const closed = closedIntervals(sym, windowFrom, now);
        let missing = 0;
        if (keys.length) {
            const seen = new Set(keys);
            for (let t = windowFrom; t <= now; t += 60) {
                if (seen.has(t))
                    continue;
                let lo = 0, hi = closed.length - 1, isClosed = false;
                while (lo <= hi) {
                    const mid = (lo + hi) >> 1;
                    const iv = closed[mid];
                    if (t < iv.from)
                        hi = mid - 1;
                    else if (t >= iv.to)
                        lo = mid + 1;
                    else {
                        isClosed = true;
                        break;
                    }
                }
                if (!isClosed)
                    missing += 1;
            }
        }
        // P90 — live cross-source convention probe: the off-level provider
        // episode (biquote $22-30 below gold-api while claiming fresh stamps)
        // was the root cause of the tall-thin candles and the chart-vs-quote gap
        let convention = null;
        try {
            const [gaRes, bqRes] = await Promise.all([
                fetch("https://api.gold-api.com/price/XAU", { signal: AbortSignal.timeout(6000) }),
                fetch("https://biquote.io/api/XAUUSD", { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(6000) }),
            ]);
            const gaJ = gaRes.ok ? await gaRes.json() : null;
            const bqJ = bqRes.ok ? await bqRes.json() : null;
            const spot = Number(gaJ?.price);
            const bqMid = Number(bqJ?.mid);
            if (Number.isFinite(spot) && Number.isFinite(bqMid) && spot > 0) {
                const devPct = ((bqMid - spot) / spot) * 100;
                convention = {
                    goldApiSpot: spot,
                    goldApiStamp: typeof gaJ?.updatedAt === "string" ? gaJ.updatedAt : null,
                    biquoteMid: bqMid,
                    biquoteStamp: typeof bqJ?.timestamp === "string" ? bqJ.timestamp : null,
                    deltaPct: Math.round(devPct * 1000) / 1000,
                    biquoteUsable: Math.abs(devPct) <= 0.5, // the client gate threshold
                    note: Math.abs(devPct) > 0.5
                        ? "biquote sits outside the 0.5% level gate — its ticks are rejected and gold-api stays the sole chart convention"
                        : "biquote within the level gate (fallback eligible)",
                };
            }
        }
        catch { /* probe is best-effort */ }
        return res.json({
            ok: true,
            symbol: sym,
            provider: "gold-api (spot)",
            convention,
            recorder: {
                lastSampleAt: Number(diag.lastSampleAt) || null,
                sampleAgeSec: diag.lastSampleAt ? Math.max(0, Math.round((Date.now() - Number(diag.lastSampleAt)) / 1000)) : null,
                fails: Number(diag.fails) || 0,
                lastError: diag.lastError ?? null,
                lastGlitchAt: diag.lastGlitchAt ?? null,
            },
            newestCandle: newest,
            freshness: { delaySec, health: healthFromDelay(delaySec, Number(diag.fails) || 0) },
            gaps: { coveredMinutes: keys.length, missingOpenSessionMinutes: missing, windowFromSec: keys.length ? keys[0] : null },
            bidSpotOffset: offsetSnap.val() ?? null,
            coverage,
            generatedAt: Date.now(),
        });
    }
    // ---- Phase 28 §9: purge provably-false closed-session candles ----------
    // Weekend recorder dots (pre-fix clients folded frozen gold-api prices
    // into spotTicks) are deleted — never rewritten, never replaced. Genuine
    // open-session candles are untouched by construction (closedIntervals).
    if (action === "purge-weekend" && req.method === "POST") {
        const adminUser = await requireAdmin(req);
        if (!adminUser)
            return res.status(403).json({ ok: false, error: "admin-only" });
        const raw = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
        const wanted = Array.isArray(raw?.symbols) && raw.symbols.length ? raw.symbols : ["XAUUSD", "XAGUSD"];
        const now = Math.floor(Date.now() / 1000);
        const from = now - 70 * 86400; // recorder validity 8d · serve window 65d → 70d covers every poisonable key
        const report = {};
        for (const symRaw of wanted) {
            const symbol = String(symRaw).toUpperCase();
            const code = symbol === "XAUUSD" ? "XAU" : symbol === "XAGUSD" ? "XAG" : null;
            // Phase 31: forex stores carry the same poison (799 Sat minutes per
            // pair in fxLive) — purge fxLive + fxBars with the identical engine.
            if (!code && !DUKA_MAP[symbol])
                continue;
            const fxStore = !code && DUKA_MAP[symbol];
            if (fxStore) {
                const fxIntervals = closedIntervals(symbol, from, now);
                let removedFx = 0;
                for (const store of ["fxLive", "fxBars"]) {
                    const snap = await rtdb().ref(`${store}/${symbol}`).orderByKey().startAt(String(from)).endAt(String(now)).once("value");
                    const obj = snap.val() || {};
                    const keys = Object.keys(obj).filter((k) => {
                        const t = Number(k);
                        return fxIntervals.some((iv) => t >= iv.from && t < iv.to);
                    });
                    for (let i = 0; i < keys.length; i += 500) {
                        const chunk = {};
                        for (const k of keys.slice(i, i + 500))
                            chunk[k] = null;
                        await rtdb().ref(`${store}/${symbol}`).update(chunk);
                    }
                    removedFx += keys.length;
                }
                report[`${symbol} (fxLive+fxBars)`] = { removed: removedFx, kept: 0 };
                continue;
            }
            const snap = await rtdb().ref(`spotTicks/${code}`).once("value");
            const obj = snap.val() || {};
            const entries = Object.entries(obj)
                .map(([t, c]) => ({ t: Number(t), o: Number(c?.o) }))
                .filter((c) => Number.isFinite(c.t) && Number.isFinite(c.o) && c.t >= from && c.t <= now);
            // interval-walk filter: keep genuine open-session candles, list the rest
            const intervals = closedIntervals(symbol, from, now);
            const toDelete = [];
            for (const c of entries) {
                let inside = false;
                for (const iv of intervals) {
                    if (c.t >= iv.from && c.t < iv.to) {
                        inside = true;
                        break;
                    }
                }
                if (inside)
                    toDelete.push(String(c.t));
            }
            for (let i = 0; i < toDelete.length; i += 500) {
                const chunk = {};
                for (const k of toDelete.slice(i, i + 500))
                    chunk[k] = null;
                await rtdb().ref(`spotTicks/${code}`).update(chunk);
            }
            const removed = toDelete.length;
            report[symbol] = { removed, kept: entries.length - removed };
        }
        // ---- Phase 31: hist day-shard cleanup --------------------------------
        // body { hist: true, symbols: [...], tfs: [...] } — rewrite the deep
        // store's intraday shards WITHOUT closed-session rows: fully-closed days
        // (Saturdays, Sundays before the FX/metals open) are deleted; boundary
        // days (Fri, Sun-evening, daily breaks) keep only open-session rows.
        // This is what removes the 2,879 Sat/Sun static-quote minutes already
        // stored in hist/XAUUSD/1m by the pre-gate walk. The READ-side gate
        // hides them meanwhile, but the storage itself must get clean too.
        if (raw?.hist === true) {
            const histSyms = (Array.isArray(raw?.symbols) && raw.symbols.length ? raw.symbols : ["XAUUSD", "EURUSD", "GBPUSD"]).map((s) => String(s).toUpperCase());
            const histTfs = (Array.isArray(raw?.tfs) && raw.tfs.length ? raw.tfs : ["1m"]).map((s) => String(s));
            for (const symbol of histSyms) {
                for (const tf of histTfs) {
                    let removedDays = 0, cleanedDays = 0, keptRows = 0;
                    const metaObj = (await rtdb().ref(`histMeta/${symbol}/${tf}`).once("value")).val() || {};
                    const days = Object.keys(metaObj).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
                    for (const day of days.slice(0, 400)) { // bounded per call
                        const dayStart = Date.parse(`${day}T00:00:00Z`) / 1000;
                        const dayEnd = dayStart + 86400;
                        const ivs = closedIntervals(symbol, dayStart, dayEnd);
                        const fullyClosed = ivs.some((iv) => iv.from <= dayStart && iv.to >= dayEnd);
                        if (fullyClosed) {
                            await rtdb().ref(`hist/${symbol}/${tf}/${day}`).remove();
                            await rtdb().ref(`histMeta/${symbol}/${tf}/${day}`).remove();
                            removedDays++;
                            // P115-CPU — a deleted day changes shard content: the readRange
                            // cache for this symbol:tf must not serve the removed rows.
                            bumpHistGeneration(symbol, tf);
                            continue;
                        }
                        if (!ivs.length) {
                            keptRows++;
                            continue;
                        }
                        const blob = (await rtdb().ref(`hist/${symbol}/${tf}/${day}`).once("value")).val();
                        if (typeof blob !== "string" || !blob)
                            continue;
                        const rows = blob.split("|").map((r) => parseShardRow(r)).filter((a) => !!a);
                        const kept = rows.filter((a) => !ivs.some((iv) => a[0] >= iv.from && a[0] < iv.to));
                        if (kept.length !== rows.length) {
                            cleanedDays++;
                            if (kept.length === 0) {
                                await rtdb().ref(`hist/${symbol}/${tf}/${day}`).remove();
                                await rtdb().ref(`histMeta/${symbol}/${tf}/${day}`).remove();
                                removedDays++;
                            }
                            else {
                                await rtdb().ref(`hist/${symbol}/${tf}/${day}`).set(kept.map((a) => JSON.stringify(a)).join("|"));
                            }
                            // P115-CPU — the day content changed; drop cached windows.
                            bumpHistGeneration(symbol, tf);
                        }
                        else
                            keptRows++;
                    }
                    report[`${symbol}/${tf} (hist)`] = { removed: removedDays, kept: keptRows };
                    if (cleanedDays)
                        report[`${symbol}/${tf} (hist)`].cleaned = cleanedDays;
                }
            }
        }
        return res.json({ ok: true, report, at: Date.now() });
    }
    // ---- Phase 30: DEEP-history shard ingest (admin) --------------------------
    // The Vercel functions live behind datacenter IPs that Dukascopy's CDN
    // rate-limits (429/503 — the backfill-metals walk never advanced, which is
    // the Oct-22 wall). The repository's own ingest contract (Phase 17) already
    // solved this for forex minutes: decode on a CLEAN network, push the
    // decoded bars. import-fx only writes the recent fxBars minute store and
    // caps depth at 400 days — deep XAUUSD history needs the hist DAY-SHARD
    // store instead. import-hist writes validated shards for any hist symbol
    // (metals/forex/indices), resumable (day-shard dedupe), ≤50k bars per call,
    // admin-only, provider-stamped. Depth bound = the same HIST_MONTHS_CAP the
    // backfill engine uses — no synthetic rows, every bar is genuine provider
    // OHLC decoded from the provider's own files.
    if (action === "import-hist" && req.method === "POST") {
        const adminUser = await requireAdmin(req);
        if (!adminUser)
            return res.status(403).json({ ok: false, error: "admin-only" });
        const raw = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
        const code = String(raw?.symbol || "").toUpperCase().replace(/=X$/i, "");
        const tf = String(raw?.tf || "");
        if (!code || !tf)
            return res.json({ ok: false, error: "symbol+tf required" });
        if (!DUKA_MAP[code] && !DUKA_METALS[code])
            return res.json({ ok: false, error: "unknown-symbol" });
        const validTfs = new Set(["1m", "5m", "15m", "30m", "1h", "1d"]);
        if (!validTfs.has(tf))
            return res.json({ ok: false, error: "unsupported-tf" });
        const bands = { XAUUSD: [100, 12000], XAGUSD: [5, 200] };
        const [bandLo, bandHi] = bands[code] ?? [0.2, 600];
        const barsIn = Array.isArray(raw?.bars) ? raw.bars : [];
        const nowSec = Math.floor(Date.now() / 1000);
        const depthFrom = nowSec - Number(HIST_MONTHS_CAP) * 30 * 86400;
        const tfSec = tf === "1m" ? 60 : tf === "5m" ? 300 : tf === "15m" ? 900 : tf === "30m" ? 1800 : tf === "1h" ? 3600 : 86400;
        const clean = [];
        let rejected = 0;
        for (const b of barsIn.slice(0, 50000)) {
            const t = Math.floor(Number(b?.time ?? b?.t));
            const o = Number(b?.open ?? b?.o), h = Number(b?.high ?? b?.h), l = Number(b?.low ?? b?.l), c = Number(b?.close ?? b?.c);
            const v = Number(b?.volume ?? b?.v ?? 0);
            if (![t, o, h, l, c].every((x) => Number.isFinite(x)) || t <= 0) {
                rejected++;
                continue;
            }
            if (t % tfSec !== 0 || t > nowSec || t < depthFrom) {
                rejected++;
                continue;
            }
            if (h < Math.max(o, c) || l > Math.min(o, c) || h < l || l <= 0) {
                rejected++;
                continue;
            }
            if (o < bandLo || o > bandHi) {
                rejected++;
                continue;
            }
            clean.push({ time: t, open: o, high: h, low: l, close: c, volume: Number.isFinite(v) ? v : 0 });
        }
        clean.sort((a, b) => a.time - b.time);
        if (!clean.length)
            return res.json({ ok: false, error: "no-valid-bars", rejected });
        const provider = String(raw?.provider || "import").slice(0, 40);
        const sh = await writeShards(code, tf, clean, provider, { force: false });
        return res.json({
            ok: true, symbol: code, tf, provider,
            received: barsIn.length, accepted: clean.length, rejected,
            written: sh.written, skipped: sh.skipped, shardDays: sh.days.length,
            oldest: clean[0].time, newest: clean[clean.length - 1].time,
            note: sh.skipped > 0 ? `${sh.skipped} bars skipped — those day shards already exist (resume cursor continues deeper)` : undefined,
        });
    }
    if (action === "import-fx" && req.method === "POST") {
        // Phase 26 §S4: this writes SHARED chart history from client-supplied
        // bars (50k per call) — it must never be an anonymous-user write path.
        // backfill-fx/backfill-metals stay open (server-fetched Dukascopy data),
        // but arbitrary bar ingest is admin-only now.
        const adminUser = await requireAdmin(req);
        if (!adminUser)
            return res.status(403).json({ ok: false, reason: "admin-only" });
        const raw = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
        const code = String(raw?.code || "").toUpperCase();
        // Phase 30: metals were REJECTED here twice — not on DUKA_MAP (forex-only
        // whitelist) and then by the forex price band (o > 600 dropped every gold
        // bar at ~$2,600). Both fixed: metals are ingestable now, bands per asset.
        if (!DUKA_MAP[code] && !DUKA_METALS[code])
            return res.json({ ok: false, reason: "not-on-duka" });
        const bands = { XAUUSD: [100, 12000], XAGUSD: [5, 200] };
        const [bandLo, bandHi] = bands[code] ?? [0.2, 600];
        const barsIn = Array.isArray(raw?.bars) ? raw.bars : [];
        const nowSec = Math.floor(Date.now() / 1000);
        const update = {};
        for (const b of barsIn.slice(0, 50000)) {
            const t = Math.floor(Number(b?.t));
            const o = Number(b?.o), h = Number(b?.h), l = Number(b?.l), c = Number(b?.c), v = Number(b?.v ?? 0);
            if (!Number.isFinite(t) || t % 60 !== 0 || t > Math.floor(nowSec / 60) * 60 || t < nowSec - 400 * 86400)
                continue;
            if (![o, h, l, c].every((x) => Number.isFinite(x) && x > 0))
                continue;
            if (h < Math.max(o, c) || l > Math.min(o, c) || h < l)
                continue;
            if (o < bandLo || o > bandHi)
                continue; // per-asset band identity
            update[String(t)] = { o, h, l, c, v: Math.round(v * 100) / 100 };
        }
        const entries = Object.entries(update);
        if (!entries.length)
            return res.json({ ok: false, reason: "no-valid-bars" });
        let oldest = null, newest = null;
        for (const [k, b] of entries) {
            const tk = Number(k);
            if (oldest == null || tk < oldest)
                oldest = tk;
            if (newest == null || tk > newest)
                newest = tk;
        }
        const ref = rtdb().ref(`fxBars/${code}`);
        for (let i = 0; i < entries.length; i += 2000) {
            await ref.update(Object.fromEntries(entries.slice(i, i + 2000)));
        }
        const meta = (await rtdb().ref(`fxMeta/${code}`).once("value")).val() || {};
        await rtdb().ref(`fxMeta/${code}`).set({
            oldest: meta.oldest && oldest ? Math.min(meta.oldest, oldest) : (oldest ?? 0),
            newest: meta.newest && newest ? Math.max(meta.newest, newest) : (newest ?? 0),
            updatedAt: Date.now(),
        });
        return res.json({ ok: true, code, written: entries.length, oldest, newest });
    }
    // ---- Batch quote mode: GET /api/quotes?symbols=EURUSD=X,GC=F ----------
    // Light last-price snapshot for the Market Watch panel.
    if (batch) {
        const list = batch.split(",").map((s) => s.trim()).filter((s) => /^[A-Z0-9^.=\-]{1,20}$/i.test(s)).slice(0, 20);
        if (!list.length)
            return res.status(200).json({ ok: true, quotes: [] });
        const payload = await cachedPayload(batchCache, list.slice().sort().join(","), BATCH_FRESH_MS, BATCH_STALE_MS, async () => {
            // TrueFX first: one anonymous request prices the 10 majors in real
            // time — Yahoo only has to answer what TrueFX does not cover
            const tfx = await truefxQuotes();
            // Phase 20: every TrueFX fetch feeds the live-minute recorder — the
            // Market Watch poll alone keeps today's real OHLC accumulating for
            // every catalog major, even with no chart open
            void recordFxLiveBids(Object.fromEntries(Object.entries(tfx).map(([c, q]) => [c, q.bid])), Math.max(...Object.values(tfx).map((q) => q.ts || 0)) || undefined);
            const quotes = await Promise.all(list.map(async (sym) => {
                const t = tfx[sym.replace(/=X$/, "")];
                if (t)
                    return { symbol: sym, price: t.mid, previousClose: t.open, source: "truefx", live: true };
                try {
                    const controller = new AbortController();
                    const timer = setTimeout(() => controller.abort(), 6000);
                    const yres = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=1d&interval=1d`, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: controller.signal });
                    clearTimeout(timer);
                    if (!yres.ok)
                        throw new Error(String(yres.status));
                    const data = await yres.json();
                    const meta = data?.chart?.result?.[0]?.meta || {};
                    return { symbol: meta.symbol || sym, price: meta.regularMarketPrice ?? null, previousClose: meta.chartPreviousClose ?? null };
                }
                catch {
                    return { symbol: sym, price: null, previousClose: null };
                }
            }));
            // stooq fallback for the symbols Yahoo failed on (one CSV call for all).
            const failed = quotes.filter((q) => q.price == null);
            if (failed.length > 0) {
                const stooqSyms = failed.map((q) => stooqOf(q.symbol)).filter(Boolean);
                if (stooqSyms.length > 0) {
                    try {
                        const controller = new AbortController();
                        const timer = setTimeout(() => controller.abort(), 6000);
                        const sres = await fetch(`https://stooq.com/q/l/?s=${stooqSyms.join("+")}&f=sd2t2ohlcv&h&e=csv`, {
                            headers: { "User-Agent": UA }, signal: controller.signal,
                        });
                        clearTimeout(timer);
                        if (sres.ok) {
                            const bySym = csvToQuotes(await sres.text());
                            for (const q of failed) {
                                const sq = bySym[stooqOf(q.symbol)?.toLowerCase() || ""];
                                if (sq?.price != null) {
                                    q.price = sq.price;
                                    q.previousClose = sq.previousClose;
                                }
                            }
                        }
                    }
                    catch { /* keep nulls — client shows offline state */ }
                }
            }
            // live spot overwrite for mapped metals — Yahoo's batch meta is delayed,
            // the gold-api spot is fresh (Market Watch should move in real time too).
            // Phase 18: the catalog symbols themselves (XAUUSD/XAGUSD) are accepted
            // alongside the yahoo futures identifiers — the spot price is the same
            // genuine source the chart and the execution engine use.
            await Promise.all(list.map(async (sym, i) => {
                const code = SPOT_API_MAP[sym] ?? (sym === "XAUUSD" ? "XAU" : sym === "XAGUSD" ? "XAG" : null);
                if (!code)
                    return;
                const spot = await fetchSpot(code);
                if (spot != null && quotes[i])
                    quotes[i].price = spot;
            }));
            // total upstream failure must not poison the cache — throw so the caller
            // falls back to the last known payload or surfaces the offline state
            if (quotes.every((q) => q.price == null))
                throw new Error("ALL_SOURCES_FAILED");
            return { ok: true, quotes };
        });
        res.setHeader("Cache-Control", "s-maxage=30, stale-while-revalidate=60");
        return res.status(200).json(payload);
    }
    if (!/^[A-Z0-9^.=\-]{1,20}$/i.test(symbols)) {
        return res.status(400).json({ ok: false, error: "BAD_SYMBOL" });
    }
    const yurl = periodMode
        ? `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbols)}?period1=${period1}&period2=${period2}&interval=${encodeURIComponent(interval)}&includePrePost=false`
        : `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbols)}?range=${encodeURIComponent(range)}&interval=${encodeURIComponent(interval)}&includePrePost=false`;
    const yahooBarsFor = async (yahooSym, label) => {
        const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSym)}?${periodMode
            ? `period1=${period1}&period2=${period2}`
            : `range=${range}`}&interval=${interval}`, { headers: { "User-Agent": UA, Accept: "application/json" } });
        if (!res.ok)
            throw new Error(`YAHOO_HTTP_${res.status}`);
        const data = await res.json();
        const chartResult = data?.chart?.result?.[0];
        if (!chartResult)
            throw new Error("YAHOO_NO_RESULT");
        const meta = chartResult.meta || {};
        if (String(meta.symbol || "").toUpperCase() !== yahooSym.toUpperCase())
            throw new Error("YAHOO_SYMBOL_MISMATCH");
        const timestamps = chartResult.timestamp || [];
        const q = chartResult.indicators?.quote?.[0] || {};
        const raw = timestamps.map((t, i) => ({
            time: t, open: q.open?.[i], high: q.high?.[i], low: q.low?.[i], close: q.close?.[i], volume: q.volume?.[i] ?? 0,
        })).filter((b) => [b.time, b.open, b.high, b.low, b.close].every(Number.isFinite) && b.time > 0);
        if (!raw.length)
            throw new Error("YAHOO_NO_BARS");
        const checked = validateBars(raw);
        const deduped = alignAndDedupe(checked.bars, INTERVAL_SECONDS[interval] ?? 60);
        const bars = deduped.bars;
        if (!bars.length)
            throw new Error("YAHOO_NO_VALID_BARS");
        const last = bars[bars.length - 1];
        return {
            source: label,
            delayed: true,
            delaySec: Math.max(0, Math.floor(Date.now() / 1000) - last.time),
            identity: "futures",
            symbol: symbols,
            currency: meta.currency ?? null,
            regularMarketPrice: last.close,
            previousClose: meta.chartPreviousClose ?? null,
            bars,
        };
    };
    const fromYahoo = async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        const yres = await fetch(yurl, {
            headers: { "User-Agent": UA, Accept: "application/json" },
            signal: controller.signal,
        });
        clearTimeout(timer);
        if (!yres.ok)
            throw new Error(`yahoo ${yres.status}`);
        const data = await yres.json();
        const result = data?.chart?.result?.[0];
        if (!result)
            throw new Error("EMPTY_RESULT");
        const ts = result.timestamp || [];
        const q = result.indicators?.quote?.[0] || {};
        const raw = [];
        for (let i = 0; i < ts.length; i++) {
            const o = q.open?.[i], h = q.high?.[i], l = q.low?.[i], c = q.close?.[i], v = q.volume?.[i];
            if ([o, h, l, c].some((x) => x == null || !Number.isFinite(x)))
                continue;
            raw.push({ time: ts[i], open: o, high: h, low: l, close: c, volume: v ?? 0 });
        }
        // Phase 10: validate every bar (repair H/L envelope, reject broken) and
        // align+dedupe timestamps — Yahoo's stream ends with a phantom bar that
        // is NOT minute-aligned (O=H=L=C, volume 0) and renders as a zero-width
        // vertical line at the right edge of the chart.
        const checked = validateBars(raw);
        const deduped = alignAndDedupe(checked.bars, INTERVAL_SECONDS[interval] ?? 60);
        const bars = deduped.bars;
        const meta = result.meta || {};
        // live tail overlay (Phase 18 rules):
        //  - metals: NOT painted here. SPOT_API_MAP's yahoo identifiers (GC=F/SI=F)
        //    are COMEX FUTURES contracts — painting the gold-api SPOT onto futures
        //    bars silently mixes two instruments (futures history + spot tail, with
        //    a genuine $ basis between them). The spot chart chain answers from
        //    stooq's genuine spot CSV first and paints there; if stooq is down the
        //    chart shows plainly-delayed futures with the honest DELAYED badge.
        //  - forex: TrueFX majors paint a real-time BID tail — bid, not mid, so
        //    the live bucket stays on the same price side as the Dukascopy BID
        //    history (execution quotes take the mid in trading/prices.ts).
        // spotMergeGuard inside mergeSpotBars refuses stale gaps and outlier
        // ticks; skipped in period mode: replay/backtest history must stay pure.
        let live = false;
        if (DUKA_MAP[bareCode] && !periodMode) {
            const t = (await truefxQuotes())[bareCode];
            // Phase 20: record the observed BID BEFORE any rejection below — every
            // request must feed the live-minute recorder or a cold session would
            // never accumulate today's real OHLC
            // Phase 28 §3: a closed-market bid is a frozen quote, not a tick — no
            // recorder feed and no live paint while the session is shut
            if (t && marketHours(bareCode).open)
                void recordFxLiveBids({ [bareCode]: t.bid }, t.ts || undefined);
            if (t && marketHours(bareCode).open && mergeSpotBars(bars, t.bid, interval))
                live = true;
        }
        // Phase 20: Yahoo's FX intraday 1m bars are CLOSE-ONLY — every bar
        // arrives O=H=L=C (verified live 2026-11-19: EURUSD=X 6712/6712 flat,
        // GBPUSD=X 2493/2493). Rendered as candlesticks they are 1-2px dots —
        // the "tiny green dots" defect. A flat series is not candle data: reject
        // it so the chain serves genuine OHLC (the Dukascopy store ∪ TrueFX
        // live recorder, then Twelve Data) instead. Higher FX intervals carry
        // real OHLC (5m 11% flat = quiet minutes, 15m+ <1%) and stay.
        if (DUKA_MAP[bareCode] && bars.length > 20) {
            const flat = bars.filter((b) => b.open === b.high && b.high === b.low && b.low === b.close).length;
            // 1m: 25% flat = close-only wire data; 5m+: 90% flat (quiet minutes
            // carry real OHLC) — previously the second branch was dead code
            if (flat / bars.length >= (interval === "1m" ? 0.25 : 0.9)) {
                throw new Error(`FLAT_FX_OHLC: ${Math.round((100 * flat) / bars.length)}% of ${symbols} 1m bars are O=H=L=C — close-only series, not candles`);
            }
        }
        // measured delay: the provider's own market-time lag (0 when the live
        // spot merge succeeded) — the chart says "Delayed data (yahoo) · ~9 min"
        // instead of presenting delayed prices as real-time
        const rmt = Number(meta.regularMarketTime);
        const delaySec = live ? 0 : Number.isFinite(rmt) && rmt > 0 ? Math.max(0, Math.floor(Date.now() / 1000) - rmt) : undefined;
        return {
            source: live ? "truefx+yahoo" : "yahoo",
            delayed: !live,
            delaySec,
            // what the yahoo identifier actually represents for THIS request —
            // GC=F/SI=F are COMEX futures; the badge must never pass them off as spot
            identity: SPOT_API_MAP[symbols] ? "futures" : "spot",
            invalidBars: checked.invalid + deduped.dropped, // aligned-only bars are normalizations, not invalid
            symbol: meta.symbol || symbols,
            currency: meta.currency || null,
            regularMarketPrice: live ? bars[bars.length - 1].close : (meta.regularMarketPrice ?? null),
            previousClose: meta.chartPreviousClose ?? meta.previousClose ?? null,
            bars,
        };
    };
    const fromStooq = async () => {
        const sq = stooqOf(symbols);
        if (!sq)
            throw new Error("NO_STOOQ_MAP");
        // stooq has no true 1-minute CSV: its finest intraday feed is 5-minute.
        // Serving that as "1m" mislabeled every candle — refuse instead and let
        // the client show the honest error/retry state.
        if (interval === "1m")
            throw new Error("STOOQ_NO_1M");
        const si = STOOQ_INTERVAL[interval];
        if (!si)
            throw new Error("NO_STOOQ_INTERVAL");
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        const sres = await fetch(`https://stooq.com/q/d/l/?s=${encodeURIComponent(sq)}&i=${si}`, {
            headers: { "User-Agent": UA }, signal: controller.signal,
        });
        clearTimeout(timer);
        if (!sres.ok)
            throw new Error(`stooq ${sres.status}`);
        const bars = stooqCsvToBars(await sres.text());
        if (bars.length === 0)
            throw new Error("STOOQ_EMPTY");
        // Respect the requested window: period mode filters by epoch, otherwise
        // keep roughly the last `range` worth of bars.
        const perDay = si === "d" ? 1 : Math.round(1440 / Number(si));
        const days = range.endsWith("d") ? Number(range.slice(0, -1)) || 5 : range.endsWith("mo") ? Number(range.slice(0, -2)) * 30 || 150 : 5;
        let capped = periodMode
            ? bars.filter((b) => b.time >= period1 && b.time <= period2)
            : bars.slice(Math.max(0, bars.length - days * perDay));
        capped = capped;
        const last = capped[capped.length - 1];
        // live spot paint works for the stooq source too — stooq's own tail lags
        // several minutes, and the gold-api spot is the genuine spot price
        let live = false;
        const spotCode2 = SPOT_API_MAP[symbols];
        // Phase 28 §3: the gold-api spot is a frozen weekend price when closed —
        // appending it here minted the false Saturday/Sunday daily + intraday bars
        if (spotCode2 && !periodMode && last && marketHours(symbols).open) {
            const spot = await fetchSpot(spotCode2);
            // P88 — never synthesize a DAILY candle from two prices: the
            // one-bucket paint is only honest while a bar is FORMING (intraday)
            if (spot != null && si !== "d" && mergeSpotBars(capped, spot, interval === "5m" ? "5m" : interval))
                live = true;
        }
        return {
            source: live ? "spot+stooq" : "stooq",
            delayed: !live,
            // P88 — measured staleness (newest bar age): `undefined` read as 0 in
            // the chain's freshness test and let a day-old tail win over a
            // 45-min-delayed but HONEST Yahoo payload
            delaySec: live ? 0 : last ? Math.max(0, Math.floor(Date.now() / 1000) - Number(last.time)) : undefined,
            identity: "spot",
            symbol: symbols,
            currency: null,
            regularMarketPrice: last?.close ?? null,
            previousClose: capped.length > 1 ? capped[capped.length - 2].close : null,
            bars: capped,
        };
    };
    // ---- Twelve Data fallback (Phase 16c) ------------------------------------
    // Yahoo rate-limits datacenter IPs intermittently; stooq has no 1m CSV at
    // all, so a Yahoo blip used to strand forex M1 charts in a hard error state.
    // The user's Twelve Data free key covers every catalog forex pair (verified
    // 2026-11-19: majors, crosses and exotics — 26/26 OK, timezone=UTC), so it
    // slots into the chain between Yahoo and stooq. The repo is public — the
    // key lives only in RTDB config/providerKeys/twelvedata or the
    // TWELVE_DATA_API_KEY env var, and a daily RTDB budget counter keeps the
    // free tier (8 req/min, 800 credits/day) from being drained by fallbacks.
    const TD_FOREX = new Set([
        "EURUSD", "GBPUSD", "USDJPY", "USDCHF", "USDCAD", "AUDUSD", "NZDUSD",
        "EURGBP", "EURJPY", "EURCHF", "EURAUD", "EURNZD", "EURCAD",
        "GBPJPY", "GBPCHF", "GBPAUD", "GBPCAD", "GBPNZD",
        "AUDJPY", "AUDNZD", "AUDCAD", "AUDCHF",
        "NZDJPY", "NZDCAD", "NZDCHF", "CADJPY", "CADCHF", "CHFJPY",
        "USDSGD", "USDNOK", "USDSEK", "USDZAR", "USDTRY", "USDMXN",
    ]);
    const TD_INTERVAL = {
        "1m": "1min", "5m": "5min", "15m": "15min", "30m": "30min", "1h": "1h", "1d": "1day",
    };
    // hard daily ceiling for TD history-fallback requests — the counter itself
    // is module-level and shared with the spot backfill below
    const fromYahooFutures = async () => {
        const fut = INDEX_FUTURES_FALLBACK[symbols];
        if (!fut)
            throw new Error("NO_FUTURES_FALLBACK");
        return yahooBarsFor(fut, "yahoo-futures");
    };
    const fromTwelveData = async () => {
        if (!TD_FOREX.has(bareCode))
            throw new Error("NO_TD_MAP");
        const ti = TD_INTERVAL[interval];
        if (!ti)
            throw new Error("NO_TD_INTERVAL");
        const apiKey = await tdKey();
        if (!apiKey)
            throw new Error("NO_TD_KEY");
        const used = Number((await tdDayRef().once("value")).val() || 0);
        if (used >= TD_DAILY_BUDGET)
            throw new Error("TD_BUDGET_EXHAUSTED");
        const outputsize = interval === "1m" ? 5000 : interval === "5m" ? 4000 : 2000;
        const fmt = (sec) => new Date(sec * 1000).toISOString().slice(0, 19).replace("T", " ");
        // datetime comes back in real UTC (timezone=UTC) — the same anchors the
        // spot engine uses, so the merged chart stays minute-aligned
        let u = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(`${bareCode.slice(0, 3)}/${bareCode.slice(3)}`)}&interval=${ti}&outputsize=${outputsize}&timezone=UTC&apikey=${apiKey}`;
        // period mode (replay/backtest) must honor the requested window: TD needs
        // explicit start/end in UTC, otherwise it returns the newest bars only
        if (periodMode)
            u += `&start_date=${encodeURIComponent(fmt(period1))}&end_date=${encodeURIComponent(fmt(period2))}`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 9000);
        let d = null;
        try {
            const r = await fetch(u, { signal: controller.signal });
            d = await r.json();
        }
        catch (e) {
            throw new Error(`twelvedata ${String(e?.message || e).slice(0, 60)}`);
        }
        finally {
            clearTimeout(timer);
        }
        const values = Array.isArray(d?.values) ? d.values : [];
        if (!values.length)
            throw new Error(`TD: ${String(d?.message || "EMPTY").slice(0, 70)}`);
        await tdSpend(1);
        const raw = values.map((v) => ({
            time: Math.floor(Date.parse(String(v?.datetime || "").replace(" ", "T") + "Z") / 1000),
            open: Number(v?.open), high: Number(v?.high), low: Number(v?.low), close: Number(v?.close), volume: 0,
        })).filter((b) => Number.isFinite(b.time) && b.time > 0 && [b.open, b.high, b.low, b.close].every(Number.isFinite));
        const checked = validateBars(raw);
        const deduped = alignAndDedupe(checked.bars, INTERVAL_SECONDS[interval] ?? 60);
        const bars = deduped.bars;
        if (!bars.length)
            throw new Error("TD_NO_VALID_BARS");
        let live = false;
        if (!periodMode) {
            const t = (await truefxQuotes())[bareCode];
            // Phase 18: paint the genuine BID — same price side as the Dukascopy
            // BID history the store serves; mid is reserved for execution quotes
            // Phase 20: and feed the live-minute recorder
            if (t && marketHours(bareCode).open)
                void recordFxLiveBids({ [bareCode]: t.bid }, t.ts || undefined);
            if (t && marketHours(bareCode).open && mergeSpotBars(bars, t.bid, interval))
                live = true;
        }
        const last = bars[bars.length - 1];
        return {
            source: live ? "truefx+twelvedata" : "twelvedata",
            delayed: !live,
            delaySec: live ? 0 : Math.max(0, Math.floor(Date.now() / 1000) - last.time),
            identity: "spot",
            symbol: symbols,
            currency: null,
            regularMarketPrice: last.close,
            previousClose: bars.length > 1 ? bars[bars.length - 2].close : null,
            bars,
        };
    };
    // ---- Dukascopy store source (Phase 17, Phase 20 live union) --------------
    // Serves the months-deep 1m history pre-backfilled into fxBars/{code} by
    // the backfill-fx action, UNIONED with the TrueFX live-minute recorder
    // (fxLive/{code}) that fills Dukascopy's 1-2 day publication gap with real
    // observed BID candles. Zero upstream candle requests, zero credits. In
    // period mode (replay/backtest) it answers first when the window is stored;
    // in live range mode it is the primary FX intraday source — Yahoo's 1m FX
    // is close-only (FLAT_FX_OHLC) and Twelve Data is budget-limited.
    // Phase 29 — range → days for the DAILY store fold. The intraday path
    // keeps its old 5-day default (working timeframes stay untouched); daily
    // views need the real requested depth, bounded to keep the fxBars subtree
    // query in the same cost class as the spotTicks read the quotes route
    // already performs per request (~65d of minutes ≈ 90k keys).
    const RANGE_DAILY_DAYS = { "1d": 2, "5d": 7, "1M": 32, "3M": 95, "6M": 190, "1y": 370, "5y": 1830, All: 1830, YTD: Math.max(10, Math.ceil((Date.now() - Date.UTC(new Date().getUTCFullYear(), 0, 1)) / 86400) + 10) };
    const DAILY_STORE_WINDOW_DAYS = 65;
    const fromFxStore = async () => {
        if (!DUKA_MAP[bareCode])
            throw new Error("NO_FX_STORE");
        const sec = INTERVAL_SECONDS[interval];
        if (!sec)
            throw new Error("FX_STORE_INTRADAY_ONLY");
        const daily = sec === 86400;
        if (!daily && sec > 3600)
            throw new Error("FX_STORE_INTRADAY_ONLY");
        const meta = (await rtdb().ref(`fxMeta/${bareCode}`).once("value")).val() || {};
        const nowSec = Math.floor(Date.now() / 1000);
        let t1, t2;
        if (periodMode) {
            t1 = period1;
            t2 = period2;
        }
        else if (daily) {
            const days = Math.min(RANGE_DAILY_DAYS[range] ?? DAILY_STORE_WINDOW_DAYS, DAILY_STORE_WINDOW_DAYS);
            t1 = nowSec - days * 86400;
            t2 = nowSec;
        }
        else {
            const days = range.endsWith("d") ? Number(range.slice(0, -1)) || 5 : 5;
            t1 = nowSec - days * 86400;
            t2 = nowSec;
        }
        // store depth (Dukascopy BID 1m — full-tick OHLC, authoritative)
        const snap = await rtdb().ref(`fxBars/${bareCode}`)
            .orderByKey().startAt(String(t1)).endAt(String(t2)).once("value");
        const val = snap.val() || {};
        const byTime = new Map();
        for (const [k, b] of Object.entries(val)) {
            const time = Number(k);
            const o = Number(b?.o), h = Number(b?.h), l = Number(b?.l), c = Number(b?.c);
            if ([time, o, h, l, c].every(Number.isFinite) && time > 0 && o > 0 && h >= l && l > 0) {
                byTime.set(time, { time, open: o, high: h, low: l, close: c, volume: Number(b?.v ?? 0) });
            }
        }
        // live union: the recorder's real observed BID minutes fill the gap the
        // publication lag leaves; the store wins wherever both exist
        const live = await fxLiveMinutes(bareCode);
        for (const [time, m] of live) {
            if (time < t1 || time > t2 || byTime.has(time))
                continue;
            byTime.set(time, { time, open: m.o, high: m.h, low: m.l, close: m.c, volume: m.s });
        }
        const raw = [...byTime.values()].sort((a, b) => a.time - b.time);
        if (raw.length < 200 && !daily)
            throw new Error("FX_STORE_THIN");
        // Phase 20: stuck-price glitch islands (a provider serving a stale price
        // with a fresh stamp) are rejected before they can reach a chart
        const island = minuteIslandFilter(raw);
        const checked = validateBars(island.bars);
        const deduped = alignAndDedupe(checked.bars, 60);
        // Phase 28: the store's minutes carry the TrueFX ingest guards now, but
        // minutes written BEFORE the guards keep their poisoned extremes — a
        // foreign-price wick must not fold into higher timeframes (max() is
        // monotonic: one bad high rides into H1/H4/D1 forever).
        // Phase 29: frozen-provider runs (the TrueFX recorder's dot-plateaus —
        // flat dotted lines on the M1/M15 charts) go through the same shared
        // filter the metals recorder uses.
        const stale = staleRunFilter(repairOutlierExtremes(deduped.bars).bars);
        // Phase 31: closed-session minutes NEVER serve or fold — fxLive carries
        // recorder minutes written before the Phase 31 recorder gate (799 Sat
        // minutes per pair, live-verified Nov 21). The shared market-hours
        // engine drops them BEFORE the FX_STORE_STALE check and the aggregation,
        // so a weekend union goes stale honestly instead of looking live.
        const m1 = filterClosedCandles(bareCode, stale.bars);
        const closedDropped = stale.bars.length - m1.length;
        if (!m1.length && !daily)
            throw new Error("FX_STORE_EMPTY_AFTER_VALIDATE");
        let bars = (sec === 60 ? m1 : aggregateBars(m1, sec / 60));
        // Phase 29 Issue 2 — DAILY consistency: aggregate the store's BID minutes
        // into UTC-day bars (the SAME engine and session boundary as M1/M5/H1/H4
        // folds), then let stooq's date-stamped dailies (noon-snapped to UTC days)
        // provide the DEPTH behind it. Store wins the overlap — one price side
        // (BID), one boundary (UTC), no more duplicate-day pairs at the junction.
        // Stooq alone remains the honest answer when the store is thin.
        let dailyDeep = false;
        if (daily) {
            let deep = [];
            const sq = HIST_STOOQ[bareCode];
            if (sq) {
                try {
                    const deepFrom = periodMode ? period1 : nowSec - Math.min(RANGE_DAILY_DAYS[range] ?? 1830, 1830) * 86400;
                    deep = normalizeDailyAnchors((await fetchStooqBars(sq, "d")).filter((b) => b.time >= deepFrom - 86400))
                        .map((b) => ({ ...b, time: Math.floor((b.time + 12 * 3600) / 86400) * 86400 }))
                        .filter((b) => b.time <= t2);
                }
                catch { /* stooq unreachable → store-only daily (65d window) */ }
            }
            bars = mergeFxStoreDaily(deep, bars);
            dailyDeep = deep.length > 0;
            if (!periodMode) {
                const minT = nowSec - Math.min(RANGE_DAILY_DAYS[range] ?? 1830, 1830) * 86400;
                bars = bars.filter((b) => b.time >= minT);
            }
        }
        const newest = bars.length ? bars[bars.length - 1].time : 0;
        // Live range mode: a stale union must NEVER become the primary chart —
        // a tail a day old looks broken. The recorder keeps the union fresh
        // whenever any user is polling; a truly dead session errors honestly.
        // DAILY gets a 5-day bound instead: a weekend view legitimately ends at
        // Friday's bar (the Phase 28 session gates keep the store weekend-clean).
        if (!periodMode && newest < nowSec - (daily ? 5 * 86400 : 90 * 60)) {
            throw new Error("FX_STORE_STALE");
        }
        if (!bars.length)
            throw new Error("FX_STORE_EMPTY_AFTER_VALIDATE");
        const last = bars[bars.length - 1];
        return {
            source: daily ? (dailyDeep ? "fx-store-daily+stooq-deep" : "stooq-deep") : "fx-store+live",
            delayed: newest < nowSec - 300,
            delaySec: Math.max(0, nowSec - newest),
            identity: "spot",
            symbol: bareCode,
            currency: null,
            regularMarketPrice: last.close,
            previousClose: bars.length > 1 ? bars[bars.length - 2].close : null,
            bars,
            islandBars: island.rejected,
            closedDropped,
        };
    };
    try {
        const cacheKey = periodMode
            ? `${symbols}|p:${Math.floor(period1 / 600)}-${Math.floor(period2 / 600)}|${interval}`
            : `${symbols}|${range}|${interval}`;
        // Instrument identity: for METALS the yahoo identifier is a COMEX
        // futures contract, but the instrument the user charts is SPOT gold /
        // silver. stooq's CSV IS spot — try it FIRST and fall back to Yahoo's
        // futures only as a clearly-labelled last resort (identity: "futures").
        // For FX and indices the yahoo symbol is already the genuine underlying.
        const METALS_FIRST = symbols in SPOT_API_MAP;
        // Phase 22 — computed OUTSIDE the cached builder: the live-tail repaint
        // below runs per REQUEST (bypassing the 12s bars cache for the tail only)
        const fxIntraday = !!DUKA_MAP[bareCode] && (INTERVAL_SECONDS[interval] ?? 60) <= 3600;
        const payload = await cachedPayload(barsCache, cacheKey, BARS_FRESH_MS, BARS_STALE_MS, async () => {
            // Phase 20 FX intraday order: Yahoo first (real OHLC on 5m+ and the
            // live-tail paint on every interval — and it feeds the fxLive recorder
            // before any rejection), then the store ∪ live recorder (genuine OHLC,
            // months deep, zero credits), THEN budget-limited Twelve Data. The old
            // order put TD second: Yahoo's 1m FX is close-only, so every M1 poll
            // drained the 260/day budget and the chart died by midday.
            // Phase 23 BUG-3: Yahoo FX 1m bars arrive close-only (O=H=L=C dots) in
            // whole segments — a 10-89%-flat payload passed the old 90% gate and
            // WON the chain, leaving the genuine Dukascopy/TrueFX store unused.
            // The store (genuine full-tick OHLC ∪ the live TrueFX recorder the 2s
            // poll feeds) is now the PRIMARY source for FX 1m; Yahoo only answers
            // when the store is thin/stale (quiet pair, dead session).
            // Phase 28: DAILY bars must come from stooq FIRST for FX/metals —
            // Yahoo's *X dailies carry erratic bid-sampled wicks and Sunday
            // duplicate rows whose 22:00-UTC stamps fold into the wrong day bucket
            // (the "wrong-looking candles on EURUSD 1d" defect). stooq daily CSV is
            // clean date-stamped genuine OHLC; Yahoo remains the fallback.
            const chain = METALS_FIRST
                ? [fromStooq, fromYahoo]
                : fxIntraday && interval === "1m"
                    ? [fromFxStore, fromYahoo, fromTwelveData, fromYahooFutures, fromStooq]
                    : fxIntraday
                        ? [fromYahoo, fromFxStore, fromTwelveData, fromYahooFutures, fromStooq]
                        : interval === "1d"
                            ? [fromFxStore, fromStooq, fromYahoo, fromTwelveData, fromYahooFutures]
                            : [fromYahoo, fromTwelveData, fromYahooFutures, fromStooq, fromFxStore];
            let firstErr = null;
            // staleness-aware chain (Phase 18): a source can SUCCEED while serving
            // day-old bars (Yahoo's cash-index feed does exactly that for ^NDX from
            // datacenter IPs). For intraday live loads, remember the stale answer
            // and let later sources try to beat it; serve the freshest available.
            let staleResult = null;
            // Phase 25 §4 — close-only honesty. Yahoo's FX 1m feed ships O=H=L=C
            // rows (verified: 6712/6712 bars). When a genuine-OHLC source (the
            // Dukascopy store) fails and Yahoo answers, the payload is still
            // SERVED — the chart needs observations — but it is ANNOTATED with the
            // close-only share so the frontend can disclose exactly what it paints
            // instead of presenting observations as candles.
            const annotateCloseOnly = (r) => {
                if (!fxIntraday || interval !== "1m" || !Array.isArray(r?.bars) || !r.bars.length)
                    return r;
                if (String(r.source || "").startsWith("fx-store"))
                    return r; // genuine full-tick OHLC
                const share = flatShare(r.bars);
                if (share < 0.05)
                    return r;
                return {
                    ...r,
                    closeOnlyShare: Math.round(share * 1000) / 10, // percent, 1 decimal
                    note: `close-only share ${Math.round(share * 100)}% (Yahoo 1m fallback) — genuine Dukascopy OHLC replaces this as the store heals`,
                };
            };
            for (const attempt of chain) {
                try {
                    const result = { ok: true, ...(await attempt()) };
                    const tooStale = !periodMode && interval !== "1d" && Number(result.delaySec ?? 0) > 2700;
                    if (tooStale) {
                        if (!staleResult || Number(result.delaySec ?? 0) < Number(staleResult.delaySec ?? 1e9))
                            staleResult = result;
                        continue;
                    }
                    return annotateCloseOnly(result);
                }
                catch (e) {
                    // stooq has no 1m CSV at all — skip it silently for 1m and let the
                    // next source answer instead of burying the real error
                    if (attempt === fromStooq && String(e?.message).includes("STOOQ_NO_1M")) {
                        if (!firstErr)
                            firstErr = e;
                        continue;
                    }
                    if (!firstErr)
                        firstErr = e;
                }
            }
            if (staleResult)
                return annotateCloseOnly(staleResult);
            throw firstErr instanceof Error ? firstErr : new Error(String(firstErr));
        });
        // Phase 22 — live-tail repaint per REQUEST: the bars cache serves 12s-fresh
        // history, but TrueFX ticks are ~0s fresh (measured, phase19 matrix). For
        // FX intraday the CURRENT TrueFX BID is folded onto the tail on every
        // request — a 2s client poll now moves the last candle at genuine tick
        // cadence instead of the cache cadence. Same guards as the builder's own
        // paint (stale-gap + outlier refusal in mergeSpotBars; never in period
        // mode, never for futures-labeled payloads).
        let final = payload;
        if (fxIntraday && !periodMode && Array.isArray(final?.bars) && final.bars.length) {
            // Phase 31: server-side session filter for the WHOLE FX intraday
            // payload. fromFxStore filters its own union, but the chain fallbacks
            // (Yahoo/TwelveData) still emit weekend bars for EURUSD/GBPUSD, and
            // any source can carry minutes written before the recorder gate. The
            // backend drops them here so no frontend hiding is involved.
            // fxIntraday is intraday by definition (≤60m); daily/weekly buckets
            // never enter this branch, so their Monday/midnight anchors are safe.
            try {
                // P115-CPU §3a — memoize by array identity: final.bars IS the cached
                // barsCache array (never mutated — copy-on-write), so one filter pass
                // per 12s cache generation replaces one pass per 2s request.
                let fb = closedFilterMemo.get(final.bars)?.bars;
                if (!fb) {
                    fb = filterClosedCandles(bareCode, final.bars);
                    closedFilterMemo.set(final.bars, { bars: fb });
                }
                if (fb.length !== final.bars.length)
                    final = { ...final, bars: fb, closedDropped: final.bars.length - fb.length };
            }
            catch { /* filtering is best-effort — the payload still passes validation */ }
            const marketLive = marketHours(bareCode).open; // Phase 28 §3: no tail paint on a closed market
            try {
                const t = (await truefxQuotes())[bareCode];
                // Phase 24 D6: paint the TrueFX BID tail ONLY onto BID-consistent
                // history (the Dukascopy store). Painting BID onto Yahoo/TwelveData
                // MID history created a ~0.5-1 pip price-side seam at the live
                // junction with no disclosure — the tail now leaves MID series as
                // MID (its tail just refreshes on the next cache generation).
                const bidConsistent = typeof final.source === "string" && final.source.startsWith("fx-store");
                if (t?.bid > 0 && bidConsistent && marketLive) {
                    void recordFxLiveBids({ [bareCode]: t.bid }, t.ts || undefined);
                    // copy-on-write: mergeSpotBars mutates its input — never mutate the
                    // cached array the next cache generation will read from
                    const bars2 = final.bars.slice();
                    if (mergeSpotBars(bars2, t.bid, interval)) {
                        final = { ...final, bars: bars2, at: Date.now(), liveTail: "truefx" };
                    }
                }
                else if (t?.bid > 0 && marketLive) {
                    // the observation still feeds the live-minute recorder (fromFxStore
                    // unions it back in) — only the direct series paint is skipped
                    void recordFxLiveBids({ [bareCode]: t.bid }, t.ts || undefined);
                }
            }
            catch { /* TrueFX hiccup — serve the cached payload as-is */ }
        }
        res.setHeader("Cache-Control", "s-maxage=15, stale-while-revalidate=45");
        return res.status(200).json(final);
    }
    catch (err) {
        return res.status(200).json({ ok: false, error: "FEED_UNAVAILABLE", detail: String(err?.message || err) });
    }
};
// P115-CPU §6 — consolidated watchlist daily bars: ONE request replaces the
// per-instrument fan-out (10-12 parallel Vercel invocations every 45s per
// terminal tab). Every symbol is served by the SAME quotesHandler code path
// via an in-process re-entry (synthetic URL) — cache keys, provider
// precedence, session filters and payload shapes are byte-identical to the
// old per-request behavior. A failing instrument answers ok:false for
// itself only; the other instruments are unaffected (per-symbol isolation
// is preserved by Promise.all + per-symbol try/catch).
export default handle(quotesHandler);
