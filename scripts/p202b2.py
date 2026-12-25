#!/usr/bin/env python3
"""P202 part B2 — Prop Firm Leaderboard: Total trades gone, fixed single-row
grid (no sideways scroll), compact money (20,500 → 20.5k), avatar + handle
always visible, Rewards column stays."""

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

edit("client/src/pages/PropFirmPage.tsx", [(
"""        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="text-[11px] uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-2 font-medium">#</th>
                <th className="px-4 py-2 font-medium">{t("pfLeaderboardTrader")}</th>
                <th className="px-4 py-2 font-medium">{t("pfLeaderboardProfit")}</th>
                <th className="px-4 py-2 font-medium">{t("pfTotalTrades")}</th>
                {/* P200 (owner) — the rewards column rides along from day one;
                    payouts are wired later, so every row shows Incoming */}
                <th className="px-4 py-2 font-medium">{t("pfLeaderboardRewards")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={`${r.name}-${i}`} className="border-t border-border/40">
                  <td className="px-4 py-2.5 font-number font-bold text-muted-foreground">{i + 1}</td>
                  <td className="px-4 py-2.5">
                    {/* avatar + @handle — click opens the trader's public profile */}
                    <TraderIdentity username={handleFromName(r.name)} fallback={r.name} />
                  </td>
                  <td className={cn("px-4 py-2.5 font-number font-bold", r.profitUsd >= 0 ? "text-emerald-400" : "text-red-400")}>
                    {r.profitUsd >= 0 ? "+" : "−"}{money2(Math.abs(r.profitUsd))}
                  </td>
                  <td className="px-4 py-2.5 font-number text-muted-foreground">{r.trades}</td>
                  <td className="px-4 py-2.5">
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-300">
                      <Clock3 className="h-3 w-3" />{t("pfRewardsIncoming")}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>""",
"""        {/* P202 (owner) — a fixed GRID instead of a scrolling table: # /
            Trader / Profit / Rewards always sit in ONE row on every screen.
            Total trades is gone; big profits fold to 20.5k-style compact
            money (full precision stays in the tooltip); the avatar keeps its
            size and the handle truncates instead of pushing the row wide. */}
        <div className="px-3 pb-1 sm:px-4">
          <div className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto_auto] items-center gap-2 py-2 text-[11px] uppercase tracking-wide text-muted-foreground">
            <span>#</span>
            <span>{t("pfLeaderboardTrader")}</span>
            <span className="text-right">{t("pfLeaderboardProfit")}</span>
            <span className="text-right">{t("pfLeaderboardRewards")}</span>
          </div>
          {rows.map((r, i) => (
            <div key={`${r.name}-${i}`} className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto_auto] items-center gap-2 border-t border-border/40 py-2.5">
              <span className="font-number font-bold text-muted-foreground">{i + 1}</span>
              <span className="min-w-0">
                {/* avatar + @handle — click opens the trader's public profile */}
                <TraderIdentity username={handleFromName(r.name)} fallback={r.name} />
              </span>
              <span
                className={cn("text-right font-number font-bold", r.profitUsd >= 0 ? "text-emerald-400" : "text-red-400")}
                title={money2(Math.abs(r.profitUsd))}
              >
                {r.profitUsd >= 0 ? "+" : "−"}{compactMoney(r.profitUsd)}
              </span>
              <span className="justify-self-end">
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-300">
                  <Clock3 className="h-3 w-3" />{t("pfRewardsIncoming")}
                </span>
              </span>
            </div>
          ))}
        </div>"""),
    ("""const money = (v: number) => `$${Math.round(v).toLocaleString("en-US")}`;
const money2 = (v: number) => `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;""",
"""const money = (v: number) => `$${Math.round(v).toLocaleString("en-US")}`;
const money2 = (v: number) => `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** P202 (owner) — big leaderboard numbers fold to a compact form
 *  (20,500 → $20.5k) so the fixed grid fits one row; the exact value rides
 *  along in the cell's title tooltip. */
const compactMoney = (v: number) => {
  const a = Math.abs(v);
  if (a >= 1000000) return `$${(v / 1000000).toFixed(2).replace(/\\.?0+$/, "")}M`;
  if (a >= 10000) return `$${(v / 1000).toFixed(1).replace(/\\.0$/, "")}k`;
  return `$${a.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};"""),
])

print("PART B2 done")
