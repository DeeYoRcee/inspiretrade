/**
 * P99.11 — leaderboard level-badge contrast + mobile scroll-lock watchdog.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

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

test("P99.11 leaderboard: every tier's EFFECTIVE badge text passes AA-large contrast", () => {
  const xp = read("../shared/xp.ts");
  // id, fill, optional explicit text color (undefined = the badge's text-white class)
  // parse the LEVEL_STYLES table lines (color first, optional text anywhere after)
  const tiers = xp.split("\n")
    .filter((l) => l.includes("minLevel:") && l.includes('id: "'))
    .map((l) => ({
      id: (l.match(/id: "([^"]+)"/) || [])[1]!,
      fill: (l.match(/color: "(#[0-9a-fA-F]{6})"/) || [])[1]!,
      text: l.match(/text: "(#[0-9a-fA-F]{6})"/)?.[1] ?? "#ffffff",
    }));
  assert.equal(tiers.length, 7, "all seven tiers parsed (PHASE 102 adds the blue tier)");
  for (const t of tiers) {
    const c = (Math.max(lum(t.fill), lum(t.text)) + 0.05) / (Math.min(lum(t.fill), lum(t.text)) + 0.05);
    assert.ok(c >= 3, `${t.id} chip ${t.fill} vs text ${t.text}: ${c.toFixed(2)} >= 3`);
  }
  const lb = read("../client/src/components/dashboard/Leaderboard.tsx");
  assert.ok(lb.includes("color: style.text"), "badge honors the per-tier text override");
});

test("P99.11 Rookie band is no longer near-white (owner report: 0-9 numbers invisible)", () => {
  const xp = read("../shared/xp.ts");
  const rookie = xp.match(/id: "white", name: "Rookie", color: "(#[0-9a-fA-F]{6})"/);
  assert.ok(rookie, "Rookie tier entry found");
  assert.notEqual(rookie![1].toLowerCase(), "#e2e8f0", "the old near-white color is gone");
  assert.ok(lum(rookie![1]) < 0.35, "Rookie is a genuinely gray/dark tier now");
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
