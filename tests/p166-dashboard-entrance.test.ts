/**
 * P166 — the Dashboard entrance must never stutter: no per-section entrance
 * animations racing the P153 route wrapper, heavy below-the-fold widgets
 * mounted on idle after the wrapper finishes.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (p: string): string => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");

test("P166 §1 — Dashboard has NO per-section entrance animations", () => {
  const d = read("../client/src/pages/Dashboard.tsx");
  assert.ok(!d.includes("<motion") && !d.includes("</motion"), "no motion.* elements left in Dashboard (the P153 wrapper is THE one entrance)");
  assert.ok(!/transition=\{\{ delay: 0\.3 \}\}/.test(d), "no delayed bottom-up reveal (the frozen feel)");
  assert.ok(!d.includes("framer-motion"), "no framer import needed in the page body");
});

test("P166 §2 — heavy below-the-fold widgets defer past the wrapper animation", () => {
  const d = read("../client/src/pages/Dashboard.tsx");
  const hook = read("../client/src/lib/use-deferred-mount.tsx");
  assert.ok(hook.includes("requestIdleCallback"), "idle-callback scheduling (timeout fallback included)");
  assert.ok(d.includes("deferHeavy ? <DailyPnLChart"), "the recharts canvas mounts after the animation");
  assert.ok(d.includes("deferHeavy ? <TradeTable"), "the journal table mounts after the animation");
  assert.ok(hook.includes("minHeight"), "deferred slots hold fixed heights (no layout shift)");
  // above-the-fold content must NEVER defer — the page feels fast first
  assert.ok(d.includes("<StatsCards category={category} />"), "stats render immediately");
  assert.ok(d.includes("<SessionTracker />"), "session tracker renders immediately");
});
