#!/usr/bin/env python3
"""P40-B — trade-calendar P/L figures are bigger (user request: +1540$ was
tiny), plus the analytics Metric stat cards."""

def patch(path, pairs, label=""):
    s = open(path).read()
    for old, new in pairs:
        if old not in s:
            print(f"FAIL[{path}]: anchor missing:\n{old[:200]}")
            raise SystemExit(1)
        s = s.replace(old, new, 1)
    open(path, "w").write(s)
    print(f"OK {path} {label}")

D = "client/src/pages/Dashboard.tsx"
patch(D, [
    # monthly calendar day-cell P/L (was 9/10px)
    ("""                              "text-[9px] sm:text-[10px] font-bold leading-none",
                              dayPnL > 0 ? "text-success" : dayPnL < 0 ? "text-destructive" : "text-muted-foreground\"""",
     """                              "text-[12px] sm:text-[15px] font-bold leading-none",
                              dayPnL > 0 ? "text-success" : dayPnL < 0 ? "text-destructive" : "text-muted-foreground\""""),
    # weekly strip day-cell P/L
    ('"text-[9px] sm:text-[10px] font-bold leading-none font-number",',
     '"text-[12px] sm:text-[15px] font-bold leading-none font-number",'),
    # weekly / monthly P/L headline chips
    ("<p className={`text-sm font-bold ${weeklyPnL >= 0 ? 'text-success' : 'text-destructive'}`}>",
     "<p className={`text-base font-bold ${weeklyPnL >= 0 ? 'text-success' : 'text-destructive'}`}>"),
    ("<p className={`text-sm font-bold ${monthlyPnL >= 0 ? 'text-success' : 'text-destructive'}`}>",
     "<p className={`text-base font-bold ${monthlyPnL >= 0 ? 'text-success' : 'text-destructive'}`}>"),
], "dashboard")

patch("client/src/components/terminal/AnalyticsWorkspace.tsx", [(
    '<div className={`text-sm font-semibold tabular-nums ${good ? "text-emerald-400" : bad ? "text-red-400" : "text-slate-100"}`}>{value}</div>',
    '<div className={`text-base font-semibold tabular-nums ${good ? "text-emerald-400" : bad ? "text-red-400" : "text-slate-100"}`}>{value}</div>'),
], "metric")
