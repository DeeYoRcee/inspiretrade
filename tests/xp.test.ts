/**
 * P74 — Trader Level & XP progression tests. Exercises the SHARED pure math
 * (shared/xp.ts) used by BOTH the client (progress display) and the rewards
 * dispatcher (server-authoritative level computation): spec anchor
 * thresholds, table inversion, band styles, gates and the reward roadmap.
 * Run: node --test tests/  (picked up by npm test)
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_LEVEL, xpForNextLevel, totalXpForLevel, levelForXp, levelStyleFor,
  LEVEL_STYLES, PROP_REWARD_LEVEL, WEEKLY_PROP_LEVEL, XP_RULES,
  LEVEL_REWARDS, levelRewardById,
} from "../shared/xp.ts";

test("spec anchor thresholds are preserved exactly", () => {
  // "Level N = X XP" = X lifetime XP at which level N completes (advance N → N+1)
  assert.equal(xpForNextLevel(1), 100);
  assert.equal(totalXpForLevel(3), 220);   // level 2 completes at 220
  assert.equal(totalXpForLevel(4), 360);   // level 3 completes at 360
  assert.equal(totalXpForLevel(10), 1620); // level 9 completes at 1620 → L10 (red)
  assert.equal(totalXpForLevel(27), 13280); // level 26 completes at 13280
  assert.equal(totalXpForLevel(30), 17420); // level 29 completes at 17420
  // you start at level 1 with 0 XP
  assert.equal(totalXpForLevel(1), 0);
});

test("cumulative table is strictly increasing across all 1000 levels", () => {
  let prev = 0;
  for (let L = 2; L <= MAX_LEVEL; L++) {
    const c = totalXpForLevel(L);
    assert.ok(c > prev, `cumulative XP must increase at level ${L}`);
    prev = c;
  }
});

test("levelForXp inverts the threshold table exactly", () => {
  assert.equal(levelForXp(0), 1);
  assert.equal(levelForXp(-5), 1);
  for (let L = 1; L <= MAX_LEVEL; L++) {
    const start = totalXpForLevel(L);
    assert.equal(levelForXp(start), L, `boundary start of level ${L}`);
    if (L < MAX_LEVEL) {
      assert.equal(levelForXp(start + xpForNextLevel(L) - 1), L, `last XP of level ${L}`);
      assert.equal(levelForXp(start + xpForNextLevel(L)), L + 1, `first XP of level ${L + 1}`);
    }
  }
  assert.equal(levelForXp(Number.MAX_SAFE_INTEGER), MAX_LEVEL);
});

test("level styles: white 1-9, red from 10 (at the 1620 anchor), planned escalation", () => {
  assert.equal(levelStyleFor(1).id, "white");
  assert.equal(levelStyleFor(9).id, "white");
  assert.equal(levelForXp(1619), 9);
  assert.equal(levelForXp(1620), 10);
  assert.equal(levelStyleFor(10).id, "red");
  assert.equal(levelStyleFor(24).id, "red");
  assert.equal(levelStyleFor(25).id, "amber");
  const mins = LEVEL_STYLES.map((s) => s.minLevel);
  for (let i = 1; i < mins.length; i++) assert.ok(mins[i] > mins[i - 1], "bands must ascend");
  assert.equal(LEVEL_STYLES[0].minLevel, 1);
});

test("reward gates and anti-farm rules", () => {
  assert.equal(PROP_REWARD_LEVEL, 20);
  assert.equal(WEEKLY_PROP_LEVEL, 100);
  // daily caps must exist for every farmable activity
  assert.ok(XP_RULES.journal.dailyCap > 0 && XP_RULES.replay.dailyCap > 0 && XP_RULES.backtest.dailyCap > 0);
  // weekly bonus requires 5 distinct active days
  assert.equal(XP_RULES.weeklyBonus.minDays, 5);
});

test("reward roadmap integrity", () => {
  const ids = LEVEL_REWARDS.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length, "reward ids must be unique");
  for (let i = 1; i < LEVEL_REWARDS.length; i++) {
    assert.ok(LEVEL_REWARDS[i].level >= LEVEL_REWARDS[i - 1].level, "reward levels must ascend");
  }
  // prop gates match the documented roadmap
  const prop5k = levelRewardById("prop5000");
  const weekly = levelRewardById("prop_weekly");
  assert.equal(prop5k?.level, PROP_REWARD_LEVEL);
  assert.equal(weekly?.level, WEEKLY_PROP_LEVEL);
  // prop rewards NEVER auto-grant — they need owner review
  assert.equal(prop5k?.autoGrant, false);
  assert.equal(weekly?.autoGrant, false);
  for (const r of LEVEL_REWARDS) {
    if (r.kind === "badge") assert.equal(r.autoGrant, true, "badges are cosmetic and auto-granted");
  }
});
