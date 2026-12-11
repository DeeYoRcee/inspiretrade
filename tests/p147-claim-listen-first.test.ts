/**
 * P147 — the ONE-ATTEMPT claim failure: root cause PROVEN from the bundled
 * SDK source and repaired at the exact mechanism.
 *
 * PRODUCTION EVIDENCE (2026-12-11 screenshot): "The status claim did not
 * commit after 1 attempt(s) — the request is untouched and still pending."
 * with NO "Original database error:" tail. attempts=1 + detail=null proves
 * the transaction resolved { committed:false, error:undefined } — a CLEAN
 * abort — so P145's loop (`while (!claim.committed && claim.error ...)`)
 * never retried and the 503 carried no original error (none existed: the
 * SDK never contacted the server).
 *
 * ROOT CAUSE, read from the BUNDLED source (firebase-admin →
 * @firebase/database 1.0.8, dist/index.node.cjs.js repoStartTransaction
 * ~L11633):
 *
 *   var currentState = repoGetLatestState(repo, path, undefined);
 *       // = syncTreeCalcCompleteEventCache(serverSyncTree_, path) || EMPTY_NODE
 *       // — the LOCAL sync-tree cache, never the server
 *   var newVal = transaction.update(currentState.val());
 *   if (newVal === undefined) {
 *       transaction.unwatcher();
 *       transaction.onComplete(null, false, transaction.currentInputSnapshot);
 *   }
 *
 * On a cold/idle Vercel instance the path's cache is EMPTY_NODE → val() is
 * null → the claim callback's guard returns undefined → onComplete(null,
 * false, ...) → committed:false WITHOUT error and WITHOUT any server
 * contact. applyLocally:false does NOT change this — it only suppresses
 * local event raising (syncTreeApplyUserOverwrite(..., applyLocally)); the
 * first callback evaluation still runs against the cache. This is also why
 * the P145 pre-read (a one-shot .get()) did not help: it does not populate
 * the transaction cache either.
 *
 * REPAIR (this suite pins every piece):
 *  1. LISTEN-FIRST claim: a short-lived value listener on the EXACT path
 *     waits for its first server event, so repoGetLatestState finds the
 *     REAL row (the same SDK lines then send a true conditional write and
 *     converge via repoRerunTransactions); the listener is torn down in
 *     every path (warm lambdas must not accumulate sockets);
 *  2. UNIFIED retry: the loop now retries committed:false REGARDLESS of
 *     error, up to 3 attempts, but only while a fresh re-read still shows
 *     the row PENDING (conflicts exit honestly via the verdict table);
 *  3. CALLBACK-INPUT forensics: stage=claim-cb logs every callback
 *     evaluation (curNull/curStatus) + cbRuns at claimed/unconfirmed —
 *     the owner's §4 evidence (path, row found, status before, callback
 *     input status, callback return path, committed flag, status after);
 *  4. the frontend title no longer claims throttling ("Database briefly
 *     throttled" → neutral, 3 languages) because the original error was
 *     never throttling;
 *  5. the exactly-once economy stamp, resumable states, rejection-never-
 *     credits and owner-only paths are untouched.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { interpretClaim } from "../api/_src/admin/deposit-state.ts";

const read = (p: string): string => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");

test("P147 §1 — LISTEN-FIRST claim: the transaction cache is populated from a real server event", () => {
  const s = read("../api/_src/admin/deposits.ts");
  assert.ok(s.includes('requestRef.on("value", onValue, onCancel)'), "a value listener on the EXACT path precedes the transaction");
  assert.ok(s.includes('via: "listen"'), "the listen pre-read logs its source");
  assert.ok(s.includes("repoGetLatestState") && s.includes("repoStartTransaction"), "the SDK root cause is cited at the repair site (provenance)");
  assert.ok(s.includes("EMPTY_NODE"), "the empty-cache → null → abort chain is documented");
  assert.ok(s.includes('requestRef.off("value")'), "the listener is torn down on every path");
  assert.ok(/requestRef\.off\("value"\)[\s\S]{0,120}?throw new HttpError\(503, "CLAIM_RETRY_EXHAUSTED", `The database pre-read failed/.test(s), "teardown also covers the pre-read-error path");
});

test("P147 §2 — unified retry: clean aborts retry like errors, still-pending only, honest exits kept", () => {
  const s = read("../api/_src/admin/deposits.ts");
  assert.ok(s.includes("while (!claim.committed && attempts < 3) {"), "the loop no longer requires claim.error (clean aborts retry)");
  assert.ok(s.includes("stage=claim-abort"), "clean aborts get their own forensic stage");
  assert.ok(s.includes("const midVerdict = interpretClaim({ committed: false, hadError: false, row: current, action: action as \"approve\" | \"reject\" });"), "each attempt re-reads the row and defers to the verdict table");
  assert.ok(s.includes("if (midVerdict.kind !== \"retry\") break;"), "conflicts/missing rows exit honestly instead of blind retrying");
  assert.ok(s.includes("await sleep(900 * attempts);"), "backoff kept");
  const w = read("../api/_src/admin/withdrawals.ts");
  // P150 (owner instruction) — the P147 LISTEN-FIRST repair now covers
  // withdrawals too (equivalent-intent pin update: the phase-scoped "not
  // touched" assertion becomes the positive coverage assertion)
  assert.ok(w.includes("LISTEN-FIRST"), "withdrawals use the same listen-first repair (P150)");
});

test("P147 §3 — callback-input forensics on every evaluation", () => {
  const s = read("../api/_src/admin/deposits.ts");
  assert.ok(s.includes("stage=claim-cb") && s.includes("curNull") && s.includes("curStatus"), "the callback logs its input (curNull/curStatus)");
  assert.ok(s.includes("cbRuns++"), "evaluations are counted");
  assert.ok(s.includes("attempt: attempts, cbRuns, statusBefore"), "claimed logs attempt + cbRuns + statusBefore");
  assert.ok(s.includes('if (!cur || cur.status !== "pending") return undefined;'), "the P84/P138 claim contract is intact");
});

test("P147 §4 — the verdict table is untouched; still-pending rows now survive to attempt 3", () => {
  assert.deepEqual(interpretClaim({ committed: false, hadError: false, row: { status: "pending" }, action: "approve" }), { kind: "retry" });
  assert.deepEqual(interpretClaim({ committed: false, hadError: true, row: { status: "pending" }, action: "reject" }), { kind: "retry" });
  assert.deepEqual(interpretClaim({ committed: false, hadError: false, row: { status: "approved" }, action: "approve" }), { kind: "resume" }); // resumable: non-prop row without a completed settle
  assert.deepEqual(interpretClaim({ committed: false, hadError: false, row: { status: "rejected" }, action: "approve" }), { kind: "processed", status: "rejected" });
  assert.deepEqual(interpretClaim({ committed: false, hadError: false, row: null, action: "reject" }), { kind: "missing" });
  const s = read("../api/_src/admin/deposits.ts");
  assert.ok(s.includes("interpretClaim({ committed: claim.committed, hadError: !!claim.error, row: current, action"), "the final verdict still comes from the pure module");
});

test("P147 §5 — the frontend no longer claims throttling (3 languages)", () => {
  const lang = read("../client/src/lib/language-context.tsx");
  assert.ok(!lang.includes("briefly throttled"), "the throttling claim is GONE");
  assert.ok(!lang.includes("кратко занята"), "ru variant neutralized");
  assert.ok(!lang.includes("qisqa muddat band"), "uz variant neutralized");
  assert.ok((lang.match(/errRetryShortly: "The status claim did not land — the request is still pending\. Try again in a few seconds\."/g) || []).length === 1, "en title neutral");
});

test("P147 §6 — the TERMINAL picker (ChartToolbar) offers the full owner video set", () => {
  const tb = read("../client/src/components/terminal/chart/ChartToolbar.tsx");
  for (const pair of [["video:rain", "/videos/rain.mp4"], ["video:snow", "/videos/snow.mp4"], ["video:knight", "/videos/knight.mp4"], ["video:sword", "/videos/sword.mp4"], ["video:rain-traffic", "/videos/rain-traffic.mp4"], ["video:silver-surfer", "/videos/silver-surfer.mp4"], ["video:porsche", "/videos/porsche-rs.mp4"], ["video:blindfold", "/videos/blindfold.mp4"], ["video:cs2-nuke", "/videos/cs2-nuke.mp4"], ["video:liquid", "/videos/liquid.mp4"]]) {
    assert.ok(tb.includes(`id: "${pair[0]}"`) && tb.includes(`video: "${pair[1]}"`), `terminal picker has ${pair[0]}`);
  }
  const panel = read("../client/src/components/terminal/InstrumentSettingsPanel.tsx");
  for (const id of ["video:blindfold", "video:cs2-nuke", "video:liquid"]) assert.ok(panel.includes(`id: "${id}"`), `settings panel keeps ${id}`);
});

test("P147 §7 — financial guarantees untouched; bundle sanity", () => {
  const s = read("../api/_src/admin/deposits.ts");
  assert.ok(s.includes("if (eco?.credits?.[stampKey]) return undefined; // already credited — safe no-op"), "the exactly-once stamp is intact");
  assert.equal((s.match(/economy\//g) || []).length, 1, "still exactly one balance write");
  assert.ok(s.includes("CREDIT_RETRY_EXHAUSTED") && s.includes("stage=credit-error"), "credit failures stay retryable + logged");
  assert.ok(s.includes("settlementStartedAt"), "prop settle guard intact");
  const b = read("../api/admin.js");
  assert.ok(b.includes("stage=claim-cb") && b.includes("stage=claim-abort"), "P147 stages ship in the bundle");
  assert.ok(b.includes('requestRef.on("value"'), "the listen-first pattern ships");
});
