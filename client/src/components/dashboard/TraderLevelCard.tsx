/**
 * TraderLevelCard — P77 dashboard tile: the top row used to be only the
 * forex SessionTracker; per owner request the tracker now takes 4/5 of the
 * row and this card takes the remaining 1/5 — the user's Trader Level at a
 * glance: level number, style name (Rookie → Mythic), progress to the next
 * level and total XP. economy/{uid} is server-only-write, so this card is
 * strictly read-only; the progression math comes from shared/xp (same
 * functions the Levels page and the server use).
 */
import { Medal } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { useEconomy } from "@/hooks/use-economy";
import { levelForXp, levelStyleFor, totalXpForLevel, xpForNextLevel } from "@shared/xp";
import { useLanguage } from "@/lib/language-context";

export function TraderLevelCard() {
  const { t } = useLanguage();
  const { data: economy } = useEconomy();
  const xp = Number((economy as unknown as { xp?: number })?.xp) || 0;
  const level = levelForXp(xp);
  const style = levelStyleFor(level);
  const into = Math.max(0, xp - totalXpForLevel(level));
  const need = xpForNextLevel(level);
  const pct = need > 0 ? Math.min(100, (into / need) * 100) : 100;

  return (
    <div className="flex h-full flex-col justify-between gap-2.5 rounded-xl border border-primary/20 bg-gradient-to-r from-card via-card to-primary/5 px-3 py-2.5 sm:px-4">
      {/* header: title · level number chip */}
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-primary">
          <Medal className="h-3.5 w-3.5" />
          <span className="text-[11px] font-semibold uppercase tracking-wider">{t("dashLevelTitle")}</span>
        </span>
        <span
          className="rounded-full px-2 py-0.5 text-[10px] font-bold"
          style={{ backgroundColor: `${style.color}22`, color: style.color, border: `1px solid ${style.color}55` }}
        >
          {style.name}
        </span>
      </div>

      {/* big level number + progress */}
      <div className="flex items-end gap-3">
        <span className="font-number text-3xl font-bold leading-none text-foreground">{level}</span>
        <div className="min-w-0 flex-1 pb-0.5">
          <Progress value={pct} className="h-2" />
          <p className="mt-1 truncate text-[10px] text-muted-foreground">
            {t("dashLevelNext").replace("{n}", Math.max(0, need - into).toLocaleString()).replace("{m}", String(level + 1))}
          </p>
        </div>
      </div>

      <p className="font-number text-[10px] text-muted-foreground">
        {t("dashLevelTotal").replace("{n}", xp.toLocaleString())}
      </p>
    </div>
  );
}
