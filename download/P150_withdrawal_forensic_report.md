# P150 — WITHDRAWAL APPROVE / REJECT: Forensic Report

**Commit**: `547ca05` (from clean worktree on `39c1d83`) · pushed `39c1d83..547ca05` → GitHub `main` · **Vercel Production deployed** (live entry chunk `index-DlAinx1a.js`) · tsc **0** · Vite + API builds pass · full suite in the clean worktree **1144/1145** (only the long-documented P118 §2c→P119 pin) · P150 suite **6/6**.

---

## 1. Proven root cause (read from the bundled SDK, not guessed)

The withdrawal handler ran the status claim as a **bare `.transaction()`**. The P147 deposit investigation proved from the bundled SDK source (`@firebase/database` 1.0.8, `repoStartTransaction` ~L11633) that a transaction's **first callback evaluation is served from the SDK's LOCAL sync-tree cache**, and if the callback returns `undefined` the SDK completes the transaction locally with `committed:false`, **no error and no server contact**:

```js
var currentState = repoGetLatestState(repo, path, undefined); // LOCAL cache ONLY
var newVal = transaction.update(currentState.val());          // callback FIRST runs on the cache
if (newVal === undefined) { transaction.onComplete(null, false, ...); }
```

On a cold/idle Vercel instance the local cache for `withdrawals/{uid}/{id}` is `EMPTY_NODE` → the withdrawal claim callback saw `null` → returned `undefined` (its "gone/processed" guard) → **clean abort without touching the server** → the old code re-read the row (from the SERVER — still `pending`), and answered **409 `ALREADY_PROCESSED` while the row was still PENDING**. That is the exact production report ("an action could fail while the UI still shows PENDING"). Deposits received the listen-first repair in P147; withdrawals had kept the pre-P147 shape — proven line-by-line, and the same class of bug was confirmed present (plus: no retry on clean abort, one collapsed 409 for three different outcomes, and a refund with no exactly-once marker or resume path).

## 2. Files and functions changed

| File | Change |
| --- | --- |
| `api/_src/admin/withdraw-state.ts` | **NEW (pure, unit-tested)** — `interpretWithdrawalClaim()` verdict table (`proceed / retry / missing / resume / processed{status}`), `refundStampKey("wd:{id}")`, `refundAlreadyApplied()`. Claimable states stay `pending|processing` (P92); targets stay `paid|rejected` (P139). |
| `api/_src/admin/withdrawals.ts` | **REWRITTEN** — listen-first pre-read, unified retry loop, verdict-driven exits, resumable settlement, stamped refund, `settledAt` marker, verbatim db-error 503s. The GET list, validation strings, notification/support texts, ledger types and the P148 stats call are byte-for-byte preserved (P139/P140/P148 pins re-asserted by tests). |
| `client/src/pages/AdminPage.tsx` | Per-row `actingWd` spinner state (duplicate clicks impossible while in flight), `REFUND_RETRY_EXHAUSTED` toast mapping, "Retry settlement" button for `paid/rejected` rows without `settledAt`, list refresh only after confirmed success. |
| `tests/p150-withdrawal-forensics.test.ts` | **NEW** — 6 tests (see §8). |
| `tests/p145-claim-forensics.test.ts`, `tests/p147-claim-listen-first.test.ts`, `tests/p139-…`, `tests/p148-…` | Scope-discipline pins updated to **equivalent-intent positive coverage** (withdrawals now carry listen-first + `applyLocally:false` **by owner instruction**; busy-guard pin upgraded to per-row acting state; claim-position pin now anchors on the committed branch). No assertion was weakened — each replaced pin still enforces the same guarantee. |

## 3. Withdrawal lifecycle — before / after

**Before**: click → `requireAdmin` → bare transaction (cold-cache abort risk) → on any `committed:false`: re-read once → **409 "already processed"** (even when the row was pending) → nothing settled, UI keeps PENDING. Crash between claim and refund = money lost with no recovery (re-click → 409).

**After**: click → `requireAdmin` → **listen-first pre-read** (first SERVER event fills the local cache; listener torn down on every exit) → **atomic claim** (`pending|processing → paid|rejected`, `applyLocally:false`) → on `committed:false`: fresh re-read + verdict table → **retry** (≤3, backoff) only while claimable / **resume** when the row is already in the target state / **honest 409** for missing or true cross-conflicts (`paid`↔`rejected`) / **503** when the claim cannot be confirmed → settlement:
- `paid`: P148 exactly-once public payout record (`publicStats/payouts` + `paidIds`, stats failures logged and skipped — never fatal) → notifications → support thread → ledger → `settledAt`.
- `rejected`: **exactly-once refund** (stamped economy transaction) → notifications → support thread → ledger → `settledAt`. A refund that cannot converge → **503 `REFUND_RETRY_EXHAUSTED`**, the row stays rejected-but-unrefunded and **resumable** (re-click Reject or the panel's Retry settlement).
- A resume on a row that already carries `settledAt` short-circuits to `{ok:true, resumed:true}` without re-running the channels.

## 4. Database paths and status transitions (unchanged meanings)

- `withdrawals/{uid}/{id}` — `pending|processing → paid|rejected`; stamps `processedAt/processedBy/payoutRef?/reason?/settledAt`.
- `economy/{uid}/coins` — **the only balance write**: the reject refund (+`amount`, +`refunds["wd:{id}"]` marker in the SAME atomic write).
- `publicStats/payouts` — exactly-once aggregate increment (claim winner only, `paidIds` marker).
- `notifications/{uid}/withdraw_{id}` + `supportInbox/{uid}` push + `logLedger` (`withdraw_paid` / `withdraw_rejected`) — unchanged.

## 5. Balance deduction / refund safety

The **deduct-at-request** model is untouched (`api/_src/wallet/withdraw.ts`: atomic `decrementAmount` at request time, `$10` minimum preserved, three rails unchanged). Approve therefore has **no balance write** — the outbound payment remains the owner's external action with an optional reference (402pay exposes no payout API, verified in P81 — the existing workflow does NOT require an external confirmation event before `paid`, and that semantics is preserved, not re-invented). Reject refunds via the **stamp-inside-the-write** pattern (mirror of the P144 deposit credit stamp): the refund and its marker commit atomically, so no retry, resume or double-click can ever refund twice; a paused/crashed pass leaves the row rejected-but-unrefunded and **resumable** instead of silently dead.

## 6. Idempotency and race-condition protection

- Two concurrent owner clicks: the RTDB transaction lets exactly ONE pass flip the status; the loser re-reads and gets an honest 409 `ALREADY_PROCESSED`.
- Duplicate/retry passes: stamp-guarded (refund) and `paidIds`-guarded (payout record) — exactly-once financial effects.
- Cold-instance aborts: retried only while a fresh server read still shows the row claimable — a financial operation is never retried blindly.
- Cold RTDB SDK instance (the P147 finding): eliminated by the listen-first pre-read; `applyLocally:false` keeps local events quiet.

## 7. TypeScript, tests, deployment

- **tsc**: `0` errors (worktree). Vite build ✓, API bundle build ✓.
- **Tests**: P150 suite 6/6 — verdict table (all five outcomes incl. `processing` claimability and `paid↔rejected` cross-conflicts), exactly-once refund stamp, repair pins (listen-first, unified retry, forensics, honest 503s), resume/settle UX, financial-safety re-pins (economy-write count still exactly 1, claim contract, P148 stats wiring, `$10` minimum, deposit P147 flow untouched), P140 stage logs + no PII.
- **Full suite (clean worktree)**: **1144/1145** — the single failure is the long-documented P118 §2c→P119 owner pin, unchanged since P119.
- **Git**: commit `547ca05`, pushed `39c1d83..547ca05 main` → GitHub `DeeYoRcee/inspiretrade` main ✓.
- **Vercel Production**: deployed from `547ca05`; live entry chunk `index-DlAinx1a.js` contains `totalPayouts`/`retrySettlement`/`priceUsdLabel`/the preview-dialog art strings; the API bundle carries the new withdrawal handler (`build:api` in the worktree).

## 8. Real authenticated production test — HONEST STATUS: NOT PERFORMED

The owner-panel approval/rejection flow requires the owner's authenticated Firebase session (the `/api/admin` gate). No owner credentials exist in this sandbox, so **the real end-to-end approve/reject against the production database remains unverified** and no result is invented. What IS verified live: the deployment is Ready, the public endpoint answers (`/api/payout-stats` → real aggregate), the new bundles/CSS/videos serve correctly, and the panel code ships in the live chunk. To verify for real: open the Owner Panel → Withdrawals, create a safe test withdrawal from a test account ($10 minimum), approve it (expect one payout-record increment + notifications), then submit another and reject it with a reason (expect exactly one refund and the balance restored) — every step now logs `stage=…` forensics into the Vercel logs for diagnosis.

## 9. Remaining limitations

- The owner's local working tree carries a large body of uncommitted work (role system, provider changes, etc.) that is NOT on GitHub/production; P150 was built and verified against the committed `main` (`39c1d83`) + this phase's files, exactly like P147-P149. The 25 failing tests seen in that dirty tree are pre-existing there (verified unrelated to this phase; they pass in the clean worktree).
- The retry-settlement button appears only for rows without `settledAt`; historical paid/rejected rows created before P150 have no marker, so the button will show for them once — clicking it is safe (every step is stamp-guarded and the settled rows short-circuit).
- The videos serve from `public/videos` (206 partial-content responses verified for all four clips; 0.6-1.7 MB each after 720p re-encode).

---

## Owner UI batch shipped in the same commit (verified live)

1. **Login (desktop + mobile)**: "TOTAL PAID OUT" caption removed; the badge now reads **"TOTAL PAYOUTS"** (en/ru/uz/ar). Dashboard keeps "LIVE PAYOUTS".
2. **The eight "One platform, every tool" cards** now open a small preview dialog of that part of the site (lightweight mock art per feature; verified by clicking live: dialog opens with the matching title).
3. **"For advertising & inquiries / Telegram"** removed from everywhere (footer component + i18n key ×4; live bundle: 0 occurrences).
4. **Trading calendar** now uses the same transparent card treatment as the Net PnL / Win Rate / Total Trades stat cards (`bg-card/[0.08]`, `border-border/25`).
5. **The Dashboard ticker panel** got the same transparent treatment (glass-panel → `bg-card/[0.08]` + softer glow).
6. **Username market card**: the redundant `@inspiretrade` seller handle replaced by the **price in $** (`priceUsdLabel`).
7. *(the forensic phase itself — sections above)*
8-11. **4 new video themes wired into the same three surfaces as every owner clip** (theme list/labels/colors/VIP, ThemeBackdrop veils, profile-background catalog): **Seamless** (dark green + black), **Lake** (dark gray + black), **Queen** (magenta/black — color left to this phase; matched to the clip's own neon), **Moonlight** (blue). All four compressed to 720p h264 (0.6-1.7 MB) and verified live (`/videos/*.mp4` → 206 + bytes).

Screenshots: `P150_login_desktop.png`, `P150_login_mobile.png` (TOTAL PAYOUTS board, caption gone, no overflow), `P150_feature_preview.png` (the preview dialog open on a live card click).
