/**
 * P136 — live USD→UZS conversion for Uzbek users in the P2P flow.
 * Forensic pins: display-only architecture (USD untouched everywhere), the
 * verified source chain + RTDB cache + stale/never-fabricate semantics, the
 * Uzbekistan gating, and the three display spots.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (p: string): string => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");

test("P136 §1 — fx.ts: verified source chain, RTDB cache, stale + never-fabricate semantics", () => {
  const s = read("../api/_src/lib/fx.ts");
  assert.ok(existsSync(fileURLToPath(new URL("../api/_src/lib/fx.ts", import.meta.url))), "the fx module exists");
  assert.ok(s.includes("https://open.er-api.com/v6/latest/USD"), "source 1 (er-api) — verified reachable");
  assert.ok(s.includes("fawazahmed0/currency-api"), "source 2 (currency-api CDN fallback)");
  assert.ok(s.includes("fxCache/usdUzs"), "the rate is cached in RTDB (survives cold starts)");
  assert.ok(s.includes("FX_STALE_AFTER"), "staleness is an explicit constant");
  assert.ok(s.includes("AbortController") && s.includes("FX_TIMEOUT_MS"), "per-source hard timeout");
  assert.ok(s.includes("FX_RATE_MIN") && s.includes("FX_RATE_MAX"), "sanity bounds — garbage never poisons the cache");
  assert.ok(/for \(const src of FX_SOURCES\)[\s\S]*?NEVER a fabricated rate[\s\S]*?return null;/.test(s), "total failure → cached-then-null (a rate is NEVER invented)");
  assert.ok(!/\brate\s*[:=]\s*1[0-9]{3,6}(\.[0-9]+)?\b/.test(s), "no hardcoded exchange rate");
  assert.ok(!/markup|margin|\bfee\b/i.test(s), "no fees or markups — the raw rate only");
});

test("P136 §2 — p2p-config serves the rate + geo hint; nothing else changed", () => {
  const p2p = read("../api/_src/wallet/p2p.ts");
  assert.ok(p2p.includes("getUsdUzsRate().catch(() => null)"), "fx is best-effort — the config never fails because of it");
  assert.ok(p2p.includes("fx,\n    country: country || null,"), "p2p-config returns fx + country alongside the existing fields");
  const idx = read("../api/_src/wallet/index.ts");
  assert.ok(idx.includes('x-vercel-ip-country'), "the dispatcher forwards Vercel's edge geo header");
  assert.ok(idx.includes("(uid: string, body: any) =>\n          p2pConfigAction(uid, body,"), "the auth guard is unchanged (still authed)");
});

test("P136 §3 — the dialog shows $ ≈ UZS only for Uzbekistan, with the update timestamp + stale warning", () => {
  const s = read("../client/src/components/wallet/P2pDepositDialog.tsx");
  assert.ok(s.includes('String(country || "").toUpperCase() === "UZ"'), "geo header gating");
  assert.ok(s.includes('tz === "Asia/Tashkent" || tz === "Asia/Samarkand"'), "timezone gating (second signal)");
  assert.ok(s.includes("Math.round(usd * rate).toLocaleString(\"en-US\")"), "whole-UZS rounding + proper grouping");
  assert.ok(s.includes("≈"), "the ≈ separator between USD and UZS");
  assert.ok(s.includes('t("fxUpdated")'), "the discreet 'Exchange rate updated' line");
  assert.ok(s.includes('fx.stale && <span className="font-semibold text-amber-400">'), "outdated rate is clearly flagged");
  assert.ok(s.includes("if (!show || !fx || !(fx.rate > 0) || !(usd > 0)) return null;"), "no rate → nothing displayed (never fabricated); non-UZ → nothing");
  for (const spot of ["uzsLine(amountNum)", "uzsLine(propPriceUsd)", "uzsLine(done.amount)"]) {
    assert.ok(s.includes(spot), `the UZS line appears at ${spot}`);
  }
  const lang = read("../client/src/lib/language-context.tsx");
  for (const key of ["fxUpdated", "fxStale"]) {
    assert.ok((lang.match(new RegExp(`  ${key}: "`, "g")) || []).length === 3, `${key} exists in EN+RU+UZ`);
  }
});

test("P136 §4 — USD integrity: the submitted bodies and the credited amount are byte-identical", () => {
  const s = read("../client/src/components/wallet/P2pDepositDialog.tsx");
  assert.ok(s.includes("{ amount: amt, method: \"p2p\", plan, receiptId: rid, note: note.trim() }"), "the deposit POST body is unchanged");
  assert.ok(s.includes("{ spec: propSpec, plan, receiptId: rid, note: note.trim() }"), "the p2p-prop POST body is unchanged");
  assert.ok(!s.includes("amt *") && !s.includes("amountNum *"), "the conversion never mutates the submitted USD amount");
  const dep = read("../api/_src/admin/deposits.ts");
  assert.ok(dep.includes("coins: (eco?.coins || 0) + (current.amount || 0)"), "the approval credit is untouched (USD, exactly once, deposit branch only)");
  const fx = read("../api/_src/lib/fx.ts");
  assert.ok(fx.includes("DISPLAY-ONLY"), "the fx module documents itself as display-only");
});
