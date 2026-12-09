/**
 * P142 — payouts + admin-audit quota repair pins:
 * 1) server TTL caches: payouts GET (45s, ?fresh=1 bypass, POST invalidation),
 *    audit read (30s, writeAudit invalidation) — bounded queries preserved;
 * 2) frontend: lazy payout queue load (Payouts tab only), in-flight dedup,
 *    120s quota backoff for auto loads, manual refresh forces fresh;
 * 3) no retries against an exhausted quota anywhere (authedFetch 503
 *    QUOTA_EXHAUSTED fail-fast + react-query retry:false);
 * 4) the three scenic wallpapers are scoped OUT of Dashboard + Terminal,
 *    kept everywhere else (Profile included);
 * 5) financial integrity untouched: payout claim/credit/economy semantics,
 *    audit writes, exactly-once deposits/withdrawals.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const base = "../";
const read = (p: string): string => readFileSync(fileURLToPath(new URL(base + p, import.meta.url)), "utf8");

test("P142 §1 — payouts GET: 45s TTL cache + fresh bypass + POST invalidation; bounded queries preserved", () => {
  const s = read("api/_src/admin/payouts.ts");
  assert.ok(s.includes("PAYOUTS_TTL_MS = 45_000"), "TTL cache exists");
  assert.ok(s.includes('"fresh"'), "?fresh=1 bypass for manual refresh");
  assert.ok(s.includes("payoutsCache = null; // P142"), "POST invalidates the cache");
  assert.ok(s.includes("asOf: Date.now()"), "payload carries asOf");
  assert.ok(s.includes('limit(100)'), "bounded collectionGroup queries preserved");
  assert.ok(s.includes("collectionGroup(\"payouts\")"), "same collections, nothing moved to RTDB");
  assert.ok(s.includes("runTransaction") && s.includes("economy/"), "payout claim + credit untouched");
  assert.ok(s.includes("transitionPayout"), "payout state machine untouched");
  const b = read("api/admin.js");
  assert.ok(b.includes("PAYOUTS_TTL_MS"), "cache IS in the deployed admin bundle");
});

test("P142 §2 — admin-audit: 30s keyed TTL cache + writeAudit invalidation; audit integrity kept", () => {
  const s = read("api/_src/trading/admin.ts");
  assert.ok(s.includes("AUDIT_TTL_MS = 30_000"), "audit TTL exists");
  assert.ok(s.includes("JSON.stringify(filter)"), "cache is keyed by the filter");
  assert.ok(s.includes("auditCache = null; // P142"), "writeAudit invalidates on append");
  assert.ok(s.includes("Math.min(300, Math.max(1, limit))"), "bounded query preserved");
  assert.ok(/auditCol\(\)\.add\(/.test(s), "audit writes unchanged (no events removed)");
  const b = read("api/trading.js");
  assert.ok(b.includes("AUDIT_TTL_MS"), "audit cache IS in the deployed trading bundle");
});

test("P142 §3 — never retry against an exhausted quota (client)", () => {
  const api = read("client/src/lib/api.ts");
  assert.ok(api.includes('res.status === 503 && error.code === "QUOTA_EXHAUSTED"'), "authedFetch fails fast on quota 503");
  const a = read("client/src/pages/AdminPage.tsx");
  assert.ok(a.includes('adminTab === "payouts"'), "payout queue loads lazily on tab open, not on mount");
  assert.ok(a.includes("payoutsInflightRef"), "in-flight dedup");
  assert.ok(a.includes("payoutsQuotaUntilRef"), "120s quota backoff for auto loads");
  assert.ok(a.includes('loadPayouts(true) }` )') || a.includes('onClick={() => loadPayouts(true)}'), "manual refresh forces ?fresh=1");
  assert.ok(a.includes("ownerErrorToast(error)"), "payout GET errors use the classified toast");
  const pf = read("client/src/components/admin/PropFirmAdmin.tsx");
  assert.equal((pf.match(/refetchOnWindowFocus: false/g) || []).length, 4, "all four admin queries drop focus refetches");
  assert.equal((pf.match(/retry: false/g) || []).length, 4, "all four admin queries drop automatic retries");
  assert.ok(pf.includes('refetchInterval: 30_000'), "live account queue poll kept by design");
});

test("P142 §4 — scenic wallpapers scoped out of Dashboard + Terminal, kept on Profile", () => {
  const tb = read("client/src/components/layout/ThemeBackdrop.tsx");
  assert.ok(tb.includes('useLocation'), "route-aware backdrop");
  assert.ok(tb.includes('loc === "/" || loc.startsWith("/terminal")'), "hidden on dashboard + terminal");
  assert.ok(tb.includes('if (imgConf && scenicHidden) return null;'), "only the IMAGE themes are scoped (video/canvas untouched)");
  assert.ok(tb.includes('"/backgrounds/fallen-crown.jpg", opacity: 0.62'), "P138 brightness pins hold");
});

test("P142 §5 — financial integrity untouched", () => {
  const d = read("api/_src/admin/deposits.ts");
  assert.ok(d.includes("settlementStartedAt") && d.includes("ALREADY_PROCESSED"), "P141 resume + exactly-once intact");
  const w = read("api/_src/wallet/withdraw.ts");
  assert.ok(w.includes('status: "pending"'), "withdraw creation untouched");
  const p = read("api/_src/admin/payouts.ts");
  assert.ok(p.includes('reference: `site-balance:${payoutId}`'), "payout reference/credit semantics intact");
  const rules = (JSON.parse(read("database.rules.json")) as any).rules;
  for (const path of ["economy", "depositRequests", "withdrawals"]) {
    const node = rules[path];
    const write = node[".write"] ?? Object.entries(node).find(([k]) => k.startsWith("$"))?.[1]?.[".write"];
    assert.equal(write, false, `${path} client write still denied`);
  }
});
