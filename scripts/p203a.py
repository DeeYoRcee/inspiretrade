#!/usr/bin/env python3
"""P203 part A — client fixes: splash +1s, premium rows, terminal knight veil,
settings picker freeze, market case trade ban, rankings board cap, landing
md-breakpoints + chart garland."""

import sys
ROOT = "/home/z/my-project"

def edit(path, pairs, required=True):
    p = f"{ROOT}/{path}"
    s = open(p, encoding="utf-8").read()
    for old, new, *cnt in pairs:
        want = cnt[0] if cnt else 1
        n = s.count(old)
        if n != want:
            print(f"FAIL [{path}] anchor x{n} (want {want}): {old[:100]!r}")
            sys.exit(1)
        s = s.replace(old, new)
    open(p, "w", encoding="utf-8").write(s)
    print(f"ok {path}")

# ---------- T2: PremiumPage — Member-since row gone, Renews variant gone ----------
edit("client/src/pages/PremiumPage.tsx", [(
"""              {/* P201 — every date row ALWAYS renders while premium: a
                  missing backend value shows an honest unavailable state
                  instead of silently hiding the section. Dates are never
                  invented — the backend's nulls become "not available". */}
              <div>
                <p className="text-xs text-muted-foreground">{t("whopMemberSince")}</p>
                <p className="text-sm font-semibold font-number">
                  {premiumSince ? whopFormatDate(new Date(premiumSince).toISOString(), language) : <span className="text-muted-foreground">{t("whopDateUnavailable")}</span>}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{premiumUntil ? t("whopExpires") : t("whopRenews")}</p>
                {premiumUntil || periodEnd ? (
                  <p className={cn("text-sm font-semibold font-number", premiumUntil && "text-amber-400")}>
                    {whopFormatExpiry(premiumUntil ?? periodEnd, language)}
                  </p>
                ) : (
                  <p className="text-sm font-semibold text-muted-foreground">{t("whopDateUnavailable")}</p>
                )}
              </div>""",
"""              {/* P203 (owner) — the Member-since row is GONE and the expiry
                  row shows only a real VIP-end date (the "Renews" variant is
                  removed): Purchased / VIP ends / Time remaining remain. */}
              {premiumUntil && (
                <div>
                  <p className="text-xs text-muted-foreground">{t("whopExpires")}</p>
                  <p className="text-sm font-semibold font-number text-amber-400">{whopFormatExpiry(premiumUntil, language)}</p>
                </div>
              )}""")])

# ---------- T3: the terminal knight matches the dashboard theme ----------
edit("client/src/components/terminal/PriceChart.tsx", [
    ("""// P84.1 — chart background picks: the P83 CSS-art sets are retired; the""",
     """// P203 (owner) — the terminal's Vanquished Knight background must look
// EXACTLY like the dashboard theme of the same name: same clip, same 0.88
// brightness and the same pink/black readability veil ThemeBackdrop uses.
const CHART_BG_VEIL: Record<string, string> = {
  "video:knight": "linear-gradient(180deg, rgba(13,2,8,0.23), rgba(190,24,109,0.11) 45%, rgba(8,1,6,0.26))",
  "video:vanquished-knight": "linear-gradient(180deg, rgba(13,2,8,0.23), rgba(190,24,109,0.11) 45%, rgba(8,1,6,0.26))",
};

// P84.1 — chart background picks: the P83 CSS-art sets are retired; the"""),
    ("""          if (videoSrc) {
            return (
              <>
              <video""",
     """          if (videoSrc) {
            // P203 — theme-matched entries carry the dashboard theme's veil
            // and its 0.88 brightness for an identical look
            const veil = CHART_BG_VEIL[bg];
            return (
              <>
              <video"""),
    ("""                style={{ opacity }}
                className="pointer-events-none absolute inset-0 z-0 h-full w-full select-none object-cover"
              />
              {weather ? <WeatherOverlay kind={weather} /> : null}""",
     """                style={{ opacity: veil ? 0.88 : opacity }}
                className="pointer-events-none absolute inset-0 z-0 h-full w-full select-none object-cover"
              />
              {veil ? <div aria-hidden className="pointer-events-none absolute inset-0 z-0" style={{ background: veil }} /> : null}
              {weather ? <WeatherOverlay kind={weather} /> : null}"""),
])

print("PART A1 done")
