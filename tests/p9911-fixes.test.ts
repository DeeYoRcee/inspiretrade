/**
 * P99.11 — leaderboard level-badge contrast + mobile scroll-lock watchdog.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LEVEL_STYLES } from "../shared/xp.ts";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

/** WCAG relative luminance of a #rrggbb color. */
function lum(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
}

test("P104 leaderboard: every tier's EFFECTIVE badge text passes AA-large contrast", () => {
  // PHASE 104 — the tier table lives in shared/xp.ts (FOUNDATION/PRESTIGE
  // tuples + the two animated tiers); audit every one of the 21 bands.
  for (const st of LEVEL_STYLES) {
    const text = st.text ?? "#ffffff";
    const c = (Math.max(lum(st.color), lum(text)) + 0.05) / (Math.min(lum(st.color), lum(text)) + 0.05);
    assert.ok(c >= 3, `${st.id} chip ${st.color} vs text ${text}: ${c.toFixed(2)} >= 3`);
  }
  assert.equal(LEVEL_STYLES.length, 21, "10 foundation + legend + 9 prestige + ultimate");
  const lb = read("../client/src/components/dashboard/Leaderboard.tsx");
  assert.ok(lb.includes("color: style.text"), "badge honors the per-tier text override");
});

test("P104 light tiers carry dark badge text (the P99.11 invisible-numbers lesson)", () => {
  for (const id of ["rookie", "professional", "grandmaster", "eliteGrandmaster", "tradingLegend", "titan", "ascendant", "celestial", "godlike", "infiniteLegend"]) {
    const st = LEVEL_STYLES.find((x) => x.id === id)!;
    assert.ok(st.text, `${id} has an explicit dark text override`);
    assert.ok(lum(st.text!) < 0.2, `${id} text is genuinely dark`);
  }
});

test("P99.11 mobile: stale Radix scroll-lock self-heals when no dialog is mounted", () => {
  const app = read("../client/src/App.tsx");
  assert.ok(app.includes("scroll-lock leak watchdog"), "watchdog documented");
  assert.ok(app.includes('role="dialog"][data-state="open"'), "guard: only heals when no dialog is actually open");
  assert.ok(app.includes('removeAttribute("data-scroll-locked")'), "stale attribute cleared");
  assert.ok(app.includes('pointerEvents === "none"'), "stale inline pointer-events cleared");
  assert.ok(app.includes("visibilitychange"), "heals on tab return too");
  const lb = read("../client/src/components/dashboard/Leaderboard.tsx");
  assert.ok(lb.includes("backgroundColor: style.color"), "badge still paints the tier color");
});
