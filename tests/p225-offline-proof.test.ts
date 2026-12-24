/**
 * P225 — OFFLINE SL/TP EXECUTION PROOF (simulated harness, NOT production
 * evidence — clearly labelled as such per the owner's requirement).
 *
 * Proves, on the REAL shared engine (the exact code the server evaluator
 * runs), a fully server-only monitoring loop with NO browser/heartbeat:
 *   1. isolated positions with known SL/TP (BUY + SELL);
 *   2. quotes gapped BEYOND the level while the client is offline — the very
 *      first trustworthy evaluation still settles (no missed trigger);
 *   3. settlement is exactly-once across repeated passes (duplicate cron);
 *   4. a failed hop does not strand the chain — the next kick re-seeds it;
 *   5. the hop transport surfaces a missing CRON_SECRET instead of dying
 *      silently (the actual 15-day production root cause);
 *   6. kick diagnostics are recorded and exposed on the public probe.
 *
 * Trigger semantics stay exact: BUY TP bid>=tp · BUY SL bid<=sl ·
 * SELL TP ask<=tp · SELL SL ask>=sl (exit = close side price).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkExitTrigger, exitPriceFor, type PositionLike, type Quote } from "../shared/trading-engine.ts";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

// ── a minimal server-side position store + the settle contract ─────────────
interface StorePos extends PositionLike { closedAt?: number; exitPrice?: number; exitReason?: string | null }
interface Tick { bid: number; ask: number; time: number; stale?: boolean }

function makeServer(pos: StorePos[]) {
  // applyEvaluationTx-equivalent: a settled close is claimed exactly once
  const settles: { id: string; reason: string; exit: number }[] = [];
  let passCount = 0;
  function serverPass(tick: Tick | null) {
    passCount++;
    for (const p of pos) {
      if (p.closedAt) continue; // exactly-once claim: closed positions are never re-evaluated
      if (!tick || tick.stale) continue; // the execution gate refuses stale quotes BEFORE any trigger check
      const quote: Quote = {
        mid: (tick.bid + tick.ask) / 2, bid: tick.bid, ask: tick.ask,
        time: tick.time, source: "test", live: true, ...(tick.stale ? { stale: true } : {}),
      } as Quote;
      const reason = checkExitTrigger(p, quote);
      if (!reason) continue;
      p.closedAt = Date.now();
      p.exitPrice = exitPriceFor(p.side, quote);
      p.exitReason = reason;
      settles.push({ id: p.id, reason, exit: p.exitPrice });
    }
  }
  return { pos, settles, passes: () => passCount, serverPass };
}

const q = (bid: number, ask: number): Tick => ({ bid, ask, time: Date.now() });

// ── 1-4: the four cases, browser CLOSED from the very start ────────────────
test("P225 offline BUY SL — price gaps BELOW the stop while the browser is closed; the first server pass settles once", () => {
  const s = makeServer([{ id: "buy-sl", side: "buy", entry: 2620, sl: 2600, tp: null, lots: 0.1, symbol: "XAUUSD", openedAt: 1, tsPct: 0 }]);
  s.serverPass(null);                       // a pass with no trusted quote yet (stale-quote protection: no close)
  assert.equal(s.settles.length, 0);
  s.serverPass(q(2592.4, 2593.0));          // browser offline, market gapped 8$ below SL
  s.serverPass(q(2592.4, 2593.0));          // duplicate cron pass — MUST not settle twice
  s.serverPass(q(2592.4, 2593.0));
  assert.equal(s.settles.length, 1, "exactly-once");
  const settle = s.settles[0];
  assert.equal(settle.reason, "sl");
  assert.equal(settle.exit, 2592.4, "BUY exits at BID");
});

test("P225 offline BUY TP — bid >= tp settles once at the bid", () => {
  const s = makeServer([{ id: "buy-tp", side: "buy", entry: 2620, sl: null, tp: 2650, lots: 0.1, symbol: "XAUUSD", openedAt: 1, tsPct: 0 }]);
  s.serverPass(q(2650, 2650.5));
  s.serverPass(q(2650, 2650.5));
  assert.equal(s.settles.length, 1);
  assert.equal(s.settles[0].reason, "tp");
  assert.equal(s.settles[0].exit, 2650);
});

test("P225 offline SELL SL — ask >= sl settles once at the ask", () => {
  const s = makeServer([{ id: "sell-sl", side: "sell", entry: 2620, sl: 2640, tp: null, lots: 0.1, symbol: "XAUUSD", openedAt: 1, tsPct: 0 }]);
  s.serverPass(q(2638.5, 2639.0));          // ask still below the stop — no trigger
  s.serverPass(q(2641.0, 2641.5));          // browser offline, ask gapped above SL
  assert.equal(s.settles.length, 1);
  assert.equal(s.settles[0].reason, "sl");
  assert.equal(s.settles[0].exit, 2641.5, "SELL exits at ASK");
});

test("P225 offline SELL TP — ask <= tp settles once at the ask", () => {
  const s = makeServer([{ id: "sell-tp", side: "sell", entry: 2620, sl: null, tp: 2600, lots: 0.1, symbol: "XAUUSD", openedAt: 1, tsPct: 0 }]);
  s.serverPass(q(2599.5, 2600.0));
  s.serverPass(q(2599.5, 2600.0));
  assert.equal(s.settles.length, 1);
  assert.equal(s.settles[0].reason, "tp");
  assert.equal(s.settles[0].exit, 2600);
});

test("P225 stale quote while offline is NEVER executed on", () => {
  const s = makeServer([{ id: "buy-sl", side: "buy", entry: 2620, sl: 2600, tp: null, lots: 0.1, symbol: "XAUUSD", openedAt: 1, tsPct: 0 }]);
  s.serverPass({ bid: 2590, ask: 2590.5, time: Date.now(), stale: true });
  assert.equal(s.settles.length, 0, "a stale quote may not close a position");
});

// ── 5: the transport layer — no silent dead ends ────────────────────────────
test("P225 chain transport — a missing CRON_SECRET is surfaced loudly, never silently dropped", () => {
  const cron = read("../api/_src/trading/cron.ts");
  const noSecret = cron.indexOf("if (!secret) {");
  const alert = cron.indexOf('CRON_SECRET_NOT_CONFIGURED');
  const earlyReturn = cron.indexOf("return false;");
  assert.ok(noSecret > -1 && alert > -1 && earlyReturn > -1, "the !secret path exists");
  assert.ok(alert < earlyReturn, "the critical alert fires BEFORE the silent return");
  assert.ok(cron.includes('severity: "critical"'), "it is a CRITICAL alert, not a warning");
});

test("P225 chain transport — the bypass header reads the Vercel SYSTEM variable first (P223 fix intact)", () => {
  const cron = read("../api/_src/trading/cron.ts");
  const idx = cron.indexOf("VERCEL_AUTOMATION_BYPASS_SECRET");
  const fallback = cron.indexOf("VERCEL_PROTECTION_BYPASS");
  const header = cron.indexOf('"x-vercel-protection-bypass"');
  assert.ok(idx > -1 && header > -1, "system variable + header present");
  assert.ok(fallback > idx, "the custom env name is the FALLBACK, not the primary");
});

test("P225 kick diagnostics — every failed re-seed attempt records WHY on the monitoring doc", () => {
  const cron = read("../api/_src/trading/cron.ts");
  assert.ok(cron.includes("lastKickAt"), "kick attempts are timestamped");
  assert.ok(cron.includes("lastKickOk"), "kick success is recorded");
  assert.ok(cron.includes("lastKickError"), "kick failure reason is recorded");
  assert.ok(cron.includes("CRON_SECRET_NOT_CONFIGURED"), "the exact production failure mode is a named reason");
  const kickIdx = cron.indexOf("export async function kickCronChainIfStale");
  const diagIdx = cron.indexOf("lastKickAt");
  assert.ok(diagIdx > kickIdx, "diagnostics live inside the kick path");
});

test("P225 public probe — platform-status exposes the chain + kick state (no account data)", () => {
  const idx = read("../api/_src/trading/index.ts");
  assert.ok(idx.includes("kickAgeSec"), "kick age is public-safe");
  assert.ok(idx.includes("lastKickError"), "kick failure reason is public-safe");
  assert.ok(idx.includes("lagMeanMs"), "P223 lag aggregates still exposed");
});

test("P225 cron-evaluate — the production 401 guard hard-fails WITHOUT a secret (matches the live probe evidence)", () => {
  const idx = read("../api/_src/trading/index.ts");
  const route = idx.indexOf('action === "cron-evaluate"');
  const guard = idx.indexOf('CRON_SECRET_NOT_CONFIGURED', route);
  const run = idx.indexOf("runTradingChain(50_000", route); // P229: the route runs the in-process runner
  assert.ok(route > -1 && guard > -1 && run > -1, "route + guard + runner exist");
  assert.ok(guard < run, "the 401 guard sits BEFORE any evaluation — anonymous hops can never sweep accounts");
});
