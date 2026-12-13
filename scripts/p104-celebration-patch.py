"""PHASE 104 — LevelUpCelebration milestone/rank treatment patch (part 2)."""
p = "client/src/components/level/LevelUpCelebration.tsx"
s = open(p).read()

# 1) imports
old = 'import { levelForXp, levelStyleFor, rewardsForLevel, unlockedTitleForLevel } from "@shared/xp";'
new = (
    'import {\n'
    '  MAX_LEVEL, RANK_MAJOR_MILESTONES, isRankMilestone, levelForXp, levelStyleFor,\n'
    '  rewardsForLevel, unlockedTitleForLevel,\n'
    '} from "@shared/xp";'
)
assert s.count(old) == 1, "imports"
s = s.replace(old, new)

# 2) tier-entry logic
old = """  const newTitle = title && title.id !== prevTitle?.id ? title : null;
  const bursts = useMemo(() => makeBursts(38), []);"""
new = """  const newTitle = title && title.id !== prevTitle?.id ? title : null;
  // PHASE 104 — rank & prestige treatment: a tier ENTRY (Rookie Trader to
  // Skilled Trader, 99 to 100 TRADING LEGEND, any prestige tier, 1000) shows
  // the new rank name big in its own colors; the spec's special milestones
  // (100/200/300/500/900/1000) get a bigger celebration and the ultimate rank
  // gets the most exclusive one. Ordinary level-ups stay exactly as they
  // were (no extra animation noise during normal XP updates).
  const enteredNewTier = style.id !== prevStyle.id;
  const isMilestone = isRankMilestone(to);
  const isMajor = (RANK_MAJOR_MILESTONES as readonly number[]).includes(to);
  const isUltimate = to >= MAX_LEVEL;
  const bursts = useMemo(() => makeBursts(isUltimate ? 90 : isMajor ? 60 : 38), [isUltimate, isMajor]);"""
assert s.count(old) == 1, "tier logic"
s = s.replace(old, new)

# 3) the icon medallion: gradient + shimmer for animated tiers
old = """          className="mx-auto mt-6 flex h-16 w-16 items-center justify-center rounded-full"
          style={{ backgroundColor: `${style.color}1f`, border: `2px solid ${style.color}66`, boxShadow: `0 0 34px ${style.color}55` }}
        >
          <PartyPopper className="h-8 w-8" style={{ color: style.color }} />"""
new = """          className={`mx-auto mt-6 flex h-16 w-16 items-center justify-center rounded-full ${style.animated && !reduced ? "it-rank-badge-shimmer" : ""}`}
          style={style.gradient
            ? { background: style.gradient, border: `2px solid ${style.color}66`, boxShadow: `0 0 34px ${style.color}55` }
            : { backgroundColor: `${style.color}1f`, border: `2px solid ${style.color}66`, boxShadow: `0 0 34px ${style.color}55` }}
        >
          <PartyPopper className="h-8 w-8" style={{ color: style.text ?? style.color }} />"""
assert s.count(old) == 1, "medallion"
s = s.replace(old, new)

# 4) the rank entry block under LEVEL UP!
old = """        <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
          Congratulations, Trader!
        </p>"""
new = """        <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
          Congratulations, Trader!
        </p>

        {/* PHASE 104 - the new RANK, in its own colors (tier entries only) */}
        {enteredNewTier && (
          <div className="mt-3">
            {isUltimate && (
              <p className="text-[10px] font-black uppercase tracking-[0.3em] text-amber-300">MAX LEVEL 1000</p>
            )}
            {isMilestone && !isUltimate && (
              <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-muted-foreground">
                {isMajor ? "Prestige Rank" : "New Rank"}
              </p>
            )}
            <motion.p
              initial={reduced ? undefined : { scale: 0.7, opacity: 0 }}
              animate={reduced ? undefined : { scale: 1, opacity: 1 }}
              transition={{ delay: 0.5, type: "spring", stiffness: 260, damping: 14 }}
              className={`mt-0.5 text-2xl font-black uppercase tracking-wide ${style.animated && !reduced ? "it-rank-badge-shimmer" : ""}`}
              style={style.gradient
                ? {
                    backgroundImage: style.gradient,
                    WebkitBackgroundClip: "text", backgroundClip: "text",
                    color: "transparent",
                    backgroundSize: "220% auto",
                  }
                : { color: style.color, textShadow: `0 0 26px ${style.color}55` }}
            >
              {style.name}
            </motion.p>
            <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/80">
              {isUltimate ? "The ultimate InspireTrade rank" : t("rankUnlockedSubtitle")}
            </p>
          </div>
        )}"""
assert s.count(old) == 1, "rank block"
s = s.replace(old, new)

# 5) the ultimate banner above the buttons
old = """        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
          {/* P81 \u00a79 \u2014 the inline level-color background left the label unreadable
              on light fills (white-on-white). Theme classes guarantee contrast. */}"""
new = """        {isUltimate && (
          <p className="mt-5 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-xs font-semibold text-amber-300">
            INFINITE LEGEND \u2014 MAX LEVEL 1000. There is nothing above this rank.
          </p>
        )}
        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
          {/* P81 \u00a79 \u2014 the inline level-color background left the label unreadable
              on light fills (white-on-white). Theme classes guarantee contrast. */}"""
assert s.count(old) == 1, "ultimate banner"
s = s.replace(old, new)

open(p, "w").write(s)
print("celebration upgraded")
