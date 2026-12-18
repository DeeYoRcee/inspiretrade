"""P184 — LevelsPage section 1a → premium battle-pass progression track."""
p = 'client/src/pages/LevelsPage.tsx'
s = open(p, encoding='utf-8').read()

# 1) imports
old = 'import { COSMETIC_GIFTS_BY_LEVEL, type CosmeticGift, type CosmeticKind } from "@shared/cosmetics";'
new = '''import { COSMETIC_GIFTS_BY_LEVEL, LEVEL_TERMINAL_BGS, type CosmeticGift, type CosmeticKind } from "@shared/cosmetics";
import { PROFILE_BACKGROUNDS } from "@/lib/profile-backgrounds";'''
assert s.count(old) == 1
s = s.replace(old, new)

# 2) module-scope: milestone skins + thumb components (insert before STATUS_META)
old = 'const STATUS_META: Record<RewardStatus, { labelKey: string; cls: string; icon: typeof Lock }> = {'
new = '''/* P184 (owner) — BATTLE-PASS MILESTONE SKINS: the special levels wear their
 * own metal (10 Silver · 20 Campfire ember · 30 Lake sapphire · 40 Expert
 * gold · 50 Pro glacier). Visual direction only — reward DATA is untouched. */
const MILESTONE_SKIN: Record<number, { metal: string; edge: string; glow: string; dark?: boolean }> = {
  10: { metal: "linear-gradient(135deg,#f1f5f9,#94a3b8 48%,#475569)", edge: "rgba(226,232,240,0.7)", glow: "rgba(203,213,225,0.4)", dark: true },
  20: { metal: "linear-gradient(135deg,#ffd9a0,#e07b39 48%,#7c2d12)", edge: "rgba(253,186,116,0.7)", glow: "rgba(249,115,22,0.4)" },
  30: { metal: "linear-gradient(135deg,#bfdbfe,#2563eb 48%,#172554)", edge: "rgba(147,197,253,0.7)", glow: "rgba(59,130,246,0.45)" },
  40: { metal: "linear-gradient(135deg,#fde68a,#a16207 48%,#451a03)", edge: "rgba(253,230,138,0.6)", glow: "rgba(250,204,21,0.35)" },
  50: { metal: "linear-gradient(135deg,#e0f2fe,#0ea5e9 48%,#082f49)", edge: "rgba(186,230,253,0.6)", glow: "rgba(14,165,233,0.4)" },
};

/* P184 — REAL ASSET THUMBS for the reward strip: theme gifts render their
 * theme-dot gradient (the SAME swatch the theme picker uses), profile
 * backgrounds render the actual /backgrounds photo (tint fallback), terminal
 * backgrounds play the actual clip. A ×1 quantity badge rides every thumb. */
function GiftThumb({ g, unlocked }: { g: CosmeticGift; unlocked: boolean }) {
  const common = "relative h-9 w-14 shrink-0 overflow-hidden rounded-md border border-border/50";
  const dim = !unlocked ? "grayscale brightness-[0.45]" : "";
  const badge = (
    <span className="absolute bottom-0 right-0 rounded-tl bg-black/65 px-1 text-[8px] font-bold leading-[1.35] text-white">×1</span>
  );
  if (g.kind === "terminal-bg") {
    const def = LEVEL_TERMINAL_BGS.find((b) => b.id === g.id);
    return (
      <span title={g.label} className={cn(common, dim)}>
        {def?.video && <video src={def.video} aria-hidden autoPlay loop muted playsInline preload="metadata" className="h-full w-full object-cover" />}
        {badge}
      </span>
    );
  }
  if (g.kind === "profile-bg") {
    const def = PROFILE_BACKGROUNDS.find((b) => b.id === g.id);
    return (
      <span title={g.label} className={cn(common, dim)} style={!def?.src ? { background: def?.tint } : undefined}>
        {def?.src && <img src={def.src} aria-hidden loading="lazy" alt="" className="h-full w-full object-cover" />}
        {badge}
      </span>
    );
  }
  return (
    <span title={g.label} className={cn(common, dim)}>
      <span className={cn("block h-full w-full", `theme-dot-${g.id}`)} />
      {badge}
    </span>
  );
}

const STATUS_META: Record<RewardStatus, { labelKey: string; cls: string; icon: typeof Lock }> = {'''
assert s.count(old) == 1
s = s.replace(old, new)

# 3) replace section 1a rows
start = s.index('        {/* 1a — P182 (owner): COMPACT HORIZONTAL ROWS')
end = s.index('        {/* 1b — cosmetic gifts grouped by category */}')
block = '''        {/* 1a — P184 (owner): PREMIUM BATTLE-PASS PROGRESSION TRACK. One
            level = one horizontal progression item on a connected vertical
            rail: the level emblem rides the line, the reward strip shows the
            REAL assets (case bundles as icon tiles, cosmetic gifts as their
            actual theme gradient / background photo / terminal clip, each
            with its ×N badge), and the XP requirement sits aligned on the
            right with a mini progress fill. Milestones (10/20/30/40/50) wear
            their own metal skin and stand taller. Locked levels dim to
            grayscale; the current level glows. Nothing hidden: every reward
            for levels 1-39 is on the row itself and the row still opens the
            detail dialog. Authoritative sources unchanged: rewardsForLevel,
            COSMETIC_GIFTS_BY_LEVEL, LEVEL_TITLES, LEVEL_REWARDS. */}
        <Card className="glass-panel border-border/50">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base"><Package className="h-4.5 w-4.5 text-primary" />{t("caseBandsTitle")}</CardTitle>
          </CardHeader>
          <CardContent>
            {/* P183 (owner) — SMART SCROLL WINDOW kept: auto-positions the
                user's current level on open/level change and never hijacks
                manual scrolling. */}
            <div
              ref={(el) => { scrollContainerRef.current = el; }}
              className="overflow-y-auto overscroll-contain rounded-xl border border-border/40 max-h-[30rem]"
              data-testid="level-rows-scroll"
            >
              {LEVEL_CARDS.map((L, idx) => {
                const bundle = rewardsForLevel(L);
                const claimed = isLevelClaimed(L);
                const next = L === level + 1;
                const current = L === level;
                const mTitle = LEVEL_TITLES.find((tt) => tt.level === L);
                const mProp = LEVEL_REWARDS.find((r) => r.level === L);
                const gifts = COSMETIC_GIFTS_BY_LEVEL[L] ?? [];
                const skin = MILESTONE_SKIN[L];
                const milestone = !!skin;
                const counts = bundle
                  ? [
                      { n: bundle.inspire, icon: Package, tone: "text-sky-300 border-sky-500/40 bg-sky-500/10", label: "Inspire Case" },
                      { n: bundle.gold, icon: Coins, tone: "text-amber-300 border-amber-500/40 bg-amber-500/10", label: "Gold Case" },
                      { n: bundle.trading, icon: Briefcase, tone: "text-violet-300 border-violet-500/40 bg-violet-500/10", label: "Trading Case" },
                    ].filter((c) => c.n > 0)
                  : [];
                const themeGift = gifts.find((g) => g.kind === "theme");
                const xpNeed = totalXpForLevel(L);
                const rowPct = Math.min(100, Math.max(0, (xpTotal / Math.max(1, xpNeed)) * 100));
                return (
                  <button
                    key={L}
                    type="button"
                    onClick={() => setDetailLevel(L)}
                    className={cn(
                      "relative flex w-full items-center gap-2.5 px-2.5 py-2 text-start transition-colors hover:bg-primary/[0.05]",
                      idx > 0 && "border-t border-border/30",
                      current
                        ? "bg-primary/[0.08] shadow-[inset_3px_0_0] shadow-primary/60"
                        : claimed
                          ? "bg-emerald-500/[0.05]"
                          : "",
                      milestone && "min-h-[4.25rem] py-2.5",
                    )}
                  >
                    {/* RAIL — the connecting line + this level's emblem */}
                    <span className="relative flex w-11 shrink-0 self-stretch items-center justify-center">
                      <span
                        className={cn(
                          "absolute w-px bg-border/40",
                          idx === 0 ? "bottom-0 top-1/2" : idx === LEVEL_CARDS.length - 1 ? "bottom-1/2 top-0" : "bottom-0 top-0",
                          claimed && "bg-emerald-500/30",
                        )}
                      />
                      <span
                        ref={current ? (el) => { currentRowRef.current = el; } : undefined}
                        className={cn(
                          "relative z-10 flex h-9 w-9 items-center justify-center rounded-xl border font-number text-[11px] font-black",
                          current && "ring-2 ring-primary/50",
                          !milestone && (claimed
                            ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-300"
                            : next
                              ? "border-primary/50 bg-primary/10 text-primary"
                              : "border-border/50 bg-muted/30 text-muted-foreground"),
                        )}
                        style={milestone && skin ? {
                          background: skin.metal,
                          color: skin.dark ? "#0f172a" : "#ffffff",
                          borderColor: skin.edge,
                          boxShadow: `0 0 16px ${skin.glow}${current ? ", 0 0 0 2px hsl(var(--primary)/0.5)" : ""}`,
                        } : undefined}
                      >
                        {milestone ? <Award className="h-4 w-4" /> : L}
                      </span>
                    </span>

                    {/* CONTENT — level label + reward strip */}
                    <span className="flex min-w-0 flex-1 flex-col justify-center gap-1.5">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className={cn(
                          "text-[11px] font-bold",
                          current ? "text-primary" : claimed ? "text-emerald-300" : "text-foreground/80",
                        )}>
                          Level&nbsp;{L}
                        </span>
                        {current && (
                          <span className="rounded-full bg-primary/15 px-1.5 py-[1px] text-[8px] font-black uppercase tracking-[0.18em] text-primary">current</span>
                        )}
                        {mTitle && skin && (
                          <span
                            className="rounded-full border px-2 py-[1px] text-[8px] font-black uppercase tracking-[0.14em]"
                            style={{
                              borderColor: skin.edge,
                              background: skin.metal,
                              color: skin.dark ? "#0f172a" : "#ffffff",
                              boxShadow: `0 0 10px ${skin.glow}`,
                            }}
                          >
                            {themeGift ? themeGift.label.replace(" theme", "") + " — " : ""}{mTitle.name}{mProp ? ` · ${PROP_AMOUNT[mProp.level]}` : ""}
                          </span>
                        )}
                        {!claimed && !current && <Lock className="h-3 w-3 shrink-0 text-muted-foreground/40" />}
                        {claimed && !current && <Check className="h-3 w-3 shrink-0 text-emerald-400" />}
                      </span>
                      {(counts.length > 0 || gifts.length > 0) && (
                        <span className="flex flex-wrap items-center gap-1.5">
                          {counts.map((c) => (
                            <span
                              key={c.label + "-" + L}
                              title={`${c.label} ×${c.n}`}
                              className={cn(
                                "relative flex h-9 w-9 items-center justify-center rounded-md border",
                                !claimed && "grayscale brightness-[0.45]",
                                c.tone,
                              )}
                            >
                              <c.icon className="h-4 w-4" />
                              <span className="absolute -bottom-1 -right-1 rounded-full border border-border/60 bg-background px-1 text-[8px] font-black leading-[1.35] text-foreground">×{c.n}</span>
                            </span>
                          ))}
                          {gifts.map((g) => <GiftThumb key={`${g.kind}:${g.id}`} g={g} unlocked={claimed} />)}
                        </span>
                      )}
                    </span>

                    {/* RIGHT — the XP requirement, always aligned */}
                    <span className="flex shrink-0 flex-col items-end justify-center gap-1">
                      <span className={cn(
                        "font-number text-[11px] font-bold tabular-nums",
                        current ? "text-primary" : "text-muted-foreground",
                      )}>
                        {xpNeed.toLocaleString()}
                      </span>
                      <span className="text-[8px] font-semibold uppercase tracking-[0.2em] text-muted-foreground/70">XP</span>
                      <span className="h-0.5 w-12 overflow-hidden rounded-full bg-muted/50 sm:w-16">
                        <span
                          className="block h-full rounded-full transition-all"
                          style={{ width: `${rowPct}%`, background: claimed ? "#34d399" : "hsl(var(--primary)/0.7)" }}
                        />
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="pt-2 text-[11px] text-muted-foreground">{t("rewardsScheduleNote")}</p>
          </CardContent>
        </Card>

'''
s = s[:start] + block + s[end:]
open(p, 'w', encoding='utf-8').write(s)
print("LevelsPage track ok")
