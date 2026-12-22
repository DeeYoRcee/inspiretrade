/**
 * AllSettingsDialog — P66 user request: the navbar Settings dropdown gains an
 * "All settings" entry at the bottom, and LANGUAGE + THEME live inside it
 * (the panels were lifted from the retired /settings page sections).
 */
import { Check, Globe2, Lock, Palette, Crown } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { useLanguage, LANGUAGE_LABELS, LANG_FLAGS, type Language } from "@/lib/language-context";
import { useTheme, useThemeChipGuard, THEMES, THEME_LABELS, type Theme } from "@/lib/theme-context";
import { sortCosmeticsUnlockedFirst } from "@shared/cosmetics"; // P182 (owner) — unlocked themes first
import { cn } from "@/lib/utils";

export function AllSettingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { language, setLanguage } = useLanguage();
  const { theme, setTheme, themeAccess } = useTheme();
  const guard = useThemeChipGuard();

  return (
    <Dialog open={open} onOpenChange={(v) => (!v ? onClose() : null)}>
      {/* P198 (owner) — the account All-Settings (language + theme) dialog
          now uses the SAME glass as the dashboard/prop/rewards/terminal/
          market/wallet/news surfaces: bg-card/60 + backdrop-blur, not the
          opaque bg-card plate. */}
      <DialogContent className="glass-panel max-h-[82dvh] w-[min(94vw,640px)] overflow-y-auto rounded-2xl border-border/50 bg-card/60 p-4 shadow-2xl backdrop-blur-xl">
        <h2 className="flex items-center gap-2 text-base font-bold">
          <Palette className="h-4.5 w-4.5 text-primary" /> All settings
        </h2>

        {/* ===== Language ===== */}
        <section className="mt-3">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-muted-foreground">
            <Globe2 className="h-4 w-4 text-primary" /> Language
          </h3>
          <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {(Object.keys(LANGUAGE_LABELS) as Language[]).map((code) => (
              <button
                key={code}
                onClick={() => setLanguage(code)}
                aria-pressed={language === code}
                className={cn(
                  "flex flex-col items-center gap-1 rounded-xl border px-3 py-3 text-sm font-semibold transition-all",
                  language === code
                    ? "border-primary/60 bg-primary/10 text-primary"
                    : "border-border/60 text-muted-foreground hover:border-border hover:text-foreground",
                )}
              >
                <span className="text-2xl" aria-hidden>{LANG_FLAGS[code]}</span>
                {LANGUAGE_LABELS[code]}
                {language === code && <Check className="h-4 w-4 text-primary" />}
              </button>
            ))}
          </div>
        </section>

        {/* ===== Theme ===== */}
        <section className="mt-4">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-muted-foreground">
            <Palette className="h-4 w-4 text-primary" /> Theme
          </h3>
          {/* P159 (owner) — the theme area grows so every name reads in full
              (the 4-col grid truncated "Vanquished Knight" → "Van…"): wider
              dialog + 3 roomy columns. Constant-size chips — the check slot
              is reserved so picking a theme never reflows the row. */}
          <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {sortCosmeticsUnlockedFirst(THEMES, themeAccess).map((th: Theme) => {
              const acc = themeAccess(th);
              const locked = !acc.allowed;
              return (
                <button
                  key={th}
                  onClick={() => { if (!guard(th)) return; setTheme(th); }}
                  title={locked ? (acc.status === "vip" ? "Premium theme — unlock on the Premium page" : `Level ${acc.minLevel} reward — see Level rewards`) : undefined}
                  className={cn(
                    // P172 (owner) — labels one step smaller so long names read
                    // in full; locked chips stay READABLE (the lock icon shows
                    // the state — the /60 wash made names invisible)
                    "flex h-12 items-center gap-2.5 overflow-hidden rounded-xl border px-3.5 text-sm font-medium transition-colors",
                    locked ? "border-border/40 text-muted-foreground" : theme === th ? "border-primary/60 bg-primary/10 text-primary" : "border-border/60 text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span className={cn("h-4 w-4 shrink-0 rounded-full border border-foreground/20", `theme-dot-${th}`)} />
                  <span className="truncate">{THEME_LABELS[th]}</span>
                  {/* P192 R3 (owner) — lock + how-it-opens badge (crown = VIP,
                      the level number = level reward) */}
                  <span className="ml-auto flex shrink-0 items-center justify-center gap-0.5">
                    {locked ? (
                      <>
                        {acc.status === "vip"
                          ? <Crown className="h-3.5 w-3.5 text-amber-400" />
                          : <span className="font-number text-[9px] font-bold text-muted-foreground">{acc.minLevel}</span>}
                        <Lock className="h-3.5 w-3.5" />
                      </>
                    ) : theme === th && <Check className="h-4 w-4" />}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </DialogContent>
    </Dialog>
  );
}
