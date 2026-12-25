#!/usr/bin/env python3
"""PHASE 63 — PriceChart part 2: live markers, panel P/L + SL/TP inputs, dedupe."""
p = "client/src/components/terminal/PriceChart.tsx"
s = open(p).read()

# ---- 1. markers: live positions first, then closed fills ----
a = '''    const markers: SeriesMarker<Time>[] = [];
    for (const tr of tradesRef.current) {
      if (tr.symbol !== sym) continue;'''
b = '''    const markers: SeriesMarker<Time>[] = [];
    // PHASE 63 §2 + user request: the B/S icon must appear the moment the
    // position opens and STAY on its execution candle while the position is
    // live (the closed-fills ledger used to be the only source, so open
    // positions had no marker at all for up to 30s).
    for (const pos of positionsRef.current) {
      if (pos.symbol !== sym) continue;
      const idx = findBarIndex(data, pos.openedAt);
      if (idx == null) continue;
      markers.push({
        time: data[idx].time as UTCTimestamp,
        position: pos.side === "buy" ? "belowBar" : "aboveBar",
        color: pos.side === "buy" ? "#16a34a" : "#dc2626",
        shape: pos.side === "buy" ? "arrowUp" : "arrowDown",
        text: `${pos.side === "buy" ? "B" : "S"} ${pos.lots.toFixed(2)}`,
      });
    }
    for (const tr of tradesRef.current) {
      if (tr.symbol !== sym) continue;'''
assert s.count(a) == 1, "markers"
s = s.replace(a, b)

# ---- 2. markers effect: re-run on positions/orders change ----
a = '''    fetchTrades();
    const timer = setInterval(fetchTrades, 30_000);
    return () => { disposed = true; clearInterval(timer); };
  }, [accountId, applyMarkers]);
  useEffect(() => { applyMarkers(); }, [symbol, applyMarkers]);'''
b = '''    fetchTrades();
    const timer = setInterval(fetchTrades, 30_000);
    return () => { disposed = true; clearInterval(timer); };
  }, [accountId, applyMarkers]);
  useEffect(() => { applyMarkers(); }, [symbol, applyMarkers]);
  // PHASE 63 — open/close/cancel re-renders the candle markers immediately
  useEffect(() => { applyMarkers(); }, [safePositions, safeOrders, applyMarkers]);'''
assert s.count(a) == 1, "markers effect"
s = s.replace(a, b)

# ---- 3. panel: P/L row + editable SL/TP ----
a = '''        {tradeDetails && (() => {
          const pos = tradeDetails.kind === "position" ? safePositions.find((p) => p.id === tradeDetails.id) : null;
          const ord = tradeDetails.kind === "order" ? safeOrders.find((o) => o.id === tradeDetails.id) : null;
          if (!pos && !ord) return null;
          const last = barsRef.current?.at(-1)?.close ?? null;'''
b = '''        {tradeDetails && (() => {
          const pos = tradeDetails.kind === "position" ? safePositions.find((p) => p.id === tradeDetails.id) : null;
          const ord = tradeDetails.kind === "order" ? safeOrders.find((o) => o.id === tradeDetails.id) : null;
          if (!pos && !ord) return null;
          const last = barsRef.current?.at(-1)?.close ?? null;
          // PHASE 63 §3 — live floating P/L in the management panel
          const panelPnl = pos ? livePnlOf(pos) : null;'''
assert s.count(a) == 1, "panel head"
s = s.replace(a, b)

# position rows: add P/L + current + SL/TP inputs
a = '''                <div className="space-y-1 text-[11px] text-slate-300">
                  <div className="flex justify-between"><span className="text-slate-500">Entry</span><span className="font-number">{pos!.entry.toFixed(dg)}</span></div>
                  {pos!.sl != null && <div className="flex justify-between"><span className="text-slate-500">Stop loss</span><span className="font-number">{pos!.sl.toFixed(dg)}</span></div>}
                  {pos!.tp != null && <div className="flex justify-between"><span className="text-slate-500">Take profit</span><span className="font-number">{pos!.tp.toFixed(dg)}</span></div>}
                  {last != null && <div className="flex justify-between"><span className="text-slate-500">Last</span><span className="font-number">{last.toFixed(dg)}</span></div>}'''
b = '''                <div className="space-y-1 text-[11px] text-slate-300">
                  <div className="flex justify-between"><span className="text-slate-500">Entry</span><span className="font-number">{pos!.entry.toFixed(dg)}</span></div>
                  {last != null && <div className="flex justify-between"><span className="text-slate-500">Current</span><span className="font-number">{last.toFixed(dg)}</span></div>}
                  {panelPnl != null && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">Floating P/L</span>
                      <span className={cn("font-number font-bold", panelPnl >= 0 ? "text-emerald-400" : "text-red-400")}>
                        {panelPnl >= 0 ? "+" : "\\u2212"}${Math.abs(panelPnl).toFixed(2)}
                      </span>
                    </div>
                  )}
                  {/* PHASE 63 §3 — add / modify / clear SL & TP inline */}
                  <div className="grid grid-cols-2 gap-1 pt-1">
                    <label className="flex items-center gap-1 rounded border border-border/60 px-1 py-0.5">
                      <span className="text-[9px] font-bold uppercase text-red-400">SL</span>
                      <TradeNumberInput
                        value={pos!.sl ?? ""}
                        placeholder="—"
                        onCommit={(v) => { if (v !== (pos!.sl ?? null)) void withTradeLock(() => onModifyRef.current(pos!.id, { sl: v }).catch(() => setTradeLineError({ id: pos!.id, kind: "sl" }))); }}
                      />
                    </label>
                    <label className="flex items-center gap-1 rounded border border-border/60 px-1 py-0.5">
                      <span className="text-[9px] font-bold uppercase text-emerald-400">TP</span>
                      <TradeNumberInput
                        value={pos!.tp ?? ""}
                        placeholder="—"
                        onCommit={(v) => { if (v !== (pos!.tp ?? null)) void withTradeLock(() => onModifyRef.current(pos!.id, { tp: v }).catch(() => setTradeLineError({ id: pos!.id, kind: "tp" }))); }}
                      />
                    </label>
                  </div>'''
assert s.count(a) == 1, "position rows"
s = s.replace(a, b)

# order branch: SL/TP inputs too
a = '''                  {ord.sl != null && <div className="flex justify-between"><span className="text-slate-500">Stop loss</span><span className="font-number">{ord.sl.toFixed(dg)}</span></div>}
                  {ord.tp != null && <div className="flex justify-between"><span className="text-slate-500">Take profit</span><span className="font-number">{ord.tp.toFixed(dg)}</span></div>}'''
b = '''                  {/* PHASE 63 §5 — edit pending-order SL/TP from the chart */}
                  <div className="grid grid-cols-2 gap-1">
                    <label className="flex items-center gap-1 rounded border border-border/60 px-1 py-0.5">
                      <span className="text-[9px] font-bold uppercase text-red-400">SL</span>
                      <TradeNumberInput
                        value={ord.sl ?? ""}
                        placeholder="—"
                        onCommit={(v) => { if (v !== (ord.sl ?? null)) void withTradeLock(() => Promise.resolve(onModifyOrderRef.current?.(ord.id, { sl: v })).catch(() => setTradeLineError({ id: ord.id, kind: "order-sl" }))); }}
                      />
                    </label>
                    <label className="flex items-center gap-1 rounded border border-border/60 px-1 py-0.5">
                      <span className="text-[9px] font-bold uppercase text-emerald-400">TP</span>
                      <TradeNumberInput
                        value={ord.tp ?? ""}
                        placeholder="—"
                        onCommit={(v) => { if (v !== (ord.tp ?? null)) void withTradeLock(() => Promise.resolve(onModifyOrderRef.current?.(ord.id, { tp: v })).catch(() => setTradeLineError({ id: ord.id, kind: "order-tp" }))); }}
                      />
                    </label>
                  </div>'''
assert s.count(a) == 1, "order rows"
s = s.replace(a, b)

# panel close button clears the selection too
a = '''                <button onClick={() => setTradeDetails(null)} aria-label="Close details" className="rounded p-0.5 text-slate-500 hover:bg-slate-800 hover:text-slate-300"><X className="h-3 w-3" /></button>'''
b = '''                <button onClick={() => { setTradeDetails(null); setSelectedTradeId(null); }} aria-label="Close details" className="rounded p-0.5 text-slate-500 hover:bg-slate-800 hover:text-slate-300"><X className="h-3 w-3" /></button>'''
assert s.count(a) == 1, "panel close"
s = s.replace(a, b)

# ---- 4. TradeNumberInput component (module scope, before PriceChart) ----
a = '''export interface PriceMark {'''
b = '''/** PHASE 63 §3 — small numeric field for the position panel: follows the
 *  server value while unfocused, commits on blur/Enter (null clears). */
function TradeNumberInput({ value, placeholder, onCommit }: {
  value: number | string;
  placeholder?: string;
  onCommit: (v: number | null) => void;
}) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(String(value));
  useEffect(() => { if (!focused) setDraft(value === "" ? "" : String(value)); }, [value, focused]);
  return (
    <input
      type="number"
      step="any"
      inputMode="decimal"
      className="num-input w-full bg-transparent px-0.5 py-0 text-right text-[10px]"
      placeholder={placeholder}
      value={draft}
      onFocus={() => setFocused(true)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        setFocused(false);
        const v = draft.trim() === "" ? null : Number(draft);
        onCommit(v != null && Number.isFinite(v) ? v : null);
      }}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); e.stopPropagation(); }}
    />
  );
}

export interface PriceMark {'''
assert s.count(a) == 1, "TradeNumberInput"
s = s.replace(a, b)

open(p, "w").write(s)
print("PriceChart PHASE 63 part 2 done")
