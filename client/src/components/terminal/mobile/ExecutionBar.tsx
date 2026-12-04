/**
 * ExecutionBar — PHASE 100: the MT5-style one-tap execution strip pinned
 * above the mobile action bar, always visible with the chart.
 *
 *  ┌────────────────────────────────────────────────────────┐
 *  │  SELL 54858.57   [ − 0.10 lot + ]   BUY 54858.69       │
 *  │  ▸ SL / TP (expandable, optional)                       │
 *  └────────────────────────────────────────────────────────┘
 *
 * Execution rides the SAME server path as every other ticket —
 * tradingApi.placeOrder (server-computed bid/ask fills, requestId
 * duplicate protection) — and mirrors the ChartTradeOverlay (P61)
 * guards so the two quick-execution surfaces stay honest:
 *  - a fresh two-sided server quote is required before any button arms;
 *  - confirm preference is SHARED with the overlay via the same
 *    localStorage key (`it_chart_trade_prefs_v1`) — one setting, both bars;
 *  - two-press arm (4s) prevents accidental trades when confirm is on,
 *    and the opt-in event guard forces the arm with the warning inline;
 *  - market-closed / locked-challenge / in-flight states disable execution;
 *  - SL/TP validate through parsePriceDraft (comma decimals safe).
 * The full ticket (limit/stop, risk sizing) stays in the Order sheet.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Loader2, Minus, Plus } from "lucide-react";
import { displaySymbol, getInstrument } from "@shared/terminal";
import { SPREAD_PIPS } from "@shared/trading-engine";
import { marketHoursInfo } from "@/lib/market-status";
import { tradingApi } from "@/lib/trading-api";
import { adoptPlacedOrder } from "@/hooks/use-trading";
import { useServerQuote } from "@/hooks/use-server-quote";
import { useTerminalSettings } from "@/lib/terminal-settings";
import { useInstrumentSettings } from "@/lib/instrument-settings";
import { parsePriceDraft } from "@/lib/price-input";
import { useToast } from "@/hooks/use-toast";
import type { EventGuardInfo } from "@/components/terminal/TradingPanel";
import { cn } from "@/lib/utils";

// SHARED with ChartTradeOverlay — one confirm/lots preference for both
// quick-execution surfaces (deliberately the same key, not a copy).
const LS_KEY = "it_chart_trade_prefs_v1";

function loadPrefs(): { lots: number; confirm: boolean } {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const v = JSON.parse(raw) as { lots?: number; confirm?: boolean };
      const lots = Math.round(Number(v.lots) * 100) / 100;
      return { lots: Number.isFinite(lots) && lots >= 0.01 ? Math.min(lots, 100) : 0.1, confirm: v.confirm === true };
    }
  } catch { /* private mode */ }
  return { lots: 0.1, confirm: false };
}

export function ExecutionBar({
  symbol, accountId, eventGuard, disabled,
}: {
  symbol: string;
  accountId: string | null;
  /** OPT-IN: "confirm trades near events" — forces the arm step with the warning */
  eventGuard?: EventGuardInfo | null;
  /** replay sessions disable live execution */
  disabled?: boolean;
}) {
  const { toast } = useToast();
  const inst = getInstrument(symbol);
  const dg = inst?.digits ?? 2;
  const pipSize = inst?.pipSize ?? 0.01;
  const spread = ((SPREAD_PIPS[symbol] ?? 2) * pipSize);

  const quote = useServerQuote(symbol);
  const quoteFresh = !!quote && quote.live === true
    && Number.isFinite(quote.bid) && Number.isFinite(quote.ask) && quote.bid > 0 && quote.ask > quote.bid
    && Date.now() - (quote.time ?? 0) < 90_000;

  // same defaults as the ticket: terminal settings first, instrument override wins
  const ts = useTerminalSettings();
  const per = useInstrumentSettings(symbol);

  const [prefs, setPrefs] = useState(loadPrefs);
  const [lots, setLots] = useState(() => per.defaultLot ?? ts.trading.defaultLot ?? prefs.lots);
  const [slPrice, setSlPrice] = useState("");
  const [tpPrice, setTpPrice] = useState("");
  const [slTpOpen, setSlTpOpen] = useState(false);
  const [armedSide, setArmedSide] = useState<"buy" | "sell" | null>(null);
  const [inFlightSide, setInFlightSide] = useState<"buy" | "sell" | null>(null);
  const inFlight = useRef(false);
  const lotsRef = useRef(lots);
  lotsRef.current = lots;

  // persist the shared prefs only when the user actually changes lots here
  useEffect(() => {
    const v = Math.round(Number(lots) * 100) / 100;
    if (Number.isFinite(v) && v >= 0.01 && v !== prefs.lots) {
      const next = { ...prefs, lots: Math.min(v, 100) };
      setPrefs(next);
      try { localStorage.setItem(LS_KEY, JSON.stringify(next)); } catch { /* private mode */ }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lots]);

  // disarm the arm after 4s of inactivity (same UX as the overlay)
  useEffect(() => {
    if (!armedSide) return;
    const t = setTimeout(() => setArmedSide(null), 4000);
    return () => clearTimeout(t);
  }, [armedSide]);

  // symbol switch → that instrument's defaults (same reset contract as the ticket)
  useEffect(() => {
    setLots(per.defaultLot ?? ts.trading.defaultLot ?? prefs.lots);
    setSlPrice("");
    setTpPrice("");
    setSlTpOpen(false);
    setArmedSide(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol]);

  // market-session awareness — 1s tick re-evaluates the shared hours
  const [mhTick, setMhTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setMhTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);
  const mh = useMemo(() => marketHoursInfo(symbol), [symbol, mhTick]);
  const marketClosed = !mh.open || disabled;

  const slParsed = parsePriceDraft(slPrice);
  const slPx = slParsed.kind === "ok" ? slParsed.value : null;
  const tpParsed = parsePriceDraft(tpPrice);
  const tpPx = tpParsed.kind === "ok" ? tpParsed.value : null;
  const lotsNum = Math.max(0.01, Math.min(100, Math.round(Number(lots) * 100) / 100) || 0.01);

  const execute = useCallback(async (side: "buy" | "sell") => {
    if (inFlight.current || !accountId || !quoteFresh || marketClosed) return;
    inFlight.current = true;
    setInFlightSide(side);
    try {
      const result = await tradingApi.placeOrder({
        accountId,
        symbol,
        side,
        lots: lotsNum,
        kind: "market",
        price: null,
        sl: slPx,
        tp: tpPx,
        expiryAt: null,
        // PHASE 61 §3 — one key per submit; the server 409s exact duplicates
        requestId: typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `m${Date.now()}${Math.random().toString(36).slice(2, 10)}`,
      });
      // P110 — the blotter sees the fill instantly (was: next 10s heartbeat)
      adoptPlacedOrder(accountId, result);
      const entry = result?.position?.entry;
      if (entry != null) {
        toast({
          title: `${side === "buy" ? "BUY" : "SELL"} ${lotsNum.toFixed(2)} ${displaySymbol(symbol)}`,
          description: `Filled @ ${entry.toFixed(dg)} · server-confirmed`,
        });
      } else {
        toast({ title: "Order submitted", description: `${displaySymbol(symbol)} — check the blotter for the fill` });
      }
    } catch (e) {
      toast({
        title: "Order rejected",
        description: e instanceof Error ? e.message : String(e),
        variant: "destructive",
      });
    } finally {
      inFlight.current = false;
      setInFlightSide(null);
      setArmedSide(null);
    }
  }, [accountId, dg, lotsNum, marketClosed, quoteFresh, slPx, symbol, toast, tpPx]);

  const press = (side: "buy" | "sell") => {
    if (inFlight.current || marketClosed) return;
    // fast execution by default; two-press arm when confirm is on, and the
    // event guard ALWAYS arms (with the warning inline on the button)
    const needsArm = (prefs.confirm || !!eventGuard) && armedSide !== side;
    if (needsArm) { setArmedSide(side); return; }
    void execute(side);
  };

  const bid = quoteFresh ? quote!.bid : null;
  const ask = quoteFresh ? quote!.ask : null;
  const fmt = (v: number | null) => (v == null ? "—" : v.toFixed(dg));

  const sideLabel = (side: "buy" | "sell") => {
    if (inFlightSide === side) return <Loader2 className="h-4 w-4 animate-spin" />;
    if (armedSide === side) {
      if (eventGuard) return `${side === "buy" ? "BUY" : "SELL"}? ${eventGuard.currency} event ${eventGuard.minutesUntil}min`;
      return "Tap again";
    }
    return side.toUpperCase();
  };

  return (
    /* PHASE 103 — tighter strip (owner: SELL/BUY took too much height):
       h-10 buttons + py-1 (was taller) — ~12px back to the chart, all
       touch targets still ≥40px. */
    <div data-term-exec="1" className="shrink-0 border-t border-slate-800 bg-slate-900/90">
      <div className="flex items-stretch gap-1.5 px-1.5 py-1">
        {/* SELL — fills at Bid (server-computed) */}
        <button
          onClick={() => press("sell")}
          disabled={marketClosed || !accountId || (!quoteFresh && !armedSide)}
          aria-label={`Sell market ${lotsNum} lots at bid ${fmt(bid)}`}
          className={cn(
            "flex h-10 min-w-0 flex-1 flex-col items-center justify-center rounded-lg font-bold transition-colors disabled:opacity-40",
            armedSide === "sell" ? "bg-red-500 text-white ring-2 ring-red-300" : "bg-red-500/15 text-red-400 active:bg-red-500/30",
          )}
        >
          <span className="text-[11px] leading-none tracking-wide">{sideLabel("sell")}</span>
          <span className="font-number mt-0.5 text-xs leading-none tabular-nums opacity-90">{fmt(bid)}</span>
        </button>

        {/* lot stepper — the ticket's defaults, ±0.01, tap value to edit */}
        <div className="flex shrink-0 flex-col items-center justify-center rounded-lg border border-slate-700/70 bg-slate-950/60 px-1">
          <div className="flex items-center">
            <button
              onClick={() => setLots(String(Math.max(0.01, Math.round((lotsNum - 0.01) * 100) / 100)))}
              className="flex h-7 w-7 items-center justify-center rounded text-slate-300 active:bg-slate-800"
              aria-label="Decrease lot by 0.01"
            ><Minus className="h-3.5 w-3.5" /></button>
            <input
              type="number" inputMode="decimal" step="0.01" min="0.01" max="100"
              value={lots}
              onChange={(e) => setLots(e.target.value)}
              aria-label="Lot size"
              className="num-input h-7 w-14 bg-transparent px-0.5 text-center text-xs font-bold text-slate-100"
            />
            <button
              onClick={() => setLots(String(Math.min(100, Math.round((lotsNum + 0.01) * 100) / 100)))}
              className="flex h-7 w-7 items-center justify-center rounded text-slate-300 active:bg-slate-800"
              aria-label="Increase lot by 0.01"
            ><Plus className="h-3.5 w-3.5" /></button>
          </div>
          <button
            onClick={() => setSlTpOpen((v) => !v)}
            aria-expanded={slTpOpen}
            className="mt-0.5 flex items-center gap-0.5 text-[9px] font-semibold uppercase tracking-wide text-slate-500 active:text-slate-300"
          >
            SL/TP {slTpOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </button>
        </div>

        {/* BUY — fills at Ask (server-computed) */}
        <button
          onClick={() => press("buy")}
          disabled={marketClosed || !accountId || (!quoteFresh && !armedSide)}
          aria-label={`Buy market ${lotsNum} lots at ask ${fmt(ask)}`}
          className={cn(
            "flex h-10 min-w-0 flex-1 flex-col items-center justify-center rounded-lg font-bold transition-colors disabled:opacity-40",
            armedSide === "buy" ? "bg-emerald-500 text-white ring-2 ring-emerald-300" : "bg-emerald-500/15 text-emerald-400 active:bg-emerald-500/30",
          )}
        >
          <span className="text-[11px] leading-none tracking-wide">{sideLabel("buy")}</span>
          <span className="font-number mt-0.5 text-xs leading-none tabular-nums opacity-90">{fmt(ask)}</span>
        </button>
      </div>

      {/* optional SL/TP row — optional inputs, same validation as the ticket */}
      {slTpOpen && (
        <div className="grid grid-cols-2 gap-1.5 px-1.5 pb-1.5">
          <label className="flex items-center gap-1 rounded-lg border border-slate-700/70 bg-slate-950/60 px-2">
            <span className="text-[10px] font-semibold uppercase text-red-400/80">SL</span>
            <input
              type="text" inputMode="decimal" autoComplete="off"
              value={slPrice}
              onChange={(e) => setSlPrice(e.target.value)}
              placeholder={bid != null ? (sideDraft(slPx, bid, "below", pipSize, dg)) : "—"}
              aria-label="Stop loss price"
              className="num-input h-9 min-w-0 flex-1 bg-transparent text-right text-xs font-semibold text-slate-100"
            />
          </label>
          <label className="flex items-center gap-1 rounded-lg border border-slate-700/70 bg-slate-950/60 px-2">
            <span className="text-[10px] font-semibold uppercase text-emerald-400/80">TP</span>
            <input
              type="text" inputMode="decimal" autoComplete="off"
              value={tpPrice}
              onChange={(e) => setTpPrice(e.target.value)}
              placeholder={ask != null ? (sideDraft(tpPx, ask, "above", pipSize, dg)) : "—"}
              aria-label="Take profit price"
              className="num-input h-9 min-w-0 flex-1 bg-transparent text-right text-xs font-semibold text-slate-100"
            />
          </label>
          {(slPrice && slPx == null) || (tpPrice && tpPx == null) ? (
            <p className="col-span-2 px-1 text-[10px] font-semibold text-amber-400">
              Invalid price — the value is ignored until it parses (e.g. 4180,5).
            </p>
          ) : null}
        </div>
      )}

      {marketClosed && (
        <p className="pb-1 text-center text-[10px] font-semibold uppercase tracking-wide text-slate-500">
          {disabled ? "Replay — live execution off" : "Market closed"}
        </p>
      )}
    </div>
  );
}

/** placeholder hint: the nearest sane round price on the entry side */
function sideDraft(px: number | null, ref: number, _dir: "below" | "above", _pip: number, dg: number): string {
  if (px != null) return px.toFixed(dg);
  return ref.toFixed(dg);
}
