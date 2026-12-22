/**
 * P91 (owner) — FRAMES are their OWN section again: the gallery mounts on
 * /frames (and the same picker rides the profile Edit dialog), no longer
 * inside the Titles page. Self-contained: big preview band + the catalog
 * grid + equip/remove through the server-validated frame endpoints.
 *
 * Catalog (owner-trimmed): Rookie / Contender / Apex unlock with their title
 * level; VIP requires an ACTIVE premium membership (server-enforced via
 * vipEntitlement, swept automatically when the membership expires); the CEO
 * bezel is exclusive — P98.2 it now SHOWS in this gallery for super_admin
 * accounts (the server's frame-role answer), with the equip still enforced
 * server-side; everyone else never sees the chip.
 */
import { useState } from "react";
import { Frame as FrameIcon, Lock, Award, UserRound, Circle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProfileFrame } from "@/components/profile/ProfileFrame";
import { useAuth } from "@/hooks/use-auth";
import { useEconomy } from "@/hooks/use-economy";
import { usePremiumStatus, useUserProfile } from "@/hooks/use-premium";
import { useEquippedFrame, useFrameRole } from "@/hooks/use-frame";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";
import { authedFetch } from "@/lib/api";
import { cn } from "@/lib/utils";
import { FRAMES, getFrame, type FrameDef } from "@shared/frames";
import { LEVEL_TITLES, levelForXp } from "@shared/xp";

/** level a frame unlocks at (0 = no level requirement) — from LEVEL_TITLES */
function frameLevelRequirement(id: string): number {
  return LEVEL_TITLES.find((tt) => tt.frame === id)?.level ?? 0;
}

export function FramesSection() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { toast } = useToast();
  const { data: economy } = useEconomy();
  const { data: profile } = useUserProfile();
  // server truth — usePremiumStatus calls /api/whop?action=verify, the same
  // endpoint whose expiry sweep removes the VIP frame when a grant ends.
  // P91 — that verify result alone is NOT enough: the endpoint needs the
  // Authorization bearer token and can 401/degrade, and its `false` answer
  // then LOCKED the membership frame for paying VIPs. Every other VIP gate
  // (daily rewards, backgrounds, rewards page) ORs in the server-persisted
  // entitlement flags — the gate uses the SAME composite flag here.
  const isPremium =
    usePremiumStatus().data === true || profile?.isPremium === true || profile?.ceo === true;
  const equipped = useEquippedFrame(user?.uid);
  // P98.2 — the exclusive CEO bezel becomes visible in this gallery when the
  // SERVER reports super_admin (same answer the equip endpoint enforces);
  // role fetch starts false, so non-CEO accounts never see the chip.
  const isSuperAdmin = useFrameRole();
  const [previewFrame, setPreviewFrame] = useState<string | null>(null);
  const [frameBusy, setFrameBusy] = useState(false);
  // P181 (owner) — Frames / Rings families share this section via tabs
  const [tab, setTab] = useState<"frames" | "rings">("frames");

  const level = levelForXp(Number(economy?.xp) || 0);
  // P184 (owner) — rings and frames are SEPARATE slots; the equipped id of
  // the active tab drives the preview + the remove button
  const equippedFrame = equipped.frame;
  const equippedRing = equipped.ring;
  const equippedId = tab === "rings" ? equippedRing : equippedFrame;
  const equippedFor = (id: string | null | undefined) =>
    getFrame(id)?.kind === "ring" ? equippedRing : equippedFrame;
  const selected = previewFrame ?? equippedId;

  // P121 — award frames are always previewable; equip stays server-gated
  // (awards/<uid> grants) and the UI hides the equip button for them.
  // P184 (owner) — PRESTIGE cosmetics unlock from the lifetime-profit grant
  // marker (economy/{uid}/xpGrants/prestige/<tier>, written exactly once by
  // the server). Locked prestige items stay PREVIEWABLE (elegant, colored)
  // — only the equip is refused.
  const prestigeMarkers = (economy as any)?.xpGrants?.prestige || {};
  const unlocked = (f: FrameDef): boolean => {
    if (f.award) return true;
    if (f.prestige) return !!prestigeMarkers[f.prestige];
    return f.vipOnly ? isPremium : level >= frameLevelRequirement(f.id);
  };

  const applyFrame = async (id: string | null) => {
    if (frameBusy) return;
    setFrameBusy(true);
    try {
      if (id) await authedFetch("/api/admin?action=frame-equip", { frame: id });
      // P184 — the clear only touches the ACTIVE tab's slot: removing a ring
      // never takes the frame off (and vice versa)
      else await authedFetch("/api/admin?action=frame-clear", { slot: tab === "rings" ? "ring" : "frame" });
      toast({ title: id ? t("frameEquipped") : t("frameRemoved") });
      setPreviewFrame(null);
    } catch (e: any) {
      toast({ title: t("serverError"), description: String(e?.message || ""), variant: "destructive" });
    } finally {
      setFrameBusy(false);
    }
  };

  // gallery: non-exclusive frames for everyone + the exclusive CEO bezel for
  // super_admin only (the chip renders, the equip is still server-enforced)
  // + the P121 special award frames (visible, preview-only)
  // P181 — family split: the "rings" tab lists the circular RINGS catalog
  const catalog = FRAMES.filter(
    (f) => (f.kind ?? "frame") === (tab === "rings" ? "ring" : "frame") && (f.award || !f.exclusive || isSuperAdmin),
  );
  // P188 R9 (owner) — the Rings tab only appears when the viewer can actually
  // see a ring (the CEO). Everyone else sees Frames only — no empty tab, no
  // legacy clutter. The rings keep their own single-tile layout (centered).
  const ringsVisible = FRAMES.some((f) => f.kind === "ring" && (!f.exclusive || isSuperAdmin));
  const selectedKind = getFrame(selected)?.kind ?? "frame";

  return (
    <section className="space-y-4">
      <div>
        <h2 className="flex items-center gap-2 text-xl font-bold tracking-tight">
          <FrameIcon className="h-5 w-5 text-primary" />
          {t("framesNavLabel")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("frameHint")}</p>
      </div>

      {/* P181 — family tabs: Frames / Rings (the Rings tab renders only when
          a ring is visible to this viewer — P188 R9) */}
      <div className="flex gap-1.5">
        {([
          { id: "frames" as const, label: t("framesNavLabel"), icon: FrameIcon },
          ...(ringsVisible ? [{ id: "rings" as const, label: t("ringsTabLabel"), icon: Circle }] : []),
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

      {/* big preview band — the same band the profile hero card renders */}
      <div className="rounded-3xl border border-border/50 bg-card/60 p-4">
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
          {previewFrame && previewFrame !== equippedFor(previewFrame) && !getFrame(previewFrame)?.award && (
            getFrame(previewFrame)?.prestige && !unlocked(getFrame(previewFrame)!) ? (
              <p className="max-w-[300px] rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-center text-[11px] leading-relaxed text-amber-300">
                {t("prestigeLockedNote")}
              </p>
            ) : (
              <Button size="sm" className="w-full max-w-[300px] rounded-xl" disabled={frameBusy} onClick={() => applyFrame(previewFrame)}>
                {t("frameEquip")}
              </Button>
            )
          )}
          {previewFrame && getFrame(previewFrame)?.award && (
            <p className="max-w-[300px] rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-center text-[11px] leading-relaxed text-amber-300">
              {t("frameAwardNote")}
            </p>
          )}
          {equippedId && !previewFrame && (
            <Button size="sm" variant="outline" className="w-full max-w-[300px] rounded-xl" disabled={frameBusy} onClick={() => applyFrame(null)}>
              {t("frameRemove")}
            </Button>
          )}
        </div>
      </div>

      {/* the catalog — locked tiles dimmed with their requirement.
          P133 (owner) — the grid is width-capped and the tiles use the
          compact nameplate so wide labels (TRADER OF THE MONTH/YEAR,
          EQUIPPED/EXCLUSIVE) can no longer overflow onto the neighbours. */}
      {/* P188 R4 (owner) — three columns on phones (smaller tiles) so the
          catalog fits three-per-row like on wide screens.
          P189 R6 (owner) — the RINGS tab gets the same tidy treatment: its
          (currently single) tile is centered as a hero tile inside the same
          capped gallery instead of dangling in the grid. */}
      {tab === "rings" && (
        <div className="mx-auto w-full max-w-[640px] text-center">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">{t("ringsTabLabel")}</p>
        </div>
      )}
      <div
        className={cn(
          "mx-auto grid w-full max-w-[640px] grid-cols-3 gap-2.5 sm:gap-4 sm:grid-cols-4",
          tab === "rings" && "place-items-center",
        )}
      >
        {catalog.map((f) => {
          const req = frameLevelRequirement(f.id);
          const isUnlocked = unlocked(f);
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => (isUnlocked || f.prestige) && setPreviewFrame(f.id)}
              aria-label={f.name}
              disabled={!isUnlocked && !f.prestige}
              className={cn(
                "relative transition-transform",
                (isUnlocked || f.prestige) && "hover:scale-[1.03]",
                previewFrame === f.id && "z-10 scale-[1.03]",
                !isUnlocked && !f.prestige && "cursor-not-allowed opacity-45 saturate-0",
                !isUnlocked && f.prestige && "cursor-pointer opacity-90",
              )}
            >
              {/* P181 — ring defs tile as the CIRCULAR ring around an avatar
                  placeholder; band frames keep the rectangular tile */}
              {/* P182 — collectible rarity chip (visual metadata only) */}
              {f.prestige && (
                <span className="absolute right-1.5 top-1.5 rounded-full border border-amber-400/50 bg-background/80 px-1.5 py-[1px] text-[8px] font-bold uppercase tracking-wider text-amber-300">
                  Prestige
                </span>
              )}
              {f.kind === "ring" && f.rarity && !f.prestige && (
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
                  ) : f.prestige ? (
                    <span className="flex flex-col items-center gap-1 text-amber-300">
                      <Lock className="h-4 w-4" />
                      <span className="text-[10px] font-bold">Prestige</span>
                    </span>
                  ) : (
                    <span className="flex flex-col items-center gap-1 text-muted-foreground">
                      <Lock className="h-4 w-4" />
                      <span className="text-[10px] font-bold">{req > 0 ? `LV ${req}` : "VIP"}</span>
                    </span>
                  )}
                </div>
              </ProfileFrame>
              {equippedFor(f.id) === f.id && (
                <span className="absolute -top-1.5 right-2 rounded-full border border-emerald-500/60 bg-emerald-500/15 px-2 py-[1px] text-[9px] font-bold uppercase tracking-wider text-emerald-300">
                  {t("frameEquipped")}
                </span>
              )}
              {f.exclusive && (
                <span className="absolute -top-1.5 left-2 rounded-full border border-amber-500/60 bg-amber-500/15 px-2 py-[1px] text-[9px] font-bold uppercase tracking-wider text-amber-300">
                  Exclusive
                </span>
              )}
              {/* P90.5 cleanup — the tile caption was removed: the frame name
                  already sits on the band's metal nameplate (ProfileFrame),
                  so a second label under the tile read as a duplicate */}
            </button>
          );
        })}
      </div>

      <p className="text-center text-[11px] leading-relaxed text-muted-foreground/80">{t("frameExclusiveNote")}</p>
    </section>
  );
}
