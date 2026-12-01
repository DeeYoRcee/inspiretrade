import { useLocation } from "wouter";
import {
  Home, ChartCandlestick, Store, Newspaper, Activity, Gift,
} from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useLanguage } from "@/lib/language-context";
import { cn } from "@/lib/utils";

/**
 * P43 — dedicated mobile navigation: a fixed bottom tab bar with the primary
 * destinations plus a "More" bottom sheet holding every secondary page.
 * Touch-sized (h-14 rows, 44px+ targets), safe-area aware, active indicators
 * via wouter location. Desktop keeps the header pill bar — this component
 * renders nothing at md and above.
 * P63 — per the mobile-first phase spec: SIX of the seven primary sections
 * now sit in the bar (Dashboard, Terminal, Market, News, Prop Firm, Rewards);
 * the seventh primary section, Wallet, moved to the upper utility pill
 * (compact Wallet icon beside Theme/Account in the Navbar) so the bar stays
 * uncluttered. Secondary pages stay in the "More" sheet.
 */

const TABS: { href: string; icon: typeof Home; key: string | null; label: string | null }[] = [
  { href: "/", icon: Home, key: null, label: "Dashboard" },
  { href: "/terminal", icon: ChartCandlestick, key: "terminal", label: null },
  { href: "/market", icon: Store, key: "market", label: null },
  { href: "/news", icon: Newspaper, key: "news", label: null },
  { href: "/prop-firm", icon: Activity, key: "propFirm", label: null },
  { href: "/rewards", icon: Gift, key: "rewards", label: null },
];

export function MobileTabBar() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [location, navigate] = useLocation();

  if (!user) return null;

  // PHASE 94 — the terminal route hides the site tab bar on phones: the
  // trading terminal has its OWN full-height bottom action bar (see
  // MobileTerminalShell) and bottom sheets/dialogs must not have to fight
  // the site nav for space or z-order. Desktop is unaffected — this nav is
  // `md:hidden`, so it never rendered visually on md+ anyway.
  if (location.startsWith("/terminal")) return null;

  const isActive = (href: string) => (href === "/" ? location === "/" : location.startsWith(href));

  return (
    <>
      {/* bottom tab bar — phones only (md and above keep the header pill bar).
          P78b — the "More" tab is GONE per the owner's mobile spec: six fixed
          primary tabs, exactly like the PC header (which never moves on
          scroll). Secondary destinations (Profile, Leaderboard, Inventory,
          Titles, Premium, Admin) stay reachable through the top-right
          Account dropdown. */}
      <nav
        aria-label="Mobile navigation"
        /* P83 — the bar is a flex ROW of the app shell (see AppLayout), not a
           fixed overlay: the shell never scrolls and this row sits below the
           main content viewport, so it cannot move, cannot be pushed away,
           and content cannot hide behind it. Safe-area padding stays. */
        className="z-[60] grid shrink-0 grid-cols-6 border-t border-border/60 bg-background md:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        {TABS.map((item) => {
          const { href, icon: Icon, key } = item;
          const active = isActive(href);
          return (
            <button
              key={href}
              onClick={() => { if (!active) navigate(href); }}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex h-[52px] flex-col items-center justify-center gap-0.5 text-[9px] font-medium transition-colors active:bg-accent/40",
                active ? "text-primary" : "text-muted-foreground",
              )}
            >
              <Icon className={cn("h-[18px] w-[18px]", active && "drop-shadow-[0_0_8px_hsl(var(--primary)/0.6)]")} />
              <span className="max-w-full truncate px-0.5">{item.key ? t(item.key) : item.label}</span>
              {active && <span className="absolute top-0 h-0.5 w-8 rounded-full bg-primary" />}
            </button>
          );
        })}
      </nav>
    </>
  );
}
