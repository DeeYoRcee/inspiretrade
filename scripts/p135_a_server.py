#!/usr/bin/env python3
"""P135 PART A — server: rename P2P label + the prop-purchase P2P flow.
- "P2P / Bank Card Transfer" → "P2P Credit Card Transfer" everywhere server-side
- p2p-prop action: server-priced prop challenge purchase request (receipt
  required, PENDING, support-thread post, NEVER auto-creates/credits)
- admin approve for kind==="prop": createAccount (same settlement semantics
  as the 402pay webhook branch: XP + partner commission) — still exactly once
  via the atomic status claim; reject never creates/credits."""
import io

BASE = "/home/z/my-project/"
def rd(p): return io.open(BASE + p, encoding="utf-8").read()
def wr(p, s): io.open(BASE + p, "w", encoding="utf-8").write(s); print(f"OK  {p}")
def rep(s, old, new, what):
    if old not in s:
        assert new in s, f"{what}: neither old nor new present"
        return s
    assert s.count(old) == 1, f"{what}: multiple"
    return s.replace(old, new)

# ---------------- orders.ts — export the two helpers ----------------
p = "api/_src/wallet/orders.ts"
s = rd(p)
s = rep(s, "async function resolveChallenge(body: any): Promise<ResolvedChallenge> {",
          "/** P135 — shared with the P2P prop-purchase flow (same validation/pricing). */\nexport async function resolveChallenge(body: any): Promise<ResolvedChallenge> {", "export resolveChallenge")
s = rep(s, "async function orderKeyGuard(uid: string, orderKey: string): Promise<void> {",
          "/** P135 — shared with the P2P prop-purchase flow (duplicate-submission guard). */\nexport async function orderKeyGuard(uid: string, orderKey: string): Promise<void> {", "export orderKeyGuard")
wr(p, s)

# ---------------- p2p.ts — rename + p2pPropSubmitAction ----------------
p = "api/_src/wallet/p2p.ts"
s = rd(p)
s = rep(s, 'export const P2P_METHOD_LABEL = "P2P / Bank Card Transfer";',
          'export const P2P_METHOD_LABEL = "P2P Credit Card Transfer";', "label rename")
s = rep(s, 'import { getPlatformSettings } from "../lib/platform";',
'''import { getPlatformSettings } from "../lib/platform";
import { resolveChallenge, orderKeyGuard } from "./orders";
import { computePropPriceUsd } from "../../../shared/wallet";''', "p2p imports")
s = rep(s, '''/** authed: a receipt is visible to its OWNER only. Admins (and the owner
 *  panel) read receipts through /api/admin?action=deposit-receipt, which
 *  enforces requireAdmin server-side. */''',
'''/** P135 — authed: submit a PROP CHALLENGE purchase via P2P credit card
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
    amount: price.priceUsd,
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
 *  enforces requireAdmin server-side. */''', "p2pPropSubmitAction")
# P2P_PLANS lives in deposit.ts — p2p.ts needs its own copy to avoid a cycle
s = rep(s, '''export const P2P_METHOD_LABEL = "P2P Credit Card Transfer";
export const P2P_RECEIPT_MAX_BYTES = 3 * 1024 * 1024; // 3 MB decoded''',
'''export const P2P_METHOD_LABEL = "P2P Credit Card Transfer";
export const P2P_RECEIPT_MAX_BYTES = 3 * 1024 * 1024; // 3 MB decoded
/** mirror of deposit.ts P2P_PLANS (kept in sync by the p134 test pins) */
export const P2P_PLANS: Record<string, string> = {
  visa: "Visa (International)",
  uzcard: "Uzcard (Uzbekistan)",
};''', "P2P_PLANS mirror")
wr(p, s)

# ---------------- wallet/index.ts — wire p2p-prop ----------------
p = "api/_src/wallet/index.ts"
s = rd(p)
s = rep(s, 'import { p2pConfigAction, p2pUploadAction, p2pReceiptAction } from "./p2p";',
          'import { p2pConfigAction, p2pUploadAction, p2pReceiptAction, p2pPropSubmitAction } from "./p2p";', "index import")
s = rep(s, '''      case "p2p-receipt":
        return await guardUser(req, res, p2pReceiptAction);
      default:''', '''      case "p2p-receipt":
        return await guardUser(req, res, p2pReceiptAction);
      case "p2p-prop":
        // P135 — prop challenge purchase via P2P credit card transfer
        return await guardUser(req, res, p2pPropSubmitAction);
      default:''', "index p2p-prop case")
s = rep(s, ''' * p2p-receipt     — P134 a receipt's data URL for its OWNER only.
 */''', ''' * p2p-receipt     — P134 a receipt's data URL for its OWNER only.
 * p2p-prop        — P135 prop challenge purchase request via P2P credit
 *                   card transfer (server-priced, receipt required, PENDING
 *                   until the owner approves; the account is created then).
 */''', "index header")
wr(p, s)

# ---------------- admin/deposits.ts — prop approve branch ----------------
p = "api/_src/admin/deposits.ts"
s = rd(p)
s = rep(s, '''import { handle, requireAdmin, rtdb, HttpError, logLedger } from "../lib/firebase";''',
'''import { handle, requireAdmin, rtdb, HttpError, logLedger } from "../lib/firebase";
import { createAccount } from "../trading/store";
import { grantXpOnce } from "../lib/xp-server";
import { propXpForSize } from "../../../shared/xp";
import { creditPartnerCommission } from "../lib/partner-ledger";''', "deposits imports")
s = rep(s, '''  if (action === "approve") {
    // Credit the coins atomically, exactly once (claim winner only).
    await db
      .ref(`economy/${targetUid}`)
      .transaction((eco: any) => ({
        ...(eco || { coins: 0, cases: 0 }),
        coins: (eco?.coins || 0) + (current.amount || 0),
        updatedAt: Date.now(),
      }));
    // P134 — notify through BOTH existing channels: the notification center
    // and the support thread the request was submitted from.
    await db.ref(`notifications/${targetUid}/deposit_${id}`).set({
      category: "system", title: "Deposit approved",
      body: `$${current.amount} has been credited to your balance.`,
      url: "/wallet", at: Date.now(), readAt: null,
    }).catch(() => {});
    await db.ref(`supportInbox/${targetUid}`).push({
      uid: targetUid, name: "InspireTrade Support", from: "support", requestId: id,
      text: `✅ Deposit request ${current.reference || id} APPROVED — $${current.amount} has been credited to your balance.`,
      at: Date.now(),
    }).catch(() => {});
  } else {''',
'''  const isProp = current.kind === "prop";
  if (action === "approve" && isProp) {
    // P135 — prop purchase approval: create the CHALLENGE ACCOUNT with the
    // SAME settlement semantics as the 402pay webhook branch (createAccount
    // with the stored challenge snapshot + purchase XP + partner commission).
    // The wallet is NEVER credited for a prop purchase.
    const ch = current.prop || {};
    const account = await createAccount(targetUid, ch.label || "CHALLENGE", ch.size, {
      leverage: ch.leverage ?? null,
      rules: ch.rules ?? null,
      challengeTypeId: ch.challengeTypeId ?? null,
      challengeName: ch.challengeName ?? null,
      burnAfterPayout: !!ch.burnAfterPayout,
      kind: ch.kind ?? null,
      profitSplitPct: ch.profitSplitPct ?? null,
    });
    await requestRef.child("transactionRef").set(`prop:${account.id}`);
    if (current.orderId) {
      await db.ref(`orders/${targetUid}/${current.orderId}/status`).set("paid");
      await db.ref(`orders/${targetUid}/${current.orderId}/accountId`).set(account.id);
      await db.ref(`orders/${targetUid}/${current.orderId}/paidAt`).set(Date.now());
    }
    await logLedger({ type: "prop_order", uid: targetUid, priceUsd: current.amount, payWith: "p2p", accountId: account.id, size: ch.size, burnAfterPayout: !!ch.burnAfterPayout });
    const settleXp = propXpForSize(ch.size);
    if (settleXp > 0) {
      await grantXpOnce(db, targetUid, "prop_purchase", id, settleXp, Date.now(), (e) => logLedger(e as any)).catch(() => {});
    }
    await creditPartnerCommission({
      source: "p2p",
      artifactId: id,
      customerUid: targetUid,
      priceUsd: Number(current.amount),
      kind: ch.kind ?? null,
      paymentId: current.orderId || null,
      reference: current.reference || null,
      orderRowId: current.orderId || null,
    }).catch((e) => {
      void logLedger({ type: "partner_commission_error", source: "p2p", paymentId: id, detail: String(e?.message || e).slice(0, 200) });
    });
    await db.ref(`notifications/${targetUid}/deposit_${id}`).set({
      category: "system", title: "Purchase approved",
      body: `Your ${ch.label || "challenge"} account is ready — it is now visible in your dashboard.`,
      url: "/dashboard", at: Date.now(), readAt: null,
    }).catch(() => {});
    await db.ref(`supportInbox/${targetUid}`).push({
      uid: targetUid, name: "InspireTrade Support", from: "support", requestId: id,
      text: `✅ Purchase request ${current.reference || id} APPROVED — your ${ch.label || "challenge"} account has been created and is ready to trade.`,
      at: Date.now(),
    }).catch(() => {});
  } else if (action === "approve") {
    // Deposit approval — credit the coins atomically, exactly once (claim winner only).
    await db
      .ref(`economy/${targetUid}`)
      .transaction((eco: any) => ({
        ...(eco || { coins: 0, cases: 0 }),
        coins: (eco?.coins || 0) + (current.amount || 0),
        updatedAt: Date.now(),
      }));
    // P134 — notify through BOTH existing channels: the notification center
    // and the support thread the request was submitted from.
    await db.ref(`notifications/${targetUid}/deposit_${id}`).set({
      category: "system", title: "Deposit approved",
      body: `$${current.amount} has been credited to your balance.`,
      url: "/wallet", at: Date.now(), readAt: null,
    }).catch(() => {});
    await db.ref(`supportInbox/${targetUid}`).push({
      uid: targetUid, name: "InspireTrade Support", from: "support", requestId: id,
      text: `✅ Deposit request ${current.reference || id} APPROVED — $${current.amount} has been credited to your balance.`,
      at: Date.now(),
    }).catch(() => {});
  } else {''', "deposits approve branch")
s = rep(s, '''    await db.ref(`supportInbox/${targetUid}`).push({
      uid: targetUid, name: "InspireTrade Support", from: "support", requestId: id,
      text: `❌ Deposit request ${current.reference || id} REJECTED — reason: ${reason}. If you believe this is a mistake, reply here.`,
      at: Date.now(),
    }).catch(() => {});''',
'''    await db.ref(`supportInbox/${targetUid}`).push({
      uid: targetUid, name: "InspireTrade Support", from: "support", requestId: id,
      text: `❌ ${isProp ? "Purchase" : "Deposit"} request ${current.reference || id} REJECTED — reason: ${reason}. If you believe this is a mistake, reply here.`,
      at: Date.now(),
    }).catch(() => {});''', "deposits reject message kind-aware")
s = rep(s, '''    await db.ref(`notifications/${targetUid}/deposit_${id}`).set({
      category: "system", title: "Deposit rejected",
      body: reason, url: "/wallet", at: Date.now(), readAt: null,
    }).catch(() => {});''',
'''    await db.ref(`notifications/${targetUid}/deposit_${id}`).set({
      category: "system", title: isProp ? "Purchase rejected" : "Deposit rejected",
      body: reason, url: isProp ? "/dashboard" : "/wallet", at: Date.now(), readAt: null,
    }).catch(() => {});''', "deposits reject notification kind-aware")
s = rep(s, '''      transactionRef: action === "approve" ? `deposit:${id}` : null,''',
'''      transactionRef: action === "approve" && current?.kind !== "prop" ? `deposit:${id}` : null,''', "deposits claim txRef (prop sets its own)")
wr(p, s)

# ---------------- partner union — add "p2p" as a commission source ----------------
p = "api/_src/lib/partner-core.ts"
s = rd(p)
s = rep(s, 'export function commissionKey(source: "402pay" | "wallet", artifactId: string): string {',
          'export function commissionKey(source: "402pay" | "wallet" | "p2p", artifactId: string): string {', "partner-core key")
s = rep(s, 'export function commissionRowId(source: "402pay" | "wallet", artifactId: string): string {',
          'export function commissionRowId(source: "402pay" | "wallet" | "p2p", artifactId: string): string {', "partner-core rowid")
wr(p, s)
p = "api/_src/lib/partner-ledger.ts"
s = rd(p)
s = rep(s, '  source: "402pay" | "wallet";',
          '  source: "402pay" | "wallet" | "p2p";', "partner-ledger source")
s = rep(s, '  artifactId: string; // 402pay: our paymentId; wallet: order id (unique per purchase)',
          '  artifactId: string; // 402pay: our paymentId; wallet/p2p: order/request id (unique per purchase)', "partner-ledger comment")
wr(p, s)

# ---------------- deposit.ts comment rename ----------------
p = "api/_src/wallet/deposit.ts"
s = rd(p)
s = s.replace("P2P / Bank Card Transfer", "P2P Credit Card Transfer")
wr(p, s)

import subprocess
out = subprocess.run(["grep", "-rn", "Bank Card Transfer", "api/_src"], capture_output=True, text=True).stdout.strip()
print("SERVER 'Bank Card Transfer' residual:", len([x for x in out.split("\n") if x]))
