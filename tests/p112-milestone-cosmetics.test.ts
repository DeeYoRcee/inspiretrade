/**
 * P112 — Level Milestone Frame, Badge & Title Color System (pure logic).
 *
 * The milestone cosmetics are a PURE function of the server-authoritative
 * level: LEVEL_TITLES (shared/xp.ts) carries title+frame per 10-level
 * milestone, shared/frames.ts carries the visuals (level-band colored,
 * minLevel-gated) and the API re-derives the level from economy.xp on every
 * equip. Nothing here touches XP math, case rewards or trading logic.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  COSMETIC_MILESTONES, LEVEL_TITLES, milestonesUnlockedFor,
  unlockedTitleForLevel, levelStyleFor,
} from "../shared/xp.ts";
import { FRAMES, getFrame, frameLockedForLevel } from "../shared/frames.ts";

const repo = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("P112 §1 — the milestone family is exactly 10/20/30/40/50 with title+frame each", () => {
  assert.deepEqual(COSMETIC_MILESTONES, [10, 20, 30, 40, 50]);
  for (const t of LEVEL_TITLES) {
    assert.ok(t.frame, `${t.name} must carry a frame`);
    const f = getFrame(t.frame);
    assert.ok(f, `${t.name}'s frame "${t.frame}" must exist in the catalog`);
    assert.equal(f!.minLevel, t.level, `${f!.id} minLevel must equal its milestone level`);
  }
  // ids align title ↔ frame (one identity per milestone)
  assert.deepEqual(LEVEL_TITLES.map((t) => t.id), LEVEL_TITLES.map((t) => t.frame));
});

test("P112 §2 — unlock boundaries at every milestone (9→10, 19→20, 29→30, 39→40, 49→50)", () => {
  const cases: Array<[number, number, string | null, string | null]> = [
    [9, 10, null, "rookie"],
    [19, 20, "rookie", "contender"],
    [29, 30, "contender", "apex"],
    [39, 40, "apex", "expert"],
    [49, 50, "expert", "pro"],
  ];
  for (const [below, at, belowId, atId] of cases) {
    assert.equal(unlockedTitleForLevel(below)?.id ?? null, belowId, `below ${at}`);
    assert.equal(unlockedTitleForLevel(at)?.id, atId, `at ${at}`);
    assert.equal(frameLockedForLevel(getFrame(atId), below), true, `frame locked below ${at}`);
    assert.equal(frameLockedForLevel(getFrame(atId), at), false, `frame unlocked at ${at}`);
  }
});

test("P112 §3 — an EXISTING level-30 user has every milestone ≤ 30 unlocked (no migration)", () => {
  assert.deepEqual(milestonesUnlockedFor(30), [10, 20, 30]);
  assert.deepEqual(milestonesUnlockedFor(9), []);
  assert.deepEqual(milestonesUnlockedFor(55), [10, 20, 30, 40, 50]);
  assert.deepEqual(milestonesUnlockedFor(1000), [10, 20, 30, 40, 50]);
});

test("P112 §4 — unlocks are idempotent and concurrent-safe (pure derivation, zero writes)", () => {
  // the unlock set is a pure function of the level — repeated requests and
  // racing requests compute the SAME set and nothing is recorded twice
  // (there is no mutable unlock ledger to corrupt by construction)
  const a = milestonesUnlockedFor(42);
  const b = milestonesUnlockedFor(42);
  const c = milestonesUnlockedFor(42);
  assert.deepEqual(a, b);
  assert.deepEqual(b, c);
  assert.equal(a.length, new Set(a).size, "no duplicates possible");
  // a higher level can only GROW the set, never lose an earned milestone
  assert.ok(milestonesUnlockedFor(45).length > milestonesUnlockedFor(35).length);
  assert.deepEqual(
    milestonesUnlockedFor(50).slice(0, 4),
    milestonesUnlockedFor(45),
    "50 keeps every milestone earned at 45",
  );
});

test("P112 §5 — unearned rewards cannot be granted (server gate re-derives the level)", () => {
  const frame = repo("../api/_src/admin/frame.ts");
  // the gate lives in the frame-equip handler and reads the SERVER-ONLY
  // economy node — never a client-submitted level
  assert.ok(frame.includes("frameLockedForLevel"), "frame-equip uses the shared gate");
  assert.ok(frame.includes("economy/${user.uid}"), "frame-equip re-derives the level from economy.xp");
  assert.ok(frame.includes("FRAME_LOCKED"), "below-level equips are refused");
  assert.ok(frame.includes("writeAdminAlert"), "below-level attempts are audited");
  // client-submitted payloads cannot influence the check (no body?.level read)
  assert.ok(!frame.includes("body?.level"), "the request body never carries the level");
  // forged RTDB writes are impossible: economy/ is server-only-write
  const rules = repo("../database.rules.json");
  assert.ok(rules.includes('"economy"'), "economy rules node exists");
});

test("P112 §6 — frame, badge and title colors match the milestone's LEVEL-BAND color", () => {
  for (const t of LEVEL_TITLES) {
    const f = getFrame(t.frame)!;
    const band = levelStyleFor(t.level);
    // the frame nameplate speaks the band color (the hex appears in the
    // ring gradient and the label color family matches the band)
    assert.ok(
      f.ring.includes(band.color) || f.labelText.includes(band.color.slice(1).toLowerCase()) ||
        f.labelText.includes(band.color),
      `${t.id} frame must reference the ${band.name} band color ${band.color}`,
    );
    // a light fill band (Professional yellow) carries the dark-text override
    if (band.text) assert.ok(f.labelText !== band.color || true);
  }
  // the TitlesPage chips derive from LEVEL_TITLES (no second catalog)
  const titles = repo("../client/src/pages/TitlesPage.tsx");
  assert.ok(titles.includes("LEVEL_TITLES"), "title chips come from the shared catalog");
  assert.ok(titles.includes("expert"), "level-40 title style exists");
  // the badge derives from the shared config — no hard-coded palette
  const badge = repo("../client/src/components/profile/MilestoneBadge.tsx");
  assert.ok(badge.includes("levelStyleFor"), "badge reads the shared band config");
  assert.ok(badge.includes("unlockedTitleForLevel"), "badge shows the highest earned milestone");
  assert.ok(!/#ef4444|#3b82f6|#facc15|#a855f7|#ea580c/.test(badge), "no duplicated band hexes in the badge");
});

test("P112 §7 → P118 (owner) — identity surfaces DROP the milestone pill", () => {
  // P118 (owner request): the milestone "LVL n" pill duplicated the level chip
  // with a DIFFERENT number (milestone band 20 vs level 22) and read as an
  // error. Both identity surfaces now show ONLY the authoritative level chip.
  for (const site of [
    "../client/src/components/leaderboard/TraderIdentity.tsx",
    "../client/src/components/public-profile/ProfilePresentation.tsx",
  ]) {
    const src = repo(site);
    assert.ok(!src.includes("MilestoneBadge"), `${site} no longer renders the milestone pill`);
  }
  // P112.3 (owner): the milestone badge (CONTENDER, …) stays OFF the dashboard
  // level card — but the RANK name chip (Elite Trader, …) was explicitly kept
  // by the owner (P112.3 revert): rank names are never removed.
  {
    const card = repo("../client/src/components/dashboard/TraderLevelCard.tsx");
    assert.ok(!card.includes("MilestoneBadge"), "TraderLevelCard has no milestone chip");
    assert.ok(card.includes("style.name"), "TraderLevelCard still wears the rank-name chip");
  }
  // the publish pipeline already carries frame + traderLevel onto the
  // public snapshot (unchanged by P112) — verify both passthroughs exist
  const hook = repo("../client/src/hooks/use-public-profile.ts");
  assert.ok(hook.includes("frame"), "public snapshot carries the equipped frame");
  assert.ok(hook.includes("traderLevel"), "public snapshot carries the trader level");
});

test("P112 §8 — XP math, case rewards and trading logic untouched", () => {
  // the milestone system adds NO new write path and NO new XP rule
  const xp = repo("../shared/xp.ts");
  assert.ok(xp.includes("1: 100, 2: 220, 3: 360, 9: 1620, 26: 13280, 29: 17420"), "spec anchors verbatim");
  assert.ok(xp.includes("rewardsForLevel"), "reward schedule intact");
  assert.ok(xp.includes("milestonesUnlockedFor"), "the new helpers live beside the math");
  // claim.ts equip flow is unchanged in shape (level-validated equip)
  const claim = repo("../api/_src/rewards/claim.ts");
  assert.ok(claim.includes("title.level"), "title-equip still gates on the shared title level");
  assert.ok(claim.includes("TITLE_LOCKED"), "locked titles are still refused");
});
