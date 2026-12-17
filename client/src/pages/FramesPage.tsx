/**
 * P88 (owner request) — FRAMES get their OWN page. Titles and frames used to
 * share one screen; now /titles holds titles only and /frames is the frame
 * gallery. Every frame renders as a REAL rectangular PUBG-Mobile-style band
 * (thick gradient rectangle + crisp inner edge + gold nameplate) via the
 * shared ProfileFrame "card" variant — the same renderer the profile hero
 * card uses, so the preview IS the real thing.
 *
 * Equip/clear go through the server-validated /api/admin frame endpoints;
 * level frames stay locked below their title level and the exclusive CEO
 * frame renders only for accounts the SERVER reports as super_admin.
 */
import { useState } from "react";
import { Frame as FrameIcon, Lock, Award, UserRound, Circle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ProfileFrame } from "@/components/profile/ProfileFrame";
import { useAuth } from "@/hooks/use-auth";
import { useEconomy } from "@/hooks/use-economy";
import { useEquippedFrame, useFrameRole } from "@/hooks/use-frame";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";
import { authedFetch } from "@/lib/api";
import { cn } from "@/lib/utils";
import { FRAMES, getFrame, frameLockedForLevel, type FrameDef } from "@shared/frames";
import { LEVEL_TITLES, levelForXp } from "@shared/xp";

/** level a frame unlocks at (0 = no level requirement) — the frame catalog's
 *  own minLevel (P112), falling back to the LEVEL_TITLES mapping for parity */
function frameLevelRequirement(id: string): number {
  return LEVEL_TITLES.find((tt) => tt.frame === id)?.level ?? 0;
}

export default function FramesPage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { toast } = useToast();
  const { data: economy } = useEconomy();
  const equipped = useEquippedFrame(user?.uid);
  const isSuperAdmin = useFrameRole();
  const [previewFrame, setPreviewFrame] = useState<string | null>(null);
  const [frameBusy, setFrameBusy] = useState(false);
  // P181 (owner) — the Frames area now has TWO families: the classic band
  // frames and the new premium circular RINGS (same equip pipeline).
  const [tab, setTab] = useState<"frames" | "rings">("frames");

  const level = levelForXp(Number(economy?.xp) || 0);
  const equippedFrame = equipped.frame;
  const selected = previewFrame ?? equippedFrame;

  // P112 — the gate lives on the FrameDef itself (minLevel, server-enforced
  // in /api/admin frame-equip); the client mirrors it for the gallery UI.
  // P121 — AWARD frames are always PREVIEWABLE (the owner's brief): every
  // visitor can click one to see the big band, but the equip action is
  // hidden — the server grants them per account (awards/<uid>) only.
  const unlocked = (f: FrameDef): boolean =>
    f.award ? true : f.exclusive ? isSuperAdmin === true : !frameLockedForLevel(f, level);

  const applyFrame = async (id: string | null) => {
    if (frameBusy) return;
    setFrameBusy(true);
    try {
      if (id) await authedFetch("/api/admin?action=frame-equip", { frame: id });
      else await authedFetch("/api/admin?action=frame-clear", {});
      toast({ title: id ? t("frameEquipped") : t("frameRemoved") });
      setPreviewFrame(null);
    } catch (e: any) {
      toast({ title: t("serverError"), description: String(e?.message || ""), variant: "destructive" });
    } finally {
      setFrameBusy(false);
    }
  };

  // the catalog: every non-exclusive frame + CEO for super_admins only
  // + the P121 special award frames (visible, preview-only)
  // P181 — split by family: "frames" tab lists bands, "rings" the circles
  const catalog = FRAMES.filter(
    (f) => (f.kind ?? "frame") === (tab === "rings" ? "ring" : "frame") && (f.award || !f.exclusive || isSuperAdmin),
  );
  // the preview renders through the variant that matches the selected family
  const selectedKind = getFrame(selected)?.kind ?? "frame";

  return (
    <div className="container mx-auto max-w-3xl space-y-6 p-4 sm:px-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl">
          <FrameIcon className="h-6 w-6 text-primary" />
          {t("frameTitle")}
        </h1>
        <p className="text-sm text-muted-foreground">{t("frameHint")}</p>
      </div>

      {/* P181 — family tabs: Frames / Rings */}
      <div className="flex gap-1.5">
        {([
          { id: "frames" as const, label: t("framesNavLabel"), icon: FrameIcon },
          { id: "rings" as const, label: t("ringsTabLabel"), icon: Circle },
        ]).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => { setTab(id); setPreviewFrame(null); }}
            aria-pressed={tab === id}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-semibold transition-colors",
              tab === id
                ? "border-primary/60 bg-primary/10 text-primary"
                : "border-border/60 text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* big preview — the REAL frame band (frames) or the REAL avatar ring
          (rings); both render through the shared ProfileFrame renderer */}
      <Card className="glass-panel border-border/50">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-lg">
            <FrameIcon className="h-5 w-5 text-primary" />
            {t("frameEquipped")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col items-center gap-3">
            <div className="w-full max-w-[300px]">
              {selectedKind === "ring" ? (
                <div className="flex justify-center">
                  <ProfileFrame variant="ring" frame={selected}>
                    <div className="flex h-24 w-24 items-center justify-center rounded-full bg-card/80 text-muted-foreground">
                      <UserRound className="h-8 w-8" />
                    </div>
                  </ProfileFrame>
                </div>
              ) : (
                <ProfileFrame variant="card" frame={selected}>
                  <div className="flex h-20 items-center justify-center bg-card/80 text-[10px] font-semibold uppercase tracking-[0.3em] text-muted-foreground">
                    Preview
                  </div>
                </ProfileFrame>
              )}
            </div>
            {(() => {
              const d = getFrame(selected);
              return d ? (
                <p className="max-w-xs text-center text-xs leading-relaxed text-muted-foreground">
                  <span className="font-semibold text-foreground">{d.name}</span> — {d.desc}
                </p>
              ) : (
                <p className="text-center text-xs text-muted-foreground">{t("frameNone")}</p>
              );
            })()}
            {previewFrame && previewFrame !== equippedFrame && !getFrame(previewFrame)?.award && (
              <Button size="sm" className="w-full max-w-[300px] rounded-xl" disabled={frameBusy} onClick={() => applyFrame(previewFrame)}>
                {t("frameEquip")}
              </Button>
            )}
            {previewFrame && getFrame(previewFrame)?.award && (
              <p className="max-w-[300px] rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-center text-[11px] leading-relaxed text-amber-300">
                {t("frameAwardNote")}
              </p>
            )}
            {equippedFrame && !previewFrame && (
              <Button size="sm" variant="outline" className="w-full max-w-[300px] rounded-xl" disabled={frameBusy} onClick={() => applyFrame(null)}>
                {t("frameRemove")}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* the catalog — every frame as a rectangular PUBG band, locked ones
          dimmed with their level requirement */}
      <div className="grid grid-cols-2 gap-4 pt-1 sm:grid-cols-3">
        {catalog.map((f) => {
          const req = frameLevelRequirement(f.id);
          const isUnlocked = unlocked(f);
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => isUnlocked && setPreviewFrame(f.id)}
              aria-label={f.name}
              disabled={!isUnlocked}
              className={cn(
                "relative transition-transform",
                isUnlocked && "hover:scale-[1.03]",
                previewFrame === f.id && "z-10 scale-[1.03]",
                !isUnlocked && "cursor-not-allowed opacity-45 saturate-0",
              )}
            >
              {/* P122 — compact=true: the award nameplates shrink to the tile
                  (the 11px plate overflowed and collided with neighbours).
                  P181 — ring defs tile as the CIRCULAR ring around an avatar
                  placeholder instead of the rectangular band. */}
              {/* P182 — collectible rarity chip (visual metadata only) */}
              {f.kind === "ring" && f.rarity && (
                <span className="absolute left-1.5 top-1.5 rounded-full border border-primary/40 bg-background/80 px-1.5 py-[1px] text-[8px] font-bold uppercase tracking-wider text-primary/90">
                  {f.rarity}
                </span>
              )}
              <ProfileFrame
                variant={f.kind === "ring" ? "ring" : "card"}
                frame={f.id}
                compact
                className={f.kind === "ring" ? "mx-auto w-[8.5rem] max-w-full" : undefined}
              >
                <div className={cn(
                  "flex items-center justify-center bg-card/70",
                  f.kind === "ring" ? "h-14 w-14 rounded-full" : "h-16",
                )}>
                  {f.award ? (
                    <span className="flex items-center gap-1 text-[10px] font-black uppercase tracking-[0.25em] text-amber-300">
                      <Award className="h-3.5 w-3.5" /> {t("frameAwardChip")}
                    </span>
                  ) : isUnlocked ? (
                    f.kind === "ring" ? (
                      <UserRound className="h-5 w-5 text-muted-foreground" />
                    ) : (
                      <span className="text-[10px] font-semibold uppercase tracking-[0.25em] text-muted-foreground">
                        {req > 0 ? `LV ${req}` : ""}
                      </span>
                    )
                  ) : (
                    <span className="flex flex-col items-center gap-1 text-muted-foreground">
                      <Lock className="h-4 w-4" />
                      <span className="text-[10px] font-bold">LV {req > 0 ? req : "—"}</span>
                    </span>
                  )}
                </div>
              </ProfileFrame>
              {equippedFrame === f.id && (
                <span className="absolute -top-1.5 right-2 rounded-full border border-emerald-500/60 bg-emerald-500/15 px-2 py-[1px] text-[9px] font-bold uppercase tracking-wider text-emerald-300">
                  {t("frameEquipped")}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <p className="text-center text-[11px] leading-relaxed text-muted-foreground/80">{t("frameExclusiveNote")}</p>
    </div>
  );
}
