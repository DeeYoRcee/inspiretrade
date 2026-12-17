import { useState } from "react";
import { motion } from "framer-motion";
import { Check, Clapperboard, Loader2, Lock } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/lib/language-context";
import { useToast } from "@/hooks/use-toast";
import { useIsAdmin } from "@/hooks/use-admin";
import { saveUserProfile, type UserProfile } from "@/hooks/use-premium";
import { PROFILE_BACKGROUNDS, getProfileBackground, type ProfileBackground } from "@/lib/profile-backgrounds";
import { sortCosmeticsUnlockedFirst } from "@shared/cosmetics"; // P182 (owner) — unlocked backgrounds first
import { profileBgAccess } from "@shared/cosmetics";
import { useTheme } from "@/lib/theme-context";
import { cn } from "@/lib/utils";
import { useLocation } from "wouter";

interface BackgroundPickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  uid: string;
  profile: UserProfile | null;
  onSaved: (background: string | null) => void;
  /** set true to also re-publish the public profile snapshot after a change.
   *  Receives the newly chosen background id (or null). */
  publishPublic?: (background: string | null) => Promise<void>;
}

/**
 * Steam-Points-Shop-style gallery of site-provided animated backgrounds.
 * Users pick from the site catalog — uploads are not allowed. The choice is
 * saved to `users/{uid}/profile/background` via the same client RTDB write
 * used for the avatar.
 */
export function BackgroundPickerDialog({
  open,
  onOpenChange,
  uid,
  profile,
  onSaved,
  publishPublic,
}: BackgroundPickerDialogProps) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const isAdmin = useIsAdmin();
  // Phase 33: VIP members get the file upload too (server allows admin or VIP)
  const isVip = isAdmin || !!(profile?.isPremium || (profile as unknown as { ceo?: boolean })?.ceo);
  // P172 — unlock rules live in shared/cosmetics.ts: Embers is the only FREE
  // pick, ten are LEVEL-reward gifts (VIP status alone never opens them), the
  // rest are Premium-only.
  const { level } = useTheme();
  const [busy, setBusy] = useState<string | null>(null);

  const current = profile?.background ?? null;

  const apply = async (id: string | null) => {
    if (!uid || busy) return;
    setBusy(id || "none");
    try {
      await saveUserProfile(uid, { background: id });
      onSaved(id);
      // re-publishing the public snapshot is BEST-EFFORT: the private choice
      // above is what actually renders on the profile, and the publish path
      // depends on the public-profile rules — never fail the whole pick
      // (the reported "error" toast) because of it.
      if (publishPublic) {
        try { await publishPublic(id); } catch { /* keep the saved pick */ }
      }
      toast({ title: t("profileBackgroundSaved") });
      onOpenChange(false);
    } catch {
      toast({ title: t("error"), variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass-panel max-w-lg border-border/60">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-display">
            <Clapperboard className="h-5 w-5 text-primary" />
            {t("profileBackgroundTitle")}
          </DialogTitle>
          <DialogDescription>{t("profileBackgroundHint")}</DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-3">
          {/* None option */}
          <button
            type="button"
            onClick={() => apply(null)}
            disabled={!!busy}
            className={cn(
              "group relative flex h-28 flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl border transition-all",
              current === null ? "border-primary bg-primary/10" : "border-border/60 hover:border-primary/40",
            )}
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
              {busy === "none" ? <Loader2 className="h-5 w-5 animate-spin" /> : <Clapperboard className="h-5 w-5" />}
            </span>
            <span className="text-sm font-semibold">{t("profileBackgroundNone")}</span>
            {current === null && (
              <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                <Check className="h-3.5 w-3.5" />
              </span>
            )}
          </button>

          {/* P172 (owner) — per-item gate: Embers free, ten level gifts unlock
              at their level, the rest are Premium. Locked tiles show a lock;
              a click explains where the unlock comes from. */}
          {sortCosmeticsUnlockedFirst(PROFILE_BACKGROUNDS.map((b) => b.id), (id) => profileBgAccess(id, { isVip, level })).map((bgId) => {
            const bg = PROFILE_BACKGROUNDS.find((b) => b.id === bgId)!; // P182 — sorted pass resolves the def
            const acc = profileBgAccess(bg.id, { isVip, level });
            const bgLocked = !acc.allowed;
            return (
            <motion.button
              key={bg.id}
              type="button"
              whileHover={{ scale: busy || bgLocked ? 1 : 1.02 }}
              onClick={() => {
                if (bgLocked) {
                  if (acc.status === "vip") {
                    toast({ title: "VIP background", description: `${bg.name} is part of Premium — unlock it on the Premium page.` });
                    navigate("/premium");
                  } else {
                    toast({ title: "Level reward", description: `${bg.name} unlocks as a Level ${acc.minLevel} reward.` });
                    navigate("/levels");
                  }
                  return;
                }
                apply(bg.id);
              }}
              disabled={!!busy}
              className={cn(
                "group relative flex h-28 flex-col justify-end overflow-hidden rounded-2xl border transition-all",
                bgLocked ? "border-border/40 opacity-80" : current === bg.id ? "border-primary ring-2 ring-primary/40" : "border-border/60 hover:border-primary/40",
              )}
              style={{ background: bg.tint }}
            >
              {/* P77 fix — image picks (knight/skywalker JPGs) must render an
                  <img> thumbnail: a <video> element with an image src fails
                  silently and the tile showed only the tint gradient */}
              {/\.(png|jpe?g|webp|gif|avif|svg)(\?|#|$)/i.test(bg.src) ? (
                <img
                  src={bg.src}
                  alt={bg.name}
                  className="absolute inset-0 h-full w-full object-cover"
                />
              ) : (
                <video
                  src={bg.src}
                  autoPlay
                  loop
                  muted
                  playsInline
                  preload="metadata"
                  className="absolute inset-0 h-full w-full object-cover"
                />
              )}
              <span className="relative z-10 flex items-center justify-between bg-black/45 px-3 py-1.5 text-sm font-semibold text-white backdrop-blur-sm">
                {bg.name}
                {bgLocked && <Lock className="h-3.5 w-3.5 text-amber-300" />}
                {!bgLocked && busy === bg.id && <Loader2 className="h-4 w-4 animate-spin" />}
                {!bgLocked && current === bg.id && (
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <Check className="h-3.5 w-3.5" />
                  </span>
                )}
              </span>
            </motion.button>
            );
          })}
        </div>

      </DialogContent>
    </Dialog>
  );
}

/** Convenience helper for tests/preview lookups. */
export function backgroundName(id: string | null | undefined): string {
  return getProfileBackground(id)?.name || "";
}
