import { useLocation } from "wouter";
import { motion, useReducedMotion } from "framer-motion";
import {
  Home, ChartCandlestick, Store, Newspaper, Activity, Gift,
} from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useLanguage } from "@/lib/language-context";
import { preloadRoute } from "@/lib/preload-routes";
import { LIQUID_SPRING, LIQUID_SPRING_SOFT, GLASS_SHEEN_CLASS } from "@/lib/liquid-glass";
import { cn } from "@/lib/utils";

/**
 * P43 — dedicated mobile navigation. P157 — LIQUID GLASS redesign: the six
 * tabs now sit in a floating translucent-glass pill (iOS Liquid Glass
 * direction) with a traveling active indicator (framer layoutId — a single
 * GPU transform between items; no per-tab re-mount, no competing loops).
 *
 * Everything structural from P83/P94 is preserved: the bar is still a flex
 * ROW of the app shell (never a fixed overlay — content cannot hide behind
 * it and it cannot drift while scrolling), six primary destinations, safe
 * area padding, hidden on /terminal (the terminal has its own action bar)
 * and at md+.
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
  const reduced = useReducedMotion();

  if (!user) return null;

  // PHASE 94 — the terminal route hides the site tab bar on phones: the
  // trading terminal has its OWN full-height bottom action bar.
  if (location.startsWith("/terminal")) return null;

  const isActive = (href: string) => (href === "/" ? location === "/" : location.startsWith(href));

  return (
    <>
      <nav
        aria-label="Mobile navigation"
        /* P157 — the glass pill floats INSIDE the reserved shell row: the nav
           keeps its slot (content never hides behind it), while the pill's
           margins + rounded geometry give the floating iOS look. One static
           backdrop-blur layer (never animated), a hairline border, an inner
           top highlight and a soft shadow create the layered glass depth. */
        className="z-[60] shrink-0 px-2.5 pb-2 md:hidden"
        style={{
          paddingTop: 6,
          paddingBottom: "calc(env(safe-area-inset-bottom) + 8px)",
        }}
      >
        <div
          className="relative isolate grid grid-cols-6 overflow-hidden rounded-[26px] border border-white/[0.14] bg-white/[0.045] shadow-[inset_0_1px_0_rgba(255,255,255,0.16),inset_0_-1px_0_rgba(255,255,255,0.06),inset_0_0_0_1px_rgba(255,255,255,0.03),0_16px_40px_-16px_rgba(0,0,0,0.85),0_4px_16px_-8px_rgba(0,0,0,0.5)] backdrop-blur-[22px] backdrop-saturate-150"
        >
          {/* P224 — the same liquid-glass sheen as the top bars (ONE material):
              shading sweep + diagonal light streaks, painted UNDER the tabs */}
          <span aria-hidden className={GLASS_SHEEN_CLASS} />
          {/* inner highlights — the glass reflection */}
          <span aria-hidden className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent" />
          <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-gradient-to-t from-white/[0.04] to-transparent" />
          {TABS.map((item) => {
            const { href, icon: Icon, key } = item;
            const active = isActive(href);
            return (
              <motion.button
                type="button"
                key={href}
                onClick={() => { if (!active) navigate(href); }}
                onPointerDown={() => preloadRoute(href)}
                whileTap={reduced ? undefined : { scale: 0.94 }}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex h-[52px] flex-col items-center justify-center gap-0.5 text-[9px] font-medium transition-colors duration-200",
                  active ? "text-primary" : "text-muted-foreground active:text-foreground",
                )}
              >
                {/* P157 — the liquid indicator: ONE shared element travels to
                    the active tab (layout animation = pure transform). */}
                {active && (
                  <motion.span
                    layoutId="it-tab-indicator"
                    aria-hidden
                    className="absolute inset-x-1.5 top-1 bottom-1 rounded-2xl border border-primary/30 bg-primary/12 shadow-[0_0_18px_-4px_hsl(var(--primary)/0.55),inset_0_1px_0_rgba(255,255,255,0.18)]"
                    transition={reduced ? { duration: 0 } : LIQUID_SPRING}
                  />
                )}
                <motion.span
                  aria-hidden
                  className="relative"
                  animate={reduced ? undefined : { scale: active ? 1.08 : 1, y: active ? -0.5 : 0 }}
                  transition={LIQUID_SPRING_SOFT}
                >
                  <Icon className={cn("relative h-[18px] w-[18px]", active && "drop-shadow-[0_0_8px_hsl(var(--primary)/0.6)]")} />
                </motion.span>
                <span className="relative max-w-full truncate px-0.5">{item.key ? t(item.key) : item.label}</span>
              </motion.button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
