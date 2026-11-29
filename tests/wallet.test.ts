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
  parseCheckoutResponse, makePaymentReference, readPay402Config,
} from "../api/_src/wallet/pay402-core.ts";
import {
  computePropPriceUsd, validatePropSpec, amountsMatchUsd, formatUsdAmount,
  PROP_BASE_PRICE_USD, BURN_SURCHARGE_PCT, MIN_DEPOSIT_USD, MAX_DEPOSIT_USD,
} from "../shared/wallet.ts";

// ---------------------------------------------------------------------------
// webhook signature verification
// ---------------------------------------------------------------------------

const SECRET = "whsec_test_0123456789abcdef";
const RAW = JSON.stringify({ status: "paid", reference: "DEP-TEST", amount: 100 });

test("webhook: valid HMAC signature (bare hex) verifies", () => {
  const sig = crypto.createHmac("sha256", SECRET).update(RAW, "utf8").digest("hex");
  assert.equal(verifyWebhookSignature(RAW, sig, SECRET), true);
});

test("webhook: sha256= prefixed and comma-separated multi-sig headers verify", () => {
  const sig = crypto.createHmac("sha256", SECRET).update(RAW, "utf8").digest("hex");
  assert.equal(verifyWebhookSignature(RAW, `sha256=${sig}`, SECRET), true);
  assert.equal(verifyWebhookSignature(RAW, `v1,${sig},sha256=deadbeef`, SECRET), true);
});

test("webhook: tampered body / wrong secret / missing header NEVER verify", () => {
  const sig = crypto.createHmac("sha256", SECRET).update(RAW, "utf8").digest("hex");
  assert.equal(verifyWebhookSignature(RAW + " ", sig, SECRET), false);
  assert.equal(verifyWebhookSignature(RAW, sig, "whsec_other"), false);
  assert.equal(verifyWebhookSignature(RAW, undefined, SECRET), false);
  assert.equal(verifyWebhookSignature(RAW, "", SECRET), false);
  assert.equal(verifyWebhookSignature("", sig, SECRET), false);
});

// ---------------------------------------------------------------------------
// webhook payload normalization — a contract mismatch can never read "paid"
// ---------------------------------------------------------------------------

test("webhook: paid statuses normalize to paid", () => {
  for (const status of ["paid", "success", "completed", "confirmed", "payment.paid"]) {
    const ev = normalizeWebhookEvent({ status, reference: "REF-1", paymentId: "P1", amount: 50 });
    assert.equal(ev.status, "paid", status);
    assert.equal(ev.reference, "REF-1");
    assert.equal(ev.paymentId, "P1");
    assert.equal(ev.amountUsd, 50);
  }
});

test("webhook: pending and failed statuses normalize correctly", () => {
  assert.equal(normalizeWebhookEvent({ status: "processing" }).status, "pending");
  assert.equal(normalizeWebhookEvent({ status: "expired" }).status, "failed");
  assert.equal(normalizeWebhookEvent({ status: "payment.failed" }).status, "failed");
});

test("webhook: UNKNOWN payload normalizes to failed — never paid", () => {
  const ev = normalizeWebhookEvent({ nonsense: true });
  assert.equal(ev.status, "failed");
  assert.equal(ev.reference, "");
});

test("webhook: nested data envelope + snake_case fields map", () => {
  const ev = normalizeWebhookEvent({ data: { status: "COMPLETED", order_reference: "R2", payment_id: "P2", amount_usd: "12.50" } });
  assert.equal(ev.status, "paid");
  assert.equal(ev.reference, "R2");
  assert.equal(ev.paymentId, "P2");
  assert.equal(ev.amountUsd, 12.5);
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

test("checkout request: Bearer auth, USD amount, unique reference, metadata", () => {
  const cfg = { apiKey: "k", apiUrl: "https://api.402pay.example", webhookSecret: "s" };
  const req = buildCheckoutRequest(cfg, {
    amountUsd: 49, reference: "PROP-TEST", description: "InspireTrade challenge",
    redirectUrl: "https://inspiretrade.vercel.app/wallet", metadata: { uid: "u1", paymentId: "p1" },
  });
  assert.equal(req.url, "https://api.402pay.example/checkout");
  assert.equal(req.headers.Authorization, "Bearer k");
  assert.equal(req.body.currency, "USD");
  assert.equal(req.body.amount, 49);
  assert.equal(req.body.reference, "PROP-TEST");
  assert.deepEqual(req.body.metadata, { uid: "u1", paymentId: "p1" });
});

test("checkout response parse: accepts the common shapes, rejects non-URL", () => {
  assert.equal(parseCheckoutResponse({ checkoutUrl: "https://pay.example/x" }).checkoutUrl, "https://pay.example/x");
  assert.equal(parseCheckoutResponse({ data: { url: "https://pay.example/y" } }).checkoutUrl, "https://pay.example/y");
  assert.equal(parseCheckoutResponse({ payment_url: "https://pay.example/z" }).checkoutUrl, "https://pay.example/z");
  assert.equal(parseCheckoutResponse({ checkoutUrl: "javascript:alert(1)" }).checkoutUrl, null);
  assert.equal(parseCheckoutResponse({}).checkoutUrl, null);
  assert.equal(parseCheckoutResponse({ id: "P9" }).paymentId, "P9");
});

test("config: fail-closed — the rail stays off without all three env values", () => {
  assert.equal(readPay402Config({}), null);
  assert.equal(readPay402Config({ PAY402_API_KEY: "k" }), null);
  assert.equal(readPay402Config({ PAY402_API_KEY: "k", PAY402_API_URL: "https://x" }), null);
  const full = readPay402Config({ PAY402_API_KEY: "k", PAY402_API_URL: "https://x/", PAY402_WEBHOOK_SECRET: "s" });
  assert.ok(full);
  assert.equal(full?.apiUrl, "https://x"); // trailing slash stripped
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
