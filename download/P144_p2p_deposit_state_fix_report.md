# PHASE 144 — P2P deposit Approve/Reject state-conflict forensic fix

**Date**: 2026-12-10 · **Commits**: `3403078` (fix) + `7d69350` (cleanup of two stray root files) · pushed `65e7600..7d69350` → GitHub main · **Vercel Production deployed 06:58 GMT** (verified live: entry chunk `index-Rd4a22Qw.js`, AdminPage chunk `AdminPage-BU-7htCC.js`) · tsc clean · vite + api builds pass · p144 suite **12/12** · full suite **1098/1099** (only the long-documented P118 §2c→P119 pin).

---

## 1. Exact root cause

The deposit handler (`api/_src/admin/deposits.ts`) claims a PENDING row with an RTDB transaction before any settlement. A transaction has **three** outcomes; the pre-P144 code handled two:

1. **committed** — this pass wins → the row flips to approved/rejected → settlement runs (fine);
2. **aborted cleanly** — genuine conflict (row already processed / missing) → 409 (fine-ish);
3. **failed to converge — `claim.error` set** (RTDB throttle/quota/latency; the Firebase quota banner on the screenshot is the pressure source) — **was treated exactly like case 2**: the handler discarded `claim.error` entirely, re-read the row, saw it **STILL PENDING**, and answered the conflict path.

So one backend path produced BOTH errors on the screenshot in a single toast:
- title `ALREADY_PROCESSED` → frontend map → **"Request already processed"**;
- backend message → **"Request is already pending"** (template `Request is already ${cur?.status || "processed"}`).

Secondary defect found on the same path: only **prop** rows were resumable after a mid-flight failure. A plain P2P deposit whose wallet-credit write failed after the claim committed stayed APPROVED-but-UNCREDITED forever, and re-clicking Approve hit a dead 409 "already approved" — a failed operation silently becoming a completed one.

Forensic limitation stated honestly: the sandbox has no owner credentials and no Firebase credentials, so live RTDB rows could not be queried from here; the trace is code-level (full path: button → `authedFetch("/api/admin?action=deposits", {uid,id,action})` → `requireAdmin` → lookup → atomic claim → status validation → credit/reject → response → `ownerErrorToast` mapping) and is uniquely consistent with the screenshot (both messages, pending rows, quota banner). The fix makes all three outcomes behave correctly **regardless** of which one was firing in production.

## 2. Exact failing API response before the fix

```
HTTP 409
{ "error": "ALREADY_PROCESSED", "message": "Request is already pending" }
```
(missing/wrong-row variant: `"message": "Request is already processed"`), surfaced by `ownerErrorToast` as title "Request already processed" + description "Request is already pending".

## 3. Files changed

| File | Change |
|---|---|
| `api/_src/admin/deposit-state.ts` | **NEW** — pure, unit-tested state machine: `interpretClaim()` → proceed / resume / retry / missing / processed; `creditStampKey` + `creditAlreadyApplied` |
| `api/_src/admin/deposits.ts` | claim-error branch (retry once inline → `503 CLAIM_RETRY_EXHAUSTED`, stage logs with detail); verdict via `interpretClaim` (conflict messages now accurate; missing rows say "Request not found"); non-prop approvals **resumable**; wallet credit **exactly-once** via `credits["dep:{id}"]` stamp committed inside the same economy transaction; non-converged credit → `503 CREDIT_RETRY_EXHAUSTED` (never a fake success); reject branch unchanged (never touches the wallet) |
| `api/admin.js` | rebuilt bundle (ships the new state machine + codes) |
| `client/src/pages/AdminPage.tsx` | `CLAIM_RETRY_EXHAUSTED`/`CREDIT_RETRY_EXHAUSTED` → `errRetryShortly` toast |
| `client/src/lib/language-context.tsx` | `errRetryShortly` ×3 (en/ru/uz) |
| `tsconfig.json` | excludes the two orphaned P133-era `bg3d-*.ts` files so a fresh install typechecks |
| `tests/p144-p2p-deposit-state.test.ts` | **NEW** — 12 tests |
| `tests/p141-quota-forensics.test.ts` | §5 pin updated: the resume decision now lives in the pure module; added a bundle pin for the retryable 503 |

## 4. State-transition behavior after the fix

- **PENDING → APPROVED** — claim winner only; wallet credited exactly once (stamp `credits["dep:{id}"]` commits atomically WITH the coins — no crash window); notification + support message; ledger `deposit_approved`.
- **PENDING → REJECTED** — claim winner only; wallet never touched; reason required; ledger `deposit_rejected`.
- **Repeated Approve** — clean abort → resume path → the stamp makes the re-credit a logged no-op (`stage=credit-idempotent`) → **no double credit**, success response.
- **Repeated Reject / Approve-after-Reject / Reject-after-Approve** — honest `409 ALREADY_PROCESSED` "Request is already approved/rejected"; no state change, no money movement.
- **Duplicate frontend requests** — one winner; the loser converges through resume/conflict; exactly one credit.
- **Backend failure during settlement** — claim or credit non-convergence → inline retry → `503` retryable ("still pending / will complete on the next Approve"); the row stays in a **recoverable** state (pending, or approved-but-uncredited and resumable); stage logs record the failure detail.
- Prop-purchase rows keep the P141 path untouched (settle guard + `transactionRef` resume).

## 5. Test results

- p144 suite **12/12**: both first moves; repeated approve; repeated reject; approve-after-reject; reject-after-approve; duplicates; mid-failure (claim + credit); exactly-once stamp; no-credit-on-rejection; handler wiring; bundle pins; P2P/prop separation.
- Full suite **1098/1099** — only the pre-existing, documented P118 §2c→P119 pin. tsc exit 0. `build:api` + `vite build` pass.

## 6. Production deployment

- GitHub main: `3403078` (fix) → `7d69350` (cleanup). Vercel Production built from `7d69350` at **06:58 GMT**.
- Live-verified: entry chunk carries `errRetryShortly` ×3 + the EN throttle message; the AdminPage chunk carries `CLAIM_RETRY_EXHAUSTED` + `CREDIT_RETRY_EXHAUSTED` + the `ALREADY_PROCESSED` map; P143 features intact (`depositP2pNote` ×4, themes); `/api/health` 200.

## 7. Authenticated production testing — NOT performed (limitation)

The sandbox holds no owner login and no Firebase service credentials, so **no real Approve/Reject was executed against production data**. Nothing was invented; no balances were touched, no records reset, no rules weakened.

**Safe owner test procedure (5 minutes):**
1. Hard-refresh the Owner Panel (new bundle) → Deposits tab.
2. Approve ONE pending P2P request → expect success toast, the user's balance credited once, row → APPROVED.
3. Click Approve on the same row again → expect "Request is already approved" and the balance unchanged (exactly-once proof).
4. Reject another PENDING row with a reason → expect success; that user's balance unchanged.
5. If you see "Database briefly throttled — the request is still pending", wait a few seconds and click again — the row is untouched and still PENDING (this replaces the old contradictory 409s).
6. For any historical APPROVED-but-uncredited row (created by the old bug): clicking Approve is now SAFE — the stamp credits it exactly once.
