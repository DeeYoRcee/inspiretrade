#!/usr/bin/env python3
"""P110 — owner's 5 fixes:
1) XAUUSD spot temporarily delisted (hidden flag — done in shared/terminal.ts)
4) displaySymbol(): the perp prints as "XAUUSD" everywhere in the UI
2) adoptPlacedOrder(): chart/mobile orders appear instantly (was 5-10s)
3) TraderLevelCard navigates to /levels
5) empty SL/TP cells read "SL line" / "TP line"
"""
import re, sys

def patch(path, subs, add_import=True):
    s = open(path).read()
    for old, new in subs:
        assert s.count(old) == 1, f"{path}: anchor not unique ({s.count(old)}): {old[:90]!r}"
        s = s.replace(old, new)
    if add_import:
        # append displaySymbol to an existing @shared/terminal value-import
        m = re.search(r'import \{ ([^}]+) \} from "@shared/terminal";', s)
        if m and "displaySymbol" not in m.group(1):
            s = s.replace(m.group(0), f'import {{ displaySymbol, {m.group(1)} }} from "@shared/terminal";', 1)
        else:
            assert "displaySymbol" in s, f"{path}: no @shared/terminal value import"
    open(path, "w").write(s)
    print(f"ok {path}")

# ---- 4) display sites -------------------------------------------------------
patch("client/src/components/terminal/TradingBlotter.tsx", [
    ('toast({ title: `Closed ${p.symbol}`', 'toast({ title: `Closed ${displaySymbol(p.symbol)}`'),
    ('toast({ title: `Closed 50% of ${p.symbol}`', 'toast({ title: `Closed 50% of ${displaySymbol(p.symbol)}`'),
    ('<td className="font-semibold">{p.symbol}</td>', '<td className="font-semibold">{displaySymbol(p.symbol)}</td>'),
    ('<AlertDialogTitle>Close {p.side.toUpperCase()} {p.lots.toFixed(2)} {p.symbol}?</AlertDialogTitle>',
     '<AlertDialogTitle>Close {p.side.toUpperCase()} {p.lots.toFixed(2)} {displaySymbol(p.symbol)}?</AlertDialogTitle>'),
    ('<td className="font-semibold">{o.symbol}</td>', '<td className="font-semibold">{displaySymbol(o.symbol)}</td>'),
    # 5) SL/TP empty-state texts
    ('''value={p.sl ?? ""}
                  placeholder="—"''', '''value={p.sl ?? ""}
                  placeholder="SL line"'''),
    ('''value={p.tp ?? ""}
                  placeholder="—"''', '''value={p.tp ?? ""}
                  placeholder="TP line"'''),
    ('{o.sl?.toFixed(dg) ?? "—"}', '{o.sl?.toFixed(dg) ?? "SL line"}'),
    ('{o.tp?.toFixed(dg) ?? "—"}', '{o.tp?.toFixed(dg) ?? "TP line"}'),
    ('— {order.symbol}</DialogTitle>', '— {displaySymbol(order.symbol)}</DialogTitle>'),
])

patch("client/src/components/terminal/PriceChart.tsx", [
    ('<span class="font-bold text-slate-200">${symbolRef.current}</span>',
     '<span class="font-bold text-slate-200">${displaySymbol(symbolRef.current)}</span>'),
    ('${ord.kind.toUpperCase()} ${ord.side.toUpperCase()} ${ord.lots.toFixed(2)} ${ord.symbol}',
     '${ord.kind.toUpperCase()} ${ord.side.toUpperCase()} ${ord.lots.toFixed(2)} ${displaySymbol(ord.symbol)}'),
    ('${pos!.side.toUpperCase()} ${pos!.lots.toFixed(2)} ${pos!.symbol}',
     '${pos!.side.toUpperCase()} ${pos!.lots.toFixed(2)} ${displaySymbol(pos!.symbol)}'),
    ('toast({ title: `${c.kind === "sl" ? "Stop Loss" : "Take Profit"} saved`, description: `${c.symbol} @',
     'toast({ title: `${c.kind === "sl" ? "Stop Loss" : "Take Profit"} saved`, description: `${displaySymbol(c.symbol)} @'),
])

patch("client/src/components/terminal/chart/ChartToolbar.tsx", [
    ('        {symbol}\n', '        {displaySymbol(symbol)}\n'),
])

patch("client/src/components/terminal/chart/ChartTradeOverlay.tsx", [
    ('title: `${side === "buy" ? "BUY" : "SELL"} ${prefs.lots.toFixed(2)} ${symbol}`',
     'title: `${side === "buy" ? "BUY" : "SELL"} ${prefs.lots.toFixed(2)} ${displaySymbol(symbol)}`'),
    ('toast({ title: "Order submitted", description: `${symbol} — check the blotter for the fill` });',
     'toast({ title: "Order submitted", description: `${displaySymbol(symbol)} — check the blotter for the fill` });'),
    ('<span className="truncate text-[9px] font-bold uppercase tracking-wider text-slate-400">{symbol}</span>',
     '<span className="truncate text-[9px] font-bold uppercase tracking-wider text-slate-400">{displaySymbol(symbol)}</span>'),
])

patch("client/src/components/terminal/mobile/ExecutionBar.tsx", [
    ('title: `${side === "buy" ? "BUY" : "SELL"} ${lotsNum.toFixed(2)} ${symbol}`',
     'title: `${side === "buy" ? "BUY" : "SELL"} ${lotsNum.toFixed(2)} ${displaySymbol(symbol)}`'),
    ('toast({ title: "Order submitted", description: `${symbol} — check the blotter for the fill` });',
     'toast({ title: "Order submitted", description: `${displaySymbol(symbol)} — check the blotter for the fill` });'),
])

patch("client/src/components/terminal/mobile/MobileTerminalShell.tsx", [
    ('title={`Order · ${symbol}`}', 'title={`Order · ${displaySymbol(symbol)}`'),
])

patch("client/src/components/terminal/MultiChartWorkspace.tsx", [
    ('{i + 1} · {p.symbol}', '{i + 1} · {displaySymbol(p.symbol)}'),
], add_import=False)
# MCW imports only a type from @shared/terminal
s = open("client/src/components/terminal/MultiChartWorkspace.tsx").read()
assert s.count('import type { Timeframe } from "@shared/terminal";') == 1
s = s.replace('import type { Timeframe } from "@shared/terminal";',
              'import { displaySymbol, type Timeframe } from "@shared/terminal";')
open("client/src/components/terminal/MultiChartWorkspace.tsx", "w").write(s)

patch("client/src/components/terminal/TradingPanel.tsx", [
    ('toast({ title: `${side === "buy" ? "BUY" : "SELL"} ${symbol} — filled`',
     'toast({ title: `${side === "buy" ? "BUY" : "SELL"} ${displaySymbol(symbol)} — filled`'),
    ('toast({ title: `${side === "buy" ? "Buy" : "Sell"} ${orderKind} placed`, description: `${symbol} trigger',
     'toast({ title: `${side === "buy" ? "Buy" : "Sell"} ${orderKind} placed`, description: `${displaySymbol(symbol)} trigger'),
    ('`${side === "buy" ? "BUY" : "SELL"} ${lotsNum} ${symbol}`',
     '``${side === "buy" ? "BUY" : "SELL"} ${lotsNum} ${displaySymbol(symbol)}`'.replace("``", "`")),
    ('`Confirm ${side.toUpperCase()} ${symbol} — ${orderKind} order`',
     '`Confirm ${side.toUpperCase()} ${displaySymbol(symbol)} — ${orderKind} order`'),
])

patch("client/src/components/terminal/Watchlist.tsx", [
    ('''active ? "text-sky-300" : "text-slate-200")}>
          {symbol}''', '''active ? "text-sky-300" : "text-slate-200")}>
          {displaySymbol(symbol)}'''),
])

patch("client/src/components/terminal/MarketInfoPanel.tsx", [
    ('<p className="text-sm font-bold text-slate-100">{symbol}</p>',
     '<p className="text-sm font-bold text-slate-100">{displaySymbol(symbol)}</p>'),
])

patch("client/src/components/terminal/InstrumentExplorer.tsx", [
    ('{inst.symbol}\n', '{displaySymbol(inst.symbol)}\n'),
    ('<span className={cn("font-bold", current ? "text-sky-300" : "text-slate-100")}>{inst.symbol}</span>',
     '<span className={cn("font-bold", current ? "text-sky-300" : "text-slate-100")}>{displaySymbol(inst.symbol)}</span>'),
])

patch("client/src/pages/TerminalPage.tsx", [
    ('                {symbol} <span className="ml-1 text-xs font-normal text-slate-400">{getInstrument(symbol)?.name}</span>',
     '                {displaySymbol(symbol)} <span className="ml-1 text-xs font-normal text-slate-400">{getInstrument(symbol)?.name}</span>'),
    ('title={`Instrument settings · ${symbol}`}', 'title={`Instrument settings · ${displaySymbol(symbol)}`}'),
])

print("ALL DISPLAY PATCHES DONE")
