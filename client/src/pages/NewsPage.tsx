import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Bell, BellRing, CalendarDays, Clock3, Globe2, Loader2, Newspaper, RefreshCw } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { useLanguage } from "@/lib/language-context";
import { cn } from "@/lib/utils";
import {
  CALENDAR_CURRENCIES,
  SYMBOLS,
  SYMBOL_COLOR,
  fetchNews,
  type NewsItem,
  type NewsResponse,
  type NewsSymbol,
} from "@/lib/news-api";
import { ArticleDialog } from "@/components/news/ArticleDialog";
import CalendarWorkspace from "@/components/terminal/CalendarWorkspace";
import { loadAlertSettings, saveAlertSettings, requestBrowserPermission, enableWebPush, disableWebPush, type AlertSettings } from "@/lib/notifications";

// ---- market news -----------------------------------------------------------
// SYMBOLS / SYMBOL_COLOR / types come from @/lib/news-api (shared with the
// AlertsEngine so filters and alert settings always agree).

/** Compact relative time: 4m / 3h / 2d — digits need no translation. */
function timeAgo(ts: number): string {
  const m = Math.floor((Date.now() - ts) / 60000);
  if (m < 1) return "1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

/** Alert settings panel: notifications on/off + symbol & currency pickers. */
function AlertsSettingsPanel({ alerts, onChange }: { alerts: AlertSettings; onChange: (patch: Partial<AlertSettings>) => void }) {
  const { t } = useLanguage();
  const toggleSymbol = (sym: NewsSymbol) =>
    onChange({
      symbols: alerts.symbols.includes(sym) ? alerts.symbols.filter((s) => s !== sym) : [...alerts.symbols, sym],
    });
  const toggleCurrency = (cur: string) =>
    onChange({
      calCurrencies: alerts.calCurrencies.includes(cur)
        ? alerts.calCurrencies.filter((c) => c !== cur)
        : [...alerts.calCurrencies, cur],
    });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold">{t("notifications")}</span>
        <Switch checked={alerts.enabled} onCheckedChange={(v) => onChange({ enabled: v })} />
      </div>

      <div>
        <p className="mb-1.5 text-xs font-medium text-muted-foreground">{t("alertsSymbols")}</p>
        <div className="flex flex-wrap gap-1.5">
          {SYMBOLS.map((sym) => {
            const on = alerts.symbols.includes(sym);
            return (
              <button
                key={sym}
                onClick={() => toggleSymbol(sym)}
                aria-pressed={on}
                className="rounded-full border px-2.5 py-1 text-[11px] font-bold transition-all"
                style={
                  on
                    ? { backgroundColor: SYMBOL_COLOR[sym], borderColor: SYMBOL_COLOR[sym], color: "#0b0d0c" }
                    : { borderColor: `${SYMBOL_COLOR[sym]}66`, color: SYMBOL_COLOR[sym], backgroundColor: `${SYMBOL_COLOR[sym]}14` }
                }
              >
                {sym}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground">{t("alertsCalendar")}</span>
        <Switch checked={alerts.calEnabled} onCheckedChange={(v) => onChange({ calEnabled: v })} />
      </div>

      {/* Telegram-style browser notifications (Notification API) */}
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground">{t("alertsBrowser")}</span>
        <Switch
          checked={alerts.browser}
          onCheckedChange={async (v) => {
            if (v) {
              const perm = await requestBrowserPermission();
              if (perm !== "granted") {
                onChange({ ...alerts, browser: false });
                return;
              }
              // register the web-push subscription in this click — the server
              // cron then delivers alerts while the site is closed
              void enableWebPush();
            } else {
              void disableWebPush();
            }
            onChange({ browser: v });
          }}
        />
      </div>

      {alerts.calEnabled && (
        <div>
          <p className="mb-1.5 text-xs font-medium text-muted-foreground">{t("alertsCurrencies")}</p>
          <div className="flex flex-wrap gap-1.5">
            {CALENDAR_CURRENCIES.map((cur) => {
              const on = alerts.calCurrencies.includes(cur);
              return (
                <button
                  key={cur}
                  onClick={() => toggleCurrency(cur)}
                  aria-pressed={on}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors",
                    on ? "border-transparent bg-primary text-primary-foreground" : "border-border/60 text-muted-foreground hover:text-foreground",
                  )}
                >
                  {cur}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <p className="text-[11px] leading-relaxed text-muted-foreground">{t("alertsHint")}</p>
    </div>
  );
}

/* P259 — inline SVG symbol icons (no external images) */
const SYMBOL_ICONS: Record<string, React.ReactNode> = {
  XAUUSD: (
    <svg viewBox="0 0 32 32" className="h-[18px] w-[18px]" aria-hidden>
      <circle cx="16" cy="16" r="16" fill="#3a2a08" />
      <rect x="7" y="17" width="4.5" height="8" rx="1" fill="#f59e0b" />
      <rect x="13.75" y="12" width="4.5" height="13" rx="1" fill="#fbbf24" />
      <rect x="20.5" y="7.5" width="4.5" height="17.5" rx="1" fill="#f59e0b" />
    </svg>
  ),
  EURUSD: (
    <svg viewBox="0 0 32 32" className="h-[18px] w-[18px]" aria-hidden>
      <circle cx="16" cy="16" r="16" fill="#1e3a8a" />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
        <path
          key={a}
          d="M0 -2.2 L0.65 -0.9 1.95 -0.9 0.95 0.1 1.3 1.5 0 0.7 -1.3 1.5 -0.95 0.1 -1.95 -0.9 -0.65 -0.9 Z"
          fill="#facc15"
          transform={`translate(16 16) rotate(${a}) translate(0 -7.5)`}
        />
      ))}
    </svg>
  ),
  GBPUSD: (
    <svg viewBox="0 0 32 32" className="h-[18px] w-[18px]" aria-hidden>
      <clipPath id="gbp-c"><circle cx="16" cy="16" r="16" /></clipPath>
      <g clipPath="url(#gbp-c)">
        <rect width="32" height="32" fill="#1e3a8a" />
        <path d="M0 0 L32 32 M32 0 L0 32" stroke="#ffffff" strokeWidth="5" />
        <path d="M0 0 L32 32 M32 0 L0 32" stroke="#dc2626" strokeWidth="2" />
        <path d="M16 0 V32 M0 16 H32" stroke="#ffffff" strokeWidth="7" />
        <path d="M16 0 V32 M0 16 H32" stroke="#dc2626" strokeWidth="4" />
      </g>
    </svg>
  ),
  NASDAQ: (
    <svg viewBox="0 0 32 32" className="h-[18px] w-[18px]" aria-hidden>
      <circle cx="16" cy="16" r="16" fill="#052e1b" />
      <rect x="7" y="18" width="3.6" height="7" rx="0.8" fill="#34d399" />
      <rect x="12.2" y="15" width="3.6" height="10" rx="0.8" fill="#34d399" />
      <rect x="17.4" y="12" width="3.6" height="13" rx="0.8" fill="#34d399" />
      <rect x="22.6" y="9" width="3.6" height="16" rx="0.8" fill="#34d399" />
      <path d="M6 13 L13 8.5 L19 11 L26 5.5" fill="none" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  USD: (
    <svg viewBox="0 0 32 32" className="h-[18px] w-[18px]" aria-hidden>
      <circle cx="16" cy="16" r="16" fill="#0f3d3a" />
      <text x="16" y="22.5" textAnchor="middle" fontSize="17" fontWeight="800" fill="#ffffff" fontFamily="inherit">$</text>
    </svg>
  ),
  BTC: (
    <svg viewBox="0 0 32 32" className="h-[18px] w-[18px]" aria-hidden>
      <circle cx="16" cy="16" r="16" fill="#c2410c" />
      <text x="16" y="22.5" textAnchor="middle" fontSize="16" fontWeight="800" fill="#ffffff" fontFamily="inherit">₿</text>
    </svg>
  ),
};

function MarketNewsPanel() {
  const { t, language } = useLanguage();
  const [filter, setFilter] = useState<"All" | NewsSymbol>("All");
  const [limit, setLimit] = useState(30);
  const [alerts, setAlerts] = useState<AlertSettings>(() => loadAlertSettings());
  // in-app reader: the selected story opens right here, no external bounce
  const [article, setArticle] = useState<NewsItem | null>(null);

  const updateAlerts = (patch: Partial<AlertSettings>) =>
    setAlerts((prev) => {
      const next = { ...prev, ...patch };
      saveAlertSettings(next);
      return next;
    });

  const { data, isLoading, isError, dataUpdatedAt, refetch, isFetching } = useQuery<NewsResponse>({
    queryKey: ["marketNews", language],
    queryFn: () => fetchNews(language),
    staleTime: 2 * 60 * 1000,
    refetchInterval: 5 * 60 * 1000,
  });

  const items = data?.items ?? [];
  // "All" view deliberately shows ONLY instrument-relevant stories (the feed
  // already drops anything that isn't tagged USD/XAU/EUR/GBP/NASDAQ/BTC).
  const filtered =
    filter === "All" ? items.filter((item) => item.symbols.length > 0) : items.filter((item) => item.symbols.includes(filter));
  const visible = filtered.slice(0, limit);

  return (
    <Card className="overflow-hidden border-border/60 bg-card/80 shadow-2xl">
      <CardHeader className="flex flex-col gap-3 border-b border-border/50 px-3 py-3 sm:px-6">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Newspaper className="h-5 w-5 shrink-0 text-primary" />
            <h2 className="truncate font-display text-lg font-semibold">{t("marketNews")}</h2>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {/* alert settings */}
            <Popover>
              <PopoverTrigger asChild>
                <button
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border/60 px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                  title={t("notifications")}
                  aria-label={t("notifications")}
                >
                  {alerts.enabled && (alerts.symbols.length > 0 || alerts.calEnabled) ? (
                    <BellRing className="h-3.5 w-3.5 text-primary" />
                  ) : (
                    <Bell className="h-3.5 w-3.5" />
                  )}
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-72">
                <AlertsSettingsPanel alerts={alerts} onChange={updateAlerts} />
              </PopoverContent>
            </Popover>
            <button
              onClick={() => refetch()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border/60 px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
              title={t("newsUpdated")}
            >
              <RefreshCw className={cn("h-3.5 w-3.5", isFetching && "animate-spin")} />
              {dataUpdatedAt ? timeAgo(dataUpdatedAt) : ""}
            </button>
          </div>
        </div>
            {/* P259 — liquid glass symbol filter bar */}
              {/* P286 (owner) — the chips are a notch SMALLER top-to-bottom
                  (30px tall, 18px icons) and the glass BAR's back is more
                  opaque: a solid dark base sits under the white glass gradient
                  so the page no longer shows through the pill row. */}
              <div className="relative inline-block max-w-full">
                <div aria-hidden className="pointer-events-none absolute -inset-x-6 -inset-y-4 -z-10 flex items-center justify-between opacity-70 blur-2xl">
                  <span className="h-10 w-28 rounded-full bg-red-900/60" />
                  <span className="h-10 w-24 rounded-full bg-purple-900/60" />
                  <span className="h-10 w-24 rounded-full bg-amber-800/60" />
                </div>
                <div className="news-glass-bar relative flex gap-1 overflow-x-auto rounded-[24px] p-[4px]">
                  {SYMBOLS.map((sym) => {
                    const active = filter === sym;
                    const color = SYMBOL_COLOR[sym];
                    return (
                      <button
                        key={sym}
                        onClick={() => { setFilter(sym); setLimit(30); }}
                        aria-pressed={active}
                        className={cn(
                          "flex h-[30px] min-w-fit shrink-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[15px] px-2.5 text-[11px] font-bold text-white transition-colors",
                          !active && "hover:bg-white/10",
                        )}
                        style={active ? { backgroundColor: `${color}4D`, boxShadow: `inset 0 1px 1px rgba(255,255,255,.75), inset 0 -2px 6px ${color}73, 0 4px 16px ${color}59` } : undefined}
                      >
                        <span className="h-[18px] w-[18px] shrink-0 overflow-hidden rounded-full">{SYMBOL_ICONS[sym]}</span>
                        {sym}
                      </button>
                    );
                  })}
                </div>
              </div>
      </CardHeader>
      <CardContent className="p-2 sm:p-4">
        {isLoading ? (
          <div className="flex items-center justify-center py-12 text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin" />
            <span className="ml-3 text-sm">{t("newsLoading")}</span>
          </div>
        ) : isError ? (
          <p className="py-12 text-center text-sm text-muted-foreground">{t("newsError")}</p>
        ) : visible.length === 0 ? (
          <p className="py-12 text-center text-sm text-muted-foreground">{t("newsEmpty")}</p>
        ) : (
          <div className="space-y-2">
            {visible.map((item) => (
              <button
                key={item.link}
                onClick={() => setArticle(item)}
                className="block w-full text-left rounded-xl border border-border/40 bg-background/40 px-4 py-3 transition-colors hover:border-primary/40 hover:bg-card/80"
              >
                <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1 font-semibold text-foreground/80">
                    <Globe2 className="h-3 w-3" />
                    {item.source}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock3 className="h-3 w-3" />
                    {timeAgo(item.publishedAt)}
                  </span>
                  {item.symbols.slice(0, 3).map((sym) => (
                    <span
                      key={sym}
                      className="rounded-full px-1.5 py-0.5 text-[10px] font-bold"
                      style={{
                        color: SYMBOL_COLOR[sym] ?? "#9ca3af",
                        backgroundColor: `${SYMBOL_COLOR[sym] ?? "#9ca3af"}1f`,
                      }}
                    >
                      {sym}
                    </span>
                  ))}
                </div>
                <p className="text-sm font-medium leading-snug text-foreground">{item.title}</p>
                {item.summary && (
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{item.summary}</p>
                )}
              </button>
            ))}
            {filtered.length > visible.length && (
              <div className="pt-1 text-center">
                <Button variant="outline" size="sm" className="rounded-full" onClick={() => setLimit((l) => l + 30)}>
                  +30 <ArrowUpRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
          </div>
        )}
        <ArticleDialog item={article} onClose={() => setArticle(null)} />
      </CardContent>
    </Card>
  );
}

export default function NewsPage() {
  const { t } = useLanguage();
  const [tab, setTab] = useState<"news" | "calendar">("news");

  // Entering the News section asks for Telegram-style browser notifications
  // right away (only when the browser hasn't decided yet).
  useEffect(() => {
    const s = loadAlertSettings();
    if (s.enabled && typeof Notification !== "undefined" && Notification.permission === "default") {
      requestBrowserPermission();
    }
  }, []);


  return (
    <div className="container mx-auto max-w-7xl px-3 py-4 sm:px-6 sm:py-8">
      {/* Page header */}
      <div className="mb-4 rounded-2xl border border-primary/20 bg-gradient-to-r from-primary/10 via-primary/5 to-transparent p-4 shadow-lg sm:mb-6 sm:p-6">
        <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-primary"><span className="h-2 w-2 animate-pulse rounded-full bg-success" />{t("macroPulseLive")}</div>
        <h1 className="flex items-center gap-2 text-2xl font-display font-bold text-gradient sm:gap-3 sm:text-3xl"><Newspaper className="h-7 w-7 shrink-0 text-primary sm:h-8 sm:w-8" />{t("news")}</h1>
        {/* P185 R2 (owner) — one step smaller on phones so the long
            instrument list never wraps into a 3rd line */}
        <p className="mt-2 max-w-2xl text-xs text-muted-foreground sm:text-sm">{t("newsDescription")}</p>
      </div>

      {/* Tabs — Market News | Economic Calendar. Both panels stay mounted so
          the calendar iframe and its filters are never destroyed. */}
      <div className="mb-4 flex gap-1.5" role="tablist" aria-label={t("news")}>
        <button
          role="tab"
          aria-selected={tab === "news"}
          onClick={() => setTab("news")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm transition-colors",
            tab === "news" ? "bg-primary/10 font-semibold text-primary" : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
          )}
        >
          <Newspaper className="h-4 w-4" />
          {t("marketNews")}
        </button>
        <button
          role="tab"
          aria-selected={tab === "calendar"}
          onClick={() => setTab("calendar")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm transition-colors",
            tab === "calendar" ? "bg-primary/10 font-semibold text-primary" : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
          )}
        >
          <CalendarDays className="h-4 w-4" />
          {t("economicCalendar")}
        </button>
      </div>

      {/* Market news feed */}
      <div className={tab === "news" ? "" : "hidden"}>
        <MarketNewsPanel />
      </div>

      {/* Economic calendar — the SAME workspace the Terminal uses */}
      <div className={tab === "calendar" ? "" : "hidden"}>
        <CalendarWorkspace />
      </div>
    </div>
  );
}
