/**
 * PHASE 102 — verification tests: level color tiers, the 30-39 case-reward
 * schedule + idempotent backfill, the level-30 $10K 2-Step grant, the
 * dark-chart default (white-area root cause) and the mobile terminal
 * chart-first layout.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { levelStyleFor, rewardsForLevel, REWARD_SCHEDULE_MAX_LEVEL } from "../shared/xp.ts";
import { applyLevelBundles } from "../shared/level-rewards.ts";

// ---------------------------------------------------------------------------
// PART 1 — level color tiers (10-19 RED, 20-29 BLUE, 30-39 YELLOW, 40+ legacy)
// ---------------------------------------------------------------------------
test("P104 foundation ranks: the owner's exact names and colors (0-99)", () => {
  const EXPECTED: Array<[number, string, string]> = [
    [0, "rookie", "#f8fafc"], [10, "skilled", "#ef4444"], [20, "elite", "#3b82f6"],
    [30, "professional", "#facc15"], [40, "expert", "#a855f7"], [50, "master", "#ea580c"],
    [60, "senior", "#16a34a"], [70, "grandmaster", "#22d3ee"], [80, "legendary", "#ec4899"],
    [90, "eliteGrandmaster", "#cbd5e1"],
  ];
  for (const [min, id, color] of EXPECTED) {
    for (let l = min; l < min + 10; l++) {
      assert.equal(levelStyleFor(l).id, id, `level ${l} → ${id}`);
      assert.equal(levelStyleFor(l).color, color, `level ${l} color`);
    }
  }
});

test("P104 tier boundaries are exclusive — no gaps, no overlaps, distinct colors", () => {
  assert.notEqual(levelStyleFor(19).id, levelStyleFor(20).id, "19 skilled ≠ 20 elite");
  assert.notEqual(levelStyleFor(29).id, levelStyleFor(30).id, "29 elite ≠ 30 professional");
  assert.notEqual(levelStyleFor(99).id, levelStyleFor(100).id, "99 Elite Grandmaster ≠ 100 Trading Legend");
  assert.notEqual(levelStyleFor(100).id, levelStyleFor(101).id, "100 Trading Legend ≠ 101 Elite Legend");
  assert.equal(levelStyleFor(20).color, "#3b82f6");
  assert.equal(levelStyleFor(10).color, "#ef4444");
});

test("P104 prestige ranks: Trading Legend @100, nine 100-level tiers, Infinite Legend @1000", () => {
  assert.equal(levelStyleFor(100).id, "tradingLegend");
  assert.equal(levelStyleFor(100).name, "Trading Legend");
  assert.equal(levelStyleFor(100).animated, true, "the golden milestone badge is animated");
  const EXPECTED: Array<[number, string]> = [
    [101, "eliteLegend"], [200, "mythic"], [300, "immortal"], [400, "supreme"],
    [500, "titan"], [600, "ascendant"], [700, "celestial"], [800, "eternal"], [900, "godlike"],
  ];
  for (const [min, id] of EXPECTED) {
    for (let l = min; l < min + 99; l += 50) assert.equal(levelStyleFor(l).id, id, `level ${l} → ${id}`);
    assert.equal(levelStyleFor(min + 98).id, id, `level ${min + 98} still ${id}`);
  }
  assert.equal(levelStyleFor(1000).id, "infiniteLegend");
  assert.equal(levelStyleFor(1000).name, "Infinite Legend");
  assert.equal(levelStyleFor(1000).kind, "ultimate");
});

// ---------------------------------------------------------------------------
// PART 2 — the 30-39 case schedule (3 Inspire + 3 Gold per level)
// ---------------------------------------------------------------------------
test("P102 schedule: levels 30-39 grant 3 Inspire + 3 Gold + 0 Trading each", () => {
  for (let l = 30; l <= 39; l++) {
    assert.deepEqual(rewardsForLevel(l), { inspire: 3, gold: 3, trading: 0 }, `level ${l}`);
  }
  // P217 (owner) — the schedule extends to 50
  assert.equal(REWARD_SCHEDULE_MAX_LEVEL, 50);
});

test("P217 schedule: levels 40-49 grant 3 of each case; level 50 grants 4 of each", () => {
  for (let l = 40; l <= 49; l++) {
    assert.deepEqual(rewardsForLevel(l), { inspire: 3, gold: 3, trading: 3 }, `level ${l}`);
  }
  assert.deepEqual(rewardsForLevel(50), { inspire: 4, gold: 4, trading: 4 }, "level 50");
});

test("P102 schedule: levels 1-29 are byte-identical to the old schedule", () => {
  const expected = (l: number) =>
    l <= 4 ? { inspire: 1, gold: 0, trading: 0 }
    : l <= 9 ? { inspire: 1, gold: 1, trading: 0 }
    : l <= 14 ? { inspire: 1, gold: 1, trading: 1 }
    : l <= 19 ? { inspire: 2, gold: 1, trading: 1 }
    : l <= 24 ? { inspire: 2, gold: 2, trading: 1 }
    : { inspire: 2, gold: 2, trading: 2 };
  for (let l = 1; l <= 29; l++) assert.deepEqual(rewardsForLevel(l), expected(l), `level ${l}`);
  assert.equal(rewardsForLevel(51), null); // P217 — nothing invented beyond 50
});

// ---------------------------------------------------------------------------
// PART 2 — idempotent BACKFILL for users already past level 30 (pure engine)
// ---------------------------------------------------------------------------
test("P102 backfill: a user already at level 35 receives exactly one 30-35 bundle set", () => {
  const first = applyLevelBundles(35, 35, undefined, 0, 0, 0, 1_000);
  // 6 levels × (3 inspire + 3 gold)
  assert.equal(first.cases, 18);
  assert.equal(first.goldCases, 18);
  assert.equal(first.tradingCases, 0);
  for (let l = 30; l <= 35; l++) assert.ok(first.markers[l], `marker ${l}`);
  for (let l = 36; l <= 39; l++) assert.ok(!first.markers[l], `no marker ${l}`);
  assert.ok((first.markers[30] as any).backfill === true, "backfill rows are flagged");
  // replay / refresh / second device — the persisted markers never re-credit
  const replay = applyLevelBundles(35, 35, first.markers, first.cases, first.goldCases, 0, 2_000);
  assert.equal(replay.cases, 18, "cases unchanged after replay");
  assert.equal(replay.goldCases, 18, "gold unchanged after replay");
  assert.equal(replay.levelRewards.length, 0, "no new rows on replay");
});

test("P102/P217 backfill: a user at level 40 gets exactly the 30-40 bundles once", () => {
  const first = applyLevelBundles(40, 40, undefined, 0, 0, 0, 1_000);
  assert.equal(first.cases, 33);    // 30-39: 10 × 3, level 40: +3
  assert.equal(first.goldCases, 33); // 30-39: 10 × 3, level 40: +3
  assert.equal(first.tradingCases, 3); // P217 — level 40 grants 3 Trading cases
  const replay = applyLevelBundles(40, 40, first.markers, first.cases, first.goldCases, first.tradingCases, 2_000);
  assert.equal(replay.cases, 33, "never duplicated");
});

test("P102 crossing 29→31 credits levels 30 and 31 exactly once (both loops cooperate)", () => {
  const r = applyLevelBundles(29, 31, undefined, 0, 0, 0, 1_000);
  assert.equal(r.cases, 6);    // (3+3) × 1
  assert.equal(r.goldCases, 6);
  assert.deepEqual(r.levelRewards.map((x) => x.level).sort(), [30, 31]);
});

// ---------------------------------------------------------------------------
// PART 2b — the level-30 $10K 2-Step grant (official config, idempotent)
// ---------------------------------------------------------------------------
test("P102 level-30 prop: $10,000 official 2-Step, marker-first idempotency", () => {
  const src = readFileSync(new URL("../api/_src/lib/xp-server.ts", import.meta.url), "utf8");
  assert.ok(src.includes("applyLevelBundles(prevLevel, newLevel, grants.levelRewards"), "grantXpOnce runs the shared pure engine (production logic = tested logic)");
  assert.ok(src.includes('createAccount(uid, "Level 30 Reward", 10000'), "$10,000 account size");
  assert.ok(src.includes('kind: "2step"'), "real 2-Step phase machine (phase 2 = ×0.5 = 5%)");
  assert.ok(src.includes("profitSplitPct: 80"), "80/20 profit split");
  assert.ok(src.includes("profitTargetPct: 10"), "phase-1 target 10%");
  assert.ok(src.includes("maxDrawdownPct: 6"), "max drawdown 6%");
  assert.ok(src.includes("dailyLossLimitPct: 3"), "daily drawdown 3%");
  // idempotency: marker written BEFORE createAccount, released on failure
  const fnStart = src.indexOf("async function grantFreePropLevel");
  const fnBody = src.slice(fnStart, src.indexOf("\n}", fnStart) + 1);
  const markerPos = fnBody.indexOf("pending: true");
  const createPos = fnBody.indexOf("createAccount");
  assert.ok(markerPos > 0 && createPos > markerPos, "marker set BEFORE account creation");
  assert.ok(fnBody.includes("markerRef.set(null)"), "failed creation releases the marker for retry");
  // P179 — the marker claim is now a TRANSACTION: the old check-then-set let
  // two concurrent grants both pass and create two free $10,000 accounts
  assert.ok(fnBody.includes("markerRef.transaction("), "the marker claim is transactional (race-safe)");
  assert.ok(fnBody.includes("if (cur) return;"), "an existing marker aborts a concurrent claim (never re-grants)");
});

// ---------------------------------------------------------------------------
// PART 3H — white chart root cause (P65 white default → app-matching dark)
// ---------------------------------------------------------------------------
test("P102 chart default matches the app theme; explicit light presets remain", () => {
  const dialogs = readFileSync(new URL("../client/src/components/terminal/chart/dialogs.tsx", import.meta.url), "utf8");
  const defStart = dialogs.indexOf("export const DEFAULT_SETTINGS");
  const defBody = dialogs.slice(defStart, dialogs.indexOf("};", defStart));
  assert.ok(defBody.includes('bgColor: "#0b1220"'), "first-visit background is the app dark");
  assert.ok(defBody.includes('gridColor: "#16213a"'), "grid matches the dark surface");
  const presetBody = dialogs.slice(dialogs.indexOf("APPEARANCE_PRESETS"));
  assert.ok(presetBody.includes('bgColor: "#0b1220"'), "the Default preset resets dark");
  assert.ok(presetBody.includes('bgColor: "#ffffff"'), "white remains an explicit user preset");
});

// ---------------------------------------------------------------------------
// PART 3 — mobile terminal chart-first layout
// ---------------------------------------------------------------------------
test("P103 shell: strip-free chart-first frame, inline positions panel (supersedes the P102 strip)", () => {
  const shell = readFileSync(new URL("../client/src/components/terminal/mobile/MobileTerminalShell.tsx", import.meta.url), "utf8");
  // PHASE 103 supersession — the owner removed the top strip entirely:
  // symbol + timeframe live in the chart toolbar, the account chip moved
  // into it (before Indicators), the chart owns the strip's height.
  assert.ok(!shell.includes("tfOpen"), "no on-demand TF row in the shell anymore");
  assert.ok(shell.includes("ToolbarSlotsContext.Provider"), "account chip rides the chart toolbar via slots");
  assert.ok(shell.includes("aria-label=\"Account — balance, equity, margin\""), "the account switcher survived the strip removal");
  assert.ok(shell.includes('style={{ height: sheet === "book" ? "min(46dvh, 420px)" : "0px" }}'), "positions expand INLINE (chart resizes)");
  assert.ok(shell.includes("transition-[height] duration-300"), "smooth chart resize");
  assert.ok(!shell.includes('BottomSheet open={sheet === "book"}'), "the book is no longer a covering overlay sheet");
  const pc = readFileSync(new URL("../client/src/components/terminal/PriceChart.tsx", import.meta.url), "utf8");
  assert.ok(pc.includes('(["1m", "5m", "15m", "1h", "4h", "1d", "1W"] as Timeframe[])'), "timeframes live in the chart's own bottom row");
});

test("P102 chart: drawing rail hidden on phones (FAB + floating overlay), desktop unchanged", () => {
  const pc = readFileSync(new URL("../client/src/components/terminal/PriceChart.tsx", import.meta.url), "utf8");
  assert.ok(pc.includes("const [mobileRailOpen, setMobileRailOpen] = useState(false);"), "phone rail state");
  assert.ok(pc.includes("!isChartFs && !phoneViewport && railNode"), "desktop keeps the inline rail");
  assert.ok(pc.includes('aria-label="Open drawing tools"'), "one compact Tools FAB on the chart");
  assert.ok(pc.includes("floatingMode={phoneViewport}"), "rail floats with full tool set + close-on-pick");
  const rail = readFileSync(new URL("../client/src/components/terminal/chart/LeftRail.tsx", import.meta.url), "utf8");
  assert.ok(rail.includes("floatingMode = false"), "LeftRail floating mode prop");
  assert.ok(rail.includes("const showAll = !compact || railOpen || floatingMode;"), "floating mode shows the FULL tool rail");
});

test("P176 levels UI: every level 1-39 is its OWN card (no range groups), detail view, milestones ride the level rows", () => {
  const page = readFileSync(new URL("../client/src/pages/LevelsPage.tsx", import.meta.url), "utf8");
  // P176 (owner brief) — the P173 grouped range bands are REPLACED by one
  // individual card per level; rewards come from the authoritative sources
  assert.ok(page.includes("const LEVEL_CARDS: number[] = Array.from("), "one card per level (LEVEL_CARDS 1..39)");
  assert.ok(page.includes("length: REWARD_SCHEDULE_MAX_LEVEL"), "cards span the whole 1-39 schedule");
  assert.ok(!page.includes("CASE_BANDS"), "the grouped range-band cards are gone");
  assert.ok(page.includes("rewardsForLevel(L)"), "each card renders ITS level's case bundle");
  assert.ok(page.includes("COSMETIC_GIFTS_BY_LEVEL[L]"), "each card lists its own cosmetic gifts");
  assert.ok(page.includes("setDetailLevel"), "clicking a card opens the per-level detail view");
  // P184 — the XP requirement still rides every row (now via the aligned
  // right column: const xpNeed = totalXpForLevel(L) → xpNeed.toLocaleString())
  assert.ok(page.includes("const xpNeed = totalXpForLevel(L)"), "XP requirement is derived per level");
  assert.ok(page.includes("xpNeed.toLocaleString()"), "XP requirement rides each level card");
  // prop milestones (20/30) + titles (10/20/30) ride the individual rows
  assert.ok(page.includes("PROP_AMOUNT"), "prop milestone amounts ride the level rows");
  assert.ok(page.includes("LEVEL_TITLES.find((tt) => tt.level === L)"), "title milestones derive from shared LEVEL_TITLES");
  const lang = readFileSync(new URL("../client/src/lib/language-context.tsx", import.meta.url), "utf8");
  assert.ok((lang.match(/levelDetailTitle:/g) || []).length === 4, "detail title key in all 4 languages");
  assert.ok((lang.match(/levelReachXp:/g) || []).length === 4, "XP-reach key in all 4 languages");
  assert.ok((lang.match(/levelCosmeticsCount:/g) || []).length === 4, "cosmetics-count key in all 4 languages");
  assert.ok((lang.match(/levelNext:/g) || []).length === 4, "next-up key in all 4 languages");
  // levels beyond 39 stay "coming soon" via the schedule note
  assert.ok(lang.includes("Levels beyond 39 will be announced later"), "en: 39+ stays coming-soon");
});
