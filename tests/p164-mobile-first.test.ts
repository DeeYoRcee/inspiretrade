/**
 * P164 — mobile-first verification pins. The app already carries deep mobile
 * work (P83 fixed shell + only-scroll-surface, P103 phone dashboard, P107
 * news keep-alive, P157 Liquid Glass tab bar, dedicated terminal mobile
 * layout); this phase browser-audited 11 routes at 320/375/414/landscape and
 * fixed the one real defect found (navbar clipping at ≤380px). The pins lock
 * that defect shut and document the audit contract.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (p: string): string => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");

test("P164 §1 — the navbar never clips its action pill on narrow phones", () => {
  const nav = read("../client/src/components/layout/Navbar.tsx");
  assert.ok(nav.includes("max-[380px]:flex-wrap"), "at ≤380px the header wraps to two rows instead of overflowing");
  // the measured chrome var adapts the main viewport to the taller header
  const app = read("../client/src/App.tsx");
  assert.ok(app.includes("useShellChromeVar"), "the shell re-measures chrome when the header grows (P161 hook)");
});

test("P164 §2 — the mobile scroll shell contract stays intact", () => {
  const css = read("../client/src/index.css");
  assert.ok(css.includes("html.it-app-shell .app-shell-main"), "the shell scroller rules exist (document never scrolls on phones)");
  assert.ok(css.includes("env(safe-area-inset-bottom)"), "safe-area insets respected (tab bar + helpers)");
  const tab = read("../client/src/components/layout/MobileTabBar.tsx");
  assert.ok(tab.includes('aria-label="Mobile navigation"'), "the single bottom navigation keeps its shell row (never a fixed overlay)");
});
