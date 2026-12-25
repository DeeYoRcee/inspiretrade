/**
 * P221 — PARTNER PROMO CODES: 5% off prop challenge purchases (owner).
 *
 * Extends the P175 partner custom promo code (refCodes/{CODE} index +
 * partners/{uid}/promoCode.code) with a purchase-side benefit on EVERY rail:
 * wallet balance, Dodo card, 402pay crypto, P2P credit-card transfer.
 *
 * GUARANTEES (owner brief §3-§6):
 *  · the discount is computed + validated SERVER-side on every path; the
 *    client price is never trusted (the order paths re-run resolveChallenge +
 *    computePropPriceUsd + resolveOrderPromo);
 *  · only APPROVED partners' CURRENT promo slot discounts — a referral LINK
 *    code, an unknown code or a suspended partner never does;
 *  · ONE discount per order (the promo rides the once-created order/payment
 *    row; the webhooks settle that row's amountUsd — the existing
 *    amountsMatchUsd guard now matches the DISCOUNTED price);
 *  · the 7% partner commission engine is untouched: it credits 7% of the
 *    actually-paid amount from the referredBy attribution only — a promo
 *    never creates a second commission (different-partner case: the LINK
 *    partner keeps the commission, the promo partner only discounts);
 *  · usage stats are set-once per purchase (partnerPromoUses marker);
 *  · the promo is OPTIONAL on every path (no code → the existing behavior
 *    byte-for-byte); deposits / VIP / payouts never import the helpers.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { applyPromoDiscount, roundMoney2, PROMO_DISCOUNT_PCT } from "../api/_src/lib/partner-promo.ts";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const orders = read("../api/_src/wallet/orders.ts");
const p2p = read("../api/_src/wallet/p2p.ts");
const promoLib = read("../api/_src/lib/partner-promo.ts");
const deposits = read("../api/_src/admin/deposits.ts");
const walletRouter = read("../api/_src/wallet/index.ts");
const dialog = read("../client/src/components/prop/PropPurchaseDialog.tsx");
const partnerInfo = read("../api/_src/referral/partner.ts");

// ---- §7: the 5% math on the documented prices ---------------------------------
test("P221 §7 — 5% discount math (server-side, 2dp money)", () => {
  assert.equal(PROMO_DISCOUNT_PCT, 5);
  const d100 = applyPromoDiscount(100);
  assert.deepEqual(d100, { originalUsd: 100, discountUsd: 5, finalUsd: 95 });
  assert.deepEqual(applyPromoDiscount(55), { originalUsd: 55, discountUsd: 2.75, finalUsd: 52.25 });
  assert.deepEqual(applyPromoDiscount(0), { originalUsd: 0, discountUsd: 0, finalUsd: 0 });
  // half-up cents: $33.33 → 1.6665 → $1.67
  assert.deepEqual(applyPromoDiscount(33.33), { originalUsd: 33.33, discountUsd: 1.67, finalUsd: 31.66 });
  assert.equal(roundMoney2(10.005), 10.01);
});

// ---- §3: only real, active partner promo codes qualify -------------------------
test("P221 §3 — the resolver enforces partner + current promo slot", () => {
  assert.ok(promoLib.includes('partner.status !== "approved"'), "approved partners only");
  assert.ok(promoLib.includes('String(partner?.promoCode?.code || "") !== code'), "the CURRENT custom promo slot only (link codes never discount)");
  assert.ok(promoLib.includes('db.ref(`refCodes/${code}`)'), "the code resolves through the shared refCodes registry");
  assert.ok(promoLib.includes("NOT_PARTNER_PROMO"), "link codes / suspended partners are explicitly rejected");
});

// ---- §2/§5: every rail charges the DISCOUNTED server-computed price ------------
test("P221 §2 — all four rails validate server-side and charge the discounted amount", () => {
  // shared resolver usage on every rail
  // P226 — the checkout PREVIEW now runs the SAME resolver as the rails (4 sites)
  assert.ok((orders.match(/resolveOrderPromo\(rtdb\(\)/g) || []).length >= 4, "wallet + 402pay + Dodo order paths + the unified preview");
  assert.ok(p2p.includes("resolveOrderPromo(rtdb(), body?.promoCode, price.priceUsd)"), "P2P rail");
  // the charge is the discounted amount on every rail
  assert.ok(orders.includes("rtdb().ref(`economy/${uid}/coins`),\n    chargeUsd,"), "wallet debit = discounted");
  assert.ok(orders.includes("amountUsd: chargeUsd,"), "payment rows carry the discounted amount");
  assert.ok(orders.includes("amountUsd: chargeUsd,\n    reference,"), "provider checkout session = discounted (Dodo)");
  assert.ok(orders.includes("const checkout = await createCheckout({\n    amountUsd: chargeUsd,"), "402pay checkout session = discounted");
  assert.ok(p2p.includes("amount: chargeUsd,"), "P2P request amount = discounted");
  // the promo is OPTIONAL — no code → byte-for-byte the old behavior
  assert.ok(orders.includes("const promo = await resolveOrderPromo(rtdb(), body?.promoCode, price.priceUsd);\n  const chargeUsd = promo ? promo.finalUsd : price.priceUsd;"), "no code → original price");
});

// ---- §5: one discount per order + webhook price matching -----------------------
test("P221 §5 — one discount per order; the webhook matches the discounted price", () => {
  // the promo fields ride the once-created rows (orderKeyGuard precedes them)
  const dodoIdx = orders.indexOf("createDodoPropCheckout");
  const promoIdx = orders.indexOf("resolveOrderPromo(rtdb(), body?.promoCode");
  assert.ok(promoIdx > 0 && dodoIdx > 0);
  for (const marker of ["promoCode: promo.code, promoPartnerUid: promo.partnerUid"]) {
    assert.ok(orders.includes(marker), `rows carry ${marker.split(":")[0]} for audit`);
    assert.ok(p2p.includes(marker), `P2P rows carry ${marker.split(":")[0]}`);
  }
  assert.ok(orders.includes("amountsMatchUsd(event.amountUsd, expected)"), "the webhook amount guard matches the ROW amount (discounted)");
  assert.ok(orders.includes("const expected = Number(payment.amountUsd);"), "the expected price = the settled row");
});

// ---- §4: the 7% commission engine is untouched, single attribution -------------
test("P221 §4 — 7% commission credits the actually-paid amount, attribution via the ledger gate", () => {
  assert.ok(orders.includes("priceUsd: chargeUsd,"), "wallet commission = 7% of the actually paid amount");
  assert.ok(deposits.includes("priceUsd: Number(current.amount)"), "P2P commission = 7% of the actually paid amount");
  // P222 HOLAT B (owner) — the RESOLUTION layer stays commission-free; the
  // settlement passes promoPartnerUid through the ledger's single gate.
  assert.ok(!promoLib.includes("ref(`partnerCommissions/`)"), "the promo resolution NEVER writes commission rows itself");
  assert.ok(!promoLib.includes("import { creditPartnerCommission"), "the resolution layer does not import the ledger writer");
  assert.ok(read("../api/_src/lib/partner-ledger.ts").includes("shouldCreateCommission"), "the commission rules module is untouched");
});

// ---- §6: partner dashboard stats ------------------------------------------------
test("P221 §6 — set-once usage stats surface in the partner dashboard", () => {
  assert.ok(promoLib.includes("partnerPromoUses/${key}") && promoLib.includes("if (cur) return;"), "set-once marker (repeated webhooks never double-count)");
  assert.ok(promoLib.includes("counters/promoPurchases") && promoLib.includes("counters/promoVolumeUsd"), "usage counters");
  assert.ok(partnerInfo.includes("promoPurchases: Number(fresh.counters?.promoPurchases) || 0"), "partner-info exposes the stat");
  assert.ok(dialog.includes("Promo code applied — 5% OFF!"), "the buyer sees the owner's exact success line");
});

// ---- §2: the purchase window UI ---------------------------------------------------
test("P221 §2 — the purchase dialog: Apply / error / breakdown / remove", () => {
  assert.ok(dialog.includes("Have a promo code?"), "the owner's exact prompt");
  assert.ok(dialog.includes('action=promo-price'), "Apply hits the SERVER preview endpoint");
  assert.ok(dialog.includes("This promo code is not valid."), "clear invalid-code error");
  assert.ok(dialog.includes("Partner discount (5%)") && dialog.includes("Final price") && dialog.includes("Original price"), "the 3-line price breakdown");
  assert.ok(dialog.includes("Remove promo code"), "the code is removable");
  assert.ok(dialog.includes("...(promoApplied ? { promoCode: promo!.code } : {})"), "the order carries the code ONLY when applied");
  assert.ok(dialog.includes("setPromo(null); setPromoInput(\"\")"), "a challenge change invalidates the stale preview");
});

// ---- §8: scope — the helpers never touch deposits/VIP/payouts ---------------------
test("P221 §8 — scope: prop purchases only; deposits/VIP/payouts untouched", () => {
  for (const f of ["api/_src/wallet/withdraw.ts", "api/_src/wallet/deposit.ts", "api/_src/whop/verify.ts"]) {
    const src = read(`../${f}`);
    assert.ok(!src.includes("partner-promo"), `${f} never imports the promo helpers`);
  }
  assert.ok(walletRouter.includes('case "promo-price"'), "the preview endpoint is routed");
});
