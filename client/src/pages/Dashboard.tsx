import { StatsCards } from "@/components/dashboard/StatsCards";
import { TradeTable } from "@/components/trades/TradeTable";
import { AddTradeDialog } from "@/components/trades/AddTradeDialog";
import { DailyPnLChart } from "@/components/dashboard/DailyPnLChart";
import { DayScreenshotDialog } from "@/components/dashboard/DayScreenshotDialog";
import { Leaderboard } from "@/components/dashboard/Leaderboard";
import { SessionTracker } from "@/components/dashboard/SessionTracker";
import { TraderLevelCard } from "@/components/dashboard/TraderLevelCard";
import { PrestigeUnlockWatcher } from "@/components/prestige/PrestigeUnlock";
import PayoutCounter from "@/components/PayoutCounter";
import { useState, useEffect } from "react";
import { Calendar } from "@/components/ui/calendar";
import { useTheme } from "@/lib/theme-context";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useTrades, useGlobalStats, useSyncUserStats, StatsPeriod } from "@/hooks/use-trades";
import { computeSourceStats, sourceFilterPredicate, tradeSource, type JournalSourceStats } from "@/lib/trade-source";
import { SourceDots } from "@/components/trades/SourceBadge";
import {
  startOfWeek, endOfWeek, startOfMonth, endOfMonth,
  isWithinInterval, isSameDay, format, addDays, isToday,
  eachDayOfInterval, addMonths, isSameMonth, isSameYear
} from "date-fns";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Camera, ChevronLeft, ChevronRight, Globe, Plus, TrendingUp, Users } from "lucide-react";
import { useLanguage } from "@/lib/language-context";
import { scheduleChartWarmup } from "@/lib/chart-warmup";
import { useDeferredMount, DeferredSlot } from "@/lib/use-deferred-mount";

type CalendarView = "monthly" | "weekly";

// rotating motivational quotes for the Overview header (30 items, 20s each)
const MOTIVATIONAL_QUOTES: string[] = [
  "Waiting for the right time is just another way of wasting time",
  "Plan the trade. Trade the plan.",
  "Cut your losses fast and let your winners run",
  "The market is always right",
  "Discipline beats motivation every single day",
  "Small losses are tuition. Big losses are failure.",
  "Trade what you see, not what you feel",
  "Protect your capital first, profits second",
  "Consistency compounds. Chasing does not.",
  "A good trade can lose money. A bad trade can make it.",
  "The best trade is often the one you don't take",
  "Patience pays. Impulse costs.",
  "Your edge means nothing without risk management",
  "Focus on the process and the profits will follow",
  "Every chart tells a story — learn to read it",
  "Control your risk or the market will control you",
  "Trade less, win more",
  "The trend is your friend until the end when it bends",
  "Amateurs want to be right. Professionals want to make money.",
  "No plan, no trade",
  "Losses are part of the business — manage them, don't fear them",
  "Don't average down into a losing trade",
  "Journal every trade or repeat every mistake",
  "Boredom is expensive in the markets",
  "Survival first, profits second",
  "Overtrading is the fastest way to an empty account",
  "Master yourself before you master the market",
  "Trade the setup, not the outcome",
  "One good trade a day keeps the margin call away",
  "The market opens every day — so does a new chance",
];

function RotatingQuote() {
  const [idx, setIdx] = useState(() => Math.floor(Math.random() * MOTIVATIONAL_QUOTES.length));
  useEffect(() => {
    const id = setInterval(() => setIdx((i) => (i + 1) % MOTIVATIONAL_QUOTES.length), 20000);
    return () => clearInterval(id);
  }, []);
  const quote = MOTIVATIONAL_QUOTES[idx];
  return (
    // P174 (owner) — one flat full-width line (never the old narrow wrapped
    // column); the longest quotes end in an ellipsis, the full text rides on
    // the title attribute
    <p key={idx} title={quote} className="mt-0.5 w-full animate-in fade-in truncate duration-700 text-sm font-medium italic text-primary/80 font-display sm:text-sm">
      "{quote}"
    </p>
  );
}

const EMOTION_MAP: Record<string, string> = {
  happy: ":)",
  neutral: ":|",
  sad: ":(",
};

const EMOTION_COLOR: Record<string, string> = {
  happy: "text-success",
  neutral: "text-yellow-500",
  sad: "text-destructive",
};

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default function Dashboard() {
  const { t } = useLanguage();
  // P223 (owner) — the TRADE CALENDAR paints PROFIT in the dashboard theme's
  // own accent color; losses stay RED in every theme. Only the two
  // red-accented themes (f1 = Formula 1, vader = the Skywalker-saga theme)
  // keep GREEN profits — their accent would read as a loss.
  const { theme } = useTheme();
  const redAccentTheme = theme === "f1" || theme === "vader";
  const calProfitText = redAccentTheme ? "text-success" : "text-primary";
  const calProfitBorder = redAccentTheme
    ? "border-[1.5px] border-success/80 shadow-[0_0_8px_rgba(34,197,94,0.25)]"
    : "border-[1.5px] border-primary/80 shadow-[0_0_8px_hsl(var(--primary)/0.3)]";
  const calProfitBorderLg = redAccentTheme
    ? "border-[1.5px] border-success/80 shadow-[0_0_10px_rgba(34,197,94,0.3)]"
    : "border-[1.5px] border-primary/80 shadow-[0_0_10px_hsl(var(--primary)/0.35)]";
  // P75 — warm the chart data pipeline while the user is on the dashboard:
  // after a short idle, loadFeed the last symbol/timeframe so terminal entry
  // paints instantly, even in a completely fresh browser session
  useEffect(() => { scheduleChartWarmup(); }, []);
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(new Date());
  const [category, setCategory] = useState<string>("ALL");
  // Phase 57 — unified journal source filter (all / prop / external / manual / broker:NAME)
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [calendarView, setCalendarView] = useState<CalendarView>("monthly");
  // P166 — below-the-fold heavy widgets mount on the first idle slice AFTER
  // the route wrapper finishes animating; the enter animation runs on a light
  // tree and the open no longer stutters (their slots hold fixed heights).
  const deferHeavy = useDeferredMount();
  const [screenshotDate, setScreenshotDate] = useState<Date | null>(null);
  const [weekOffset, setWeekOffset] = useState(0);
  // P185 R2 (owner) — PHONE compact month grid: 6 columns across, ~5 rows
  // down (the 7-col react-day-picker table is desktop-only now). Own month
  // cursor + nav, kept in sync with the selected day.
  const [gridMonth, setGridMonth] = useState<Date>(startOfMonth(new Date()));
  const [statsPeriod, setStatsPeriod] = useState<StatsPeriod>("allTime");
  const { data: trades } = useTrades();
  const { data: globalStats } = useGlobalStats(statsPeriod);
  const syncStats = useSyncUserStats(trades);

  // Har safar tradelar yuklanganida user statistikasini siteStats/users ga yoz
  useEffect(() => {
    if (trades && trades.length >= 0) {
      syncStats.mutate();
    }
  }, [trades?.length]);

  const filteredTrades = (trades?.filter(t => category === "ALL" || t.category === category) || [])
    .filter(sourceFilterPredicate(sourceFilter));
  const sourceStats: JournalSourceStats = computeSourceStats(trades || []);

  const weeklyTrades = filteredTrades.filter(t =>
    isWithinInterval(new Date(t.timestamp), {
      start: startOfWeek(new Date(), { weekStartsOn: 1 }),
      end: endOfWeek(new Date(), { weekStartsOn: 1 })
    })
  );

  const monthlyTrades = filteredTrades.filter(t =>
    isWithinInterval(new Date(t.timestamp), {
      start: startOfMonth(new Date()),
      end: endOfMonth(new Date())
    })
  );

  const weeklyPnL = weeklyTrades.reduce((acc, t) => acc + t.profit, 0);
  const monthlyPnL = monthlyTrades.reduce((acc, t) => acc + t.profit, 0);
  // P184 (owner) — phone cells are ~50px wide: "+12 345$" never fits and the
  // value clipped to nothing ("profit/loss numbers invisible"). Compact
  // money keeps every value inside the cell on phones; sm+ keeps the full
  // number via the existing renderer below.
  const compactPnl = (v: number) => {
    const a = Math.abs(v);
    const sign = v > 0 ? "+" : v < 0 ? "-" : "";
    if (a >= 1_000_000) return `${sign}${(a / 1_000_000).toFixed(1)}M$`;
    if (a >= 10_000) return `${sign}${(a / 1_000).toFixed(0)}k$`;
    if (a >= 1_000) return `${sign}${(a / 1_000).toFixed(1)}k$`;
    return `${sign}${a.toFixed(0)}$`;
  };

  const getDayEmotion = (date: Date): string | null => {
    const dayTrades = filteredTrades.filter(t => isSameDay(new Date(t.timestamp), date));
    if (dayTrades.length === 0) return null;
    const withEmotion = dayTrades.filter(t => t.emotion);
    if (withEmotion.length === 0) return null;
    const counts: Record<string, number> = {};
    for (const t of withEmotion) {
      if (t.emotion) counts[t.emotion] = (counts[t.emotion] || 0) + 1;
    }
    return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
  };

  // Weekly view: 7 days starting from Monday of the offset week
  const weekStart = addDays(startOfWeek(new Date(), { weekStartsOn: 1 }), weekOffset * 7);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  const handleDayClick = (date: Date | undefined) => {
    if (!date) return;
    setSelectedDate(date);
    // keep the phone compact grid on the clicked day's month
    setGridMonth(startOfMonth(date));
  };

  // P185 R2 — the phone compact month: the month's own days re-flowed into a
  // 6-column grid (no week alignment, no leading blanks). 30-day months are
  // exactly 5 rows; 31-day months wrap a single cell onto row 6; 28/29 fit 5.
  const phoneMonthDays: Date[] = eachDayOfInterval(
    { start: startOfMonth(gridMonth), end: endOfMonth(gridMonth) },
  );

  return (
    <div className="container mx-auto px-4 py-8 max-w-7xl" id="dashboard-root">
      {/* P77 — the top row is now 4/5 the forex SessionTracker + 1/5 the
          Trader Level card (level number, style name, progress, total XP).
          P181 (owner) — phones get the SAME side-by-side arrangement as
          desktop (tracker 3/5, level 2/5, both compact) instead of stacking
          the tracker above the level card. */}
      {/* P184 (owner) — the lifetime-profit prestige unlock reveal (fires
          once per page load; silent unless a new tier unlocked) */}
      <PrestigeUnlockWatcher />
      {/* P185 R2 (owner) — the tracker stretches slightly MORE to the right
          and the level card shrinks to match (60/40 → 8/12 on phones,
          80/20 → 10/12 on desktop); both cards also lost a little height. */}
      <div className="mb-6 grid grid-cols-12 gap-2 sm:gap-4 items-stretch">
        <div className="min-w-0 col-span-8 lg:col-span-10">
          <SessionTracker />
        </div>
        <div className="min-w-0 col-span-4 lg:col-span-2">
          <TraderLevelCard />
        </div>
      </div>
      {/* P172 (owner) — compact Overview on phones: smaller padding + title,
          and the ALL/FOREX/CRYPTO pills sit INLINE to the right of the title
          instead of a full-width stacked row that ate the first screen.
          P174 (owner) — the motivational quote now spans the FULL row width
          as one flat line under the title/pills row, instead of wrapping
          inside the narrow gap left of the pills. */}
      <div className="mb-8 p-4 sm:p-6 rounded-2xl bg-gradient-to-r from-primary/10 to-transparent border-s-4 border-primary shadow-lg">
        <div className="flex flex-row items-center justify-between gap-3">
          <h2 className="text-2xl sm:text-3xl font-display font-bold text-gradient mb-0.5 leading-tight">{t("overview")}</h2>
          <Tabs defaultValue="ALL" onValueChange={setCategory} className="shrink-0 md:w-auto">
            <TabsList className="glass-panel border-border/50 origin-right scale-[0.85] sm:scale-100">
              <TabsTrigger value="ALL">ALL</TabsTrigger>
              <TabsTrigger value="FOREX">FOREX</TabsTrigger>
              <TabsTrigger value="CRYPTO">CRYPTO</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        {/* motivational quote sits right under the title (subtitle removed to save space) */}
        <RotatingQuote />
      </div>

      <StatsCards category={category} />

      {/* Community stats — P101.3 user request: full width (Top Currencies
          was removed in P101, leaving an empty right half in the old 2-col row).
          P148/P149 — the LIVE PAYOUT TICKER (mechanical digit-cell odometer)
          sits directly next to it. P193 R1 (owner): the counter DROPPED BELOW
          the stats card on smaller laptops — the side-by-side layout now
          starts at `lg` (1024px) instead of `xl` (1280px), with a slightly
          narrower column and a panel font that steps down on those screens
          so the odometer always fits; the stats card is untouched. */}
      <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px] items-stretch">
      <div className="min-w-0">
      {(() => {
        const PERIODS: { key: StatsPeriod; label: string }[] = [
          { key: "daily",   label: t("daily") },
          { key: "weekly",  label: t("weekly") },
          { key: "monthly", label: t("monthly") },
          { key: "yearly",  label: t("yearly") },
          { key: "allTime", label: t("allTime") },
        ];
        return (
          <div>
            <Card className="bg-card/[0.08] border-primary/20">
              <CardHeader className="pb-3 pt-4 px-5">
                {/* P143 — the five period pills sit directly RIGHT of the
                    title (left-aligned wrap row) so the far end of the header
                    stays free for more widgets later */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <div className="flex items-center gap-2 text-primary">
                    <Globe className="w-5 h-5" />
                    <span className="text-sm font-semibold uppercase tracking-wider">{t("communityStats")}</span>
                  </div>
                  {/* Period selector — PHASE 103 (phone): one nowrap swipe
                      strip instead of wrapping onto two rows. PHASE 104 fix:
                      `flex` was missing from the strip (flex-nowrap alone
                      never sets display:flex) so the pills wrapped anyway and
                      "All Time" dropped under "Yearly" — all five pills now
                      share ONE row, All Time right beside Yearly. */}
                  <div className="flex flex-nowrap gap-1 overflow-x-auto rounded-lg bg-secondary/60 p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:flex-wrap sm:overflow-x-visible">
                    {PERIODS.map(({ key, label }) => (
                      <button
                        key={key}
                        onClick={() => setStatsPeriod(key)}
                        className={cn(
                          "shrink-0 whitespace-nowrap px-2 py-1 text-[11px] sm:px-2.5 sm:text-xs rounded-md font-medium transition-all",
                          statsPeriod === key
                            ? "bg-primary text-primary-foreground shadow"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="px-4 pb-3 pt-0 sm:px-5 sm:pb-4">
                {/* PHASE 103 (phone) — the three stats share ONE row in a
                    3-column grid with compact numbers instead of stacking
                    three tall blocks; sm+ keeps the old wide layout. */}
                <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap sm:gap-x-6 sm:gap-y-3">
                  {/* Win Rate */}
                  <div className="flex flex-col">
                    <span className="text-[10px] text-muted-foreground mb-0.5 sm:text-xs">{t("winRate")}</span>
                    <div className="flex items-baseline gap-1.5">
                      <span className={cn(
                        "text-lg font-bold font-number sm:text-2xl",
                        !globalStats || globalStats.totalTrades === 0
                          ? "text-muted-foreground"
                          : parseFloat(globalStats.winRate) >= 50 ? "text-success" : "text-destructive"
                      )}>
                        {globalStats?.winRate ?? "—"}%
                      </span>
                    </div>
                    {/* Win rate bar */}
                    <div className="mt-1 h-1 w-full max-w-28 rounded-full bg-secondary overflow-hidden sm:mt-1.5 sm:h-1.5">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all duration-500",
                          parseFloat(globalStats?.winRate ?? "0") >= 50 ? "bg-success" : "bg-destructive"
                        )}
                        style={{ width: `${globalStats?.winRate ?? 0}%` }}
                      />
                    </div>
                  </div>

                  <div className="hidden w-px bg-border/40 sm:block" />

                  {/* Total Trades — P185 R2 (owner): on phones the win/loss
                      pair sits RIGHT of the number on the SAME row (it used
                      to wrap below and read as two lonely "0" lines); the
                      words stay desktop-only so the row always fits */}
                  <div className="flex flex-col">
                    <span className="text-[10px] text-muted-foreground mb-0.5 sm:text-xs">{t("totalTrades")}</span>
                    <span className="flex items-center gap-2">
                      <span className="text-lg font-bold font-number sm:text-2xl">
                        {globalStats?.totalTrades?.toLocaleString() ?? "—"}
                      </span>
                      <span className="flex flex-nowrap items-center gap-1.5 text-[10px] leading-tight sm:hidden">
                        <span className="whitespace-nowrap font-number text-success">✓ {globalStats?.wins ?? 0}</span>
                        <span className="whitespace-nowrap font-number text-destructive">✗ {globalStats?.losses ?? 0}</span>
                      </span>
                    </span>
                    <div className="mt-1 flex flex-col gap-0.5 text-[10px] leading-tight sm:mt-1.5 sm:flex-row sm:gap-2 sm:text-xs">
                      <span className="hidden text-success font-number sm:inline">✓ {globalStats?.wins ?? 0} {t("wins")}</span>
                      <span className="hidden text-destructive font-number sm:inline">✗ {globalStats?.losses ?? 0} {t("losses")}</span>
                    </div>
                  </div>

                  <div className="hidden w-px bg-border/40 sm:block" />

                  {/* Active Traders */}
                  <div className="flex flex-col">
                    <span className="text-[10px] text-muted-foreground mb-0.5 sm:text-xs">{t("activeTraders")}</span>
                    <div className="flex items-center gap-1">
                      <Users className="h-3.5 w-3.5 text-muted-foreground sm:h-4 sm:w-4" />
                      <span className="text-lg font-bold font-number sm:text-2xl">
                        {globalStats?.totalUsers ?? "—"}
                      </span>
                    </div>
                    <span className="text-[10px] leading-tight text-muted-foreground mt-1 sm:mt-1.5 sm:text-xs truncate">
                       {statsPeriod === "daily"   && t("today")}
                       {statsPeriod === "weekly"  && t("thisWeek")}
                       {statsPeriod === "monthly" && t("thisMonth")}
                       {statsPeriod === "yearly"  && t("thisYear")}
                       {statsPeriod === "allTime" && t("allTimeLower")}
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        );
      })()}
      </div>
      <PayoutCounter variant="panel" />
      </div>

      {/* Calendar — P150 (owner): the same transparent card treatment as the
          Net PnL / Win Rate / Total Trades stat cards (bg-card/[0.08],
          border-border/25) instead of the heavier glass-panel. */}
      <div className="mt-8">
        <Card className="w-full rounded-2xl border border-border/25 bg-card/[0.08] shadow-none">
          <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
             <CardTitle className="text-2xl">{t("tradeCalendar")}</CardTitle>
            <div className="flex items-center gap-4 flex-wrap">
              <div className="flex gap-1 bg-secondary/50 rounded-lg p-1">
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
              </div>
              <div className="flex gap-4">
                <div className="text-right">
                   <p className="text-xs text-muted-foreground">{t("weeklyPnl")}</p>
                  <p className={`text-base font-bold ${weeklyPnL >= 0 ? 'text-success' : 'text-destructive'}`}>
                    {weeklyPnL >= 0 ? '+' : ''}${weeklyPnL.toLocaleString()}
                  </p>
                </div>
                <div className="text-right">
                   <p className="text-xs text-muted-foreground">{t("monthlyPnl")}</p>
                  <p className={`text-base font-bold ${monthlyPnL >= 0 ? 'text-success' : 'text-destructive'}`}>
                    {monthlyPnL >= 0 ? '+' : ''}${monthlyPnL.toLocaleString()}
                  </p>
                </div>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-4 sm:p-6">
            {calendarView === "weekly" ? (
              /* ── Custom Weekly View ── */
              <div>
                {/* Navigation */}
                <div className="flex items-center justify-between mb-4">
                  <Button
                    variant="outline" size="sm"
                    onClick={() => setWeekOffset(o => o - 1)}
                    className="gap-1 border-border/50"
                  >
                     <ChevronLeft className="w-4 h-4" /> {t("previous")}
                  </Button>
                  <div className="text-center">
                    <p className="text-sm font-semibold">
                      {format(weekStart, "MMM d")} – {format(addDays(weekStart, 6), "MMM d, yyyy")}
                    </p>
                    {weekOffset !== 0 && (
                      <button
                        onClick={() => setWeekOffset(0)}
                        className="text-xs text-primary hover:underline mt-0.5"
                      >
                         {t("backToThisWeek")}
                      </button>
                    )}
                  </div>
                  <Button
                    variant="outline" size="sm"
                    onClick={() => setWeekOffset(o => o + 1)}
                    disabled={weekOffset >= 0}
                    className="gap-1 border-border/50"
                  >
                     {t("next")} <ChevronRight className="w-4 h-4" />
                  </Button>
                </div>

                {/* Day headers */}
                <div className="grid grid-cols-7 gap-2 mb-1.5">
                  {DAY_LABELS.map(d => (
                    <div key={d} className="text-center text-[10px] sm:text-xs font-medium text-muted-foreground py-1">
                      {d}
                    </div>
                  ))}
                </div>

                {/* Day cells */}
                <div className="grid grid-cols-7 gap-2">
                  {weekDays.map(date => {
                    const dayTrades = filteredTrades.filter(t => isSameDay(new Date(t.timestamp), date));
                    const dayPnL = dayTrades.reduce((acc, t) => acc + t.profit, 0);
                    const hasTrades = dayTrades.length > 0;
                    const emotion = getDayEmotion(date);
                    const todayDate = isToday(date);
                    const isSelected = selectedDate && isSameDay(date, selectedDate);

                    return (
                      <button
                        key={date.toISOString()}
                        onClick={() => handleDayClick(date)}
                        className={cn(
                          "relative h-14 sm:h-24 rounded-lg flex flex-col items-center justify-start p-1.5 sm:p-2 transition-all text-left",
                          isSelected && "ring-2 ring-primary ring-offset-1 ring-offset-background",
                          todayDate && !isSelected && "bg-accent/60",
                          hasTrades && dayPnL > 0
                            ? calProfitBorder
                            : hasTrades && dayPnL < 0
                              ? "border-[1.5px] border-destructive/80 shadow-[0_0_8px_rgba(239,68,68,0.25)]"
                              : "border border-border/30 hover:border-border/60"
                        )}
                      >
                        <div className="flex flex-col items-center gap-0.5 w-full">
                          <span className={cn(
                            "text-[10px] font-medium",
                            todayDate ? "text-primary" : "text-muted-foreground"
                          )}>
                            {format(date, "d")}
                          </span>
                          {todayDate && (
                            <span className="w-1 h-1 rounded-full bg-primary" />
                          )}
                        </div>
                        {hasTrades && (
                          /* P/L amount: finer font, vertically centred — the
                             mono/col-bold combo used to sink it to the bottom */
                          <span className={cn(
                            "flex flex-1 items-end justify-center pb-0.5 text-[11px] sm:text-[13px] font-medium leading-none tracking-tight tabular-nums",
                            dayPnL > 0 ? calProfitText : dayPnL < 0 ? "text-destructive" : "text-muted-foreground"
                          )}>
                            {dayPnL > 0 ? "+" : ""}{dayPnL.toFixed(0)}$
                          </span>
                        )}
                        {hasTrades && (
                          /* Phase 57: source presence dots (prop/external/manual) */
                          <span className="pb-1"><SourceDots sources={dayTrades.map(t => tradeSource(t))} /></span>
                        )}
                        {!hasTrades && (
                          <span className="text-[8px] text-muted-foreground/40">{format(date, "MMM")}</span>
                        )}
                        {emotion && (
                          <span className={cn(
                            "absolute bottom-0.5 right-0.5 text-[9px] sm:text-[10px] font-bold font-mono",
                            EMOTION_COLOR[emotion]
                          )}>
                            {EMOTION_MAP[emotion]}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Screenshot button */}
                {selectedDate && (
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <AddTradeDialog
                      defaultDate={selectedDate}
                      trigger={
                        <Button variant="default" size="sm" className="gap-2">
                          <Plus className="w-4 h-4" />
                          {t("logNewTrade")} — {format(selectedDate, "MMM d")}
                        </Button>
                      }
                    />
                    <Button
                      variant="outline" size="sm"
                      onClick={() => setScreenshotDate(selectedDate)}
                      className="gap-2 text-muted-foreground hover:text-foreground border-border/50"
                    >
                      <Camera className="w-4 h-4" />
                       {format(selectedDate, "MMM d")} — {t("viewAddScreenshot")}
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              /* ── Monthly Calendar View ── */
              <>
                {/* P185 R2 (owner) — PHONE compact month grid: 6 columns
                    across, ~5 rows down. The 7-col react-day-picker table
                    stays desktop-only. Same day-click, selection and today
                    treatment as the weekly view; a mini PnL rides each day
                    with trades (compactPnl keeps it inside the cell). */}
                <div className="sm:hidden">
                  {/* month nav — same caption role as the desktop picker */}
                  <div className="mb-3 flex items-center justify-between">
                    <Button variant="outline" size="sm" className="h-8 gap-1 border-border/50 px-2" aria-label="Previous month" onClick={() => setGridMonth(m => addMonths(m, -1))}>
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <p className="text-sm font-semibold">
                      {isSameYear(gridMonth, new Date()) ? format(gridMonth, "MMMM") : format(gridMonth, "MMM yyyy")}
                    </p>
                    <Button variant="outline" size="sm" className="h-8 gap-1 border-border/50 px-2" aria-label="Next month" onClick={() => setGridMonth(m => addMonths(m, 1))}>
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                  {/* P202 (owner) — 5 day-cells per row on the phone (was 6):
                      wider cells, amounts like +670 no longer truncate */}
                  <div className="grid grid-cols-5 gap-1">
                    {phoneMonthDays.map(date => {
                      const dayTrades = filteredTrades.filter(t => isSameDay(new Date(t.timestamp), date));
                      const dayPnL = dayTrades.reduce((acc, t) => acc + t.profit, 0);
                      const hasTrades = dayTrades.length > 0;
                      const todayDate = isToday(date);
                      const isSelected = selectedDate && isSameDay(date, selectedDate);
                      return (
                        <button
                          key={date.toISOString()}
                          onClick={() => handleDayClick(date)}
                          className={cn(
                            "relative flex h-14 flex-col items-center justify-start rounded-lg border p-1 transition-all",
                            isSelected && "ring-2 ring-primary ring-offset-1 ring-offset-background",
                            todayDate && !isSelected && "bg-accent/60",
                            hasTrades && dayPnL > 0
                              ? calProfitBorder
                              : hasTrades && dayPnL < 0
                                ? "border-[1.5px] border-destructive/80 shadow-[0_0_8px_rgba(239,68,68,0.25)]"
                                : "border-border/30 hover:border-border/60"
                          )}
                        >
                          <span className={cn(
                            "text-[10px] font-medium",
                            todayDate ? "text-primary" : "text-muted-foreground"
                          )}>
                            {format(date, "d")}
                          </span>
                          {hasTrades && (
                            <span className={cn(
                              "compactPnl mt-auto w-full truncate text-center text-[10px] font-medium leading-none tabular-nums",
                              dayPnL > 0 ? calProfitText : dayPnL < 0 ? "text-destructive" : "text-muted-foreground"
                            )}>
                              {dayPnL > 0 ? "+" : ""}{dayPnL.toFixed(0)}$
                            </span>
                          )}
                          {todayDate && !hasTrades && (
                            <span className="mt-auto mb-1 h-1 w-1 rounded-full bg-primary" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <Calendar
                  mode="single"
                  selected={selectedDate}
                  onSelect={handleDayClick}
                  fixedWeeks
                  className="hidden w-full rounded-md border-none sm:flex justify-center"
                  classNames={{
                    months: "w-full space-y-4",
                    month: "w-full space-y-4",
                    // P64R2 — table-fixed + min-w-0: the 7 columns always split
                    // the card width evenly (long "+12000$" values used to inflate
                    // min-content and push the grid past the phone screen)
                    table: "w-full table-fixed border-collapse",
                    // P184 (owner) — the header row made phones show SEVEN
                    // rows (header + 6 fixed weeks) and squeezed every cell;
                    // phones now see exactly the 6 week rows
                    head_row: "hidden sm:flex w-full gap-1",
                    head_cell: "text-muted-foreground rounded-md w-full font-normal text-[0.8rem]",
                    row: "flex w-full min-w-0 mt-2 gap-1",
                    // P172 (owner) — phone cells are small; md+ keeps the
                    // roomy h-20 cells. P183 (owner) — with fixedWeeks the
                    // month is ALWAYS 6 rows, and phone cells are h-11 so the
                    // profit/loss value fits under the day number (the old
                    // h-10 clipped it, which read as "profit and loss invisible")
                    cell: "relative min-w-0 overflow-hidden p-0 text-center text-[11px] sm:text-sm focus-within:relative focus-within:z-20 w-full h-14 sm:h-20",
                    day: "h-full w-full p-0 font-normal aria-selected:opacity-100 hover:bg-accent rounded-md transition-colors flex flex-col items-center justify-start py-1",
                    day_selected: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground focus:bg-primary focus:text-primary-foreground",
                    day_today: "bg-accent text-accent-foreground",
                    day_outside: "text-muted-foreground opacity-50",
                    day_disabled: "text-muted-foreground opacity-50",
                    day_range_middle: "aria-selected:bg-accent aria-selected:text-accent-foreground",
                    day_hidden: "invisible",
                  }}
                  modifiers={{
                    profit: (date) => {
                      const dayTrades = filteredTrades.filter(t => isSameDay(new Date(t.timestamp), date));
                      return dayTrades.length > 0 && dayTrades.reduce((acc, t) => acc + t.profit, 0) > 0;
                    },
                    loss: (date) => {
                      const dayTrades = filteredTrades.filter(t => isSameDay(new Date(t.timestamp), date));
                      return dayTrades.length > 0 && dayTrades.reduce((acc, t) => acc + t.profit, 0) < 0;
                    },
                  }}
                  modifiersClassNames={{
                    profit: "font-bold",
                    loss: "font-bold",
                  }}
                  components={{
                    DayContent: ({ date }) => {
                      const dayTrades = filteredTrades.filter(t => isSameDay(new Date(t.timestamp), date));
                      const dayPnL = dayTrades.reduce((acc, t) => acc + t.profit, 0);
                      const hasTrades = dayTrades.length > 0;
                      const emotion = getDayEmotion(date);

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
                          {emotion && (
                            <span className={cn(
                              // P183 — hidden on phones: the dots crowded the
                              // 40px cell and pushed the PnL value out of view
                              "hidden sm:block absolute bottom-0.5 right-0.5 text-[9px] sm:text-[10px] font-bold font-mono leading-none",
                              EMOTION_COLOR[emotion]
                            )}>
                              {EMOTION_MAP[emotion]}
                            </span>
                          )}
                          {hasTrades && (
                            <span className="hidden sm:block absolute bottom-0.5 left-0.5"><SourceDots sources={dayTrades.map(t => tradeSource(t))} /></span>
                          )}
                        </div>
                      );
                    },
                  }}
                />

                {selectedDate && (
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <AddTradeDialog
                      defaultDate={selectedDate}
                      trigger={
                        <Button variant="default" size="sm" className="gap-2">
                          <Plus className="w-4 h-4" />
                          {t("logNewTrade")} — {format(selectedDate, "MMM d")}
                        </Button>
                      }
                    />
                    <Button
                      variant="outline" size="sm"
                      onClick={() => setScreenshotDate(selectedDate)}
                      className="gap-2 text-muted-foreground hover:text-foreground border-border/50"
                    >
                      <Camera className="w-4 h-4" />
                       {format(selectedDate, "MMM d")} — {t("viewAddScreenshot")}
                    </Button>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Daily PnL + Leaderboard */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mt-6">
        <div className="lg:col-span-2">
          {deferHeavy ? <DailyPnLChart category={category} /> : <DeferredSlot height={336} />}
        </div>
        <div>
          <Leaderboard />
        </div>
      </div>

      {/* Trade History */}
      <div className="w-full mt-8">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h2 className="text-2xl font-display font-bold text-foreground">{t("tradeHistory")}</h2>
          <div className="flex items-center gap-2">
            
            <AddTradeDialog />
          </div>
        </div>
        {/* Phase 57: journal source filter — All / Prop / External / Manual / broker.
            P185 R1 (owner) — all FOUR chips stay in ONE row on phones: the row
            never wraps (flex-nowrap) and shrinks to fit any screen width. */}
        <div className="flex flex-nowrap items-center gap-1 mb-4 sm:gap-1.5">
          {([["all", "All"], ["prop", "Prop"], ["external", "External"], ["manual", "Manual"]] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setSourceFilter(key)}
              className={cn(
                "inline-flex h-7 min-w-0 shrink items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold transition-all sm:shrink-0 sm:gap-1.5 sm:px-3",
                sourceFilter === key
                  ? "border-primary/60 bg-primary/15 text-primary"
                  : "border-border/60 bg-background/40 text-muted-foreground hover:text-foreground",
              )}
            >
              <span className="min-w-0">{label}</span>
              <span className="shrink-0 rounded-full bg-background/60 px-1.5 text-[10px] font-number text-muted-foreground">
                {key === "all" ? sourceStats.all.count : sourceStats[key].count}
              </span>
            </button>
          ))}
          {sourceStats.brokers.map((b) => (
            <button
              key={b}
              onClick={() => setSourceFilter(`broker:${b}`)}
              className={cn(
                "inline-flex h-7 max-w-[150px] items-center rounded-full border px-3 text-[11px] font-semibold transition-all",
                sourceFilter === `broker:${b}`
                  ? "border-sky-400/60 bg-sky-400/15 text-sky-300"
                  : "border-border/60 bg-background/40 text-muted-foreground hover:text-foreground",
              )}
            >
              <span className="truncate">{b}</span>
            </button>
          ))}
        </div>
        {/* Phase 57: per-source stats — official prop performance always comes
            from the server-authoritative records; this strip classifies the
            journal mirrors only */}
        {/* P188 R5 (owner) — the four source stats sit in ONE row on phones
            (compact type) instead of a 2×2 block; identical on desktop */}
        <div className="mb-6 grid grid-cols-4 gap-1.5 sm:gap-2">
          {([["all", "All trades"], ["prop", "Prop account"], ["external", "External brokers"], ["manual", "Manual"]] as const).map(([key, label]) => {
            const st = sourceStats[key];
            return (
              <div key={key} className="rounded-xl border border-border/50 bg-card/50 p-1.5 text-center sm:rounded-2xl sm:p-3">
                <p className="text-[7.5px] font-semibold uppercase tracking-wider text-muted-foreground sm:text-[10px] sm:tracking-widest">{label}</p>
                <p className={cn("mt-0.5 font-number text-xs font-bold sm:mt-1 sm:text-lg", st.netPnl > 0 ? "text-success" : st.netPnl < 0 ? "text-destructive" : "text-foreground")}>
                  {st.netPnl >= 0 ? "+" : ""}${st.netPnl.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                </p>
                <p className="truncate text-[7.5px] text-muted-foreground sm:text-[10px]">{st.count} trades · {st.winRate.toFixed(0)}% win</p>
              </div>
            );
          })}
        </div>
        {deferHeavy ? <TradeTable category={category} sourceFilter={sourceFilter} /> : <DeferredSlot height={420} />}
      </div>

      {/* Screenshot Dialog */}
      <DayScreenshotDialog
        date={screenshotDate}
        onClose={() => setScreenshotDate(null)}
      />
    </div>
  );
}
