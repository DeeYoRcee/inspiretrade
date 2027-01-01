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
 * P184 (owner) — TRADER LEVEL COUNT-UP: when the dashboard opens and the
 * economy loads, the big level number counts 0 → the real level with an
 * ease-in-out curve (accelerate through the middle, land exactly on the
 * saved level), the total XP counts along, and the landing gets a one-shot
 * glow flourish. Then the real per-level XP bar takes over unchanged.
 *   · ONE animation per page load (module flag — re-mounts/navigation never
 *     restart it; a refresh replays it);
 *   · driven by a single rAF writing textContent/width through refs — zero
 *     React re-renders per frame (state flips only idle→counting→done);
 *   · no Firebase writes — economy/{uid} stays strictly read-only;
 *   · prefers-reduced-motion → skip straight to the real level;
 *   · level 0 users skip the count (0 → 0).
 *
 * P229 (owner, refined) — the count-up STAYS (the owner wants the 0 → level
 * counter), but the number must NEVER change size: the counting phase used
 * to render the number huge (text-4xl/sm:text-5xl, then shrink to the
 * landed text-2xl/sm:text-3xl, plus a 1.45×→1 landing pop). The counter now
 * runs at the SAME size as the landed state (text-2xl/sm:text-3xl) and the
 * landing pop animation is gone — the digits tick 0 → level in place,
 * nothing grows or shrinks at any point. The count glow (text-shadow only,
 * not a size effect) is kept.
 *
 * P187 R6 — SMOOTH COUNT-UP (updated by P231): the count no longer waits for
 * a requestIdleCallback window — it starts on the first frame (see P231
 * above); the XP bar writes transform: scaleX() (compositor-only); identical
 * text values are skipped; the card is memoized.
 *
 * economy/{uid} is server-only-write, so this card is strictly read-only; the
 * progression math comes from shared/xp (same functions the Levels page and
 * the server use).
 */
import { memo, useEffect, useRef, useState } from "react";
import { Medal, Zap } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { useEconomy } from "@/hooks/use-economy";
import {
  MAX_LEVEL, levelForXp, levelStyleFor,
  totalXpForLevel, xpForNextLevel,
} from "@shared/xp";
import { useLanguage } from "@/lib/language-context";
import { useLocation } from "wouter";

/** one count-up per page load — module scope survives route changes */
let playedThisLoad = false;

const COUNT_MS = 2600;
const easeInOutCubic = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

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

  /** counting (from the first frame — P231) · done (the normal card) */
  const [phase, setPhase] = useState<"counting" | "done">("counting");
  const numRef = useRef<HTMLSpanElement>(null);
  const xpRef = useRef<HTMLParagraphElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);

  // refs the rAF ticker reads WITHOUT re-renders — the count target updates
  // the moment the economy lands (instantly via the P231 cache on repeat
  // visits; right after the RTDB get on a cold first visit)
  const readyRef = useRef(false);
  readyRef.current = economy != null && typeof (economy as unknown as { xp?: number }).xp === "number";
  const targetLevelRef = useRef(level);
  targetLevelRef.current = level;
  const targetXpRef = useRef(xp);
  targetXpRef.current = xp;

  useEffect(() => {
    if (playedThisLoad) { setPhase("done"); return; } // one count per page load
    playedThisLoad = true;
    const reduced = typeof window !== "undefined"
      && typeof window.matchMedia === "function"
      && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) { setPhase("done"); return; }
    let raf = 0;
    let start = -1; // the 0→level sweep begins the MOMENT the level is known
    let lastNum = "";
    let lastXp = "";
    let lastBar = -1;
    // land exactly on the REAL values — never a fake level
    const land = () => {
      if (numRef.current) numRef.current.textContent = String(targetLevelRef.current);
      if (xpRef.current) xpRef.current.textContent = `XP ${targetXpRef.current.toLocaleString()}`;
      if (barRef.current) barRef.current.style.transform = "scaleX(1)";
      setPhase("done");
    };
    const tick = (now: number) => {
      // P231 (owner) — alive from the first frame: before the level is known
      // (cold first visit, no cache yet) the bar breathes instead of the
      // card sitting static; once the level is known the full sweep runs.
      if (!readyRef.current) {
        const breathe = 0.08 + 0.12 * (0.5 - 0.5 * Math.cos(now / 450));
        if (barRef.current) barRef.current.style.transform = `scaleX(${breathe.toFixed(3)})`;
        raf = requestAnimationFrame(tick);
        return;
      }
      if (start < 0) start = now;
      if (targetLevelRef.current <= 0) { land(); return; } // level 0 — nothing to count
      const p = Math.min(1, (now - start) / COUNT_MS);
      const e = easeInOutCubic(p);
      // write only what changed — identical writes still cost style recalc
      const n = String(Math.round(e * targetLevelRef.current));
      if (numRef.current && n !== lastNum) { numRef.current.textContent = n; lastNum = n; }
      const x = `XP ${Math.round(e * targetXpRef.current).toLocaleString()}`;
      if (xpRef.current && x !== lastXp) { xpRef.current.textContent = x; lastXp = x; }
      // scaleX is compositor-only — the width write forced layout every frame
      const step = Math.round((8 + e * 92) / 4) * 4 / 100;
      if (barRef.current && step !== lastBar) {
        barRef.current.style.transform = `scaleX(${Math.max(0.08, step)})`;
        lastBar = step;
      }
      if (p < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        land();
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const counting = phase === "counting";

  return (
    <button
      type="button"
      onClick={() => navigate("/levels")}
      title="Open Trader Levels"
      aria-label="Open Trader Levels"
      className={`flex h-full w-full cursor-pointer flex-col justify-between gap-1.5 rounded-2xl border px-2 py-1.5 text-left transition-colors hover:border-primary/50 sm:px-4 sm:py-2.5 ${
        counting
          ? "border-primary/60 bg-card/[0.12] shadow-[0_0_24px_-6px_hsl(var(--primary)/0.55)]"
          : "border-border/25 bg-card/[0.08]"
      }`}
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

      {/* big level number; the per-level XP progress is its own FULL-WIDTH
          row under the number (P329 owner request: the bar used to share the
          row with the digits and was squeezed into the leftover sliver of
          this narrow 1/5 tile — it now spans the whole card width).
          P229 (owner) — the counter ticks 0 → level IN PLACE: the number
          keeps the landed size during the whole count (no text-4xl growth,
          no it-level-landed 1.45× pop); only the glow color changes. */}
      <div className="flex items-end justify-between gap-1.5 sm:gap-3">
        <span
          key={counting ? "count" : "landed"}
          ref={numRef}
          className={`font-number font-bold leading-none transition-all duration-500 ${
            counting
              ? "text-2xl text-primary it-level-count sm:text-3xl"
              : "text-2xl text-foreground sm:text-3xl"
          }`}
        >
          {counting ? "0" : level}
        </span>
      </div>
      <div className="w-full">
        {counting ? (
          <>
            <span className="block h-2 w-full overflow-hidden rounded-full bg-secondary/60">
              <span ref={barRef} className="block h-full w-full origin-left rounded-full bg-primary/80 shadow-[0_0_10px_hsl(var(--primary)/0.7)]" style={{ transform: "scaleX(0.08)" }} />
            </span>
            <p ref={xpRef} className="mt-1 text-[10px] leading-snug text-muted-foreground">
              XP 0
            </p>
          </>
        ) : (
          <>
            <Progress value={pct} className="h-2 w-full" />
            {/* P313 (owner) — "100 XP to level 1" must never clip to
                "to le…" on phones: the line wraps to two lines instead of
                truncating (smaller card padding keeps the row compact). */}
            <p className="mt-1 text-[10px] leading-snug text-muted-foreground">
              {isMax
                ? t("dashLevelMax")
                : t("dashLevelNext").replace("{n}", Math.max(0, need - into).toLocaleString()).replace("{m}", String(level + 1))}
            </p>
          </>
        )}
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
