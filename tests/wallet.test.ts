/**
 * P75 — USD wallet + 402pay payment-core tests (all mocked — NO real
 * payments are ever made). Exercises the PURE server core:
 *   • webhook signature verification (HMAC-SHA256, constant-time, prefix +
 *     multi-sig header forms, tamper rejection)
 *   • webhook payload normalization (defensive: unknown → never "paid")
 *   • prop-order pricing (base table, kind/split/DD modifiers, burn +25%)
 *   • spec validation + amount tolerance + checkout request/response shapes
 * Run: node --test tests/  (picked up by npm test)
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "crypto";
import {
  verifyWebhookSignature, normalizeWebhookEvent, buildCheckoutRequest,
  parseCheckoutResponse, makePaymentReference, readPay402Config, PAY402_API_BASE,
} from "../api/_src/wallet/pay402-core.ts";
import {
  computePropPriceUsd, validatePropSpec, amountsMatchUsd, formatUsdAmount,
  PROP_BASE_PRICE_USD, BURN_SURCHARGE_PCT, MIN_DEPOSIT_USD, MAX_DEPOSIT_USD,
} from "../shared/wallet.ts";

// ---------------------------------------------------------------------------
// webhook signature verification
// ---------------------------------------------------------------------------

const SECRET = "whsec_test_0123456789abcdef";
const RAW = JSON.stringify({ id: "evt_T1", type: "payment.succeeded", data: { id: "pmt_T1", status: "succeeded", amount: "49.00", currency: "USD", reference: "DEP-TEST" } });
const WEBHOOK_ID = "evt_test_0001";
const WEBHOOK_TS = "1795940000";

test("webhook: valid Standard-Webhooks signature (base64 v1) verifies", () => {
  const sig = crypto.createHmac("sha256", SECRET).update(`${WEBHOOK_ID}.${WEBHOOK_TS}.${RAW}`, "utf8").digest("base64");
  assert.equal(verifyWebhookSignature(RAW, `v1,${sig}`, SECRET, WEBHOOK_ID, WEBHOOK_TS), true);
});

test("webhook: multi-signature headers verify on the first matching scheme", () => {
  const sig = crypto.createHmac("sha256", SECRET).update(`${WEBHOOK_ID}.${WEBHOOK_TS}.${RAW}`, "utf8").digest("base64");
  assert.equal(verifyWebhookSignature(RAW, `v1,${sig} v1,${"A".repeat(88)}`, SECRET, WEBHOOK_ID, WEBHOOK_TS), true);
  assert.equal(verifyWebhookSignature(RAW, `v1,${"A".repeat(88)} v1,${sig}`, SECRET, WEBHOOK_ID, WEBHOOK_TS), true);
});

test("webhook: tampered body / wrong secret / missing headers NEVER verify", () => {
  const sig = crypto.createHmac("sha256", SECRET).update(`${WEBHOOK_ID}.${WEBHOOK_TS}.${RAW}`, "utf8").digest("base64");
  assert.equal(verifyWebhookSignature(RAW + " ", `v1,${sig}`, SECRET, WEBHOOK_ID, WEBHOOK_TS), false);
  assert.equal(verifyWebhookSignature(RAW, `v1,${sig}`, "whsec_other", WEBHOOK_ID, WEBHOOK_TS), false);
  assert.equal(verifyWebhookSignature(RAW, undefined, SECRET, WEBHOOK_ID, WEBHOOK_TS), false);
  assert.equal(verifyWebhookSignature(RAW, `v1,${sig}`, SECRET, "", WEBHOOK_TS), false);
  assert.equal(verifyWebhookSignature(RAW, `v1,${sig}`, SECRET, WEBHOOK_ID, ""), false);
  assert.equal(verifyWebhookSignature("", `v1,${sig}`, SECRET, WEBHOOK_ID, WEBHOOK_TS), false);
});

// ---------------------------------------------------------------------------
// webhook payload normalization — a contract mismatch can never read "paid"
// ---------------------------------------------------------------------------

test("webhook: payment.succeeded normalizes to paid with USD amount", () => {
  const ev = normalizeWebhookEvent({ id: "evt_1", type: "payment.succeeded", data: { id: "pmt_1", status: "succeeded", amount: "49.00", currency: "USD", reference: "REF-1" } });
  assert.equal(ev.status, "paid");
  assert.equal(ev.reference, "REF-1");
  assert.equal(ev.paymentId, "pmt_1");
  assert.equal(ev.amountUsd, 49);
  assert.equal(ev.currency, "USD");
  assert.equal(ev.eventId, "evt_1");
});

test("webhook: pending and failed event types normalize correctly", () => {
  assert.equal(normalizeWebhookEvent({ type: "payment.created" }).status, "pending");
  assert.equal(normalizeWebhookEvent({ type: "payment.detected" }).status, "pending");
  assert.equal(normalizeWebhookEvent({ type: "payment.expired" }).status, "failed");
  assert.equal(normalizeWebhookEvent({ type: "payment.canceled" }).status, "failed");
  // an explicit succeeded status field also maps to paid
  assert.equal(normalizeWebhookEvent({ type: "payment.updated", data: { status: "succeeded" } }).status, "paid");
});

test("webhook: UNKNOWN event type normalizes to pending — never paid", () => {
  const ev = normalizeWebhookEvent({ type: "weird.event", data: { nonsense: true } });
  assert.equal(ev.status, "pending");
  assert.equal(ev.reference, "");
});

test("webhook: overpaid amount is surfaced without changing the paid verdict", () => {
  const ev = normalizeWebhookEvent({ type: "payment.succeeded", data: { id: "pmt_2", status: "succeeded", amount: "10.00", currency: "USD", reference: "R2", method: { overpaid_amount: "0.50" } } });
  assert.equal(ev.status, "paid");
  assert.equal(ev.overpaidUsd, 0.5);
});

// ---------------------------------------------------------------------------
// prop pricing — the burn-after-payout +25% surcharge is server-authoritative
// ---------------------------------------------------------------------------

test("pricing: base table mirrors the confirmed price list", () => {
  assert.equal(PROP_BASE_PRICE_USD[5000], 29);
  assert.equal(PROP_BASE_PRICE_USD[25000], 89);
  assert.equal(PROP_BASE_PRICE_USD[200000], 449);
});

test("pricing: plain 2-Step = base price, burn YES adds nothing", () => {
  const p = computePropPriceUsd({ size: 10000, kind: "2step", profitSplitPct: 80, maxDrawdownPct: 10, burnAfterPayout: true });
  assert.equal(p.priceUsd, 49);
  assert.equal(p.burnSurchargeUsd, 0);
});

test("pricing: burn NO (keep after payout) adds exactly +25%", () => {
  const p = computePropPriceUsd({ size: 10000, kind: "2step", profitSplitPct: 80, maxDrawdownPct: 10, burnAfterPayout: false });
  assert.equal(p.priceUsd, Math.round(49 * (1 + BURN_SURCHARGE_PCT / 100) * 100) / 100);
  assert.equal(p.priceUsd, 61.25);
});

test("pricing: Instant +25%, 1-Step −10%, tight DD and profit-split modifiers", () => {
  const instant = computePropPriceUsd({ size: 5000, kind: "instant", profitSplitPct: 80, maxDrawdownPct: 10, burnAfterPayout: true });
  assert.equal(instant.priceUsd, Math.round(29 * 1.25 * 100) / 100);
  const oneStep = computePropPriceUsd({ size: 5000, kind: "1step", profitSplitPct: 80, maxDrawdownPct: 10, burnAfterPayout: true });
  assert.equal(oneStep.priceUsd, Math.round(29 * 0.9 * 100) / 100);
  const tight = computePropPriceUsd({ size: 5000, kind: "2step", profitSplitPct: 90, maxDrawdownPct: 4, burnAfterPayout: true });
  // 29 × (1 + 0.02×10 + 0.03×2) = 29 × 1.26 = 36.54
  assert.equal(tight.priceUsd, 36.54);
  assert.ok(tight.modifiers.length >= 2);
});

test("pricing: an admin-pinned challengeTypePriceUsd replaces the base", () => {
  const p = computePropPriceUsd({ size: 10000, kind: "2step", profitSplitPct: 80, maxDrawdownPct: 10, burnAfterPayout: true, challengeTypePriceUsd: 99 });
  assert.equal(p.priceUsd, 99);
  const p2 = computePropPriceUsd({ size: 10000, kind: "2step", profitSplitPct: 80, maxDrawdownPct: 10, burnAfterPayout: false, challengeTypePriceUsd: 99 });
  assert.equal(p2.priceUsd, 123.75);
});

test("pricing: burn surcharge is applied to the EVALUATED price, not just base", () => {
  const p = computePropPriceUsd({ size: 25000, kind: "instant", profitSplitPct: 80, maxDrawdownPct: 10, burnAfterPayout: false });
  const evaluated = Math.round(89 * 1.25 * 100) / 100; // 111.25
  assert.equal(p.priceUsd, Math.round(evaluated * 1.25 * 100) / 100);
});

// ---------------------------------------------------------------------------
// spec validation + guards
// ---------------------------------------------------------------------------

test("validatePropSpec: rejects bad size/kind, clamps split/DD, keeps burn flag", () => {
  assert.equal(validatePropSpec({ size: 7000, kind: "2step", burnAfterPayout: true }).ok, false);
  assert.equal(validatePropSpec({ size: 10000, kind: "5step", burnAfterPayout: true }).ok, false);
  const ok = validatePropSpec({ size: 50000, kind: "instant", profitSplitPct: 120, maxDrawdownPct: 1, burnAfterPayout: false });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.value.profitSplitPct, 95); // clamped from 120
    assert.equal(ok.value.maxDrawdownPct, 3); // clamped from 1
    assert.equal(ok.value.burnAfterPayout, false);
  }
  assert.equal(validatePropSpec({ burnAfterPayout: true }).ok, false);
});

test("amount tolerance: under/overpaid within a cent settles, beyond parks", () => {
  assert.equal(amountsMatchUsd(100, 100), true);
  assert.equal(amountsMatchUsd(100, 100.005), true);
  assert.equal(amountsMatchUsd(100, 99.5), false);
  assert.equal(amountsMatchUsd(100, 101), false);
});

// ---------------------------------------------------------------------------
// checkout request/response shapes (no network performed)
// ---------------------------------------------------------------------------

test("checkout request: documented POST /payments shape (string amount, success_url)", () => {
  const cfg = { apiKey: "402s_live_k", apiUrl: PAY402_API_BASE, webhookSecret: "whsec_s" };
  const req = buildCheckoutRequest(cfg, {
    amountUsd: 49, reference: "PROP-TEST", description: "InspireTrade challenge",
    successUrl: "https://inspiretrade.site/wallet", cancelUrl: "https://inspiretrade.site/wallet?payment=cancelled",
    metadata: { uid: "u1", paymentId: "p1" },
  });
  assert.equal(req.url, "https://api.402pay.co/api/v1/payments");
  assert.equal(req.headers.Authorization, "Bearer 402s_live_k");
  assert.equal(req.body.currency, "USD");
  // documented: amount is a decimal STRING with at most two decimal places
  assert.equal(req.body.amount, "49.00");
  assert.equal(req.body.reference, "PROP-TEST");
  assert.equal(req.body.success_url, "https://inspiretrade.site/wallet");
  assert.equal(req.body.cancel_url, "https://inspiretrade.site/wallet?payment=cancelled");
  assert.deepEqual(req.body.metadata, { uid: "u1", paymentId: "p1" });
});

test("checkout response parse: documented {data:{url,id}} envelope, rejects non-URL", () => {
  const full = parseCheckoutResponse({ data: { url: "https://checkout.402pay.co/checkout/2jrsrcxv7k", id: "pmt_1" } });
  assert.equal(full.checkoutUrl, "https://checkout.402pay.co/checkout/2jrsrcxv7k");
  assert.equal(full.paymentId, "pmt_1");
  assert.equal(parseCheckoutResponse({ url: "https://pay.example/z" }).checkoutUrl, "https://pay.example/z");
  assert.equal(parseCheckoutResponse({ url: "javascript:alert(1)" }).checkoutUrl, null);
  assert.equal(parseCheckoutResponse({}).checkoutUrl, null);
  assert.equal(parseCheckoutResponse({ data: { id: "pmt_9" } }).paymentId, "pmt_9");
});

test("config: fail-closed — the rail stays off without all three env values", () => {
  assert.equal(readPay402Config({}), null);
  assert.equal(readPay402Config({ PAY402_API_KEY: "k" }), null);
  assert.equal(readPay402Config({ PAY402_API_KEY: "k", PAY402_API_URL: "https://x" }), null);
  // documented env name + verified default API base
  const full = readPay402Config({ PAY402_SECRET_KEY: "402s_live_k", PAY402_WEBHOOK_SECRET: "whsec_s" });
  assert.ok(full);
  assert.equal(full?.apiUrl, PAY402_API_BASE);
  const aliased = readPay402Config({ PAY402_API_KEY: "k", PAY402_API_URL: "https://x/", PAY402_WEBHOOK_SECRET: "s" });
  assert.ok(aliased);
  assert.equal(aliased?.apiUrl, "https://x"); // trailing slash stripped
});

test("references are unique and prefixed per kind", () => {
  const a = makePaymentReference("DEP");
  const b = makePaymentReference("PROP");
  assert.ok(a.startsWith("DEP-"));
  assert.ok(b.startsWith("PROP-"));
  assert.notEqual(a, b);
  assert.ok(/^[A-Z]+-[A-Z0-9]+-[A-F0-9]{6}$/.test(b));
});

test("USD formatting + limits", () => {
  assert.equal(formatUsdAmount(1234.5), "$1,234.50");
  assert.equal(formatUsdAmount(12500, { compact: true }), "$12.5k");
  assert.equal(MIN_DEPOSIT_USD, 10);
  assert.equal(MAX_DEPOSIT_USD, 100000);
});
