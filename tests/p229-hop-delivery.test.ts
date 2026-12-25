/**
 * P229 — HOP DELIVERY: the continuation fetch must REACH the edge before the
 * parent invocation freezes.
 *
 * ROOT CAUSE (production, 12:34:21→12:34:25 UTC): the P227 `void` dispatch
 * detached the continuation fetch from the invocation lifecycle. The kick
 * path works because the evaluate route AWAITS fireChainHop — the invocation
 * stays alive until the child responds. The continuation's void fetch was
 * abandoned mid-flight the moment the parent returned: production showed
 * kick 12:34:21 → pass write 12:34:24 (lease released, nextHopAt 0, gate
 * open) → awaited kick hop 200 OK recorded 12:34:25 → then NOTHING for 18+
 * minutes (no pass, no hop record, no error record). Gate open + a free
 * lease rule out the busy/idle skips: child #2 never arrived.
 *
 * THE FIX: the continuation holds the invocation open with a capped race
 * (Promise.race with a 2500ms hold) — the request is DELIVERED within the
 * window while the await never spans the child's full response (no
 * recursive stack, P227's fix preserved). fireChainHop records the DISPATCH
 * the moment the request is issued, so a dropped dispatch is visible
 * (dispatch recorded + ageSec not resetting = delivery failure) instead of
 * invisible.
 *
 * These are structural tests — they do NOT prove production behavior; the
 * live proof is the next seeded chain on platform-status.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("P229 ROOT CAUSE FIX — the chain is the in-process runner, wired into both seed paths", () => {
  const cron = read("../api/_src/trading/cron.ts");
  assert.ok(cron.includes("export async function runTradingChain"), "the runner exists");
  assert.ok(!cron.slice(cron.indexOf("export async function runTradingCron"), cron.indexOf("export async function runTradingChain")).includes("fireChainHop"), "no HTTP self-hop in a pass");
  const idx = read("../api/_src/trading/index.ts");
  const route = idx.indexOf('action === "cron-evaluate"');
  const wired = idx.indexOf("await runTradingChain(50_000, passes);", route);
  const cap = idx.indexOf("Math.min(10, Math.floor(asked))", route);
  const def = idx.indexOf("?.passes) || 3;", route);
  assert.ok(route > -1 && wired > route && cap > route && def > route, "cron-evaluate runs the runner; the kick hang is capped (3 passes default, 10 max — under the 15s client timeout)");
  const ac = read("../api/_src/alerts-cron.ts");
  assert.ok(ac.includes("await runTradingChain(55_000, 10);"), "the floor runs the full runner in-process");
});

test("P229 — the dispatch is recorded the moment the request is issued, before its response", () => {
  const cron = read("../api/_src/trading/cron.ts");
  const fn = cron.indexOf("async function fireChainHop");
  const fetchStart = cron.indexOf("const fetching = fetch(", fn);
  const dispatch = cron.indexOf("lastHopDispatched: true", fn);
  const response = cron.indexOf("const res = await fetching;", fn);
  assert.ok(fetchStart > -1 && dispatch > fetchStart && response > dispatch, "fetch issued → dispatch record → then await the response");
});

test("P229 — the public probe shows dispatch vs execution separately", () => {
  const idx = read("../api/_src/trading/index.ts");
  assert.ok(idx.includes("lastHopDispatched"), "dispatch visibility on platform-status");
});

test("P229 — preservation: gate, lease, busy skip and the 90s lease are untouched", () => {
  const cron = read("../api/_src/trading/cron.ts");
  assert.ok(cron.includes('skipped: "idle-backoff"'), "P141 idle pacing preserved");
  assert.ok(cron.includes("export const LEASE_MS = 90_000;"), "lease window unchanged");
  assert.ok(cron.includes('skipped: "busy"'), "racing-hop dedupe preserved");
  assert.ok(cron.includes("cur?.runningUntil && cur.runningUntil > started"), "stale-lease takeover check unchanged");
  const gate = cron.indexOf("pre?.nextHopAt && pre.nextHopAt > Date.now()");
  const lease = cron.indexOf("runTransaction", gate);
  assert.ok(gate > -1 && lease > gate, "the gate still sits before the lease");
});

test("P229 — transport truth is still recorded when the response arrives inside the window", () => {
  const cron = read("../api/_src/trading/cron.ts");
  assert.ok(cron.includes('"network-error"'), "network failures stay named");
  assert.ok(cron.includes("lastHopOk: ok"), "response outcome still recorded");
  assert.ok(cron.includes("Bearer ${secret}"), "the hop stays authenticated");
  assert.ok(cron.includes("x-vercel-protection-bypass"), "the bypass header preserved");
});

test("P229 — the floor still seeds the chain (P228) and the schedule is intact", () => {
  const v = JSON.parse(read("../vercel.json")) as { crons?: { path: string; schedule: string }[]; functions?: Record<string, { maxDuration?: number }> };
  // P238/P239 — the plan accepted the minute-level cron (deployed 2026-12-24
  // 19:31 GMT, production-verified: schedulerVia "vercel-cron/1.0" ticks every
  // minute), so the cron set is now the two daily floors + the SL/TP monitor.
  assert.deepEqual(
    v.crons?.map((c) => c.schedule),
    ["0 6 * * *", "0 18 * * *", "*/2 * * * *"],
    "two daily floors + the 2-minute SL/TP monitoring cron (P238 minute-level throttled to */2 by the P239 quota incident)",
  );
  const cronEntry = v.crons?.find((c) => c.schedule === "*/2 * * * *");
  assert.equal(cronEntry?.path, "/api/cron-trading", "the minute cron targets the guarded SL/TP endpoint");
  assert.equal(v.functions?.["api/alerts-cron.js"]?.maxDuration, 60, "the floor invocation can host the full 55s runner");
});
