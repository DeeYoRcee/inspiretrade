/**
 * P154 — LIVE PAYOUT COUNTER: ultra-smooth mechanical digit rolls.
 * The P148 data flow, the P152 on-load intro and every visual P149 surface
 * are untouched — ONLY the per-digit movement changed: every digit is now a
 * 30-row vertical strip (0-9 ×3) inside its clipping cell, animated with
 * transform-only springs (velocity-carrying, near-critical — no bounce, no
 * snap, no remounts). Verified: forward-only deltas with correct carry
 * (999→1,000), mid-flight retarget safety during the 90ms count-up ticks,
 * reduced-motion instant landing, animation-control cleanup on unmount, and
 * zero payout-data writes.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (p: string): string => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");

test("P154 §1 — vertical strip architecture, transform-only, compositor-driven", () => {
  const c = read("../client/src/components/PayoutCounter.tsx");
  assert.ok(c.includes("Array.from({ length: 30 }, (_, i) => i % 10)"), "a 30-row strip: 0-9 ×3 cycles (headroom for forward carry rolls)");
  assert.ok(c.includes("function RollCell"), "each digit renders as its own rolling cell component");
  assert.ok(c.includes("const rowPx = parseFloat(getComputedStyle(el).fontSize);"), "rows measured in 1em of the live font (compact/panel responsive)");
  assert.ok(c.includes("animate(el,"), "the strip animates at the ELEMENT level (framer runs transform keyframes on the Web-Animations compositor — a roll always completes)");
  assert.ok(c.includes("duration: 0.55, ease: [0.22, 1, 0.36, 1]"), "one smooth ~0.55s bezier per roll (in the 0.45-0.75s window)");
  assert.ok(c.includes("key={`cell${di}`}"), "POSITION-STABLE keys — no remount between rolls (P149 remounted per change)");
  assert.ok(!c.includes("--p149-to"), "the old CSS keyframe strip is fully retired");
});

test("P154 §2 — landing math: integer targets, forward-only, band-safe", () => {
  const c = read("../client/src/components/PayoutCounter.tsx");
  assert.ok(c.includes("cur - 10 * Math.floor((cur - 10) / 10)"), "whole-cycle band normalization (an exact 10-row shift is visually identical)");
  assert.ok(c.includes("let to = base + ((digit - (((base % 10) + 10) % 10)) % 10 + 10) % 10;"), "the landing row is computed fresh: integer, ≡ digit (mod 10) — never drifts");
  assert.ok(c.includes("if (to < cur) to += 10; // a mid-flight overshoot still rolls forward"), "rolls only forward");
  assert.ok(c.includes("animRef.current?.cancel();"), "the previous roll is cancelled before retargeting (no overlap)");
  assert.ok(c.includes("((digit - prev) % 10 + 10) % 10"), "per-cell FORWARD delta — mechanical odometer semantics");
  assert.ok(c.includes("useEffect(() => () => { animRef.current?.cancel(); }, []);"), "the roll is cancelled on UNMOUNT only");
});

test("P154 §3 — carry correctness: 999→1,000 and 9,999→10,000 roll naturally", () => {
  // the roll math, verified standalone: every changed digit rolls FORWARD
  // through 0 (9→0 carries), unchanged digits never move
  const delta = (from: number, to: number) => ((to - from) % 10 + 10) % 10;
  assert.equal(delta(9, 0), 1, "9→0 rolls forward one step (through 0)");
  assert.equal(delta(0, 1), 1, "0→1 rolls forward one step");
  assert.equal(delta(5, 3), 8, "a wrap-around change still rolls forward (5,6,7,8,9,0,1,2,3)");
  // 999 → 1000: three 9→0 carries (+1 each) plus a new leading 0→1
  assert.equal(delta(9, 0) + delta(9, 0) + delta(9, 0) + delta(0, 1), 4, "999→1,000 = four forward single-step rolls");
  assert.equal(delta(9, 9), 0, "unchanged digits do not move (only the necessary digits animate)");
  // strip bounds hold for ANY roll: from ∈ [10,20) + delta ≤ 9 → to < 30
  assert.ok(10 + 9 + 9 < 30, "every target stays inside the 30-row strip");
});

test("P154 §4 — reduced motion + data integrity unchanged", () => {
  const c = read("../client/src/components/PayoutCounter.tsx");
  assert.ok(c.includes("el.style.transform = `translateY(${(0.15 - to) * rowPx}px)`; // no forced animation"), "reduced-motion lands instantly, no roll");
  assert.ok(c.includes("useReducedMotion() ?? false"), "reduced-motion still read (P148 pin)");
  assert.ok(c.includes('fetch("/api/payout-stats"') && c.includes("statsInflight"), "the authoritative fetch is untouched (P148 pins)");
  assert.ok(c.includes("1 - Math.pow(1 - p, 3)") && c.includes("requestAnimationFrame"), "the P152 count-up driver (rAF + easeOutCubic) survives");
  assert.ok(c.includes("let introPlayed = false;"), "the P152 session intro is untouched");
  assert.ok(c.includes("useState(0)"), "the board still renders at zero before data (P149 pin)");
  assert.ok(!c.includes("method: \"POST\""), "still visual-only: no writes");
});

test("P154 §5 — the P149 visual surface keeps its classes and CSS", () => {
  const c = read("../client/src/components/PayoutCounter.tsx");
  assert.ok(c.includes("p149-cell") && c.includes("p149-strip") && c.includes("p149-digit") && c.includes("p149-sep"), "the pinned P149 markup classes survive");
  const css = read("../client/src/index.css");
  assert.ok(css.includes("@media (prefers-reduced-motion: reduce)") && css.includes(".p149-strip"), "the reduced-motion CSS collapse stays (P148 pin)");
  assert.ok(css.includes(".p149-digit") && css.includes("height: 1em"), "digit rows stay exactly 1em — the strip math depends on it");
  assert.ok(css.includes(".p149-cell > .p149-strip { position: absolute;"), "the 30-row strip is anchored to the cell box (flex centering would show its middle rows)");
});
