/**
 * PHASE 90 — regression suite (both objectives, deterministic, no network).
 * Run: node --test tests/phase90-regression.test.ts
 *
 * XAUUSD: the off-convention level gate (the $3.18 / $22-30 biquote-vs-gold-api
 * root cause), wick-sanity read filtering (tall thin candles), M1 fold
 * semantics under duplicate/out-of-order/delayed ticks (delegated to the P88
 * suite's shared functions — re-probed here at the boundary).
 *
 * 402pay: business-pays arrangement detection (create body pins fee_payer;
 * create/webhook echoes that disagree are surfaced, never silent), checkout
 * amount normalization, webhook signature/verification behavior, duplicate
 * webhook idempotency semantics, currency/amount mismatch parking, and the
 * no-credit-without-webhook rule (settlement only via verified events).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { offConvention, filterWickOutliers, foldSample, providerMinuteBucket, type SpotCandle } from "../shared/spot-recorder-core.ts";
import {
  buildCheckoutRequest, feeArrangementProblem, normalizeWebhookEvent,
  parseCheckoutResponse, verifyWebhookSignature, makePaymentReference, pickCheckoutSettings,
  type Pay402Config, type ProviderFeeFacts,
} from "../api/_src/wallet/pay402-core.ts";
import crypto from "crypto";

// ---------------------------------------------------------------------------
// XAUUSD — the $3.18 / $22-30 off-level root cause (level gate)
// ---------------------------------------------------------------------------

test("P90 · off-convention gate: the owner's $3.18 moment (0.087%) is within tolerance", () => {
  // chart 3660.55 vs bid 3663.73 — a same-convention drift, NOT off-level
  assert.equal(offConvention(3660.55, 3663.73), false);
});

test("P90 · off-convention gate: the live biquote episode ($26 ≈ 0.71%) is REJECTED", () => {
  // 2026-11-30 16:05 UTC live check: biquote 3639.08 vs gold-api 3665.50
  assert.equal(offConvention(3639.08, 3665.50), true);
  assert.equal(offConvention(3640.43, 3662.70), true);
  // a genuine volatile minute ($3 on gold) never trips the 0.5% gate
  assert.equal(offConvention(3662.70, 3665.50), false);
});

test("P90 · off-convention gate: no anchor / junk inputs fail safe", () => {
  assert.equal(offConvention(3639.08, null), false); // no anchor → fallback rides ungated
  assert.equal(offConvention(0, 3665.5), true); // junk price rejected
  assert.equal(offConvention(NaN, 3665.5), true);
});

test("P90 · wick-sanity: a $26 off-level wick row is dropped on read", () => {
  const base = (t: number, o: number, c: number): SpotCandle => ({ t, o, h: Math.max(o, c) + 0.4, l: Math.min(o, c) - 0.4, c, s: 10 });
  const series: SpotCandle[] = [];
  for (let i = 0; i < 10; i++) series.push(base(1_800_000 + i * 60, 3665, 3665.6));
  // the poisoned row: folded mid-minute across a $26 provider jump
  const poisoned: SpotCandle = { t: 1_800_600, o: 3639.2, h: 3666.4, l: 3638.9, c: 3665.9, s: 3 };
  const cleaned = filterWickOutliers([...series.slice(0, 6), poisoned, ...series.slice(6)]);
  assert.equal(cleaned.length, 10); // 11 in, the poisoned one out
  assert.ok(!cleaned.some((c) => c.t === 1_800_600));
});

test("P90 · wick-sanity: a genuinely volatile minute survives (neighbours wide too)", () => {
  let t = 1_800_000;
  const volatile: SpotCandle[] = [];
  for (let i = 0; i < 10; i++) {
    volatile.push({ t: t + i * 60, o: 3600 + i * 6, h: 3606 + i * 6, l: 3594 + i * 6, c: 3605 + i * 6, s: 12 });
  }
  const kept = filterWickOutliers(volatile);
  assert.equal(kept.length, volatile.length); // NFD-style run: median range stays high
});

test("P90 · M1 fold at the fallback boundary: a rejected tick folds NOTHING", () => {
  const minute: SpotCandle = foldSample(null, 3665.5, 1_800_000);
  // gate rejects the off-level tick → foldSample never sees it (the recorded
  // minute keeps its convention); the NEXT provider minute starts clean
  const rejected = offConvention(3639.2, minute.c);
  assert.equal(rejected, true);
  const after = foldSample(minute, 3665.9, 1_800_000);
  assert.equal(after.c, 3665.9);
  assert.equal(after.o, 3665.5); // open immutable
});

test("P90 · delayed fallback tick past its own minute is still dropped (P88 rule intact)", () => {
  const nowSec = 1_800_400;
  assert.equal(providerMinuteBucket(null, nowSec, 1_800_290), null);
});

// ---------------------------------------------------------------------------
// 402pay — business-pays arrangement + webhook safety
// ---------------------------------------------------------------------------

const CFG: Pay402Config = { apiKey: "402s_live_test", apiUrl: "https://api.402pay.co/api/v1", webhookSecret: "whsec_test" };

test("P90 · EVERY checkout pins fee_payer=business (customer pays the displayed price)", () => {
  const req = buildCheckoutRequest(CFG, {
    amountUsd: 20, reference: "DEP-TEST", description: "InspireTrade wallet deposit",
    successUrl: "https://inspiretrade.site/wallet", metadata: { uid: "u1", paymentId: "p1" },
  });
  assert.equal(req.body.fee_payer, "business"); // never rely on account settings
  assert.equal(req.body.amount, "20.00"); // decimal STRING, 2dp — the customer's exact displayed amount
  assert.equal(req.body.currency, "USD");
  // no hidden surcharge: the amount sent equals the amount displayed
  assert.equal(Number(req.body.amount), 20);
});

test("P90 · fee arrangement detection from the provider's own facts", () => {
  const ok: ProviderFeeFacts = { feePayer: "business", customerFee: 0, fee: 1.72, transactionFee: 0.25, net: 18.03 };
  assert.equal(feeArrangementProblem(ok), null);
  const charged: ProviderFeeFacts = { feePayer: "customer", customerFee: 1.72, fee: 1.72, transactionFee: 0.25, net: 20 };
  assert.equal(feeArrangementProblem(charged), "customer-fee-charged");
  const echoed: ProviderFeeFacts = { feePayer: "customer", customerFee: null, fee: null, transactionFee: null, net: null };
  assert.equal(feeArrangementProblem(echoed), "payer-echo-customer");
  assert.equal(feeArrangementProblem(null), null);
});

test("P90 · webhook reporting block normalizes the fee facts (never invented)", () => {
  const ev = normalizeWebhookEvent({
    id: "evt_1", type: "payment.succeeded",
    data: { id: "pmt_1", status: "succeeded", amount: "20.00", currency: "USD", reference: "DEP-T",
            fee_payer: "business", reporting: { currency: "USD", amount: "20.00", fee: "1.72", transaction_fee: "0.25", customer_fee: "0.00", net: "18.03" } },
  });
  assert.equal(ev.status, "paid");
  assert.equal(ev.amountUsd, 20);
  assert.equal(ev.feeFacts.feePayer, "business");
  assert.equal(ev.feeFacts.customerFee, 0);
  assert.equal(ev.feeFacts.net, 18.03);
  assert.equal(feeArrangementProblem(ev.feeFacts), null);
});

test("P90 · an unsupported arrangement surfaces (customer_fee present in the event)", () => {
  const ev = normalizeWebhookEvent({
    id: "evt_2", type: "payment.succeeded",
    data: { id: "pmt_2", status: "succeeded", amount: "20.00", currency: "USD", reference: "DEP-T2",
            fee_payer: "customer", reporting: { customer_fee: "1.72", net: "20.00" } },
  });
  assert.equal(feeArrangementProblem(ev.feeFacts), "customer-fee-charged");
});

test("P90 · unknown event types NEVER normalize to paid (no surprise credit)", () => {
  for (const type of ["payment.created", "method.selected", "something.new", ""]) {
    const ev = normalizeWebhookEvent({ id: "e", type, data: { status: "processing", amount: "20.00", currency: "USD", reference: "R" } });
    assert.equal(ev.status, "pending", `type ${type} must stay pending`);
  }
});

test("P90 · webhook signature verification rejects tampering and wrong secrets", () => {
  const body = JSON.stringify({ id: "evt_x", type: "payment.succeeded", data: { reference: "R", amount: "20.00" } });
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = crypto.createHmac("sha256", "whsec_k").update(`msg_1.${ts}.${body}`, "utf8").digest("base64");
  assert.equal(verifyWebhookSignature(body, `v1,${sig}`, "whsec_k", "msg_1", ts), true);
  const tampered = body.replace("20.00", "999.00");
  assert.equal(verifyWebhookSignature(tampered, `v1,${sig}`, "whsec_k", "msg_1", ts), false);
  assert.equal(verifyWebhookSignature(body, `v1,${sig}`, "whsec_wrong", "msg_1", ts), false);
});

test("P90 · amount/currency mismatch facts normalize for the park-and-review path", () => {
  const cur = normalizeWebhookEvent({ id: "e", type: "payment.succeeded", data: { reference: "R", amount: "20.00", currency: "EUR" } });
  assert.equal(cur.currency, "EUR"); // settle402Event parks non-USD
  const under = normalizeWebhookEvent({ id: "e", type: "payment.succeeded", data: { reference: "R", amount: "9.99", currency: "USD" } });
  assert.equal(under.amountUsd, 9.99); // settle402Event parks the amount mismatch
  const over = normalizeWebhookEvent({ id: "e", type: "payment.succeeded", data: { reference: "R", amount: "20.00", currency: "USD", method: { overpaid_amount: "5.00" } } });
  assert.equal(over.overpaidUsd, 5.00); // recorded, still succeeded
});

test("P90 · references stay unique and idempotency-shaped (≤64 chars)", () => {
  const a = makePaymentReference("DEP");
  const b = makePaymentReference("DEP");
  assert.notEqual(a, b);
  assert.ok(a.length <= 64 && a.startsWith("DEP-"));
});

test("P90 · checkout response parse refuses non-https URLs (no downgrade)", () => {
  assert.equal(parseCheckoutResponse({ data: { url: "http://evil.example/pay", id: "pmt" } }).checkoutUrl, null);
  assert.equal(parseCheckoutResponse({ data: { url: "https://checkout.402pay.co/x", id: "pmt_9" } }).paymentId, "pmt_9");
});

test("P90 · checkout settings probe whitelists ONLY documented fields (no secrets)", () => {
  const probe = pickCheckoutSettings({
    data: {
      card_available: true, accepted_rails: ["crypto", "card"], fee_payer: "business",
      fees_waived: true, quote_minutes: 10, direct_crypto_enabled: false, p2p_enabled: false,
      // hostile payload trying to leak through
      secret_key: "402s_live_x", webhook_secret: "whsec_y", api_key: "k",
    },
  });
  assert.equal(probe.card_available, true);
  assert.deepEqual(probe.accepted_rails, ["crypto", "card"]);
  assert.equal(probe.fee_payer, "business");
  assert.equal(probe.fees_waived, true);
  assert.ok(!("secret_key" in probe) && !("webhook_secret" in probe) && !("api_key" in probe));
});

test("P90 · checkout settings probe tolerates junk payloads", () => {
  const junk = pickCheckoutSettings(null);
  assert.equal(junk.card_available, null);
  const rails = pickCheckoutSettings({ accepted_rails: "card" }); // wrong type
  assert.equal(rails.accepted_rails, null);
});

test("P90.5 · drawing anchors survive gappy series (time↔logical roundtrip)", async () => {
  const { timeToLogical, logicalToTime } = await import("../client/src/lib/chart-coords.ts");
  // bars 0..9 at 60s, then a 660s GAP (weekend shape), then 2 bars — the
  // metals-M1 store keeps gaps exactly like this
  const data = Array.from({ length: 10 }, (_, i) => ({ time: i * 60, open: 1, high: 1, low: 1, close: 1 }));
  data.push({ time: 1200, open: 1, high: 1, low: 1, close: 1 });
  data.push({ time: 1260, open: 1, high: 1, low: 1, close: 1 });
  const tf = 60;
  // 1) a drawing drawn mid-gap anchors to a time that matches NO bar
  const anchor = logicalToTime(data, tf, 9.5) as number; // visual midpoint of the gap
  assert.ok(anchor > 540 && anchor < 1200, `anchor ${anchor} inside the gap`);
  assert.ok(!data.some((b) => b.time === anchor), "anchor time is a no-bar minute");
  // 2) the anchor maps back to the SAME logical position (old code: 19.5!)
  const back = timeToLogical(data, tf, anchor) as number;
  assert.ok(Math.abs(back - 9.5) < 1e-9, `roundtrip ${back} != 9.5`);
  // 3) exact-bar anchors are unchanged
  assert.equal(timeToLogical(data, tf, 300), 5);
  assert.equal(logicalToTime(data, tf, 5), 300);
  // 4) past-the-end anchors extrapolate along the end slope (never null)
  assert.ok(Math.abs((timeToLogical(data, tf, 1500) as number) - 15) < 1e-9); // 11 + (1500-1260)/60
  assert.equal(logicalToTime(data, tf, -2), data[0].time - 2 * 60);
});
