# PHASE 139 — Forensic completion report: deposit & withdrawal approve/reject + AI-enhanced wallpapers

**Date**: 2026-12-09 · **Commit**: `824d9bc` (pushed `c7f5cbe..824d9bc` → origin/main) · **Vercel Production**: deployed 11:28:13 GMT, live-verified · tsc clean · build:api + vite build pass · New p139 suite **5/5** · 5-phase block **29/29** · Full suite on the exact deployed tree **1065/1066** (the single failure is the long-documented P118 §2c→P119 car-JPEG pin, unrelated).

---

## 1. Root cause of the original bug (the full forensic picture)

The pasted "PHASE 135" spec asked why BOTH deposit and withdrawal approve/reject fail. Forensic finding:

- **Deposits — a real runtime bug, already fixed in P138 (commit `c7f5cbe`) and re-verified here.** In `api/_src/admin/deposits.ts` the atomic status-claim transaction referenced `current?.kind`, but `current` is a `const` declared only *after* the transaction. The callback hits it on **every pending request** → TDZ `ReferenceError` → HTTP 500 on **both approve and reject**. The admin UI (buttons, mutations, toasts) was never at fault. The fix reads the callback's own value (`cur?.kind`); p139 §2 re-pins it (no `current?.kind` in the file, `cur?.kind` present, atomic claim intact).
- **Withdrawals — no runtime bug.** `api/_src/admin/withdrawals.ts` already had the correct P84-era architecture: requireAdmin → atomic `pending/processing → paid/rejected` claim (idempotent, one winner) → refund only by the claim winner. The claim callback only touches its own `cur` (no TDZ). What was missing versus the spec was *product completeness*: no user notification, no support-thread message, no rejection reason capture, no payout reference. Those gaps are closed in this phase.

**Why the owner experienced "both broken"**: the deposit 500s (P134+ flow, the one actually used since 402pay retired); withdrawals predate the current UI and had no feedback loop (no toast detail, no notification) — both are now first-class.

## 2. Exact files changed in `824d9bc`

| File | Change |
|---|---|
| `api/_src/admin/withdrawals.ts` | reject reason (required ≥3, ≤300) + optional payout ref accepted and stored on the row inside the atomic claim; notifications + supportInbox writes after BOTH actions; ledger carries `reason`/`payoutRef` |
| `client/src/pages/AdminPage.tsx` | withdrawal reject opens the same reason dialog the deposit flow uses; `actMutation` passes `reason`; reason gate + busy-disable |
| `client/public/backgrounds/fallen-crown.jpg` | AI-enhanced 4K render, 423,900 B |
| `client/public/backgrounds/crimson-moon.jpg` | AI-enhanced 4K render, 636,726 B |
| `client/public/backgrounds/gt3-rs.jpg` | AI-enhanced 4K render, 269,665 B |
| `tests/p139-ai-wallpapers-withdrawals.test.ts` | new suite (5 tests) |
| `scripts/p139_ai_enhance.mjs`, `scripts/p139_postprocess.py`, `scripts/p139_impl.py` | tooling (repo-local scripts dir) |

Deposits/withdrawals request-creation endpoints, wallet balance logic and security rules were **read but not changed**.

## 3. Backend & Firebase changes

- **Withdrawals POST** now: validates `{uid,id,action}` → requires reason on reject → atomic status claim stores `reason`/`payoutRef`/`processedAt`/`processedBy` → (reject only) refunds `economy/{uid}/coins` in a transaction, exactly once, claim-winner only → writes `notifications/{uid}/withdraw_{id}` and pushes to `supportInbox/{uid}` → ledger entry.
- **Security (§7) — verified by parsing `database.rules.json` in the p139 suite, nothing weakened**: client writes DENIED on `economy`, `inventory`, `depositRequests`, `withdrawals`, `depositReceipts`, `orders` (deny at node or `$uid` level); `depositReceipts` also unreadable by clients; every admin route goes through `requireAdmin` server-side; users cannot credit their own wallet or touch approval metadata — those paths only exist behind the admin SDK.
- **Amounts (§2.4/§4.4)**: deposits validated server-side (integer, MIN 10 / MAX 100000 → `AMOUNT_TOO_SMALL`/`AMOUNT_TOO_LARGE`); withdrawals validated at request time (integer floor, MIN, method whitelist, details) and deducted then via `decrementAmount` with an `INSUFFICIENT_BALANCE` guard.

## 4. How duplicate financial operations are prevented

- **Single status flip**: both handlers mutate `status` inside an RTDB transaction that returns `undefined` unless the row is still `pending` (deposits) / `pending|processing` (withdrawals). A second click, a refresh, a retry after a network error, or two concurrent owners → the transaction does not commit → HTTP **409 `ALREADY_PROCESSED`**. The balance write happens **only** in the code path after a *committed* claim, so only the claim winner can ever credit/refund.
- **Deposits**: credit is one `economy/{uid}` transaction on the approve path only; reject path has no balance write (p139 §2 pins `economy/` appears exactly once in the file).
- **Withdrawals**: the model is **deduct-at-request** (`withdraw.ts` decrements when the request is created). Approval therefore never touches the balance; rejection refunds exactly once via the same claim-winner rule (p139 §1 pins `economy/` appears exactly once, inside the rejected branch).
- **UI double-click protection**: both buttons carry `disabled={…isPending}` (pinned ×2 in p139 §3) and React Query dedupes in-flight mutations.
- **Money safety over UI**: no real payment is auto-sent on withdrawal approval — approval is an accounting state change + notifications; actual payout remains the owner's manual transfer (matches the existing manual rails: USDT TRC20/BEP20/Card details shown to the owner).

## 5. Spec-scenario coverage (§8) — what is tested and how

No admin credentials exist in this sandbox and touching production RTDB from tests is forbidden, so the financial scenarios are enforced as **source-level invariant pins** (the same verification style the repo's 1065-test suite uses), executed against the exact deployed tree:

| Scenario | Enforced by |
|---|---|
| Approve pending deposit → credited once | atomic pending-claim pin + single `economy/` write pin (§2) |
| Approve same deposit twice → no double credit | `cur.status !== "pending"` pin → 409 path |
| Reject pending deposit → no credit | `economy/` count === 1 (approve branch only) |
| Approve pending withdrawal → correct accounting | deduct-at-request pin (`decrementAmount`), no balance write on paid (§1) |
| Reject withdrawal → refund exactly once | single `economy/` write inside `if (action === "rejected")` + claim-winner pins |
| Reject same withdrawal twice → no double refund | `pending/processing` claim pin → 409 |
| Non-owner approve/reject → denied | `requireAdmin` on every admin route + rules pins (write=false) |
| Users credit themselves → denied | parsed rules: economy/orders/depositRequests/withdrawals write=false |
| Invalid amount → rejected | MIN/MAX + AMOUNT_TOO_* pins |
| Live end-to-end click test | **requires the owner's admin login** — not possible from this sandbox; listed under remaining issues |

## 6. Regression check (§9) — result

- 402pay deposits: untouched (no changes to 402pay paths); P118-era pins pass.
- P2P deposits / prop purchases: p134 suite 12/12 + p138 §1 pins pass on the deployed tree.
- Withdrawal methods: request-time flow unchanged (read-only audit).
- Wallet balances: all balance writes still transaction-guarded; counts pinned.
- Support Chat: now ALSO written by withdrawal decisions (same channel deposits use); GlobalChat untouched.
- Notifications: deposit notifications untouched; withdrawal notifications added.
- Partner commissions: untouched (p114/p134 pins pass).
- Trading accounts/challenges: untouched; full suite green except the documented P118 pin.

## 7. Deployment & live verification

- Commit `824d9bc` pushed to GitHub main from a clean worktree on `origin/main` (`c7f5cbe`); the parallel session's uncommitted WIP untouched.
- Vercel Production: `/api/health` 200 at 11:28:12 GMT, HTML `last-modified 11:28:13 GMT`.
- Live bundle checks: the three AI wallpapers serve **200 with the exact new byte sizes** (423,900 / 636,726 / 269,665); the deployed AdminPage chunk contains **two distinct reject dialogs** (deposit keyed on `reference`, withdrawal keyed on `— $amount`) plus `action:"rejected",reason` — i.e. the new withdrawal reason dialog is in the production bundle.
- The withdrawals/deposits server fixes live in the Vercel functions bundle (not publicly fetchable); correctness is enforced by the pinned suite + clean `build:api`.

## 8. Remaining issues

1. **Live click-through with the owner's admin login** — the one step this sandbox cannot perform. Expected behavior after deploy: approve credits once (second click → 409 toast), reject now asks for a reason and notifies the user, both user-visible in the notification center and Support Chat.
2. **Withdrawal "mark paid" payout reference** is accepted and stored by the API (`ref` field) but the UI does not yet send it — a small follow-up dialog if the owner wants to record transfer references from the panel.
3. The AI enhancement regenerated the three artworks — the scenes match the originals, but they are *generative* re-renders; if any specific detail must be pixel-identical, say which and it can be reverted per-file.
4. The full suite's single failure remains the pre-existing P118 §2c→P119 pin (four deleted car JPEGs asserted present) — documented since P119, unrelated to money flows.
