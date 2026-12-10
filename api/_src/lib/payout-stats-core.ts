/**
 * P148 — LIVE PAYOUT COUNTER core (PURE — unit-tested in
 * tests/p148-payout-counter.test.ts; shared by the withdrawals settle flow
 * and the public /api/payout-stats endpoint so every consumer derives the
 * numbers from the exact same functions).
 *
 * DATA SOURCE — the authoritative completed payout records in RTDB:
 *   withdrawals/{uid}/{id} with status === "paid"
 * That is the EXISTING financial workflow's terminal success state: the
 * owner marks a request "paid" only after the money actually left (the
 * coins were reserved at request time — deduct-at-request model, see
 * api/_src/wallet/withdraw.ts). PENDING / PROCESSING / REJECTED / FAILED
 * rows NEVER count; the prop-account payout queue (owner ?action=payouts)
 * credits INTERNAL site balance and is therefore NOT an external payout —
 * it is intentionally excluded from this public statistic.
 *
 * EXACTLY-ONCE — a single transactionally protected aggregate node:
 *   publicStats/payouts = { totalPaidUsdCents, successfulCount, updatedAt,
 *                           paidIds: { [withdrawalId]: amountCents } }
 * The paidIds marker lives INSIDE the same atomic node, so the RTDB
 * transaction that increments the totals and the marker that prevents a
 * second increment commit together. Two concurrent processors of the same
 * withdrawal: the loser of the status claim never reaches the increment
 * (409), and even a duplicate run aborts inside the transaction (its
 * callback re-runs on the committed server value, sees the marker, and
 * returns undefined → no write). Cents are stored as integers — no float
 * drift in a financial statistic.
 *
 * PRIVACY — publicView() strips paidIds and every row-level field: the
 * public surface carries ONLY aggregate totals.
 */

/** the withdrawals workflow's terminal success state (the only counted one) */
export const COMPLETED_PAYOUT_STATUS = "paid";

export interface PayoutStatsNode {
  /** integer cents — never a float */
  totalPaidUsdCents: number;
  successfulCount: number;
  updatedAt: number | null;
  /** exactly-once markers: withdrawal id → counted amount in cents */
  paidIds?: Record<string, number>;
}

/** a withdrawal row counts ONLY when the workflow confirmed it actually paid */
export function isCompletedPayout(row: any): boolean {
  if (!row || row.status !== COMPLETED_PAYOUT_STATUS) return false;
  const amount = Number(row.amount);
  return Number.isFinite(amount) && amount > 0;
}

export function payoutAmountCents(row: any): number {
  return Math.round(Number(row.amount) * 100);
}

/**
 * The transaction callback used by the settle flow. Returns the new node to
 * commit, or undefined to ABORT (the payout was already counted — the RTDB
 * transaction machinery re-runs this on server mismatches, so a concurrent
 * duplicate sees the marker and lands here).
 */
export function applyPayoutToStats(cur: PayoutStatsNode | null, id: string, amountCents: number): PayoutStatsNode | undefined {
  if (!Number.isFinite(amountCents) || amountCents <= 0) return undefined; // never count a zero/garbage payout
  const c: PayoutStatsNode = cur || { totalPaidUsdCents: 0, successfulCount: 0, updatedAt: null };
  if (c.paidIds && c.paidIds[id] !== undefined) return undefined; // already counted — exactly once
  return {
    totalPaidUsdCents: (c.totalPaidUsdCents || 0) + amountCents,
    successfulCount: (c.successfulCount || 0) + 1,
    updatedAt: Date.now(),
    paidIds: { ...(c.paidIds || {}), [id]: amountCents },
  };
}

/** one-time derivation of the initial totals from historical paid records */
export function seedStatsFromWithdrawals(all: Record<string, Record<string, any>> | null): PayoutStatsNode {
  const node: PayoutStatsNode = { totalPaidUsdCents: 0, successfulCount: 0, updatedAt: Date.now(), paidIds: {} };
  for (const requests of Object.values(all || {})) {
    for (const [id, row] of Object.entries(requests || {})) {
      if (!isCompletedPayout(row)) continue;
      const cents = payoutAmountCents(row);
      node.totalPaidUsdCents += cents;
      node.successfulCount += 1;
      node.paidIds![id] = cents; // historical rows get markers too — replay-safe
    }
  }
  return node;
}

/** seed transaction callback: commit only when the node is still missing */
export function applySeedToStats(cur: PayoutStatsNode | null, seed: PayoutStatsNode): PayoutStatsNode | undefined {
  return cur ? undefined : seed;
}

/** the ONLY shape that leaves the server — aggregates, zero private data */
export function publicView(node: PayoutStatsNode | null) {
  return {
    ok: true,
    totalPaidUsd: Math.round(node?.totalPaidUsdCents || 0) / 100,
    successfulCount: node?.successfulCount || 0,
    updatedAt: node?.updatedAt ?? null,
  };
}
