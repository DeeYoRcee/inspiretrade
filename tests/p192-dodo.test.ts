/**
 * P192 R12 — Dodo Payments ("Card" rail) core tests (all mocked — NO real
 * payments are ever made, live or test mode). Exercises the pure server core:
 *   • config fail-closed diagnostics (exact missing env list)
 *   • checkout session creation: POST {base}/checkouts, bearer auth, cents
 *     amount override, metadata passthrough, checkout_url/session_id parse,
 *     provider errors → CHECKOUT_FAILED 502
 *   • webhook payload normalization: payment.succeeded → paid;
 *     payment.failed / cancelled → failed; unknown types and statuses are
 *     NEVER paid; total_amount cents → USD; metadata.reference lookup key
 *   • Standard-Webhooks signature verification against the Dodo header names
 *   • settlement provider passthrough: a normalized dodo event settles
 *     through the SAME reference→payment pipeline (no provider branching)
 * Run: node --test tests/p192-dodo.test.ts
 */
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import crypto from "crypto";
import {
  readDodoConfig, dodoConfigMissing, createDodoCheckoutSession, normalizeDodoEvent, dodoConfigured,
} from "../api/_src/wallet/dodo-core.ts";
import { verifyWebhookSignature } from "../api/_src/wallet/pay402-core.ts";
import { readFileSync } from "fs";

// ─── config fail-closed ────────────────────────────────────────────────────

test("dodo config: missing env vars produce the exact diagnostic and fail closed", () => {
  delete process.env.DODO_PAYMENTS_API_KEY;
  delete process.env.DODO_PAYMENTS_WEBHOOK_KEY;
  delete process.env.DODO_PRODUCT_ID;
  const miss = dodoConfigMissing();
  assert.ok(miss?.includes("DODO_PAYMENTS_API_KEY"));
  assert.ok(miss?.includes("DODO_PAYMENTS_WEBHOOK_KEY"));
  assert.ok(miss?.includes("DODO_PRODUCT_ID"));
  assert.equal(readDodoConfig(), null);
  assert.equal(dodoConfigured(), false);
});

test("dodo config: env present → live_mode base by default, test_mode honors DODO_PAYMENTS_ENVIRONMENT", () => {
  process.env.DODO_PAYMENTS_API_KEY = "dodo_key_test";
  process.env.DODO_PAYMENTS_WEBHOOK_KEY = "whsec_dodo_test";
  process.env.DODO_PRODUCT_ID = "pdt_test123";
  delete process.env.DODO_PAYMENTS_ENVIRONMENT;
  let cfg = readDodoConfig();
  assert.equal(cfg?.base, "https://live.dodopayments.com");
  process.env.DODO_PAYMENTS_ENVIRONMENT = "test_mode";
  cfg = readDodoConfig();
  assert.equal(cfg?.base, "https://test.dodopayments.com");
  process.env.DODO_PAYMENTS_ENVIRONMENT = "live_mode";
  cfg = readDodoConfig();
  assert.equal(cfg?.base, "https://live.dodopayments.com");
});

// ─── checkout session creation (fetch mocked) ─────────────────────────────

let lastFetchArgs: any = null;
const realFetch = globalThis.fetch;
beforeEach(() => {
  process.env.DODO_PAYMENTS_API_KEY = "dodo_key_test";
  process.env.DODO_PAYMENTS_WEBHOOK_KEY = "whsec_dodo_test";
  process.env.DODO_PRODUCT_ID = "pdt_test123";
  process.env.DODO_PAYMENTS_ENVIRONMENT = "test_mode";
});
afterEach(() => {
  globalThis.fetch = realFetch;
  lastFetchArgs = null;
});

test("dodo checkout: POST {base}/checkouts with bearer auth, cents amount, metadata, USD pin", async () => {
  globalThis.fetch = (async (url: any, init: any) => {
    lastFetchArgs = { url: String(url), init };
    return new Response(JSON.stringify({ session_id: "cs_test_1", checkout_url: "https://test.dodopayments.com/checkout/cs_test_1" }), { status: 200 });
  }) as any;
  const session = await createDodoCheckoutSession({
    amountUsd: 50,
    metadata: { uid: "u1", paymentId: "p1", reference: "DEP-REF-1", kind: "deposit", purpose: "wallet_deposit" },
    returnUrl: "https://inspiretrade.app/wallet",
  });
  assert.equal(lastFetchArgs.url, "https://test.dodopayments.com/checkouts");
  assert.equal(lastFetchArgs.init.method, "POST");
  assert.equal(lastFetchArgs.init.headers.Authorization, "Bearer dodo_key_test");
  const body = JSON.parse(lastFetchArgs.init.body);
  assert.equal(body.product_cart.length, 1);
  assert.equal(body.product_cart[0].product_id, "pdt_test123");
  assert.equal(body.product_cart[0].quantity, 1);
  assert.equal(body.product_cart[0].amount, 5000); // cents on the wire
  assert.equal(body.billing_currency, "USD");
  assert.equal(body.metadata.reference, "DEP-REF-1");
  assert.equal(body.metadata.purpose, "wallet_deposit");
  assert.equal(session.sessionId, "cs_test_1");
  assert.equal(session.checkoutUrl, "https://test.dodopayments.com/checkout/cs_test_1");
});

test("dodo checkout: provider error or missing checkout_url → CHECKOUT_FAILED 502, never a fake link", async () => {
  globalThis.fetch = (async () => new Response("boom", { status: 500 })) as any;
  await assert.rejects(() => createDodoCheckoutSession({ amountUsd: 10, metadata: {}, returnUrl: "https://x" }), /CHECKOUT_FAILED|502|failed/);
  globalThis.fetch = (async () => new Response(JSON.stringify({ session_id: "cs_2" }), { status: 200 })) as any;
  await assert.rejects(() => createDodoCheckoutSession({ amountUsd: 10, metadata: {}, returnUrl: "https://x" }), /checkout_url/);
  // secrets never appear in error messages
  try {
    globalThis.fetch = (async () => new Response("denied", { status: 401 })) as any;
    await createDodoCheckoutSession({ amountUsd: 10, metadata: {}, returnUrl: "https://x" });
    assert.fail("should have thrown");
  } catch (e: any) {
    assert.ok(!String(e?.message).includes("dodo_key_test"));
  }
});

test("dodo checkout: non-positive amounts are rejected before any HTTP call", async () => {
  let called = false;
  globalThis.fetch = (async () => { called = true; return new Response("{}", { status: 200 }); }) as any;
  await assert.rejects(() => createDodoCheckoutSession({ amountUsd: 0, metadata: {}, returnUrl: "https://x" }), /INVALID_AMOUNT|Invalid/);
  await assert.rejects(() => createDodoCheckoutSession({ amountUsd: -5, metadata: {}, returnUrl: "https://x" }), /INVALID_AMOUNT|Invalid/);
  assert.equal(called, false);
});

// ─── webhook normalization ─────────────────────────────────────────────────

test("dodo webhook: payment.succeeded normalizes to paid with cents→USD and the metadata reference", () => {
  const ev = normalizeDodoEvent({
    type: "payment.succeeded",
    timestamp: "2026-12-20T10:00:00Z",
    data: { payment_id: "pay_1", status: "succeeded", total_amount: 5050, currency: "USD", metadata: { reference: "DEP-REF-9", uid: "u1", paymentId: "p1" } },
  });
  assert.equal(ev.status, "paid");
  assert.equal(ev.amountUsd, 50.5);
  assert.equal(ev.currency, "USD");
  assert.equal(ev.reference, "DEP-REF-9");
  assert.equal(ev.paymentId, "pay_1");
  assert.equal((ev as any).provider, "dodo");
});

test("dodo webhook: failed / cancelled events normalize to failed — never credited", () => {
  for (const type of ["payment.failed", "payment.cancelled", "payment.canceled", "payment.expired"]) {
    const ev = normalizeDodoEvent({ type, data: { payment_id: "pay_x", total_amount: 1000, currency: "USD", metadata: { reference: "R" } } });
    assert.equal(ev.status, "failed", type);
  }
});

test("dodo webhook: unknown event types and statuses stay pending (never paid)", () => {
  for (const type of ["subscription.renewed", "refund.succeeded", "license.created", "weird.thing"]) {
    const ev = normalizeDodoEvent({ type, data: { payment_id: "pay_u", total_amount: 1000, currency: "USD", metadata: { reference: "R" } } });
    assert.equal(ev.status, "pending", type);
  }
  const statusField = normalizeDodoEvent({ type: "payment.processing", data: { payment_id: "pay_p", status: "processing", metadata: { reference: "R" } } });
  assert.equal(statusField.status, "pending");
  const malformed = normalizeDodoEvent(null);
  assert.equal(malformed.status, "pending");
  assert.equal(malformed.reference, "");
});

// ─── signature verification with the DODO header names ─────────────────────

test("dodo webhook: standard-webhooks signature verifies; tamper never does", () => {
  const raw = JSON.stringify({ type: "payment.succeeded", data: { payment_id: "pay_1" } });
  const id = "wh_1", ts = "1795940000";
  const sig = crypto.createHmac("sha256", "whsec_dodo_test").update(`${id}.${ts}.${raw}`, "utf8").digest("base64");
  assert.equal(verifyWebhookSignature(raw, `v1,${sig}`, "whsec_dodo_test", id, ts), true);
  assert.equal(verifyWebhookSignature(raw + "x", `v1,${sig}`, "whsec_dodo_test", id, ts), false);
  assert.equal(verifyWebhookSignature(raw, `v1,${sig}`, "whsec_other", id, ts), false);
  assert.equal(verifyWebhookSignature(raw, `v1,${sig}`, "whsec_dodo_test", "", ts), false);
});

// ─── settlement provider passthrough (source pin, p113 pattern) ────────────

test("dodo settle: normalized dodo events flow through the SAME settle402Event pipeline with the dodo provider name", () => {
  // orders.ts routes dodo events into settle402Event (shared guards: reference
  // lookup, USD pin, amount tolerance, exclusive claim, exactly-once credit)
  const orders = readFileSync("api/_src/wallet/orders.ts", "utf8");
  assert.ok(orders.includes("createDodoDepositCheckout"));
  assert.ok(orders.includes("createDodoPropCheckout"));
  // the settlement ledger names the delivering rail instead of hardcoding 402pay
  assert.ok(orders.includes('const provider = (event as any).provider === "dodo" ? "dodo" : "402pay";'));
  assert.ok(!orders.includes('provider: "402pay", paymentId: event.paymentId'));
  // the index dispatcher: card rail default + the dodo webhook action
  const idx = readFileSync("api/_src/wallet/index.ts", "utf8");
  assert.ok(idx.includes('String(body?.payWith || "card")'));
  assert.ok(idx.includes("case \"dodo-webhook\":"));
  assert.ok(idx.includes("payEvents/dodo_${event.eventId}"));
  // vercel.json serves the documented webhook URL on the EXISTING runtime
  const vercel = JSON.parse(readFileSync("vercel.json", "utf8"));
  const route = (vercel.rewrites || []).find((r: any) => r.source === "/api/webhooks/dodo");
  assert.ok(route, "/api/webhooks/dodo rewrite present");
  assert.equal(route.destination, "/api/wallet?action=dodo-webhook");
});
