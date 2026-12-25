#!/usr/bin/env python3
"""P205 — splash logo fade animation (owner: 'o'chib yonadigan'), decorative
chips above the right-side chart art on the landing hero."""

import sys
ROOT = "/home/z/my-project"

def edit(path, pairs):
    p = f"{ROOT}/{path}"
    s = open(p, encoding="utf-8").read()
    for old, new, *cnt in pairs:
        want = cnt[0] if cnt else 1
        n = s.count(old)
        if n != want:
            print(f"FAIL [{path}] x{n} (want {want}): {old[:110]!r}")
            sys.exit(1)
        s = s.replace(old, new)
    open(p, "w", encoding="utf-8").write(s)
    print(f"ok {path}")

# ---- A4: the splash logo fades on/off while loading ----
edit("client/src/App.tsx", [(
"""      <img src="/logo.png" alt="InspireTrade" draggable={false} className="h-6 max-w-[72vw] w-auto object-contain lg:h-16 lg:max-w-none" />""",
"""      {/* P205 (owner) — the wordmark breathes while the app loads: a soft
          fade on/off loop instead of a static image */}
      <img src="/logo.png" alt="InspireTrade" draggable={false} className="splash-logo-fade h-6 max-w-[72vw] w-auto object-contain lg:h-16 lg:max-w-none" />""")])

edit("client/src/index.css", [(
""".strip-marquee-track { animation: strip-marquee-ltr 60s linear infinite; } /* P203 (owner) — halved speed */""",
""".strip-marquee-track { animation: strip-marquee-ltr 60s linear infinite; } /* P203 (owner) — halved speed */

/* P205 (owner) — the splash wordmark fades on/off while the app loads;
   static under prefers-reduced-motion */
@keyframes splash-logo-fade {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.22; }
}
.splash-logo-fade { animation: splash-logo-fade 1.8s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) {
  .splash-logo-fade { animation: none; }
}""")])

# ---- A5: a glass chip row above the right-side candle art ----
edit("client/src/pages/AuthPage.tsx", [(
"""            {/* P203 (owner) — a New Year garland strung across the top of the
                right-side candle art */}
            <NewYearGarland className="absolute inset-x-6 top-0" />
            <HeroCandleArt className="h-full w-full" />""",
"""            {/* P203 (owner) — a New Year garland strung across the top of the
                right-side candle art */}
            <NewYearGarland className="absolute inset-x-6 top-0" />
            {/* P205 (owner) — a decorative chip row under the garland: live
                pulse + instrument labels in the same glass recipe as the
                top pill. Purely decorative — no fabricated prices. */}
            <div className="absolute inset-x-6 top-7 flex flex-wrap items-center gap-2" aria-hidden>
              <span className="glass-panel inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-emerald-300">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-70" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
                </span>
                Live Market
              </span>
              <span className="glass-panel inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                XAUUSD
                <svg width="14" height="10" viewBox="0 0 14 10" fill="none" className="text-emerald-400/80">
                  <line x1="7" y1="0" x2="7" y2="10" stroke="currentColor" strokeWidth="1" />
                  <rect x="4.5" y="3" width="5" height="4.5" rx="0.5" fill="currentColor" />
                </svg>
              </span>
              <span className="glass-panel inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                EURUSD
                <svg width="14" height="10" viewBox="0 0 14 10" fill="none" className="text-sky-400/80">
                  <line x1="7" y1="0" x2="7" y2="10" stroke="currentColor" strokeWidth="1" />
                  <rect x="4.5" y="2.5" width="5" height="4.5" rx="0.5" fill="currentColor" />
                </svg>
              </span>
              <span className="glass-panel inline-flex items-center rounded-full px-3 py-1 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                Spot Charts
              </span>
            </div>
            <HeroCandleArt className="h-full w-full" />""")])

print("P205 edits done")
