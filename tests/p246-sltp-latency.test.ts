/**
 * P246 — SL/TP execution latency regression suite.
 *
 * AUDIT CONCLUSION (code evidence): detection cadence was the latency root.
 * The 2-minute cron + in-process chain (P229/P241) exited the moment a pass found
 * nothing to do, so an SL/TP that formed just after a pass waited for the
 * next cron kick — up to ~2 minutes on a quiet platform. Quote staleness was
 * NOT the driver (EXEC_STALE_MS=120s vs a 2s TrueFX / 30s spot cache; the
 * P222/P238 diag + trigger telemetry already measured it live).
 *
 * FIX: an in-process SL/TP WATCH TAIL uses the remaining invocation budget:
 * the positions sweep captures every open SL/TP (same snapshot — zero extra
 * Firestore reads), then ~1.5s quote ticks pre-detect crossings with a
 * SUPERSET of the engine's conditions and fire the authoritative
 * store.evaluate. Exactly-once settlement, stale-quote rejection, lease
 * protection and the P239/P241 quota architecture are untouched; no new
 * cron, no extra all-account sweeps, no artificial sleeps in the engine.
 *
 * Required-case mapping (P246 §6): 1-4 trigger semantics per side (pure),
 * 5 crossing continuation, 7 stale quote skip, 8 duplicate protection
 * (evaluated groups drop), 9/10 lease + reason classification (P245 suite),
 * 11-17 the transactional engine's own guarantees (existing suites), 18 no
 * duplicate balance updates (store transaction).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { sltpTriggered, type WatchSpec, type Quote } from "../shared/trading-engine.ts";

const q = (bid: number, ask: number, mid = (bid + ask) / 2): Quote => ({ bid, ask, mid, time: Date.now(), source: "test", live: true });
const spec = (s: Partial<WatchSpec>): WatchSpec => ({ uid: "u", aid: "a", symbol: "XAUUSD", side: "buy", sl: null, tp: null, ...s });

test("P246 — BUY position TP trigger", () => {
  assert.ok(sltpTriggered([spec({ side: "buy", tp: 2650 })], { XAUUSD: q(2650.4, 2650.8) }));
});
test("P246 — BUY position SL trigger", () => {
  assert.ok(sltpTriggered([spec({ side: "buy", sl: 2600 })], { XAUUSD: q(2599.2, 2599.6) }));
});
test("P246 — SELL position TP trigger", () => {
  assert.ok(sltpTriggered([spec({ side: "sell", tp: 2550 })], { XAUUSD: q(2549.6, 2550.0) }));
});
test("P246 — SELL position SL trigger", () => {
  assert.ok(sltpTriggered([spec({ side: "sell", sl: 2700 })], { XAUUSD: q(2700.9, 2701.3) }));
});
test("P246 — price crosses and keeps moving: still detected", () => {
  assert.ok(sltpTriggered([spec({ side: "buy", tp: 2650 })], { XAUUSD: q(2665, 2665.6) }));
  assert.ok(sltpTriggered([spec({ side: "sell", sl: 2700 })], { XAUUSD: q(2730, 2730.5) }));
});
test("P246 — no valid quote: never triggers (engine skips safely instead)", () => {
  assert.equal(sltpTriggered([spec({ side: "buy", sl: 2600, tp: 2650 })], {}), false);
  assert.equal(sltpTriggered([spec({ side: "buy", sl: 2600, tp: 2650 })], { XAUUSD: q(0, 0, 0) }), false);
});
test("P246 — mid-level crossing between bid/ask still trips the superset check", () => {
  // bid 2649.9 < tp 2650 but mid 2650.25 ≥ tp — the engine may fire on mid;
  // the superset check catches it (one idempotent evaluate, no harm)
  assert.ok(sltpTriggered([spec({ side: "buy", tp: 2650 })], { XAUUSD: q(2649.9, 2650.6) }));
});
test("P246 — structural: capture is free, the tail is bounded, only evaluate settles", () => {
  const cron = readFileSync(new URL("../api/_src/trading/cron.ts", import.meta.url), "utf8");
  assert.ok(cron.includes('if (col === "positions")'), "SL/TP captured from the SAME positions snapshot");
  // P299 (owner) — the tick CAP rose 12 → 26 (~39s coverage per invocation);
  // the DEADLINE guard (budgetMs - 3_000) stays the authoritative bound, so
  // the tail is still bounded inside maxDuration whatever the cap says.
  assert.ok(cron.includes("ticks < 26") && cron.includes("budgetMs - 3_000"), "tail bounded inside maxDuration");
  assert.ok(cron.includes("await store.evaluate(g.uid, g.aid)"), "only the authoritative engine settles");
  assert.ok(!/balance\s*=/.test(cron.split("sltpTriggered")[1] ?? ""), "the tail never touches balances itself");
  assert.ok(cron.includes("setTimeout(r, 1_500)"), "1.5s tick cadence");
  // the 2-minute cron cadence and the P239 stagger stay untouched in vercel.json
  const vercel = readFileSync(new URL("../vercel.json", import.meta.url), "utf8");
  assert.ok(vercel.includes('"*/2 * * * *"'), "primary cron cadence preserved");
});
