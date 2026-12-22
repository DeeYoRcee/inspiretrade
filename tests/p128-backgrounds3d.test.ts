/**
 * P133 — the P127/P128 3D background library is REMOVED. The 10 premium 3D
 * scenes (Bull vs Bear, Trading Universe, Golden Empire, Bitcoin Dimension,
 * Wall Street 3D, Neon Market, Liquid Chrome, Cyberpunk Trader, Diamond
 * Vault, Cosmic Finance) never shipped in the picker — they existed only as
 * bg3d-kit/bg3d-scenes library code with orphaned P128 test pins. Later in
 * this same phase the owner also removed the anim: canvas library (see
 * p125-animated-backgrounds.test.ts). These pins keep the 3D removal
 * permanent: no three.js/WebGL code may return through a stray import, and
 * the shipped picker stays the stable video/upload set.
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
  const picker = read("../client/src/components/profile/BackgroundPickerDialog.tsx");
  const chart = read("../client/src/components/terminal/PriceChart.tsx");
  for (const [name, src] of [["ChartToolbar", toolbar], ["BackgroundPickerDialog", picker], ["PriceChart", chart]]) {
    assert.ok(!src.includes("bg3d"), `${name} must not reference the removed 3D library`);
    assert.ok(!/from ["']three["']/.test(src) && !/import\(["']three["']\)/.test(src), `${name} must not import three.js`);
  }
});

test("P133 §2 — no three.js/WebGL code remains in the shipped chart stack", () => {
  const chart = read("../client/src/components/terminal/PriceChart.tsx");
  const toolbar = read("../client/src/components/terminal/chart/ChartToolbar.tsx");
  const prof = read("../client/src/lib/profile-backgrounds.tsx");
  for (const [name, src] of [["PriceChart", chart], ["ChartToolbar", toolbar], ["profile-backgrounds", prof]]) {
    assert.ok(!src.includes("WebGL") && !src.includes("bg3d"), `${name} is WebGL-free`);
  }
});

test("P133 §3 (owner-corrected) — the anim: canvas library is REMOVED; videos stay", () => {
  assert.ok(gone("../client/src/lib/animated-backgrounds.ts"), "the canvas scene library is deleted");
  const toolbar = read("../client/src/components/terminal/chart/ChartToolbar.tsx");
  assert.ok(toolbar.includes('"video:rain"') && toolbar.includes('"video:knight"'), "the stable video loops remain the shipped backgrounds");
  assert.ok(toolbar.includes('id.startsWith("anim:") ? "video:rain" : id'), "stale anim preferences remap onto Rain (never a blank layer)");
});
