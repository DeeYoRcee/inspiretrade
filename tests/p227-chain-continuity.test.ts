/**
 * P227 — CRON CHAIN CONTINUITY: the autonomous-hop root cause and its fix.
 *
 * ROOT CAUSE (production-observed): runTradingCron AWAITED its continuation
 * hop at the end of every pass, so each cron-evaluate invocation recursively
 * awaited the NEXT full pass inside its own function budget. The nested
 * stack grew one level per pass until the outermost invocation hit Vercel's
 * maxDuration (60s, vercel.json) and the ENTIRE chain unwound — the chain
 * died roughly every minute with `processed` frozen at the last completed
 * pass (3) and ageSec growing until a kick/floor re-seeded it.
 *
 * THE FIX: the continuation hop is fired WITHOUT awaiting its response — it
 * leaves the runtime as an independent request with its own 60s budget, so
 * the chain is a sequence of independent invocations, not a nested stack.
 * Everything safety-critical is preserved and re-asserted here: the idle
 * backoff gate (P141 quota pacing), the platform-wide lease (exactly one
 * pass), the busy-skip dedupe for racing hops, the secret guard, and the
 * bypass header. Hop diagnostics (lastHop*) now separate TRANSPORT outcomes
 * from PASS outcomes (ageSec/processed/failed).
 *
 * These are unit/structural tests — they do NOT prove production behavior;
 * the live proof is reported separately (platform-status watch).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("P227→P229 — runTradingCron NEVER re-invokes itself over HTTP (all three self-chain failure modes retired)", () => {
  const cron = read("../api/_src/trading/cron.ts");
  const fn = cron.indexOf("export async function runTradingCron");
  const body = cron.slice(fn, cron.indexOf("export async function runTradingChain"));
  assert.ok(!body.includes("fireChainHop"), "no HTTP self-hop inside a pass (P227 stack / P229 freeze / P229.2 disconnect-cancel all retired)");
  assert.ok(cron.indexOf("NO HTTP SELF-HOP HERE", fn) > -1, "the rationale is documented at the removal site");
  const runner = cron.indexOf("export async function runTradingChain");
  assert.ok(runner > fn, "the in-process runner is the chain mechanism");
});

test("P229 — the runner drives passes in-process (single invocation, no freeze risk)", () => {
  const cron = read("../api/_src/trading/cron.ts");
  const runner = cron.indexOf("export async function runTradingChain");
  const loop = cron.indexOf("while (passes < maxPasses)", runner);
  const call = cron.indexOf("last = await runTradingCron(Math.min(45_000, left));", runner);
  const breakSkip = cron.indexOf("if (last.skipped) break;", runner);
  const breakIdle = cron.indexOf("if (last.processed + last.failed === 0) break;", runner);
  assert.ok(runner > -1 && loop > runner && call > loop && breakSkip > call && breakIdle > breakSkip, "bounded loop: budget + pass cap, stops on skip and idle");
});

test("P227 — hop TRANSPORT outcomes are recorded separately from pass outcomes", () => {
  const cron = read("../api/_src/trading/cron.ts");
  assert.ok(cron.includes("lastHopAt"), "every hop is timestamped");
  assert.ok(cron.includes("lastHopOk"), "transport success recorded");
  assert.ok(cron.includes("lastHopError"), "transport failure reason recorded");
  assert.ok(cron.includes('"network-error"'), "network failures are NAMED, not silent");
  const fn = cron.indexOf("async function fireChainHop");
  const diag = cron.indexOf("lastHopAt", fn);
  const tail = cron.indexOf("return ok;", fn);
  assert.ok(diag > -1 && tail > diag, "the diagnostics write sits inside fireChainHop before its return");
});

test("P227 — the public probe separates pacing (resting) from death (dead)", () => {
  const idx = read("../api/_src/trading/index.ts");
  assert.ok(idx.includes("nextHopInSec"), "idle-backoff rest is visible (nextHopInSec > 0 = intentionally paused)");
  assert.ok(idx.includes("idleStreak"), "the backoff streak is visible");
  assert.ok(idx.includes("lastHopAgeSec") && idx.includes("lastHopOk") && idx.includes("lastHopError"), "continuation-hop transport is visible");
});

test("P227 — preservation: the idle-backoff gate, the lease, and the secret guard are untouched", () => {
  const cron = read("../api/_src/trading/cron.ts");
  assert.ok(cron.includes('skipped: "idle-backoff"'), "P141 idle pacing preserved");
  assert.ok(cron.includes("RESOURCE_EXHAUSTED"), "quota abort preserved");
  assert.ok(cron.includes("if (cur?.runningUntil && cur.runningUntil > started) return false;"), "the platform-wide lease preserved (one pass at a time)");
  const gate = cron.indexOf("pre?.nextHopAt && pre.nextHopAt > Date.now()");
  const lease = cron.indexOf("const leased = await dbx.runTransaction", gate);
  assert.ok(gate > -1 && lease > gate, "the gate still sits BEFORE the lease");
  assert.ok(cron.includes("CRON_SECRET_NOT_CONFIGURED"), "the missing-secret alert preserved");
  assert.ok(cron.includes("x-vercel-protection-bypass"), "the bypass header preserved");
  assert.ok(cron.includes("Bearer ${secret}"), "the hop stays authenticated");
});

test("P227 — function budget unchanged (maxDuration 60s stays configured for /api/trading)", () => {
  const v = JSON.parse(read("../vercel.json")) as { functions?: Record<string, { maxDuration?: number }> };
  assert.equal(v.functions?.["api/trading.js"]?.maxDuration, 60, "the per-invocation budget is untouched — the fix decouples the chain, not the limit");
});

test("P227 — kick diagnostics still gate on the 30s throttle and record the kick transport", () => {
  const cron = read("../api/_src/trading/cron.ts");
  const kick = cron.indexOf("export async function kickCronChainIfStale");
  const throttle = cron.indexOf("now - lastKickCheck < 30_000", kick);
  const diag = cron.indexOf("lastKickOk", kick);
  assert.ok(kick > -1 && throttle > kick && diag > kick, "the kick path keeps its throttle + transport diagnostics");
});

test("P227 — settlement exactly-once surfaces are untouched (trade doc id + deterministic rows)", () => {
  const store = read("../api/_src/trading/store.ts");
  assert.ok(store.includes("sltp_${tradeId}"), "the P226 SL/TP notification id still derives from the trade doc id");
  const core = read("../api/_src/lib/partner-core.ts");
  assert.ok(core.includes("commissionKey"), "commission idempotency untouched");
  const cron = read("../api/_src/trading/cron.ts");
  assert.ok(cron.includes("void import(\"../lib/spot-recorder\")"), "the recorder still rides every hop");
});
