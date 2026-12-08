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
import { grantXpOnce } from "../lib/xp-server";
import { propXpForSize } from "../../../shared/xp";
// PHASE 101 — partner commission: created at the VERIFIED settlement points
// only (signed webhook w/ exclusive claim; wallet rail after the balance
// debit). See ../lib/partner-ledger + partner-core for the rules.
import { creditPartnerCommission } from "../lib/partner-ledger";
import {
  computePropPriceUsd, validatePropSpec, amountsMatchUsd, storedRulesFromSpec,
  MIN_DEPOSIT_USD, MAX_DEPOSIT_USD,
} from "../../../shared/wallet";
import { createCheckout, pay402Configured, probeCardPartner, patchAcceptedRails, fetchAcceptedRails } from "./pay402";
import {
  makePaymentReference, feeArrangementProblem, CARD_PROBE_TTL_MS, nextRailsAction, railsGuardDecision,
  RAILS_CRYPTO_ONLY, RAILS_CRYPTO_CARD,
  type NormalizedWebhookEvent, type ProviderFeeFacts, type CardPartnerHealth,
} from "./pay402-core";
// PHASE 113 — Rampex rail (a SEPARATE provider next to 402pay — 402pay code
// paths above are untouched): pure core + thin adapter + the shared PUBLIC
// plan prices (VIP is never re-priced here) + the welcome-bundle/XP helpers
// the Whop grant path already uses.
import {
  readRampexConfig, decideRampexSettlement, normalizeRampexEvent,
  isValidCustomerEmail, extendPremiumUntil, VIP_PLAN_DAYS,
  type NormalizedRampexEvent, type RampexVipPlan,
} from "./rampex-core";
import { createRampexLink } from "./rampex";
// PHASE 130 — HighRiskPay rail (card/crypto deposits; a SEPARATE provider
// next to 402pay and Rampex — every function above is untouched). Same
// architecture: pure core + thin adapter + verified-webhook settlement.
import {
  readHighRiskPayConfig, decideHighRiskPaySettlement, sanitizeInvoiceKey,
  type NormalizedHighRiskPayEvent,
} from "./highriskpay-core";
import { createHighRiskPayInvoice, highriskPayConfigured } from "./highriskpay";
import { PUBLIC_PLANS } from "../whop/webhook-core";
import { XP_RULES } from "../../../shared/xp";
import { grantVipWelcomeBundle } from "../whop/welcome";
import { getPlatformSettings } from "../lib/platform";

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
 * PHASE 76 — Custom-only purchases. Standard challenge templates are display
 * presets now: a purchase order MUST be a custom spec (size/kind/rules built
 * by the Custom builder). Template orders are rejected server-side so the
 * API cannot bypass the Custom-only restriction. Existing purchased accounts
 * and their admin management are untouched.
 */
async function resolveChallenge(body: any): Promise<ResolvedChallenge> {
  const typeId = String(body.challengeTypeId || "").trim();
  if (typeId) {
    throw new HttpError(403, "CUSTOM_ONLY", "Standard challenges are not purchasable — build your challenge in the Custom builder");
  }
  // custom challenge — the spec is untrusted input, validated + priced here
  // P79 — the profit target and the DAILY drawdown are priced rules now;
  // they ride top-level or inside the rules object (the builder sends both).
  const rules = body.rules && typeof body.rules === "object" ? body.rules : null;
  const spec = validatePropSpec({
    ...body,
    profitTargetPct: body.profitTargetPct ?? rules?.profitTargetPct ?? null,
    dailyDrawdownPct: body.dailyDrawdownPct ?? rules?.dailyLossLimitPct ?? null,
  });
  if (!spec.ok) throw new HttpError(400, spec.error, "Invalid challenge configuration");
  // P98.7 — the STORED rules are derived from the validated + priced spec
  // (never the raw client object): the priced four are server-authoritative,
  // Instant gets its canonical unreachable pseudo-target server-side.
  const kindLabel = spec.value.kind === "instant" ? "Instant" : spec.value.kind === "1step" ? "1-Step" : "2-Step";
  return {
    label: `${kindLabel} $${spec.value.size.toLocaleString("en-US")}`,
    size: spec.value.size,
    leverage: Number(body.leverage) || null,
    rules: storedRulesFromSpec(spec.value, rules),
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
  // P80 §3 — an unpinned Instant size has NO agreed price: refuse (never $0)
  if (!(price.priceUsd > 0)) {
    throw new HttpError(400, "PRICE_UNSET", "This account size has no agreed price yet — choose another size or contact support");
  }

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
    // PHASE 91 — the payout engine needs the purchased kind + split stored
    kind: challenge.priceSpec.kind,
    profitSplitPct: challenge.priceSpec.profitSplitPct ?? null,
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
  // PHASE 101 — partner commission (7%): the balance debit above already
  // verified real funds; the deterministic row id (wallet:order.id) keeps it
  // idempotent. Failure never blocks the purchase itself.
  await creditPartnerCommission({
    source: "wallet",
    artifactId: String(order.id),
    customerUid: uid,
    priceUsd: price.priceUsd,
    kind: challenge.priceSpec.kind ?? null,
    paymentId: null,
    reference: order.reference,
    providerPaymentId: null,
    orderRowId: String(order.id),
  }).catch((e) => {
    void logLedger({ type: "partner_commission_error", source: "wallet", orderId: String(order.id), detail: String(e?.message || e).slice(0, 200) });
  });
  // P76 — purchase XP by account size (30/50/80/150/250/400), once per order,
  // identical for wallet and 402pay purchases; unlisted sizes grant 0 + audit
  const purchaseXp = propXpForSize(challenge.size);
  if (purchaseXp > 0) {
    await grantXpOnce(rtdb(), uid, "prop_purchase", order.id as string, purchaseXp, Date.now(), (e) => logLedger(e as any)).catch(() => {});
  } else {
    await logLedger({ type: "prop_xp_unlisted", uid, orderId: order.id, size: challenge.size }).catch(() => {});
  }
  return { ok: true, order, account, checkoutUrl: null };
}

/**
 * PHASE 97 — card-partner health guard (runs before every hosted checkout).
 * Reads the cached verdict from `payHealth/cardPartner`; when stale (>10 min)
 * one elected caller probes the partner live (payment + card checkout +
 * redirect trace, all canceled — no charge).
 *
 * PHASE 98.5 — the guard NO LONGER fights the owner's dashboard: the owner
 * re-enabled Cards in the 402pay dashboard, and the P97 PATCH accepted_rails
 * silently reverted their choice on every probe cycle. Now
 * railsGuardDecision() detects the owner's explicit re-enable (a card rail
 * we did not record enabling ourselves) and the guard STANDS DOWN from
 * provider writes permanently — it keeps probing (fail-open) and recording
 * so the UI can show the honest card status. The P97 remove/restore cycle
 * still applies until an override is detected. Crypto rails are NEVER
 * modified. Best-effort: any failure keeps checkout working as before.
 */
const HEALTH_NODE = "payHealth/cardPartner";

async function readCardHealth(): Promise<{ health: CardPartnerHealth | null; rails: string[] | null; removedByUs: boolean; ownerOverride: boolean }> {
  const snap = await rtdb().ref(HEALTH_NODE).get();
  const v = (snap.val() || {}) as any;
  const health: CardPartnerHealth | null = v?.checkedAt
    ? { ok: v.ok === true, checkedAt: Number(v.checkedAt), detail: String(v.detail || "") }
    : null;
  return { health, rails: Array.isArray(v?.rails) ? v.rails : null, removedByUs: v?.removedByUs === true, ownerOverride: v?.ownerOverride === true };
}

export async function cardHealthAndRails(): Promise<{ cardRouteOk: boolean | null }> {
  try {
    const cached = await readCardHealth();
    const { health } = cached;
    const fresh = health && Date.now() - health.checkedAt < CARD_PROBE_TTL_MS;
    if (!fresh) {
      // elect exactly one prober (60 s claim) so concurrent checkouts don't pile up probes
      const claim = await rtdb().ref(`${HEALTH_NODE}/probeClaim`).transaction((cur: any) => {
        const at = Number(cur) || 0;
        if (at && Date.now() - at < 60_000) return undefined;
        return Date.now();
      });
      if (claim.committed) {
        const verdict = await probeCardPartner();
        // P97 fix — the LIVE provider rails decide the action (the RTDB cache
        // starts empty; a first-run probe must still remove the dead option)
        const { rails: cachedRails, removedByUs, ownerOverride } = await readCardHealth();
        const liveRails = await fetchAcceptedRails();
        const rails = liveRails ?? cachedRails;
        // P98.5 — the owner's explicit dashboard toggle outranks the guard:
        // once the card rail appears without US having enabled it (or a stale
        // removal of ours heals), the guard never PATCHes provider settings
        // again — it only probes + records so the UI can show the truth.
        const d = railsGuardDecision(rails, cachedRails, removedByUs, ownerOverride, verdict.ok);
        if (d.override) {
          let patched: boolean | null = null;
          if (d.healPatchWithCard) patched = await patchAcceptedRails(true);
          await rtdb().ref(HEALTH_NODE).update({
            ok: verdict.ok, checkedAt: verdict.checkedAt, detail: verdict.detail,
            rails: d.healPatchWithCard && patched ? RAILS_CRYPTO_CARD : rails,
            removedByUs: false, ownerOverride: true,
          });
          await logLedger({
            type: d.ownerReenabled ? "card_rails_owner_reenabled" : "card_rails_owner_override",
            detail: d.ownerReenabled
              ? `owner dashboard toggle detected (live accepted_rails=${JSON.stringify(rails)}) — guard stands down from provider writes; probe verdict: ${verdict.detail}`
              : verdict.detail,
            patched: patched ?? undefined,
          }).catch(() => {});
        } else {
          const action = nextRailsAction(rails, verdict, removedByUs);
          if (action === "remove-card") {
            const patched = await patchAcceptedRails(false);
            await rtdb().ref(HEALTH_NODE).update({ removedByUs: patched ? true : removedByUs, rails: patched ? RAILS_CRYPTO_ONLY : rails });
            await logLedger({ type: "card_rails_disabled_by_guard", detail: verdict.detail, patched }).catch(() => {});
          } else if (action === "restore-card") {
            const patched = await patchAcceptedRails(true);
            await rtdb().ref(HEALTH_NODE).update({ removedByUs: patched ? false : removedByUs, rails: patched ? RAILS_CRYPTO_CARD : rails });
            await logLedger({ type: "card_rails_restored_by_guard", detail: verdict.detail, patched }).catch(() => {});
          } else {
            await rtdb().ref(HEALTH_NODE).update({ ok: verdict.ok, checkedAt: verdict.checkedAt, detail: verdict.detail, rails: rails || null });
          }
        }
      }
    }
    const { health: after } = await readCardHealth();
    return { cardRouteOk: after ? after.ok : null };
  } catch {
    return { cardRouteOk: null }; // guard failure never blocks checkout
  }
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
  // P80 §3 — same refusal for the card rail (an unpinned Instant size has no price)
  if (!(price.priceUsd > 0)) {
    throw new HttpError(400, "PRICE_UNSET", "This account size has no agreed price yet — choose another size or contact support");
  }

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
    challenge: { typeId: challenge.challengeTypeId, name: challenge.challengeName, rules: challenge.rules, leverage: challenge.leverage, kind: challenge.priceSpec.kind, profitSplitPct: challenge.priceSpec.profitSplitPct ?? null },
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

  const cardRoute = await cardHealthAndRails();
  const checkout = await createCheckout({
    amountUsd: price.priceUsd,
    reference,
    description: `InspireTrade ${challenge.label} challenge`,
    successUrl: `${APP_URL}/wallet?payment=success&ref=${encodeURIComponent(reference)}`,
    cancelUrl: `${APP_URL}/wallet?payment=cancelled`,
    metadata: { uid, paymentId },
  });
  await paymentRef.child("checkoutUrl").set(checkout.checkoutUrl);
  if (checkout.providerPaymentId) await paymentRef.child("providerPaymentId").set(checkout.providerPaymentId);
  // P84 §1 — record what the provider actually agreed to (fee_payer echo);
  // percentages/amounts come only from the settled webhook's reporting block.
  if (checkout.feeFacts.feePayer) await paymentRef.child("feePayer").set(checkout.feeFacts.feePayer);
  // P84.1 — supersede older pending prop checkouts (stale card sessions)
  await supersedeOlderPending(uid, "prop", paymentId);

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
  return { ok: true, order, checkoutUrl: checkout.checkoutUrl, reference, cardRouteOk: cardRoute.cardRouteOk };
}

/** P84.1 — RESUME_FRESH_MS: a pending payment's hosted checkout stays
 * resumable for one hour. 402pay's card rail (Meld) hands the customer a
 * session-scoped card page: once the customer starts ANOTHER attempt (or an
 * hour passes) the old card link is dead — Meld answers "This link is no
 * longer supported". Older pending attempts are marked supersededBy (status
 * stays "pending": a late signed webhook for funds in flight MUST still
 * settle) and their checkout URL is no longer offered for resume. */
const RESUME_FRESH_MS = 60 * 60 * 1000;

async function supersedeOlderPending(uid: string, kind: "deposit" | "prop" | "vip", currentId: string): Promise<void> {
  try {
    const snap = await rtdb().ref(`payments/${uid}`).get();
    const val = (snap.val() || {}) as Record<string, any>;
    for (const [id, p] of Object.entries(val)) {
      if (id === currentId || p?.kind !== kind || p?.status !== "pending" || p?.supersededBy) continue;
      await rtdb().ref(`payments/${uid}/${id}/supersededBy`).set(currentId);
    }
  } catch { /* supersede is best-effort housekeeping — never block checkout */ }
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
  const cardRoute = await cardHealthAndRails();
  const checkout = await createCheckout({
    amountUsd: amount,
    reference,
    description: "InspireTrade wallet deposit",
    successUrl: `${APP_URL}/wallet?payment=success&ref=${encodeURIComponent(reference)}`,
    cancelUrl: `${APP_URL}/wallet?payment=cancelled`,
    metadata: { uid, paymentId },
  });
  await paymentRef.child("checkoutUrl").set(checkout.checkoutUrl);
  if (checkout.providerPaymentId) await paymentRef.child("providerPaymentId").set(checkout.providerPaymentId);
  if (checkout.feeFacts.feePayer) await paymentRef.child("feePayer").set(checkout.feeFacts.feePayer);
  // P84.1 — this attempt supersedes older pending deposits: their hosted
  // checkout (and its card session) must never be resumed again
  await supersedeOlderPending(uid, "deposit", paymentId);
  return { ok: true, paymentId, checkoutUrl: checkout.checkoutUrl, reference, cardRouteOk: cardRoute.cardRouteOk };
}

/** P84 §5 — the user's payments (status view); pending rows carry the
 * checkout URL so the wallet page can offer "resume checkout" safely. The
 * URL is only exposed while the payment is still pending. */
export async function listUserPayments(uid: string) {
  const snap = await rtdb().ref(`payments/${uid}`).get();
  const val = (snap.val() || {}) as Record<string, any>;
  const rows = Object.entries(val)
    .map(([id, p]) => ({
      id,
      kind: String(p?.kind || ""),
      label: p?.label ?? null,
      amountUsd: Math.round((Number(p?.amountUsd) || 0) * 100) / 100,
      status: String(p?.status || "pending"),
      reference: String(p?.reference || ""),
      // P84.1 — resume ONLY a fresh pending attempt that no newer attempt has
      // superseded: a stale hosted checkout reopens a dead card session
      checkoutUrl:
        p?.status === "pending" && !p?.supersededBy && (Number(p?.createdAt) || 0) > Date.now() - RESUME_FRESH_MS
          ? String(p?.checkoutUrl || "")
          : "",
      superseded: p?.supersededBy ? true : undefined,
      createdAt: Number(p?.createdAt) || 0,
    }))
    .filter((r) => r.kind === "deposit" || r.kind === "prop")
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 50);
  const health = await readCardHealth().catch(() => ({ health: null, rails: null, removedByUs: false }));
  // P113.3 — providers lookup failure is NOT a shutdown signal: Rampex keeps
  // its default-ON posture (env-config present) instead of hiding the rail.
  const providers = await paymentProvidersInfo().catch(() => ({ pay402: pay402Configured(), rampex: readRampexConfig() != null, rampexEmergencyOff: false }));
  return {
    ok: true,
    payments: rows,
    cardRouteOk: health.health ? health.health.ok : null,
    cardRouteDetail: health.health && !health.health.ok ? health.health.detail : null,
    // P113 — which rails the client may offer (booleans only; P113.3 — Rampex
    // is ON by default and hides only while the admin emergency switch is set)
    providers,
  };
}

/**
 * Settle a VERIFIED 402pay webhook event. Idempotent by the payment's status
 * AND by an exclusive settlement claim (P84 §4 — two concurrent deliveries of
 * the same event must never both credit / both create an account); amount
 * mismatches (under/overpaid) are parked as "mismatch" for manual admin
 * review — never auto-credited.
 */

/** P84 §4 — a claim older than this is a crashed attempt and may be retaken. */
const STALE_CLAIM_MS = 10 * 60 * 1000;

/** Exclusive settlement claim: exactly one concurrent delivery proceeds. */
async function claimSettlement(payRef: { child: (k: string) => any }): Promise<boolean> {
  const claim = await payRef.child("settleClaim").transaction((cur: any) => {
    const at = Number(cur) || 0;
    if (at && Date.now() - at < STALE_CLAIM_MS) return undefined; // held by a live attempt
    return Date.now();
  });
  return claim.committed === true;
}

/** P84 §1 — record the fee facts the PROVIDER reported (never invented). */
async function recordFeeFacts(db: any, paymentId: string, payRef: { child: (k: string) => any }, f: ProviderFeeFacts): Promise<void> {
  const facts: Record<string, number> = {};
  if (f.fee != null) facts.providerFeeUsd = f.fee;
  if (f.transactionFee != null) facts.providerTransactionFeeUsd = f.transactionFee;
  if (f.net != null) facts.netSettlementUsd = f.net;
  if (f.customerFee != null) facts.customerFeeUsd = f.customerFee;
  for (const [k, v] of Object.entries(facts)) {
    await payRef.child(k).set(v);
    await db.ref(`paymentIndex/${paymentId}/${k}`).set(v);
  }
}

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
  if (event.currency != null && event.currency !== "USD") {
    await payRef.child("status").set("mismatch");
    await payRef.child("webhookCurrency").set(event.currency);
    await payRef.child("webhookAt").set(Date.now());
    await setIndexStatus("mismatch", { webhookCurrency: event.currency });
    await logLedger({ type: "payment_currency_mismatch", uid: payment.uid, reference: event.reference, expected: "USD", received: event.currency, provider: "402pay" });
    return { ok: true, action: "currency-mismatch-parked" };
  }
  if (event.amountUsd != null && !amountsMatchUsd(event.amountUsd, expected)) {
    await payRef.child("status").set("mismatch");
    await payRef.child("webhookAmountUsd").set(event.amountUsd);
    await payRef.child("webhookAt").set(Date.now());
    if (event.overpaidUsd != null) await payRef.child("webhookOverpaidUsd").set(event.overpaidUsd);
    await setIndexStatus("mismatch", { webhookAmountUsd: event.amountUsd });
    await logLedger({ type: "payment_mismatch", uid: payment.uid, reference: event.reference, expected, received: event.amountUsd, overpaid: event.overpaidUsd ?? undefined, provider: "402pay" });
    return { ok: true, action: "mismatch-parked" };
  }

  // P84 §4 — exactly one concurrent delivery may settle this payment (the
  // status read above is a snapshot; the claim makes the credit exclusive)
  const exclusive = await claimSettlement(payRef);
  if (!exclusive) return { ok: true, action: "already-settled" };
  // P84 §1 — the settled provider fee/net (reporting block), recorded verbatim
  await recordFeeFacts(db, refRow.paymentId, payRef, event.feeFacts).catch(() => {});
  // P90 §2 — BUSINESS-PAYS enforcement evidence: we pin fee_payer=business on
  // every create (pay402-core). If the provider's settled facts show a
  // customer-side fee or a different payer echo, the business rule
  // ("customer pays the displayed price") was NOT honored on this route —
  // record it visibly (never silently) and park a review flag, while the
  // credit itself stays the webhook's product amount.
  const feeProblem = feeArrangementProblem(event.feeFacts);
  if (feeProblem) {
    if (event.feeFacts.customerFee != null && event.feeFacts.customerFee > 0) {
      await payRef.child("customerFeeUsd").set(event.feeFacts.customerFee);
    }
    await payRef.child("feeReview").set(feeProblem);
    await logLedger({
      type: feeProblem === "customer-fee-charged" ? "fee_customer_charged" : "fee_payer_echo",
      uid: payment.uid, reference: event.reference, paymentId: event.paymentId,
      customerFee: event.feeFacts.customerFee ?? undefined,
      feePayerEcho: event.feeFacts.feePayer, provider: "402pay",
    });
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
      kind: ch.kind ?? null,
      profitSplitPct: ch.profitSplitPct ?? null,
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
    // P76 — 402pay purchases award the SAME purchase XP (idempotent by paymentId)
    const settleXp = propXpForSize(payment.size);
    if (settleXp > 0) {
      await grantXpOnce(db, payment.uid, "prop_purchase", refRow.paymentId, settleXp, Date.now(), (e) => logLedger(e as any)).catch(() => {});
    } else {
      await logLedger({ type: "prop_xp_unlisted", uid: payment.uid, paymentId: refRow.paymentId, size: payment.size }).catch(() => {});
    }
    // PHASE 101 — partner commission (7%): this branch runs ONLY after the
    // exclusive-settlement claim, so repeated webhook deliveries can never
    // double-pay; the deterministic row id makes it idempotent by paymentId.
    await creditPartnerCommission({
      source: "402pay",
      artifactId: refRow.paymentId,
      customerUid: payment.uid,
      priceUsd: Number(payment.amountUsd),
      kind: ch.kind ?? null,
      paymentId: refRow.paymentId,
      reference: event.reference,
      providerPaymentId: event.paymentId || null,
    }).catch((e) => {
      void logLedger({ type: "partner_commission_error", source: "402pay", paymentId: refRow.paymentId, detail: String(e?.message || e).slice(0, 200) });
    });
    return { ok: true, action: "prop-created" };
  }
  return { ok: true, action: "ignored:unknown-kind" };
}

// ===========================================================================
// PHASE 113 — RAMEPX RAIL (a SEPARATE provider next to 402pay — every 402pay
// function above is untouched and keeps working independently). Same
// architecture: server-priced pending order + provider checkout; ONLY the
// signature-verified webhook settles (amount + currency guarded, exclusive
// claim, replay-safe). Rampex is ON by default (P113.3 — only the admin
// EMERGENCY switch payments.rampexEmergencyOff stops it) and fails closed
// without its env secrets.
// ===========================================================================

/** Rampex checkout gate: env-configured AND not emergency-disabled (default ON). */
export async function rampexCheckoutEnabled(): Promise<boolean> {
  if (readRampexConfig() == null) return false;
  const settings = await getPlatformSettings();
  // P113.3 — ON by default: only the admin EMERGENCY OFF switch can stop a
  // configured rail. A stale `rampexEnabled=false` row is no longer read.
  return settings.payments?.rampexEmergencyOff !== true;
}

/** the customer email for the hosted checkout: the SERVER-side profile email
 *  first (never client-invented), the client value only as a validated
 *  fallback, else an explicit refusal */
async function resolveRampexEmail(uid: string, body: any): Promise<string> {
  let email = "";
  try {
    const prof = (await rtdb().ref(`users/${uid}`).get()).val() as any;
    email = String(prof?.email || prof?.profile?.email || "");
  } catch { /* profile unavailable — try the validated client value */ }
  if (!isValidCustomerEmail(email)) email = String(body?.customerEmail || "");
  if (!isValidCustomerEmail(email)) email = email.trim().toLowerCase();
  if (!isValidCustomerEmail(email)) {
    throw new HttpError(400, "PAYMENT_EMAIL_REQUIRED", "A valid email is required for the Rampex checkout");
  }
  return email.trim().toLowerCase();
}

/** shared pending-payment record for every Rampex checkout kind */
async function createRampexPendingPayment(args: {
  uid: string; kind: "deposit" | "prop" | "vip"; amountUsd: number;
  label?: string | null; size?: number | null; burnAfterPayout?: boolean;
  challenge?: Record<string, unknown> | null; vipPlan?: RampexVipPlan | null;
  email: string; description: string;
}): Promise<{ paymentId: string; reference: string }> {
  const db = rtdb();
  const paymentRef = db.ref(`payments/${args.uid}`).push();
  const paymentId = paymentRef.key as string;
  const reference = makePaymentReference(args.kind === "deposit" ? "DEP" : args.kind === "vip" ? "VIP" : "PROP");
  await paymentRef.set({
    id: paymentId, uid: args.uid, kind: args.kind,
    label: args.label ?? null,
    size: args.size ?? null,
    amountUsd: Math.round(args.amountUsd * 100) / 100,
    burnAfterPayout: args.burnAfterPayout ?? null,
    challenge: args.challenge ?? null,
    vipPlan: args.vipPlan ?? null,
    customerEmail: args.email,
    provider: "rampex",
    reference,
    status: "pending",
    createdAt: Date.now(),
  });
  await db.ref(`payRefs/${reference}`).set({ uid: args.uid, paymentId, kind: args.kind, provider: "rampex", at: Date.now() });
  await db.ref(`paymentIndex/${paymentId}`).set({
    uid: args.uid, kind: args.kind, label: args.label ?? null,
    amountUsd: Math.round(args.amountUsd * 100) / 100,
    status: "pending", payWith: "rampex",
    burnAfterPayout: args.burnAfterPayout ?? null,
    reference, createdAt: Date.now(),
  });
  return { paymentId, reference };
}

/** deposit via Rampex: server-validated amount + hosted checkout; credited
 *  ONLY by the verified webhook (a browser redirect never credits) */
export async function createDepositRampexCheckout(uid: string, body: any) {
  if (!(await rampexCheckoutEnabled())) {
    throw new HttpError(503, "PAYMENT_UNAVAILABLE", "Rampex is not enabled — use the wallet balance or another payment method");
  }
  const amount = Math.round(Number(body.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount < MIN_DEPOSIT_USD) {
    throw new HttpError(400, "AMOUNT_TOO_SMALL", `Minimum deposit is $${MIN_DEPOSIT_USD}`);
  }
  if (amount > MAX_DEPOSIT_USD) {
    throw new HttpError(400, "AMOUNT_TOO_LARGE", `Maximum deposit is $${MAX_DEPOSIT_USD.toLocaleString("en-US")}`);
  }
  const email = await resolveRampexEmail(uid, body);
  const { paymentId, reference } = await createRampexPendingPayment({
    uid, kind: "deposit", amountUsd: amount, email,
    description: "InspireTrade wallet deposit",
  });
  const checkout = await createRampexLink({
    amountUsd: amount, reference, description: "InspireTrade wallet deposit", email,
  });
  const payRef = rtdb().ref(`payments/${uid}/${paymentId}`);
  await payRef.child("checkoutUrl").set(checkout.checkoutUrl);
  await payRef.child("rampexLinkId").set(checkout.linkId);
  // reverse index: a webhook missing our order_id echo still finds its order
  await rtdb().ref(`rampexLinks/${sanitizeLinkKey(checkout.linkId)}`).set({ uid, paymentId, reference, at: Date.now() });
  await rtdb().ref(`paymentIndex/${paymentId}/rampexLinkId`).set(checkout.linkId);
  await supersedeOlderPending(uid, "deposit", paymentId);
  return { ok: true, paymentId, checkoutUrl: checkout.checkoutUrl, reference, provider: "rampex" };
}

/** prop purchase via Rampex: the SAME server-side pricing/validation as the
 *  402pay path (resolveChallenge → computePropPriceUsd — no client prices) */
export async function createPropRampexCheckout(uid: string, body: any) {
  if (!(await rampexCheckoutEnabled())) {
    throw new HttpError(503, "PAYMENT_UNAVAILABLE", "Rampex is not enabled — use the wallet balance or another payment method");
  }
  const orderKey = String(body.orderKey || "").slice(0, 64);
  await orderKeyGuard(uid, orderKey);
  const challenge = await resolveChallenge(body);
  const price = computePropPriceUsd(challenge.priceSpec);
  if (!(price.priceUsd > 0)) {
    throw new HttpError(400, "PRICE_UNSET", "This account size has no agreed price yet — choose another size or contact support");
  }
  const email = await resolveRampexEmail(uid, body);
  const { paymentId, reference } = await createRampexPendingPayment({
    uid, kind: "prop", amountUsd: price.priceUsd,
    label: challenge.label, size: challenge.size,
    burnAfterPayout: challenge.priceSpec.burnAfterPayout,
    challenge: {
      typeId: challenge.challengeTypeId, name: challenge.challengeName,
      rules: challenge.rules, leverage: challenge.leverage,
      kind: challenge.priceSpec.kind,
      profitSplitPct: challenge.priceSpec.profitSplitPct ?? null,
    },
    email, description: `InspireTrade ${challenge.label} challenge`,
  });
  const checkout = await createRampexLink({
    amountUsd: price.priceUsd, reference,
    description: `InspireTrade ${challenge.label} challenge`, email,
  });
  const payRef = rtdb().ref(`payments/${uid}/${paymentId}`);
  await payRef.child("checkoutUrl").set(checkout.checkoutUrl);
  await payRef.child("rampexLinkId").set(checkout.linkId);
  await rtdb().ref(`rampexLinks/${sanitizeLinkKey(checkout.linkId)}`).set({ uid, paymentId, reference, at: Date.now() });
  await rtdb().ref(`paymentIndex/${paymentId}/rampexLinkId`).set(checkout.linkId);
  await supersedeOlderPending(uid, "prop", paymentId);
  const orderRef = rtdb().ref(`orders/${uid}`).push();
  await orderRef.set({
    id: orderRef.key, uid, orderKey: orderKey || null, kind: "prop",
    label: challenge.label, challengeTypeId: challenge.challengeTypeId,
    size: challenge.size, priceUsd: price.priceUsd,
    burnSurchargeUsd: price.burnSurchargeUsd,
    burnAfterPayout: challenge.priceSpec.burnAfterPayout,
    payWith: "rampex", status: "pending", paymentId, reference,
    createdAt: Date.now(),
  });
  return { ok: true, order: { id: orderRef.key }, checkoutUrl: checkout.checkoutUrl, reference, provider: "rampex" };
}

/** VIP via Rampex: the SAME public plan prices as Whop (4.99 / 49.99, read
 *  from the shared plan table — never re-priced, never client-supplied).
 *  One-time payment: monthly = 30 days, yearly = 365 days, granted ONLY by
 *  the verified webhook through the existing premiumUntil expiry mechanism. */
export async function createVipRampexCheckout(uid: string, body: any) {
  if (!(await rampexCheckoutEnabled())) {
    throw new HttpError(503, "PAYMENT_UNAVAILABLE", "Rampex is not enabled — use the standard checkout");
  }
  const plan = String(body.plan || "").toLowerCase() === "yearly" ? "yearly" : "monthly";
  const publicPlan = PUBLIC_PLANS.find((p) => p.key === plan);
  if (!publicPlan) throw new HttpError(400, "BAD_PLAN", "Unknown VIP plan");
  const email = await resolveRampexEmail(uid, body);
  const { paymentId, reference } = await createRampexPendingPayment({
    uid, kind: "vip", amountUsd: publicPlan.price, vipPlan: plan as RampexVipPlan,
    label: `VIP ${publicPlan.label}`, email,
    description: `InspireTrade Premium ${publicPlan.label}`,
  });
  const checkout = await createRampexLink({
    amountUsd: publicPlan.price, reference,
    description: `InspireTrade Premium ${publicPlan.label}`, email,
  });
  const payRef = rtdb().ref(`payments/${uid}/${paymentId}`);
  await payRef.child("checkoutUrl").set(checkout.checkoutUrl);
  await payRef.child("rampexLinkId").set(checkout.linkId);
  await rtdb().ref(`rampexLinks/${sanitizeLinkKey(checkout.linkId)}`).set({ uid, paymentId, reference, at: Date.now() });
  await rtdb().ref(`paymentIndex/${paymentId}/rampexLinkId`).set(checkout.linkId);
  await supersedeOlderPending(uid, "vip", paymentId);
  return { ok: true, paymentId, checkoutUrl: checkout.checkoutUrl, reference, plan, provider: "rampex" };
}

/** RTDB path keys accept only [.$#\[\]/]-free segments — a provider id is
 *  untrusted input even on a signed webhook */
function sanitizeLinkKey(linkId: string): string {
  return String(linkId).replace(/[.$#[\]/]/g, "_").slice(0, 180);
}

/** payment.extra_deposit — recorded for ADMIN REVIEW, never a grant. */
async function recordRampexExtraDeposit(db: any, event: NormalizedRampexEvent, owner: { uid: string; paymentId: string } | null): Promise<void> {
  const row = {
    linkId: event.linkId || null,
    uid: owner?.uid ?? null,
    paymentId: owner?.paymentId ?? null,
    event: event.event,
    amountUsd: event.amountUsd,
    receivedAmountUsd: event.receivedAmountUsd,
    currency: event.currency,
    payoutAmount: event.payoutAmount,
    payoutCurrency: event.payoutCurrency,
    txidIn: event.txidIn,
    txidOut: event.txidOut,
    transactionHash: event.transactionHash,
    paidAt: event.paidAt,
    at: Date.now(),
  };
  await db.ref("rampexExtraDeposits").push(row).catch(() => {});
  if (owner) {
    await db.ref(`payments/${owner.uid}/${owner.paymentId}/extraDeposits`).push({ amountUsd: event.receivedAmountUsd ?? event.amountUsd, txidIn: event.txidIn ?? null, txidOut: event.txidOut ?? null, at: Date.now() }).catch(() => {});
  }
  await logLedger({ type: "rampex_extra_deposit", ...row }).catch(() => {});
}

/** VIP grant from a VERIFIED completed payment — the same entitlement shape
 *  the Whop path writes (profile flags + premiumUntil + welcome bundle +
 *  first-purchase XP). Idempotent by the payment status (already paid = no-op
 *  upstream); premiumSince is preserved, premiumUntil only ever extends. */
async function grantVipFromRampex(db: any, uid: string, payment: any, event: NormalizedRampexEvent): Promise<void> {
  const plan: RampexVipPlan = payment.vipPlan === "yearly" ? "yearly" : "monthly";
  const profRef = db.ref(`users/${uid}/profile`);
  const prof = ((await profRef.get()).val() || {}) as any;
  const until = extendPremiumUntil(prof.premiumUntil, plan, Date.now());
  const since = typeof prof.premiumSince === "number" ? prof.premiumSince : Date.now();
  await profRef.update({
    isPremium: true,
    premiumPlan: plan,
    premiumSince: since,
    premiumSource: "rampex",
    premiumUntil: until,
    rampexPaymentId: String(payment.id || event.linkId || ""),
  });
  await logLedger({
    type: "vip_granted_rampex", uid, plan,
    days: VIP_PLAN_DAYS[plan], premiumUntil: until,
    linkId: event.linkId || null, paymentId: String(payment.id || ""),
  }).catch(() => {});
  await grantVipWelcomeBundle(uid, String(event.linkId || payment.id || "rampex")).catch(() => { /* never blocks the grant */ });
  await grantXpOnce(db, uid, "vip_first", "first", XP_RULES.vipFirst.xp, Date.now(), (e) => logLedger(e as any)).catch(() => { /* never blocks the grant */ });
}

/**
 * Settle a SIGNATURE-VERIFIED Rampex webhook event. The decision itself is
 * pure (decideRampexSettlement): currency + amount guarded, unknown links
 * parked, extra deposits recorded, expired links never granted. The grant
 * branches run behind the SAME exclusive settleClaim the 402pay path uses —
 * concurrent or repeated deliveries can never double-credit, double-create,
 * or double-extend VIP.
 */
export async function settleRampexEvent(event: NormalizedRampexEvent): Promise<{ ok: true; action: string }> {
  const db = rtdb();
  // resolve the order: the documented order_id echo first, then the link
  // reverse index (rampexLinks/{link_id}) for payloads without it
  let uid = "";
  let paymentId = "";
  if (event.reference) {
    const refRow = (await db.ref(`payRefs/${event.reference}`).get()).val() as any;
    if (refRow?.uid && refRow?.paymentId) { uid = String(refRow.uid); paymentId = String(refRow.paymentId); }
  }
  if (!paymentId && event.linkId) {
    const linkRow = (await db.ref(`rampexLinks/${sanitizeLinkKey(event.linkId)}`).get()).val() as any;
    if (linkRow?.uid && linkRow?.paymentId) { uid = String(linkRow.uid); paymentId = String(linkRow.paymentId); }
  }
  if (!paymentId) {
    // unmatched: park it for investigation — NEVER grant
    await db.ref("rampexUnmatched").push({
      event: event.event, linkId: event.linkId || null, reference: event.reference || null,
      amountUsd: event.amountUsd, currency: event.currency, eventId: event.eventId, at: Date.now(),
    }).catch(() => {});
    await logLedger({ type: "rampex_unmatched_event", event: event.event, linkId: event.linkId || null, reference: event.reference || null, amountUsd: event.amountUsd, eventId: event.eventId }).catch(() => {});
    return { ok: true, action: "ignored:unknown-link" };
  }

  const payRef = db.ref(`payments/${uid}/${paymentId}`);
  const payment = (await payRef.get()).val() as any;
  const decision = decideRampexSettlement(event, payment);
  const setIndexStatus = async (status: string, extra: Record<string, unknown> = {}) => {
    await db.ref(`paymentIndex/${paymentId}/status`).set(status);
    for (const [k, v] of Object.entries(extra)) await db.ref(`paymentIndex/${paymentId}/${k}`).set(v as any);
  };

  switch (decision.action) {
    case "already-settled":
      return { ok: true, action: "already-settled" }; // duplicate delivery — no-op
    case "marked-expired": {
      await payRef.child("status").set("expired");
      await payRef.child("expiredAt").set(Date.now());
      await setIndexStatus("expired");
      await logLedger({ type: "payment_expired", uid, reference: event.reference || payment?.reference, provider: "rampex", paymentId: event.linkId });
      return { ok: true, action: "marked-expired" };
    }
    case "extra-deposit-recorded": {
      await recordRampexExtraDeposit(db, event, { uid, paymentId });
      return { ok: true, action: "extra-deposit-recorded" };
    }
    case "currency-mismatch-parked":
    case "mismatch-parked": {
      await payRef.child("status").set("mismatch");
      await payRef.child("webhookAmountUsd").set(event.receivedAmountUsd ?? event.amountUsd);
      await payRef.child("webhookCurrency").set(event.currency);
      await payRef.child("webhookAt").set(Date.now());
      await setIndexStatus("mismatch", { webhookAmountUsd: event.receivedAmountUsd ?? event.amountUsd });
      await logLedger({
        type: decision.action === "currency-mismatch-parked" ? "payment_currency_mismatch" : "payment_mismatch",
        uid, reference: event.reference || payment?.reference, expected: Number(payment?.amountUsd), received: event.receivedAmountUsd ?? event.amountUsd, provider: "rampex",
      });
      return { ok: true, action: decision.action };
    }
    case "ignored:pending":
    case "ignored:no-reference":
    case "ignored:unknown-kind":
      return { ok: true, action: decision.action };
    case "ignored:unknown-link":
      return { ok: true, action: "ignored:unknown-payment" };
  }

  // --- grant branches: exactly one concurrent delivery may proceed ---
  const exclusive = await claimSettlement(payRef);
  if (!exclusive) return { ok: true, action: "already-settled" };

  if (decision.action === "deposit-credited") {
    await db.ref(`economy/${uid}/coins`).transaction((cur: any) => Math.round(((Number(cur) || 0) + Number(payment.amountUsd)) * 100) / 100);
    await payRef.child("status").set("paid");
    await payRef.child("settledAt").set(Date.now());
    if (event.linkId) await payRef.child("providerPaymentId").set(event.linkId);
    await setIndexStatus("paid", { providerPaymentId: event.linkId || null });
    await logLedger({ type: "deposit_settled", uid, amountUsd: payment.amountUsd, reference: event.reference || payment.reference, provider: "rampex", providerPaymentId: event.linkId || null });
    return { ok: true, action: "deposit-credited" };
  }

  if (decision.action === "prop-created") {
    const ch = payment.challenge || {};
    const account = await createAccount(uid, payment.label || "CHALLENGE", payment.size, {
      leverage: ch.leverage ?? null,
      rules: ch.rules ?? null,
      challengeTypeId: ch.typeId ?? null,
      challengeName: ch.name ?? null,
      burnAfterPayout: !!payment.burnAfterPayout,
      kind: ch.kind ?? null,
      profitSplitPct: ch.profitSplitPct ?? null,
    });
    await payRef.child("status").set("paid");
    await payRef.child("settledAt").set(Date.now());
    await payRef.child("accountId").set(account.id);
    if (event.linkId) await payRef.child("providerPaymentId").set(event.linkId);
    const ordersSnap = await db.ref(`orders/${uid}`).orderByChild("paymentId").equalTo(paymentId).once("value").catch(() => null);
    for (const [id] of Object.entries((ordersSnap?.val() || {}) as Record<string, any>)) {
      await db.ref(`orders/${uid}/${id}/status`).set("paid");
      await db.ref(`orders/${uid}/${id}/accountId`).set(account.id);
      await db.ref(`orders/${uid}/${id}/paidAt`).set(Date.now());
    }
    await setIndexStatus("paid", { accountId: account.id, providerPaymentId: event.linkId || null });
    await logLedger({ type: "prop_order", uid, priceUsd: payment.amountUsd, payWith: "rampex", accountId: account.id, size: payment.size, burnAfterPayout: !!payment.burnAfterPayout });
    const settleXp = propXpForSize(payment.size);
    if (settleXp > 0) {
      await grantXpOnce(db, uid, "prop_purchase", paymentId, settleXp, Date.now(), (e) => logLedger(e as any)).catch(() => {});
    }
    await creditPartnerCommission({
      source: "rampex",
      artifactId: paymentId,
      customerUid: uid,
      priceUsd: Number(payment.amountUsd),
      kind: ch.kind ?? null,
      paymentId,
      reference: event.reference || payment.reference || "",
      providerPaymentId: event.linkId || null,
    }).catch((e) => {
      void logLedger({ type: "partner_commission_error", source: "rampex", paymentId, detail: String(e?.message || e).slice(0, 200) });
    });
    return { ok: true, action: "prop-created" };
  }

  if (decision.action === "vip-granted") {
    await grantVipFromRampex(db, uid, { ...payment, id: paymentId }, event);
    await payRef.child("status").set("paid");
    await payRef.child("settledAt").set(Date.now());
    if (event.linkId) await payRef.child("providerPaymentId").set(event.linkId);
    await setIndexStatus("paid", { providerPaymentId: event.linkId || null });
    return { ok: true, action: "vip-granted" };
  }

  return { ok: true, action: "ignored:unknown-kind" };
}

// ===========================================================================
// PHASE 130 — HIGHRISKPAY RAIL (card/crypto deposits; a SEPARATE provider
// next to 402pay and Rampex — every existing provider path above is
// untouched). Same architecture: server-validated pending deposit + the
// provider's hosted checkout; ONLY the signature-verified invoice.paid
// webhook settles (amount + currency guarded, exclusive claim, replay-safe).
// ON by default when the env pair is present; only the admin EMERGENCY switch
// (platform settings payments.highriskPayEmergencyOff) stops it; fails closed
// without HIGHRISK_PAY_API_KEY + HIGHRISK_PAY_WEBHOOK_SECRET. ABSORB: the
// customer is charged exactly the invoice amount — no InspireTrade markup;
// the provider's processing fees come out of the merchant settlement
// (merchantAmount recorded verbatim when the provider reports it).
// ===========================================================================

/** HighRiskPay checkout gate: env-configured AND not emergency-disabled. */
export async function highriskPayCheckoutEnabled(): Promise<boolean> {
  if (readHighRiskPayConfig() == null) return false;
  const settings = await getPlatformSettings();
  return settings.payments?.highriskPayEmergencyOff !== true;
}

/** deposit via HighRiskPay (hosted checkout — crypto-primary: USDT-TRON deposit
 *  address; card attempted via the provider's Transak on-ramp only when the
 *  provider has it active — P131): credited ONLY
 *  by the verified invoice.paid webhook — a browser redirect never credits. */
export async function createDepositHighRiskPayCheckout(uid: string, body: any) {
  if (!(await highriskPayCheckoutEnabled())) {
    throw new HttpError(503, "PAYMENT_UNAVAILABLE", "HighRiskPay payments are not available — use the wallet balance or another payment method");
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
    provider: "highriskpay", reference, status: "pending", createdAt: Date.now(),
  });
  await rtdb().ref(`payRefs/${reference}`).set({ uid, paymentId, kind: "deposit", provider: "highriskpay", at: Date.now() });
  await rtdb().ref(`paymentIndex/${paymentId}`).set({
    uid, kind: "deposit", amountUsd: amount, status: "pending",
    payWith: "highriskpay", reference, createdAt: Date.now(),
  });
  const checkout = await createHighRiskPayInvoice({
    amountUsd: amount, reference, paymentId, uid,
    description: "InspireTrade wallet deposit",
    successUrl: `${APP_URL}/wallet?payment=success&ref=${encodeURIComponent(reference)}`,
    cancelUrl: `${APP_URL}/wallet?payment=cancelled`,
  });
  const payRef = rtdb().ref(`payments/${uid}/${paymentId}`);
  await payRef.child("checkoutUrl").set(checkout.checkoutUrl);
  await payRef.child("invoiceId").set(checkout.invoiceId);
  if (checkout.mode) await payRef.child("invoiceMode").set(checkout.mode);
  if (checkout.merchantAmountUsd != null) await payRef.child("merchantAmountUsd").set(checkout.merchantAmountUsd);
  // reverse index: the webhook only promises the invoice id — with or without
  // our metadata echo the order is always findable (Rampex's rampexLinks pattern)
  await rtdb().ref(`hrpRefs/${sanitizeInvoiceKey(checkout.invoiceId)}`).set({ uid, paymentId, reference, at: Date.now() });
  await rtdb().ref(`paymentIndex/${paymentId}/invoiceId`).set(checkout.invoiceId);
  // P84.1 — this attempt supersedes older pending deposits
  await supersedeOlderPending(uid, "deposit", paymentId);
  // audit: the returned invoice mode must be live for real money — a test
  // mode shape is recorded visibly (never silently treated as a live rail)
  if (checkout.mode === "test") {
    await logLedger({ type: "highriskpay_test_mode_checkout", uid, paymentId, reference, invoiceId: checkout.invoiceId }).catch(() => {});
  }
  return { ok: true, paymentId, checkoutUrl: checkout.checkoutUrl, reference, provider: "highriskpay" };
}

/**
 * Settle a SIGNATURE-VERIFIED HighRiskPay webhook event. Only invoice.paid
 * (the official SDK README's documented credit point) credits;
 * invoice.confirmed / invoice.settled are audit-recorded WITHOUT crediting;
 * amount + currency guarded; unknown invoices parked (never granted); the
 * credit is idempotent by the payment status AND the exclusive settleClaim —
 * concurrent or repeated deliveries can never double-credit.
 */
export async function settleHighRiskPayEvent(event: NormalizedHighRiskPayEvent): Promise<{ ok: true; action: string }> {
  const db = rtdb();
  // resolve the order: our metadata echo (uid + paymentId) first — the event
  // is signature-verified and the pair is cross-checked against the STORED
  // row — then the invoice-id reverse index (hrpRefs/{invoiceId})
  let uid = "";
  let paymentId = "";
  if (event.uid && event.paymentId) {
    const row = (await db.ref(`payments/${event.uid}/${event.paymentId}`).get()).val() as any;
    if (row && row.provider === "highriskpay" && row.kind === "deposit") { uid = String(event.uid); paymentId = String(event.paymentId); }
  }
  if (!paymentId && event.invoiceId) {
    const refRow = (await db.ref(`hrpRefs/${sanitizeInvoiceKey(event.invoiceId)}`).get()).val() as any;
    if (refRow?.uid && refRow?.paymentId) { uid = String(refRow.uid); paymentId = String(refRow.paymentId); }
  }
  if (!paymentId) {
    await db.ref("highriskpayUnmatched").push({
      event: event.event, invoiceId: event.invoiceId || null, reference: event.reference || null,
      amountUsd: event.amountUsd, currency: event.currency, eventId: event.eventId, at: Date.now(),
    }).catch(() => {});
    await logLedger({ type: "highriskpay_unmatched_event", event: event.event, invoiceId: event.invoiceId || null, reference: event.reference || null, amountUsd: event.amountUsd, eventId: event.eventId }).catch(() => {});
    return { ok: true, action: "ignored:unknown-invoice" };
  }

  const payRef = db.ref(`payments/${uid}/${paymentId}`);
  const payment = (await payRef.get()).val() as any;
  const decision = decideHighRiskPaySettlement(event, payment);
  const setIndexStatus = async (status: string, extra: Record<string, unknown> = {}) => {
    await db.ref(`paymentIndex/${paymentId}/status`).set(status);
    for (const [k, v] of Object.entries(extra)) await db.ref(`paymentIndex/${paymentId}/${k}`).set(v as any);
  };

  // audit trail for every non-credit stage (confirmed / settled / unknown)
  if (event.event !== "invoice.paid") {
    await payRef.child("auditEvents").push({ event: event.event, invoiceId: event.invoiceId || null, amountUsd: event.amountUsd, eventId: event.eventId, at: Date.now() }).catch(() => {});
  }

  switch (decision.action) {
    case "already-settled":
      return { ok: true, action: "already-settled" }; // duplicate delivery — no-op
    case "ignored:pending":
    case "ignored:no-reference":
    case "ignored:unknown-kind":
    case "ignored:unknown-invoice":
      return { ok: true, action: decision.action };
    case "currency-mismatch-parked":
    case "mismatch-parked": {
      await payRef.child("status").set("mismatch");
      await payRef.child("webhookAmountUsd").set(event.amountUsd);
      await payRef.child("webhookCurrency").set(event.currency);
      await payRef.child("webhookAt").set(Date.now());
      await setIndexStatus("mismatch", { webhookAmountUsd: event.amountUsd });
      await logLedger({
        type: decision.action === "currency-mismatch-parked" ? "payment_currency_mismatch" : "payment_mismatch",
        uid, reference: event.reference || payment?.reference, expected: Number(payment?.amountUsd), received: event.amountUsd, provider: "highriskpay",
      });
      return { ok: true, action: decision.action };
    }
  }

  // --- credit branch: exactly one concurrent delivery may proceed ---
  const exclusive = await claimSettlement(payRef);
  if (!exclusive) return { ok: true, action: "already-settled" };

  if (decision.action === "deposit-credited") {
    await db.ref(`economy/${uid}/coins`).transaction((cur: any) => Math.round(((Number(cur) || 0) + Number(payment.amountUsd)) * 100) / 100);
    await payRef.child("status").set("paid");
    await payRef.child("settledAt").set(Date.now());
    if (event.invoiceId) await payRef.child("providerPaymentId").set(event.invoiceId);
    if (event.merchantAmountUsd != null) await payRef.child("merchantAmountUsd").set(event.merchantAmountUsd);
    await setIndexStatus("paid", { providerPaymentId: event.invoiceId || null });
    await logLedger({ type: "deposit_settled", uid, amountUsd: payment.amountUsd, reference: event.reference || payment.reference, provider: "highriskpay", providerPaymentId: event.invoiceId || null, merchantAmountUsd: event.merchantAmountUsd ?? undefined });
    return { ok: true, action: "deposit-credited" };
  }

  return { ok: true, action: "ignored:unknown-kind" };
}

/** P113 — the provider rows `pay-status` reports to the client: which rails
 *  exist and whether Rampex is currently offered (P113.3: ON by default —
 *  only the admin emergency switch flips it). Booleans only — no secrets. */
export async function paymentProvidersInfo(): Promise<{ pay402: boolean; rampex: boolean; rampexEmergencyOff: boolean; highriskPay: boolean; highriskPayEmergencyOff: boolean }> {
  const settings = await getPlatformSettings();
  const emergencyOff = settings.payments?.rampexEmergencyOff === true;
  const hrpOff = settings.payments?.highriskPayEmergencyOff === true;
  return {
    pay402: pay402Configured(),
    rampex: readRampexConfig() != null && !emergencyOff,
    rampexEmergencyOff: emergencyOff,
    // PHASE 130 — HighRiskPay rail (card/crypto), same gate shape
    highriskPay: highriskPayConfigured() && !hrpOff,
    highriskPayEmergencyOff: hrpOff,
  };
}
