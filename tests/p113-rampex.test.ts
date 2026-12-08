/**
 * PHASE 113 — Rampex payment gateway integration (25-point test matrix).
 *
 * Everything external is MOCKED: no real Rampex API call, no real payment,
 * no secret values. The HMAC test vector below is the OFFICIAL one published
 * in the Rampex api-docs ("Verifying Webhooks"): secret
 * whsec_sample_secret_7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c over the documented
 * one-line JSON body → the documented expected signature. (The phase brief
 * quoted that same signature with a different secret — that pair does NOT
 * verify; both variants are covered here honestly.)
 *
 * Coverage map (brief §12):
 *   1 key config · 2 link creation · 3 invalid amount · 4 invalid email
 *   5 missing env · 6 API timeout · 7 invalid API response
 *   8 invalid webhook signature · 9 valid signature (vector)
 *   10 malformed payload · 11 unknown event · 12 payment.completed
 *   13 payment.expired · 14 payment.extra_deposit · 15 duplicate delivery
 *   16 concurrent delivery · 17 duplicate VIP · 18 duplicate prop
 *   19 wrong amount · 20 wrong currency · 21 unknown link
 *   22 disabled provider · 23 unauthorized admin · 24 402pay regression
 *   25 VIP/prop purchase regression
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

import {
  readRampexConfig, verifyRampexSignature, buildCreateLinkRequest, parseCreateLinkResponse,
  parsePaymentStatus, parseProviderStatus, normalizeRampexEvent, decideRampexSettlement,
  isValidCustomerEmail, extendPremiumUntil, premiumUntilFor, VIP_PLAN_DAYS,
  RAMPEX_VECTOR_SECRET, RAMPEX_VECTOR_SIG, RAMPEX_VECTOR_BODY,
  type NormalizedRampexEvent,
} from "../api/_src/wallet/rampex-core.ts";

// the ADAPTER is imported with mocked fetch only (no live request possible):
// the pure functions above never touch the network at all.
const ENV = { RAMPEX_API_KEY: "test-key", RAMPEX_WEBHOOK_SECRET: "test-whsec" } as NodeJS.ProcessEnv;

const completedEvent = (over: Record<string, unknown> = {}): NormalizedRampexEvent =>
  normalizeRampexEvent({
    event: "payment.completed", link_id: "lnk-1", status: "completed",
    amount: 100, currency: "USD", received_amount: 100,
    metadata: { order_id: "REF-1" },
    ...over,
  });

// ---------------------------------------------------------------- §1 config
test("P113 §1/§5 — Rampex config: fail-closed without BOTH env secrets", () => {
  const cfg = readRampexConfig(ENV);
  assert.ok(cfg && cfg.apiKey === "test-key" && cfg.apiUrl === "https://api.rampex.io", "both secrets → config with the documented base URL");
  assert.equal(readRampexConfig({} as NodeJS.ProcessEnv), null, "no env → rail does not exist");
  assert.equal(readRampexConfig({ RAMPEX_API_KEY: "k" } as NodeJS.ProcessEnv), null, "key without webhook secret → null");
  assert.equal(readRampexConfig({ RAMPEX_WEBHOOK_SECRET: "s" } as NodeJS.ProcessEnv), null, "webhook secret without key → null");
});

// ------------------------------------------------- §2 link creation (mocked)
test("P113 §2 — payment-link creation: documented request + response parse", async () => {
  const req = buildCreateLinkRequest(readRampexConfig(ENV)!, {
    amountUsd: 100.5, reference: "DEP-TEST-1", description: "InspireTrade wallet deposit", customerEmail: "user@example.com",
  });
  assert.equal(req.url, "https://api.rampex.io/api-create-payment-link", "documented endpoint");
  assert.equal(req.headers["X-API-Key"], "test-key", "documented auth header");
  assert.deepEqual(req.body, {
    amount: 100.5, currency: "USD", customer_email: "user@example.com",
    provider: "hosted", description: "InspireTrade wallet deposit", order_id: "DEP-TEST-1",
  }, "documented body: number amount, USD, hosted, our reference as order_id");

  // adapter: the response shape is EXACTLY the documented one; fetch is mocked
  process.env.RAMPEX_API_KEY = "test-key";
  process.env.RAMPEX_WEBHOOK_SECRET = "test-whsec";
  const { createRampexLink } = await import("../api/_src/wallet/rampex.ts");
  let calledUrl = "";
  const mockFetch = (async (url: string) => {
    calledUrl = String(url);
    return {
      ok: true, status: 200,
      json: async () => ({ success: true, data: { link_id: "1736515200-abc123", redirect_url: "https://checkout.rampex.io/x", payment_url: "https://checkout.rampex.io/y" } }),
    } as any;
  }) as unknown as typeof fetch;
  const out = await createRampexLink({ amountUsd: 100.5, reference: "DEP-TEST-1", description: "d", email: "user@example.com" }, mockFetch);
  assert.ok(calledUrl.endsWith("/api-create-payment-link"));
  assert.deepEqual(out, { checkoutUrl: "https://checkout.rampex.io/x", linkId: "1736515200-abc123" });

  assert.deepEqual(parseCreateLinkResponse({ success: false }), { linkId: null, checkoutUrl: null }, "§7 invalid API response → no url");
});

// ------------------------------------------------------- §3/§19/§20 amounts
test("P113 §3/§19/§20 — amount + currency guards on the settlement path", () => {
  const payment = { status: "pending", kind: "deposit", amountUsd: 100, uid: "u1" };
  const wrongAmount = decideRampexSettlement(completedEvent({ received_amount: 50, amount: 100 }), payment);
  assert.equal(wrongAmount.action, "mismatch-parked", "underpaid → parked for review, never credited");
  assert.equal(wrongAmount.finalStatus, "mismatch");
  assert.equal(decideRampexSettlement(completedEvent({ received_amount: 120, amount: 120 }), payment).action, "mismatch-parked", "overpaid → parked too");
  const wrongCurrency = decideRampexSettlement(completedEvent({ currency: "USDT" }), payment);
  assert.equal(wrongCurrency.action, "currency-mismatch-parked", "non-USD → parked");
  // the CHECKOUT path validates amounts server-side as well (source pin)
  const orders = read("../api/_src/wallet/orders.ts");
  assert.ok(orders.includes("AMOUNT_TOO_SMALL") && orders.includes("MIN_DEPOSIT_USD"), "rampex deposit checkout enforces the same minimum");
});

// ------------------------------------------------------------- §4 email
test("P113 §4 — invalid customer email refused at checkout", () => {
  assert.equal(isValidCustomerEmail("user@example.com"), true);
  assert.equal(isValidCustomerEmail("no-at-sign"), false);
  assert.equal(isValidCustomerEmail("a@b"), false);
  assert.equal(isValidCustomerEmail(""), false);
  const orders = read("../api/_src/wallet/orders.ts");
  assert.ok(orders.includes("PAYMENT_EMAIL_REQUIRED"), "checkout refuses without a VALID email");
});

// -------------------------------------------- §8/§9 signature verification
test("P113 §8/§9 — webhook signature: raw-body HMAC-SHA256 hex, constant-time", () => {
  // the OFFICIAL docs vector
  assert.equal(
    verifyRampexSignature(RAMPEX_VECTOR_BODY, RAMPEX_VECTOR_SIG, RAMPEX_VECTOR_SECRET),
    true,
    "the documented secret+body+signature triple verifies",
  );
  // wrong signature → reject
  assert.equal(verifyRampexSignature(RAMPEX_VECTOR_BODY, "0".repeat(64), RAMPEX_VECTOR_SECRET), false);
  // tampered body → reject
  assert.equal(verifyRampexSignature(RAMPEX_VECTOR_BODY + " ", RAMPEX_VECTOR_SIG, RAMPEX_VECTOR_SECRET), false);
  // the brief's secret over the same body (computed from the verified construction)
  assert.equal(
    verifyRampexSignature(RAMPEX_VECTOR_BODY, "a3b87a8324e182aaba63144054ee067fce87c1be534482edc0f14567445c30b0", "test_webhook_secret_12345"),
    true,
    "same construction with another secret (brief's variant, expected sig computed)",
  );
  // defensive sha256= prefix + case-insensitivity
  assert.equal(verifyRampexSignature(RAMPEX_VECTOR_BODY, "SHA256=" + RAMPEX_VECTOR_SIG, RAMPEX_VECTOR_SECRET), true);
  // missing pieces → reject
  assert.equal(verifyRampexSignature(RAMPEX_VECTOR_BODY, undefined, RAMPEX_VECTOR_SECRET), false);
  assert.equal(verifyRampexSignature("", RAMPEX_VECTOR_SIG, RAMPEX_VECTOR_SECRET), false);
  const walletIndex = read("../api/_src/wallet/index.ts");
  const sigCheck = walletIndex.indexOf("verifyRampexSignature(c, sig, cfg.webhookSecret)");
  const parsePoint = walletIndex.indexOf("normalizeRampex(safeParse(");
  assert.ok(sigCheck > -1 && parsePoint > sigCheck, "§5/§11 signature is verified BEFORE any JSON parsing");
});

// ------------------------------------------ §10/§11 payload hardening
test("P113 §10/§11 — malformed payloads + unknown events can never grant", () => {
  for (const bad of [null, undefined, "string", 42, [], { event: 1 }]) {
    const e = normalizeRampexEvent(bad);
    assert.equal(e.event, "unknown", "malformed → unknown event");
    assert.notEqual(e.event, "payment.completed");
  }
  const refunded = normalizeRampexEvent({ event: "payment.refunded", link_id: "lnk-1", status: "completed", metadata: { order_id: "REF-1" } });
  assert.equal(refunded.event, "unknown");
  assert.equal(decideRampexSettlement(refunded, { status: "pending", kind: "deposit", amountUsd: 100 }).action, "ignored:pending", "unknown event → no grant");
  // the docs' differing field-name variants ALL resolve
  const v1 = normalizeRampexEvent({ event: "payment.completed", payment_link_id: "pl-1", status: "completed", amount: "100.50", woo_order_id: "WO-9" });
  assert.equal(v1.linkId, "pl-1", "payment_link_id variant");
  assert.equal(v1.amountUsd, 100.5, "string amount variant");
  assert.equal(v1.reference, "WO-9", "woo_order_id variant");
  const v2 = normalizeRampexEvent({ event: "payment.completed", metadata: { order_id: "ORDER-98765" } });
  assert.equal(v2.reference, "ORDER-98765", "metadata.order_id variant (the docs vector shape)");
});

// ------------------------------------------------ §12/§13/§14/§21 events
test("P113 §12 — payment.completed settles each kind (behind the claim)", () => {
  const payment = { status: "pending", kind: "deposit", amountUsd: 100, uid: "u1" };
  const d = decideRampexSettlement(completedEvent(), payment);
  assert.deepEqual(d, { action: "deposit-credited", requiresExclusiveClaim: true, finalStatus: "paid" });
  assert.equal(decideRampexSettlement(completedEvent(), { status: "pending", kind: "prop", amountUsd: 100 }).action, "prop-created");
  assert.equal(decideRampexSettlement(completedEvent({ amount: 4.99, received_amount: 4.99 }), { status: "pending", kind: "vip", amountUsd: 4.99, vipPlan: "monthly" }).action, "vip-granted");
  // §18/§17 — the grant branches run behind the exclusive settlement claim
  const orders = read("../api/_src/wallet/orders.ts");
  assert.ok(orders.includes("const exclusive = await claimSettlement(payRef);"), "grants take the exclusive claim (concurrent deliveries)");
});

test("P113 §13 — payment.expired marks expired and NEVER grants", () => {
  const d = decideRampexSettlement(normalizeRampexEvent({ event: "payment.expired", link_id: "lnk-1", metadata: { order_id: "REF-1" } }), { status: "pending", kind: "deposit", amountUsd: 100 });
  assert.deepEqual(d, { action: "marked-expired", requiresExclusiveClaim: false, finalStatus: "expired" });
  assert.notEqual(d.action, "deposit-credited");
});

test("P113 §14 — payment.extra_deposit is recorded, never a grant", () => {
  const d = decideRampexSettlement(normalizeRampexEvent({ event: "payment.extra_deposit", link_id: "lnk-1", received_amount: 5 }), { status: "paid", kind: "deposit", amountUsd: 100 });
  assert.equal(d.action, "extra-deposit-recorded");
  assert.equal(d.finalStatus, null, "no status flip toward paid");
  assert.equal(d.requiresExclusiveClaim, false);
  const orders = read("../api/_src/wallet/orders.ts");
  assert.ok(orders.includes("rampexExtraDeposits") && orders.includes("rampex_extra_deposit"), "extra deposits land in a review node + ledger");
});

// ---------------------------------------------- §15/§16/§17/§18 replay safe
test("P113 §15/§16/§17/§18 — duplicate + concurrent deliveries never grant twice", () => {
  for (const kind of ["deposit", "prop", "vip"]) {
    const d = decideRampexSettlement(completedEvent(), { status: "paid", kind, amountUsd: 100 });
    assert.equal(d.action, "already-settled", `${kind}: a settled payment replays as a no-op`);
    assert.equal(d.requiresExclusiveClaim, false);
  }
  // pending rows with an exclusive claim held by a live attempt lose the race
  const orders = read("../api/_src/wallet/orders.ts");
  assert.ok(orders.includes("if (!exclusive) return { ok: true, action: \"already-settled\" };"), "the claim loser answers already-settled");
  // VIP extension math: only extends, never shortens; deterministic per plan
  const now = 1_700_000_000_000;
  assert.equal(premiumUntilFor("monthly", now), now + VIP_PLAN_DAYS.monthly * 86_400_000);
  assert.equal(premiumUntilFor("yearly", now), now + VIP_PLAN_DAYS.yearly * 86_400_000);
  assert.equal(extendPremiumUntil(now + 10 * 86_400_000, "monthly", now), now + 10 * 86_400_000 + 30 * 86_400_000, "existing time is preserved, then extended");
});

// ------------------------------------------------------------ §21 unknown
test("P113 §21 — unknown links park for investigation, never grant", () => {
  const d = decideRampexSettlement(completedEvent({ metadata: {}, order_id: undefined }), null);
  assert.equal(d.action, "ignored:unknown-link");
  assert.equal(d.finalStatus, null);
  const orders = read("../api/_src/wallet/orders.ts");
  assert.ok(orders.includes("rampexUnmatched"), "unmatched events are parked in RTDB for admin review");
});

// ------------------------------------------------- §22 provider default ON
test("P113 §22/P113.3 — Rampex ON by default; only the admin EMERGENCY switch stops it", () => {
  const def = sanitizePlatformSettings({});
  assert.equal(def.payments.rampexEmergencyOff, false, "factory default ON");
  assert.equal(PLATFORM_SETTINGS_DEFAULTS.payments.rampexEmergencyOff, false);
  assert.equal(sanitizePlatformSettings({ payments: { rampexEmergencyOff: true } }).payments.rampexEmergencyOff, true, "admin can emergency-stop");
  assert.equal(sanitizePlatformSettings({ payments: { rampexEmergencyOff: "yes" } }).payments.rampexEmergencyOff, false, "truthy junk can NOT disable by accident");
  assert.equal(sanitizePlatformSettings({ payments: { rampexEmergencyOff: 1 } }).payments.rampexEmergencyOff, false);
  // the retired P113 `rampexEnabled` field must have NO effect either way —
  // a stale rampexEnabled=false row in production can never keep the rail hidden
  assert.equal(sanitizePlatformSettings({ payments: { rampexEnabled: false } }).payments.rampexEmergencyOff, false, "stale old OFF is ignored");
  assert.equal(sanitizePlatformSettings({ payments: { rampexEnabled: true } }).payments.rampexEmergencyOff, false, "stale old ON is ignored too");
  const orders = read("../api/_src/wallet/orders.ts");
  assert.ok(orders.includes("settings.payments?.rampexEmergencyOff !== true"), "every rampex checkout re-checks the emergency gate (default ON)");
  assert.ok(orders.includes("rampex: readRampexConfig() != null && !emergencyOff"), "pay-status reports the rail ON unless the emergency switch is set");
  const walletIndex = read("../api/_src/wallet/index.ts");
  assert.ok(walletIndex.includes("action === \"rampex-webhook\""), "webhook action exists (settlement works even while checkouts are off)");
  const premium = read("../client/src/pages/PremiumPage.tsx");
  const wallet = read("../client/src/pages/WalletPage.tsx");
  const dialog = read("../client/src/components/prop/PropPurchaseDialog.tsx");
  // P119 (owner) — Premium is Whop-only now: the Rampex VIP rail is removed
  // there, while the wallet-deposit and prop-purchase rails stay default-ON.
  assert.ok(!premium.includes("rampex !== false") && !premium.includes("rampex-vip"),
    "PremiumPage no longer offers Rampex at all (Whop checkout only)");
  for (const [name, src] of [["WalletPage", wallet], ["PropPurchaseDialog", dialog]] as const) {
    assert.ok(src.includes("rampex !== false"), `${name} offers Rampex by default and hides it ONLY on an explicit server OFF`);
    assert.ok(src.includes("useState(true)"), `${name} starts with the default-ON posture (no hiding before the first status answer)`);
  }
});

// ---------------------------------------------------- §23 admin gating
test("P113 §23 — provider switch is admin-only (settings matrix)", () => {
  const idx = read("../api/_src/admin/index.ts");
  assert.ok(idx.includes('"admin-settings-save": { GET: false'), "settings save is POST-only");
  const platform = read("../api/_src/admin/platform.ts");
  assert.ok(platform.includes("assertRole(role, \"settings.write\")"), "saveSettings asserts the settings.write role");
  const walletIndex = read("../api/_src/wallet/index.ts");
  assert.ok(walletIndex.includes("case \"rampex-provider-status\":\n        return await guardUser(req, res, rampexProviderStatusAction);"), "provider status is authed");
});

// ------------------------------------------ §24 402pay regression pins
test("P113 §24 — 402pay rail untouched (adapter + settlement intact)", async () => {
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

// ------------------------------ §25 VIP + prop purchase regression pins
test("P113 §25 — VIP prices/rules unchanged; prop pricing path shared", async () => {
  const { PUBLIC_PLANS } = await import("../api/_src/whop/webhook-core.ts");
  assert.deepEqual(PUBLIC_PLANS.map((p) => [p.key, p.price]), [["monthly", 4.99], ["yearly", 49.99]], "VIP prices untouched");
  const orders = read("../api/_src/wallet/orders.ts");
  assert.ok(orders.includes("PUBLIC_PLANS.find((p) => p.key === plan)"), "Rampex VIP reads the SAME plan table (never re-priced)");
  assert.ok(orders.includes("await resolveChallenge(body)"), "Rampex prop uses the SAME server-side validation/pricing");
  assert.ok(orders.includes("await createAccount(uid, payment.label"), "settlement activates via the SAME createAccount");
  const core = read("../api/_src/wallet/rampex-core.ts");
  assert.ok(core.includes('from "../../../shared/wallet'), "the SAME amount matcher as 402pay");
});

// ------------------------------------------- secrets hygiene + retry shape
test("P113 §13b — secrets never in client code/logs; webhook answers fast", () => {
  const core = read("../api/_src/wallet/rampex-core.ts");
  const adapter = read("../api/_src/wallet/rampex.ts");
  for (const f of [core, adapter]) {
    assert.ok(!/rx_live_[A-Za-z0-9]{10,}/.test(f), "no live key material in source");
    assert.ok(!/console\.(log|error)\(.*(apiKey|webhookSecret)/.test(f), "secrets are never logged");
  }
  const walletIndex = read("../api/_src/wallet/index.ts");
  assert.ok(walletIndex.includes("action: \"already-processed\""), "retried deliveries answer 200 fast (dedupe marker)");
  const client = read("../client/src/lib/platform-api.ts") + read("../client/src/components/admin/PlatformAdmin.tsx") + read("../client/src/pages/WalletPage.tsx") + read("../client/src/pages/PremiumPage.tsx");
  assert.ok(!client.includes("RAMPEX_API_KEY") && !client.includes("RAMPEX_WEBHOOK_SECRET"), "no secret name/value reaches the browser bundle");
});

import { sanitizePlatformSettings, PLATFORM_SETTINGS_DEFAULTS } from "../shared/roles.ts";

// ===========================================================================
// PHASE 113.3 — dual deposit providers: default-ON Rampex + Wallet UI fix
// ===========================================================================

// ---------------------------------- §26.1 visible options, 402pay default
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
});

// --------------------------- §26.2 initial-load status fetch (P113.2 fix)
test("P113.3 §26.2 — Wallet fetches pay-status on mount (unless returning from checkout) and a failure never hides Rampex", () => {
  const wallet = read("../client/src/pages/WalletPage.tsx");
  assert.ok(wallet.includes("returningFromCheckout"), "mount fetch exists and is skipped on a return-from-checkout load (no duplicate request)");
  assert.ok(wallet.includes('"/api/wallet?action=pay-status"'), "mount fetch reuses the existing authed pay-status endpoint");
  assert.ok(wallet.includes("keep the default-ON posture"), "a failed status lookup does NOT hide the default-enabled provider");
  const occurrences = wallet.split("action=pay-status").length - 1;
  assert.ok(occurrences === 2, `exactly the mount fetch + the settlement poll query pay-status (found ${occurrences})`);
});

// --------------------------------------- §26.3 emergency switch wiring (admin)
test("P113.3 §26.3 — the admin checkbox IS the emergency switch; OFF blocks server-side, ON restores", () => {
  const admin = read("../client/src/components/admin/PlatformAdmin.tsx");
  assert.ok(admin.includes("s.payments?.rampexEmergencyOff === true"), "checkbox binds to the emergency field");
  // P130 — the save spreads the existing switches so one toggle never wipes the other
  assert.ok(admin.includes("payments: { ...s.payments, rampexEmergencyOff: e.target.checked } }"), "unticking restores Rampex (persisted through admin-settings-save)");
  // P130/P131 — the HighRiskPay rail has the same emergency switch shape
  assert.ok(admin.includes("highriskPayEmergencyOff: e.target.checked } }"), "the HRP switch persists the same way (other switch preserved)");
  const lang = read("../client/src/lib/language-context.tsx");
  assert.ok(lang.includes("adminRampexEmergencyOff: \"Rampex EMERGENCY OFF (default: ON)\""), "the switch is documented as EMERGENCY OFF, default ON");
  assert.ok(!lang.includes("adminRampexToggle"), "the old enable-toggle label is fully retired");
  const roles = read("../shared/roles.ts");
  assert.ok(roles.includes("rampexEmergencyOff: raw?.payments?.rampexEmergencyOff === undefined ? base.payments.rampexEmergencyOff : raw.payments.rampexEmergencyOff === true"), "persisted setting is boolean-sanitized");
});

// ----------------------------- §26.4 providers contract (no contradictory UI)
test("P113.3 §26.4 — pay-status providers contract: boolean rail state, no stale rampexEnabled", () => {
  const orders = read("../api/_src/wallet/orders.ts");
  assert.ok(orders.includes("rampexEmergencyOff: emergencyOff,"), "providers rows expose the emergency state");
  assert.ok(!orders.includes("settings.payments?.rampexEnabled === true"), "the retired field no longer drives the server gate");
  const client = read("../client/src/lib/platform-api.ts");
  assert.ok(client.includes("payments: { rampexEmergencyOff: boolean; highriskPayEmergencyOff: boolean }"), "client settings type matches the server (P130 added the HRP switch)");
  // UI and server stay consistent: the checkout gate and the providers row are
  // derived from the SAME expression (config present AND not emergency-off)
  assert.ok(
    orders.includes("settings.payments?.rampexEmergencyOff !== true") && orders.includes("readRampexConfig() != null && !emergencyOff"),
    "no contradictory condition: UI shows Rampex exactly when the server accepts its checkouts",
  );
});

