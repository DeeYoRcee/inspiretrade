/**
 * P80 §5 — the Marketplace seller unlock gate (Level 5) drives off the
 * server-authoritative XP→level math in shared/xp. These tests pin the
 * gate boundary EXACTLY at levels 1, 4, 5 and 6 so a threshold refactor
 * can never silently move the unlock point.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { levelForXp, totalXpForLevel, xpForNextLevel } from "../shared/xp.ts";
import { SELL_UNLOCK_LEVEL } from "../shared/market-gate.ts";

/** the exact predicate the /api/market?action=list handler enforces */
const canSell = (xp: number) => levelForXp(xp) >= SELL_UNLOCK_LEVEL;

test("sell gate: levels 1–4 cannot sell, level 5+ can (exact XP boundaries)", () => {
  assert.equal(SELL_UNLOCK_LEVEL, 5);
  // level 1: total XP for level 1 … just below level 2
  assert.equal(levelForXp(totalXpForLevel(1)), 1);
  assert.equal(canSell(totalXpForLevel(1)), false, "Level 1 must not sell");
  // level 4: reached but still cannot sell
  assert.equal(levelForXp(totalXpForLevel(4)), 4);
  assert.equal(canSell(totalXpForLevel(4)), false, "Level 4 must not sell");
  // one XP short of level 5 → still level 4 → blocked
  assert.equal(levelForXp(totalXpForLevel(5) - 1), 4);
  assert.equal(canSell(totalXpForLevel(5) - 1), false, "1 XP short of Level 5 must not sell");
  // exactly level 5 → unlocks
  assert.equal(levelForXp(totalXpForLevel(5)), 5);
  assert.equal(canSell(totalXpForLevel(5)), true, "Level 5 must unlock selling");
  // level 6 and beyond keep it unlocked
  assert.equal(levelForXp(totalXpForLevel(6)), 6);
  assert.equal(canSell(totalXpForLevel(6)), true, "Level 6 must keep selling");
  // 0 XP and fresh accounts are blocked
  assert.equal(canSell(0), false, "0 XP must not sell");
});

test("sell gate: progress math stays consistent at the unlock boundary", () => {
  // crossing into level 5 needs exactly xpForNextLevel(4) from level 4's base
  assert.equal(totalXpForLevel(5), totalXpForLevel(4) + xpForNextLevel(4));
  // and the unlock flips precisely at that boundary
  assert.equal(canSell(totalXpForLevel(4) + xpForNextLevel(4) - 1), false);
  assert.equal(canSell(totalXpForLevel(4) + xpForNextLevel(4)), true);
});
