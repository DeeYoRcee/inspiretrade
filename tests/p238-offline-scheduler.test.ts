/**
 * P238 — PART A: OFFLINE SL/TP EXECUTION REPAIR.
 *
 * Production failure under repair: with every user offline, SL/TP was only
 * evaluated twice a day (the Vercel Hobby daily floors) and nobody-online
 * periods had NO minute-level driver — the browser-independent scheduler
 * connection documented in the code since Phase 62 was never wired up.
 *
 * This suite locks the REPAIR in place:
 *  1. the /api/cron-trading rewrite to the CRON_SECRET-guarded
 *     cron-evaluate endpoint exists (Vercel cron natively sends the secret);
 *  2. the guard is real: no secret in production ⇒ 401
 *     CRON_SECRET_NOT_CONFIGURED, wrong bearer ⇒ 401 UNAUTHORIZED,
 *     comparison is constant-time;
 *  3. every authenticated scheduler hit stamps lastSchedulerHit on the
 *     tradingCron monitor doc — Vercel cron floor (alerts-cron) and any
 *     external minute scheduler (cron-evaluate) — and the PUBLIC
 *     platform-status probe exposes schedulerAgeSec/schedulerVia, so
 *     "monitoring ran without a browser" is independently verifiable;
 *  4. the least-expensive external scheduler (GitHub Actions, free plan
 *     minutes) ships wired to a 5-minute schedule with a graceful skip until the owner adds
 *     the CRON_SECRET repo secret — never a fake "continuous" claim;
 *  5. trigger-vs-execution honesty: an automated SL/TP close now records
 *     the trigger LEVEL (sl/tp) next to the fill price (exit) on the trade
 *     doc, so an offline-gap close at current price is auditable instead
 *     of silently pretending the trigger price filled.
 *
 * LONG/SHORT inclusive boundary behavior is already covered deterministically
 * by tests/p204-tpsl-close.test.ts (BUY on bid, SELL on ask, SL priority) —
 * asserted here at the suite level to prove it still runs.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("P238 §1 — the browser-independent scheduler endpoint is wired", () => {
  const cfg = JSON.parse(read("../vercel.json"));
  const rw = (cfg.rewrites || []).find((r: any) => r.source === "/api/cron-trading");
  assert.ok(rw, "the /api/cron-trading rewrite exists");
  assert.equal(rw.destination, "/api/trading?action=cron-evaluate", "rewrite targets cron-evaluate");
});

test("P238 §2 — cron-evaluate stays secret-guarded (constant-time)", () => {
  const s = read("../api/_src/trading/index.ts");
  assert.ok(s.includes('error: "CRON_SECRET_NOT_CONFIGURED"'), "unset secret hard-fails in production");
  assert.ok(s.includes('error: "UNAUTHORIZED"'), "wrong bearer is refused");
  assert.ok(s.includes("safeSecretCompare(got, secret)"), "constant-time comparison");
});

test("P238 §3 — every scheduler hit stamps lastSchedulerHit (verifiable, not claimed)", () => {
  const idx = read("../api/_src/trading/index.ts");
  assert.ok(idx.includes("lastSchedulerHit"), "cron-evaluate stamps the monitor doc");
  assert.ok(idx.includes("schedulerAgeSec"), "platform-status exposes the scheduler age");
  assert.ok(idx.includes("schedulerVia"), "platform-status exposes the scheduler identity");
  const floor = read("../api/_src/alerts-cron.ts");
  assert.ok(floor.includes('via: "floor-alerts-cron"'), "the daily Vercel floor stamps itself too");
});

test("P238 §4 — the external scheduler is the free GHA workflow (honest cadence)", () => {
  const wf = read("../.github/workflows/cron-trading.yml");
  assert.ok(wf.includes('cron: "*/5 * * * *"'), "5-minute schedule (GHA drift documented in the header)");
  assert.ok(wf.includes("secrets.CRON_SECRET"), "authenticates with the repo secret — same guard as Vercel cron");
  assert.ok(wf.includes("exit 0"), "skips GREEN while the owner has not added the secret (no fake runs)");
  assert.ok(wf.includes("OWNER SETUP"), "the one-time owner setup steps are in the file");
  // Cron honesty (updated P239): the two floors stay daily; the SL/TP
  // monitor runs at minute level — the plan ACCEPTED it (deploy verified)
  // and its Firestore footprint is capped by the accounts-sweep stagger
  // (p239 §8), the P111 quota failure mode being the proven constraint.
  const cfg = JSON.parse(read("../vercel.json"));
  const floors = (cfg.crons as any[]).filter((c) => c.path === "/api/alerts-cron");
  assert.equal(floors.length, 2, "two daily floors remain");
  for (const c of floors) {
    assert.ok(/^0 \d+ \* \* \*$/.test(c.schedule), `floors stay daily: ${c.schedule}`);
  }
  const minute = (cfg.crons as any[]).find((c) => c.path === "/api/cron-trading");
  assert.ok(minute, "the SL/TP monitor cron exists");
  assert.equal(minute.schedule, "*/2 * * * *", "2-minute cadence — the sustainable ceiling on the free Firestore quota (P239 quota incident: minute-level ground the daily quota into RESOURCE_EXHAUSTED overnight; kicks still drive full-speed chains while any user is online)");
});

test("P238 §5 — SL/TP trade docs record trigger LEVEL next to fill price", () => {
  const s = read("../api/_src/trading/store.ts");
  assert.ok(/sl\?: number \| null; tp\?: number \| null;/.test(s), "CloseOutcome carries sl/tp metadata");
  assert.ok(s.includes("sl: pos.sl ?? null, tp: pos.tp ?? null"), "the automated close outcome records the trigger level");
  // the fill price (`exit`) and the trigger latency (`trigger`) ride the same
  // doc — trigger-vs-execution difference is auditable per trade
  assert.ok(s.includes("detectionLagMs"), "P222 trigger latency still recorded");
});

test("P238 §6 — exactly-once settlement invariants untouched (structural)", () => {
  const s = read("../api/_src/trading/store.ts");
  // the close remains ONE Firestore transaction: trade doc + balance + position delete
  const closeIdx = s.indexOf("for (const { pos, exit, reason } of toClose) {");
  const chunk = s.slice(closeIdx, closeIdx + 2000);
  assert.ok(chunk.includes("recordClose("), "trade doc written via recordClose");
  assert.ok(chunk.includes("tx.delete(posCol(uid, aid).doc(pos.id))"), "position deleted in the SAME tx");
  assert.ok(chunk.includes("state.account.balance"), "balance update in the SAME tx");
});

test("P238 §7 — LONG/SHORT deterministic trigger suite still active", () => {
  const p204 = read("./p204-tpsl-close.test.ts");
  assert.ok(p204.includes('checkExitTrigger(buy as any, quote(1989, 1991)), "sl"'), "BUY SL inclusive on bid");
  assert.ok(p204.includes('checkExitTrigger(sell as any, quote(2009, 2011)), "sl"'), "SELL SL inclusive on ask");
  assert.ok(p204.includes('"SELL TP on ask ≤ tp"'), "SELL TP inclusive on ask");
});
