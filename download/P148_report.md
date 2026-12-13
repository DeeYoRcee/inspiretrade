# PHASE 148 — LIVE PAYOUT COUNTER: real data, exactly-once aggregate, deployed

**Commit**: `7e70576` (on `90cbb18`) · pushed `90cbb18..7e70576` → GitHub main · **Vercel Production deployed** (live entry chunk `index-oiD6Q1z9.js`) · tsc 0 · API + Vite builds pass · full suite **1128/1129** (only the long-documented P118 §2c→P119 pin) · P148 suite **10/10** · financial regression (P92/P139/P140/P141/P142/P144/P145/P147) **57/57**.

## Root data source (no fake numbers)

The authoritative completed payout records in RTDB: **`withdrawals/{uid}/{id}` rows with `status === "paid"`** — the existing financial workflow's terminal success state (deduct-at-request model: coins are reserved when the user requests, and the owner marks a request `paid` only after the money actually left). The aggregate node **`publicStats/payouts`** holds `{ totalPaidUsdCents (integer cents), successfulCount, updatedAt, paidIds }` and was seeded on first read from those historical records.

## Exact rule defining a completed payout

`isCompletedPayout(row)` (api/_src/lib/payout-stats-core.ts): the row's `status` is exactly `"paid"` AND its `amount` is a finite number > 0. PENDING / PROCESSING / REJECTED / FAILED rows never count; a zero or garbage amount never counts. The prop-account payout queue (owner `?action=payouts`) credits INTERNAL site balance and is **excluded by design** — it is not an external payout; it becomes one when the user withdraws it through the counted flow.

## How exactly-once aggregation is guaranteed

1. **Placement**: the increment runs ONLY in `api/_src/admin/withdrawals.ts`, inside the `action === "paid"` branch, AFTER `claim.committed` — the RTDB status-claim transaction means a repeated/concurrent click is a 409 loser that never reaches the increment.
2. **Marker**: `paidIds: { [withdrawalId]: amountCents }` lives INSIDE the same atomic aggregate node — the transaction callback (`applyPayoutToStats`) returns `undefined` (abort, no write) when the id is already present. A concurrent duplicate re-runs the callback on the committed server value, sees the marker and aborts (pinned by the §4/§6 tests).
3. **Seed safety**: the one-time historical seed uses the same transaction pattern (`applySeedToStats` commits only when the node is still missing) and stamps markers for historical rows too — replay-safe.
4. **Money**: cents stored as integers (`Math.round(amount * 100)`) — no float drift.
5. **Financial safety**: a stats failure is caught, logged (`stage=payout-stats-error`) and NEVER blocks the payout response; approval/refund semantics, wallet, ledger and the P84/P92 claim contract are untouched (pinned by §6).

## Public surface & performance/security

- **GET `/api/payout-stats`** (public; served by the wallet function via a vercel.json rewrite — Vercel Hobby is capped at 12 functions and the deployment is 12/12, so no new function could be added). The response is built ONLY by `publicView()`: `{ ok, totalPaidUsd, successfulCount, updatedAt }` — `paidIds` and every row-level field are stripped server-side; no usernames, emails, wallet ids, bank or transaction data anywhere.
- Server cache 30s + `s-maxage=30, stale-while-revalidate=60`; the frontend shares ONE request per 45s TTL across all mounted instances, polls every 60s only while the tab is visible, re-checks on visibilitychange. **The animations never trigger network requests.** No new cron; no per-visit history scans (the one-time seed is the only scan).

## Files changed

- `api/_src/lib/payout-stats-core.ts` (new — pure core, unit-tested)
- `api/_src/wallet/payout-stats.ts` (new — public endpoint action, 30s cache)
- `api/_src/wallet/index.ts` (public `payout-stats` action before the authed switch)
- `api/_src/admin/withdrawals.ts` (claim-winner-only, exactly-once increment)
- `api/wallet.js`, `api/admin.js` (rebuilt bundles)
- `vercel.json` (`/api/payout-stats` rewrite)
- `client/src/components/PayoutCounter.tsx` (new — shared component)
- `client/src/pages/Dashboard.tsx` (next to Community Stats; stats card untouched)
- `client/src/pages/AuthPage.tsx` (desktop hero strip + compact mobile strip)
- `client/src/lib/language-context.tsx` (4 keys × en/ru/uz)
- `client/src/index.css` (odometer CSS + reduced-motion collapse)
- `tests/p148-payout-counter.test.ts` (new — 10 tests)

## Animation (per spec)

Count-up on first appear (rAF ease-out-cubic ~1.6s), odometer rolling digit columns (CSS transform, 0.7s cubic-bezier) for the total, metallic-silver gradient text + subtle electric-blue glow, LIVE pulse dot, an upward `▲ +$X · +N` chip that appears ONLY on a real delta between fetches, all collapsing to instant swaps under `prefers-reduced-motion` (JS hook + CSS media query + static dot). Idle CPU cost: none (rAF runs only during transitions).

## Deployment verification (live, 2026-12-11)

- `https://inspiretrade.site/api/payout-stats` → `{"ok":true,"totalPaidUsd":0,"successfulCount":0,"updatedAt":1796932217513}` — **the production database currently contains ZERO completed paid withdrawals, so the counter honestly shows zero** (the `updatedAt` timestamp proves the aggregate node was created by the real seed transaction).
- Deployed `api/admin.js` contains `stage=payout-stats` (×2 — success + error stages); deployed `api/wallet.js` contains the `publicStats/payouts` read path.
- Deployed entry chunk `index-oiD6Q1z9.js` contains the component code, its `/api/payout-stats` fetch, the odometer CSS class and the i18n labels ("Total Paid Out", "Live Payouts", "Successful Payouts") — shared by the Dashboard and Auth page chunks.
- `/api/health` → 200.

## Outstanding (stated honestly)

The final acceptance step — watching a REAL completed withdrawal move the counter exactly once in production — requires an actual payout to happen (the sandbox holds no owner credentials to mark one paid). The wiring is pinned end-to-end by tests §1/§4/§6 and the live bundles; the owner's next real "mark as paid" click will: increment the aggregate exactly once (claim winner + marker), log `stage=payout-stats`, and the counter will roll up on every open page within ≤60s without a manual refresh.
