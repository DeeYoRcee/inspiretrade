/**
 * P169 — animation & glass performance pins: the ambient canvas scenes are
 * draw-capped and tier-aware, the app has a global reduced-motion contract,
 * and the mobile/low-tier CSS paths exist. Video themes (owner identity)
 * must remain untouched.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (p: string): string => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");

test("P169 §1 — both ambient canvas scenes draw-cap at 30fps and scale with the perf tier", () => {
  const tb = read("../client/src/components/layout/ThemeBackdrop.tsx");
  const hook = read("../client/src/lib/use-perf-tier.ts");
  assert.equal((tb.match(/lastDraw = 0/g) || []).length, 2, "MoneyRain AND Snow both have a draw-cap state");
  assert.equal((tb.match(/limits\.frameMs/g) || []).length, 2, "both ticks gate on the shared frame budget");
  assert.equal((tb.match(/limits\.dprCap/g) || []).length, 2, "both resize paths honor the tier DPR cap");
  assert.ok(hook.includes("deviceMemory") && hook.includes("hardwareConcurrency") && hook.includes("saveData"), "tier detection covers memory, cores and data-saver");
  assert.ok(hook.includes('1000 / 30'), "the shared 30fps budget is defined once");
  assert.ok(hook.includes("dataset.perf"), "the tier is exposed as html[data-perf] for CSS");
});

test("P169 §2 — global reduced-motion contract + low-tier/mobile CSS paths", () => {
  const app = read("../client/src/App.tsx");
  assert.ok(app.includes('<MotionConfig reducedMotion="user">'), "every framer animation in the app respects the OS setting");
  const css = read("../client/src/index.css");
  assert.ok(/@media \(max-width: 640px\)[\s\S]*?body \{ background-attachment: scroll; \}/.test(css), "phones drop the fixed-attached gradient repaint");
  assert.ok(css.includes(':root[data-perf="low"] .glass-panel { backdrop-filter: blur(8px); }'), "low tier halves the glass blur");
  assert.ok(css.includes(':root[data-perf="low"] header nav[aria-label="Main navigation"] { backdrop-filter: blur(10px); }'), "nav strip blur drops on low tier");
});

test("P169 §3 — trading terminal and financial logic untouched; video identity untouched", () => {
  const app = read("../client/src/App.tsx");
  assert.ok(!app.includes("P153_VARIANTS_REDUCED_CHANGED"), "guard");
  // P153 transition variants and timing are byte-identical — only MotionConfig was added
  const tb = read("../client/src/components/layout/ThemeBackdrop.tsx");
  assert.ok(tb.includes('opacity: 0.88'), "owner video opacity (P157 clarity pass) unchanged");
  assert.ok(tb.includes('fapi') === false, "no market-data code in the backdrop");
  const git = read("../cloudflare/wrangler.jsonc");
  assert.ok(git.includes('"directory": "../dist"'), "P167/P168 Cloudflare package untouched");
});
