/**
 * P150 — WITHDRAWAL APPROVE/REJECT forensic repair. The P147 deposit proof
 * (cold-instance transaction abort → the lying 409) applied to and adapted
 * for withdrawals: listen-first pre-read, unified retry, honest verdicts,
 * resumable settlement, exactly-once refund stamp. The P139/P140/P148
 * contract pins are re-asserted so nothing silently regressed.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  interpretWithdrawalClaim, refundStampKey, refundAlreadyApplied,
} from "../api/_src/admin/withdraw-state.ts";

const read = (p: string): string => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");

test("P150 §1 — the pure verdict table: every claim outcome routes honestly", () => {
  const row = { status: "pending" };
  assert.deepEqual(interpretWithdrawalClaim({ committed: true, hadError: false, row: null, action: "paid" }), { kind: "proceed" });
  assert.deepEqual(interpretWithdrawalClaim({ committed: false, hadError: true, row, action: "rejected" }), { kind: "retry" });
  assert.deepEqual(interpretWithdrawalClaim({ committed: false, hadError: false, row: null, action: "paid" }), { kind: "missing" });
  // clean abort while still claimable = the P147 cold-cache signature → retry
  assert.deepEqual(interpretWithdrawalClaim({ committed: false, hadError: false, row, action: "paid" }), { kind: "retry" });
  assert.deepEqual(interpretWithdrawalClaim({ committed: false, hadError: false, row: { status: "processing" }, action: "rejected" }), { kind: "retry" });
  // already in the target state = resumable settlement, never a lying 409
  assert.deepEqual(interpretWithdrawalClaim({ committed: false, hadError: false, row: { status: "rejected" }, action: "rejected" }), { kind: "resume" });
  assert.deepEqual(interpretWithdrawalClaim({ committed: false, hadError: false, row: { status: "paid" }, action: "paid" }), { kind: "resume" });
  // genuine cross-conflicts are reported truthfully
  assert.deepEqual(interpretWithdrawalClaim({ committed: false, hadError: false, row: { status: "paid" }, action: "rejected" }), { kind: "processed", status: "paid" });
  assert.deepEqual(interpretWithdrawalClaim({ committed: false, hadError: false, row: { status: "rejected" }, action: "paid" }), { kind: "processed", status: "rejected" });
});

test("P150 §2 — exactly-once refund stamp: repeated/resumed rejections cannot double-refund", () => {
  const eco = { coins: 100, refunds: { [refundStampKey("w9")]: { amount: 25, at: 1 } } };
  assert.equal(refundAlreadyApplied(eco, "w9"), true, "the stamp aborts the refund transaction");
  assert.equal(refundAlreadyApplied({ coins: 100 }, "w9"), false, "an unstamped row refunds exactly once");
  assert.equal(refundStampKey("w9"), "wd:w9", "mirror of the P144 dep:{id} credit stamp");
});

test("P150 §3 — the handler carries the full P147 repair (adapted, not copied)", () => {
  const s = read("../api/_src/admin/withdrawals.ts");
  assert.ok(s.includes("LISTEN-FIRST"), "listen-first pre-read documented + implemented");
  assert.ok(s.includes('requestRef.on("value", onValue, onCancel)'), "a short-lived server-confirmed listener guards the claim");
  assert.ok(s.includes('requestRef.off("value")'), "the listener is torn down (error + verdict paths)");
  assert.ok(s.includes("while (!claim.committed && attempts < 3) {"), "clean aborts AND errors retry (unified loop)");
  assert.ok(s.includes("if (midVerdict.kind !== \"retry\") break;"), "no blind retry — every attempt re-reads and defers to the verdict table");
  assert.ok(s.includes("interpretWithdrawalClaim"), "the P150 state machine drives the exits");
  assert.ok(s.includes("stage=claim-cb") && s.includes("curNull"), "callback-input forensics on every evaluation");
  assert.ok(s.includes("applyLocally:false"), "applyLocally:false like deposits since P145");
  assert.ok(s.includes("CLAIM_RETRY_EXHAUSTED") && s.includes("REFUND_RETRY_EXHAUSTED"), "retryable 503s, honest reasons");
});

test("P150 §4 — resumable settlement: unfinished settle completes, settled rows short-circuit", () => {
  const s = read("../api/_src/admin/withdrawals.ts");
  assert.ok(s.includes("stage=resume"), "a target-state row re-enters as a resume");
  assert.ok(s.includes("settledAt"), "the settlement marker is written after the settle");
  assert.ok(s.includes("stage=resume-complete"), "a fully settled row answers an honest ok without re-running the channels");
  const ui = read("../client/src/pages/AdminPage.tsx");
  assert.ok(ui.includes("!w.settledAt"), "the panel offers Retry settlement for unsettled rows");
  assert.ok(ui.includes("actingWd"), "per-row acting state: the clicked row spins, duplicates are blocked");
  assert.ok(ui.includes("REFUND_RETRY_EXHAUSTED"), "the refund 503 maps to a retryable toast");
});

test("P150 §5 — financial safety: semantics and statuses unchanged (P139/P140/P148 pins re-asserted)", () => {
  const s = read("../api/_src/admin/withdrawals.ts");
  // the P139 contract (verbatim pins — not weakened):
  assert.ok(s.includes('action === "rejected" && reason.length < 3'), "reject still requires a reason");
  assert.ok(s.includes("payoutRef: action === \"paid\" && payoutRef ? payoutRef : null"), "the optional payout reference is preserved");
  assert.equal((s.match(/economy\//g) || []).length, 1, "the ONLY balance write remains the rejected-refund");
  assert.ok(s.includes('if (action === "rejected") {'), "the refund sits inside the rejected branch only");
  assert.ok(s.includes('!["pending", "processing"].includes(cur.status)'), "the atomic pending/processing claim is intact");
  assert.ok(s.includes("applyPayoutToStats(cur, id"), "the P148 exactly-once payout record is intact");
  assert.ok(s.includes("publicStats/payouts"), "the payout aggregate path is unchanged");
  assert.ok(s.includes("notifications/${targetUid}/withdraw_${id}") && s.includes("supportInbox/${targetUid}`).push"), "both user channels unchanged");
  assert.ok(s.includes("withdraw_paid") && s.includes("withdraw_rejected"), "ledger types unchanged");
  // the withdraw-request side is untouched (deduct-at-request, $10 minimum):
  const wreq = read("../api/_src/wallet/withdraw.ts");
  assert.ok(wreq.includes("MIN_WITHDRAW = 10") && wreq.includes("decrementAmount"), "deduct-at-request + $10 minimum unchanged");
  // the P147 deposit flow is NOT regressed by this phase:
  const d = read("../api/_src/admin/deposits.ts");
  assert.ok(d.includes('requestRef.on("value", onValue, onCancel)'), "the deposit listen-first repair stays as shipped");
});

test("P150 §6 — P140 forensics kept: stage logs, no sensitive fields", () => {
  const s = read("../api/_src/admin/withdrawals.ts");
  for (const st of ["received", "claimed", "done"]) assert.ok(s.includes(`[admin.withdrawals] stage=${st}`), `stage=${st} kept`);
  assert.ok(!s.includes("cardNumber") && !s.includes("details.slice"), "no PII in the stage logs");
});
