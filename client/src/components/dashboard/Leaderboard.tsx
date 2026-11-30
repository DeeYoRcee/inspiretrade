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

interface LevelRow { name: string | null; level: number; xp: number }

const MEDAL: Record<number, string> = { 0: "🥇", 1: "🥈", 2: "🥉" };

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

  return (
    <Card className="border border-border/25 bg-card/[0.08]">
      <CardHeader className="pb-3">
        <CardTitle className="text-xl font-display flex items-center gap-2">
          <Trophy className="w-5 h-5 text-yellow-500" /> {t("levelLeaderboard")}
          <span className="text-xs text-muted-foreground font-normal ml-auto">{t("topByXp")}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 pt-0">
        {entries.map((entry, i) => {
          const style = levelStyleFor(entry.level);
          const nextXp = totalXpForLevel(entry.level + 1);
          const prevXp = totalXpForLevel(entry.level);
          const progress = nextXp > prevXp ? Math.min(100, Math.max(0, Math.round(((entry.xp - prevXp) / (nextXp - prevXp)) * 100))) : 100;
          return (
            <div
              key={`${entry.name ?? "anon"}-${i}`}
              className={cn(
                "flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all",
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

              {/* Name / anonymous */}
              <div className="flex-1 min-w-0">
                {entry.name ? (
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-sm truncate">@{entry.name}</span>
                    {i === 0 && <Crown className="w-3.5 h-3.5 shrink-0 text-primary" aria-hidden="true" />}
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 text-muted-foreground">
                    <span className="text-sm italic">{t("anonymousTrader")}</span>
                  </div>
                )}
                <p className="text-xs text-muted-foreground font-number tabular-nums">{entry.xp.toLocaleString("en-US")} XP</p>
              </div>

              {/* Level badge + progress to next */}
              <div className="text-right shrink-0">
                <span
                  className="inline-flex h-6 items-center rounded-full px-2 text-xs font-bold font-number text-white"
                  style={{ backgroundColor: style.color }}
                >
                  LV {entry.level}
                </span>
                <div className="w-16 h-1.5 rounded-full bg-secondary/50 mt-1 overflow-hidden">
                  <div className="h-full rounded-full" style={{ width: `${progress}%`, backgroundColor: style.color }} />
                </div>
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
