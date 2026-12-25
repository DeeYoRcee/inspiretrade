#!/usr/bin/env python3
"""P200 part 2 — right-column clearances, saved-banners removal, tile equip
button removal, leaderboard Rewards column + 4-locale keys."""

import sys
ROOT = "/home/z/my-project"

def edit(path, pairs):
    p = f"{ROOT}/{path}"
    s = open(p, encoding="utf-8").read()
    for old, new in pairs:
        n = s.count(old)
        if n != 1:
            print(f"FAIL [{path}] anchor x{n}: {old[:100]!r}")
            sys.exit(1)
        s = s.replace(old, new)
    open(p, "w", encoding="utf-8").write(s)
    print(f"ok {path}")

# ---------- AuthPage: the two right-column clearances ----------
edit("client/src/pages/AuthPage.tsx", [
    # auth panel
    ("""        className="relative flex scroll-mt-16 items-center justify-center p-4 pt-16 sm:p-8 sm:pt-16 min-h-dvh\"""",
     """        className="relative flex scroll-mt-16 items-center justify-center p-4 pt-24 sm:p-8 sm:pt-[104px] min-h-dvh\""""),
    # mobile entry column
    ("""        <div className="relative flex min-h-dvh flex-col justify-center overflow-hidden p-4 pt-16 sm:p-8 sm:pt-20">""",
     """        <div className="relative flex min-h-dvh flex-col justify-center overflow-hidden p-4 pt-24 sm:p-8 sm:pt-[104px]">"""),
])

# ---------- Task 2: PartnerSection — remove the saved-banners rail ----------
edit("client/src/components/profile/PartnerSection.tsx", [(
"""      {/* previously saved banners — persistence proof, tap to open */}
      {savedBanners.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{t("bannerSavedList")}</p>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {savedBanners.map((b) => (
              <a
                key={b.hash}
                href={b.url}
                target="_blank"
                rel="noreferrer"
                title={`${b.template}${b.format ? ` · ${b.format}` : ""} · ${new Date(b.at).toLocaleString()}`}
                className="group relative h-16 w-24 shrink-0 overflow-hidden rounded-lg border border-border/60 bg-black/40 transition-colors hover:border-primary/60"
              >
                <img src={b.url} alt={b.template} className="h-full w-full object-cover" loading="lazy" />
                <span className="absolute bottom-0 inset-x-0 bg-black/60 px-1 py-0.5 text-center text-[8px] font-semibold uppercase tracking-wide text-white/75">
                  {b.template}{b.format ? ` · ${b.format === "landscape" ? "16:9" : b.format === "square" ? "1:1" : "9:16"}` : ""}
                </span>
              </a>
            ))}
          </div>
        </div>
      )}
""",
"""      {/* P200 (owner) — the saved-banners rail is removed: generation,
          download and share stay, the persistence thumbnails are gone */}
""")])

# ---------- Task 3: LevelsPage — tile Equip button gone (equip stays in the detail dialog) ----------
edit("client/src/pages/LevelsPage.tsx", [(
"""                  {unlocked && !equipped && (
                    <Button size="sm" variant="outline" className="h-6 rounded-md px-2 text-[10px]" disabled={equipMutation.isPending} onClick={() => equipMutation.mutate(title.id)}>
                      {t("titleEquip")}
                    </Button>
                  )}
""",
"""                  {/* P200 (owner) — the inline Equip button is removed from
                      the tiles; equipping stays in the level detail dialog */}""")])

# ---------- Task 5: PropFirmPage leaderboard — Rewards column ----------
edit("client/src/pages/PropFirmPage.tsx", [
    ("""import { Pencil } from "lucide-react";""",
     """import { Clock3, Pencil } from "lucide-react";"""),
    ("""            <table className="w-full min-w-[520px] text-left text-sm">""",
     """            <table className="w-full min-w-[640px] text-left text-sm">"""),
    ("""                <th className="px-4 py-2 font-medium">{t("pfTotalTrades")}</th>
              </tr>""",
     """                <th className="px-4 py-2 font-medium">{t("pfTotalTrades")}</th>
                {/* P200 (owner) — the rewards column rides along from day one;
                    payouts are wired later, so every row shows Incoming */}
                <th className="px-4 py-2 font-medium">{t("pfLeaderboardRewards")}</th>
              </tr>"""),
    ("""                  <td className="px-4 py-2.5 font-number text-muted-foreground">{r.trades}</td>
                </tr>""",
     """                  <td className="px-4 py-2.5 font-number text-muted-foreground">{r.trades}</td>
                  <td className="px-4 py-2.5">
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-300">
                      <Clock3 className="h-3 w-3" />{t("pfRewardsIncoming")}
                    </span>
                  </td>
                </tr>"""),
])

# ---------- language keys ×4 ----------
p = f"{ROOT}/client/src/lib/language-context.tsx"
s = open(p, encoding="utf-8").read()
n = s.count('pfTotalTrades:')
assert n == 4, f"pfTotalTrades x{n}"
translations = {
    'en': ('pfLeaderboardRewards: "Rewards",', 'pfRewardsIncoming: "Incoming",'),
    'ru': ('pfLeaderboardRewards: "Награды",', 'pfRewardsIncoming: "Скоро",'),
    'uz': ('pfLeaderboardRewards: "Mukofotlar",', 'pfRewardsIncoming: "Tez orada",'),
    'ar': ('pfLeaderboardRewards: "المكافآت",', 'pfRewardsIncoming: "قريباً",'),
}
# insert after each locale's pfTotalTrades line — map by line content order
import re
blocks = [m.start() for m in re.finditer(r'pfTotalTrades:', s)]
order = ["en", "ru", "uz", "ar"]  # file layout: en, ru, uz, ar blocks (verified by anchors below)
for pos, lang in zip(reversed(blocks), reversed(order)):
    line_end = s.find("\n", pos)
    line = s[pos:line_end]
    pair = translations[lang]
    s = s[:line_end + 1] + f"    {pair[0]}\n    {pair[1]}\n" + s[line_end + 1:]
open(p, "w", encoding="utf-8").write(s)
print("ok language-context (+8 keys)")

print("PART 2 done")
