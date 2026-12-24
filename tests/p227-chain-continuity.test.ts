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

test("P227 ROOT CAUSE FIX — the continuation hop is NOT awaited inside the pass (no recursive stack)", () => {
  const cron = read("../api/_src/trading/cron.ts");
  const fn = cron.indexOf("export async function runTradingCron");
  const continuation = cron.indexOf("if (chain?.baseUrl) {", fn);
  const awaited = cron.indexOf("await fireChainHop(", fn);
  // P229 superseded the bare `void` dispatch with a capped race — the
  // invariant that survives both: the pass never AWAITS the child's full
  // response (no nested stack) and the dispatch is documented in-code.
  const race = cron.indexOf("Promise.race([", continuation);
  assert.ok(continuation > -1, "the continuation block exists");
  assert.ok(race > continuation, "the hop dispatch is raced (P229 delivery hold)");
  assert.ok(awaited === -1 || awaited > cron.indexOf("async function fireChainHop"), "no await inside the pass body");
  const comment = cron.indexOf("ROOT-CAUSE FIX", fn);
  assert.ok(comment > -1 && comment < race, "the rationale is documented at the fix site");
});

test("P227 — the hop fires only AFTER the monitor write released the lease (no pre-release hop)", () => {
  const cron = read("../api/_src/trading/cron.ts");
  const release = cron.indexOf("runningUntil: 0, // lease released", cron.indexOf("export async function runTradingCron"));
  const continuation = cron.indexOf("if (chain?.baseUrl) {", release);
  assert.ok(release > -1 && continuation > release, "the lease is released before the next hop can start");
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
