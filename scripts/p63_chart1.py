#!/usr/bin/env python3
"""PHASE 63 — PriceChart: live P/L chips, error UX, live markers, MT5 panel."""
p = "client/src/components/terminal/PriceChart.tsx"
s = open(p).read()

# ---- 1. imports ----
a = 'import { priceBusUpdate } from "@/lib/price-store";'
b = '''import { priceBusUpdate, usePriceMap } from "@/lib/price-store";
import { useTrading } from "@/hooks/use-trading";
import { useToast } from "@/hooks/use-toast";
import { quoteFromMid, exitPriceFor, positionPnlUsd } from "@shared/trading-engine";'''
assert s.count(a) == 1, "imports"
s = s.replace(a, b)

# ---- 2. component-level: P/L plumbing state ----
a = '''  const onModifyOrderRef = useRef(onModifyOrder);
  onModifyOrderRef.current = onModifyOrder;'''
b = '''  const onModifyOrderRef = useRef(onModifyOrder);
  onModifyOrderRef.current = onModifyOrder;

  // ---- PHASE 63 — live position chips -----------------------------------------
  const { account: tradingAccount } = useTrading();
  const priceMap = usePriceMap();
  const { toast } = useToast();
  // conversion prices (quote-currency → USD), the same merge the blotter uses
  const convPrices = useMemo(() => {
    const out: Record<string, number> = {};
    for (const [sym, q] of Object.entries(tradingAccount?.quotes ?? {})) out[sym] = q.mid;
    for (const [sym, v] of Object.entries(priceMap)) if (v != null) out[sym] = v;
    return out;
  }, [tradingAccount?.quotes, priceMap]);
  // floating P/L recomputed once per second from the chart's own last price
  const [plTick, setPlTick] = useState(0);
  useEffect(() => {
    if (!safePositions.length) return;
    const t = setInterval(() => setPlTick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [safePositions.length]);
  const livePnlOf = useCallback((pos: ServerPosition): number | null => {
    const inst = getInstrument(pos.symbol);
    const mid = barsRef.current?.at(-1)?.close ?? convPrices[pos.symbol] ?? null;
    if (!inst || mid == null || mid <= 0) return null;
    const q = quoteFromMid(mid, inst, "live", true);
    try {
      return positionPnlUsd(inst, pos.side, pos.lots, pos.entry, exitPriceFor(pos.side, q), convPrices);
    } catch {
      return null;
    }
  }, [convPrices]);'''
assert s.count(a) == 1, "pl state"
s = s.replace(a, b)

# ---- 3. tradeLines rebuild: MT5 chip data + colors + selection + error ----
a = '''  const safeOrders = Array.isArray(orders) ? orders : [];
  const tradeLines = useMemo<TradeLine[]>(() => {
    const out: TradeLine[] = [];
    for (const p of safePositions) {
      const color = p.side === "buy" ? "#3b82f6" : "#f97316";
      out.push({ positionId: p.id, kind: "entry", price: p.entry, color, label: `${p.side === "buy" ? "BUY" : "SELL"} ${p.lots}`, digits });
      if (p.sl) out.push({ positionId: p.id, kind: "sl", price: p.sl, color: "#ef4444", label: "SL", digits });
      if (p.tp) out.push({ positionId: p.id, kind: "tp", price: p.tp, color: "#22c55e", label: "TP", digits });
    }
    // P54 §3 — pending orders: draggable entry (→ modify-order price), SL/TP
    for (const o of safeOrders) {
      const color = "#f59e0b";
      out.push({ positionId: o.id, kind: "order-entry", price: o.price, color, label: `${o.kind === "limit" ? "LIMIT" : "STOP"} ${o.side.toUpperCase()} ${o.lots}`, digits });
      if (o.sl) out.push({ positionId: o.id, kind: "order-sl", price: o.sl, color: "#ef4444", label: "SL", digits });
      if (o.tp) out.push({ positionId: o.id, kind: "order-tp", price: o.tp, color: "#22c55e", label: "TP", digits });
    }
    return out;
  }, [safePositions, safeOrders, digits]);'''
b = '''  const safeOrders = Array.isArray(orders) ? orders : [];
  // PHASE 63 §6 — selected position/pending-order (click on a line or chip)
  const [selectedTradeId, setSelectedTradeId] = useState<string | null>(null);
  // PHASE 63 §4/§7 — a rejected modification flashes its line red until the
  // next authoritative sync restores the real levels.
  const [tradeLineError, setTradeLineError] = useState<{ id: string; kind: string } | null>(null);
  useEffect(() => {
    if (!tradeLineError) return;
    const t = setTimeout(() => setTradeLineError(null), 3000);
    return () => clearTimeout(t);
  }, [tradeLineError]);
  const tradeLines = useMemo<TradeLine[]>(() => {
    const out: TradeLine[] = [];
    // PHASE 63 §2 — MT5-style entry chips: BUY/SELL badge, symbol, lots,
    // entry price and LIVE floating P/L from the chart's own last price.
    void plTick; // recompute every second so P/L stays live
    for (const p of safePositions) {
      const err = tradeLineError?.id === p.id;
      const sel = selectedTradeId === p.id;
      // PHASE 63 §6 — entry LINE stays neutral sky; the side badge is colored
      out.push({
        positionId: p.id, kind: "entry", price: p.entry, color: "#38bdf8",
        label: `${p.side === "buy" ? "BUY" : "SELL"} ${p.lots.toFixed(2)}`, digits,
        symbol: p.symbol, side: p.side, lots: p.lots, pnl: livePnlOf(p),
        selected: sel, error: err,
      });
      if (p.sl != null) out.push({ positionId: p.id, kind: "sl", price: p.sl, color: "#ef4444", label: "SL", digits, selected: sel, error: err && tradeLineError?.kind === "sl" });
      if (p.tp != null) out.push({ positionId: p.id, kind: "tp", price: p.tp, color: "#22c55e", label: "TP", digits, selected: sel, error: err && tradeLineError?.kind === "tp" });
    }
    // P54 §3 — pending orders: draggable entry (→ modify-order price), SL/TP
    for (const o of safeOrders) {
      const err = tradeLineError?.id === o.id;
      const sel = selectedTradeId === o.id;
      out.push({
        positionId: o.id, kind: "order-entry", price: o.price, color: "#f59e0b",
        label: `${o.kind === "limit" ? "LIMIT" : "STOP"} ${o.side.toUpperCase()} ${o.lots}`, digits,
        symbol: o.symbol, side: o.side, lots: o.lots, selected: sel, error: err,
      });
      if (o.sl != null) out.push({ positionId: o.id, kind: "order-sl", price: o.sl, color: "#ef4444", label: "SL", digits, selected: sel, error: err && tradeLineError?.kind === "order-sl" });
      if (o.tp != null) out.push({ positionId: o.id, kind: "order-tp", price: o.tp, color: "#22c55e", label: "TP", digits, selected: sel, error: err && tradeLineError?.kind === "order-tp" });
    }
    return out;
  }, [safePositions, safeOrders, digits, plTick, livePnlOf, selectedTradeId, tradeLineError]);'''
assert s.count(a) == 1, "tradeLines"
s = s.replace(a, b)

# ---- 4. handleTradeLineMove: promise-based error UX ----
a = '''  const handleTradeLineMove = useCallback((positionId: string, kind: TradeLine["kind"], price: number) => {
    // pending-order lines route to the modify-order endpoint; a rejected
    // modification simply never confirms — the order refetch restores the
    // real levels (the parent keeps the authoritative state)
    if (kind === "order-entry") { void withTradeLock(() => Promise.resolve(onModifyOrderRef.current?.(positionId, { price }))); return; }
    if (kind === "order-sl") { void withTradeLock(() => Promise.resolve(onModifyOrderRef.current?.(positionId, { sl: price }))); return; }
    if (kind === "order-tp") { void withTradeLock(() => Promise.resolve(onModifyOrderRef.current?.(positionId, { tp: price }))); return; }
    if (kind === "entry") return;
    const patch = kind === "sl" ? { sl: price } : { tp: price };
    void withTradeLock(() => onModifyRef.current(positionId, patch));
  }, []);'''
b = '''  const handleTradeLineMove = useCallback((positionId: string, kind: TradeLine["kind"], price: number) => {
    // PHASE 63 §4/§7 — the drag preview IS the proposed price; the release is
    // the confirmation. Rejections now surface: red flash on the line + a
    // toast, and the next authoritative sync restores the real levels.
    const fail = () => {
      setTradeLineError({ id: positionId, kind });
      toast({ title: "Modification rejected", description: "The level was not applied — server validation failed. The line restores its real value.", variant: "destructive" });
    };
    const run = (): Promise<unknown> => {
      if (kind === "order-entry") return Promise.resolve(onModifyOrderRef.current?.(positionId, { price }));
      if (kind === "order-sl") return Promise.resolve(onModifyOrderRef.current?.(positionId, { sl: price }));
      if (kind === "order-tp") return Promise.resolve(onModifyOrderRef.current?.(positionId, { tp: price }));
      if (kind === "entry") return Promise.resolve();
      return onModifyRef.current(positionId, kind === "sl" ? { sl: price } : { tp: price });
    };
    void withTradeLock(() => run().catch(fail));
  }, [toast]);'''
assert s.count(a) == 1, "move handler"
s = s.replace(a, b)

# ---- 5. click → selection + panel ----
a = '''  const handleTradeLineClick = useCallback((t: TradeLine) => {
    setTradeDetails({ kind: t.kind.startsWith("order") ? "order" : "position", id: t.positionId });
    const pos = safePositions.find((p) => p.id === t.positionId);
    setPartialLots(pos ? String(Math.max(0.01, Math.round((pos.lots / 2) * 100) / 100)) : "");
  }, [safePositions]);'''
b = '''  const handleTradeLineClick = useCallback((t: TradeLine) => {
    setSelectedTradeId(t.positionId);
    setTradeDetails({ kind: t.kind.startsWith("order") ? "order" : "position", id: t.positionId });
    const pos = safePositions.find((p) => p.id === t.positionId);
    setPartialLots(pos ? String(Math.max(0.01, Math.round((pos.lots / 2) * 100) / 100)) : "");
  }, [safePositions]);'''
assert s.count(a) == 1, "click handler"
s = s.replace(a, b)

open(p, "w").write(s)
print("PriceChart PHASE 63 part 1 done")
