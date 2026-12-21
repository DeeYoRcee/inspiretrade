#!/usr/bin/env python3
"""P203 part B — settings picker freeze, market case trade ban (client),
rankings board cap, landing md-breakpoints + chart garland, strip 60s."""

import sys
ROOT = "/home/z/my-project"

def edit(path, pairs):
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

# ---------- T4: the background picker must not autoplay ~20 videos ----------
edit("client/src/components/terminal/InstrumentSettingsPanel.tsx", [(
"""                        <video src={o.video} aria-hidden autoPlay loop muted playsInline className={cn("absolute inset-0 h-full w-full object-cover", locked && "grayscale brightness-[0.45]")} />""",
"""                        {/* P203 (owner) — the picker AUTOPLAYED every preview:
                            opening the section mounted ~20 decoding videos at
                            once and froze the whole panel. Previews now show
                            their first frame (metadata preload); only the
                            ACTIVE one plays, hover previews the rest. */}
                        <video
                          src={o.video} aria-hidden muted playsInline loop preload="metadata"
                          autoPlay={active}
                          onPointerEnter={(e) => { void e.currentTarget.play().catch(() => { /* autoplay block */ }); }}
                          onPointerLeave={(e) => { e.currentTarget.pause(); }}
                          className={cn("absolute inset-0 h-full w-full object-cover", locked && "grayscale brightness-[0.45]")}
                        />""")])

# ---------- T5 client: built-in cases are no longer tradeable ----------
edit("client/src/pages/MarketPage.tsx", [
    ("""  const [sellItem, setSellItem] = useState<string>("");""",
     """  const [sellItem, setSellItem] = useState<string>("");
"""),
    ("""import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";""",
     """import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** P203 (owner) — the three BUILT-IN cases (Inspire / Gold / Trading) are no
    longer tradeable on the marketplace: they can't be listed or bought. */
const BUILTIN_CASE_IDS = new Set(["inspire", "gold", "trading"]);"""),
    ("""                          {ownedCases.map((c) => (
                            <SelectItem key={`c-${c.caseId}`} value={`c:${c.caseId}`}>
                              {c.name} ×{c.count}
                            </SelectItem>
                          ))}""",
     """                          {ownedCases.filter((c) => !BUILTIN_CASE_IDS.has(c.caseId)).map((c) => (
                            <SelectItem key={`c-${c.caseId}`} value={`c:${c.caseId}`}>
                              {c.name} ×{c.count}
                            </SelectItem>
                          ))}"""),
    ("""                      <CaseListCard listing={listing} customCases={customCases}>
                      <div className="mt-3 w-full space-y-2 text-left">
                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                          <span className="max-w-[120px] truncate">@{listing.sellerName}</span>
                          <span className="font-number font-bold text-primary">{listing.price}{listing.quantity && listing.quantity > 1 ? ` ×${listing.quantity}` : ""} </span>
                        </div>
                        <ListingAction
                          listing={listing}
                          coins={coins}
                          buyMutation={buyMutation}
                          t={t}
                        />
                      </div>
                    </CaseListCard>""",
     """                      <CaseListCard listing={listing} customCases={customCases}>
                      <div className="mt-3 w-full space-y-2 text-left">
                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                          <span className="max-w-[120px] truncate">@{listing.sellerName}</span>
                          <span className="font-number font-bold text-primary">{listing.price}{listing.quantity && listing.quantity > 1 ? ` ×${listing.quantity}` : ""} </span>
                        </div>
                        {/* P203 (owner) — built-in case listings show an honest
                            unavailable state instead of a buy button */}
                        {listing.kind === "case" && BUILTIN_CASE_IDS.has(listing.caseId) ? (
                          <div className="flex h-9 items-center justify-center rounded-xl border border-border/60 text-xs font-semibold text-muted-foreground">{t("caseNotTradeable")}</div>
                        ) : (
                          <ListingAction
                            listing={listing}
                            coins={coins}
                            buyMutation={buyMutation}
                            t={t}
                          />
                        )}
                      </div>
                    </CaseListCard>"""),
])

# ---------- T6: the leaderboard board sits centered, not stretched ----------
edit("client/src/pages/PropFirmPage.tsx", [
    ("""        <div className="px-3 pb-1 sm:px-4">""",
     """        {/* P203 (owner) — the board no longer stretches across the whole
            wide card (a huge void before Profit/Rewards): it sits centered
            at a readable width on every screen */}
        <div className="mx-auto w-full max-w-3xl px-3 pb-1 sm:px-4">"""),
    ("""        <p className="px-4 pb-3 pt-1 text-[10px] text-muted-foreground">{t("pfLeaderboardNote")}</p>""",
     """        <p className="mx-auto w-full max-w-3xl px-4 pb-3 pt-1 text-[10px] text-muted-foreground">{t("pfLeaderboardNote")}</p>"""),
])

# ---------- T8: the desktop hero holds on small laptops / tablets ----------
edit("client/src/pages/AuthPage.tsx", [
    ("""    <div className={`relative min-h-dvh w-full overflow-x-clip bg-[#09090c] text-foreground grid ${authOpen ? "lg:grid-cols-[1.15fr_1fr]" : "lg:grid-cols-[1.08fr_0.92fr]"}`}>""",
     """    {/* P203 (owner) — the two-column desktop hero now holds from md (768px)
        up: small laptops and tablets get the SAME full layout instead of
        everything collapsing into the stacked phone column */}
    <div className={`relative min-h-dvh w-full overflow-x-clip bg-[#09090c] text-foreground grid ${authOpen ? "md:grid-cols-[1.15fr_1fr]" : "md:grid-cols-[1.08fr_0.92fr]"}`}>"""),
    ("""        className="relative hidden min-h-dvh flex-col justify-center overflow-hidden px-10 py-16 pt-[104px] xl:px-16 lg:flex\"""",
     """        className="relative hidden min-h-dvh flex-col justify-center overflow-hidden px-6 py-16 pt-[104px] md:flex lg:px-10 xl:px-16\""""),
    ("""          <div className="pointer-events-none absolute inset-x-0 bottom-0 top-[104px] hidden lg:block" aria-hidden>
            <HeroCandleArt className="h-full w-full" />""",
     """          <div className="pointer-events-none absolute inset-x-0 bottom-0 top-[104px] hidden md:block" aria-hidden>
            {/* P203 (owner) — a New Year garland strung across the top of the
                right-side candle art */}
            <NewYearGarland className="absolute inset-x-6 top-0" />
            <HeroCandleArt className="h-full w-full" />"""),
    ("""          <div className="relative z-10 flex flex-col gap-5 lg:hidden">""",
     """          <div className="relative z-10 flex flex-col gap-5 md:hidden">"""),
])

# ---------- T8: the price strip slows to half speed ----------
edit("client/src/index.css", [(
""".strip-marquee-track { animation: strip-marquee-ltr 30s linear infinite; }""",
""".strip-marquee-track { animation: strip-marquee-ltr 60s linear infinite; } /* P203 (owner) — halved speed */""")])

print("PART B done")
