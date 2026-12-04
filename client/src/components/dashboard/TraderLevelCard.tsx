/**
 * TraderLevelCard — P77 dashboard tile: the top row used to be only the
 * forex SessionTracker; per owner request the tracker now takes 4/5 of the
 * row and this card takes the remaining 1/5 — the trader's Level at a glance.
 *
 * PHASE 104 — the 1000-LEVEL RANK & PRESTIGE display (owner spec §8):
 *   · current level + current rank (the shared tier config — Rookie Trader →
 *     Trading Legend → the nine prestige tiers → Infinite Legend);
 *   · current XP, XP to the next level, per-level progress bar;
 *   · the NEXT RANK name;
 *   · levels 100-999 add the within-tier progress toward the next
 *     100-level prestige tier + the next major milestone;
 *   · level 1000 shows MAX LEVEL and stops level progression (xpForNextLevel
 *     is 0 there — the bar reads full, nothing points to a nonexistent level).
 * economy/{uid} is server-only-write, so this card is strictly read-only; the
 * progression math comes from shared/xp (same functions the Levels page and
 * the server use).
 */
import { Medal, Sparkles, Zap } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { useEconomy } from "@/hooks/use-economy";
import {
  MAX_LEVEL, levelForXp, levelStyleFor, nextMilestoneFor, prestigeProgressFor,
  totalXpForLevel, xpForNextLevel,
} from "@shared/xp";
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
  const isMax = level >= MAX_LEVEL;
  const prestige = prestigeProgressFor(level);
  const milestone = nextMilestoneFor(level);
  const badgeStyle = style.gradient
    ? { background: style.gradient, color: style.text, border: `1px solid ${style.color}66` }
    : { backgroundColor: `${style.color}22`, color: style.color, border: `1px solid ${style.color}55` };

  return (
    <div className="flex h-full flex-col justify-between gap-2.5 rounded-xl border border-primary/20 bg-gradient-to-r from-card via-card to-primary/5 px-3 py-2.5 sm:px-4">
      {/* header: title · rank chip (animated tiers get the shimmer) */}
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-primary">
          <Medal className="h-3.5 w-3.5" />
          <span className="text-[11px] font-semibold uppercase tracking-wider">{t("dashLevelTitle")}</span>
        </span>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${style.animated ? "it-rank-badge-shimmer" : ""}`}
          style={badgeStyle}
        >
          {style.name}
        </span>
      </div>

      {/* big level number + per-level XP progress */}
      <div className="flex items-end gap-3">
        <span className="font-number text-3xl font-bold leading-none text-foreground">{level}</span>
        <div className="min-w-0 flex-1 pb-0.5">
          <Progress value={pct} className="h-2" />
          <p className="mt-1 truncate text-[10px] text-muted-foreground">
            {isMax
              ? t("dashLevelMax")
              : t("dashLevelNext").replace("{n}", Math.max(0, need - into).toLocaleString()).replace("{m}", String(level + 1))}
          </p>
        </div>
      </div>

      {/* PHASE 104 — the road ahead: next rank, prestige-tier progress,
          next major milestone (levels 100-999); MAX LEVEL at 1000 */}
      <div className="space-y-1">
        {prestige && (
          <div>
            <div className="flex items-center justify-between gap-2 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
              <span className="truncate">
                <Sparkles className="mr-0.5 inline h-2.5 w-2.5" style={{ color: prestige.next.color }} />
                {prestige.next.name} @ {prestige.next.minLevel}
              </span>
              {/* P106 (owner) — the raw percent ("10%") read as a stray label
                  next to "@ 30" and is gone; the bar below shows the progress */}
              <span />
            </div>
            <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-secondary">
              <div
                className="h-full rounded-full transition-[width] duration-700"
                style={{ width: `${prestige.pct}%`, background: prestige.next.gradient ?? prestige.next.color }}
              />
            </div>
          </div>
        )}
        {milestone && !prestige && (
          <p className="flex items-center gap-1 truncate text-[10px] text-muted-foreground">
            <Sparkles className="h-2.5 w-2.5 shrink-0" style={{ color: milestone.rank.color }} />
            {t("dashNextMilestone").replace("{r}", milestone.rank.name).replace("{n}", String(milestone.level))}
          </p>
        )}
        <p className="flex items-center gap-1 font-number text-[10px] text-muted-foreground">
          {isMax
            ? <><Zap className="h-2.5 w-2.5 text-amber-400" />{t("dashLevelMaxBadge")}</>
            : t("dashLevelTotal").replace("{n}", xp.toLocaleString())}
        </p>
      </div>
    </div>
  );
}
