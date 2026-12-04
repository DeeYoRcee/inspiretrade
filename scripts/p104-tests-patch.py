"""PHASE 104 — update the superseded rank tests + add the full audit suite."""
import re

# ---------------- tests/p102-verify.test.ts PART 1 ----------------
p = "tests/p102-verify.test.ts"
s = open(p).read()
old = s[s.index('test("P102 tiers:'):s.index("// ---------------------------------------------------------------------------\n// PART 2") if "// PART 2" in s else s.index("// ---------------------------------------------------------------------------\n// PART 3")]
new = '''test("P104 foundation ranks: the owner's exact names and colors (0-99)", () => {
  const EXPECTED: Array<[number, string, string]> = [
    [0, "rookie", "#f8fafc"], [10, "skilled", "#ef4444"], [20, "elite", "#3b82f6"],
    [30, "professional", "#facc15"], [40, "expert", "#a855f7"], [50, "master", "#f97316"],
    [60, "senior", "#22c55e"], [70, "grandmaster", "#22d3ee"], [80, "legendary", "#ec4899"],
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

'''
s = s.replace(old, new)
open(p, "w").write(s)
print("p102 PART1 rewritten")

# ---------------- tests/xp.test.ts rank test ----------------
p = "tests/xp.test.ts"
s = open(p).read()
old = s[s.index('test("PHASE 102 level styles:'):s.index('test("PHASE 76 XP rules')]
new = '''test("PHASE 104 level styles: every level 0-1000 maps to exactly one rank (contiguous, no gaps)", () => {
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

'''
s = s.replace(old, new)
open(p, "w").write(s)
print("xp.test rank test rewritten")

# ---------------- tests/p9911-fixes.test.ts contrast tests ----------------
p = "tests/p9911-fixes.test.ts"
s = open(p).read()
start = s.index('test("P99.11 leaderboard: every tier\'s EFFECTIVE badge text passes AA-large contrast"')
end = s.index('test("P99.11 mobile: stale Radix scroll-lock')
new = '''test("P104 leaderboard: every tier's EFFECTIVE badge text passes AA-large contrast", () => {
  // PHASE 104 — the tier table lives in shared/xp.ts (FOUNDATION/PRESTIGE
  // tuples + the two animated tiers); audit every one of the 21 bands.
  for (const st of LEVEL_STYLES) {
    const text = st.text ?? "#ffffff";
    const c = (Math.max(lum(st.color), lum(text)) + 0.05) / (Math.min(lum(st.color), lum(text)) + 0.05);
    assert.ok(c >= 3, `${st.id} chip ${st.color} vs text ${text}: ${c.toFixed(2)} >= 3`);
  }
  assert.equal(LEVEL_STYLES.length, 21, "10 foundation + legend + 9 prestige + ultimate");
  const lb = read("../client/src/components/dashboard/Leaderboard.tsx");
  assert.ok(lb.includes("color: style.text"), "badge honors the per-tier text override");
});

test("P104 light tiers carry dark badge text (the P99.11 invisible-numbers lesson)", () => {
  for (const id of ["rookie", "professional", "grandmaster", "eliteGrandmaster", "tradingLegend", "titan", "ascendant", "celestial", "godlike", "infiniteLegend"]) {
    const st = LEVEL_STYLES.find((x) => x.id === id)!;
    assert.ok(st.text, `${id} has an explicit dark text override`);
    assert.ok(lum(st.text!) < 0.2, `${id} text is genuinely dark`);
  }
});

'''
s = s[:start] + new + s[end:]
# ensure the import line exists
if "from \"../shared/xp\"" not in s and 'from "../shared/xp.js"' not in s:
    s = s.replace('import { read } from', 'import { LEVEL_STYLES } from "../shared/xp";\nimport { read } from', 1) if 'import { read } from' in s else s
open(p, "w").write(s)
print("p9911 rewritten; import line present:", "LEVEL_STYLES" in s.split("\\n")[0] or "LEVEL_STYLES" in s[:600])

# ---------------- tests/p103-owner-phone.test.ts selector assertion ----------------
p = "tests/p103-owner-phone.test.ts"
s = open(p).read()
old = 'assert.ok(dash.includes("flex-nowrap overflow-x-auto rounded-lg bg-secondary/60"), "period selector: nowrap swipe strip on phones");'
new = 'assert.ok(dash.includes("flex flex-nowrap gap-1 overflow-x-auto rounded-lg bg-secondary/60"), "period selector: ONE nowrap row (P104 fix — display:flex was missing)");'
assert s.count(old) == 1
s = s.replace(old, new)
open(p, "w").write(s)
print("p103 selector assertion updated")
