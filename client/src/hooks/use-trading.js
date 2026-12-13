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
import { useEffect, useSyncExternalStore } from "react";
import { tradingApi } from "@/lib/trading-api";
import { queryClient } from "@/lib/queryClient";
import { useAuth } from "./use-auth";
let state = { accounts: [], activeId: null, loading: true, busy: false, error: null, syncError: null, lastSync: 0 };
let snapshot = state;
const listeners = new Set();
function emit() {
    snapshot = { ...state };
    listeners.forEach((l) => l());
}
function patch(p) {
    state = { ...state, ...p };
    emit();
}
let heartbeat = null;
let inFlight = false;
let currentUid = null;
/** RTDB/Firestore round-trips can turn empty arrays into `{}` — a hybrid or
 *  older server payload must never leak a non-iterable into the UI. */
function asArray(v) {
    if (Array.isArray(v))
        return v;
    if (v && typeof v === "object")
        return Object.values(v);
    return [];
}
function activeAccount() {
    return state.accounts.find((a) => a.id === state.activeId) ?? state.accounts[0] ?? null;
}
function storageKey(uid) {
    return `it_terminal_account_${uid}`;
}
/** P115-CPU §2 — the accounts-application logic shared by refresh() and the
 *  merged heartbeat tick (activeId resolution + patch, verbatim from the
 *  old refresh body). */
function applyAccounts(accounts) {
    const stored = currentUid ? localStorage.getItem(storageKey(currentUid)) : null;
    const activeId = accounts.some((a) => a.id === state.activeId)
        ? state.activeId
        : accounts.some((a) => a.id === stored) ? stored
            : accounts[0]?.id ?? null;
    patch({ accounts, activeId, loading: false, error: null, lastSync: Date.now() });
}
async function refresh(silent = true) {
    if (inFlight)
        return;
    inFlight = true;
    try {
        let accounts = await tradingApi.getAccounts();
        if (!accounts.length) {
            // first visit — provision the default $100,000 virtual account
            const acc = await tradingApi.createAccount({ label: "DEMO", startingBalance: 100000 });
            accounts = [acc];
        }
        applyAccounts(accounts);
    }
    catch (e) {
        // polling failures surface as syncError — "Order failed" stays reserved
        // for real order actions so a terminal-mount hiccup never fakes one
        const msg = String(e?.message || e);
        if (!state.accounts.length)
            patch({ syncError: msg, loading: false });
        else
            patch({ syncError: msg });
    }
    finally {
        inFlight = false;
    }
}
function startHeartbeat() {
    stopHeartbeat();
    heartbeat = setInterval(async () => {
        const acc = activeAccount();
        if (!acc || document.hidden)
            return;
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
            }
            else {
                await refresh();
            }
        }
        catch { /* transient — next tick retries */ }
    }, 10000);
}
function stopHeartbeat() {
    if (heartbeat) {
        clearInterval(heartbeat);
        heartbeat = null;
    }
}
/** Sign-in / sign-out entry point — called by the hook's effect. */
function setUser(uid) {
    if (uid === currentUid)
        return;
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
async function run(fn) {
    patch({ busy: true, error: null });
    try {
        const out = await fn();
        await refresh();
        return out;
    }
    catch (e) {
        patch({ error: String(e?.message || e) });
        return null;
    }
    finally {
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
async function runThrow(fn) {
    patch({ busy: true, error: null });
    try {
        const out = await fn();
        await refresh();
        return out;
    }
    catch (e) {
        const msg = String(e?.message || e);
        patch({ error: msg });
        throw e instanceof Error ? e : new Error(msg);
    }
    finally {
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
export function adoptPlacedOrder(accountId, result) {
    if (!result?.position && !result?.order)
        return;
    const accounts = state.accounts.map((a) => {
        if (a.id !== accountId)
            return a;
        const positions = [
            ...asArray(a.positions).filter((p) => p.id !== result.position?.id),
            ...(result.position ? [result.position] : []),
        ];
        const orders = [
            ...asArray(a.orders).filter((o) => o.id !== result.order?.id),
            ...(result.order ? [result.order] : []),
        ];
        return { ...a, positions, orders };
    });
    patch({ accounts });
    void refresh();
}
export const tradingActions = {
    setActiveId(id) {
        patch({ activeId: id });
        if (currentUid)
            localStorage.setItem(storageKey(currentUid), id);
    },
    placeOrder(args) {
        const acc = activeAccount();
        if (!acc)
            return Promise.resolve(null);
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
                        if (a.id !== acc.id)
                            return a;
                        const positions = [
                            ...asArray(a.positions),
                            ...(out.position ? [out.position] : []),
                        ];
                        const orders = [
                            ...asArray(a.orders),
                            ...(out.order ? [out.order] : []),
                        ];
                        return { ...a, positions, orders };
                    });
                    patch({ accounts });
                }
                return out;
            }
            catch (e) {
                patch({ error: String(e?.message || e) });
                return null;
            }
            finally {
                patch({ busy: false });
            }
        })();
        void exec.then(() => refresh()).catch(() => { });
        return exec;
    },
    closePosition(positionId, lots) {
        const acc = activeAccount();
        if (!acc)
            return Promise.resolve(null);
        // P112 — a closed trade must hit the trade journal IMMEDIATELY: the
        // journal surfaces (AnalyticsWorkspace, dashboard, TradeTable) read the
        // one-shot ["trades"] cache, and the auto-sync's push() bypassed
        // react-query, so the row only appeared after a manual reload.
        return run(() => tradingApi.closePosition(acc.id, positionId, lots)).then((out) => {
            void queryClient.invalidateQueries({ queryKey: ["trades"] });
            return out;
        });
    },
    closeAll() {
        const acc = activeAccount();
        if (!acc)
            return Promise.resolve(null);
        return run(() => tradingApi.closeAll(acc.id)).then((out) => {
            void queryClient.invalidateQueries({ queryKey: ["trades"] });
            return out;
        });
    },
    modifyPosition(positionId, patchValues) {
        const acc = activeAccount();
        if (!acc)
            return Promise.reject(new Error("No active trading account"));
        // P99.2 — rethrows with the server's real reason (chart/blotter toasts it)
        return runThrow(() => tradingApi.modifyPosition(acc.id, positionId, patchValues));
    },
    /** P99.4 — custom account name: metadata only; the refresh carries the new
     *  name into every surface (selector, lists, Prop Firm) in one pass. */
    renameAccount(accountId, name) {
        if (!currentUid)
            return Promise.reject(new Error("Not signed in"));
        return run(async () => {
            const out = await tradingApi.renameAccount(accountId, name);
            // optimistic patch — the name shows immediately, refresh confirms
            const accounts = state.accounts.map((a) => (a.id === accountId ? { ...a, customName: out.customName } : a));
            patch({ accounts });
            return out;
        });
    },
    modifyOrder(orderId, patchValues) {
        const acc = activeAccount();
        if (!acc)
            return Promise.reject(new Error("No active trading account"));
        return runThrow(() => tradingApi.modifyOrder(acc.id, orderId, patchValues));
    },
    cancelOrder(orderId) {
        const acc = activeAccount();
        if (!acc)
            return Promise.resolve(null);
        return run(() => tradingApi.cancelOrder(acc.id, orderId));
    },
    createAccount(args = {}) {
        return run(async () => {
            const acc = await tradingApi.createAccount(args);
            patch({ activeId: acc.id });
            if (currentUid)
                localStorage.setItem(storageKey(currentUid), acc.id);
            return acc;
        });
    },
    resetAccount() {
        const acc = activeAccount();
        if (!acc)
            return Promise.resolve(null);
        return run(() => tradingApi.resetAccount(acc.id));
    },
    refreshNow() {
        const acc = activeAccount();
        return run(async () => {
            if (acc)
                await tradingApi.evaluate(acc.id).catch(() => null);
            await refresh();
        });
    },
    clearError() {
        patch({ error: null });
    },
};
function subscribe(cb) {
    listeners.add(cb);
    return () => listeners.delete(cb);
}
/**
 * P159A — one-shot accounts refresh for callers outside the hook. The Prop
 * Firm page used to ALSO poll GET /api/trading?action=accounts every 30s on
 * top of the 10s heartbeat payload (the same data, twice); that duplicate
 * poll is removed and action handlers just refresh the singleton store.
 */
export function refreshTradingAccounts() {
    return refresh();
}
export function useTrading() {
    const { user } = useAuth();
    useEffect(() => {
        setUser(user?.uid ?? null);
        const onVisible = () => { if (!document.hidden && currentUid)
            void refresh(); };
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
        quotes: (account?.quotes && typeof account.quotes === "object" ? account.quotes : {}),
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
export function tradesToHistory(trades) {
    return trades.map((t) => ({
        id: t.id,
        symbol: t.symbol,
        side: t.side,
        lots: t.lots,
        entry: t.entry,
        sl: null,
        tp: null,
        openedAt: t.openedAt,
        status: "closed",
        exit: t.exit,
        profit: t.pnl,
        closedAt: t.closedAt,
        comment: t.reason,
    }));
}
