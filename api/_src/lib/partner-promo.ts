/**
 * P221 (owner) — PARTNER PROMO CODES: 5% off prop challenge purchases.
 *
 * Extends the P175 partner custom promo code (partners/{uid}/promoCode.code,
 * claimed on the shared refCodes/{CODE} index) with a PURCHASE-SIDE benefit:
 * a verified partner promo code gives 5% off ANY prop challenge purchase —
 * every account size, every challenge kind, on every rail (wallet balance,
 * Dodo card, 402pay crypto, P2P credit-card transfer).
 *
 * RULES (owner brief §3/§4/§5):
 *  - the code is validated SERVER-SIDE on every path (the client price and
 *    the client-applied discount are never trusted — the order paths re-run
 *    resolvePromoDiscount and re-price with computePropPriceUsd);
 *  - only APPROVED partners' CURRENT promo-code slot qualifies (a referral
 *    LINK code or a suspended/removed partner never discounts);
 *  - exactly ONE discount per order: the promo rides the order/payment row
 *    created once (orderKeyGuard) and the webhooks settle that row;
 *  - the 7% partner commission engine is UNTOUCHED: it keeps crediting 7% of
 *    the actually-paid amount from the referredBy attribution only — a promo
 *    never creates a second commission, and when the buyer came via a
 *    DIFFERENT partner's referral link, the link partner keeps the
 *    commission while the promo partner only provides the buyer's discount
 *    (referral attribution is the single monetized channel);
 *  - promo usage stats are set-once per purchase (partnerPromoUses marker)
 *    and are stats-only: a failure can never block a settled payment.
 */
import { validatePromoCode } from "../../../shared/partner-codes.ts";

export const PROMO_DISCOUNT_PCT = 5;

/** money round-half-even-free: 2dp half-up on cents (same as the rows use). */
export function roundMoney2(x: number): number {
  return Math.round((Number(x) + Number.EPSILON) * 100) / 100;
}

/** PURE — the discount math for one price. A non-positive price never discounts. */
export function applyPromoDiscount(priceUsd: number, pct: number = PROMO_DISCOUNT_PCT): {
  originalUsd: number; discountUsd: number; finalUsd: number;
} {
  const originalUsd = roundMoney2(Number(priceUsd) || 0);
  const discountUsd = originalUsd > 0 ? roundMoney2((originalUsd * pct) / 100) : 0;
  const finalUsd = roundMoney2(originalUsd - discountUsd);
  return { originalUsd, discountUsd, finalUsd };
}

export interface PromoMeta {
  code: string;            // canonical (uppercase) code
  partnerUid: string;
  partnerName: string | null;
  originalUsd: number;
  discountUsd: number;
  finalUsd: number;
  /** P226 — true when the buyer typed the partner's REFERRAL-LINK code: the
   *  purchase attributes to the partner (7% commission on the FULL price —
   *  no discount was given) but the 5% buyer discount never applies (that
   *  stays exclusive to the custom promo slot). The rails store this partner
   *  as promoPartnerUid and the P222 precedence in creditPartnerCommission
   *  still lets a referral LINK win over any checkout code. */
  attributionOnly?: boolean;
}

type Rtdb = { ref: (p: string) => any };

/**
 * SERVER-ONLY — resolve a promo code to a discountable partner. The SAME
 * validation runs on the preview endpoint and on EVERY purchase rail.
 * Reasons: BAD_CODE (format) / NOT_FOUND (unknown code) / NOT_PARTNER_PROMO
 * (a non-approved partner, or a stale slot).
 */
export async function resolvePromoDiscount(db: Rtdb, rawCode: string): Promise<
  | { ok: true; code: string; partnerUid: string; partnerName: string | null }
  | { ok: false; error: string }
> {
  const check = validatePromoCode(String(rawCode || ""));
  if (!check.ok) return { ok: false, error: check.error };
  const code = check.code;
  const owner = (await db.ref(`refCodes/${code}`).get()).val();
  if (!owner || typeof owner !== "string") return { ok: false, error: "NOT_FOUND" };
  const partner = (await db.ref(`partners/${owner}`).get()).val() as any;
  // the discount belongs to the partner's CURRENT custom promo slot only —
  // the auto referral-link code and every other claimant never discount
  if (!partner || partner.status !== "approved" || String(partner?.promoCode?.code || "") !== code) {
    return { ok: false, error: "NOT_PARTNER_PROMO" };
  }
  return { ok: true, code, partnerUid: owner, partnerName: String(partner?.name || "").slice(0, 60) || null };
}

/**
 * P226 — attribution-only resolution: the buyer typed a partner code that is
 * the partner's AUTO REFERRAL-LINK code (the most common real-world checkout
 * input — it is the code the partner advertises in their link). Before this
 * fallback such a purchase created NO commission at all (no-referrer), so
 * partners lost the 7% on customers who explicitly used their code. Rules:
 *  - NO 5% discount (the discount stays exclusive to the custom promo slot);
 *  - the commission attributes ONLY when no referral LINK attribution exists
 *    (the P222 precedence is untouched — the settlement attribution gate decides);
 *  - suspended partners and self-attribution stay blocked (same gates).
 */
export async function resolveOrderPromo(db: Rtdb, rawCode: string, priceUsd: number): Promise<PromoMeta | null> {
  const code = String(rawCode || "").trim();
  if (!code) return null;
  const originalUsd = roundMoney2(Number(priceUsd) || 0);
  const res = await resolvePromoDiscount(db, code);
  if (res.ok) {
    const { discountUsd, finalUsd } = applyPromoDiscount(originalUsd);
    return { code: res.code, partnerUid: res.partnerUid, partnerName: res.partnerName, originalUsd, discountUsd, finalUsd };
  }
  if (res.error !== "NOT_PARTNER_PROMO") return null; // BAD_CODE / NOT_FOUND — not a partner code at all
  // NOT_PARTNER_PROMO — a real code owned by SOMEONE: attribute when that
  // owner is an approved partner (their referral-link code); never discount.
  const owner = (await db.ref(`refCodes/${code.toUpperCase()}`).get()).val();
  if (!owner || typeof owner !== "string") return null;
  const partner = (await db.ref(`partners/${owner}`).get()).val() as any;
  if (!partner || partner.status !== "approved") return null;
  return {
    code: code.toUpperCase(),
    partnerUid: owner,
    partnerName: String(partner?.name || "").slice(0, 60) || null,
    originalUsd,
    discountUsd: 0,
    finalUsd: originalUsd,
    attributionOnly: true,
  };
}

/**
 * SERVER-ONLY — validate + price a promo for an order body. Returns null when
 * the buyer sent no code; throws nothing (the caller decides how to surface
 * an invalid code). `priceUsd` is the SERVER-computed original price.
 */
/**
 * Stats-only, SET-ONCE per purchase: the deterministic marker
 * partnerPromoUses/{source}:{artifactId} is claimed transactionally (the same
 * idempotency idiom as partnerCommissions rows) so a repeated webhook
 * delivery can never double-count, then the partner's counters move.
 * The caller swallows failures — stats must never break a settled payment.
 */
export async function countPromoUse(db: Rtdb, source: string, artifactId: string, partnerUid: string, paidUsd: number): Promise<void> {
  const key = `${source}:${artifactId}`;
  const markerRef = db.ref(`partnerPromoUses/${key}`);
  const claim = await markerRef.transaction((cur: any) => {
    if (cur) return; // already counted
    return { partnerUid, paidUsd: roundMoney2(Number(paidUsd) || 0), at: Date.now() };
  });
  if (!claim.committed) return;
  await db.ref(`partners/${partnerUid}/counters/promoPurchases`).transaction((c: any) => (Number(c) || 0) + 1);
  await db.ref(`partners/${partnerUid}/counters/promoVolumeUsd`).transaction((c: any) => roundMoney2((Number(c) || 0) + (Number(paidUsd) || 0)));
}
