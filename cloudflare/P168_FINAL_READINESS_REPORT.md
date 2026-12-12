# P168_FINAL_READINESS_REPORT.md — InspireTrade Cloudflare Migration: Final Forensic Audit

**Overall status: PASS — ready to deploy when the owner supplies Cloudflare credentials.**
(No deployment, no DNS change, no payment/trading change was made in this phase. 7/7 P168 audit pins pass; suite 1222 tests / 1213 pass / 9 pre-existing failures documented in §7 — none introduced by P168.)

---

## 1. P167 code review — findings and fixes

All P167 files re-inspected line by line against the Vercel sources. Six findings, three of them material:

| # | Severity | Finding | Location | Fix |
| --- | --- | --- | --- | --- |
| F1 | **HIGH (deployment-blocking)** | `wrangler.jsonc` assets directory pointed at `../client/dist`, but Vite's real outDir is the repo-root `dist/` (`vite.config.ts:32` — `outDir: path.resolve(import.meta.dirname, "dist")`). A deploy would have shipped an empty/missing asset tree. | `cloudflare/wrangler.jsonc:15` | Changed to `"directory": "../dist"`; new pin asserts BOTH the vite outDir and the wrangler directory agree (`P168 §E`). |
| F2 | **HIGH (security)** | RTDB REST path building used `encodeURIComponent` per segment, but `.` is unreserved and survives it — a whole-segment `..` would be normalized by the URL parser (real path traversal from a caller-supplied `lang`, e.g. `newsTrans/../../…`). The firebase-admin SDK treats dots as literal key names, so REST semantics diverged from the source module. | `cloudflare/src/rtdb-rest.ts` (`restUrl`) | Whole-segment `.`/`..` are now percent-encoded (`%2e`/`%2e%2e`) so the URL parser cannot normalize them; every other segment stays `encodeURIComponent` (admin-SDK literal semantics). Pinned in `P168 §C`. Note: the Vercel module itself guards this at the caller (`TRANSLATE_LANGS` whitelist, `api/_src/news/index.ts:285`), so this is defense-in-depth for the Worker. |
| F3 | **MEDIUM (behavior divergence)** | The worker rejected HTTP methods outside GET/HEAD/POST/OPTIONS with a CF-side 405 before the proxy — a divergence: the upstream Vercel functions own method validation, and any non-listed method behaved differently through Cloudflare than directly. | `cloudflare/src/worker.ts` fetch entry | Gate removed; the proxy is now fully method-transparent (verified for GET/OPTIONS/DELETE/PUT/PATCH in `P168 §A`). |
| F4 | MEDIUM (behavior fidelity) | The client's real IP was lost through the proxy (Vercel would see Cloudflare egress IPs), changing the one in-repo consumer: the bin-probe per-IP rate limit (`api/_src/trading/index.ts:406`). | `cloudflare/src/worker.ts` (`proxyToVercel`) | Client-supplied `X-Forwarded-For` is stripped (spoofable), then re-set from `CF-Connecting-IP` (edge-set, unforgeable) — trading's IP semantics are preserved. Pinned in `P168 §A`. |
| F5 | LOW (reliability) | Concurrent RTDB token refreshes could stampede the OAuth endpoint (each isolate, each miss). | `cloudflare/src/rtdb-rest.ts` (`getAccessToken`) | Single-flight: concurrent misses share one exchange (pinned: 2 concurrent calls → exactly 1 token POST). |
| F6 | LOW (reliability/observability) | Shim fetches were unbounded, and the ported module's deliberate silent-degrade catches made RTDB failures invisible to monitoring. | `cloudflare/src/rtdb-rest.ts` | All shim fetches carry `AbortSignal.timeout(8000)`; failures emit a secret-free `console.warn` (op, path, status) that Workers observability captures, without changing the degrade behavior. |

**Verified-clean items (no change needed):** relative imports (`news/index.ts` → `../rtdb-rest.ts`, `../music/index.ts`, `../../../shared/econ.ts` — explicit `.ts` extensions work for both esbuild/wrangler and node); the byte-faithful news port (P167 §3 reconstruction pin still passes); music module (zero imports); `TRANSLATE_LANGS` whitelist (`api/_src/news/index.ts:285`) means `lang` cannot reach arbitrary RTDB paths even before the shim hardening; no hidden Vercel-only dependencies in migrated code (no `process.env`, no `res`-object APIs inside the ported logic beyond the adapted handler surface); tsconfig includes `cloudflare/src` and `tsc --noEmit` is clean.

## 2. Proxy compatibility (focused tests added)

`tests/p168-cloudflare-proxy-audit.test.ts §A/§B` prove, with a stubbed upstream:

- **Authorization/Cookie/webhook-* headers** forwarded untouched; **Host** and other hop-by-hop headers stripped (`HOP_BY_HOP` set, `worker.ts`).
- **Query strings/URL encoding** exact (`/api/wallet?action=pay-webhook&ts=…` asserted byte-for-byte on the target URL).
- **Methods** transparent (GET/POST/OPTIONS/DELETE/PUT/PATCH pass un-gated).
- **Request bodies byte-identical** — verified with a non-UTF8-safe binary body (`0x00`, `0xff`, multi-byte): raw bytes reach the upstream unchanged. `Content-Type` preserved. (Bodies are buffered via `arrayBuffer()` — acceptable: webhook bodies are small and Vercel caps request bodies at ~4.5 MB anyway; responses are NOT buffered — `upstream.body` streams.)
- **Response status + headers + streaming body** passthrough, `Cache-Control` and CORS headers forwarded untouched; CF does not auto-cache `/api/*` (no cache rule configured — documented).
- **redirect:"manual"** — a 3xx is returned as-is, never followed (a followed redirect could re-POST and duplicate a settlement).
- **No retries** — exactly one upstream fetch per request; retry policy stays with the payment provider and the backend's own idempotency.

## 3. Payment and webhook safety (read-only audit)

The 402Pay integration is `POST /api/wallet?action=pay-webhook` (`api/_src/wallet/index.ts:166`), a **Standard-Webhooks** signed webhook (`api/_src/wallet/pay402.ts:5`), **fail-closed** without `PAY402_SECRET_KEY`. Through the proxy:

- Raw request bytes reach the handler unchanged — proven by the byte-exactness pin (`§A`).
- Signature verification receives the original body — the proxy never re-encodes; signature headers (`Webhook-Id/Timestamp/Signature`) pass untouched (`§A/§B`).
- Method and query string unchanged; no redirect-following; no proxy-side retries (`§B`).
- Retries cannot introduce duplicate settlement — settlement remains exclusively behind the verified webhook inside the trusted backend (`pay402.ts:24`), which owns idempotency/evidence records; the proxy adds none.
- The only other payment-adjacent webhook found in-repo is Whop's (`api/_src/whop/`) — same proxy path, same guarantees by construction; the Whop secret never touches the worker (verified: no `WHOP`/`PAY402`/`TWELVE_DATA` markers in any built client asset, `§F`).

**No real payment was initiated; no payment configuration, wallet, payout, or settlement code was touched.**

## 4. Firebase REST shim — security and reliability

Audited and hardened (fixes F2/F5/F6). Verified: PEM PKCS8 parsing; RS256 via WebCrypto (P167 §2 verifies the JWT signature against the service-account public key — a real cryptographic round-trip); JWT `iss` = service-account email, scope `auth/userinfo.email auth/firebase.database`, `aud = https://oauth2.googleapis.com/token`; token cached per isolate until near-expiry (isolate isolation is inherent to Workers — each isolate exchanges its own token, acceptable and now single-flight); OAuth errors throw status-only messages (error bodies are never echoed — no secret can leak through an Error); RTDB GET/PUT/PATCH semantics map to admin `get()/set()/update()`; `set(null)` serializes as JSON `null` = node deletion (admin parity, pinned); DB URL trailing slashes normalized; empty paths rejected.

**Memory-only degradation re-verified:** without credentials `get()` misses and writes no-op — exactly the module's documented hiccup path; the news endpoint keeps its full contract. **Isolate-local cache amplification is bounded:** feeds cache = 5-min TTL + per-isolate single-flight; worst case each isolate collects once per 5-min window. The economic calendar already has a cross-isolate RTDB mirror. Upstream RSS feeds are public and tolerate this; the multiplier is isolates, not clients — no duplicate polling of client origin was introduced and no second scheduler exists.

## 5. News API migration and cache validation

Contract parity re-proven (`P167 §4` on the current tree: `{ok, updatedAt, lang, count, items[title,link,source,publishedAt,symbols], calendar[], calendarOk}`); translation (batched, RTDB-shadowed, English fallback), article extraction, music search/stream, econ calendar ranges, 7-day dedup window, 250-item cap — all byte-faithful (P167 §3 reconstruction pin). Cache behavior cannot expose user-specific data: news content is global/public; the handler's `s-maxage` is edge-directive only and CF Workers do not edge-cache Worker responses without an explicit cache rule (none configured). Conditional requests (304 feed round-trips) are preserved by the port.

## 6. Cron and scheduler continuity

- `routeDecision("/api/cron-trading") === "proxy"` and same for `/api/alerts-cron`, `/api/push`, `/api/support`, `/api/health`, `/api/leaderboard` — the risk engine and daily alerts stay on Vercel (pinned `P168 §D`).
- The worker defines **no schedule and no `scheduled()` handler** (`wrangler.jsonc` has no `crons`/`triggers`; pinned) — Cloudflare cannot accidentally execute a financial cron.
- `vercel.json` crons unchanged (`/api/alerts-cron` daily 06:00) and `/api/cron-trading → /api/trading?action=cron-evaluate` unchanged (pinned).

**Owner must verify in the Vercel dashboard before DNS cutover (was not verifiable from the sandbox):** (1) which external scheduler (cron-job.org / GitHub Action / other) hits `/api/cron-trading`, its exact URL and cadence; (2) that it targets the production domain that will remain reachable after DNS moves (the Vercel deployment URL keeps working regardless); (3) Vercel Cron shows the 06:00 daily `/api/alerts-cron` invocation healthy.

## 7. Automated testing — results

- P168 audit pins: **7/7 pass** (`tests/p168-cloudflare-proxy-audit.test.ts`).
- P167 regression pins: **4/4 pass**.
- Full suite on the audited base: **1222 tests / 1213 pass / 9 fail — all pre-existing, none introduced by P168**: `p118-owner-batch` (1, long-documented owner pin), `p125-animated-backgrounds` (1), `p128-backgrounds3d` (2), `p134-p2p-deposits` (2), `p137-themes-uszs-gate` (1), `p157-navigation` (1), `p158-owner-notifications` (1).
- `tsc --noEmit` clean (cloudflare/src included); production build clean (vite → `dist/`).
- Secret-leak scan (`P168 §F`): every built file in `dist/` greps clean for `BEGIN PRIVATE KEY`, `private_key`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `RTDB_DATABASE_URL`, `PAY402_SECRET`, `TWELVE_DATA_API_KEY`; the worker reads secrets only from env bindings (never `import.meta.env`); wrangler.jsonc carries only non-secret vars.

### Repository-state forensic note (transparency)

At this phase's start the sandbox working tree was sitting on an older local commit (`75ce17d`, an ancestor of origin/main) carrying another work session's large UNCOMMITTED changes (deletions/renames the failing pins expect) plus orphan untracked test files (`p113-rampex`, `p124-animated-backgrounds`, `p130-highriskpay`) that test code which does not exist on origin/main. This audit re-based cleanly onto `origin/main` (the deployed truth): the other session's tracked WIP is preserved in `git stash` ("P168-start: snapshot of other-session in-flight tracked changes (base 75ce17d)"), untracked directories and the three orphan test files are preserved under `.p168keep/` (quarantined out of the suite — they cannot pass against origin/main code and are not part of this phase). Nothing was deleted. The 9 pre-existing failures above exist because their pinned code changes live in that unpushed WIP, not on origin/main — resolving that is the owning session's work, outside this phase's scope.

## 9. Performance and cost analysis (estimates from measured code paths)

Measured fact: the ported news handler consumes **6.7ms CPU per invocation** (P168 §G, stubbed feeds — pure compute; Workers billing counts CPU time, not await-wait). Passthrough proxy ≈ 0.5ms CPU per invocation. Assumptions: 8 active hours/day per DAU, 1 news poll/min (alert engine), ~50 reader/article/music requests/day, ~45 non-news API calls/day (client call-site audit). Pricing modeled as Workers Standard: $5/mo including 10M requests + 30M CPU-ms; $0.30 per additional million requests; $0.02 per additional million CPU-ms — **verify current pricing at deploy time**.

| Scenario | News req/mo | Proxy req/mo | Total req/mo | Total CPU-ms/mo | Est. monthly cost |
| --- | --- | --- | --- | --- | --- |
| 100 DAU | 1.59M | 0.14M | 1.73M | 10.7M | **$5.00** |
| 500 DAU | 7.95M | 0.68M | 8.62M | 53.6M | **$5.47** |
| 1000 DAU | 15.9M | 1.35M | 17.25M | 107.2M | **$8.72** |

Static asset requests ride the (free) Static Assets pipeline and are not billed as Worker requests. Subrequests per news invocation ≈ 10 (feeds + translate + RTDB REST) — far inside the 1000/req paid limit.

**Vercel Fluid Active CPU reduction:** eliminated = the `/api/news` function's CPU only (RSS fetch/parse, translation batching, article extraction, music resolution — the highest-frequency endpoint). At 50–80ms estimated CPU per Vercel news invocation (estimate — Vercel-side numbers are not measurable from the sandbox), 1000 DAU would remove ≈ 0.8–1.3 **billion** CPU-ms/month from Vercel. **NOT eliminated:** all financial/auth functions (intentionally preserved), and static delivery (which never billed Fluid CPU). No claim of total elimination is made.

## 10. Observability and rollback

- `wrangler.jsonc` has `observability.enabled` — Worker invocation counts, CPU-ms, error rates and `console.warn` (incl. the shim's `rtdb-rest: … failed (status)`) flow to the Cloudflare dashboard; news latency and 5xx rates read from Workers analytics; Firebase REST failures additionally warn per-call; passthrough failures surface as upstream statuses in the same logs. Recommended weekly review + `wrangler tail` during cutover.
- **Rollback = DNS back to Vercel (TTL 300 during cutover).** It requires NO Firebase data changes, NO payment reconfiguration, NO trading-rule changes, NO balance changes, and NO Vercel destruction — Vercel stays live as `UPSTREAM_ORIGIN` and the financial API origin at all times. The shim writes only `newsTrans/*` and `econCache/thisweek` (same nodes/shapes as Vercel) — no schema migration exists to undo.

## 12–13. Deployment readiness

The package is deployable exactly as prepared; the owner's actions before production:

1. `wrangler login` (or `CLOUDFLARE_API_TOKEN`), then `npm run cf:deploy` → verify on `*.workers.dev` with the 5-point checklist in `cloudflare/README.md` (news contract, SPA fallback, /api/health passthrough, click-through, auth flow).
2. Optionally `wrangler secret put FIREBASE_SERVICE_ACCOUNT_JSON` + `RTDB_DATABASE_URL` (enables the two RTDB caches; the endpoint degrades safely without them).
3. Verify the external cron-trading scheduler (§6 checklist).
4. Only then: custom domain + certificate, then DNS with TTL 300; monitor 24–48h; Vercel remains untouched as rollback.

**Commit for this phase:** P168 hardening (worker.ts, rtdb-rest.ts, wrangler.jsonc) + `tests/p168-cloudflare-proxy-audit.test.ts` + this report — pushed to GitHub main. No Cloudflare production deployment, no DNS change.
