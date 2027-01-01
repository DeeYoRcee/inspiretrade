/**
 * TradingPanel — the order ticket (right side of the terminal).
 *
 * Market / limit / stop orders with SL/TP and risk-based sizing, executed
 * SERVER-side via /api/trading: fills happen at server-computed bid/ask,
 * balances live in Firestore and clients cannot write them. Positions,
 * pending orders, history and statistics live in the TradingBlotter below
 * the chart.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { chartOrderLines, ORDER_LINE_LABELS, type OrderLineField } from "@/lib/chart-order-lines";
import { marketHoursInfo } from "@/lib/market-status";
import { useLanguage } from "@/lib/language-context";
import { displaySymbol, getInstrument } from "@shared/terminal";
import { SPREAD_PIPS, MIN_LOTS, MAX_LOTS, type OrderKind } from "@shared/trading-engine";
import { Minus, Plus, TrendingUp, TrendingDown, ArrowRight } from "lucide-react";
import { useTrading } from "@/hooks/use-trading";
import { usePrice } from "@/lib/price-store";
import { useServerQuote } from "@/hooks/use-server-quote";
import { useTerminalSettings } from "@/lib/terminal-settings";
import { useInstrumentSettings } from "@/lib/instrument-settings";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { parsePriceDraft } from "@/lib/price-input";

export interface EventGuardInfo {
  eventName: string;
  currency: string;
  minutesUntil: number;
}

/** end of the current UTC day in ms — the "Day" expiry boundary */
function endOfUtcDay(): number {
  const d = new Date();
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - 1;
}

// P330 — KEYIN box system: every sizing/risk/SL-TP field is ONE boxed
// control — 1px #3b4252 border, 8px radius, #11141b fill, 40px tall, label
// above, two equal-width columns. Accent border on focus-within; red border
// + a server-worded error line when the field is invalid. Mobile keeps the
// panel's 44px touch-target discipline (h-11, 16px input text).
const KEYIN_BOX = "flex h-10 w-full items-stretch overflow-hidden rounded-lg border bg-[#11141b] transition-colors";
const KEYIN_STEP_BTN = "grid w-9 shrink-0 place-items-center text-slate-300 transition-colors hover:bg-white/[0.05] hover:text-foreground";
const KEYIN_INPUT = "h-full w-full min-w-0 flex-1 bg-transparent px-2.5 font-semibold text-foreground outline-none";

export function TradingPanel({
  symbol, className, eventGuard, mobile = false,
}: {
  symbol: string;
  /** legacy prop (unused — the panel subscribes to the price store itself) */
  price?: number | null;
  className?: string;
  /** OPT-IN warning: set only when the user enables "confirm trades near events" */
  eventGuard?: EventGuardInfo | null;
  /** PHASE 94 — mobile terminal shell: enlarges touch targets (44px+) and
   *  uses 16px input text (prevents iOS focus zoom). Desktop never sets this
   *  and keeps the exact desktop classes. */
  mobile?: boolean;
}) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const {
    account, metrics, busy,
    placeOrder, error, clearError,
  } = useTrading();
  const price = usePrice(symbol);
  const inst = getInstrument(symbol);
  // Phase 19 §1: the displayed bid/ask comes from the ENGINE's quote endpoint
  // (same price service that fills the order — genuine TrueFX spreads for
  // majors, SPREAD_PIPS around the gold-api spot mid for metals, × the
  // platform multiplier). The price-bus estimate below is only the offline
  // fallback; the fill itself was ALWAYS server-side.
  const serverQuote = useServerQuote(symbol);
  const spread = ((SPREAD_PIPS[symbol] ?? 2) * (inst?.pipSize ?? 0.01));
  const fbBid = price != null ? price - spread / 2 : null;
  const fbAsk = price != null ? price + spread / 2 : null;
  const bid = serverQuote?.bid ?? fbBid;
  const ask = serverQuote?.ask ?? fbAsk;

  const [side, setSide] = useState<"buy" | "sell">("buy");
  // Phase 21 — trading defaults come from Terminal Settings; the instrument's
  // own overrides (Terminal Settings → Instrument) win when present. Field
  // init + symbol switches both re-apply them.
  const ts = useTerminalSettings();
  const per = useInstrumentSettings(symbol);
  const confirmOrders = ts.trading.oneClick ? false : ts.trading.confirmOrders;
  const [orderKind, setOrderKind] = useState<"market" | "limit" | "stop">(
    ts.trading.defaultOrderType === "limit" ? "limit" : "market",
  );
  const [lots, setLots] = useState(() => per.defaultLot ?? ts.trading.defaultLot);
  const [limitPrice, setLimitPrice] = useState("");
  // P54 §2 — pending-order expiry: GTC (default) or end of the current UTC day
  const [expiry, setExpiry] = useState<"gtc" | "day">("gtc");
  const [slPrice, setSlPrice] = useState("");
  const [tpPrice, setTpPrice] = useState("");
  const [riskPct, setRiskPct] = useState(() => per.defaultRisk ?? ts.trading.defaultRisk);

  useEffect(() => {
    if (!error) return;
    toast({ title: "Order failed", description: error, variant: "destructive" });
    clearError();
  }, [error, clearError, toast]);

  const d = inst?.digits ?? 2;
  const contract = inst?.contractSize ?? 1;
  const balance = account?.balance ?? 0;
  const locked = !!account?.rules && account.status !== "active";

  // instrument switch → fresh ticket with that instrument's defaults
  useEffect(() => {
    setLots(per.defaultLot ?? ts.trading.defaultLot);
    setRiskPct(per.defaultRisk ?? ts.trading.defaultRisk);
    setSlPrice("");
    setTpPrice("");
    setLimitPrice("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol]);

  // display entry: buy fills at ask / sell fills at bid — same model as the engine
  const displayEntry = orderKind === "market"
    ? (side === "buy" ? ask : bid)
    : (limitPrice ? Number(limitPrice) : null);
  // P99.2 — comma decimals parse ("4180,5"); a malformed SL/TP never reaches
  // the server as NaN-in-JSON (which silently became null = no SL/TP)
  // P112 — MT5-style chart lines: the "SL line"/"TP line" buttons put a
  // draggable line on the chart; the dropped price mirrors into this ticket.
  const [lineState, setLineState] = useState(() => chartOrderLines.get());
  useEffect(() => chartOrderLines.subscribe(() => setLineState(chartOrderLines.get())), []);
  const lineActive = (f: OrderLineField) => lineState?.scope === "ticket" && lineState.symbol === symbol && lineState.lines.some((l) => l.field === f);
  useEffect(() => {
    if (lineState?.scope !== "ticket" || lineState.symbol !== symbol) return;
    for (const l of lineState.lines) {
      if (l.price == null) continue;
      if (l.field === "sl") setSlPrice(String(l.price));
      else if (l.field === "tp") setTpPrice(String(l.price));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lineState, symbol]);

  const slParsed = parsePriceDraft(slPrice);
  const slPx = slParsed.kind === "ok" ? slParsed.value : null;
  const tpParsed = parsePriceDraft(tpPrice);
  const tpPx = tpParsed.kind === "ok" ? tpParsed.value : null;
  const lotsNum = Math.max(0.01, Number(lots) || 0.01);

  // position size from risk %: lots = risk$ / (SL distance × contract size)
  const riskDerived = useMemo(() => {
    if (!displayEntry || !slPx || !balance) return null;
    const dist = Math.abs(displayEntry - slPx);
    if (!dist) return null;
    const riskUsd = (balance * Number(riskPct || 0)) / 100;
    return Math.max(0.01, Math.round((riskUsd / (dist * contract)) * 100) / 100);
  }, [displayEntry, slPx, balance, riskPct, contract]);

  const estRisk = displayEntry && slPx ? Math.abs(displayEntry - slPx) * lotsNum * contract : null;
  const estReward = displayEntry && tpPx != null ? Math.abs(tpPx - displayEntry) * lotsNum * contract : null;
  const rr = estRisk && estReward ? estReward / estRisk : null;

  // P330 — KEYIN validation mirrors the SERVER's validateNewOrder rules
  // exactly (shared/trading-engine.ts — the same functions the server runs
  // before any fill): lot bounds (MIN_LOTS/MAX_LOTS from the shared engine)
  // and the SL/TP side rules against the fill entry (market = bid/ask,
  // pending = the trigger price), with the SERVER'S exact rejection wording.
  // An invalid ticket disables BUY/SELL instead of round-tripping a
  // guaranteed 400. Server-side enforcement is unchanged and authoritative.
  const lotsRaw = Number(lots);
  const lotsInvalid: string | null =
    !Number.isFinite(lotsRaw) || lotsRaw < MIN_LOTS
      ? `Minimum size is ${MIN_LOTS} lots`
      : lotsRaw > MAX_LOTS
        ? `Maximum size is ${MAX_LOTS} lots`
        : null;
  const riskInvalid: string | null =
    Number.isFinite(Number(riskPct)) && Number(riskPct) >= 0 ? null : "Risk % must be 0 or more";
  const slInvalid: string | null = slPrice.trim() === ""
    ? null
    : slPx == null
      ? "Enter a valid price"
      : displayEntry != null && side === "buy" && slPx >= displayEntry
        ? "For a BUY, Stop Loss must be below the entry price"
        : displayEntry != null && side === "sell" && slPx <= displayEntry
          ? "For a SELL, Stop Loss must be above the entry price"
          : null;
  const tpInvalid: string | null = tpPrice.trim() === ""
    ? null
    : tpPx == null
      ? "Enter a valid price"
      : displayEntry != null && side === "buy" && tpPx <= displayEntry
        ? "For a BUY, Take Profit must be above the entry price"
        : displayEntry != null && side === "sell" && tpPx >= displayEntry
          ? "For a SELL, Take Profit must be below the entry price"
          : null;
  const ticketInvalid = !!(lotsInvalid || riskInvalid || slInvalid || tpInvalid);

  const [confirmOpen, setConfirmOpen] = useState(false);
  // the side chosen at submit time (a shortcut may override the UI side)
  const confirmSideRef = useRef<"buy" | "sell">("buy");

  // SL/TP prefill from the instrument's pip-based defaults — once per symbol,
  // the first time a live entry price exists (buy = SL below / TP above)
  const slTlPrefilledRef = useRef(false);
  useEffect(() => { slTlPrefilledRef.current = false; }, [symbol]);
  const pipSize = inst?.pipSize ?? 0.01;
  useEffect(() => {
    if (slTlPrefilledRef.current || displayEntry == null) return;
    slTlPrefilledRef.current = true;
    if (per.slPips != null) {
      setSlPrice((side === "buy" ? displayEntry - Number(per.slPips) * pipSize : displayEntry + Number(per.slPips) * pipSize).toFixed(d));
    }
    if (per.tpPips != null) {
      setTpPrice((side === "buy" ? displayEntry + Number(per.tpPips) * pipSize : displayEntry - Number(per.tpPips) * pipSize).toFixed(d));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayEntry, symbol]);

  // Phase 27 §3: market-session awareness — a 1s tick re-evaluates the
  // shared authoritative hours; when closed, BUY/SELL/pending creation is
  // disabled with a banner (reason + next opening in the user's local time
  // + countdown). Reopening re-enables automatically; the backend guard
  // stays the authoritative block regardless of what this UI shows.
  const [mhTick, setMhTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setMhTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);
  const mh = useMemo(() => marketHoursInfo(symbol), [symbol, mhTick]);
  const marketClosed = !mh.open;
  const countdown = mh.nextOpenMs != null
    ? (() => {
        const left = Math.max(0, mh.nextOpenMs! - Date.now());
        const hh = Math.floor(left / 3600000), mm = Math.floor((left % 3600000) / 60000), ss = Math.floor((left % 60000) / 1000);
        return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
      })()
    : null;

  // P55 §11 — keyboard shortcuts set the side explicitly; every submit path
  // flows through here with the effective side (confirm dialog included)
  const sideRef = useRef(side);
  sideRef.current = side;
  const doSubmit = async (sideOverride?: "buy" | "sell") => {
    const eff = sideOverride ?? sideRef.current;
    if (busy || locked || marketClosed) return;
    if (ticketInvalid) return; // P330 — an invalid ticket never reaches the server
    const kind: OrderKind = orderKind;
    // P204 — a rejected order toasts the server's real reason (NO_QUOTE,
    // margin, bad SL/TP side…) instead of silently doing nothing
    let res: Awaited<ReturnType<typeof placeOrder>>;
    try {
      res = await placeOrder({
        symbol, side: eff, lots: lotsNum, kind,
        price: orderKind !== "market" && limitPrice ? Number(limitPrice) : null,
        expiryAt: orderKind !== "market" && expiry === "day" ? endOfUtcDay() : null,
        sl: slPx, tp: tpPx,
      });
    } catch (err: any) {
      toast({ title: "Order rejected", description: String(err?.message || err), variant: "destructive" });
      return;
    }
    if (res) {
      // P99.3 — the server's own stage timing is surfaced (totalMs = checks +
      // quotes + transaction) so execution speed is observable, not guessed
      const t = (res as { timing?: { totalMs?: number } })?.timing?.totalMs;
      if (res.position) toast({ title: `${side === "buy" ? "BUY" : "SELL"} ${displaySymbol(symbol)} — filled`, description: `${lotsNum} lots @ ${res.position.entry.toFixed(d)} (server ${res.quote?.source ?? ""}${t != null ? ` · ${t}ms` : ""})` });
      else if (res.order) toast({ title: `${side === "buy" ? "Buy" : "Sell"} ${orderKind} placed`, description: `${displaySymbol(symbol)} trigger ${res.order.price}${t != null ? ` · server ${t}ms` : ""}` });
    }
  };

  // MARKET orders confirm explicitly unless one-click trading or a disabled
  // confirmation is set in Terminal Settings; pending orders fire directly;
  // the opt-in event guard ALWAYS confirms (safety beats speed near releases)
  const [confirmMode, setConfirmMode] = useState<"market" | "event">("market");
  const submit = async (sideOverride?: "buy" | "sell") => {
    if (sideOverride) confirmSideRef.current = sideOverride;
    if (sideOverride && sideOverride !== sideRef.current) setSide(sideOverride);
    if (eventGuard) {
      setConfirmMode("event");
      setConfirmOpen(true);
      return;
    }
    if (orderKind === "market" && confirmOrders) {
      setConfirmMode("market");
      setConfirmOpen(true);
      return;
    }
    await doSubmit(sideOverride);
  };

  // P55 §11 — global shortcut events (dispatched by the TerminalPage handler)
  // Phase 59 P1 SAFETY FIX: the []-deps listener captured the FIRST render's
  // `submit`, which closed over the first render's lots/kind/SL/TP —
  // Shift+B submitted a market order with the ORIGINAL field values, not what
  // the ticket showed. Route through a ref that always points at the latest
  // submit closure.
  const submitRef = useRef(submit);
  submitRef.current = submit;
  useEffect(() => {
    const h = (e: Event) => {
      const action = (e as CustomEvent<{ action: string }>).detail?.action;
      if (action === "buy") void submitRef.current("buy");
      else if (action === "sell") void submitRef.current("sell");
    };
    window.addEventListener("it-shortcut", h);
    return () => window.removeEventListener("it-shortcut", h);
  }, []);

  const marginRequired = displayEntry != null && inst
    ? (lotsNum * inst.contractSize * displayEntry) / (account?.leverage || 100)
    : null;

  return (
    <div data-tg="panel" className={cn("flex h-full min-h-0 flex-col", className)}>
      <div className="min-h-0 flex-1 overflow-y-auto p-2.5 text-xs">
        <div className="space-y-2.5">
          {locked ? (
            <div className={cn(
              "rounded-lg border px-2 py-1.5 text-[11px] font-semibold",
              account?.status === "failed"
                ? "border-red-500/40 bg-red-500/10 text-red-300"
                : "border-sky-500/40 bg-sky-500/10 text-sky-300",
            )}>
              {account?.status === "failed"
                ? `Challenge FAILED — trading disabled. ${account.failedReason ?? ""}`
                : "Challenge PASSED — target reached. Create a new challenge to keep trading."}
            </div>
          ) : null}
          {marketClosed && (
            <div className="rounded-lg border border-slate-500/40 bg-slate-800/60 px-2 py-1.5">
              <p className="text-[11px] font-bold tracking-wide text-slate-200">MARKET CLOSED</p>
              <p className="mt-0.5 text-[10px] leading-snug text-slate-400">
                {mh.reason === "weekend"
                  ? "The market is closed for the weekend."
                  : mh.reason === "daily-break"
                    ? "Daily maintenance break (17:00–18:00 New York)."
                    : mh.reason === "holiday"
                      ? "Market holiday — today differs from the regular schedule."
                      : "Trading is unavailable for this instrument at the moment."}
                {mh.nextOpenMs != null && (
                  <span className="block font-number text-slate-300">
                    Reopens {new Date(mh.nextOpenMs).toLocaleTimeString([], { weekday: "short", hour: "2-digit", minute: "2-digit" })} · in {countdown}
                  </span>
                )}
              </p>
            </div>
          )}
          {/* P323 (owner) — dual quote buttons: filled emerald/crimson when
              active with a soft glow, quiet tinted when idle, trend icons */}
          <div className="grid grid-cols-2 gap-1.5">
            <button onClick={() => setSide("buy")} disabled={locked || marketClosed} className={cn("rounded-xl border font-bold transition-colors disabled:opacity-40", mobile ? "py-3.5" : "py-2", side === "buy" ? "border-emerald-400/70 bg-emerald-500 text-black shadow-[0_0_22px_-4px_rgba(16,185,129,0.75)]" : "border-emerald-500/25 bg-emerald-500/[0.08] text-emerald-400 hover:bg-emerald-500/15")}>
              <span className="flex items-center justify-center gap-1.5 text-[11px] leading-tight tracking-wide"><TrendingUp className="h-3.5 w-3.5" />BUY</span>
              <span className="block font-number text-[13px] leading-tight opacity-90">{ask != null ? ask.toFixed(d) : "—"}</span>
            </button>
            <button onClick={() => setSide("sell")} disabled={locked || marketClosed} className={cn("rounded-xl border font-bold transition-colors disabled:opacity-40", mobile ? "py-3.5" : "py-2", side === "sell" ? "border-red-400/70 bg-red-500 text-black shadow-[0_0_22px_-4px_rgba(239,68,68,0.75)]" : "border-red-500/25 bg-red-500/[0.08] text-red-400 hover:bg-red-500/15")}>
              <span className="flex items-center justify-center gap-1.5 text-[11px] leading-tight tracking-wide"><TrendingDown className="h-3.5 w-3.5" />SELL</span>
              <span className="block font-number text-[13px] leading-tight opacity-90">{bid != null ? bid.toFixed(d) : "—"}</span>
            </button>
          </div>
          <p className="text-center font-number text-[10px] text-slate-500">
            spread {(serverQuote ? Math.abs(serverQuote.ask - serverQuote.bid) : spread).toFixed(d > 4 ? 5 : d)}
            {serverQuote ? ` · ${serverQuote.source}${serverQuote.live ? "" : " (delayed)"}` : " · estimating…"}
          </p>
          {/* P323 (owner) — segmented order-type control: one contained
              track, the active kind highlighted cleanly */}
          <div className="flex gap-1 rounded-xl border border-white/10 bg-black/30 p-1">
            {(["market", "limit", "stop"] as const).map((k) => (
              <button key={k} onClick={() => setOrderKind(k)} disabled={locked || marketClosed} className={cn("flex-1 rounded-lg px-2 font-semibold capitalize transition-colors disabled:opacity-40", mobile ? "py-2.5 text-xs" : "py-1.5 text-[11px]", orderKind === k ? "bg-emerald-500/15 text-emerald-300 shadow-[inset_0_0_0_1px_rgba(16,185,129,0.35)]" : "text-muted-foreground hover:text-foreground")}>{k}</button>
            ))}
          </div>
          {orderKind !== "market" && (<>
            <Field label={`${orderKind === "limit" ? "Limit" : "Stop"} trigger price`}>
              {/* inputMode="decimal" — IME hint only (decimal keypad on phones), zero visual change */}
              <input type="number" inputMode="decimal" step="any" value={limitPrice} onChange={(e) => setLimitPrice(e.target.value)} className={cn("num-input", mobile && "min-h-11 text-base")} placeholder={price?.toFixed(d)} />
            </Field>
            <Field label="Expiry">
              <select value={expiry} onChange={(e) => setExpiry(e.target.value as "gtc" | "day")} className={cn("num-input", mobile && "min-h-11 text-base")}>
                <option value="gtc">Good till cancelled</option>
                <option value="day">End of day</option>
              </select>
            </Field>
          </>)}
          <div className="grid grid-cols-2 gap-1.5">
            <Field label="Lots" error={lotsInvalid}>
              <div className={cn(KEYIN_BOX, mobile && "h-11", lotsInvalid ? "border-red-500/70" : "border-[#3b4252]", "focus-within:border-sky-400/80")}>
                <button type="button" onClick={() => setLots(String(Math.max(MIN_LOTS, Math.round((lotsNum - 0.01) * 100) / 100)))} className={KEYIN_STEP_BTN} title="− 0.01"><Minus className="h-3.5 w-3.5" /></button>
                <div className="flex min-w-0 flex-1 items-center border-x border-[#3b4252]">
                  <input type="number" inputMode="decimal" step="0.01" min={MIN_LOTS} max={MAX_LOTS} value={lots} onChange={(e) => setLots(e.target.value)} className={cn(KEYIN_INPUT, "text-center", mobile && "text-base")} />
                </div>
                <button type="button" onClick={() => setLots(String(Math.round((lotsNum + 0.01) * 100) / 100))} className={KEYIN_STEP_BTN} title="+ 0.01"><Plus className="h-3.5 w-3.5" /></button>
              </div>
            </Field>
            <Field label="Risk %" error={riskInvalid}>
              <div className={cn(KEYIN_BOX, mobile && "h-11", riskInvalid ? "border-red-500/70" : "border-[#3b4252]", "focus-within:border-sky-400/80")}>
                <input type="number" inputMode="decimal" step="0.1" min="0" value={riskPct} onChange={(e) => setRiskPct(e.target.value)} className={cn(KEYIN_INPUT, mobile && "text-base")} />
                <span className="grid shrink-0 place-items-center border-l border-[#3b4252] px-2 text-[11px] font-semibold text-slate-400">%</span>
              </div>
            </Field>
            <Field label="Stop Loss" error={slInvalid}>
              <div className={cn(KEYIN_BOX, mobile && "h-11", slInvalid ? "border-red-500/70" : "border-[#3b4252]", "focus-within:border-sky-400/80")}>
                <input type="text" inputMode="decimal" autoComplete="off" value={slPrice} onChange={(e) => setSlPrice(e.target.value)} placeholder="—" className={cn(KEYIN_INPUT, mobile && "text-base")} />
                <button
                  type="button"
                  onClick={() => chartOrderLines.setTicketLine(symbol, "sl", !lineActive("sl"), slPx, sideRef.current)}
                  className={cn("grid w-9 shrink-0 place-items-center border-l border-[#3b4252] font-bold uppercase transition-colors", lineActive("sl") ? "bg-red-500/25 text-red-300" : "text-red-400/90 hover:bg-red-500/10", mobile && "text-[11px]")}
                  title="SL line on the chart — drag it to set the level (MT5-style)"
                >{ORDER_LINE_LABELS.sl}</button>
              </div>
            </Field>
            <Field label="Take Profit" error={tpInvalid}>
              <div className={cn(KEYIN_BOX, mobile && "h-11", tpInvalid ? "border-red-500/70" : "border-[#3b4252]", "focus-within:border-sky-400/80")}>
                <input type="text" inputMode="decimal" autoComplete="off" value={tpPrice} onChange={(e) => setTpPrice(e.target.value)} placeholder="—" className={cn(KEYIN_INPUT, mobile && "text-base")} />
                <button
                  type="button"
                  onClick={() => chartOrderLines.setTicketLine(symbol, "tp", !lineActive("tp"), tpPx, sideRef.current)}
                  className={cn("grid w-9 shrink-0 place-items-center border-l border-[#3b4252] font-bold uppercase transition-colors", lineActive("tp") ? "bg-emerald-500/25 text-emerald-300" : "text-emerald-400/90 hover:bg-emerald-500/10", mobile && "text-[11px]")}
                  title="TP line on the chart — drag it to set the level (MT5-style)"
                >{ORDER_LINE_LABELS.tp}</button>
              </div>
            </Field>
          </div>
          {riskDerived && !locked && (
            <button onClick={() => setLots(String(riskDerived))} className={cn("w-full rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2 text-[11px] font-semibold text-emerald-400 transition-colors hover:bg-emerald-500/20", mobile ? "py-3" : "py-1.5")}>
              {t("sizeByRisk")}: {riskDerived} lots
            </button>
          )}
          {/* P323 (owner) — glass summary card: hairline border + soft blur,
              tabular values */}
          <div className="space-y-1 rounded-xl border border-white/[0.07] bg-white/[0.03] p-2.5 text-[11px] text-muted-foreground backdrop-blur-sm">
            <div className="flex justify-between"><span>Entry ({side})</span><b className="font-number text-foreground">{displayEntry != null ? displayEntry.toFixed(d) : "—"}</b></div>
            <div className="flex justify-between"><span>Est. risk</span><b className="font-number text-red-400">{estRisk != null ? `$${estRisk.toFixed(2)}` : "—"}</b></div>
            <div className="flex justify-between"><span>Est. profit</span><b className="font-number text-emerald-400">{estReward != null ? `$${estReward.toFixed(2)}` : "—"}</b></div>
            <div className="flex justify-between"><span>R:R</span><b className="font-number text-foreground">{rr ? `1 : ${rr.toFixed(2)}` : "—"}</b></div>
            <div className="flex justify-between"><span>Margin required (1:{account?.leverage ?? 100})</span><b className="font-number text-foreground">{marginRequired != null ? `$${marginRequired.toFixed(2)}` : "—"}</b></div>
            {metrics && <div className="flex justify-between"><span>Free margin</span><b className="font-number text-foreground">${metrics.freeMargin.toFixed(2)}</b></div>}
          </div>
          {/* P323 (owner) — full-width primary CTA with a soft glow and a
              right arrow; side keeps its own color (emerald buy / red sell) */}
          <button
            onClick={() => void submit()}
            disabled={busy || price == null || locked || (mobile && marketClosed) || ticketInvalid}
            className={cn("group flex w-full items-center justify-center gap-2 rounded-xl font-bold transition-all disabled:opacity-40", mobile ? "min-h-[52px] py-3 text-sm" : "py-3 text-[13px]", side === "buy" ? "bg-emerald-500 text-black shadow-[0_0_26px_-6px_rgba(16,185,129,0.85)] hover:bg-emerald-400" : "bg-red-500 text-black shadow-[0_0_26px_-6px_rgba(239,68,68,0.85)] hover:bg-red-400")}
          >
            {busy ? "Sending…" : marketClosed && mobile ? "MARKET CLOSED" : `${side === "buy" ? "BUY" : "SELL"} ${lotsNum} ${displaySymbol(symbol)}`}
            {!busy && !(marketClosed && mobile) && <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />}
          </button>
        </div>
      </div>
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent className="border-slate-700 bg-slate-900 text-slate-100">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmMode === "event"
                ? "Major event imminent — place this order?"
                : `Confirm ${side.toUpperCase()} ${displaySymbol(symbol)} — ${orderKind} order`}
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-left">
                {confirmMode === "event" && (
                  <p>
                    {eventGuard?.currency} "{eventGuard?.eventName}" starts in about {eventGuard?.minutesUntil} min.
                    Spreads can widen and prices can gap around the release. Confirm to send the order anyway.
                  </p>
                )}
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-lg border border-slate-700/70 p-2 text-[11px] text-slate-300">
                  <dt className="text-slate-500">Side</dt><dd className={side === "buy" ? "font-bold text-emerald-400" : "font-bold text-red-400"}>{side.toUpperCase()} {lotsNum} lots</dd>
                  <dt className="text-slate-500">Est. entry</dt><dd className="font-number">{displayEntry != null ? displayEntry.toFixed(d) : "—"}</dd>
                  {slPx != null && (<><dt className="text-slate-500">Stop loss</dt><dd className="font-number">{slPx.toFixed(d)}</dd></>)}
                  {tpPx != null && (<><dt className="text-slate-500">Take profit</dt><dd className="font-number">{tpPx.toFixed(d)}</dd></>)}
                  <dt className="text-slate-500">Est. risk</dt><dd className="font-number text-red-400">{estRisk != null ? `$${estRisk.toFixed(2)}` : "—"}</dd>
                  <dt className="text-slate-500">Margin required</dt><dd className="font-number">{marginRequired != null ? `$${marginRequired.toFixed(2)}` : "—"}</dd>
                  <dt className="text-slate-500">Free margin after</dt><dd className="font-number">{metrics && marginRequired != null ? `$${(metrics.freeMargin - marginRequired).toFixed(2)}` : "—"}</dd>
                </dl>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => { setConfirmOpen(false); void doSubmit(confirmSideRef.current); }}>Place order</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Field({ label, error, children }: { label: string; error?: string | null; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-0.5 block text-[10px] font-medium text-muted-foreground">{label}</span>
      {children}
      {/* P330 — the invalid state's message lives UNDER the field in the
          server's exact rejection wording */}
      {error ? <span className="mt-1 block text-[10px] font-medium leading-snug text-red-400">{error}</span> : null}
    </label>
  );
}
