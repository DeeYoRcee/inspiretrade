# InspireTrade on Cloudflare Workers — setup & deploy

P167 migration package. **The worker is code-complete and contract-tested** — it
needs a Cloudflare account (the sandbox has no Cloudflare credentials, so the
live deploy is executed by the owner with the commands below).

## What runs where

| Path | Backend |
| --- | --- |
| `/` static SPA (all wouter routes) | Workers Static Assets (repo-root `dist/` — vite's real outDir, fixed by the P168 audit; `not_found_handling: single-page-application`) |
| `/api/news` (+ `?music=`, `?article=`, `?econ=`) | **This worker** — ported module, firebase-admin → RTDB REST shim |
| every other `/api/*` | streaming passthrough to the existing Vercel deployment (`UPSTREAM_ORIGIN`) — financial authority intentionally untouched |

## One-time setup

```bash
npm i -g wrangler            # or use npx
wrangler login               # (or CLOUDFLARE_API_TOKEN env; needs Workers Scripts:Edit)
npm run cf:deploy            # builds client/ and deploys to <name>.workers.dev
```

Optional (enables the translation + econ-calendar RTDB caches; without them the
news endpoint still serves fresh — its own in-memory cache degrades exactly like
the Vercel module's hiccup path):

```bash
wrangler secret put FIREBASE_SERVICE_ACCOUNT_JSON   # paste the full service-account key JSON
wrangler secret put RTDB_DATABASE_URL               # https://<project>-default-rtdb.firebaseio.com
```

If `UPSTREAM_ORIGIN` differs from the default `https://inspiretrade.vercel.app`,
edit `cloudflare/wrangler.jsonc` `vars`.

## Verification before DNS (do not skip)

1. `curl -s "https://<worker>.workers.dev/api/news?lang=en" | jq '.ok, .count, .calendarOk'`
   — must print `true`, a number ≥ 0, `false|true` (exact same shape as
   `https://inspiretrade.site/api/news`).
2. `curl -sI "https://<worker>.workers.dev/terminal"` — `200` + HTML (SPA fallback).
3. `curl -s "https://<worker>.workers.dev/api/health"` — passthrough to Vercel must answer.
4. Click through the deployed SPA: login → Dashboard → Terminal → Journal.
5. Only after ALL of that: add the custom domain (`wrangler.jsonc` `routes` block
   or dashboard), let Cloudflare issue certificates, then move DNS per the
   rollback plan in `CLOUDFLARE_MIGRATION_REPORT.md`.

## Rollback

Vercel stays fully live and untouched (it remains `UPSTREAM_ORIGIN` for every
non-news API). Rolling back = pointing DNS back to Vercel (TTL 300 recommended
during cutover). No data migration happened anywhere — Firebase layout is
byte-identical (`newsTrans/*`, `econCache/thisweek` written by the REST shim use
the SAME nodes and shapes).
