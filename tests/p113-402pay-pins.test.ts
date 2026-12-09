/**
 * P134 — the still-valid 402pay / VIP-pricing pins from the retired
 * p113-rampex suite, re-homed after the Rampex rail was removed completely.
 * 402pay must keep working without modifications — these pins travel with it.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";

const read = (p: string): string => readFileSync(new URL(p, import.meta.url), "utf8");

test("P113 §24 (re-homed P134) — 402pay rail untouched (adapter + settlement intact)", async () => {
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

test("P113 §25 (re-homed P134) — VIP prices unchanged; shared settlement helpers intact", async () => {
  const { PUBLIC_PLANS } = await import("../api/_src/whop/webhook-core.ts");
  assert.deepEqual(PUBLIC_PLANS.map((p) => [p.key, p.price]), [["monthly", 4.99], ["yearly", 49.99]], "VIP prices untouched");
  const orders = read("../api/_src/wallet/orders.ts");
  assert.ok(orders.includes("await createAccount(payment.uid, payment.label"), "settlement activates via the SAME createAccount (402pay path)");
  assert.ok(orders.includes('from "../../../shared/wallet'), "the SAME amount matcher as 402pay");
});
