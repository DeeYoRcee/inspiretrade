/**
 * P149 — the LIVE PAYOUT COUNTER redesigned into a premium MECHANICAL
 * TICKER: individual digit cells, forward odometer rolling with correct
 * carry, separators, zero/large values, responsiveness, reduced-motion,
 * and — untouched — the P148 payout accounting.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { rollSequence, tickerDigits, buildTickerCells, alignDigits } from "../client/src/lib/payout-ticker-core.ts";
import {
  isCompletedPayout, applyPayoutToStats, publicView,
} from "../api/_src/lib/payout-stats-core.ts";

const read = (p: string): string => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");

test("P149 §1 — individual digit rendering: one rolling cell per digit, separators outside cells", () => {
  const cells = buildTickerCells("0012854", "40");
  assert.equal(cells.filter((c) => !c.sep).length, 9); // 7 int + 2 dec digits
  assert.equal(cells.filter((c) => c.sep && c.ch === ",").length, 2);
  assert.equal(cells.filter((c) => c.sep && c.ch === ".").length, 1);
  const comp = read("../client/src/components/PayoutCounter.tsx");
  assert.ok(comp.includes("p149-cell") && comp.includes("p149-strip") && comp.includes("p149-digit"), "per-digit cell markup");
  // P154 — the forward sequence now lives in the RollCell delta (the
  // rollSequence helper stays unit-tested above); keys are POSITION-STABLE
  // so the motion value keeps its velocity between rolls (no remount):
  assert.ok(comp.includes("((digit - prev) % 10 + 10) % 10"), "each cell rolls through its own forward sequence");
  assert.ok(comp.includes('key={`cell${di}`}'), "cells are position-stable — smooth continuous rolls, no remounts");
});

test("P149 §2 — correct digit rolling when values change (forward odometer carry)", () => {
  // 9→0 must roll FORWARD into the next cycle, never jump backward:
  assert.deepEqual(rollSequence(9, 0), [9, 0]);
  assert.deepEqual(rollSequence(0, 1), [0, 1]);
  // longer spins stay forward:
  assert.deepEqual(rollSequence(5, 3), [5, 6, 7, 8, 9, 0, 1, 2, 3]);
  assert.deepEqual(rollSequence(2, 9), [2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(rollSequence(4, 4), [4]); // unchanged digit: no roll at all
  // only CHANGED digits roll — the component keeps unchanged cells (same key)
  const comp = read("../client/src/components/PayoutCounter.tsx");
  assert.ok(comp.includes("const hot = !reduced && !!prevDigits && prevDigits[di] !== d;"), "a cell is animated only when its digit actually changes");
});

test("P149 §3 — decimal point and thousands separators are handled", () => {
  const d = tickerDigits(128540); // $1,285.40
  assert.equal(d.grouped, "1,285.40"); // commas + decimal point in the a11y label
  const cells = buildTickerCells(d.int, d.dec);
  const seps = cells.filter((c) => c.sep).map((c) => c.ch);
  assert.deepEqual(seps, [",", ",", "."]); // 0,012,854.40 board layout
  const comp = read("../client/src/components/PayoutCounter.tsx");
  assert.ok(comp.includes('p149-sep'), "separators render as static marks, never inside rolling cells");
});

test("P149 §4 — zero-value display: a full, premium $0,000,000.00 board", () => {
  const d = tickerDigits(0);
  assert.equal(d.int, "0000000");
  assert.equal(d.dec, "00");
  assert.equal(d.grouped, "0.00");
  assert.equal(buildTickerCells(d.int, d.dec).filter((c) => !c.sep).length, 9); // every slot present
  const comp = read("../client/src/components/PayoutCounter.tsx");
  assert.ok(comp.includes("useState(0)"), "the board renders immediately at zero before/without data");
});

test("P149 §5 — large payout values expand the board without breaking slots", () => {
  const d = tickerDigits(123456789); // $1,234,567.89 — exactly 7 int digits
  assert.equal(d.int, "1234567");
  assert.equal(d.grouped, "1,234,567.89");
  const big = tickerDigits(123456789012); // $1,234,567,890.12 — beyond 7 slots
  assert.equal(big.int, "1234567890"); // board grows, never truncates
  assert.equal(big.grouped, "1,234,567,890.12");
  assert.deepEqual(alignDigits([1, 2, 3], 5), [0, 0, 1, 2, 3]); // growth right-aligns
  assert.deepEqual(alignDigits([1, 2, 3, 4, 5], 3), [3, 4, 5]);
});

test("P149 §6 — mobile responsiveness: em-based cells, viewport-clamped sizes, no overflow", () => {
  const css = read("../client/src/index.css");
  assert.ok(css.includes(".p149-size-panel { font-size: clamp(") && css.includes(".p149-size-compact { font-size: clamp("), "sizes clamp to the viewport");
  assert.ok(css.includes("width: 0.64em;") && css.includes("height: 1.3em;"), "cells scale in em with the clamped root");
  assert.ok(css.includes(".p149-ticker-wrap") && css.includes("max-width: 100%"), "the board never overflows its container");
  const dash = read("../client/src/pages/Dashboard.tsx");
  // P193 R1 (owner) — the ticker dropped BELOW the stats card on laptops
  // narrower than 1280px; the side-by-side layout now starts at lg (1024px)
  // with a slightly narrower column, so it sits to the RIGHT of Community
  // Stats on every laptop and stacks only on phones/tablets.
  assert.ok(dash.includes("lg:grid-cols-[minmax(0,1fr)_360px]"), "wide ticker column beside Community Stats from lg, stacked on smaller screens");
});

test("P149 §7 — reduced-motion accessibility: instant swaps, no roll/sweep/pulse", () => {
  const comp = read("../client/src/components/PayoutCounter.tsx");
  assert.ok(comp.includes("useReducedMotion() ?? false"), "reduced-motion is read");
  // P154 — reduced motion lands on the real digit instantly, without a roll:
  assert.ok(comp.includes("if (reduced) {"), "reduced branch exists in the roll cell");
  assert.ok(comp.includes("el.style.transform = `translateY(${(0.15 - to) * rowPx}px)`; // no forced animation"), "reduced motion renders the final digit directly (no strip roll)");
  assert.ok(comp.includes("if (reduced) {"), "the count-up jumps straight to the value");
  assert.ok(comp.includes("!reduced && <span className=\"p149-led-pulse\"") && comp.includes("!reduced && <span className=\"p149-sweep\""), "LED pulse and sweep go static");
  const css = read("../client/src/index.css");
  assert.ok(css.includes("@media (prefers-reduced-motion: reduce)") && css.includes(".p149-led-pulse,"), "decorative CSS animations are disabled under reduced motion");
});

test("P149 §8 — animation performance: finite loops, only-changed-digit work, hidden-tab pause", () => {
  const comp = read("../client/src/components/PayoutCounter.tsx");
  assert.ok(comp.includes("STEP_MS") && comp.includes(">= STEP_MS"), "the count-up commits in ~90ms mechanical ticks, not per-frame churn");
  assert.ok(comp.includes("cancelAnimationFrame(rafRef.current)"), "the rAF loop stops when settled/unmounted");
  assert.ok(comp.includes("p149-paused") && comp.includes('document.visibilityState !== "visible"'), "decorative animations pause when the tab is hidden");
  const css = read("../client/src/index.css");
  assert.ok(css.includes("animation-play-state: paused"), "paused layers stop at the CSS level");
  assert.ok(comp.includes('fetch("/api/payout-stats"') && comp.includes("STATS_TTL_MS"), "the data flow is unchanged — animations trigger zero extra requests");
});

test("P149 §9 — the owner's corrections: 'Successful Payouts' and the subtitle are GONE from both placements", () => {
  const comp = read("../client/src/components/PayoutCounter.tsx");
  assert.ok(!comp.includes('t("successfulPayouts")') && !comp.includes('t("totalPaidOutSub")'), "the component no longer renders the removed labels");
  assert.ok(comp.includes('t("totalPaidOut")') && comp.includes('t("livePayouts")') && comp.includes('t("justPaidOut")'), "kept: Total Paid Out, Live Payouts, the floating +$X note");
  const dash = read("../client/src/pages/Dashboard.tsx");
  const auth = read("../client/src/pages/AuthPage.tsx");
  for (const [name, src] of [["dashboard", dash], ["login", auth]] as const) {
    assert.ok(!src.includes("successfulPayouts") && !src.includes("totalPaidOutSub") && !src.includes("Realtime aggregate"), `${name}: removed labels absent`);
    assert.ok(src.includes('<PayoutCounter variant='), `${name}: the ticker is still placed`);
  }
  const lang = read("../client/src/lib/language-context.tsx");
  assert.ok(!lang.includes("successfulPayouts:") && !lang.includes("totalPaidOutSub:"), "dead i18n keys removed (en/ru/uz)");
  assert.ok(lang.includes('justPaidOut: "Paid Out"') && lang.includes('justPaidOut: "Выплачено"') && lang.includes('justPaidOut: "To‘landi"'), "justPaidOut in all three languages");
});

test("P149 §10 — real-payout effects and the P148 aggregation stay exactly as they were", () => {
  // real delta only — never simulated:
  const comp = read("../client/src/components/PayoutCounter.tsx");
  assert.ok(comp.includes("s.successfulCount > prev.successfulCount"), "the floating +$X note fires on a real delta between fetches");
  assert.ok(comp.includes("p149-flash"), "the '+$X · Paid Out' note floats above the board");
  // the accounting is untouched (same pins as P148):
  assert.equal(isCompletedPayout({ status: "paid", amount: 50 }), true);
  assert.equal(isCompletedPayout({ status: "pending", amount: 50 }), false);
  assert.equal(isCompletedPayout({ status: "rejected", amount: 50 }), false);
  const first = applyPayoutToStats(null, "w1", 5000)!;
  assert.equal(applyPayoutToStats(first, "w1", 5000), undefined); // exactly-once marker intact
  const view: any = publicView({ totalPaidUsdCents: 123456, successfulCount: 7, updatedAt: 1, paidIds: { w1: 5000 } });
  assert.ok(!JSON.stringify(view).includes("paidIds"), "privacy stripping intact");
  const wd = read("../api/_src/admin/withdrawals.ts");
  assert.ok(wd.includes('if (!cur || !["pending", "processing"].includes(cur.status)) return undefined;'), "the withdrawal claim contract is unchanged");
  assert.ok(wd.includes("applyPayoutToStats(cur, id"), "the claim-winner aggregate increment is unchanged");
  const ep = read("../api/_src/wallet/payout-stats.ts");
  assert.ok(ep.includes("publicView(node)") && ep.includes("STATS_TTL_MS = 30_000"), "the public endpoint and its cache are unchanged");
});
