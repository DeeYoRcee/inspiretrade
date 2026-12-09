/**
 * P133 (owner-corrected) — the ENTIRE anim: background library is REMOVED.
 * The owner pointed at the picker's "Animated" category (the 10 canvas
 * scenes with the Intensity slider — Cosmic Nebula, Electric Aurora, Cyber
 * Grid, Liquid Chrome, Deep Ocean, Golden Storm, Plasma Flow, Solar Flare,
 * Holographic Wave, Dark Matter) and asked for all 10 to be removed. The
 * never-shipped P128 3D library was removed earlier in this phase (see
 * p128-backgrounds3d.test.ts). The stable background experience is and
 * stays the P84.1 video loops (Rain / Snow / Knight), custom uploads
 * (media:) and bgOpacity — all untouched. These pins keep the removal
 * permanent and the migration honest: any stale saved anim: id remaps
 * onto Rain, never a blank background.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const read = (p: string): string => readFileSync(new URL(p, import.meta.url), "utf8");
const gone = (p: string): boolean => !existsSync(new URL(p, import.meta.url));

const CONSUMERS = [
  "../client/src/components/terminal/chart/ChartToolbar.tsx",
  "../client/src/components/terminal/PriceChart.tsx",
  "../client/src/components/terminal/chart/dialogs.tsx",
] as const;

test("P133 §1 — the anim library and renderer are deleted; zero references remain", () => {
  assert.ok(gone("../client/src/lib/animated-backgrounds.ts"), "animated-backgrounds.ts removed");
  assert.ok(gone("../client/src/components/terminal/chart/AnimatedBg.tsx"), "AnimatedBg.tsx (renderer + thumbnails) removed");
  assert.ok(gone("../client/src/lib/bg3d-scenes.ts") && gone("../client/src/lib/bg3d-kit.ts"), "the P128 3D library stays removed");
  for (const f of CONSUMERS) {
    const s = read(f);
    assert.ok(!s.includes("animated-backgrounds"), `${f} must not import the removed library`);
    assert.ok(!s.includes("ANIMATED_BGS") && !s.includes("AnimatedBgThumb"), `${f} must not reference the scene list/thumbnails`);
    assert.ok(!s.includes("normalizeAnimatedBgId") && !s.includes("animIntensity"), `${f} must not reference the normalizer/intensity setting`);
  }
  const mp = read("../client/src/components/music/MusicPlayer.tsx");
  assert.ok(!mp.includes("animated-backgrounds") && !mp.includes("animIntensity"), "MusicPlayer untouched by the background removal");
});

test("P133 §2 — the picker keeps the stable set: videos, custom upload, VIP gate", () => {
  const s = read("../client/src/components/terminal/chart/ChartToolbar.tsx");
  assert.ok(s.includes('label: "None"') && s.includes('"video:rain"') && s.includes('"video:snow"') && s.includes('"video:knight"'), "None + the three P84.1 video loops stay listed");
  assert.ok(s.includes("Custom image…"), "the VIP custom upload stays");
  assert.ok(s.includes("Chart backgrounds are part of Premium"), "the VIP gate on every option stays");
  assert.ok(!s.includes("Animated background intensity") && !s.includes("Intensity"), "the Animated section (header + Intensity slider) is gone");
  // saved-preference migration: the toolbar-side read remaps anim → Rain
  assert.ok(s.includes('id.startsWith("anim:") ? "video:rain" : id'), "stale saved anim ids read back as Rain (the only anim: occurrence left in the file)");
});

test("P133 §3 — the chart render path: anim remap, videos + weather untouched", () => {
  const s = read("../client/src/components/terminal/PriceChart.tsx");
  assert.ok(s.includes('if (id.startsWith("anim:")) return "video:rain";'), "normalizeChartBg remaps every anim: id onto Rain (never blank, never lost)");
  assert.ok(!s.includes("<AnimatedBg") && !s.includes('bg.startsWith("anim:")'), "the canvas renderer branch is gone");
  assert.ok(s.includes("CHART_BG_VIDEO[bg]"), "the video loop layer stays");
  assert.ok(s.includes('"storm" : bg === "video:rain" ? "rain"'), "the P92 weather layer stays");
});

test("P133 §4 — ChartSettings no longer carries the intensity field", () => {
  const s = read("../client/src/components/terminal/chart/dialogs.tsx");
  assert.ok(!s.includes("animIntensity"), "animIntensity removed from the settings type/default");
  assert.ok(s.includes("bgOpacity"), "bgOpacity stays the video/image transparency control");
});
