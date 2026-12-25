#!/usr/bin/env python3
"""P131 — honesty relabel: replace Visa/Mastercard claims with the verified
crypto-primary reality in comments, user-facing strings and test pins."""
import io, sys

def patch(path, pairs):
    s = io.open(path, encoding="utf-8").read()
    for old, new in pairs:
        n = s.count(old)
        if n == 0:
            print(f"MISS  {path}: {old[:60]!r}")
            continue
        s = s.replace(old, new)
        print(f"OK({n}) {path}: {old[:48]!r} -> {new[:48]!r}")
    io.open(path, "w", encoding="utf-8").write(s)

BASE = "/home/z/my-project/"

patch(BASE + "api/_src/wallet/orders.ts", [
    ("// PHASE 130 — HighRiskPay rail (Visa/Mastercard deposits; a SEPARATE provider",
     "// PHASE 130 — HighRiskPay rail (card/crypto deposits; a SEPARATE provider"),
    ("// PHASE 130 — HIGHRISKPAY RAIL (Visa/Mastercard deposits; a SEPARATE provider",
     "// PHASE 130 — HIGHRISKPAY RAIL (card/crypto deposits; a SEPARATE provider"),
    ("/** deposit via HighRiskPay (Visa/Mastercard hosted checkout): credited ONLY",
     "/** deposit via HighRiskPay (hosted checkout — crypto-primary: USDT-TRON deposit\n"
     " *  address; card attempted via the provider's Transak on-ramp only when the\n"
     " *  provider has it active — P131): credited ONLY"),
    ('"Visa/Mastercard payments are not available — use the wallet balance or another payment method"',
     '"HighRiskPay payments are not available — use the wallet balance or another payment method"'),
    ("// PHASE 130 — Visa/Mastercard rail (HighRiskPay), same gate shape",
     "// PHASE 130 — HighRiskPay rail (card/crypto), same gate shape"),
])

patch(BASE + "api/_src/wallet/index.ts", [
    (" * highriskpay-    — P130 Visa/Mastercard deposits via HighRiskPay: the same",
     " * highriskpay-    — P130 HighRiskPay deposits (hosted checkout is crypto-\n"
     " *   checkout         primary; card attempted via the provider's on-ramp when\n"
     " *                    active — P131): the same"),
    ("// P130 — the HighRiskPay webhook (Visa/Mastercard deposits): same shape,",
     "// P130 — the HighRiskPay webhook (card/crypto deposits): same shape,"),
    ("// P130 — HighRiskPay Visa/Mastercard deposit rail (fails closed without",
     "// P130 — HighRiskPay deposit rail (fails closed without"),
])

patch(BASE + "client/src/pages/WalletPage.tsx", [
    ("// P130 — HighRiskPay (Visa/Mastercard) is a NEW rail: unlike Rampex it is",
     "// P130 — HighRiskPay is a NEW rail (hosted checkout: crypto USDT-TRON\n"
     "  // primary; card only when the provider's on-ramp is active — P131): unlike Rampex it is"),
    ("// P130 — the new Visa/Mastercard rail shows ONLY when the server",
     "// P130 — the HighRiskPay rail shows ONLY when the server"),
    ("{/* P130 — the HighRiskPay (Visa/Mastercard) rail note: the\n"
     "                    EXACT-amount promise (ABSORB — no added markup) and the\n"
     "                    honest crediting rule (a redirect alone never credits) */}",
     "{/* P130+P131 — the HighRiskPay rail note: honest disclosure that the\n"
     "                    checkout is crypto-primary (USDT-TRON deposit address)\n"
     "                    with card attempted via the provider's on-ramp, and that\n"
     "                    a redirect alone never credits */}"),
])

patch(BASE + "client/src/components/admin/PlatformAdmin.tsx", [
    ("Visa/Mastercard rail (ON by default; env fail-closed) */}",
     "rail — card checkout via the provider's on-ramp when active;\n"
     "                    crypto USDT-TRON otherwise (ON by default; env fail-closed) */}"),
])

patch(BASE + "tests/p113-rampex.test.ts", [
    ("// P130 — a THIRD rail (HighRiskPay Visa/Mastercard) joined the choice: the",
     "// P130 — a THIRD rail (HighRiskPay) joined the choice (P131: honestly\n// labelled — the checkout is crypto-primary, no fake card branding): the"),
    ("assert.ok(lang.includes('payWithHrp: \"Visa / Mastercard\"'), \"P130 — HRP labelled Visa / Mastercard\");",
     "assert.ok(lang.includes('payWithHrp: \"HighRiskPay\"'), \"P131 — HRP honestly labelled (no fake Visa/Mastercard claim)\");"),
])

# P131 forensic addendum to the core contract header
core = BASE + "api/_src/wallet/highriskpay-core.ts"
s = io.open(core, encoding="utf-8").read()
addendum = (
    " * P131 FORENSIC ADDENDUM (2026-12-08, verified live on the official public\n"
    " * demo checkout https://highriskpay.top/checkout): the engine's hosted\n"
    " * checkout renders the card interface as an embedded TRANSAK on-ramp\n"
    " * iframe. On the current environment that iframe URL carries an EMPTY\n"
    " * apiKey and points at the STAGING host (global-stg.transak.com); the\n"
    " * widget fails to load (HTTP 403 / refused to connect) and the checkout\n"
    " * effectively shows only the crypto rail: \"Merchant receives … USDT ·\n"
    " * tron\" + a TRON deposit address + status \"awaiting_payment\". There is NO\n"
    " * merchant-side or API-side parameter to force the card option (the SDK\n"
    " * surface is create/get/refund only). Card acquiring therefore requires\n"
    " * PROVIDER-SIDE activation (production Transak on-ramp + approval); the\n"
    " * page itself states \"a live test needs production Transak + a real card\".\n"
    " *\n"
)
anchor = " * Fail-closed: without HIGHRISK_PAY_API_KEY"
assert anchor in s, "core header anchor missing"
s = s.replace(anchor, addendum + anchor, 1)
io.open(core, "w", encoding="utf-8").write(s)
print("OK  core header addendum inserted")

# P131 honesty pin appended to the p130 test suite
t130 = BASE + "tests/p130-highriskpay.test.ts"
s = io.open(t130, encoding="utf-8").read()
pin = '''
// --------------------------------- §16 honest labelling (P131)
test("P130 §16 — P131 honesty: the rail is NOT labelled Visa/Mastercard; crypto-primary disclosed", () => {
  const lang = read("../client/src/lib/language-context.tsx");
  assert.ok(!lang.includes('payWithHrp: "Visa'), "no fake card branding on an unverified card rail");
  assert.ok(lang.includes('payWithHrp: "HighRiskPay"'), "the chip is labelled by provider name");
  assert.ok(lang.includes("USDT (TRON) deposit address"), "the note discloses the crypto-primary checkout reality");
  const orders = read("../api/_src/wallet/orders.ts");
  assert.ok(orders.includes('"HighRiskPay payments are not available'), "the gate message no longer claims card support");
});
'''
if "§16 honest labelling" not in s:
    s = s.rstrip() + "\n" + pin
    io.open(t130, "w", encoding="utf-8").write(s)
    print("OK  p130 §16 honesty pin appended")
else:
    print("SKIP p130 §16 already present")
