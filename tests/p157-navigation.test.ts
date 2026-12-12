/**
 * P157 — Liquid Glass navigation + zero-jank transitions + News unification
 * + the 4 new video themes + the clarity pass + Trader DNA removal.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (p: string): string => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");
const has = (p: string): boolean => existsSync(fileURLToPath(new URL(p, import.meta.url)));

test("P157 §0 — Trader DNA removed per owner request, P155 prefs kept", () => {
  assert.ok(!has("../client/src/lib/trader-dna.ts"), "the engine is deleted");
  assert.ok(!has("../client/src/components/profile/TraderDna.tsx"), "the section component is deleted");
  const prof = read("../client/src/pages/ProfilePage.tsx");
  assert.ok(!prof.includes("TraderDna"), "ProfilePage no longer mounts Trader DNA");
  assert.ok(!prof.includes("NotificationPrefsCard"), "P158 — the prefs card is gone too (notifications always on)");
});

test("P157 §1 — dashboard sessions ride the THEME (no hardcoded hue trio)", () => {
  const st = read("../client/src/components/dashboard/SessionTracker.tsx");
  assert.ok(!st.includes("text-cyan-400") && !st.includes("text-amber-400") && !st.includes("bg-sky-400"), "the three fixed hues are gone");
  assert.ok(st.includes('session.isActive ? "text-primary" : "text-muted-foreground"'), "active session = theme primary, others muted");
  assert.ok(st.includes('bg-primary') , "bars use the theme primary too");
});

test("P157 §2 — News is a NATIVE section: same shell, same transitions, keep-alive preserved", () => {
  const app = read("../client/src/App.tsx");
  assert.ok(app.includes('<Route path="/news" component={AuthedShell} />'), "/news rides the SAME AuthedShell as every section");
  assert.ok(!app.includes("function NullRoute") && !app.includes("function CalendarKeepAlive"), "the parallel shell (own Navbar/tab-bar copy) is gone");
  assert.ok(app.includes('<Route path="/news"><></></Route>'), "the inner switch matches /news so NotFound never swallows it");
  assert.ok(app.includes('className={cn("p153-news-layer"'), "the persistent News layer exists");
  assert.ok(app.includes("animate={isNews ? \"in\" : \"out\"}"), "the layer animates in/out with the SAME variants as pages");
  assert.ok(app.includes("<NewsPage />") && app.includes('fallback={<LoadingScreen />}' ) && app.indexOf("<NewsPage />") > app.indexOf("React.Suspense fallback={<LoadingScreen />}><NewsPage") - 200, "NewsPage keeps its own Suspense boundary");
  assert.ok(app.includes('"/news"'), "route order includes /news for direction-aware transitions");
  assert.ok(app.includes('app-shell-main relative'), "the shell main anchors the absolute layer");
  // P107 guarantee — the INSTANCE never unmounts: the layer is NOT keyed by path
  const layer = app.slice(app.indexOf("p153-news-layer"), app.indexOf("</React.Suspense>\n  );\n}"));
  assert.ok(!layer.includes("key={pathKey}"), "no route key on the News layer — React never remounts the calendar iframe");
  const news = read("../client/src/pages/NewsPage.tsx");
  assert.ok(news.includes("container mx-auto"), "NewsPage keeps its in-app container styling");
});

test("P157 §3 — Liquid Glass mobile navigation", () => {
  const tb = read("../client/src/components/layout/MobileTabBar.tsx");
  assert.ok(tb.includes('layoutId="it-tab-indicator"'), "ONE shared liquid indicator travels between tabs");
  // P165 — blur weight lowered to a shared 18px token (mobile GPU budget)
  assert.ok(tb.includes("backdrop-blur-[18px]") && tb.includes("bg-black/40"), "translucent dark glass surface");
  assert.ok(tb.includes("rounded-[26px]") && tb.includes("border-white/10"), "rounded pill geometry + hairline border");
  assert.ok(tb.includes("via-white/40"), "the inner glass highlight layer");
  assert.ok(tb.includes("shadow-[0_12px_32px_-14px_rgba(0,0,0,0.75)]"), "soft natural shadow");
  assert.ok(tb.includes("env(safe-area-inset-bottom)"), "iPhone safe-area insets respected");
  assert.ok(tb.includes("grid-cols-6"), "all six destinations preserved");
  assert.ok(tb.includes("preloadRoute(href)"), "chunks preload on pointerdown — the click never waits on the network");
  assert.ok(tb.includes("useReducedMotion"), "animations respect reduced motion");
  assert.ok(tb.includes('location.startsWith("/terminal")') && tb.includes("return null"), "the terminal keeps its own action bar");
  for (const tab of ['"/"', '"/terminal"', '"/market"', '"/news"', '"/prop-firm"', '"/rewards"']) {
    assert.ok(tb.includes(`href: "${tab.replace(/"/g, "")}"`), `tab ${tab} preserved`);
  }
});

test("P157 §4 — route-chunk preloading (no Firebase reads, deduped)", () => {
  const pr = read("../client/src/lib/preload-routes.ts");
  assert.ok(pr.includes('"/news"') && pr.includes('"/terminal"'), "news + terminal chunks preload too");
  assert.ok(pr.includes("fired.add(hit.prefix)"), "fires once per route — pointer events never spam imports");
  const nav = read("../client/src/components/layout/Navbar.tsx");
  assert.ok(nav.includes("preloadRoute"), "the desktop pill bar preloads on hover/press");
});

test("P157 §5 — four new video themes on ALL three surfaces", () => {
  const tc = read("../client/src/lib/theme-context.tsx");
  for (const id of ['"campfire"', '"mountains"', '"rainy-city"', '"fallen-knight-hd"']) {
    assert.ok(tc.includes(id), `theme id ${id} registered`);
  }
  assert.ok(tc.includes('"fallen-knight-hd"] as const; // P96: storm removed; P146') , "the VIP set includes the four new clips");
  const back = read("../client/src/components/layout/ThemeBackdrop.tsx");
  for (const [id, video] of [["campfire", "/videos/campfire.mp4"], ["mountains", "/videos/mountains.mp4"], ['"rainy-city"', "/videos/rainy-city.mp4"], ['"fallen-knight-hd"', "/videos/fallen-knight-hd.mp4"]] as const) {
    assert.ok(back.includes(`${id}: { src: "${video}"`), `site theme ${id} plays its real video`);
  }
  const prof = read("../client/src/lib/profile-backgrounds.tsx");
  assert.ok((prof.match(/\/videos\/campfire\.mp4/g) || []).length === 1, "profile catalog: Campfire");
  assert.ok(prof.includes('id: "rainy-city"') && prof.includes('id: "fallen-knight-hd"') && prof.includes('id: "mountains"'), "profile catalog: Mountains / Rainy City / Fallen Knight");
  const term = read("../client/src/components/terminal/InstrumentSettingsPanel.tsx");
  assert.ok(term.includes('"video:campfire"') && term.includes('"video:mountains"') && term.includes('"video:rainy-city"') && term.includes('"video:fallen-knight-hd"'), "terminal background picker: all four");
  const chart = read("../client/src/components/terminal/PriceChart.tsx");
  assert.ok(chart.includes('"video:campfire": "/videos/campfire.mp4"'), "the chart id→file map ships the videos");
  assert.ok(chart.includes('id === "video:campfire" || id === "video:mountains"'), "fresh picks pass through normalization (never remap to Rain)");
});

test("P157 §6 — clarity pass: nothing dim, everywhere", () => {
  const back = read("../client/src/components/layout/ThemeBackdrop.tsx");
  assert.ok(!back.includes("opacity: 0.78"), "the old 0.78 pass is gone");
  assert.ok((back.match(/opacity: 0\.88/g) || []).length >= 14, "every video theme plays at 0.88");
  const prof = read("../client/src/lib/profile-backgrounds.tsx");
  assert.ok(prof.includes("opacity = 0.72"), "profile videos: 0.5 → 0.72 (owner: tiniq, xira bo'lmasin)");
  for (const v of ["campfire", "mountains", "rainy-city", "fallen-knight-hd"]) {
    assert.ok(has(`../client/public/videos/${v}.mp4`), `${v}.mp4 ships`);
  }
});
