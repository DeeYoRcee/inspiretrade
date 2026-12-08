#!/usr/bin/env python3
"""PHASE 132 — complete HighRiskPay removal.
Removes ONLY HighRiskPay-exclusive code; every other provider path
(402pay, Rampex, manual, crypto, whop) is untouched."""
import io, os

BASE = "/home/z/my-project/"

def cut(s, start, end):
    """remove [start, end) — both exact substrings; end stays."""
    i = s.index(start)
    j = s.index(end, i)
    return s[:i] + s[j:]

def rep(s, old, new, what, path=""):
    n = s.count(old)
    assert n == 1, f"{path}: expected 1 match for {what}, found {n}"
    return s.replace(old, new)

def save(path, s):
    io.open(BASE + path, "w", encoding="utf-8").write(s)
    print(f"OK  {path}")

# ---------------- 1. api/_src/wallet/index.ts ----------------
p = "api/_src/wallet/index.ts"
s = io.open(BASE + p, encoding="utf-8").read()
s = rep(s, """ * highriskpay-    — P130 HighRiskPay deposits (hosted checkout is crypto-
 *   checkout         primary; card attempted via the provider's on-ramp when
 *                    active — P131): the same
 *   checkout         architecture (pending row + hosted checkout; credited
 *                    ONLY by the verified webhook — a redirect never credits).
 * highriskpay-    — P130 webhook: signature-verified over the RAW body
 *   webhook          (highriskpay-core, the SDK's `90to-signature` scheme),
 *                    idempotent settlement. Never trusts a browser redirect.
 */""", " */", "header bullets")
s = rep(s, """  rampexCheckoutEnabled, paymentProvidersInfo,
  createDepositHighRiskPayCheckout, settleHighRiskPayEvent,
} from "./orders";""", """  rampexCheckoutEnabled, paymentProvidersInfo,
} from "./orders";""", "orders import")
s = rep(s, 'import { readHighRiskPayConfig, verifyWebhookSignature as verifyHighRiskPaySignature, normalizeWebhookEvent as normalizeHighRiskPay } from "./highriskpay-core";\n', "", "core import")
s = cut(s, """/**
 * P130 — HighRiskPay webhook: POST /api/wallet?action=highriskpay-webhook""",
        """/** P113 §9 — PUBLIC provider availability""")
s = rep(s, """  // P130 — the HighRiskPay webhook (card/crypto deposits): same shape,
  // the official SDK's 90to-signature scheme
  if (action === "highriskpay-webhook") {
    try {
      return await handleHighRiskPayWebhook(req, res);
    } catch (e: any) {
      const status = e?.status || e?.statusCode || 500;
      return res.status(status).json({ error: e?.code || "INTERNAL", message: e?.message || "server error" });
    }
  }

  try {""", "  try {", "webhook branch")
s = rep(s, """      // P130 — HighRiskPay deposit rail (fails closed without
      // its env secrets; the action re-checks the gate server-side)
      case "highriskpay-checkout":
        return await guardUser(req, res, createDepositHighRiskPayCheckout);
      default:""", "      default:", "checkout case")
save(p, s)

# ---------------- 2. api/_src/wallet/orders.ts ----------------
p = "api/_src/wallet/orders.ts"
s = io.open(BASE + p, encoding="utf-8").read()
s = rep(s, """// PHASE 130 — HighRiskPay rail (card/crypto deposits; a SEPARATE provider
// next to 402pay and Rampex — every function above is untouched). Same
// architecture: pure core + thin adapter + verified-webhook settlement.
import {
  readHighRiskPayConfig, decideHighRiskPaySettlement, sanitizeInvoiceKey,
  type NormalizedHighRiskPayEvent,
} from "./highriskpay-core";
import { createHighRiskPayInvoice, highriskPayConfigured } from "./highriskpay";
import { PUBLIC_PLANS } from "../whop/webhook-core";""", 'import { PUBLIC_PLANS } from "../whop/webhook-core";', "orders imports")
s = cut(s, """// ===========================================================================
// PHASE 130 — HIGHRISKPAY RAIL""", """/** P113 — the provider rows""")
s = rep(s, """export async function paymentProvidersInfo(): Promise<{ pay402: boolean; rampex: boolean; rampexEmergencyOff: boolean; highriskPay: boolean; highriskPayEmergencyOff: boolean }> {
  const settings = await getPlatformSettings();
  const emergencyOff = settings.payments?.rampexEmergencyOff === true;
  const hrpOff = settings.payments?.highriskPayEmergencyOff === true;
  return {
    pay402: pay402Configured(),
    rampex: readRampexConfig() != null && !emergencyOff,
    rampexEmergencyOff: emergencyOff,
    // PHASE 130 — HighRiskPay rail (card/crypto), same gate shape
    highriskPay: highriskPayConfigured() && !hrpOff,
    highriskPayEmergencyOff: hrpOff,
  };
}""", """export async function paymentProvidersInfo(): Promise<{ pay402: boolean; rampex: boolean; rampexEmergencyOff: boolean }> {
  const settings = await getPlatformSettings();
  const emergencyOff = settings.payments?.rampexEmergencyOff === true;
  return {
    pay402: pay402Configured(),
    rampex: readRampexConfig() != null && !emergencyOff,
    rampexEmergencyOff: emergencyOff,
  };
}""", "providers info")
save(p, s)

# ---------------- 3. shared/roles.ts ----------------
p = "shared/roles.ts"
s = io.open(BASE + p, encoding="utf-8").read()
s = rep(s, """  payments: {
    rampexEmergencyOff: boolean;
    /** PHASE 130 — HighRiskPay (Visa/Mastercard) emergency OFF switch, same
     *  semantics as the Rampex one: ON by default, only an explicit admin
     *  patch can stop the configured rail. */
    highriskPayEmergencyOff: boolean;
  };""", """  payments: {
    rampexEmergencyOff: boolean;
  };""", "type")
s = rep(s, "payments: { rampexEmergencyOff: false, highriskPayEmergencyOff: false },",
          "payments: { rampexEmergencyOff: false },", "base")
s = rep(s, "      highriskPayEmergencyOff: raw?.payments?.highriskPayEmergencyOff === undefined ? base.payments.highriskPayEmergencyOff : raw.payments.highriskPayEmergencyOff === true,\n", "", "sanitizer")
save(p, s)

# ---------------- 4. client/src/lib/platform-api.ts ----------------
p = "client/src/lib/platform-api.ts"
s = io.open(BASE + p, encoding="utf-8").read()
s = rep(s, """  /** P113.3 — payment switches (Rampex ON by default; the flag is the
   *  admin-only EMERGENCY OFF switch). P130 — the same semantics for the
   *  HighRiskPay Visa/Mastercard rail. */
  payments: { rampexEmergencyOff: boolean; highriskPayEmergencyOff: boolean };""", """  /** P113.3 — payment switches (Rampex ON by default; the flag is the
   *  admin-only EMERGENCY OFF switch). */
  payments: { rampexEmergencyOff: boolean };""", "client settings type")
save(p, s)

# ---------------- 5. client/src/pages/WalletPage.tsx ----------------
p = "client/src/pages/WalletPage.tsx"
s = io.open(BASE + p, encoding="utf-8").read()
s = rep(s, """  // P130 — HighRiskPay is a NEW rail (hosted checkout: crypto USDT-TRON
  // primary; card only when the provider's on-ramp is active — P131): unlike Rampex it is
  // hidden until pay-status confirms providers.highriskPay=true (fail-closed
  // UI for an unverified rail; the server re-checks every gate anyway)
  const [hrpOn, setHrpOn] = useState(false);
  const [payProvider, setPayProvider] = useState<"pay402" | "rampex" | "hrp">("pay402");""",
"""  const [payProvider, setPayProvider] = useState<"pay402" | "rampex">("pay402");""", "hrp state")
s = rep(s, """        ? authedFetch("/api/wallet?action=rampex-checkout", { amount: Number(depAmount), customerEmail: depEmail.trim() }) as Promise<{ ok?: boolean; checkoutUrl?: string; reference?: string; cardRouteOk?: CardRouteOk }>
        : payProvider === "hrp"
          ? authedFetch("/api/wallet?action=highriskpay-checkout", { amount: Number(depAmount) }) as Promise<{ ok?: boolean; checkoutUrl?: string; reference?: string; cardRouteOk?: CardRouteOk }>
          : authedFetch""", """        ? authedFetch("/api/wallet?action=rampex-checkout", { amount: Number(depAmount), customerEmail: depEmail.trim() }) as Promise<{ ok?: boolean; checkoutUrl?: string; reference?: string; cardRouteOk?: CardRouteOk }>
        : authedFetch""", "checkout mutation")
s = rep(s, """      authedFetch<{ providers?: { rampex?: boolean; highriskPay?: boolean } }>("/api/wallet?action=pay-status", {})
        .then((res) => {
          if (res?.providers) setRampexOn(res.providers.rampex !== false);
          // P130 — the HighRiskPay rail shows ONLY when the server
          // confirms it is configured and not emergency-disabled
          if (res?.providers) setHrpOn(res.providers.highriskPay === true);
        })
        .catch(() => { /* keep the default-ON posture for Rampex; HRP stays hidden */ });""",
"""      authedFetch<{ providers?: { rampex?: boolean } }>("/api/wallet?action=pay-status", {})
        .then((res) => {
          if (res?.providers) setRampexOn(res.providers.rampex !== false);
        })
        .catch(() => { /* keep the default-ON posture for Rampex */ });""", "mount effect")
s = rep(s, """                  {hrpOn && (
                    <button
                      type="button"
                      onClick={() => setPayProvider("hrp")}
                      className={cn(
                        "flex items-center gap-2 rounded-xl border px-3 py-2.5 text-start transition-colors",
                        payProvider === "hrp"
                          ? "border-violet-400/60 bg-violet-500/15 text-violet-100 shadow-[0_0_18px_-6px] shadow-violet-500/50"
                          : "border-border/60 bg-card/50 text-muted-foreground hover:border-violet-400/40",
                      )}
                    >
                      <Landmark className={cn("h-4 w-4 shrink-0", payProvider === "hrp" && "text-violet-300")} />
                      <span className="flex-1 text-xs font-bold">{t("payWithHrp")}</span>
                      {payProvider === "hrp" && <CheckCircle2 className="h-4 w-4 shrink-0 text-violet-300" />}
                    </button>
                  )}
                </div>""", "                </div>", "hrp chip")
s = rep(s, """                {/* P130+P131 — the HighRiskPay rail note: honest disclosure that the
                    checkout is crypto-primary (USDT-TRON deposit address)
                    with card attempted via the provider's on-ramp, and that
                    a redirect alone never credits */}
                {payProvider === "hrp" && (
                  <p className="text-[11px] leading-relaxed text-muted-foreground">{t("hrpNote")}</p>
                )}
                {payProvider === "rampex" && (""", "                {payProvider === \"rampex\" && (", "hrp note")
s = rep(s, 'disabled={checkoutMutation.isPending || !Number(depAmount) || Number(depAmount) < MIN_DEPOSIT || (payProvider === "rampex" && !rampexEmailOk) || (payProvider === "hrp" && !hrpOn)}',
          'disabled={checkoutMutation.isPending || !Number(depAmount) || Number(depAmount) < MIN_DEPOSIT || (payProvider === "rampex" && !rampexEmailOk)}', "button disabled")
s = rep(s, '{checkoutMutation.isPending ? t("depositing") : payProvider === "rampex" ? t("payWithRampexBtn") : payProvider === "hrp" ? t("payWithHrpBtn") : t("depositPayCard")}',
          '{checkoutMutation.isPending ? t("depositing") : payProvider === "rampex" ? t("payWithRampexBtn") : t("depositPayCard")}', "button label")
s = rep(s, 'import { CreditCard, Package, Zap, CheckCircle2, Landmark } from "lucide-react";',
          'import { CreditCard, Package, Zap, CheckCircle2 } from "lucide-react";', "lucide import")
save(p, s)

# ---------------- 6. client/src/components/admin/PlatformAdmin.tsx ----------------
p = "client/src/components/admin/PlatformAdmin.tsx"
s = io.open(BASE + p, encoding="utf-8").read()
s = rep(s, """                {/* P130 — the same emergency switch for the HighRiskPay
                    rail — card checkout via the provider's on-ramp when active;
                    crypto USDT-TRON otherwise (ON by default; env fail-closed) */}
                <label className="flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={s.payments?.highriskPayEmergencyOff === true} onChange={(e) => setForm({ ...s, payments: { ...s.payments, highriskPayEmergencyOff: e.target.checked } })} className="h-4 w-4" />
                  <span className={s.payments?.highriskPayEmergencyOff ? "font-semibold text-amber-400" : "text-muted-foreground"}>{t("adminHrpEmergencyOff")}</span>
                </label>
              </div>""", "              </div>", "admin switch")
save(p, s)

# ---------------- 7. client/src/lib/language-context.tsx ----------------
p = "client/src/lib/language-context.tsx"
lines = io.open(BASE + p, encoding="utf-8").read().split("\n")
keep = [ln for ln in lines if not (
    ln.startswith("  payWithHrp") or ln.startswith("  hrpNote:") or ln.startswith("  adminHrpEmergencyOff:"))]
removed = len(lines) - len(keep)
assert removed == 16, f"language-context: expected to remove 16 HRP lines, removed {removed}"
io.open(BASE + p, "w", encoding="utf-8").write("\n".join(keep))
print(f"OK  {p} (-{removed} lines)")

# ---------------- 8. tests/p113-rampex.test.ts ----------------
p = "tests/p113-rampex.test.ts"
s = io.open(BASE + p, encoding="utf-8").read()
s = rep(s, """// ---------------------------------- §26.1 visible options, 402pay default
// P130 — a THIRD rail (HighRiskPay) joined the choice (P131: honestly
// labelled — the checkout is crypto-primary, no fake card branding): the
// 402pay chip stays unconditional, Rampex + HRP are the conditional ones,
// and 402pay remains the initial selection. Assertions updated in place.
test("P113.3 §26.1 — Wallet shows BOTH providers by default; 402pay stays the initial selection", () => {
  const wallet = read("../client/src/pages/WalletPage.tsx");
  // the 402pay chip is unconditional; the Rampex and HRP chips are conditional
  assert.ok(wallet.includes('onClick={() => setPayProvider("pay402")}'), "402pay chip always rendered");
  assert.ok(wallet.includes("{rampexOn && ("), "Rampex chip is conditional");
  assert.ok(wallet.includes("{hrpOn && ("), "P130 — the HighRiskPay chip is conditional (fail-closed UI)");
  assert.ok(wallet.includes('useState<"pay402" | "rampex" | "hrp">("pay402")'), "402pay remains the INITIAL selected provider");
  // separate methods, never merged: distinct actions behind each choice
  assert.ok(wallet.includes('"/api/wallet?action=rampex-checkout"'), "Rampex selection → rampex-checkout action");
  assert.ok(wallet.includes('"/api/wallet?action=checkout"'), "402pay selection → the untouched checkout action");
  assert.ok(wallet.includes('"/api/wallet?action=highriskpay-checkout"'), "P130 — HRP selection → highriskpay-checkout action");
  // the provider labels are distinct SHORT strings (P113.4 — the long
  // descriptors were removed from the chips and the button by owner request)
  const lang = read("../client/src/lib/language-context.tsx");
  assert.ok(lang.includes('payWithCard: "402pay"'), "402pay option labelled as its own method");
  assert.ok(lang.includes('payWithRampex: "Rampex"'), "Rampex option labelled as its own method");
  assert.ok(lang.includes('payWithRampexBtn: "Continue to payment"'), "the deposit button uses a friendly action label (P116)");
  assert.ok(lang.includes('payWithHrp: "HighRiskPay"'), "P131 — HRP honestly labelled (no fake Visa/Mastercard claim)");
});""",
"""// ---------------------------------- §26.1 visible options, 402pay default
// P132 — the retired P130 HighRiskPay rail is REMOVED end-to-end: the choice
// is 402pay (unconditional default) vs Rampex (conditional), with zero
// highriskpay references left anywhere in the wallet surface.
test("P113.3 §26.1 — Wallet shows BOTH providers by default; 402pay stays the initial selection", () => {
  const wallet = read("../client/src/pages/WalletPage.tsx");
  // the 402pay chip is unconditional; the Rampex chip is conditional
  assert.ok(wallet.includes('onClick={() => setPayProvider("pay402")}'), "402pay chip always rendered");
  assert.ok(wallet.includes("{rampexOn && ("), "Rampex chip is conditional");
  assert.ok(wallet.includes('useState<"pay402" | "rampex">("pay402")'), "402pay remains the INITIAL selected provider");
  // separate methods, never merged: distinct actions behind each choice
  assert.ok(wallet.includes('"/api/wallet?action=rampex-checkout"'), "Rampex selection → rampex-checkout action");
  assert.ok(wallet.includes('"/api/wallet?action=checkout"'), "402pay selection → the untouched checkout action");
  // P132 — the removed rail is fully gone from the wallet surface
  assert.ok(!wallet.includes("highriskpay") && !wallet.includes("hrp"), "no HighRiskPay references remain in WalletPage");
  // the provider labels are distinct SHORT strings (P113.4 — the long
  // descriptors were removed from the chips and the button by owner request)
  const lang = read("../client/src/lib/language-context.tsx");
  assert.ok(lang.includes('payWithCard: "402pay"'), "402pay option labelled as its own method");
  assert.ok(lang.includes('payWithRampex: "Rampex"'), "Rampex option labelled as its own method");
  assert.ok(lang.includes('payWithRampexBtn: "Continue to payment"'), "the deposit button uses a friendly action label (P116)");
  assert.ok(!lang.includes("payWithHrp") && !lang.includes("hrpNote") && !lang.includes("adminHrpEmergencyOff"), "P132 — all HRP translations removed");
});""", "§26.1")
s = rep(s, """  // P130/P131 — the HighRiskPay rail has the same emergency switch shape
  assert.ok(admin.includes("highriskPayEmergencyOff: e.target.checked } }"), "the HRP switch persists the same way (other switch preserved)");
""", "", "§26.3 pin")
s = rep(s, """  const client = read("../client/src/lib/platform-api.ts");
  assert.ok(client.includes("payments: { rampexEmergencyOff: boolean; highriskPayEmergencyOff: boolean }"), "client settings type matches the server (P130 added the HRP switch)");""",
"""  const client = read("../client/src/lib/platform-api.ts");
  assert.ok(client.includes("payments: { rampexEmergencyOff: boolean }"), "client settings type matches the server");
  // P132 — the retired HighRiskPay switch is gone from both sides
  assert.ok(!client.includes("highriskPayEmergencyOff") && !orders.includes("highriskPay"), "no HighRiskPay provider/switch references remain");""", "§26.4")
save(p, s)

# ---------------- 9. delete files ----------------
for f in ["api/_src/wallet/highriskpay-core.ts", "api/_src/wallet/highriskpay.ts",
          "tests/p130-highriskpay.test.ts", "scripts/p131_relabel.py"]:
    os.remove(BASE + f)
    print(f"DEL {f}")

# ---------------- 10. residual check ----------------
import subprocess
out = subprocess.run(["grep", "-rn", "-i", "highriskpay\\|HIGHRISK_PAY\\|hrpRefs\\|90to-signature\\|settleHighRiskPayEvent\\|hrpNote\\|payWithHrp",
                      "api/_src", "client/src", "shared", "tests", "scripts"],
                     capture_output=True, text=True).stdout.strip()
residual = [ln for ln in out.split("\n") if ln and "p131_relabel" not in ln]
print("RESIDUAL:", len(residual))
for ln in residual[:12]:
    print("  ", ln[:130])
