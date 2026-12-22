#!/usr/bin/env python3
"""P200 part 2b — PropFirmPage leaderboard Rewards column + 4-locale keys
(the earlier p200b run already applied the auth/partner/levels edits)."""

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

edit("client/src/pages/PropFirmPage.tsx", [
    ("""import { Pencil } from "lucide-react";""",
     """import { Clock3, Pencil } from "lucide-react";"""),
    ("""          <table className="w-full min-w-[520px] text-left text-sm">""",
     """          <table className="w-full min-w-[640px] text-left text-sm">"""),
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
import re
blocks = [m.start() for m in re.finditer(r'pfTotalTrades:', s)]
assert len(blocks) == 4, f"pfTotalTrades x{len(blocks)}"
translations = {
    'en': ('pfLeaderboardRewards: "Rewards",', 'pfRewardsIncoming: "Incoming",'),
    'ru': ('pfLeaderboardRewards: "Награды",', 'pfRewardsIncoming: "Скоро",'),
    'uz': ('pfLeaderboardRewards: "Mukofotlar",', 'pfRewardsIncoming: "Tez orada",'),
    'ar': ('pfLeaderboardRewards: "المكافآت",', 'pfRewardsIncoming: "قريباً",'),
}
order = ["en", "ru", "uz", "ar"]
for pos, lang in zip(reversed(blocks), reversed(order)):
    line_end = s.find("\n", pos)
    pair = translations[lang]
    s = s[:line_end + 1] + f"    {pair[0]}\n    {pair[1]}\n" + s[line_end + 1:]
open(p, "w", encoding="utf-8").write(s)
print("ok language-context (+8 keys)")

print("PART 2b done")
