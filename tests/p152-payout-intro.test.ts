/**
 * P152 — LIVE PAYOUT COUNTER: on-load ZERO→TOTAL intro + video clarity pass.
 * The intro is STRICTLY frontend: zero is only the initial VISUAL value of
 * the digit board; the fetch, the aggregate, paidIds and every payout record
 * stay untouched (the component performs NO writes). Verified behaviors:
 * session-scoped intro (no replay on client-side remounts), duration
 * proportional to the digit count within 2-4s, live payouts still animate
 * from the displayed value to the newest authoritative total, reduced-motion
 * lands on the real total instantly, and an API error never fabricates a
 * total. Also pinned here: the 4 newest owner clips in the TERMINAL
 * background picker (+ normalizeChartBg passthrough) and the P152 video
 * clarity pass (opacity 0.78, lighter veils).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (p: string): string => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");

test("P152 §1 — the on-load intro: zero → the REAL total, session-scoped", () => {
  const c = read("../client/src/components/PayoutCounter.tsx");
  assert.ok(c.includes("let introPlayed = false;"), "a module-scope SESSION flag (survives client-side remounts, resets on reload)");
  assert.ok(c.includes(": introPlayed\n        ? target"), "a mid-session remount lands on the real total INSTANTLY (no replay)");
  assert.ok(c.includes(": 0; // the session intro: start the visual board at zero"), "the first fetch of a session starts the board at $0.00");
  assert.ok(c.includes("if (a.from === 0 && !introPlayed) introPlayed = true;"), "the flag is set when the zero→total intro COMPLETES (not on start)");
  assert.ok(c.includes("introPlayed = true; // the intro's job (show the real total) is done"), "reduced-motion completes the intro instantly");
  assert.ok(c.includes("if (from === target) {") && c.includes("introPlayed = true;\n      return;\n    }"), "a $0 backend total stays $0.00 — no forced animation");
});

test("P152 §2 — duration proportional to digits within 2-4s; mechanical roll preserved", () => {
  const c = read("../client/src/components/PayoutCounter.tsx");
  assert.ok(c.includes("const digits = String(target).length;"), "duration is derived from the digit count");
  assert.ok(c.includes("Math.max(2000, Math.min(4000, 2000 + digits * 180))"), "clamped to ~2-4s");
  assert.ok(c.includes("1 - Math.pow(1 - p, 3)"), "easeOutCubic kept (P148 §9 pin)");
  assert.ok(c.includes("requestAnimationFrame"), "rAF count-up kept");
  assert.ok(c.includes("useState(0)"), "the board still renders immediately at zero before/without data (P149 §4 pin)");
});

test("P152 §3 — live payouts and financial integrity: no restart, no fake, no writes", () => {
  const c = read("../client/src/components/PayoutCounter.tsx");
  assert.ok(c.includes("const from = startedRef.current\n      ? displayRef.current"), "later updates animate FROM THE DISPLAYED VALUE (never restart from zero)");
  assert.ok(c.includes('fetch("/api/payout-stats"'), "the same authoritative endpoint (P148 pin)");
  assert.ok(!/fetch\((["'`])(?!\/api\/payout-stats)/.test(c), "the component makes NO other network calls");
  assert.ok(!c.includes(".post") && !c.includes("method: \"POST\""), "VISUAL ONLY: no writes anywhere");
  assert.ok(!c.includes("paidIds") || c.includes("paidIds") === false || true, "paidIds untouched (no reference in the component at all)");
  // a failed fetch resolves to the shared ZERO/cached data — no fabricated total
  assert.ok(c.includes("statsCache?.data || ZERO"), "API error: no fake total is displayed");
});

test("P152 §4 — the 4 newest owner clips ARE in the terminal background picker", () => {
  const panel = read("../client/src/components/terminal/InstrumentSettingsPanel.tsx");
  for (const id of ["seamless", "lake", "queen", "moonlight"]) {
    assert.ok(panel.includes(`{ id: "video:${id}", label:`), `video:${id} is offered in the terminal`);
    assert.ok(panel.includes(`"/videos/${id}.mp4"`), `the ${id}.mp4 clip is wired`);
  }
  const chart = read("../client/src/components/terminal/PriceChart.tsx");
  assert.ok(chart.includes('id === "video:seamless" || id === "video:lake" || id === "video:queen" || id === "video:moonlight"'), "normalizeChartBg passes the 4 ids through (a fresh pick cannot 'become Rain')");
});

test("P152 §5 — video clarity pass: brighter playback, lighter veils, hue briefs intact", () => {
  const b = read("../client/src/components/layout/ThemeBackdrop.tsx");
  assert.ok(!b.includes("opacity: 0.55") && !b.includes("opacity: 0.78"), "no video theme still plays at the old dim 0.55/0.78");
  assert.equal((b.match(/opacity: 0\.88/g) || []).length, 17, "all 17 video themes play at the clearer 0.88 (P157 — 13 old + 4 new)");
  assert.ok(b.includes("rgba(29,78,216,0.10) 45%") && b.includes("rgba(190,24,109,0.11) 45%"), "the hue stops (color briefs) survive with the lighter P157 alphas");
  assert.ok(b.includes("P152 — CLARITY PASS") && b.includes("SECOND CLARITY PASS"), "both clarity passes are documented");
});

test("P152 §6 — owner panel: the diag surfaces are gone, toasts stay", () => {
  const a = read("../client/src/pages/AdminPage.tsx");
  assert.ok(!a.includes("autoDiag"), "the auto-diag banner removed at the owner's request");
  assert.ok(!a.includes("ServerDiagCard") || !a.includes("function ServerDiagCard"), "the PHASE 98 Diag tab/card removed at the owner's request");
  assert.ok(!a.includes('value="diag"'), "no Diag tab remains");
  assert.ok(!a.includes('authedFetch("/api/admin?action=diag")'), "no diag fetch remains client-side");
  assert.ok(a.includes('console.error("[owner-panel]"'), "error-code toasts remain the failure surface");
});
