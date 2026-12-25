/**
 * Dev-only multi-chart harness (never shipped): mounts the REAL
 * MultiChartWorkspace with two panels of REAL market data — verifies
 * layouts, resizable dividers, sync toggles and per-panel independence in a
 * headless browser.
 */
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { MultiChartWorkspace } from "@/components/terminal/MultiChartWorkspace";
import { queryClient } from "@/lib/queryClient";
import { LayoutPicker } from "@/components/terminal/MultiChartWorkspace";
import { layoutAllowedForTier, type LayoutId, type LayoutTier } from "@/lib/chart-layouts";
import type { Timeframe } from "@shared/terminal";
import "./index.css";

// P186 R2 — ?tier=free|pro|pro_plus|premium drives the VIP gate so a
// headless browser can verify LOCKED and UNLOCKED picker states. Default
// "free" (no param) = what a fresh signed-out harness always saw before.
const TIER_PARAM = (new URLSearchParams(window.location.search).get("tier") || "free") as "free" | "pro" | "pro_plus" | "premium";
const HARNESS_TIER: LayoutTier = TIER_PARAM === "free" ? null : TIER_PARAM;

function Harness() {
  const [symbol, setSymbol] = useState("BTCUSD");
  const [tf, setTf] = useState<Timeframe>("1h");
  // P77 — replicate the REAL TerminalPage wiring: the page owns the layout
  // state and passes it down controlled (layout + onLayoutChange), the same
  // props the toolbar picker drives.
  const [mcLayout, setMcLayout] = useState<LayoutId>("1");
  const [log, setLog] = useState<string[]>(["boot"]);
  const push = (m: string) => setLog((p) => [...p.slice(-6), m]);

  return (
    <div className="flex h-[100dvh] w-full flex-col gap-1 p-1">
      <div className="flex items-center gap-2 text-xs">
        <button id="h-2h" onClick={() => { document.querySelector<HTMLButtonElement>('[title="Two horizontal"]')?.click(); push("layout 2h"); }} className="rounded bg-sky-600 px-2 py-1 text-white">2H</button>
        <button id="h-4" onClick={() => { if (layoutAllowedForTier(HARNESS_TIER, "4")) { document.querySelector<HTMLButtonElement>('[title="Four (2×2)"]')?.click(); push("layout 4"); } }} className="rounded bg-sky-600 px-2 py-1 text-white">4</button>
        <button id="h-6" onClick={() => { if (layoutAllowedForTier(HARNESS_TIER, "6")) { document.querySelector<HTMLButtonElement>('[title="Six (2×3)"]')?.click(); push("layout 6"); } }} className="rounded bg-sky-600 px-2 py-1 text-white">6</button>
        <button id="h-1" onClick={() => { document.querySelector<HTMLButtonElement>('[title="Single"]')?.click(); push("layout 1"); }} className="rounded bg-slate-700 px-2 py-1 text-white">1</button>
        <button id="h-xcross" onClick={() => { document.querySelector<HTMLButtonElement>('[title="Synchronize crosshair across panels"]')?.click(); push("sync crosshair"); }} className="rounded bg-slate-700 px-2 py-1 text-white">XSync</button>
        <button id="h-tsync" onClick={() => { document.querySelector<HTMLButtonElement>('[title="Synchronize time axis / visible range across panels"]')?.click(); push("sync time"); }} className="rounded bg-slate-700 px-2 py-1 text-white">TSync</button>
        <span data-testid="sym">{symbol}@{tf}</span>
        <span data-testid="tier">{TIER_PARAM}</span>
        <LayoutPicker layout={mcLayout} onChange={(id) => { setMcLayout(id); push(`layout → ${id}`); }} tier={HARNESS_TIER} />
      </div>
      <div className="min-h-0 flex-1 overflow-hidden rounded border border-slate-800 bg-[#0b1220]">
        <MultiChartWorkspace
          layout={mcLayout}
          mcTier={HARNESS_TIER}
          onLayoutChange={(id) => { setMcLayout(id); push(`layout → ${id}`); }}
          symbol={symbol}
          timeframe={tf}
          onSymbolChange={(s) => { setSymbol(s); push(`primary symbol → ${s}`); }}
          onTimeframeChange={(t) => { setTf(t); push(`primary tf → ${t}`); }}
          orders={[]}
          positions={[]}
          accountId={null}
          onModifyPosition={async () => undefined}
          accountBalance={100000}
          onOpenAlerts={() => push("alerts")}
          onOpenReplay={() => push("replay")}
        />
      </div>
      <div id="log" className="text-[10px] text-slate-500">{log.join(" | ")}</div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={queryClient}>
    <Harness />
  </QueryClientProvider>,
);
