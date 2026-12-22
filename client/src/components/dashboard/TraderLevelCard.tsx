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
 * glow/pop flourish. Then the real per-level XP bar takes over unchanged.
 *   · ONE animation per page load (module flag — re-mounts/navigation never
 *     restart it; a refresh replays it);
 *   · driven by a single rAF writing textContent/width through refs — zero
 *     React re-renders per frame (state flips only idle→counting→done);
 *   · no Firebase writes — economy/{uid} stays strictly read-only;
 *   · prefers-reduced-motion → skip straight to the real level;
 *   · level 0 users skip the count (0 → 0).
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

/**
 * P187 R6 — SMOOTH COUNT-UP (the owner reported a freeze/stutter during the
 * animation). The rAF loop itself was never the problem: the animation
 * started the instant `economy` landed — exactly when the heavy dashboard
 * (charts, journal, leaderboard) is still mounting, so the animation frames
 * were starved and the count visibly hitched. Fixes:
 *   · the count starts on requestIdleCallback (timeout-guarded fallback) —
 *     the main thread finishes mounting first, then the animation runs clean;
 *   · the XP bar writes transform: scaleX() — compositor-only, no per-frame
 *     layout/paint (width writes forced layout 60×/s);
 *   · identical text values are skipped (no redundant style recalc);
 *   · the card is memoized so unrelated dashboard re-renders can't churn it
 *     mid-animation. Duration, easing, one-shot-per-load and the exact
 *     landing on the REAL level are unchanged.
 */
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

  /** idle = waiting for economy · counting · done (the normal card) */
  const [phase, setPhase] = useState<"idle" | "counting" | "done">("idle");
  const numRef = useRef<HTMLSpanElement>(null);
  const xpRef = useRef<HTMLParagraphElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    if (!economy || typeof (economy as unknown as { xp?: number }).xp !== "number") return;
    startedRef.current = true;
    const reduced = typeof window !== "undefined"
      && typeof window.matchMedia === "function"
      && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || playedThisLoad || level <= 0) {
      playedThisLoad = true;
      setPhase("done");
      return;
    }
    playedThisLoad = true;
    setPhase("counting");
    const start = performance.now();
    let raf = 0;
    let lastNum = "";
    let lastXp = "";
    let lastBar = -1;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / COUNT_MS);
      const e = easeInOutCubic(p);
      // write only what changed — identical writes still cost style recalc
      const n = String(Math.round(e * level));
      if (numRef.current && n !== lastNum) { numRef.current.textContent = n; lastNum = n; }
      const x = `XP ${Math.round(e * xp).toLocaleString()}`;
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
        // land exactly on the REAL values — never a fake level
        if (numRef.current) numRef.current.textContent = String(level);
        if (xpRef.current) xpRef.current.textContent = `XP ${xp.toLocaleString()}`;
        if (barRef.current) barRef.current.style.transform = "scaleX(1)";
        setPhase("done");
      }
    };
    // P187 R6 — let the dashboard finish mounting before the animation
    // claims frame budget (the stutter root cause)
    const begin = () => { raf = requestAnimationFrame(tick); };
    let idleId = 0;
    let timerId = 0;
    const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (typeof idle === "function") {
      idleId = idle(begin, { timeout: 900 });
    } else {
      timerId = window.setTimeout(begin, 350);
    }
    return () => {
      if (idleId && typeof (window as unknown as { cancelIdleCallback?: (h: number) => void }).cancelIdleCallback === "function") {
        (window as unknown as { cancelIdleCallback: (h: number) => void }).cancelIdleCallback(idleId);
      }
      if (timerId) window.clearTimeout(timerId);
      cancelAnimationFrame(raf);
    };
  }, [economy, level, xp]);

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

      {/* big level number + per-level XP progress.
          P184 — while counting, the number is the visual focus: it grows,
          glows neon-blue and ticks 0 → level; the landing pop plays once. */}
      <div className="flex items-end gap-1.5 sm:gap-3">
        <span
          key={counting ? "count" : "landed"}
          ref={numRef}
          className={`font-number font-bold leading-none transition-all duration-500 ${
            counting
              ? "text-4xl text-primary it-level-count sm:text-5xl"
              : "it-level-landed text-2xl text-foreground sm:text-3xl"
          }`}
        >
          {counting ? "0" : level}
        </span>
        <div className="min-w-0 flex-1 pb-0.5">
          {counting ? (
            <>
              <span className="block h-2 w-full overflow-hidden rounded-full bg-secondary/60">
                <span ref={barRef} className="block h-full w-full origin-left rounded-full bg-primary/80 shadow-[0_0_10px_hsl(var(--primary)/0.7)]" style={{ transform: "scaleX(0.08)" }} />
              </span>
              <p ref={xpRef} className="mt-1 truncate text-[10px] text-muted-foreground">
                XP 0
              </p>
            </>
          ) : (
            <>
              <Progress value={pct} className="h-2" />
              <p className="mt-1 truncate text-[10px] text-muted-foreground">
                {isMax
                  ? t("dashLevelMax")
                  : t("dashLevelNext").replace("{n}", Math.max(0, need - into).toLocaleString()).replace("{m}", String(level + 1))}
              </p>
            </>
          )}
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
