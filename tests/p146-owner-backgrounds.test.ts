/**
 * P146 — the owner's background package: real videos shipped, colors locked
 * to the brief, three surfaces per theme (terminal background, dashboard
 * theme, profile background), legacy background cleanup.
 *
 * The pre-P146 state shipped BROKEN references: rain-traffic.mp4, sword.mp4,
 * silver-surfer.mp4, porsche-rs.mp4, rain.mp4 and snow.mp4 were pointed at
 * but never published (404 → black backdrops), and knight.mp4 carried the
 * wrong clip. P146 encodes every owner-supplied wallpaper and locks the
 * palette per the brief: Rainy Traffic brown/amber, Vanquished Knight
 * pink/black, Sword Girl blue, Blindfold yellow/black, CS2 Nuke = the Snow
 * palette + snowfall on every surface, Liquid silver.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (p: string): string => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");
const repo = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

test("P146 §1 — every referenced theme video EXISTS in /public/videos (no more 404 backdrops)", () => {
  for (const f of ["rain-traffic.mp4", "rain.mp4", "snow.mp4", "knight.mp4", "sword.mp4", "silver-surfer.mp4", "porsche-rs.mp4", "blindfold.mp4", "cs2-nuke.mp4", "liquid.mp4"]) {
    const p = repo(`../client/public/videos/${f}`);
    assert.ok(existsSync(p), `${f} ships`);
    assert.ok(statSync(p).size > 150_000, `${f} carries real content (not a stub)`);
  }
});

test("P146 §2 — three NEW themes registered end-to-end (Blindfold, CS2 Nuke, Liquid)", () => {
  const tc = read("../client/src/lib/theme-context.tsx");
  for (const id of ["blindfold", "cs2-nuke", "liquid"]) {
    assert.ok(tc.includes(`"${id}"`) || tc.includes(id), `THEMES has ${id}`);
    assert.ok(tc.includes(`${id}: `) || tc.includes(`"${id}":`), `THEME_LABELS has ${id}`);
  }
  assert.ok(tc.includes(`blindfold: "Blindfold"`) && tc.includes(`"cs2-nuke": "CS2 Nuke"`) && tc.includes(`liquid: "Liquid"`), "labels named per the owner");
  const vip = tc.slice(tc.indexOf("VIP_THEMES"));
  for (const id of ["blindfold", "cs2-nuke", "liquid"]) assert.ok(vip.includes(`"${id}"`), `${id} is a Premium theme like the other video themes`);
  const bd = read("../client/src/components/layout/ThemeBackdrop.tsx");
  assert.ok(bd.includes(`blindfold: { src: "/videos/blindfold.mp4"`), "Blindfold plays its video");
  assert.ok(bd.includes(`"cs2-nuke": { src: "/videos/cs2-nuke.mp4"`), "CS2 Nuke plays its video");
  assert.ok(bd.includes(`liquid: { src: "/videos/liquid.mp4"`), "Liquid plays its video");
  const pc = read("../client/src/components/terminal/PriceChart.tsx");
  for (const id of ["video:blindfold", "video:cs2-nuke", "video:liquid"]) {
    assert.ok(pc.includes(`"${id}"`), `terminal picker map has ${id}`);
    assert.ok(/video:(?:sword|rain-traffic|silver-surfer|porsche|blindfold|cs2-nuke|liquid)/.test(pc.slice(pc.indexOf("normalizeChartBg"))), "normalize passes the owner set");
  }
  assert.ok(pc.includes(`bg === "video:cs2-nuke" ? "snow"`), "CS2 Nuke gets the snow weather");
  const panel = read("../client/src/components/terminal/InstrumentSettingsPanel.tsx");
  for (const label of ["Blindfold ✦", "CS2 Nuke ✦", "Liquid ✦"]) assert.ok(panel.includes(`label: "${label}"`), `terminal picker offers ${label}`);
  const prof = read("../client/src/lib/profile-backgrounds.tsx");
  for (const id of ["blindfold", "cs2-nuke", "liquid"]) assert.ok(prof.includes(`id: "${id}"`), `profile catalog has ${id}`);
});

test("P146 §3 — the owner's color brief is locked into every surface", () => {
  const bd = read("../client/src/components/layout/ThemeBackdrop.tsx");
  assert.ok(bd.includes("rgba(158,108,26"), "Rainy Traffic veil = brown/AMBER (jigarrang-sariq)");
  assert.ok(bd.includes("rgba(190,24,109"), "Vanquished Knight veil = PINK on black");
  assert.ok(bd.includes("rgba(29,78,216"), "Sword Girl veil = BLUE (ko'k)");
  assert.ok(bd.includes("rgba(202,138,4"), "Blindfold veil = YELLOW on black (sariq-qora)");
  assert.ok(bd.includes("rgba(6,11,20,0.26), rgba(20,40,70,0.09) 45%, rgba(6,11,20,0.29)"), "CS2 Nuke veil = EXACTLY the Snow veil (alphas follow the P157 clarity pass)");
  assert.ok(bd.includes("rgba(148,163,184"), "Liquid veil = silver");
  const prof = read("../client/src/lib/profile-backgrounds.tsx");
  assert.ok(prof.includes("#8a5a1c 55%, #c9a227"), "profile tint: Rainy Traffic brown/amber");
  assert.ok(prof.includes("#9d174d 55%, #ec4899"), "profile tint: Vanquished Knight pink");
  assert.ok(prof.includes("#1d4ed8 55%, #60a5fa"), "profile tint: Sword Girl blue");
  assert.ok(prof.includes("#a16207 55%, #eab308"), "profile tint: Blindfold yellow/black");
  assert.ok(prof.includes("#1e3a5f 55%, #7dd3fc"), "profile tint: CS2 Nuke icy blue");
  const css = read("../client/src/index.css");
  for (const id of ["rain-traffic", "vanquished-knight", "sword-girl", "blindfold", "cs2-nuke", "liquid"]) {
    assert.ok(css.includes(`:root[data-theme="${id}"]`) && new RegExp(`data-theme="${id}"\\]\\s*\\{ --term-bg`).test(css), `css accents + terminal vars for ${id}`);
  }
  assert.ok(css.includes("--primary: 45 92% 55%"), "Blindfold primary = yellow");
  assert.ok(css.includes("--primary: 330 82% 58%"), "Vanquished Knight primary = pink");
  assert.ok(css.includes("--primary: 217 88% 58%"), "Sword Girl primary = blue");
  assert.ok(css.includes("--primary: 38 76% 50%"), "Rainy Traffic primary = amber");
});

test("P146 §4 — snowfall rides CS2 Nuke on all three surfaces", () => {
  const bd = read("../client/src/components/layout/ThemeBackdrop.tsx");
  assert.ok(bd.includes("snow: true") && bd.includes("conf.snow && <SnowCanvas veil={null} />"), "dashboard: snow canvas OVER the video (no double veil)");
  assert.ok(bd.includes("function SnowCanvas({ veil = SNOW_VEIL }"), "SnowCanvas is veil-parametric");
  const pc = read("../client/src/components/terminal/PriceChart.tsx");
  assert.ok(pc.includes("canvasOnly") && pc.includes('bg !== "video:cs2-nuke"'), "terminal: the canvas-only branch does NOT swallow the video; snow overlays it");
  const css = read("../client/src/index.css");
  assert.equal((css.match(/^\.bg-fx-snow \{/gm) || []).length, 1, "one .bg-fx-snow definition");
  assert.ok(css.includes(".bg-fx-petals, .bg-fx-snow { animation: none; }"), "reduced-motion disables the snow fx");
  const prof = read("../client/src/lib/profile-backgrounds.tsx");
  assert.ok(/id: "cs2-nuke"[^}]*fx: "bg-fx-snow"/.test(prof), "profile: the CS2 Nuke entry carries the snow fx");
});

test("P146 §5 — cleanup: the knight slot carries the OWNER's clip; no duplicate catalog ids", () => {
  const prof = read("../client/src/lib/profile-backgrounds.tsx");
  const ids = [...prof.matchAll(/id: "([a-z0-9-]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, "no duplicate profile background ids");
  assert.ok(!prof.includes("the procedural"), "the crossed-swords placeholder comment is gone");
  const bd = read("../client/src/components/layout/ThemeBackdrop.tsx");
  assert.ok(bd.includes('"vanquished-knight": { src: "/videos/knight.mp4"'), "Vanquished Knight theme rides knight.mp4 (now the owner's clip)");
  // the P143 contract holds: the retired wallpapers stay OUT of site themes
  const tc = read("../client/src/lib/theme-context.tsx");
  for (const id of ["fallen-knight", "warrior", "rb22"]) assert.ok(!tc.includes(`"${id}"`), `THEMES still excludes ${id}`);
});
