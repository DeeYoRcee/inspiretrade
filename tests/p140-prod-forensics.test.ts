/**
 * P140 — production forensics hardening: (1) the DEPLOYED bundles (api/*.js)
 * themselves carry every fix — bundle freshness is now pinned, not assumed;
 * (2) stage logs in both admin handlers make every click traceable in Vercel
 * logs; (3) the Owner Panel auto-runs diag on mount and renders the owner
 * gate / recent server errors as a banner; (4) mutation errors surface their
 * CODE; (5) the wallpapers carry the second (2x-clarity) AI pass.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";

const base = "../";
const read = (p: string): string => readFileSync(fileURLToPath(new URL(base + p, import.meta.url)), "utf8");
const size = (p: string): number => statSync(fileURLToPath(new URL(base + p, import.meta.url))).size;

test("P140 §1 — the deployed api/admin.js bundle carries every fix (fresh, not stale)", () => {
  const b = read("api/admin.js");
  assert.ok(!b.includes("current?.kind"), "bundle has NO TDZ reference");
  assert.ok(b.includes('cur?.kind !== "prop"'), "P138 deposit fix IS in the bundle");
  assert.ok(b.includes("REASON_REQUIRED"), "P139 withdrawal reason requirement IS in the bundle");
  assert.ok(b.includes("payoutRef"), "P139 payout reference IS in the bundle");
  assert.ok(b.includes("[admin.deposits] stage="), "deposit stage logs ARE in the bundle");
  assert.ok(b.includes("[admin.withdrawals] stage="), "withdrawal stage logs ARE in the bundle");
  assert.ok(b.includes('action: "paid" | "rejected"') || b.includes('"paid", "rejected"'), "withdrawal actions intact");
  const w = read("api/wallet.js");
  assert.ok(w.includes('status: "pending"'), "requests are created as pending (casing matches the claim)");
  assert.ok(w.includes("decrementAmount"), "withdraw still deducts at request time");
});

test("P140 §2 — server-side stage logs in both admin handlers", () => {
  const d = read("api/_src/admin/deposits.ts");
  assert.ok(d.includes('console.log("[admin.deposits] stage=received"'), "received logged");
  assert.ok(d.includes('console.log("[admin.deposits] stage=claimed"'), "claimed logged");
  assert.ok(d.includes('console.log("[admin.deposits] stage=done"'), "done logged");
  const w = read("api/_src/admin/withdrawals.ts");
  for (const st of ["received", "claimed", "done"]) {
    assert.ok(w.includes(`[admin.withdrawals] stage=${st}`), `withdrawal ${st} logged`);
  }
  assert.ok(!d.includes("cardNumber") && !w.includes("cardNumber"), "no sensitive fields in logs");
});

test("P140 §3 — Owner Panel: error-code toasts (P152: the auto-diag banner REMOVED by the owner)", () => {
  const a = read("client/src/pages/AdminPage.tsx");
  // P152 (owner: "diag panelini olib tashla — endi nega kerak") — the
  // mount-time diag fetch and the gate/quota/error banner are GONE. The
  // equivalent-intent pins: the failure surface is now the error-code toast
  // path ONLY, which is fully retained:
  assert.ok(!a.includes('authedFetch("/api/admin?action=diag")'), "the mount-time diag fetch is removed");
  assert.ok(!a.includes("autoDiag"), "the diag banner state and JSX are removed");
  assert.ok(a.includes('console.error("[owner-panel]"'), "errors land in devtools with their code");
  for (const code of ["FORBIDDEN", "ALREADY_PROCESSED", "REASON_REQUIRED", "INVALID_REQUEST", "INTERNAL"]) {
    assert.ok(a.includes(`${code}: t("err`), `${code} maps to a human title`);
  }
  assert.equal((a.match(/onError: ownerErrorToast/g) || []).length >= 4, true, "all owner mutations surface error codes");
  const l = read("client/src/lib/language-context.tsx");
  for (const k of ["errForbidden", "errAlreadyProcessed", "errReasonRequired", "errInvalidRequest", "errInternal", "ownerGateTitle", "ownerGateBody", "ownerErrTitle"]) {
    assert.equal((l.match(new RegExp(k + ":", "g")) || []).length, 3, `${k} translated in all three locales`);
  }
});

test("P140 §4 — wallpapers carry the second AI pass (2x clarity)", () => {
  for (const [f, min] of [
    ["client/public/backgrounds/fallen-crown.jpg", 500000],
    ["client/public/backgrounds/crimson-moon.jpg", 650000],
    ["client/public/backgrounds/gt3-rs.jpg", 280000],
  ] as const) {
    const buf = readFileSync(fileURLToPath(new URL(base + f, import.meta.url)));
    assert.ok(buf[0] === 0xff && buf[1] === 0xd8, `${f} is a real JPEG`);
    assert.ok(size(f) >= min, `${f} carries the pass-2 render (${size(f)} >= ${min})`);
  }
  // P143 — pass-2 renders live in the profile catalog only
  const pb = read("client/src/lib/profile-backgrounds.tsx");
  assert.ok(pb.includes('"/backgrounds/fallen-crown.jpg"'), "pass-2 renders live in the profile catalog");
  const pc = read("client/src/components/terminal/PriceChart.tsx");
  assert.ok(pc.includes("mergedSettings.bgOpacity ?? 0.78"), "terminal 78% default holds (P152 clarity pass)");
});

test("P140 §5 — security rules unchanged (client writes still denied)", () => {
  const rules = (JSON.parse(read("database.rules.json")) as any).rules;
  for (const path of ["economy", "inventory", "depositRequests", "withdrawals", "depositReceipts", "orders"]) {
    const node = rules[path];
    const write = node[".write"] ?? Object.entries(node).find(([k]) => k.startsWith("$"))?.[1]?.[".write"];
    assert.equal(write, false, `${path} client write still denied`);
  }
});
