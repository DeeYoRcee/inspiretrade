#!/usr/bin/env python3
"""Task 1: economic calendar tabs (calendar/history/sessions/alerts) — replace
hardcoded slate/sky classes with theme tokens so ALL site themes apply."""
import re

FILES = [
    "client/src/components/terminal/CalendarWorkspace.tsx",
    "client/src/components/terminal/SessionsBoard.tsx",
    "client/src/components/terminal/AlertsPanel.tsx",
]

# longest-first so /NN opacity variants win over bare classes
MAP = [
    ("text-slate-100", "text-foreground"),
    ("text-slate-200", "text-foreground/90"),
    ("text-slate-300", "text-foreground/80"),
    ("text-slate-400", "text-muted-foreground"),
    ("text-slate-500", "text-muted-foreground"),
    ("text-slate-600", "text-muted-foreground/70"),
    ("border-slate-600/60", "border-border/70"),
    ("border-slate-700/70", "border-border/80"),
    ("border-slate-700", "border-border"),
    ("border-slate-800/70", "border-border/70"),
    ("border-slate-800", "border-border"),
    ("bg-slate-950/60", "bg-background/60"),
    ("bg-slate-950", "bg-background"),
    ("bg-slate-900/95", "bg-card/95"),
    ("bg-slate-900/80", "bg-card/90"),
    ("bg-slate-900/60", "bg-card/70"),
    ("bg-slate-900", "bg-card"),
    ("bg-slate-800/60", "bg-secondary/60"),
    ("bg-slate-800/40", "bg-secondary/40"),
    ("bg-slate-800", "bg-secondary"),
    ("bg-slate-700", "bg-secondary/70"),
    ("bg-slate-500", "bg-secondary"),
    # the calendar accent → the site's primary accent (indigo terminal)
    ("text-sky-300", "text-primary"),
    ("text-sky-200", "text-primary"),
    ("border-sky-600", "border-primary"),
    ("bg-sky-600/20", "bg-primary/20"),
    ("border-sky-500/60", "border-primary/70"),
]

for f in FILES:
    s = open(f).read()
    n = 0
    for a, b in MAP:
        c = s.count(a)
        if c:
            s = s.replace(a, b)
            n += c
    open(f, "w").write(s)
    print(f"{f}: {n} replacements")
print("done")
