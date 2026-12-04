/**
 * MobileTerminalShell — Phase 94: the chart-first PHONE layout for the live
 * terminal. Rendered ONLY when `useIsMobile()` is true (TerminalPage gates
 * it); the desktop TerminalShell layout is never touched, so the desktop
 * stays pixel-identical.
 *
 *  ┌──────────────────────────────────────────┐
 *  │ top strip: [SYMBOL ⌄] [bid mid ask] [ACCT]│  ← symbol → explorer sheet,
 *  │ [1m 5m 15m … TF chips]                     │    acct chip → account sheet
 *  ├──────────────────────────────────────────┤
 *  │                                          │
 *  │ chart — fills ALL remaining height       │  ← the existing chart node
 *  │ (dvh-based, safe-area aware via the bar) │    (MultiChartWorkspace), passed
 *  │                                          │    through untouched
 *  ├──────────────────────────────────────────┤
 *  │ [ Order ] [ Positions ] [ Tools ] [ Settings ] │ ← h-14 (56px) targets,
 *  └──────────────────────────────────────────┘    env(safe-area-inset-bottom)
 *
 * Every panel opens as a mobile/BottomSheet and hosts the EXISTING desktop
 * components (order ticket, TradingBlotter, MarketInfoPanel, AlertsPanel,
 * TerminalSettingsDialog, InstrumentSettingsPanel) — no trading logic is
 * duplicated; all mutations stay on the same useTrading()/server APIs.
 *
 * z-index contract: sheets sit at z-45 — above page content, BELOW the site's
 * Radix dialogs (z-50: order confirm, explorer, account dialogs) so a
 * confirmation can never be covered. The site's bottom tab bar (z-60) is
 * hidden on the /terminal route (MobileTabBar edit) so it cannot overlap the
 * shell's own action bar.
 */
import { useMemo, useState } from "react";
import {
  ArrowLeftRight, CalendarDays, Check, ChevronDown, ChevronUp, ListOrdered, Newspaper,
  Plus, RefreshCw, RotateCcw, Settings, SlidersHorizontal, Wrench,
} from "lucide-react";
import { availableTimeframes, getInstrument, type Timeframe } from "@shared/terminal";
import { usePrice } from "@/lib/price-store";
import { useServerQuote } from "@/hooks/use-server-quote";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
// PHASE 94 — the sheets host the EXISTING desktop components (no rewrites,
// same server mutations): ticket/blotter come in as `orderPanel`/`bookPanel`
// props; info/alerts/settings panels are wired here directly.
import { MarketInfoPanel } from "@/components/terminal/MarketInfoPanel";
// PHASE 100 — MT5-style one-tap execution (SELL/BUY + lot stepper + SL/TP)
// pinned above the action bar; same server path + confirm preference as the
// chart's quick-execution overlay, no duplicated trading logic.
import { ExecutionBar } from "./ExecutionBar";
import { useTrading } from "@/hooks/use-trading";
import type { EventGuardInfo } from "@/components/terminal/TradingPanel";
import AlertsPanel from "@/components/terminal/AlertsPanel";
import { TerminalSettingsDialog } from "@/components/terminal/TerminalSettingsDialog";
import { InstrumentSettingsPanel } from "@/components/terminal/InstrumentSettingsPanel";
import { cn } from "@/lib/utils";
// P99.4 — custom account names
import { AccountRenameDialog } from "@/components/accounts/AccountRenameDialog";
import { accountDisplayName } from "@shared/account-name";
import { Pencil } from "lucide-react";
import { BottomSheet } from "./BottomSheet";

type ShellSheet = "order" | "book" | "tools" | "account" | null;

export interface MobileTerminalShellProps {
  symbol: string;
  timeframe: Timeframe;
  onTimeframeChange: (tf: Timeframe) => void;
  /** terminal mode chips (live workspace vs calendar/news workspaces) */
  mode: "live" | "calendar" | "news";
  onModeChange: (m: "live" | "calendar" | "news") => void;
  accounts: { id: string; label: string; type: string }[];
  activeId: string | null;
  onAccountChange: (id: string) => void;
  account: { id: string; label: string; status?: string } | null;
  metrics: {
    balance: number; equity: number; floatingPnl: number;
    usedMargin: number; freeMargin: number; marginLevel: number | null;
  } | null;
  busy: boolean;
  onRefresh: () => void;
  onReset: () => void;
  onNewAccount: () => void;
  /** chart node — the EXISTING chart wrapper from TerminalPage, passed through untouched */
  chart: React.ReactNode;
  replayActive: boolean;
  /** P76 replay playback bar (null when no session runs) */
  replayControls?: React.ReactNode;
  /** existing order ticket node — TradingPanel, or the replay ticket during a session */
  orderPanel: React.ReactNode;
  /** PHASE 100 — "confirm trades near events" guard, wired from TerminalPage */
  eventGuard?: EventGuardInfo | null;
  /** existing positions/orders node — TradingBlotter, or the replay book during a session */
  bookPanel: React.ReactNode;
  /** opens the existing InstrumentExplorer (owned + rendered by TerminalPage) */
  onOpenExplorer: () => void;
}

const MODE_LABELS: { id: "live" | "calendar" | "news"; label: string; icon: typeof Newspaper }[] = [
  { id: "live", label: "Live", icon: ArrowLeftRight },
  { id: "calendar", label: "Calendar", icon: CalendarDays },
  { id: "news", label: "News", icon: Newspaper },
];

export function MobileTerminalShell({
  symbol, timeframe, onTimeframeChange,
  mode, onModeChange,
  accounts, activeId, onAccountChange,
  account, metrics, busy,
  onRefresh, onReset, onNewAccount,
  chart, replayActive, replayControls,
  orderPanel, bookPanel,
  onOpenExplorer, eventGuard = null,
}: MobileTerminalShellProps) {
  const [sheet, setSheet] = useState<ShellSheet>(null);
  // PHASE 102 — the timeframe row is ON-DEMAND (chart-first): the strip shows
  // the active TF chip only; tapping it slides the TF selector open. All
  // supported timeframes stay available (common ones inline, the rest in the
  // same row's scrollable tail).
  const [tfOpen, setTfOpen] = useState(false);
  const [toolsTab, setToolsTab] = useState<"info" | "alerts">("info");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [instSettingsOpen, setInstSettingsOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  // P99.4 — rename dialog target (the shell's accounts carry the reduced shape)
  const [renameTarget, setRenameTarget] = useState<{ id: string; label: string; customName?: string | null } | null>(null);

  const inst = getInstrument(symbol);
  const digits = inst?.digits ?? 2;
  const quote = useServerQuote(symbol);
  const mid = usePrice(symbol);
  // the strip's price — server quote (same source that fills orders) with the
  // shared price-bus mid as fallback; both are ref-counted singletons, so the
  // strip + open sheet share ONE poll per symbol (no duplicate subscriptions)
  const bid = quote?.bid ?? (mid != null ? mid - ((inst?.pipSize ?? 0.01) * 1) : null);
  const ask = quote?.ask ?? (mid != null ? mid + ((inst?.pipSize ?? 0.01) * 1) : null);
  const fmt = (v: number | null | undefined) => (v == null ? "—" : v.toFixed(digits));

  const closeSheet = () => setSheet(null);

  // PHASE 94 PERF — sheet CONTENTS are memoized so toggling a sheet (shell
  // state) never re-creates the ticket/blotter/tool elements: the chart node
  // (a prop) and these nodes keep stable identity and React bails out of the
  // subtrees; only the shell chrome re-renders on open/close.
  const infoContent = useMemo(() => <MarketInfoPanel symbol={symbol} timeframe={timeframe} />, [symbol, timeframe]);
  const alertsContent = useMemo(() => <AlertsPanel symbol={symbol} timeframe={timeframe} />, [symbol, timeframe]);

  const money = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pnl = metrics?.floatingPnl ?? 0;
  // PHASE 100 — collapsed book strip data (singleton store read)
  const { positions: livePositions, orders: liveOrders } = useTrading();
  const nPos = replayActive ? 0 : livePositions.length;
  const nOrd = replayActive ? 0 : liveOrders.length;

  return (
    <div data-term="1" className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[#0b1220]">
      {/* ---- top strip — PHASE 102: ONE compact row (was two) --------------
          [SYMBOL ⌄] [ask/bid] [TF ⌄] [ACCT ⌄] — the TF row only exists while
          tfOpen, so the chart reclaims ~40px of permanent height. Values
          compress progressively on narrow phones (320px keeps everything). */}
      <div className="shrink-0 border-b border-slate-800 bg-slate-900/70 pb-1 pt-[max(env(safe-area-inset-top),0.25rem)]">
        <div className="flex items-center gap-1.5 px-1.5">
          {/* symbol → existing InstrumentExplorer */}
          <button
            onClick={onOpenExplorer}
            disabled={replayActive}
            aria-label={`Change instrument — current ${symbol}`}
            className={cn(
              "flex h-11 min-w-0 max-w-[34%] shrink items-center gap-1 rounded-lg border border-slate-700/70 bg-slate-900/60 px-2.5 text-left transition-colors hover:border-slate-500",
              replayActive && "pointer-events-none opacity-60",
            )}
          >
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold leading-tight text-slate-100">{symbol}</span>
              <span className="hidden truncate text-[10px] leading-tight text-slate-500 min-[360px]:block">{inst?.name}</span>
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
          </button>

          {/* P101.4 — stacked ask/bid (server quote = the fill source) */}
          <div className="flex min-w-0 flex-1 flex-col items-center justify-center gap-0" aria-live="off">
            <span className="font-number flex w-full items-center justify-center gap-1 text-[10px] font-bold tabular-nums leading-tight text-emerald-400 min-[360px]:text-[11px]">
              <span className="hidden text-[8px] font-semibold uppercase tracking-wider text-emerald-500/70 min-[360px]:inline">ask</span>
              {fmt(ask)}
            </span>
            <span className="font-number flex w-full items-center justify-center gap-1 text-[10px] font-bold tabular-nums leading-tight text-red-400 min-[360px]:text-[11px]">
              <span className="hidden text-[8px] font-semibold uppercase tracking-wider text-red-500/70 min-[360px]:inline">bid</span>
              {fmt(bid)}
            </span>
          </div>

          {/* PHASE 102 — active-timeframe chip: opens the on-demand TF row */}
          <button
            onClick={() => setTfOpen((v) => !v)}
            disabled={replayActive}
            aria-expanded={tfOpen}
            aria-label={`Timeframe ${timeframe.toUpperCase()} — change`}
            className={cn(
              "flex h-11 shrink-0 items-center gap-1 rounded-lg border px-2 text-xs font-bold transition-colors",
              tfOpen || replayActive
                ? "border-sky-600/70 bg-sky-600/15 text-sky-200"
                : "border-slate-700/70 bg-slate-900/60 text-slate-200 hover:border-slate-500",
            )}
          >
            {timeframe.toUpperCase()}
            <ChevronDown className={cn("h-3.5 w-3.5 text-slate-500 transition-transform", tfOpen && "rotate-180")} />
          </button>

          {/* account chip → account sheet (Prop/Demo selector + metrics) */}
          <button
            onClick={() => setSheet("account")}
            aria-label="Account — balance, equity, margin"
            className="flex h-11 max-w-[26%] shrink-0 items-center gap-1 rounded-lg border border-sky-700/60 bg-sky-950/40 px-2 text-left min-[360px]:max-w-[30%] min-[360px]:px-2.5"
          >
            <span className="min-w-0">
              <span className="hidden truncate text-[10px] font-semibold uppercase leading-tight tracking-wide text-sky-300 min-[360px]:block">{account ? accountDisplayName(account) : "Account"}</span>
              <span className="font-number block truncate text-xs font-bold leading-tight tabular-nums text-slate-100">
                {metrics ? `$${money(metrics.equity)}` : "—"}
              </span>
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 text-sky-500/70" />
          </button>
        </div>

        {/* PHASE 102 — on-demand timeframe row: the most common TFs sit
            inline, every other supported timeframe follows in the SAME row's
            scrollable tail (no second row, nothing permanent). Selecting a
            timeframe closes the row so the chart gets the space back. */}
        <div
          className={cn(
            "overflow-hidden transition-[max-height,opacity] duration-200",
            tfOpen ? "mt-1 max-h-16 opacity-100" : "max-h-0 opacity-0",
          )}
        >
          <div className="flex items-center gap-0.5 overflow-x-auto px-1.5 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {availableTimeframes(symbol).map((tf) => {
              const common = ["1m", "5m", "15m", "30m", "1h", "4h"].includes(tf);
              return (
                <button
                  key={tf}
                  onClick={() => { onTimeframeChange(tf); setTfOpen(false); }}
                  disabled={replayActive}
                  className={cn(
                    "flex h-8 min-w-[40px] shrink-0 items-center justify-center rounded-md px-1.5 text-[11px] font-semibold transition-colors",
                    replayActive && "pointer-events-none opacity-60",
                    tf === timeframe ? "bg-sky-600 text-white" : common ? "text-slate-200 hover:text-white" : "border border-slate-800 text-slate-500 hover:text-slate-300",
                  )}
                >
                  {tf.toUpperCase()}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* ---- chart: fills every remaining px (the shell never scrolls) ------ */}
      <div className="min-h-0 w-full flex-1">{chart}</div>

      {/* PHASE 102 — INLINE positions panel (spec F): expanding Positions
          RESIZES the chart smoothly instead of covering it. The full existing
          blotter (details, entry, P/L, SL/TP, close, pending management) rides
          in unchanged; the flex chart above shrinks to make room. */}
      <div
        className={cn(
          "shrink-0 overflow-hidden border-slate-800 bg-slate-950/95 transition-[height] duration-300",
          sheet === "book" ? "border-t" : "h-0 border-t-0",
        )}
        style={{ height: sheet === "book" ? "min(46dvh, 420px)" : "0px" }}
        aria-hidden={sheet !== "book"}
      >
        <div className="flex h-full flex-col">
          <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-3 py-1.5">
            <span className="text-xs font-bold text-slate-200">Positions &amp; orders</span>
            <button onClick={closeSheet} aria-label="Close positions panel" className="rounded p-1 text-slate-400 hover:text-slate-200">
              <ChevronDown className="h-4 w-4" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">{bookPanel}</div>
        </div>
      </div>

      {/* P76 replay playback bar (compact, above the action bar) */}
      {replayActive && replayControls}

      {/* ---- PHASE 100: MT5-style one-tap execution (live mode only) -------- */}
      {!replayActive && (
        <ExecutionBar
          symbol={symbol}
          accountId={activeId}
          eventGuard={eventGuard}
          disabled={replayActive}
        />
      )}

      {/* ---- PHASE 100: collapsed book strip — always-visible essentials,
           tap/swipe-up opens the full positions sheet (does not cover the
           chart; the expanded state IS the existing book BottomSheet) ------ */}
      <button
        onClick={() => setSheet((s) => (s === "book" ? null : "book"))}
        aria-expanded={sheet === "book"}
        aria-label="Open positions and orders"
        className="flex h-9 w-full shrink-0 items-center gap-3 border-t border-slate-800 bg-slate-950/80 px-3 text-[11px] font-semibold text-slate-300 transition-colors active:bg-slate-800"
      >
        <span className="font-number tabular-nums">Eq <b className="text-slate-100">${money(metrics?.equity ?? 0)}</b></span>
        <span className={cn("font-number tabular-nums", pnl > 0 ? "text-emerald-400" : pnl < 0 ? "text-red-400" : "text-slate-400")}>
          P/L {pnl >= 0 ? "+" : "−"}${money(Math.abs(pnl))}
        </span>
        <span className="ml-auto flex items-center gap-1 text-slate-400">
          <ListOrdered className="h-3.5 w-3.5" />
          {nPos} pos · {nOrd} pend
          <ChevronUp className={cn("h-3.5 w-3.5 transition-transform", sheet === "book" && "rotate-180")} />
        </span>
      </button>

      {/* ---- bottom action bar — 4 targets, h-14 (56px ≥ 44px) -------------- */}
      <nav
        aria-label="Terminal actions"
        className="grid shrink-0 grid-cols-4 border-t border-slate-800 bg-slate-900/90"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <ActionBarButton
          icon={<ArrowLeftRight className="h-5 w-5" />}
          label="Order"
          active={sheet === "order"}
          onClick={() => setSheet((s) => (s === "order" ? null : "order"))}
          tone="trade"
        />
        <ActionBarButton
          icon={<ListOrdered className="h-5 w-5" />}
          label="Positions"
          active={sheet === "book"}
          onClick={() => setSheet((s) => (s === "book" ? null : "book"))}
        />
        <ActionBarButton
          icon={<Wrench className="h-5 w-5" />}
          label="Tools"
          active={sheet === "tools"}
          onClick={() => setSheet((s) => (s === "tools" ? null : "tools"))}
        />
        <ActionBarButton
          icon={<Settings className="h-5 w-5" />}
          label="Settings"
          active={settingsOpen}
          onClick={() => setSettingsOpen(true)}
        />
      </nav>

      {/* ---- sheets ---------------------------------------------------------
         z-[45]: above the page, BELOW Radix dialogs (z-50) so the order
         confirm, explorer and account dialogs always stack on top. The site
         tab bar is hidden on /terminal so nothing at z-60 competes. */}
      <BottomSheet open={sheet === "order"} onClose={closeSheet} title={`Order · ${symbol}`} bodyClassName="h-[min(76dvh,640px)] px-0">
        {orderPanel}
      </BottomSheet>

      <BottomSheet open={sheet === "tools"} onClose={closeSheet} title="Tools" bodyClassName="px-3">
        <button
          onClick={() => setInstSettingsOpen(true)}
          className="mb-2 flex h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-700/70 bg-slate-900/60 text-xs font-semibold text-slate-200 transition-colors hover:border-slate-500"
        >
          <SlidersHorizontal className="h-4 w-4" /> Instrument & chart settings
        </button>
        <div className="mb-2 grid grid-cols-2 gap-1 rounded-lg border border-slate-800 bg-slate-900/60 p-1">
          {(["info", "alerts"] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setToolsTab(tab)}
              className={cn(
                "flex h-10 items-center justify-center rounded-md text-xs font-semibold capitalize transition-colors",
                toolsTab === tab ? "bg-sky-600 text-white" : "text-slate-400 hover:text-slate-200",
              )}
            >
              {tab === "info" ? "Instrument info" : "Alerts"}
            </button>
          ))}
        </div>
        {toolsTab === "info" ? infoContent : alertsContent}
      </BottomSheet>

      <BottomSheet open={sheet === "account"} onClose={closeSheet} title="Account" bodyClassName="px-3">
        {/* terminal mode switcher — same modes as the desktop toolbar */}
        <div className="mb-3 grid grid-cols-3 gap-1 rounded-lg border border-sky-700/60 bg-sky-950/40 p-1">
          {MODE_LABELS.map((m) => (
            <button
              key={m.id}
              onClick={() => onModeChange(m.id)}
              className={cn(
                "flex h-10 items-center justify-center gap-1 rounded-md text-xs font-semibold transition-colors",
                mode === m.id ? "bg-sky-600 text-white" : "text-slate-400 hover:text-slate-200",
              )}
            >
              <m.icon className="h-3.5 w-3.5" /> {m.label}
            </button>
          ))}
        </div>

        {/* Prop/Demo account selector — same accounts + setActiveId as desktop */}
        <div className="mb-3 space-y-1">
          {accounts.map((a) => (
            <button
              key={a.id}
              onClick={() => onAccountChange(a.id)}
              aria-current={a.id === activeId ? "true" : undefined}
              className={cn(
                "flex h-12 w-full items-center gap-2 rounded-lg border px-3 text-left text-sm font-semibold transition-colors",
                a.id === activeId
                  ? "border-sky-500/60 bg-sky-500/10 text-sky-200"
                  : "border-slate-800 bg-slate-900/50 text-slate-300 hover:border-slate-600",
              )}
            >
              {/* P99.4 — custom name leads; the row keeps type badge + rename pencil */}
              <span className="min-w-0 flex-1 truncate">{accountDisplayName(a)}</span>
              <button
                onClick={(e) => { e.stopPropagation(); setRenameTarget(a); }}
                className="shrink-0 rounded p-1 text-slate-400 hover:text-sky-300"
                title="Rename this account"
                aria-label={`Rename ${accountDisplayName(a)}`}
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <span className="shrink-0 rounded border border-slate-700 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-slate-400">{a.type}</span>
              {a.id === activeId && <Check className="h-4 w-4 shrink-0 text-sky-400" />}
            </button>
          ))}
          {!accounts.length && (
            <p className="py-2 text-center text-xs text-slate-500">No accounts yet — create one below.</p>
          )}
        </div>

        {/* balance / equity / margin summary — the desktop toolbar's 6 stats */}
        <div className="mb-3 grid grid-cols-2 gap-1.5 text-xs">
          <Metric label="Balance" value={metrics ? `$${money(metrics.balance)}` : "—"} />
          <Metric label="Equity" value={metrics ? `$${money(metrics.equity)}` : "—"} />
          <Metric
            label="Floating P/L"
            value={metrics ? `${pnl >= 0 ? "+" : "−"}$${money(Math.abs(pnl))}` : "—"}
            className={pnl > 0 ? "text-emerald-400" : pnl < 0 ? "text-red-400" : undefined}
          />
          <Metric label="Used margin" value={metrics ? `$${money(metrics.usedMargin)}` : "—"} />
          <Metric label="Free margin" value={metrics ? `$${money(metrics.freeMargin)}` : "—"} />
          <Metric label="Margin level" value={metrics?.marginLevel != null ? `${metrics.marginLevel.toFixed(0)}%` : "—"} />
        </div>

        {/* account actions — the desktop toolbar's ⋮ menu, as large buttons */}
        <div className="grid grid-cols-3 gap-1.5 pb-2">
          <button
            onClick={onNewAccount}
            className="flex h-11 items-center justify-center gap-1 rounded-lg border border-slate-700/70 bg-slate-900/60 text-xs font-semibold text-slate-200 transition-colors hover:border-slate-500"
          >
            <Plus className="h-4 w-4" /> New
          </button>
          <button
            onClick={onRefresh}
            disabled={busy}
            className="flex h-11 items-center justify-center gap-1 rounded-lg border border-slate-700/70 bg-slate-900/60 text-xs font-semibold text-slate-200 transition-colors hover:border-slate-500 disabled:opacity-40"
          >
            <RefreshCw className={cn("h-4 w-4", busy && "animate-spin")} /> Refresh
          </button>
          <button
            onClick={() => setResetOpen(true)}
            disabled={busy || !account}
            className="flex h-11 items-center justify-center gap-1 rounded-lg border border-red-500/40 bg-red-500/10 text-xs font-semibold text-red-300 transition-colors hover:border-red-500/70 disabled:opacity-40"
          >
            <RotateCcw className="h-4 w-4" /> Reset
          </button>
        </div>

        {/* same reset confirmation as the desktop toolbar's AlertDialog */}
        <AlertDialog open={resetOpen} onOpenChange={setResetOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Reset account?</AlertDialogTitle>
              <AlertDialogDescription>
                All open positions, orders and history of “{account ? accountDisplayName(account) : ""}” are wiped and the balance
                goes back to its starting amount. A failed challenge returns to Active status.
                This cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={onReset}>Reset</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </BottomSheet>
      {/* P99.4 — account rename (mobile accounts list) */}
      <AccountRenameDialog account={renameTarget} open={!!renameTarget} onOpenChange={(v) => { if (!v) setRenameTarget(null); }} />

      {/* terminal settings — the EXISTING dialog (z-50, stacks above sheets) */}
      <TerminalSettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} symbol={symbol} />
      {/* per-instrument chart settings — the EXISTING panel */}
      <InstrumentSettingsPanel symbol={symbol} open={instSettingsOpen} onClose={() => setInstSettingsOpen(false)} />
    </div>
  );
}

/** bottom-bar action button — h-14 (56px) whole-cell touch target */
function ActionBarButton({
  icon, label, active, onClick, tone,
}: {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  onClick: () => void;
  tone?: "trade";
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active ? true : undefined}
      className={cn(
        "relative flex h-14 flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors active:bg-accent/40",
        active ? "bg-slate-800 text-sky-300" : "text-slate-300",
        tone === "trade" && !active && "text-emerald-400",
      )}
    >
      {icon}
      <span>{label}</span>
      {active && <span className="absolute top-0 h-0.5 w-8 rounded-full bg-sky-400" />}
    </button>
  );
}

function Metric({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900/50 px-2.5 py-1.5">
      <span className="block text-[10px] uppercase tracking-wide text-slate-500">{label}</span>
      <span className={cn("font-number block font-semibold tabular-nums text-slate-100", className)}>{value}</span>
    </div>
  );
}
