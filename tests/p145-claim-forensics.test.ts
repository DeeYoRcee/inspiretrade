/**
 * P145 — status-claim failure forensics + serverless hardening.
 *
 * Production evidence: the P144 retryable 503 fired on a genuinely PENDING
 * P2P row ("Database briefly throttled — the request is still pending." /
 * "The database did not confirm the status claim — the request is still
 * pending."), rows stayed PENDING, while the Firestore quota banner showed
 * no NEW entries (latest 12:37:54) — so the failure class is the RTDB
 * transaction path itself, NOT Firestore. The owner requires the ORIGINAL
 * database error (code/message/stack) captured verbatim, the transaction
 * hardened for serverless, and no generic "throttled" substitution unless
 * the original error confirms throttling.
 *
 * Repairs pinned here:
 *  1. an authoritative PRE-READ runs before the claim: it proves the exact
 *     RTDB path resolves (rowFound + statusBefore logged) and WARMS the
 *     realtime socket — a Vercel instance that sat idle holds a dead
 *     websocket, and the claim's first fetch used to race that reconnect;
 *  2. the claim transaction runs with applyLocally:false — its callback
 *     only ever evaluates the TRUE server value (no stale-estimate aborts);
 *  3. up to 3 claim attempts with 900ms/1800ms backoff on genuine errors;
 *  4. the final 503 carries the ORIGINAL database error verbatim
 *     (code + message in the response body; code + message + stack-head in
 *     the stage logs) — "Original database error: <code>: <message>";
 *  5. stage logs now record attempt count, committed flag, statusBefore/
 *     statusAfter, and (at done) credited + ledgerLogged — the evidence set
 *     the owner asked for on every operation;
 *  6. the exactly-once economy stamp, the resumable states and the
 *     rejection-never-credits guarantees from P144 are untouched.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { interpretClaim } from "../api/_src/admin/deposit-state.ts";

const read = (p: string): string => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");

test("P145 §1 (P147-refreshed) — authoritative pre-read: listen-first path evidence", () => {
  const s = read("../api/_src/admin/deposits.ts");
  assert.ok(s.includes('const claimPath = `depositRequests/${targetUid}/${id}`;'), "the exact RTDB path is built once and logged");
  assert.ok(s.includes('stage=pre-read') && s.includes("rowFound") && s.includes("statusBefore"), "pre-read logs rowFound + statusBefore (path + status evidence)");
  assert.ok(s.includes('stage=pre-read-error'), "a failed pre-read surfaces its own verbatim 503");
  // P147 — the one-shot .get() pre-read did NOT populate the SDK's
  // transaction cache (the proven clean-abort cause); it became a
  // LISTEN-FIRST sync — see tests/p147-claim-listen-first.test.ts
  assert.ok(s.includes('requestRef.on("value", onValue, onCancel)'), "the pre-read is a value LISTEN (cache-populating, P147)");
  assert.ok(s.includes('via: "listen"'), "the listen pre-read is logged as such");
  assert.ok(s.includes('requestRef.off("value")'), "the listener is torn down (no socket leak on warm lambdas)");
});

test("P145 §2 — applyLocally:false: the claim callback only sees the true server value", () => {
  const s = read("../api/_src/admin/deposits.ts");
  assert.ok(/requestRef\.transaction\(\(cur: any\) => \{[\s\S]*?\}, false\)/.test(s), "the status claim passes applyLocally:false");
  assert.ok(s.includes("applyLocally:false"), "the choice is documented at the site");
  assert.ok(s.includes('if (!cur || cur.status !== "pending") return undefined;'), "the P84/P138 claim contract is intact");
});

test("P145 §3 — up to 3 attempts with backoff; every error attempt logged with attempt number", () => {
  const s = read("../api/_src/admin/deposits.ts");
  assert.ok(s.includes("let attempts = 1;") && s.includes("attempts < 3"), "three claim attempts max");
  assert.ok(s.includes("await sleep(900 * attempts);"), "backoff grows per attempt");
  assert.ok(s.includes('stage=claim-error', ) && s.includes("attempt: attempts, path: claimPath"), "each failed attempt logs its number + the path");
});

test("P145 §4 — the 503 carries the ORIGINAL database error verbatim (no generic substitution)", () => {
  const s = read("../api/_src/admin/deposits.ts");
  assert.ok(s.includes("Original database error: ${detail.code}: ${detail.message}"), "the pre-read-failure message embeds the original error");
  assert.ok(s.includes("`The status claim did not commit after ${attempts} attempt(s) — the request is untouched and still pending.${detail ? ` Original database error: ${detail.code}: ${detail.message}.` : \"\"} Try again in a few seconds.`"), "the claim 503 embeds the original error verbatim");
  assert.ok(s.includes("function dbErrDetail"), "a dedicated verbatim-error formatter exists");
  assert.ok(s.includes('code: String(e?.code || e?.name || "unknown")'), "the error code is captured as-is");
  assert.ok(s.includes('stack: String(e?.stack || "").split("\\n").slice(0, 4).join(" | ")'), "the stack-head reaches the stage logs");
  assert.ok(s.includes("stage=claim-unconfirmed") && s.includes("committed: claim.committed") && s.includes("statusAfter: current?.status ?? null"), "the unconfirmed log carries attempt/committed/statusBefore/statusAfter evidence");
});

test("P145 §5 — done log carries the owner's evidence set (attempt, credited, ledger)", () => {
  const s = read("../api/_src/admin/deposits.ts");
  assert.ok(s.includes('stage=done', ) && s.includes("credited: action === \"approve\" && !isProp") && s.includes("ledgerLogged: true"), "done logs credited + ledgerLogged");
});

test("P145 §6 — P144 guarantees untouched: exactly-once stamp, no credit on reject, resumable failures", () => {
  const s = read("../api/_src/admin/deposits.ts");
  assert.ok(s.includes("if (eco?.credits?.[stampKey]) return undefined; // already credited — safe no-op"), "the exactly-once stamp is intact");
  assert.equal((s.match(/economy\//g) || []).length, 1, "still exactly one balance write");
  assert.ok(s.includes("CREDIT_RETRY_EXHAUSTED") && s.includes("stage=credit-error"), "credit failures stay retryable + logged");
  assert.ok(s.includes("settlementStartedAt") && s.includes("interpretClaim"), "prop settle guard + pure state machine intact");
  assert.ok(!s.includes("cur?.status || \"processed\""), "the pre-P144 lying fallback stays gone");
});

test("P145 §7 — verdict table: still-pending rows retry, infra errors retry, conflicts stay honest", () => {
  assert.deepEqual(interpretClaim({ committed: false, hadError: true, row: { status: "pending" }, action: "approve" }), { kind: "retry" });
  assert.deepEqual(interpretClaim({ committed: false, hadError: false, row: { status: "pending" }, action: "reject" }), { kind: "retry" });
  assert.deepEqual(interpretClaim({ committed: false, hadError: false, row: { status: "rejected" }, action: "approve" }), { kind: "processed", status: "rejected" });
  assert.deepEqual(interpretClaim({ committed: true, hadError: false, row: null, action: "approve" }), { kind: "proceed" });
  const b = read("../api/admin.js");
  assert.ok(b.includes("CLAIM_RETRY_EXHAUSTED") && b.includes("Original database error"), "P145 forensics ship in the deployed bundle");
  assert.ok(b.includes("statusBefore") && b.includes("rowFound"), "the pre-read evidence (path + status before) ships in the bundle");
});

test("P145 §8 — scope: withdrawals keep their P139 claim contract (P150 now also owns the flow)", () => {
  const w = read("../api/_src/admin/withdrawals.ts");
  // P150 (owner instruction) — withdrawals ARE now touched: the P147
  // listen-first repair lands there too, WITH applyLocally:false. The scope
  // pin flips from "not touched" to the equivalent-intent positive form:
  assert.ok(w.includes("applyLocally:false"), "the withdrawal claim runs with applyLocally:false (P150)");
  assert.ok(w.includes('!["pending", "processing"].includes(cur.status)'), "the withdrawal claim contract is intact");
});
