# P171.1 — FIREBASE API KEY INVALID ON CLOUDFLARE STAGING (forensic report)

**Verdict: root cause identified with Google-side proof. Production is unaffected.**
Owner-reported browser error on staging: `auth/api-key-not-valid.-please-pass-a-valid-api-key`.
No changes were made during this investigation (read-only forensics; nothing deployed, nothing pushed, no Firebase settings touched).

## 1. Root cause (exact)

**The staging bundle was built WITHOUT any Firebase environment variables, so the source-code fallbacks in `client/src/lib/firebase.ts:5-13` were inlined — including `apiKey: "dummy_key"`. The owner's browser then called Firebase Auth with that dummy key and Google rejected it.**

Evidence chain (every step actually executed):

| # | Evidence | Result |
| --- | --- | --- |
| 1 | Init code | `client/src/lib/firebase.ts` — every field is `import.meta.env.VITE_FIREBASE_* \|\| "<dummy fallback>"`; a console warning (`⚠️ Firebase configuration is missing!`) was designed to appear exactly in this case |
| 2 | Sandbox `.env` inventory | Contains **one unrelated variable** (`DATABASE_URL=file:…`, 36 chars) — it is **not** `VITE_`-prefixed, so Vite never inlines it. **Zero `VITE_FIREBASE_*` variables exist in the sandbox build environment** |
| 3 | Staging bundle scan | `dist/assets/index-C3voDcR-.js` (deployed to workers.dev): contains `dummy_key` and `dummy-project`; **zero `AIzaSy…` keys anywhere in the bundle** |
| 4 | Production bundle scan | `https://inspiretrade.site/assets/index-5TgSqv9f.js` (Vercel build): contains **exactly one real `AIzaSy` key** (len 39, sha256 `849a06a99850…`), real `projectId: "inspiretradez-7f020"`, `authDomain: "inspiretradez-7f020.firebaseapp.com"`, `messagingSenderId: "346112103295…"`, `appId: "1:346112103295:web:…"` |
| 5 | Google verdict on the STAGING key (`dummy_key`) | `POST identitytoolkit.googleapis.com/v1/accounts:lookup` → **HTTP 400, "API key not valid. Please pass a valid API key."** — the exact owner-reported error, independently reproduced |
| 6 | Google verdict on the PRODUCTION key | Same endpoint → **HTTP 400 `MISSING_ID_TOKEN`** = the key itself was **accepted** (Google proceeded to the operation, which then complained about the missing idToken, not the key) |
| 7 | dev-mocks excluded | `client/src/dev-mocks/*` — **not present** in the production bundle (0 matches) |

Conclusion: this is a **build-time environment-variable problem**, not incorrect source configuration, not Google-side key restrictions, and not a Worker-secret issue. The pairing apiKey ↔ projectId is valid in production (Google accepts the prod key; production auth works daily).

## 2. Is production affected? — NO

`https://inspiretrade.site` is built by **Vercel**, whose project environment carries the real `VITE_FIREBASE_*` values at build time (evidence: the real inlined config in the production bundle). Production behavior, Vercel settings, DNS, payments, wallet, trading, webhooks: **all untouched by this investigation and unaffected by the staging defect.** The staging defect lives only in the Workers-Assets bundle that this sandbox built.

## 3. Smallest safe fix (proposed — awaiting owner approval)

Mirror production's public Firebase client config into the sandbox build environment, rebuild, redeploy **staging only**:

1. Extract from the public production bundle (they are public-by-design client values — shipped to every visitor of inspiretrade.site) the 5 core values that Vercel actually sets: apiKey, authDomain, projectId, messagingSenderId, appId. Script does this with **no value ever printed to chat or committed** — written only to the gitignored `.env` (verified: `.gitignore` line 2 covers `.env`).
2. Do **not** invent `VITE_FIREBASE_DATABASE_URL` / `VITE_FIREBASE_STORAGE_BUCKET` — they are **absent from the production bundle too** (Vercel parity: unset).
3. `npm run build` → verify the new staging bundle contains the same key hash `849a06a99850…` and projectId `inspiretradez-7f020` → `npm run cf:deploy` (staging workers.dev only).
4. Owner re-tests login on staging.
5. `VITE_ADMIN_EMAILS` / `VITE_VAPID_PUBLIC_KEY`: **zero references in either bundle** — optional for staging parity; noted, not required for the login fix.

Alternative (owner-controlled): the owner supplies the values from **Vercel dashboard → Project → Settings → Environment Variables** and writes them into `.env` themselves (upload); I then rebuild + redeploy staging.

**Explicitly out of scope (per owner's constraints):** no `wrangler secret put` on the Worker (Firebase client config ≠ Worker service-account secrets), no production Firebase console changes, no Vercel/DNS changes, no GitHub push, no new/invented keys.

## 4. Required environment variable names (names only — values never exposed)

Required for the fix (mirror of Vercel's set, extracted from the public production bundle):

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`

Referenced by client code but absent from both production and staging bundles (optional):

- `VITE_FIREBASE_DATABASE_URL`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_ADMIN_EMAILS`
- `VITE_VAPID_PUBLIC_KEY`

## 5. Secrets handling compliance

- No API key value appears in this report, in chat, in the commit, or in any file outside the gitignored `.env` (only sha256 prefixes used as fingerprints).
- Nothing was committed beyond this report (no secrets, no `.env`).
- No deploy, no push, no Firebase/Vercel/DNS change was performed. Awaiting owner approval for the fix.

## 6. FIX EXECUTED (P171.2 — owner-approved "Ha tuzat")

**One additional root-cause nuance was discovered during the fix:** Vite's
project root is `client/` (`vite.config.ts:30`), so `.env` files are read from
`client/`, **not the repo root** — the first remediation attempt wrote the
values to a root `.env` and the rebuild still emitted the dummy bundle. Vercel
is unaffected by this nuance because it injects the values as real process
environment variables, which Vite always reads.

Steps actually executed (all masked evidence, no value ever displayed):

| Step | Result |
| --- | --- |
| 1. Values mirrored from the public production bundle into `client/.env` (gitignored, verified via `git check-ignore`) | ✓ 5 lines; repo-root `.env` also updated (both gitignored); the unrelated pre-existing `DATABASE_URL` line preserved |
| 2. Clean rebuild (`rm -rf dist && npm run build`, 15.43 s) — Vite auto-clean is off because `outDir` lies outside the project root, so a manual clean was required | ✓ entry chunk `index-BX2ScJlG.js` (1,444,502 B) referenced by `dist/index.html` |
| 3. Bundle parity vs production — **5/5 fields hash-identical** (apiKey `849a06a99850…`, authDomain, projectId, senderId, appId); dummy config **not** in active use | ✓ |
| 4. Google verdict on the NEW staging bundle key | ✓ HTTP 400 `MISSING_ID_TOKEN` = **key accepted** (identical to the production key's verdict) |
| 5. Staging deploy (`npm run cf:deploy`) — workers.dev only, no routes/DNS | ✓ 70 new assets uploaded (74 reused unchanged), worker 47.41 KiB, startup 1 ms |
| 6. Deployment confirmation | ✓ **version `56a92e11-4ef3-4cdd-81bf-0d4a517f31a8` at 100% traffic**, author `inspireisback7@gmail.com` (Cloudflare API) |

**Security ledger for the fix:** values exist only in gitignored `client/.env`
and `.env`; the committed helper scripts (`scripts/p171_fix_env.py`,
`p171_verify_bundle.py`) contain regex patterns only, no values; no secret was
printed to chat, committed, pushed, or stored anywhere else. Vercel, Firebase
Console, DNS, payments, trading, webhooks and GitHub were **not touched**.

**Remaining for full P170 §6 closure:** the owner's browser re-test of the
login flow on `https://inspiretrade.inspiretrade.workers.dev` (the only check
that requires a real session).
