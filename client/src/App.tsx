import { XpToaster } from "@/lib/xp-toast";
import React, { useCallback, startTransition } from "react";
import { Analytics } from "@vercel/analytics/react";
import { Router as WouterRouter, Switch, Route, useLocation, useRoute, Redirect } from "wouter";
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "framer-motion";
import { queryClient } from "./lib/queryClient";
import { TermsPage, PrivacyPolicyPage, RiskDisclaimerPage, PricingPage } from "@/pages/LegalPages";
import { QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { ThemeProvider } from "@/lib/theme-context";
import { LanguageProvider, useLanguage } from "@/lib/language-context";
import { clearWhopPending } from "@/lib/whop";
import { Navbar } from "@/components/layout/Navbar";
import { cn } from "@/lib/utils";
import { MobileTabBar } from "@/components/layout/MobileTabBar";
import { LevelUpWatcher } from "@/components/level/LevelUpCelebration";
import { GiveawayPopup } from "@/components/giveaway/GiveawayPopup";
import { GiveawayModalHost } from "@/components/giveaway/GiveawayModalHost";
import { ThemeBackdrop } from "@/components/layout/ThemeBackdrop";
import NotFound from "@/pages/not-found";
import VerifyEmailScreen from "@/pages/VerifyEmailPage";
const TitlesPage = React.lazy(() => import("@/pages/TitlesPage"));
const Dashboard = React.lazy(() => import("@/pages/Dashboard"));
import AuthPage from "@/pages/AuthPage";
const YandexAutoplacement = React.lazy(() => import("@/components/YandexAutoplacement"));
const AdsSuspense = () => null;
const PremiumPage = React.lazy(() => import("@/pages/PremiumPage"));
const NewsPage = React.lazy(() => import("@/pages/NewsPage"));
const PublicProfilePage = React.lazy(() => import("@/pages/PublicProfilePage"));
const FreeTerminalLanding = React.lazy(() => import("@/pages/FreeLandingPages").then((m) => ({ default: m.FreeTerminalLanding })));
const FreeJournalLanding = React.lazy(() => import("@/pages/FreeLandingPages").then((m) => ({ default: m.FreeJournalLanding })));
const OnlineTerminalLanding = React.lazy(() => import("@/pages/FreeLandingPages").then((m) => ({ default: m.OnlineTerminalLanding })));
const EconomicCalendarLanding = React.lazy(() => import("@/pages/FreeLandingPages").then((m) => ({ default: m.EconomicCalendarLanding })));
const MarketNewsLanding = React.lazy(() => import("@/pages/FreeLandingPages").then((m) => ({ default: m.MarketNewsLanding })));
const PerformanceTrackerLanding = React.lazy(() => import("@/pages/FreeLandingPages").then((m) => ({ default: m.PerformanceTrackerLanding })));
const PartnerProgramLanding = React.lazy(() => import("@/pages/FreeLandingPages").then((m) => ({ default: m.PartnerProgramLanding })));
import {
  FreePropAccountLanding, HowToFreePropLanding, TradingRewardsLanding, FreeFundedAccountLanding,
  FundedTradingAccountLanding, FreeForexTerminalLanding, XauusdChartLanding, ForexJournalLanding,
  JournalStatsLanding, PropChallengesLanding, TwoStepChallengeLanding, InstantFundingLanding,
} from "@/pages/SeoLandingPages";
const PropFirmPage = React.lazy(() => import("@/pages/PropFirmPage"));
const LeaderboardPage = React.lazy(() => import("@/pages/LeaderboardPage"));
const RewardsPage = React.lazy(() => import("@/pages/RewardsPage"));
const LevelsPage = React.lazy(() => import("@/pages/LevelsPage"));
const ProfilePage = React.lazy(() => import("@/pages/ProfilePage"));
const PartnerPage = React.lazy(() => import("@/pages/PartnerPage"));
const MarketPage = React.lazy(() => import("@/pages/MarketPage"));
const InventoryPage = React.lazy(() => import("@/pages/InventoryPage"));
// Phase 23 BUG-2: lazy route — the terminal is the heaviest page (chart
// engine + indicator suite); code-splitting it keeps every OTHER page's first
// paint free of that download
const TerminalPage = React.lazy(() => import("@/pages/TerminalPage"));
const WalletPage = React.lazy(() => import("@/pages/WalletPage"));
const AdminPage = React.lazy(() => import("@/pages/AdminPage"));
const CertificatePage = React.lazy(() => import("@/pages/CertificatePage"));
const PayoutCertificatePage = React.lazy(() => import("@/pages/PayoutCertificatePage"));
// P99.4 — payout-approved announcement modal
const PayoutApprovedModal = React.lazy(() => import("@/components/wallet/PayoutApprovedModal").then((m) => ({ default: m.PayoutApprovedModal })));
// P219 (owner) — prop trading profit XP celebration toast (gold, exactly-once)
const ProfitXpToast = React.lazy(() => import("@/components/level/ProfitXpToast").then((m) => ({ default: m.ProfitXpToast })));
import { InstallPrompt } from "@/components/InstallPrompt";
import { LegacyDomainBanner } from "@/components/LegacyDomainBanner";
import { GlobalChat } from "@/components/chat/GlobalChat";
import { AlertsEngine } from "@/components/news/AlertsEngine";
import { TradingAlertsEngine } from "@/components/terminal/TradingAlertsEngine";
import { DailyRewardDialog } from "@/components/rewards/DailyRewardDialog";
import { FramesSection } from "@/components/profile/FramesSection";
import { PremiumNudge } from "@/components/premium/PremiumNudge";
import { MusicPlayer } from "@/components/music/MusicPlayer";
import { useIsAdmin } from "@/hooks/use-admin";
import { useEconomyInvalidator } from "@/hooks/use-economy";
import { authedFetch } from "@/lib/api";
import { captureRefFromUrl, clearStoredRef, peekStoredRef, shouldAttemptStoredReferral } from "@/lib/referral";
import { useTerminalSettings, setTerminalSettingsUser } from "@/lib/terminal-settings";
import { setInstrumentSettingsUser } from "@/lib/instrument-settings";
import { useActivityBeacon } from "@/lib/activity-beacon";
import { setWatchlistsUser } from "@/lib/watchlists";
import { loadChartSettingsCloud , saveChartSettingsCloud } from "@/lib/chart-persistence";
import { Activity } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

/**
 * Phase 21 — wires the unified settings/watchlist stores to the signed-in
 * user (LS mirror instant + RTDB sync) and applies the global appearance
 * settings (base font size + density class) to the document root.
 */
function SettingsSync() {
  const { user } = useAuth();
  const ts = useTerminalSettings();
  useEffect(() => {
    const uid = user?.uid || null;
    void setTerminalSettingsUser(uid);
    void setInstrumentSettingsUser(uid);
    void setWatchlistsUser(uid);
    // P64R4 user request — the magnet shipped ON and must never turn itself
    // back on: a one-time flip for existing saved blobs, applied AFTER the
    // cloud merge (and cloud-corrected) so the stale cloud cannot re-enable it.
    const MAGNET_FLAG = "it_magnet_default_off";
    const magnetFlip = (() => {
      try {
        if (localStorage.getItem(MAGNET_FLAG)) return false;
        localStorage.setItem(MAGNET_FLAG, "1");
        return true;
      } catch { return false; }
    })();
    const persistMerged = (merged: Record<string, unknown>) => {
      try {
        localStorage.setItem("it_chart_settings", JSON.stringify(merged));
        window.dispatchEvent(new CustomEvent("it_chart_settings_changed", { detail: merged }));
      } catch { /* private mode */ }
      if (uid && magnetFlip) saveChartSettingsCloud(uid, merged);
    };
    // P41 — restore the user's chart look (candle colors, chart type) from
    // RTDB; the LS mirror is the offline cache, the cloud copy is canonical.
    // P64R4: every chart-settings writer now cloud-saves on change (see
    // applyChartSettings), so "cloud over local" can no longer resurrect an
    // older theme after a preset click.
    if (uid) {
      void loadChartSettingsCloud(uid).then((cloud) => {
        let base: Record<string, unknown> = {};
        try {
          const localRaw = localStorage.getItem("it_chart_settings");
          if (localRaw) base = JSON.parse(localRaw) as Record<string, unknown>;
        } catch { /* private mode */ }
        const cfg: Record<string, unknown> = { ...(cloud && typeof cloud === "object" ? cloud : {}) };
        // P77 — NEWER-STAMP WINS. applyChartSettings stamps every local write
        // with savedAt and the cloud write flushes on page hide; comparing the
        // stamps here means a stale cloud copy can never resurrect an older
        // theme over the user's latest local pick (the "theme not saved"
        // report), while a genuinely newer cloud blob (another device) still
        // wins. No stamps at all → the local blob wins (it is the device's
        // last state; the next write stamps it).
        const localSavedAt = Number(base.savedAt) || 0;
        const cloudSavedAt = Number(cfg.savedAt) || 0;
        const merged = cloudSavedAt > localSavedAt ? { ...base, ...cfg } : { ...cfg, ...base };
        if (magnetFlip) { merged.magnet = false; merged.magnetMode = 0; }
        persistMerged(merged);
      });
    } else if (magnetFlip) {
      try {
        const localRaw = localStorage.getItem("it_chart_settings");
        if (localRaw) {
          const merged = JSON.parse(localRaw) as Record<string, unknown>;
          if (merged.magnet === true || merged.magnetMode === 1) {
            merged.magnet = false;
            merged.magnetMode = 0;
            persistMerged(merged);
          }
        }
      } catch { /* private mode */ }
    }
  }, [user?.uid]);
  useEffect(() => {
    document.documentElement.style.fontSize = `${ts.appearance.fontSize}px`;
    document.documentElement.classList.toggle("density-cozy", ts.appearance.density === "cozy");
  }, [ts.appearance.fontSize, ts.appearance.density]);
  return null;
}

function PremiumSuccessHandler() {
  const { user } = useAuth();
  const { toast } = useToast();
  const { t } = useLanguage();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!user || !window.location.search.includes("premium=success")) return;
    window.history.replaceState(null, "", "/");
    // P45 §6 — the payment completed on Whop; clear the pending flag and
    // re-verify (the server verify self-heals the entitlement when the
    // webhook has not landed yet)
    clearWhopPending(user.uid);
    queryClient.invalidateQueries({ queryKey: ["premiumStatus", user.uid] });
    toast({ title: t("premiumThanks") });
  }, [user]);

  return null;
}

/**
 * Referral pipeline:
 * 1. On mount, capture `?ref=CODE` from the URL into localStorage.
 * 2. When a (fresh) account signs in, POST the code to /api/referral?action=apply.
 *    The server credits +100 INSP to the new user and +250 INSP to the referrer.
 */
function ReferralApplier() {
  const { user } = useAuth();
  const { toast } = useToast();
  const { t } = useLanguage();
  const invalidate = useEconomyInvalidator();

  useEffect(() => {
    captureRefFromUrl();
  }, []);

  useEffect(() => {
    if (!user) return;
    const stored = peekStoredRef();
    if (!stored) return;
    (async () => {
      try {
        // PHASE 101.1 — the agreed 30-day window, measured on REGISTRATION:
        // an account created within 30 days of the click claims (retries after
        // a transient failure included); an account older than the click never
        // claims (no retroactive attribution). The server re-checks both rules
        // (REFERRAL_EXPIRED / REFERRAL_RETROACTIVE) with its own clocks — this
        // guard only avoids doomed calls.
        const created = new Date(user.metadata.creationTime || Date.now()).getTime();
        if (!shouldAttemptStoredReferral(created)) {
          clearStoredRef();
          return;
        }
        await authedFetch("/api/referral?action=apply", { code: stored.code, clickedAt: stored.clickedAt ?? undefined });
        clearStoredRef();
        invalidate();
        toast({ title: t("referralAppliedTitle"), description: t("referralAppliedBody") });
      } catch (error: any) {
        const msg = String(error?.message || "");
        // Permanent rejections — give up and surface WHY (was silent before).
        if (/ALREADY_REFERRED|BAD_CODE|CODE_NOT_FOUND|SELF_REFERRAL|REFERRAL_EXPIRED|REFERRAL_RETROACTIVE|409|400|404|410/.test(msg)) {
          clearStoredRef();
          toast({ title: t("referralFailedTitle"), description: msg.slice(0, 140), variant: "destructive" });
        }
        // Transient failures (network/500): KEEP the code — retried on next login.
      }
    })();
  }, [user]);

  return null;
}

// P150 (owner) — the "For advertising & inquiries / Telegram" footer block was
// REMOVED from everywhere: the AppFooter component and all three mount points
// are gone (the i18n key footerInquiries was removed with them).


/**
 * P161 — publish the REAL shell chrome height (navbar + mobile tab bar) as
 * --shell-chrome on <html>, measured with a ResizeObserver (the navbar wraps
 * differently per breakpoint and the tab bar embeds the iOS safe-area inset,
 * so constants drift). index.css turns every `.min-h-screen` inside the shell
 * main into "fill the visible main area" with it — the global scroll-boundary
 * normalization. Removed on unmount so public pages keep raw viewport math.
 */
function useShellChromeVar() {
  useEffect(() => {
    const root = document.documentElement;
    const navbar = document.querySelector<HTMLElement>(".app-shell-root > header");
    const tabbar = document.querySelector<HTMLElement>('.app-shell-root > [aria-label="Mobile navigation"]');
    const update = () => {
      const chrome = (navbar?.offsetHeight ?? 0) + (tabbar?.offsetHeight ?? 0);
      if (chrome > 0) root.style.setProperty("--shell-chrome", `${chrome}px`);
    };
    update();
    const ro = new ResizeObserver(update);
    if (navbar) ro.observe(navbar);
    if (tabbar) ro.observe(tabbar);
    window.addEventListener("resize", update);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", update);
      root.style.removeProperty("--shell-chrome");
    };
  }, []);
}

function AppLayout({ children }: { children: ReactNode }) {
  // Phase 32: mandatory email verification — unverified accounts see the
  // verification screen instead of the app (Google accounts are verified).
  const { user } = useAuth();
  // P184 R2 (owner) — hide the floating chat inside the phone terminal
  const [chatLoc] = useLocation();
  const phoneTerminalChatHidden =
    typeof window !== "undefined"
    && (window.matchMedia?.("(max-width: 1023px)").matches ?? false)
    && chatLoc.startsWith("/terminal");
  // P83 — the mobile app shell: while the authenticated layout is mounted on
  // a phone-width viewport, the document never scrolls (html.it-app-shell in
  // index.css). The main content viewport between the header and the six-tab
  // bar is the only scrolling surface, so the bottom navigation can never be
  // dragged by page movement or URL-bar collapse. Removed on unmount so
  // signed-out public pages keep normal document scrolling.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("it-app-shell");
    return () => root.classList.remove("it-app-shell");
  }, []);
  useShellChromeVar();

  // P99.11 — scroll-lock leak watchdog. Radix dialogs lock the page behind
  // them with body[data-scroll-locked] + body { pointer-events: none }; if a
  // dialog goes away through any path Radix does not see (SPA route change
  // while a modal is open, an exception during unmount, a counter race) the
  // lock is never released and the phone cannot scroll or tap anything until
  // a reload — the intermittent "dashboard is stuck" reports. If NO dialog
  // content is actually mounted, a stale lock is always wrong: clear it.
  // Genuinely open dialogs keep their lock (the guard below never fires).
  // P298 (owner) — the watchdog now runs every 300ms (was 1500ms): the
  // Christmas Giveaway popup opens INSTANTLY on site entry (P287), so a
  // body-level pointer-events lock left behind by an abruptly-unmounting
  // dialog made the popup's X/Join AND the whole dashboard dead for up to
  // 1.5s — the "popup bosilmayapti, keyin bosilyapti" report. 300ms bounds
  // the dead window to one watchdog tick; the popup/modal also carry
  // explicit pointer-events-auto so their own buttons work even while the
  // body is still locked.
  useEffect(() => {
    const heal = () => {
      const dialogOpen = document.querySelector(
        '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]',
      );
      if (dialogOpen) return;
      if (document.body.getAttribute("data-scroll-locked")) {
        document.body.removeAttribute("data-scroll-locked");
      }
      if (document.body.style.pointerEvents === "none") {
        document.body.style.pointerEvents = "";
      }
    };
    const id = window.setInterval(heal, 300);
    window.addEventListener("popstate", heal);
    document.addEventListener("visibilitychange", heal);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("popstate", heal);
      document.removeEventListener("visibilitychange", heal);
    };
  }, []);
  if (user && user.emailVerified === false) return <VerifyEmailScreen />;
  return (
    <div className="app-shell-root flex h-[100dvh] flex-col overflow-hidden md:h-auto md:min-h-screen md:overflow-visible">
      <ThemeBackdrop />
      {/* P268 — the giveaway popup fires on EVERY signed-in page entry
          (login, revisit, refresh) and the pill stays available app-wide */}
      {/* P271 — the Giveaway popup on EVERY authed site entry (once per
          page load, even after joining); sequences after the Daily Reward
          dialog via the shared z-check in the popup's own mount logic. */}
      <GiveawayPopup onViewGiveaway={() => window.dispatchEvent(new CustomEvent("it-giveaway:open"))} />
      <Navbar />
      {/* P83 — the app's only scrolling surface on mobile (flex-1 min-h-0).
          The tab bar is a flex sibling below it, NOT an overlay: content can
          never hide behind it and it can never be pushed out of position.
          The footer rides INSIDE the scroll flow on mobile and stays at the
          document end on desktop. */}
      <main className="app-shell-main relative flex min-h-0 flex-1 flex-col md:overflow-visible">
        {children}
      </main>
      <MobileTabBar />
      <PremiumSuccessHandler />
      {/* P184 R2 (owner) — the chat bubble hides inside the PHONE terminal
          (clutter over the chart); desktop keeps it. AppLayout subscribes to
          the route so the bubble reappears the moment the user leaves. */}
      {!phoneTerminalChatHidden && <GlobalChat />}
      {/* P78 — server-confirmed level-up celebration, mounted once app-wide */}
      <LevelUpWatcher />
    </div>
  );
}

function LoadingScreen() {
  // Phase 34d: the splash entry chime was removed per user request
  // P202 (owner) — the logo enters in ONE place: a fixed full-viewport
  // overlay, dead-center, no pulse. A mid-session Suspense fallback used to
  // render in document flow (below the navbar), which read as the logo
  // "dropping" slightly lower just before the app appeared — impossible now,
  // the splash always covers the whole viewport from the exact center.
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center" style={{ background: "#09090c" }}>
      {/* P205 (owner) — the wordmark breathes while the app loads: a soft
          fade on/off loop instead of a static image */}
      <img src="/logo.png" alt="InspireTrade" draggable={false} className="splash-logo-fade h-6 max-w-[72vw] w-auto object-contain lg:h-16 lg:max-w-none" />
    </div>
  );
}

// P208 (owner) — back to a quick 0.5s entry splash (the 3s hold felt long);
// shells that mount LATER inside the same session (mobile shell,
// public-profile shell) keep their own 0.5s hold as well.
const ENTRY_SPLASH_MS = 500;
const SHELL_SPLASH_MS = 500;
let splashShellMountedOnce = false;
function useSplashHold(): boolean {
  const [splashHold, setSplashHold] = React.useState(true);
  const ms = splashShellMountedOnce ? SHELL_SPLASH_MS : ENTRY_SPLASH_MS;
  React.useEffect(() => {
    splashShellMountedOnce = true;
    const t = setTimeout(() => setSplashHold(false), ms);
    return () => clearTimeout(t);
  }, [ms]);
  return splashHold;
}

/**
 * PHASE 98.3 — PERSISTENT APP SHELL. Every authed route renders the SAME
 * AuthedShell component; wouter's Switch has no key on the matched element,
 * so React keeps the instance alive across route changes and only the INNER
 * Switch swaps the page. Navbar, GlobalChat (RTDB listeners), MobileTabBar,
 * ThemeBackdrop (canvas), footers and the watchers therefore mount ONCE for
 * the whole signed-in session instead of tearing down and re-initialising on
 * EVERY navigation — that per-click shell rebuild was the reported slowdown
 * (guest SPA routing itself measures ~1ms to URL change / ~25ms to paint).
 */
function AuthedShell() {
  const { user, loading } = useAuth();
  // P329 — the user-activity beacon mounts ONCE for the whole signed-in
  // session: presence/{uid} + today's activityDays/{uid} self-writes feed
  // the Owner Panel's live-activity/analytics surfaces. Silent degradation
  // when the RTDB rules are not yet published.
  useActivityBeacon(user?.uid);
  // Idle prefetch of the authed route chunks once signed in: static dynamic
  // imports resolve to the same built chunks React.lazy uses, so the module
  // cache dedupes and the first click on each section pays no network fetch.
  React.useEffect(() => {
    if (!user) return;
    const w = window as any;
    const idle = w.requestIdleCallback || ((cb: () => void) => setTimeout(cb, 1500));
    const id = idle(() => {
      import("@/pages/MarketPage");
      import("@/pages/TerminalPage");
      import("@/pages/WalletPage");
      import("@/pages/PropFirmPage");
      import("@/pages/RewardsPage");
      import("@/pages/LeaderboardPage");
      import("@/pages/LevelsPage");
      import("@/pages/ProfilePage");
      import("@/pages/InventoryPage");
      import("@/pages/TitlesPage");
      import("@/pages/AdminPage");
      import("@/pages/CertificatePage");
      // P118 (owner) — NewsPage used to be fetched ONLY on first /news open;
      // with no nearby Suspense boundary the lazy suspension blanked the whole
      // app and the section "opened like a page reload". Preload it here and
      // give the keep-alive render its own boundary (both below).
      import("@/pages/NewsPage");
    });
    return () => { if (w.cancelIdleCallback) w.cancelIdleCallback(id); };
  }, [user]);
  // P206 (owner) — site ENTRY holds the wordmark 3s; later shell mounts keep 2s.
  const splashHold = useSplashHold();
  if (loading || splashHold) return <LoadingScreen />;
  if (!user) return <AuthPage />;
  return <AppLayout><AuthedPages /></AppLayout>;
}

/** Inner page switch — the only thing that swaps on navigation. */

// P153 — iOS-STYLE PAGE TRANSITIONS. Canonical nav order gives every route an
// index: a navigation to a HIGHER index slides content in from the right
// (and the old page out to the left); a LOWER index (including browser back)
// plays the reverse. Unknown/deep routes sort last (always "forward").
const P153_ROUTE_ORDER = ["/", "/market", "/terminal", "/news", "/prop-firm", "/leaderboard", "/rewards", "/levels", "/inventory", "/profile", "/partner", "/wallet", "/titles", "/admin", "/certificate"];
function routeOrderIndex(loc: string): number {
  const path = loc.split("?")[0].replace(/\/+$/, "") || "/";
  let best = -1;
  let bestLen = 0;
  P153_ROUTE_ORDER.forEach((r, i) => {
    if (path === r || path.startsWith(`${r}/`)) {
      if (r.length > bestLen) { best = i; bestLen = r.length; }
    }
  });
  return best === -1 ? P153_ROUTE_ORDER.length : best;
}

// direction-aware variants: `custom` carries the CURRENT direction into the
// EXITING child as well (AnimatePresence forwards its own custom), so the
// outgoing page always slides toward the side the navigation came from.
// P165 — "fast first, animated second": with AnimatePresence mode="wait" the
// EXIT leg runs before the new page mounts, so the old 48px/300-spring exit
// alone cost ~400ms of waiting before content appeared (measured 737ms
// click→content on Rewards→Dashboard, zero long tasks — the delay was pure
// animation sequencing). The exit is now a short deterministic tween with a
// smaller travel; the enter keeps a snappy interruptible spring.
// P172 (owner) — the dashboard froze under heavy slide animations AND the
// 28px x-slide extended the document's scrollable area, producing a transient
// page-level horizontal scrollbar on desktop. Both gone: the route transition
// is now a simple opacity fade (item 12) and nothing ever overflows (item 14).
const P153_EXIT_TRANSITION = { duration: 0.16, ease: "easeOut" as const };
const P153_ENTER_TRANSITION = { duration: 0.22, ease: "easeOut" as const };
const P153_VARIANTS = {
  enter: () => ({ opacity: 0, transition: P153_ENTER_TRANSITION }),
  in: { opacity: 1, transition: P153_ENTER_TRANSITION },
  out: () => ({ opacity: 0, transition: P153_EXIT_TRANSITION }),
};
const P153_VARIANTS_REDUCED = {
  enter: { opacity: 0 },
  in: { opacity: 1 },
  out: { opacity: 0 },
};

function AuthedPages() {
  const [loc, navigate] = useLocation();
  const reduced = useReducedMotion() ?? false;
  const prev = React.useRef<string | null>(null);
  const dirRef = React.useRef(1);
  // direction is computed at RENDER time (the exiting child's props must
  // already know it); the scroll reset below stays a DOM effect
  if (prev.current !== null && loc !== prev.current) {
    dirRef.current = routeOrderIndex(loc) >= routeOrderIndex(prev.current) ? 1 : -1;
  }
  // the per-route shells used to mount fresh (scroll at top); keep that
  // behaviour by resetting the scroll surface when the page changes
  React.useEffect(() => {
    if (prev.current !== null && loc !== prev.current) {
      const main = document.querySelector(".app-shell-main");
      if (main) main.scrollTop = 0;
      window.scrollTo(0, 0);
    }
    prev.current = loc;
  }, [loc]);
  // key by PATH only: query-string changes (?tab=…) must NOT remount or
  // replay a page transition — only real page switches animate
  const pathKey = loc.split("?")[0] || "/";
  // P157 — News keep-alive: the NewsPage INSTANCE mounts ONCE here (as a
  // sibling of the keyed page wrapper) and is hidden on every other route —
  // React never unmounts it, so the economic-calendar iframe and its filters
  // survive navigation (the P107 guarantee), while the shell, the tab bar
  // and the page-transition system stay shared with every other section.
  const isNews = pathKey === "/news";
  return (
    <React.Suspense fallback={<LoadingScreen />}>
      {/* P169 — global reduced-motion contract: framer animations app-wide
          degrade to opacity-only when the OS asks for reduced motion.
          Transitions stay fluid for everyone else — nothing changes there. */}
      <MotionConfig reducedMotion="user">
      {/* P99.4 — the owner approved a payout? The trader sees a one-time
          level-up style announcement with PNG/PDF certificate download, on
          this visit or live while the site is open. */}
      <PayoutApprovedModal />
      {/* P219 (owner) — the prop trading profit XP celebration: appears only
          after the server actually credited the XP, exactly once per grant. */}
      <ProfitXpToast />
      {/* P153 — keyed, wait-mode route transitions: the outgoing page
          completes its slide before the incoming page enters. The nested
          <WouterRouter> FREEZES each child's location snapshot: wouter's
          live-context Switch inside an exiting subtree would otherwise
          re-match the NEW path mid-exit and show the incoming page twice.
          Direct URL loads, refresh and back/forward behave exactly as
          before — popstate simply produces a normal location change. */}
      <AnimatePresence mode="wait" initial={false} custom={dirRef.current}>
        <motion.div
          key={pathKey}
          custom={dirRef.current}
          variants={reduced ? P153_VARIANTS_REDUCED : P153_VARIANTS}
          initial="enter"
          animate="in"
          exit="out"
          transition={reduced
            ? { duration: 0.15, ease: "easeOut" }
            : { type: "spring", stiffness: 300, damping: 32, mass: 0.9 }}
          className="p153-route"
        >
          <WouterRouter hook={() => [loc, navigate] as const}>
            <Switch>
        {/* P157 — /news renders through the persistent keep-alive layer below;
            this empty match keeps NotFound from swallowing the route */}
        <Route path="/news"><></></Route>
        <Route path="/" component={Dashboard} />
        <Route path="/prop-firm/:challengeId" component={PropFirmPage} />
        <Route path="/prop-firm" component={PropFirmPage} />
        <Route path="/leaderboard" component={LeaderboardPage} />
        <Route path="/rewards" component={RewardsPage} />
        <Route path="/levels" component={LevelsPage} />
        <Route path="/profile" component={ProfilePage} />
        <Route path="/partner" component={PartnerPage} />
        <Route path="/market" component={MarketPage} />
        <Route path="/inventory" component={InventoryPage} />
        <Route path="/terminal" component={TerminalPage} />
        <Route path="/wallet" component={WalletPage} />
        <Route path="/admin" component={AdminGate} />
        <Route path="/certificate" component={CertificatePage} />
        <Route path="/titles" component={TitlesPage} />
        <Route path="/frames">
          <div className="container mx-auto max-w-3xl space-y-6 p-4 sm:px-6">
            <FramesSection />
          </div>
        </Route>
        <Route component={NotFound} />
      </Switch>
          </WouterRouter>
        </motion.div>
      </AnimatePresence>
      {/* P157 — the persistent News layer (always mounted, absolutely filling
          the shell main). Enter/exit ride the SAME direction-aware variants as
          the page wrapper; while hidden it is inert (opacity 0, no pointer
          events, aria-hidden) and the calendar iframe keeps its state. */}
      {/* P173 — data-hidden drives the root-cause scroll fix in index.css:
          while hidden the layer is clipped to its box (overflow:hidden) and
          visibility:hidden, so the invisible NewsPage content can no longer
          extend the page's scrollable area on any route. */}
      <div aria-hidden={!isNews} data-hidden={String(!isNews)} className={cn("p153-news-layer", isNews ? "pointer-events-auto" : "pointer-events-none")}>
        <motion.div
          variants={reduced ? P153_VARIANTS_REDUCED : P153_VARIANTS}
          initial={false}
          animate={isNews ? "in" : "out"}
          custom={dirRef.current}
          transition={reduced
            ? { duration: 0.15, ease: "easeOut" }
            : { type: "spring", stiffness: 300, damping: 32, mass: 0.9 }}
          className="absolute inset-0"
        >
          <React.Suspense fallback={<LoadingScreen />}>
            <NewsPage />
          </React.Suspense>
        </motion.div>
      </div>
      </MotionConfig>
    </React.Suspense>
  );
}

/** The admin gate rides INSIDE the persistent shell (owner panel only). */
function AdminGate() {
  const isAdmin = useIsAdmin();
  if (!isAdmin) return <AdminRedirect />;
  return <AdminPage />;
}

function PremiumRoute() {
  const { user, loading } = useAuth();
  const [, navigate] = useLocation();
  // P84 — the shell class rides this route too (AppLayout's effect unmounted
  // with the previous route; without it the shell CSS is inert here).
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("it-app-shell");
    return () => root.classList.remove("it-app-shell");
  }, []);
  useShellChromeVar();
  // P206 (owner) — site ENTRY holds the wordmark 3s; later shell mounts keep 2s.
  const splashHold = useSplashHold();
  if (loading || splashHold) return <LoadingScreen />;
  if (!user) return <AuthPage />;
  // P84 — the premium page rides the mobile app shell too: the P83 tab bar
  // vanished on this route (it only mounts inside AppLayout), which stranded
  // every non-VIP the background pickers route here.
  return (
    <div className="app-shell-root flex h-[100dvh] flex-col overflow-hidden md:h-auto md:min-h-screen md:overflow-visible">
      <Navbar />
      <main className="app-shell-main relative flex min-h-0 flex-1 flex-col md:overflow-visible">
        <PremiumPage onClose={() => navigate("/")} />
      </main>
      <MobileTabBar />
    </div>
  );
}

function AdminRedirect() {
  const [, navigate] = useLocation();
  useEffect(() => {
    navigate("/");
  }, [navigate]);
  return <LoadingScreen />;
}

function PublicProfileRoute({ params }: { params: { handle: string } }) {
  const { user, loading } = useAuth();
  if (!params.handle.startsWith("@")) return <NotFound />;
  const username = params.handle.slice(1);
  // unified profile: signed-in visitors see it in the app chrome (same look
  // as the regular profile page); logged-out visitors keep the standalone page
  // P206 (owner) — site ENTRY holds the wordmark 3s; later shell mounts keep 2s.
  const splashHold = useSplashHold();
  if (loading || splashHold) return <LoadingScreen />;
  return user
    ? <AppLayout><PublicProfilePage username={username} embedded /></AppLayout>
    : <PublicProfilePage username={username} />;
}

function Router() {
  return (
    <>
      {/* PHASE 107 — Yandex Autoplacement (page-id 20592188): mounted ONCE
          outside the route Switch; it self-gates on public content routes,
          injects the owner-supplied scripts exactly once, and suppresses any
          rendered ad DOM on app/private surfaces via html.ads-off. */}
      <React.Suspense fallback={<AdsSuspense />}>
        <YandexAutoplacement />
      </React.Suspense>
      <Switch>
        {/* P98.3 — every authed section renders the SAME AuthedShell so the
            app shell (Navbar, GlobalChat, tab bar, backdrop) stays mounted
            across navigation; the page itself swaps in the inner Switch. */}
        <Route path="/" component={AuthedShell} />
        {/* P98 — legacy bookmarks/links that never existed in this router.
            They used to fall into the /:handle catch-all and render the
            "404 — Did you forget to add the page to the router?" page; now
            each redirects to its canonical section. */}
        <Route path="/dashboard"><Redirect to="/" /></Route>
        <Route path="/prop"><Redirect to="/prop-firm" /></Route>
        <Route path="/challenges"><Redirect to="/prop-firm-challenges" /></Route>
        <Route path="/owner"><Redirect to="/admin" /></Route>
        <Route path="/premium" component={PremiumRoute} />
        {/* P157 — News rides the SAME AuthedShell as every other section
            (owner: "News must feel like a native InspireTrade page"). The
            old NullRoute + CalendarKeepAlive parallel shell — its own Navbar
            and tab-bar instance mounted OUTSIDE the animated wrapper — was
            the architectural reason News felt like a separate site. The
            calendar iframe keep-alive now lives INSIDE AuthedPages. */}
        <Route path="/news" component={AuthedShell} />
        {/* P74 — public FREE landing pages (no auth gate, self-canonical);
            registered BEFORE /:handle so the profile catch-all never eats them */}
        <Route path="/free-trading-terminal" component={FreeTerminalLanding} />
        <Route path="/free-trading-journal" component={FreeJournalLanding} />
        <Route path="/free-prop-account" component={FreePropAccountLanding} />
        <Route path="/how-to-get-a-free-prop-account" component={HowToFreePropLanding} />
        <Route path="/trading-rewards" component={TradingRewardsLanding} />
        <Route path="/free-funded-account" component={FreeFundedAccountLanding} />
        <Route path="/funded-trading-account" component={FreeFundedAccountLanding} />
        <Route path="/free-forex-trading-terminal" component={FreeForexTerminalLanding} />
        <Route path="/xauusd-trading-chart" component={XauusdChartLanding} />
        <Route path="/forex-trading-journal" component={ForexJournalLanding} />
        <Route path="/free-trading-journal-stats" component={JournalStatsLanding} />
        <Route path="/prop-firm-challenges" component={PropChallengesLanding} />
        <Route path="/two-step-prop-challenge" component={TwoStepChallengeLanding} />
        <Route path="/instant-funding" component={InstantFundingLanding} />
        {/* P104 — keyword-coverage landings (public, indexable) */}
        <Route path="/online-trading-terminal" component={OnlineTerminalLanding} />
        <Route path="/economic-calendar-for-traders" component={EconomicCalendarLanding} />
        <Route path="/trading-market-news" component={MarketNewsLanding} />
        <Route path="/trading-performance-tracker" component={PerformanceTrackerLanding} />
        <Route path="/partner-program" component={PartnerProgramLanding} />
        {/* P187 R7 — PUBLIC LEGAL + PRICING (payment-provider compliance;
            no auth gate, self-canonical, in the sitemap) */}
        <Route path="/terms" component={TermsPage} />
        <Route path="/privacy-policy" component={PrivacyPolicyPage} />
        <Route path="/risk-disclaimer" component={RiskDisclaimerPage} />
        <Route path="/pricing" component={PricingPage} />
        <Route path="/prop-firm/:challengeId" component={AuthedShell} />
        <Route path="/prop-firm" component={AuthedShell} />
        <Route path="/leaderboard" component={AuthedShell} />
        <Route path="/rewards" component={AuthedShell} />
        <Route path="/levels" component={AuthedShell} />
        <Route path="/profile" component={AuthedShell} />
        <Route path="/partner" component={AuthedShell} />
        <Route path="/market" component={AuthedShell} />
        <Route path="/inventory" component={AuthedShell} />
        <Route path="/terminal" component={AuthedShell} />
        <Route path="/wallet" component={AuthedShell} />
        <Route path="/admin" component={AuthedShell} />
        <Route path="/certificate" component={AuthedShell} />
        <Route path="/titles" component={AuthedShell} />
        <Route path="/frames" component={AuthedShell} />
        <Route path="/certificate/payout/:pid"><PayoutCertificatePage /></Route>
        <Route path="/:handle" component={PublicProfileRoute} />
        <Route component={NotFound} />
      </Switch>
    </>
  );
}

/**
 * Global render-crash guard: a thrown error in any route used to unmount the
 * whole React tree → the user saw a blank dark screen with no information.
 * The boundary keeps the shell alive and shows the error + a way forward.
 */
class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: unknown) {
    // P63R — the recurring "reading 'time'" crash was impossible to pin down
    // from the message alone; always keep the full stack + component stack in
    // the console so the next occurrence names its exact site.
    console.error("[InspireTrade] render crash:", error);
    console.error("[InspireTrade] crash stack:", error.stack || "(no stack)");
    console.error("[InspireTrade] component stack:", info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 p-6 text-center">
          <div className="text-lg font-semibold text-red-400">Something broke on this page</div>
          <div className="max-w-xl text-xs leading-relaxed text-slate-400">
            {this.state.error.message || String(this.state.error)}
            <br />
            <span className="text-slate-500">
              Your data is safe — this is a display error. Try reloading; if it persists, hard-refresh
              (Ctrl+Shift+R) to pick up the latest build.
            </span>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => this.setState({ error: null })}
              className="rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              Try again
            </button>
            <button
              onClick={() => window.location.reload()}
              className="rounded-md bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
            >
              Reload app
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

/**
 * PHASE 96c hotfix — React error #426 ("A component suspended while
 * responding to synchronous input"): wouter v3 reads location through
 * useSyncExternalStore, which React always processes synchronously, so a
 * click → route change → lazy-page suspend crashed into the app boundary on
 * EVERY page. This hook replaces the default: plain useState updates wrapped
 * in startTransition, so suspending route changes keep the current page on
 * screen (fallback only while a chunk loads) instead of throwing.
 * Event names/behaviour mirror wouter's own browser location (it dispatches
 * "pushState"/"replaceState" events from its history monkey-patch).
 */
function useTransitionLocation(): [
  string,
  (to: string, opts?: { replace?: boolean; state?: unknown }) => void,
] {
  const read = () => location.pathname;
  const [loc, setLoc] = useState(read);
  useEffect(() => {
    const update = () => startTransition(() => setLoc(read()));
    const events = ["popstate", "pushState", "replaceState", "hashchange"] as const;
    events.forEach((e) => window.addEventListener(e, update));
    return () => events.forEach((e) => window.removeEventListener(e, update));
  }, []);
  const navigate = useCallback((to: string, opts?: { replace?: boolean; state?: unknown }) => {
    (opts?.replace ? history.replaceState : history.pushState).call(history, opts?.state ?? null, "", to);
  }, []);
  return [loc, navigate];
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      {/* P118 — Vercel Web Analytics, ONE instance at the app root. The React
          build auto-tracks page views on history navigations (wouter's client
          side routing included) and is a no-op outside Vercel deployments —
          no keys, no PII, existing Firebase Analytics untouched. */}
      <Analytics />
      <LanguageProvider>
        <ThemeProvider>
          <AuthProvider>
            <TooltipProvider>
              <AppErrorBoundary>
                <WouterRouter hook={useTransitionLocation}>
                <SettingsSync />
                <Toaster />
                {/* P183 (owner) — the compact bottom-screen trade XP toast */}
                <XpToaster />
                <React.Suspense fallback={<LoadingScreen />}>
                <Router />
                <MusicPlayer />
                <ReferralApplier />
                <AlertsEngine />
                <TradingAlertsEngine />
                <InstallPrompt />
                <LegacyDomainBanner />
                {/* daily reward — auto-opens on site entry when today's reward
                    is unclaimed (self-gated: only for signed-in users, once per
                    day per session via "Later") */}
                <DailyRewardDialog />
                {/* P271 — ONE full Giveaway modal for the whole app (guests +
                    authed): opened by the landing CTA and the popup's
                    "View giveaway" link via the it-giveaway:open event */}
                <GiveawayModalHost />
                <PremiumNudge />
                </React.Suspense>
                </WouterRouter>
              </AppErrorBoundary>
            </TooltipProvider>
          </AuthProvider>
        </ThemeProvider>
      </LanguageProvider>
    </QueryClientProvider>
  );
}

export default App;
