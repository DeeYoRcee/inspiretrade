/**
 * P184 (owner) — RINGS ≠ FRAMES: the circular avatar ring and the rectangular
 * card frame are TWO independent equip slots. Pure logic + source-scan tests
 * (repo style — the RTDB write itself is verified live on production).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";

import { FRAMES, frameLockedForLevel } from "../shared/frames.ts";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("P184 — the catalog has BOTH families: kind ring + kind frame", () => {
  const rings = FRAMES.filter((f) => f.kind === "ring");
  const frames = FRAMES.filter((f) => (f.kind ?? "frame") === "frame");
  assert.ok(rings.length > 0, "the RINGS family exists");
  assert.ok(frames.length > 0, "the FRAMES family exists");
  // every ring def renders as circular art; every frame def has a band
  for (const r of rings) assert.ok(r.ring, `ring ${r.id} carries its band CSS`);
});

test("P184 — the equip endpoint derives the SLOT from the catalog, merges both slots", () => {
  const src = read("../api/_src/admin/frame.ts");
  // the slot NEVER comes from the client body
  assert.ok(src.includes('def.kind === "ring" ? "ring" : "frame"'), "slot = catalog kind");
  // the write preserves the OTHER slot (merged write, not a replace)
  assert.ok(src.includes("...fixed,"), "merged write keeps the other slot");
  // legacy self-heal moves misplaced ids to their proper slot
  assert.ok(src.includes("legacy self-heal"), "mixed-up ids self-repair on the next equip");
  // per-slot clear
  assert.ok(src.includes('body?.slot === "ring" || body?.slot === "frame"'), "frame-clear takes an optional slot");
  assert.ok(src.includes("ref(`frames/${user.uid}/${slot}`).remove()"), "a slot clear removes only that slot");
});

test("P184 — the gates (level / vip / exclusive / award) run for BOTH kinds", () => {
  const src = read("../api/_src/admin/frame.ts");
  const equip = src.slice(src.indexOf('action === "frame-equip"'), src.indexOf("throw new HttpError(400, \"BAD_ACTION\""));
  const slotCheck = equip.indexOf("const slot =");
  for (const gate of ["frameLockedForLevel", "vipEntitlement", "getAdminRole", "awards/"]) {
    const at = equip.indexOf(gate);
    assert.ok(at !== -1 && at < slotCheck, `${gate} gates BEFORE the slot write`);
  }
});

test("P184 — the ring publishes + renders separately from the frame", () => {
  // rules: publicProfiles.ring validates against frames/<uid>/ring
  const rules = read("../database.rules.json");
  assert.ok(rules.includes("child('ring').val()"), "the RTDB rule validates the ring against the server-owned slot");
  // publish carries ring
  const publish = read("../client/src/hooks/use-public-profile.ts");
  assert.ok(publish.includes("profileFields.ring"), "the snapshot publishes the ring slot");
  const lib = read("../client/src/lib/public-profile.ts");
  assert.ok(lib.includes("snapshot.ring = profile.ring"), "the snapshot carries ring");
  // hook exposes both slots
  const hook = read("../client/src/hooks/use-frame.ts");
  assert.ok(hook.includes("ring: string | null"), "useEquippedFrame returns BOTH slots");
  // renderers: the card keeps the frame, the avatar wears the ring
  const pres = read("../client/src/components/public-profile/ProfilePresentation.tsx");
  assert.ok(pres.includes('<ProfileFrame frame={profile.ring} variant="ring">'), "the public avatar wears the ring");
  assert.ok(pres.includes("variant=\"card\""), "the public card keeps its rectangular frame");
  const page = read("../client/src/pages/ProfilePage.tsx");
  assert.ok(page.includes("<ProfileFrame frame={equippedRing} variant=\"ring\">"), "the own-profile avatar wears the ring");
  assert.ok(page.includes("ring: equippedRing"), "the own-profile publish carries the ring slot");
});

test("P184 — the equip UI treats the slots independently", () => {
  const sec = read("../client/src/components/profile/FramesSection.tsx");
  assert.ok(sec.includes('slot: tab === "rings" ? "ring" : "frame"'), "removing respects the active tab's slot");
  assert.ok(sec.includes("equippedFor(f.id) === f.id"), "the equipped badge compares the RIGHT slot per item");
  const picker = read("../client/src/components/profile/FramePickerDialog.tsx");
  assert.ok(picker.includes('{ slot: "frame" }'), "the card-frame picker clears only the frame slot");
  const gallery = read("../client/src/components/profile/FramesGallery.tsx");
  assert.ok(gallery.includes('{ slot: "frame" }'), "the CEO gallery clears only the frame slot");
});

test("P184 — ring level locks stay intact (no unlock bypass)", () => {
  // the ring equip reuses the same level gate: spot-check one locked ring
  const locked = FRAMES.find((f) => f.kind === "ring" && (f.minLevel ?? 0) > 1);
  if (locked) {
    assert.equal(frameLockedForLevel(locked, 0), true, `${locked.id} stays locked at level 0`);
    assert.equal(frameLockedForLevel(locked, locked.minLevel!), false, `${locked.id} unlocks at its level`);
  }
});
