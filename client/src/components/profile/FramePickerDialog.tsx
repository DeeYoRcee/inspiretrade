import { Lock, Frame as FrameIcon } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ProfileFrame } from "@/components/profile/ProfileFrame";
import { useEconomy } from "@/hooks/use-economy";
import { usePremiumStatus, type UserProfile } from "@/hooks/use-premium";
import { useEquippedFrame } from "@/hooks/use-frame";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";
import { authedFetch } from "@/lib/api";
import { cn } from "@/lib/utils";
import { FRAMES, type FrameDef } from "@shared/frames";
import { LEVEL_TITLES, levelForXp } from "@shared/xp";

interface FramePickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  uid: string;
  profile: UserProfile | null;
  /** called best-effort after an equip/clear so the published public
   *  snapshot picks the frame up immediately (same contract as the
   *  BackgroundPickerDialog) */
  publishPublic?: (frame: string | null) => Promise<void>;
}

/** level a frame unlocks at (0 = no level requirement) — from LEVEL_TITLES */
function frameLevelRequirement(id: string): number {
  return LEVEL_TITLES.find((tt) => tt.frame === id)?.level ?? 0;
}

/**
 * P91 (owner) — the profile-frame picker inside the profile EDIT dialog.
 * The SAME catalog (@shared/frames) and the SAME server-validated equip
 * endpoints the /frames gallery uses — no second save path, no duplicated
 * data. The VIP membership frame follows the same composite premium flag as
 * every other VIP gate; locked tiles show their requirement instead.
 */
export function FramePickerDialog({ open, onOpenChange, uid, profile, publishPublic }: FramePickerDialogProps) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const { data: economy } = useEconomy();
  // the SAME composite premium flag the frames gallery and the daily rewards
  // use — the whop verify result OR the server-persisted entitlement
  const isPremium =
    usePremiumStatus().data === true || profile?.isPremium === true || profile?.ceo === true;
  const equipped = useEquippedFrame(uid);
  const equippedFrame = equipped.frame;
  const level = levelForXp(Number(economy?.xp) || 0);

  const unlocked = (f: FrameDef): boolean =>
    f.vipOnly ? isPremium : level >= frameLevelRequirement(f.id);

  const apply = async (id: string | null) => {
    if (!uid || !open) return;
    try {
      if (id) await authedFetch("/api/admin?action=frame-equip", { frame: id });
      // P184 — this picker is the CARD-FRAME picker (kind "frame" catalog);
      // clearing must not touch the separately equipped avatar ring
      else await authedFetch("/api/admin?action=frame-clear", { slot: "frame" });
      toast({ title: id ? t("frameEquipped") : t("frameRemoved") });
      // best-effort — the equip itself already persisted; the publish path
      // depends on the public-profile rules and must never fail the pick
      if (publishPublic) {
        try { await publishPublic(id); } catch { /* keep the saved pick */ }
      }
      onOpenChange(false);
    } catch (e: any) {
      toast({ title: t("serverError"), description: String(e?.message || ""), variant: "destructive" });
    }
  };

  // general gallery: non-exclusive frames only (rookie / contender / apex / vip)
  // P181 — the picker stays the FRAME band picker; rings live in the
  // Frames section tabs (/frames + profile section)
  const catalog = FRAMES.filter((f) => (f.kind ?? "frame") === "frame" && !f.exclusive);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass-panel max-h-[85dvh] max-w-lg overflow-y-auto border-border/60">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-display">
            <FrameIcon className="h-5 w-5 text-primary" />
            {t("framesNavLabel")}
          </DialogTitle>
          <DialogDescription>{t("frameHint")}</DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {/* None — clears the frame, back to the default avatar look */}
          <button
            type="button"
            onClick={() => apply(null)}
            aria-label={t("frameRemove")}
            className={cn(
              "group relative flex h-24 flex-col items-center justify-center gap-2 rounded-2xl border transition-all",
              equippedFrame === null ? "border-primary bg-primary/10" : "border-border/60 hover:border-primary/40",
            )}
          >
            <span className="text-xs font-semibold text-muted-foreground">{t("frameRemove")}</span>
          </button>

          {catalog.map((f) => {
            const req = frameLevelRequirement(f.id);
            const isUnlocked = unlocked(f);
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => isUnlocked && apply(f.id)}
                aria-label={f.name}
                disabled={!isUnlocked}
                className={cn(
                  "relative transition-transform",
                  isUnlocked && "hover:scale-[1.03]",
                  equippedFrame === f.id && "z-10 scale-[1.03]",
                  !isUnlocked && "cursor-not-allowed opacity-45 saturate-0",
                )}
              >
                <ProfileFrame variant="card" frame={f.id} plate={false}>
                  <div className="flex h-14 items-center justify-center bg-card/70">
                    {isUnlocked ? (
                      <span className="text-[10px] font-semibold uppercase tracking-[0.25em] text-muted-foreground">
                        {req > 0 ? `LV ${req}` : ""}
                      </span>
                    ) : (
                      <span className="flex flex-col items-center gap-1 text-muted-foreground">
                        <Lock className="h-4 w-4" />
                        <span className="text-[10px] font-bold">{req > 0 ? `LV ${req}` : "VIP"}</span>
                      </span>
                    )}
                  </div>
                </ProfileFrame>
                {equippedFrame === f.id && (
                  <span className="absolute -top-1.5 right-2 rounded-full border border-emerald-500/60 bg-emerald-500/15 px-2 py-[1px] text-[9px] font-bold uppercase tracking-wider text-emerald-300">
                    {t("frameEquipped")}
                  </span>
                )}
                <span
                  className="mt-2.5 block text-center text-[11px] font-black uppercase tracking-[0.22em]"
                  style={{ color: f.labelText, textShadow: `0 0 8px ${f.labelBorder}` }}
                >
                  {f.name}
                </span>
              </button>
            );
          })}
        </div>

        <p className="text-center text-[11px] leading-relaxed text-muted-foreground/80">{t("frameExclusiveNote")}</p>
      </DialogContent>
    </Dialog>
  );
}
