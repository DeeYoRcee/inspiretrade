# CLOUDFLARE_MIGRATION_REPORT.md — InspireTrade Vercel → Cloudflare

**Status (this phase):** audit complete, migration package code-complete and contract-tested (4/4 P167 pins, suite 1204/1203 — only the long-documented P118 owner pin), **live Cloudflare deploy pending owner account credentials** (the sandbox has no Cloudflare API token — every deployable artifact, secret list, verification checklist and DNS/rollback plan is in `cloudflare/`). Nothing destructive was done: Vercel production remains live and untouched throughout.

---

## PHASE 1 — Infrastructure audit (read-only, verified from code)

### Entry points found (all verified in-repo, none guessed)

- **Vercel functions** (`api/*.js`, esbuild bundles of `api/_src/*.ts`): `news`, `quotes` (3,814 lines), `trading` (4,550), `wallet` (4,976), `referral` (3,825), `whop` (11,402), `admin` (6,852), `alerts-cron` (9,837), `market`, plus `rewards/claim`, `cases/open`, `fragments`. Shared source in `api/_src/{lib,trading,wallet,admin,news,market,quotes,referral,whop,rewards,cases,music,fragments}`.
- **Vercel rewrites** (`vercel.json`): `/api/leaderboard → trading?action=levels`, `/api/health → trading`, `/api/cron-trading → trading?action=cron-evaluate` (the risk-engine cadence), `/api/push` & `/api/support → alerts-cron`, `/api/payout-stats → wallet?action=payout-stats`, SPA fallback `/(?!api/).* → /index.html`.
- **Vercel cron** (`vercel.json crons`): `/api/alerts-cron` daily 06:00 (news collect + push).
- **Not verifiable from the sandbox (marked honestly):** the scheduler that hits `/api/cron-trading` (risk engine cadence) — likely an external cron configured in the owner's dashboard; nothing in-repo references it. It MUST remain wherever it is.
- **Client API surface** (grep-verified): admin ×46 call sites, trading ×28, wallet ×10, referral ×7, quotes ×7, rewards ×6, market ×4, push ×3, cases ×2, whop ×2, support ×2, fragments ×2, payout-stats ×1, leaderboard ×1.
- **Firebase:** every function except `news`'s read path uses `firebase-admin` (`api/_src/lib/firebase.ts`) — Auth ID-token verification, RTDB reads/writes/transactions. `news` touches RTDB only for two caches (`newsTrans/{lang}`, `econCache/thisweek`).

### Migration matrix

| Endpoint | Current runtime | Dependencies | Est. Fluid CPU | Cloudflare compatibility | Risk | Decision |
| --- | --- | --- | --- | --- | --- | --- |
| Static frontend (all routes) | Vercel CDN | none | **zero** (static — Fluid bills functions only) | Workers Static Assets + SPA fallback | none | **MIGRATE** (config ready) |
| `/api/news` (+ music/article/econ) | Vercel fn | fetch-only logic + 2 RTDB caches + Google translate endpoint | **high frequency** (alert engine polls it every minute per active client) + real parse/translate CPU | **full port done** — REST shim covers both caches; module's own graceful-degrade paths make credential-less mode safe | low (public read-only, no auth, no settlement) | **MIGRATE** (ported + tested) |
| `/api/quotes` | Vercel fn | firebase-admin auth (requireUser), RTDB spot-shard writes, Dukascopy/Stooq/TwelveData | high | incompatible (admin SDK, server-side spot recording is market-authority-adjacent) | high if forced | **MUST REMAIN** |
| `/api/trading` (+ leaderboard/health/cron-trading aliases) | Vercel fn | trading engine, SL/TP, drawdown, challenge evaluation, firebase transactions | high | **forbidden by owner rule** (financial authority) | critical | **MUST REMAIN** |
| `/api/wallet` (+ payout-stats) | Vercel fn | payments, payouts, webhooks | medium | forbidden | critical | **MUST REMAIN** |
| `/api/admin`, `/api/referral`, `/api/whop`, `/api/rewards/claim`, `/api/cases/open`, `/api/market`, `/api/fragments`, `/api/push`, `/api/support`, `/api/alerts-cron` | Vercel fn | firebase-admin, settlement semantics, webhook verification | medium | forbidden or settlement-critical | high/critical | **MUST REMAIN** |

**Classification honesty note:** the owner rule (financial safety first) makes every settlement/auth function non-migratable; that is by design, not by lack of effort.

## PHASE 2 — Infrastructure (delivered)

- `cloudflare/wrangler.jsonc` — Workers Paid target, `nodejs_compat`, Static Assets binding on `client/dist`, **SPA fallback** for wouter, `run_worker_first: ["/api/*"]` (assets stay on the free pipeline), observability on, `UPSTREAM_ORIGIN` var, commented `routes` block for the phase-gated custom domain.
- `cloudflare/src/worker.ts` — routing table (`/api/news` → worker port; everything else → streaming passthrough with hop-by-hop header hygiene and forwarded `X-Forwarded-*`), Vercel-style handler adapter, method gate.
- `client/public/_headers` — immutable `/assets/*`, no-cache HTML, nosniff/referrer/HSTS/permissions policy on all static responses.
- Cache rules: **no rule caches `/api/*`** (CF does not auto-cache them); the proxied upstream `Cache-Control` headers are forwarded untouched; static assets immutable.
- Secrets (never in frontend code, never bundled): `FIREBASE_SERVICE_ACCOUNT_JSON`, `RTDB_DATABASE_URL` via `wrangler secret put` — optional; without them the worker runs news in its documented memory-only degrade mode.

## PHASE 3 — Migrated workload (the one safe endpoint, fully)

- `cloudflare/src/news/index.ts` — **byte-faithful port** of `api/_src/news/index.ts` with exactly three import-path swaps (rtdb → REST shim, music + shared/econ with explicit `.ts` for ESM) — pinned by a reconstruction test (`P167 §3`) that fails on ANY other divergence.
- `cloudflare/src/rtdb-rest.ts` — REST-backed shim with the SAME ref surface (`get()/set()/update()` = GET/PUT/PATCH), OAuth2 JWT (RS256 via WebCrypto) exchanged at `oauth2.googleapis.com/token`, token cached per isolate; throws on failure so the ported module's existing catch-blocks degrade to memory exactly as they do on Vercel.
- `cloudflare/src/music/index.ts` — copied as-is (zero imports, pure fetch).
- Response contract pinned by test (`P167 §4`): `{ok, updatedAt, lang, count, items[title,link,source,publishedAt,symbols], calendar[], calendarOk}` — identical to the Vercel handler.
- Firebase data structure untouched: same `newsTrans/*` and `econCache/thisweek` nodes, same shapes, same TTL logic.

## PHASE 4 — Fluid Active CPU elimination (honest accounting)

- **Eliminated by the news migration:** every `/api/news` invocation (feed fetch ×~10, RSS parse, translation batching, article extraction, music resolution) — the highest-frequency endpoint (1 req/min per active client from `AlertsEngine` plus reader traffic). No duplicate polling was introduced; the worker keeps the module's 5-min in-memory feed cache, single-flight collapse and conditional-request behavior byte-identical.
- **NOT eliminated (intentionally):** trading/wallet/admin/quotes/referral/whop/rewards/cases/alerts-cron invocations — the financial core, protected by the owner rule. The passthrough hop does not add or remove their Vercel CPU (functions still execute identically).
- **Static delivery:** static requests never consumed Fluid CPU (functions-only billing) — the frontend move saves Vercel bandwidth/requests, not CPU; stated to avoid an inflated claim.
- **No measured before/after Vercel numbers are claimed** — the sandbox has no Vercel dashboard access; the report will be completed with real numbers from the owner's dashboard after cutover (compare `news.js` invocations + total Fluid Active CPU, week-over-week).

## Estimated Cloudflare cost (ESTIMATE, not a measurement)

Workers Paid $5/month includes 10M requests + 30M CPU-ms. At ~1,000 active clients polling news once per minute (≈43k req/day ≈ 1.3M/month) at ~5–15ms CPU per invocation (≈6–20M CPU-ms/month) the plan covers it with headroom. Static asset requests are free on Workers. Real usage numbers come from `wrangler tail`/dashboard after deploy.

## PHASE 5–8 — Safety, testing, cutover

- Financial/trading/SL-TP/settlement/webhook code: **zero changes** (verified by suite + no-touch diff scope: only `cloudflare/`, `client/public/_headers`, `package.json` scripts, `tsconfig.json` include, new tests).
- Binance WebSocket (P159): browser-direct, display-only, untouched.
- Tests run: full suite 1204/1203; P167 pins (routing, shim memory mode, RS256 JWT signature round-trip verified against the public key, REST verbs, byte-faithful port, contract shape); tsc clean; production build clean.
- **Cutover is phase-gated** (`cloudflare/README.md`): deploy to `*.workers.dev` → 5-point verification (news contract, SPA fallback, /api/health passthrough, click-through, auth flow) → custom domain + certificate → DNS last, TTL 300, Vercel retained as rollback (it remains the live `UPSTREAM_ORIGIN`). Monitoring window 24–48h post-cutover before any Vercel cleanup — and even then the Vercel project itself must stay (it hosts the financial functions).

## What the owner must run (sandbox has no Cloudflare credentials)

```bash
wrangler login
npm run cf:deploy
wrangler secret put FIREBASE_SERVICE_ACCOUNT_JSON   # optional: enables the 2 RTDB caches
wrangler secret put RTDB_DATABASE_URL               # optional
```

Then follow the verification checklist in `cloudflare/README.md` before any DNS change.
