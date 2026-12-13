# PHASE 145 + 146 — forensic claim report & owner background package

**Date**: 2026-12-10 · **Commits**: `337a85d` (P145) + `cf1f2f6` (P146) · pushed `7d69350..cf1f2f6` → GitHub main · **Vercel Production deployed** (verified live: entry chunk `index-87lRMZW4.js`; all 10 videos HTTP 200) · tsc 0 · vite + api builds pass · full suite **1111/1112** (only the long-documented P118 §2c→P119 pin).

---

## PHASE 145 — deposit status-claim forensics & hardening

### Evidence interpretation (new screenshot)

The P144 retryable 503 fired on genuinely PENDING rows. The two messages on the toast are ONE backend path: frontend title `CLAIM_RETRY_EXHAUSTED` → *"Database briefly throttled — the request is still pending. Try again in a few seconds."* + backend message *"The database did not confirm the status claim — the request is still pending."* Rows remained PENDING (nothing was written), and the Firestore quota banner showed NO new entries (latest 12:37:54) — so the failure class is the **RTDB transaction path itself, not Firestore**.

### Exact service/operation under investigation

- **Database**: Firebase **Realtime Database** (admin SDK, service-account — security rules bypassed, so NOT permission denial).
- **Operation**: `db.ref("depositRequests/{uid}/{id}").transaction(cb)` — the atomic PENDING→APPROVED/REJECTED status claim (RTDB has no other compare-and-swap primitive).
- **Aborts without error** = the callback returned `undefined` on a non-pending/missing value (designed abort). **Errors** = the SDK could not fetch/commit over its realtime socket.

### Root cause (class) — why a PENDING row failed

1. **Socket race on idle serverless instances**: a Vercel lambda that sat frozen holds a DEAD RTDB websocket; the claim's first fetch raced the SDK's silent reconnect and failed with a transport error (P144 retried once after 600 ms — often still inside the same dead-socket window; GET worked because earlier invocations in the same warm instance had a live socket).
2. **Stale local estimate**: with the SDK's default `applyLocally: true`, the transaction callback can first evaluate a cached estimate instead of the true server value — an extra clean-abort source on a still-pending row.
3. **Not contention**: nothing else writes `depositRequests/{uid}/{id}`; the frontend already blocks double-clicks (`depMutation.isPending` disables all row buttons); the concurrent-claim loser always exits via the designed clean abort (accurate 409), never the 503.

The ORIGINAL SDK error was previously discarded/truncated (120 chars, no stack) — the owner could never see WHAT failed. That is repaired below; the next occurrence will name itself verbatim in the toast and in Vercel logs.

### Repair (commit `337a85d`, pinned by `tests/p145-claim-forensics.test.ts`, 8 tests)

1. **Authoritative pre-read** (`requestRef.get()`) before the claim: proves the exact path resolves (`stage=pre-read` logs `rowFound` + `statusBefore`) and **warms/reconnects the socket** so the transaction never races it; a failed pre-read surfaces its own verbatim 503.
2. **`applyLocally: false`** on the claim transaction — the callback only ever evaluates the TRUE server value.
3. **Up to 3 attempts** with 900 ms / 1800 ms backoff; every failed attempt logs `attempt`, `path`, and the original error.
4. **The 503 carries the ORIGINAL database error verbatim**: *"The status claim did not commit after N attempt(s) — the request is untouched and still pending. Original database error: `<code>`: `<message>`."* Stage logs add the **stack-head** (`stage=claim-error`, `stage=claim-unconfirmed`). No generic "throttled" substitution.
5. **Evidence set per operation** (owner's required list): request id (redacted to 40 chars in logs), action, full DB path, original error code/message/stack-head, attempt count, committed true/false, statusBefore/statusAfter, wallet/ledger outcome (`credited`, `ledgerLogged` at `stage=done`), API status/JSON (the 503 body itself).
6. **P144 guarantees untouched**: exactly-once economy stamp (`credits["dep:{id}"]` committed atomically WITH the coins), resumable approved-but-uncredited rows, rejection never touches the wallet, pure `deposit-state` verdict table.

### Honest status of the fix

The claim remains the single guard (PENDING → terminal state; the approved state is a CLAIM marker — the financial commit evidence is the economy stamp, and any mid-flight failure leaves the row recoverable with retryable 503s). **Live authenticated verification remains outstanding** — the sandbox has no owner credentials. Per-click evidence now reaches the owner directly: any future 503 shows the ORIGINAL DB error verbatim in the toast, and Vercel logs carry `[admin.deposits] stage=pre-read / claim-error / claim-unconfirmed` with code+message+stack-head.

**Owner acceptance procedure** (safe, 5 min): open Owner Panel → Deposits (hard refresh) → Approve one pending P2P deposit → expect success + exactly-once credit → Approve the same row again → "Request is already approved", balance unchanged → Reject another pending row with a reason → no credit. If a retryable 503 appears, its description now names the ORIGINAL database error — send that text (or the `[admin.deposits]` log lines) and the exact failing layer is identified.

---

## PHASE 146 — owner background package

### Cleanup discovery (the real bug behind "sen boshqa video qo'yib yuboribsan")

Four referenced theme videos were **never published**: `rain-traffic.mp4`, `sword.mp4`, `silver-surfer.mp4`, `porsche-rs.mp4` → 404 → black backdrops; the base terminal loops `rain.mp4`/`snow.mp4` were missing too; `knight.mp4` carried the wrong clip.

### Videos (all re-encoded from the owner's ORIGINAL uploads — 720p, CRF 30, faststart, no audio, frame-verified)

`rain-traffic` (brown rain street), `rain`, `snow` + `cs2-nuke` (snowy Nuke night), `knight` (the owner's Vanquished Knight clip), `sword` (the owner's Sword Girl clip), `silver-surfer`, `porsche-rs`, `blindfold` (2B), `liquid` (silver statue) — **all ten serve HTTP 200 in production**.

### Color brief locked (owner's exact words) — three surfaces each

| Theme | Primary color | Dashboard veil | Profile tint | Terminal vars/dots |
|---|---|---|---|---|
| Rainy Traffic | brown/amber (jigarrang-sariq) | amber veil | amber tint | amber accents |
| Vanquished Knight | pink/black (pushti-qora) on the owner's clip | pink veil | pink tint | pink accents |
| Sword Girl | blue (ko'k) on the owner's clip | blue veil | blue tint | blue accents |
| **NEW** Blindfold | yellow/black (sariq-qora) | yellow veil | yellow tint | yellow accents |
| **NEW** CS2 Nuke | EXACTLY the Snow palette + **snowfall on every surface** | Snow veil + SnowCanvas over the video | icy tint + `bg-fx-snow` CSS layer | snow-blue accents; terminal keeps the video with the snow canvas layered over it |
| **NEW** Liquid | silver chrome on black (my choice) | silver veil | silver tint | silver accents |

Surfaces wired end-to-end: `theme-context` (+3 themes, Premium-gated like the other video themes), `ThemeBackdrop` (veils + snow stack), `PriceChart` (+3 videos, snow weather via the new `canvasOnly` branch), `InstrumentSettingsPanel` (+3 picker entries), `profile-backgrounds` (tints + 3 new entries, no duplicate ids — the procedural Sword Girl placeholder retired), `index.css` (HSL palettes, `--term-*`, navbar dots, `bg-fx-snow`).

### Tests

New `p146-owner-backgrounds.test.ts` (5 tests: assets exist + real content, 3 themes end-to-end, the locked color brief, snowfall on all three surfaces, catalog dedup + knight-slot swap). P143 A/C/F pins honestly refreshed (meta color, P146 veils, re-encoded asset minimums + the three new assets). Full suite **1111/1112** — only the long-documented P118 §2c→P119 pin.

### Live verification (deployed build `cf1f2f6`)

Entry chunk `index-87lRMZW4.js` carries the new theme labels + `errRetryShortly`; `/videos/*.mp4` — all 10 HTTP 200 (blindfold 1.17 MB, cs2-nuke 0.80 MB, liquid 2.7 MB, rain-traffic 1.1 MB, sword 1.3 MB, knight 0.54 MB, …); `/api/health` 200; P143 signatures intact (`depositP2pNote` ×4).
