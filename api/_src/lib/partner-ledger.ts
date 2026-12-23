/**
 * PHASE 101 — partner ledger WRITE layer (Admin-SDK RTDB operations).
 * Complements the pure partner-core.ts: every financial move is a
 * single-path transaction with a status guard so concurrent settlements,
 * webhook replays and double withdrawals can never double-credit or
 * over-withdraw. Rows are never deleted — status flips only.
 *
 * RTDB layout:
 *   partners/{uid} = { name, country, status, channels[], description,
 *                      appliedAt, reviewedAt, rejectionReason?, allowReapply?,
 *                      counters: { clicks, registered, purchases },
 *                      balances: { pending, available, paid, reversed } }
 *   partnerCommissions/{rowId} = { key, partnerUid, customerUid, source,
 *                      artifactId, paymentId?, reference?, providerPaymentId?,
 *                      kind, priceUsd, pct, amountUsd, currency: "USD",
 *                      status, createdAt, settledAt, reversedAt? }
 *   partnerWithdrawals/{uid}/{id} = { amount, method, methodLabel, details,
 *                      status: pending|paid|rejected, at, reviewedAt? }
 *   ledger — complete audit trail (existing logLedger)
 */
import { rtdb, logLedger } from "./firebase.ts";
import {
  applyCommissionTransition, commissionRowId, computeCommission,
  commissionShouldPromote, shouldCreateCommission,
} from "./partner-core.ts";

/** Settlement hook — called from the verified purchase paths ONLY.
 *  P120 — accepts an injected db handle so the behavioral tests can drive the
 *  REAL credit logic (the production call passes nothing and uses rtdb()). */
export async function creditPartnerCommission(args: {
  source: "402pay" | "wallet" | "p2p";
  artifactId: string; // 402pay: our paymentId; wallet/p2p: order/request id (unique per purchase)
  customerUid: string;
  priceUsd: number;
  kind: string | null | undefined;
  paymentId?: string | null;
  reference?: string | null;
  providerPaymentId?: string | null;
  orderRowId?: string | null;
  /** P222 (owner PART 1 HOLAT B) — the checkout promo code's partner: used
   *  ONLY when the buyer has NO referral attribution (the link partner always
   *  wins the priority rule; one commission per order, never two). */
  promoPartnerUid?: string | null;
}, dbOverride?: any): Promise<{ created: boolean; reason?: string }> {
  const db = dbOverride ?? rtdb();
  const refNode = (await db.ref(`referrals/${args.customerUid}`).get()).val() as any;
  const referrerUid = refNode?.referredBy ? String(refNode.referredBy) : null;
  const partner = referrerUid ? (await db.ref(`partners/${referrerUid}`).get()).val() as any : null;
  // P222 — resolve the checkout promo partner ONLY when no link attribution
  // exists (a promotion can never out-priority or duplicate a referral link)
  const promoPartnerUid = !referrerUid && args.promoPartnerUid && args.promoPartnerUid !== args.customerUid
    ? String(args.promoPartnerUid) : null;
  const promoPartner = promoPartnerUid ? (await db.ref(`partners/${promoPartnerUid}`).get()).val() as any : null;
  const decision = shouldCreateCommission({
    referrerUid,
    referrerStatus: partner?.status ?? null,
    customerUid: args.customerUid,
    priceUsd: args.priceUsd,
    kind: args.kind,
    promoPartnerUid,
    promoPartnerStatus: promoPartner?.status ?? null,
  });
  if (!decision.create) return { created: false, reason: decision.reason };
  // P222 — the commission lands on the RESOLVED partner (referral or promo)
  const commissionPartnerUid = decision.partnerUid;

  const rowId = commissionRowId(args.source, args.artifactId);
  const rowRef = db.ref(`partnerCommissions/${rowId}`);
  const now = Date.now();
  const { pct, amountUsd } = decision;
  const token = `${now}-${Math.floor(Math.random() * 1e9)}`;

  // Set-once create: a transaction against the DETERMINISTIC row id means a
  // repeated webhook delivery / concurrent rail can never make a second row.
  const createTx = await rowRef.transaction((cur: any) => {
    if (cur) return cur; // exists — idempotent no-op (token differs below)
    return {
      key: `${args.source}:${args.artifactId}`,
      partnerUid: commissionPartnerUid,
      customerUid: args.customerUid,
      source: args.source,
      artifactId: String(args.artifactId),
      paymentId: args.paymentId ?? null,
      reference: args.reference ?? null,
      providerPaymentId: args.providerPaymentId ?? null,
      orderRowId: args.orderRowId ?? null,
      kind: args.kind ?? null,
      attribution: decision.attribution, // P222 — "referral" | "promo-code"
      priceUsd: Math.round(Number(args.priceUsd) * 100) / 100,
      pct,
      amountUsd,
      currency: "USD",
      status: "pending",
      createdAt: now,
      settledAt: now,
      token,
    };
  });
  const after = createTx?.snapshot?.val?.() || null;
  if (!createTx.committed || after?.token !== token) {
    return { created: false, reason: "duplicate-commission" }; // someone else created it first
  }

  // Credit the partner's pending balance (single-path transaction; a failure
  // here leaves the auditable row above with status pending — the owner can
  // release it manually; nothing is ever lost silently).
  // P120 — never return undefined (the firebase-admin gotcha documented in
  // firebase.ts): a fresh instance's locally-null speculative pass must yield
  // a VALUE so the server round happens. The impossible-negative branch now
  // returns the unchanged value → honest server-round abort, ledgered as
  // balance-missing.
  const balTx = await db.ref(`partners/${commissionPartnerUid}/balances`).transaction((cur: any) => {
    const b = { pending: 0, available: 0, paid: 0, reversed: 0, ...(cur || {}) };
    const next = Math.round((b.pending + amountUsd) * 100) / 100;
    if (!(next >= amountUsd - 1e-9)) return cur ?? b; // unchanged-value → honest abort (balances can never go negative)
    return { ...b, pending: next };
  });
  await db.ref(`partners/${commissionPartnerUid}/counters/purchases`).transaction((cur: any) => (Number(cur) || 0) + 1);
  await logLedger({
    type: "partner_commission", partnerUid: commissionPartnerUid, customerUid: args.customerUid,
    source: args.source, artifactId: String(args.artifactId), priceUsd: Math.round(Number(args.priceUsd) * 100) / 100,
    pct, amountUsd, rowId, status: balTx.committed ? "pending" : "balance-missing",
  });
  return { created: true };
}

/** Lazy promotion of a partner's pending commissions to available (72h). */
export async function promotePartnerPending(uid: string): Promise<void> {
  const db = rtdb();
  const snap = await db.ref("partnerCommissions").orderByChild("partnerUid").equalTo(uid).get().catch(() => null);
  const rows = (snap?.val() || {}) as Record<string, any>;
  for (const [rowId, row] of Object.entries(rows)) {
    if (!commissionShouldPromote(String(row?.status), Number(row?.settledAt))) continue;
    const token = `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
    const tx = await db.ref(`partnerCommissions/${rowId}`).transaction((cur: any) => {
      if (!cur || cur.status !== "pending") return cur; // lost the race — no-op
      return { ...cur, status: "available", promotedAt: Date.now(), promoteToken: token };
    });
    const after = tx?.snapshot?.val?.() || null;
    if (!tx.committed || after?.promoteToken !== token) continue;
    const balTx = await db.ref(`partners/${uid}/balances`).transaction((cur: any) => {
      const b = { pending: 0, available: 0, paid: 0, reversed: 0, ...(cur || {}) };
      const moved = applyCommissionTransition(b, "pending", "available", Number(row.amountUsd));
      // P120 — never undefined: the unchanged-value return still forces the
      // server round (a locally-null speculative pass with the P119 gotcha
      // would otherwise abort instantly and the promotion would silently stall)
      return moved ?? cur ?? b;
    });
    if (balTx.committed) {
      await logLedger({ type: "partner_commission_available", partnerUid: uid, rowId, amountUsd: row.amountUsd });
    }
  }
}

/**
 * Owner reversal (refund/cancel/abuse): flips an unpaid commission to
 * reversed and moves the money back from pending/available exactly once.
 * A PAID commission refuses reversal (money already sent — record-only).
 */export async function reversePartnerCommission(rowId: string, reason: string, dbOverride?: any): Promise<{ ok: boolean; error?: string }> {
  const db = dbOverride ?? rtdb();
  const rowRef = db.ref(`partnerCommissions/${rowId}`);
  const token = `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
  const tx = await rowRef.transaction((cur: any) => {
    if (!cur) return cur; // unknown row — abort below
    if (cur.status === "paid" || cur.status === "reversed") return; // refuse — abort below
    return { ...cur, status: "reversed", reversedAt: Date.now(), reverseReason: String(reason || "").slice(0, 300), reverseToken: token };
  });
  const after = tx?.snapshot?.val?.() || null;
  if (!tx.committed || after?.reverseToken !== token) {
    return { ok: false, error: after?.status === "paid" ? "ALREADY_PAID" : "NOT_REVERSIBLE" };
  }
  const row = after;
  const from = row.createdAt && (row as any).promotedAt ? "available" : "pending";
  const balTx = await db.ref(`partners/${row.partnerUid}/balances`).transaction((cur: any) => {
    const b = { pending: 0, available: 0, paid: 0, reversed: 0, ...(cur || {}) };
    const moved = applyCommissionTransition(b, from as any, "reversed", Number(row.amountUsd));
    // P120 — never undefined (the P119 gotcha): a locally-null speculative
    // pass used to abort instantly and the reversal flipped the ROW while the
    // MONEY stayed in pending. The unchanged-value return forces the server
    // round; an impossible move aborts honestly there and is ledgered below.
    return moved ?? cur ?? b;
  });
  await logLedger({
    type: "partner_commission_reversed", partnerUid: row.partnerUid, rowId,
    amountUsd: row.amountUsd, from, reason: String(reason || "").slice(0, 300),
    balanceCommitted: balTx.committed,
  });
  return { ok: true };
}

/** Owner manual release: pending → available ( dispute window bypass). */
export async function releasePartnerCommission(rowId: string): Promise<{ ok: boolean; error?: string }> {
  const db = rtdb();
  const rowRef = db.ref(`partnerCommissions/${rowId}`);
  const token = `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
  const tx = await rowRef.transaction((cur: any) => {
    if (!cur || cur.status !== "pending") return cur;
    return { ...cur, status: "available", promotedAt: Date.now(), promoteToken: token, releasedByOwner: true };
  });
  const after = tx?.snapshot?.val?.() || null;
  if (!tx.committed || after?.promoteToken !== token) return { ok: false, error: "NOT_PENDING" };
  const balTx = await db.ref(`partners/${after.partnerUid}/balances`).transaction((cur: any) => {
    const b = { pending: 0, available: 0, paid: 0, reversed: 0, ...(cur || {}) };
    const moved = applyCommissionTransition(b, "pending", "available", Number(after.amountUsd));
    return moved ?? cur ?? b; // P120 — never undefined (see reverse/promote)
  });
  await logLedger({ type: "partner_commission_released", partnerUid: after.partnerUid, rowId, amountUsd: after.amountUsd, balanceCommitted: balTx.committed });
  return { ok: true };
}

export { computeCommission };
