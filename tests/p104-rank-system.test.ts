/**
 * PHASE 104 — the 1000-LEVEL RANK & PRESTIGE SYSTEM: the owner's FINAL AUDIT
 * (spec §10) as executable tests, plus the display/migration surface checks.
 * XP thresholds, level math and reward grants are UNTOUCHED — this phase only
 * replaces the rank names/tiers/colors/visual layer in shared/xp.ts (the ONE
 * shared source of truth) and upgrades the consumers.
 */
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LEVEL_STYLES, MAX_LEVEL, RANK_MILESTONES, RANK_MAJOR_MILESTONES,
  isRankMilestone, levelForXp, levelStyleFor, nextMilestoneFor, nextRankFor,
  prestigeProgressFor, totalXpForLevel, xpForNextLevel,
} from "../shared/xp.ts";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("P104 §10.1/10.2 — every level 0..1000 maps to EXACTLY one rank; ranges contiguous, no gaps/overlaps", () => {
  assert.equal(LEVEL_STYLES.length, 21, "10 foundation + Trading Legend + 9 prestige + Infinite Legend");
  for (let i = 0; i < LEVEL_STYLES.length; i++) {
    const b = LEVEL_STYLES[i];
    assert.equal(b.minLevel <= b.maxLevel, true, `${b.id} min<=max`);
    if (i > 0) assert.equal(b.minLevel, LEVEL_STYLES[i - 1].maxLevel + 1, `${b.id} starts one level after ${LEVEL_STYLES[i - 1].id}`);
  }
  assert.equal(LEVEL_STYLES[0].minLevel, 0);
  assert.equal(LEVEL_STYLES[LEVEL_STYLES.length - 1].maxLevel, MAX_LEVEL);
  for (let l = 0; l <= MAX_LEVEL; l++) {
    const b = levelStyleFor(l);
    assert.ok(b.minLevel <= l && l <= b.maxLevel, `level ${l} inside ${b.id}`);
    const matches = LEVEL_STYLES.filter((x) => x.minLevel <= l && l <= x.maxLevel);
    assert.equal(matches.length, 1, `level ${l} belongs to exactly ONE band`);
  }
});

test("P104 §10.3/10.4/10.5/10.6 — the critical transitions resolve to the right ranks", () => {
  assert.equal(levelStyleFor(99).name, "Elite Grandmaster");
  assert.equal(levelStyleFor(100).name, "Trading Legend");
  assert.equal(levelStyleFor(101).name, "Elite Legend");
  assert.equal(levelStyleFor(199).name, "Elite Legend");
  assert.equal(levelStyleFor(200).name, "Mythic Trader");
  assert.equal(levelStyleFor(299).name, "Mythic Trader");
  assert.equal(levelStyleFor(300).name, "Immortal Trader");
  assert.equal(levelStyleFor(499).name, "Supreme Trader");
  assert.equal(levelStyleFor(500).name, "Titan Trader");
  assert.equal(levelStyleFor(899).name, "Eternal Trader");
  assert.equal(levelStyleFor(900).name, "Godlike Trader");
  assert.equal(levelStyleFor(999).name, "Godlike Trader");
  assert.equal(levelStyleFor(1000).name, "Infinite Legend");
});

test("P104 §5/§10.7 — MAX LEVEL: clamped level, stopped progression, safe XP edges", () => {
  assert.equal(levelForXp(totalXpForLevel(1000)), 1000);
  assert.equal(levelForXp(Number.MAX_SAFE_INTEGER), 1000, "XP beyond the table never leaves the band");
  assert.equal(xpForNextLevel(1000), 0, "no XP requirement past the last level");
  assert.equal(totalXpForLevel(1001), totalXpForLevel(1000), "totalXpForLevel clamps safely");
  assert.equal(xpForNextLevel(1001), 0, "xpForNextLevel clamps safely");
  assert.equal(nextRankFor(1000), null, "nothing above INFINITE LEGEND");
  assert.equal(prestigeProgressFor(1000), null, "no progress past the ultimate rank");
  const ms = nextMilestoneFor(1000);
  assert.equal(ms, null, "no further milestones at the cap");
});

test("P104 §4 — prestige progress + milestones (within-tier evolution)", () => {
  const mid = prestigeProgressFor(150);
  assert.ok(mid && mid.current.id === "eliteLegend" && mid.next.id === "mythic", "150 sits between Elite Legend and Mythic");
  assert.ok(Math.abs(mid!.pct - 100 * ((150 - 101) / 99)) < 0.01, "150 → (150-101)/99 of the way");
  const m200 = nextMilestoneFor(150);
  assert.ok(m200 && m200.level === 200 && m200.rank.id === "mythic" && m200.major, "next milestone 200 Mythic is MAJOR");
  const m110 = nextMilestoneFor(105);
  assert.ok(m110 && m110.level === 200, "105 → next milestone 200");
  const m1000 = nextMilestoneFor(999);
  assert.ok(m1000 && m1000.level === 1000 && m1000.rank.id === "infiniteLegend" && m1000.major, "999 → INFINITE LEGEND");
  assert.equal(isRankMilestone(100), true);
  assert.equal(isRankMilestone(999), false);
  assert.deepEqual([...RANK_MAJOR_MILESTONES], [100, 200, 300, 500, 900, 1000], "the spec's special celebrations");
});

test("P104 §2 — foundation names exactly as specified", () => {
  const NAMES = [
    "Rookie", "Skilled Trader", "Elite Trader", "Professional Trader",
    // P318 (owner) — the 40+ tier is shortened to just "Expert"
    // ('40-leveldan keyin expert trader ekan shuni qisqartirib expert deb nomla')
    "Expert", "Master Trader", "Senior Trader", "Grandmaster Trader",
    "Legendary Trader", "Elite Grandmaster",
  ];
  NAMES.forEach((n, i) => assert.equal(LEVEL_STYLES[i].name, n, `band ${i} is ${n}`));
});

test("P104 §3/§5 — the two animated tiers + iridescent gradients exist", () => {
  const legend = levelStyleFor(100);
  const ultimate = levelStyleFor(1000);
  assert.equal(legend.animated, true, "TRADING LEGEND badge is animated");
  assert.ok(legend.gradient, "TRADING LEGEND has a gold gradient");
  assert.equal(legend.kind, "milestone");
  assert.equal(ultimate.animated, true, "INFINITE LEGEND badge is animated");
  assert.ok(ultimate.gradient?.includes("#ffd700"), "the ultimate gradient mixes gold");
  assert.ok(ultimate.gradient?.includes("#f0abfc"), "…and diamond/iridescent hues");
  assert.equal(ultimate.kind, "ultimate");
});

test("P104 — XP thresholds, level math and rewards are UNCHANGED (backward compat)", () => {
  assert.equal(levelForXp(0), 0);
  assert.equal(levelForXp(99), 0);
  assert.equal(levelForXp(100), 1);
  assert.equal(levelForXp(1619), 8);
  assert.equal(levelForXp(1620), 9);
  assert.equal(totalXpForLevel(1), 100);
  assert.equal(totalXpForLevel(26), 13280);
  assert.equal(totalXpForLevel(29), 17420);
  const src = read("../shared/xp.ts");
  assert.ok(src.includes("1: 100, 2: 220, 3: 360, 9: 1620, 26: 13280, 29: 17420"), "spec anchors verbatim");
  assert.ok(src.includes("rewardsForLevel"), "reward schedule intact");
});

test("P104 §6 — every rank location consumes the shared config (no duplicated labels)", () => {
  const consumers = [
    "../client/src/components/dashboard/TraderLevelCard.tsx",
    "../client/src/components/dashboard/Leaderboard.tsx",
    "../client/src/components/level/LevelUpCelebration.tsx",
    "../client/src/components/public-profile/ProfilePresentation.tsx",
    "../client/src/pages/LevelsPage.tsx",
    "../client/src/pages/ProfilePage.tsx",
    "../client/src/pages/RewardsPage.tsx",
  ];
  for (const c of consumers) assert.ok(read(c).includes("levelStyleFor"), `${c} reads the shared rank config`);
  const claim = read("../api/_src/rewards/claim.ts");
  assert.ok(claim.includes("levelStyleFor"), "the server XP response uses the shared config too");
});

test("P104 §7 — milestone celebrations + reduced-motion + badges", () => {
  const cel = read("../client/src/components/level/LevelUpCelebration.tsx");
  assert.ok(cel.includes("RANK_MAJOR_MILESTONES"), "special milestone set drives the celebration");
  assert.ok(cel.includes("isUltimate ? 90 : isMajor ? 60 : 38"), "1000 gets the most confetti, majors more, ordinary unchanged");
  assert.ok(cel.includes("enteredNewTier"), "tier entries show the new rank");
  assert.ok(cel.includes("MAX LEVEL 1000"), "the ultimate overlay is explicit");
  const css = read("../client/src/index.css");
  assert.ok(css.includes(".it-rank-badge-shimmer"), "shimmer badge class exists");
  assert.ok(css.includes("@media (prefers-reduced-motion: reduce)"), "reduced-motion keeps badges static");
  for (const f of [
    "../client/src/components/dashboard/TraderLevelCard.tsx",
    "../client/src/components/dashboard/Leaderboard.tsx",
    "../client/src/components/public-profile/ProfilePresentation.tsx",
    "../client/src/pages/ProfilePage.tsx",
    "../client/src/pages/RewardsPage.tsx",
  ]) assert.ok(read(f).includes("it-rank-badge-shimmer"), `${f} wears the animated badge`);
  // P112.3 revert (owner): rank chip restored on the level card — only the
  // milestone badge stays removed there.
  assert.ok(!read("../client/src/components/dashboard/TraderLevelCard.tsx").includes("MilestoneBadge"), "TraderLevelCard has no milestone chip");
});

test("P104 §8 — progression display: level, rank, XP, next level, next rank, prestige, MAX", () => {
  const card = read("../client/src/components/dashboard/TraderLevelCard.tsx");
  // PHASE 108 (owner) — the dashboard card is minimal: the "@ rank level"
  // road-ahead rows (prestige progress + next milestone) moved OFF the card
  assert.ok(!card.includes("prestigeProgressFor") && !card.includes("nextMilestoneFor"), "dashboard card shows no prestige/milestone road-ahead (owner request)");
  assert.ok(card.includes("dashLevelMax"), "MAX LEVEL state displayed");
  assert.ok(card.includes("t(\"dashLevelMax\")"), "the next-level line stops at MAX");
  // P121 (owner) — the road-ahead rows moved OFF the LevelsPage hero too:
  // the card shows only level, rank, XP and the per-level bar now
  const levels = read("../client/src/pages/LevelsPage.tsx");
  assert.ok(!levels.includes("prestigeProgressFor") && !levels.includes("nextMilestoneFor"), "LevelsPage hero shows no road-ahead rows (owner P121)");
});

test("P104 §9 — reward grants and prop/wallet logic untouched by the rank migration", () => {
  const xpServer = read("../api/_src/lib/xp-server.ts");
  assert.ok(xpServer.includes("applyLevelBundles"), "the level-reward engine is untouched");
  const rewards = read("../shared/xp.ts");
  assert.ok(rewards.includes("REWARD_SCHEDULE_MAX_LEVEL = 50"), "the 1-50 schedule boundary intact (P217 owner)");
  assert.ok(rewards.includes("LEVEL_REWARDS"), "request-based prop rewards intact");
  assert.ok(!rewards.includes("grantDuplicate"), "sanity: no duplicate-grant paths added");
});
