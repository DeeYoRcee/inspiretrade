#!/usr/bin/env python3
"""P134 — PART 4b: repair the tests whose rampex-only lines were stripped."""
import io

BASE = "/home/z/my-project/"
def rd(p): return io.open(BASE + p, encoding="utf-8").read()
def wr(p, s): io.open(BASE + p, "w", encoding="utf-8").write(s); print(f"OK  {p}")
def rep(s, old, new, what):
    if old not in s:
        assert new in s, f"{what}: neither old nor new present"
        return s
    assert s.count(old) == 1, f"{what}: multiple"
    return s.replace(old, new)

# 1. p114-116 — delete the §2d test (its subject, the rampex wallet hint, is gone)
p = "tests/p114-116-fixes.test.ts"
s = rd(p)
i = s.index('test("P115 §2d — the wallet provider hint is INFORMATIONAL')
j = s.index('// ------------------------------------------------------------- §3 P116 UX ---')
s = s[:i] + s[j:]
# 2. rewrite §3b — pin the 402pay webhook gates that STILL exist
s = rep(s, '''test("P116 §3b — backend payment verification is UNTOUCHED (webhook gates still in place)", () => {
  const orders = read("../api/_src/wallet/orders.ts");
  assert.ok(core.includes("customer_email: args.customerEmail,"), "create-link still sends the documented email");
  assert.ok(orders.includes("PAYMENT_EMAIL_REQUIRED"), "empty/invalid email is still refused server-side");
  // the webhook verify/settle code paths are unchanged (P113 §8–§22 keep passing)
});''', '''test("P116 §3b — backend payment verification is UNTOUCHED (webhook gates still in place)", () => {
  const index = read("../api/_src/wallet/index.ts");
  assert.ok(index.includes("verifyWebhookSignature(c, sigHeader, cfg.webhookSecret, webhookId, webhookTs)"), "the 402pay webhook still verifies signatures over the raw body");
  assert.ok(index.includes("if (!verified) {"), "unverifiable webhook deliveries are still rejected");
  const orders = read("../api/_src/wallet/orders.ts");
  assert.ok(orders.includes("export async function settle402Event"), "settlement untouched (P113 §8–§22 semantics preserved)");
});''', "p114 §3b rewrite")
wr(p, s)

# 3. p117 — restore the m503 line (was provider "rampex" → now 402pay)
p = "tests/p117-cert-export.test.ts"
s = rd(p)
s = rep(s, '''  assert.ok(!/rejected/.test(m530), "a 5xx is never framed as the customer's request being rejected");
  assert.ok(/temporarily unreachable/.test(m503) && /503/.test(m503), "503 → same framing");''',
'''  assert.ok(!/rejected/.test(m530), "a 5xx is never framed as the customer's request being rejected");
  const m503 = friendlyProviderError("402pay", 503, "HTTP 503");
  assert.ok(/temporarily unreachable/.test(m503) && /503/.test(m503), "503 → same framing");''', "p117 m503")
wr(p, s)

# 4. p120 §2g — rename to two rails
p = "tests/p120-partner-financial.test.ts"
s = rd(p)
s = rep(s, 'test("P120 §2g — all three settlement rails carry the commission hook (static pins)", async () => {',
          'test("P120 §2g — both settlement rails carry the commission hook (static pins, P134: rampex gone)", async () => {', "p120 title")
wr(p, s)

# 5. re-homed pins — point the shared-createAccount pin at the 402pay path
p = "tests/p113-402pay-pins.test.ts"
s = rd(p)
s = rep(s, 'assert.ok(orders.includes("await createAccount(uid, payment.label"), "settlement activates via the SAME createAccount");',
          'assert.ok(orders.includes("await createAccount(payment.uid, payment.label"), "settlement activates via the SAME createAccount (402pay path)");', "re-home createAccount pin")
wr(p, s)
print("DONE")
