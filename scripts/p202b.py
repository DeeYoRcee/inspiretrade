#!/usr/bin/env python3
"""P202 part B — landing feature grid 3/2/3 on phone, ecosystem tile renames
+ overflow fix, brighter mini candles, garland under Total Payouts (all
viewports), snow theme garland, rankings single-row grid with compact money."""

import sys
ROOT = "/home/z/my-project"

def edit(path, pairs):
    p = f"{ROOT}/{path}"
    s = open(p, encoding="utf-8").read()
    for old, new in pairs:
        n = s.count(old)
        if n != 1:
            print(f"FAIL [{path}] anchor x{n}: {old[:110]!r}")
            sys.exit(1)
        s = s.replace(old, new)
    open(p, "w", encoding="utf-8").write(s)
    print(f"ok {path}")

# ---------- AuthPage ----------
edit("client/src/pages/AuthPage.tsx", [
    # import the garland
    ("""import { HeroCandleArt, HeroMiniCandles } from "@/components/landing/HeroCandleArt";""",
     """import { HeroCandleArt, HeroMiniCandles } from "@/components/landing/HeroCandleArt";
import { NewYearGarland } from "@/components/landing/NewYearGarland";"""),

    # T5: FEATURES grid — 3 / 2 / 3 on the phone (grid-cols-6 spans), 2/3/4 unchanged from sm up
    ("""            <div className="mt-8 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
              {FEATURES.map(({ id, icon: Icon, title, desc }) => (
                <button
                  key={title}
                  type="button"
                  onClick={() => setPreview(FEATURES.find((f) => f.id === id) || null)}
                  aria-haspopup="dialog"
                  className="group cursor-pointer rounded-2xl border border-border/50 bg-card/40 p-4 text-left transition-colors hover:border-primary/40 hover:bg-card/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                >
                  <Icon className="h-5 w-5 text-primary/80 transition-colors group-hover:text-primary" />
                  <p className="mt-2.5 text-sm font-semibold leading-tight">{title}</p>
                  <p className="mt-1 text-[11px] leading-snug text-muted-foreground">{desc}</p>
                </button>
              ))}
            </div>""",
     """            {/* P202 (owner) — the phone grid is 3 rows: 3 cards, then 2
                centered, then 3 (grid-cols-6 spans); sm+ keeps 3/4 columns */}
            <div className="mt-8 grid grid-cols-6 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
              {FEATURES.map(({ id, icon: Icon, title, desc }, i) => (
                <button
                  key={title}
                  type="button"
                  onClick={() => setPreview(FEATURES.find((f) => f.id === id) || null)}
                  aria-haspopup="dialog"
                  className={`group cursor-pointer rounded-2xl border border-border/50 bg-card/40 p-3 text-left transition-colors hover:border-primary/40 hover:bg-card/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 sm:p-4 ${(i < 3 || i >= 5) ? "col-span-2" : "col-span-3"} sm:col-span-1`}
                >
                  <Icon className="h-4 w-4 text-primary/80 transition-colors group-hover:text-primary sm:h-5 sm:w-5" />
                  <p className="mt-2 text-xs font-semibold leading-tight sm:mt-2.5 sm:text-sm">{title}</p>
                  <p className="mt-1 hidden text-[11px] leading-snug text-muted-foreground sm:block">{desc}</p>
                </button>
              ))}
            </div>"""),

    # T6: ecosystem tile labels shortened (no more overflow on the phone)
    ("""  { icon: CalendarDays, label: "Economic Calendar" },
  { icon: Gift, label: "Rewards & Marketplace" },""",
     """  { icon: CalendarDays, label: "Eco Calendar" },
  { icon: Gift, label: "Rewards" },"""),
    # the tile row can never overflow again
    ("""          <span className="text-xs font-medium text-muted-foreground transition-colors group-hover:text-foreground whitespace-nowrap">{label}</span>""",
     """          <span className="min-w-0 flex-1 truncate text-xs font-medium text-muted-foreground transition-colors group-hover:text-foreground">{label}</span>"""),

    # T6: the mobile animated chart becomes clearly visible
    ("""            <div className="mt-4 max-w-md">
              <HeroMiniCandles className="h-28 w-full sm:h-32" />
            </div>""",
     """            <div className="mt-4 max-w-md">
              {/* P202 (owner) — taller and brighter: the mini chart was nearly
                  invisible at h-28 with a 0.12 glow; it now reads clearly */}
              <HeroMiniCandles className="h-44 w-full sm:h-56" />
            </div>"""),

    # T6: garland edge-to-edge under Total Payouts — phone column
    ("""            <div className="max-w-md">
              <PayoutCounter variant="compact" />
            </div>
            {ecosystemGrid}""",
     """            {/* P202 (owner) — moved down a touch, and a New Year garland
                strung edge-to-edge right under it (every viewport) */}
            <div className="mt-4 max-w-md">
              <PayoutCounter variant="compact" />
            </div>
            <NewYearGarland className="-mx-4 sm:-mx-8" />
            {ecosystemGrid}"""),

    # T6: garland under the desktop hero payouts, full column bleed
    ("""          <div className="mt-8 max-w-2xl">
            <PayoutCounter variant="compact" />
          </div>""",
     """          <div className="mt-8 max-w-2xl">
            <PayoutCounter variant="compact" />
          </div>
          <NewYearGarland className="-mx-10 mt-4 xl:-mx-16" />"""),
])

# ---------- HeroCandleArt: brighter mini candles ----------
edit("client/src/components/landing/HeroCandleArt.tsx", [
    ("""      <path d={d} fill="none" stroke="#2dd4bf" strokeWidth="8" strokeLinecap="round" opacity="0.12" filter="url(#hcM-soft)" pathLength={1} className="hc-line" style={{ "--ldel": "0.9s" } as React.CSSProperties} />
      <path d={d} fill="none" stroke="url(#hcM-line)" strokeWidth="2.5" strokeLinecap="round" pathLength={1} className="hc-line" style={{ "--ldel": "0.9s" } as React.CSSProperties} />""",
     """      {/* P202 (owner) — the glow pass is nearly 3× stronger and the main
          line a step thicker so the mini chart reads on every phone */}
      <path d={d} fill="none" stroke="#2dd4bf" strokeWidth="10" strokeLinecap="round" opacity="0.3" filter="url(#hcM-soft)" pathLength={1} className="hc-line" style={{ "--ldel": "0.9s" } as React.CSSProperties} />
      <path d={d} fill="none" stroke="url(#hcM-line)" strokeWidth="3" strokeLinecap="round" pathLength={1} className="hc-line" style={{ "--ldel": "0.9s" } as React.CSSProperties} />"""),
])

# ---------- T8: the Snow theme wears its New Year garland ----------
edit("client/src/components/layout/ThemeBackdrop.tsx", [
    ("""import { useTheme } from "@/lib/theme-context";
import { useTerminalSettings } from "@/lib/terminal-settings";""",
     """import { useTheme } from "@/lib/theme-context";
import { useTerminalSettings } from "@/lib/terminal-settings";
import { NewYearGarland } from "@/components/landing/NewYearGarland";"""),
    ("""  if (theme === "snow") {
    return themeBackdrop ? <div key={theme} className="it-theme-fade fixed inset-0 z-[-2] pointer-events-none"><SnowCanvas /></div> : null;
  }""",
     """  if (theme === "snow") {
    return (
      <>
        {themeBackdrop ? <div key={theme} className="it-theme-fade fixed inset-0 z-[-2] pointer-events-none"><SnowCanvas /></div> : null}
        {/* P202 (owner) — the Snow theme gets its New Year decorations: a
            strand of twinkling garland lights across the top edge */}
        <NewYearGarland className="fixed inset-x-0 top-0 z-40" />
      </>
    );
  }"""),
])

print("PART B1 done")
