/**
 * PHASE 130 — HighRiskPay (Visa/Mastercard) deposit rail test matrix.
 *
 * Everything external is MOCKED: no real HighRiskPay API call, no real
 * invoice, no real card charge, no secret values. The webhook signature
 * vectors below were PRE-COMPUTED with the SDK-documented algorithm
 * (HMAC-SHA256 over `{t}.{rawBody}`, hex, header `t=<ts>,v1=<hex>`; plus the
 * SDK's plain-hex fallback) against a fixed test secret — they are hardcoded
 * expected values, so a regression in the verify implementation cannot hide
 * behind a same-code recomputation.
 *
 * Verified contract sources (see highriskpay-core.ts header): the official
 * @highriskpay/sdk 0.1.0 (dist/index.js + index.d.ts + README) +
 * highriskpay.top /integrations/rest-api, /products/payment-api, /pricing,
 * /products/hosted-checkout.
 *
 * Coverage map (phase brief §TESTING):
 *   1 config fail-closed · 2 invoice creation request · 3 response parse
 *   4 adapter (mocked fetch, provider errors) · 5 status cross-check
 *   6 signature: vector + tamper + wrong secret + expired + plain fallback
 *   7 event normalization (paid/confirmed/settled/unknown) · 8 settlement
 *   decision (success/pending/amount/currency/unknown) · 9 duplicate +
 *   repeated webhook · 10 unauthorized frontend confirmation · 11 user
 *   cancellation · 12 expired invoice · 13 402pay/Rampex regression
 *   14 ABSORB exact-amount + fee facts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

import { createHmac as nodeCreateHmac } from "node:crypto";
/** independent in-test construction of the documented algorithm */
const createHmacHex = (signed: string, secret: string) => nodeCreateHmac("sha256", secret).update(signed).digest("hex");

import {
  readHighRiskPayConfig, verifyWebhookSignature, buildInvoiceRequest, parseInvoiceResponse,
  parseInvoiceStatus, normalizeWebhookEvent, decideHighRiskPaySettlement, sanitizeInvoiceKey,
  HIGHRISK_PAY_API_BASE,
  type NormalizedHighRiskPayEvent,
} from "../api/_src/wallet/highriskpay-core.ts";

const ENV = { HIGHRISK_PAY_API_KEY: "hrp_live_test_key", HIGHRISK_PAY_WEBHOOK_SECRET: "hrp_webhook_secret_test_vector" } as NodeJS.ProcessEnv;

// --- the precomputed signature vectors (fixed secret, fixed payload) -------
const VECTOR_SECRET = "hrp_webhook_secret_test_vector";
const VECTOR_T = 1733653200;
const VECTOR_BODY =
  '{"id":"evt_vector_1","type":"invoice.paid","created":1733653200,"data":{"id":"inv_vector_123","status":"paid","amount":"100.00","priceCurrency":"USD","merchantAmount":"88.00","metadata":{"uid":"u1","paymentId":"pay1","reference":"DEP-TEST"}}}';
const VECTOR_SIG = "t=1733653200,v1=2f1c28622af7d12f4c04d6d016b08a6cd7565e2bcc42b1f1fe72e4ca08799890";
const VECTOR_PLAIN_HEX = "138d92c4e1e9ac37d40f2479e17268bba681f8d8f718b01c028af60daa3ea379";

const paidEvent = (over: Record<string, unknown> = {}): NormalizedHighRiskPayEvent =>
  normalizeWebhookEvent({
    id: "evt_1", type: "invoice.paid", created: VECTOR_T,
    data: { id: "inv_1", status: "paid", amount: "100.00", priceCurrency: "USD", merchantAmount: "88.00", metadata: { uid: "u1", paymentId: "pay1", reference: "DEP-1" } },
    ...over,
  });

// ---------------------------------------------------------------- §1 config
test("P130 §1 — config: fail-closed without BOTH env secrets, SDK default base", () => {
  const cfg = readHighRiskPayConfig(ENV);
  assert.ok(cfg && cfg.apiKey === "hrp_live_test_key", "both secrets → config");
  assert.equal(cfg.apiUrl, "https://highriskpay.top", "the SDK's ONLY default base (resolves the docs conflict)");
  assert.equal(readHighRiskPayConfig({} as NodeJS.ProcessEnv), null, "no env → rail does not exist");
  assert.equal(readHighRiskPayConfig({ HIGHRISK_PAY_API_KEY: "k" } as NodeJS.ProcessEnv), null, "key without webhook secret → null");
  assert.equal(readHighRiskPayConfig({ HIGHRISK_PAY_WEBHOOK_SECRET: "s" } as NodeJS.ProcessEnv), null, "secret without key → null");
  assert.equal(
    readHighRiskPayConfig({ HIGHRISK_PAY_API_KEY: "k", HIGHRISK_PAY_WEBHOOK_SECRET: "s", HIGHRISK_PAY_API_URL: "https://whitelabel.example/" } as NodeJS.ProcessEnv).apiUrl,
    "https://whitelabel.example",
    "the SDK's documented baseUrl override (trailing slash stripped)",
  );
  assert.equal(HIGHRISK_PAY_API_BASE, "https://highriskpay.top");
  // the exact env names provisioned for this phase (source pin)
  const core = read("../api/_src/wallet/highriskpay-core.ts");
  assert.ok(core.includes("HIGHRISK_PAY_API_KEY") && core.includes("HIGHRISK_PAY_WEBHOOK_SECRET"), "provisioned env names");
});

// -------------------------------------------- §2/§3 invoice create + parse
test("P130 §2/§3 — invoice creation: documented request fields ONLY + defensive response parse", () => {
  const req = buildInvoiceRequest(readHighRiskPayConfig(ENV)!, {
    amountUsd: 100.5, reference: "DEP-TEST-1", paymentId: "pay1", uid: "u1",
    description: "InspireTrade wallet deposit",
    successUrl: "https://inspiretrade.site/wallet?payment=success&ref=DEP-TEST-1",
    cancelUrl: "https://inspiretrade.site/wallet?payment=cancelled",
  });
  assert.equal(req.url, "https://highriskpay.top/api/v1/invoices", "the SDK's documented create endpoint");
  assert.equal(req.headers.authorization, "Bearer hrp_live_test_key", "Bearer auth");
  assert.equal(req.headers["content-type"], "application/json");
  // EXACT body: decimal-STRING amount, USD price currency, our echo metadata,
  // success/cancel URLs — no invented fields
  assert.deepEqual(req.body, {
    amount: "100.50",
    priceCurrency: "USD",
    description: "InspireTrade wallet deposit",
    buyer: { externalId: "u1" },
    metadata: { uid: "u1", paymentId: "pay1", reference: "DEP-TEST-1" },
    successUrl: "https://inspiretrade.site/wallet?payment=success&ref=DEP-TEST-1",
    cancelUrl: "https://inspiretrade.site/wallet?payment=cancelled",
  });
  // the SDK's Invoice shape parse: happy + defensive
  const parsed = parseInvoiceResponse({
    id: "56b95e7f-…", merchantId: "m1", status: "pending", mode: "live",
    amount: "100.50", merchantAmount: "88.00", priceCurrency: "USD",
    hostedUrl: "https://highriskpay.top/checkout/56b95e7f", expiresAt: "2026-12-08T16:00:00Z",
  });
  assert.deepEqual(parsed, {
    invoiceId: "56b95e7f-…", checkoutUrl: "https://highriskpay.top/checkout/56b95e7f",
    status: "pending", mode: "live", amountUsd: 100.5, merchantAmountUsd: 88, expiresAt: "2026-12-08T16:00:00Z",
  });
  assert.equal(parseInvoiceResponse({ hostedUrl: "http://insecure.example/x" }).checkoutUrl, null, "non-https hosted URL refused");
  assert.equal(parseInvoiceResponse({}).invoiceId, null, "empty response → no id");
  assert.equal(parseInvoiceResponse({}).checkoutUrl, null);
});

// ------------------------------------------------- §4 adapter (mocked fetch)
test("P130 §4 — adapter: mocked create + status cross-check + provider error", async () => {
  process.env.HIGHRISK_PAY_API_KEY = "hrp_live_test_key";
  process.env.HIGHRISK_PAY_WEBHOOK_SECRET = "hrp_webhook_secret_test_vector";
  const { createHighRiskPayInvoice, fetchHighRiskPayInvoice } = await import("../api/_src/wallet/highriskpay.ts");
  let calledUrl = "";
  let calledInit: any = null;
  const mockFetch = (async (url: string, init: any) => {
    calledUrl = String(url);
    calledInit = init;
    return {
      ok: true, status: 200,
      json: async () => ({ id: "inv_abc", status: "pending", mode: "live", amount: "10.00", merchantAmount: "8.80", hostedUrl: "https://highriskpay.top/checkout/inv_abc" }),
    } as any;
  }) as unknown as typeof fetch;
  const out = await createHighRiskPayInvoice(
    { amountUsd: 10, reference: "DEP-T4", paymentId: "p4", uid: "u4", description: "d", successUrl: "https://inspiretrade.site/wallet", cancelUrl: "https://inspiretrade.site/wallet" },
    mockFetch,
  );
  assert.ok(calledUrl.endsWith("/api/v1/invoices"));
  assert.deepEqual(out, { checkoutUrl: "https://highriskpay.top/checkout/inv_abc", invoiceId: "inv_abc", mode: "live", merchantAmountUsd: 8.8 });

  // status cross-check (GET) — parseInvoiceStatus mapping
  const mockGet = (async () => ({
    ok: true, status: 200, json: async () => ({ id: "inv_abc", status: "settled", amount: "10.00", priceCurrency: "USD", mode: "live" }),
  })) as unknown as typeof fetch;
  const st = await fetchHighRiskPayInvoice("inv_abc", mockGet);
  assert.equal(st?.status, "paid", "documented final-state settled → paid for the cross-check only");
  assert.equal(await fetchHighRiskPayInvoice("", mockGet), null, "empty id → no lookup");

  // provider rejection: the provider's own reason is surfaced (sanitized)
  const mock402 = (async () => ({
    ok: false, status: 402, json: async () => ({ error: { message: "amount below on-ramp minimum" } }),
  })) as unknown as typeof fetch;
  await assert.rejects(
    () => createHighRiskPayInvoice({ amountUsd: 1, reference: "DEP-T4b", paymentId: "p4", uid: "u4", description: "d", successUrl: "https://x" }, mock402),
    /minimum/,
    "provider rejection text reaches the customer",
  );
  // unreachable provider → PAYMENT_PROVIDER_ERROR (502)
  const mockFail = (async () => { throw new Error("boom"); }) as unknown as typeof fetch;
  await assert.rejects(
    () => createHighRiskPayInvoice({ amountUsd: 1, reference: "DEP-T4c", paymentId: "p4", uid: "u4", description: "d", successUrl: "https://x" }, mockFail),
    /unreachable/,
  );
});

// ---------------------------------------------------- §5 status enum (GET)
test("P130 §5 — status cross-check parse: never invents paid from absence", () => {
  assert.equal(parseInvoiceStatus({ status: "paid" }).status, "paid");
  assert.equal(parseInvoiceStatus({ status: "settled" }).status, "paid");
  assert.equal(parseInvoiceStatus({ status: "expired" }).status, "expired");
  assert.equal(parseInvoiceStatus({ status: "pending" }).status, "pending");
  assert.equal(parseInvoiceStatus({}).status, "pending", "no status → pending");
  assert.equal(parseInvoiceStatus({ status: "weird" }).status, "pending", "unknown status → pending");
  assert.equal(parseInvoiceStatus({ amount: "50.00" }).amountUsd, 50);
});

// -------------------------------------------- §6 webhook signature (vectors)
test("P130 §6 — signature: precomputed vector, tamper, wrong secret, expiry, plain fallback", () => {
  // valid Stripe-style t=,v1= vector (huge tolerance: the vector's timestamp
  // is fixed in 2024 — freshness is asserted separately below)
  assert.equal(verifyWebhookSignature(VECTOR_BODY, VECTOR_SIG, VECTOR_SECRET, Number.MAX_SAFE_INTEGER), true, "documented algorithm + precomputed vector");
  // tampered body
  assert.equal(verifyWebhookSignature(VECTOR_BODY.replace("100.00", "999.00"), VECTOR_SIG, VECTOR_SECRET, Number.MAX_SAFE_INTEGER), false, "tampered body fails");
  // wrong secret
  assert.equal(verifyWebhookSignature(VECTOR_BODY, VECTOR_SIG, "wrong-secret", Number.MAX_SAFE_INTEGER), false, "wrong secret fails");
  // the fixed-2024 vector under the DEFAULT 300s tolerance is stale → rejected
  assert.equal(verifyWebhookSignature(VECTOR_BODY, VECTOR_SIG, VECTOR_SECRET), false, "stale timestamp (>300s) fails");
  // fresh signature (constructed INDEPENDENTLY in the test with node:crypto —
  // the verify implementation must agree with the documented algorithm)
  // verifies under the default tolerance; future-dated beyond tolerance fails
  const nowT = Math.floor(Date.now() / 1000);
  const freshSig = `t=${nowT},v1=` + createHmacHex(`${nowT}.${VECTOR_BODY}`, VECTOR_SECRET);
  assert.equal(verifyWebhookSignature(VECTOR_BODY, freshSig, VECTOR_SECRET), true, "fresh t=,v1= signature verifies");
  const futureSig = `t=${nowT + 4000},v1=` + createHmacHex(`${nowT + 4000}.${VECTOR_BODY}`, VECTOR_SECRET);
  assert.equal(verifyWebhookSignature(VECTOR_BODY, futureSig, VECTOR_SECRET), false, "future-dated signature fails");
  // the SDK's plain-hex fallback form
  assert.equal(verifyWebhookSignature(VECTOR_BODY, VECTOR_PLAIN_HEX, VECTOR_SECRET), true, "plain-hex fallback (SDK secondary form)");
  // garbage / missing
  assert.equal(verifyWebhookSignature(VECTOR_BODY, "", VECTOR_SECRET), false, "missing header fails");
  assert.equal(verifyWebhookSignature(VECTOR_BODY, "t=1,v1=short", VECTOR_SECRET), false, "malformed v1 fails");
  assert.equal(verifyWebhookSignature("", VECTOR_SIG, VECTOR_SECRET), false, "empty body fails");
});

// ------------------------------------------- §7 event normalization (types)
test("P130 §7 — normalization: ONLY invoice.paid pays; confirmed/settled/unknown stay pending", () => {
  const paid = paidEvent();
  assert.equal(paid.status, "paid", "invoice.paid = the SDK README's documented credit event");
  assert.equal(paid.invoiceId, "inv_1");
  assert.equal(paid.amountUsd, 100);
  assert.equal(paid.currency, "USD");
  assert.equal(paid.merchantAmountUsd, 88);
  assert.equal(paid.uid, "u1");
  assert.equal(paid.paymentId, "pay1");
  assert.equal(paid.reference, "DEP-1");
  assert.equal(paid.eventId, "evt_1", "the documented envelope id is the dedupe key");

  assert.equal(normalizeWebhookEvent({ type: "invoice.confirmed", data: { id: "inv_1" } }).status, "pending", "confirmed = audit stage, NOT a credit");
  assert.equal(normalizeWebhookEvent({ type: "invoice.settled", data: { id: "inv_1" } }).status, "pending", "settled = merchant crypto payout stage, NOT a credit");
  assert.equal(normalizeWebhookEvent({ type: "invoice.exploded", data: {} }).status, "pending", "unknown event → pending (never paid)");
  assert.equal(normalizeWebhookEvent({ type: "invoice.paid" }).invoiceId, "", "missing data fields stay empty (defensive)");
  assert.equal(normalizeWebhookEvent(null).status, "pending", "null payload → pending");
  // deterministic dedupe id fallback (no envelope id)
  const a = normalizeWebhookEvent({ type: "invoice.paid", data: { id: "x" } });
  const b = normalizeWebhookEvent({ type: "invoice.paid", data: { id: "x" } });
  assert.equal(a.eventId, b.eventId, "content-hash fallback is deterministic per payload");
});

// ------------------------------------------------- §8 settlement decision
test("P130 §8 — decision: exact amount + USD + deposit kind behind the exclusive claim", () => {
  const payment = { status: "pending", kind: "deposit", amountUsd: 100, uid: "u1" };
  const ok = decideHighRiskPaySettlement(paidEvent(), payment);
  assert.deepEqual(ok, { action: "deposit-credited", requiresExclusiveClaim: true, finalStatus: "paid" }, "verified invoice.paid with exact amount → credit (claim required)");

  assert.equal(decideHighRiskPaySettlement(paidEvent(), { ...payment, status: "paid" }).action, "already-settled", "already paid → no-op");
  assert.equal(decideHighRiskPaySettlement(normalizeWebhookEvent({ type: "invoice.confirmed", data: { id: "inv_1" } }), payment).action, "ignored:pending", "confirmed event never credits");
  assert.equal(decideHighRiskPaySettlement(normalizeWebhookEvent({ type: "invoice.settled", data: { id: "inv_1" } }), payment).action, "ignored:pending", "settled event never credits");

  const wrongAmount = decideHighRiskPaySettlement(paidEvent({ data: { id: "inv_1", status: "paid", amount: "50.00", priceCurrency: "USD", metadata: { uid: "u1", paymentId: "pay1" } } }), payment);
  assert.equal(wrongAmount.action, "mismatch-parked", "underpaid → parked, never credited");
  const overAmount = decideHighRiskPaySettlement(paidEvent({ data: { id: "inv_1", status: "paid", amount: "120.00", priceCurrency: "USD" } }), payment);
  assert.equal(overAmount.action, "mismatch-parked", "overpaid → parked too");
  const wrongCurrency = decideHighRiskPaySettlement(paidEvent({ data: { id: "inv_1", status: "paid", amount: "100.00", priceCurrency: "EUR" } }), payment);
  assert.equal(wrongCurrency.action, "currency-mismatch-parked", "non-USD → parked");
  assert.equal(decideHighRiskPaySettlement(paidEvent(), { status: "pending", kind: "prop", amountUsd: 100 }).action, "ignored:unknown-kind", "prop kind is NOT on this rail in P130 (deposits only)");
  assert.equal(decideHighRiskPaySettlement(paidEvent(), null).action, "ignored:unknown-invoice", "unknown invoice → parked, never granted");
  assert.equal(decideHighRiskPaySettlement(paidEvent({ data: {} }), null).action, "ignored:no-reference", "no reference at all → parked");
  assert.equal(decideHighRiskPaySettlement(paidEvent(), { status: "pending", kind: "deposit", amountUsd: 0 }).action, "mismatch-parked", "zero stored amount can never credit");
});

// ------------------------------------ §9 duplicate + repeated notifications
test("P130 §9 — duplicate/repeated webhook: idempotent at decide level + dispatcher dedupe pin", () => {
  const paid = { status: "paid", kind: "deposit", amountUsd: 100, uid: "u1" };
  assert.equal(decideHighRiskPaySettlement(paidEvent(), paid).action, "already-settled", "first delivery flips status; replay sees paid → no-op");
  assert.equal(decideHighRiskPaySettlement(paidEvent(), paid).action, "already-settled", "repeated notification → no-op");
  // source pins: the dispatcher dedupes by the envelope id BEFORE settlement
  const index = read("../api/_src/wallet/index.ts");
  assert.ok(index.includes("highriskpayEvents/"), "event-id dedupe node exists");
  assert.ok(index.includes("already-processed"), "replayed delivery answers already-processed");
});

// ------------------------------- §10 unauthorized frontend confirmation
test("P130 §10 — unauthorized frontend confirmation: settlement is webhook-signature-only", () => {
  const index = read("../api/_src/wallet/index.ts");
  assert.ok(index.includes('"90to-signature"'), "webhook verifies the SDK's documented header");
  assert.ok(index.includes("BAD_SIGNATURE"), "unsigned/invalid deliveries are rejected");
  // the ONLY caller of settleHighRiskPayEvent is the signature-verified handler
  assert.ok(/verifyHighRiskPaySignature[\s\S]*normalizeHighRiskPay[\s\S]*settleHighRiskPayEvent/.test(index), "verify → normalize → settle order");
  const orders = read("../api/_src/wallet/orders.ts");
  assert.ok(!orders.includes("mark-paid"), "no authed action can flip a payment to paid");
  // the authed checkout action only CREATES a pending row — never credits
  assert.ok(orders.includes("createDepositHighRiskPayCheckout") && orders.includes("status: \"pending\""));
});

// --------------------------------------------- §11 user cancellation path
test("P130 §11 — cancellation: cancel URL sent at create; no event credits a cancellation", () => {
  const req = buildInvoiceRequest(readHighRiskPayConfig(ENV)!, {
    amountUsd: 10, reference: "DEP-C", paymentId: "pc", uid: "uc",
    description: "d", successUrl: "https://inspiretrade.site/wallet?payment=success&ref=DEP-C",
    cancelUrl: "https://inspiretrade.site/wallet?payment=cancelled",
  });
  assert.equal((req.body as any).cancelUrl, "https://inspiretrade.site/wallet?payment=cancelled", "the provider gets the cancel return URL");
  // whatever the provider sends for a cancelled flow, nothing but invoice.paid credits
  assert.equal(normalizeWebhookEvent({ type: "invoice.canceled", data: {} }).status, "pending", "cancellation events never credit");
  assert.equal(decideHighRiskPaySettlement(normalizeWebhookEvent({ type: "invoice.canceled", data: {} }), { status: "pending", kind: "deposit", amountUsd: 10 }).action, "ignored:pending");
});

// ----------------------------------------------------- §12 expired invoice
test("P130 §12 — expired invoice: status mapping only, never a credit", () => {
  assert.equal(parseInvoiceStatus({ status: "expired" }).status, "expired", "GET status maps expired for the UI");
  const expiredEvent = normalizeWebhookEvent({ type: "invoice.expired", data: { id: "inv_e" } });
  assert.equal(expiredEvent.status, "pending", "undocumented event type stays pending");
  assert.equal(decideHighRiskPaySettlement(expiredEvent, { status: "pending", kind: "deposit", amountUsd: 10 }).action, "ignored:pending", "expired can never credit");
});

// ------------------------------------------- §13 provider regression guards
test("P130 §13 — 402pay/Rampex untouched: same imports, same webhooks, same gates", () => {
  const orders = read("../api/_src/wallet/orders.ts");
  assert.ok(orders.includes("createDepositCheckout") && orders.includes("settle402Event"), "402pay paths intact");
  assert.ok(orders.includes("createDepositRampexCheckout") && orders.includes("settleRampexEvent"), "Rampex paths intact");
  const index = read("../api/_src/wallet/index.ts");
  assert.ok(index.includes("pay-webhook") && index.includes("rampex-webhook") && index.includes("highriskpay-webhook"), "three webhook routes on one dispatcher");
  assert.ok(index.includes("highriskpay-checkout"), "the new deposit action is routed");
});

// ------------------------------------ §14 ABSORB exact-amount + fee facts
test("P130 §14 — ABSORB: customer pays the invoice amount; merchantAmount recorded verbatim", () => {
  // the create body carries the amount EXACTLY as the user chose (2dp string)
  const req = buildInvoiceRequest(readHighRiskPayConfig(ENV)!, {
    amountUsd: 100, reference: "DEP-A", paymentId: "pa", uid: "ua",
    description: "InspireTrade wallet deposit", successUrl: "https://inspiretrade.site/wallet",
  });
  assert.equal((req.body as any).amount, "100.00", "$100 deposit → $100.00 invoice (no markup, no surcharge)");
  // the provider-reported net (merchantAmount) rides the settlement untouched
  const credit = decideHighRiskPaySettlement(paidEvent(), { status: "pending", kind: "deposit", amountUsd: 100, uid: "u1" });
  assert.equal(credit.action, "deposit-credited");
  const orders = read("../api/_src/wallet/orders.ts");
  assert.ok(orders.includes("merchantAmountUsd"), "provider fee/net facts are recorded, never invented");
  assert.ok(!orders.includes("amount * 1.12") && !orders.includes("1.12"), "no 12% surcharge anywhere in the credit path");
});

// ------------------------------------------------------- §15 misc helpers
test("P130 §15 — invoice-id key sanitizer (untrusted provider id on a signed webhook)", () => {
  assert.equal(sanitizeInvoiceKey("inv-abc"), "inv-abc");
  assert.equal(sanitizeInvoiceKey("a.$#[]/b"), "a______b");
  assert.equal(sanitizeInvoiceKey("x".repeat(300)).length, 180);
});

// --------------------------------- §16 honest labelling (P131)
test("P130 §16 — P131 honesty: the rail is NOT labelled Visa/Mastercard; crypto-primary disclosed", () => {
  const lang = read("../client/src/lib/language-context.tsx");
  assert.ok(!lang.includes('payWithHrp: "Visa'), "no fake card branding on an unverified card rail");
  assert.ok(lang.includes('payWithHrp: "HighRiskPay"'), "the chip is labelled by provider name");
  assert.ok(lang.includes("USDT (TRON) deposit address"), "the note discloses the crypto-primary checkout reality");
  const orders = read("../api/_src/wallet/orders.ts");
  assert.ok(orders.includes('"HighRiskPay payments are not available'), "the gate message no longer claims card support");
});
