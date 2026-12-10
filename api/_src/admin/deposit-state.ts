/**
 * P144 — the deposit decision state machine (PURE — unit-tested in
 * tests/p144-p2p-deposit-state.test.ts).
 *
 * Valid transitions (the only ones the owner panel can drive):
 *   PENDING → APPROVED   (approve — credits the wallet exactly once)
 *   PENDING → REJECTED   (reject — never credits)
 *
 * An APPROVED row re-enters ONLY as a resume:
 *   - kind "prop": the challenge settlement never completed (transactionRef
 *     still null — the P141 contract), the atomic settle guard re-runs it;
 *   - plain deposit: the economy credit is idempotent by its stamp
 *     (creditAlreadyApplied), so re-running it can never double-credit.
 * Anything else is a genuine ALREADY_PROCESSED conflict.
 *
 * A status claim that could NOT converge (claim.error — RTDB throttle /
 * quota / latency) is NEVER a state conflict: the row is still PENDING and
 * the operation is retryable. The pre-P144 code collapsed this case into a
 * 409 "Request is already pending" — an infrastructure failure masquerading
 * as a state conflict (the exact production bug this phase repairs).
 */

export type DepositAction = "approve" | "reject";

export interface ClaimInput {
  /** the atomic status-claim transaction committed (this pass won) */
  committed: boolean;
  /** the claim transaction failed to converge (infra) rather than abort */
  hadError: boolean;
  /** the row as re-read after an aborted claim (null when missing) */
  row: any;
  action: DepositAction;
}

export type ClaimVerdict =
  | { kind: "proceed" }
  | { kind: "resume" }
  | { kind: "retry" }
  | { kind: "missing" }
  | { kind: "processed"; status: string };

export function interpretClaim({ committed, hadError, row, action }: ClaimInput): ClaimVerdict {
  // the claim won — the row is now APPROVED/REJECTED, this pass settles it
  if (committed) return { kind: "proceed" };
  // the transaction did not converge (throttle/quota/latency): the row kept
  // its PENDING status — retry, never a 409
  if (hadError) return { kind: "retry" };
  // aborted cleanly but the row is gone (stale panel / wrong id)
  if (!row) return { kind: "missing" };
  // aborted cleanly yet the row still reads PENDING — the SDK aborted on a
  // value race; transient, retry (the old code answered the lying 409 here)
  if (row.status === "pending") return { kind: "retry" };
  // approved + approve again = resume only for the two recoverable shapes
  const resumable = action === "approve"
    && row.status === "approved"
    && (row.kind !== "prop" || !row.transactionRef);
  return resumable ? { kind: "resume" } : { kind: "processed", status: String(row.status) };
}

/**
 * P144 — the exactly-once credit marker lives INSIDE the economy row and
 * commits atomically WITH the credit (no crash window): the economy
 * transaction stamps `credits["dep:{id}"]` in the same write that adds the
 * coins, so a repeated or resumed approval aborts on the stamp and can
 * never double-credit.
 */
export const creditStampKey = (id: string): string => `dep:${id}`;

export function creditAlreadyApplied(eco: any, id: string): boolean {
  return !!eco?.credits?.[creditStampKey(id)];
}
