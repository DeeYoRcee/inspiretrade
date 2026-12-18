import { useState } from "react";
import { motion } from "framer-motion";
import { Crown, Sparkles, Award, Gem, Target, TrendingUp, Medal, Trophy, Eye, EyeOff, ShieldCheck, CalendarDays, CalendarRange, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ref, update } from "firebase/database";
import { db } from "@/lib/firebase";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useUserProfile } from "@/hooks/use-premium";
import { useEconomy, useEconomyInvalidator } from "@/hooks/use-economy";
import { LEVEL_TITLES, levelForXp } from "@shared/xp";
// P184 (owner) — the LIFETIME PROFIT PRESTIGE tiers (title + frame + ring at
// once, server-gated exactly-once unlocks; amounts never leave the server)
import { PRESTIGE_TIERS, type PrestigeTierId } from "@shared/prestige";
import { getFrame } from "@shared/frames";
import { ProfileFrame } from "@/components/profile/ProfileFrame";
import { UserRound } from "lucide-react";
import { authedFetch } from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";
import { useLanguage } from "@/lib/language-context";
import { cn } from "@/lib/utils";

/**
 * Phase 32 — Titles. Titles are derived from account status and
 * a future-proof `profile.titles` map (owner-granted). They render as small
 * badge chips on the profile and public profile.
 */

export interface TitleDef {
  id: string;
  label: string;
  color: string; // tailwind text class
  border: string;
  bg: string;
  glow: string;
  icon: typeof Crown;
  description: string;
  /** P99.6 — for progression titles: the trader level that unlocks it */
  level?: number;
  /** P121 — elite award titles: granted by the owner (profile.titles map),
   *  never earned by level, purchase or time. */
  award?: boolean;
}

/** P99.6 — REAL level titles (shared/xp.ts LEVEL_TITLES is the single source
 *  of truth): Rookie 10 · Contender 20 · Apex 30 · Expert 40 · Pro 50. They
 *  are earned, wearable profile titles — not decorative badges.
 *  P112 — every title now speaks its milestone's LEVEL-BAND color
 *  (shared/xp.ts LEVEL_STYLES: 10-19 red, 20-29 blue, 30-39 yellow,
 *  40-49 purple, 50-59 orange) — same palette as the frames and badge. */
const LEVEL_TITLE_STYLE: Record<string, { color: string; border: string; bg: string; glow: string; icon: typeof Crown; blurb: string }> = {
  rookie: { color: "text-red-300", border: "border-red-400/60", bg: "bg-gradient-to-br from-red-500/20 via-red-500/8 to-transparent", glow: "shadow-[0_0_18px_-6px_rgba(239,68,68,0.8)]", icon: Target, blurb: "Earned by reaching trader level 10." },
  contender: { color: "text-blue-300", border: "border-blue-400/60", bg: "bg-gradient-to-br from-blue-500/20 via-blue-500/8 to-transparent", glow: "shadow-[0_0_18px_-6px_rgba(59,130,246,0.8)]", icon: TrendingUp, blurb: "Earned by reaching trader level 20." },
  apex: { color: "text-yellow-300", border: "border-yellow-400/70", bg: "bg-gradient-to-br from-yellow-500/20 via-yellow-500/8 to-transparent", glow: "shadow-[0_0_18px_-6px_rgba(250,204,21,0.8)]", icon: Medal, blurb: "Earned by reaching trader level 30." },
  expert: { color: "text-purple-300", border: "border-purple-400/60", bg: "bg-gradient-to-br from-purple-500/20 via-purple-500/8 to-transparent", glow: "shadow-[0_0_18px_-6px_rgba(168,85,247,0.8)]", icon: ShieldCheck, blurb: "Earned by reaching trader level 40." },
  pro: { color: "text-orange-300", border: "border-orange-400/70", bg: "bg-gradient-to-br from-orange-500/25 via-orange-500/10 to-transparent", glow: "shadow-[0_0_22px_-4px_rgba(234,88,12,0.85)]", icon: Trophy, blurb: "Earned by reaching trader level 50 — the cap of the progression family." },
};

export const LEVEL_TITLE_DEFS: TitleDef[] = LEVEL_TITLES.map((lt) => {
  const st = LEVEL_TITLE_STYLE[lt.id] ?? LEVEL_TITLE_STYLE.rookie;
  return { id: `level-${lt.id}`, label: lt.name, level: lt.level, description: st.blurb, ...st };
});

/** P184 (owner) — the three prestige TITLE chips (visual identity only). */
export const PRESTIGE_TITLE_DEFS: TitleDef[] = PRESTIGE_TIERS.map((tier) => ({
  id: tier.titleId,
  label: tier.titleName,
  color: tier.id === "mythic" ? "text-cyan-300" : tier.id === "sovereign" ? "text-amber-200" : "text-slate-200",
  border: tier.id === "mythic" ? "border-cyan-400/70" : tier.id === "sovereign" ? "border-amber-400/70" : "border-slate-400/60",
  bg: tier.id === "mythic"
    ? "bg-gradient-to-br from-cyan-500/25 via-cyan-500/8 to-transparent"
    : tier.id === "sovereign"
      ? "bg-gradient-to-br from-amber-500/25 via-amber-500/10 to-transparent"
      : "bg-gradient-to-br from-slate-400/22 via-slate-400/8 to-transparent",
  glow: tier.id === "mythic"
    ? "shadow-[0_0_24px_-4px_rgba(34,211,238,0.9)]"
    : tier.id === "sovereign"
      ? "shadow-[0_0_22px_-4px_rgba(250,204,21,0.85)]"
      : "shadow-[0_0_20px_-6px_rgba(148,163,184,0.8)]",
  icon: tier.id === "mythic" ? Gem : tier.id === "sovereign" ? Crown : Medal,
  description: `Lifetime prestige ${tier.order} — ${tier.tagline}`,
}));

export const TITLE_DEFS: TitleDef[] = [
  {
    id: "ceo",
    label: "CEO",
    color: "text-amber-300",
    border: "border-amber-400/70",
    bg: "bg-gradient-to-br from-amber-500/25 via-amber-500/10 to-transparent",
    glow: "shadow-[0_0_22px_-4px_rgba(245,158,11,0.85)]",
    icon: Crown,
    description: "Platform owner — the gold-standard title.",
  },
  {
    id: "vip",
    label: "VIP",
    color: "text-violet-300",
    border: "border-violet-400/60",
    bg: "bg-gradient-to-br from-violet-500/25 via-violet-500/10 to-transparent",
    glow: "shadow-[0_0_22px_-4px_rgba(139,92,246,0.7)]",
    icon: Sparkles,
    description: "Premium membership status.",
  },
  {
    id: "collector",
    label: "Collector",
    color: "text-sky-300",
    border: "border-sky-400/60",
    bg: "bg-gradient-to-br from-sky-500/20 via-sky-500/10 to-transparent",
    glow: "shadow-[0_0_22px_-4px_rgba(56,189,248,0.6)]",
    icon: Gem,
    description: "Owns at least two collectible usernames.",
  },
];

/** P121 — ELITE TRADER AWARDS (owner brief): three matching pairs with the
 *  frames in shared/frames.ts (trader-week / trader-month / trader-year).
 *  Palettes echo their frame metals: week = ice-cyan platinum, month =
 *  rose-gold/copper, year = championship gold. Granted explicitly by the
 *  owner (profile.titles map) — nothing grants them automatically. */
export const AWARD_TITLE_DEFS: TitleDef[] = [
  {
    id: "award-week",
    label: "Trader of the Week",
    color: "text-sky-200",
    border: "border-sky-400/60",
    bg: "bg-gradient-to-br from-sky-500/20 via-cyan-500/8 to-transparent",
    glow: "shadow-[0_0_20px_-6px_rgba(14,165,233,0.8)]",
    icon: CalendarDays,
    description: "Special award — the strongest trading week, granted by InspireTrade.",
    award: true,
  },
  {
    id: "award-month",
    label: "Trader of the Month",
    color: "text-rose-200",
    border: "border-rose-400/60",
    bg: "bg-gradient-to-br from-rose-500/22 via-amber-500/8 to-transparent",
    glow: "shadow-[0_0_22px_-5px_rgba(244,63,94,0.8)]",
    icon: CalendarRange,
    description: "Special award — the champion of the month, granted by InspireTrade.",
    award: true,
  },
  {
    id: "award-year",
    label: "Trader of the Year",
    color: "text-amber-200",
    border: "border-amber-400/70",
    bg: "bg-gradient-to-br from-amber-400/25 via-yellow-500/10 to-transparent",
    glow: "shadow-[0_0_26px_-4px_rgba(250,204,21,0.9)]",
    icon: Trophy,
    description: "The highest award — trader of the year, granted by InspireTrade.",
    award: true,
  },
];

/** Compute the title list for a profile snapshot shape. `level` is the
 *  trader level (XP-derived) — it drives the REAL progression titles. */
export function titlesForProfile(profile: {
  ceo?: boolean;
  isPremium?: boolean;
  premiumPlan?: string;
  emailVerified?: boolean;
  usernames?: unknown;
  titles?: Record<string, { title?: string; color?: string; at?: number }>;
  /** P99.6 — trader level (XP-derived; publish-time snapshot or live economy) */
  level?: number;
  /** P99.10 — ids the owner chose to HIDE from their profile */
  titleHidden?: Record<string, true> | null;
} | null | undefined): TitleDef[] {
  if (!profile) return [];
  const out: TitleDef[] = [];
  const hidden = profile.titleHidden || {};
  if (profile.ceo && !hidden["ceo"]) out.push(TITLE_DEFS[0]);
  if ((profile.isPremium || profile.premiumPlan) && !hidden["vip"]) out.push(TITLE_DEFS[1]);
  const held = profile.usernames ? Object.keys(profile.usernames as Record<string, unknown>).length : 0;
  // Phase 33: find by id — TITLE_DEFS[3] broke when the Verified title was removed
  const collector = TITLE_DEFS.find((tt) => tt.id === "collector");
  // P101.1 user request — Collector now requires at least TWO usernames
  if (held >= 2 && collector && !hidden["collector"]) out.push(collector);
  // P99.6 — the earned progression title (the HIGHEST unlocked milestone —
  // one family, same semantics as the XP system itself). P99.10 — hidden
  // titles are skipped: hiding the highest shows the next earned one below.
  const lvl = Number(profile.level) || 0;
  const earned = [...LEVEL_TITLE_DEFS].reverse().find((tt) => lvl >= (tt.level ?? Infinity) && !hidden[tt.id]);
  if (earned) out.push(earned);
  // P121 — elite awards ride the EXISTING owner-granted channel: the owner
  // writes profile.titles["award-week"|"award-month"|"award-year"] (the same
  // custom-titles map), so a grant is explicit, auditable and reversible.
  for (const at of AWARD_TITLE_DEFS) {
    if (profile.titles?.[at.id] && !hidden[at.id]) out.push(at);
  }
  return out;
}

/** Title strip — used on ProfilePage and ProfilePresentation. */
export function TitleStrip({ titles, size = "md" }: { titles: TitleDef[]; size?: "sm" | "md" }) {
  if (!titles.length) return null;
  return (
    <div className={cn("flex flex-wrap items-center justify-center gap-1.5", size === "sm" ? "mt-1.5" : "mt-2")}>
      {titles.map((t) => (
        <span
          key={t.id}
          title={t.description}
          className={cn(
            "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-bold uppercase tracking-wider",
            t.border, t.bg, t.color, t.glow,
            size === "sm" ? "text-[9px]" : "text-[10px]",
          )}
        >
          <t.icon className={size === "sm" ? "h-2.5 w-2.5" : "h-3 w-3"} />
          {t.label}
        </span>
      ))}
    </div>
  );
}

export default function TitlesPage() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { data: profile } = useUserProfile();
  // P99.6 — the XP economy drives the REAL level titles
  const { data: economy } = useEconomy();
  const invalidateEconomy = useEconomyInvalidator();
  const traderLevel = levelForXp(Number((economy as any)?.xp) || 0);
  const titles = titlesForProfile(profile ? { ...profile, emailVerified: user?.emailVerified, level: traderLevel } : null);
  const ownedIds = new Set(titles.map((tt) => tt.id));
  // lower level milestones are also "owned" once passed (progression history)
  const unlockedLevelIds = new Set(LEVEL_TITLE_DEFS.filter((tt) => traderLevel >= (tt.level ?? Infinity)).map((tt) => tt.id));
  // P99.10 — the owner picks which titles SHOW on the profile (per-title
  // toggle; hidden = skipped by titlesForProfile on every surface). Hiding
  // the highest level title naturally falls back to the next earned one.
  const hidden: Record<string, true> = (profile?.titleHidden as Record<string, true> | null) || {};
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [titleBusy, setTitleBusy] = useState<string | null>(null);
  // P184 (owner) — prestige grant markers (economy/{uid}/xpGrants/prestige)
  const prestigeMarkers = ((economy as any)?.xpGrants?.prestige || {}) as Record<PrestigeTierId, number>;
  const equippedTitle = ((economy as any)?.equippedTitle || "") as string;
  const [prestigeBusy, setPrestigeBusy] = useState(false);
  const equipPrestigeTitle = async (titleId: string) => {
    if (prestigeBusy) return;
    setPrestigeBusy(true);
    try {
      await authedFetch("/api/rewards/claim", { action: "title-equip", titleId });
      invalidateEconomy?.();
      toast({ title: t("titleEquipped") });
    } catch (e: any) {
      toast({ title: t("serverError"), description: String(e?.message || "").slice(0, 140), variant: "destructive" });
    } finally {
      setPrestigeBusy(false);
    }
  };
  const toggleTitle = async (id: string, show: boolean) => {
    if (!user) return;
    setTitleBusy(id);
    try {
      await update(ref(db, `users/${user.uid}/profile/titleHidden`), show ? { [id]: null } : { [id]: true });
      queryClient.invalidateQueries({ queryKey: ["userProfile", user.uid] });
      toast({ title: show ? "Title will show on your profile" : "Title hidden from your profile" });
      setTitleBusy(null);
    } catch (e: any) {
      setTitleBusy(null);
      toast({ title: "Could not update title visibility", description: String(e?.message || e).slice(0, 140), variant: "destructive" });
    }
  };

  return (
    <div className="container mx-auto max-w-3xl space-y-6 p-4 sm:px-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl">
          <Award className="h-6 w-6 text-amber-400" />
          {t("titles")}
        </h1>
        <p className="text-sm text-muted-foreground">Your titles shine on your profile.</p>
      </div>

      <Card className="glass-panel border-amber-500/25">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-lg"><Crown className="h-5 w-5 text-amber-400" />Your titles</CardTitle>
          <CardDescription className="pt-1 text-xs">Use the eye toggle to choose which earned titles show on your profile.</CardDescription>
        </CardHeader>
        <CardContent>
          {titles.length ? (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-wrap gap-2">
              {titles.map((tt) => (
                <span
                  key={tt.id}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-bold uppercase tracking-wider",
                    tt.border, tt.bg, tt.color, tt.glow,
                  )}
                >
                  <tt.icon className="h-4 w-4" />
                  {tt.label}
                </span>
              ))}
            </motion.div>
          ) : (
            <p className="text-sm text-muted-foreground">No titles yet — verify your email, go premium, collect a username, or trade your way to level 10 for the Rookie title.</p>
          )}
        </CardContent>
      </Card>

      <Card className="glass-panel border-border/50">
        <CardHeader className="pb-3">
          <CardTitle className="text-lg">All titles</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {/* Phase 32b: the CEO title is personal — it is not listed here; Verified was removed */}
          {[...TITLE_DEFS.filter((tt) => tt.id !== "ceo"), ...LEVEL_TITLE_DEFS, ...AWARD_TITLE_DEFS].map((tt) => {
            // P99.6 — level titles unlock progressively; every PASSED milestone counts as owned
            const owned = tt.level != null ? unlockedLevelIds.has(tt.id) || ownedIds.has(tt.id) : ownedIds.has(tt.id);
            const isHidden = !!hidden[tt.id];
            const onStrip = ownedIds.has(tt.id); // the strip titlesForProfile currently returns
            return (
            <div key={tt.id} className="flex items-center justify-between gap-3 rounded-xl border border-border/50 bg-card/40 px-3.5 py-2.5">
              <div className="flex items-center gap-3 min-w-0">
                {/* P122 (owner) — shrink-0 + nowrap: "TRADER OF THE MONTH" used
                    to wrap into two lines when the row squeezed the chip; the
                    description truncates instead (min-w-0 container) */}
                <span className={cn(
                  "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider",
                  !owned
                    ? "border-border/40 bg-black/20 text-muted-foreground" // P99.10 — locked rows stay muted, not black plates
                    : tt.border, tt.bg, tt.color,
                  isHidden && owned && "opacity-50 line-through decoration-1",
                )}>
                  <tt.icon className="h-3 w-3" />{tt.label}
                </span>
                <span className="truncate text-xs text-muted-foreground">{tt.description}</span>
              </div>
              {owned ? (
                <div className="flex shrink-0 items-center gap-2">
                  {onStrip ? (
                    <Badge variant="outline" className="border-emerald-500/50 text-emerald-400">Shown</Badge>
                  ) : (
                    <Badge variant="outline" className="border-border/60 text-muted-foreground">Hidden</Badge>
                  )}
                  <button
                    onClick={() => void toggleTitle(tt.id, isHidden)}
                    disabled={titleBusy === tt.id}
                    title={isHidden ? "Show this title on your profile" : "Hide this title from your profile"}
                    className="rounded-md border border-border/50 p-1.5 text-muted-foreground transition-colors hover:text-foreground"
                  >
                    {isHidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              ) : tt.level != null ? (
                <Badge variant="outline" className="shrink-0 border-border/60 text-muted-foreground">Level {tt.level}</Badge>
              ) : tt.award ? (
                <Badge variant="outline" className="shrink-0 border-amber-500/40 bg-amber-500/10 text-amber-300">Award</Badge>
              ) : null}
            </div>
            );
          })}
        </CardContent>
      </Card>

      {/* P184 (owner) — LIFETIME PROFIT PRESTIGE: three tiers, each holding a
          title + frame + ring at once. Qualification is server-side
          (cumulative realized profit on genuine prop accounts, exactly-once
          grants) — the amounts are never shown anywhere. Locked tiers show
          an elegant colored preview; unlocked tiers can equip the title. */}
      <Card className="glass-panel border-cyan-500/25">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-lg"><Gem className="h-5 w-5 text-cyan-400" />{t("prestigeSectionTitle")}</CardTitle>
          <CardDescription className="pt-1 text-xs">{t("prestigeSectionHint")}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          {PRESTIGE_TIERS.map((tier) => {
            const tierUnlocked = !!prestigeMarkers[tier.id];
            const equipped = equippedTitle === tier.titleId;
            return (
              <div
                key={tier.id}
                className={cn(
                  "relative flex flex-col items-center gap-2 rounded-2xl border px-3 py-4 text-center transition-all",
                  equipped
                    ? "border-cyan-400/60 shadow-[0_0_24px_-6px_rgba(34,211,238,0.5)]"
                    : tierUnlocked
                      ? "border-border/60 bg-card/40"
                      : "border-border/50 bg-card/20",
                )}
              >
                {/* the tier's ring, previewed around an avatar placeholder */}
                <div className="flex h-28 w-28 items-center justify-center">
                  <ProfileFrame variant="ring" frame={tier.ringId}>
                    <div className={cn(
                      "flex h-12 w-12 items-center justify-center rounded-full",
                      tierUnlocked ? "bg-card/70" : "bg-card/40",
                    )}>
                      <UserRound className={cn("h-6 w-6", tierUnlocked ? "text-muted-foreground" : "text-muted-foreground/50")} />
                    </div>
                  </ProfileFrame>
                </div>
                <span className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-black uppercase tracking-[0.22em]",
                  tierUnlocked
                    ? PRESTIGE_TITLE_DEFS.find((d) => d.id === tier.titleId)!.border + " " + PRESTIGE_TITLE_DEFS.find((d) => d.id === tier.titleId)!.color + " " + PRESTIGE_TITLE_DEFS.find((d) => d.id === tier.titleId)!.bg
                    : "border-border/50 text-muted-foreground",
                )}>
                  Prestige {tier.order} · {tier.titleName}
                </span>
                <p className="text-[10px] leading-snug text-muted-foreground">{tier.tagline}</p>
                <div className="flex flex-wrap items-center justify-center gap-1">
                  <span className="rounded-md border border-border/50 bg-card/40 px-1.5 py-0.5 text-[9px] font-semibold text-foreground/80">{tier.frameName}</span>
                  <span className="rounded-md border border-border/50 bg-card/40 px-1.5 py-0.5 text-[9px] font-semibold text-foreground/80">{tier.ringName}</span>
                </div>
                {tierUnlocked ? (
                  equipped ? (
                    <Badge variant="outline" className="gap-1 rounded-full border-emerald-500/60 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-300">
                      {t("titleEquipped")}
                    </Badge>
                  ) : (
                    <Button size="sm" variant="outline" className="h-7 rounded-lg px-2.5 text-[11px]" disabled={prestigeBusy} onClick={() => equipPrestigeTitle(tier.titleId)}>
                      {t("prestigeEquipTitle")}
                    </Button>
                  )
                ) : (
                  <Badge variant="outline" className="gap-1 rounded-full border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-300">
                    <Lock className="h-3 w-3" />{t("prestigeLocked")}
                  </Badge>
                )}
              </div>
            );
          })}
        </CardContent>
        <p className="px-6 pb-4 text-[11px] leading-relaxed text-muted-foreground">{t("prestigeLockedNote")}</p>
      </Card>

      {/* P91 (owner) — FRAMES are their OWN section again (/frames + the
          profile edit dialog); the Titles page lists titles only. */}
    </div>
  );
}
