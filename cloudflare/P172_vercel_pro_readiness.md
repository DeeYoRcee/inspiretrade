# P172 — STRATEGIC PAUSE: CLOUDFLARE MIGRATION + VERCEL PRO READINESS

**Status: audit + planning + implementation complete, DEPLOYED TO PRODUCTION (2026-12-13 ~08:00 UTC, owner-approved). Cloudflare migration stays PAUSED and preserved as a rollback/reference option (owner decision: staying on Vercel — nothing on Cloudflare was deleted or changed). The 15-item owner-requested UI batch (themes/levels/mobile/3D case) shipped in the same push — see §9. Production verified: new bundle `index-0jbAUhzo.js`, `rain.mp4` = clean 357,589-byte loop, `/api/health` ok (12 functions).**

---

## 1. Current infrastructure architecture (as verified in the repo, 2026-12-13)

| Layer | State |
| --- | --- |
| **Production** | `https://inspiretrade.site` — Vercel, region `fra1` (`vercel.json`), build `npm run build` → repo-root `dist/` |
| **Serverless** | 12 functions compiled from `api/_src` into `api/*.js` (trading 194 KB, whop 399 KB, admin 294 KB, wallet 213 KB, alerts-cron 349 KB, quotes 172 KB, referral 167 KB, rewards/claim 160 KB, cases/open 150 KB, fragments 147 KB, news 41 KB, market 30 KB) |
| **Function config** | `maxDuration: 60` on `api/quotes.js` + `api/trading.js`; **no memory overrides** (Fluid default); rewrites: `/api/health`, `/api/leaderboard`, `/api/cron-trading`, `/api/payout-stats`, `/api/push`, `/api/support` → internal routes; SPA fallback |
| **Cron** | exactly ONE: `/api/alerts-cron` daily 06:00 UTC (the trading engine runs on a self-continuing chain seeded by the daily cron + client heartbeats) |
| **Data** | Firebase — Firestore (trading accounts/positions/orders, transactions) + RTDB (profile, economy, prefs, chat, fxLive, spotTicks, notifications). Client holds live listeners (profile/economy/notifications/chat) |
| **Cloudflare** | staging-only Worker `inspiretrade` (see §2) |

## 2. Cloudflare staging status — PRESERVED, PAUSED (rollback/reference option)

Nothing was deleted or changed during P172. Exactly what is active right now:

| Item | State |
| --- | --- |
| Worker | `inspiretrade`, account `74a67c006c037ebcfe4f03cb797297bd` (inspireisback7@gmail.com) |
| Active version | `56a92e11-4ef3-4cdd-81bf-0d4a517f31a8` (100% traffic) — includes the P171.2 Firebase client-config fix |
| Staging URL | `https://inspiretrade.inspiretrade.workers.dev` — live, no custom domain, no routes |
| DNS | **untouched** — inspiretrade.site still resolves to Vercel; nameservers unchanged |
| OAuth token | stored in gitignored `.secrets/wrangler/config/default.toml` (0600); revocable any time |
| Migration code | `cloudflare/` (worker 47.41 KiB, wrangler.jsonc with `UPSTREAM_ORIGIN=https://inspiretrade.site`, README, P170/P171 reports) — intact, committed locally |
| Notes | the sandbox cannot HTTP-verify workers.dev (TLS egress block, proven in P170); the `rain.mp4` fix below will ship to staging only with the NEXT approved deploy — no Cloudflare deploy happened during P172 |

## 3. Current Vercel resource usage — dashboard NOT accessible from this sandbox (must be checked manually)

The sandbox has no Vercel token/dashboard session, and inventing numbers is forbidden. **Manual checklist for the owner (Vercel dashboard → project → Usage / Observability):**

1. **Usage page** — monthly: *Active CPU (hours)*, *Provisioned Memory (GB-hours)*, *Function Invocations*, *Fast Data Transfer (GB)*, *CDN/Edge Requests*, *Image Optimization transforms* — record month-to-date + last full month.
2. **Observability → Functions tab** — per-route **Active CPU** + invocation counts: the top route is expected to be `api/trading.js` (heartbeat + cron chain) then `api/quotes.js` (2 s chart polls).
3. `npx vercel@latest metrics` / `vercel billing usage` from a machine where `vercel login` works — prints the same data as the dashboard.
4. Settings → Functions — confirm Fluid compute is on (it is the Vercel default; the code's `maxDuration: 60` maps cleanly).

The §5 estimates below use a code-audit-derived model; once the owner reads the real Active CPU number, scale the table linearly (the model is documented in `scripts/p172_capacity_math.py`).

## 4. Top CPU-consuming functions (ranked, from the code audit)

1. **`api/trading.js`** — every signed-in tab posts `action=evaluate` every 10 s (RTDB/Firestore tx + SL/TP engine + quote fan-out); on top, the self-continuing cron chain reads up to 1000 collectionGroup docs per hop and evaluates every due account (45 s budget, re-invokes itself).
2. **`api/quotes.js`** — forex chart poll every **2 s per open chart** (largest invocation source — ~60% of all invocations in the model), 3 s terminal quote polls, 30 s spot-history resyncs; cold `spot-history` folds the whole ~90 k-row `spotTicks` RTDB node in JS.
3. **`api/quotes.js` `snapshot-daily`** — up to 30 provider sub-fetches fan-out per cache-miss request, triggered by every signed-in tab every 45 s.
4. **`api/news.js`** — app-wide 45 s poll (every visitor incl. logged-out); cold collect = ~15–17 RSS fetches + calendar; the instance cache is 5 min, edge cache is stripped by Vercel.
5. **`api/trading.js` leaderboard/levels** — 2000-row query + N+1 account reads + two whole-RTDB-node reads per uncached request (45 s server cache, 60 s client polls).
6. **`api/alerts-cron.js`** — daily burst: trading sweep floor + whole-node push-data reads + uncached news collect + push sends.

## 5. Capacity estimation (500 / 1,000 / 1,500 / 3,000 MAU)

**Model assumptions (estimates, not measurements):** DAU = 20% of MAU; user mix Light 55% (6 min/day, dashboard only) / Normal 30% (25 min/day, dashboard + 25% time in terminal with 1 chart) / Heavy 15% (120 min/day, terminal with 2 charts); poll inventory from the code audit (evaluate 10 s, chart 2 s, terminal quote 3 s, snapshot 45 s, news 45 s, leaderboard 60 s, payout 60 s); Active CPU per request 12–150 ms depending on type; Fluid region **fra1** (Active CPU $0.184/h, Memory $0.0152/GB-h, Invocations $0.60/1M); Firestore $0.06/100K reads + $0.18/100K writes (Blaze, after free tier); RTDB download beyond 360 MB/day at $1/GB. Full model: `scripts/p172_capacity_math.py`. Treat outputs as **±35% ranges**.

| MAU | DAU | Invocations/mo | Active CPU h/mo | Vercel usage | **Vercel bill (with $20 credit)** | Firebase est. |
| --- | --- | --- | --- | --- | --- | --- |
| **500** | 100 | 5.5 M | 52 | $13.34 | **$20.00** (credit covers everything) | ~$2 |
| **1,000** | 200 | 11.0 M | 105 | $26.68 | **$26.68** | ~$5 |
| **1,500** | 300 | 16.5 M | 157 | $40.01 | **$40.01** | ~$9 |
| **3,000** | 600 | 33.0 M | 314 | $80.03 | **$80.03** | ~$19 |

Invocation mix at 1,500 MAU: chart polls 9.8 M (60%), terminal quotes 3.6 M, evaluate 1.56 M, news 0.65 M, snapshot 0.35 M, leaderboard+payout 0.52 M. Firestore: 8.4 M reads / 3.1 M writes per month.

**Verdict:** the current architecture holds **1,000–1,500 MAU comfortably** (≈$27–40/mo total Vercel cost, single region, no function limits touched). **3,000 MAU needs the optimization batch below first** (otherwise ~$80/mo and the 2 s chart-poll fan-out starts hammering provider rate limits). Firestore crosses its free tier (50K reads/day) already around ~300 MAU — Blaze must be enabled (cost stays small).

## 6. Estimated monthly Vercel Pro cost — official pricing (verified 2026-12-13, vercel.com)

- **Pro $20/mo per seat, includes a $20 usage credit**; new Pro teams get a default **$200 on-demand budget** (configurable, with hard-stop auto-pause available) — set it to protect against surprise bills.
- Metered separately (fra1): **Active CPU $0.184/h**, **Provisioned Memory $0.0152/GB-h**, **Function Invocations $0.60/1M**, Fast Data Transfer / CDN requests (Flat Rate CDN optional), Image Optimization from $0.05/1K, Fast Origin Transfer from $0.06/GB, cron jobs included.
- Fluid compute bills **only while code runs** (I/O waits are free CPU but memory still bills during in-flight).

## 7. Highest-impact optimizations (safest first — none touch trading/SL/TP/wallet/payment authority)

| # | Optimization | Expected effect | Risk |
| --- | --- | --- | --- |
| 1 | **Dedupe AuthPage `<PayoutCounter>`** — it mounts twice (desktop hero + `lg:hidden` mobile) → 2× `/api/payout-stats` + 2× 60 s intervals per visit | −1 stream of duplicate invocations | none |
| 2 | **News polling** — anonymous visitors poll `/api/news` every 45 s app-wide; raise anonymous interval to 120 s + try `vercel.json` edge caching (`s-maxage`) on `/api/news` | −30–50% news invocations | none (AlertsEngine content only) |
| 3 | **Chart-poll back-off when the tab is hidden** (`visibilitychange`) — display-only 2 s chart polls are ~60% of all invocations; pausing them in hidden tabs changes nothing financial | −30–45% total invocations at 1,500+ MAU | none (terminal execution quotes untouched) |
| 4 | **Leaderboard** — raise server cache 45 s→120 s and replace the N+1 account reads with one batched read; drop the dead `useLeaderboard` (whole-node N+1, zero consumers) | −50–70% leaderboard CPU + Firestore reads | none (read-only) |
| 5 | **`spot-history` cold fold** — cache the folded result in RTDB instead of re-reading/folding ~90 k rows per cold instance | big CPU + RTDB-download win on metals traffic | low |
| 6 | **snapshot-daily fan-out** — reuse the per-symbol bars cache before the 30-sub-fetch fan-out | −up to 30 provider calls per miss | low |
| 7 | *(needs explicit approval — trading-adjacent)* pause the 10 s client heartbeat while the tab is hidden (the server cron chain keeps SL/TP evaluation running) | −20–30% trading CPU | medium — requires verifying the cron chain's coverage first |

## 8. Risks and remaining blockers

1. **Firebase staging login is still UNVERIFIED** — P171.2 deployed the real client config (5/5 hash-parity with production, Google accepts the key), but **the owner has not re-tested the login flow on staging yet** (P172 §5 instruction: do not assume it is fixed). Safe verification plan: owner opens `https://inspiretrade.inspiretrade.workers.dev`, hard-refreshes, logs in with Google; if an error appears, send the exact code — no production Firebase/OAuth settings will be touched.
2. **No dashboard numbers** — §5 is a model; plug real Usage-page values before locking the Pro budget.
3. Firestore free tier is already exceeded at scale (~93K reads/day at 1,500 MAU vs 50K free) — **Blaze must be enabled** before growth; cost is single-digit dollars.
4. Quote-provider rate limits (TrueFX/Binance fan-out at 2 s × many charts) become the binding constraint before Vercel CPU does.
5. Single region `fra1` — US users get ~120 ms added latency; acceptable now, revisit if US MAU share grows.
6. The repo currently carries another session's large uncommitted changes (PriceChart v5 migration + React entry rewrite) — they were synced/installed to build cleanly but are NOT mine to review/commit beyond what this phase required.

## 9. Companion delivery in this turn — 15-item UI batch (implemented locally, build+tsc clean, NOT deployed)

1. Theme picker labels smaller (`text-base`→`text-sm`) + locked items readable again (`/60` wash removed) — AllSettings + SettingsPage.
2. Cosmetic unlock model created (`shared/cosmetics.ts`): FREE = dark/light/ocean/forest/skywalker/snow (dashboard), embers (profile), none (terminal); **LEVEL gifts** Knight@1(+Storm), Cosmos@2(+Skywalker, Rain terminal + preview fixed), Rainy Traffic@3, Porsche@4, Liquid@5, Silver Surfer@10, Campfire@20, Lake@30, Mountains@40, Blindfold@50 (each on all three surfaces); **VIP-only** = the 12 dashboard / 13 profile / 8 terminal items the owner listed — level gifts are never opened by VIP (level-only, per owner).
3. Gates enforced in all four pickers + the theme context (live `economy/{uid}/xp` listener → level-up unlocks instantly); unknown/custom ids stay allowed.
4. Prop XP text now computed from the shared table with the P162 1.2× multiplier → **+36–480 XP** ("how XP is earned" card).
5. Theme change now fades in smoothly (remount + CSS animation) instead of popping.
6. "Level titles" → **"Level titles & frames"** (4 languages).
7. Prop roadmap grew: $10,000 @30 (existing free-prop grant, now visible + never double-granted), **$25,000 @40 and $50,000 @50 as new one-ever server auto-grants** (same idempotent mechanism as the $5,000@20 reward).
8. The withdrawal-certificate sentence removed from the normal withdraw note (4 languages) — certificates remain on prop payout requests only.
9. Overview compact on phones + ALL/FOREX/CRYPTO inline to the right of the title.
10. Header no longer overlaps on any phone width (wrap fix; desktop layout unchanged).
11. Calendar phone cells shrunk (h-10) — ~4 rows fit on screen; weekly view also compacted.
12. Dashboard entrance animations → simple fades (StatsCards + route transitions) — less jank.
13. Case opening upgraded: 3D case tips toward the viewer, lid pops, a light beam pours out, reel drops in with scale — server roll logic untouched.
14. Page-level horizontal scrolling eliminated (`overflow-x: clip` + the route slide that caused it removed).
15. Forex Session Tracker + Trader Level cards restyled to the same glass look as Total Net PnL / Win Rate.
Plus: `rain.mp4` regenerated as a clean plain-rain loop (the file had been overwritten with the Rainy-Traffic clip; the original is unrecoverable — git/backup/Wayback all checked; a future owner wallpaper can replace it by dropping a new `rain.mp4`).

**Deployment status (updated): pushed to GitHub `DeeYoRcee/inspiretrade` main as `31fd6d2` + report update; Vercel Git-integration built and deployed production automatically (~3 min). Notes from the push: a 107 MB staging zip that a workspace sync had committed into `download/` exceeded GitHub's 100 MB file limit — it was filtered out of the local-only commits (the file stays on disk, `download/` is now gitignored) and the two lineages were merged (local P170–P172 ⊕ remote P165–169; all 18 merge conflicts resolved in favor of the build-verified P172 tree — merged tree was byte-identical to the verified one). The pre-merge remote tip is preserved locally as branch `backup/remote-main-a44d72f`.**

## 10. Recommended next steps (in order)

1. Owner: test staging login once (§8.1) — closes P171 fully.
2. Owner: read the Vercel Usage page numbers (§3 checklist) and share them — the model gets calibrated with real Active CPU hours.
3. Approve the optimization batch (items 1–6 of §7 are all safe; 7 needs a decision) BEFORE upgrading to Pro — the batch cuts the projected Pro bill by roughly a third at 1,500–3,000 MAU.
4. Enable Firebase Blaze now (required past ~300 MAU; trivial cost).
5. Upgrade to Pro when MAU approaches ~800–1,000 (or when Hobby limits bite); set the $200 default budget + hard-stop.
6. Decide Flat Rate CDN once real Fast Data Transfer numbers exist.
7. Cloudflare stays PAUSED (owner: staying on Vercel) — the staging worker, code and reports remain intact as the rollback/reference option; do not deploy or delete without a new explicit instruction. The UI batch + rain fix are LIVE on Vercel production.
