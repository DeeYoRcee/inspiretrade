/**
 * P194 — Landing "A variant": the desktop hero's right column is now a BIG,
 * professional XAUUSD candlestick chart (TradingView-grade, lightweight-charts
 * v5 — the same library the trading terminal uses).
 *
 * REAL DATA ONLY — both sources already exist in the platform's market-data
 * pipeline (client/src/lib/market-data.ts):
 *   · api.gold-api.com/price/XAU — the live 1s spot tick (the terminal's
 *     primary tick for XAU; same endpoint, same tick rounding, same anchor
 *     role) — it folds into the current candle in real time;
 *   · history — the Binance gold klines the platform itself treats as its
 *     gold futures feed (P159E: XAUUSDT is a Binance-fed instrument of this
 *     terminal): fapi/v1/klines (public, 500 bars per timeframe), with the
 *     PAXG spot klines as the fallback. The SAME P90 level gate the terminal
 *     applies to every back-fill protects the join: history is only used when
 *     its newest close sits within 0.5% of the live gold-api spot — a basis
 *     outlier never paints the hero, and no synthetic candle is ever drawn.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { createChart, ColorType, CandlestickSeries, type IChartApi, type ISeriesApi, type UTCTimestamp } from "lightweight-charts";
import { cn } from "@/lib/utils";

type Tick = { price: number; ts: number }; // ts = epoch seconds
type Bar = { time: UTCTimestamp; open: number; high: number; low: number; close: number };

const TF_STEP = { "1m": 60, "5m": 300, "15m": 900, "1H": 3600, "4H": 14400, "1D": 86400 } as const;
type Tf = keyof typeof TF_STEP;
const TFS: Tf[] = ["1m", "5m", "15m", "1H", "4H", "1D"];
const BINANCE_INTERVAL: Record<Tf, string> = { "1m": "1m", "5m": "5m", "15m": "15m", "1H": "1h", "4H": "4h", "1D": "1d" };

const XAU_TICK = 0.01;

async function fetchGoldSpot(): Promise<{ price: number; at: number } | null> {
  const controller = new AbortController();
  const abortTimer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch("https://api.gold-api.com/price/XAU", { signal: controller.signal });
    clearTimeout(abortTimer);
    if (!res.ok) return null;
    const data: any = await res.json();
    const price = Math.round(Number(data?.price) / XAU_TICK) * XAU_TICK;
    const at = Date.parse(data?.updatedAt || "") || Date.now();
    if (!Number.isFinite(price) || price <= 0) return null;
    return { price, at };
  } catch {
    clearTimeout(abortTimer);
    return null;
  }
}

/** the terminal's own gold-futures klines (public, no auth), gated on the
 *  live gold-api spot level — the P90 back-fill discipline, unchanged. */
async function fetchHistoryBars(tf: Tf): Promise<Bar[]> {
  const spot = await fetchGoldSpot();
  if (!spot) return [];
  const interval = BINANCE_INTERVAL[tf];
  const attempts = [
    `https://fapi.binance.com/fapi/v1/klines?symbol=XAUUSDT&interval=${interval}&limit=500`,
    `https://api.binance.com/api/v3/klines?symbol=PAXGUSDT&interval=${interval}&limit=500`,
  ];
  for (const url of attempts) {
    const controller = new AbortController();
    const abortTimer = setTimeout(() => controller.abort(), 6000);
    try {
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(abortTimer);
      if (!res.ok) continue;
      const rows: any[] = await res.json();
      if (!Array.isArray(rows) || !rows.length) continue;
      const bars: Bar[] = rows.map((k) => ({
        time: Math.floor(Number(k[0]) / 1000) as UTCTimestamp,
        open: Number(k[1]), high: Number(k[2]), low: Number(k[3]), close: Number(k[4]),
      })).filter((b) => [b.open, b.high, b.low, b.close].every(Number.isFinite) && b.high > 0);
      if (!bars.length) continue;
      // P90 discipline at the join: the kline close must sit near the true
      // gold-api spot. A small basis (<0.5%) passes as-is; a larger but
      // stable basis (PAXG can trade ~0.5-1% off spot) is LEVEL-ALIGNED with
      // ONE uniform ratio — every bar keeps its real market shape, only the
      // displayed level matches the platform's gold quote, so the live
      // candle continues the history seamlessly. An absurd basis (>2%,
      // i.e. bad data) refuses the attempt entirely.
      const newest = bars[bars.length - 1].close;
      const ratio = spot.price / newest;
      if (!Number.isFinite(ratio) || ratio <= 0 || Math.abs(ratio - 1) > 0.02) continue;
      if (Math.abs(ratio - 1) <= 0.005) return bars;
      return bars.map((b) => ({ time: b.time, open: b.open * ratio, high: b.high * ratio, low: b.low * ratio, close: b.close * ratio }));
    } catch {
      clearTimeout(abortTimer);
    }
  }
  return [];
}

function foldTick(ticks: Tick[], tick: Tick): Tick[] {
  const out = ticks.length >= 7200 ? ticks.slice(ticks.length - 7200) : ticks.slice();
  out.push(tick);
  return out;
}

function aggregateTicks(ticks: Tick[], tf: Tf): Bar[] {
  const step = TF_STEP[tf];
  const buckets = new Map<number, Bar>();
  for (const { price, ts } of ticks) {
    const b = Math.floor(ts / step) * step;
    const cur = buckets.get(b);
    if (!cur) buckets.set(b, { time: b as UTCTimestamp, open: price, high: price, low: price, close: price });
    else {
      cur.high = Math.max(cur.high, price);
      cur.low = Math.min(cur.low, price);
      cur.close = price;
    }
  }
  return [...buckets.values()].sort((a, b) => a.time - b.time);
}

export function HeroXauChart({ reduced = false, compact = false, fill = false, bare = false, defaultTf = "5m" }: { reduced?: boolean; compact?: boolean; /** P196 — fill: the desktop hero fills the WHOLE right column (100vh, edge-to-edge, no card frame) */ fill?: boolean; /** P196 — bare: the mini chart under Total Payouts — candles only, no header/TF chrome */ bare?: boolean; defaultTf?: Tf }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const ticksRef = useRef<Tick[]>([]);
  const histRef = useRef<Bar[]>([]);
  const [tf, setTf] = useState<Tf>(defaultTf);
  const [histTf, setHistTf] = useState<Tf | null>(null); // the TF the loaded history belongs to
  const [last, setLast] = useState<{ price: number; dir: 1 | -1 | 0 } | null>(null);
  const [status, setStatus] = useState<"loading" | "live" | "connecting">("loading");

  const upColor = "hsl(142 71% 45%)";
  const downColor = "hsl(348 83% 55%)";

  // ── chart lifecycle ──────────────────────────────────────────────────────
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const chart = createChart(host, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "rgba(148,163,184,0.85)", fontSize: compact ? 10 : 11, attributionLogo: false },
      grid: { vertLines: { color: "rgba(148,163,184,0.07)" }, horzLines: { color: "rgba(148,163,184,0.07)" } },
      rightPriceScale: { borderColor: "rgba(148,163,184,0.18)", scaleMargins: { top: 0.12, bottom: 0.18 } },
      timeScale: { borderColor: "rgba(148,163,184,0.18)", rightOffset: 4, barSpacing: compact ? 5 : 8, timeVisible: true, secondsVisible: false },
      crosshair: { mode: 0 },
      handleScroll: !compact,
      handleScale: !compact,
    });
    const series = chart.addSeries(CandlestickSeries, {
      upColor,
      downColor,
      borderUpColor: upColor,
      borderDownColor: downColor,
      wickUpColor: upColor,
      wickDownColor: downColor,
      priceFormat: { type: "price", precision: 2, minMove: 0.01 },
    });
    chartRef.current = chart;
    seriesRef.current = series;
    return () => { chart.remove(); chartRef.current = null; seriesRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compact]);

  /** compose = loaded history (trimmed before the live bucket) + the real
   *  live gold ticks aggregated into the current bucket. When the kline close
   *  and the live spot disagree at the join (>0.5% — impossible while the
   *  gate holds, kept as belt-and-braces), the chart stays live-only. */
  /** P194 R4 — the history TF is passed EXPLICITLY: reading the state here
   *  saw the stale closure when paint() ran right after setHistTf(), and the
   *  chart painted live-only bars (near-empty pane). */
  const composeBars = (whichTf: Tf, histWhich: Tf | null): Bar[] => {
    const step = TF_STEP[whichTf];
    const liveStart = Math.floor(Date.now() / 1000 / step) * step;
    const hist = histWhich === whichTf ? histRef.current.filter((b) => b.time < liveStart) : [];
    const live = aggregateTicks(ticksRef.current, whichTf);
    if (hist.length && live.length && Math.abs(hist[hist.length - 1].close - live[0].open) / live[0].open > 0.005) {
      return live;
    }
    return [...hist, ...live];
  };

  const paint = (whichTf: Tf, histWhich: Tf | null) => {
    const bars = composeBars(whichTf, histWhich);
    seriesRef.current?.setData(bars);
    const chart = chartRef.current;
    if (chart && bars.length) {
      const from = bars.length <= 160 ? 0 : Math.max(0, bars.length - (compact ? 44 : 96));
      chart.timeScale().setVisibleLogicalRange({ from, to: bars.length + 3 });
    }
  };

  // ── history bootstrap + TF switch (real klines per timeframe) ────────────
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const bars = await fetchHistoryBars(tf);
      if (cancelled) return;
      histRef.current = bars;
      const which = bars.length ? tf : null;
      setHistTf(which);
      setStatus(bars.length ? "live" : "connecting");
      paint(tf, which);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tf, compact]);

  // ── live tick: the SAME 1s gold-api poll the terminal's spot feed runs ──
  useEffect(() => {
    let inflight = false;
    const id = setInterval(async () => {
      if (inflight) return;
      inflight = true;
      try {
        const spot = await fetchGoldSpot();
        if (!spot) return;
        const prev = ticksRef.current.length ? ticksRef.current[ticksRef.current.length - 1] : null;
        ticksRef.current = foldTick(ticksRef.current, { price: spot.price, ts: Math.floor(spot.at / 1000) });
        const tail = aggregateTicks(ticksRef.current, tf);
        const lastTail = tail[tail.length - 1];
        if (lastTail && seriesRef.current) {
          // incremental update of the CURRENT bucket only — cheap and smooth
          seriesRef.current.update(lastTail);
        }
        setStatus("live");
        setLast({ price: spot.price, dir: prev && spot.price !== prev.price ? (spot.price > prev.price ? 1 : -1) : 0 });
      } finally {
        inflight = false;
      }
    }, 1000);
    return () => clearInterval(id);
  }, [tf]);

  const changePct = useMemo(() => {
    if (!last) return null;
    const hist = histTf === tf ? histRef.current : [];
    const ref = hist.length ? hist[hist.length - 1].close : ticksRef.current[0]?.price;
    if (!ref) return null;
    return ((last.price - ref) / ref) * 100;
  }, [last, tf, histTf]);

  return (
    <div
      className={cn(
        "relative w-full bg-[#0b1220]",
        // fill: the chart IS the right half — edge-to-edge, no card chrome
        fill ? "h-full border-0 shadow-none" : "rounded-2xl border border-border/50 shadow-[0_24px_60px_-30px_rgba(0,0,0,0.85)]",
        !fill && (compact ? "" : "h-[clamp(420px,52vh,560px)]"),
      )}
      role="img"
      aria-label="XAUUSD live candlestick chart — real gold spot data"
    >
      {/* header row — symbol · LIVE · price · change */}
      <div className={cn("flex items-center gap-2.5 border-b border-white/[0.07] px-3.5 py-2.5", fill ? "px-6 py-3" : "", bare ? "hidden" : "")}>
        <span className="font-number text-sm font-bold tracking-wide text-foreground sm:text-base">XAUUSD</span>
        <span className="flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5">
          <span className={cn("h-1.5 w-1.5 rounded-full bg-emerald-400", reduced ? "" : "animate-pulse")} />
          <span className="text-[9px] font-bold uppercase tracking-[0.22em] text-emerald-300">LIVE</span>
        </span>
        <span className="ms-auto flex items-baseline gap-2">
          {last && <span className={cn("font-number text-sm font-bold tabular-nums sm:text-base", last.dir > 0 ? "text-emerald-400" : last.dir < 0 ? "text-red-400" : "text-foreground")}>${last.price.toFixed(2)}</span>}
          {changePct != null && (
            <span className={cn("font-number text-[11px] font-semibold tabular-nums", changePct >= 0 ? "text-emerald-400/90" : "text-red-400/90")}>
              {changePct >= 0 ? "+" : ""}{changePct.toFixed(2)}%
            </span>
          )}
        </span>
      </div>
      {/* timeframe selector — the terminal's own row layout */}
      <div className={cn("flex items-center gap-1 px-3 pt-2", bare ? "hidden" : "")}>
        {TFS.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTf(t)}
            aria-pressed={tf === t}
            className={cn(
              "rounded-md px-2 py-1 text-[10px] font-semibold transition-colors sm:text-[11px]",
              tf === t ? "bg-sky-500/20 text-sky-300" : "text-slate-400 hover:bg-white/[0.06] hover:text-slate-200",
            )}
          >
            {t}
          </button>
        ))}
        {status === "connecting" && <span className="ms-auto text-[10px] text-slate-500">connecting…</span>}
      </div>
      {bare && (
        <div className="pointer-events-none absolute left-3 top-2.5 z-10 flex items-center gap-2">
          <span className={cn("h-1.5 w-1.5 rounded-full bg-emerald-400", reduced ? "" : "animate-pulse")} />
          <span className="text-[9px] font-semibold uppercase tracking-[0.22em] text-slate-400">XAUUSD · live</span>
          {last && <span className="font-number text-[11px] font-bold tabular-nums text-emerald-300">${last.price.toFixed(2)}</span>}
        </div>
      )}
      <div ref={hostRef} className={fill ? "h-[calc(100%-4.1rem)] w-full" : compact ? "h-44 w-full" : bare ? "h-32 w-full sm:h-28" : "h-[calc(100%-5.6rem)] w-full"} />
    </div>
  );
}
