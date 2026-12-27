import { useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { NotificationBell } from "@/components/layout/NotificationBell";
import { useTheme, THEME_LABELS, THEMES, type Theme } from "@/lib/theme-context";
/** P64R — quick themes shown in the navbar dropdown; everything else lives in All settings. */
const QUICK_THEMES: Theme[] = ["dark", "liquid-glass", "ocean", "forest", "vader", "snow"];
import { useLanguage, LANGUAGE_LABELS, LANG_FLAGS, type Language } from "@/lib/language-context";
import { preloadRoute } from "@/lib/preload-routes";
import { AllSettingsDialog } from "@/components/layout/AllSettingsDialog";
import { Button } from "@/components/ui/button";
import { LogOut, Send, Instagram, TriangleAlert as AlertTriangle, Palette, Crown, Settings, Newspaper, Globe as Globe2, LayoutDashboard, Activity, UserRound, Gift, Store, DollarSign, ChartCandlestick, Wallet, ShieldCheck, Award, Frame, User as UserIcon, Package, Users, Zap, Handshake } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { usePremiumStatus } from "@/hooks/use-premium";
import { useEconomy } from "@/hooks/use-economy";
import { useIsAdmin } from "@/hooks/use-admin";
import { useLocation } from "wouter";
import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";
import { LIQUID_SPRING, GLASS_ITEM_HOVER, GLASS_SHEEN_CLASS } from "@/lib/liquid-glass";
import { formatUsdAmount } from "@shared/wallet";

export function Navbar() {
  // P165 — liquid glass: the active pill is ONE shared element that travels
  // between nav items (layout animation = a single GPU transform; springs
  // retarget on rapid switching instead of queuing).
  const reducedMotion = useReducedMotion();
  const { logout, user } = useAuth();
  const { theme, setTheme } = useTheme();
  const { t, language, setLanguage } = useLanguage();
  const [showConfirm, setShowConfirm] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [allSettingsOpen, setAllSettingsOpen] = useState(false);
  const { data: isPremium = false } = usePremiumStatus();
  // P231 (owner) — the balance chip paints INSTANTLY from the economy cache
  // (use-economy initialData) instead of appearing only after the RTDB get;
  // while the live fetch is still in flight (dataUpdatedAt === 0) the cached
  // value shows dimmed, then the authoritative number swaps in.
  const { data: economy, dataUpdatedAt: economyFetchedAt } = useEconomy();
  const economySyncing = !!economy && economyFetchedAt === 0;
  const isAdmin = useIsAdmin();
  const [location, navigate] = useLocation();

  const navItems = [
    { href: "/", label: "Dashboard", icon: LayoutDashboard },
    { href: "/prop-firm", label: "Prop", icon: Activity },
    { href: "/rewards", label: t("rewards"), icon: Gift },
    { href: "/terminal", label: t("terminal"), icon: ChartCandlestick },
    { href: "/market", label: t("market"), icon: Store },
    { href: "/wallet", label: t("wallet"), icon: Wallet },
    { href: "/news", label: t("news"), icon: Newspaper },
  ];

  return (
    <>
      <AlertDialog open={showConfirm} onOpenChange={setShowConfirm}>
        <AlertDialogContent className="glass-panel border-border/60">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 font-display"><AlertTriangle className="h-5 w-5 text-destructive" />{t("logoutTitle")}</AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">{t("logoutDescription")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel className="rounded-xl">{t("cancel")}</AlertDialogCancel><AlertDialogAction onClick={logout} className="rounded-xl bg-destructive text-destructive-foreground hover:bg-destructive/90">{t("yesLogout")}</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <header className="sticky top-0 z-50 w-full shrink-0 border-b border-white/[0.08] bg-background/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.07)] backdrop-blur-2xl backdrop-saturate-150">
        {/* P172 (owner, item 10) — the logo and the action pill must NEVER
            overlap: the row wraps instead of clipping (was flex-nowrap with a
            wrap only below 380px, which still overlapped in the 381-520px
            band). xl keeps the classic single-row layout. */}
        <div className="container mx-auto flex max-w-7xl flex-wrap items-center gap-x-2 gap-y-2 px-2.5 py-2 sm:px-4 sm:gap-x-3 lg:min-h-16 lg:flex-nowrap">
          <button onClick={() => navigate("/")} aria-label="InspireTrade home" className="order-1 flex h-10 min-w-0 shrink items-center"><img src="/logo.png" alt="InspireTrade" draggable={false} onDragStart={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()} className="select-none h-5 w-auto max-w-[80px] min-[400px]:h-6 min-[400px]:max-w-[96px] min-[430px]:h-7 min-[430px]:max-w-[110px] min-w-0 shrink object-contain sm:h-9 sm:max-w-[130px] sm:shrink-0" /></button>
          {user && <nav aria-label="Main navigation" className="order-3 -mx-3 hidden w-[calc(100%+1.5rem)] min-w-0 items-center overflow-x-auto md:flex rounded-none border-t border-border/40 bg-card/60 px-3 pt-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:order-2 lg:mx-auto lg:w-auto lg:max-w-full lg:justify-center lg:overflow-visible lg:rounded-full lg:border lg:border-white/[0.14] lg:bg-white/[0.045] lg:backdrop-blur-[22px] lg:backdrop-saturate-150 lg:isolate lg:p-1 lg:pt-1 lg:shadow-[inset_0_1px_0_rgba(255,255,255,0.16),inset_0_-1px_0_rgba(255,255,255,0.06),inset_0_0_0_1px_rgba(255,255,255,0.03),0_16px_40px_-16px_rgba(0,0,0,0.85),0_4px_16px_-8px_rgba(0,0,0,0.5)]">
            {/* P224 — the shared liquid-glass sheen: static shading sweep + two
                diagonal light streaks refracting the background behind the bar */}
            <span aria-hidden className={cn(GLASS_SHEEN_CLASS, "hidden lg:block")} />
            {navItems.map(({ href, label, icon: Icon }) => {
              const active = href === "/" ? location === "/" : location.startsWith(href);
              return (
                <Button key={href} variant="ghost" size="sm" onClick={() => navigate(href)} onPointerEnter={() => preloadRoute(href)} onPointerDown={() => preloadRoute(href)} aria-current={active ? "page" : undefined} className={cn("relative h-9 shrink-0 gap-1.5 rounded-full px-3 text-xs sm:text-sm lg:px-2.5 xl:px-3", GLASS_ITEM_HOVER, active ? "text-primary" : "text-muted-foreground")}>
                  {/* P165 — the liquid indicator: ONE shared element travels to the
                      active item (pure transform, interruptible, no re-mount). */}
                  {active && (
                    <motion.span
                      layoutId="it-nav-indicator"
                      aria-hidden
                      className="absolute inset-0 rounded-full border border-primary/30 bg-primary/12 shadow-[0_0_18px_-4px_hsl(var(--primary)/0.55),inset_0_1px_0_rgba(255,255,255,0.18)]"
                      transition={reducedMotion ? { duration: 0 } : LIQUID_SPRING}
                    />
                  )}
                  <Icon className="relative h-4 w-4 shrink-0" />
                  <span className="relative whitespace-nowrap">{label}</span>
                </Button>
              );
            })}
          </nav>}

          {user && <div className={cn("order-2 ms-auto flex shrink-0 items-center gap-0.5 rounded-[26px] border border-white/[0.14] bg-white/[0.045] px-1 py-0.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),inset_0_-1px_0_rgba(255,255,255,0.06),inset_0_0_0_1px_rgba(255,255,255,0.03),0_16px_40px_-16px_rgba(0,0,0,0.85),0_4px_16px_-8px_rgba(0,0,0,0.5)] backdrop-blur-[22px] backdrop-saturate-150 sm:gap-1 sm:p-1 lg:order-3 isolate")}>
            {/* P224 — the same liquid-glass sheen as the left bar (ONE material) */}
            <span aria-hidden className={GLASS_SHEEN_CLASS} />
            {economy && (
              <>
                {/* Phase 34b: compact capsule — the raw balance pushed the
                    header pill wider on every claim; icon + compact number
                    (full value in the tooltip / wallet page) keeps it fixed.
                    P75 — the account balance is displayed in USD. */}
                {/* P238 (owner) — the capsule still ate header space on phones:
                    compact only kicked in at $10k, so "$3,642.30" rendered in
                    full. The chip now compresses from $1,000 up and runs one
                    step smaller; the exact balance stays on the tooltip and
                    the wallet page. */}
                <button onClick={() => navigate("/wallet")} className="flex h-6 items-center rounded-full px-1.5 text-[11px] font-bold leading-none text-primary transition-colors hover:bg-primary/10 sm:h-7" aria-label={t("inspireBalance")} title={`${formatUsdAmount(economy.coins)} USD`}>
                  <span className={`font-number whitespace-nowrap tabular-nums transition-opacity duration-300 ${economySyncing ? "opacity-60" : ""}`}>{Math.abs(economy.coins) >= 1000 ? `$${(economy.coins / 1000).toLocaleString("en-US", { maximumFractionDigits: 2 })}k` : formatUsdAmount(economy.coins)}</span>
                </button>
              </>
            )}
            {/* P63 — Wallet is no longer a bottom-tab primary section: on
                phones it lives here, one tap away, beside Theme/Account (the
                INSP capsule also opens /wallet). Icon-only where space is
                tight; the label rides on aria-label/title. */}
            <button onClick={() => navigate("/wallet")} className="flex h-7 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:h-8 md:hidden" aria-label={t("wallet")} title={t("wallet")}>
              <Wallet className="h-4 w-4" />
            </button>
            {isPremium && <div className="hidden items-center gap-1 rounded-full border border-primary/20 bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary lg:flex"><Crown className="h-3 w-3" />Premium</div>}

            <NotificationBell />

            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild><Button variant="ghost" size="sm" aria-label="Theme" title={`Theme: ${THEME_LABELS[theme]}`} className="h-8 gap-1.5 rounded-full px-2.5 sm:h-9"><Palette className="h-4 w-4" /><span className="hidden text-xs sm:inline sm:text-sm">Theme</span></Button></DropdownMenuTrigger>
              {/* P64R user request: the navbar dropdown no longer spills twelve
                  themes down the screen — five quick themes (plus the active
                  one when it is not among them) and a "More themes…" entry
                  that opens the All settings panel, where the FULL list lives. */}
              <DropdownMenuContent align="end" className="glass-panel w-48 border-border/60">
                {(QUICK_THEMES.includes(theme) ? QUICK_THEMES : [theme, ...QUICK_THEMES]).map((themeOption: Theme) => <DropdownMenuItem key={themeOption} onSelect={() => setTheme(themeOption)} className={cn("cursor-pointer", theme === themeOption && "bg-primary/10 font-semibold text-primary")}><span className={cn("me-2 h-3 w-3 rounded-full border border-foreground/20", `theme-dot-${themeOption}`)} />{THEME_LABELS[themeOption]}{theme === themeOption && <span className="ms-auto text-xs">✓</span>}</DropdownMenuItem>)}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={(e) => { e.preventDefault(); setAllSettingsOpen(true); }} className="cursor-pointer gap-2 font-medium">
                  <Palette className="h-4 w-4 text-primary" />More themes…<span className="ms-auto text-[10px] text-muted-foreground">{THEMES.length}</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu modal={false} onOpenChange={(o) => { if (!o) setLangOpen(false); }}>
              <DropdownMenuTrigger asChild><Button variant="ghost" size="sm" aria-label={t("settings")} title={t("settings")} className="hidden h-8 gap-1.5 rounded-full px-2.5 sm:h-9 md:inline-flex"><Settings className="h-4 w-4" /><span className="hidden text-xs sm:inline sm:text-sm">{t("settings")}</span></Button></DropdownMenuTrigger>
              {/* settings accordion: the 4 languages stay COLLAPSED behind a
                  single Language row until it is clicked (the old always-open
                  list pushed everything far down); theme section removed —
                  the dedicated Theme button next to Settings already does it */}
              <DropdownMenuContent align="end" className="glass-panel max-h-[70vh] w-52 overflow-y-auto border-border/60">
                <DropdownMenuItem
                  onSelect={(e) => { e.preventDefault(); setLangOpen((v) => !v); }}
                  className="cursor-pointer gap-2"
                >
                  <Globe2 className="h-4 w-4" />{t("language")}
                  <span className="ms-auto text-xs text-muted-foreground">{langOpen ? "▾" : "▸"}</span>
                </DropdownMenuItem>
                {langOpen && (Object.keys(LANGUAGE_LABELS) as Language[]).map((code) => (
                  <DropdownMenuItem key={code} onSelect={() => setLanguage(code)} className={cn("cursor-pointer gap-2 ps-8", language === code && "bg-primary/10 font-semibold text-primary")}>
                    <span aria-hidden>{LANG_FLAGS[code]}</span>{LANGUAGE_LABELS[code]}{language === code && <span className="ms-auto text-xs">✓</span>}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                {/* Terminal defaults menu item removed — the section moved
                    into the terminal's own Chart settings dialog */}
                {/* P66 user request: "All settings" at the bottom — the full
                    panel with LANGUAGE + THEME pickers inside */}
                <DropdownMenuItem
                  onSelect={(e) => { e.preventDefault(); setAllSettingsOpen(true); }}
                  className="cursor-pointer gap-2 font-semibold"
                >
                  <Settings className="h-4 w-4 text-primary" />All settings
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* P66 — the All settings panel (language + theme) */}
            <AllSettingsDialog open={allSettingsOpen} onClose={() => setAllSettingsOpen(false)} />

            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild><Button variant="ghost" size="sm" aria-label={t("account")} className="h-8 w-9 rounded-full p-0 sm:h-9 md:w-auto md:px-2.5"><UserRound className="h-4 w-4 md:hidden" /><span className="hidden md:inline">{t("account")}</span></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="glass-panel w-52 border-border/60"><div className="truncate px-3 py-2 text-xs text-muted-foreground">{user.email}</div><DropdownMenuSeparator /><DropdownMenuItem onSelect={(e) => { e.preventDefault(); setAllSettingsOpen(true); }} className="cursor-pointer gap-2 md:hidden"><Settings className="h-4 w-4" />{t("settings")}</DropdownMenuItem><DropdownMenuItem onSelect={() => navigate("/profile")} className="cursor-pointer gap-2"><UserIcon className="h-4 w-4" />{t("profile")}</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => navigate("/levels")} className="cursor-pointer gap-2"><Zap className="h-4 w-4" />{t("traderLevel")}</DropdownMenuItem><DropdownMenuItem onSelect={() => navigate("/titles")} className="cursor-pointer gap-2"><Award className="h-4 w-4" />{t("titles")}</DropdownMenuItem><DropdownMenuItem onSelect={() => navigate("/frames")} className="cursor-pointer gap-2"><Frame className="h-4 w-4" />{t("framesNavLabel")}</DropdownMenuItem><DropdownMenuItem onSelect={() => navigate("/inventory")} className="cursor-pointer gap-2"><Package className="h-4 w-4" />{t("inventory")}</DropdownMenuItem><DropdownMenuItem onSelect={() => navigate("/certificate")} className="cursor-pointer gap-2"><Award className="h-4 w-4" />{t("certificate")}</DropdownMenuItem><DropdownMenuItem onSelect={() => navigate("/wallet")} className="cursor-pointer gap-2"><Wallet className="h-4 w-4" />{t("wallet")}</DropdownMenuItem><DropdownMenuItem onSelect={() => navigate("/wallet#referral")} className="cursor-pointer gap-2"><Users className="h-4 w-4" />{t("referral")}</DropdownMenuItem><DropdownMenuItem onSelect={() => navigate("/partner")} className="cursor-pointer gap-2"><Handshake className="h-4 w-4" />{t("partnerMenu")}</DropdownMenuItem>{isAdmin && <DropdownMenuItem onSelect={() => navigate("/admin")} className="cursor-pointer gap-2 text-emerald-400"><ShieldCheck className="h-4 w-4" />{t("adminPanel")}</DropdownMenuItem>}{!isPremium && <DropdownMenuItem onSelect={() => navigate("/premium")} className="cursor-pointer gap-2 text-primary"><Crown className="h-4 w-4" />{t("getPremium")}</DropdownMenuItem>}<DropdownMenuSeparator /><DropdownMenuItem onSelect={() => setShowConfirm(true)} className="cursor-pointer gap-2 text-destructive focus:text-destructive"><LogOut className="h-4 w-4" />{t("logout")}</DropdownMenuItem></DropdownMenuContent>
            </DropdownMenu>
          </div>}
        </div>
      </header>
      {/* P75 user request: hide the social badge on the terminal AND the free
          terminal surface — "/free-trading-terminal" is a separate route. */}
      {user && !location.startsWith("/terminal") && !location.startsWith("/free-trading-terminal") && <div className="social-badge"><a href="https://t.me/DeeYoRcee_Inspire" target="_blank" rel="noreferrer" className="social-badge-item text-[#0088cc]"><Send className="h-5 w-5" /><span className="text-sm font-bold text-foreground">Telegram</span></a><a href="https://instagram.com/DeeYoRcee_Inspire" target="_blank" rel="noreferrer" className="social-badge-item text-[#E1306C]"><Instagram className="h-5 w-5" /><span className="text-sm font-bold text-foreground">Instagram</span></a></div>}
    </>
  );
}
