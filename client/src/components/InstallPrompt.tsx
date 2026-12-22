import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Download, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/lib/language-context";
import { useAuth } from "@/hooks/use-auth";
import { useLocation } from "wouter";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function InstallPrompt() {
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [show, setShow] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const { t } = useLanguage();
  // P185 R2 (owner) — PHONE placement: the offer becomes a compact card in
  // the BOTTOM-RIGHT corner (never a full-width strip over the tab bar):
  //   • logged-out phones: no tab bar, no chat FAB → clean corner
  //   • logged-in phones: it floats ABOVE the tab bar AND the chat FAB
  //   • /terminal has no tab bar → logged-in phones never see it there
  //   • md+ keeps the previous centered strip (the complaint was phone-only)
  const { user } = useAuth();
  const [location] = useLocation();
  const barPages = !!user && !location.startsWith("/terminal");

  useEffect(() => {
    // PHASE 104 (owner) — the install offer is shown on EVERY site entry:
    // the old 14-day dismissal memory ("pwa-install-dismissed") kept the
    // banner away for two weeks after one "Not now", so users never saw it
    // again. Nothing is persisted anymore — a fresh visit always offers the
    // install (the native browser event still decides availability; iOS gets
    // the share-to-home-screen hint). Once INSTALLED (standalone) it never
    // nags — an installed app has nothing to offer.
    const isIOSDevice = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const isInStandaloneMode =
      ("standalone" in window.navigator && (window.navigator as any).standalone) ||
      window.matchMedia("(display-mode: standalone)").matches;

    if (isInStandaloneMode) return;

    if (isIOSDevice) {
      setIsIOS(true);
      setTimeout(() => setShow(true), 10000);
      return;
    }

    const handler = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
      setTimeout(() => setShow(true), 10000);
    };

    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const handleInstall = async () => {
    if (installEvent) {
      await installEvent.prompt();
      const { outcome } = await installEvent.userChoice;
      if (outcome === "accepted") {
        setShow(false);
      }
    }
  };

  const handleDismiss = () => {
    // PHASE 104 — no persistence: closing the banner only closes THIS visit's
    // offer; the next site entry asks again (owner request).
    setShow(false);
    setDismissed(true);
  };

  // /terminal has no tab bar → logged-in phones never see the offer there
  if (!show) return null;
  if (!!user && location.startsWith("/terminal")) return null;

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ y: 100, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 100, opacity: 0 }}
          transition={{ type: "spring", stiffness: 300, damping: 30 }}
          /* no translate-x here: framer-motion overrides the transform,
             which pushed the prompt off the right edge on mobile.
             z-45 keeps it BELOW dialogs (z-50) — the username modal must
             never fight this banner. */
          className={
            "fixed z-[45] end-3 bottom-5 w-[min(19rem,calc(100vw-1.5rem))] " +
            (barPages
              ? /* above the tab bar (≈4.4rem) + the chat FAB (ends ≈8.3rem) */
                "bottom-[calc(env(safe-area-inset-bottom)+8.75rem)] "
              : "") +
            /* md+ has no tab bar — the previous centered strip stays */
            "md:bottom-6 md:end-3 md:start-3 md:mx-auto md:w-auto md:max-w-sm"
          }
        >
          <div className="rounded-2xl glass-panel border border-border/60 p-3 shadow-2xl shadow-black/40 md:p-4">
            <div className="flex items-start gap-3">
              <div className="flex-shrink-0 w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center overflow-hidden">
                <img src="/logo.png" alt="InspireTrade" draggable={false} onDragStart={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()} className="select-none h-10 w-auto max-w-[130px] object-contain" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-sm text-foreground">{t("installJournal")}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {isIOS
                         ? t("shareAddHome")
                         : t("installDescription")}
                    </p>
                  </div>
                  <button
                    onClick={handleDismiss}
                    className="flex-shrink-0 text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {!isIOS && (
                  <div className="flex items-center gap-2 mt-3">
                    <Button
                      size="sm"
                      onClick={handleInstall}
                      className="h-8 text-xs gap-1.5 rounded-lg font-semibold flex-1"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {t("install")}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={handleDismiss}
                      className="h-8 text-xs rounded-lg text-muted-foreground"
                    >
                      {t("notNow")}
                    </Button>
                  </div>
                )}
                {isIOS && (
                  <div className="flex items-center gap-1.5 mt-2 text-xs text-muted-foreground">
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>{t("shareAddHome")}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
