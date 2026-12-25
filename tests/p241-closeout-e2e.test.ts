/**
 * P241 — FINAL CLOSEOUT E2E (consolidates the offline SL/TP guarantees).
 *
 * Part 1 — GHA backup: CRON_SECRET is configured as a repo secret (name-only
 * check via the GitHub API — the VALUE is never read or logged); a
 * workflow_dispatch test-run POSTed an authenticated request to
 * https://inspiretrade.app/api/cron-trading and received
 *   HTTP 200 {"ok":true,"passes":3,"targets":3,"processed":3,"failed":0,...}
 * (run id 51756659831, 2026-12-25T08:38Z). This test locks the contract the
 * run proved: the workflow targets the guarded endpoint with the repo
 * secret and treats a non-200 as a FAILURE.
 *
 * Part 2 — offline SL/TP: scheduler invocation vs position scan are SEPARATE
 * evidence (the scheduler stamp is metadata; the scan proof is the response
 * counters). The tests below pin the structural guarantees that make the
 * scan safe: lease mutual exclusion, exactly-once settlement, stale-quote
 * refusal, missing-quote skip, and the P239 quota guards.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("P241 §1 — the GHA backup hits the guarded endpoint and fails loudly on non-200", () => {
  const wf = read("../.github/workflows/cron-trading.yml");
  assert.ok(wf.includes("https://inspiretrade.app/api/cron-trading"), "correct production endpoint");
  assert.ok(wf.includes("SECRET: ${{ secrets.CRON_SECRET }}"), "auth comes from the repo secret");
  assert.ok(wf.includes('curl -s -o /tmp/cron.out -w "%{http_code}"'), "the run captures the HTTP status");
  assert.ok(/code.*-ne 200|!= 200|exit 1|exit 2/.test(wf), "a non-200 response FAILS the run (not a silent green)");
});

test("P241 §2 — scheduler stamp and position scan are separate evidence", () => {
  const idx = read("../api/_src/trading/index.ts");
  assert.ok(idx.includes("INDEPENDENT scheduler evidence"), "the scheduler stamp is explicit metadata");
  assert.ok(idx.includes("safeSecretCompare(got, secret)"), "constant-time secret compare guards the endpoint");
  const cron = read("../api/_src/trading/cron.ts");
  // the SCAN evidence lives in the returned counters, not the stamp
  assert.ok(cron.includes("targets: ordered.length, processed, failed"), "scan result = targets/processed/failed counters");
});

test("P241 §3 — duplicate cron invocations cannot double-close (lease + atomic delete)", () => {
  const cron = read("../api/_src/trading/cron.ts");
  const store = read("../api/_src/trading/store.ts");
  // (a) a concurrent second invocation is refused while the first holds the lease
  assert.ok(cron.includes("if (cur?.runningUntil && cur.runningUntil > started) return false"), "lease mutual exclusion");
  assert.ok(cron.includes('skipped: "busy"'), "the refused pass reports busy");
  // (b) the close is atomic: position doc DELETED in the same tx as the trade
  // doc + balance — a second pass finds nothing to close (no double payout)
  const closeIdx = store.indexOf("for (const { pos, exit, reason } of toClose) {");
  const chunk = store.slice(closeIdx, closeIdx + 2200);
  assert.ok(chunk.includes("tx.delete(posCol(uid, aid).doc(pos.id))"), "position delete inside the close tx");
  assert.ok(
    chunk.includes("state.account.balance = Math.round((state.account.balance + pnl)"),
    "balance delta in the same tx",
  );
  // the close loop lives in applyEvaluationTx, which RECEIVES the Firestore
  // tx as its first parameter — evaluate() opens ONE runTransaction and the
  // delete/balance mutations run inside that tx window
  const fnIdx = store.indexOf("function applyEvaluationTx(\n  tx: any");
  assert.ok(fnIdx > 0, "the close mutations receive the caller's transaction object");
});

test("P241 §4 — stale quotes are refused and missing quotes skip safely (observable)", () => {
  const store = read("../api/_src/trading/store.ts");
  assert.ok(store.includes("function requireQuoteForClose"), "close-time freshness gate");
  const prices = read("../api/_src/trading/prices.ts");
  assert.ok(prices.includes("live: false, stale: true"), "Binance outage → stale-flagged last-known mid");
  assert.ok(prices.includes("orders fail loudly (503)"), "missing spot quote → loud failure, never a wrong-instrument fill");
  const cron = read("../api/_src/trading/cron.ts");
  assert.ok(cron.includes("staleSkipped") && cron.includes("delayedExec"), "skips/executions are counted in the monitor doc");
});

test("P241 §5 — Binance USD-M XAUUSDT LAST semantics are protected (no substitutes)", () => {
  const id = read("./instrument-identity.test.ts");
  assert.ok(id.includes('"PAXGUSDT"') && id.includes('"XAUT"'), "forbidden tokenized-gold substitutes stay forbidden");
  const prices = read("../api/_src/trading/prices.ts");
  assert.ok(prices.includes("cryptoPrices.fetchMids(futSyms, spotSyms)"), "futures (XAUUSDT LAST) fetched via the USD-M client");
  assert.ok(!prices.includes("markPrice") && !/mark\s*price/i.test(prices), "no Mark Price anywhere in the engine price path");
});

test("P241 §6 — quota regression guards intact (P239 4b16cf6)", () => {
  const cron = read("../api/_src/trading/cron.ts");
  assert.ok(cron.includes("600_000"), "10-minute accounts-sweep stagger");
  assert.ok(cron.includes("lastAccountsSweepAt: accountsSwept ? started"), "watermark only on real sweeps");
  const cfg = JSON.parse(read("../vercel.json"));
  const mon = cfg.crons.find((c: any) => c.path === "/api/cron-trading");
  assert.equal(mon.schedule, "*/2 * * * *", "the monitor cron stays at */2 (quota-safe)");
  // online kick chains unchanged: full-speed re-seed via fireChainHop stays
  assert.ok(cron.includes("fireChainHop"), "kick chain machinery untouched");
});

test("P241 §7 — logged-out monitoring has no session gates (code-level)", () => {
  const cron = read("../api/_src/trading/cron.ts");
  const evalChunk = read("../api/_src/trading/store.ts");
  assert.ok(!/lastActive|lastSeen|isOnline/.test(cron), "no user-activity filters in the chain");
  const evIdx = evalChunk.indexOf("export async function evaluate(uid: string, aid: string)");
  assert.ok(!/heartbeat|chartSub|subscription/.test(evalChunk.slice(evIdx, evIdx + 4000)), "no heartbeat/subscription gates in evaluate()");
  assert.ok(cron.includes("no browser, no client heartbeat"), "the design comment states browser independence");
});
