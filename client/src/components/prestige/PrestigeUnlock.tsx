/**
 * P184 (owner) — LIFETIME PROFIT PRESTIGE: client surfaces.
 *
 * PrestigeUnlockWatcher — mounted on the dashboard. Fires ONE
 * /api/rewards/claim { action: "prestige-sync" } per page load (the server
 * grants every due tier exactly-once and returns tier states WITHOUT any
 * qualification amounts — secrecy rule). A tier the user has never seen
 * (tracked in localStorage) gets the premium reveal dialog: the tier's own
 * ring, frame and title, its metal identity and a one-shot burst glow.
 * Mythic gets the grandest treatment. Reduced-motion renders static.
 *
 * No Firebase writes, no polling — a single request per page load.
 */
import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ProfileFrame } from "@/components/profile/ProfileFrame";
import { UserRound, Award, Crown, Frame as FrameIcon, Circle } from "lucide-react";
import { authedFetch } from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";
import { PRESTIGE_TIERS, type PrestigeTierId } from "@shared/prestige";
import { getFrame } from "@shared/frames";
import { cn } from "@/lib/utils";

/** per-tier metal identity for the reveal (matches the catalog skins) */
const TIER_SKIN: Record<PrestigeTierId, { metal: string; edge: string; glow: string; dark?: boolean }> = {
  elite: { metal: "linear-gradient(135deg,#f8fafc,#94a3b8 48%,#475569)", edge: "rgba(226,232,240,0.8)", glow: "rgba(203,213,225,0.5)", dark: true },
  sovereign: { metal: "linear-gradient(135deg,#fde68a,#d4af37 40%,#6b5313)", edge: "rgba(253,230,138,0.8)", glow: "rgba(250,204,21,0.5)" },
  mythic: { metal: "linear-gradient(135deg,#0b0b0d,#22d3ee 45%,#0b0b0d 60%,#38bdf8)", edge: "rgba(103,232,249,0.8)", glow: "rgba(34,211,238,0.6)" },
};

const SEEN_KEY = "prestigeSeenTiers";

function readSeen(): PrestigeTierId[] {
  try {
    const raw = JSON.parse(localStorage.getItem(SEEN_KEY) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export interface PrestigeUnlockState {
  tiers: {
    id: PrestigeTierId;
    order: 1 | 2 | 3;
    titleId: string;
    frameId: string;
    ringId: string;
    titleName: string;
    frameName: string;
    ringName: string;
    tagline: string;
    unlocked: boolean;
  }[];
}

export function PrestigeUnlockWatcher() {
  const { user } = useAuth();
  const [, navigate] = useLocation();
  const [reveal, setReveal] = useState<PrestigeUnlockState["tiers"][number] | null>(null);
  const firedRef = useRef(false);

  useEffect(() => {
    if (!user || firedRef.current) return;
    firedRef.current = true;
    (async () => {
      try {
        const data = await authedFetch<PrestigeUnlockState & { ok: true }>("/api/rewards/claim", { action: "prestige-sync" });
        const seen = new Set(readSeen());
        const fresh = (data?.tiers || []).filter((t) => t.unlocked && !seen.has(t.id));
        if (fresh.length > 0) {
          // reveal the HIGHEST new tier first (multiple are near-impossible)
          setReveal(fresh.sort((a, b) => b.order - a.order)[0]);
        }
      } catch {
        // not a partner-grade failure — prestige sync stays silent
      }
    })();
  }, [user]);

  if (!reveal) return null;
  const skin = TIER_SKIN[reveal.id];
  const ringDef = getFrame(reveal.ringId);
  const frameDef = getFrame(reveal.frameId);
  const close = () => {
    try {
      const seen = new Set(readSeen());
      seen.add(reveal!.id);
      localStorage.setItem(SEEN_KEY, JSON.stringify([...seen]));
    } catch { /* private mode */ }
    setReveal(null);
  };

  return (
    <Dialog open onOpenChange={(v) => { if (!v) close(); }}>
      <DialogContent className="it-prestige-reveal max-w-sm overflow-hidden rounded-3xl border p-0" style={{ borderColor: skin.edge, boxShadow: `0 0 60px ${skin.glow}` }}>
        <div className="it-prestige-burst relative flex flex-col items-center gap-3 px-6 pb-6 pt-8 text-center">
          {/* header band in the tier's metal */}
          <span
            className="absolute inset-x-0 top-0 h-1.5"
            style={{ background: skin.metal }}
          />
          <span
            className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[10px] font-black uppercase tracking-[0.3em]"
            style={{ borderColor: skin.edge, background: skin.metal, color: skin.dark ? "#0f172a" : "#ffffff", boxShadow: `0 0 24px ${skin.glow}` }}
          >
            <Award className="h-3 w-3" /> Prestige {reveal.order} — {reveal.id}
          </span>
          <p className="text-lg font-black tracking-tight text-foreground">{reveal.titleName} collection unlocked</p>
          <p className="max-w-[26ch] text-[11px] leading-relaxed text-muted-foreground">{reveal.tagline}</p>

          {/* the ring — the star of the reveal */}
          {ringDef && (
            <div className="flex h-40 w-40 items-center justify-center">
              <ProfileFrame variant="ring" frame={reveal.ringId}>
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-card/70">
                  <UserRound className="h-7 w-7 text-muted-foreground" />
                </div>
              </ProfileFrame>
            </div>
          )}

          {/* frame + title chips */}
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {frameDef && (
              <span className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold text-foreground/90" style={{ borderColor: skin.edge, background: skin.metal, color: skin.dark ? "#0f172a" : "#ffffff" }}>
                <FrameIcon className="h-3 w-3" />{reveal.frameName}
              </span>
            )}
            <span className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold text-foreground/90" style={{ borderColor: skin.edge, background: skin.metal, color: skin.dark ? "#0f172a" : "#ffffff" }}>
              <Crown className="h-3 w-3" />{reveal.titleName} title
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold text-foreground/90" style={{ borderColor: skin.edge, background: skin.metal, color: skin.dark ? "#0f172a" : "#ffffff" }}>
              <Circle className="h-3 w-3" />{reveal.ringName}
            </span>
          </div>

          <Button size="sm" className="mt-1 w-full max-w-[260px] rounded-xl" onClick={() => { close(); navigate("/frames"); }}>
            View in collection
          </Button>
          <Button size="sm" variant="ghost" className="w-full max-w-[260px] rounded-xl" onClick={close}>
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** the highest prestige tier the user holds (from economy.xpGrants.prestige) */
export function highestPrestigeTier(markers: Record<string, unknown> | null | undefined): PrestigeTierId | null {
  if (!markers) return null;
  const ids = PRESTIGE_TIERS.filter((t) => markers[t.id]).map((t) => t.id);
  return ids.length ? ids[ids.length - 1] : null;
}

export { TIER_SKIN };
