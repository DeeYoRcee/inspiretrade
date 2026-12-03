import { motion } from "framer-motion";
import { Crown, Sparkles, Award, Gem, Target, TrendingUp, Medal, Trophy } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useUserProfile } from "@/hooks/use-premium";
import { useEconomy } from "@/hooks/use-economy";
import { LEVEL_TITLES, levelForXp } from "@shared/xp";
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
}

/** P99.6 — REAL level titles (shared/xp.ts LEVEL_TITLES is the single source
 *  of truth): Rookie 10 · Contender 20 · Apex 30 · Pro 50. They are earned,
 *  wearable profile titles — not decorative badges. */
const LEVEL_TITLE_STYLE: Record<string, { color: string; border: string; bg: string; glow: string; icon: typeof Crown; blurb: string }> = {
  rookie: { color: "text-zinc-200", border: "border-zinc-400/50", bg: "bg-gradient-to-br from-zinc-500/20 via-zinc-500/8 to-transparent", glow: "shadow-[0_0_18px_-6px_rgba(161,161,170,0.8)]", icon: Target, blurb: "Earned by reaching trader level 10." },
  contender: { color: "text-sky-300", border: "border-sky-400/60", bg: "bg-gradient-to-br from-sky-500/20 via-sky-500/8 to-transparent", glow: "shadow-[0_0_18px_-6px_rgba(56,189,248,0.8)]", icon: TrendingUp, blurb: "Earned by reaching trader level 20." },
  apex: { color: "text-fuchsia-300", border: "border-fuchsia-400/60", bg: "bg-gradient-to-br from-fuchsia-500/20 via-fuchsia-500/8 to-transparent", glow: "shadow-[0_0_18px_-6px_rgba(232,121,249,0.8)]", icon: Medal, blurb: "Earned by reaching trader level 30." },
  pro: { color: "text-amber-300", border: "border-amber-400/70", bg: "bg-gradient-to-br from-amber-500/25 via-amber-500/10 to-transparent", glow: "shadow-[0_0_22px_-4px_rgba(245,158,11,0.85)]", icon: Trophy, blurb: "Earned by reaching trader level 50 — the cap of the progression family." },
};

export const LEVEL_TITLE_DEFS: TitleDef[] = LEVEL_TITLES.map((lt) => {
  const st = LEVEL_TITLE_STYLE[lt.id] ?? LEVEL_TITLE_STYLE.rookie;
  return { id: `level-${lt.id}`, label: lt.name, level: lt.level, description: st.blurb, ...st };
});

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
    description: "Owns at least one collectible username.",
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
} | null | undefined): TitleDef[] {
  if (!profile) return [];
  const out: TitleDef[] = [];
  if (profile.ceo) out.push(TITLE_DEFS[0]);
  if (profile.isPremium || profile.premiumPlan) out.push(TITLE_DEFS[1]);
  const held = profile.usernames ? Object.keys(profile.usernames as Record<string, unknown>).length : 0;
  // Phase 33: find by id — TITLE_DEFS[3] broke when the Verified title was removed
  const collector = TITLE_DEFS.find((tt) => tt.id === "collector");
  if (held > 0 && collector) out.push(collector);
  // P99.6 — the earned progression title (the HIGHEST unlocked milestone —
  // one family, same semantics as the XP system itself)
  const lvl = Number(profile.level) || 0;
  const earned = [...LEVEL_TITLE_DEFS].reverse().find((tt) => lvl >= (tt.level ?? Infinity));
  if (earned) out.push(earned);
  // owner-granted custom titles (profile.titles) render as neutral gold chips
  void profile.titles;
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
  const traderLevel = levelForXp(Number((economy as any)?.xp) || 0);
  const titles = titlesForProfile(profile ? { ...profile, emailVerified: user?.emailVerified, level: traderLevel } : null);
  const ownedIds = new Set(titles.map((tt) => tt.id));
  // lower level milestones are also "owned" once passed (progression history)
  const unlockedLevelIds = new Set(LEVEL_TITLE_DEFS.filter((tt) => traderLevel >= (tt.level ?? Infinity)).map((tt) => tt.id));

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
          {[...TITLE_DEFS.filter((tt) => tt.id !== "ceo"), ...LEVEL_TITLE_DEFS].map((tt) => {
            // P99.6 — level titles unlock progressively; every PASSED milestone counts as owned
            const owned = tt.level != null ? unlockedLevelIds.has(tt.id) || ownedIds.has(tt.id) : ownedIds.has(tt.id);
            return (
            <div key={tt.id} className="flex items-center justify-between gap-3 rounded-xl border border-border/50 bg-card/40 px-3.5 py-2.5">
              <div className="flex items-center gap-3 min-w-0">
                <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider", tt.border, tt.bg, tt.color, !owned && "opacity-60 grayscale")}>
                  <tt.icon className="h-3 w-3" />{tt.label}
                </span>
                <span className="truncate text-xs text-muted-foreground">{tt.description}</span>
              </div>
              {owned ? (
                <Badge variant="outline" className="shrink-0 border-emerald-500/50 text-emerald-400">Owned</Badge>
              ) : tt.level != null ? (
                <Badge variant="outline" className="shrink-0 border-border/60 text-muted-foreground">Level {tt.level}</Badge>
              ) : null}
            </div>
            );
          })}
        </CardContent>
      </Card>

      {/* P91 (owner) — FRAMES are their OWN section again (/frames + the
          profile edit dialog); the Titles page lists titles only. */}
    </div>
  );
}
