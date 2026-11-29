/**
 * P75 — unified prop-account ORDER flow (Phase 75 PART 6/7) + 402pay
 * settlement (PART 3/4). One architecture for 1-Step / 2-Step / Instant /
 * Custom challenges:
 *
 *   wallet  — server computes the price (never trusted from the client),
 *             atomically reserves it from the balance, creates the CHALLENGE
 *             account and records the paid order + ledger entry.
 *   402pay  — server computes the price, stores a PENDING payment/order,
 *             creates a hosted checkout with a unique reference; ONLY the
 *             signature-verified webhook settles it (credit / account
 *             creation). Reaching the success URL never activates anything.
 *
 * Burn after payout (PART 7): `burnAfterPayout: true` burns the account after
 * its payout (no surcharge); false keeps it alive (+25% of the base price,
 * computed here server-side). The flag rides the account document and the
 * owner settles payouts manually (admin action) — nothing pays out
 * automatically.
 */
import { rtdb, logLedger, decrementAmount, HttpError } from "../lib/firebase";
import { createAccount, type CreateAccountOptions } from "../trading/store";
import { listChallengeTypes } from "../trading/admin";
import {
  computePropPriceUsd, validatePropSpec, amountsMatchUsd,
  MIN_DEPOSIT_USD, MAX_DEPOSIT_USD,
} from "../../../shared/wallet";
import { createCheckout, pay402Configured } from "./pay402";
import { makePaymentReference, type NormalizedWebhookEvent } from "./pay402-core";

const APP_URL = process.env.APP_URL || "https://inspiretrade.vercel.app";

interface ResolvedChallenge {
  label: string;
  size: number;
  leverage: number | null;
  rules: Record<string, unknown> | null;
  challengeTypeId: string | null;
  challengeName: string | null;
  priceSpec: Parameters<typeof computePropPriceUsd>[0];
}

/**
 * Resolve what the user is buying. A challengeTypeId pins the rules/size to
 * the admin template (and may pin its own price); otherwise the body carries
 * a custom spec — re-validated and re-priced SERVER-SIDE.
 */
async function resolveChallenge(body: any): Promise<ResolvedChallenge> {
  const typeId = String(body.challengeTypeId || "").trim();
  if (typeId) {
    const types = await listChallengeTypes(false);
    const type = types.find((t) => t.id === typeId);
    if (!type || type.active === false) throw new HttpError(404, "CHALLENGE_NOT_FOUND", "This challenge is not available");
    const rules = {
      profitTargetPct: type.profitTargetPct,
      dailyLossLimitPct: type.dailyLossLimitPct,
      maxDrawdownPct: type.maxDrawdownPct,
      minTradingDays: type.minTradingDays,
      maxTradingDays: type.maxTradingDays,
      maxLotsPerOrder: type.maxLotsPerOrder,
      maxLotsTotal: type.maxLotsTotal,
      maxOpenPositions: type.maxOpenPositions,
    };
    const kindRaw = String(body.kind || "");
    const kind = ["1step", "2step", "instant"].includes(kindRaw) ? (kindRaw as "1step" | "2step" | "instant") : "2step";
    return {
      label: type.name,
      size: type.size,
      leverage: type.leverage,
      rules,
      challengeTypeId: type.id,
      challengeName: type.name,
      priceSpec: {
        size: type.size,
        kind,
        profitSplitPct: Number(body.profitSplitPct ?? 80),
        maxDrawdownPct: Number(body.maxDrawdownPct ?? type.maxDrawdownPct ?? 10),
        challengeTypePriceUsd: type.priceUsd ?? null,
        burnAfterPayout: !!body.burnAfterPayout,
      },
    };
  }
  // custom challenge — the spec is untrusted input, validated + priced here
  const spec = validatePropSpec(body);
  if (!spec.ok) throw new HttpError(400, spec.error, "Invalid challenge configuration");
  const kindLabel = spec.value.kind === "instant" ? "Instant" : spec.value.kind === "1step" ? "1-Step" : "2-Step";
  return {
    label: `${kindLabel} $${spec.value.size.toLocaleString("en-US")}`,
    size: spec.value.size,
    leverage: Number(body.leverage) || null,
    rules: body.rules && typeof body.rules === "object" ? body.rules : null,
    challengeTypeId: null,
    challengeName: null,
    priceSpec: spec.value,
  };
}

async function orderKeyGuard(uid: string, orderKey: string): Promise<void> {
  if (!orderKey) return;
  const ref = rtdb().ref(`orderKeys/${uid}/${orderKey}`);
  const existing = (await ref.get()).val();
  if (existing) throw new HttpError(409, "ORDER_EXISTS", "This order was already submitted");
  await ref.set({ at: Date.now() });
}

/** Purchase with the wallet balance: reserve → create → record. */
export async function createPropOrderWallet(uid: string, body: any) {
  const orderKey = String(body.orderKey || "").slice(0, 64);
  await orderKeyGuard(uid, orderKey);
  const challenge = await resolveChallenge(body);
  const price = computePropPriceUsd(challenge.priceSpec);

  // server-authoritative reserve — insufficient balance can never create a challenge
  await decrementAmount(
    rtdb().ref(`economy/${uid}/coins`),
    price.priceUsd,
    new HttpError(400, "INSUFFICIENT_BALANCE", `Not enough funds — this challenge costs $${price.priceUsd.toFixed(2)}`),
  );

  const opts: CreateAccountOptions = {
    leverage: challenge.leverage,
    rules: challenge.rules as CreateAccountOptions["rules"],
    challengeTypeId: challenge.challengeTypeId,
    challengeName: challenge.challengeName,
    burnAfterPayout: challenge.priceSpec.burnAfterPayout,
  };
  const account = await createAccount(uid, challenge.label, challenge.size, opts);

  const orderRef = rtdb().ref(`orders/${uid}`).push();
  const order = {
    id: orderRef.key,
    uid,
    orderKey: orderKey || null,
    kind: "prop",
    label: challenge.label,
    challengeTypeId: challenge.challengeTypeId,
    size: challenge.size,
    priceUsd: price.priceUsd,
    burnSurchargeUsd: price.burnSurchargeUsd,
    burnAfterPayout: challenge.priceSpec.burnAfterPayout,
    payWith: "wallet",
    status: "paid",
    accountId: account.id,
    reference: makePaymentReference("PROP"),
    createdAt: Date.now(),
    paidAt: Date.now(),
  };
  await orderRef.set(order);
  // P75 — top-level mirror for the admin purchases list (server-written)
  await rtdb().ref(`paymentIndex/${order.id}`).set({
    uid, kind: "prop", label: challenge.label, amountUsd: price.priceUsd,
    status: "paid", payWith: "wallet", burnAfterPayout: order.burnAfterPayout,
    accountId: account.id, reference: order.reference, createdAt: order.createdAt,
  });
  await logLedger({
    type: "prop_order", uid, priceUsd: price.priceUsd, payWith: "wallet",
    accountId: account.id, size: challenge.size, burnAfterPayout: order.burnAfterPayout,
  });
  return { ok: true, order, account, checkoutUrl: null };
}

/** Purchase via 402pay: PENDING order + hosted checkout. No balance change. */
export async function createPropCheckout(uid: string, body: any) {
  if (!pay402Configured()) {
    throw new HttpError(503, "PAYMENT_UNAVAILABLE", "Card payments are not configured yet — use the wallet balance");
  }
  const orderKey = String(body.orderKey || "").slice(0, 64);
  await orderKeyGuard(uid, orderKey);
  const challenge = await resolveChallenge(body);
  const price = computePropPriceUsd(challenge.priceSpec);

  const paymentRef = rtdb().ref(`payments/${uid}`).push();
  const paymentId = paymentRef.key as string;
  const reference = makePaymentReference("PROP");
  const payment = {
    id: paymentId,
    uid,
    kind: "prop",
    label: challenge.label,
    size: challenge.size,
    amountUsd: price.priceUsd,
    burnAfterPayout: challenge.priceSpec.burnAfterPayout,
    challenge: { typeId: challenge.challengeTypeId, name: challenge.challengeName, rules: challenge.rules, leverage: challenge.leverage },
    provider: "402pay",
    reference,
    status: "pending",
    createdAt: Date.now(),
  };
  await paymentRef.set(payment);
  await rtdb().ref(`payRefs/${reference}`).set({ uid, paymentId, kind: "prop", at: Date.now() });
  await rtdb().ref(`paymentIndex/${paymentId}`).set({
    uid, kind: "prop", label: payment.label, amountUsd: price.priceUsd,
    status: "pending", payWith: "402pay", burnAfterPayout: payment.burnAfterPayout,
    reference, createdAt: payment.createdAt,
  });

  const checkout = await createCheckout({
    amountUsd: price.priceUsd,
    reference,
    description: `InspireTrade ${challenge.label} challenge`,
    redirectUrl: `${APP_URL}/wallet?payment=success&ref=${encodeURIComponent(reference)}`,
    metadata: { uid, paymentId },
  });
  await paymentRef.child("checkoutUrl").set(checkout.checkoutUrl);
  if (checkout.providerPaymentId) await paymentRef.child("providerPaymentId").set(checkout.providerPaymentId);

  const orderRef = rtdb().ref(`orders/${uid}`).push();
  const order = {
    id: orderRef.key,
    uid,
    orderKey: orderKey || null,
    kind: "prop",
    label: challenge.label,
    challengeTypeId: challenge.challengeTypeId,
    size: challenge.size,
    priceUsd: price.priceUsd,
    burnSurchargeUsd: price.burnSurchargeUsd,
    burnAfterPayout: challenge.priceSpec.burnAfterPayout,
    payWith: "402pay",
    status: "pending",
    paymentId,
    reference,
    createdAt: Date.now(),
  };
  await orderRef.set(order);
  return { ok: true, order, checkoutUrl: checkout.checkoutUrl, reference };
}

/** 402pay deposit checkout — credits the balance ONLY on a verified webhook. */
export async function createDepositCheckout(uid: string, body: any) {
  if (!pay402Configured()) {
    throw new HttpError(503, "PAYMENT_UNAVAILABLE", "Card payments are not configured yet — use the manual request");
  }
  const amount = Math.round(Number(body.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount < MIN_DEPOSIT_USD) {
    throw new HttpError(400, "AMOUNT_TOO_SMALL", `Minimum deposit is $${MIN_DEPOSIT_USD}`);
  }
  if (amount > MAX_DEPOSIT_USD) {
    throw new HttpError(400, "AMOUNT_TOO_LARGE", `Maximum deposit is $${MAX_DEPOSIT_USD.toLocaleString("en-US")}`);
  }
  const paymentRef = rtdb().ref(`payments/${uid}`).push();
  const paymentId = paymentRef.key as string;
  const reference = makePaymentReference("DEP");
  await paymentRef.set({
    id: paymentId, uid, kind: "deposit", amountUsd: amount,
    provider: "402pay", reference, status: "pending", createdAt: Date.now(),
  });
  await rtdb().ref(`payRefs/${reference}`).set({ uid, paymentId, kind: "deposit", at: Date.now() });
  await rtdb().ref(`paymentIndex/${paymentId}`).set({
    uid, kind: "deposit", amountUsd: amount, status: "pending",
    payWith: "402pay", reference, createdAt: Date.now(),
  });
  const checkout = await createCheckout({
    amountUsd: amount,
    reference,
    description: "InspireTrade wallet deposit",
    redirectUrl: `${APP_URL}/wallet?payment=success&ref=${encodeURIComponent(reference)}`,
    metadata: { uid, paymentId },
  });
  await paymentRef.child("checkoutUrl").set(checkout.checkoutUrl);
  if (checkout.providerPaymentId) await paymentRef.child("providerPaymentId").set(checkout.providerPaymentId);
  return { ok: true, paymentId, checkoutUrl: checkout.checkoutUrl, reference };
}

/**
 * Settle a VERIFIED 402pay webhook event. Idempotent by the payment's status;
 * amount mismatches (under/overpaid) are parked as "mismatch" for manual
 * admin review — never auto-credited.
 */
export async function settle402Event(event: NormalizedWebhookEvent): Promise<{ ok: true; action: string }> {
  const db = rtdb();
  if (!event.reference) return { ok: true, action: "ignored:no-reference" };
  const refRow = (await db.ref(`payRefs/${event.reference}`).get()).val() as any;
  if (!refRow?.uid || !refRow?.paymentId) return { ok: true, action: "ignored:unknown-reference" };
  const payRef = db.ref(`payments/${refRow.uid}/${refRow.paymentId}`);
  const payment = (await payRef.get()).val() as any;
  if (!payment) return { ok: true, action: "ignored:unknown-payment" };
  if (payment.status === "paid") return { ok: true, action: "already-settled" }; // duplicate webhook
  const setIndexStatus = async (status: string, extra: Record<string, unknown> = {}) => {
    await db.ref(`paymentIndex/${refRow.paymentId}/status`).set(status);
    for (const [k, v] of Object.entries(extra)) await db.ref(`paymentIndex/${refRow.paymentId}/${k}`).set(v as any);
  };

  if (event.status === "failed") {
    await payRef.child("status").set("failed");
    await payRef.child("failedAt").set(Date.now());
    await setIndexStatus("failed");
    await logLedger({ type: "payment_failed", uid: payment.uid, reference: event.reference, provider: "402pay", paymentId: event.paymentId });
    return { ok: true, action: "marked-failed" };
  }
  if (event.status !== "paid") return { ok: true, action: "ignored:pending" };

  // amount guard: a mismatch parks the payment for manual review
  const expected = Number(payment.amountUsd);
  if (event.amountUsd != null && !amountsMatchUsd(event.amountUsd, expected)) {
    await payRef.child("status").set("mismatch");
    await payRef.child("webhookAmountUsd").set(event.amountUsd);
    await payRef.child("webhookAt").set(Date.now());
    await setIndexStatus("mismatch", { webhookAmountUsd: event.amountUsd });
    await logLedger({ type: "payment_mismatch", uid: payment.uid, reference: event.reference, expected, received: event.amountUsd, provider: "402pay" });
    return { ok: true, action: "mismatch-parked" };
  }

  if (payment.kind === "deposit") {
    // credit atomically, then flip the status (webhook replay = no-op)
    await db.ref(`economy/${payment.uid}/coins`).transaction((cur: any) => Math.round(((Number(cur) || 0) + Number(payment.amountUsd)) * 100) / 100);
    await payRef.child("status").set("paid");
    await payRef.child("settledAt").set(Date.now());
    if (event.paymentId) await payRef.child("providerPaymentId").set(event.paymentId);
    await setIndexStatus("paid", { accountId: null, providerPaymentId: event.paymentId || null });
    await logLedger({ type: "deposit_settled", uid: payment.uid, amountUsd: payment.amountUsd, reference: event.reference, provider: "402pay", providerPaymentId: event.paymentId });
    return { ok: true, action: "deposit-credited" };
  }

  if (payment.kind === "prop") {
    const ch = payment.challenge || {};
    const account = await createAccount(payment.uid, payment.label || "CHALLENGE", payment.size, {
      leverage: ch.leverage ?? null,
      rules: ch.rules ?? null,
      challengeTypeId: ch.typeId ?? null,
      challengeName: ch.name ?? null,
      burnAfterPayout: !!payment.burnAfterPayout,
    });
    await payRef.child("status").set("paid");
    await payRef.child("settledAt").set(Date.now());
    await payRef.child("accountId").set(account.id);
    if (event.paymentId) await payRef.child("providerPaymentId").set(event.paymentId);
    // link the pending order to the created account
    const ordersSnap = await db.ref(`orders/${payment.uid}`).orderByChild("paymentId").equalTo(refRow.paymentId).once("value").catch(() => null);
    const rows = (ordersSnap?.val() || {}) as Record<string, any>;
    for (const [id, row] of Object.entries(rows)) {
      await db.ref(`orders/${payment.uid}/${id}/status`).set("paid");
      await db.ref(`orders/${payment.uid}/${id}/accountId`).set(account.id);
      await db.ref(`orders/${payment.uid}/${id}/paidAt`).set(Date.now());
      void row;
    }
    await setIndexStatus("paid", { accountId: account.id, providerPaymentId: event.paymentId || null });
    await logLedger({ type: "prop_order", uid: payment.uid, priceUsd: payment.amountUsd, payWith: "402pay", accountId: account.id, size: payment.size, burnAfterPayout: !!payment.burnAfterPayout });
    return { ok: true, action: "prop-created" };
  }
  return { ok: true, action: "ignored:unknown-kind" };
}
