import { useCallback, useSyncExternalStore } from "react";
import { authedFetch } from "@/lib/api";
import { binanceProviderFor } from "@/lib/market-data";
import { getInstrument } from "@shared/terminal";
import { SPREAD_PIPS } from "@shared/trading-engine";
const WS_FRESH_MS = 6000;
const entries = new Map();
function getEntry(symbol) {
    let e = entries.get(symbol);
    if (!e) {
        e = { listeners: new Set(), timer: null, anchorTimer: null, wsUnsub: null, lastWsTick: 0, width: 0, snapshot: null, inflight: false };
        entries.set(symbol, e);
    }
    return e;
}
/** true when the symbol's instrument is fed by Binance (spot or futures). */
function isBinanceFed(symbol) {
    return getInstrument(symbol)?.feed === "binance";
}
function putSnapshot(symbol, q) {
    const e = getEntry(symbol);
    const prev = e.snapshot;
    const same = prev && !prev.stale && !q.stale
        && prev.bid === q.bid && prev.ask === q.ask && prev.mid === q.mid
        && prev.time === q.time && prev.source === q.source;
    if (!same) {
        e.snapshot = q;
        e.listeners.forEach((l) => l());
    }
}
/** P159E — re-center the last authoritative spread on a fresh WS last price. */
function applyWsQuote(symbol, close) {
    const e = getEntry(symbol);
    const inst = getInstrument(symbol);
    const mid = Number(close);
    if (!inst || !Number.isFinite(mid) || mid <= 0)
        return;
    e.lastWsTick = Date.now();
    const width = e.width > 0 ? e.width : (SPREAD_PIPS[symbol] ?? 2) * inst.pipSize;
    putSnapshot(symbol, {
        mid,
        bid: mid - width / 2,
        ask: mid + width / 2,
        time: Date.now(),
        source: inst.underlier === "futures" ? "binance-futures-ws" : "binance-ws",
        live: true,
        stale: false,
    });
}
async function pollQuote(symbol) {
    const e = getEntry(symbol);
    if (e.inflight)
        return; // a slow response must never stack requests
    e.inflight = true;
    try {
        const res = await authedFetch(`/api/trading?action=quote&symbol=${encodeURIComponent(symbol)}`);
        const q = res?.quote ?? null;
        if (q && typeof q.mid === "number" && q.mid > 0) {
            if (Number.isFinite(q.bid) && Number.isFinite(q.ask) && q.ask > q.bid) {
                e.width = q.ask - q.bid; // P159E — the WS path re-centers on this width
            }
            putSnapshot(symbol, { ...q, stale: false });
        }
        else if (e.snapshot && !e.snapshot.stale) {
            // a malformed answer keeps the last known quote, marked stale
            putSnapshot(symbol, { ...e.snapshot, stale: true });
        }
    }
    catch {
        if (e.snapshot && !e.snapshot.stale)
            putSnapshot(symbol, { ...e.snapshot, stale: true });
    }
    finally {
        e.inflight = false;
    }
}
/** Subscribe one consumer to the shared symbol poller (refcounted). */
export function subscribeServerQuote(symbol, cb) {
    const e = getEntry(symbol);
    e.listeners.add(cb);
    if (!e.timer) {
        void pollQuote(symbol); // immediate first quote (authoritative spread width)
        // P159E — binance-fed: the WS owns the live updates; the 3s timer only
        // polls Vercel while the WS tick is stale (fallback). Everything else
        // keeps the original 3s cadence.
        if (isBinanceFed(symbol)) {
            try {
                const onTick = (u) => applyWsQuote(symbol, u?.lastBar?.close);
                e.wsUnsub = binanceProviderFor(symbol).subscribe(symbol, "1m", onTick);
            }
            catch {
                e.wsUnsub = null;
            }
            e.timer = setInterval(() => {
                if (Date.now() - e.lastWsTick >= WS_FRESH_MS)
                    void pollQuote(symbol);
            }, 3000);
            e.anchorTimer = setInterval(() => {
                // slow authoritative re-anchor: refreshes the spread width (platform
                // spread-multiplier changes) and acts as a second fallback path
                void pollQuote(symbol);
            }, 30000);
        }
        else {
            e.timer = setInterval(() => void pollQuote(symbol), 3000);
        }
    }
    return () => {
        const cur = entries.get(symbol);
        if (!cur)
            return;
        cur.listeners.delete(cb);
        if (!cur.listeners.size) {
            if (cur.timer)
                clearInterval(cur.timer);
            if (cur.anchorTimer)
                clearInterval(cur.anchorTimer);
            if (cur.wsUnsub) {
                try {
                    cur.wsUnsub();
                }
                catch { /* already gone */ }
            }
            entries.delete(symbol); // last consumer gone — timer + cache released
        }
    };
}
function getServerQuoteSnapshot(symbol) {
    return entries.get(symbol)?.snapshot ?? null;
}
/**
 * The trading ticket / info panel / chart trade overlay quote — the ENGINE's
 * execution quote (TrueFX spreads for majors, spread-widened gold-api spot
 * for metals, × platform multiplier). One shared subscription serves every
 * mounted consumer of the same symbol. P159E: for Binance-fed instruments the
 * live price rides the browser WebSocket and the server is re-anchored at
 * 30s — displayed prices stay consistent with the engine's spread model while
 * the per-symbol 3s Vercel poll disappears. Display-only; fills stay server-side.
 */
export function useServerQuote(symbol) {
    const key = symbol ?? "";
    const subscribe = useCallback((cb) => (symbol ? subscribeServerQuote(symbol, cb) : () => { }), [symbol]);
    const getSnapshot = useCallback(() => (symbol ? getServerQuoteSnapshot(symbol) : null), [symbol]);
    return useSyncExternalStore(subscribe, getSnapshot, () => null);
}
