/**
 * P99.10 — production-fix tests: proxy endTime contract, egress probe,
 * honest proxy diagnostics, per-title profile visibility.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("P99.10 proxy: pagination endTime passes MILLISECONDS through (Binance contract)", () => {
  const q = read("../api/_src/quotes.ts");
  assert.ok(q.includes("rawEnd > 1e11"), "endTime accepted as ms epoch only");
  assert.ok(!q.includes('const endMs = toSec(url.searchParams.get("endTime"))'), "the seconds-mangling is gone");
});

test("P99.10 egress probe: public, rate-limited, status-only (no data, no secrets)", () => {
  const idx = read("../api/_src/trading/index.ts");
  const blk = idx.slice(idx.indexOf('action === "bin-probe"'), idx.indexOf("platform-status"));
  assert.ok(blk.includes("hits.length >= 5"), "per-IP 5/min limit");
  assert.ok(blk.includes("status: r.status, ms:"), "status + latency only");
  assert.ok(!blk.includes("lastPrice") && !blk.includes("res.json"), "no upstream bodies returned");
  assert.ok(blk.includes("fapi.binance.com/fapi/v1/ticker/price"), "fapi probe");
  assert.ok(blk.includes("api.binance.com/api/v3/ticker/price"), "spot control probe");
});

test("P99.10 client: proxy failures surface the REAL reason (not 'Failed to fetch')", () => {
  const md = read("../client/src/lib/market-data.ts");
  const fn = md.slice(md.indexOf("async function fapiGet"), md.indexOf("class BinanceProvider"));
  assert.ok(fn.includes("proxy: ${proxied?.error"), "proxy error text is surfaced");
  assert.ok(fn.includes("catch (e: any)"), "authedFetch throw path handled");
});

test("P99.10 titles: the owner chooses which titles show on the profile", () => {
  const tp = read("../client/src/pages/TitlesPage.tsx");
  assert.ok(tp.includes("profile.titleHidden || {}"), "hidden map read");
  assert.ok(tp.includes("!hidden[tt.id]"), "titlesForProfile skips hidden titles");
  assert.ok(tp.includes("toggleTitle"), "per-title toggle handler");
  assert.ok(tp.includes("EyeOff"), "show/hide control");
  assert.ok(tp.includes("titleHidden.${") === false && tp.includes("users/${user.uid}/profile/titleHidden"), "RTDB write path");
  assert.ok(tp.includes('"border-border/40 bg-black/20 text-muted-foreground"'), "locked chips are muted, not black plates");
  const snap = read("../client/src/lib/public-profile.ts");
  assert.ok(snap.includes("snapshot.titleHidden = profile.titleHidden"), "visibility rides the public snapshot");
  const pres = read("../client/src/components/public-profile/ProfilePresentation.tsx");
  assert.ok(pres.includes("titleHidden: profile.titleHidden"), "public page respects the choices");
  const pp = read("../client/src/pages/ProfilePage.tsx");
  assert.ok(pp.includes("titleHidden: profile?.titleHidden"), "own profile respects the choices");
});
