import { useCallback, useSyncExternalStore } from "react";
import { authedFetch } from "@/lib/api";
import { binanceProviderFor } from "@/lib/market-data";
import { getInstrument } from "@shared/terminal";
import { SPREAD_PIPS } from "@shared/trading-engine";
import type { FeedUpdate } from "@/lib/market-data";

export interface ServerQuote {
  bid: number;
  ask: number;
  mid: number;
  time: number;
  source: string;
  live: boolean;
  /** PHASE 67 — true when the LAST poll failed and the shown quote is the
   *  previous one (consumers can disclose staleness honestly). */
  stale?: boolean;
}

// ---------------------------------------------------------------------------
// PHASE 67 §5 (MEDIUM-4) — ONE shared 3s quote poll per symbol.
//
// useServerQuote used to run its own setInterval per mounted component: with
// the terminal open (TradingPanel + MarketInfoPanel + PriceChart + the chart
// trade overlay) the SAME /api/trading?action=quote request fired up to 4×
// per 3s window — duplicated server work and duplicated provider spend.
//
// The poller is now module-level and reference-counted: the first subscriber
// of a symbol starts the timer, further subscribers attach for free, and the
// LAST unsubscribe stops it. Every subscriber re-renders from one stable
// snapshot (useSyncExternalStore), so all panels show the SAME quote with
// the SAME timestamp. The EXECUTION semantics are unchanged — this is still
// the engine's quote service, never merged with the chart's spot feed.
//
// P159E — Binance-fed symbols (spot crypto + the XAUUSDT perpetual) no longer
// need a Vercel round-trip for their DISPLAY quote: the browser already holds
// the same Binance LAST-price stream the server resolves from Binance REST
// (the instrument's stated convention: klines and execution share the last
// price, terminal.ts feedLabel). The shared poller now
//   1. polls ONCE immediately (authoritative spread width + instant paint),
//   2. re-anchors that width every 30s (covers a platform spread-multiplier
//      change within one cadence),
//   3. re-centers the quote on every fresh WebSocket tick with ZERO Vercel
//      calls, and
//   4. falls back to the original 3s server poll whenever the WS tick is
//      stale >6s (geo-block, socket loss, provider outage).
// E6 SAFETY: this quote is DISPLAY-ONLY — every fill, SL/TP, drawdown and
// settlement still happens server-side from the engine's own price service;
// the client never sends this quote back for any financial decision.
// ---------------------------------------------------------------------------

interface QuoteEntry {
  listeners: Set<() => void>;
  timer: ReturnType<typeof setInterval> | null;
  /** P159E — slow re-anchor poll (binance-fed symbols only). */
  anchorTimer: ReturnType<typeof setInterval> | null;
  /** P159E — WS subscription + freshness tracking. */
  wsUnsub: (() => void) | null;
  lastWsTick: number;
  /** last authoritative spread width (ask − bid) from the server quote */
  width: number;
  snapshot: ServerQuote | null; // stable identity — replaced only on updates
  inflight: boolean;
}

const WS_FRESH_MS = 6000;

const entries = new Map<string, QuoteEntry>();

function getEntry(symbol: string): QuoteEntry {
  let e = entries.get(symbol);
  if (!e) {
    e = { listeners: new Set(), timer: null, anchorTimer: null, wsUnsub: null, lastWsTick: 0, width: 0, snapshot: null, inflight: false };
    entries.set(symbol, e);
  }
  return e;
}

/** true when the symbol's instrument is fed by Binance (spot or futures). */
function isBinanceFed(symbol: string): boolean {
  return getInstrument(symbol)?.feed === "binance";
}

function putSnapshot(symbol: string, q: ServerQuote): void {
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
function applyWsQuote(symbol: string, close: unknown): void {
  const e = getEntry(symbol);
  const inst = getInstrument(symbol);
  const mid = Number(close);
  if (!inst || !Number.isFinite(mid) || mid <= 0) return;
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

async function pollQuote(symbol: string): Promise<void> {
  const e = getEntry(symbol);
  if (e.inflight) return; // a slow response must never stack requests
  e.inflight = true;
  try {
    const res = await authedFetch<any>(`/api/trading?action=quote&symbol=${encodeURIComponent(symbol)}`);
    const q = res?.quote ?? null;
    if (q && typeof q.mid === "number" && q.mid > 0) {
      if (Number.isFinite(q.bid) && Number.isFinite(q.ask) && q.ask > q.bid) {
        e.width = q.ask - q.bid; // P159E — the WS path re-centers on this width
      }
      putSnapshot(symbol, { ...q, stale: false });
    } else if (e.snapshot && !e.snapshot.stale) {
      // a malformed answer keeps the last known quote, marked stale
      putSnapshot(symbol, { ...e.snapshot, stale: true });
    }
  } catch {
    if (e.snapshot && !e.snapshot.stale) putSnapshot(symbol, { ...e.snapshot, stale: true });
  } finally {
    e.inflight = false;
  }
}

/** P211 — non-reactive read of the shared per-symbol snapshot (no timer is
 *  started; null until the first subscriber has fetched). The SL/TP urgency
 *  watcher uses this ONLY as a boolean crossing detector. */
export function peekServerQuote(symbol: string): ServerQuote | null {
  return entries.get(symbol)?.snapshot ?? null;
}

/** Subscribe one consumer to the shared symbol poller (refcounted). */
export function subscribeServerQuote(symbol: string, cb: () => void): () => void {
  const e = getEntry(symbol);
  e.listeners.add(cb);
  if (!e.timer) {
    void pollQuote(symbol); // immediate first quote (authoritative spread width)
    // P159E — binance-fed: the WS owns the live updates; the 3s timer only
    // polls Vercel while the WS tick is stale (fallback). Everything else
    // keeps the original 3s cadence.
    if (isBinanceFed(symbol)) {
      try {
        const onTick: (u: FeedUpdate) => void = (u) => applyWsQuote(symbol, u?.lastBar?.close);
        e.wsUnsub = binanceProviderFor(symbol).subscribe(symbol, "1m", onTick);
      } catch { e.wsUnsub = null; }
      e.timer = setInterval(() => {
        if (Date.now() - e.lastWsTick >= WS_FRESH_MS) void pollQuote(symbol);
      }, 3000);
      e.anchorTimer = setInterval(() => {
        // slow authoritative re-anchor: refreshes the spread width (platform
        // spread-multiplier changes) and acts as a second fallback path
        void pollQuote(symbol);
      }, 30_000);
    } else {
      e.timer = setInterval(() => void pollQuote(symbol), 3000);
    }
  }
  return () => {
    const cur = entries.get(symbol);
    if (!cur) return;
    cur.listeners.delete(cb);
    if (!cur.listeners.size) {
      if (cur.timer) clearInterval(cur.timer);
      if (cur.anchorTimer) clearInterval(cur.anchorTimer);
      if (cur.wsUnsub) { try { cur.wsUnsub(); } catch { /* already gone */ } }
      entries.delete(symbol); // last consumer gone — timer + cache released
    }
  };
}

function getServerQuoteSnapshot(symbol: string): ServerQuote | null {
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
export function useServerQuote(symbol: string | null): ServerQuote | null {
  const key = symbol ?? "";
  const subscribe = useCallback(
    (cb: () => void) => (symbol ? subscribeServerQuote(symbol, cb) : () => {}),
    [symbol],
  );
  const getSnapshot = useCallback(
    () => (symbol ? getServerQuoteSnapshot(symbol) : null),
    [symbol],
  );
  return useSyncExternalStore(subscribe, getSnapshot, () => null);
}
