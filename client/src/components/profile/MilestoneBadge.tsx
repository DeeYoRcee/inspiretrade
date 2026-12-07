/**
 * P112 — milestone identity badge, the ONE shared implementation every
 * identity surface renders (leaderboard rows, public profile, own profile).
 *
 * A milestone badge is the highest level-title the trader has earned
 * (shared/xp.ts LEVEL_TITLES: Rookie 10 · Contender 20 · Apex 30 · Expert 40
 * · Pro 50), drawn in that milestone's LEVEL-BAND color — the same
 * levelStyleFor palette the frames and the title chips speak. Nothing is
 * hard-coded here: below the first milestone (level 10) the badge renders
 * nothing, and the color/contrast always come from the shared config
 * (band.text carries the dark-text override for light fills).
 *
 * P113.4 — the badge shows the LEVEL NUMBER (LVL 20) instead of the title
 * word, so every surface answers "which level?" at a glance; the title name
 * stays in the tooltip. Color still = the milestone's level-band palette.
 */
import { unlockedTitleForLevel, levelStyleFor } from "@shared/xp";
import { cn } from "@/lib/utils";

export function MilestoneBadge({
  level,
  size = "md",
  className,
}: {
  /** server-authoritative trader level (economy.xp-derived or the published
   *  publicProfiles snapshot) — never a client-typed value */
  level: number | null | undefined;
  size?: "sm" | "md";
  className?: string;
}) {
  const lv = Number(level) || 0;
  const title = unlockedTitleForLevel(lv);
  if (!title) return null;
  const band = levelStyleFor(title.level);
  const fg = band.text ?? "#ffffff";
  return (
    <span
      title={`Level ${title.level} milestone — ${title.name}`}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full font-black uppercase tracking-wider",
        size === "sm" ? "px-1.5 py-[1px] text-[8.5px]" : "px-2 py-0.5 text-[10px]",
        className,
      )}
      style={{
        background: band.gradient ?? band.color,
        color: fg,
        boxShadow: `inset 0 0 0 1px ${band.color}88, 0 0 10px -2px ${band.color}66`,
        textShadow: "0 1px 2px rgba(0,0,0,0.35)",
      }}
    >
      <span
        aria-hidden
        className={cn("rounded-[2px] rotate-45", size === "sm" ? "h-[5px] w-[5px]" : "h-[6px] w-[6px]")}
        style={{ background: fg, opacity: 0.85 }}
      />
      LVL {title.level}
    </span>
  );
}
