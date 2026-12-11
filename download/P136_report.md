# PHASE 136 — Live USD → UZS conversion for Uzbek users in the P2P flow

**Date**: 2026-12-09 · **Commit**: `621ba68` (pushed `6a1079c..621ba68` to main) · **Vercel Production: deployed & live-verified** · TypeScript **0 errors** · p136 suite **4/4** · full suite **1052/1053** (the single failure remains the pre-existing P118 §2c car-JPEG state, untouched since P119).

---

## What it does

Uzbekistan visitors now see the UZS equivalent alongside every USD amount in the P2P Credit Card Transfer flow, in **all three** USD moments:

1. **Deposit mode** — under the transfer amount input, live while typing: `$10.00 ≈ 120,000 UZS`
2. **Prop purchase mode** — under the fixed server-computed challenge price
3. **Confirmation view** — after submission, next to the reference

Each line carries a discreet provenance footer: **"Exchange rate updated 9 Dec, 14:32 · open.er-api.com"**, and when the rate is old it explicitly warns: *"may be outdated — check the latest rate before transferring"* (amber). Users outside Uzbekistan see the existing **USD-only interface**, exactly as before.

## Guarantees kept (pinned by tests)

- **USD is untouched end to end.** Pricing, balances, transaction records, financial calculations — unchanged. The submitted POST bodies are byte-identical (`{ amount: amt, method: "p2p", plan, receiptId, note }` / `{ spec, plan, receiptId, note }`); the conversion never mutates a submitted amount; the approval credit (`coins: (eco?.coins || 0) + (current.amount || 0)`, USD, exactly once) is untouched. No fees, no markups — the raw mid-market rate only, rounded to whole UZS (`Math.round(usd * rate)` → `120,000` grouping).
- **The P2P workflow is unchanged**: same plan choice, same card display, same receipt upload + magic-byte validation, same pending request → owner approve/reject. No admin surface, approval step or receipt verification was modified.

## Exchange-rate architecture (reuse + fail-safe)

**Server** — new `api/_src/lib/fx.ts`, fetched server-side (no CORS, no client key leakage), following the repo's existing external-API idiom (`AbortController` + timeout, as in `duka.ts`):

- **Source chain (both verified reachable before shipping):** ① `open.er-api.com` (returned UZS 12,048.27) → ② `@fawazahmed0/currency-api` via jsDelivr (UZS 12,077.74, 2026-12-08). First success wins. CBU.uz's legacy JSON endpoint 404s from this network, so it was **not** shipped rather than guessing at an unverified URL.
- **Cache:** RTDB `fxCache/usdUzs` `{ rate, at, source }`, TTL 1 hour — survives cold starts; refreshed at most hourly.
- **Sanity bounds** 1,000–1,000,000: a source returning garbage can never poison the cache.
- **Failure semantics (requirement 8):** every source down → the **last successfully retrieved** cached rate is served with `stale: true` (UI warns loudly); **no cache ever → `null` and the UI shows nothing** — a rate is never fabricated, no hardcoded number exists anywhere (test-pinned by regex).
- **`/api/wallet?action=p2p-config`** now returns `{ fx, country }` alongside the existing fields (`fx` is best-effort `.catch(() => null)` — the config can never fail because of it). `country` comes from Vercel's `x-vercel-ip-country` edge header; the endpoint remains **authed** and fails closed.

**Client** — Uzbekistan detection with two independent signals (either suffices): edge geo `UZ`, or device timezone `Asia/Tashkent` / `Asia/Samarkand`. The `UzsLine` component renders the `$X.XX ≈ Y UZS` row + timestamp + stale warning; block-level layout that wraps safely on mobile (the dialog is already `max-h-[92vh]`/`max-w-lg` scrollable); desktop unchanged apart from the extra row. Labels are translated (EN/RU/UZ; AR falls back to EN).

## Verification

| Check | Result |
|---|---|
| p136 forensic suite (source chain + cache + stale/never-fabricate; config + geo wiring; gating + 3 display spots + translations; USD-integrity pins) | **4/4** |
| Full suite | **1052/1053** (only the pre-existing P118 §2c) |
| `tsc --noEmit` | 0 errors |
| `vite build` / `build:api` | ✓ |
| Live entry chunk (`index-DelhF6yt.js`) | contains `fxUpdated`/"Exchange rate updated" + the `P2pDepositDialog` chunk reference |
| Live dialog chunk (`P2pDepositDialog-DOTM_0nQ.js`, 11.4 KB, HTTP 200) | contains `p2p-config`, `p2p-prop`, `UZS`, `≈`, `Tashkent`, `Samarkand`, `fxUpdated`, `fxStale`, `Math.round`, `toFixed(2)`; render context `"≈ … rate … UZS"` confirmed |
| Rate sources (server path) | both reachable at verification time (12,048.27 / 12,077.74) |
| `POST /api/wallet?action=p2p-config` unauthenticated | **401** (still authed, fails closed) |
| `/api/health` | 200 |

**Honest limitation:** the p2p-config endpoint is authed by design, so I could not exercise the live `fx` payload without a user account — the deployed function code path is verified via the built function bundle + the two live source APIs, not an authenticated end-to-end call. The 60-second user-visible check: open the P2P deposit dialog from an Uzbekistan connection/timezone and compare the ≈UZS line against the shown timestamp.

## What was NOT done

- No CBU.uz integration (its documented legacy JSON endpoint returned 404 from every variant tested — shipping an unverified endpoint with a 3-timeout chain would add pointless latency; the two shipped sources are official-rate-grade and verified).
- Nothing else touched: hosting, functions' other endpoints, admin controls, approval flow, receipts — all byte-identical except the config response's two added display-only fields.
