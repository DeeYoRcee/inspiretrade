/**
 * P194 — Landing "A variant": the desktop hero's right column is now a BIG,
 * professional XAUUSD candlestick chart (TradingView-grade, lightweight-charts
 * v5 — the same library the trading terminal uses).
 *
 * REAL DATA ONLY — the exact sources the terminal's spot pipeline uses
 * (client/src/lib/market-data.ts):
 *   · api.gold-api.com/price/XAU   — the primary 1s spot tick (same endpoint,
 *     same tick rounding, same anchor role);
 *   · biquote.io/api/XAUUSD/history?count=1000 — real observed ticks for the
 *     tail back-fill, WITH the same P90 level gate: the back-fill folds only
 *     when biquote's newest tick sits within 0.5% of the gold-api anchor
 *     (an off-level biquote episode poisoned chart segments once before).
 * Candles are aggregated client-side from those ticks (1m buckets → 1m/5m/
 * 15m/1H/4H/1D resample). No fake candles, no new backend, no auth needed —
 * both endpoints are the public feeds the terminal already relies on.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { createChart, ColorType, CandlestickSeries, type IChartApi, type ISeriesApi, type CandlestickData, type UTCTimestamp } from "lightweight-charts";
import { cn } from "@/lib/utils";

type Tick = { price: number; ts: number }; // ts = epoch seconds
type Bar = { time: UTCTimestamp; open: number; high: number; low: number; close: number };

const TF_MINUTES = { "1m": 1, "5m": 5, "15m": 15, "1H": 60, "4H": 240, "1D": 1440 } as const;
type Tf = keyof typeof TF_MINUTES;
const TFS: Tf[] = ["1m", "5m", "15m", "1H", "4H", "1D"];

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

/** the terminal's exact back-fill semantics: real biquote ticks, gated on the
 *  gold-api level (±0.5%) so an off-level episode never paints the hero. */
async function fetchBiquoteTicks(): Promise<Tick[]> {
  const controller = new AbortController();
  const abortTimer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch("https://biquote.io/api/XAUUSD/history?count=1000", { signal: controller.signal });
    clearTimeout(abortTimer);
    if (!res.ok) return [];
    const rows: any[] = await res.json();
    if (!Array.isArray(rows) || !rows.length) return [];
    const anchor = await fetchGoldSpot();
    const newest = Number(rows[0]?.mid ?? rows[0]?.last);
    if (anchor && Number.isFinite(newest) && Math.abs(newest - anchor.price) / anchor.price > 0.005) return [];
    const out: Tick[] = [];
    for (const r of [...rows].reverse()) {
      const price = Math.round(Number(r?.mid ?? r?.last) / XAU_TICK) * XAU_TICK;
      const ts = Math.floor(Date.parse(r?.timestamp || "") / 1000);
      if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(ts)) continue;
      out.push({ price, ts });
    }
    return out;
  } catch {
    clearTimeout(abortTimer);
    return [];
  }
}

function aggregate(ticks: Tick[], tfMinutes: number): Bar[] {
  const step = tfMinutes * 60;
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

function foldTick(ticks: Tick[], tick: Tick): Tick[] {
  const out = ticks.length >= 3600 ? ticks.slice(ticks.length - 3600) : ticks.slice();
  out.push(tick);
  return out;
}

export function HeroXauChart({ reduced = false, compact = false, defaultTf = "1m" }: { reduced?: boolean; compact?: boolean; defaultTf?: Tf }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const ticksRef = useRef<Tick[]>([]);
  const [tf, setTf] = useState<Tf>(defaultTf);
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

  // ── history bootstrap (REAL ticks only) ─────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ticks = await fetchBiquoteTicks();
      if (cancelled) return;
      ticksRef.current = ticks;
      const anchor = ticks.length ? ticks[ticks.length - 1].price : (await fetchGoldSpot())?.price ?? null;
      if (anchor != null) {
        setStatus("live");
        setLast((p) => ({ price: anchor, dir: p && anchor !== p.price ? (anchor > p.price ? 1 : -1) : 0 }));
      }
      applyTf(tf);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyTf = (next: Tf) => {
    const bars = aggregate(ticksRef.current, TF_MINUTES[next]);
    seriesRef.current?.setData(bars);
    const chart = chartRef.current;
    if (chart && bars.length) {
      // P194 — with a short real history (quiet hours / weekend: biquote only
      // holds the last session's ticks) show the WHOLE set — a tail-only
      // window would paint one lone live candle after the market-closed gap.
      const from = bars.length <= 160 ? 0 : Math.max(0, bars.length - (compact ? 44 : 96));
      chart.timeScale().setVisibleLogicalRange({ from, to: bars.length + 3 });
    }
  };

  // TF switch re-aggregates the SAME real tick set — nothing refetched, nothing faked
  useEffect(() => { applyTf(tf); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [tf]);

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
        if (prev && spot.price === prev.price) return;
        ticksRef.current = foldTick(ticksRef.current, { price: spot.price, ts: Math.floor(spot.at / 1000) });
        const bars = aggregate(ticksRef.current, TF_MINUTES[tf]);
        const tail = bars[bars.length - 1];
        if (tail && seriesRef.current) seriesRef.current.update(tail);
        setStatus("live");
        setLast({ price: spot.price, dir: prev && spot.price !== prev.price ? (spot.price > prev.price ? 1 : -1) : 0 });
      } finally {
        inflight = false;
      }
    }, 1000);
    return () => clearInterval(id);
  }, [tf]);

  const changePct = useMemo(() => {
    const ticks = ticksRef.current;
    if (!last || ticks.length < 2) return null;
    const first = ticks[Math.max(0, ticks.length - 240)].price;
    return ((last.price - first) / first) * 100;
  }, [last, tf]); // re-derived per tick / per TF

  return (
    <div
      className={cn(
        "relative w-full overflow-hidden rounded-2xl border border-border/50 bg-[#0b1220] shadow-[0_24px_60px_-30px_rgba(0,0,0,0.85)]",
        compact ? "" : "h-[clamp(420px,52vh,560px)]",
      )}
      role="img"
      aria-label="XAUUSD live candlestick chart — real gold spot data"
    >
      {/* header row — symbol · LIVE · price · change */}
      <div className="flex items-center gap-2.5 border-b border-white/[0.07] px-3.5 py-2.5">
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
      <div className="flex items-center gap-1 px-3 pt-2">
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
      <div ref={hostRef} className={compact ? "h-44 w-full" : "h-[calc(100%-5.6rem)] w-full"} />
    </div>
  );
}
