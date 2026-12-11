# PHASE 140 — Production forensics report: approve/reject still failing + full error visibility + 2×-clarity wallpapers

**Date**: 2026-12-09 · **Commit**: `5b6b64d` (pushed `824d9bc..5b6b64d` → GitHub main) · **Vercel Production**: deployed **12:01:10 GMT**, live-verified · tsc clean · build:api + vite build pass · p140 suite **5/5** · 6-phase block **34/34** · Full suite **1070/1071** (only the long-documented P118 §2c→P119 pin).

---

## 1. Exact root cause of the continuing production failure — what the forensics proved

Every layer I can observe **from this sandbox** was verified working in production:

| Layer | Method | Result |
|---|---|---|
| Deployed server code freshness | `git show origin/main:api/admin.js` (the actual Vercel bundle, unminified) | P138 deposit fix **is in the bundle** (`cur?.kind !== "prop"`, line 3797); every P139 withdrawal change is in it (`REASON_REQUIRED`, `payoutRef` ×9). **Stale deployment ruled out.** |
| Function loads / routes / error mapping | Live probes: `GET/POST https://inspiretrade.site/api/admin?action=deposits` and `?action=withdrawals` **without credentials** | Exact clean JSON: `{"error":"MISSING_TOKEN","message":"Missing Authorization bearer token"}` with **HTTP 401** on all three. The function is not crashing, not mis-routed, and errors map correctly. |
| Request-creation status/casing | source + bundles | rows are created `status: "pending"` server-side (`api/wallet.js` pins) — casing matches the claim (`!["pending","processing"].includes(cur.status)`). |
| Client error surfacing | `client/src/lib/api.ts` | `authedFetch` throws the **server's own message** on non-2xx; every owner mutation toasts it. "Silently doing nothing" ruled out — **the owner is seeing a toast**, and its text is the key evidence. |
| Security model | `database.rules.json` parsed by tests | client writes DENIED on `economy / inventory / depositRequests / withdrawals / depositReceipts / orders`; admin routes all `requireAdmin`. Nothing weakened. |

**What cannot be observed without the owner's credentials** (stated honestly, per §6): the authenticated click itself. The two surviving candidates for the failure the owner sees are:

1. **Owner gate resolving to null → HTTP 403 `FORBIDDEN` "Owner access required"** — the unified chain is RTDB `adminRoles/{uid}` → owner bootstrap → `admins/{uid}` flag → `ADMIN_EMAILS` env. If the owner's current uid/email isn't matched (env lost during a Vercel edit, different account), **every** panel action 403s — this exact failure mode is why the `diag` endpoint exists (P98.2).
2. **A later-stage 500 on the specific request** (e.g. prop-purchase approval hitting a Firestore error in `createAccount`) — such errors are ledgered as `api_unexpected_error` with message+stack by the P82 wrapper.

Phase 140 does not guess between them — **it makes both states visible in the panel itself** (see §3), so the next click is self-diagnosing.

## 2. Why Phase 139 tests passed despite the live failure

The suite pins *source and deployed-bundle invariants* (logic, atomicity, error contracts, bundle freshness) — all true and all passing, because the deployed code IS correct at those levels. What no text/logic pin can see is **runtime identity and environment state**: which uid/email clicks the button, what `ADMIN_EMAILS` is in Vercel env, what the RTDB `adminRoles` node holds, and what a Firestore call returns at click time. A build + tests prove the code is right, not that the operator's session is — that gap is now closed by the auto-diag banner.

## 3. Files and functions changed in `5b6b64d`

| File | Change |
|---|---|
| `api/_src/admin/deposits.ts` (+ bundle `api/admin.js`) | stage logs `received → claimed → done` (action, request id, uid prefix — no PII); comment fix on the claimed log to keep the no-`current?.kind` pin exact |
| `api/_src/admin/withdrawals.ts` (+ bundle `api/admin.js`) | same three stage logs + refund flag |
| `client/src/pages/AdminPage.tsx` | `ownerErrorToast` (hoisted function): error-CODE → human title mapping (`errForbidden`, `errAlreadyProcessed`, `errReasonRequired`, `errInvalidRequest`, `errInternal`) + `console.error("[owner-panel]", code, error)`; applied to **10** owner mutations (ServerDiagCard keeps its own toast); **auto-diag on mount** + banner: red when `resolvedRole == null` (shows email + ADMIN_EMAILS configured/listed state), amber listing top-3 recent `api_unexpected_error` messages |
| `client/src/lib/language-context.tsx` | 8 new keys × en/ru/uz |
| `client/public/backgrounds/*.jpg` | second AI pass renders: 624,443 / 806,729 / 371,211 bytes |
| `tests/p140-prod-forensics.test.ts` | new suite (5) — **bundle-freshness pins** (the deployed `api/admin.js` must carry `cur?.kind`, `REASON_REQUIRED`, `payoutRef`, stage logs; `api/wallet.js` the pending status), stage-log pins, banner/code pins, pass-2 asset pins, rules re-pins |

## 4. API endpoints tested & actual HTTP responses

- `GET  /api/admin?action=deposits` (no auth) → **401** `MISSING_TOKEN`
- `POST /api/admin?action=deposits` (no auth, JSON body) → **401** `MISSING_TOKEN`
- `GET  /api/admin?action=withdrawals` (no auth) → **401** `MISSING_TOKEN`
- `GET /api/health` → **200** (deploy 12:01:10 GMT, functions 12)

The four approve/reject actions **could not be clicked in an authenticated session** — no admin credentials exist in this sandbox and using real customer data is forbidden. **Live click verification is blocked; it is NOT claimed as tested.**

## 5. Firebase / authorization findings

Rules verified by parsing (all financial nodes client-write-denied); `requireAdmin` resolves one precedence chain and — on failure — ledger-scrubs `admin_forbidden` (visible in Diagnostics); RTDB transactions from the admin SDK bypass client rules; amounts validated server-side (deposit MIN/MAX; withdraw integer + MIN + deduct-at-request via `decrementAmount`); the exactly-once guarantees (atomic status claim → single credit/refund by claim winner → 409 on double action) are pinned unchanged.

## 6. Results of the four actions — what the owner will now see on the next click

- **Gate broken** → red banner at the top of the Owner Panel on open (role unresolved + email/ADMIN_EMAILS state) **and** every click toasts "Owner access required" with the code `FORBIDDEN`.
- **Later-stage failure** → amber banner lists the actual `api_unexpected_error` messages; the click toasts "Server error — check Diagnostics" (`INTERNAL`); Vercel logs show `[admin.deposits] stage=received/claimed` up to the failing stage; the ledger holds message+stack.
- **Success** → toast + refresh as before; double click → 409 `ALREADY_PROCESSED` ("Request already processed").
- Withdrawal reject without a reason → `REASON_REQUIRED` toast (the dialog enforces ≥3 chars).

## 7–9. Deployment

Commit `5b6b64d` pushed to GitHub main from a clean worktree on `origin/main` (`824d9bc`); Vercel Production deployed **12:01:10 GMT** (commit hash matches). Live-verified: three pass-2 wallpapers serve 200 with exact new byte sizes; the deployed AdminPage chunk carries `action=diag` ×2, `[owner-panel]` ×2, `resolvedRole` ×6, both reject dialogs (`p2pRejectTitle` ×2), `markPaid`; the entry chunk carries the new keys ×3 locales (`ownerGateTitle`, `errForbidden`, `errAlreadyProcessed`).

## 10. Remaining manual verification (one minute, owner only)

Open the Owner Panel **after a hard refresh** (Ctrl+Shift+R — an old cached bundle predating the reason dialog would also explain a reject failing with a "reason required" toast):
1. Is the red gate-banner shown? → the panel account is not the owner (fix ADMIN_EMAILS/adminRoles) — screenshot it to me and I'll wire the exact fix.
2. Click Deposit→Approve on a pending row: expect success toast + status flip, or now a SPECIFIC toast + amber banner message. Send that text.
3. Same for Reject (reason required), Withdrawal paid/rejected.
4. If something still fails, the amber banner + Vercel function logs (`[admin.deposits] stage=…`) now contain the exact failure — paste it and it gets fixed in one pass.

Wallpapers: the second AI pass re-rendered all three (scenes preserved, visibly crisper — verified visually before deploy).
