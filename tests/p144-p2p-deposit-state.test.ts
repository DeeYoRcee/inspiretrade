/**
 * P144 — P2P deposit Approve/Reject state-conflict forensic fix.
 *
 * Root cause (production): the status-claim transaction has THREE outcomes,
 * but the pre-P144 handler collapsed two of them into one misleading 409:
 *   - a non-converged claim (claim.error — RTDB throttle/quota/latency) was
 *     treated like a genuine abort; the handler re-read the row, saw it
 *     STILL PENDING, and answered 409 "Request is already pending" (title
 *     "Request already processed") — an infrastructure failure disguised as
 *     a state conflict. Exactly the two errors on the owner's screenshot.
 *   - a mid-flight credit failure left the row APPROVED but UNCREDITED with
 *     no resume path for plain deposits (only props were resumable) — a
 *     failed operation silently becoming a completed one.
 *
 * Repairs (tested here):
 *   1. PENDING → APPROVED / PENDING → REJECTED — the only first-pass moves;
 *   2. repeated Approve / Approve-after-Reject / Reject-after-Approve are
 *      genuine 409 ALREADY_PROCESSED conflicts with ACCURATE messages;
 *   3. a claim that could not converge is a retryable 503
 *      CLAIM_RETRY_EXHAUSTED — the row stays PENDING, never "already pending";
 *   4. the wallet credit is exactly-once via an idempotency stamp that
 *      commits INSIDE the same economy transaction (no crash window);
 *   5. a non-converged credit is a retryable 503 CREDIT_RETRY_EXHAUSTED —
 *      the row stays approved-but-uncredited and resumable;
 *   6. rejection never touches the wallet (no economy write in that branch);
 *   7. duplicate frontend requests converge on the same single credit.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { interpretClaim, creditAlreadyApplied, creditStampKey } from "../api/_src/admin/deposit-state.ts";

const read = (p: string): string => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");

test("P144 §1+§2 — PENDING → APPROVED and PENDING → REJECTED are the only first-pass moves", () => {
  assert.deepEqual(interpretClaim({ committed: true, hadError: false, row: null, action: "approve" }), { kind: "proceed" });
  assert.deepEqual(interpretClaim({ committed: true, hadError: false, row: null, action: "reject" }), { kind: "proceed" });
});

test("P144 §3 — repeated Approve resumes (stamp-guarded), never double-credits", () => {
  // claim aborted cleanly; the row is APPROVED; plain deposits resume
  assert.deepEqual(
    interpretClaim({ committed: false, hadError: false, row: { status: "approved", kind: null, transactionRef: "deposit:x" }, action: "approve" }),
    { kind: "resume" },
  );
  // ...and the idempotency stamp makes the re-run a no-op credit
  const eco = { coins: 150, credits: { [creditStampKey("x")]: { amount: 150, at: 1, by: "o" } } };
  assert.equal(creditAlreadyApplied(eco, "x"), true, "the stamp sees the earlier credit");
  assert.equal(creditAlreadyApplied({ coins: 0 }, "x"), false, "fresh row is creditable");
});

test("P144 §4 — repeated Reject is a genuine conflict with an accurate message", () => {
  assert.deepEqual(
    interpretClaim({ committed: false, hadError: false, row: { status: "rejected" }, action: "reject" }),
    { kind: "processed", status: "rejected" },
  );
});

test("P144 §5 — Approve after Reject never resurrects the row", () => {
  assert.deepEqual(
    interpretClaim({ committed: false, hadError: false, row: { status: "rejected", kind: null }, action: "approve" }),
    { kind: "processed", status: "rejected" },
  );
});

test("P144 §6 — Reject after Approve never re-processes", () => {
  assert.deepEqual(
    interpretClaim({ committed: false, hadError: false, row: { status: "approved", kind: null, transactionRef: "deposit:x" }, action: "reject" }),
    { kind: "processed", status: "approved" },
  );
  // and a prop row whose settlement DID complete is a dead conflict too
  assert.deepEqual(
    interpretClaim({ committed: false, hadError: false, row: { status: "approved", kind: "prop", transactionRef: "prop:a1" }, action: "approve" }),
    { kind: "processed", status: "approved" },
  );
});

test("P144 §7 — duplicate frontend requests: the loser converges (resume/conflict), no second credit", () => {
  // two near-simultaneous clicks: pass A committed (PENDING→APPROVED);
  // pass B aborted cleanly on the now-approved row → resume path → the
  // economy stamp turns its re-credit into a no-op
  assert.deepEqual(
    interpretClaim({ committed: false, hadError: false, row: { status: "approved", kind: null, transactionRef: "deposit:x" }, action: "approve" }),
    { kind: "resume" },
  );
  // reject duplicates: pass B reads the row already REJECTED by pass A
  assert.deepEqual(
    interpretClaim({ committed: false, hadError: false, row: { status: "rejected" }, action: "reject" }),
    { kind: "processed", status: "rejected" },
  );
});

test("P144 §8 — a claim that failed to converge (throttle/quota) is RETRYABLE, never 'already pending'", () => {
  // the row STILL reads pending after a non-converged claim
  assert.deepEqual(
    interpretClaim({ committed: false, hadError: true, row: { status: "pending" }, action: "approve" }),
    { kind: "retry" },
  );
  assert.deepEqual(
    interpretClaim({ committed: false, hadError: true, row: null, action: "reject" }),
    { kind: "retry" },
  );
  // a clean abort on a row that still reads pending (value race) retries too
  assert.deepEqual(
    interpretClaim({ committed: false, hadError: false, row: { status: "pending" }, action: "reject" }),
    { kind: "retry" },
  );
  // and a vanished row is reported as missing — not as "already processed"
  assert.deepEqual(
    interpretClaim({ committed: false, hadError: false, row: null, action: "approve" }),
    { kind: "missing" },
  );
});

test("P144 §9 — exactly-once credit: the stamp commits INSIDE the economy transaction", () => {
  const s = read("../api/_src/admin/deposits.ts");
  assert.ok(s.includes("if (eco?.credits?.[stampKey]) return undefined; // already credited — safe no-op"), "the stamp guard aborts a repeat");
  assert.ok(s.includes("credits: { ...(eco?.credits || {}), [stampKey]:"), "the stamp writes atomically WITH the coins");
  assert.ok(s.includes("coins: (eco?.coins || 0) + (current.amount || 0)"), "the credit expression is intact");
  assert.equal((s.match(/economy\//g) || []).length, 1, "the ONLY balance write is the guarded approve-credit");
  assert.ok(s.includes("stage=credit-idempotent"), "a resumed pass that finds the stamp logs a no-op, not a second credit");
  assert.ok(s.includes("CREDIT_RETRY_EXHAUSTED"), "a non-converged credit surfaces a retryable 503 — never a fake success");
});

test("P144 §10 — rejection NEVER credits: no economy write outside the approve branch", () => {
  const s = read("../api/_src/admin/deposits.ts");
  const coinsAt = s.indexOf("coins: (eco?.coins || 0) + (current.amount || 0)");
  const isPropAt = s.indexOf("const isProp = current.kind === \"prop\";");
  const rejectAt = s.indexOf("// Reject — the claim winner only; the wallet is NEVER touched here.");
  assert.ok(isPropAt > 0 && coinsAt > isPropAt, "the credit sits in the approve branch (after the prop split)");
  assert.ok(rejectAt > coinsAt, "the reject branch follows the credit");
  assert.ok(!s.slice(rejectAt).includes("economy/"), "the reject branch contains no balance write");
  assert.ok(s.includes("REASON_REQUIRED"), "a rejection still requires a reason");
});

test("P144 §11 — handler wiring: state machine, retryable codes, honest conflict messages", () => {
  const s = read("../api/_src/admin/deposits.ts");
  assert.ok(s.includes("interpretClaim({ committed: claim.committed, hadError: !!claim.error, row: current, action"), "the verdict comes from the pure module");
  assert.ok(s.includes("CLAIM_RETRY_EXHAUSTED") && s.includes("untouched and still pending"), "non-convergence → retryable 503 (row untouched, still pending)");
  assert.ok(!s.includes('cur?.status || "processed"'), "the lying re-read fallback (which produced 'already pending') is GONE");
  assert.ok(s.includes("`Request is already ${verdict.status}`"), "conflicts state the REAL status (approved/rejected)");
  assert.ok(s.includes("Request not found"), "missing rows say so");
  assert.ok(s.includes("stage=claim-error") && s.includes("stage=credit-error"), "infra failures are LOGGED with their detail");
  assert.ok(s.includes("cur.status !== \"pending\"") && s.includes("P138 fix"), "the P84/P138 claim contract is intact");
  assert.ok(s.includes("settlementStartedAt") && s.includes("createAccount(targetUid, ch.label || \"CHALLENGE\""), "prop settlement untouched (P141)");
  assert.ok(s.includes("current = claim.snapshot.val();"), "the committed snapshot still feeds the settlement");
  const a = read("../client/src/pages/AdminPage.tsx");
  assert.ok(a.includes("CLAIM_RETRY_EXHAUSTED: t(\"errRetryShortly\")") && a.includes("CREDIT_RETRY_EXHAUSTED: t(\"errRetryShortly\")"), "both retry codes map to the retry toast");
  const l = read("../client/src/lib/language-context.tsx");
  assert.equal((l.match(/errRetryShortly:/g) || []).length, 3, "errRetryShortly in en/ru/uz (same set as the other err* keys)");
  const b = read("../api/admin.js");
  assert.ok(b.includes("CLAIM_RETRY_EXHAUSTED") && b.includes("creditStampKey"), "P144 IS in the deployed bundle");
});

test("P144 §12 — separation: the pure P2P deposit path never imports prop settlement", () => {
  const ds = read("../api/_src/admin/deposit-state.ts");
  for (const gone of ["createAccount", "propXpForSize", "creditPartnerCommission", "payouts", "withdraw", "402pay"]) {
    assert.ok(!ds.includes(gone), `deposit-state stays free of ${gone}`);
  }
  assert.ok(ds.includes("PENDING → APPROVED"), "the state machine documents the valid transitions");
});
