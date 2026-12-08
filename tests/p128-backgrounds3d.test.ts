/**
 * P133 — the P127/P128 3D background library is REMOVED. The 10 premium 3D
 * scenes (Bull vs Bear, Trading Universe, Golden Empire, Bitcoin Dimension,
 * Wall Street 3D, Neon Market, Liquid Chrome, Cyberpunk Trader, Diamond
 * Vault, Cosmic Finance) never shipped in the picker — they existed only as
 * bg3d-kit/bg3d-scenes library code with orphaned P128 test pins. The stable
 * background experience is and stays the 10 canvas scenes (P125 overhaul).
 * These pins keep the removal permanent: no three.js/WebGL code may return
 * through a stray import, and the picker list must stay exactly the 10
 * shipped canvas scenes with Cosmic Nebula as the migration default.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const read = (p: string): string => readFileSync(new URL(p, import.meta.url), "utf8");
const gone = (p: string): boolean => !existsSync(new URL(p, import.meta.url));

test("P133 §1 — the 3D library files are deleted and nothing imports them", () => {
  assert.ok(gone("../client/src/lib/bg3d-scenes.ts"), "bg3d-scenes.ts removed");
  assert.ok(gone("../client/src/lib/bg3d-kit.ts"), "bg3d-kit.ts removed");
  const toolbar = read("../client/src/components/terminal/chart/ChartToolbar.tsx");
  const animated = read("../client/src/components/terminal/chart/AnimatedBg.tsx");
  const picker = read("../client/src/components/profile/BackgroundPickerDialog.tsx");
  for (const [name, src] of [["ChartToolbar", toolbar], ["AnimatedBg", animated], ["BackgroundPickerDialog", picker]]) {
    assert.ok(!src.includes("bg3d"), `${name} must not reference the removed 3D library`);
    assert.ok(!/from ["']three["']/.test(src) && !/import\(["']three["']\)/.test(src), `${name} must not import three.js`);
  }
});

test("P133 §2 — no three.js/WebGL code remains anywhere in the client", () => {
  const lib = read("../client/src/lib/animated-backgrounds.ts");
  assert.ok(!lib.includes("WebGL") && !lib.includes("three"), "the background library is pure canvas-2D");
  const prof = read("../client/src/lib/profile-backgrounds.tsx");
  assert.ok(!prof.includes("WebGL") && !prof.includes("bg3d"), "profile backgrounds untouched and 3D-free");
});

test("P133 §3 — the shipped selector keeps the stable 10 canvas scenes + default", () => {
  const src = read("../client/src/lib/animated-backgrounds.ts");
  const ids = [...src.matchAll(/id: "anim:([a-z0-9-]+)"/g)].map((m) => m[1]);
  assert.equal(ids.length, 10, `expected the 10 stable canvas scenes, found ${ids.length}`);
  for (const id of ["cosmic-nebula", "electric-aurora", "cyber-grid", "liquid-chrome", "deep-ocean",
    "golden-storm", "plasma-flow", "solar-flare", "holographic-wave", "dark-matter"]) {
    assert.ok(ids.includes(id), `stable scene missing: ${id}`);
  }
  assert.ok(src.includes('DEFAULT_ANIMATED_BG = "anim:cosmic-nebula"'), "Cosmic Nebula stays the default");
  // retired-id normalization (P125) is the graceful fallback for any stale
  // saved preference — no blank background is possible
  assert.ok(src.includes("ANIMATED_BG_IDS.has(id) ? id : DEFAULT_ANIMATED_BG"), "stale ids normalize onto Cosmic Nebula");
});
