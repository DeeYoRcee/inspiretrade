# P155 — Smart Notification Center

**Commit**: `2af1735` (with P156 in the same push) · GitHub `main` · **Vercel Production deployed** · tsc **0** · full suite in a clean worktree **1176/1177** (only the long-documented P118 §2c→P119 owner pin) · `tests/p155-notifications.test.ts` **8/8** · live bundle verified.

## 1. Approach — extend, don't rebuild

InspireTrade already had a unified Notification Center (Phase 47): an RTDB `notifications/{uid}` store with a real-time `onValue` subscription, per-entry read state, delete/mark-all, and server-side writes for some financial events. P155 EXTENDS that infrastructure — no migration, no duplicated store, no new dependencies.

## 2. Server-authoritative triggers (all real event sites, idempotent keys)

New shared helper `api/_src/lib/notify.ts`: `pushNotif()` (update-on-stable-key = a retry can never duplicate), `pushTradeDigestNotif()` (atomic RTDB transaction accumulating count + net for rolling digests), `utcDayKey()` (per-day idempotency buckets). Every record carries `category · title · body · url · priority · at · readAt`.

| Event (category, priority) | Trigger site | Idempotency key |
|---|---|---|
| Withdrawal paid (**wallet**, **critical**) / rejected (important) | `api/_src/admin/withdrawals.ts:250` | `withdraw_${id}` |
| Deposit approved (**wallet**, **critical**), purchase approved / rejected (important) | `api/_src/admin/deposits.ts` (3 sites) | `deposit_${id}` |
| Payout approved / rejected (wallet, important) | `api/_src/admin/payouts.ts:174` | `payout_${payoutId}_${action}` |
| Challenge passed = funded account activated / failed (**challenges**, important) | `api/_src/trading/store.ts` (status-transition guarded) | `challenge_{status}_{aid}` |
| Challenge purchased (challenges, important) | `api/_src/wallet/orders.ts` — both real payment paths (coins + 402pay) | `challenge_purchased_${account.id}` |
| Daily-loss-limit approaching (trading, important) | the prop rule engine's OWN `dailyLossUsed ≥ 0.8` metric | `warn_dailyloss_${aid}_${utcDay}` (once/day) |
| Maximum-drawdown warning (**trading**, **critical** — imminent drawdown) | the engine's `drawdownUsed ≥ 0.8` metric | `warn_maxdd_${aid}` (once) |
| Trade open/close flooding → **daily activity digest** (trading, normal) | `recordClose()` — the single choke point for all closes | `trade_digest_${aid}_${utcDay}` (count + realized net accumulate) |
| Level up (rewards, important) | `grantXpOnce()`'s real level-up detection | `levelup_${level}` |
| XP earned (rewards, normal) | only for sources WITHOUT their own notification (`vip_first`, daily/weekly reward claims) | `xp_${source}_${refKey}` |
| Task completed (rewards, normal) | `api/_src/rewards/claim.ts` task-claim | `task_${taskId}` |
| Case opened / black drop (rewards, normal/important) | `api/_src/cases/open.ts` — both paths | `case_${idemKey}` |
| Leaderboard rank moved ≥3 places or crossed the top-10 boundary (community, normal) | computed from the VERIFIED leaderboard rows, matched by exact unambiguous display name | `rank_${period}_${utcDay}` (rolling) |

**Deliberately not fabricated**: no "Withdrawal processing" notification — the current payout flow transitions pending → paid/rejected directly, the processing state is never entered, so no event is emitted for it. No "unusual trading activity" detector was invented beyond the engine's real consistency/breach metrics (`challenge_breached` already notifies through the pass/fail path). No community-interaction notifications — no such user-facing interaction feature exists yet. Trading alerts (the existing `alert` category) continue unchanged.

## 3. Client

- `notification-center.ts`: smart categories (`trading · challenges · wallet · rewards · community`) + `normalizeNotifCategory()` so legacy records read correctly (payout→wallet, challenge→challenges); priority + digest totals on `NotifItem`; the realtime subscription is **bounded** (`limitToLast(140)`) — never a full-collection read.
- `notification-prefs.ts` (new): five category toggles + sound + in-app toast visibility, stored at RTDB `users/{uid}/prefs/notificationPrefs` with a localStorage mirror (the LevelUpCelebration pattern). **Contract, enforced in code and stated in the UI**: critical wallet/challenge records always render in the in-app history — no toggle can hide them.
- `NotificationBell.tsx`: filter chips All / Trading / Challenges / Wallet / Rewards / Community (+ News/Calendar/Alerts/System), per-category icons and colors, critical red-dot + "important/critical" labels, animated unread badge (respecting reduced motion), two-tap clear-all confirmation, animated "All caught up" empty state, per-item delete/mark-read, deep links, notification-settings entry, and **arrival detection** → in-app toast + a tiny asset-free WebAudio chime (both pref-gated; max 3 toasts per burst).

## 4. Verification

- Live bundle: the entry chunk carries the new bell (`All caught up`, `Notification settings`, rank-notification titles) and the prefs path; the profile chunk carries the prefs card copy (`Sound effects`, `In-app popups`, the critical-events guard sentence).
- `tests/p155-notifications.test.ts` (8 tests) pins every trigger site, key, priority, the critical-visibility contract, the bounded read, the confirm-clear, and the honest-scope guarantees (no push dependency, no fabricated event).
- The authed bell/panel UI needs a signed-in account (not available in this sandbox) — the owner should glance at the bell and Profile → Notifications on their device; everything else is verified as above.
- Privacy/authorization: notifications remain per-user RTDB documents under the existing rules; no cross-user reads were introduced; the leaderboard watcher only reads the already-public verified board.

## 5. Files

`api/_src/lib/notify.ts` (new) · `withdrawals.ts` `deposits.ts` `payouts.ts` `store.ts` `orders.ts` `xp-server.ts` `claim.ts` `open.ts` (wired) · `client/src/lib/notification-center.ts` `notification-prefs.ts` (new) · `NotificationBell.tsx` · `components/profile/NotificationPrefsCard.tsx` (new) · `ProfilePage.tsx` · `LeaderboardPanel.tsx` · `tests/p155-notifications.test.ts` (new) · API bundles rebuilt.
