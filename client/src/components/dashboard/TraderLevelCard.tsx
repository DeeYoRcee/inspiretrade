/**
 * TraderLevelCard — P77 dashboard tile: the top row used to be only the
 * forex SessionTracker; per owner request the tracker now takes 4/5 of the
 * row and this card takes the remaining 1/5 — the trader's Level at a glance.
 *
 * PHASE 104 — the 1000-LEVEL RANK & PRESTIGE display (owner spec §8):
 *   · current level + current rank (the shared tier config — Rookie →
 *     Trading Legend → the nine prestige tiers → Infinite Legend);
 *   · current XP, XP to the next level, per-level progress bar;
 *   · level 1000 shows MAX LEVEL and stops level progression (xpForNextLevel
 *     is 0 there — the bar reads full, nothing points to a nonexistent level).
 * PHASE 108 (owner) — the "@ rank level" road-ahead rows (prestige-tier
 *   progress and the next-milestone line) are REMOVED from the dashboard card:
 *   the tile stays minimal (level + XP + total). The full progression display
 *   lives on the Levels page, which still renders the same shared config.
 *
 * P228 (owner) — the P184 COUNT-UP IS REMOVED: the big level number used to
 * tick 0 → the real level like a counter when the dashboard opened; the owner
 * wants the level shown AS IS — the real value renders the moment the
 * economy lands (and until then the same layout shows the not-yet-loaded
 * zeros, exactly like the old animation's first frame). No counter, no
 * growth, no glow phase, no rAF loop. The card is otherwise unchanged and
 * strictly read-only (economy/{uid} is server-only-write); the progression
 * math comes from shared/xp (same functions the Levels page and the server
 * use).
 */
import { memo } from "react";
import { Medal, Zap } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { useEconomy } from "@/hooks/use-economy";
import {
  MAX_LEVEL, levelForXp, levelStyleFor,
  totalXpForLevel, xpForNextLevel,
} from "@shared/xp";
import { useLanguage } from "@/lib/language-context";
import { useLocation } from "wouter";

export const TraderLevelCard = memo(function TraderLevelCard() {
  const { t } = useLanguage();
  const [, navigate] = useLocation();
  const { data: economy } = useEconomy();
  const xp = Number((economy as unknown as { xp?: number })?.xp) || 0;
  const level = levelForXp(xp);
  const style = levelStyleFor(level);
  const into = Math.max(0, xp - totalXpForLevel(level));
  const need = xpForNextLevel(level);
  const pct = need > 0 ? Math.min(100, (into / need) * 100) : 100;
  const isMax = level >= MAX_LEVEL;

  return (
    <button
      type="button"
      onClick={() => navigate("/levels")}
      title="Open Trader Levels"
      aria-label="Open Trader Levels"
      className="flex h-full w-full cursor-pointer flex-col justify-between gap-1.5 rounded-2xl border border-border/25 bg-card/[0.08] px-2 py-1.5 text-left transition-colors hover:border-primary/50 sm:px-4 sm:py-2.5"
    >
      {/* header: title · rank chip — P112.3 revert (owner): rank NAMES stay
          (Elite Trader, …, animated tiers shimmer); only the milestone badge
          (CONTENDER, …) stays removed from this card.
          P181 (owner) — on phones the card is 2/5 wide next to the tracker:
          the rank chip truncates and the level number scales down a notch. */}
      <div className="flex items-center justify-between gap-1.5 sm:gap-2">
        <span className="flex items-center gap-1.5 text-primary">
          <Medal className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden text-[11px] font-semibold uppercase tracking-wider min-[420px]:inline">
            {t("dashLevelTitle")}
          </span>
        </span>
        <span
          className={`min-w-0 shrink truncate rounded-full px-1.5 py-0.5 text-[10px] font-bold sm:px-2 ${style.animated ? "it-rank-badge-shimmer" : ""}`}
          style={style.gradient
            ? { background: style.gradient, color: style.text, border: `1px solid ${style.color}66` }
            : { backgroundColor: `${style.color}22`, color: style.color, border: `1px solid ${style.color}55` }}
        >
          {style.name}
        </span>
      </div>

      {/* big level number + per-level XP progress — P228 (owner): the number
          is the REAL level, rendered directly, never a 0→level counter. */}
      <div className="flex items-end gap-1.5 sm:gap-3">
        <span className="font-number font-bold leading-none text-2xl text-foreground sm:text-3xl">
          {level}
        </span>
        <div className="min-w-0 flex-1 pb-0.5">
          <Progress value={pct} className="h-2" />
          <p className="mt-1 truncate text-[10px] text-muted-foreground">
            {isMax
              ? t("dashLevelMax")
              : t("dashLevelNext").replace("{n}", Math.max(0, need - into).toLocaleString()).replace("{m}", String(level + 1))}
          </p>
        </div>
      </div>

      {/* PHASE 108 (owner) — the prestige-tier row ("Professional Trader @ 30"
          + its bar) and the 100-999 milestone line are gone from the card;
          only the XP total stays under the level progress. */}
      <div className="space-y-1">
        {/* P191 R6 (owner) — on PHONES the raw XP-total line becomes the plain
            "Trader Level" label; desktop keeps the XP total. */}
        <p className="hidden items-center gap-1 font-number text-[10px] text-muted-foreground sm:flex">
          {isMax
            ? <><Zap className="h-2.5 w-2.5 text-amber-400" />{t("dashLevelMaxBadge")}</>
            : t("dashLevelTotal").replace("{n}", xp.toLocaleString())}
        </p>
        <p className="flex items-center gap-1 text-[10px] font-semibold tracking-wide text-muted-foreground sm:hidden">
          <Zap className="h-2.5 w-2.5 text-amber-400" />{t("dashLevelTitle")}
        </p>
      </div>
    </button>
  );
});
