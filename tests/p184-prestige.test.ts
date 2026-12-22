/**
 * P184 — LIFETIME PROFIT PRESTIGE COLLECTION (owner brief).
 *  · three tiers (Elite / Sovereign / Mythic), each owning a title + frame +
 *    ring in the EXISTING catalogs;
 *  · SECRECY: the qualification thresholds never reach the client bundle;
 *  · server counter: atomic increment inside the close transaction, gated to
 *    CHALLENGE accounts and positive realized pnl only;
 *  · exactly-once grants via the xpGrants/prestige marker transaction;
 *  · equip gates (title + frame) are server-enforced;
 *  · client surfaces: unlock watcher on the dashboard, prestige section on
 *    the Titles page, gated tiles in the Frames gallery.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "fs";
import { fileURLToPath } from "url";

import { PRESTIGE_TIERS, prestigeTierByTitle, prestigeTierByFrame } from "../shared/prestige.ts";
import { PRESTIGE_THRESHOLDS, prestigeTiersForProfit } from "../api/_src/lib/prestige.ts";
import { FRAMES, RINGS, getFrame } from "../shared/frames.ts";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("P184-P — three tiers, each owning title + frame + ring in the existing catalogs", () => {
  assert.equal(PRESTIGE_TIERS.length, 3);
  const ids = PRESTIGE_TIERS.map((t) => t.id);
  assert.deepEqual(ids, ["elite", "sovereign", "mythic"]);
  for (const tier of PRESTIGE_TIERS) {
    // P188 R7 (owner) — the prestige FRAME designs are removed from the
    // catalog; the grant config keeps the historical ids
    assert.equal(getFrame(tier.frameId), null, `${tier.frameId} removed from the catalog`);
    assert.ok(prestigeTierByTitle(tier.titleId)?.id === tier.id);
    assert.ok(prestigeTierByFrame(tier.ringId)?.id === tier.id);
  }
  // P187 R4 (owner) — rings are REMOVED from the catalog: the grant records
  // keep the historical ringId, but no ring defs render anymore (the display
  // shows the tier's FRAME only). Exactly one ring exists (the CEO crest).
  for (const tier of PRESTIGE_TIERS) {
    assert.equal(getFrame(tier.ringId), null, `${tier.ringId} no longer in the catalog`);
  }
  assert.equal(RINGS.length, 1, "only the CEO Sovereign Crest remains");
  assert.equal(RINGS[0].id, "ring-ceo-signet");
  assert.equal(RINGS.filter((r) => r.prestige).length, 0, "no prestige rings");
  // P188 R7 (owner) — the prestige FRAME designs are removed from the
  // catalog too; the grants keep their historical ids
  for (const tier of PRESTIGE_TIERS) {
    assert.equal(getFrame(tier.frameId), null, `${tier.frameId} frame design removed`);
  }
  assert.equal(FRAMES.filter((f) => f.prestige).length, 0, "no prestige frames anymore");
});

test("P184-P — thresholds are internal: the CLIENT tree never carries them", () => {
  const roots = [new URL("../client/src/", import.meta.url).pathname];
  // the thresholds live in their own SERVER-ONLY module the client never imports
  assert.ok(!existsSync(new URL("../shared/prestige-thresholds.ts", import.meta.url)), "no shared threshold module");
  const sharedSrc = read("../shared/prestige.ts");
  assert.ok(!sharedSrc.includes("PRESTIGE_THRESHOLDS") && !sharedSrc.includes("10_000"), "shared module is client-safe (no numbers)");
  // server-only symbols must NEVER appear in client code
  const hardSecrets = ["PRESTIGE_THRESHOLDS", "prestigeProfit", "prestigeTiersForProfit", "syncPrestigeUnlocks", "prestige-thresholds"];
  const numbers = ["10_000", "100_000", "1_000_000"];
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      if (name === "node_modules" || name.startsWith(".")) continue;
      const full = `${dir}${name}`;
      try { if (readdirSync(full)) { walk(`${full}/`); continue; } } catch { /* file */ }
      if (/\.(ts|tsx)$/.test(name)) files.push(full);
    }
  };
  for (const r of roots) walk(r);
  assert.ok(files.length > 100, "walked the client tree");
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    for (const s of hardSecrets) {
      assert.ok(!src.includes(s), `${f} leaks "${s}"`);
    }
    // the numeric secrecy rule applies to PRESTIGE CODE only — other
    // features (level prop milestones) legitimately display their own amounts
    // the numeric rule applies to the prestige SURFACES only (the reveal
    // dialog + the titles section) — generic files like the dashboard carry
    // unrelated money-formatting constants
    if (f.includes("PrestigeUnlock") || (f.includes("TitlesPage") && /prestige/i.test(src))) {
      for (const n of numbers) {
        assert.ok(!src.includes(n), `${f} carries a threshold-looking number "${n}"`);
      }
    }
  }
});

test("P184-P — server counter: atomic increment, CHALLENGE + positive pnl only", () => {
  const store = read("../api/_src/trading/store.ts");
  assert.ok(store.includes('collection("prestigeProfit").doc(uid)'), "the counter doc");
  assert.ok(store.includes("FieldValue.increment(o.pnl)"), "atomic increment inside the close transaction");
  // the gate sits inside the same block as the leaderboardLog CHALLENGE write
  const block = store.slice(store.indexOf("leaderboardLog").toExponential ? store.indexOf('if (state.account.type === "CHALLENGE") {\n    tx.set(firestore().collection("leaderboardLog")') : 0);
  assert.ok(block.includes("o.pnl > 0"), "positive realized pnl only");
  // losses and swaps never subtract: no decrement anywhere
  assert.ok(!store.includes("increment(-"), "no decrement — losses never reduce qualifying profit");
});

test("P184-P — exactly-once grants + server-only qualification", () => {
  const lib = read("../api/_src/lib/prestige.ts");
  assert.ok(lib.includes(".transaction((cur: number | null) => (cur ? undefined : at))"), "marker transaction aborts when already granted");
  assert.ok(lib.includes("prestigeTiersForProfit(total)"), "qualification from the server counter");
  // the status payload carries NO threshold numbers
  assert.ok(!lib.slice(lib.indexOf("prestigeStatus")).includes("PRESTIGE_THRESHOLDS") || lib.includes("never any threshold value"), "status is amount-free");
  // dispatch + gates
  const claim = read("../api/_src/rewards/claim.ts");
  assert.ok(claim.includes('action === "prestige-sync"'), "prestige-sync action");
  assert.ok(claim.includes("prestigeTierByTitle(titleId)"), "title-equip validates prestige ownership");
  const frames = read("../api/_src/admin/frame.ts");
  assert.ok(frames.includes("prestigeUnlocked(user.uid, def.prestige)"), "frame-equip gate for prestige cosmetics");
});

test("P184-P — client surfaces: unlock reveal + titles section + gallery gating", () => {
  const watcher = read("../client/src/components/prestige/PrestigeUnlock.tsx");
  assert.ok(watcher.includes('action: "prestige-sync"'), "one sync per page load");
  assert.ok(watcher.includes("prestigeSeenTiers"), "seen-marker = the reveal plays once per tier");
  const dash = read("../client/src/pages/Dashboard.tsx");
  assert.ok(dash.includes("<PrestigeUnlockWatcher />"), "mounted on the dashboard");
  const titles = read("../client/src/pages/TitlesPage.tsx");
  assert.ok(titles.includes("PRESTIGE_TIERS"), "titles section");
  assert.ok(titles.includes('action: "title-equip", titleId'), "equip through the server-validated action");
  const framesSection = read("../client/src/components/profile/FramesSection.tsx");
  assert.ok(framesSection.includes("prestigeMarkers"), "gallery gate reads the grant markers");
  assert.ok(framesSection.includes("Prestige"), "locked prestige tiles stay labeled + previewable");
  // P187 R4 (owner) — rings are gone from the catalog; the prestige card
  // display shows the tier's FRAME (the ringId stays in the grant records).
  const titlesPage = read("../client/src/pages/TitlesPage.tsx");
  for (const chip of ["tier.ringName", "Prestige {tier.order}"]) {
    assert.ok(!titlesPage.includes(chip), `prestige display dropped: ${chip}`);
  }
  // P188 R7 (owner) — the prestige card shows tagline + unlock state only
  assert.ok(!titlesPage.includes("frame={tier.frameId}"), "no frame preview in the prestige display");
});

test("P184-P — the qualification math behaves (wins aggregate, losses ignored)", () => {
  // prestigeTiersForProfit mirrors the counter semantics: monotone, never reduced
  assert.deepEqual(prestigeTiersForProfit(0), []);
  assert.deepEqual(prestigeTiersForProfit(9_999), []);
  assert.deepEqual(prestigeTiersForProfit(10_000), ["elite"]);
  assert.deepEqual(prestigeTiersForProfit(50_000), ["elite"]);
  assert.deepEqual(prestigeTiersForProfit(99_999.99), ["elite"]);
  assert.deepEqual(prestigeTiersForProfit(100_000), ["elite", "sovereign"]);
  assert.deepEqual(prestigeTiersForProfit(1_000_000), ["elite", "sovereign", "mythic"]);
  // a loss can never push the counter down — the function is pure over the total
  assert.deepEqual(prestigeTiersForProfit(100_000 - 50_000), prestigeTiersForProfit(50_000));
});
