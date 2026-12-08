/**
 * P124 — the ORIGINAL animated chart-background library (15 scenes).
 *
 * Sourcing: every scene is code-drawn canvas art in this repo — no third-party
 * assets, so no licensing/redistribution questions exist (chartskin.com was
 * inspected and deliberately NOT used: licensed media, unclear redistribution).
 * The pins below keep the library honest about the phase's performance and UX
 * contract: only the selected scene runs, 30fps cap, hidden-tab pause,
 * reduced-motion fallback, static gradient fallback, pointer-events-none
 * layering behind the panes, persistence via the existing bgImage setting,
 * live (not fake) picker previews.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string): string => readFileSync(new URL(p, import.meta.url), "utf8");

test("P124 §1 — exactly 15 original scenes with unique anim: ids", () => {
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
});

test("P124 §1 — scenes are self-contained (no assets, dark palettes, seeded state)", () => {
  const src = read("../client/src/lib/animated-backgrounds.ts");
  assert.ok(!src.includes("http"), "no network URLs — zero-download original art");
  assert.ok(!src.includes(".mp4") && !src.includes(".webm") && !src.includes(".gif"), "no video/GIF assets");
  // dark, low-contrast palettes: every scene base color is near-black
  const bases = [...src.matchAll(/colors: \["(#[0-9a-fA-F]{6})"/g)].map((m) => m[1]);
  assert.equal(bases.length, 15, "every scene declares [base, mid, accent]");
  for (const hex of bases) {
    const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
    assert.ok(r < 40 && g < 40 && b < 48, `base ${hex} is near-black (candles stay readable)`);
  }
  assert.equal([...src.matchAll(/const r = rng\(/g)].length >= 7, true, "scenes with discrete elements use seeded rng (stable art)");
  assert.ok(src.includes("export function paintStaticGradient"), "static-gradient fallback painter exists");
});

test("P124 §3 — renderer honors the performance contract", () => {
  const c = read("../client/src/components/terminal/chart/AnimatedBg.tsx");
  assert.ok(c.includes("1000 / 30"), "frame rate capped at 30fps");
  assert.ok(c.includes("document.hidden"), "rAF pauses when the tab is hidden");
  assert.ok(c.includes("prefers-reduced-motion"), "reduced-motion renders the static gradient only");
  assert.ok(c.includes("paintStaticGradient"), "the static fallback painter is used");
  assert.ok(c.includes("linear-gradient"), "a CSS gradient div always sits behind the canvas");
  assert.ok(c.includes("getBoundingClientRect"), "canvas resizes with the chart area");
  assert.ok(!c.includes("devicePixelRatio") || c.includes("DPR 1"), "retina cost is deliberately skipped (DPR 1)");
  // the picker thumbnails are LIVE previews of the real scenes (not fakes)
  assert.ok(c.includes("subscribeThumb") && c.includes("90"), "thumbs share one ~11fps ticker while open");
  assert.ok(c.includes("scene.init(w, h)") && c.includes("scene.draw("), "thumbs run the REAL scene code");
});

test("P124 §5 — chart compatibility: behind the panes, never blocking interaction", () => {
  const pc = read("../client/src/components/terminal/PriceChart.tsx");
  assert.ok(pc.includes('bg.startsWith("anim:")'), "the bg layer branches on anim: ids");
  assert.ok(pc.indexOf('bg.startsWith("anim:")') < pc.indexOf("const videoSrc = CHART_BG_VIDEO[bg]"), "anim renders before the video/image fallbacks");
  assert.ok(pc.includes('import { AnimatedBg } from "@/components/terminal/chart/AnimatedBg";'), "the renderer is imported");
  assert.ok(pc.includes('if (id.startsWith("anim:")) return id;'), "anim ids survive normalizeChartBg (no silent remap to Rain)");
  const comp = read("../client/src/components/terminal/chart/AnimatedBg.tsx");
  assert.ok(comp.includes("pointer-events-none"), "the layer never intercepts chart input");
  assert.ok(comp.includes("z-0"), "the layer sits behind the z-10 panes");
});

test("P124 §4 — picker UX: category, live previews, active mark, persistence, VIP gate", () => {
  const tb = read("../client/src/components/terminal/chart/ChartToolbar.tsx");
  assert.ok(tb.includes("ANIMATED_BGS.map"), "the 15 options render from the single registry source");
  assert.ok(tb.includes("AnimatedBgThumb"), "each option carries a live preview");
  assert.ok(tb.includes('title="Active background"'), "the active background is clearly marked");
  assert.ok(tb.includes("applyBgImage(o.id)"), "selection rides the existing bgImage persistence (cloud-save included)");
  assert.ok(tb.includes("Chart backgrounds are part of Premium"), "the existing VIP gate is preserved");
  // the legacy options survive: Default/None + videos + custom upload
  assert.ok(tb.includes('{ id: "", label: "None"'), "the Default (off) option remains");
  assert.ok(tb.includes("video:rain"), "the video loops remain");
  assert.ok(tb.includes("custom-upload"), "the custom upload remains");
});

test("P124 §4 — persistence rides the existing bgImage setting end-to-end", () => {
  const pc = read("../client/src/components/terminal/PriceChart.tsx");
  assert.ok(pc.includes("mergedSettings.bgImage ? \"rgba(0,0,0,0)\""), "the chart canvas turns transparent when a background is set (anim ids reuse this)");
  const dialogs = read("../client/src/components/terminal/chart/dialogs.tsx");
  assert.ok(dialogs.includes("bgImage?: string"), "bgImage is the shared persisted setting (localStorage + cloud)");
  assert.ok(dialogs.includes("bgOpacity?: number"), "user-settable transparency applies to the anim layer too");
});
