export const TRADE_SOURCES = ["prop", "external", "manual"];
/** Resolve the effective source of a journal trade (legacy rows → "manual"). */
export function tradeSource(trade) {
    return trade.source === "prop" || trade.source === "external" ? trade.source : "manual";
}
/** Broker name for external trades (already trimmed by the writers). */
export function tradeBroker(trade) {
    return tradeSource(trade) === "external" && trade.brokerName ? trade.brokerName : null;
}
/** Match key used by CSV duplicate detection (time ±2 min tolerance). */
export function tradeMatchKey(t, timeToleranceMs = 2 * 60 * 1000) {
    return (c) => c.assetName.toUpperCase() === t.assetName.toUpperCase() &&
        c.type === t.type &&
        Math.abs(c.entryPrice - t.entryPrice) < Math.max(1e-6, t.entryPrice * 1e-6) &&
        Math.abs(c.exitPrice - t.exitPrice) < Math.max(1e-6, t.exitPrice * 1e-6) &&
        Math.abs(c.timestamp - t.timestamp) <= timeToleranceMs;
}
export function emptySourceStats() {
    return { count: 0, wins: 0, losses: 0, netPnl: 0, winRate: 0 };
}
function accumulate(list) {
    const s = emptySourceStats();
    for (const t of list) {
        s.count += 1;
        s.netPnl += t.profit;
        if (t.profit > 0)
            s.wins += 1;
        else if (t.profit < 0)
            s.losses += 1;
    }
    s.winRate = s.count > 0 ? (s.wins / s.count) * 100 : 0;
    return s;
}
/** Full per-source breakdown. Official Prop performance ALWAYS stays in the
 *  server-authoritative records — this only classifies journal mirrors. */
export function computeSourceStats(trades) {
    const brokers = new Set();
    for (const t of trades) {
        const b = tradeBroker(t);
        if (b)
            brokers.add(b);
    }
    return {
        all: accumulate(trades),
        prop: accumulate(trades.filter((t) => tradeSource(t) === "prop")),
        external: accumulate(trades.filter((t) => tradeSource(t) === "external")),
        manual: accumulate(trades.filter((t) => tradeSource(t) === "manual")),
        brokers: [...brokers].sort(),
    };
}
/** Filter predicate for the journal source filter (incl. broker-specific). */
export function sourceFilterPredicate(filter) {
    if (filter === "all")
        return () => true;
    if (filter.startsWith("broker:")) {
        const broker = filter.slice("broker:".length);
        return (t) => tradeSource(t) === "external" && (t.brokerName ?? "") === broker;
    }
    return (t) => tradeSource(t) === filter;
}
