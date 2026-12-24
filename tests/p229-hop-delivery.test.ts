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

test("P229 ROOT CAUSE FIX — the continuation holds the invocation open with a capped race", () => {
  const cron = read("../api/_src/trading/cron.ts");
  const fn = cron.indexOf("export async function runTradingCron");
  const cont = cron.indexOf("if (chain?.baseUrl) {", fn);
  const race = cron.indexOf("await Promise.race([", cont);
  const hop = cron.indexOf("fireChainHop(chain.baseUrl, process.env.CRON_SECRET)", race);
  const hold = cron.indexOf("setTimeout(r, 2500)", race);
  assert.ok(cont > -1 && race > cont && hop > race && hold > race, "the hop dispatch is raced against a 2500ms hold");
  assert.ok(cron.indexOf("await fireChainHop(", fn) === -1, "no bare await of the hop inside the pass (no recursive stack)");
  assert.ok(cron.indexOf("void fireChainHop(", fn) === -1, "no detached dispatch either (the P229 freeze failure)");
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
  const ac = read("../api/_src/alerts-cron.ts");
  assert.ok(ac.includes("runTradingCron(60_000, { baseUrl: `${proto}://${host}` })"), "the floor passes the chain baseUrl");
  const v = JSON.parse(read("../vercel.json")) as { crons?: { path: string; schedule: string }[] };
  assert.deepEqual(v.crons?.map((c) => c.schedule), ["0 6 * * *", "0 18 * * *"], "two daily floors, Hobby 2/2");
});
