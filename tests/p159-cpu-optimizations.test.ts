/**
 * P159 — CPU optimization: duplicate-poll removal, challenge-catalog cache,
 * owner-panel polling cadence, news pipeline hardening (Vercel-only, no
 * Cloudflare), and the Binance WebSocket display-quote path.
 * Everything here pins the OWNER-approved P159 behavior; the trading risk
 * engine and payment settlement are untouched by design (E6).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (p: string): string => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");

test("P159 §A — the Prop Firm page has ONE accounts source (the heartbeat store)", () => {
  const pf = read("../client/src/pages/PropFirmPage.tsx");
  assert.ok(!pf.includes('queryKey: ["pf-accounts"]'), "the duplicate 30s GET ?action=accounts poll is REMOVED");
  assert.ok(pf.includes("const trading = useTrading();"), "the page reads the trading singleton store");
  assert.ok(pf.includes("(trading.accounts || []).filter((a) => a.type === \"CHALLENGE\")"), "challenges come from the store");
  assert.ok(pf.includes("void refreshTradingAccounts();"), "action handlers refresh the store instead of a react-query poll");
  const ut = read("../client/src/hooks/use-trading.ts");
  assert.ok(ut.includes("export function refreshTradingAccounts()"), "the one-shot store refresh is exported");
  assert.ok(ut.includes("setInterval"), "the 10s heartbeat stays the live data path");
});

test("P159 §B — challenge catalog: 60s server cache + 5min client cache + owner invalidation", () => {
  const admin = read("../api/_src/trading/admin.ts");
  assert.ok(admin.includes("TYPES_CACHE_MS = 60_000"), "the catalog is cached server-side (60s per warm instance)");
  assert.ok(admin.includes("typesCache = null; // P159B — the next catalog read is authoritative"), "owner saves and deletes drop the cache");
  const pf = read("../client/src/pages/PropFirmPage.tsx");
  assert.ok(pf.includes("staleTime: 300_000") && pf.includes('queryKey: ["pf-types"]'), "the client caches the catalog for 5 minutes (no refetch per mount)");
  const pa = read("../client/src/components/admin/PropFirmAdmin.tsx");
  assert.ok(pa.includes('queryClient.invalidateQueries({ queryKey: ["pf-types"] })'), "owner edits invalidate the PUBLIC catalog immediately");
});

test("P159 §C — owner panel polling is slower, hidden-tab-safe, and manually refreshable", () => {
  const pa = read("../client/src/components/admin/PlatformAdmin.tsx");
  // P329 — the activity surfaces poll at their server-cache cadences
  // (live-activity cache = 90s, platform-analytics cache = 600s)
  assert.ok(pa.includes("refetchInterval: 90_000"), "live activity 45s → 90s (follows the server cache)");
  assert.ok(pa.includes("refetchInterval: 600_000"), "analytics 180s → 600s (follows the server cache)");
  assert.ok(pa.includes("refetchInterval: 60_000"), "admin alerts 30s → 60s");
  assert.ok(pa.includes("onClick={() => q.refetch()}"), "manual refresh buttons remain");
  const si = read("../client/src/components/admin/SupportInbox.tsx");
  assert.ok(si.includes("refetchInterval: 60_000") && si.includes("refetchInterval: 30_000"), "support threads 30s → 60s, thread 15s → 30s");
  const ap = read("../client/src/pages/AdminPage.tsx");
  assert.ok(ap.includes("refetchInterval: 60000"), "reward-pending 30s → 60s");
  // react-query's refetchIntervalInBackground defaults to false — polls pause
  // while the tab is hidden; no explicit true anywhere in the admin surfaces
  for (const f of [pa, si, ap]) assert.ok(!f.includes("refetchIntervalInBackground: true"), "background polling is never forced");
});

test("P159 §D — news stays on Vercel: edge TTL, conditional RSS, single-flight, translation reuse", () => {
  const n = read("../api/_src/news/index.ts");
  // MEASURED: Vercel strips s-maxage from function responses on this
  // deployment (P148's payout-stats behaves the same), so the cross-instance
  // sharing is client staleness + per-instance single-flight — and the
  // limitation is documented in the handler, not hidden.
  assert.ok(n.includes("s-maxage=300, stale-while-revalidate=600"), "the edge-cache header stays set (some Vercel plans honor it)");
  assert.ok(n.includes("MEASURED on this deployment"), "the D5 limitation is documented in the handler, not hidden");
  assert.ok(n.includes("inflightFeeds"), "single-flight: concurrent misses share one fetch per feed");
  assert.ok(n.includes("If-None-Match") && n.includes("If-Modified-Since"), "conditional RSS requests (D2)");
  assert.ok(n.includes("res.status === 304"), "unchanged sources skip the download+parse (D3)");
  assert.ok(n.includes("FEED_FAIL_TTL = 60 * 1000"), "dead feeds back off for 60s and serve previous items (D6)");
  assert.ok(n.includes("newsTrans/") && n.includes("textHash"), "translations persist to RTDB keyed by content hash (D4)");
  assert.ok(n.includes("Promise.allSettled(FEEDS"), "one failing provider can never blank the page (D6)");
  assert.ok(!/workers\.dev|pages\.dev|cdn-cgi/i.test(n), "no Cloudflare/edge-platform dependency (owner constraint — news stays on Vercel)");
});

test("P159 §E — Binance-fed display quotes ride the browser WebSocket (display-only)", () => {
  const q = read("../client/src/hooks/use-server-quote.ts");
  assert.ok(q.includes("binanceProviderFor(symbol).subscribe(symbol, \"1m\""), "binance-fed symbols subscribe to the shared kline WS");
  assert.ok(q.includes("WS_FRESH_MS = 6000"), "a stale WS tick falls back to the 3s server poll within 6s");
  assert.ok(q.includes("30_000"), "the authoritative spread re-anchors every 30s (spread-multiplier changes propagate)");
  assert.ok(q.includes("\"binance-ws\""), "the snapshot source discloses the WS path");
  assert.ok(q.includes("DISPLAY-ONLY") && q.includes("server-side"), "E6: fills, SL/TP, drawdown and settlement stay server-authoritative");
  assert.ok(q.includes("if (!cur.listeners.size)"), "the last unsubscribe releases the WS subscription + timers");
});
