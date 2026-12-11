/**
 * P150 — the WITHDRAWAL decision state machine (PURE — unit-tested in
 * tests/p150-withdrawal-forensics.test.ts). The P144 deposit machine,
 * adapted to the withdrawal row's own shape — do not unify blindly:
 *
 * Claimable states: pending | processing (P92 — legacy rows the panel still
 * surfaces buttons for). Target states: paid | rejected.
 *
 * Valid transitions (the only ones the owner panel can drive):
 *   PENDING    → PAID     (approve — records the payout; NO balance write:
 *                          the balance was debited at request time,
 *                          deduct-at-request, wallet/withdraw.ts)
 *   PENDING    → REJECTED (reject — refunds the reserved amount exactly once)
 *   PROCESSING → PAID | REJECTED (legacy rows stay claimable, P92)
 *
 * A PAID/REJECTED row re-enters ONLY as a resume: the settlement that
 * follows the claim (public payout record / refund) may never have landed
 * if the invocation died between the claim and the settle — the refund is
 * guarded by its exactly-once stamp (refunds["wd:{id}"], mirror of the
 * P144 credit stamp) and the public aggregate by paidIds, so re-running
 * the settlement can never double-pay or double-refund.
 *
 * A status claim that could NOT converge (claim.error — RTDB throttle /
 * quota / latency) is NEVER a state conflict: the row is still claimable
 * and the operation is retryable. A CLEAN abort (committed:false, no error)
 * on a row that still reads claimable is the P147 cold-cache signature and
 * MUST retry too. The pre-P150 code collapsed both into a lying 409
 * "already processed" while the row sat PENDING — the exact production
 * failure this phase repairs.
 */

export type WithdrawalAction = "paid" | "rejected";

export interface WithdrawalClaimInput {
  /** the atomic status-claim transaction committed (this pass won) */
  committed: boolean;
  /** the claim transaction failed to converge (infra) rather than abort */
  hadError: boolean;
  /** the row as re-read after an aborted claim (null when missing) */
  row: any;
  action: WithdrawalAction;
}

export type WithdrawalClaimVerdict =
  | { kind: "proceed" }
  | { kind: "resume" }
  | { kind: "retry" }
  | { kind: "missing" }
  | { kind: "processed"; status: string };

export function interpretWithdrawalClaim({ committed, hadError, row, action }: WithdrawalClaimInput): WithdrawalClaimVerdict {
  // the claim won — the row is now PAID/REJECTED, this pass settles it
  if (committed) return { kind: "proceed" };
  // the transaction did not converge (throttle/quota/latency): the row kept
  // its claimable status — retry, never a 409
  if (hadError) return { kind: "retry" };
  // aborted cleanly but the row is gone (stale panel / wrong id)
  if (!row) return { kind: "missing" };
  // aborted cleanly yet the row still reads claimable — the SDK aborted on
  // the local cache (cold instance) or a value race; transient, retry
  if (row.status === "pending" || row.status === "processing") return { kind: "retry" };
  // already in the TARGET state — a settlement (refund / payout record)
  // may be unfinished; completing it is guarded and exactly-once
  if (row.status === action) return { kind: "resume" };
  // paid↔rejected cross-conflict — a genuine conflict, reported truthfully
  return { kind: "processed", status: String(row.status) };
}

/**
 * P150 — the exactly-once refund marker lives INSIDE the economy row and
 * commits atomically WITH the refund (no crash window): the economy
 * transaction stamps `refunds["wd:{id}"]` in the same write that adds the
 * coins, so a repeated or resumed rejection aborts on the stamp and can
 * never double-refund. (Mirror of the P144 deposit credit stamp.)
 */
export const refundStampKey = (id: string): string => `wd:${id}`;

export function refundAlreadyApplied(eco: any, id: string): boolean {
  return !!eco?.refunds?.[refundStampKey(id)];
}
