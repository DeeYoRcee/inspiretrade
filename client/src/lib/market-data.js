/**
 * Market data layer — REAL data only, no generated prices.
 *
 * Provider abstraction:
 *  - BinanceProvider: real live crypto via public REST + WebSocket (no key).
 *  - QuotesProvider : real (delayed) forex/metals/indices via our server proxy
 *                     /api/quotes → Yahoo Finance (polling).
 * On failure the caller gets a thrown error and renders an error state with a
 * retry button — the chart never falls back to synthetic candles.
 *
 * Every feed normalizes to Bar[] (UNIX seconds UTC) and supports:
 *  - loadFeed(symbol, tf) once
 *  - subscribeFeed(symbol, tf, cb) live updates with duplicate-candle protection
 *  - automatic reconnect with backoff (WS) / polling interval (REST)
 */
import { authedFetch } from "@/lib/api";
import { getAllPrices } from "@/lib/price-store";
import { getInstrument, INSTRUMENTS, BINANCE_INTERVAL, YAHOO_INTERVAL, YAHOO_AGGREGATE, TF_SECONDS, aggregateBars, } from "@shared/terminal";
// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function dedupSort(bars) {
    const map = new Map();
    for (const b of bars)
        map.set(b.time, b);
    return [...map.values()].sort((a, b) => a.time - b.time);
}
/**
 * Upsert one bar into the live series. Hot path: called on EVERY tick.
 * Same-time ticks update the last element IN PLACE (no copy, no sort) — the
 * old copy+sort per tick was O(n log n) of main-thread work per chart.
 */
function upsert(bars, bar, maxBars = 6000) {
    // canonical hot-path implementation (shared/candle-core.ts, unit-tested):
    // same-bucket in-place update · append on timeframe close · safe out-of-order insert
    return upsertBar(bars, bar, {
        onDuplicate: () => statsState.duplicateBars++,
        onOutOfOrder: () => statsState.outOfOrderTicks++,
    }, maxBars);
}
/**
 * Deterministic seeded random walk — REMOVED.
 * Policy: the chart must never display generated prices. When a real feed is
 * unavailable the UI shows a clear error state with a retry button instead.
 */
// ---------------------------------------------------------------------------
// Binance (crypto — real live)
// ---------------------------------------------------------------------------
import { validateBars, dedupeBars, checkBar, minuteIslandFilter, staleRunFilter, flatShare, repairOutlierExtremes, bucketStart } from "@shared/feed-validation";
import { upsertBar, wsBackoffDelay, nextEndpointIndex } from "@shared/candle-core";
// Endpoints are tried in order and rotate on failure. The last WS entry and
// second REST host are Binance's official PUBLIC MARKET-DATA mirrors on a
// different domain (binance.vision) — ISP-level blocks of binance.com (common
// in several regions) do not take the live feed down with them.
const WS_ENDPOINTS = ["wss://stream.binance.com:9443", "wss://stream.binance.com:443", "wss://data-stream.binance.vision"];
const REST_HOSTS = ["https://api.binance.com", "https://data-api.binance.vision"];
const CONNECT_TIMEOUT_MS = 4000; // a blocked socket often hangs CONNECTING forever — force failover
// ---- PHASE 99 — Binance USDⓈ-M FUTURES (XAUUSDT Perpetual) ---------------
// Official futures endpoints, no keys, public market data only. There is NO
// official binance.vision mirror for futures, so the REST failover is the
// server's own /api/quotes?action=bin-klines proxy (cached, rate-limit-aware).
// Price convention for the whole instrument: Binance LAST price — klines are
// last-price candles, execution quotes come from the same last price; Mark
// and Index prices are never mixed in (audit measured them ~0.1 / ~1.8 apart).
const WS_ENDPOINTS_FUT = ["wss://fstream.binance.com"];
const FAPI_HOSTS = ["https://fapi.binance.com"];
/** futures REST: direct fapi first, then the server proxy (20s cache + retry
 *  upstream). The proxy is ALSO what keeps US/geo-restricted networks alive
 *  when they can reach neither fapi directly nor through their ISP. */
async function fapiGet(path) {
    let lastErr;
    for (const host of FAPI_HOSTS) {
        try {
            const res = await fetch(`${host}${path}`, { signal: AbortSignal.timeout(12000) });
            if (!res.ok)
                throw new Error(`fapi ${res.status}`);
            return await res.json();
        }
        catch (e) {
            lastErr = e;
        }
    }
    // proxy fallback — only for the GET paths the proxy actually serves
    const q = path.startsWith("/fapi/v1/") ? path.slice("/fapi/v1/".length).split("?") : null;
    if (q && q.length === 2) {
        const action = q[0] === "klines" ? "bin-klines" : q[0] === "ticker/24hr" ? "bin-ticker24" : null;
        if (action) {
            try {
                const proxied = await authedFetch(`/api/quotes?action=${action}&${q[1]}`);
                if (proxied?.ok && proxied.klines)
                    return proxied.klines;
                if (proxied?.ok && proxied.ticker)
                    return proxied.ticker;
                // P99.1 — surface the PROXY's real upstream reason (the honest
                // unavailable state) instead of the misleading browser "Failed to
                // fetch": the owner must see WHERE the feed died.
                throw new Error(`proxy: ${proxied?.error || "no data"}`);
            }
            catch (e) {
                if (String(e?.message || "").startsWith("proxy:"))
                    throw e;
                throw new Error(`proxy: ${e?.message || e}`);
            }
        }
    }
    throw lastErr ?? new Error("fapi unreachable");
}
class BinanceProvider {
    /** false = spot family (crypto) · true = USDⓈ-M futures family (XAUUSDT).
     *  The flag chooses the WS host family only — REST routes by the
     *  instrument's underlier so one instance can serve both safely. */
    constructor(fut = false) {
        this.fut = fut;
        this.ws = null;
        this.streams = new Map(); // "SYM:tf" → "sym@kline_int"
        this.streamToKey = new Map(); // incoming frame route
        this.meta = new Map();
        this.restHostIdx = 0;
        this.wsEpIdx = 0;
        this.wsWorks = false; // current endpoint delivered at least one frame
        this.backoff = 1000;
        this.lastMsgAt = 0;
        // Phase 59: per-key freshness stamps (combined socket serves many streams)
        this.lastMsgAtByKey = new Map();
        this.connectTimer = null;
        this.watchdog = null;
        this.polls = new Map();
        this.listeners = new Map();
        this.history = new Map();
        this.loadedAt = new Map();
    }
    async load(symbol, tf) {
        const key = `${symbol}:${tf}`;
        // short-lived fresh cache — instant timeframe switching / remounts
        const fresh = this.history.get(key);
        // Phase 59: deliver a COPY. The cached array is the same object upsertBar
        // mutates in place — when the chart received the raw reference, its
        // "same array" aliasing detection silently disabled the pureAppend fast
        // path (timeIdx upkeep + prev-bar revision repaints) for Binance charts.
        if (fresh && Date.now() - (this.loadedAt.get(key) ?? 0) < 15000)
            return fresh.slice();
        const bars = await this.fetchRecent(symbol, tf, 1000);
        this.history.set(key, bars);
        this.loadedAt.set(key, Date.now());
        return bars.slice();
    }
    /**
     * One-shot 24h ticker snapshot for the watchlist/explorer: { lastPrice,
     * priceChangePercent, open/high/low } per Binance symbol — a single REST
     * round-trip for every crypto row. The extra OHLC fields are the same
     * 24hr response's own numbers (no extra call, no synthetic data).
     */
    async ticker24h(binanceSymbols) {
        if (!binanceSymbols.length)
            return {};
        const out = {};
        // P99 — futures perps cannot join the spot batch (different host, single-
        // symbol endpoint): fetch each through fapiGet; a perp failure must never
        // kill the crypto rows (and vice versa).
        const futSyms = binanceSymbols.filter((b) => INSTRUMENTS.find((i) => i.binance === b)?.underlier === "futures");
        const spotSyms = binanceSymbols.filter((b) => !futSyms.includes(b));
        for (const b of futSyms) {
            try {
                const t = await fapiGet(`/fapi/v1/ticker/24hr?symbol=${b}`);
                const price = Number(t.lastPrice);
                const changePct = Number(t.priceChangePercent);
                if (!(price > 0))
                    continue;
                const open = Number(t.openPrice), high = Number(t.highPrice), low = Number(t.lowPrice);
                out[String(t.symbol)] = { price, changePct: Number.isFinite(changePct) ? changePct : 0, open: open > 0 ? open : null, high: high > 0 ? high : null, low: low > 0 ? low : null };
            }
            catch { /* perp ticker transient — next refresh retries */ }
        }
        if (!spotSyms.length)
            return out;
        const q = encodeURIComponent(JSON.stringify(spotSyms));
        const raw = await this.restGet(`/api/v3/ticker/24hr?symbols=${q}`);
        for (const t of raw) {
            const price = Number(t.lastPrice);
            const changePct = Number(t.priceChangePercent);
            if (!(price > 0))
                continue;
            const open = Number(t.openPrice), high = Number(t.highPrice), low = Number(t.lowPrice);
            out[String(t.symbol)] = {
                price,
                changePct: Number.isFinite(changePct) ? changePct : 0,
                open: open > 0 ? open : null,
                high: high > 0 ? high : null,
                low: low > 0 ? low : null,
            };
        }
        return out;
    }
    /** Daily closes for watchlist sparklines — one small REST call, no side
     *  effects on the series store (Phase 35). */
    async dailyCloses(symbol, limit = 30) {
        const inst = getInstrument(symbol);
        if (!inst?.binance)
            return [];
        try {
            const raw = await this.restGet(`/api/v3/klines?symbol=${inst.binance}&interval=1d&limit=${limit}`);
            return raw.map((k) => +k[4]).filter((c) => Number.isFinite(c) && c > 0);
        }
        catch {
            return [];
        }
    }
    /** REST klines fetch — used for history AND for gap-fill / safety polling. */
    async fetchRecent(symbol, tf, limit, endTime) {
        const inst = getInstrument(symbol);
        const endQ = endTime != null ? `&endTime=${endTime}` : "";
        // P99 — futures perps (XAUUSDT) read /fapi/v1 klines (LAST-price candles);
        // spot crypto keeps /api/v3. Same raw kline shape (12 fields), same mapping.
        const raw = inst.underlier === "futures"
            ? await fapiGet(`/fapi/v1/klines?symbol=${inst.binance}&interval=${BINANCE_INTERVAL[tf]}&limit=${limit}${endQ}`)
            : await this.restGet(`/api/v3/klines?symbol=${inst.binance}&interval=${BINANCE_INTERVAL[tf]}&limit=${limit}${endQ}`);
        const mapped = raw.map((k) => ({
            time: Math.floor(k[0] / 1000), open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5],
            takerBuy: k[9] != null ? +k[9] : undefined,
        }));
        // Phase 10: every provider response passes OHLC validation (repair H/L
        // envelope, reject broken bars) before it can reach the chart
        const checked = validateBars(mapped);
        if (checked.invalid)
            statsState.invalidBars += checked.invalid;
        if (checked.repaired)
            statsState.repairedBars += checked.repaired;
        return checked.bars;
    }
    /**
     * Progressive history: fetch up to `limit` closed candles OLDER than
     * `beforeTime` (exclusive). The chart prepends them when the user scrolls
     * or zooms out to the left edge. Binance-only — Yahoo ranges are fixed.
     */
    async loadOlder(symbol, tf, beforeTime, limit = 1000) {
        const raw = await this.fetchRecent(symbol, tf, limit, beforeTime * 1000 - 1);
        return raw.filter((b) => b.time < beforeTime);
    }
    /**
     * Phase 24 D3: merge scroll-back candles into the provider's OWN history —
     * the chart used to hold them only in its local ref, so the next WS frame
     * (which carries the provider's shorter series) wiped them 1-2s later and
     * every scroll re-fetched in a loop. Existing bars win on conflict.
     */
    prependHistory(symbol, tf, older) {
        const key = `${symbol}:${tf}`;
        if (!older.length)
            return;
        const map = new Map();
        for (const b of this.history.get(key) || [])
            map.set(b.time, b);
        for (const b of older) {
            if (!map.has(b.time))
                map.set(b.time, b);
        }
        const merged = [...map.values()].sort((a, b) => a.time - b.time);
        this.history.set(key, merged);
    }
    /** REST with mirror failover: api.binance.com blocked → data-api.binance.vision.
     * P113 (owner): each attempt now carries a 12s abort timeout — a blocked or
     * hanging host used to stall the terminal's first candle load indefinitely
     * before failover could kick in (same budget as the 12s fapiGet timeout). */
    async restGet(path) {
        let lastErr;
        for (let attempt = 0; attempt < REST_HOSTS.length; attempt++) {
            const idx = (this.restHostIdx + attempt) % REST_HOSTS.length;
            try {
                const res = await fetch(`${REST_HOSTS[idx]}${path}`, { signal: AbortSignal.timeout(12000) });
                if (!res.ok)
                    throw new Error(`binance ${res.status}`);
                const json = await res.json();
                this.restHostIdx = idx; // remember the working host
                return json;
            }
            catch (e) {
                lastErr = e;
            }
        }
        throw lastErr ?? new Error("binance REST unreachable");
    }
    /** Fetch the last 2 klines and upsert them into the series (gap-fill).
     * Phase 24 D2: bars fold SEQUENTIALLY against the evolving series (the old
     * two-at-once fold overwrote the first bar's volume/H/L when both landed
     * in the same bucket). Sub-minute aggregation is gone — the raw bar is
     * used directly. */
    async resync(key, isRealtime = true) {
        const m = this.meta.get(key);
        if (!m || !this.listeners.get(key)?.size)
            return;
        // Phase 59: fetch enough klines to cover the actual outage gap. The old
        // hardcoded "last 2 klines" made any disruption longer than 2 candle
        // periods (background-tab throttle, NAT blip, endpoint failover) a
        // PERMANENT hole — the missing candles were never fetched again.
        const existing = this.history.get(key) || [];
        const step = TF_SECONDS[m.tf] ?? 60;
        const lastT = existing.length ? existing[existing.length - 1].time : 0;
        const missed = lastT
            ? Math.min(300, Math.max(2, Math.ceil((Date.now() / 1000 - lastT) / step) + 1))
            : 2;
        const recentRaw = await this.fetchRecent(m.symbol, m.tf, missed);
        if (!recentRaw.length)
            return;
        let bars = this.history.get(key) || [];
        let changed = false;
        for (const b of recentRaw) {
            const prev = bars.find((x) => x.time === b.time);
            if (!prev || prev.open !== b.open || prev.close !== b.close || prev.high !== b.high || prev.low !== b.low || prev.volume !== b.volume)
                changed = true;
            bars = upsert(bars, b, 20000);
        }
        if (!changed)
            return;
        this.history.set(key, bars);
        this.loadedAt.set(key, Date.now());
        markTick();
        const lastBar = bars[bars.length - 1];
        this.listeners.get(key)?.forEach((c) => c({ bars, lastBar, isRealtime }));
    }
    subscribe(symbol, tf, cb) {
        const inst = getInstrument(symbol);
        const key = `${symbol}:${tf}`;
        const stream = `${inst.binance.toLowerCase()}@kline_${BINANCE_INTERVAL[tf]}`;
        if (!this.listeners.has(key))
            this.listeners.set(key, new Set());
        this.listeners.get(key).add(cb);
        const isNew = !this.streams.has(key);
        this.streams.set(key, stream);
        this.streamToKey.set(stream, key);
        this.meta.set(key, { symbol, tf });
        // ONE socket serves every open chart via a combined stream — a second
        // chart must never steal the first one's live feed (multi-chart layouts)
        if (!this.ws)
            this.openSocket();
        else if (isNew && this.ws.readyState === WebSocket.OPEN) {
            try {
                this.ws.send(JSON.stringify({ method: "SUBSCRIBE", params: [stream], id: Date.now() % 1e9 }));
            }
            catch { /* resync covers it */ }
        }
        this.startWatchdog();
        // REST safety poll (2s): the chart must NEVER freeze. While the WS is
        // healthy (a message within the last 5s) the guard makes it free; the
        // moment the WS goes stale (blocked network, dead NAT, region issue) this
        // poll upserts the last 2 klines and keeps the candle moving.
        if (!this.polls.has(key)) {
            this.polls.set(key, setInterval(() => {
                // per-key freshness: `lastMsgAt` is global — with one dead stream and
                // several live ones on the combined socket the dead key could never
                // REST-resync. Track the last frame seen for THIS stream's key.
                const lastForKey = this.lastMsgAtByKey.get(key) ?? this.lastMsgAt;
                if (this.history.get(key)?.length && Date.now() - lastForKey < 5000)
                    return;
                void this.resync(key, false).catch(() => { });
            }, 2000));
        }
        return () => {
            const set = this.listeners.get(key);
            set?.delete(cb);
            if (set && set.size === 0) {
                const p = this.polls.get(key);
                if (p) {
                    clearInterval(p);
                    this.polls.delete(key);
                }
                const stream = this.streams.get(key);
                this.streams.delete(key);
                if (stream)
                    this.streamToKey.delete(stream);
                this.meta.delete(key);
                if (this.ws && this.ws.readyState === WebSocket.OPEN && stream) {
                    try {
                        this.ws.send(JSON.stringify({ method: "UNSUBSCRIBE", params: [stream], id: Date.now() % 1e9 }));
                    }
                    catch { /* socket dying anyway */ }
                }
                if (this.streams.size === 0 && this.ws) {
                    const ws = this.ws;
                    this.ws = null;
                    if (this.connectTimer) {
                        clearTimeout(this.connectTimer);
                        this.connectTimer = null;
                    }
                    if (this.watchdog) {
                        clearInterval(this.watchdog);
                        this.watchdog = null;
                    }
                    try {
                        ws.close();
                    }
                    catch { /* already dead */ }
                }
            }
        };
    }
    /** Kills a silently-dead socket: kline streams push every ~1-2s when live. */
    startWatchdog() {
        if (this.watchdog)
            return;
        this.watchdog = setInterval(() => {
            if (this.ws && this.ws.readyState === WebSocket.OPEN && Date.now() - this.lastMsgAt > 15000) {
                this.lastMsgAt = Date.now(); // avoid double-fire while reconnecting
                this.ws.close(); // onclose → reconnect (with REST resync)
            }
        }, 5000);
    }
    /** ONE combined-stream socket for every open chart. Endpoints are tried in
     * order and rotate on failure — data-stream.binance.vision is Binance's
     * official market-data mirror on a DIFFERENT domain, so ISP-level blocks of
     * binance.com (region issues) do not take the live feed down with it. */
    openSocket() {
        const list = [...this.streams.values()];
        if (!list.length || this.ws)
            return;
        setConn({ binance: "connecting" });
        const epList = this.fut ? WS_ENDPOINTS_FUT : WS_ENDPOINTS;
        const host = epList[this.wsEpIdx % epList.length];
        const ws = new WebSocket(`${host}/stream?streams=${list.join("/")}`);
        this.ws = ws;
        this.lastMsgAt = Date.now();
        // a blocked socket often hangs CONNECTING forever — force failover
        this.connectTimer = setTimeout(() => { try {
            ws.close();
        }
        catch { /* already dead */ } }, CONNECT_TIMEOUT_MS);
        ws.onopen = () => {
            if (this.connectTimer) {
                clearTimeout(this.connectTimer);
                this.connectTimer = null;
            }
            this.backoff = 1000;
            setConn({ binance: "connected" });
            // explicit SUBSCRIBE covers streams added while the socket was opening
            try {
                ws.send(JSON.stringify({ method: "SUBSCRIBE", params: [...this.streams.values()], id: Date.now() % 1e9 }));
            }
            catch { /* the combined URL already carries them */ }
            for (const key of this.streams.keys())
                void this.resync(key).catch(() => { });
        };
        ws.onmessage = (ev) => {
            this.lastMsgAt = Date.now();
            this.wsWorks = true;
            setConn({ binance: "connected" });
            try {
                const payload = JSON.parse(ev.data);
                const k = payload?.data?.k ?? payload?.k;
                if (!k)
                    return;
                const key = payload?.stream
                    ? this.streamToKey.get(payload.stream)
                    : (this.streamToKey.size === 1 ? [...this.streamToKey.values()][0] : undefined);
                if (!key)
                    return;
                this.lastMsgAtByKey.set(key, Date.now()); // per-key freshness (dead-stream detection)
                const bar = { time: Math.floor(k.t / 1000), open: +k.o, high: +k.h, low: +k.l, close: +k.c, volume: +k.v, takerBuy: k.V != null ? +k.V : undefined };
                const chk = checkBar(bar);
                if (!chk.ok) {
                    statsState.invalidBars++;
                    return;
                } // corrupted frame — never reach the chart
                if (chk.repaired) {
                    statsState.repairedBars++;
                    bar.high = Math.max(bar.high, bar.open, bar.close);
                    bar.low = Math.min(bar.low, bar.open, bar.close);
                }
                // Phase 59: 20000-bar live cap (was 6000) — at 6000 the very next WS
                // frame spliced out freshly prepended scroll-back candles (they
                // appeared then vanished ~1s later on every deep-scroll attempt)
                const bars = upsert(this.history.get(key) || [], bar, 20000);
                this.history.set(key, bars);
                this.loadedAt.set(key, Date.now());
                markTick();
                this.listeners.get(key)?.forEach((cb) => cb({ bars, lastBar: bar, isRealtime: true }));
            }
            catch { /* malformed frame — skip */ }
        };
        ws.onclose = () => {
            if (this.connectTimer) {
                clearTimeout(this.connectTimer);
                this.connectTimer = null;
            }
            this.ws = null;
            if (this.streams.size === 0) {
                setConn({ binance: "offline" });
                return;
            } // last chart unmounted — normal shutdown
            setConn({ binance: "reconnecting" });
            // an endpoint that never delivered a frame is effectively blocked → rotate
            this.wsEpIdx = nextEndpointIndex(this.wsEpIdx, (this.fut ? WS_ENDPOINTS_FUT : WS_ENDPOINTS).length, this.wsWorks);
            this.wsWorks = false;
            const delay = this.backoff;
            this.backoff = wsBackoffDelay(this.backoff);
            setTimeout(() => { if (this.streams.size && !this.ws)
                this.openSocket(); }, delay);
        };
        ws.onerror = () => { try {
            ws.close();
        }
        catch { /* nothing */ } };
    }
}
// ---------------------------------------------------------------------------
// Quotes proxy (forex / metals / indices — real but delayed)
// ---------------------------------------------------------------------------
// ---- Phase 23 §5: deep history reads (server day-shard store) --------------
// The hist engine (api/_src/lib/hist.ts) holds years of genuine candles
// (stooq spot / Dukascopy / TwelveData) in per-day shards. Recorded live
// observations always WIN on conflicting timestamps — provider shards fill
// everything before them. Empty-window results are cached for 10 min so a
// not-yet-backfilled instrument never hammers the endpoint.
const histEmptyAt = new Map();
const lastHistNote = new Map();
// P115-CPU §4 — bounded result cache for NON-EMPTY hist windows. The metals
// deep layer re-requests the same day-rounded window on every chart load AND
// every 30s resync (deepenSpotHistory → fetchHistRange), so each open metals
// chart re-downloaded and re-validated up to ~200 days of 1m bars every 30s.
// Deep history is immutable between backfills: cached rows are replayed
// as-is (honest gaps preserved) and the recorded/live layers always win the
// merge (P88 later-wins), so the newest minutes never come from this cache.
// Keys are DAY-rounded — the window endpoints (now−200d, now) drift by
// seconds per call but land in the same day buckets. invalidateHistRangeCache
// is exported for backfill/repair completion hooks; the 10-min TTL bounds
// any hook that misses, and the server generation bump protects exactness.
const histRangeCache = new Map();
const HIST_RANGE_TTL_MS = 10 * 60000;
const HIST_RANGE_MAX_ENTRIES = 24;
function histRangeKey(symbol, tf, fromSec, toSec) {
    return `${symbol}:${tf}:${Math.floor(fromSec / 86400)}:${Math.floor(toSec / 86400)}`;
}
export function invalidateHistRangeCache(symbol, tf) {
    if (!symbol && !tf) {
        histRangeCache.clear();
        return;
    }
    const suffix = tf ? `:${tf}` : "";
    for (const key of [...histRangeCache.keys()]) {
        if (symbol && !key.startsWith(`${symbol}:`))
            continue;
        if (tf && !key.endsWith(suffix))
            continue;
        histRangeCache.delete(key);
    }
}
async function fetchHistRange(symbol, tf, fromSec, toSec) {
    const cacheKey = `${symbol}:${tf}`;
    if (TF_SECONDS[tf] < 60)
        return { bars: [], note: "" }; // sub-minute: no stored history exists (live-built only)
    if (Date.now() - (histEmptyAt.get(cacheKey) || 0) < 600000)
        return { bars: [], note: "" };
    // P115-CPU §4 — non-empty window cache (day-rounded key, 10-min TTL, LRU)
    const resultKey = histRangeKey(symbol, tf, fromSec, toSec);
    const cached = histRangeCache.get(resultKey);
    if (cached && Date.now() - cached.at < HIST_RANGE_TTL_MS) {
        histRangeCache.delete(resultKey);
        histRangeCache.set(resultKey, cached); // LRU refresh
        return { bars: cached.bars, note: cached.note };
    }
    // PHASE 67 §8 — bounded retry with partial-result support: a transient
    // network failure (cold start, tab waking, authedFetch abort) used to be
    // treated the same as "window genuinely empty", so the emptiness CACHE hid
    // the whole window for 10 minutes. Now: one retry on network failure; only
    // an explicit EMPTY response from a working engine marks the window empty.
    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            const res = await authedFetch(`/api/quotes?action=hist-range&symbol=${encodeURIComponent(symbol)}&tf=${tf}&from=${Math.floor(fromSec)}&to=${Math.floor(toSec)}`);
            if (res?.ok && Array.isArray(res.bars) && res.bars.length) {
                // client-side defense-in-depth: never trust the wire (§8)
                const checked = validateBars(res.bars);
                const note = Object.keys(res.providers || {})[0] || "provider";
                lastHistNote.set(cacheKey, note);
                histRangeCache.set(resultKey, { at: Date.now(), bars: checked.bars, note });
                if (histRangeCache.size > HIST_RANGE_MAX_ENTRIES) {
                    const oldest = histRangeCache.keys().next().value;
                    if (oldest && oldest !== resultKey)
                        histRangeCache.delete(oldest);
                }
                return { bars: checked.bars, note };
            }
            break; // engine answered, window is (still) empty — honest emptiness
        }
        catch {
            if (attempt === 0) {
                await new Promise((r) => setTimeout(r, 500)); // bounded — never overload the API
                continue;
            }
            // BOTH attempts failed: serve nothing but do NOT mark the window empty
            // — the next caller retries instead of finding a 10-minute lie.
            return { bars: [], note: "" };
        }
    }
    histEmptyAt.set(cacheKey, Date.now());
    return { bars: [], note: "" };
}
/** Chart scroll-back loader: genuine stored history OLDER than the chart's
 * first bar — prepended by PriceChart's range handler without a reload. */
export async function quotesHistOlder(symbol, tf, beforeTime, targetBars = 3000) {
    if (beforeTime <= 0 || TF_SECONDS[tf] < 60)
        return [];
    const sec = TF_SECONDS[tf] || 60;
    const span = Math.min(targetBars * sec, 365 * 86400);
    const { bars } = await fetchHistRange(symbol, tf, Math.max(beforeTime - span, 0), beforeTime - 1);
    const out = bars.filter((b) => b.time < beforeTime);
    // Phase 26: the user panned into a region the shared store has not filled
    // yet — kick ONE resumable metals fill step (per-symbol cooldown) so the
    // next pan finds real candles. Metals only: the forex 1m chain self-heals
    // its own store via backfill-fx, and crypto is natively deep via Binance.
    if (out.length < 200)
        maybeFireDeepHeal(symbol, tf);
    return out;
}
// ---- Phase 26: metals deep-history self-heal --------------------------------
// The day-shard store used to fill ONLY via the admin panel, so an ordinary
// user's XAUUSD M1 chart ended at "today − 30 days" (the recorded window)
// and every pan into the past found nothing — "XAUUSD shows nothing above
// Oct 23". Dukascopy metals are keyless and free, so any signed-in session
// can now advance the SHARED store: one resumable `backfill-metals` step
// (~90 day files, wall-clock bounded server-side, 600 files/day global cap)
// per symbol+tf cooldown. The store is global RTDB — once one device fills
// it, every device's chart reads the deep candles.
const deepHealAt = new Map();
export function maybeFireDeepHeal(symbol, tf) {
    const ck = `${symbol}:${tf}`;
    if (Date.now() - (deepHealAt.get(ck) || 0) < 120000)
        return; // Phase 28: every 2 min
    deepHealAt.set(ck, Date.now());
    if (symbol === "XAUUSD" || symbol === "XAGUSD") {
        authedFetch("/api/quotes?action=backfill-metals", { symbol, tf })
            // P115-CPU §4 — a successful backfill step changed day-shard content:
            // drop the client's cached hist windows for this symbol so the deep
            // layer refetches (the server generation bump protects exactness too).
            .then((res) => { if (res && (Number(res?.written) > 0 || Array.isArray(res?.days)))
            invalidateHistRangeCache(symbol); })
            .catch(() => { });
        maybePurgeWeekendCandles();
    }
    // Phase 31: EURUSD/GBPUSD ride the same shared-store self-heal through the
    // backfill-deep action (tf=1m → Dukascopy walk; higher tf → shard fold),
    // so scrolling an empty intraday past starts filling it for every device.
    if (symbol === "EURUSD" || symbol === "GBPUSD") {
        authedFetch("/api/quotes?action=backfill-deep", { symbol, tf })
            .then((res) => { if (res && (Number(res?.written) > 0 || Array.isArray(res?.days)))
            invalidateHistRangeCache(symbol); })
            .catch(() => { });
    }
}
// Phase 28 §9: once per 6h per device, an admin session purges the
// provably-false closed-session (weekend) candles from the shared spotTicks
// store. Non-admin sessions get a silent 403 and stop retrying for a day —
// deletion only ever runs with the admin gate, and only removes candles
// whose timestamps fall inside closed sessions (never genuine ones).
function maybePurgeWeekendCandles() {
    try {
        const key = "purge-weekend-at";
        const stamp = Number(localStorage.getItem(key) || 0);
        const backoff = getSpotState().state === "live" && stamp ? 6 * 3600 * 1000 : 24 * 3600 * 1000;
        if (Date.now() - stamp < backoff)
            return;
        localStorage.setItem(key, String(Date.now()));
        authedFetch("/api/quotes?action=purge-weekend", { symbols: ["XAUUSD", "XAGUSD"] })
            .then((res) => {
            if (res && res.ok === false && String(res.error || "").includes("admin-only")) {
                localStorage.setItem(key, String(Date.now() + 18 * 3600 * 1000)); // non-admin — sleep 24h total
            }
        })
            .catch(() => { });
    }
    catch { /* localStorage unavailable */ }
}
class QuotesProvider {
    constructor() {
        this.timers = new Map();
        this.listeners = new Map();
        this.history = new Map();
        this.loadedAt = new Map();
        this.inflight = new Set();
        this.source = new Map(); // "yahoo" | "stooq" — surfaced in the feed message
        // P49 §1 — per-subscription live-tail recovery timestamps (event-driven catch-up)
        this.lastSpotCatchupAt = new Map();
        this.spotOffs = new Map(); // per-key unsubscribes from the shared spot ticker
        this.spotProviderBars = new Map(); // code → Twelve Data backfill bars
        // PHASE 67 §8 (MEDIUM-10) — instance-level server-candle cache: full window
        // read every 5 min, ordered tail reads in between (per-call closures reset
        // on every resync, which made the tail path inert and kept full reads).
        this.serverSpotCache = new Map();
        this.spotServerFullAt = new Map();
        this.SERVER_FULL_TTL_MS = 5 * 60000;
        this.identity = new Map(); // "spot" | "futures" — what the response actually represented
        // Phase 24 D3: scroll-back extensions kept SEPARATELY and re-merged into
        // every loadNetwork result — the poll replaces this.history from the wire,
        // so a naive prepend there would be wiped on the next 2s tick
        this.extended = new Map();
        /**
         * Phase 29 — background deep-history loader for metals charts. Layers,
         * later wins per bucket: stooq SPOT daily (full history, daily+) → hist
         * day shards → server-folded recorded store → the recorded aggregate.
         * Nothing fabricated; every layer passed validateBars on both sides.
         */
        /** Phase 33: in-flight deep merges per symbol:tf — the chart awaits them
         * so the FIRST visit repaints the full history without a tf round-trip. */
        this.deepPending = new Map();
    }
    prependHistory(symbol, tf, older) {
        const key = `${symbol}:${tf}`;
        if (!older.length)
            return;
        const map = new Map();
        for (const b of this.extended.get(key) || [])
            map.set(b.time, b);
        for (const b of this.history.get(key) || [])
            map.set(b.time, b); // live series wins on overlap
        for (const b of older) {
            if (!map.has(b.time))
                map.set(b.time, b);
        }
        let merged = [...map.values()].sort((a, b) => a.time - b.time);
        // Phase 59: bound the extension store (was unbounded for the whole
        // session — every panned symbol:tf kept its full older-history copy)
        if (merged.length > 20000)
            merged = merged.slice(merged.length - 20000);
        this.extended.set(key, merged);
        // extended also seeds history directly so reads between polls see it
        this.history.set(key, merged);
    }
    /** Fold the stored extension back into a fresh server response (server wins
     * on overlapping times — its bars are the newest observation). */
    mergeExtended(key, bars) {
        const ext = this.extended.get(key);
        if (!ext?.length)
            return bars;
        const firstWire = bars.length ? bars[0].time : Infinity;
        const older = ext.filter((b) => b.time < firstWire);
        if (!older.length)
            return bars;
        return [...older, ...bars];
    }
    /** Drop the extension when the key is fully unsubscribed (memory bound). */
    forgetExtended(key) {
        if (!this.listeners.get(key)?.size)
            this.extended.delete(key);
    }
    // network fetch + aggregation, always bypasses the fresh cache (poll path)
    async loadNetwork(symbol, tf) {
        const inst = getInstrument(symbol);
        const key = `${symbol}:${tf}`;
        const cfg = YAHOO_INTERVAL[tf];
        if (!cfg)
            throw new Error("NO_SOURCE_INTERVAL"); // sub-minute TFs never take this path (see availableTimeframes)
        const agg = YAHOO_AGGREGATE[tf];
        // prefer the target tf's own config when its interval equals the base
        // interval (4h: "1y/60m" gives ~4x deeper history than the 1h base's 3mo)
        const useCfg = agg
            ? (cfg.interval === YAHOO_INTERVAL[agg]?.interval ? cfg : YAHOO_INTERVAL[agg])
            : cfg;
        if (!useCfg)
            throw new Error("NO_SOURCE_INTERVAL");
        const res = await authedFetch(`/api/quotes?symbol=${encodeURIComponent(inst.yahoo)}&range=${useCfg.range}&interval=${useCfg.interval}`);
        if (!res?.ok)
            throw new Error(res?.detail || "FEED_UNAVAILABLE");
        if (res.source)
            this.source.set(key, res.source);
        if (res.identity)
            this.identity.set(key, res.identity);
        if (res.delaySec != null) {
            statsState.delaySec = res.delaySec;
            statsState.delayBy[key] = res.delaySec;
        }
        // Phase 25 §4: the server discloses the close-only share when a
        // close-only fallback (Yahoo FX 1m) won the chain — surface it in the
        // feed diagnostics; null = a genuine-OHLC source answered
        statsState.closeOnlyShare = typeof res.closeOnlyShare === "number" ? res.closeOnlyShare : null;
        // client-side defense-in-depth: the server already validates, but the
        // chart must never trust the wire — repair/drop before aggregation
        const checked = validateBars(res.bars);
        const deduped = dedupeBars(checked.bars);
        // Phase 28: foreign-price wick repair (a poisoned max() wick is internally
        // valid OHLC — only the neighbourhood proves it impossible)
        const repaired = repairOutlierExtremes(deduped.bars);
        statsState.invalidBars += checked.invalid;
        statsState.repairedBars += checked.repaired;
        statsState.duplicateBars += deduped.dropped;
        // Phase 17 → Phase 24 §3: SELF-HEALING Dukascopy store. The one-shot
        // session trigger left the FIRST chart load on Yahoo's close-only dots
        // and never retried when the store stayed thin. Now: fires on first
        // touch AND whenever the served 1m is flat-dominated (Yahoo fallback
        // won the chain) or thin (<200 bars) — with a 10-min per-pair cooldown.
        // The store fills in ~20s and the 2s poll then converges the chart to
        // genuine Dukascopy OHLC in the same session, no reload needed.
        if (inst.assetClass === "forex" && tf === "1m") {
            const served = deduped.bars;
            const share = flatShare(served);
            const needsHeal = served.length < 200 || share > 0.2;
            const firstTouch = !fxBackfillTried.has(symbol);
            if ((needsHeal || firstTouch) && Date.now() - (fxSelfHealAt.get(symbol) ?? 0) > 600000) {
                fxBackfillTried.add(symbol);
                fxSelfHealAt.set(symbol, Date.now());
                authedFetch("/api/quotes?action=backfill-fx", { code: symbol, days: 35 }).catch(() => { });
            }
        }
        let bars = repaired.bars;
        // Phase 20 defense-in-depth: Yahoo's FX intraday 1m is CLOSE-ONLY
        // (O=H=L=C on every bar — verified 2026-11-19). The server rejects it
        // (FLAT_FX_OHLC), but the chart never trusts the wire: a flat FX
        // intraday series here means the whole server chain failed — refuse it
        // rather than render the dot-candle defect.
        if (inst.assetClass === "forex" && TF_SECONDS[tf] < 86400 && bars.length > 20
            && flatShare(bars) >= 0.9) {
            throw new Error("FLAT_FX_OHLC: provider returned close-only bars — refusing dot candles");
        }
        // bucket length = the TARGET timeframe in minutes (3m→3, 2h→120, 4h→240).
        // The old TF_SECONDS[tf]/TF_SECONDS[agg] ratio only happens to be minutes
        // for the 1m base: from the 1h base it passed 2/4 "minutes" → 2- and
        // 4-MINUTE buckets → the 2h and 4h charts actually rendered 1h candles.
        if (agg) {
            // Phase 59: session-anchored folds for session-stamped bases. Yahoo's
            // hourly index bars (^NDX/^DJI/^GSPC) are stamped at the US session
            // open (13:30/14:30 UTC, DST-dependent) — a plain epoch floor put
            // 13:30–15:59 data into the "12:00" H2 candle and split sessions
            // mid-hour. Align the bucket grid to the FIRST bar of the base series
            // (UTC-aligned feeds yield offset 0 → identical behavior as before).
            const targetSec = TF_SECONDS[tf];
            // P88 — the old session-anchored grid (anchor = first bar of the
            // CURRENT window) re-labelled every historical H2/H4 candle each time
            // the window rolled or DST shifted the open. Pure UTC epoch floors are
            // deterministic: the same history always aggregates to the same buckets.
            void inst;
            bars = aggregateBars(bars, targetSec / 60);
        }
        bars = dedupSort(bars);
        const merged = this.mergeExtended(key, bars); // Phase 24 D3: scroll-back survives the 2s poll
        this.history.set(key, merged);
        this.loadedAt.set(key, Date.now());
        return merged;
    }
    async load(symbol, tf) {
        const key = `${symbol}:${tf}`;
        // short-lived fresh cache: instant timeframe switching + remounts
        const fresh = this.history.get(key);
        if (fresh && Date.now() - (this.loadedAt.get(key) ?? 0) < 15000) {
            return { bars: fresh, source: this.source.get(key), identity: this.identity.get(key) };
        }
        const bars = await this.loadNetwork(symbol, tf);
        return { bars, source: this.source.get(key), identity: this.identity.get(key) };
    }
    subscribe(symbol, tf, cb) {
        const key = `${symbol}:${tf}`;
        if (!this.listeners.has(key))
            this.listeners.set(key, new Set());
        this.listeners.get(key).add(cb);
        const inst = getInstrument(symbol);
        const spotCode = inst?.spotCode;
        // ---- Phase 16: metals run on the SELF-RECORDED spot engine -------------
        // There is no keyless provider of real XAUUSD-SPOT 1m OHLC history, and
        // Yahoo GC=F is a COMEX futures contract (a different instrument, ~10 min
        // delayed) that must never be mixed into a spot chart. So metals charts
        // are built entirely from the terminal's own recorded spot candles: the
        // 1s gold-api poller folds each observed price into real minute candles
        // (local + server merge), higher timeframes aggregate up from m1, and no
        // Yahoo/stooq REST history poll runs for metals at all.
        if (!spotCode) {
            const tick = async () => {
                // in-flight guard: a slow response must never stack requests or let an
                // older answer overwrite a newer one (chart jumping backwards)
                if (this.inflight.has(key))
                    return;
                this.inflight.add(key);
                try {
                    await this.loadNetwork(symbol, tf);
                    const bars = this.history.get(key);
                    if (bars.length) {
                        markTick();
                        this.listeners.get(key)?.forEach((c) => cb({ bars, lastBar: bars[bars.length - 1], isRealtime: false }));
                    }
                }
                catch { /* transient — next poll retries */ }
                finally {
                    this.inflight.delete(key);
                }
            };
            // first tick right away — but skip it when the history was just fetched
            // (fresh cache), so mounting the chart never duplicates the load request
            if (Date.now() - (this.loadedAt.get(key) ?? 0) > 10000)
                void tick();
            // REST polling — forex majors poll every 2s: the server folds the LIVE
            // TrueFX bid into the tail per request (genuine interbank tick cadence,
            // ~0s fresh measured), so the poll WAS the visible bottleneck. Indices
            // keep 10s — Yahoo reference data is delayed regardless.
            if (!this.timers.has(key)) { // StrictMode double-subscribe: keep the FIRST handle, don't leak it
                const timer = setInterval(tick, inst?.assetClass === "forex" ? 2000 : 10000);
                this.timers.set(key, timer);
            }
        }
        // ---- real-time spot tail + recorder (metals) ----------------------------
        // gold-api.com serves the genuine spot price with CORS * and a fresh
        // updatedAt stamp — poll it DIRECTLY from the browser every second, paint
        // the live bucket, and RECORD the price into the self-built candle set.
        let spotResync = null;
        if (spotCode) {
            ensureSpotFlusher();
            setSpotState({ state: "connecting", lastTickAt: 0, providerDelaySec: null, health: "live" });
            // Phase 18 tick-feed investigation: gold-api serves REST only — there is
            // NO WebSocket/tick stream, and its price stamp (updatedAt) advances
            // roughly every 5–15s (verified live). Phase 22: ONE shared 1s poll per
            // spot code now feeds EVERY open subscription (a second chart at another
            // timeframe used to run its own poller — duplicate connections); each
            // subscriber merges the tick into its own series below.
            // Sub-minute timeframes build LIVE candles from the actual received
            // quotes (first observed price = open, running high/low, latest close,
            // sample-count volume) — nothing fabricated, empty seconds stay empty.
            const sec = TF_SECONDS[tf];
            const offSpot = spotTickerOn(spotCode, key, (price, providerAt) => {
                // Phase 28 §1/§3: THIS handler was the exact source of the weekend
                // candles — it merged the frozen gold-api price into the tail
                // (mergeSpotTail fill-forward) and minted seconds candles from
                // repeated identical samples while the market was CLOSED. gold-api's
                // updatedAt stamp keeps advancing on weekends, so the stale-stamp
                // branch never fires; the market-session gate is the honest stop:
                // when closed, no candle is created, finalized or moved here — the
                // last legitimate candle stays exactly as the market left it.
                if (!marketHours(symbol).open)
                    return;
                const bars = this.history.get(key);
                if (!bars?.length) {
                    // the very first recorded minute just opened — pull it into the
                    // chart immediately instead of waiting for the 3 min resync
                    void this.loadRecordedSpot(symbol, tf).then((fresh) => {
                        if (fresh?.length) {
                            this.listeners.get(key)?.forEach((c) => cb({ bars: fresh, lastBar: fresh[fresh.length - 1], isRealtime: false }));
                        }
                    }).catch(() => { });
                    return;
                }
                if (tf !== "1d") {
                    // bridging fill-forward cap for recorded data: beyond it the missing
                    // minutes stay an honest gap on the axis. P76 — raised 5 → 30: the
                    // 5-bucket cap made EVERY tick a rejection after a throttled
                    // background tab or device sleep, so recovery waited on the 30s
                    // resync and the tail sat minutes behind (the documented
                    // "~3-minute delay" recurrence). 30 buckets ≈ 30 minutes of
                    // catch-up while keeping multi-minute holes honest gaps.
                    // PHASE 67 §6: the live bucket aligns to the PROVIDER stamp (gold-api
                    // updatedAt) — a user clock minutes off can no longer misalign the
                    // tail grid; no stamp → the local clock (unchanged behavior).
                    // P88 — maxFill 0: NO bridging filler candles (the invented flat
                    // bars vanished again at the next store resync — fabrication).
                    const merged = mergeSpotTail(bars, price, sec, 0, providerAt ? providerAt / 1000 : undefined);
                    if (merged) {
                        this.history.set(key, merged);
                        statsState.delaySec = getSpotState().providerDelaySec;
                        statsState.delayBy[key] = getSpotState().providerDelaySec;
                        markTick();
                        this.listeners.get(key)?.forEach((c) => cb({ bars: merged, lastBar: merged[merged.length - 1], isRealtime: true }));
                    }
                    else {
                        // P49 §1 — THE ~3-MINUTE-DELAY ROOT CAUSE (client side): when the
                        // cached tail fell more than 5 buckets behind (a browser-
                        // throttled background tab, the Sunday 22:00 UTC weekly open after
                        // a weekend-old tail, or a slow device that paused the poller),
                        // EVERY tick was rejected here and the ONLY recovery was the slow
                        // 180 s recorded-history resync below — the chart visibly sat
                        // ~3 minutes behind TradingView before catching up. The recorder
                        // itself keeps folding ticks into the local minute store every
                        // second, so the honest fix is event-driven: on the first
                        // rejection, immediately reload the recorded set (server ∪ local
                        // ∪ in-progress — its tail is the freshest real data that exists)
                        // and paint it. Throttled so a pathological feed cannot spam the
                        // server, and counted for the honest diagnostics badge.
                        lastSpotTailRejected++;
                        const nowMs = Date.now();
                        if (nowMs - (this.lastSpotCatchupAt.get(key) ?? 0) > 10000) {
                            this.lastSpotCatchupAt.set(key, nowMs);
                            void this.loadRecordedSpot(symbol, tf).then((fresh) => {
                                if (fresh?.length)
                                    this.listeners.get(key)?.forEach((c) => cb({ bars: fresh, lastBar: fresh[fresh.length - 1], isRealtime: false }));
                            }).catch(() => { });
                        }
                    }
                }
            });
            // multiple subscribers of the same key may each register a tick handler
            // (spotTickerOn dedupes the underlying 1s poll per code) — keep ALL the
            // handles so one unsubscribe cannot orphan the others
            const offs = this.spotOffs.get(key) ?? [];
            offs.push(offSpot);
            this.spotOffs.set(key, offs);
            // slow resync of the recorded history (other devices' observations merge
            // in). P49 §1: 180 s → 30 s — with the event-driven catch-up above this
            // is no longer the recovery path, but it still bounds how long a
            // cross-device observation or a TwelveData backfill can stay unseen;
            // 1 read per 30 s per open metals chart keeps RTDB reads negligible.
            spotResync = setInterval(async () => {
                if (this.inflight.has(key))
                    return;
                this.inflight.add(key);
                try {
                    await this.loadRecordedSpot(symbol, tf);
                    const bars = this.history.get(key);
                    if (bars.length)
                        this.listeners.get(key)?.forEach((c) => cb({ bars, lastBar: bars[bars.length - 1], isRealtime: false }));
                }
                catch { /* transient */ }
                finally {
                    this.inflight.delete(key);
                }
            }, 30000);
            if (!this.timers.has(`${key}:rec`))
                this.timers.set(`${key}:rec`, spotResync);
            else
                clearInterval(spotResync); // duplicate subscribe — drop the extra handle
        }
        return () => {
            // Phase 59: refcounted teardown — the shared 2s/10s poll, the spot
            // ticker and the recorded-history resync serve EVERY subscriber of the
            // same symbol:tf (multi-chart grids, the alerts engine). The old
            // unconditional teardown let the FIRST panel that switched symbols or
            // unmounted freeze every other subscriber's feed. Only the LAST
            // unsubscribe tears the shared machinery down.
            const set = this.listeners.get(key);
            set?.delete(cb);
            if (set && set.size === 0) {
                const timer = this.timers.get(key);
                if (timer)
                    clearInterval(timer);
                this.timers.delete(key);
                const offs = this.spotOffs.get(key);
                if (offs)
                    for (const off of offs) {
                        try {
                            off();
                        }
                        catch { /* already dead */ }
                    }
                this.spotOffs.delete(key);
                if (spotResync) {
                    clearInterval(spotResync);
                    this.timers.delete(`${key}:rec`);
                }
                this.forgetExtended(key); // memory bound on scroll-back extensions
            }
        };
    }
    /**
     * Phase 16 — load the SELF-RECORDED spot history for a metals instrument
     * and place the aggregated series for `tf` into the history cache. Sources:
     * server RTDB merge (all devices) ∪ localStorage (this device) ∪ the
     * in-progress minute. Pure spot — no futures, no delayed proxies.
     */
    async loadRecordedSpot(symbol, tf) {
        const inst = getInstrument(symbol);
        const code = inst.spotCode;
        // sub-minute TFs have NO recorded history source (the recorder is
        // minute-grained by design) — seconds candles build LIVE from the actual
        // 1s quotes; this returns an empty series that the live tick fills.
        if (TF_SECONDS[tf] < 60) {
            const keyS = `${symbol}:${tf}`;
            if (!this.history.get(keyS))
                this.history.set(keyS, []);
            this.source.set(keyS, "spot-live(seconds)");
            this.identity.set(keyS, "spot");
            this.loadedAt.set(keyS, Date.now());
            return this.history.get(keyS);
        }
        const now = Math.floor(Date.now() / 1000);
        // PHASE 67 §8 (MEDIUM-10) — the server read is now two-tier. The FIRST
        // load (and any read older than 5 min) fetches the FULL store window;
        // every later resync/catch-up sends `from=<newest−180s>` so the server
        // answers with an ordered TAIL query (~a few keys) instead of streaming
        // the whole ~90k-key store on every 30s poll. The merged view lives in
        // the INSTANCE-level serverSpotCache/spotServerFullAt (a per-call closure
        // reset on every resync made the tail path inert) — older candles
        // survive the tail reads, the store's 65-day depth is never lost, and
        // RTDB read volume collapses.
        const loadServerCandles = async () => {
            const cached = this.serverSpotCache.get(code);
            const full = !cached || Date.now() - (this.spotServerFullAt.get(code) ?? 0) > this.SERVER_FULL_TTL_MS;
            try {
                const fromQ = full ? "" : `&from=${Math.max(0, (cached && cached.length ? cached[cached.length - 1].t : now) - 180)}`;
                const res = await authedFetch(`/api/quotes?action=spot-history&code=${code}${fromQ}`);
                if (res?.ok && Array.isArray(res.candles)) {
                    // P90 — poisoned-wick rows are dropped on READ (honest gap), never
                    // redrawn: the tall-thin-bar class dies at the assembly layer
                    const incoming = filterWickOutliers(res.candles
                        .filter((c) => c && Number.isFinite(c.t))
                        .filter((c) => validSpotCandle(c, now, 30 * 86400)));
                    const providerBars = incoming.filter((c) => c.s === 0).length;
                    if (providerBars > 0)
                        this.spotProviderBars.set(code, providerBars);
                    if (full || !cached) {
                        this.serverSpotCache.set(code, incoming);
                    }
                    else {
                        // tail read — merge into the cached full window (server rows are
                        // the authority for their own minutes; mergeSpotSeries envelopes)
                        this.serverSpotCache.set(code, mergeSpotSeries(cached, incoming));
                    }
                    if (full)
                        this.spotServerFullAt.set(code, Date.now());
                    return this.serverSpotCache.get(code);
                }
            }
            catch { /* server unavailable → local records only */ }
            return cached ?? [];
        };
        /**
         * PHASE 67 §3 — the Dukascopy "live tail" request REMOVED. The client
         * called /api/quotes?action=spot-duka-tail, but the deployed bundle has
         * NO such handler (verified: 0 references in api/quotes.js) — the fetch
         * always failed and the merge silently no-opped. Implementing the
         * handler would not help either: Dukascopy's datafeed publishes each
         * UTC day file with a 1–2 day lag (api/_src/lib/duka.ts), so a genuine
         * Duka "live tail" cannot exist. Removing the dead request simplifies
         * the pipeline honestly instead of pretending a source works.
         */
        const assemble = async (serverCandles) => {
            // order: server ∪ local — the union keeps the earliest open and the
            // latest close of all genuine observations of each minute
            let cs = mergeSpotSeries(serverCandles, loadLocalSpot(code));
            // include the in-progress minute + unflushed completions
            const st = spotRec.get(code);
            if (st)
                cs = mergeSpotSeries(cs, [...st.unflushed, ...(st.minute ? [st.minute] : [])].filter((c) => validSpotCandle(c, now)));
            saveLocalSpot(code, cs);
            const m1raw = cs.map((c) => ({ time: c.t, open: c.o, high: c.h, low: c.l, close: c.c, volume: c.s }));
            // Phase 20: reject stuck-price glitch islands ALREADY in the store (the
            // recorder guard only protects ticks recorded from now on) — a provider
            // that served a stale price for hours must not reach the chart as
            // "separate candle groups". The rejection count is surfaced honestly in
            // the feed badge message.
            const island = minuteIslandFilter(m1raw);
            // Phase 29: frozen-provider runs (gold-api serving one constant price
            // with a fresh stamp for hours — the flat dotted lines on the 1H/1M
            // charts) — the island filter misses the "froze at the level and the
            // market left" shape, this one catches it. Rejections are surfaced in
            // the same honest badge counter.
            const stale = staleRunFilter(island.bars);
            return { candles: cs, m1: stale.bars, islandRejected: island.rejected + stale.rejected };
        };
        let { candles, m1, islandRejected } = await assemble(await loadServerCandles());
        // Phase 16 + Twelve Data backfill — Phase 20.3 widened triggers: a thin
        // store, a BIG RECENT GAP (chart closed, device asleep — the visible
        // 12:50→17:38 hole), SPARSE coverage of market hours (gold-api lagging →
        // the honest recorder skips minutes), or glitch bars the island filter
        // just rejected all mean the chart needs genuine provider 1m OHLC to be
        // continuous. Twelve Data carries today's real XAU/USD minutes; the
        // server merges with recorded-wins semantics and replaces >2%-conflicting
        // stuck bars. The key lives server-side, never in the repo.
        // PHASE 67 §9 — the open-session expectation uses the DST-aware
        // shared engine (closedIntervals, NY wall clock) instead of the old
        // fixed-UTC minute arithmetic: 17:00/18:00 New York is 21:00/22:00 UTC
        // in summer (EDT) but 22:00/23:00 UTC in winter (EST) — the fixed-UTC
        // version miscounted expected minutes across the DST boundary and made
        // the coverage trigger fire spuriously (or miss real holes).
        const nowMin = Math.floor(now / 60) * 60;
        const ivs = closedIntervals(symbol, nowMin - 8 * 3600 - 86400, nowMin + 60);
        const closedAt = (t) => {
            for (const iv of ivs) {
                if (t >= iv.from && t < iv.to)
                    return true;
                if (iv.from > t)
                    break;
            }
            return false;
        };
        const back6h = m1.filter((b) => b.time >= nowMin - 6 * 3600 && b.time <= nowMin);
        let expected6h = 0;
        for (let t = nowMin - 6 * 3600; t <= nowMin; t += 60)
            if (!closedAt(t))
                expected6h++;
        const coverage = expected6h > 0 ? back6h.length / expected6h : 1;
        const recent = m1.filter((b) => b.time >= now - 86400);
        let recentGap = 0;
        for (let i = 1; i < recent.length; i++)
            recentGap = Math.max(recentGap, recent[i].time - recent[i - 1].time - 60);
        if (recent.length && recent[0].time > now - 86400 + 1800)
            recentGap = Math.max(recentGap, 1800);
        const needsBackfill = candles.length < 500 || islandRejected > 0 || recentGap >= 1800 || coverage < 0.75;
        if (needsBackfill && Date.now() - (spotBackfillAt.get(code) || 0) > SPOT_BACKFILL_TTL_MS) {
            spotBackfillAt.set(code, Date.now());
            try {
                const r = await authedFetch("/api/quotes?action=backfill-spot", { code });
                if (r?.ok && r.written > 0) {
                    ({ candles, m1, islandRejected } = await assemble(await loadServerCandles()));
                }
                else if (r && r.reason === "cooldown") {
                    spotBackfillAt.delete(code); // gate-blocked — retry on the next resync
                }
            }
            catch { /* backfill is best-effort */ }
        }
        // ---- Phase 29: FAST FIRST PAINT + async deep layers ---------------------
        // The terminal must open on real candles immediately: the recorded
        // aggregate paints first (one spot-history call), the deep layers
        // (hist shards ∪ server-folded store ∪ stooq SPOT daily) load in the
        // BACKGROUND through per-layer TTL caches and replace the series when
        // they land. TF switching stays fast: the stooq daily layer is shared
        // across every tf of a symbol (one fetch per 6h), the server-folded
        // store per tf (2-10 min TTL). Every layer failure is swallowed — the
        // recorded series already on the chart is genuine, so a dead layer can
        // never freeze or blank the chart again (the 10:17 frozen-tail defect).
        if (m1.length)
            spotAnchor.set(code, { close: m1[m1.length - 1].close, at: Date.now() });
        lastSpotIslandRejected = islandRejected;
        const key = `${symbol}:${tf}`;
        const sec = TF_SECONDS[tf];
        const fastBars = dedupSort(aggregateBars(m1, sec / 60));
        const fast = this.mergeExtended(key, fastBars);
        this.history.set(key, fast);
        this.loadedAt.set(key, Date.now());
        this.source.set(key, tf === "1m" ? "spot-recorded(1m)" : `spot-recorded→${tf}`);
        this.identity.set(key, "spot");
        // Phase 30 §5: a re-load (e.g. the range buttons asking for deeper
        // history) must repaint a LIVE chart even though the caller may still
        // be between loadFeed and subscribe — notify active subscribers here.
        // P77 hotfix — an EMPTY recorded store produced bars: [] with
        // lastBar: undefined and crashed the whole terminal ("reading 'time'"):
        // never emit an empty payload (mirrors the guarded emissions elsewhere).
        if (fast.length)
            this.listeners.get(key)?.forEach((c) => c({ bars: fast, lastBar: fast[fast.length - 1], isRealtime: false }));
        // Phase 33: keep the promise — the chart awaits it for the first-visit repaint
        const deep = this.deepenSpotHistory(symbol, tf, key, code, now, m1, sec);
        this.deepPending.set(key, deep);
        void deep.catch(() => { });
        return fast;
    }
    whenDeep(symbol, tf) {
        return this.deepPending.get(`${symbol}:${tf}`) ?? Promise.resolve();
    }
    snapshotBars(symbol, tf) {
        return this.history.get(`${symbol}:${tf}`);
    }
    async deepenSpotHistory(symbol, tf, key, code, now, m1, sec) {
        try {
            const inst = getInstrument(symbol);
            if (!inst)
                return;
            // Phase 29: minute window 45 → 65 days — matches the spot-history serve
            // window (payload class already accepted there), so once the Duka
            // backfill deepens the shards the chart actually REQUESTS them
            // Phase 33: 90/65-day windows stopped at the store's first month while
            // the shared 1m store reaches months deeper — request the full depth.
            const histWinDays = sec >= 86400 ? 365 : 200;
            const [hist, serverAgg, stooqDaily] = await Promise.all([
                fetchHistRange(symbol, sec >= 3600 ? tf : "1m", now - histWinDays * 86400, now)
                    .catch(() => ({ bars: [], note: "" })),
                sec >= 3600 ? loadServerAggCached(code, sec >= 604800 ? 86400 : sec, now) : Promise.resolve([]),
                sec >= 86400 && inst.yahoo ? loadStooqDailyCached(inst.yahoo, now) : Promise.resolve([]),
            ]);
            const deepBars = hist.bars || [];
            // Phase 26: DEEP history self-heal (metals) — if the shared store's
            // minute history is thinner than ~40 days (or the hour+/daily shard
            // window is still empty), fire ONE resumable backfill-metals step per
            // cooldown — every open terminal advances the global store deeper.
            const deepFrom = deepBars.length ? deepBars[0].time : (m1.length ? m1[0].time : now);
            const deepThresh = sec >= 3600 ? now - 85 * 86400 : now - 40 * 86400;
            if (deepFrom > deepThresh)
                maybeFireDeepHeal(symbol, sec >= 3600 ? tf : "1m");
            // P88 — cross-source hybrid candles removed: folding stooq daily into
            // a store daily (open from A, close from B, volumes summed) minted a
            // candle NO provider ever printed. Later layers overwrite (deepest
            // source first → recorded wins), same policy as the intraday class.
            const recAgg = aggregateBars(m1, sec / 60);
            let final;
            if (sec < 3600) {
                const byTime = new Map();
                for (const b of deepBars)
                    byTime.set(b.time, b);
                for (const b of m1)
                    byTime.set(b.time, b); // recorded wins
                const m1merged = [...byTime.values()].sort((a, b) => a.time - b.time);
                final = dedupSort(sec === 60 ? m1merged : aggregateBars(m1merged, sec / 60));
            }
            else if (sec >= 604800) {
                // weekly/monthly: fold every daily layer with bucketStart anchors
                // (Monday UTC for 1W — aggregateBars' plain floor would anchor weeks
                // to Thursday, epoch 0 being a Thursday)
                const target = new Map();
                for (const b of deepBars)
                    target.set(b.time, b); // hist tf shards: already target-bucketed
                const dailyByTime = new Map();
                for (const b of [...stooqDaily, ...serverAgg, ...recAgg]) {
                    const t = bucketStart(b.time, 86400);
                    const ex = dailyByTime.get(t);
                    void ex;
                    dailyByTime.set(t, { ...b, time: t }); // P88 later-wins
                }
                const dailyMerged = repairOutlierExtremes([...dailyByTime.values()].sort((a, b) => a.time - b.time)).bars;
                for (const b of dailyMerged) {
                    const t = bucketStart(b.time, sec);
                    const ex = target.get(t);
                    void ex;
                    target.set(t, { ...b, time: t }); // P88 later-wins
                }
                final = [...target.values()].sort((a, b) => a.time - b.time);
            }
            else if (sec >= 86400) {
                // Phase 33 BUG FIX: the daily class previously DROPPED stooqDaily —
                // it was fetched but never merged, so D1 stopped at the store start
                // while W1 (which folds stooq) reached years back. Fold every daily
                // layer onto one UTC-day anchor, deepest source first, recorded wins.
                const dailyByTime = new Map();
                for (const b of [...stooqDaily, ...deepBars, ...serverAgg, ...recAgg]) {
                    const t = bucketStart(b.time, 86400);
                    const ex = dailyByTime.get(t);
                    void ex;
                    dailyByTime.set(t, { ...b, time: t }); // P88 later-wins
                }
                final = repairOutlierExtremes([...dailyByTime.values()].sort((a, b) => a.time - b.time)).bars;
            }
            else {
                // hourly class: hist shards → server-folded store → recorded
                // aggregate (later wins; stooq has no genuine metals intraday)
                const byTime = new Map();
                for (const b of deepBars)
                    byTime.set(b.time, b);
                for (const b of serverAgg)
                    byTime.set(b.time, b);
                for (const b of recAgg)
                    byTime.set(b.time, b); // recorded wins
                final = [...byTime.values()].sort((a, b) => a.time - b.time);
            }
            const merged = this.mergeExtended(key, final);
            const prev = this.history.get(key) || [];
            const changed = merged.length !== prev.length
                || merged[0]?.time !== prev[0]?.time
                || merged[merged.length - 1]?.time !== prev[prev.length - 1]?.time;
            this.history.set(key, merged);
            this.loadedAt.set(key, Date.now());
            const deepLayers = [
                stooqDaily.length ? "stooq-d1" : null,
                deepBars.length ? `shards(${lastHistNote.get(key) || "provider"})` : null,
                serverAgg.length ? "store-fold" : null,
            ].filter(Boolean).join("+");
            this.source.set(key, deepLayers ? `spot+deep(${deepLayers})` : (tf === "1m" ? "spot-recorded(1m)" : `spot-recorded→${tf}`));
            if (changed && merged.length) { // P77 hotfix — never emit an empty payload
                this.listeners.get(key)?.forEach((c) => c({ bars: merged, lastBar: merged[merged.length - 1], isRealtime: false }));
            }
        }
        catch { /* deep layers are best-effort — the recorded series stays */ }
    }
    /** Twelve Data backfill bars merged into the recorded set (for the badge). */
    providerBarCount(code) {
        return this.spotProviderBars.get(code) ?? 0;
    }
}
// ---------------------------------------------------------------------------
// Live spot tail — see client/src/lib/spot-tail.ts (pure, unit-tested module).
// ---------------------------------------------------------------------------
import { mergeSpotTail, recordSpotTick, mergeSpotSeries, validSpotCandle, filterWickOutliers, providerMinuteBucket, healthFromDelay } from "@/lib/spot-tail";
import { offConvention } from "@shared/spot-recorder-core";
import { marketHours, filterClosedCandles, closedIntervals } from "@shared/market-hours";
export { mergeSpotTail };
// ---- Phase 29: deep-layer TTL caches ---------------------------------------
// TF switches must not refetch the same deep history. stooq daily is shared
// by EVERY tf of a symbol (6h TTL), the server-folded store per tf
// (daily+: 10 min, intraday: 2 min). Hits also make layer failures soft —
// a dead endpoint serves the last known good layer.
const deepLayerCache = new Map();
async function loadStooqDailyCached(yahoo, now) {
    const key = `${yahoo}:stooq-d1`;
    const hit = deepLayerCache.get(key);
    if (hit && now - hit.at < 6 * 3600)
        return hit.bars;
    try {
        // PERIOD MODE: period1=1 → the FULL stooq daily history. The old
        // range=400d cap cut the series at ~Aug 2025 — the user's "history only
        // from August 2025" defect. stooq's daily CSV is genuine spot OHLC.
        const res = await authedFetch(`/api/quotes?symbol=${encodeURIComponent(yahoo)}&interval=1d&period1=1&period2=${now}`);
        const out = [];
        if (res?.ok && Array.isArray(res.bars)) {
            for (const b of res.bars) {
                const t = Number(b?.time);
                const o = Number(b?.open), h = Number(b?.high), l = Number(b?.low), c = Number(b?.close);
                if (!Number.isFinite(t) || ![o, h, l, c].every(Number.isFinite) || t > now)
                    continue;
                out.push({ time: t, open: o, high: h, low: l, close: c, volume: Number(b?.volume || 0) });
            }
        }
        const trimmed = out.slice(-6000);
        deepLayerCache.set(key, { at: now, bars: trimmed });
        return trimmed;
    }
    catch {
        return hit?.bars ?? [];
    }
}
async function loadServerAggCached(code, tfSec, now) {
    const key = `${code}:agg-${tfSec}`;
    const hit = deepLayerCache.get(key);
    const ttl = tfSec >= 86400 ? 600 : 120;
    if (hit && now - hit.at < ttl)
        return hit.bars;
    try {
        const res = await authedFetch(`/api/quotes?action=spot-history&code=${code}&tf=${tfSec}`);
        const out = [];
        if (res?.ok && Array.isArray(res.bars)) {
            const win = tfSec >= 86400 ? 400 : 200;
            for (const b of res.bars) {
                const t = Number(b?.time);
                const o = Number(b?.open), h = Number(b?.high), l = Number(b?.low), c = Number(b?.close);
                if (!Number.isFinite(t) || ![o, h, l, c].every(Number.isFinite) || t > now || t < now - win * 86400)
                    continue;
                out.push({ time: t, open: o, high: h, low: l, close: c, volume: Number(b?.volume || 0) });
            }
        }
        deepLayerCache.set(key, { at: now, bars: out });
        return out;
    }
    catch {
        return hit?.bars ?? [];
    }
}
const spotTicker = new Map();
/**
 * P78b — source-switch logging (owner spec: interruptions, source switching
 * and price differences must be logged). Capped ring buffer + console —
 * also exposed as window.__spotFeedDiag for a quick production check.
 */
const spotFeedDiag = {
    switches: [], lastSource: "none", lastPollAt: "none",
};
function logSourceSwitch(code, from, to, priceDelta) {
    spotFeedDiag.lastSource = `${code}:${to}`;
    spotFeedDiag.lastPollAt = new Date().toISOString();
    if (from && from !== to) {
        const rec = { at: new Date().toISOString(), from: `${code}:${from}`, to: `${code}:${to}`, priceDelta: Math.round(priceDelta * 100) / 100 };
        spotFeedDiag.switches.push(rec);
        if (spotFeedDiag.switches.length > 20)
            spotFeedDiag.switches.shift();
        console.info(`[spot-feed] source switch ${rec.from} → ${rec.to} (Δ $${rec.priceDelta})`);
    }
}
if (typeof window !== "undefined") {
    window.__spotFeedDiag = spotFeedDiag;
}
/**
 * P78b — THE "chart N minutes behind TradingView" ROOT-CAUSE FIX.
 *
 * While no chart was open, candles were only recorded by the server cron
 * hops (minutes apart), and the client recorder only folds the CURRENT
 * minute — so on open/reconnect the tail ended 2-4+ minutes in the past and
 * looked "behind" the live market. biquote.io serves REAL observed ticks
 * (`GET /api/{symbol}/history?count=` — newest → oldest, up to 1000), so on
 * every fresh subscribe the tail is back-filled from those ticks through
 * the SAME recorder semantics (recordSpot: provider minute bucket, session
 * gate, out-of-order/idempotence protection — a finished minute is never
 * rewritten, a closed market records nothing). The 1s poller then keeps the
 * tail live, so the chart starts continuous up to NOW.
 */
async function fillTailFromBiquoteHistory(code) {
    const symbol = code === "XAG" ? "XAGUSD" : code === "XAU" ? "XAUUSD" : code;
    const tick = code === "XAG" ? 0.001 : 0.01;
    const controller = new AbortController();
    const abortTimer = setTimeout(() => controller.abort(), 6000);
    try {
        const res = await fetch(`https://biquote.io/api/${encodeURIComponent(symbol)}/history?count=1000`, { signal: controller.signal });
        clearTimeout(abortTimer);
        if (!res.ok)
            return;
        const rows = await res.json();
        if (!Array.isArray(rows) || !rows.length)
            return;
        // P90 — LEVEL GATE: biquote history folds only when its newest tick sits
        // within 0.5% of the live gold-api spot. An off-level biquote episode
        // back-filling 1000 minutes at a $25-wrong level poisoned whole chart
        // segments (the owner's flat bands + tall wicks) — refuse and keep the
        // recorded store instead.
        try {
            const anchor = await fetchGoldApiSpot(code);
            const newest = Number(rows[0]?.mid ?? rows[0]?.last);
            if (anchor && Number.isFinite(newest) && Math.abs(newest - anchor.price) / anchor.price > 0.005) {
                console.info(`[spot-feed] ${code}: biquote history back-fill REFUSED — newest ${newest} is ${(((newest - anchor.price) / anchor.price) * 100).toFixed(2)}% off gold-api ${anchor.price}`);
                return;
            }
        }
        catch { /* anchor unavailable — the recorded store still guards buckets */ }
        const chronological = [...rows].reverse(); // newest → oldest served
        let folded = 0;
        for (const r of chronological) {
            const price = Math.round(Number(r?.mid ?? r?.last) / tick) * tick;
            const ts = Date.parse(r?.timestamp || "");
            if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(ts))
                continue;
            recordSpot(code, price, Math.floor(ts / 1000));
            folded++;
        }
        if (folded)
            console.info(`[spot-feed] ${code}: tail back-filled from ${folded} biquote history ticks`);
    }
    catch {
        clearTimeout(abortTimer);
        // biquote history unavailable — the recorded store + 1s poller carry on
    }
}
function spotTickerOn(code, key, handler) {
    let e = spotTicker.get(code);
    if (!e) {
        e = { handlers: new Map(), timer: null, inflight: false, fails: 0, lastPrice: 0, lastChangeAt: 0, intervals: [], tailFilled: false, lastGaSpot: null, sanityRejects: 0 };
        spotTicker.set(code, e);
    }
    e.handlers.set(key, handler);
    if (!e.timer) {
        void fillTailFromBiquoteHistory(code); // close the pre-open recording gap FIRST
        void spotPoll(code); // immediate first observation
        e.timer = setInterval(() => void spotPoll(code), 1000);
        // Phase 59: the 1s cadence is fixed — backoff instead is applied INSIDE
        // spotPoll by skipping ticks while the endpoint is down (e.fails grows,
        // tick interval stays stable for the healthy case)
    }
    return () => {
        const cur = spotTicker.get(code);
        if (!cur)
            return;
        cur.handlers.delete(key);
        if (!cur.handlers.size && cur.timer) {
            clearInterval(cur.timer);
            cur.timer = null;
        }
        if (!cur.handlers.size)
            spotTicker.delete(code);
    };
}
/**
 * PHASE 78 — biquote.io primary tick source (free, no key, CORS open).
 * `GET /api/{symbol}` returns bid/ask/mid + an ISO-UTC `timestamp`, a
 * `marketState` flag and a `stale` marker. The MID is the single price the
 * docs recommend for FX/metals. Any failure (network, 429, parse, bad price)
 * returns null so spotPoll falls back to gold-api — the proven Phase 16/67
 * source stays the safety net and nothing new can starve the chart.
 */
async function fetchBiquoteSpot(code) {
    const symbol = code === "XAG" ? "XAGUSD" : code === "XAU" ? "XAUUSD" : code;
    const controller = new AbortController();
    const abortTimer = setTimeout(() => controller.abort(), 3000);
    try {
        const res = await fetch(`https://biquote.io/api/${encodeURIComponent(symbol)}`, { signal: controller.signal });
        clearTimeout(abortTimer);
        if (!res.ok)
            return null;
        const d = await res.json();
        const tick = code === "XAG" ? 0.001 : 0.01;
        // mid is the honest single price for FX/metals (last/volume are always 0 there)
        const price = Math.round(Number(d?.mid) / tick) * tick;
        const providerAt = Date.parse(d?.timestamp || "") || 0;
        if (!Number.isFinite(price) || price <= 0 || !providerAt)
            return null;
        // a stale-flagged quote still rides its own timestamp — the shared
        // providerDelaySec gate (>600s) turns it into the frozen-market path,
        // so a weekend quote can never be painted as a fresh update
        if (d?.stale === true)
            return { price, providerAt };
        if (Number(d?.quoteAgeSeconds) > 300 && !d?.stale)
            return { price, providerAt };
        return { price, providerAt };
    }
    catch {
        clearTimeout(abortTimer);
        return null;
    }
}
/** Shared downstream of both spot sources: latency math, recorder fold,
 *  handler dispatch. Extracted verbatim from the old gold-api-only poll. */
function applySpotTick(e, code, price, providerAt, source) {
    // P90 — CROSS-SOURCE SANITY GATE: a fallback tick is only accepted while
    // it sits within 0.5% of the freshest gold-api anchor. biquote's live
    // off-level episodes ($22-30 on XAUUSD) must never reach a candle, the
    // current-price line or the recorder — rejected ticks are counted for the
    // diagnostics chip. With NO fresh anchor (gold-api down) the fallback rides
    // ungated: a consistent-level fallback beats a frozen chart.
    if (source === "biquote" && e.lastGaSpot && Date.now() - e.lastGaSpot.at <= 120000) {
        const dev = Math.abs(price - e.lastGaSpot.price) / e.lastGaSpot.price;
        if (offConvention(price, e.lastGaSpot.price)) {
            e.sanityRejects = (e.sanityRejects || 0) + 1;
            if (e.sanityRejects === 1 || e.sanityRejects % 25 === 0) {
                console.info(`[spot-feed] ${code}: biquote tick ${price} rejected — ${(dev * 100).toFixed(2)}% off the gold-api anchor ${e.lastGaSpot.price} (rejects: ${e.sanityRejects})`);
            }
            return false;
        }
    }
    logSourceSwitch(code, e.lastSource, source, e.lastPrice ? price - e.lastPrice : 0);
    e.lastSource = source;
    const providerDelaySec = providerAt ? Math.max(0, Math.round((Date.now() - providerAt) / 1000)) : null;
    if (providerDelaySec != null && providerDelaySec > 600) {
        // the provider stamp is minutes/hours old — the market is CLOSED
        // (weekend FX/metals). The feed is reachable, so the badge state is
        // "live" with the honest delay (the chart appends "MARKET CLOSED"),
        // but this is NOT a market update: nothing is recorded, no candle and
        // no handler sees the frozen price again.
        e.fails = 0;
        setSpotState({ state: "live", lastTickAt: getSpotState().lastTickAt, providerDelaySec, health: healthFromDelay(providerDelaySec, e.fails) });
        return false;
    }
    const now = Date.now();
    if (e.lastPrice && price !== e.lastPrice && e.lastChangeAt) {
        e.intervals.push(now - e.lastChangeAt);
        if (e.intervals.length > 24)
            e.intervals.shift();
    }
    if (price !== e.lastPrice) {
        e.lastPrice = price;
        e.lastChangeAt = now;
    }
    // record the observed price into the self-built candle set (every
    // timeframe benefits — the recorder is timeframe-independent)
    // PHASE 67 §6: the PROVIDER stamp rides along — the minute bucket comes
    // from the provider's own clock, not the user's (see recordSpot).
    recordSpot(code, price, providerAt ? Math.floor(providerAt / 1000) : null);
    e.fails = 0;
    setSpotState({ state: "live", lastTickAt: now, providerDelaySec, health: healthFromDelay(providerDelaySec, 0) });
    for (const h of e.handlers.values())
        h(price, providerAt);
    return true;
}
/** P90 — gold-api spot fetch extracted from the poll loop so the tail
 *  back-fill gate can reuse the SAME anchor. Null on any failure. */
async function fetchGoldApiSpot(code) {
    const controller = new AbortController();
    const abortTimer = setTimeout(() => controller.abort(), 3500);
    try {
        const res = await fetch(`https://api.gold-api.com/price/${code}`, { signal: controller.signal });
        clearTimeout(abortTimer);
        if (!res.ok)
            return null;
        const data = await res.json();
        // P77 — float32 artifacts (3565.199951) round to the instrument tick
        const tick = code === "XAG" ? 0.001 : 0.01;
        const price = Math.round(Number(data?.price) / tick) * tick;
        const providerAt = Date.parse(data?.updatedAt || "") || 0;
        if (!Number.isFinite(price) || price <= 0 || !providerAt)
            return null;
        return { price, providerAt };
    }
    catch {
        clearTimeout(abortTimer);
        return null;
    }
}
async function spotPoll(code) {
    const e = spotTicker.get(code);
    if (!e || e.inflight)
        return;
    // Phase 59: exponential backoff while the endpoint is down — the old fixed
    // 1s retry fired 86,400 requests/day against a dead host. Healthy service
    // (fails === 0) keeps the honest 1s cadence; failures stretch to 30s max.
    if (e.fails > 0) {
        const backoffMs = Math.min(30000, 1000 * Math.pow(2, Math.min(5, e.fails)));
        const sinceFail = Date.now() - (e.lastFailAt ?? 0);
        if (sinceFail < backoffMs)
            return;
    }
    e.inflight = true;
    try {
        // P90 — gold-api is the PRIMARY tick: it is the SAME convention as the
        // quote panel (execution mids) and the server recorder, so the chart and
        // the panel can never disagree by a provider level gap. Live proof
        // 2026-11-30 16:05 UTC: biquote XAUUSD mid 3640.4 vs gold-api spot 3662.7
        // vs COMEX GC=F 3670.0 — biquote sat $22-30 below BOTH while claiming a
        // fresh stamp; its old primary role minted the tall thin candles and the
        // multi-dollar chart-vs-quote mismatch the owner reported.
        const ga = await fetchGoldApiSpot(code);
        if (ga) {
            e.lastGaSpot = { price: ga.price, at: Date.now() };
            applySpotTick(e, code, ga.price, ga.providerAt, "gold-api");
            return;
        }
        // gold-api unreachable → biquote as the FALLBACK, gated by the freshest
        // gold-api anchor (see applySpotTick) so an off-level feed can never fold
        const bi = await fetchBiquoteSpot(code);
        if (bi) {
            applySpotTick(e, code, bi.price, bi.providerAt, "biquote");
            return;
        }
        throw new Error("both spot providers failed");
    }
    catch {
        e.fails += 1;
        e.lastFailAt = Date.now(); // Phase 59: backoff clock starts at the failure
        if (e.fails >= 5)
            setSpotState({ state: "disconnected", lastTickAt: getSpotState().lastTickAt, providerDelaySec: null, health: "error" });
    }
    finally {
        e.inflight = false;
    }
}
/** P90 — the ticker's ACTIVE provider (the chip must never hardcode one). */
export function spotActiveSource(code) {
    return spotTicker.get(code)?.lastSource ?? null;
}
/** P90 — rejected off-convention fallback ticks this session (diagnostics). */
export function spotSanityRejects(code) {
    return spotTicker.get(code)?.sanityRejects ?? 0;
}
/** Measured mean interval (s) between DISTINCT provider prices — null until
 *  at least two different prices were observed this session. */
export function spotMeasuredUpdateSec(code) {
    const e = spotTicker.get(code);
    if (!e || e.intervals.length === 0)
        return null;
    const mean = e.intervals.reduce((s, x) => s + x, 0) / e.intervals.length;
    return Math.round((mean / 1000) * 10) / 10;
}
// ---- Phase 16: self-recorded spot candles (XAU / XAG) ----------------------
// Every 1s gold-api observation is folded into a real minute candle. Finished
// minutes persist to localStorage immediately and batch-merge to the server
// every ~20s so ALL devices converge on the same recorded candle set. There
// is deliberately NO seeding: candles exist only where ticks were actually
// observed — gaps stay gaps.
const SPOT_REC_KEY = (code) => `it_spot_rec_${code}`;
const SPOT_REC_MAX = 4320; // 3 days of minutes per code (quota-safe)
const spotRec = new Map();
/** last successful Twelve Data backfill trigger per code — a 45-minute TTL
 *  lets a still-sparse store re-trigger on later resyncs while the server's
 *  2-minute gate protects TD's 8 req/min budget */
const spotBackfillAt = new Map();
// PHASE 67 §3 — spotDukaCache/spotDukaAt removed with the dead
// spot-duka-tail request (no deployed handler; Duka publishes day files with
// a 1–2 day lag, so no genuine live tail exists to cache).
const SPOT_BACKFILL_TTL_MS = 45 * 60000;
const fxBackfillTried = new Set();
const fxSelfHealAt = new Map(); // per-pair self-heal cooldown
/** glitch-island bars rejected from the recorded spot history (last load) —
 *  surfaced in the feed badge so the data rejection is visible, not silent */
let lastSpotIslandRejected = 0;
// P49 §1 — live-tail merge rejections (recovery catch-ups) for the diagnostics badge
let lastSpotTailRejected = 0;
function loadLocalSpot(code) {
    try {
        const arr = JSON.parse(localStorage.getItem(SPOT_REC_KEY(code)) || "[]");
        if (!Array.isArray(arr))
            return [];
        // Phase 28 §3/§9: closed-session (weekend FX/metals) candles recorded by
        // pre-fix builds are provably false — drop them from every read AND
        // rewrite the store so they never come back. Crypto has no closed
        // sessions (empty interval list) and passes through untouched.
        const sym = SPOT_SYMBOL_OF[code];
        const clean = sym
            ? filterClosedCandles(sym, arr.filter((c) => c && Number.isFinite(c.t)).map((c) => ({ ...c, time: c.t })))
                .map(({ time, ...rest }) => rest)
            : arr.filter((c) => c && Number.isFinite(c.t));
        if (sym && clean.length !== arr.length) {
            try {
                localStorage.setItem(SPOT_REC_KEY(code), JSON.stringify(clean));
            }
            catch { /* best-effort */ }
        }
        return clean;
    }
    catch {
        return [];
    }
}
function saveLocalSpot(code, candles) {
    try {
        const cutoff = Math.floor(Date.now() / 1000) - 8 * 86400;
        localStorage.setItem(SPOT_REC_KEY(code), JSON.stringify(candles.filter((c) => c.t >= cutoff).slice(-SPOT_REC_MAX)));
    }
    catch { /* quota exceeded — recorder degrades to in-memory */ }
}
/** Fold one observed spot price into the recorder (minute bucketing).
 *  Phase 20 glitch guard: gold-api once served a STALE price (~3655 vs the
 *  real ~3700-3740 market) stamped with a FRESH updatedAt for hours — every
 *  bad tick became a "real" recorded candle and the store grew a ~2% price
 *  island that rendered as disconnected candle groups. A recorded tick must
 *  sit within 2% of the last accepted close: metals cannot move 2% between
 *  1-second observations (the same bound the live-tail outlier guard uses).
 *  The anchor follows every accepted tick, so genuine trends record fine.
 *  PHASE 67 §6: the minute bucket comes from the PROVIDER stamp
 *  (providerMinuteBucket, 120s skew guard) — a user clock that is minutes
 *  off can no longer misalign the M1 grid; a late sample for a finished
 *  minute is dropped (counted), never rewritten retroactively. */
const spotAnchor = new Map();
const SPOT_GLITCH_REJECT_MS = 30 * 60000; // a stale anchor never blocks fresh truth
// Phase 27 §4: spotCodes map back to terminal symbols for the market-hours
// gate — crypto never flows through this recorder, so the gate only ever
// pauses FX/metals during closed sessions.
const SPOT_SYMBOL_OF = { XAU: "XAUUSD", XAG: "XAGUSD" };
function recordSpot(code, price, providerAtSec) {
    if (!(price > 0))
        return;
    {
        const sym = SPOT_SYMBOL_OF[code];
        if (sym && !marketHours(sym).open)
            return; // closed market — keep the last valid candle
    }
    const anchor = spotAnchor.get(code);
    if (anchor && anchor.close > 0 && Date.now() - anchor.at < SPOT_GLITCH_REJECT_MS
        && Math.abs(price / anchor.close - 1) > 0.02) {
        statsState.spotGlitchTicks++;
        return; // glitched provider tick — never recorded, never rendered
    }
    const state = spotRec.get(code) ?? { minute: null, unflushed: [] };
    const prev = state.minute;
    const bucket = providerMinuteBucket(prev, Math.floor(Date.now() / 1000), providerAtSec);
    if (bucket == null) {
        statsState.outOfOrderTicks++; // a late sample for a finished minute — honest drop
        return;
    }
    const next = recordSpotTick(prev, price, bucket);
    if (prev && next.t !== prev.t) {
        // minute completed → persist locally + queue for the server merge
        saveLocalSpot(code, mergeSpotSeries(loadLocalSpot(code), [prev]));
        if (prev.s > 0 && state.unflushed.length < 60)
            state.unflushed.push(prev);
    }
    state.minute = next;
    spotRec.set(code, state);
    spotAnchor.set(code, { close: next.c, at: Date.now() });
}
/** Push unflushed minute candles to the server (bounded, idempotent merge). */
async function flushSpotRecords() {
    for (const [code, st] of spotRec) {
        if (!st.unflushed.length)
            continue;
        const batch = st.unflushed.splice(0, 30);
        try {
            const res = await authedFetch("/api/quotes?action=spot-record", { records: [{ code, candles: batch }] });
            if (!res?.ok)
                st.unflushed.unshift(...batch); // retry later
        }
        catch {
            st.unflushed.unshift(...batch); // offline — keep, localStorage already has them
        }
    }
}
/** Recorded m1 minutes for a code (server-unknown here: local + in-progress). */
export function recordedMinuteCount(code) {
    const st = spotRec.get(code);
    const pending = st ? st.unflushed.length + (st.minute ? 1 : 0) : 0;
    return loadLocalSpot(code).length + pending;
}
let spotFlushTimer = null;
function ensureSpotFlusher() {
    if (spotFlushTimer)
        return;
    spotFlushTimer = setInterval(() => { void flushSpotRecords(); }, 20000);
    // also flush when the tab hides/closes — candles must not be lost
    if (typeof document !== "undefined") {
        document.addEventListener("visibilitychange", () => { if (document.hidden)
            void flushSpotRecords(); });
    }
}
let spotState = { state: "connecting", lastTickAt: 0, providerDelaySec: null, health: "live" };
let spotSnapshot = { ...spotState };
const spotListeners = new Set();
function setSpotState(next) {
    if (spotState.state === next.state && spotState.providerDelaySec === next.providerDelaySec
        && next.state === "live" && Date.now() - spotState.lastTickAt < 500)
        return;
    spotState = next;
    spotSnapshot = { ...next };
    spotListeners.forEach((l) => l());
}
export function getSpotState() { return spotSnapshot; }
export function subscribeSpot(cb) {
    spotListeners.add(cb);
    return () => spotListeners.delete(cb);
}
// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------
export const binanceProvider = new BinanceProvider(false);
// P99 — USDⓈ-M futures family socket (fstream.binance.com) for XAUUSDT; the
// dispatch below routes every binance-fed symbol to the right WS family.
export const futuresProvider = new BinanceProvider(true);
export function binanceProviderFor(symbol) {
    return getInstrument(symbol)?.underlier === "futures" ? futuresProvider : binanceProvider;
}
export const quotesProvider = new QuotesProvider();
/** Phase 33: resolves when the background deep-history merge for this
 * symbol:timeframe has settled (immediately if none is running). */
export function quotesWhenDeep(symbol, tf) {
    return quotesProvider.whenDeep(symbol, tf);
}
/** Phase 33: current merged history for symbol:timeframe (undefined if the
 * provider has never loaded it — the chart uses this after whenDeep). */
export function quotesSnapshotBars(symbol, tf) {
    return quotesProvider.snapshotBars(symbol, tf);
}
/** Phase 24 D3: chart scroll-back persists at the provider level (see
 * QuotesProvider.prependHistory) — exposed without leaking the instance. */
export function quotesPrependHistory(symbol, tf, older) {
    quotesProvider.prependHistory(symbol, tf, older);
}
const connState = { binance: "connecting", lastTickAt: 0 };
const connListeners = new Set();
let connSnapshot = { ...connState };
const statsState = {
    invalidBars: 0, repairedBars: 0, duplicateBars: 0, outOfOrderTicks: 0, spotGlitchTicks: 0,
    lastTickAt: 0, lastChartUpdateAt: 0, tps10s: 0, delaySec: null,
    delayBy: {}, // per symbol:tf — one pair's delay must never label another's badge
    closeOnlyShare: null,
};
const tickTimes = [];
function setConn(patch) {
    let changed = false;
    for (const [k, v] of Object.entries(patch)) {
        if (k === "lastTickAt")
            continue; // hot field — stats store owns it
        if (connState[k] !== v) {
            connState[k] = v;
            changed = true;
        }
    }
    if (changed) {
        connSnapshot = { binance: connState.binance, lastTickAt: statsState.lastTickAt };
        connListeners.forEach((l) => l());
    }
}
/** Mark a real data delivery (WS frame, REST resync, quotes poll tick). */
export function markTick() {
    const now = Date.now();
    statsState.lastTickAt = now;
    tickTimes.push(now);
    while (tickTimes.length && now - tickTimes[0] > 10000)
        tickTimes.shift();
    statsState.tps10s = tickTimes.length;
    connSnapshot = { binance: connState.binance, lastTickAt: now };
}
/** The chart applied an update to the series (bars actually moved). */
export function markChartUpdate() {
    statsState.lastChartUpdateAt = Date.now();
}
export function bumpStat(kind) {
    statsState[kind]++;
}
export function setMeasuredDelay(sec, key) {
    statsState.delaySec = sec;
    if (key)
        statsState.delayBy[key] = sec;
}
export function getFeedStats() {
    return { ...statsState, tps10s: tickTimes.length };
}
export function getConnectionState() {
    return connSnapshot;
}
export function subscribeConnection(cb) {
    connListeners.add(cb);
    return () => connListeners.delete(cb);
}
/**
 * Load history for an instrument+tf from REAL providers only.
 * Throws a descriptive error on failure — the chart shows an error state with
 * a retry button. No generated/random prices, ever.
 */
import { assertPriceIdentity } from "@shared/feed-validation";
import { extractSpark } from "@/lib/sparkline";
export { assertPriceIdentity };
// ---- P74/P75 — instant cold-start chart paint (persisted tail snapshot) ----
// A fresh page load (or first terminal entry) has an empty in-memory cache,
// so the chart waited for the FULL provider fetch before its first paint —
// the "terminal opens slow" complaint. We persist the last tail per
// symbol:tf and paint it immediately; the real feed refreshes in the
// background and the chart's subscription heals the tail as usual.
const SNAP_PREFIX = "it_md_snap:";
const SNAP_TTL_MS = 900000; // P113 (owner): 15 min — most revisits now paint
// instantly from the snapshot and heal live; the paint-stale-then-refresh
// path below keeps the tail correct, 3 min made almost every visit a cold fetch
const SNAP_BARS = 400; // the chart opens on ~130 bars; 400 is plenty
const snapRefreshing = new Set();
function snapRead(key, tfSec) {
    try {
        const raw = localStorage.getItem(SNAP_PREFIX + key);
        if (!raw)
            return null;
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed.bars) || !parsed.bars.length)
            return null;
        if (Date.now() - (parsed.at ?? 0) > SNAP_TTL_MS) {
            localStorage.removeItem(SNAP_PREFIX + key);
            return null;
        }
        // P63R — a snapshot interrupted mid-write (or carrying an older Bar
        // schema) used to poison EVERY open of this symbol:tf until TTL: only the
        // LAST bar was spot-checked, earlier entries went straight into
        // barsRef.current and crashed the feed callback reading 'time' of
        // undefined. Validate every element before trusting the snapshot.
        for (const b of parsed.bars) {
            if (!b || typeof b.time !== "number" || typeof b.close !== "number") {
                localStorage.removeItem(SNAP_PREFIX + key);
                return null;
            }
        }
        // P88 — a bar whose bucket CLOSED while the snapshot sat in storage
        // (closed after `at`, still past by now) carries a stale partial close:
        // drop those instead of painting a wrong "closed" candle. Bars still
        // forming stay (the live feed keeps updating them).
        const at = parsed.at ?? 0;
        const nowSec = Math.floor(Date.now() / 1000);
        const trimmed = parsed.bars.filter((b) => {
            const closes = b.time + tfSec;
            return !(closes > at && closes <= nowSec);
        });
        return trimmed.length ? trimmed : null;
    }
    catch {
        return null;
    }
}
function snapWrite(key, bars) {
    try {
        localStorage.setItem(SNAP_PREFIX + key, JSON.stringify({ at: Date.now(), bars: bars.slice(-SNAP_BARS) }));
        const keys = [];
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k && k.startsWith(SNAP_PREFIX))
                keys.push(k);
        }
        for (const k of keys.slice(0, Math.max(0, keys.length - 10)))
            localStorage.removeItem(k); // keep ≤10 keys
    }
    catch { /* quota or private mode — the feature is optional */ }
}
export async function loadFeed(symbol, tf) {
    const inst = getInstrument(symbol);
    if (!inst)
        throw new Error(`Unknown instrument: ${symbol}`);
    const key = `${symbol}:${tf}`;
    const snap = snapRead(key, TF_SECONDS[tf]);
    if (snap) {
        if (!snapRefreshing.has(key)) {
            snapRefreshing.add(key);
            void loadFeedCore(symbol, tf)
                .catch(() => { })
                .finally(() => snapRefreshing.delete(key));
        }
        // honest badge: the painted tail is real but a few seconds/minutes old
        return { bars: snap, status: "polling", message: "Cached candles — refreshing live data…" };
    }
    return loadFeedCore(symbol, tf);
}
/** full provider load; also refreshes the persisted snapshot for next time */
async function loadFeedCore(symbol, tf) {
    const res = await loadFeedNetwork(symbol, tf);
    if (res.bars.length)
        snapWrite(`${symbol}:${tf}`, res.bars);
    return res;
}
async function loadFeedNetwork(symbol, tf) {
    const inst = getInstrument(symbol);
    if (!inst)
        throw new Error(`Unknown instrument: ${symbol}`);
    if (inst.feed === "binance") {
        const bars = await binanceProviderFor(symbol).load(symbol, tf);
        assertPriceIdentity(inst, bars);
        return { bars, status: "live" };
    }
    // ---- Phase 16: metals = SELF-RECORDED spot engine ------------------------
    // Real XAUUSD Spot candles built from observed gold-api ticks. COMEX
    // futures (GC=F) and stooq CSV are NEVER mixed into a spot chart; history
    // availability is reported honestly (candles exist only where ticks were
    // actually observed).
    if (inst.spotCode) {
        const bars = await quotesProvider.loadRecordedSpot(symbol, tf);
        assertPriceIdentity(inst, bars);
        const m1 = recordedMinuteCount(inst.spotCode);
        const td = quotesProvider.providerBarCount(inst.spotCode);
        const delaySec = getSpotState().providerDelaySec;
        const hist = m1 > 0 ? `m1 history: ${m1} min${td > 0 ? ` (${td} Twelve Data backfill)` : ""}` : "recording started — candles build in real time";
        const deep = lastHistNote.get(`${symbol}:${tf}`);
        const secNote = TF_SECONDS[tf] < 60 ? "second candles build LIVE from 1s spot quotes (no second-grain history exists free)" : "";
        const glitch = lastSpotIslandRejected > 0 ? ` · ${lastSpotIslandRejected} glitch bars rejected` : "";
        const rejected = lastSpotTailRejected > 0 ? ` · ${lastSpotTailRejected} tail recoveries` : "";
        // Phase 19 §6: name the underlier explicitly — Spot Gold/Silver (physical
        // spot, gold-api), never "Gold" which reads as the COMEX futures contract
        const metalName = symbol === "XAUUSD" ? "Spot Gold" : symbol === "XAGUSD" ? "Spot Silver" : `${symbol} Spot`;
        const message = `${metalName} · gold-api live 1s · ${hist}${deep ? ` · deep history: ${deep}` : ""}${secNote ? ` · ${secNote}` : ""}${glitch}${rejected}`;
        return { bars, status: "polling", message, delaySec };
    }
    const { bars, source, identity } = await quotesProvider.load(symbol, tf);
    assertPriceIdentity(inst, bars);
    // honest labelling — FX/indices keep their real (delayed) providers and the
    // badge names the ACTUAL underlier of every bar. Per-key delay: the module
    // global carried the LAST LOADED symbol's number onto every other badge.
    const keyNow = `${symbol}:${tf}`;
    const delaySec = statsState.delayBy[keyNow] ?? statsState.delayBy[symbol] ?? null;
    const delayNote = delaySec != null && delaySec >= 60 ? ` · ~${Math.max(1, Math.round(delaySec / 60))} min` : delaySec != null && delaySec > 5 ? ` · ~${delaySec}s` : "";
    let message;
    if (source?.startsWith("spot+stooq") || source === "stooq") {
        message = `Gold spot · live gold-api tail + stooq spot history${delayNote}`;
    }
    else if (source?.startsWith("spot+yahoo")) {
        message = `Live spot (gold-api) tail · older bars delayed${delayNote}`;
    }
    else if (source?.startsWith("truefx")) {
        message = `FX live (TrueFX) real-time tail${delayNote}`;
    }
    else if (inst.assetClass === "forex") {
        const srcName = source === "fx-store+live" ? "Dukascopy + TrueFX live" : source === "dukascopy-store" ? "Dukascopy store" : source === "twelvedata" ? "Twelve Data" : "Yahoo";
        message = `FX spot (${srcName}) — delayed${delayNote}`;
    }
    else {
        message = `Delayed data (${source || "Yahoo"})${delayNote}`;
    }
    if (identity === "futures")
        message = `Futures fallback · ${message}`;
    return { bars, status: "polling", message, delaySec };
}
/** Subscribe to live updates. Returns an unsubscribe function. */
export function subscribeFeed(symbol, tf, cb) {
    const inst = getInstrument(symbol);
    if (!inst)
        return () => { };
    if (inst.feed === "binance") {
        try {
            return binanceProviderFor(symbol).subscribe(symbol, tf, cb);
        }
        catch {
            return () => { };
        }
    }
    try {
        return quotesProvider.subscribe(symbol, tf, cb);
    }
    catch {
        return () => { };
    }
}
export async function fetchWatchlistQuotes() {
    const out = {};
    const crypto = INSTRUMENTS.filter((i) => i.feed === "binance" && i.binance);
    const quoted = INSTRUMENTS.filter((i) => i.feed !== "binance" && i.yahoo);
    const tasks = [
        binanceProvider
            .ticker24h(crypto.map((i) => i.binance))
            .then((snap) => {
            for (const i of crypto) {
                const s = snap[i.binance];
                if (s)
                    out[i.symbol] = s;
            }
        })
            .catch(() => { }),
    ];
    for (const i of quoted) {
        tasks.push(authedFetch(`/api/quotes?symbol=${encodeURIComponent(i.yahoo)}&range=5d&interval=1d`)
            .then((res) => {
            const bars = res?.bars || [];
            if (bars.length < 1)
                return;
            const last = bars[bars.length - 1];
            const prev = bars.length > 1 ? bars[bars.length - 2] : null;
            if (!(last.close > 0))
                return;
            const changePct = prev && prev.close > 0 ? ((last.close - prev.close) / prev.close) * 100 : 0;
            out[i.symbol] = { price: last.close, changePct };
        })
            .catch(() => { }));
    }
    await Promise.all(tasks);
    return out;
}
// ---- sparkline series cache (crypto only) -------------------------------
// Non-crypto sparks ride free on the snapshot's own daily-bar fetch. Crypto
// has no daily-bar source in that cycle (ticker24h is a single snapshot), so
// their sparkline comes from one small klines call per symbol, cached for 30
// minutes — never a per-row request per refresh (Phase 35 §6).
const SPARK_TTL = 30 * 60000;
const sparkCache = new Map();
async function cryptoSpark(symbol) {
    const hit = sparkCache.get(symbol);
    const now = Date.now();
    if (hit && now - hit.at < SPARK_TTL && hit.points.length >= 2)
        return hit.points;
    const points = await binanceProviderFor(symbol).dailyCloses(symbol);
    if (points.length >= 2)
        sparkCache.set(symbol, { points, at: now });
    return points.length >= 2 ? points : hit?.points;
}
/** P115-CPU §6 — shared QuoteRow builder for the consolidated snapshot and
 *  its legacy per-instrument fallback (identical math, single source).
 *  Exported for the pin/unit tests. */
export function rowFromDailyBars(symbol, bars, source, now) {
    if (bars.length < 1)
        return null;
    const last = bars[bars.length - 1];
    const prev = bars.length > 1 ? bars[bars.length - 2] : null;
    if (!(last.close > 0))
        return null;
    return {
        symbol,
        price: last.close,
        changeAbs: prev && prev.close > 0 ? last.close - prev.close : null,
        changePct: prev && prev.close > 0 ? ((last.close - prev.close) / prev.close) * 100 : null,
        open: Number(last.open) || null,
        high: Number(last.high) || null,
        low: Number(last.low) || null,
        prevClose: prev && prev.close > 0 ? prev.close : null,
        at: now,
        source,
        spark: extractSpark(bars),
    };
}
export async function fetchQuotesSnapshot() {
    const out = {};
    const crypto = INSTRUMENTS.filter((i) => i.feed === "binance" && i.binance);
    const quoted = INSTRUMENTS.filter((i) => i.feed !== "binance" && i.yahoo);
    const now = Date.now();
    const tasks = [
        (async () => {
            const [snap, sparks] = await Promise.all([
                binanceProvider.ticker24h(crypto.map((i) => i.binance)),
                Promise.all(crypto.map((i) => cryptoSpark(i.symbol))),
            ]);
            for (const [idx, i] of crypto.entries()) {
                const s = snap[i.binance];
                if (!s)
                    continue;
                const prevClose = s.open && s.open > 0 ? s.open : null;
                out[i.symbol] = {
                    symbol: i.symbol,
                    price: s.price,
                    changeAbs: prevClose ? s.price - prevClose : (s.changePct ? (s.price * s.changePct) / (100 + s.changePct) : null),
                    changePct: s.changePct || null,
                    open: s.open,
                    high: s.high,
                    low: s.low,
                    prevClose,
                    at: now,
                    source: "binance",
                };
                const sp = sparks[idx];
                if (sp && sp.length >= 2)
                    out[i.symbol].spark = sp;
            }
        })().catch(() => { }),
    ];
    // P115-CPU §6 — ONE consolidated request for all non-crypto instruments
    // (was: one Vercel invocation per instrument every 45s per tab — 10-12
    // requests). The server serves each symbol through the SAME per-symbol
    // code path (in-process re-entry), so payloads are identical; a failing
    // instrument keeps its previous row (same as the old per-symbol catch).
    // If the consolidated call itself fails, the legacy fan-out below runs
    // unchanged as the fallback.
    let snapshotDailyOk = false;
    try {
        const res = await authedFetch(`/api/quotes?action=snapshot-daily&syms=${quoted.map((i) => encodeURIComponent(i.symbol)).join(",")}`);
        if (res?.ok && res.results && typeof res.results === "object") {
            snapshotDailyOk = true;
            for (const i of quoted) {
                const entry = res.results[i.symbol];
                let bars = Array.isArray(entry?.bars) ? entry.bars : [];
                let source = "yahoo";
                if (!!i.spotCode) {
                    if (bars.length >= 2) {
                        // same client-side defense-in-depth as fetchHistRange (§8)
                        bars = validateBars(bars).bars;
                        source = "stooq-spot";
                    }
                    else {
                        // Phase 26 §M5 fallback preserved per-symbol: heal the store and
                        // use the Yahoo daily bars only as the labelled fallback
                        maybeFireDeepHeal(i.symbol, "1d");
                        const res2 = await authedFetch(`/api/quotes?symbol=${encodeURIComponent(i.yahoo)}&range=1mo&interval=1d`);
                        bars = res2?.bars || [];
                    }
                }
                const row = rowFromDailyBars(i.symbol, bars, source, now);
                if (row)
                    out[i.symbol] = row;
            }
        }
    }
    catch { /* consolidated call failed — legacy fan-out below */ }
    if (!snapshotDailyOk) {
        for (const i of quoted) {
            const isMetal = !!i.spotCode;
            tasks.push((async () => {
                let bars = [];
                let source = "yahoo";
                if (isMetal) {
                    // Phase 26 §M5: metals day change must be SPOT-based — the Yahoo
                    // daily base was GC=F/SI=F COMEX futures (a different instrument)
                    // while the displayed price was gold-api spot. The hist 1d shards
                    // are genuine stooq SPOT daily OHLC; Yahoo futures stay only as a
                    // fallback until the store fills (one cheap stooq step).
                    const deep = await fetchHistRange(i.symbol, "1d", now - 30 * 86400, now);
                    if (deep.bars.length >= 2) {
                        bars = deep.bars;
                        source = "stooq-spot";
                    }
                    else {
                        maybeFireDeepHeal(i.symbol, "1d");
                    }
                }
                if (bars.length < 2) {
                    // 1mo daily bars: same single request as before, but it also feeds
                    // the watchlist sparkline (Phase 35 — no extra requests per row)
                    const res = await authedFetch(`/api/quotes?symbol=${encodeURIComponent(i.yahoo)}&range=1mo&interval=1d`);
                    bars = res?.bars || [];
                }
                const row = rowFromDailyBars(i.symbol, bars, source, now);
                if (row)
                    out[i.symbol] = row;
            })().catch(() => { }));
        }
    }
    await Promise.all(tasks);
    // live tick wins over the daily close (fresh > stale, never fabricated)
    const live = getAllPrices();
    for (const sym of Object.keys(out)) {
        const lp = live[sym];
        const row = out[sym];
        if (lp && lp > 0 && row.price && Math.abs(lp - row.price) / row.price < 0.5) {
            row.price = lp;
            row.at = now;
        }
    }
    return out;
}
