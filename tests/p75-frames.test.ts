/**
 * P75 — profile frames catalog + custom-case pool expansion (pure logic).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { FRAMES, FRAME_IDS, getFrame } from "../shared/frames.ts";
import { ALL_FRAGMENTS, expandCasePool } from "../shared/fragments.ts";

test("frames: catalog is complete and unique", () => {
  // P89 (owner) — the level progression + the VIP membership frame + the
  // exclusive CEO bezel; P112 completes the milestone family (10/20/30/40/50);
  // P121 adds the three ELITE AWARD frames (week/month/year — previewable,
  // owner-granted, never auto-unlocked). P181 (owner) added a RINGS family;
  // P187 R4 (owner) — COMPLETE RING SYSTEM REPLACEMENT: every ring design
  // is REMOVED except the single CEO-only Sovereign Crest.
  // P188 R7 (owner) — the three prestige FRAME designs are removed too —
  // 11 defs total (13 frames were: 13 - 3 prestige + 1 ring).
  assert.equal(FRAMES.length, 11);
  assert.equal(FRAMES.filter((f: any) => f.award).length, 3, "exactly three award frames");
  assert.equal(new Set(FRAME_IDS).size, FRAMES.length, "frame ids must be unique");
  for (const f of FRAMES) {
    assert.ok(f.id.length >= 3 && f.id.length <= 40);
    assert.ok(f.name.length >= 2);
    assert.ok(f.ring.includes("gradient") || f.ring.includes("conic"), `${f.id} must carry a CSS gradient`);
    assert.ok(f.desc.length >= 10);
  }
  for (const id of ["rookie", "contender", "apex", "expert", "pro", "vip", "ceo"]) {
    assert.ok(FRAME_IDS.includes(id), `missing frame ${id}`);
  }
  // the VIP frame is the ONE membership-gated frame
  assert.deepEqual(FRAMES.filter((f) => f.vipOnly).map((f) => f.id), ["vip"]);
});

test("frames: exactly two exclusive defs and both are CEO-only (frame + P181 ring)", () => {
  // P181 (owner) — the CEO SIGNET RING joins the CEO frame: both exclusive
  // to the platform's CEO account, server-enforced by the same gate.
  const exclusive = FRAMES.filter((f) => f.exclusive);
  assert.deepEqual(exclusive.map((f) => f.id).sort(), ["ceo", "ring-ceo-signet"]);
});

test("frames: the P187 R4 RINGS family — exactly ONE design, the CEO-only static Sovereign Crest", () => {
  const rings = FRAMES.filter((f) => f.kind === "ring");
  assert.deepEqual(rings.map((f) => f.id), ["ring-ceo-signet"]);
  const crest = rings[0];
  assert.equal(crest.exclusive, true, "CEO-only");
  assert.equal(crest.art, "ceo-crest", "renders the static SVG crest");
  assert.ok(!crest.shimmer, "strictly static — no shimmer/animation marker");
  assert.ok(!crest.prestige, "no prestige rings anymore");
});

test("frames: getFrame resolves known ids and rejects junk", () => {
  // P89 — retired ids resolve to null (a profile holding one renders frameless)
  assert.equal(getFrame("royal"), null);
  assert.equal(getFrame("classic"), null);
  assert.equal(getFrame("vip")?.vipOnly, true);
  assert.equal(getFrame("ceo")?.exclusive, true);
  assert.equal(getFrame("not-a-frame"), null);
  assert.equal(getFrame(null), null);
  assert.equal(getFrame(undefined), null);
  assert.equal(getFrame(""), null);
});

test("pool expansion: weight×qty is the exact roll share", () => {
  const pool = expandCasePool([
    { id: "trade-1", weight: 1, qty: 9 },   // "25k$ 9 kerak" — nine copies
    { id: "trade-9", weight: 1, qty: 1 },
  ]);
  assert.equal(pool.length, 10);
  const nine = pool.filter((f) => f.id === "trade-1").length;
  assert.equal(nine, 9);
  // normalized share: 9/10 regardless of the copy list ordering
  assert.ok(Math.abs(nine / pool.length - 0.9) < 1e-9);
});

test("pool expansion: legacy rows without qty behave like qty 1", () => {
  const pool = expandCasePool([
    { id: "discipline", weight: 35 },
    { id: "patience", weight: 35 },
  ]);
  assert.equal(pool.length, 2);
  assert.equal(pool[0].id, "discipline");
  assert.ok(Math.abs(pool[0].dropPercent - 35) < 1e-9);
});

test("pool expansion: invalid rows are dropped, qty clamped 1..100", () => {
  const pool = expandCasePool([
    { id: "ghost-fragment", weight: 10 },     // unknown id
    { id: "discipline", weight: 0 },          // bad weight
    { id: "patience", weight: -5 },           // bad weight
    { id: "psychology", weight: 5, qty: 500 }, // clamp to 100
    { id: "consistency", weight: 5, qty: 0 },  // clamp to 1
  ]);
  assert.equal(pool.filter((f) => f.id === "psychology").length, 100);
  assert.equal(pool.filter((f) => f.id === "consistency").length, 1);
  assert.equal(pool.filter((f) => f.id === "ghost-fragment").length, 0);
  assert.equal(pool.filter((f) => f.id === "discipline").length, 0);
});

test("pool expansion: every expanded fragment is a canonical definition", () => {
  const pool = expandCasePool(ALL_FRAGMENTS.slice(0, 5).map((f) => ({ id: f.id, weight: 1, qty: 2 })));
  assert.equal(pool.length, 10);
  for (const f of pool) assert.ok(ALL_FRAGMENTS.some((base) => base.id === f.id));
});
