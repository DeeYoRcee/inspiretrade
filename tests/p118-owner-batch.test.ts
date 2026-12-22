/**
 * P118 — owner batch: Vercel Web Analytics, chart-background fixes (custom
 * image no longer turns into rain; Lamborghini/BMW/Porsche/Mercedes picks),
 * the News flash fix, and the milestone "LVL n" pill removal.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

// ------------------------------------------------- §1 Vercel Web Analytics --
test("P118 §1a — @vercel/analytics installed and mounted EXACTLY ONCE at the app root", () => {
  const pkg = JSON.parse(read("../package.json"));
  assert.ok(pkg.dependencies?.["@vercel/analytics"], "@vercel/analytics is a runtime dependency");
  const app = read("../client/src/App.tsx");
  assert.ok(app.includes('import { Analytics } from "@vercel/analytics/react";'), "the React entry is imported");
  const mounts = app.match(/<Analytics\s*\/>/g) || [];
  assert.equal(mounts.length, 1, "exactly ONE <Analytics /> instance (no duplicates)");
  const others = ["../client/src/main.tsx", "../client/index.html"];
  for (const f of others) assert.ok(!read(f).includes("Analytics"), `${f} carries no second analytics mount`);
});

test("P118 §1b — the app is a Vite SPA; analytics rides the root component (not a Next.js layout)", () => {
  const pkg = JSON.parse(read("../package.json"));
  assert.ok(!pkg.dependencies?.next && !pkg.devDependencies?.next, "no Next.js in this repo — the /next entry would be wrong");
  const main = read("../client/src/main.tsx");
  assert.ok(main.includes("App"), "client entry mounts App — the Analytics instance inside App covers every route");
});

// ------------------------------------------------- §2 rain / custom image ---
test("P118 §2a — normalizeChartBg lets custom + static ids SURVIVE (the rain bug)", () => {
  const s = read("../client/src/components/terminal/PriceChart.tsx");
  assert.ok(s.includes('id.startsWith("media:")'), "media: (uploads) passes through");
  assert.ok(s.includes("data:image\\/)"), "legacy raw data URLs pass through");
  assert.ok(s.includes("resolveProfileMediaSrc(bg) || undefined"), "the <img> branch resolves media (P135: static presets take precedence via CHART_BG_IMAGE)");
});

test("P118 §2b → P119 (owner) — the four car picks are REMOVED from both pickers and PriceChart", () => {
  const ids = ["bg:lamborghini", "bg:bmw", "bg:porsche", "bg:mercedes"];
  for (const id of ids) {
    assert.ok(!read("../client/src/components/terminal/PriceChart.tsx").includes(id), `PriceChart no longer maps ${id}`);
    assert.ok(!read("../client/src/components/terminal/InstrumentSettingsPanel.tsx").includes(id), `settings panel no longer offers ${id}`);
    assert.ok(!read("../client/src/components/terminal/chart/ChartToolbar.tsx").includes(id), `toolbar no longer offers ${id}`);
  }
  assert.ok(!read("../client/src/components/terminal/PriceChart.tsx").includes("CHART_BG_STATIC"), "the static car map is gone");
});

test("P118 §2c → P119 (owner) — the four car JPEGs are deleted; profile backgrounds untouched", () => {
  for (const car of ["lamborghini", "bmw", "porsche", "mercedes"]) {
    let gone = false;
    try { statSync(new URL(`../client/public/backgrounds/${car}.jpg`, import.meta.url)); } catch { gone = true; }
    assert.ok(gone, `${car}.jpg is deleted`);
  }
  for (const keep of ["knight.jpg", "skywalker.jpg"]) {
    const st = statSync(new URL(`../client/public/backgrounds/${keep}`, import.meta.url));
    assert.ok(st.size > 10_000, `profile background ${keep} survives (it belongs to the profile feature, not the chart)`);
  }
});

// ------------------------------------------------------ §3 News flash fix ---
test("P118 §3 — NewsPage is idle-preloaded and has a LOCAL Suspense boundary", () => {
  const app = read("../client/src/App.tsx");
  assert.ok(app.includes('import("@/pages/NewsPage");'), "the news chunk is fetched during idle preload (first open = instant)");
  // P157 — the keep-alive moved INSIDE AuthedPages (same guarantee, new
  // home); the boundary regex tolerates the new multiline JSX.
  const localBoundaries = app.match(/<React\.Suspense fallback=\{<LoadingScreen \/>\}>\s*<NewsPage \/>\s*<\/React\.Suspense>/g) || [];
  assert.ok(localBoundaries.length >= 1, "the news render has its own boundary — no full-router fallback flash");
});

// --------------------------------------------------- §4 milestone pill off --
test("P118 §4 — no identity surface renders the milestone LVL pill anymore", () => {
  assert.ok(!read("../client/src/components/leaderboard/TraderIdentity.tsx").includes("MilestoneBadge"), "leaderboard rows drop the pill");
  assert.ok(!read("../client/src/components/public-profile/ProfilePresentation.tsx").includes("MilestoneBadge"), "profile card drops the pill");
  assert.ok(read("../client/src/components/public-profile/ProfilePresentation.tsx").includes("Lv {profile.traderLevel}"), "the authoritative level chip STAYS");
});
