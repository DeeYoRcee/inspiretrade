#!/usr/bin/env python3
"""P134 — PART 1: remove the Rampex rail from the server completely.
402pay code paths are untouched. Historical RTDB rows (payments/, payRefs/,
rampexLinks/, rampexEvents/, rampexUnmatched, rampexExtraDeposits, ledger/)
are preserved — code removal only."""
import io, os

BASE = "/home/z/my-project/"
def rd(p): return io.open(BASE + p, encoding="utf-8").read()
def wr(p, s): io.open(BASE + p, "w", encoding="utf-8").write(s); print(f"OK  {p}")
def rep(s, old, new, what):
    n = s.count(old)
    assert n == 1, f"{what}: expected 1 match, found {n}"
    return s.replace(old, new)

# ---------------- orders.ts ----------------
p = "api/_src/wallet/orders.ts"
s = rd(p)
s = rep(s, """// PHASE 113 — Rampex rail (a SEPARATE provider next to 402pay — 402pay code
// paths above are untouched): pure core + thin adapter + the shared PUBLIC
// plan prices (VIP is never re-priced here) + the welcome-bundle/XP helpers
// the Whop grant path already uses.
import {
  readRampexConfig, decideRampexSettlement, normalizeRampexEvent,
  isValidCustomerEmail, extendPremiumUntil, VIP_PLAN_DAYS,
  type NormalizedRampexEvent, type RampexVipPlan,
} from "./rampex-core";
import { createRampexLink } from "./rampex";
import { PUBLIC_PLANS } from "../whop/webhook-core";
import { XP_RULES } from "../../../shared/xp";
import { grantVipWelcomeBundle } from "../whop/welcome";
import { getPlatformSettings } from "../lib/platform";
""", "", "orders rampex imports")
s = rep(s, """  // P113.3 — providers lookup failure is NOT a shutdown signal: Rampex keeps
  // its default-ON posture (env-config present) instead of hiding the rail.
  const providers""", """  // a providers lookup failure is NOT a shutdown signal — the pay402
  // posture (env-config fail-closed) holds instead of hiding the rail
  const providers""", "providers comment head")
s = rep(s, "  const providers = await paymentProvidersInfo().catch(() => ({ pay402: pay402Configured(), rampex: readRampexConfig() != null, rampexEmergencyOff: false }));",
          "  const providers = await paymentProvidersInfo().catch(() => ({ pay402: pay402Configured() }));", "listUserPayments providers catch")
s = rep(s, """    // P113 — which rails the client may offer (booleans only; P113.3 — Rampex
    // is ON by default and hides only while the admin emergency switch is set)
    providers,""",
"""    // which rails the client may offer (booleans only; P134 — Rampex removed)
    providers,""", "providers comment")
i = s.index("// ===========================================================================\n// PHASE 113 — RAMEPX RAIL")
j = s.index("/** P113 — the provider rows")
s = s[:i] + s[j:]
s = rep(s, """/** P113 — the provider rows `pay-status` reports to the client: which rails
 *  exist and whether Rampex is currently offered (P113.3: ON by default —
 *  only the admin emergency switch flips it). Booleans only — no secrets. */
export async function paymentProvidersInfo(): Promise<{ pay402: boolean; rampex: boolean; rampexEmergencyOff: boolean }> {
  const settings = await getPlatformSettings();
  const emergencyOff = settings.payments?.rampexEmergencyOff === true;
  return {
    pay402: pay402Configured(),
    rampex: readRampexConfig() != null && !emergencyOff,
    rampexEmergencyOff: emergencyOff,
  };
}""",
"""/** The provider rows `pay-status` reports to the client: which rails exist.
 *  Booleans only — no secrets. P134 — the Rampex rail is REMOVED; 402pay
 *  stays env-config fail-closed and unchanged. */
export async function paymentProvidersInfo(): Promise<{ pay402: boolean }> {
  return { pay402: pay402Configured() };
}""", "paymentProvidersInfo rewrite")
audit = "\n".join(l for l in s.splitlines() if "rampex" in l.lower() and "P134" not in l)
assert audit == "", "orders.ts still has rampex refs: " + audit[:300]
wr(p, s)

# ---------------- wallet/index.ts ----------------
p = "api/_src/wallet/index.ts"
s = rd(p)
s = rep(s, """import {
  createDepositCheckout, createPropCheckout, createPropOrderWallet, settle402Event, listUserPayments,
  createDepositRampexCheckout, createPropRampexCheckout, settleRampexEvent,
  rampexCheckoutEnabled, paymentProvidersInfo,
} from "./orders";
import { readPay402Config, verifyWebhookSignature, normalizeWebhookEvent, pickCheckoutSettings } from "./pay402-core";
import { readRampexConfig, verifyRampexSignature, normalizeRampexEvent as normalizeRampex, parseProviderStatus } from "./rampex-core";
import { fetchRampexProviderStatus } from "./rampex";
""",
"""import {
  createDepositCheckout, createPropCheckout, createPropOrderWallet, settle402Event, listUserPayments,
} from "./orders";
import { readPay402Config, verifyWebhookSignature, normalizeWebhookEvent, pickCheckoutSettings } from "./pay402-core";
""", "index imports")
i = s.index("""/**
 * P113 — Rampex webhook: POST /api/wallet?action=rampex-webhook (provider →""")
j = s.index("/** authed action wrapper: requireUser + JSON body → handler(uid, body) */")
s = s[:i] + s[j:]
s = rep(s, """  // P113 — the Rampex webhook: same shape, Rampex's own signature scheme
  if (action === "rampex-webhook") {
    try {
      return await handleRampexWebhook(req, res);
    } catch (e: any) {
      const status = e?.status || e?.statusCode || 500;
      return res.status(status).json({ error: e?.code || "INTERNAL", message: e?.message || "server error" });
    }
  }

""", "", "rampex-webhook routing")
s = rep(s, """      case "pay-settings":
        return await paySettingsProbe(req, res);
      // P113 — Rampex rail (OFF by default; every action re-checks the gate)
      case "rampex-checkout":
        return await guardUser(req, res, createDepositRampexCheckout);
      case "rampex-order":
        return await guardUser(req, res, createPropRampexCheckout);
      case "rampex-vip":
        // P119 (owner) — VIP via Rampex is REMOVED end-to-end: the Premium
        // page offers the Whop checkout only, and this rail now refuses so
        // the API cannot be used to bypass the UI. Prop purchases (rampex-
        // order) and wallet deposits (rampex-checkout) are untouched.
        return res.status(400).json({
          error: "RAMPEX_VIP_DISABLED",
          message: "VIP via Rampex is disabled — use the Whop checkout on the Premium page",
        });
      case "rampex-provider-status":
        return await guardUser(req, res, rampexProviderStatusAction);
      default:""",
"""      case "pay-settings":
        return await paySettingsProbe(req, res);
      default:""", "rampex switch cases")
assert "ampex" not in s, "index.ts still has rampex refs"
wr(p, s)

# ---------------- shared/roles.ts ----------------
p = "shared/roles.ts"
s = rd(p)
s = rep(s, """  /** PHASE 113.3 — payment provider switches (admin-controlled, server-side).
   *  402pay has no switch here (env-config fail-closed, unchanged). Rampex is
   *  ON by default: this field is the EMERGENCY OFF switch only. The retired
   *  P113 `rampexEnabled` field (default OFF) is intentionally no longer read,
   *  so a stale `rampexEnabled=false` row can never keep the rail hidden. */
  payments: {
    rampexEmergencyOff: boolean;
  };
  updatedAt: number | null;""",
"""  updatedAt: number | null;""", "roles type payments")
s = rep(s, "  payments: { rampexEmergencyOff: false },\n", "", "roles defaults payments")
s = rep(s, """    payments: {
      // boolean, OFF by default — only an explicit admin patch can flip the
      // emergency switch; a malformed patch can never disable a rail by
      // accident. (The retired `rampexEnabled` field is simply ignored.)
      rampexEmergencyOff: raw?.payments?.rampexEmergencyOff === undefined ? base.payments.rampexEmergencyOff : raw.payments.rampexEmergencyOff === true,
    },
""", "", "roles sanitize payments")
assert "ampex" not in s and "payments" not in s.lower().replace("payments:", "").replace("PAYMENT", ""), "roles.ts leftover"
wr(p, s)

# ---------------- partner union ----------------
p = "api/_src/lib/partner-core.ts"
s = rd(p)
s = rep(s, 'export function commissionKey(source: "402pay" | "wallet" | "rampex", artifactId: string): string {',
          'export function commissionKey(source: "402pay" | "wallet", artifactId: string): string {', "partner-core key")
s = rep(s, 'export function commissionRowId(source: "402pay" | "wallet" | "rampex", artifactId: string): string {',
          'export function commissionRowId(source: "402pay" | "wallet", artifactId: string): string {', "partner-core rowid")
wr(p, s)
p = "api/_src/lib/partner-ledger.ts"
s = rd(p)
s = rep(s, '  source: "402pay" | "wallet" | "rampex";',
          '  source: "402pay" | "wallet";', "partner-ledger source")
wr(p, s)

# ---------------- delete rampex-only files ----------------
for f in ["api/_src/wallet/rampex-core.ts", "api/_src/wallet/rampex.ts", "client/src/lib/rampex-email.ts",
          "scripts/rampex-apidocs-chunk.js", "scripts/rampex-docs-bundle.js"]:
    if os.path.exists(BASE + f):
        os.remove(BASE + f); print(f"DEL {f}")

# residual server audit
import subprocess
out = subprocess.run(["grep", "-rn", "-i", "rampex", "api/_src", "shared"], capture_output=True, text=True).stdout.strip()
lines = [x for x in out.split("\n") if x]
print("SERVER RESIDUAL:", len(lines))
for ln in lines[:8]: print("  ", ln[:140])
