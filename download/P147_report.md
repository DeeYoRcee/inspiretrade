# PHASE 147 — one-attempt claim failure: root cause PROVEN, listen-first repair deployed

**Commit**: `90cbb18` (on `cf1f2f6`) · pushed `cf1f2f6..90cbb18` → GitHub main · **Vercel Production deployed** (live entry chunk `index-CQutgZbW.js`; terminal chunk `TerminalPage-BaePZlUw.js`) · tsc 0 · builds pass · full suite **1118/1119** (only the long-documented P118 §2c→P119 pin).

---

## 1. Why production showed "1 attempt(s)" — the discrepancy EXPLAINED

The screenshot text itself is the proof:

- The message came from the P145 branch that runs when the claim did **not** commit — so P145's code IS live (that string exists only there). **The deployment was not stale.**
- `attempt(s) = 1` + **no** `Original database error:` tail ⇒ `claim.error` was **undefined** ⇒ the transaction resolved `{ committed: false, error: undefined }` — a **CLEAN abort**.
- P145's retry loop was `while (!claim.committed && claim.error && attempts < 3)` — it only retried **errored** attempts. A clean abort skipped the loop → exactly 1 attempt → 503 with `detail = null` → no error tail. The deployed bundle DID contain the retry loop (verified: the same commit's `api/admin.js` passes the pinned §7 bundle checks) — the loop's **condition** was the hole.

## 2. The original database error — EXPOSED (it is: none existed)

There was **no SDK error** because the SDK **never contacted the server**. Read from the actually-bundled source (`firebase-admin` → `@firebase/database` **1.0.8**, `dist/index.node.cjs.js`, `repoStartTransaction` ~L11633):

```js
var currentState = repoGetLatestState(repo, path, undefined);
    // = syncTreeCalcCompleteEventCache(repo.serverSyncTree_, path, excludeSets) || EMPTY_NODE
    //   ← the LOCAL sync-tree cache, never the server
transaction.currentInputSnapshot = currentState;
var newVal = transaction.update(currentState.val());   // callback FIRST runs on this cache
if (newVal === undefined) {                            // our guard: !cur || cur.status !== "pending"
    transaction.unwatcher();
    transaction.onComplete(null, false, transaction.currentInputSnapshot);  // committed:false, error:null
}
```

- On a cold/idle Vercel instance the path's local cache is `EMPTY_NODE` → `val()` is **null** → the claim callback's guard returns `undefined` → **immediate clean abort: `committed:false`, no error, no server contact**.
- **`applyLocally:false` does NOT prevent this** — it only suppresses local event raising (`syncTreeApplyUserOverwrite(..., applyLocally)`, L11677); the first callback evaluation still runs against the cache.
- **The P145 one-shot pre-read (`requestRef.get()`) did not populate the transaction cache either** — `get()` is a one-shot fetch, not a registered view.
- This also explains the whole incident history: claims worked when the instance happened to be warm with a populated view (earlier phases), and fail with "1 attempt" on freshly restarted instances (P145 evidence), and `get()`/list reads kept working throughout because they fetch directly.
- **Stage forensics now prove the chain on every click** (owner §2/§4): `stage=pre-read` (via listen: `rowFound`, `statusBefore`), `stage=claim-cb` (every callback evaluation: `run#`, `curNull`, `curStatus`), `stage=claim-abort` (attempt, path, midStatus, cbRuns) or `stage=claim-error` (original code+message+stack-head), `stage=claim-unconfirmed` (attempt, committed, cbRuns, rowFound, statusBefore, statusAfter, error) or `stage=claimed`/`stage=done` (credited, ledgerLogged). HTTP status + JSON: the 503 body carries the verbatim message; success returns the processed JSON as before.

## 3. RTDB connection lifecycle — findings

- App init/`databaseURL` unchanged and correct (lists + pre-reads worked all along).
- The realtime socket IS reused across invocations of a warm instance; a frozen instance's socket dies and the SDK silently reconnects **on the next operation that needs a view** — a bare transaction was NOT such an operation (it evaluated the empty cache and aborted before networking). That is precisely why "pre-read via `get()`" did not warm anything for the transaction.
- **A registered `on('value')` listener IS the documented mechanism that maintains the view**: the transaction's first evaluation then sees real data, the conditional write is sent, and value mismatches converge via `repoRerunTransactions` (SDK re-runs the callback with the fresh server value). No invented SDK API — everything above is from the bundled 1.0.8 source.
- Retry support: our application-level loop awaits each attempt serially (up to 3, 900/1800 ms backoff); the SDK's internal retry also remains active per attempt.

## 4. Repair (`90cbb18` — pinned by `tests/p147-claim-listen-first.test.ts`)

1. **LISTEN-FIRST claim**: a short-lived `on('value')` on the EXACT path (`depositRequests/{uid}/{id}`) waits for its first server event (also logs `rowFound`/`statusBefore`), then the transaction evaluates the REAL row; `requestRef.off('value')` tears the listener down on **every** path (success, conflict, 409/503 throws) — no socket leak on warm lambdas.
2. **UNIFIED retry**: `while (!claim.committed && attempts < 3)` — clean aborts now retry exactly like errors, **only while a fresh re-read still shows PENDING** (conflicts/missing exit honestly via the pure verdict table — no blind retries, no extra arbitrary layers).
3. **Callback-input forensics**: `stage=claim-cb` logs every callback evaluation; `cbRuns` appears in `claimed`/`claim-unconfirmed` — so a future failure names itself in one click.
4. **No more throttling claims**: the frontend title `"Database briefly throttled — the request is still pending."` became `"The status claim did not land — the request is still pending."` (en/ru/uz) — verified live: neutral title ×1, "briefly throttled" ×0 in the deployed chunk.
5. **Financial guarantees untouched**: exactly-once economy stamp (single `economy/` write), PENDING→APPROVED/REJECTED only via the claim, resume-only recovery for approved-but-unsettled rows, rejection never touches the wallet, owner-only routes, withdrawals untouched this phase.

## 5. Terminal backgrounds (owner item 1)

`ChartToolbar.tsx` (the chart's terminal background picker) now offers **Blindfold / CS2 Nuke / Liquid** (P146 had wired them into the settings panel only). Live-verified in the deployed `TerminalPage-BaePZlUw.js` chunk: `Blindfold ✦ ×2`, `CS2 Nuke ✦ ×2`, `Liquid ✦ ×2` (toolbar + settings panel), `video:cs2-nuke ×6`.

## 6. Authenticated production acceptance — STILL OUTSTANDING (stated honestly)

No owner credentials exist in this sandbox, so tests A/B/C were **not** run against production:

- **A.** PENDING → APPROVED with exactly-once credit — pending owner click;
- **B.** repeat approval → "already approved", balance unchanged — pending owner click;
- **C.** PENDING → REJECTED without credit — pending owner click.

**Owner procedure (2 minutes)**: open Owner Panel → Deposits → Approve a pending P2P row. Expected success. If ANY 503 appears, its text + the Vercel log lines `[admin.deposits] stage=pre-read / claim-cb / claim-abort / claim-error / claim-unconfirmed` now identify the exact layer verbatim — send them and the investigation continues from REAL evidence, not guesses.

## 7. Deployment report

- **Commit**: `90cbb18` · **Changed files**: `api/_src/admin/deposits.ts`, `api/admin.js`, `tests/p145-claim-forensics.test.ts` (pin refresh), `tests/p147-claim-listen-first.test.ts` (new, 7 tests), `client/src/components/terminal/chart/ChartToolbar.tsx`, `client/src/lib/language-context.tsx` (3 languages).
- **Regression tests**: full suite 1118/1119; the P144/P145 suites still pass with honest pin refreshes; the pure verdict table is unit-tested unchanged.
- **Live verification**: `/api/health` 200; entry chunk carries the neutral title; terminal chunk carries the three new picker entries. API bundle provenance is commit-pinned (its stages are pinned by the §7 bundle test); the first owner click will print the new stages in Vercel logs.
