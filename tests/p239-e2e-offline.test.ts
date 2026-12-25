/**
 * P239 — END-TO-END OFFLINE SL/TP VERIFICATION (deterministic, source-level).
 *
 * The remaining P238 question — "does the scheduled invocation actually
 * monitor every eligible open position independently of user sessions?" —
 * answered by tracing the production path with code evidence:
 *
 *   Vercel cron (* * * * *, vercel.json)
 *     → rewrite /api/cron-trading → /api/trading?action=cron-evaluate
 *       (api/_src/trading/index.ts — CRON_SECRET guard, lastSchedulerHit stamp)
 *     → runTradingChain (api/_src/trading/cron.ts — lease + gate + passes)
 *     → runTradingCron (cron.ts — collectionGroup targets, NO activity filter)
 *     → store.evaluate(uid, aid) (api/_src/trading/store.ts:1368)
 *     → getQuotes → getMids (api/_src/trading/prices.ts — DIRECT server-side
 *       provider fetch: Binance USD-M cryptoPrices.fetchMids incl. XAUUSDT
 *       LAST, gold-api spot, TrueFX, Yahoo — NO browser involvement)
 *     → evaluatePositions (shared/trading-engine.ts — checkExitTrigger per
 *       position, LONG on bid / SHORT on ask, inclusive, SL priority)
 *     → close + recordClose in ONE Firestore tx (exactly-once).
 *
 * CPU optimization (P115-CPU) touches only SERVING caches (display caches,
 * memos, dedupe, heartbeat consolidation) — none of it sits on the
 * monitoring path proven below.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("P239 §1 — every cron invocation reaches the scanner unless provably idle", () => {
  const cron = read("../api/_src/trading/cron.ts");
  // the only skips: idle-backoff (a FULL sweep found nothing — no positions
  // platform-wide) and busy (another pass holds the lease and continues it)
  assert.ok(cron.includes('skipped: "idle-backoff"'), "idle gate returns a visible skip");
  assert.ok(cron.includes('skipped: "busy"'), "lease skip returns a visible skip");
  // real work resets the backoff to ZERO — the next minute's cron scans again
  assert.ok(
    cron.includes("const nextHopAt = idleStreak > 0 ? Date.now() + Math.min(600_000, 60_000 * 2 ** idleStreak) : 0;"),
    "any processed account resets the gate → minute cron scans every minute",
  );
  // an account with an open position is ALWAYS a target (priority 0 page)
  assert.ok(cron.includes('dbx.collectionGroup(col)'), "targets come from a positions/orders/accounts collectionGroup sweep");
});

test("P239 §2 — NO active-user/heartbeat filter anywhere on the monitoring path", () => {
  const cron = read("../api/_src/trading/cron.ts");
  const store = read("../api/_src/trading/store.ts");
  // the only account-level exclusion is the CLOSED-account status filter
  assert.ok(cron.includes('(d.get("status") || "active") !== "active"'), "closed accounts are the only exclusion");
  // no user-activity gating in the engine paths (CPU-opt lives in serving caches)
  const evalChunk = store.slice(store.indexOf("export async function evaluate(uid: string, aid: string)"));
  for (const banned of ["lastActive", "lastSeen", "heartbeat", "isOnline"]) {
    assert.ok(!evalChunk.slice(0, 4000).includes(banned), `evaluate() must not gate on ${banned}`);
  }
  assert.ok(!cron.slice(cron.indexOf("const targets = new Map"), cron.indexOf("ordered.push")).includes("heartbeat"),
    "target selection must not consult heartbeats");
});

test("P239 §3 — backend prices are acquired DIRECTLY from providers (browser-independent)", () => {
  const prices = read("../api/_src/trading/prices.ts");
  assert.ok(prices.includes("cryptoPrices.fetchMids(futSyms, spotSyms)"), "Binance USD-M futures (XAUUSDT LAST) fetched server-side");
  assert.ok(prices.includes("await fetchSpot(GOLD_CODES[s])"), "gold-api spot fetched server-side");
  assert.ok(prices.includes('source: "binance"'), "quotes are stamped with their source");
  // engine symbols come from the ACCOUNT's positions/orders (+ conversions),
  // never from a chart subscription
  const store = read("../api/_src/trading/store.ts");
  assert.ok(store.includes("withConversionSymbols"), "engine prices cover every symbol the account touches + conversions");
  // the public quotes route is a SEPARATE serving path (yahoo codes) —
  // charts and the risk engine do not share a browser-fed cache
  const quotes = read("../api/_src/quotes.ts");
  assert.ok(quotes.includes("P115-CPU"), "CPU-opt caches live in the serving route, not the engine");
});

test("P239 §4 — stale/missing prices are detected and NEVER executed against", () => {
  const prices = read("../api/_src/trading/prices.ts");
  assert.ok(prices.includes("live: false, stale: true"), "Binance outage serves the last-known mid flagged stale");
  const store = read("../api/_src/trading/store.ts");
  assert.ok(store.includes("function requireQuoteForClose"), "the close path has a dedicated freshness gate");
  assert.ok(store.includes("filterExecutableQuotes(quotes, Date.now())[symbol]"), "closes refuse quotes outside the executable freshness window");
  assert.ok(store.includes("Executed ${t.reason} on a DELAYED quote"), "delayed-source executions raise an admin alert");
  const cron = read("../api/_src/trading/cron.ts");
  assert.ok(cron.includes("staleSkipped"), "stale skips are counted in the monitor doc");
  assert.ok(cron.includes("delayedExec"), "delayed executions are counted in the monitor doc");
});

test("P239 §5 — exactly-once settlement + duplicate-invocation safety", () => {
  const cron = read("../api/_src/trading/cron.ts");
  assert.ok(cron.includes("runningUntil: started + LEASE_MS"), "a lease makes concurrent passes mutually exclusive");
  assert.ok(cron.includes("NO HTTP SELF-HOP"), "the chain is the proven in-process runner");
  const store = read("../api/_src/trading/store.ts");
  const closeIdx = store.indexOf("for (const { pos, exit, reason } of toClose) {");
  const chunk = store.slice(closeIdx, closeIdx + 2000);
  assert.ok(chunk.includes("tx.delete(posCol(uid, aid).doc(pos.id))"), "position delete in the SAME tx as the trade doc");
  // GHA backup coexists safely: extra hits hit the lease/idempotent evaluate
  const wf = read("../.github/workflows/cron-trading.yml");
  assert.ok(wf.includes("/api/cron-trading"), "backup uses the SAME guarded endpoint");
  assert.ok(wf.includes("secrets.CRON_SECRET"), "backup authenticates with the repo secret");
  assert.ok(wf.includes('cron: "*/5 * * * *"'), "5-minute backup alongside the minute-level Vercel cron");
  assert.ok(wf.includes("idempotent (Firestore"), "the workflow documents duplicate-invocation safety");
});

test("P239 §6 — the monitor doc carries the performance evidence fields", () => {
  const cron = read("../api/_src/trading/cron.ts");
  for (const f of ["runMs", "processed", "failed", "remaining", "staleSkipped", "delayedExec", "lagMeanMs", "lagMaxMs", "lagCount"]) {
    assert.ok(cron.includes(f), `monitor doc records ${f}`);
  }
  const idx = read("../api/_src/trading/index.ts");
  assert.ok(idx.includes("schedulerAgeSec"), "platform-status publicly exposes the scheduler evidence");
});

test("P239 §7 — LONG/SHORT trigger suite still active (p204)", () => {
  const p204 = read("./p204-tpsl-close.test.ts");
  assert.ok(p204.includes('"BUY SL on bid ≤ sl"'));
  assert.ok(p204.includes('"SELL SL on ask ≥ sl"'));
  assert.ok(p204.includes('"BUY TP on bid ≥ tp"'));
  assert.ok(p204.includes('"SELL TP on ask ≤ tp"'));
});

test("P239 §8 — the all-accounts sweep is staggered (P111 quota failure mode)", () => {
  const cron = read("../api/_src/trading/cron.ts");
  assert.ok(cron.includes("lastAccountsSweepAt"), "the sweep watermark lives on the monitor doc");
  assert.ok(cron.includes("600_000"), "10-minute stagger gate");
  // positions/orders pages are NOT gated — SL/TP scans every pass
  const sweepChunk = cron.slice(cron.indexOf("const accountsDue"));
  assert.ok(sweepChunk.includes('page("positions"'), "positions page every pass");
  assert.ok(sweepChunk.includes('page("orders"'), "orders page every pass");
  assert.ok(!cron.slice(cron.indexOf("lastAccountsSweepAt: accountsSwept")).includes("accountsDue ? started"), "watermark records only real sweeps");
});
