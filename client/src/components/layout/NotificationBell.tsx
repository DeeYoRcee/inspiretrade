import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Bell, BellRing, CalendarDays, CheckCheck, Dna, LineChart, Newspaper, Radar, Trash2, Trophy, Wallet, Wrench, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";
import { SYMBOL_COLOR } from "@/lib/news-api";
import { cn } from "@/lib/utils";
import {
  ALERTS_CHANGED_EVENT,
  clearAlertLog,
  getAlertLog,
  getUnreadCount,
  markAllAlertsRead,
  type AlertLogEntry,
} from "@/lib/notifications";
import {
  deleteNotif, getNotifItems, markAllNotifsRead, markNotifRead,
  subscribeNotificationCenter, type NotifCategory, type NotifItem,
} from "@/lib/notification-center";
import {
  hydrateNotifPrefs, isNotifVisible, playNotifChime, type NotificationPrefs,
} from "@/lib/notification-prefs";

function timeAgo(ts: number): string {
  const m = Math.floor((Date.now() - ts) / 60000);
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

/* P259 — ONE row of underline text tabs (the round pill filters are gone).
   "All" shows everything, including the types whose pills were removed
   (challenges / wallet / rewards / community / payout live under All). */
type TabId = "all" | "trading" | "levels" | "news" | "calendar" | "system";
const TABS: { id: TabId; label: string; match: NotifCategory[] }[] = [
  { id: "all", label: "All", match: ["news", "calendar", "alert", "system", "payout", "trading", "challenges", "wallet", "rewards", "community", "levels"] },
  { id: "trading", label: "Trading", match: ["trading", "alert"] },
  { id: "levels", label: "Level", match: ["levels"] },
  { id: "news", label: "News", match: ["news"] },
  { id: "calendar", label: "Calendar", match: ["calendar"] },
  { id: "system", label: "System", match: ["system"] },
];

function CategoryIcon({ category, symbol }: { category: NotifCategory; symbol?: string }) {
  if (category === "news") return <Newspaper className="h-2.5 w-2.5" />;
  if (category === "calendar") return <CalendarDays className="h-2.5 w-2.5" />;
  if (category === "alert") return <Radar className="h-2.5 w-2.5" />;
  if (category === "wallet" || category === "payout") return <Wallet className="h-2.5 w-2.5" />;
  if (category === "trading") return <LineChart className="h-2.5 w-2.5" />;
  if (category === "challenges") return <Trophy className="h-2.5 w-2.5" />;
  if (category === "rewards") return <Dna className="h-2.5 w-2.5" />;
  if (category === "levels") return <TrendingUp className="h-2.5 w-2.5" />;
  return <Wrench className="h-2.5 w-2.5" />;
}

const CATEGORY_LABEL: Record<NotifCategory, string> = {
  news: "News", calendar: "Calendar", alert: "Alert", system: "System", payout: "Payout",
  trading: "Trading", challenges: "Challenges", wallet: "Wallet", rewards: "Rewards", community: "Community",
  levels: "Levels & XP",
};

/**
 * PHASE 47 Part 2 — the UNIFIED Notification Center (navbar bell).
 * P259: underline text tabs (All · Trading · Level · News · Calendar · System),
 * TP/SL hit badges with symbol/time/PnL, level rewards as gold chips taken
 * from the real notification body, news dedup. Same synced RTDB store.
 */
export function NotificationBell() {
  const { t, language } = useLanguage();
  // P187 R1 — withdrawal records carry the owner's Uzbek wording (bodyUz);
  // uz readers see it verbatim, everyone else the English body.
  const bodyFor = (n: NotifItem) => (language === "uz" && n.bodyUz ? n.bodyUz : n.body);
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const reduced = useReducedMotion();
  const [items, setItems] = useState<NotifItem[]>([]);
  const [localUnread, setLocalUnread] = useState(0);
  const [filter, setFilter] = useState<TabId>("all");
  const [open, setOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);
  const seenIds = useRef<Set<string> | null>(null); // null = first load (no toast storm)

  const refresh = () => {
    const next = getNotifItems();
    setItems(next);
    setLocalUnread(getUnreadCount());
    // P155 — arrival detection: brand-new synced unread records → toast + chime
    if (seenIds.current !== null) {
      const fresh = next.filter((n) => n.source === "synced" && !n.readAt && !seenIds.current!.has(n.id)).slice(0, 3);
      const active = prefs ?? (null as NotificationPrefs | null);
      for (const n of fresh) {
        if (active && !isNotifVisible(active, n.category, n.priority)) continue;
        if (active?.inAppToast !== false) {
          toast({ title: n.title, description: bodyFor(n) ?? undefined });
        }
        playNotifChime();
      }
    }
    seenIds.current = new Set(next.map((n) => n.id));
  };

  useEffect(() => {
    refresh();
    return subscribeNotificationCenter(refresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void hydrateNotifPrefs().then(setPrefs);
  }, []);

  const openItem = (n: NotifItem) => {
    if (n.source === "synced") void markNotifRead(n.id).then(refresh);
    else markAllAlertsRead();
    if (n.url) {
      setOpen(false);
      navigate(n.url);
    }
  };

  const clearAll = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    clearAlertLog();
    void import("@/lib/notification-center").then((m) => m.clearNotifs()).then(refresh);
    setConfirmClear(false);
  };

  const filtered = useMemo(() => {
    const f = TABS.find((x) => x.id === filter) ?? TABS[0];
    const seenNews = new Set<string>();
    return items
      .filter((n) => f.match.includes(n.category))
      .filter((n) => (prefs ? isNotifVisible(prefs, n.category, n.priority) : true))
      .filter((n) => {
        // P259 — never show the same news item twice
        if (n.category !== "news") return true;
        const key = n.title.trim().toLowerCase();
        if (seenNews.has(key)) return false;
        seenNews.add(key);
        return true;
      });
  }, [items, filter, prefs]);
  // unread = synced records with readAt==null + the legacy local log marker
  const unread = useMemo(() => {
    const remoteUnread = items.filter((n) => n.source === "synced" && !n.readAt).length;
    return remoteUnread + localUnread;
  }, [items, localUnread]);

  return (
    <DropdownMenu modal={false} open={open} onOpenChange={(o) => { setOpen(o); setConfirmClear(false); if (o) refresh(); }}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" aria-label={t("notifications")} title={t("notifications")} className="relative h-8 w-9 rounded-full p-0 sm:h-9">
          {/* P160 #7 — the bell morphs (scale+tilt spring) between its
              idle and has-unread states instead of a hard swap */}
          <motion.span
            key={unread > 0 ? "ring" : "bell"}
            initial={{ scale: 0.6, rotate: -14, opacity: 0 }}
            animate={{ scale: 1, rotate: 0, opacity: 1 }}
            transition={{ type: "spring", stiffness: 420, damping: 22 }}
            className="inline-flex"
          >
            {unread > 0 ? <BellRing className="h-4 w-4 text-primary" /> : <Bell className="h-4 w-4" />}
          </motion.span>
          {unread > 0 && (
            <motion.span
              className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground"
              initial={reduced ? false : { scale: 0.4 }}
              animate={{ scale: [1, 1.18, 1] }}
              transition={reduced ? { duration: 0.15 } : { duration: 0.9, repeat: Infinity, repeatDelay: 2.4 }}
            >
              {unread > 9 ? "9+" : unread}
            </motion.span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="glass-panel w-[min(23rem,calc(100vw-1.5rem))] border-border/60">
        <div className="flex items-center justify-between px-3 pt-2">
          <span className="text-sm font-semibold">{t("notifications")}</span>
          <div className="flex items-center gap-1">
            <button
              title="Mark all as read"
              onClick={() => { markAllAlertsRead(); void markAllNotifsRead(); refresh(); }}
              className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
            >
              <CheckCheck className="h-3.5 w-3.5" />
            </button>
            <button
              title={confirmClear ? "Tap again to delete everything" : "Clear all"}
              onClick={clearAll}
              className={cn(
                "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs transition-colors",
                confirmClear ? "bg-destructive/15 font-semibold text-destructive" : "text-muted-foreground hover:text-destructive",
              )}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {confirmClear && <span className="text-[10px]">sure?</span>}
            </button>
          </div>
        </div>
        {/* P259 — underline text tabs: All · Trading · Level · News · Calendar · System */}
        <div className="flex gap-4 overflow-x-auto border-b border-[#33201f] px-3 pt-1">
          {TABS.map((c) => (
            <button
              key={c.id}
              onClick={() => setFilter(c.id)}
              className={cn(
                "-mb-px whitespace-nowrap border-b-[3px] px-0.5 pb-1.5 pt-1 text-xs font-medium transition-colors",
                filter === c.id ? "border-[#ef4444] text-white" : "border-transparent text-[#b3a8a8] hover:text-white",
              )}
            >
              {c.label}
            </button>
          ))}
        </div>
        <DropdownMenuSeparator />
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center gap-1.5 px-3 py-7 text-center">
            <motion.span
              animate={reduced ? undefined : { rotate: [0, -10, 10, 0] }}
              transition={{ duration: 2.6, repeat: Infinity, ease: "easeInOut" }}
            >
              <Bell className="h-6 w-6 text-muted-foreground/40" />
            </motion.span>
            <p className="text-xs font-medium text-muted-foreground">All caught up</p>
            <p className="text-[10px] text-muted-foreground/70">{t("alertsEmpty")}</p>
          </div>
        ) : (
          <div className="max-h-[min(22rem,50dvh)] overflow-y-auto">
            {filtered.map((n) => {
              const color = SYMBOL_COLOR[n.symbol ?? ""] ?? (n.category === "alert" ? "#fbbf24" : n.category === "wallet" || n.category === "payout" ? "#38bdf8" : n.category === "challenges" ? "#a78bfa" : n.category === "rewards" ? "#34d399" : n.category === "trading" ? "#f59e0b" : "#9ca3af");
              const critical = n.priority === "critical";
              // P259 — TP/SL hit badges on trading alerts
              const tpSl = n.category === "trading" || n.category === "alert"
                ? /take[\s-]*profit|\btp\b/i.test(n.title) ? "TP HIT"
                  : /stop[\s-]*loss|\bsl\b/i.test(n.title) ? "SL HIT"
                  : null
                : null;
              // P259 — level rewards come from the real notification body, never hardcoded
              const notifBody = bodyFor(n);
              const levelChips = n.category === "levels" && notifBody
                ? notifBody.split(/[,;·|]+/).map((x) => x.trim()).filter(Boolean)
                : [];
              return (
                <div
                  key={`${n.source}-${n.id}`}
                  className={cn("group flex w-full items-start gap-2.5 px-3 py-2 transition-colors hover:bg-accent/50", n.source === "synced" && !n.readAt && "bg-primary/5")}
                >
                  <button onClick={() => void openItem(n)} className="flex min-w-0 flex-1 items-start gap-2.5 text-left">
                    {tpSl ? (
                      <span className="relative mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold" style={{ color: tpSl === "TP HIT" ? "#4ade80" : "#fca5a5", backgroundColor: tpSl === "TP HIT" ? "#22c55e26" : "#ef444426" }}>
                        {tpSl}
                        {n.symbol && <span className="font-semibold text-foreground">{n.symbol}</span>}
                      </span>
                    ) : (
                      <span className="relative mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold" style={{ color, backgroundColor: `${color}1f` }}>
                        <CategoryIcon category={n.category} symbol={n.symbol} />
                        {n.symbol ?? CATEGORY_LABEL[n.category] ?? n.category}
                        {critical && <span className="absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-destructive" />}
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate text-xs", n.source === "synced" && !n.readAt ? "font-semibold text-foreground" : "font-medium text-foreground/90")}>{n.title}</span>
                      {levelChips.length > 0 ? (
                        <span className="mt-1 flex flex-wrap gap-1">
                          {levelChips.map((c, i) => (
                            <span key={i} className="rounded-full border border-amber-400/40 bg-amber-400/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">{c}</span>
                          ))}
                        </span>
                      ) : (
                        notifBody && <span className="block truncate text-[10px] text-muted-foreground">{notifBody}</span>
                      )}
                      <span className="block text-[10px] text-muted-foreground">
                        {n.symbol && tpSl ? `${n.symbol} · ` : ""}
                        {CATEGORY_LABEL[n.category] ?? n.category} · {timeAgo(n.at)}
                        {n.netUsd != null && (
                          <span className={cn("font-bold", n.netUsd >= 0 ? "text-[#4ade80]" : "text-[#fca5a5]")}>
                            {" · "}{n.netUsd >= 0 ? "+" : ""}{n.netUsd.toFixed(0)}$
                          </span>
                        )}
                        {n.priority === "important" && !critical ? " · important" : critical ? " · critical" : ""}
                      </span>
                    </span>
                  </button>
                  <button
                    title="Delete notification"
                    onClick={() => { if (n.source === "synced") void deleteNotif(n.id).then(refresh); else { clearAlertLog(); refresh(); } }}
                    className="mt-0.5 shrink-0 text-muted-foreground/0 transition-colors hover:text-destructive group-hover:text-muted-foreground"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate("/terminal")} className="cursor-pointer gap-2">
          <Radar className="h-4 w-4" />
          Trading alerts manager
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
