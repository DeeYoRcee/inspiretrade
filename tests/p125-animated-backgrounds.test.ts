/**
 * P125 — COMPLETE ANIMATED BACKGROUND VISUAL OVERHAUL: the P124 library (15
 * subtle scenes) is REPLACED by 10 dramatically more visible premium scenes.
 * These pins keep the overhaul honest: the composition is vivid by design
 * (additive glow layers, halos, vignette-managed readability), intensity
 * defaults to 100% with a real user control, retired ids remap to Cosmic
 * Nebula, previews run the real renderer, and the performance contract
 * (selected-scene-only, 30fps cap, hidden-tab pause, reduced-motion,
 * static fallback) survives.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string): string => readFileSync(new URL(p, import.meta.url), "utf8");

test("P125 §2 — exactly 10 new scenes with unique anim: ids (old 15 removed)", () => {
  const src = read("../client/src/lib/animated-backgrounds.ts");
  const ids = [...src.matchAll(/id: "anim:([a-z0-9-]+)"/g)].map((m) => m[1]);
  assert.equal(ids.length, 10, `expected 10 scenes, found ${ids.length}`);
  assert.equal(new Set(ids).size, 10, "all scene ids are unique");
  for (const theme of ["cosmic-nebula", "electric-aurora", "cyber-grid", "liquid-chrome", "deep-ocean",
    "golden-storm", "plasma-flow", "solar-flare", "holographic-wave", "dark-matter"]) {
    assert.ok(ids.includes(theme), `theme missing: ${theme}`);
  }
  // the retired P124 library is GONE (no stale definitions, no dead exports)
  for (const retired of ["deep-space", "blue-nebula", "purple-galaxy", "dark-aurora", "digital-waves",
    "neon-grid", "cyber-particles", "liquid-flow", "purple-energy", "dark-ocean",
    "golden-particles", "matrix-rain", "soft-gradient", "circuit-lines", "cosmic-dust"]) {
    assert.ok(!ids.includes(retired), `retired scene still present: ${retired}`);
  }
});

test("P125 §3 — vivid composition: additive layers, glow halos, vignette readability", () => {
  const src = read("../client/src/lib/animated-backgrounds.ts");
  assert.ok(!src.includes("http"), "no network URLs — zero-download original art");
  assert.ok(!src.includes(".mp4") && !src.includes(".webm") && !src.includes(".gif"), "no video/GIF assets");
  assert.equal([...src.matchAll(/globalCompositeOperation = "lighter"/g)].length, 10, "every scene uses additive luminous layers");
  assert.equal([...src.matchAll(/vignette\(ctx, w, h, /g)].length, 10, "every scene closes with the readability vignette");
  assert.ok([...src.matchAll(/glow\(ctx/g)].length >= 10, "bright halo primitives power the highlights");
  // motion must be unmistakable: drift/travel speeds tuned up (no 0.05-era crawls)
  assert.ok(!/t \* 0\.0[3-5]\)/.test(src), "no near-static rotation speeds left");
  // bases stay near-black so candles keep contrast, art carries the color
  const bases = [...src.matchAll(/colors: \["(#[0-9a-fA-F]{6})"/g)].map((m) => m[1]);
  assert.equal(bases.length, 10, "every scene declares [base, mid, accent]");
  for (const hex of bases) {
    const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
    assert.ok(r < 64 && g < 64 && b < 96, `base ${hex} stays dark (chart readability)`);
  }
  assert.ok(src.includes("export function normalizeAnimatedBgId"), "retired-id normalizer exported");
  assert.ok(src.includes("ANIMATED_BG_IDS.has(id) ? id : DEFAULT_ANIMATED_BG"), "unknown/retired anim ids map onto the default scene");
  assert.ok(src.includes('DEFAULT_ANIMATED_BG = "anim:cosmic-nebula"'), "the sensible default is Cosmic Nebula");
});

test("P125 §3 — intensity: default 100% + a control that actually affects rendering", () => {
  const dialogs = read("../client/src/components/terminal/chart/dialogs.tsx");
  assert.ok(dialogs.includes("animIntensity?: number"), "animIntensity is a persisted chart setting");
  assert.ok(dialogs.includes("animIntensity: 1"), "DEFAULT is 100%");
  const pc = read("../client/src/components/terminal/PriceChart.tsx");
  assert.ok(pc.includes("mergedSettings.animIntensity ?? 1"), "the layer opacity comes from animIntensity (default 100%)");
  assert.ok(pc.includes("intensity={intensity}"), "the renderer receives the user's intensity");
  const tb = read("../client/src/components/terminal/chart/ChartToolbar.tsx");
  assert.ok(tb.includes("applyAnimIntensity"), "the picker exposes the intensity control");
  assert.ok(tb.includes('<span>Intensity</span>'), "the slider is labeled");
  assert.ok(tb.includes('type="range" min={0} max={100}'), "0–100% slider");
  const comp = read("../client/src/components/terminal/chart/AnimatedBg.tsx");
  assert.ok(comp.includes("style={{ opacity: intensity }}"), "intensity really drives the rendered layer");
  assert.ok(!comp.includes("bgOpacity"), "anim scenes no longer inherit the video/image 0.45 dim");
});

test("P125 §5 — renderer keeps the performance contract", () => {
  const c = read("../client/src/components/terminal/chart/AnimatedBg.tsx");
  assert.ok(c.includes("1000 / 30"), "frame rate capped at 30fps");
  assert.ok(c.includes("document.hidden"), "rAF pauses when the tab is hidden");
  assert.ok(c.includes("prefers-reduced-motion"), "reduced-motion honored");
  assert.ok(c.includes("scene.draw(ctx, state, w, h, 3.7)"), "reduced-motion renders one REAL frame (not a blank)");
  assert.ok(c.includes("linear-gradient"), "a CSS gradient div always sits behind the canvas");
  assert.ok(c.includes("getBoundingClientRect"), "canvas resizes with the chart area");
  assert.ok(c.includes("subscribeThumb"), "thumbs share one ticker while the dropdown is open");
  assert.ok(c.includes("scene.init(w, h)") && c.includes("scene.draw("), "thumbs run the REAL scene code (real previews)");
});

test("P125 §1/§5 — chart compatibility + old-id safety", () => {
  const pc = read("../client/src/components/terminal/PriceChart.tsx");
  assert.ok(pc.includes('if (id.startsWith("anim:")) return normalizeAnimatedBgId(id);'), "normalizeChartBg routes anim ids through the safe mapping");
  assert.ok(pc.indexOf('bg.startsWith("anim:")') < pc.indexOf("const videoSrc = CHART_BG_VIDEO[bg]"), "anim renders before the video/image fallbacks");
  assert.ok(pc.includes('import { normalizeAnimatedBgId } from "@/lib/animated-backgrounds";'), "the normalizer is imported");
  const tb = read("../client/src/components/terminal/chart/ChartToolbar.tsx");
  assert.ok(tb.includes("normalizeAnimatedBgId(String(JSON.parse"), "the active marker normalizes too (no stale highlights)");
  const comp = read("../client/src/components/terminal/chart/AnimatedBg.tsx");
  assert.ok(comp.includes("pointer-events-none"), "the layer never intercepts chart input");
  assert.ok(comp.includes("z-0"), "the layer sits behind the z-10 panes");
});

test("P125 §4 — picker UX: 10 live previews, active mark, persistence, VIP gate", () => {
  const tb = read("../client/src/components/terminal/chart/ChartToolbar.tsx");
  assert.ok(tb.includes("ANIMATED_BGS.map"), "the options render from the single registry source");
  assert.ok(tb.includes("AnimatedBgThumb"), "each option carries a live preview");
  assert.ok(tb.includes('title="Active background"'), "the active background is clearly marked");
  assert.ok(tb.includes("applyBgImage(o.id)"), "selection rides the existing bgImage persistence (cloud-save included)");
  assert.ok(tb.includes("Chart backgrounds are part of Premium"), "the existing VIP gate is preserved");
  assert.ok(tb.includes('{ id: "", label: "None"'), "the Default (off) option remains");
  assert.ok(tb.includes("video:rain"), "the video loops remain");
  assert.ok(tb.includes("custom-upload"), "the custom upload remains");
  const pc = read("../client/src/components/terminal/PriceChart.tsx");
  assert.ok(pc.includes('mergedSettings.bgImage ? "rgba(0,0,0,0)"'), "the chart canvas stays transparent when a background is set");
  const dialogs = read("../client/src/components/terminal/chart/dialogs.tsx");
  assert.ok(dialogs.includes("bgImage?: string") && dialogs.includes("bgOpacity?: number"), "the shared setting architecture is untouched");
});
