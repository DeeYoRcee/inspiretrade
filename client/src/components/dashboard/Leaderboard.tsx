/**
 * P83 §5 — the dashboard leaderboard ranks traders by LEVEL now (server:
 * /api/leaderboard → trading?action=levels reads economy.xp/level server-side,
 * top 50, names only for claimed handles). The owner asked to move the card
 * off the win-rate ranking to put the level system front and center.
 * XP and level styles render from shared/xp (same curve as the Rewards page).
 */
import { useQuery } from "@tanstack/react-query";
import { Trophy, Crown } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { authedFetch } from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";
import { levelStyleFor, totalXpForLevel } from "@shared/xp";
import { useLanguage } from "@/lib/language-context";
import { TraderIdentity } from "@/components/leaderboard/TraderIdentity";

interface LevelRow { name: string | null; level: number; xp: number }

const MEDAL: Record<number, string> = { 0: "🥇", 1: "🥈", 2: "🥉" };
/** P121 (owner) — the dashboard list shows the TOP 10 only: the podium (top 3)
 *  stays fully visible, ranks 4-10 live in a compact scrollable area. */
const TOP_N = 10;

export function Leaderboard() {
  const { t } = useLanguage();
  const { user } = useAuth();

  const { data: entries, isLoading } = useQuery({
    queryKey: ["levelLeaderboard"],
    queryFn: async (): Promise<LevelRow[]> => {
      const out = await authedFetch<{ rows: LevelRow[] }>("/api/leaderboard");
      return Array.isArray(out?.rows) ? out.rows : [];
    },
    enabled: !!user,
    staleTime: 60_000,
    retry: 1,
  });

  if (isLoading) {
    return (
      <Card className="border border-border/25 bg-card/[0.08]">
        <CardHeader><CardTitle className="text-xl font-display flex items-center gap-2"><Trophy className="w-5 h-5 text-yellow-500" /> {t("levelLeaderboard")}</CardTitle></CardHeader>
        <CardContent>
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-12 rounded-lg bg-secondary/40 animate-pulse" />
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!entries || entries.length === 0) {
    return (
      <Card className="border border-border/25 bg-card/[0.08]">
        <CardHeader><CardTitle className="text-xl font-display flex items-center gap-2"><Trophy className="w-5 h-5 text-yellow-500" /> {t("levelLeaderboard")}</CardTitle></CardHeader>
        <CardContent>
          <p className="text-center text-muted-foreground text-sm py-6">{t("noTradersYet")}</p>
        </CardContent>
      </Card>
    );
  }

  const renderRow = (entry: LevelRow, i: number) => {
    const style = levelStyleFor(entry.level);
    const nextXp = totalXpForLevel(entry.level + 1);
    const prevXp = totalXpForLevel(entry.level);
    const progress = nextXp > prevXp ? Math.min(100, Math.max(0, Math.round(((entry.xp - prevXp) / (nextXp - prevXp)) * 100))) : 100;
    return (
      <div
        key={`${entry.name ?? "anon"}-${i}`}
        className={cn(
          "flex h-[3.5rem] items-center gap-3 rounded-xl px-3 transition-all",
          i === 0 && "bg-yellow-500/10 border border-yellow-500/30",
          i === 1 && "bg-slate-400/10 border border-slate-400/20",
          i === 2 && "bg-amber-700/10 border border-amber-700/20",
          i > 2 && "bg-secondary/30",
        )}
      >
        {/* Rank */}
        <span className="text-lg w-6 text-center shrink-0">
          {MEDAL[i] || <span className="text-xs text-muted-foreground font-bold">{i + 1}</span>}
        </span>

        {/* Avatar + name — both open the trader's public profile */}
        <div className="flex-1 min-w-0">
          <TraderIdentity
            username={entry.name}
            fallback={t("anonymousTrader")}
            trailing={i === 0 ? <Crown className="w-3.5 h-3.5 shrink-0 text-primary" aria-hidden="true" /> : null}
          />
          <p className="text-xs text-muted-foreground font-number tabular-nums">{entry.xp.toLocaleString("en-US")} XP</p>
        </div>

        {/* Level badge + progress to next — PHASE 104: legend/ultimate
            tiers render the iridescent gradient + shimmer badge */}
        <div className="text-right shrink-0">
          <span
            className={cn(
              "inline-flex h-6 items-center rounded-full px-2 text-xs font-bold font-number",
              style.animated && "it-rank-badge-shimmer",
            )}
            style={style.gradient
              ? { background: style.gradient, color: style.text }
              : { backgroundColor: style.color, color: style.text }}
          >
            LV {entry.level}
          </span>
          <div className="w-16 h-1.5 rounded-full bg-secondary/50 mt-1 overflow-hidden">
            <div className="h-full rounded-full" style={{ width: `${progress}%`, backgroundColor: style.color }} />
          </div>
        </div>
      </div>
    );
  };

  return (
    <Card className="border border-border/25 bg-card/[0.08]">
      <CardHeader className="pb-3">
        <CardTitle className="text-xl font-display flex items-center gap-2">
          <Trophy className="w-5 h-5 text-yellow-500" /> {t("levelLeaderboard")}
          <span className="text-xs text-muted-foreground font-normal ml-auto">{t("topByXp")}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        {/*
          P187 R3 (owner) — the card opens showing EXACTLY ranks 1-2-3 and
          nothing else: ALL rows (podium + 4..10) live in ONE scroll window
          whose height fits exactly three fixed-height rows, so rank 4 starts
          below the fold and the rest are read by scrolling. Row height is
          pinned (h-[3.5rem], gap-2 → 3 × 56px + 2 × 8px = 184px = 11.5rem)
          so the initial view can never leak a fourth row.
        */}
        <div className="max-h-[11.5rem] space-y-2 overflow-y-auto pr-1 [scrollbar-width:thin]">
          {entries.slice(0, TOP_N).map((entry, i) => renderRow(entry, i))}
        </div>
      </CardContent>
    </Card>
  );
}
