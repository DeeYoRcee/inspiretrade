# P158 — Complete Vercel Fluid Active CPU Forensic Audit

**Project:** InspireTrade · **Repo:** DeeYoRCEE/inspiretrade `main` (`fcc828d` audited) · **Stack:** Vite SPA (client/) + Vercel Functions (api/, 12 top-level functions, Hobby cap) + Firebase (RTDB + Firestore + Auth) · **Region:** fra1 · `maxDuration 60` on `api/quotes` and `api/trading`.

**Read-only audit.** No code, config, data, or environment was changed. Every number in this report is labeled: **[FACT]** (visible in code/config), **[CODE-BASED ESTIMATE]** (derived from code paths with stated assumptions), or **[UNVERIFIED]** (cannot be proven from the repository). **No Vercel dashboard metrics were available** — the repo exposes no usage API, and this audit had no dashboard access (Section 8 lists exactly what must be exported to confirm the model).

---

## Section 1 — Executive Summary

**[FACT]** InspireTrade runs exactly 12 Vercel functions (Hobby hard cap), one Vercel cron (`0 6 * * *` → `/api/alerts-cron`), 6 function rewrites, two payment webhooks, and a **self-continuing trading-cron chain** that re-invokes itself over HTTP and is additionally seeded by every signed-in browser.

Where the CPU goes, ranked by architecture [CODE-BASED ESTIMATE, mechanism FACT]:

1. **The trading cron chain** is the only *continuous* server workload. Every completed hop unconditionally fires the next hop (`fireChainHop`, `api/_src/trading/cron.ts:297`); pacing exists only via the P141 idle-backoff (60 s → 10 min cap) and a 90 s lease. Each *active* hop pages up to 300 positions + 300 orders + 400 accounts **collectionGroup** reads and evaluates every `active` account — **including idle DEMO accounts** (there is no last-active guard — `[FACT]` absence, cron.ts:188-189 checks only `status === "active"`). Even a *fully idle platform* pays: hop → 1 read → skip → schedule next hop, forever.
2. **The client heartbeat fleet**: every signed-in tab POSTs `?action=evaluate` every 10 s (singleton) and GETs `?action=quote` every 3 s per open symbol; the terminal polls `/api/quotes` (2 s forex / 10 s indices per chart, 30 s metals resync, 20 s spot-record flush, 45 s snapshot). Caching (P115-CPU) has cut per-call work sharply, but **invocation count scales with users × open tabs**, and Fluid bills the JS + Firestore-SDK serialization work of each.
3. **Whole-node reads**: `levels`/`leaderboard` read the FULL `economy`/`usernames` RTDB nodes (45 s caches), `payout-stats` seeds from the whole `withdrawals` node once, admin `analytics` reads four whole nodes + paginates **all** Auth users, `live-monitor` sweeps three collectionGroups. JSON serialization of large nodes is real Active CPU.
4. **`/api/news`** fetches and regex-parses **23 RSS feeds** + ForexFactory per cache-miss (5 min feed TTL), triggered by the client alerts engine at 45 s per open page. Pure fetch/parse work with near-zero Firebase — the textbook candidate for free Cloudflare Workers.
5. **The daily alerts-cron floor** runs the full trading sweep + recorder + whole-node alert evaluation + web-push + 23-feed news collection in one 60 s invocation — the single heaviest invocation per day.

**Already optimized (working, [FACT] in code):** merged heartbeat payload (P115-CPU §2), quotes caches + recorder dedupe + fold cache (§3a/b/c), `levels`/`leaderboard` 45 s caches + throttled prune (§5), `snapshot-daily` consolidation (§6), backfill cooldown gates (§7), P113 metrics write-skip, P141 idle backoff, P111.2 cron-only no-op for unauthenticated pings, P148 payout-counter 30 s cache, chat relay polling only as a PERMISSION_DENIED fallback.

**Biggest remaining wastes [CODE-BASED ESTIMATE]:** (a) idle-account evaluation in the cron sweep; (b) the Prop Firm page's 30 s `accounts` poll duplicating the heartbeat; (c) `challenge-types` refetched every 30 s though it is near-static; (d) RSS/news serving from Vercel instead of free edge infra; (e) leaderboard/levels whole-node serialization per cache miss.

---

## Section 2 — Complete Function Inventory

**[FACT] vercel.json**: cron `0 6 * * *` → `/api/alerts-cron`; rewrites: `/api/push`→alerts-cron, `/api/leaderboard`→`trading?action=levels`, `/api/health`→trading (no-action probe), `/api/support`→alerts-cron, `/api/cron-trading`→`trading?action=cron-evaluate`, `/api/payout-stats`→`wallet?action=payout-stats`, SPA fallback (not a function).

| Function (route) | Source | Trigger(s) | Frequency | CPU work | Firebase ops (per invocation) | Unnecessary repetition? | Risk if optimized |
|---|---|---|---|---|---|---|---|
| `/api/trading` | `api/_src/trading/index.ts` (582 ln) | HTTP GET/POST (24 user + 15 admin actions); self-chain `cron-evaluate`; heartbeat kick; rewrites (health/leaderboard/cron-trading) | evaluate: **10 s per authed visible tab**; quote: **3 s per open symbol**; leaderboard: 60 s per open panel; challenge-types: 30 s per Prop page; accounts: 30 s per Prop page; cron chain: continuous w/ backoff; history: on demand | JSON parse; engine evaluation in Firestore transactions; in-memory sweeps/sorts; quote merging | evaluate ≈ 1 tx (3 tx-reads + settings + quotes) + 0–3 writes (P113 skip); order/close ≈ 5–8 reads + 3–6 writes; `levels` = **2 whole-node reads** (45 s cache); `leaderboard` = 2000-row query + N account gets + whole `usernames` read; cron hop = lease tx + ≤3 collectionGroup pages + per-account evaluates | `challenge-types` 30 s refetch (near-static data) — yes; Prop page `accounts` poll duplicates the heartbeat — yes; idle accounts evaluated — yes | CRITICAL: risk engine, SL/TP, stop-out, challenge rules — any change must preserve transactional safety |
| ↳ `trading/cron.ts` | `runTradingCron(45 s)` | self-chain + daily floor + heartbeat kick | continuous | paging sweeps, in-memory status filter, per-account evaluator | 1 backoff-gate read (P141) + 1 lease tx + ≤3 pages + 3 reads/account evaluated + monitoring writes | unconditional chain continuation is by design; idle-platform hops cost 1 read each | HIGH — it is the SL/TP/stop-out authority; backoff guards quota, must not weaken enforcement |
| `/api/alerts-cron` | `api/_src/alerts-cron.ts` (483 ln) | Vercel cron daily 06:00 UTC; POST `/api/push` (subscribe/settings); `/api/support` relay (fallback only); external pingers → **no-op** (P111.2) | 1×/day scheduled; push on user action; support-history 5 s **only when RTDB rules deny the listener** | full trading sweep (60 s budget) + recorder + whole-node alert evaluation + per-alert provider fetches + web-push + 23-RSS news collect + calendar | ~2–4 whole-node reads (`terminalAlerts`, `pushSettings`, `pushSubs`, `pushSeen`) + per-alert writes + per-uid push + the full trading-cron footprint | open-GET no-op already fixed; news collection uncached inside the cron run (5-min cache is per-request-scope only) | MEDIUM — daily floor guarantees the chain re-seeds; support relay is a legacy-rules fallback |
| `/api/quotes` | `api/_src/quotes.ts` (2205 ln) | chart polling 2 s/10 s per chart; metals resync 30 s; snapshot-daily 45 s; spot-record 20 s; admin backfills/purge | see client table (§3C) | provider failover fetch+parse, bar validation/alignment, LZMA decode (backfills), chunked RTDB writes | steady path ≈ 0–2 reads (cached); spot-history full fold = **1 whole `spotTicks/{code}` read (~90k keys, 300 s fold cache)**; recorder per-minute txs (deduped); backfills chunked writes | `snapshot-daily` consolidation already merged 10–12 calls → 1; backfills gated | LOW/MED — read-path; recorder matters for metals candles (no external source) |
| `/api/news` (+music) | `api/_src/news/index.ts` (737 ln) | public GET; AlertsEngine **45 s per open page**; workspace 5 min; econ calendar 10 min | continuous while any user keeps News/alerts open | 23 RSS fetch+regex+dedupe+translate-batch, ForexFactory JSON, article extractor; music dispatch | main path **0 Firebase**; econ path 1 cache write/read | the 45 s alerts poll re-parses only on cache-miss (5 min) — but parse happens on Vercel CPU | LOW — no Firebase, no secrets on the main path → ideal for Cloudflare Workers free |
| `/api/wallet` (+payout-stats) | `api/_src/wallet/index.ts` (215 ln) + pay402/p2p/highriskpay modules | client wallet actions; **402pay webhook** (`pay-webhook`, HMAC raw-body); public payout-stats 60 s visibility-gated | webhook per payment event (provider retries ~28 h); checkout/status on user action; payout-stats every 60 s per visitor | HMAC verification, atomic balance reservations, server pricing, card-health probes | webhook ≈ 8–14 ops (dedupe read/write + claim tx + settlement + notifications); `pay-status` = **whole `payments/{uid}` read**; `checkout` supersede loop = whole `payments/{uid}` read + per-pending writes; payout-stats = 1 cached read (30 s) + one-time seed | `pay-status` whole-node read per check — moderate | **NEVER move/alter financial settlement** — idempotency + HMAC are the safety net |
| `/api/admin` | `api/_src/admin/index.ts` (197 ln) + 22 modules | owner panel only: analytics 60 s, live-monitor 20 s, alerts 30 s, support threads 30 s/15 s, reward-pending 30 s | owner sessions only | **analytics = 4 whole-node reads + Auth `listUsers` ALL pages**; live-monitor = collectionGroups accounts(300)/positions(1000)/trades(3000) + per-flagged trades; payouts = 2 collectionGroup queries + per-row user gets | analytics ≈ heavy (users² serialization); live-monitor ≈ 4300+ docs/call | live-monitor 20 s while the owner keeps the tab open — the single heaviest polling surface | MEDIUM — owner-only; optimizations safe but sensitive (roles) |
| `/api/market` | `api/_src/market/index.ts` + list/buy/cancel | user-initiated (Market/Inventory) | on demand | fragment escrow, coins tx, username registry | list ≈ 4–6; buy ≈ 8–12; cancel ≈ 3 | no (client `use-market` reads RTDB directly every 30 s — **no function hit**) | LOW |
| `/api/referral` (+partner) | `api/_src/referral/index.ts` (315 ln) | client pages; **public `partner-click`** (no auth) on `?ref=CODE` landings | on demand + landing clicks | code ensure/claim txs, counters, milestone grants | 3–9 ops per action | no | LOW — money-adjacent (commissions) — keep server-side |
| `/api/rewards/claim` | `api/_src/rewards/claim.ts` (395 ln) | RewardsPage dialogs, LevelsPage sync | on demand | claim tx, task seeds, auto-grant (createAccount) | 5–12 ops | no | LOW |
| `/api/cases/open` | `api/_src/cases/open.ts` (172 ln) | user-initiated | on demand | crypto RNG roll, idempotency replay | ~7–10 ops | no | LOW |
| `/api/fragments/combine` | `api/_src/fragments/combine.ts` (110 ln) | user-initiated | on demand | atomic inventory tx + createAccount | ~8 ops | no | LOW |
| `/api/whop` | `api/_src/whop/index.ts` | checkout/verify (user); **webhook** (Whop servers, HMAC) | verify on mount (60 s staleTime, no interval); webhook per membership event | HMAC via official SDK, membership retrieve | verify ≈ 3–6; webhook ≈ 5–9 (event dedupe) | no | **webhook must stay** (payment authority) |

**[FACT]** No other server-side execution paths exist: no Firebase Cloud Functions, no scheduled Cloud Scheduler, no external job runners in the repo. The only auth-related server work is `requireUser`'s `verifyIdToken` (JWT verification, cheap, every authed request) — client-side Auth SDK handles token refresh locally (no server polling).

**[UNVERIFIED]** Whether an external minute-level scheduler (Upstash QStash / cron-job.org) actually hits `/api/cron-trading` in production: docs recommend it, no config exists in the repo, and it is env-dependent. If it is NOT wired, the trading chain's continuity depends on browser heartbeats + the daily 06:00 floor — which also means most chain hops happen during user-active hours only.

---

## Section 3 — CPU Hotspot Ranking (top 10)

All **CODE-BASED ESTIMATE** (mechanisms are FACT; numbers assume ≈ **40 daily-active users, ≈ 10–20 concurrently signed-in during UTC 06:00–20:00**, ≈ 2 h average session ≈ 120 active minutes/day, terminal open on most sessions):

| # | Operation | Est. invocations/day | Est. Active CPU per call | Est. daily CPU | Why it ranks here |
|---|---|---|---|---|---|
| 1 | Trading cron chain — active hops (sweep pages + per-account evaluates) | ~200–600 hops (backoff-capped) | 50–300 ms (paging + JS filter) + ~10–30 ms per evaluated account | **20–90 s+ … realistically 1–5 min/day** at current scale, but it is the *only* always-on consumer and scales with account count | collectionGroup paging + in-memory filtering of every active account (incl. idle DEMO) |
| 2 | `/api/trading?action=evaluate` heartbeat | 40 users × 120 min × 6/min ≈ **28,800** | 20–60 ms (tx + quote merge + JSON) | **9.6–28.8 min** | the largest raw invocation count on the platform |
| 3 | `/api/trading?action=quote` 3 s polls | ~40 users × ~1.5 symbols avg × 120 min × 20/min ≈ **144,000** | 8–20 ms (TTL cache hits mostly) | **19–48 min** | highest request count; cache makes each cheap but not free |
| 4 | `/api/quotes` chart bars + snapshot + spot-record | bars: 2 s/10 s per open chart ≈ 40–80k; snapshot 45 s ≈ 6.4k; spot-record ≈ 3.6k | 8–25 ms (12 s bars cache → ~half served from cache); snapshot 30–80 ms; spot-record 20–50 ms | **12–40 min** | many small calls; provider egress happens server-side |
| 5 | `/api/news` (45 s alerts engine per open page + workspace) | ~5–15k (depends how many users keep pages open) | 5 ms cache-hit / **80–200 ms on the 5-min feed-miss parse** (23 feeds) | **2–10 min**, of which most is the periodic RSS parse | pure CPU parse that belongs on free edge infra |
| 6 | `levels` + `leaderboard` (60 s panels + site-wide chips) | ~1.5–5k | 15–60 ms; **whole `economy`/`usernames` node serialization** dominates on cache misses (45 s TTL) | **1–4 min** | whole-node JSON serialization grows with the user base (linear-ish) |
| 7 | Alerts-cron daily floor (full sweep + news collect + push) | 1×/day + handful of push/support calls | likely **15–40 s Active CPU** inside the 60 s budget | **0.25–0.7 min/day** but the single biggest invocation | one-shot aggregation of everything |
| 8 | Admin panel polling (live-monitor 20 s, analytics 60 s, support 15–30 s) | owner-session-bound; e.g. 2 h session ≈ 1.5–3k calls | 30–300 ms (live-monitor sweeps 4300+ docs) | **1–6 min per owner-session-day** | heaviest per-call work in the codebase, but owner-gated |
| 9 | Wallet actions + 402pay/Whop webhooks | tens/day | 20–80 ms (HMAC + tx chains) | <1 min/day | small but **never** to be optimized away (financial safety) |
| 10 | `payout-stats` + `platform-status` + misc public | ~1.5k (60 s per visitor) | 3–8 ms (30 s cache) | <0.5 min | already P148-optimized; near-floor |

**Total [CODE-BASED ESTIMATE]: roughly 45–130 minutes of Fluid Active CPU per day at current scale**, dominated (#2+#3+#4 ≈ 60–70%) by the signed-in client polling fleet. Everything scales **linearly with concurrent signed-in users** except the cron chain and the daily floor (scale with account count) and admin (owner-bound).

⚠️ These are estimates to be *confirmed or corrected* by the dashboard export in Section 8 — invocation counts and CPU-ms per function will immediately validate/rank items 2–6.

---

## Section 4 — Daily CPU Model

Formula (per the phase spec): `daily CPU = invocation count × estimated CPU-ms`. All inputs above; consolidated per subsystem [CODE-BASED ESTIMATE, assumptions stated]:

| Subsystem | Model | Daily estimate | Scales with |
|---|---|---|---|
| Trading heartbeat + quotes (client-driven) | 28.8k×40ms + 144k×14ms + bars/snapshot/record mix | **≈ 40–100 min** | concurrent users × open charts |
| Trading cron chain | 200–600 hops × (100 ms overhead + N_accounts×20 ms) | **≈ 1–5 min** (+ growth ∝ accounts) | total ACTIVE challenge accounts (incl. idle DEMO) |
| News + econ | 5–15k calls, 23-feed parse every 5 min ≈ 288 parses/day × 150 ms | **≈ 2–10 min** | pages kept open; parse is constant-per-TTL |
| Levels/leaderboard | 1.5–5k calls × 30 ms avg (cache) | **≈ 1–4 min** | user base (node size) × open panels |
| Alerts-cron floor + pushes | 1 × 15–40 s + per-user push work | **≈ 0.3–0.7 min** | user base (once daily) |
| Admin polling | owner sessions only | **≈ 1–6 min per owner day** | owner screen time |
| Wallet/payments/webhooks/referral/rewards/cases | user-initiated, tens–hundreds/day | **< 2 min** | paying-user activity |
| Quotes backfills (self-heal, gated) | ≤ 2 min-gated per symbol:tf + cooldowns | **≈ 0.5–2 min** | history thinness (self-limiting) |

**Continues when users are inactive?** [FACT] Only the **cron chain** (by design, backoff to 10 min when idle) and the **daily alerts-cron floor**. The heartbeat/quote/news/leaderboard fleets stop when no browser is open. **[FACT]** The P141 backoff means a zero-account platform's chain costs ~1 read + 1 invocation per 10 min — near-floor already.

**[FACT — important billing nuance]** Fluid bills *Active CPU*, not wall time: provider HTTP waits (Yahoo/Binance/TrueFX fetches inside quotes/evaluate) and Firestore latency are largely *idle*, not billed CPU. The billable CPU is JS execution, JSON parse/serialize (notably whole-node reads and the 90k-row spot fold), crypto (HMAC, LZMA in backfills), and Firebase-SDK work. This is why per-call estimates above are small relative to the 45–60 s wall budgets.

---

## Section 5 — Historical Optimization Audit

**Implemented and verified working [FACT — code + quotes]:**

| Optimization | Where | Status |
|---|---|---|
| Trading cron idle backoff (60 s → 10 min exponential) + quota-aware 503 | `trading/cron.ts:241-244`, P141 | ✅ working — backoff gate costs 1 read; quota-fatals abort the pass (P111.2) |
| Cron lease (single pass) | `cron.ts:119-128` | ✅ |
| Heartbeat merge (evaluate+accounts in one POST) | `use-trading.ts:99`, P115-CPU §2 | ✅ singleton, skipped when `document.hidden` |
| Quote poller refcounting (was 4× per 3 s window) | `use-server-quote.ts:16-29` | ✅ one poller per symbol |
| Quotes caches: bars 12 s fresh / TrueFX 2 s / metals 30 s / Binance proxy 20 s / Yahoo 45 s | `quotes.ts:131+`, P115-CPU §3a | ✅ "every 2nd poll served from cache" |
| Recorder identical-bid dedupe + ≥15 s spacing | `quotes.ts:374-377`, `spot-recorder.ts:101-105` | ✅ |
| spot-history full-store fold cache (300 s; was ~90k-row fold per request) | `quotes.ts:613-634`, P115-CPU §3c | ✅ |
| `levels` 45 s cache; leaderboard 45 s cache + prune ≤1/10 min | P115-CPU §5 | ✅ (per-miss whole-node reads remain) |
| `snapshot-daily` consolidation (was 10–12 invocations per 45 s per tab) | `quotes-context.tsx:15`, P115-CPU §6 | ✅ |
| Backfill atomic cooldown gates + daily budgets | `quotes.ts:181-191`, P115-CPU §7 | ✅ |
| Metrics write-skip for idle accounts (60 s) | P113, `trading-engine.ts:209-228` | ✅ removes the write, **not the reads** |
| Alerts-cron open-GET no-op (uptime monitor killed quota — "77×/6h, 8 RESOURCE_EXHAUSTED") | `alerts-cron.ts:242-243`, P111.2 | ✅ |
| Public payout-stats 30 s cache + one-time seed | P148 | ✅ "visitor traffic never re-reads Firebase per request" |
| Support relay polling only as PERMISSION_DENIED fallback | `GlobalChat.tsx:240-266` | ✅ stops when the RTDB listener works |
| Closed-candle immutability + forming-minute-only writes (metals) | P88 | ✅ |
| Prefs DB read removed (P158 owner change, deployed `fcc828d`) | `notification-prefs.ts` | ✅ one fewer RTDB read per bell mount |

**Remaining gaps / incomplete fixes [FACT — absences]:**

1. **No idle-account guard in the cron sweep** — every `active` account (including never-traded DEMO accounts) is evaluated each active hop; P113 skips only the *write*. A `lastActivityAt`-ordered sweep or an idle-skip window would cut the dominant per-account cost.
2. **PropFirmPage polls `?action=accounts` every 30 s** on top of the 10 s heartbeat payload (double fetch of the same data).
3. **`challenge-types` refetched every 30 s** though the catalog is near-static (owner-managed).
4. **`pay-status` reads the whole `payments/{uid}` node** per check (could be a bounded query).
5. **News RSS parsing runs on Vercel CPU** every 5-min TTL miss; nothing about it needs Vercel.
6. **Leaderboard computes per cache-miss**: 2000-row query + per-trader account gets + whole `usernames` read — could be materialized periodically instead.
7. **[UNVERIFIED]** The external minute scheduler for the cron chain may not be wired in production; if so, chain continuity leans on browser seeds during user hours.

**No regressions found** — all audited P-optimization sites are still present in `fcc828d`.

---

## Section 6 — Free Infrastructure Opportunities (no code changed; classification only)

| Class | Operations | Expected Vercel CPU saving | New-infrastructure limits / costs / security / reliability |
|---|---|---|---|
| **1. Must remain on Vercel** | `pay-webhook` (402pay), `whop webhook` (HMAC raw-body + settlement atomicity), all trading mutations/`evaluate` (risk engine + CRON_SECRET), wallet/payouts, admin, referral/partner (money), `rewards/cases/fragments` (economy writes) | — | These are the financial + security authority. Moving them to any client-facing infra would expose Admin-SDK credentials or break transactional safety. |
| **2. Can move to Cloudflare Workers Free** (100k req/day, 10 ms CPU/req — generous for these) | `/api/news` (RSS+calendar aggregation, 0 Firebase on the main path), `/api/quotes` provider-proxy actions (`bin-klines`, `bin-ticker24`, bars proxy, `feed-status`/`feed-probe`, TrueFX pass-through), possibly `snapshot-daily` | Removes est. items #4–#5 from Vercel: **~4–14 min/day now, and the *only* CPU bucket that grows with visitors, not users** — the biggest structural win | Limits: 100k req/day fits current traffic; CF free has no problem holding 12 s/5 min caches (Workers KV free tier or in-isolate caches). Costs: none at free tier. Security: these routes carry no secrets (news main path is public; quotes are provider proxies) — but `set-provider-key`/backfills must STAY on Vercel (they hold secrets). Reliability: adds a second platform + DNS/rewrite work; failure mode = charts degrade, not money. |
| **3. Can safely use Firebase directly** (no function) | Leaderboard/levels → materialize from the cron into RTDB (`publicStats/leaderboard`, already the P148 pattern) so clients read RTDB instead of invoking `?action=levels/leaderboard`; PropFirm `challenge-types` → seed into RTDB | Kills est. item #6 entirely (~1–4 min/day) and one client poll class | Writes: the cron already runs daily/hourly; one extra RTDB write per cycle. Security: public read-only node, server-written. Reliability: improves (fewer functions). |
| **4. Can move to a FREE external scheduler** | The minute-level trading-chain seed (QStash/cron-job.org hitting `/api/cron-trading`) — replaces "browser seeds the engine" | Makes chain continuity deterministic **without any added Vercel CPU**; chain hops already cost ~1 read when idle | cron-job.org free is unlimited-enough for 1 req/min; secret already exists (`CRON_SECRET`). Reliability: strictly better than browser-seeding. **[UNVERIFIED]** whether already wired. |
| **5. Can execute in the browser** (already does much) | Keep Binance WS + gold-api 1 s + client candle aggregation (already client-side [FACT]); TradingAlertsEngine already local (5 s eval, 0 Vercel calls); the Prop 30 s `accounts` poll and Blotter refetches can read the heartbeat payload instead | Removes the duplicate fetch class (~est. 2–5k calls/day) | No infra change; zero cost; no security impact (read-only, own data). |
| **6. Can be eliminated** | `challenge-types` 30 s refetch (cache or RTDB seed); the daily-loss prefs RTDB write path (already removed by the owner's P158 change); double `accounts` fetch on Prop page | est. **0.5–2 min/day** + latency win | none |
| **7. Requires more evidence** | `spot-record`/`spot-history` (Firebase-coupled metals recorder — CF Workers would need REST writes with different transaction semantics); `live-monitor`/`analytics` heavy sweeps (owner-only; measure first); moving quotes *recorder* off Vercel | unknown until measured | RTDB REST lacks native transactions used by the recorder — needs a design pass before any move. |

**No paid services proposed.** The structural ceiling on Hobby is the 12-function cap, not CPU; moving #2 also *frees function slots*.

---

## Section 7 — Critical Risks (never move to an untrusted client / untrusted infra)

1. **Trading risk engine & settlement** (`store.evaluate`, cron sweep, stop-out, SL/TP, challenge hard-breach): server-only via Admin SDK + Firestore transactions. Any client-side or edge-proxy exposure would let users manipulate pricing/ordering or bypass drawdown enforcement.
2. **Payment webhooks** (`pay-webhook`, `whop webhook`): HMAC raw-body verification, event dedupe (`payEvents/{id}`, `whopEvents/{id}`), exclusive settlement claims — must stay where the raw body and secrets are trusted; provider retries (~28 h) depend on idempotency keys staying stable.
3. **Admin & roles** (`/api/admin`, role matrix, `adminAuth`): owner-only; moving analytics off Vercel must not move the role gate.
4. **CRON_SECRET flows** (`cron-evaluate`, `recorder-step`): any external scheduler must keep the Bearer secret server-side.
5. **Referral/partner money math**, XP grants, case RNG (`crypto.randomInt` server-side): client authority would enable self-reward.
6. **Quotes used for EXECUTION** (`trading/prices.ts` inside evaluate): the executable-quote staleness gate (120 s, `stale` never executes) must stay attached to the evaluator — a client-fetched price must never drive settlement.

---

## Section 8 — Missing Measurements (exact dashboard data required)

**No Vercel usage metrics are accessible from this repository or its integrations — stated explicitly.** The numbers in Sections 3–4 are code-based estimates and MUST be confirmed before optimization work. Export from **Vercel Dashboard → Project → Observability/Usage**:

1. **Functions → Fluid Active CPU (ms)**, per function, Last 7/30 days, grouped daily — validates Section 4 totals per function (`trading`, `quotes`, `news`, `wallet`, `alerts-cron`, `admin` dominate the bill).
2. **Functions → Invocation count** per function per day — validates the model's invocation counts (heartbeat ≈ 28.8k, quote ≈ 144k, bars ≈ 40–80k).
3. **Functions → Duration p50/p99 (ms)** per function — separates billed Active CPU from wall/I-O wait under Fluid.
4. **Function-level breakdown per ACTION** — Vercel reports per *function*, not per `?action=`; `/api/trading` and `/api/quotes` bundle many actions. To split them, a future (non-audit) phase would add one-line response-header timing logs (`x-it-action`, `x-it-cpu-ms`) — noted, NOT implemented here (read-only phase).
5. **Deployment/runtime split** (Node 20 vs 22, Fluid on/off flags) — Fluid Compute settings change billing shape; confirm Fluid is enabled.
6. **Peak periods**: overlay invocation heatmaps with the 06:00 UTC alerts-cron and with owner sessions (admin polling) — identifies whether the floor or the owner panel drives peaks.
7. **Firebase console**: Firestore reads/writes per day (operations dashboard) + RTDB bandwidth — cross-checks the cron sweep's share (Firestore reads ≈ accounts × hops; RTDB bandwidth ≈ whole-node reads of `economy`/`usernames`/`spotTicks`).
8. **Upstash/cron-job.org**: whether `/api/cron-trading` receives external minute hits (resolves the Section 2 UNVERIFIED item).

---

## Section 9 — Recommended Priority (by expected saving × safety × difficulty; NOT executed in this phase)

1. **Confirm with data first** (Section 8 export) — zero risk, decides everything else. *Saving: knowledge.* *Difficulty: trivial.*
2. **Wire the free minute scheduler for the trading chain** (cron-job.org → `/api/cron-trading` with `CRON_SECRET`) — deterministic 24/7 engine without Vercel cron limits; removes dependence on browser seeds. *Saving: reliability + enables #3's full backoff.* *Difficulty: low (config only).* ⚠️ `[UNVERIFIED]` may already exist.
3. **Idle-account skip in the cron sweep** (e.g., skip accounts with no position/order activity since the last successful sweep, or sweep in `lastActivityAt` order within the existing budget) — cuts the chain's dominant per-account read cost; keeps the risk engine fully intact (accounts with open exposure are still prio-0). *Saving: the largest Firestore-side reduction; CPU ∝ active accounts only.* *Difficulty: medium — must preserve enforcement guarantees.*
4. **De-duplicate Prop-page fetches** (drop the 30 s `accounts` poll in favor of the heartbeat payload; stop refetching `challenge-types` every 30 s) — client-side only. *Saving: est. 2–5k invocations/day.* *Difficulty: low.*
5. **Move `/api/news` (+ music dispatch) to Cloudflare Workers free** — pure fetch/parse, no secrets, no Firebase on the main path. *Saving: est. 2–10 min/day AND the only visitor-scaling bucket; frees a function slot.* *Difficulty: medium (deploy + rewrite + keep `/api/news` as fallback).*
6. **Materialize leaderboard/levels into RTDB from the existing cron** (P148 pattern) — clients read Firebase directly. *Saving: est. 1–4 min/day + removes whole-node serialization spikes.* *Difficulty: medium.*
7. **Move the quotes provider-proxy actions to CF Workers** (bars, bin-klines/ticker24, feed-status) — after #5 proves the pattern. *Saving: est. 12–40 min/day bucket's proxy share.* *Difficulty: medium-high (caches + CORS parity).*
8. **Bound `pay-status`** (limitToLast query instead of whole `payments/{uid}` read) — small CPU win inside the financial domain; must preserve webhook-consistency checks. *Difficulty: low, but financial code — treat carefully.*
9. **Owner-panel polling cadence** (live-monitor 20 s → 30–60 s with manual refresh; analytics 60 s → 2–5 min) — owner UX tradeoff, owner's call. *Saving: 1–6 min per owner-session day.* *Difficulty: trivial.*
10. **Evidence-gated**: metals recorder redesign (Section 6 #7) — only after Firestore/RTDB ops dashboards show it matters.

---

*Audit basis: repository `main` @ `fcc828d` (Dec 11), api/_src + vercel.json + client polling table cross-checked by two exhaustive code surveys; deploy `index-BVRM5Qh6` verified live for the separately-shipped P158 notification change (settings removed, notifications always on — that change is NOT part of this audit's code analysis scope and was authorized by the owner in the same message).*
