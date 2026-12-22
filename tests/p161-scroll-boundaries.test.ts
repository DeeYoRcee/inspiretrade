/**
 * P161 — global scroll-boundary normalization. Pins the architectural fix:
 * the shell publishes its MEASURED chrome height and page-level viewport
 * minimums normalize to the visible main area, so scrolling always stops at
 * the real end of the content.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (p: string): string => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");

test("P161 §1 — the shell publishes its measured chrome height", () => {
  const app = read("../client/src/App.tsx");
  assert.ok(app.includes("function useShellChromeVar()"), "the measured chrome hook exists");
  assert.ok(app.includes('--shell-chrome'), "it publishes --shell-chrome on <html>");
  assert.ok(app.includes("new ResizeObserver(update)"), "chrome re-measures on layout changes");
  assert.ok(app.includes('root.style.removeProperty("--shell-chrome")'), "cleaned up on unmount (public pages keep raw viewport math)");
  // both shells ride the hook
  assert.ok((app.match(/useShellChromeVar\(\);/g) || []).length >= 2, "AppLayout AND PremiumRoute normalize their shells");
});

test("P161 §2 — min-h-screen inside the shell means the VISIBLE main area", () => {
  const css = read("../client/src/index.css");
  assert.ok(css.includes("html.it-app-shell .app-shell-main .min-h-screen"), "the normalization targets pages inside the shell scroller only");
  assert.ok(css.includes("calc(100dvh - var(--shell-chrome, 0px))"), "mobile: 100dvh minus the measured chrome");
  assert.ok(css.includes("calc(100vh - var(--shell-chrome, 0px))"), "desktop: 100vh minus the measured chrome");
  assert.ok(css.includes("--shell-chrome: calc(4.25rem + 3.75rem + env(safe-area-inset-bottom, 0px))"), "first-paint fallback mirrors the P83 constants");
  // the rule must NOT leak to standalone public pages
  assert.ok(!css.includes(".min-h-screen { min-height: calc"), "standalone public pages keep plain min-h-screen");
});

test("P161 §3 — no phantom nav-clearance padding remains; keep-alive layer is out of flow", () => {
  const levels = read("../client/src/pages/LevelsPage.tsx");
  const settings = read("../client/src/pages/SettingsPage.tsx");
  assert.ok(!/className="[^"]*pb-24/.test(levels) && !/className="[^"]*pb-24/.test(settings), "the overlay-era pb-24 clearance is gone (tab bar is an in-flow row since P83)");
  assert.ok(levels.includes("pb-8") && settings.includes("pb-8"), "breathing room kept (pb-8), content never touches the edge");
  const css = read("../client/src/index.css");
  assert.ok(css.includes(".p153-news-layer { position: absolute; inset: 0; }"), "the News keep-alive layer is guaranteed out of the document flow");
});
