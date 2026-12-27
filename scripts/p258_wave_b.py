#!/usr/bin/env python3
"""P258 wave B: calendar day colors + yellow-dot removal (tasks 3+4),
Liquid Glass dashboard theme (15), Fragment dim fix (16), VIP claim button (17)."""
import re

def edit(path, fn):
    s = open(path).read()
    s2 = fn(s)  # transform BEFORE opening for write (truncation-safe)
    with open(path, "w") as fh:
        fh.write(s2)
    print(path, "OK")

# ================= Dashboard.tsx: calendar recolor =================
def dash(s):
    # 1. drop theme-dependent color vars
    old = '''  const { theme } = useTheme();
  const redAccentTheme = theme === "f1" || theme === "vader";
  const calProfitText = redAccentTheme ? "text-success" : "text-primary";
  const calProfitBorder = redAccentTheme
    ? "border-[1.5px] border-success/80 shadow-[0_0_8px_rgba(34,197,94,0.25)]"
    : "border-[1.5px] border-primary/80 shadow-[0_0_8px_hsl(var(--primary)/0.3)]";
  const calProfitBorderLg = redAccentTheme
    ? "border-[1.5px] border-success/80 shadow-[0_0_10px_rgba(34,197,94,0.3)]"
    : "border-[1.5px] border-primary/80 shadow-[0_0_10px_hsl(var(--primary)/0.35)]";'''
    assert old in s, "cal vars"
    s = s.replace(old, '''  /* P259 — fixed calendar day colors (owner spec): opaque fills, 1px solid
     borders, bold colored PnL, white day numbers — same in every theme */
  const calProfitCell = "cal-day border border-[#22c55e] bg-[#0f3320]";
  const calLossCell = "cal-day border border-[#ef4444] bg-[#431416]";''', 1)

    # 2. weekly cell
    old = '''                        className={cn(
                          "relative h-14 sm:h-24 rounded-lg flex flex-col items-center justify-start p-1.5 sm:p-2 transition-all text-left",
                          isSelected && "ring-2 ring-primary ring-offset-1 ring-offset-background",
                          todayDate && !isSelected && "bg-accent/60",
                          hasTrades && dayPnL > 0
                            ? calProfitBorder
                            : hasTrades && dayPnL < 0
                              ? "border-[1.5px] border-destructive/80 shadow-[0_0_8px_rgba(239,68,68,0.25)]"
                              : "border border-border/30 hover:border-border/60"
                        )}'''
    assert old in s, "weekly cell"
    s = s.replace(old, '''                        className={cn(
                          "relative h-14 sm:h-24 rounded-lg flex flex-col items-center justify-start p-1.5 sm:p-2 transition-all text-left",
                          isSelected && "ring-2 ring-primary ring-offset-1 ring-offset-background",
                          hasTrades && dayPnL > 0
                            ? calProfitCell
                            : hasTrades && dayPnL < 0
                              ? calLossCell
                              : "border border-border/30 hover:border-border/60",
                          todayDate && "cal-today"
                        )}''', 1)

    # weekly day number: white on colored cells
    old = '''                          <span className={cn(
                            "text-[10px] font-medium",
                            todayDate ? "text-primary" : "text-muted-foreground"
                          )}>
                            {format(date, "d")}
                          </span>
                          {todayDate && (
                            <span className="w-1 h-1 rounded-full bg-primary" />
                          )}'''
    assert old in s, "weekly daynum"
    s = s.replace(old, '''                          <span className={cn(
                            "text-[10px] font-medium",
                            hasTrades ? "font-semibold text-white" : todayDate ? "text-primary" : "text-muted-foreground"
                          )}>
                            {format(date, "d")}
                          </span>
                          {todayDate && (
                            <span className="w-1 h-1 rounded-full bg-primary" />
                          )}''', 1)

    # weekly PnL text: fixed colors, bold
    old = '''                            "flex flex-1 items-end justify-center pb-0.5 text-[11px] sm:text-[13px] font-medium leading-none tracking-tight tabular-nums",
                            dayPnL > 0 ? calProfitText : dayPnL < 0 ? "text-destructive" : "text-muted-foreground"
                          )}>
                            {dayPnL > 0 ? "+" : ""}{dayPnL.toFixed(0)}$'''
    assert old in s, "weekly pnl"
    s = s.replace(old, '''                            "flex flex-1 items-end justify-center pb-0.5 text-[11px] sm:text-[13px] font-bold leading-none tracking-tight tabular-nums",
                            dayPnL > 0 ? "text-[#4ade80]" : dayPnL < 0 ? "text-[#fca5a5]" : "text-muted-foreground"
                          )}>
                            {dayPnL > 0 ? "+" : ""}{dayPnL.toFixed(0)}$''', 1)

    # weekly source dots: drop the yellow (prop) dots — task 3
    old = '''                          <span className="pb-1"><SourceDots sources={dayTrades.map(t => tradeSource(t))} /></span>'''
    assert old in s, "weekly dots"
    s = s.replace(old, '''                          <span className="pb-1"><SourceDots sources={dayTrades.map(t => tradeSource(t)).filter(src => src !== "prop")} /></span>''', 1)

    # 3. phone month cells
    old = '''                            "relative flex h-14 flex-col items-center justify-start rounded-lg border p-1 transition-all",
                            isSelected && "ring-2 ring-primary ring-offset-1 ring-offset-background",
                            todayDate && !isSelected && "bg-accent/60",
                            hasTrades && dayPnL > 0
                              ? calProfitBorder
                              : hasTrades && dayPnL < 0
                                ? "border-[1.5px] border-destructive/80 shadow-[0_0_8px_rgba(239,68,68,0.25)]"
                                : "border-border/30 hover:border-border/60"'''
    assert old in s, "phone cell"
    s = s.replace(old, '''                            "relative flex h-14 flex-col items-center justify-start rounded-lg border p-1 transition-all",
                            isSelected && "ring-2 ring-primary ring-offset-1 ring-offset-background",
                            hasTrades && dayPnL > 0
                              ? calProfitCell
                              : hasTrades && dayPnL < 0
                                ? calLossCell
                                : "border-border/30 hover:border-border/60",
                            todayDate && "cal-today"''', 1)
    old = '''                          <span className={cn(
                            "text-[10px] font-medium",
                            todayDate ? "text-primary" : "text-muted-foreground"
                          )}>
                            {format(date, "d")}
                          </span>
                          {hasTrades && (
                            <span className={cn(
                              "compactPnl mt-auto w-full truncate text-center text-[10px] font-medium leading-none tabular-nums",
                              dayPnL > 0 ? calProfitText : dayPnL < 0 ? "text-destructive" : "text-muted-foreground"
                            )}>'''
    assert old in s, "phone daynum"
    s = s.replace(old, '''                          <span className={cn(
                            "text-[10px] font-medium",
                            hasTrades ? "font-semibold text-white" : todayDate ? "text-primary" : "text-muted-foreground"
                          )}>
                            {format(date, "d")}
                          </span>
                          {hasTrades && (
                            <span className={cn(
                              "compactPnl mt-auto w-full truncate text-center text-[10px] font-bold leading-none tabular-nums",
                              dayPnL > 0 ? "text-[#4ade80]" : dayPnL < 0 ? "text-[#fca5a5]" : "text-muted-foreground"
                            )}>''', 1)

    # 4. desktop monthly: today bg off, outside no fade
    s = s.replace('day_today: "bg-accent text-accent-foreground",',
                  'day_today: "", /* P259 — white outline comes from .cal-today */', 1)
    s = s.replace('day_outside: "text-muted-foreground opacity-50",',
                  'day_outside: "text-muted-foreground/70", /* no opacity: outside days with trades stay vivid/opaque */', 1)

    # DayContent recolor
    old = '''                    DayContent: ({ date }) => {
                      const dayTrades = filteredTrades.filter(t => isSameDay(new Date(t.timestamp), date));
                      const dayPnL = dayTrades.reduce((acc, t) => acc + t.profit, 0);
                      const hasTrades = dayTrades.length > 0;
  
                      return (
                        <div className={cn(
                          "flex flex-col items-center justify-start h-full w-full py-1 rounded-md transition-colors relative",
                          hasTrades && dayPnL > 0
                            ? calProfitBorderLg
                            : hasTrades && dayPnL < 0
                              ? "border-[1.5px] border-destructive/80 shadow-[0_0_10px_rgba(239,68,68,0.3)]"
                              : "border border-border/20"
                        )}>
                          <span className="font-medium text-[10px] sm:text-sm">{format(date, "d")}</span>
                          {hasTrades && (
                            <span className={cn(
                              "flex w-full min-w-0 flex-1 items-end justify-center overflow-hidden px-0.5 pb-0.5 text-[9px] sm:text-[13px] font-medium leading-none tracking-tight tabular-nums",
                              dayPnL > 0 ? calProfitText : dayPnL < 0 ? "text-destructive" : "text-muted-foreground"
                            )}>
                              <span className="sm:hidden">{compactPnl(dayPnL)}</span>
                              <span className="hidden sm:inline">{dayPnL > 0 ? "+" : ""}{dayPnL.toFixed(0)}$</span>
                            </span>
                          )}
                          {hasTrades && (
                            <span className="hidden sm:block absolute bottom-0.5 left-0.5"><SourceDots sources={dayTrades.map(t => tradeSource(t))} /></span>
                          )}
                        </div>
                      );
                    },'''
    assert old in s, "DayContent"
    s = s.replace(old, '''                    DayContent: ({ date }) => {
                      const dayTrades = filteredTrades.filter(t => isSameDay(new Date(t.timestamp), date));
                      const dayPnL = dayTrades.reduce((acc, t) => acc + t.profit, 0);
                      const hasTrades = dayTrades.length > 0;
                      const todayDate = isToday(date);
  
                      return (
                        <div className={cn(
                          "flex flex-col items-center justify-start h-full w-full py-1 rounded-md transition-colors relative",
                          hasTrades && dayPnL > 0
                            ? calProfitCell
                            : hasTrades && dayPnL < 0
                              ? calLossCell
                              : "border border-border/20",
                          todayDate && "cal-today"
                        )}>
                          <span className={cn(
                            "font-medium text-[10px] sm:text-sm",
                            hasTrades && "font-semibold text-white"
                          )}>{format(date, "d")}</span>
                          {hasTrades && (
                            <span className={cn(
                              "flex w-full min-w-0 flex-1 items-end justify-center overflow-hidden px-0.5 pb-0.5 text-[9px] sm:text-[13px] font-bold leading-none tracking-tight tabular-nums",
                              dayPnL > 0 ? "text-[#4ade80]" : dayPnL < 0 ? "text-[#fca5a5]" : "text-muted-foreground"
                            )}>
                              <span className="sm:hidden">{compactPnl(dayPnL)}</span>
                              <span className="hidden sm:inline">{dayPnL > 0 ? "+" : ""}{dayPnL.toFixed(0)}$</span>
                            </span>
                          )}
                          {hasTrades && (
                            <span className="hidden sm:block absolute bottom-0.5 left-0.5"><SourceDots sources={dayTrades.map(t => tradeSource(t)).filter(src => src !== "prop")} /></span>
                          )}
                        </div>
                      );
                    },''', 1)
    return s

edit("client/src/pages/Dashboard.tsx", dash)

# ================= RewardsPage.tsx: fragment dim fix + VIP button =================
def rewards(s):
    # 16: dim only when inventory data is actually loaded
    old = '''                  className={count === 0 ? "opacity-45 grayscale" : undefined}'''
    assert s.count(old) >= 1
    s = s.replace(old, '''                  className={inventory && count === 0 ? "opacity-45 grayscale" : undefined}''')
    # (gold/trading tabs use their own lists — same guard via inventory too)
    s = s.replace('className={countGold === 0 ? "opacity-45 grayscale" : undefined}',
                  'className={inventory && countGold === 0 ? "opacity-45 grayscale" : undefined}')
    s = s.replace('className={countTrading === 0 ? "opacity-45 grayscale" : undefined}',
                  'className={inventory && countTrading === 0 ? "opacity-45 grayscale" : undefined}')

    # 17: VIP claim button — full width, solid/dim green, centered, no helper text
    old = '''      {!claimedToday && (
        <Button size="lg"
          className="w-full rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 font-semibold text-black hover:from-emerald-400 hover:to-teal-300"
          disabled={claimMutation.isPending}
          onClick={() => claimMutation.mutate()}>
          {claimMutation.isPending ? t("claiming") : <><Crown className="mr-2 h-5 w-5" />{t("claimReward")}</>}
        </Button>
      )}'''
    if old in s:
        s = s.replace(old, '''      {/* P259 — VIP claim: full card width like the Daily button; solid green
          when claimable, dim green + green border once claimed (not clickable) */}
      <Button size="lg"
        className={cn("w-full justify-center rounded-xl font-semibold",
          claimedToday
            ? "cursor-default border border-emerald-500/50 bg-emerald-500/10 text-emerald-300"
            : "bg-emerald-500 text-black hover:bg-emerald-400")}
        disabled={claimedToday || claimMutation.isPending}
        onClick={() => claimMutation.mutate()}>
        {claimedToday ? (
          <><BadgeCheck className="mr-2 h-5 w-5" />{t("claimedToday")}</>
        ) : claimMutation.isPending ? (
          t("claiming")
        ) : (
          <><Crown className="mr-2 h-5 w-5" />{t("claimReward")}</>
        )}
      </Button>''', 1)

    # helper text: never show the "come back tomorrow" sentence under VIP
    old = '''      <p className="mt-3 text-center text-xs text-muted-foreground">
        {claimedToday ? t("dailyComeBackTomorrow") : t("vipRewardNote")}
      </p>'''
    if old not in s:
        # flexible match
        m = re.search(r'<p[^>]*>\s*\{claimedToday \? t\("dailyComeBackTomorrow"\) : t\("vipRewardNote"\)\}\s*</p>', s)
        assert m, "vip helper text"
        s = s[:m.start()] + '{!claimedToday && (\n        <p className="mt-3 text-center text-xs text-muted-foreground">{t("vipRewardNote")}</p>\n      )}' + s[m.end():]
    else:
        s = s.replace(old, '''      {!claimedToday && (
        <p className="mt-3 text-center text-xs text-muted-foreground">{t("vipRewardNote")}</p>
      )}''', 1)
    return s

edit("client/src/pages/RewardsPage.tsx", rewards)

# ================= theme-context.tsx: add liquid-glass theme =================
def theme_ctx(s):
    s = s.replace('"rainy-city", "fallen-knight-hd"] as const;',
                  '"rainy-city", "fallen-knight-hd", "liquid-glass"] as const;', 1)
    s = s.replace('export const FREE_THEMES: readonly Theme[] = ["dark", "light", "ocean", "forest", "vader", "snow"];',
                  'export const FREE_THEMES: readonly Theme[] = ["dark", "light", "ocean", "forest", "vader", "snow", "liquid-glass"];', 1)
    s = s.replace('  dark: "Dark",', '  dark: "Dark",\n  "liquid-glass": "Liquid Glass",', 1)
    s = s.replace('"fallen-knight-hd": "#120c0a" }',
                  '"fallen-knight-hd": "#120c0a", "liquid-glass": "#09090b" }', 1)
    assert '"liquid-glass"' in s
    return s

edit("client/src/lib/theme-context.tsx", theme_ctx)

# ================= Navbar quick themes =================
def navbar(s):
    old = 'const QUICK_THEMES: Theme[] = ["dark", "light", "ocean", "forest", "vader", "snow"];'
    assert old in s, "quick themes"
    s = s.replace(old, 'const QUICK_THEMES: Theme[] = ["dark", "liquid-glass", "ocean", "forest", "vader", "snow"];', 1)
    return s

edit("client/src/components/layout/Navbar.tsx", navbar)

# ================= index.css: calendar classes + liquid-glass theme =================
s = open("client/src/index.css").read()
CSS = '''

/* ================= P259 — Trade Calendar fixed day colors ================= */
.cal-day {
  transition: filter 0.15s ease;
}
.cal-day:hover {
  filter: brightness(1.15);
}
.cal-today {
  outline: 3px solid #ffffff;
  outline-offset: 1px;
}

/* ================= P259 — "Liquid Glass" dashboard theme =================
   Water-drop panels faked with gradients + shadows only (no backdrop-filter
   on large surfaces), static glows, transform/opacity animations. */
[data-theme="liquid-glass"] {
  color-scheme: dark;
}
[data-theme="liquid-glass"] body {
  background: #09090b;
}
[data-theme="liquid-glass"] body::before {
  content: "";
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  background:
    radial-gradient(58% 48% at 10% 6%, rgba(127, 29, 29, 0.30), transparent 62%),
    radial-gradient(55% 45% at 90% 94%, rgba(82, 82, 91, 0.32), transparent 60%);
}
[data-theme="liquid-glass"] .glass-panel,
[data-theme="liquid-glass"] .bg-card {
  border-radius: 30px;
  border-color: rgba(255, 255, 255, 0.27);
  background:
    radial-gradient(ellipse 40% 18% at 22% 6%, rgba(255, 255, 255, 0.33), transparent 70%),
    rgba(255, 255, 255, 0.04);
  box-shadow:
    inset 0 3px 8px rgba(255, 255, 255, 0.27),
    inset 0 -8px 16px rgba(255, 255, 255, 0.10),
    0 12px 24px rgba(0, 0, 0, 0.66);
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
}
[data-theme="liquid-glass"] [data-state="active"] {
  background:
    radial-gradient(ellipse 70% 55% at 50% 0%, rgba(255, 255, 255, 0.60), rgba(255, 255, 255, 0.16) 48%, rgba(255, 255, 255, 0.05) 100%);
  border: 1px solid rgba(255, 255, 255, 0.45);
  box-shadow:
    inset 0 2px 3px rgba(255, 255, 255, 0.55),
    inset 0 -3px 8px rgba(255, 255, 255, 0.14),
    0 6px 18px rgba(0, 0, 0, 0.45);
  transition: transform 0.35s cubic-bezier(0.34, 1.3, 0.64, 1);
}
@media (prefers-reduced-motion: reduce) {
  [data-theme="liquid-glass"] [data-state="active"] {
    transition: none;
  }
}
'''
if ".cal-day" not in s:
    s += CSS
    open("client/src/index.css", "w").write(s)
    print("index.css OK")
