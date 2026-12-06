/**
 * PHASE 111-CPU — the seven-area CPU optimization phase, pinned.
 *
 * PHASE 110 identified where Vercel Fluid Active CPU goes; this phase
 * implemented the SAFELY optimizable subset. These tests lock the SAFETY
 * PROPERTIES of every change: the Prop Firm risk cadence, the cron coverage
 * guarantees and the quote/heartbeat semantics must stay intact while the
 * redundant work (repeated full-array passes, duplicate RTDB transactions,
 * whole-node leaderboard reads, per-instrument fan-out requests) stays
 * deduplicated.
 */
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

/* ── PHASE 1 — trading cron chain: deliberately UNCHANGED, coverage pinned ── */

test("P115-CPU P1 — cron: the lease + resumable cursors stay intact (no skip mechanism introduced)", () => {
  const c = read("../api/_src/trading/cron.ts");
  // lease still guards exactly-one-pass
  assert.ok(c.includes("runningUntil: started + LEASE_MS"), "lease window written on acquire");
  assert.ok(c.includes("runningUntil: 0"), "lease released after the pass");
  // cursors still advance ONLY when the pass fully consumed its targets —
  // a budget-exhausted pass re-sweeps the same window (nothing is skipped)
  assert.ok(c.includes("const complete = processed + failed >= ordered.length"), "cursor-advance guard present");
  assert.ok(c.includes("const finalCursors = complete ? nextCursors : startCursors"), "incomplete passes keep their start cursors");
  // the P115 review REJECTED an evaluation-skip memo: skipping store.evaluate
  // for "recently evaluated" accounts could delay the offline backstop
  // beyond the required cadence. Assert the mechanism does NOT exist so a
  // future change cannot slip it in silently.
  assert.ok(!/lastEvaluated|skipIfRecent|evaluateMemo/.test(c), "no evaluate-skip memo in the cron (deliberate safety decision)");
  // every enumerated target still runs through the real risk evaluation
  assert.ok(c.includes("await store.evaluate(t.uid, t.aid)"), "every target is risk-evaluated");
});

/* ── PHASE 2 — heartbeat: one round trip, cadence UNCHANGED ── */

test("P115-CPU P2 — evaluate route: withAccounts is ADDITIVE and can never fail the risk call", () => {
  const c = read("../api/_src/trading/index.ts");
  const iEval = c.indexOf("async evaluate(req, res, user, body)");
  assert.ok(iEval > -1, "evaluate route present");
  const seg = c.slice(iEval, iEval + 1400);
  const iRisk = seg.indexOf("await store.evaluate(user.uid");
  const iMerge = seg.indexOf("out.accounts = await store.listAccounts(user.uid)");
  assert.ok(iRisk > -1 && iMerge > -1 && iRisk < iMerge, "risk evaluation runs FIRST, the payload merge second");
  assert.ok(/try \{\s*\n\s*out\.accounts = await store\.listAccounts/.test(seg), "the merged payload is best-effort (try/catch)");
  assert.ok(seg.includes("json(res, 200, out)"), "evaluate still returns its original result");
});

test("P115-CPU P2 — client heartbeat: 10s cadence + hidden-tab skip preserved, one request per tick", () => {
  const c = read("../client/src/hooks/use-trading.ts");
  assert.ok(c.includes("}, 10_000);"), "the heartbeat interval stays 10 seconds");
  assert.ok(c.includes("if (!acc || document.hidden) return;"), "hidden-tab skip unchanged");
  assert.ok(c.includes("tradingApi.evaluate(acc.id, true)"), "merged evaluate+accounts call");
  assert.ok(c.includes("applyAccounts(out.accounts)"), "merged payload applied directly");
  assert.ok(c.includes("await refresh();"), "fallback refresh still exists for missing payloads");
  // lifecycle: nothing stops the heartbeat on unmount — the risk evaluation
  // must keep running for the signed-in session (P115 keeps the old behavior)
  assert.ok(c.includes("function stopHeartbeat()"), "stopHeartbeat exists (sign-out only)");
  assert.ok(c.includes("if (uid === currentUid) return;"), "setUser idempotent — no duplicate timers on re-render");
});

test("P115-CPU P2 — trading-api: evaluate signature stays backward compatible", () => {
  const c = read("../client/src/lib/trading-api.ts");
  assert.ok(c.includes("evaluate: (accountId: string, withAccounts = false)"), "default call shape unchanged");
  assert.ok(!c.includes("withAccounts: true } : {}) ??"), "no accidental always-on flag");
});

/* ── PHASE 3 — forex M1 path: identity-memo + exact-bid dedupe ── */

test("P115-CPU P3 — tail session filter is memoized by ARRAY IDENTITY (copy-on-write makes it exact)", () => {
  const c = read("../api/_src/quotes.ts");
  assert.ok(c.includes("const closedFilterMemo = new WeakMap<object, { bars: any[] }>();"), "WeakMap identity memo");
  assert.ok(c.includes("closedFilterMemo.get(final.bars)"), "tail path consults the memo");
  // safety: the cache arrays are never mutated in place — the paint slices
  assert.ok(c.includes("const bars2 = final.bars.slice();"), "copy-on-write paint preserved (memo validity)");
});

test("P115-CPU P3 — identical-bid dedupe: only exact duplicates inside one TrueFX cache window collapse", () => {
  const c = read("../api/_src/quotes.ts");
  assert.ok(c.includes("const lastBidWrite = new Map<string, { bid: number; at: number }>();"), "dedupe memo present");
  assert.ok(c.includes("prevWrite.bid === bid && Date.now() - prevWrite.at < 2100"), "same bid + 2.1s window only");
  assert.ok(c.includes("const dupKey = `${code}:${t}`"), "keyed per code+minute bucket (a new minute always writes)");
  // the transaction itself is untouched — concurrency folding intact
  assert.ok(c.includes("await rtdb().ref(`fxLive/${code}/${t}`).transaction("), "RTDB transaction still merges extremes");
});

test("P115-CPU P3 — deep-fold cache only serves FULL-store folds; backfills invalidate", () => {
  const c = read("../api/_src/quotes.ts");
  assert.ok(c.includes("const spotFoldCache = new Map<string, { at: number; generation: number; bars: any[] }>();"), "fold cache");
  assert.ok(c.includes("if (fromParam == null) {"), "tail reads (from=) never served from cache");
  assert.ok(c.includes("SPOT_FOLD_TTL_MS = 300_000"), "5-min TTL");
  assert.ok(c.includes("hit.generation === spotFoldGeneration"), "generation check before serving");
  assert.ok(c.includes("spotFoldGeneration++;"), "backfill-spot writes bump the generation");
});

/* ── PHASE 4 — metals history: day-rounded caches, generation invalidation ── */

test("P115-CPU P4 — readRange LRU is day-keyed, bounded and invalidated on writes", () => {
  const c = read("../api/_src/lib/hist.ts");
  assert.ok(c.includes("const histRangeCache = new Map<string, { at: number; bars: RawBar[]; providers: Record<string, number>; note?: string }>();"), "result LRU");
  assert.ok(c.includes("HIST_CACHE_TTL_OPEN_MS = 20_000"), "open-day windows: 20s TTL");
  assert.ok(c.includes("HIST_CACHE_TTL_CLOSED_MS = 10 * 60_000"), "closed windows: 10min TTL");
  assert.ok(c.includes("HIST_CACHE_MAX_ENTRIES = 24") && c.includes("HIST_CACHE_MAX_BARS = 400_000"), "memory bounded by entries AND bars");
  assert.ok(c.includes("export function bumpHistGeneration"), "generation bump exported");
  assert.ok(/if \(out\.written > 0\) bumpHistGeneration\(symbol, tf\);/.test(c), "writeShards bumps on successful writes");
  assert.ok(c.includes("export async function readRange"), "readRange still exported");
});

test("P115-CPU P4 — client hist cache: day-rounded keys, bounded, invalidated on backfill completion", () => {
  const c = read("../client/src/lib/market-data.ts");
  assert.ok(c.includes("const histRangeCache = new Map<string, { at: number; bars: Bar[]; note: string }>();"), "client result cache");
  assert.ok(c.includes("HIST_RANGE_TTL_MS = 10 * 60_000") && c.includes("HIST_RANGE_MAX_ENTRIES = 24"), "TTL + bound");
  assert.ok(c.includes("Math.floor(fromSec / 86400)"), "day-rounded cache key");
  assert.ok(c.includes("export function invalidateHistRangeCache"), "invalidation hook exported");
  assert.ok(c.includes("invalidateHistRangeCache(symbol);"), "deep-heal backfill completion invalidates");
  // validateBars parity: consolidated metals rows go through the same
  // client-side defense-in-depth as fetchHistRange did
  assert.ok(c.includes("bars = validateBars(bars as RawBar[]).bars as Bar[];"), "consolidated metals rows validated client-side");
});

/* ── PHASE 5 — leaderboard: display-only caches ── */

test("P115-CPU P5 — leaderboard + levels are display-cached and the prune is throttled", () => {
  const lb = read("../api/_src/trading/leaderboard.ts");
  assert.ok(lb.includes("LEADERBOARD_TTL_MS = 45_000"), "45s board cache");
  assert.ok(lb.includes("leaderboardCache.set(period, { at: Date.now(), result });"), "result stored");
  assert.ok(lb.includes("LEADERBOARD_PRUNE_INTERVAL_MS = 10 * 60_000"), "prune throttled to 10min");
  assert.ok(lb.includes("batch.delete(d.ref)"), "prune semantics unchanged");
  const ix = read("../api/_src/trading/index.ts");
  assert.ok(ix.includes("LEVELS_TTL_MS = 45_000"), "levels cache present");
  assert.ok(ix.includes("levelsCache.set(\"rows\""), "levels result stored");
  // privacy: the cached rows are the SAME public projection (no uid leaks)
  assert.ok(ix.includes("({ name, level, xp })"), "public projection unchanged");
});

/* ── PHASE 6 — consolidated snapshot with full fallback ── */

test("P115-CPU P6 — snapshot-daily re-enters the same per-symbol code path; metals keep the SPOT route", () => {
  const c = read("../api/_src/quotes.ts");
  assert.ok(c.includes("if (action === \"snapshot-daily\")"), "action present");
  assert.ok(c.includes("await quotesHandler("), "in-process re-entry (same caches, same precedence)");
  assert.ok(c.includes("const isMetal = sym === \"XAUUSD\" || sym === \"XAGUSD\";"), "metals detected");
  assert.ok(c.includes("action=hist-range&symbol=${encodeURIComponent(sym)}&tf=1d"), "metals route through hist 1d (Phase 26 §M5 parity)");
  assert.ok(c.includes("&range=1mo&interval=1d`"), "non-metals route through the identical daily path");
  assert.ok(c.includes("results[sym] = { ok: false, error: String(e?.message || e).slice(0, 160) }"), "per-symbol error isolation");
  assert.ok(c.includes(".slice(0, 30)"), "bounded symbol list");
});

test("P115-CPU P6 — client: consolidated snapshot with legacy fan-out fallback", () => {
  const c = read("../client/src/lib/market-data.ts");
  assert.ok(c.includes("action=snapshot-daily&syms="), "consolidated call");
  assert.ok(c.includes("if (!snapshotDailyOk) {"), "legacy fan-out fallback kept");
  assert.ok(c.includes("maybeFireDeepHeal(i.symbol, \"1d\")"), "metals deep-heal trigger preserved");
  assert.ok(c.includes("function rowFromDailyBars") || c.includes("export function rowFromDailyBars"), "single shared row builder");
});

/* ── PHASE 7 — backfill gates: atomic, cooldowns unchanged ── */

test("P115-CPU P7 — all four backfill gates use the atomic transaction claim", () => {
  const c = read("../api/_src/quotes.ts");
  assert.ok(c.includes("async function claimBackfillGate(ref: any, cooldownMs: number)"), "gate helper");
  assert.ok(c.includes("return undefined; // abort — keep the current stamp"), "transaction aborts on cooldown");
  for (const gate of ["config/backfillAt/${code}", "config/dukaBackfillAt/${code}", "config/metalsBackfillAt/${symbol}/${tf}", "config/deepBackfillAt/${symbol}/${tf}"]) {
    assert.ok(c.includes(gate), `gate ref present: ${gate}`);
  }
  const claims = c.match(/claimBackfillGate\(/g) || [];
  assert.equal(claims.length, 5, "helper definition + 4 call sites");
  // cooldown VALUES unchanged (no cadence change, only atomicity)
  assert.ok(c.includes("claimBackfillGate(gateRef, 120000)"), "backfill-spot 2min");
  assert.ok(c.includes("claimBackfillGate(gate, 30000)"), "backfill-fx 30s");
  assert.ok(c.match(/claimBackfillGate\(gateRef, 3000\)/g)?.length === 2, "metals+deep 3s each");
});

/* ── row math parity (single-source-of-truth pin) ── */

test("P115-CPU P6 — rowFromDailyBars: the row math exists ONCE, shared by both snapshot paths", () => {
  const c = read("../client/src/lib/market-data.ts");
  // the shared builder exists and is exported
  assert.ok(c.includes("export function rowFromDailyBars("), "shared row builder exported");
  // the exact expressions of the old per-instrument loop live in ONE place —
  // both the consolidated path and the fallback delegate to it (no drifted copy)
  assert.equal(c.match(/changeAbs: prev && prev\.close > 0 \? last\.close - prev\.close : null,/g)?.length, 1, "changeAbs formula appears exactly once");
  assert.equal(c.match(/changePct: prev && prev\.close > 0 \? \(\(last\.close - prev\.close\) \/ prev\.close\) \* 100 : null,/g)?.length, 1, "changePct formula appears exactly once");
  assert.equal(c.match(/spark: extractSpark\(bars\),/g)?.length, 1, "spark extraction appears exactly once");
  // the guards that protect against garbage rows are preserved
  assert.ok(c.includes("if (!(last.close > 0)) return null;"), "non-positive close rejected");
  assert.ok(c.includes("if (bars.length < 1) return null;"), "empty bars rejected");
});
