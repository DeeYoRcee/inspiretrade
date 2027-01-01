import { StatsCards } from "@/components/dashboard/StatsCards";
import { TradeTable } from "@/components/trades/TradeTable";
import { AddTradeDialog } from "@/components/trades/AddTradeDialog";
import { DailyPnLChart } from "@/components/dashboard/DailyPnLChart";
import { DayScreenshotDialog } from "@/components/dashboard/DayScreenshotDialog";
import { Leaderboard } from "@/components/dashboard/Leaderboard";
import { SessionTracker } from "@/components/dashboard/SessionTracker";
import { TraderLevelCard } from "@/components/dashboard/TraderLevelCard";
import { GiveawayStrip } from "@/components/dashboard/GiveawayStrip";
import { PrestigeUnlockWatcher } from "@/components/prestige/PrestigeUnlock";
import PayoutCounter from "@/components/PayoutCounter";
import { useState, useEffect } from "react";
import { Calendar } from "@/components/ui/calendar";
import { useTheme } from "@/lib/theme-context";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FlowGroup } from "@/components/ui/flow-tabs";
import { useTrades, useGlobalStats, useSyncUserStats, type StatsPeriod, type Trade } from "@/hooks/use-trades";
import { computeSourceStats, sourceFilterPredicate, tradeSource, type JournalSourceStats } from "@/lib/trade-source";
import { SourceDots } from "@/components/trades/SourceBadge";
import {
  startOfWeek, endOfWeek, startOfMonth, endOfMonth,
  isWithinInterval, isSameDay, format, addDays, isToday,
  eachDayOfInterval, addMonths, isSameMonth
} from "date-fns";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ArrowLeftRight, CalendarDays, Camera, ChevronLeft, ChevronRight, Globe, Plus, TrendingUp, Gift, Users } from "lucide-react";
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

const DAY_LABELS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

function formatCalendarPnl(value: number, fractionDigits = 0) {
  const sign = value > 0 ? "+" : value < 0 ? "-" : "";
  const amount = Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });
  return `${sign}$${amount}`;
}

function TradeSparkline({ trades, positive }: { trades: Trade[]; positive: boolean }) {
  if (!trades.length) return null;
  const ordered = [...trades].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
  );
  const values = [0];
  for (const trade of ordered) values.push(values[values.length - 1] + trade.profit);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const spread = high - low || 1;
  const points = values.map((value, index) => {
    const x = values.length === 1 ? 0 : (index / (values.length - 1)) * 40;
    const y = 11 - ((value - low) / spread) * 9;
    return `${x},${y}`;
  }).join(" ");

  return (
    <svg viewBox="0 0 40 12" className="h-2.5 w-8 overflow-visible sm:h-3 sm:w-10" aria-hidden="true">
      <polyline
        points={points}
        fill="none"
        stroke={positive ? "#4ade80" : "#f87171"}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export default function Dashboard() {
  const { t } = useLanguage();
  // P223 (owner) — the TRADE CALENDAR paints PROFIT in the dashboard theme's
  // own accent color; losses stay RED in every theme. Only the two
  // red-accented themes (f1 = Formula 1, vader = the Skywalker-saga theme)
  // keep GREEN profits — their accent would read as a loss.
  /* P259 — fixed calendar day colors (owner spec): opaque fills, 1px solid
     borders, bold colored PnL, white day numbers — same in every theme.
     P291 (owner) — the green/red STROKE reads less transparent: an inset
     ring of the same color doubles its density (no layout shift) and the
     fill sits a step more solid (55%→70%). */
  const calProfitCell = "cal-day border border-emerald-500/80 bg-emerald-950/55 shadow-[inset_0_0_0_1px_rgba(34,197,94,0.35)]";
  const calLossCell = "cal-day border border-rose-500/80 bg-rose-950/45 shadow-[inset_0_0_0_1px_rgba(239,68,68,0.3)]";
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
      start: startOfWeek(new Date(), { weekStartsOn: 0 }),
      end: endOfWeek(new Date(), { weekStartsOn: 0 })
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
  const compactPnl = (value: number) => {
    const amount = Math.abs(value);
    const sign = value > 0 ? "+" : value < 0 ? "-" : "";
    if (amount >= 1_000_000) return `${sign}$${(amount / 1_000_000).toFixed(1)}M`;
    if (amount >= 10_000) return `${sign}$${(amount / 1_000).toFixed(0)}k`;
    if (amount >= 1_000) return `${sign}$${(amount / 1_000).toFixed(1)}k`;
    return `${sign}$${amount.toFixed(0)}`;
  };


  const weekStart = addDays(startOfWeek(new Date(), { weekStartsOn: 0 }), weekOffset * 7);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  const handleDayClick = (date: Date | undefined) => {
    if (!date) return;
    setSelectedDate(date);
    // keep the phone compact grid on the clicked day's month
    setGridMonth(startOfMonth(date));
  };

  // The compact month stays aligned to Sunday and includes adjacent-month days
  // so every row matches the desktop seven-column calendar.
  const phoneMonthStart = startOfWeek(startOfMonth(gridMonth), { weekStartsOn: 0 });
  const phoneMonthEnd = endOfWeek(endOfMonth(gridMonth), { weekStartsOn: 0 });
  const phoneMonthDays: Date[] = eachDayOfInterval(
    { start: phoneMonthStart, end: phoneMonthEnd },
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
      {/* P268 (owner) — the dashboard pill is REMOVED: the global gate in
          AuthedShell opens the Giveaway modal on EVERY signed-in entry
          (including users who already participated), exactly like the
          Daily Reward flow. */}
      {/* P185 R2 (owner) — the tracker stretches slightly MORE to the right
          and the level card shrinks to match (60/40 → 8/12 on phones,
          80/20 → 10/12 on desktop); both cards also lost a little height. */}
      {/* P313 (owner) — MOBILE: a slim Giveaway strip sits ABOVE the row
          (full width, same edges as the two cards together) and the big gift
          box leaves the tracker card on phones; sm+ keeps the exact current
          layout. The strip opens the same giveaway popup and hides itself
          once the giveaway ends. */}
      <div className="mb-2 sm:hidden">
        <GiveawayStrip />
      </div>
      <div className="p253-enter p253-d0 mb-6 grid grid-cols-12 gap-2 sm:gap-4 items-stretch">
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
      <div className="p253-enter p253-d1 mb-8 p-4 sm:p-6 rounded-2xl bg-gradient-to-r from-primary/10 to-transparent border-s-4 border-primary shadow-lg">
        <div className="flex flex-row items-center justify-between gap-3">
          <h2 className="text-2xl sm:text-3xl font-display font-bold text-gradient mb-0.5 leading-tight">{t("overview")}</h2>
          {/* P260 — flowing droplet group */}
          <FlowGroup
            className="origin-right scale-[0.85] sm:scale-100"
            items={[{ id: "ALL", label: "ALL" }, { id: "FOREX", label: "FOREX" }, { id: "CRYPTO", label: "CRYPTO" }]}
            value={category as "ALL" | "FOREX" | "CRYPTO"}
            onChange={(v) => setCategory(v)}
          />
        </div>
        {/* motivational quote sits right under the title (subtitle removed to save space) */}
        <RotatingQuote />
      </div>

      <div className="p253-enter p253-d2"><StatsCards category={category} /></div>

      {/* Community stats — P101.3 user request: full width (Top Currencies
          was removed in P101, leaving an empty right half in the old 2-col row).
          P148/P149 — the LIVE PAYOUT TICKER (mechanical digit-cell odometer)
          sits directly next to it. P193 R1 (owner): the counter DROPPED BELOW
          the stats card on smaller laptops — the side-by-side layout now
          starts at `lg` (1024px) instead of `xl` (1280px), with a slightly
          narrower column and a panel font that steps down on those screens
          so the odometer always fits; the stats card is untouched. */}
      <div className="p253-enter p253-d3 mt-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px] items-stretch">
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
            {/* P290 (owner spec) — ONLY this card is relaid out: the content
                uses the FULL card width with equal 20px padding, the header
                row is title left / tabs stretching to the right edge (each
                tab the SAME width), and the three stats sit in three equal
                1fr columns with thin dividers. Data, filter logic, colors
                and the card's outer size are untouched. */}
            <Card className="rounded-2xl border border-border/25 bg-card/[0.08]">
              <CardHeader className="px-4 pb-2.5 pt-3.5 sm:px-5 sm:pb-3 sm:pt-4">
                <div className="flex flex-nowrap items-center justify-between gap-3">
                  <div className="flex shrink-0 items-center gap-2 text-primary">
                    <Globe className="w-5 h-5" />
                    <span className="text-sm font-semibold uppercase tracking-wider">{t("communityStats")}</span>
                  </div>
                  {/* Period tabs (desktop) — stretch to the right edge; the
                      same droplet pills as before, untouched. */}
                  <div className="hidden min-w-0 flex-1 justify-end sm:flex">
                    <div className="max-w-full flex flex-nowrap overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                      <FlowGroup
                        className="w-full"
                        items={PERIODS.map(({ key, label }) => ({ id: key, label }))}
                        value={statsPeriod}
                        onChange={(v) => setStatsPeriod(v)}
                        itemClassName="flex-1 justify-center text-center px-2 py-0.5 text-[11px] sm:text-xs"
                      />
                    </div>
                  </div>
                </div>
                {/* P315 (owner spec) — MOBILE: the five timeframe tabs move
                    BELOW the header into a compact full-width segmented pill
                    bar: all 5 side by side, 11px nowrap labels, balanced
                    padding; ultra-narrow screens (<360px) swipe horizontally
                    with a hidden scrollbar. The desktop header row is
                    byte-identical to the previous layout. */}
                <div className="mt-2.5 w-full sm:hidden">
                  <div className="max-w-full flex flex-nowrap overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    <FlowGroup
                      className="w-full"
                      items={PERIODS.map(({ key, label }) => ({ id: key, label }))}
                      value={statsPeriod}
                      onChange={(v) => setStatsPeriod(v)}
                      itemClassName="flex-1 justify-center text-center whitespace-nowrap px-2 py-1 text-[11px]"
                    />
                  </div>
                </div>
              </CardHeader>
              <CardContent className="px-4 pb-3.5 pt-0 sm:px-5 sm:pb-5">
                {/* P315 (owner spec) — MOBILE: the three stats stay in ONE
                    single horizontal row (never stacked) as three COMPACT
                    soft cards: grid-cols-3 gap-2, reduced padding, 11px
                    labels with a small icon, 20px bold values, compact
                    detail lines ("95 W • 47 L", green dot + period). The
                    card's outer padding is slimmer so the whole section is
                    noticeably shorter. DESKTOP (sm+): the inner card
                    backgrounds are REMOVED again per the owner's follow-up —
                    the three metrics sit directly on the card surface in
                    three equal columns separated by two thin vertical
                    divider lines (divide-white/10), px-5 inside each column,
                    26px values, same header/tabs/container as before. Data,
                    filter logic and colors are untouched. */}
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-3 sm:gap-0 sm:divide-x sm:divide-white/10">
                  {/* Win Rate */}
                  <div className="flex min-w-0 flex-col rounded-xl bg-secondary/50 p-2 px-2.5 sm:rounded-none sm:bg-transparent sm:px-5 sm:py-1.5 sm:first:pl-0">
                    <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground sm:text-xs">
                      <TrendingUp className="h-3.5 w-3.5 shrink-0 text-success sm:hidden" aria-hidden />
                      {t("winRate")}
                    </span>
                    <span className={cn(
                      "mt-1 font-number text-xl font-bold leading-none sm:text-[26px]",
                      !globalStats || globalStats.totalTrades === 0
                        ? "text-muted-foreground"
                        : parseFloat(globalStats.winRate) >= 50 ? "text-success" : "text-destructive"
                    )}>
                      {globalStats?.winRate ?? "—"}%
                    </span>
                    {/* short gauge — 90px wide, 5px high */}
                    <div className="mt-2 flex min-h-[16px] items-center sm:mt-2.5 sm:min-h-[18px]">
                      <div className="h-[5px] w-[90px] max-w-full overflow-hidden rounded-full bg-secondary">
                        <div
                          className={cn(
                            "h-full rounded-full transition-all duration-500",
                            parseFloat(globalStats?.winRate ?? "0") >= 50 ? "bg-success" : "bg-destructive"
                          )}
                          style={{ width: `${globalStats?.winRate ?? 0}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Total Trades */}
                  <div className="flex min-w-0 flex-col rounded-xl bg-secondary/50 p-2 px-2.5 sm:rounded-none sm:bg-transparent sm:px-5 sm:py-1.5">
                    <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground sm:text-xs">
                      <ArrowLeftRight className="h-3.5 w-3.5 shrink-0 text-primary sm:hidden" aria-hidden />
                      {t("totalTrades")}
                    </span>
                    <span className="mt-1 font-number text-xl font-bold leading-none sm:text-[26px]">
                      {globalStats?.totalTrades?.toLocaleString() ?? "—"}
                    </span>
                    <span className="mt-2 flex min-h-[16px] items-center gap-x-2 overflow-hidden whitespace-nowrap text-[11px] leading-tight sm:mt-2.5 sm:min-h-[18px] sm:text-xs">
                      {/* mobile compact subtext: "95 W • 47 L" */}
                      <span className="font-number sm:hidden">
                        <span className="text-success">{globalStats?.wins ?? 0} W</span>
                        <span className="mx-1 text-white/30">•</span>
                        <span className="text-destructive">{globalStats?.losses ?? 0} L</span>
                      </span>
                      {/* desktop detail: "✓ 95 wins ✗ 47 losses" */}
                      <span className="hidden font-number text-success sm:inline">✓ {globalStats?.wins ?? 0} {t("wins")}</span>
                      <span className="hidden font-number text-destructive sm:inline">✗ {globalStats?.losses ?? 0} {t("losses")}</span>
                    </span>
                  </div>

                  {/* Active Traders */}
                  <div className="flex min-w-0 flex-col rounded-xl bg-secondary/50 p-2 px-2.5 sm:rounded-none sm:bg-transparent sm:px-5 sm:py-1.5 sm:last:pr-0">
                    <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground sm:text-xs">
                      <Users className="h-3.5 w-3.5 shrink-0 text-primary sm:hidden" aria-hidden />
                      {t("activeTraders")}
                    </span>
                    <span className="mt-1 font-number text-xl font-bold leading-none sm:text-[26px]">
                      {globalStats?.totalUsers ?? "—"}
                    </span>
                    <span className="mt-2 flex min-h-[16px] items-center gap-1.5 overflow-hidden whitespace-nowrap text-[11px] leading-tight text-muted-foreground sm:mt-2.5 sm:min-h-[18px] sm:text-xs">
                      {/* mobile: small green dot + the active period label */}
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-success sm:hidden" aria-hidden />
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
        <Card className="p253-enter p253-d4 w-full rounded-none border-0 bg-transparent shadow-none">
          <CardHeader className="gap-4 border-b border-white/[0.07] pb-4">
            <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
              <div className="flex items-center gap-2 text-white">
                <CalendarDays className="h-5 w-5 text-sky-300" />
                <CardTitle className="text-xl font-bold">{t("tradeCalendar")}</CardTitle>
              </div>
              <div className="flex flex-wrap items-center gap-3 sm:gap-5">
                {/* P309 (owner) — the Monthly/Weekly switch is the SITE'S OWN
                    pill group again (the same FlowGroup droplet used by
                    ALL/FOREX/CRYPTO above and the Community Stats
                    Daily…All Time tabs): the P304 redesign introduced an
                    off-palette maroon plate (#6b2634 + pink glow) that stood
                    out from every other toggle on the dashboard. */}
                <FlowGroup
                  items={[
                    { id: "monthly" as CalendarView, label: t("monthlyView") },
                    { id: "weekly" as CalendarView, label: t("weeklyView") },
                  ]}
                  value={calendarView}
                  onChange={(v) => setCalendarView(v)}
                  itemClassName="px-3.5 py-1.5"
                />
                <div className="flex min-w-0 flex-1 gap-3 sm:flex-none sm:gap-5">
                  <div className="min-w-0">
                    <p className="text-[10px] font-medium text-white/45 sm:text-xs">{t("weeklyPnl")}</p>
                    <p className={cn("whitespace-nowrap text-sm font-bold tabular-nums sm:text-base", weeklyPnL < 0 ? "text-rose-400" : "text-emerald-400")}>
                      {formatCalendarPnl(weeklyPnL, 2)}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] font-medium text-white/45 sm:text-xs">{t("monthlyPnl")}</p>
                    <p className={cn("whitespace-nowrap text-sm font-bold tabular-nums sm:text-base", monthlyPnL < 0 ? "text-rose-400" : "text-emerald-400")}>
                      {formatCalendarPnl(monthlyPnL, 2)}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-3 sm:p-5">
            {calendarView === "weekly" ? (
              /* ── Custom Weekly View ── */
              <div>
                {/* Navigation */}
                <div className="flex items-center justify-between mb-4">
                  <Button
                    variant="outline" size="sm"
                    onClick={() => setWeekOffset(o => o - 1)}
                    className="p253-press gap-1 border-border/50"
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
                    className="p253-press gap-1 border-border/50"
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
                    const todayDate = isToday(date);
                    const isSelected = selectedDate && isSameDay(date, selectedDate);

                    return (
                      <button
                        key={date.toISOString()}
                        onClick={() => handleDayClick(date)}
                        className={cn(
                          "relative flex h-[62px] flex-col items-center justify-start rounded-xl border p-1.5 text-left transition-all sm:h-[112px] sm:p-2",
                          hasTrades && dayPnL > 0
                            ? calProfitCell
                            : hasTrades && dayPnL < 0
                              ? calLossCell
                              : "border-white/[0.08] bg-white/[0.025] hover:border-white/20",
                          todayDate && "!border-amber-300/90 shadow-[inset_0_0_0_1px_rgba(251,191,36,0.45)]",
                          isSelected && !todayDate && "ring-1 ring-sky-300/70",
                        )}
                      >
                        <div className="flex w-full items-center justify-between">
                          <span className={cn(
                            "text-[10px] font-medium sm:text-xs",
                            hasTrades ? "font-semibold text-white" : todayDate ? "text-amber-200" : "text-white/55"
                          )}>
                            {format(date, "d")}
                          </span>
                        </div>
                        {hasTrades && (
                          <div className="mt-auto flex w-full flex-col items-center gap-0.5">
                            <TradeSparkline trades={dayTrades} positive={dayPnL >= 0} />
                            <span className={cn(
                              "text-[9px] font-bold leading-none tracking-tight tabular-nums sm:text-[13px]",
                              dayPnL > 0 ? "text-emerald-300" : dayPnL < 0 ? "text-rose-300" : "text-white/55"
                            )}>
                              <span className="sm:hidden">{compactPnl(dayPnL)}</span>
                              <span className="hidden sm:inline">{formatCalendarPnl(dayPnL)}</span>
                            </span>
                            <span className="hidden text-[9px] text-white/40 sm:block">
                              {dayTrades.length} {dayTrades.length === 1 ? "trade" : "trades"}
                            </span>
                          </div>
                        )}
                        {hasTrades && (
                          <span className="absolute bottom-1 left-1 hidden sm:block">
                            <SourceDots sources={dayTrades.map(t => tradeSource(t)).filter(src => src !== "prop")} />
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
                {/* Mobile month grid uses the same Sunday-first seven columns
                    as desktop, including dimmed adjacent-month dates. */}
                <div className="sm:hidden">
                  {/* month nav — same caption role as the desktop picker */}
                  <div className="mb-3 flex items-center justify-between">
                    <Button variant="outline" size="sm" className="h-8 gap-1 border-border/50 px-2" aria-label="Previous month" onClick={() => setGridMonth(m => addMonths(m, -1))}>
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <p className="text-sm font-semibold">
                      {format(gridMonth, "MMMM")} <span className="text-white/45">{format(gridMonth, "yyyy")}</span>
                    </p>
                    <Button variant="outline" size="sm" className="h-8 gap-1 border-border/50 px-2" aria-label="Next month" onClick={() => setGridMonth(m => addMonths(m, 1))}>
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                  <div className="mb-1 grid grid-cols-7 gap-1">
                    {DAY_LABELS.map((day) => (
                      <span key={day} className="py-1 text-center text-[9px] font-medium text-white/45">{day}</span>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 gap-1">
                    {phoneMonthDays.map(date => {
                      const dayTrades = filteredTrades.filter(t => isSameDay(new Date(t.timestamp), date));
                      const dayPnL = dayTrades.reduce((acc, t) => acc + t.profit, 0);
                      const hasTrades = dayTrades.length > 0;
                      const todayDate = isToday(date);
                      const inMonth = isSameMonth(date, gridMonth);
                      const isSelected = selectedDate && isSameDay(date, selectedDate);
                      return (
                        <button
                          key={date.toISOString()}
                          onClick={() => handleDayClick(date)}
                          className={cn(
                            "relative flex h-[58px] min-w-0 flex-col items-center justify-start rounded-lg border p-1 transition-all",
                            hasTrades && dayPnL > 0
                              ? calProfitCell
                              : hasTrades && dayPnL < 0
                                ? calLossCell
                                : "border-white/[0.08] bg-white/[0.025] hover:border-white/20",
                            !inMonth && "opacity-45",
                            todayDate && "!border-amber-300/90 shadow-[inset_0_0_0_1px_rgba(251,191,36,0.4)]",
                            isSelected && !todayDate && "ring-1 ring-sky-300/70",
                          )}
                        >
                          <span className={cn(
                            "text-[9px] font-medium leading-none",
                            hasTrades ? "font-semibold text-white" : todayDate ? "text-amber-200" : "text-white/55"
                          )}>
                            {format(date, "d")}
                          </span>
                          {/* P329-owner — past-month days DIMMED but VISIBLE:
                              overflow days keep their P/L block (the cell's
                              opacity-45 dims it); it used to be hidden entirely */}
                          {hasTrades && (
                            <span className="mt-auto flex w-full flex-col items-center gap-0.5">
                              <TradeSparkline trades={dayTrades} positive={dayPnL >= 0} />
                              <span className={cn(
                                "w-full truncate text-center text-[7px] font-bold leading-none tabular-nums",
                                dayPnL > 0 ? "text-emerald-300" : dayPnL < 0 ? "text-rose-300" : "text-white/55"
                              )}>
                                {compactPnl(dayPnL)}
                              </span>
                              <span className="text-[7px] leading-none text-white/40">{dayTrades.length}t</span>
                            </span>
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
                  month={gridMonth}
                  onMonthChange={setGridMonth}
                  weekStartsOn={0}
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
                    head_cell: "text-white/45 rounded-md w-full font-medium text-[0.7rem]",
                    row: "flex w-full min-w-0 mt-2 gap-1",
                    cell: "relative min-w-0 overflow-visible p-0 text-center text-[11px] sm:text-sm focus-within:relative focus-within:z-20 w-full h-[62px] sm:h-[112px]",
                    /* P313 (owner) — selected-day OVERFLOW FIX: the white plate
                       used to paint the invisible react-day-picker BUTTON behind
                       the visible day card. The button kept a py-1 inset and a
                       rounded-md radius while the card is rounded-xl, so the
                       white bled out around the card on every side (4px strips
                       + corner wedges) and read as an inner background
                       overflowing the cell borders. The plate now paints the
                       CARD itself — the same element that owns the border and
                       radius — and the button chrome is fully transparent, so
                       nothing can ever peek out again. Cell sizes untouched. */
                    day: "group h-full w-full p-0 font-normal aria-selected:opacity-100 rounded-md transition-colors flex flex-col items-center justify-start",
                    day_selected: "bg-transparent text-inherit hover:bg-transparent focus:bg-transparent",
                    day_today: "", /* P259 — white outline comes from .cal-today */
                    day_outside: "text-muted-foreground/70", /* no opacity: outside days with trades stay vivid/opaque */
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
                      const todayDate = isToday(date);
                      const inMonth = isSameMonth(date, gridMonth);
                      const isSelected = selectedDate && isSameDay(date, selectedDate);
  
                      return (
                        /* P313 — border-box + max-w/h 100% + overflow-hidden:
                           the card IS the selected plate now, clamped to the
                           parent cell on every axis (the fix applies to every
                           selected date, not just December 30). */
                        <div className={cn(
                          "relative box-border flex h-full max-h-full w-full max-w-full flex-col items-center justify-start overflow-hidden rounded-xl border p-1.5 transition-colors sm:p-2",
                          hasTrades && dayPnL > 0
                            ? calProfitCell
                            : hasTrades && dayPnL < 0
                              ? calLossCell
                              : "border-white/[0.08] bg-white/[0.025]",
                          !inMonth && "opacity-45",
                          isSelected && "border-transparent bg-primary text-primary-foreground",
                          todayDate && "!border-amber-300/90 shadow-[inset_0_0_0_1px_rgba(251,191,36,0.45)]",
                        )}>
                          <div className="flex w-full items-center justify-between">
                            <span className={cn(
                              "text-[10px] font-medium sm:text-xs",
                              isSelected
                                ? todayDate ? "font-bold text-amber-600" : "font-bold text-primary-foreground"
                                : hasTrades ? "font-bold text-white" : todayDate ? "text-amber-200" : "text-white/55",
                            )}>
                              {format(date, "d")}
                            </span>
                          </div>
                          {/* P329-owner — past-month days DIMMED but VISIBLE:
                              outside days keep their P/L block (the card's
                              opacity-45 dims it); it used to be hidden entirely */}
                          {hasTrades && (
                            <div className="mt-auto flex w-full flex-col items-center gap-0.5">
                              <TradeSparkline trades={dayTrades} positive={dayPnL >= 0} />
                              <span className={cn(
                                "text-[9px] font-bold leading-none tabular-nums sm:text-[13px]",
                                isSelected
                                  ? dayPnL > 0 ? "text-emerald-600" : dayPnL < 0 ? "text-rose-600" : "text-primary-foreground/60"
                                  : dayPnL > 0 ? "text-emerald-300" : dayPnL < 0 ? "text-rose-300" : "text-white/55",
                              )}>
                                {formatCalendarPnl(dayPnL)}
                              </span>
                              <span className={cn("hidden text-[9px] sm:block", isSelected ? "text-primary-foreground/50" : "text-white/40")}>
                                {dayTrades.length} {dayTrades.length === 1 ? "trade" : "trades"}
                              </span>
                            </div>
                          )}
                          {hasTrades && <span className="absolute bottom-1 left-1 hidden sm:block"><SourceDots sources={dayTrades.map(t => tradeSource(t)).filter(src => src !== "prop")} /></span>}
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
      <div className="p253-enter p253-d5 grid grid-cols-1 lg:grid-cols-3 gap-6 mt-6">
        <div className="lg:col-span-2">
          {deferHeavy ? <DailyPnLChart category={category} /> : <DeferredSlot height={336} />}
        </div>
        <div>
          <Leaderboard />
        </div>
      </div>

      {/* Trade History */}
      <div className="p253-enter p253-d6 w-full mt-8">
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
