/**
 * Dev-only chart harness (never shipped): mounts the REAL PriceChart on a
 * URL-chosen symbol/timeframe so the full market-data pipeline (feed load,
 * live spot ticker, recorded-spot assembly, tail painting) can be measured
 * in a real browser without the auth gate. /chart-harness.html?symbol=XAUUSD&tf=5m
 * P74: &mock=1 renders a synthetic random-walk series through the REAL
 * replayBars pipeline so candle/volume/axis rendering can be visually
 * verified on weekends — live markets are closed then and the honest
 * weekend-guard paints no candles at all.
 */
import { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PriceChart } from "@/components/terminal/PriceChart";
import type { Bar, Timeframe } from "@shared/terminal";
import "../index.css";

const qs = new URLSearchParams(location.search);
const sym0 = (qs.get("symbol") || "XAUUSD").toUpperCase();
const tf0 = (qs.get("tf") || "5m") as Timeframe;
const mock0 = qs.get("mock") === "1";

function makeMockBars(n: number, tfSec: number): Bar[] {
  // deterministic pseudo-random walk (seeded) — realistic OHLC around 4100
  let seed = 42;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const now = Math.floor(Date.now() / 1000 / tfSec) * tfSec;
  const bars: Bar[] = [];
  let price = 4100;
  for (let i = 0; i < n; i++) {
    const open = price;
    const drift = (rnd() - 0.5) * 6;
    const close = open + drift;
    const high = Math.max(open, close) + rnd() * 2;
    const low = Math.min(open, close) - rnd() * 2;
    bars.push({ time: (now - (n - i) * tfSec) as Bar["time"], open, high, low, close, volume: 100 + Math.floor(rnd() * 900) });
    price = close;
  }
  return bars;
}

function ChartHarness() {
  const [symbol, setSymbol] = useState(sym0);
  const [tf, setTf] = useState<Timeframe>(tf0);
  const [log, setLog] = useState<string[]>(["boot"]);
  const push = (m: string) => setLog((p) => [...p.slice(-6), m]);
  // P220 — mock bars follow the ACTIVE timeframe's grid (like real per-TF
  // feeds): switching tf re-spaces the candles 15m→1h→… so drawing-anchor
  // invariance can be verified in a real browser (dev-only file).
  const mockTfSec = ({ "1m": 60, "5m": 300, "15m": 900, "1h": 3600, "4h": 14400, "1d": 86400 } as Record<string, number>)[tf] ?? 60;
  const mockBars = useMemo(() => (mock0 ? makeMockBars(320, mockTfSec) : null), [mock0, mockTfSec]);
  const mockCursor = mockBars ? mockBars.length - 1 : null;

  return (
    <div className="flex h-[100dvh] w-full flex-col gap-1 p-1">
      <div className="flex items-center gap-2 text-xs">
        <button onClick={() => { setSymbol(symbol === "XAUUSD" ? "EURUSD" : "XAUUSD"); push("symbol swap"); }} className="rounded bg-sky-600 px-2 py-1 text-white">sym</button>
        <button onClick={() => { setTf(tf === "5m" ? "1m" : tf === "1m" ? "15m" : "5m"); push(`tf → ${tf}`); }} className="rounded bg-sky-600 px-2 py-1 text-white">tf</button>
        <span data-testid="sym">{symbol}@{tf}{mock0 ? " MOCK" : ""}</span>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden rounded border border-slate-800 bg-[#0b1220]">
        <PriceChart
          symbol={symbol}
          timeframe={tf}
          marks={[]}
          accountId={null}
          positions={[]}
          onModifyPosition={async () => undefined}
          onSymbolChange={(s) => { setSymbol(s); }}
          onTimeframeChange={(t) => { setTf(t); }}
          replayBars={mockBars}
          replayCursor={mockCursor}
        />
      </div>
      <div id="log" className="text-[10px] text-slate-500">{log.join(" | ")}</div>
    </div>
  );
}

// P78 — react-query provider required by PriceChart's VIP-gated toolbar
const harnessQc = new QueryClient();
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={harnessQc}>
    <ChartHarness />
  </QueryClientProvider>,
);
