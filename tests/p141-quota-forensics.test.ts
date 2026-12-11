/**
 * P141 — RESOURCE_EXHAUSTED forensics pins:
 * 1) quota errors are CLASSIFIED (503 QUOTA_EXHAUSTED + quota_blocked ledger
 *    with service + affected path) — never hidden, never a false success;
 * 2) an approved-but-unsettled PROP row is RESUMABLE (atomic settlement
 *    guard) instead of a dead-end 409;
 * 3) the 24/7 trading-cron chain backs OFF on quota/idle (nextHopAt gate) —
 *    the chain that ground the daily Firestore quota into dust;
 * 4) the panel banner classifies quota entries (service, count, latest
 *    timestamp, affected ops, temporary-vs-plan explanation);
 * 5) wallpapers carry the third (vivid) AI pass.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";

const base = "../";
const read = (p: string): string => readFileSync(fileURLToPath(new URL(base + p, import.meta.url)), "utf8");
const size = (p: string): number => statSync(fileURLToPath(new URL(base + p, import.meta.url))).size;

test("P141 §1 — quota errors classified: clean 503 QUOTA_EXHAUSTED + quota_blocked ledger", () => {
  const f = read("api/_src/lib/firebase.ts");
  assert.ok(/RESOURCE_EXHAUSTED\|Quota exceeded/.test(f), "quota regex present");
  assert.ok(f.includes("QUOTA_EXHAUSTED"), "clean 503 code");
  assert.ok(f.includes("quota_blocked"), "dedicated ledger type (visible, never hidden)");
  assert.ok(f.includes("gRPC code 8"), "service recorded in the ledger");
  assert.ok(f.includes("res.status(503)"), "503, not a silent pass or false 200");
  const b = read("api/admin.js");
  assert.ok(b.includes("QUOTA_EXHAUSTED"), "the DEPLOYED admin bundle carries the classification");
});

test("P141 §2 — approved-but-unsettled prop rows are resumable (exactly-once kept)", () => {
  const d = read("api/_src/admin/deposits.ts");
  // P144 — the resume DECISION lives in the pure deposit-state module now
  const ds = read("api/_src/admin/deposit-state.ts");
  assert.ok(ds.includes("row.status === \"approved\""), "resume only for approved approve rows");
  assert.ok(ds.includes("row.kind !== \"prop\" || !row.transactionRef"), "prop resume only when settlement never completed; deposit resume is stamp-guarded");
  assert.ok(d.includes("interpretClaim"), "the handler routes through the pure state machine");
  assert.ok(d.includes("settlementStartedAt"), "atomic settlement guard against concurrent double-create");
  assert.ok(d.includes("ALREADY_PROCESSED"), "hard 409 preserved for genuinely processed rows");
  const b = read("api/admin.js");
  assert.ok(b.includes("settlementStartedAt"), "resume logic IS in the deployed bundle");
  assert.ok(b.includes("CLAIM_RETRY_EXHAUSTED"), "P144 — the retryable 503 IS in the deployed bundle");
  const w = read("api/_src/wallet/withdraw.ts");
  assert.ok(w.includes('status: "pending"'), "withdraw creation untouched");
});

test("P141 §3 — trading cron chain backs off on quota/idle (the quota grinder is gone)", () => {
  const c = read("api/_src/trading/cron.ts");
  assert.ok(c.includes("nextHopAt"), "backoff field exists");
  assert.ok(c.includes("idleStreak"), "exponential idle streak exists");
  assert.ok(c.includes('"idle-backoff"'), "backed-off hops exit after ONE read");
  assert.ok(/RESOURCE_EXHAUSTED\|Quota exceeded/.test(c), "quota fatals also trigger the backoff");
  assert.ok(/Math\.min\(600_000, 60_000 \* 2 \*\* idleStreak\)/.test(c), "60s..10min exponential window");
  assert.ok(c.includes("quotaFatal"), "a quota fatal marks the pass");
  const b = read("api/trading.js");
  assert.ok(b.includes("nextHopAt"), "backoff IS in the deployed trading bundle");
  const q = read("api/quotes.js");
  assert.ok(q.length > 1000, "quotes endpoint untouched");
});

test("P141 §4 — diag + banner classify quota entries (service/count/time/ops)", () => {
  const dg = read("api/_src/admin/diag.ts");
  assert.ok(dg.includes('t === "api_unexpected_error" || t === "quota_blocked"'), "diag feeds BOTH error types");
  const a = read("client/src/pages/AdminPage.tsx");
  // P152 (owner: "diag panelini olib tashla") — the diag/quota BANNER is gone
  // from the panel; the classifier lives server-side (diag.ts, pinned above)
  // and the quota 503 still surfaces as a human toast title:
  assert.ok(!a.includes("autoDiag"), "the banner surface is removed (P152)");
  assert.ok(a.includes("QUOTA_EXHAUSTED: t(\"errQuotaExhausted\")"), "503 maps to a human toast title");
  const l = read("client/src/lib/language-context.tsx");
  for (const k of ["errQuotaExhausted", "quotaTitle", "quotaBody"]) {
    assert.equal((l.match(new RegExp(k + ":", "g")) || []).length, 3, `${k} in all three locales`);
  }
});

test("P141 §5 — wallpapers carry the third (vivid) AI pass", () => {
  for (const [f, min] of [
    ["client/public/backgrounds/fallen-crown.jpg", 600000],
    ["client/public/backgrounds/crimson-moon.jpg", 750000],
    ["client/public/backgrounds/gt3-rs.jpg", 350000],
  ] as const) {
    const buf = readFileSync(fileURLToPath(new URL(base + f, import.meta.url)));
    assert.ok(buf[0] === 0xff && buf[1] === 0xd8, `${f} is a real JPEG`);
    assert.ok(size(f) >= min, `${f} carries the vivid pass-3 render (${size(f)} >= ${min})`);
  }
  // P143 — the wallpapers RETIRED from site themes; the profile catalog carries them
  const tb = read("client/src/components/layout/ThemeBackdrop.tsx");
  assert.ok(!tb.includes("THEME_IMAGES"), "P143 — image themes fully retired from the backdrop");
  const pb = read("client/src/lib/profile-backgrounds.tsx");
  assert.ok(pb.includes('"/backgrounds/fallen-crown.jpg"'), "wallpapers live on as profile backgrounds");
});

test("P141 §6 — security rules unchanged", () => {
  const rules = (JSON.parse(read("database.rules.json")) as any).rules;
  for (const path of ["economy", "inventory", "depositRequests", "withdrawals", "depositReceipts", "orders"]) {
    const node = rules[path];
    const write = node[".write"] ?? Object.entries(node).find(([k]) => k.startsWith("$"))?.[1]?.[".write"];
    assert.equal(write, false, `${path} client write still denied`);
  }
});
