#!/usr/bin/env python3
"""P134 — PART 4: Firebase rules + test migration.
- database.rules.json: depositReceipts + depositReceiptsIndex stay fully
  denied to clients (server/admin-SDK only; reads go through the authed
  endpoints). depositRequests keeps read-own/write-never.
- tests: p113-rampex deleted (its still-valid 402pay/PUBLIC_PLANS pins are
  re-homed), p114-116/p117/p120 rampex-only assertions removed, and the new
  p134 suite pins the whole feature + removal forensics."""
import io, json, re, os

BASE = "/home/z/my-project/"
def rd(p): return io.open(BASE + p, encoding="utf-8").read()
def wr(p, s): io.open(BASE + p, "w", encoding="utf-8").write(s); print(f"OK  {p}")

# ---------------- database.rules.json ----------------
p = "database.rules.json"
s = rd(p)
if "depositReceipts" not in s:
    old = '''  "depositRequests": {
   "$uid": {
    ".read": "$uid === auth.uid",
    ".write": false
   }
  },'''
    new = '''  "depositRequests": {
   "$uid": {
    ".read": "$uid === auth.uid",
    ".write": false
   }
  },
  "depositReceipts": {
   ".read": false,
   ".write": false
  },
  "depositReceiptsIndex": {
   ".read": false,
   ".write": false
  },'''
    assert s.count(old) == 1, "depositRequests rules block not found"
    s = s.replace(old, new)
    json.loads(s)  # sanity: still valid JSON
    wr(p, s)
else:
    print("SKIP rules (already patched)")

# ---------------- delete p113-rampex.test.ts ----------------
f = BASE + "tests/p113-rampex.test.ts"
if os.path.exists(f):
    os.remove(f); print("DEL tests/p113-rampex.test.ts")

# ---------------- new tests/p113-402pay-pins.test.ts (re-homed §24/§25) ----
PINS = '''/**
 * P134 — the still-valid 402pay / VIP-pricing pins from the retired
 * p113-rampex suite, re-homed after the Rampex rail was removed completely.
 * 402pay must keep working without modifications — these pins travel with it.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";

const read = (p: string): string => readFileSync(new URL(p, import.meta.url), "utf8");

test("P113 §24 (re-homed P134) — 402pay rail untouched (adapter + settlement intact)", async () => {
  const { makePaymentReference, verifyWebhookSignature } = await import("../api/_src/wallet/pay402-core.ts");
  assert.ok(makePaymentReference("DEP").startsWith("DEP-") && makePaymentReference("PROP").startsWith("PROP-"), "402pay references unchanged");
  const good = createHmac("sha256", "secret").update("id.ts.body", "utf8").digest("base64");
  assert.equal(verifyWebhookSignature("body", "v1," + good, "secret", "id", "ts"), true, "402pay verifier still accepts the documented tuple");
  assert.equal(verifyWebhookSignature("body", "v1," + good, "secret", "id", "ts+1"), false, "402pay verifier still rejects a tampered tuple");
  const orders = read("../api/_src/wallet/orders.ts");
  assert.ok(orders.includes("export async function settle402Event"), "402pay settlement untouched");
  assert.ok(orders.includes('provider: "402pay"'), "402pay checkout creation untouched");
  const pay402core = read("../api/_src/wallet/pay402-core.ts");
  assert.ok(pay402core.includes('fee_payer: "business"'), "402pay business-pays rule unchanged");
});

test("P113 §25 (re-homed P134) — VIP prices unchanged; shared settlement helpers intact", async () => {
  const { PUBLIC_PLANS } = await import("../api/_src/whop/webhook-core.ts");
  assert.deepEqual(PUBLIC_PLANS.map((p) => [p.key, p.price]), [["monthly", 4.99], ["yearly", 49.99]], "VIP prices untouched");
  const orders = read("../api/_src/wallet/orders.ts");
  assert.ok(orders.includes("await createAccount(uid, payment.label"), "settlement activates via the SAME createAccount");
  assert.ok(orders.includes('from "../../../shared/wallet'), "the SAME amount matcher as 402pay");
});
'''
wr("tests/p113-402pay-pins.test.ts", PINS)

# ---------------- p114-116-fixes / p117 / p120 rampex cleanup ----------------
def strip_rampex_tests(path):
    s = rd(path)
    # split into blocks on "\ntest(" boundaries, drop blocks mentioning rampex
    parts = re.split(r'(?=\ntest\()', s)
    kept = []
    dropped = 0
    for i, part in enumerate(parts):
        if i > 0 and re.search(r'[Rr]ampex', part[:200]):
            dropped += 1
            continue
        kept.append(part)
    s2 = "".join(kept)
    # line-level cleanup for rampex refs inside kept tests
    lines = s2.splitlines(keepends=True)
    out = [l for l in lines if "rampex" not in l.lower() or l.strip().startswith("*") and "removed" in l.lower()]
    s3 = "".join(out)
    wr(path, s3)
    print(f"OK  {path} (dropped {dropped} rampex tests)")

strip_rampex_tests("tests/p113-4-fixes.test.ts")
strip_rampex_tests("tests/p114-116-fixes.test.ts")
strip_rampex_tests("tests/p117-cert-export.test.ts")
strip_rampex_tests("tests/p120-partner-financial.test.ts")

# p120 §2g — rewrite "three credit sites" → two
p = "tests/p120-partner-financial.test.ts"
s = rd(p)
old = '''  const walletIdx = orders.indexOf("source: \\"wallet\\"");
  const pay402Idx = orders.indexOf("source: \\"402pay\\"");
  const rampexIdx = orders.indexOf("source: \\"rampex\\"");
  assert.ok(walletIdx > 0 && pay402Idx > 0 && rampexIdx > 0, "three credit sites");
  assert.ok(orders.slice(at("export async function settle402Event")).includes("creditPartnerCommission"), "402pay settle credits");
  assert.ok(orders.slice(at("export async function settleRampexEvent")).includes("creditPartnerCommission"), "rampex settle credits");'''
new = '''  const walletIdx = orders.indexOf("source: \\"wallet\\"");
  const pay402Idx = orders.indexOf("source: \\"402pay\\"");
  assert.ok(walletIdx > 0 && pay402Idx > 0, "two credit sites (P134 — the rampex rail is gone)");
  assert.ok(orders.slice(at("export async function settle402Event")).includes("creditPartnerCommission"), "402pay settle credits");'''
if old in s:
    s = s.replace(old, new)
    wr(p, s)
    print("OK  p120 §2g rewritten")
else:
    print("p120 §2g pattern not found — check manually")

# residual rampex audit in tests
import subprocess
out = subprocess.run(["grep", "-rn", "-i", "rampex", "tests"], capture_output=True, text=True).stdout.strip()
print("TEST RESIDUAL:", len([x for x in out.split("\n") if x]))
for ln in out.split("\n")[:6]:
    if ln: print("  ", ln[:140])
