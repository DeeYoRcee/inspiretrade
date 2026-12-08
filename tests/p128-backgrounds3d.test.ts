/**
 * P128 Part B — GENUINE 3D animated backgrounds (P125's canvas scenes were
 * removed at the owner's direction). Pins cover: the 10 new scene identities,
 * real-3D technology choices, retired-id migration, lazy three.js loading,
 * resource disposal, the renderer performance contract and the shared
 * single-context preview studio.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string): string => readFileSync(new URL(p, import.meta.url), "utf8");

test("P128 §B2 — exactly 10 new premium 3D scenes (15+10 old canvas scenes retired)", () => {
  const reg = read("../client/src/lib/animated-backgrounds.ts");
  const ids = [...reg.matchAll(/\["anim:([a-z0-9-]+)"/g)].map((m) => m[1]);
  assert.equal(ids.length, 10, `expected 10 scenes, found ${ids.length}`);
  assert.equal(new Set(ids).size, 10, "ids are unique");
  for (const theme of ["bull-vs-bear", "trading-universe", "golden-empire", "bitcoin-dimension", "wall-street-3d",
    "neon-market", "liquid-chrome", "cyberpunk-trader", "diamond-vault", "cosmic-finance"]) {
    assert.ok(ids.includes(theme), `scene missing: ${theme}`);
  }
  // every retired id (P124's 15 + P125's 10) maps safely onto the flagship
  assert.ok(reg.includes('DEFAULT_ANIMATED_BG = "anim:bull-vs-bear"'), "the flagship scene is the migration default");
  assert.ok(reg.includes("ANIMATED_BG_IDS.has(id) ? id : DEFAULT_ANIMATED_BG"), "retired anim ids normalize onto the flagship");
  assert.ok(reg.includes('if (!id || !id.startsWith(ANIMATED_BG_PREFIX)) return id || "";'), "non-anim ids pass through untouched");
  // clear names on every scene
  for (const name of ["Bull vs Bear", "Trading Universe", "Golden Empire", "Bitcoin Dimension", "Wall Street 3D",
    "Neon Market", "Liquid Chrome", "Cyberpunk Trader", "Diamond Vault", "Cosmic Finance"]) {
    assert.ok(reg.includes(`"${name}"`), `label missing: ${name}`);
  }
});

test("P128 §B3 — genuine 3D: real geometry/materials per scene, three.js is lazy", () => {
  const scenes = read("../client/src/lib/bg3d-scenes.ts");
  // no static three value-import anywhere — only type-only + the engine's dynamic import
  for (const f of ["bg3d-scenes.ts", "bg3d-kit.ts", "animated-backgrounds.ts"]) {
    const src = read(`../client/src/lib/${f}`);
    assert.ok(!src.includes('from "three"') || src.includes('import type * as THREE_NS from "three"'), `${f} keeps three lazy (type-only)`);
  }
  const engine = read("../client/src/components/terminal/chart/AnimatedBg.tsx");
  assert.ok(engine.includes('import("three")'), "three loads via dynamic import (lazy chunk)");
  assert.ok(engine.includes('import("three/examples/jsm/environments/RoomEnvironment.js")'), "PMREM room environment for PBR metals");
  // per-scene real-3D identity (not recolored particles)
  assert.ok(scenes.includes("drawBull") && scenes.includes("drawBear"), "1. Bull vs Bear silhouettes exist");
  assert.ok(scenes.includes("export const tradingUniverse") && scenes.includes("InstancedMesh"), "2. Trading Universe instanced candle tunnel");
  assert.ok(/goldenEmpire[\s\S]*?CylinderGeometry[\s\S]*?metalness: 1/.test(scenes), "3. Golden Empire real gold coins");
  assert.ok(scenes.includes("₿") && scenes.includes("TorusGeometry"), "4. Bitcoin Dimension coin + energy rings");
  assert.ok(scenes.includes("windowsTexture") && scenes.includes("stripesTexture"), "5. Wall Street towers + scrolling tickers");
  assert.ok(scenes.includes("export const neonMarket") && scenes.includes("candlestick(") && scenes.includes("scale.y = -1"), "6. Neon Market candles + glossy-floor reflections");
  assert.ok(scenes.includes("ShaderMaterial") && scenes.includes("vertexShader") && scenes.includes("fragmentShader"), "7. Liquid Chrome is a real displacement shader");
  assert.ok(scenes.includes("mkRain") && scenes.includes("holographic"), "8. Cyberpunk Trader rain + holo panels");
  assert.ok(scenes.includes("OctahedronGeometry"), "9. Diamond Vault real gem geometry");
  assert.ok(scenes.includes("BackSide") && (scenes.includes("TubeGeometry") || scenes.includes("CatmullRomCurve3")), "10. Cosmic Finance nebula dome + energy arc");
  assert.ok(!scenes.includes("http"), "zero network assets — all textures procedural");
});

test("P128 §B6 — renderer: single WebGL context, disposal, caps, fallbacks", () => {
  const e = read("../client/src/components/terminal/chart/AnimatedBg.tsx");
  assert.ok(e.includes("1000 / 30"), "30fps cap");
  assert.ok(e.includes("Math.min(window.devicePixelRatio || 1, 1.5)"), "DPR capped at 1.5 (high-DPI safe)");
  assert.ok(e.includes("document.hidden"), "animation stops when the tab is hidden");
  assert.ok(e.includes("prefers-reduced-motion"), "reduced-motion honored");
  assert.ok(e.includes("built.update(4.2, 0.016)"), "reduced-motion renders one REAL static frame");
  assert.ok(e.includes("disposeTree(built.scene)"), "scene switch/resize disposes every resource");
  assert.ok(e.includes("renderer?.dispose()"), "unmount disposes the WebGL renderer");
  assert.ok(e.includes("buildEnv(THREE, renderer)"), "env built once per renderer");
  assert.ok(e.includes('getContext("2d")'), "2D gradient fallback when WebGL fails");
  assert.ok(e.includes("pointer-events-none") && e.includes("z-0"), "layer behind panes, never intercepts input");
  assert.ok(e.includes("drawImage(studio.renderer.domElement"), "thumbs blit from ONE shared renderer");
  assert.ok(e.includes("ensureStudio"), "preview studio is a singleton (no 10 GPU contexts)");
  const kit = read("../client/src/lib/bg3d-kit.ts");
  assert.ok(kit.includes("export function disposeTree"), "kit exports the resource disposer");
  const pc = read("../client/src/components/terminal/PriceChart.tsx");
  assert.ok(pc.includes("mergedSettings.animIntensity ?? 1"), "intensity wiring intact (default 100%)");
  assert.ok(pc.includes('mergedSettings.bgImage ? "rgba(0,0,0,0)"'), "chart canvas stays transparent over the 3D layer");
});

test("P128 §B7 — selector keeps VIP gate, persistence, live previews", () => {
  const tb = read("../client/src/components/terminal/chart/ChartToolbar.tsx");
  assert.ok(tb.includes("ANIMATED_BGS.map"), "options render from the registry");
  assert.ok(tb.includes("AnimatedBgThumb"), "live 3D previews attached");
  assert.ok(tb.includes('title="Active background"'), "selected-state indicator");
  assert.ok(tb.includes("applyBgImage(o.id)"), "persistence rides bgImage (cloud-save included)");
  assert.ok(tb.includes("Chart backgrounds are part of Premium"), "VIP gate preserved");
  assert.ok(tb.includes('{ id: "", label: "None"'), "None option preserved");
  assert.ok(tb.includes("video:rain") && tb.includes("custom-upload"), "videos and custom uploads preserved");
  assert.ok(tb.includes("normalizeAnimatedBgId(String(JSON.parse"), "obsolete saved anim ids normalize in the marker too");
});

test("P128 — registry metadata is well-formed (Node-importable by source)", () => {
  const reg = read("../client/src/lib/animated-backgrounds.ts");
  const rows = [...reg.matchAll(/\["anim:([a-z0-9-]+)", "([^"]+)", \["(#[0-9a-fA-F]{6})", "(#[0-9a-fA-F]{6})", "(#[0-9a-fA-F]{6})"\]\]/g)];
  assert.equal(rows.length, 10, "10 metadata rows");
  const seen = new Set<string>();
  for (const [, id, label, c1, c2, c3] of rows) {
    assert.ok(label.length >= 4, `${id} has a clear name`);
    assert.ok(!seen.has(id), "ids unique");
    seen.add(id);
    for (const c of [c1, c2, c3]) assert.ok(c.startsWith("#"), `${id} fallback gradient hex`);
  }
});
