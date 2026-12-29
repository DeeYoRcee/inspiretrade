/**
 * P76 — Trader Level & XP progression tests. Exercises the SHARED pure math
 * (shared/xp.ts) used by BOTH the client (progress display) and the server
 * dispatchers (server-authoritative grants). PHASE 76 semantics: the system
 * STARTS at LEVEL 0 (0–99 XP stays L0, 100 XP becomes L1) and the spec
 * anchors are preserved verbatim: L1=100, L2=220, L3=360, L9=1620,
 * L26=13280, L29=17420. Run: node --test tests/
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_LEVEL, xpForNextLevel, totalXpForLevel, levelForXp, levelStyleFor,
  LEVEL_STYLES, PROP_REWARD_LEVEL, WEEKLY_PROP_LEVEL, XP_RULES,
  LEVEL_REWARDS, levelRewardById, rewardsForLevel, REWARD_SCHEDULE_MAX_LEVEL,
  LEVEL_TITLES, unlockedTitleForLevel, levelTitleById,
  PROP_PURCHASE_XP, propXpForSize,
} from "../shared/xp.ts";

test("PHASE 76 spec anchor thresholds are preserved exactly (Level 0 base)", () => {
  // cumulative XP at which each level is REACHED (verbatim anchors)
  assert.equal(totalXpForLevel(1), 100);
  assert.equal(totalXpForLevel(2), 220);
  assert.equal(totalXpForLevel(3), 360);
  assert.equal(totalXpForLevel(9), 1620);
  assert.equal(totalXpForLevel(26), 13280);
  assert.equal(totalXpForLevel(29), 17420);
  // Level 0 starts at 0 XP; 0–99 XP stays Level 0
  assert.equal(totalXpForLevel(0), 0);
  assert.equal(xpForNextLevel(0), 100);
});

test("PHASE 76: a new user starts at Level 0 and 0 XP; 99 XP stays L0; 100 XP → L1", () => {
  assert.equal(levelForXp(0), 0);
  assert.equal(levelForXp(-5), 0);
  assert.equal(levelForXp(99), 0);
  assert.equal(levelForXp(100), 1);
  assert.equal(levelForXp(219), 1);
  assert.equal(levelForXp(220), 2);
});

test("cumulative table is strictly increasing across all 1000 levels", () => {
  let prev = 0;
  for (let L = 1; L <= MAX_LEVEL; L++) {
    const c = totalXpForLevel(L);
    assert.ok(c > prev, `cumulative XP must increase at level ${L}`);
    prev = c;
  }
});

test("levelForXp inverts the threshold table exactly", () => {
  assert.equal(levelForXp(Number.MAX_SAFE_INTEGER), MAX_LEVEL);
  for (let L = 0; L < MAX_LEVEL; L++) {
    const start = totalXpForLevel(L);
    assert.equal(levelForXp(start), L, `boundary start of level ${L}`);
    const next = xpForNextLevel(L);
    assert.equal(levelForXp(start + next - 1), L, `last XP of level ${L}`);
    assert.equal(levelForXp(start + next), L + 1, `first XP of level ${L + 1}`);
  }
});

test("PHASE 104 level styles: every level 0-1000 maps to exactly one rank (contiguous, no gaps)", () => {
  assert.equal(levelStyleFor(0).id, "rookie");
  assert.equal(levelStyleFor(8).id, "rookie");
  assert.equal(levelForXp(1619), 8);
  assert.equal(levelForXp(1620), 9);
  assert.equal(levelStyleFor(9).id, "rookie");
  assert.equal(levelStyleFor(10).id, "skilled");
  assert.equal(levelStyleFor(20).id, "elite");
  assert.equal(levelStyleFor(30).id, "professional");
  // full 0..1000 audit: bands ascend, every level resolves, MAX_LEVEL clamps
  const mins = LEVEL_STYLES.map((st) => st.minLevel);
  const maxes = LEVEL_STYLES.map((st) => st.maxLevel);
  assert.equal(mins[0], 0);
  assert.equal(maxes[maxes.length - 1], 1000);
  for (let i = 1; i < mins.length; i++) {
    assert.ok(mins[i] === maxes[i - 1] + 1, `band ${i} starts exactly one level after the previous ends`);
  }
  for (let l = 0; l <= 1000; l++) {
    const st = levelStyleFor(l);
    assert.ok(l >= st.minLevel && l <= st.maxLevel, `level ${l} inside ${st.id}`);
    assert.ok(st.name.length > 0, `level ${l} has a rank name`);
  }
  assert.equal(levelStyleFor(2000).id, "infiniteLegend", "clamps above MAX_LEVEL");
});

test("PHASE 76 XP rules: exact amounts for every listed activity", () => {
  assert.equal(XP_RULES.dailyClaim.xp, 10);
  assert.equal(XP_RULES.caseOpen.inspire, 15);
  assert.equal(XP_RULES.caseOpen.gold, 25);
  assert.equal(XP_RULES.caseOpen.trading, 40);
  // P188 (owner) — first VIP purchase now grants +2000 XP
  assert.equal(XP_RULES.vipFirst.xp, 2000);
  assert.equal(XP_RULES.referral.xp, 20);
  // P188 (owner) — identical for all three account types, keyed by SIZE;
  // P272-era expansion added the 250000/500000/1000000 tiers (shared/xp.ts)
  assert.deepEqual(PROP_PURCHASE_XP, { 5000: 50, 10000: 100, 25000: 250, 50000: 500, 100000: 1000, 200000: 2000, 250000: 2500, 500000: 5000, 1000000: 10000 });
  // prop XP helper: exact per size, 0 for unlisted sizes (never invented)
  for (const [size, xp] of Object.entries(PROP_PURCHASE_XP)) {
    assert.equal(propXpForSize(Number(size)), xp);
  }
  assert.equal(propXpForSize(7500), 0);
  assert.equal(propXpForSize(0), 0);
  // P77 — journal/replay/backtest activity XP and the weekly consistency
  // bonus are RETIRED: the rules no longer define them, so no grant path
  // can reintroduce them (the dispatcher answers action=xp with XP_DISABLED)
  assert.equal((XP_RULES as Record<string, unknown>).journal, undefined);
  assert.equal((XP_RULES as Record<string, unknown>).replay, undefined);
  assert.equal((XP_RULES as Record<string, unknown>).backtest, undefined);
  assert.equal((XP_RULES as Record<string, unknown>).weeklyBonus, undefined);
});

test("PHASE 76 reward schedule is correct at EVERY level 1–50 and TBA beyond", () => {
  const expect: Record<number, [number, number, number]> = {
    1: [1, 0, 0], 2: [1, 0, 0], 3: [1, 0, 0], 4: [1, 0, 0],
    5: [1, 1, 0], 6: [1, 1, 0], 7: [1, 1, 0], 8: [1, 1, 0], 9: [1, 1, 0],
    10: [1, 1, 1], 11: [1, 1, 1], 12: [1, 1, 1], 13: [1, 1, 1], 14: [1, 1, 1],
    15: [2, 1, 1], 16: [2, 1, 1], 17: [2, 1, 1], 18: [2, 1, 1], 19: [2, 1, 1],
    20: [2, 2, 1], 21: [2, 2, 1], 22: [2, 2, 1], 23: [2, 2, 1], 24: [2, 2, 1],
    25: [2, 2, 2], 26: [2, 2, 2], 27: [2, 2, 2], 28: [2, 2, 2], 29: [2, 2, 2],
  };
  for (let L = 1; L <= REWARD_SCHEDULE_MAX_LEVEL; L++) {
    const b = rewardsForLevel(L);
    assert.ok(b, `level ${L} must have a bundle`);
    if (expect[L]) {
      const [i, g, t] = expect[L];
      assert.deepEqual(b, { inspire: i, gold: g, trading: t }, `level ${L} bundle`);
    } else if (L >= 40 && L <= 49) {
      // P217 (owner) — levels 40-49: 3 of EACH case type
      assert.deepEqual(b, { inspire: 3, gold: 3, trading: 3 }, `level ${L} bundle`);
    } else if (L === 50) {
      // P217 (owner) — level 50: 4 of EACH case type
      assert.deepEqual(b, { inspire: 4, gold: 4, trading: 4 }, `level ${L} bundle`);
    } else {
      // PHASE 102 — levels 30-39: 3 Inspire + 3 Gold (the owner's spec)
      assert.deepEqual(b, { inspire: 3, gold: 3, trading: 0 }, `level ${L} bundle`);
    }
  }
  // P217 (owner) — level 50 grants 4 of each; 51+ stays TBA (never invented)
  assert.deepEqual(rewardsForLevel(50), { inspire: 4, gold: 4, trading: 4 });
  assert.equal(rewardsForLevel(51), null);
  assert.equal(rewardsForLevel(100), null);
});

test("PHASE 76 prop reward gates + no auto payout + badges removed", () => {
  assert.equal(PROP_REWARD_LEVEL, 20);
  assert.equal(WEEKLY_PROP_LEVEL, 100);
  const prop5k = levelRewardById("prop5000");
  const weekly = levelRewardById("prop_weekly");
  assert.equal(prop5k?.level, PROP_REWARD_LEVEL);
  assert.equal(weekly?.level, WEEKLY_PROP_LEVEL);
  // the reward roadmap carries ONLY request-based rewards now
  for (const r of LEVEL_REWARDS) {
    assert.notEqual(r.kind, "badge");
    assert.equal((r as any).autoGrant, undefined, "auto-grant flag removed with the badge system");
  }
});

test("PHASE 112 titles unlock at levels 10/20/30/40/50, every title with a server frame", () => {
  // P112 — the milestone family is complete: five titles, five frames, the
  // frame ids match the title ids and the band colors live in frames.ts
  assert.deepEqual(LEVEL_TITLES.map((t) => [t.level, t.name, t.frame ?? null]), [
    [10, "Rookie", "rookie"],
    [20, "Contender", "contender"],
    [30, "Apex", "apex"],
    [40, "Expert", "expert"],
    [50, "Pro", "pro"],
  ]);
  assert.equal(unlockedTitleForLevel(9), null);
  assert.equal(unlockedTitleForLevel(10)?.id, "rookie");
  assert.equal(unlockedTitleForLevel(19)?.id, "rookie");
  assert.equal(unlockedTitleForLevel(20)?.id, "contender");
  assert.equal(unlockedTitleForLevel(29)?.id, "contender");
  assert.equal(unlockedTitleForLevel(30)?.id, "apex");
  assert.equal(unlockedTitleForLevel(39)?.id, "apex");
  assert.equal(unlockedTitleForLevel(40)?.id, "expert");
  assert.equal(unlockedTitleForLevel(49)?.id, "expert");
  assert.equal(unlockedTitleForLevel(50)?.id, "pro");
  assert.equal(unlockedTitleForLevel(1000)?.id, "pro");
  assert.equal(levelTitleById("pro")?.frame, "pro");
  assert.equal(levelTitleById("expert")?.level, 40);
  assert.equal(levelTitleById("rookie")?.level, 10);
  assert.equal(levelTitleById("nope"), undefined);
});
