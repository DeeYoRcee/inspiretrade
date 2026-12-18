/**
 * P165 — fluid experience pins: the shared Liquid Glass design language,
 * both navigation systems riding it, and the "fast first" transition timing.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (p: string): string => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");

test("P165 §1 — one shared Liquid Glass token source for BOTH navigation systems", () => {
  const tokens = read("../client/src/lib/liquid-glass.ts");
  assert.ok(tokens.includes("export const LIQUID_SPRING"), "the indicator spring is shared");
  assert.ok(tokens.includes("export const LIQUID_SPRING_SOFT"), "the micro-motion spring is shared");
  const nav = read("../client/src/components/layout/Navbar.tsx");
  const tab = read("../client/src/components/layout/MobileTabBar.tsx");
  assert.ok(nav.includes("@/lib/liquid-glass") && tab.includes("@/lib/liquid-glass"), "desktop navbar AND mobile tab bar import the same tokens");
  // performance contract: static blur values only, no animated filters
  assert.ok(!tokens.includes("animation"), "no continuously animated glass layers in the token module");
});

test("P165 §2 — both navs animate the active state as ONE traveling element", () => {
  const nav = read("../client/src/components/layout/Navbar.tsx");
  const tab = read("../client/src/components/layout/MobileTabBar.tsx");
  assert.ok(nav.includes('layoutId="it-nav-indicator"'), "desktop top navbar: traveling active pill");
  assert.ok(tab.includes('layoutId="it-tab-indicator"'), "mobile bottom tab bar: traveling active pill");
  assert.ok(nav.includes("duration: 0 } : LIQUID_SPRING"), "desktop respects prefers-reduced-motion");
  assert.ok(tab.includes("duration: 0 } : LIQUID_SPRING"), "mobile respects prefers-reduced-motion");
  // distinct layoutIds — the two systems must never cross-animate each other
  assert.notEqual(nav.match(/layoutId="([^"]+)"/)?.[1], tab.match(/layoutId="([^"]+)"/)?.[1], "separate indicator identities");
  assert.ok(tab.includes("motion.button") && tab.includes("whileTap"), "mobile taps get immediate scale feedback");
  assert.ok(nav.includes("GLASS_ITEM_HOVER"), "desktop items get the shared hover raise");
  // the desktop nav strip carries the SAME glass recipe as the mobile pill
  // (one shared language). P185 R1 (owner) — the strip moves from xl down to
  // lg: half-screen laptop windows keep the glass bar (the 1280px cut left it
  // invisible on split-view desktops).
  assert.ok(nav.includes("lg:backdrop-blur-[18px]") && nav.includes("lg:bg-black/40"), "desktop nav strip = the mobile pill's glass recipe (now from lg)");
});

test("P165 §3 — route transitions are fast-first (the wait-mode exit no longer blocks content)", () => {
  const app = read("../client/src/App.tsx");
  assert.ok(app.includes("P153_EXIT_TRANSITION = { duration: 0.16"), "the exit leg is a short deterministic tween");
  assert.ok(app.includes("x: 28 * dir") && app.includes("x: -20 * dir"), "travel shortened 48→28/20px (less perceived waiting, less layout churn)");
  assert.ok(app.includes("stiffness: 480, damping: 36"), "the enter keeps a snappy interruptible spring");
  assert.ok(app.includes("P153_VARIANTS_REDUCED"), "reduced-motion variants untouched");
  assert.ok(app.includes('main.scrollTop = 0'), "scroll reset on route change preserved (no stale dimensions)");
});
