/**
 * P134 — P2P Credit Card Transfer deposit support (server side).
 *
 *   p2p-config  — authed action returning ONLY the public display fields
 *                 (card number + cardholder the owner explicitly intends
 *                 customers to see). Source of truth: the server-only
 *                 Firestore platformSettings/global doc (client rules deny
 *                 it) — card numbers are NEVER hardcoded in source, never
 *                 shipped in the browser bundle, never placed in a publicly
 *                 readable Firebase document.
 *   p2p-upload  — validates a receipt image (magic-byte sniffed JPEG/PNG/
 *                 WEBP, ≤3 MB decoded) and stores it PRIVATELY at
 *                 depositReceipts/{sha256} (+ a small index row). Clients
 *                 can neither read nor write that node (rules deny all) —
 *                 receipts come back only through p2p-receipt.
 *   p2p-receipt — returns a receipt's data URL to its OWNER or an authorized
 *                 admin. Nobody else — not even another signed-in user.
 */
import { createHash } from "node:crypto";
import { requireUser, rtdb, HttpError } from "../lib/firebase";
import { getPlatformSettings } from "../lib/platform";
import { resolveChallenge, orderKeyGuard } from "./orders";
import { computePropPriceUsd } from "../../../shared/wallet";
import { resolveOrderPromo } from "../lib/partner-promo";
import { getUsdUzsRate } from "../lib/fx";

export const P2P_METHOD_LABEL = "P2P Credit Card Transfer";
export const P2P_RECEIPT_MAX_BYTES = 3 * 1024 * 1024; // 3 MB decoded
/** mirror of deposit.ts P2P_PLANS (kept in sync by the p134 test pins) */
export const P2P_PLANS: Record<string, string> = {
  visa: "Visa (International)",
  uzcard: "Uzcard (Uzbekistan)",
};

/** magic-byte sniffing — the declared data-URL mime is NEVER trusted */
function sniffImageMime(b: Buffer): string | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.length >= 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}

function parseDataUrl(data: string): Buffer | null {
  const m = /^data:[^,;]+;base64,([A-Za-z0-9+/=\s]+)$/.exec(String(data || ""));
  if (!m) return null;
  try { return Buffer.from(m[1], "base64"); } catch { return null; }
}

/** the owner-configured display config (server-only source, display-only out) */
async function readP2pConfig() {
  const settings = await getPlatformSettings();
  const cfg = (settings as any)?.p2pDeposit || {};
  const visaCard = String(cfg.visaCard || "").trim();
  const visaHolder = String(cfg.visaHolder || "").trim();
  const uzcardCard = String(cfg.uzcardCard || "").trim();
  const uzcardHolder = String(cfg.uzcardHolder || "").trim();
  return {
    visa: visaCard && visaHolder ? { card: visaCard, holder: visaHolder } : null,
    uzcard: uzcardCard && uzcardHolder ? { card: uzcardCard, holder: uzcardHolder } : null,
    instructions: String(cfg.instructions || "").trim().slice(0, 500),
  };
}

/** authed: the deposit dialog's public payment details */
export async function p2pConfigAction(_uid: string, _body: any, country?: string) {
  const cfg = await readP2pConfig();
  // P136 — display-only USD→UZS rate for Uzbekistan users (+ the geo hint
  // from Vercel's edge header). NEVER touches any USD amount.
  const fx = await getUsdUzsRate().catch(() => null);
  return {
    ok: true,
    configured: !!(cfg.visa || cfg.uzcard),
    visa: cfg.visa,
    uzcard: cfg.uzcard,
    instructions: cfg.instructions,
    fx,
    country: country || null,
  };
}

/** authed: store a payment receipt image PRIVATELY (returns the hash id) */
export async function p2pUploadAction(uid: string, body: any) {
  const buf = parseDataUrl(String(body?.data || ""));
  if (!buf) throw new HttpError(400, "BAD_IMAGE", "Upload the receipt as a JPG, PNG or WEBP image");
  if (buf.length < 1024) throw new HttpError(400, "IMAGE_TOO_SMALL", "That image looks empty — upload the real receipt");
  if (buf.length > P2P_RECEIPT_MAX_BYTES) throw new HttpError(413, "IMAGE_TOO_LARGE", "Receipt is too large — keep it under 3 MB");
  const mime = sniffImageMime(buf);
  if (!mime) throw new HttpError(415, "UNSUPPORTED_TYPE", "Only JPG, JPEG, PNG and WEBP images are accepted");
  const hash = createHash("sha256").update(buf).digest("hex");
  const dataUrl = `data:${mime};base64,${buf.toString("base64")}`;
  await rtdb().ref(`depositReceipts/${hash}`).set({
    dataUrl, mime, bytes: buf.length, uid, at: Date.now(),
  });
  await rtdb().ref(`depositReceiptsIndex/${hash}`).set({ mime, bytes: buf.length, uid, at: Date.now() });
  return { ok: true, id: hash, mime, bytes: buf.length };
}

/** P135 — authed: submit a PROP CHALLENGE purchase via P2P credit card
 *  transfer. The spec is validated + priced SERVER-SIDE (resolveChallenge +
 *  computePropPriceUsd — the client price is never trusted), the receipt is
 *  required and must belong to the caller, and a PENDING request lands in
 *  depositRequests/{uid} with kind:"prop" + the full challenge snapshot.
 *  The account is created ONLY by the owner's approval (deposits POST) —
 *  exactly once, via the same atomic status claim as deposits. */
export async function p2pPropSubmitAction(uid: string, body: any) {
  const plan = String(body?.plan || "").trim();
  const receiptId = String(body?.receiptId || "").trim();
  const note = String(body?.note || "").trim().slice(0, 300);
  if (!P2P_PLANS[plan]) throw new HttpError(400, "INVALID_PLAN", "Choose Visa (International) or Uzcard (Uzbekistan)");
  if (!/^[a-f0-9]{8,64}$/.test(receiptId)) throw new HttpError(400, "RECEIPT_REQUIRED", "Upload your payment receipt screenshot first");
  const receipt = (await rtdb().ref(`depositReceipts/${receiptId}`).get()).val() as any;
  if (!receipt?.dataUrl) throw new HttpError(400, "RECEIPT_NOT_FOUND", "Receipt not found — upload it again");
  if (receipt.uid !== uid) throw new HttpError(403, "RECEIPT_OWNER", "Receipt does not belong to this account");

  const orderKey = String(body?.orderKey || "").slice(0, 64);
  await orderKeyGuard(uid, orderKey);
  // the SAME server-side validation/pricing the wallet + 402pay rails use
  const challenge = await resolveChallenge(body || {});
  const price = computePropPriceUsd(challenge.priceSpec);
  if (!(price.priceUsd > 0)) {
    throw new HttpError(400, "PRICE_UNSET", "This account size has no agreed price yet — choose another size or contact support");
  }
  // P221 — optional partner promo (same server validation as every rail);
  // the requested amount is the DISCOUNTED price — the owner approves against it
  const promo = await resolveOrderPromo(rtdb(), body?.promoCode, price.priceUsd);
  const chargeUsd = promo ? promo.finalUsd : price.priceUsd;

  const prof = (await rtdb().ref(`users/${uid}/profile`).get()).val() as any;
  const username = String(prof?.username || prof?.usernameKey || prof?.displayName || "").slice(0, 60);

  const requestRef = rtdb().ref(`depositRequests/${uid}`).push();
  const id = requestRef.key as string;
  const hex = (n: number) => Math.floor(Math.random() * 0xffff).toString(16).padStart(4, "0").slice(0, n);
  const reference = `P2P-${hex(4)}${hex(4)}`.toUpperCase();

  const orderRef = rtdb().ref(`orders/${uid}`).push();
  const orderId = orderRef.key as string;
  const request = {
    id,
    uid,
    username,
    kind: "prop",
    amount: chargeUsd,
    ...(promo ? { promoCode: promo.code, promoPartnerUid: promo.partnerUid, originalUsd: promo.originalUsd, discountUsd: promo.discountUsd } : {}),
    method: "p2p",
    methodLabel: P2P_METHOD_LABEL,
    details: challenge.label,
    plan,
    receiptId,
    note,
    reference,
    status: "pending",
    at: Date.now(),
    orderId,
    prop: {
      label: challenge.label,
      size: challenge.size,
      leverage: challenge.leverage,
      rules: challenge.rules,
      challengeTypeId: challenge.challengeTypeId,
      challengeName: challenge.challengeName,
      kind: challenge.priceSpec.kind,
      profitSplitPct: challenge.priceSpec.profitSplitPct ?? null,
      burnAfterPayout: challenge.priceSpec.burnAfterPayout,
      burnSurchargeUsd: price.burnSurchargeUsd,
      orderKey: orderKey || null,
    },
  };
  await requestRef.set(request);
  // the pending order row mirrors the 402pay rail (status flips to paid ONLY
  // on the owner's approval — reaching any URL never activates anything)
  await orderRef.set({
    id: orderId, uid, orderKey: orderKey || null, kind: "prop",
    label: challenge.label, size: challenge.size,
    priceUsd: price.priceUsd, burnSurchargeUsd: price.burnSurchargeUsd,
    burnAfterPayout: challenge.priceSpec.burnAfterPayout,
    ...(promo ? { finalUsd: chargeUsd, promoCode: promo.code, promoPartnerUid: promo.partnerUid, originalUsd: promo.originalUsd, discountUsd: promo.discountUsd } : {}),
    payWith: "p2p", status: "pending", requestId: id, reference,
    createdAt: Date.now(),
  });
  await rtdb().ref(`supportInbox/${uid}`).push({
    uid, name: "InspireTrade Support", from: "support",
    requestId: id, receiptId,
    text: `Purchase request ${reference} received — ${challenge.label} ($${price.priceUsd}) via ${P2P_PLANS[plan]}. Status: PENDING. We will verify your receipt and set up your account here shortly.`,
    at: Date.now(),
  });
  return { ok: true, request, orderId };
}

/** authed: a receipt is visible to its OWNER only. Admins (and the owner
 *  panel) read receipts through /api/admin?action=deposit-receipt, which
 *  enforces requireAdmin server-side. */
export async function p2pReceiptAction(uid: string, body: any) {
  const id = String(body?.id || "");
  if (!/^[a-f0-9]{8,64}$/.test(id)) throw new HttpError(400, "BAD_ID", "Invalid receipt id");
  const row = (await rtdb().ref(`depositReceipts/${id}`).get()).val() as any;
  if (!row?.dataUrl) throw new HttpError(404, "NOT_FOUND", "Receipt not found");
  if (row.uid !== uid) throw new HttpError(403, "FORBIDDEN", "You can only view your own receipt");
  return { ok: true, id, dataUrl: row.dataUrl, mime: String(row.mime || ""), bytes: Number(row.bytes) || 0 };
}
