# PHASE 142 — payouts + admin-audit Firestore quota repair + wallpaper scope

**Date**: 2026-12-09 · **Commit**: `0b88457` (pushed `b971751..0b88457` → GitHub main) · **Vercel Production**: **12:40:20 GMT**, live-verified · tsc clean · build:api + vite pass · p142 suite **5/5** · full suite **1081/1082** (only the long-documented P118 §2c→P119 pin).

---

## 1. Exact Firestore calls responsible for each endpoint

**GET `/api/admin?action=payouts`** (`api/_src/admin/payouts.ts`):
- `collectionGroup("payouts").where("status","==","pending").limit(100).get()` — 1 query;
- `collectionGroup("payouts").where("status","==","approved").limit(100).get()` — 1 query;
- `users/{uid}` profile doc get **per unique uid** (≤100 per call).
→ **~102+ reads per call.** This is already bounded (P96) — the problem was *when* it ran (below).

**GET `/api/trading?action=admin-audit`** (`api/_src/trading/admin.ts:listAudit`):
- `propAudit` query: optional `where uid/aid`, `limit(min(300, limit))` (default 100), in-memory `at` sort.
→ 1 query, ≤100 docs per call (no orderBy → no composite-index dependency; deliberately kept).

## 2. Callers and frequency (frontend audit)

- **Payouts GET**: `AdminPage.tsx` — `useEffect(..., [])` fired it on **EVERY Owner-Panel mount**, regardless of the active tab; plus manual Refresh; plus one reload after each approve/reject. `authedFetch` adds one bounded GET retry on 503 — so quota exhaustion **doubled** each failed load. No background polling; nothing runs after the panel closes (verified — no intervals target these endpoints).
- **Admin-audit**: `PropFirmAdmin.tsx` `useQuery` with **library defaults** — refetch on mount + on every window focus + **3 automatic retries** on failure → up to 8 requests per visit during an exhausted window. The 30s accounts poll (`adminListAccounts`) runs only while that tab is mounted (kept by design — it is the live queue the owner acts on).

## 3. Root cause of the repeated quota consumption

P141 shut down the biggest burner (the 24/7 cron chain). These two endpoints were the next tier: an expensive (~102-read) queue snapshot on every panel mount, and a focus-refetching/retrying audit view — each multiplying reads exactly when the quota was already gone, and each failure landing in the ledger as another visible `quota_blocked` row (the owner's 12:37:54 card shows precisely this loop).

## 4. Files changed (`0b88457`)

| File | Change |
|---|---|
| `api/_src/admin/payouts.ts` (+ `api/admin.js`) | GET: **45 s TTL cache**, `?fresh=1` bypass, payload `asOf`; **every POST invalidates** — the operator always sees the true queue after an action; bounded queries untouched |
| `api/_src/trading/admin.ts` (+ `api/trading.js`) | `listAudit`: **30 s keyed TTL cache** (`JSON.stringify(filter)`); `writeAudit` invalidates on append; bounded query + audit writes untouched |
| `client/src/lib/api.ts` | `503 QUOTA_EXHAUSTED` **fails fast** — no retry (not even the bounded GET retry) against a guaranteed-failing quota |
| `client/src/pages/AdminPage.tsx` | queue **lazy-loads on first Payouts-tab open** (was: every mount); 45 s client freshness; in-flight dedup; **120 s quota backoff for AUTO loads**; manual refresh forces fresh; classified quota toast |
| `client/src/components/admin/PropFirmAdmin.tsx` | all four admin queries: `refetchOnWindowFocus:false`, `retry:false`, bounded `staleTime` (types 5 min, audit/settings 60 s, accounts 30 s); the 30 s live poll stays |
| `client/src/components/layout/ThemeBackdrop.tsx` | **wallpaper scope (owner request)**: the three scenic wallpapers no longer render behind the Dashboard (`/`) or Terminal (`/terminal`); Profile and all other pages keep them; video/canvas themes untouched |
| `tests/p142-payouts-audit-quota.test.ts` | new suite (5) — see §6 |

## 5. Before/after query behavior

| Path | Before | After |
|---|---|---|
| Panel open, Deposits tab | 2 queries + ≤100 profile reads + 1 retry on 503 (~200+ reads possible) | **0 reads** (queue loads only when the Payouts tab opens) |
| Payouts tab open, repeated switches | full re-query each time | ≤1 query / 45 s (+cache), dedup concurrent |
| After approve/reject | GET again (full) | cache invalidated → next GET recomputes once; manual refresh bypasses |
| Audit view: mount + 2 focus switches + failure | up to 8 requests | ≤1 per 60 s per filter, no focus refetch, no retries |
| Quota-exhausted window | every load retried & re-burned | fail-fast (client), cached last-known queue for auto loads, manual refresh still possible |

## 6. Tests and results

- p142 suite **5/5**: cache + `fresh` + POST-invalidation + `asOf` + bounded limits (source **and deployed bundles**); audit keyed cache + `writeAudit` invalidation + audit writes unchanged; lazy/dedup/backoff/toast pins; 4×`refetchOnWindowFocus:false` + 4×`retry:false` + live poll kept; wallpaper scope (`loc === "/" || startsWith("/terminal")`, image branch only); financial-integrity re-pins (P141 deposit resume, withdraw claim, payout `transitionPayout` + economy credit, Security Rules).
- tsc clean; `build:api` + vite build pass; full suite **1081/1082** (documented P118 §2c→P119 pin only).
- Hotspot ranking (§4, code-path based — no metrics guessed): 1) cron chain — fixed in P141; 2) payouts GET per mount — fixed here; 3) audit focus-refetch/retries — fixed here; 4) 30s accounts poll — kept by design, now no-retry; 5) `store.evaluate` (risk engine) — required, untouched; 6) leaderboard — 45 s cache since P115; journal is RTDB (no Firestore burn); `createAccount`/payout POST are rare owner/checkout events.

## 7. Production deployment hash

`0b88457` — deployed **2026-12-09 12:40:20 GMT** (Last-Modified matches the push), live-verified: health 200, `/api/leaderboard` 200 (trading bundle with the audit cache loads and runs), both admin endpoints 401 clean, entry chunk carries `fresh=1`, `QUOTA_EXHAUSTED` ×3, `startsWith("/terminal")`, `staleTime` ×22 / `refetchOnWindowFocus` ×6.

## 8. Can usage now stay within Firebase Spark (free) limits?

**Code-side, yes — by construction**: the remaining Firestore traffic is (a) the trading risk engine (`evaluate` — the product's core, heartbeat+cron-driven), (b) rare owner/checkout/payout writes, (c) all-list endpoints now cached and bounded, (d) the cron chain backed off to near-zero when idle. **But the honest verdict needs Firebase console metrics** — this sandbox cannot read the project's usage graphs, and I did not guess numbers. What the owner should watch for 24–48 h: Firestore *reads/day* should drop to the risk-engine baseline; the panel's orange quota card should stop growing. If reads still exceed the free tier, the only remaining lever is the risk-engine cadence or a plan change — **no billing/plan change was made or will be made without explicit authorization**.

Wallpapers: per the owner's request, the three scenic images are removed from the Dashboard theme background and the Terminal background; the Profile background keeps them (opacity 0.62/0.62/0.58 pins unchanged).
