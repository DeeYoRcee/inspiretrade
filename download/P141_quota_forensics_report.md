# PHASE 141 — RESOURCE_EXHAUSTED forensics report + vivid 4K wallpapers

**Date**: 2026-12-09 · **Commits**: `39e4b13` + `b971751` (pushed `5b6b64d..39e4b13..b971751` → GitHub main) · **Vercel Production**: **12:26:03 GMT**, live-verified · tsc clean · build:api + vite pass · p141 suite **6/6** · 6-phase block **36/36** · full suite **1076/1077** (only the long-documented P118 §2c→P119 pin).

---

## 1. Exact quota-exhausted service: **Cloud Firestore** (gRPC status code 8)

Evidence, not assumption:
- The panel banner (P140 diagnostics — working as designed) shows the verbatim error: **"8 RESOURCE_EXHAUSTED: Quota exceeded."** The leading **8** is the gRPC status code that Google APIs (Firestore among them) prefix into error messages.
- Ruled out: **RTDB** (its SDK errors carry no gRPC codes; the admin handlers' claim/credit/notification steps are RTDB and were failing with *this* format nowhere), **Auth** (`verifyIdToken` is local JWT verification — no quota), **Storage** (not used on these paths), **Cloud Functions invocations** (the probes return clean responses; the function runs).
- Cross-check: the ONLY Firestore call in the deposit-approve path is `createAccount` (prop purchases); the withdrawal-paid path is 100% RTDB. The heaviest Firestore consumers are the trading engine (`trading/admin.ts` ×11, `store.ts` ×7, `leaderboard.ts` ×4, `cron.ts` ×2) — and the cron comment at P111.2 literally documents this exact failure mode from a previous occurrence ("the retry storm … consumed the daily free quota").

## 2. Actual root cause (two-part)

1. **The 24/7 self-continuing trading-cron chain (P64) was the quota grinder.** It swept collection-groups (300 positions + 300 orders + 400 accounts per pass) every ~45–60 s, forever, re-seeded by client heartbeats. That is on the order of **1500 sweeps/day × hundreds of reads** — the daily free-tier quota burns by mid-morning. After exhaustion, P111.2 aborted each pass on quota, **but the chain still fired the next hop right back into the same wall** — and every other Firestore consumer (prop `createAccount`, journal, leaderboard, payouts) started throwing `8 RESOURCE_EXHAUSTED`.
2. **The approve dead-end**: the atomic claim commits the FINAL status *before* settlement; a quota failure inside `createAccount` left prop rows **approved-but-unsettled**, and every re-click returned a dead-end `409 ALREADY_PROCESSED`. The wallet/ledger were never corrupted (exactly-once held), but the settlement could never complete — the visible "approve STILL doesn't work".

## 3. Evidence

- Owner screenshot: banner "Recent server errors (20)" with three `8 RESOURCE_EXHAUSTED: Quota exceeded.` lines (P140 visibility working; the errors were previously invisible).
- `firestore()` call-site map (counts per module) — trading dominates; admin approve path has exactly one uncatched Firestore op.
- `cron.ts` source: P111.2 quota-abort comment + `fireChainHop` continuing unconditionally; vercel.json has only the daily alerts cron — the 24/7 chain is self-scheduled.
- Live probes this phase: `/api/leaderboard` **200** (trading bundle with the new backoff loads and runs), `/api/admin?action=deposits` **401** clean, health 200.

## 4. Files changed (`39e4b13`, wording fix `b971751`)

| File | Change |
|---|---|
| `api/_src/trading/cron.ts` (+ `api/trading.js`) | **quota/idle backoff**: `nextHopAt` + `idleStreak` in the monitoring doc; backed-off hops exit after ONE read; exponential 60 s → 10 min; quota fatals pause the chain; active passes reset to immediate |
| `api/_src/lib/firebase.ts` (all bundles) | `handle()` classifies quota errors → **503 `QUOTA_EXHAUSTED`** + `quota_blocked` ledger row `{service: "firestore (gRPC code 8)", path, message}` — never hidden, never a false success |
| `api/_src/admin/deposits.ts` (+ `api/admin.js`) | **resumable prop settlement**: an APPROVED row without `transactionRef` re-runs settlement behind an atomic `settlementStartedAt` guard (concurrent retries can never double-create) instead of 409; `stage=resume` log |
| `api/_src/admin/diag.ts` | feeds `quota_blocked` entries to the panel together with `api_unexpected_error` |
| `client/src/pages/AdminPage.tsx` | dedicated **quota card** (service, count, latest timestamp, affected ops, temporary-vs-plan explanation) + `QUOTA_EXHAUSTED` toast title |
| `client/src/lib/language-context.tsx` | `errQuotaExhausted`, `quotaTitle`, `quotaBody` × en/ru/uz (reset wording corrected in `b971751`) |
| `client/public/backgrounds/*.jpg` | third AI pass (vivid): 717,186 / 895,273 / 422,589 bytes, 3840×2160 |
| `tests/p141-quota-forensics.test.ts` | new suite (6): classification (source + **deployed bundles**), resume guard, backoff, banner/lang, assets, rules re-pins |
| `tests/p138-themes-4k-deposit-fix.test.ts` | §1 pin updated to the P141 resume structure (contract unchanged) |

## 5. Fixes implemented → expected usage change

- Idle/quiet chain: was ~1500 full sweeps/day → now each idle hop costs **1 read** and sweeps happen only when a pass found work; during quota exhaustion the chain **pauses itself** (120 s → 10 min steps) instead of hammering.
- Leaderboard already had a 45 s TTL cache (P115) — verified, untouched.
- Before/after request metrics: **not available** (no Firebase console access from this sandbox) — the Firebase console usage graphs will show the drop; the banner's quota counter should stop growing.

## 6. Results of the four financial actions

Live click verification **remains blocked** (no owner credentials in this sandbox; it is not claimed as tested). What changes live:
- Prop approve during quota exhaustion → clean **503 `QUOTA_EXHAUSTED`** toast ("Firebase quota exceeded") + orange quota card — instead of a meaningless 500.
- **After the quota window resets (or plan upgrade)**: pending rows approve/reject; P2P regular deposits (pure RTDB) were never quota-blocked — if any still failed, the toast now names the exact reason.
- Approved-but-unsettled prop rows (the ones that hit the old 409 wall) → **re-clicking Approve resumes settlement**; the account gets created; exactly-once and ledger history untouched.
- Withdrawals: paid/rejected logic unchanged (pure RTDB — should work now that the firehose on Firestore is shut).

## 7–9. Deployment

`39e4b13` + `b971751` pushed to GitHub main from a clean worktree on `origin/main` (`5b6b64d`); Vercel deployed **12:26:03 GMT** (hash matches); live-verified: three vivid 4K wallpapers 200 with exact new sizes, leaderboard 200, admin 401 clean, deployed admin chunk carries `quotaTitle`/`RESOURCE_EXHAUSTED`/`errQuotaExhausted`, entry chunk ×3 locales.

## 10. Firebase billing / quota decision (the one thing code cannot do)

The code now **fits** the free tier for idle periods, but active trading days can still exhaust Firestore's daily free quota — that is a plan limit, not a bug. Two options for the owner: **(a)** upgrade the Firebase project to Blaze (pay-as-you-go — tiny traffic costs cents) for guaranteed headroom, or **(b)** stay on the free tier and accept that during quota-exhausted windows approve of *prop* purchases waits for the reset while everything else keeps working, with the panel now explaining exactly that.

Wallpapers: the third AI pass targeted the "xira" (dull) complaint — brighter exposure, saturated colors, lifted shadows on all three (visually verified before deploy), still true 3840×2160.
