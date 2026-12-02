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
  parseCheckoutResponse, parseFeeFacts, makePaymentReference, readPay402Config, PAY402_API_BASE,
  cardPartnerVerdict, nextRailsAction, railsGuardDecision, CARD_PROBE_TTL_MS, RAILS_CRYPTO_ONLY, RAILS_CRYPTO_CARD,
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
// prop pricing — Phase 78: the owner's fixed USD table is the ONLY price
// driver (no rule/kind modifiers); the burn-after-payout +25% surcharge is
// server-authoritative and the choice itself is REQUIRED
// ---------------------------------------------------------------------------

test("pricing: base table mirrors the owner's Phase 78 price list", () => {
  assert.equal(PROP_BASE_PRICE_USD[5000], 20);
  assert.equal(PROP_BASE_PRICE_USD[10000], 40);
  assert.equal(PROP_BASE_PRICE_USD[25000], 100);
  assert.equal(PROP_BASE_PRICE_USD[50000], 189);
  assert.equal(PROP_BASE_PRICE_USD[100000], 350);
  assert.equal(PROP_BASE_PRICE_USD[200000], 650);
});

// P79 — the builder's DEFAULT rule set is the "standard custom
// configuration": it prices exactly at the fixed USD table.
const BASELINE_RULES = { profitTargetPct: 10, maxDrawdownPct: 6, dailyDrawdownPct: 3, profitSplitPct: 80 };

test("pricing: baseline custom rules = bare table price, burn YES adds nothing", () => {
  const p = computePropPriceUsd({ size: 10000, kind: "2step", ...BASELINE_RULES, burnAfterPayout: true });
  assert.equal(p.priceUsd, 40);
  assert.equal(p.burnSurchargeUsd, 0);
  assert.equal(p.factor, 1);
});

test("pricing: legacy spec (no rule fields) still prices at the table", () => {
  const p = computePropPriceUsd({ size: 10000, kind: "2step", burnAfterPayout: true });
  assert.equal(p.priceUsd, 40);
});

test("pricing: burn NO (keep after payout) adds exactly +25% of the ruled base", () => {
  const p = computePropPriceUsd({ size: 10000, kind: "2step", ...BASELINE_RULES, burnAfterPayout: false });
  assert.equal(p.priceUsd, Math.round(40 * (1 + BURN_SURCHARGE_PCT / 100) * 100) / 100);
  assert.equal(p.priceUsd, 50);
});

test("pricing: Max Drawdown 6% → 10% raises the price +10% ($20 → $22)", () => {
  const p = computePropPriceUsd({ size: 5000, kind: "2step", ...BASELINE_RULES, maxDrawdownPct: 10, burnAfterPayout: true });
  assert.equal(p.priceUsd, 22);
  assert.equal(p.factor, 1.1);
  assert.ok(p.modifiers.some((m) => m.includes("Max. Drawdown")));
});

test("pricing: Daily Drawdown 3% → 6% raises the price +12% ($20 → $22.40)", () => {
  const p = computePropPriceUsd({ size: 5000, kind: "2step", ...BASELINE_RULES, dailyDrawdownPct: 6, burnAfterPayout: true });
  assert.equal(p.priceUsd, 22.4);
  assert.equal(p.factor, 1.12);
  assert.ok(p.modifiers.some((m) => m.includes("Daily Drawdown")));
});

test("pricing: Profit Target 10% → 5% raises the price +7.5% ($20 → $21.50)", () => {
  const p = computePropPriceUsd({ size: 5000, kind: "2step", ...BASELINE_RULES, profitTargetPct: 5, burnAfterPayout: true });
  assert.equal(p.priceUsd, 21.5);
  assert.ok(p.modifiers.some((m) => m.includes("Profit Target")));
});

test("pricing: Profit Split 80% → 95% raises the price +11.25% ($20 → $22.25)", () => {
  const p = computePropPriceUsd({ size: 5000, kind: "2step", ...BASELINE_RULES, profitSplitPct: 95, burnAfterPayout: true });
  assert.equal(p.priceUsd, 22.25);
  assert.ok(p.modifiers.some((m) => m.includes("Profit Split")));
});

test("pricing: a higher profit target makes the challenge cheaper (10% → 20%)", () => {
  const p = computePropPriceUsd({ size: 5000, kind: "2step", ...BASELINE_RULES, profitTargetPct: 20, burnAfterPayout: true });
  assert.equal(p.priceUsd, 17); // 20 × (1 − 10 × 0.015) = 20 × 0.85
  assert.ok(p.factor < 1);
});

test("pricing: instant ignores the profit target (no evaluation to price)", () => {
  // P81 — checked on the $100,000 Instant size ($1,489)
  const p = computePropPriceUsd({ size: 100000, kind: "instant", ...BASELINE_RULES, profitTargetPct: 5, burnAfterPayout: true });
  assert.equal(p.factor, 1);
  assert.equal(p.priceUsd, 1489);
  assert.ok(!p.modifiers.some((m) => m.includes("Profit Target")));
});

test("pricing: combined rule deviations multiply and stay inside the total clamp", () => {
  const p = computePropPriceUsd({ size: 5000, kind: "2step", profitTargetPct: 5, maxDrawdownPct: 10, dailyDrawdownPct: 6, profitSplitPct: 95, burnAfterPayout: true });
  // 1.075 × 1.10 × 1.12 × 1.1125 = 1.473395 → factor 1.4734 → ×$20 = $29.47
  assert.equal(p.priceUsd, 29.47);
  assert.ok(p.modifiers.length >= 5); // 4 rule lines + the combined line
});

test("pricing: P80 per-kind tables — 2-Step keeps the Phase 78 table", () => {
  for (const [size, px] of [[5000, 20], [10000, 40], [25000, 100], [50000, 189], [100000, 350], [200000, 650]] as const) {
    const p = computePropPriceUsd({ size, kind: "2step", ...BASELINE_RULES, burnAfterPayout: true });
    assert.equal(p.priceUsd, px, `2step $${size} must stay $${px}`);
    assert.equal(p.modifiers.length, 0);
  }
});

test("pricing: P80 1-Step table — the owner's exact six prices", () => {
  for (const [size, px] of [[5000, 40], [10000, 75], [25000, 180], [50000, 300], [100000, 550], [200000, 1000]] as const) {
    const p = computePropPriceUsd({ size, kind: "1step", ...BASELINE_RULES, burnAfterPayout: true });
    assert.equal(p.priceUsd, px, `1step $${size} must price $${px}`);
    assert.equal(p.modifiers.length, 0);
  }
});

test("pricing: P81 Instant table — the owner's exact six prices", () => {
  for (const [size, px] of [[5000, 109], [10000, 199], [25000, 439], [50000, 859], [100000, 1489], [200000, 2899]] as const) {
    const p = computePropPriceUsd({ size, kind: "instant", ...BASELINE_RULES, burnAfterPayout: true });
    assert.equal(p.priceUsd, px, `instant $${size} must price $${px}`);
    assert.equal(p.modifiers.length, 0);
  }
});

test("pricing: burn/keep applies to the per-kind tables (1-Step $10,000 → $75 / $93.75)", () => {
  const burn = computePropPriceUsd({ size: 10000, kind: "1step", ...BASELINE_RULES, burnAfterPayout: true });
  const keep = computePropPriceUsd({ size: 10000, kind: "1step", ...BASELINE_RULES, burnAfterPayout: false });
  assert.equal(burn.priceUsd, 75);
  assert.equal(keep.priceUsd, 93.75);
});

test("pricing: custom rule factors still move per-kind prices (1-Step, not just 2-Step)", () => {
  const p = computePropPriceUsd({ size: 5000, kind: "1step", ...BASELINE_RULES, dailyDrawdownPct: 6, burnAfterPayout: true });
  assert.equal(p.priceUsd, 44.8); // $40 × 1.12
});

test("pricing: an admin-pinned challengeTypePriceUsd replaces the base", () => {
  const p = computePropPriceUsd({ size: 10000, kind: "2step", ...BASELINE_RULES, burnAfterPayout: true, challengeTypePriceUsd: 99 });
  assert.equal(p.priceUsd, 99);
  const p2 = computePropPriceUsd({ size: 10000, kind: "2step", ...BASELINE_RULES, burnAfterPayout: false, challengeTypePriceUsd: 99 });
  assert.equal(p2.priceUsd, 123.75);
});

test("pricing: burn surcharge is applied to the effective base price", () => {
  const p = computePropPriceUsd({ size: 100000, kind: "instant", ...BASELINE_RULES, burnAfterPayout: false });
  assert.equal(p.priceUsd, 1861.25); // 1489 + 25%
});

test("pricing: the Burn/Keep choice is REQUIRED (fail-closed validation)", () => {
  assert.equal(validatePropSpec({ size: 10000, kind: "2step" }).ok, false);          // missing
  assert.equal(validatePropSpec({ size: 10000, kind: "2step", burnAfterPayout: "yes" }).ok, false); // not boolean
  assert.equal((validatePropSpec({ size: 10000, kind: "2step", burnAfterPayout: true }) as any).value.burnAfterPayout, true);
  assert.equal((validatePropSpec({ size: 10000, kind: "2step", burnAfterPayout: false }) as any).value.burnAfterPayout, false);
});

// ---------------------------------------------------------------------------
// spec validation + guards
// ---------------------------------------------------------------------------

test("validatePropSpec: rejects bad size/kind, clamps every rule range, keeps burn flag", () => {
  assert.equal(validatePropSpec({ size: 7000, kind: "2step", burnAfterPayout: true }).ok, false);
  assert.equal(validatePropSpec({ size: 10000, kind: "5step", burnAfterPayout: true }).ok, false);
  const ok = validatePropSpec({ size: 50000, kind: "instant", profitSplitPct: 120, maxDrawdownPct: 1, dailyDrawdownPct: 9, profitTargetPct: 55, burnAfterPayout: false });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.value.profitSplitPct, 95); // clamped from 120
    assert.equal(ok.value.maxDrawdownPct, 4); // clamped from 1
    assert.equal(ok.value.dailyDrawdownPct, 6); // clamped from 9
    assert.equal(ok.value.profitTargetPct, 20); // clamped from 55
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

// ---------------------------------------------------------------------------
// P84 §1 — business-paid fees: fee_payer=business on EVERY checkout, provider
// fee facts are recorded verbatim (never invented)
// ---------------------------------------------------------------------------

test("P84 fee_payer: every checkout pins fee_payer=business (customer pays the product price only)", () => {
  const cfg = { apiKey: "402s_live_k", apiUrl: PAY402_API_BASE, webhookSecret: "whsec_s" };
  const dep = buildCheckoutRequest(cfg, { amountUsd: 100, reference: "DEP-X", description: "deposit", successUrl: "https://s/w", metadata: {} });
  const prop = buildCheckoutRequest(cfg, { amountUsd: 100, reference: "PROP-X", description: "prop", successUrl: "https://s/w", metadata: {} });
  // the customer must be charged exactly the product price — the platform
  // absorbs the processing fee (documented param, default = account settings)
  assert.equal(dep.body.fee_payer, "business");
  assert.equal(prop.body.fee_payer, "business");
  // the amount sent is EXACTLY the product price — never padded with a fee
  assert.equal(dep.body.amount, "100.00");
});

test("P84 fee facts: create-response reporting block parses (nulls when absent)", () => {
  const full = parseFeeFacts({ fee_payer: "business", customer_fee: "0.00", reporting: { amount: "100.00", fee: "8.59", transaction_fee: "0.30", customer_fee: "0.00", net: "91.11" } });
  assert.equal(full.feePayer, "business");
  assert.equal(full.fee, 8.59);
  assert.equal(full.transactionFee, 0.3);
  assert.equal(full.customerFee, 0);
  assert.equal(full.net, 91.11);
  // pending create: all reporting numbers are "0.00" but still parse
  const pending = parseFeeFacts({ fee_payer: "business", reporting: { fee: "0.00", net: "0.00" } });
  assert.equal(pending.fee, 0);
  assert.equal(pending.net, 0);
  assert.equal(parseFeeFacts({}).feePayer, null);
  assert.equal(parseFeeFacts({}).fee, null);
  assert.equal(parseFeeFacts({ reporting: { fee: "oops" } }).fee, null);
});

test("P84 webhook: the settled reporting block rides the normalized event", () => {
  const ev = normalizeWebhookEvent({
    id: "evt_fee1", type: "payment.succeeded",
    data: { id: "pmt_fee1", status: "succeeded", amount: "50.00", currency: "USD", reference: "REF-FEE",
      fee_payer: "business", reporting: { fee: "4.30", transaction_fee: "0.30", customer_fee: "0.00", net: "45.70" } },
  });
  assert.equal(ev.status, "paid");
  assert.equal(ev.feeFacts.feePayer, "business");
  assert.equal(ev.feeFacts.fee, 4.3);
  assert.equal(ev.feeFacts.net, 45.7);
  // a failed/other event without reporting still normalizes safely
  const plain = normalizeWebhookEvent({ type: "payment.failed", data: { reference: "R" } });
  assert.equal(plain.feeFacts.fee, null);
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

// ─── PHASE 97 — card-partner health guard (pure logic, mocked traces) ───
test("P97 verdict: Meld + dead-link text = card route DEAD", () => {
  const v = cardPartnerVerdict({ finalHost: "meldcrypto.com", deadLinkText: true });
  assert.equal(v.ok, false);
  assert.match(v.detail, /no longer supported/);
});
test("P97 verdict: a Meld page WITHOUT the dead text is not flagged", () => {
  const v = cardPartnerVerdict({ finalHost: "meldcrypto.com", deadLinkText: false });
  assert.equal(v.ok, true);
});
test("P97 verdict: non-Meld partner page = healthy", () => {
  const v = cardPartnerVerdict({ finalHost: "pay.partner.example", deadLinkText: true });
  assert.equal(v.ok, true);
});
test("P97 verdict: null final host (no page read) = healthy (no false negative)", () => {
  assert.equal(cardPartnerVerdict({ finalHost: null, deadLinkText: false }).ok, true);
});
test("P97 rails: remove card whenever dead AND still offered (P97 path — only BEFORE an owner override)", () => {
  // The railsGuardDecision layer decides whether this path may run at all:
  // once the owner's dashboard choice is detected, the override stands down
  // and these actions never fire again.
  assert.equal(nextRailsAction(["crypto", "card"], { ok: false, checkedAt: 1, detail: "x" }, false), "remove-card");
  assert.equal(nextRailsAction(["crypto", "card"], { ok: false, checkedAt: 1, detail: "x" }, true), "remove-card");
  assert.equal(nextRailsAction(["crypto"], { ok: false, checkedAt: 1, detail: "x" }, false), "none");
});
test("P97 rails: restore only what WE removed, on recovery", () => {
  assert.equal(nextRailsAction(["crypto", "card"], { ok: true, checkedAt: 1, detail: "x" }, true), "restore-card");
  assert.equal(nextRailsAction(["crypto", "card"], { ok: true, checkedAt: 1, detail: "x" }, false), "none");
  assert.equal(nextRailsAction(["crypto"], { ok: true, checkedAt: 1, detail: "x" }, true), "restore-card");
});
test("P97 rails constants + probe TTL", () => {
  assert.deepEqual(RAILS_CRYPTO_ONLY, ["crypto"]);
  assert.deepEqual(RAILS_CRYPTO_CARD, ["crypto", "card"]);
  assert.equal(CARD_PROBE_TTL_MS, 600000);
});

// ─── PHASE 98.5 — owner-override rails decision (the guard never fights the dashboard) ───
test("P98.5: owner re-enables card in the dashboard → override, provider settings untouched", () => {
  // live rails gained card while our cached rails lacked it (we had removed it)
  const d = railsGuardDecision(["crypto", "card"], ["crypto"], true, false, false);
  assert.equal(d.override, true);
  assert.equal(d.healPatchWithCard, false); // card already live — nothing to write
  assert.equal(d.ownerReenabled, true);
});
test("P98.5: stale removal of ours heals once when the partner is verified healthy", () => {
  const d = railsGuardDecision(["crypto"], ["crypto"], true, false, true);
  assert.equal(d.override, true);
  assert.equal(d.healPatchWithCard, true); // restore the rail we removed
  assert.equal(d.ownerReenabled, false);
});
test("P98.5: stale removal + partner still dead → P97 protection continues (no override yet)", () => {
  const d = railsGuardDecision(["crypto"], ["crypto"], true, false, false);
  assert.equal(d.override, false);
  assert.equal(d.healPatchWithCard, false);
});
test("P98.5: override already set + card live → stand down, never write", () => {
  const d = railsGuardDecision(["crypto", "card"], ["crypto", "card"], false, true, false);
  assert.equal(d.override, true);
  assert.equal(d.healPatchWithCard, false);
});
test("P98.5: override already set + provider dropped card → re-align with the owner's standing choice once", () => {
  const d = railsGuardDecision(["crypto"], ["crypto", "card"], false, true, false);
  assert.equal(d.override, true);
  assert.equal(d.healPatchWithCard, true);
});
test("P98.5: fresh guard state (empty cache) + crypto-only → no override, P97 path decides", () => {
  const d = railsGuardDecision(["crypto"], null, false, false, false);
  assert.equal(d.override, false);
  assert.equal(d.ownerReenabled, false);
});
test("P98.5: card live while removedByUs flag stale (cached rails already had card) → override, no patch", () => {
  // e.g. our restore PATCH recorded rails with card but the removedByUs flag
  // failed to clear, or the owner toggled twice — either way: stand down
  const d = railsGuardDecision(["crypto", "card"], ["crypto", "card"], true, false, false);
  assert.equal(d.override, true);
  assert.equal(d.healPatchWithCard, false);
});
test("P98.5: normal dead verdict before any override → P97 remove path still runs", () => {
  const d = railsGuardDecision(["crypto", "card"], ["crypto", "card"], false, false, false);
  assert.equal(d.override, false);
});
