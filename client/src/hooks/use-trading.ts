/**
 * use-trading — client store for the server-authoritative trading account.
 *
 * Replaces the old use-terminal-trading demo adapter (client-side execution
 * against a writable RTDB node). All mutations now go through /api/trading;
 * this hook mirrors the server state, runs an evaluate+refresh heartbeat so
 * SL/TP/pending orders trigger while the terminal is open, and exposes the
 * same actions the trading panel needs. One singleton instance serves every
 * consumer (TerminalPage, TradingPanel, dashboards) — a single poller.
 */
import { showXpToast } from "@/lib/xp-toast"; // P183 — bottom-screen trade XP toast
import { useEffect, useSyncExternalStore } from "react";
import { tradingApi, type ServerAccount, type ServerTrade, type TradingMetrics, type CreateAccountArgs } from "@/lib/trading-api";
import { queryClient } from "@/lib/queryClient";
import { checkExitTrigger, type Side, type OrderKind } from "@shared/trading-engine";
import { subscribeServerQuote, peekServerQuote } from "@/hooks/use-server-quote";
import { binanceProviderFor } from "@/lib/market-data";
import { useAuth } from "./use-auth";

export interface TradingState {
  accounts: ServerAccount[];
  activeId: string | null;
  loading: boolean;
  busy: boolean;
  /** set by ORDER actions only — the panel toasts "Order failed" from it */
  error: string | null;
  /** set by account polling (mount/heartbeat) — never shown as "Order failed" */
  syncError: string | null;
  lastSync: number;
}

let state: TradingState = { accounts: [], activeId: null, loading: true, busy: false, error: null, syncError: null, lastSync: 0 };
let snapshot = state;
const listeners = new Set<() => void>();

function emit() {
  snapshot = { ...state };
  listeners.forEach((l) => l());
}

function patch(p: Partial<TradingState>) {
  state = { ...state, ...p };
  emit();
}

let heartbeat: ReturnType<typeof setInterval> | null = null;
let inFlight = false;
let currentUid: string | null = null;

/** RTDB/Firestore round-trips can turn empty arrays into `{}` — a hybrid or
 *  older server payload must never leak a non-iterable into the UI. */
function asArray<T>(v: unknown): T[] {
  if (Array.isArray(v)) return v as T[];
  if (v && typeof v === "object") return Object.values(v as Record<string, T>);
  return [];
}

function activeAccount(): ServerAccount | null {
  return state.accounts.find((a) => a.id === state.activeId) ?? state.accounts[0] ?? null;
}

/* ---------------------------------------------------------------------------
 * P211 — event-driven SL/TP urgency seed.
 *
 * ROOT CAUSE (code-traced): while the terminal is open, a position whose
 * SL/TP level is crossed still showed "open" for up to a full heartbeat
 * (10s) — the crossing was already visible in the browser's live executable
 * quote (use-server-quote: Binance WS ticks re-centering the authoritative
 * server spread), but the evaluate request only fired on the 10s tick. With
 * the terminal closed the cron chain covers detection.
 *
 * FIX (smallest safe): subscribe to the shared per-symbol quote poller for
 * every open position that has an SL or TP, run the SAME shared trigger
 * semantics the engine uses (checkExitTrigger) against the fresh snapshot,
 * and on a crossing fire the ORDINARY server evaluate immediately. The
 * client price is display-only and is NEVER sent to the server — the engine
 * re-checks everything with its own fresh quotes inside the transaction and
 * settles exactly once (all existing idempotency/risk paths unchanged).
 * Throttled and coalesced; hidden tabs keep the heartbeat floor.
 * ------------------------------------------------------------------------- */
let urgencyBusy = false;
let urgencyCooldown: ReturnType<typeof setTimeout> | null = null;
let urgencyPendTimer: ReturnType<typeof setTimeout> | null = null;
const urgencySubs = new Map<string, () => void>();

/* P299 (owner, "SL/TPni tezlashtir") — tighter reaction constants: the
   burst-coalesce drops 120ms → 60ms and the post-fire cooldown 2500ms →
   1200ms, so a second armed level (TP on one position, SL on another) can
   fire its own evaluate ~1.3s after the first instead of ~2.6s. The server
   settle path (transactional, idempotent) is untouched. */
const URGENCY_COALESCE_MS = 60;
const URGENCY_COOLDOWN_MS = 1200;

/* P299 — GOLD PROXY DETECTOR. XAUUSD is spot-fed (gold-api) and its browser
   quote only refreshes on the 3s server poll, so a crossing could sit
   undetected for up to ~3s even with the terminal open. The Binance
   XAUUSDT perpetual (a catalog instrument, 24/7 WS kline updates, moves
   in lockstep with spot) now acts as a FAST DETECTOR ONLY: on every proxy
   tick the SAME shared trigger semantics (checkExitTrigger) run against
   the perp LAST price for every armed XAUUSD position, and a crossing
   fires the ORDINARY server evaluate immediately. The perp price is never
   sent to the server and never settles anything — the transactional
   engine re-validates the crossing against fresh server-side gold quotes
   inside its transaction (a not-quite-crossed proxy hit is a harmless
   no-op evaluate), so exactly-once settlement, stale-quote gating and
   market-hours rules all stay intact. */
let goldProxyUnsub: (() => void) | null = null;

/** the coalesced, throttled evaluate both detector paths funnel into */
function requestUrgencyEvaluate() {
  if (document.hidden || urgencyBusy || urgencyCooldown || urgencyPendTimer) return;
  urgencyPendTimer = setTimeout(() => {
    urgencyPendTimer = null;
    urgencyBusy = true;
    const acc = activeAccount();
    void (acc ? tradingApi.evaluate(acc.id, true) : Promise.resolve(null))
      .catch(() => { /* transient — the heartbeat and the cron chain still cover it */ })
      .finally(() => {
        urgencyBusy = false;
        urgencyCooldown = setTimeout(() => { urgencyCooldown = null; }, URGENCY_COOLDOWN_MS);
      });
  }, URGENCY_COALESCE_MS);
}

function onUrgencyTick(symbol: string) {
  if (document.hidden || urgencyBusy || urgencyCooldown || urgencyPendTimer) return;
  const acc = activeAccount();
  if (!acc) return;
  const q = peekServerQuote(symbol);
  if (!q || q.stale || !Number.isFinite(q.bid) || !Number.isFinite(q.ask) || Date.now() - q.time > 15_000) return;
  const pos = asArray<ServerAccount["positions"][number]>(acc.positions)
    .find((p) => p.symbol === symbol && (p.sl != null || p.tp != null));
  if (!pos) return;
  const hit = checkExitTrigger({
    id: pos.id, symbol: pos.symbol, side: pos.side, lots: pos.lots, entry: pos.entry,
    openedAt: pos.openedAt, sl: pos.sl ?? null, tp: pos.tp ?? null,
  }, {
    bid: q.bid, ask: q.ask, mid: q.mid, time: q.time, source: q.source, live: q.live,
  });
  if (!hit) return;
  // trailing-coalesce: a burst of WS ticks costs ONE evaluate round trip
  requestUrgencyEvaluate();
}

/* P299 — the gold proxy tick: checkExitTrigger against the perp LAST for
   every armed XAUUSD position; the first hit schedules the evaluate. */
function onGoldProxyTick(u: { lastBar?: { close?: unknown } } | null | undefined) {
  if (document.hidden || urgencyBusy || urgencyCooldown || urgencyPendTimer) return;
  const last = Number(u?.lastBar?.close);
  if (!Number.isFinite(last) || last <= 0) return;
  const acc = activeAccount();
  if (!acc) return;
  const armed = asArray<ServerAccount["positions"][number]>(acc.positions)
    .filter((p) => p.symbol === "XAUUSD" && (p.sl != null || p.tp != null));
  if (!armed.length) return;
  const now = Date.now();
  const proxyQuote = { bid: last, ask: last, mid: last, time: now, source: "binance-futures-ws", live: true };
  for (const pos of armed) {
    const hit = checkExitTrigger({
      id: pos.id, symbol: pos.symbol, side: pos.side, lots: pos.lots, entry: pos.entry,
      openedAt: pos.openedAt, sl: pos.sl ?? null, tp: pos.tp ?? null,
    }, proxyQuote);
    if (hit) { requestUrgencyEvaluate(); return; }
  }
}

function syncUrgencySubscriptions() {
  const acc = activeAccount();
  const wanted = new Set<string>();
  let goldArmed = false;
  for (const p of asArray<ServerAccount["positions"][number]>(acc?.positions)) {
    if (p.sl != null || p.tp != null) {
      wanted.add(String(p.symbol));
      if (p.symbol === "XAUUSD") goldArmed = true; // P299 — gold proxy needed
    }
  }
  for (const [sym, unsub] of [...urgencySubs]) {
    if (!wanted.has(sym)) { unsub(); urgencySubs.delete(sym); }
  }
  for (const sym of wanted) {
    if (!urgencySubs.has(sym)) urgencySubs.set(sym, subscribeServerQuote(sym, () => onUrgencyTick(sym)));
  }
  /* P299 — ONE shared XAUUSDT perp WS subscription while ANY XAUUSD
     position carries an SL/TP; dropped the moment none do. */
  if (goldArmed && !goldProxyUnsub) {
    try {
      goldProxyUnsub = binanceProviderFor("XAUUSDT").subscribe("XAUUSDT", "1m", onGoldProxyTick);
    } catch { goldProxyUnsub = null; }
  } else if (!goldArmed && goldProxyUnsub) {
    try { goldProxyUnsub(); } catch { /* already gone */ }
    goldProxyUnsub = null;
  }
}

function stopUrgencySubscriptions() {
  for (const [, unsub] of [...urgencySubs]) unsub();
  urgencySubs.clear();
  if (goldProxyUnsub) { try { goldProxyUnsub(); } catch { /* already gone */ } goldProxyUnsub = null; } // P299
  if (urgencyPendTimer) { clearTimeout(urgencyPendTimer); urgencyPendTimer = null; }
  if (urgencyCooldown) { clearTimeout(urgencyCooldown); urgencyCooldown = null; }
  urgencyBusy = false;
}

function storageKey(uid: string) {
  return `it_terminal_account_${uid}`;
}

/** P115-CPU §2 — the accounts-application logic shared by refresh() and the
 *  merged heartbeat tick (activeId resolution + patch, verbatim from the
 *  old refresh body). */
function applyAccounts(accounts: ServerAccount[]) {
  const stored = currentUid ? localStorage.getItem(storageKey(currentUid)) : null;
  const activeId = accounts.some((a) => a.id === state.activeId)
    ? state.activeId
    : accounts.some((a) => a.id === stored) ? stored
    : accounts[0]?.id ?? null;
  patch({ accounts, activeId, loading: false, error: null, lastSync: Date.now() });
  syncUrgencySubscriptions(); // P211 — keep the SL/TP crossing watchers in step
}

async function refresh(silent = true) {
  if (inFlight) return;
  inFlight = true;
  try {
    let accounts = await tradingApi.getAccounts();
    if (!accounts.length) {
      // first visit — provision the default $100,000 virtual account
      const acc = await tradingApi.createAccount({ label: "DEMO", startingBalance: 100000 });
      accounts = [acc];
    }
    applyAccounts(accounts);
  } catch (e: any) {
    // polling failures surface as syncError — "Order failed" stays reserved
    // for real order actions so a terminal-mount hiccup never fakes one
    const msg = String(e?.message || e);
    if (!state.accounts.length) patch({ syncError: msg, loading: false });
    else patch({ syncError: msg });
  } finally {
    inFlight = false;
  }
}

function startHeartbeat() {
  stopHeartbeat();
  heartbeat = setInterval(async () => {
    const acc = activeAccount();
    if (!acc || document.hidden) return;
    try {
      // P115-CPU §2 — ONE round trip per tick: the 10s risk evaluation (the
      // cadence is UNCHANGED) now also returns the accounts payload, so the
      // separate GET accounts request runs only as a fallback (older server
      // / missing merged payload / transient partial failure). The evaluate
      // contract itself — SL/TP, pending fills, stop-out, drawdown checks —
      // is byte-identical.
      const out = await tradingApi.evaluate(acc.id, true);
      if (out?.accounts?.length) {
        applyAccounts(out.accounts);
      } else {
        await refresh();
      }
    } catch { /* transient — next tick retries */ }
  }, 10_000);
}

function stopHeartbeat() {
  if (heartbeat) { clearInterval(heartbeat); heartbeat = null; }
  stopUrgencySubscriptions(); // P211 — no account, no urgency watchers
}

/** Sign-in / sign-out entry point — called by the hook's effect. */
function setUser(uid: string | null) {
  if (uid === currentUid) return;
  currentUid = uid;
  stopHeartbeat();
  if (!uid) {
    state = { accounts: [], activeId: null, loading: false, busy: false, error: null, syncError: null, lastSync: 0 };
    emit();
    return;
  }
  patch({ loading: true });
  void refresh(false);
  startHeartbeat();
}

async function run<T>(fn: () => Promise<T>): Promise<T | null> {
  patch({ busy: true, error: null });
  try {
    const out = await fn();
    await refresh();
    return out;
  } catch (e: any) {
    patch({ error: String(e?.message || e) });
    return null;
  } finally {
    patch({ busy: false });
  }
}

/**
 * P99.2 — like run(), but the server's REAL error message propagates to the
 * caller. The modify actions use this: a rejected SL/TP previously surfaced
 * only as a generic "server validation failed" toast (the message was
 * swallowed into state.error), so users could never see WHY the level was
 * rejected ("For a BUY, Stop Loss must be below the current Bid price").
 */
async function runThrow<T>(fn: () => Promise<T>): Promise<T> {
  patch({ busy: true, error: null });
  try {
    const out = await fn();
    await refresh();
    return out;
  } catch (e: any) {
    const msg = String(e?.message || e);
    patch({ error: msg });
    throw e instanceof Error ? e : new Error(msg);
  } finally {
    patch({ busy: false });
  }
}

/**
 * P110 (owner) — the chart's SELL/BUY overlay and the mobile ExecutionBar call
 * tradingApi.placeOrder DIRECTLY (they need the raw fill receipt for their
 * toasts), which bypassed the store's optimistic append: the new position
 * appeared only when the next heartbeat refresh landed (~5-10s). They adopt
 * the server's response into the store here — the blotter shows the position
 * instantly and the authoritative refresh finalizes in the background.
 */
export function adoptPlacedOrder(
  accountId: string,
  result: { position?: ServerAccount["positions"][number] | null; order?: ServerAccount["orders"][number] | null } | null,
) {
  if (!result?.position && !result?.order) return;
  const accounts = state.accounts.map((a) => {
    if (a.id !== accountId) return a;
    const positions = [
      ...asArray<ServerAccount["positions"][number]>(a.positions).filter((p) => p.id !== result.position?.id),
      ...(result.position ? [result.position] : []),
    ];
    const orders = [
      ...asArray<ServerAccount["orders"][number]>(a.orders).filter((o) => o.id !== result.order?.id),
      ...(result.order ? [result.order] : []),
    ];
    return { ...a, positions, orders };
  });
  patch({ accounts });
  void refresh();
}

export const tradingActions = {
  setActiveId(id: string) {
    patch({ activeId: id });
    if (currentUid) localStorage.setItem(storageKey(currentUid), id);
  },
  placeOrder(args: { symbol: string; side: Side; lots: number; kind: OrderKind; price?: number | null; sl?: number | null; tp?: number | null; expiryAt?: number | null; tsPct?: number | null; requestId?: string | null }) {
    const acc = activeAccount();
    if (!acc) return Promise.resolve(null);
    // PHASE 61 §3 — every submit carries an idempotency key unless the caller
    // supplied one; the server rejects an exact duplicate with 409.
    const requestId = args.requestId ?? (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
    // P99.3 — the API roundtrip IS the critical path: the optimistic patch
    // (P90.5) already shows the position/order, so the caller's filled-toast
    // resolves as soon as the server confirms — the authoritative accounts
    // refresh finalizes in the BACKGROUND instead of blocking the response.
    const exec = (async () => {
      patch({ busy: true, error: null });
      try {
        const out = await tradingApi.placeOrder({ accountId: acc.id, requestId, ...args });
        if (out?.position || out?.order) {
          const accounts = state.accounts.map((a) => {
            if (a.id !== acc.id) return a;
            const positions = [
              ...asArray<ServerAccount["positions"][number]>(a.positions),
              ...(out.position ? [out.position] : []),
            ];
            const orders = [
              ...asArray<ServerAccount["orders"][number]>(a.orders),
              ...(out.order ? [out.order] : []),
            ];
            return { ...a, positions, orders };
          });
          patch({ accounts });
        }
        return out;
      } catch (e: any) {
        patch({ error: String(e?.message || e) });
        // P204 — rethrow: the ticket's catch toasts the real rejection
        // (bad SL/TP side, NO_QUOTE, margin…) instead of silently returning null
        throw e;
      } finally {
        patch({ busy: false });
      }
    })();
    void exec.then(() => refresh()).catch(() => { /* refresh failures surface via syncError on the next poll */ });
    return exec;
  },
  closePosition(positionId: string, lots?: number) {
    const acc = activeAccount();
    if (!acc) return Promise.resolve(null);
    // P112 — a closed trade must hit the trade journal IMMEDIATELY: the
    // journal surfaces (AnalyticsWorkspace, dashboard, TradeTable) read the
    // one-shot ["trades"] cache, and the auto-sync's push() bypassed
    // react-query, so the row only appeared after a manual reload.
    // P204 — runThrow: a rejected close must reach the blotter's catch
    // (the old run() swallowed it into state and the UI stayed silent)
    return runThrow(() => tradingApi.closePosition(acc.id, positionId, lots)).then((out) => {
      void queryClient.invalidateQueries({ queryKey: ["trades"] });
      // P183 (owner) — the bottom-screen "+N XP" toast for profitable Prop
      // closes. The server computes the amount (realized PnL × tier
      // multiplier, idempotent) and only returns it for positive profit —
      // losing trades never trigger a reward toast. Replay/demo never reach
      // this code path with XP attached.
      const awarded = (out as { xpAwarded?: { gainedTotal?: number } | null } | null)?.xpAwarded?.gainedTotal ?? 0;
      if (awarded > 0) showXpToast(awarded);
      return out;
    });
  },
  closeAll() {
    const acc = activeAccount();
    if (!acc) return Promise.resolve(null);
    // P204 — runThrow: see closePosition
    return runThrow(() => tradingApi.closeAll(acc.id)).then((out) => {
      void queryClient.invalidateQueries({ queryKey: ["trades"] });
      const awarded = (out as { xpAwarded?: { gainedTotal?: number } | null } | null)?.xpAwarded?.gainedTotal ?? 0;
      if (awarded > 0) showXpToast(awarded);
      return out;
    });
  },
  modifyPosition(positionId: string, patchValues: { sl?: number | null; tp?: number | null; tsPct?: number }) {
    const acc = activeAccount();
    if (!acc) return Promise.reject(new Error("No active trading account"));
    // P99.2 — rethrows with the server's real reason (chart/blotter toasts it)
    return runThrow(() => tradingApi.modifyPosition(acc.id, positionId, patchValues));
  },
  /** P99.4 — custom account name: metadata only; the refresh carries the new
   *  name into every surface (selector, lists, Prop Firm) in one pass. */
  renameAccount(accountId: string, name: string | null) {
    if (!currentUid) return Promise.reject(new Error("Not signed in"));
    return run(async () => {
      const out = await tradingApi.renameAccount(accountId, name);
      // optimistic patch — the name shows immediately, refresh confirms
      const accounts = state.accounts.map((a) => (a.id === accountId ? { ...a, customName: out.customName } : a));
      patch({ accounts });
      return out;
    });
  },
  modifyOrder(orderId: string, patchValues: { price?: number; lots?: number; sl?: number | null; tp?: number | null; tsPct?: number; expiryAt?: number | null }) {
    const acc = activeAccount();
    if (!acc) return Promise.reject(new Error("No active trading account"));
    return runThrow(() => tradingApi.modifyOrder(acc.id, orderId, patchValues));
  },
  cancelOrder(orderId: string) {
    const acc = activeAccount();
    if (!acc) return Promise.resolve(null);
    // P204 — runThrow: cancel failures must surface in the blotter
    return runThrow(() => tradingApi.cancelOrder(acc.id, orderId));
  },
  createAccount(args: CreateAccountArgs = {}) {
    return run(async () => {
      const acc = await tradingApi.createAccount(args);
      patch({ activeId: acc.id });
      if (currentUid) localStorage.setItem(storageKey(currentUid), acc.id);
      return acc;
    });
  },
  resetAccount() {
    const acc = activeAccount();
    if (!acc) return Promise.resolve(null);
    return run(() => tradingApi.resetAccount(acc.id));
  },
  refreshNow() {
    const acc = activeAccount();
    return run(async () => {
      if (acc) await tradingApi.evaluate(acc.id).catch(() => null);
      await refresh();
    });
  },
  clearError() {
    patch({ error: null });
  },
};

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/**
 * P159A — one-shot accounts refresh for callers outside the hook. The Prop
 * Firm page used to ALSO poll GET /api/trading?action=accounts every 30s on
 * top of the 10s heartbeat payload (the same data, twice); that duplicate
 * poll is removed and action handlers just refresh the singleton store.
 */
export function refreshTradingAccounts(): Promise<void> {
  return refresh();
}

export interface UseTrading extends TradingState {
  account: ServerAccount | null;
  metrics: TradingMetrics | null;
  positions: ServerAccount["positions"];
  orders: ServerAccount["orders"];
  quotes: ServerAccount["quotes"];
  setActiveId: (id: string) => void;
  placeOrder: typeof tradingActions.placeOrder;
  closePosition: typeof tradingActions.closePosition;
  closeAll: typeof tradingActions.closeAll;
  modifyPosition: typeof tradingActions.modifyPosition;
  renameAccount: typeof tradingActions.renameAccount;
  modifyOrder: typeof tradingActions.modifyOrder;
  cancelOrder: typeof tradingActions.cancelOrder;
  createAccount: typeof tradingActions.createAccount;
  resetAccount: typeof tradingActions.resetAccount;
  refreshNow: typeof tradingActions.refreshNow;
  clearError: () => void;
}

export function useTrading(): UseTrading {
  const { user } = useAuth();
  useEffect(() => {
    setUser(user?.uid ?? null);
    const onVisible = () => { if (!document.hidden && currentUid) void refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [user?.uid]);

  const snap = useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
  const account = snap.accounts.find((a) => a.id === snap.activeId) ?? snap.accounts[0] ?? null;

  return {
    ...snap,
    account,
    metrics: account?.metrics ?? null,
    positions: asArray(account?.positions),
    orders: asArray(account?.orders),
    quotes: (account?.quotes && typeof account.quotes === "object" ? account.quotes : {}) as ServerAccount["quotes"],
    setActiveId: tradingActions.setActiveId,
    placeOrder: tradingActions.placeOrder,
    closePosition: tradingActions.closePosition,
    closeAll: tradingActions.closeAll,
    modifyPosition: tradingActions.modifyPosition,
  renameAccount: tradingActions.renameAccount,
    modifyOrder: tradingActions.modifyOrder,
    cancelOrder: tradingActions.cancelOrder,
    createAccount: tradingActions.createAccount,
    resetAccount: tradingActions.resetAccount,
    refreshNow: tradingActions.refreshNow,
    clearError: tradingActions.clearError,
  };
}

/** Map the server fills ledger into the legacy DemoPosition shape used by
 *  prop-analytics (equity curves, drawdown, per-day stats). */
export function tradesToHistory(trades: ServerTrade[]) {
  return trades.map((t) => ({
    id: t.id,
    symbol: t.symbol,
    side: t.side,
    lots: t.lots,
    entry: t.entry,
    sl: null,
    tp: null,
    openedAt: t.openedAt,
    status: "closed" as const,
    exit: t.exit,
    profit: t.pnl,
    closedAt: t.closedAt,
    comment: t.reason,
  }));
}
