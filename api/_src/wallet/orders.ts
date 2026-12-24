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
import { pushNotif } from "../lib/notify";
import { grantXpOnce } from "../lib/xp-server";
import { propXpForPurchase } from "../../../shared/xp";
// PHASE 101 — partner commission: created at the VERIFIED settlement points
// only (signed webhook w/ exclusive claim; wallet rail after the balance
// debit). See ../lib/partner-ledger + partner-core for the rules.
import { creditPartnerCommission } from "../lib/partner-ledger";
// P221 (owner) — partner promo codes: 5% off prop challenge purchases
import { resolveOrderPromo, resolvePromoDiscount, applyPromoDiscount, countPromoUse } from "../lib/partner-promo";
import {
  computePropPriceUsd, validatePropSpec, amountsMatchUsd, storedRulesFromSpec,
  MIN_DEPOSIT_USD, MAX_DEPOSIT_USD,
} from "../../../shared/wallet";
import { createCheckout, pay402Configured, probeCardPartner, patchAcceptedRails, fetchAcceptedRails } from "./pay402";
import { createDodoCheckoutSession, dodoConfigured } from "./dodo-core"; // P192 R12 — the Dodo "Card" rail
import {
  makePaymentReference, feeArrangementProblem, CARD_PROBE_TTL_MS, nextRailsAction, railsGuardDecision,
  RAILS_CRYPTO_ONLY, RAILS_CRYPTO_CARD,
  type NormalizedWebhookEvent, type ProviderFeeFacts, type CardPartnerHealth,
} from "./pay402-core";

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
/** P135 — shared with the P2P prop-purchase flow (same validation/pricing). */
export async function resolveChallenge(body: any): Promise<ResolvedChallenge> {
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

/** P135 — shared with the P2P prop-purchase flow (duplicate-submission guard). */
export async function orderKeyGuard(uid: string, orderKey: string): Promise<void> {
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

  // P221 — optional partner promo code (server-validated, server-priced);
  // the charge is the DISCOUNTED amount — the client price is never trusted
  const promo = await resolveOrderPromo(rtdb(), body?.promoCode, price.priceUsd);
  const chargeUsd = promo ? promo.finalUsd : price.priceUsd;

  // server-authoritative reserve — insufficient balance can never create a challenge
  await decrementAmount(
    rtdb().ref(`economy/${uid}/coins`),
    chargeUsd,
    new HttpError(400, "INSUFFICIENT_BALANCE", `Not enough funds — this challenge costs $${chargeUsd.toFixed(2)}`),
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
  // P155 — challenge purchased: server-authoritative (real payment path),
  // idempotent by the account id.
  void pushNotif(rtdb(), uid, `challenge_purchased_${account.id}`, {
    category: "challenges",
    priority: "important",
    title: `Challenge purchased — ${challenge.label} $${challenge.size.toLocaleString("en-US")}`,
    body: "Your new evaluation account is live. Trading rules and progress are on the Prop Firm page.",
    url: "/prop-firm",
  });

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
    // P221 — the promo audit fields (absent when no code was applied)
    finalUsd: chargeUsd,
    ...(promo ? { promoCode: promo.code, promoPartnerUid: promo.partnerUid, originalUsd: promo.originalUsd, discountUsd: promo.discountUsd } : {}),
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
    uid, kind: "prop", label: challenge.label, amountUsd: chargeUsd,
    status: "paid", payWith: "wallet", burnAfterPayout: order.burnAfterPayout,
    ...(promo ? { promoCode: promo.code, promoPartnerUid: promo.partnerUid, discountUsd: promo.discountUsd } : {}),
    accountId: account.id, reference: order.reference, createdAt: order.createdAt,
  });
  await logLedger({
    type: "prop_order", uid, priceUsd: price.priceUsd, payWith: "wallet",
    accountId: account.id, size: challenge.size, burnAfterPayout: order.burnAfterPayout,
  });
  // PHASE 101 — partner commission (7%): the balance debit above already
  // verified real funds; the deterministic row id (wallet:order.id) keeps it
  // idempotent. Failure never blocks the purchase itself.
  // P221 — promo usage stats (set-once, stats-only) + the 7% commission on
  // the ACTUALLY paid amount (the discount is real revenue lost)
  if (promo) await countPromoUse(rtdb(), "wallet", String(order.id), promo.partnerUid, chargeUsd).catch(() => {});
  await creditPartnerCommission({
    source: "wallet",
    artifactId: String(order.id),
    customerUid: uid,
    priceUsd: chargeUsd,
    promoPartnerUid: promo?.partnerUid ?? null, // P222 HOLAT B attribution fallback
    kind: challenge.priceSpec.kind ?? null,
    paymentId: null,
    reference: order.reference,
    providerPaymentId: null,
    orderRowId: String(order.id),
  }).catch((e) => {
    void logLedger({ type: "partner_commission_error", source: "wallet", orderId: String(order.id), detail: String(e?.message || e).slice(0, 200) });
  });
  // P76 — purchase XP by account size (30/50/80/150/250/400), once per order,
  // identical for wallet and 402pay purchases; unlisted sizes grant 0 + audit.
  // P162 — purchases grant 1.2× the table (Math.round policy, shared/xp.ts).
  const purchaseXp = propXpForPurchase(challenge.size);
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

  const promo = await resolveOrderPromo(rtdb(), body?.promoCode, price.priceUsd);
  const chargeUsd = promo ? promo.finalUsd : price.priceUsd;
  const paymentRef = rtdb().ref(`payments/${uid}`).push();
  const paymentId = paymentRef.key as string;
  const reference = makePaymentReference("PROP");
  const payment = {
    id: paymentId,
    uid,
    kind: "prop",
    label: challenge.label,
    size: challenge.size,
    amountUsd: chargeUsd,
    burnAfterPayout: challenge.priceSpec.burnAfterPayout,
    challenge: { typeId: challenge.challengeTypeId, name: challenge.challengeName, rules: challenge.rules, leverage: challenge.leverage, kind: challenge.priceSpec.kind, profitSplitPct: challenge.priceSpec.profitSplitPct ?? null },
    ...(promo ? { promoCode: promo.code, promoPartnerUid: promo.partnerUid, originalUsd: promo.originalUsd, discountUsd: promo.discountUsd } : {}),
    provider: "402pay",
    reference,
    status: "pending",
    createdAt: Date.now(),
  };
  await paymentRef.set(payment);
  await rtdb().ref(`payRefs/${reference}`).set({ uid, paymentId, kind: "prop", at: Date.now() });
  await rtdb().ref(`paymentIndex/${paymentId}`).set({
    uid, kind: "prop", label: payment.label, amountUsd: chargeUsd,
    status: "pending", payWith: "402pay", burnAfterPayout: payment.burnAfterPayout,
    ...(promo ? { promoCode: promo.code, promoPartnerUid: promo.partnerUid, discountUsd: promo.discountUsd } : {}),
    reference, createdAt: payment.createdAt,
  });

  const cardRoute = await cardHealthAndRails();
  const checkout = await createCheckout({
    amountUsd: chargeUsd,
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

/**
 * P192 R12 — DODO "Card" rail (mirrors the proven 402pay pattern exactly):
 * a pending payment row + payRefs lookup + paymentIndex mirror, then a Dodo
 * checkout session; the balance is credited ONLY by the verified webhook
 * (settle402Event) — never by a client redirect.
 */
export async function createDodoDepositCheckout(uid: string, body: any) {
  if (!dodoConfigured()) {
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
    provider: "dodo", reference, status: "pending", createdAt: Date.now(),
  });
  await rtdb().ref(`payRefs/${reference}`).set({ uid, paymentId, kind: "deposit", at: Date.now() });
  await rtdb().ref(`paymentIndex/${paymentId}`).set({
    uid, kind: "deposit", amountUsd: amount, status: "pending",
    payWith: "card", reference, createdAt: Date.now(),
  });
  const session = await createDodoCheckoutSession({
    amountUsd: amount,
    metadata: { uid, paymentId, reference, kind: "deposit", purpose: "wallet_deposit" },
    returnUrl: `${APP_URL}/wallet?payment=success&ref=${encodeURIComponent(reference)}`,
  });
  await paymentRef.child("checkoutUrl").set(session.checkoutUrl);
  if (session.sessionId) await paymentRef.child("providerPaymentId").set(session.sessionId);
  await supersedeOlderPending(uid, "deposit", paymentId);
  return { ok: true, paymentId, checkoutUrl: session.checkoutUrl, reference };
}

/** P192 R12 — Dodo "Card" rail for a DIRECT prop-challenge purchase: the
 * challenge, price and currency are validated server-side; fulfillment
 * (createAccount) happens ONLY inside the verified webhook settlement. */
export async function createDodoPropCheckout(uid: string, body: any) {
  if (!dodoConfigured()) {
    throw new HttpError(503, "PAYMENT_UNAVAILABLE", "Card payments are not configured yet — use the wallet balance");
  }
  const orderKey = String(body.orderKey || "").slice(0, 64);
  await orderKeyGuard(uid, orderKey);
  const challenge = await resolveChallenge(body);
  const price = computePropPriceUsd(challenge.priceSpec);
  if (!(price.priceUsd > 0)) {
    throw new HttpError(400, "PRICE_UNSET", "This account size has no agreed price yet — choose another size or contact support");
  }

  const promo = await resolveOrderPromo(rtdb(), body?.promoCode, price.priceUsd);
  const chargeUsd = promo ? promo.finalUsd : price.priceUsd;
  const paymentRef = rtdb().ref(`payments/${uid}`).push();
  const paymentId = paymentRef.key as string;
  const reference = makePaymentReference("PROP");
  const payment = {
    id: paymentId,
    uid,
    kind: "prop",
    label: challenge.label,
    size: challenge.size,
    amountUsd: chargeUsd,
    burnAfterPayout: challenge.priceSpec.burnAfterPayout,
    challenge: { typeId: challenge.challengeTypeId, name: challenge.challengeName, rules: challenge.rules, leverage: challenge.leverage, kind: challenge.priceSpec.kind, profitSplitPct: challenge.priceSpec.profitSplitPct ?? null },
    ...(promo ? { promoCode: promo.code, promoPartnerUid: promo.partnerUid, originalUsd: promo.originalUsd, discountUsd: promo.discountUsd } : {}),
    provider: "dodo",
    reference,
    status: "pending",
    createdAt: Date.now(),
  };
  await paymentRef.set(payment);
  await rtdb().ref(`payRefs/${reference}`).set({ uid, paymentId, kind: "prop", at: Date.now() });
  await rtdb().ref(`paymentIndex/${paymentId}`).set({
    uid, kind: "prop", label: payment.label, amountUsd: chargeUsd,
    status: "pending", payWith: "card", burnAfterPayout: payment.burnAfterPayout,
    ...(promo ? { promoCode: promo.code, promoPartnerUid: promo.partnerUid, discountUsd: promo.discountUsd } : {}),
    reference, createdAt: payment.createdAt,
  });

  const session = await createDodoCheckoutSession({
    amountUsd: chargeUsd,
    metadata: { uid, paymentId, reference, kind: "prop", purpose: "challenge_purchase" },
    returnUrl: `${APP_URL}/wallet?payment=success&ref=${encodeURIComponent(reference)}`,
  });
  await paymentRef.child("checkoutUrl").set(session.checkoutUrl);
  if (session.sessionId) await paymentRef.child("providerPaymentId").set(session.sessionId);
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
    ...(promo ? { finalUsd: chargeUsd, promoCode: promo.code, promoPartnerUid: promo.partnerUid, originalUsd: promo.originalUsd, discountUsd: promo.discountUsd } : {}),
    payWith: "card",
    status: "pending",
    paymentId,
    reference,
    createdAt: Date.now(),
  };
  await orderRef.set(order);
  return { ok: true, order, checkoutUrl: session.checkoutUrl, reference };
}

/**
 * P221 (owner) — promo PREVIEW for the purchase dialog: validates the code
 * against the partner registry and prices THE EXACT challenge the dialog is
 * showing (the same resolveChallenge + computePropPriceUsd the order runs).
 * State-free; the order paths re-validate + re-price independently, so a
 * stale preview can never buy a discount that no longer applies.
 */
export async function propPromoPrice(uid: string, body: any) {
  void uid; // authed-only (the dialog always has a user) — pricing is spec-driven
  const challenge = await resolveChallenge(body); // invalid spec → 400 (same as the order)
  const price = computePropPriceUsd(challenge.priceSpec);
  if (!(price.priceUsd > 0)) {
    throw new HttpError(400, "PRICE_UNSET", "This account size has no agreed price yet — choose another size or contact support");
  }
  const code = String(body?.promoCode || "").trim();
  if (!code) return { valid: false, error: "EMPTY" };
  // P226 — the SAME resolution the purchase rails run (custom promo slot →
  // 5% discount; a partner's referral-link code → attribution-only, no
  // discount) so the preview can never disagree with the order path.
  const promo = await resolveOrderPromo(rtdb(), code, price.priceUsd);
  if (!promo) {
    // keep the legacy error vocabulary for the dialog
    const res = await resolvePromoDiscount(rtdb(), code);
    return { valid: false, error: res.ok ? "NOT_PARTNER_PROMO" : res.error };
  }
  return {
    valid: true,
    code: promo.code,
    partnerName: promo.partnerName,
    kind: challenge.priceSpec.kind ?? null,
    label: challenge.label,
    size: challenge.size,
    originalUsd: promo.originalUsd, discountUsd: promo.discountUsd, finalUsd: promo.finalUsd,
    // P226 — the buyer sees "code applied (no discount)" for a referral-link code
    attributionOnly: !!promo.attributionOnly,
  };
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
  // a providers lookup failure is NOT a shutdown signal — the pay402
  // posture (env-config fail-closed) holds instead of hiding the rail
  const providers = await paymentProvidersInfo().catch(() => ({ pay402: pay402Configured() }));
  return {
    ok: true,
    payments: rows,
    cardRouteOk: health.health ? health.health.ok : null,
    cardRouteDetail: health.health && !health.health.ok ? health.health.detail : null,
    // which rails the client may offer (booleans only; P134 — Rampex removed)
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
  // P192 R12 — the settlement engine is provider-agnostic: the ledger entry
  // names whichever rail delivered the verified event (402pay keeps its
  // exact strings unchanged).
  const provider = (event as any).provider === "dodo" ? "dodo" : "402pay";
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
    await logLedger({ type: "payment_failed", uid: payment.uid, reference: event.reference, provider, paymentId: event.paymentId });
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
    await logLedger({ type: "payment_currency_mismatch", uid: payment.uid, reference: event.reference, expected: "USD", received: event.currency, provider });
    return { ok: true, action: "currency-mismatch-parked" };
  }
  if (event.amountUsd != null && !amountsMatchUsd(event.amountUsd, expected)) {
    await payRef.child("status").set("mismatch");
    await payRef.child("webhookAmountUsd").set(event.amountUsd);
    await payRef.child("webhookAt").set(Date.now());
    if (event.overpaidUsd != null) await payRef.child("webhookOverpaidUsd").set(event.overpaidUsd);
    await setIndexStatus("mismatch", { webhookAmountUsd: event.amountUsd });
    await logLedger({ type: "payment_mismatch", uid: payment.uid, reference: event.reference, expected, received: event.amountUsd, overpaid: event.overpaidUsd ?? undefined, provider });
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
      feePayerEcho: event.feeFacts.feePayer, provider,
    });
  }

  if (payment.kind === "deposit") {
    // credit atomically, then flip the status (webhook replay = no-op)
    await db.ref(`economy/${payment.uid}/coins`).transaction((cur: any) => Math.round(((Number(cur) || 0) + Number(payment.amountUsd)) * 100) / 100);
    await payRef.child("status").set("paid");
    await payRef.child("settledAt").set(Date.now());
    if (event.paymentId) await payRef.child("providerPaymentId").set(event.paymentId);
    await setIndexStatus("paid", { accountId: null, providerPaymentId: event.paymentId || null });
    await logLedger({ type: "deposit_settled", uid: payment.uid, amountUsd: payment.amountUsd, reference: event.reference, provider, providerPaymentId: event.paymentId });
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
    const settleXp = propXpForPurchase(payment.size); // P162 — 1.2× purchase XP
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
      promoPartnerUid: payment.promoPartnerUid ? String(payment.promoPartnerUid) : null, // P222 HOLAT B
      kind: ch.kind ?? null,
      paymentId: refRow.paymentId,
      reference: event.reference,
      providerPaymentId: event.paymentId || null,
    }).catch((e) => {
      void logLedger({ type: "partner_commission_error", source: "402pay", paymentId: refRow.paymentId, detail: String(e?.message || e).slice(0, 200) });
    });
    // P221 — the promo partner's usage stats ride the verified settlement
    if (payment.promoPartnerUid) {
      await countPromoUse(db, "402pay", refRow.paymentId, String(payment.promoPartnerUid), Number(payment.amountUsd)).catch(() => {});
    }
    return { ok: true, action: "prop-created" };
  }
  return { ok: true, action: "ignored:unknown-kind" };
}

/** The provider rows `pay-status` reports to the client: which rails exist.
 *  Booleans only — no secrets. P134 — the Rampex rail is REMOVED; 402pay
 *  stays env-config fail-closed and unchanged. */
export async function paymentProvidersInfo(): Promise<{ pay402: boolean; dodo: boolean }> {
  return { pay402: pay402Configured(), dodo: dodoConfigured() };
}
