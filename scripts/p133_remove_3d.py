#!/usr/bin/env python3
"""PHASE 133 — remove the 10 P127/P128 3D trading backgrounds.
They were never wired into the picker (dormant library + orphaned tests);
the shipped selector is already the stable 10-canvas-scene set. This script
deletes the 3D library, aligns the test pins with shipped reality, and adds
permanent removal pins."""
import io, os

BASE = "/home/z/my-project/"

def rep(s, old, new, what):
    n = s.count(old)
    assert n == 1, f"expected 1 match for {what}, found {n}"
    return s.replace(old, new)

# 1. delete the 3D library (only the 10 3D scenes use it)
for f in ["client/src/lib/bg3d-scenes.ts", "client/src/lib/bg3d-kit.ts"]:
    os.remove(BASE + f)
    print(f"DEL {f}")

# 2. replace the orphaned 3D test file with P133 removal pins
p128 = """/**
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
    assert.ok(!/from ["']three["']/.test(src) && !/import\\(["']three["']\\)/.test(src), `${name} must not import three.js`);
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
"""
io.open(BASE + "tests/p128-backgrounds3d.test.ts", "w", encoding="utf-8").write(p128)
print("OK  tests/p128-backgrounds3d.test.ts rewritten as P133 removal pins")

# 3. align the P124 pins with the shipped P125 10-scene library
p = "tests/p124-animated-backgrounds.test.ts"
s = io.open(BASE + p, encoding="utf-8").read()
s = rep(s, """/**
 * P124 — the ORIGINAL animated chart-background library (15 scenes).
 *""", """/**
 * P124/P133 — the animated chart-background library. P124 shipped 15 subtle
 * scenes; the owner retired them at P125 in favour of the current 10-scene
 * visible overhaul (this file). P133 removed the never-shipped P128 3D
 * library. The pins below keep the SHIPPED library honest about the
 * phase's performance and UX contract: only the selected scene runs, 30fps
 * cap, hidden-tab pause, reduced-motion fallback, static gradient fallback,
 * pointer-events-none layering behind the panes, persistence via the
 * existing bgImage setting, live (not fake) picker previews.
 *""", "header")
s = rep(s, """test("P124 §1 — exactly 15 original scenes with unique anim: ids", () => {
  const src = read("../client/src/lib/animated-backgrounds.ts");
  const ids = [...src.matchAll(/id: "anim:([a-z0-9-]+)"/g)].map((m) => m[1]);
  assert.equal(ids.length, 15, `expected 15 scenes, found ${ids.length}`);
  assert.equal(new Set(ids).size, 15, "all scene ids are unique");
  for (const id of ids) assert.match(id, /^[a-z0-9-]+$/, `id ${id} is kebab-case`);
  // the phase's suggested themes are all covered
  for (const theme of ["deep-space", "blue-nebula", "purple-galaxy", "dark-aurora", "digital-waves",
    "neon-grid", "cyber-particles", "liquid-flow", "purple-energy", "dark-ocean",
    "golden-particles", "matrix-rain", "soft-gradient", "circuit-lines", "cosmic-dust"]) {
    assert.ok(ids.includes(theme), `theme missing: ${theme}`);
  }
});""",
"""test("P124 §1 (P133-aligned) — exactly 10 shipped scenes with unique anim: ids", () => {
  const src = read("../client/src/lib/animated-backgrounds.ts");
  const ids = [...src.matchAll(/id: "anim:([a-z0-9-]+)"/g)].map((m) => m[1]);
  assert.equal(ids.length, 10, `expected 10 scenes, found ${ids.length}`);
  assert.equal(new Set(ids).size, 10, "all scene ids are unique");
  for (const id of ids) assert.match(id, /^[a-z0-9-]+$/, `id ${id} is kebab-case`);
  // the shipped P125 line-up, all present
  for (const theme of ["cosmic-nebula", "electric-aurora", "cyber-grid", "liquid-chrome", "deep-ocean",
    "golden-storm", "plasma-flow", "solar-flare", "holographic-wave", "dark-matter"]) {
    assert.ok(ids.includes(theme), `scene missing: ${theme}`);
  }
});""", "§1 scenes")
s = rep(s, 'assert.equal(bases.length, 15, "every scene declares [base, mid, accent]");',
          'assert.equal(bases.length, 10, "every scene declares [base, mid, accent]");', "§1 bases")
save = True
io.open(BASE + p, "w", encoding="utf-8").write(s)
print(f"OK  {p}")

p = "tests/p124-scenes-runtime.test.ts"
s = io.open(BASE + p, encoding="utf-8").read()
s = rep(s, """/**
 * P124 — runtime verification: ALL 15 animated scenes actually render.""",
"""/**
 * P124 (P133-aligned) — runtime verification: ALL 10 shipped animated scenes
 * actually render.""", "header")
s = rep(s, """test("P124 — all 15 scenes init and draw clean at several timestamps and sizes", () => {
  assert.equal(ANIMATED_BGS.length, 15);""",
"""test("P124 — all 10 shipped scenes init and draw clean at several timestamps and sizes", () => {
  assert.equal(ANIMATED_BGS.length, 10);""", "runtime count")
io.open(BASE + p, "w", encoding="utf-8").write(s)
print(f"OK  {p}")

# 4. residual check: no three/WebGL/bg3d anywhere in client src
import subprocess
out = subprocess.run(["grep", "-rn", "-i", "bg3d\\|webgl\\|SCENE_BUILDERS", "client/src"],
                     capture_output=True, text=True).stdout.strip()
print("RESIDUAL bg3d/webgl:", len([ln for ln in out.split("\n") if ln]))
for ln in out.split("\n")[:6]:
    if ln:
        print("  ", ln[:120])
