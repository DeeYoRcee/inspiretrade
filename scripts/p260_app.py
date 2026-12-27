#!/usr/bin/env python3
"""P257/P260 app wave: FlowGroup droplet tabs, dashboard calendar tweaks +
flow groups, terminal shell glass tags, news bar shrink, inventory dim fix,
rewards VIP/single-collection/combine-top, liquid-glass theme spec upgrade."""
import re

def edit(path, fn):
    s = open(path).read()
    s2 = fn(s)
    with open(path, "w") as fh:
        fh.write(s2)
    print(path, "OK")

# ================= FlowGroup component =================
FLOW = '''import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/* P260 — flowing droplet pill group (the Market water-tab pattern, shared):
   a clear droplet SLIDES to the active item with a springy transform-only
   move (0.5s cubic-bezier(.34,1.4,.64,1)). Reduced motion: no transition. */
export function FlowGroup<T extends string>({ items, value, onChange, className, itemClassName }: {
  items: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
  itemClassName?: string;
}) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [drop, setDrop] = useState<{ x: number; w: number } | null>(null);

  useEffect(() => {
    const el = refs.current[value];
    setDrop(el ? { x: el.offsetLeft, w: el.offsetWidth } : null);
  }, [value]);
  useEffect(() => {
    const on = () => {
      const el = refs.current[value];
      if (el) setDrop({ x: el.offsetLeft, w: el.offsetWidth });
    };
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, [value]);

  return (
    <div className={cn("relative inline-flex items-center gap-1 rounded-lg bg-secondary/50 p-1", className)}>
      <span aria-hidden className="flow-droplet" style={drop ? { width: drop.w, transform: `translateX(${drop.x}px)` } : { opacity: 0 }} />
      {items.map((it) => (
        <button
          key={it.id}
          ref={(el) => { refs.current[it.id] = el; }}
          onClick={() => onChange(it.id)}
          className={cn(
            "relative z-[1] whitespace-nowrap px-3 py-1 text-xs font-medium transition-colors",
            value === it.id ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground",
            itemClassName,
          )}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}
'''
with open("client/src/components/ui/flow-tabs.tsx", "w") as fh:
    fh.write(FLOW)
print("flow-tabs OK")

# ================= Dashboard =================
def dash(s):
    if "FlowGroup" in s:
        return s  # already applied
    if "FlowGroup" not in s:
        s = s.replace('import { useTrades, useGlobalStats, useSyncUserStats, StatsPeriod } from "@/hooks/use-trades";',
                      'import { useTrades, useGlobalStats, useSyncUserStats, StatsPeriod } from "@/hooks/use-trades";\nimport { FlowGroup } from "@/components/ui/flow-tabs";', 1)
    # calendar fills: soften (task 7)
    s = s.replace('const calProfitCell = "cal-day border border-[#22c55e] bg-[#0f3320]";',
                  'const calProfitCell = "cal-day border border-[#22c55e] bg-[#0f3320]/55";', 1)
    s = s.replace('const calLossCell = "cal-day border border-[#ef4444] bg-[#431416]";',
                  'const calLossCell = "cal-day border border-[#ef4444] bg-[#431416]/55";', 1)
    # today dot (weekly) + phone dot removal (task 8)
    s = s.replace('''                          {todayDate && (
                            <span className="w-1 h-1 rounded-full bg-primary" />
                          )}''', "", 1)
    s = s.replace('''                          {todayDate && !hasTrades && (
                            <span className="mt-auto mb-1 h-1 w-1 rounded-full bg-primary" />
                          )}''', "", 1)
    # cal-today outline off (task 8: the white marker is not needed)
    s = s.replace(',\n                          todayDate && "cal-today"\n', "\n", 1)
    s = s.replace(',\n                            todayDate && "cal-today"\n', "\n", 1)
    s = s.replace(',\n                              todayDate && "cal-today"\n', "\n", 1)
    s = s.replace('''                              : "border border-border/20",
                          todayDate && "cal-today"
                        )}>''', '''                              : "border border-border/20"
                        )}>''', 1)
    # ALL/FOREX/CRYPTO -> FlowGroup (flows like the market tabs)
    old = '''          <Tabs defaultValue="ALL" onValueChange={setCategory} className="shrink-0 md:w-auto">
            <TabsList className="p253-press glass-panel border-border/50 origin-right scale-[0.85] sm:scale-100">
              <TabsTrigger value="ALL">ALL</TabsTrigger>
              <TabsTrigger value="FOREX">FOREX</TabsTrigger>
              <TabsTrigger value="CRYPTO">CRYPTO</TabsTrigger>
            </TabsList>
          </Tabs>'''
    assert old in s, "category tabs"
    s = s.replace(old, '''          {/* P260 — flowing droplet group */}
          <FlowGroup
            className="origin-right scale-[0.85] sm:scale-100"
            items={[{ id: "ALL", label: "ALL" }, { id: "FOREX", label: "FOREX" }, { id: "CRYPTO", label: "CRYPTO" }]}
            value={category as "ALL" | "FOREX" | "CRYPTO"}
            onChange={(v) => setCategory(v)}
          />''', 1)
    # Monthly/Weekly -> FlowGroup
    old = '''              <div className="flex gap-1 bg-secondary/50 rounded-lg p-1">
                <button
                  onClick={() => setCalendarView("monthly")}
                  className={cn(
                    "px-3 py-1 text-xs rounded-md transition-all font-medium",
                    calendarView === "monthly"
                      ? "bg-primary text-primary-foreground shadow"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                   {t("monthlyView")}
                </button>
                <button
                  onClick={() => setCalendarView("weekly")}
                  className={cn(
                    "px-3 py-1 text-xs rounded-md transition-all font-medium",
                    calendarView === "weekly"
                      ? "bg-primary text-primary-foreground shadow"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                   {t("weeklyView")}
                </button>
              </div>'''
    assert old in s, "calendar view"
    s = s.replace(old, '''              <FlowGroup
                items={[{ id: "monthly", label: t("monthlyView") }, { id: "weekly", label: t("weeklyView") }]}
                value={calendarView}
                onChange={(v) => setCalendarView(v)}
              />''', 1)
    # PERIODS pills -> FlowGroup
    i = s.index('''                  <div className="flex flex-nowrap gap-1 overflow-x-auto rounded-lg bg-secondary/60 p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:flex-wrap sm:overflow-x-visible">''')
    j = s.index("</div>", s.index("{label}", i)) + len("</div>")
    block = s[i:j]
    m = re.search(r"\{PERIODS\.map\(\(\{ key, label \}\) => \([\s\S]*?\)\)\}", block)
    assert m, "periods block"
    new_block = block.replace(m.group(0), '''<FlowGroup
                      className="bg-secondary/60 sm:flex-wrap"
                      items={PERIODS.map(({ key, label }) => ({ id: key, label }))}
                      value={statsPeriod}
                      onChange={(v) => setStatsPeriod(v)}
                      itemClassName="px-2 sm:px-2.5 sm:text-xs text-[11px]"
                    />''')
    s = s[:i] + new_block + s[j:]
    return s

edit("client/src/pages/Dashboard.tsx", dash)

# ================= TerminalShell: glass hooks =================
def shell(s):
    s = s.replace('<div style={{ height: shell.bottom }} className="min-h-0 shrink-0 overflow-hidden rounded-lg border border-slate-800">',
                  '<div data-tg="panel" style={{ height: shell.bottom }} className="min-h-0 shrink-0 overflow-hidden rounded-lg border border-slate-800">', 1)
    s = s.replace('<div style={{ width: shell.right }} className="min-h-0 shrink-0 overflow-hidden rounded-lg border border-slate-800 bg-[#0b1220]">',
                  '<div data-tg="panel" style={{ width: shell.right }} className="min-h-0 shrink-0 overflow-hidden rounded-lg border border-slate-800 bg-[#0b1220]">', 1)
    s = s.replace('<div className="flex w-10 shrink-0 flex-col items-center gap-0.5 border-l border-slate-800 bg-[#0b1220] py-1.5">',
                  '<div data-tg="rail" className="flex w-10 shrink-0 flex-col items-center gap-0.5 border-l border-slate-800 bg-[#0b1220] py-1.5">', 1)
    # left side panel (watchlist etc.) — the first border-slate-800 container before center
    m = re.search(r'<div([^>]*)className="min-h-0 w-\[var\(--left[^"]*\)"', s)
    if not m:
        m2 = re.search(r'<div([^>]*)className="([^"]*border-r border-slate-800[^"]*)"', s)
        if m2:
            s = s.replace(m2.group(0), m2.group(0).replace("<div", '<div data-tg="panel"', 1), 1)
    n = s.count('data-tg=')
    print("  shell data-tg:", n)
    return s

edit("client/src/components/terminal/TerminalShell.tsx", shell)

# ================= NewsPage: smaller bar (task 3) =================
def news(s):
    s = s.replace('className="news-glass-bar relative flex gap-1 overflow-x-auto rounded-[36px] p-[7px]"',
                  'className="news-glass-bar relative flex gap-1 overflow-x-auto rounded-[28px] p-[5px]"', 1)
    s = s.replace('"flex h-[52px] min-w-fit shrink-0 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-[26px] text-[13px] font-bold text-white transition-colors"',
                  '"flex h-[36px] min-w-fit shrink-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[18px] px-3 text-xs font-bold text-white transition-colors"', 1)
    s = s.replace('<span className="h-8 w-8 shrink-0 overflow-hidden rounded-full">{SYMBOL_ICONS[sym]}</span>',
                  '<span className="h-[22px] w-[22px] shrink-0 overflow-hidden rounded-full">{SYMBOL_ICONS[sym]}</span>', 1)
    s = s.replace('className="h-8 w-8" aria-hidden', 'className="h-[22px] w-[22px]" aria-hidden')
    return s

edit("client/src/pages/NewsPage.tsx", news)

# ================= InventoryPage: dim only when data loaded (task 5) =================
def inv(s):
    if "inventory && count === 0" in s:
        return s  # applied
    old = '''                className={count === 0 ? "opacity-45 grayscale" : undefined}'''
    assert old in s, "inv dim"
    s = s.replace(old, '''                className={inventory && count === 0 ? "opacity-45 grayscale" : undefined}''')
    return s

edit("client/src/pages/InventoryPage.tsx", inv)

# ================= RewardsPage =================
def rewards(s):
    # VIP claim: full-width solid/dim green button, ALWAYS rendered (covers card bottom)
    old = '''                  {!claimedToday && (
                    <Button
                      size="lg"
                      className="w-full rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 font-semibold text-black hover:from-emerald-400 hover:to-teal-300"
                      disabled={claimMutation.isPending}
                      onClick={() => claimMutation.mutate()}
                    >
                      {claimMutation.isPending ? t("claiming") : <><Crown className="mr-2 h-5 w-5" />{t("claimReward")}</>}
                    </Button>
                  )}'''
    assert old in s, "vip button"
    s = s.replace(old, '''                  {/* P260 — full-width claim button (claimed = dim green, not clickable) */}
                  <Button
                    size="lg"
                    className={cn("w-full justify-center rounded-xl font-semibold",
                      claimedToday
                        ? "cursor-default border border-emerald-500/50 bg-emerald-500/10 text-emerald-300"
                        : "bg-emerald-500 text-black hover:bg-emerald-400")}
                    disabled={claimedToday || claimMutation.isPending}
                    onClick={() => claimMutation.mutate()}
                  >
                    {claimedToday ? (
                      <><BadgeCheck className="mr-2 h-5 w-5" />{t("claimedToday")}</>
                    ) : claimMutation.isPending ? (
                      t("claiming")
                    ) : (
                      <><Crown className="mr-2 h-5 w-5" />{t("claimReward")}</>
                    )}
                  </Button>''', 1)
    # remove the old compact claimed chip if present
    m = re.search(r'\n\s*\{/\* Phase 35: compact claimed chip[^{}]*\{\}\}\s*\n\s*<Button[\s\S]{0,700}?</Button>\s*\)', s)
    if m and "Claimed today" not in m.group(0):
        pass  # safety: only structural removal below
    # helper text only when NOT claimed
    s = s.replace('''        <p className="mt-3 text-center text-xs text-muted-foreground">{t("vipRewardNote")}</p>''',
                  '''        {!claimedToday && (
          <p className="mt-3 text-center text-xs text-muted-foreground">{t("vipRewardNote")}</p>
        )}''', 1)
    # single collection: drop the Tabs shell + gold/trading contents
    i = s.index('      {/* Fragment collections — tabbed like the Inventory page (P40) */}')
    j = s.index('<TabsContent value="inspire"')
    s = s[:i] + '''      {/* P260 — ONE fragment collection (5k$); gold/trading tabs removed */}
      <Card className="glass-panel border-border/50">
''' + s[j:]
    # remove </TabsContent> + gold/trading TabsContent blocks + </Tabs>
    k = s.index('</TabsContent>', j)
    s = s[:k] + s[k + len('</TabsContent>'):]
    m = re.search(r'\s*<TabsContent value="gold"[^>]*>[\s\S]*?</TabsContent>', s)
    assert m, "gold tab"
    s = s[:m.start()] + s[m.end():]
    m = re.search(r'\s*<TabsContent value="trading"[^>]*>[\s\S]*?</TabsContent>', s)
    assert m, "trading tab"
    s = s[:m.start()] + s[m.end():]
    s = s.replace('      </Tabs>\n', '', 1)
    # combine button to the TOP of the card content
    i = s.index('          <div className="flex flex-col items-center gap-2">\n            <Button\n              size="lg"\n              className="w-full max-w-md rounded-xl bg-amber-500')
    j = s.index('</div>', s.index('missingFragmentsHint', i)) + len('</div>')
    combine_block = s[i:j]
    s = s[:i] + s[j:]
    # place right after the CardContent opening of the inspire card
    m = re.search(r'(<Card className="glass-panel border-border/50">[\s\S]*?<CardContent className="space-y-5">)', s)
    assert m, "card content"
    s = s.replace(m.group(1), m.group(1) + "\n" + combine_block, 1)
    # tighten: combine first, then grid
    return s

edit("client/src/pages/RewardsPage.tsx", rewards)
