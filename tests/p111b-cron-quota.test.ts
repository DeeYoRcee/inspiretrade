/**
 * P111.2 — the daily maintenance floor can no longer be triggered by an open
 * GET: every stray ping used to run the FULL trading sweep + alert evaluation,
 * burning minutes of Firestore reads until the 300s function timeout, which
 * exhausted the free quota (8 RESOURCE_EXHAUSTED) and made every user read
 * (accounts, challenges, evaluate) 5xx.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("P111.2 alerts-cron: the heavy floor runs only for the real scheduler or an authed caller", () => {
  const c = read("../api/_src/alerts-cron.ts");
  assert.ok(c.includes('req.headers["x-vercel-cron"] === "1"'), "Vercel scheduler marker honored");
  assert.ok(c.includes('skipped: "cron-only"'), "stray GETs get a cheap no-op");
  const gate = c.indexOf('const isScheduler');
  const heavy = c.indexOf("runTradingChain("); // P229: the floor now runs the in-process runner
  assert.ok(gate > -1 && heavy > -1 && gate < heavy, "the gate sits BEFORE any heavy work");
  assert.ok(c.includes('error: "UNAUTHORIZED"'), "secret mismatch still 401s");
});

test("P111.2 trading cron: quota exhaustion aborts the pass immediately", () => {
  const c = read("../api/_src/trading/cron.ts");
  assert.ok(c.includes("RESOURCE_EXHAUSTED"), "quota code detected");
  assert.ok(c.includes("quota exhausted — trading sweep aborted"), "pass aborts instead of grinding");
});
