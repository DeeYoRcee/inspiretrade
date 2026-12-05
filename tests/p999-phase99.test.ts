/**
 * P99.9 — PHASE 99 (Binance XAUUSDT) + tasks batch tests.
 * Pure/structural: instrument identity, 24/7 session, proxy hardening,
 * journal-sync gating, level titles, username selection, account ceiling.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getInstrument } from "../shared/terminal.ts";
import { marketHours, closedIntervals } from "../shared/market-hours.ts";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

// --------------------------------------------------------------- instrument

test("P99.9 XAUUSDT is a DISTINCT Binance-futures instrument (never merged with XAUUSD)", () => {
  const x = getInstrument("XAUUSDT");
  const spot = getInstrument("XAUUSD");
  assert.ok(x, "XAUUSDT exists in the catalog");
  assert.equal(x.feed, "binance");
  assert.equal(x.binance, "XAUUSDT");
  assert.equal(x.underlier, "futures");
  assert.equal(x.session, "24/7");
  assert.equal(spot.feed, "quotes", "XAUUSD keeps its gold-api spot feed");
  assert.notEqual(x.underlier, spot.underlier, "different underliers — no merging");
  assert.ok(String(x.name).includes("Perpetual"), "clearly identified as a perpetual, not spot gold");
});

test("P99.9 XAUUSDT trades 24/7 (weekend open, no closed intervals); XAUUSD unchanged", () => {
  const sat = Date.parse("2026-11-28T12:00:00Z"); // Saturday
  assert.equal(marketHours("XAUUSDT", sat).open, true, "perp trades Saturday");
  assert.equal(marketHours("XAUUSDT", Date.parse("2026-11-29T04:00:00Z")).open, true, "perp trades Sunday morning");
  assert.deepEqual(closedIntervals("XAUUSDT", sat / 1000 - 3600, sat / 1000 + 3600), [], "no closed intervals");
  // regression: the metals spot feed keeps its weekend closure
  assert.equal(marketHours("XAUUSD", sat).open, false);
});

// ------------------------------------------------------------ client feed

test("P99.9 client: futures family routes to fapi/fstream with a cached server proxy fallback", () => {
  const md = read("../client/src/lib/market-data.ts");
  assert.ok(md.includes("WS_ENDPOINTS_FUT = [\"wss://fstream.binance.com\"]"), "futures WS family");
  assert.ok(md.includes("FAPI_HOSTS = [\"https://fapi.binance.com\"]"), "official futures REST host");
  assert.ok(md.includes("bin-klines"), "proxy klines fallback");
  assert.ok(md.includes("inst.underlier === \"futures\""), "klines routed by underlier");
  assert.ok(md.includes("export const futuresProvider"), "futures WS provider instance");
  assert.ok(md.includes("export function binanceProviderFor"), "dispatch helper");
  // LAST-price convention documented, mark/index never mixed in
  assert.ok(md.includes("LAST price"), "the price convention is stated");
});

test("P99.9 server proxy: pinned symbol, whitelisted intervals, clamped limit, authed route", () => {
  const q = read("../api/_src/quotes.ts");
  const blk = q.slice(q.indexOf("bin-klines"));
  assert.ok(blk.includes("/^XAUUSDT$/i"), "symbol pinned to XAUUSDT");
  assert.ok(blk.includes('["1m", "3m", "5m", "15m", "30m", "1h", "2h", "4h", "1d", "1w", "1M"]'), "interval whitelist");
  assert.ok(blk.includes("Math.min(Math.max(Number"), "limit clamped");
  assert.ok(blk.includes("binKlineCache"), "20s cache (rate-limit friendly)");
  assert.ok(q.includes("await requireUser(req);"), "route requires auth");
});

test("P99.9 server quotes: execution mids come from the SAME last-price fapi endpoint", () => {
  const p = read("../api/_src/trading/prices.ts");
  // P111 — the fetch itself lives in the pure, unit-tested price-crypto.ts
  // service (ban-aware circuit breaker); prices.ts must still USE it and keep
  // the futures/spot split, and execution must never touch mark/index prices.
  const c = read("../api/_src/trading/price-crypto.ts");
  assert.ok(c.includes("fapi.binance.com/fapi/v1/ticker/price"), "futures ticker last price");
  assert.ok(c.includes('["api.binance.com", "data-api.binance.vision"]'), "spot mirror failover");
  assert.ok(p.includes("createCryptoPriceService"), "prices.ts uses the crypto service");
  assert.ok(p.includes("underlier === \"futures\""), "spot batch untouched");
  assert.ok(!/fapi[^]*premiumIndex/.test(p + c), "mark/index prices are never used for execution");
});

// ----------------------------------------------------------- journal sync

test("P99.9 journal: prop auto-sync is ALWAYS-ON (not gated by the blotter tab)", () => {
  const sync = read("../client/src/components/terminal/PropJournalSync.tsx");
  assert.ok(sync.includes("refetchInterval: 15000"), "polls the closed-trade ledger");
  assert.ok(sync.includes("account.type === \"CHALLENGE\""), "prop (challenge) accounts only");
  assert.ok(sync.includes("loadJournalMarkers"), "shared dedupe markers");
  const term = read("../client/src/pages/TerminalPage.tsx");
  assert.ok(term.includes("<PropJournalSync"), "mounted at TerminalPage level (desktop + mobile)");
  const blotter = read("../client/src/components/terminal/TradingBlotter.tsx");
  assert.ok(blotter.includes("writeJournalEntry"), "manual saves ride the shared writer");
  assert.ok(!blotter.includes("[historyQ.data]);"), "the trapped tab-gated auto-sync effect is gone");
});

// ------------------------------------------------------------ level titles

test("P99.9 titles: level milestones are real, wearable catalog entries", () => {
  const tp = read("../client/src/pages/TitlesPage.tsx");
  assert.ok(tp.includes("LEVEL_TITLE_DEFS"), "level titles live in the Titles catalog");
  assert.ok(tp.includes('LEVEL_TITLES, levelForXp } from "@shared/xp"'), "single source of truth = the XP system");
  assert.ok(tp.includes("level: traderLevel"), "the live XP economy drives ownership");
  const pres = read("../client/src/components/public-profile/ProfilePresentation.tsx");
  assert.ok(pres.includes("level: profile.traderLevel"), "public profiles carry the earned title");
});

// -------------------------------------------------------- username switch

test("P99.9 usernames: primary-handle switch is ownership-verified and atomic", () => {
  const store = read("../api/_src/trading/store.ts");
  const fn = store.slice(store.indexOf("export async function selectUsername"), store.indexOf("export async function renameAccount"));
  assert.ok(fn.includes("usernames/${key}`"), "global registry ownership check");
  assert.ok(fn.includes("profile.usernames?.[key]"), "must already be a HELD handle");
  assert.ok(fn.includes("profRef.transaction"), "atomic flip of username+usernameKey");
  const page = read("../client/src/pages/ProfilePage.tsx");
  assert.ok(page.includes("selectUsername"), "profile chips call the picker");
  assert.ok(page.includes('queryKey: ["userProfile", user?.uid]'), "profile refreshes after the switch");
});

// ------------------------------------------------------------- ceilings

test("P99.9 the prop-account ceiling is 20", () => {
  const store = read("../api/_src/trading/store.ts");
  assert.ok(store.includes("const MAX_ACCOUNTS = 20;"), "server ceiling raised");
});
