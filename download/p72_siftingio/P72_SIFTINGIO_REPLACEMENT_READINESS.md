# PHASE 72 — SIFTINGIO INTERNAL DATA QUALITY & FULL REPLACEMENT READINESS AUDIT

Date: 2026-11-28 (sandbox UTC, Saturday) · Predecessors: P71 (probe), P70/P69 (gold-api audits)
Evidence: `download/p72_siftingio/` (census, same_instant, headers) · Scripts: `scripts/p72-*.sh/.py`
Mode: **READ-ONLY** — 0 production changes, 0 RTDB writes, 0 deployments, 0 commits. SiftingIO requests used: **28** (declared budget 28; quota 10,000/month → 29 total used, `x-quota-used` header-verified). Stop-on-401/403/429 armed; zero hits.

---

## 1. Executive verdict

**NOT READY — DO NOT REPLACE YET.**

SiftingIO's historical M1 pipeline is genuinely strong (§3), but three findings block replacement today:

1. **Commercial blocker (hard stop).** The official pricing page states the Free plan is *"Internal, non-commercial use. Individual usage"*. Customer-facing display is explicitly sold at **Pro ($239/mo per market, Commodities)** and Ultra ($639/mo). InspireTrade is a customer-facing production app → legal use requires Pro. Gold-API is free, keyless, unlimited, and its commercial use was already verified as permitted in P69.
2. **The live-trade feed fabricates liveness on closed sessions.** During Saturday's closed market (06:26–06:54 UTC, 12 cycles) `last/trade/commodities/XAUUSD` kept returning the frozen Friday-close price (3654.4271–4927, spread $0.066; 4 of 11 consecutive pairs identical) **with fresh millisecond timestamps and varying sizes** (22–64). A client keying staleness on the timestamp — exactly what InspireTrade's `>600s frozen-stamp` detector does — would believe the market is LIVE all weekend.
3. **The bars endpoint served a transient phantom page.** At 06:04:39Z a "today" query returned 60 candles labelled Nov 28 05:05–06:04 (v = 20–35). Proof they are fabricated/stale, not real: (a) 0/60 exact OHLC and 0/60 (o,c) matches in the 3,991-bar finalized census; (b) best alignment is an **−11h offset** (census Fri 18:05–19:04Z, mean |Δc| = $0.97 — a *different aggregation* of that period, not a relabel); (c) re-querying the same window later returns **0 bars** (verified twice: 06:26+ cycles and the final full-day re-check). This is precisely the "false weekend candle" defect class InspireTrade spent Phases 27–28 eliminating in its own pipeline.

What survives in SiftingIO's favor — and why a Phase 73 re-evaluation is defined, not dismissed: honest empty responses on closed sessions from the bars endpoint, a clean 3-day census, zero revisions after publication, correct Thanksgiving early-close handling, 10,000 free calls/month, true 1m–1mo OHLCV with cursor pagination, WebSocket with bid/ask, and 10+ years of history.

## 2. Same-instant consistency results

Design: 12 cycles × 155s (~31 min, 06:26–06:54 UTC). Per cycle: `last/trade/commodities/XAUUSD` + one bars query `[M−2min, M]` (in-progress + 2 closed minutes). Market state: **CLOSED** (Saturday; census proves last real bar Fri 21:59Z). Limitation: the in-progress-vs-final revision experiment could only run on a closed market — an open-market repeat (Friday session) is deferred to Phase 73.

| Observation | Result |
|---|---|
| Live price vs candle range | **Unmeasurable on closed market** — every bars query returned `data: []` (12/12 cycles), while trade kept emitting |
| Trade within candle range | 0/12 measurable (no candles served) |
| Candle changes after close | No candles existed to change; final full-day re-check: **0 bars for all of Nov 28** — no phantom persisted |
| Recent candles delayed/revised? | Not served at all when closed (honest); revision check on OLD window (Nov 26 15:30–16:00Z, fetched 2 days apart): **0/124 fields revised — byte-identical** |
| Discrepancy repeats? | P71's $13.28 anomaly is now fully explained: the "same-minute" candle was part of the **phantom page** (h=3641.15, a stale −11h aggregation), compared against the frozen Friday-close trade (3654.43) — phantom proven by §1-3 evidence |
| Commodities vs forex venues | Both served the Nov 26 window with slightly different values (e.g. 15:36 open 3573.303 vs 3573.500) — two sub-feeds; same envelope, same quality pattern |

The 06:04 phantom episode, step by step: 06:04:39Z → 60 bars "Nov 28 05:05–06:04" (3639–3643, v=20–35); 06:26–06:54Z → every recent window empty; final re-check → 0 bars all day; census (fetched in between) → nothing after Fri 21:59Z. Interpretation: the recent-window server cache (docs: "recent / in-progress windows cached server-side for 5 minutes") can serve a **relabeled stale internal snapshot** on a closed market; it self-corrects only after cache expiry. Not assumed — each step is evidenced above.

## 3. Historical M1 coverage results

Census: `hist/commodities/XAUUSD/bars` 1m, 2026-11-25 00:00Z → 2026-11-28 00:00Z, full pagination walk (2 pages × ≤2000, `next_cursor` chain, final page cursor ABSENT — walk complete).

| Check | Result |
|---|---|
| Pagination correct | YES — cursor `U0ZUQ00xfDE3OTU2ODQ4MDAwMDA` decodes to `SFTCM1f\|1795684800000` (feed-tag + epoch-ms boundary); sequential continuation; clean termination |
| Missing minutes | 3,991/4,320 (92.4%). Missing = 210-min Thanksgiving break (Thu Nov 26 19:30→23:00Z — legitimate early-close/reopen) + 120-min weekend tail (Fri 21:59Z→window end). **Zero unexplained micro-gaps (1–5 min) in 3 days** |
| Duplicate timestamps | 0 |
| Timestamps | 100% epoch-ms, 100% aligned to 60,000 ms (UTC minute opens) |
| Ordering | Strictly ascending across both pages |
| OHLC integrity | 0 violations of h≥max(o,c), l≤min(o,c), h≥l in 3,991 bars |
| Flat minutes | 34/3,991 (0.85%); `v` present on 100% of bars (min 5,850, median 41,264, max 6.1M — source-reported counts, not traded volume, per methodology) |
| Latest candle | Census window's last bar Fri 21:59Z is finalized; Nov 28 (closed) honestly empty |
| Revisions after publication | **None** — Nov 26 window byte-identical after 2 days |

Conclusion: for *real session data*, historical quality is excellent — holiday/weekend sessions handled correctly, no fabrication inside finalized windows, no revisions. All fabrication observed was confined to the *recent-window cache on a closed market* (§2).

## 4. WebSocket feasibility (docs-only, no client built)

- Free plan supports `com` product ("Commodities spot prices (XAUUSD, WTIUSD, NATGAS, …)"): 1 connection, 5 symbol subscriptions — **sufficient** for InspireTrade's 1 XAUUSD stream (XAG would make 2).
- Endpoint `wss://stream.sifting.io/ws/v1?key=<API_KEY>`; ack echoes tier/limits; ops `auth/subscribe/unsubscribe/ping`; snapshot tick on subscribe before live frames.
- **Bid/ask included** in tick frames (b/B, a/A) — gold-api offers neither. Methodology caveat: the book is *synthetic* ("fair price ± half-spread, can never cross by construction"), not a real top-of-book; useful for display, not an order-book proxy.
- Keepalive: server closes after 90s idle with **no client frames** (inbound traffic does not reset the timer) → ping at ≤60s required. Errors keep the connection open (`{"f":"error","code":...}`) — reconnect/resubscribe logic is still the client's job; reconnect/backoff semantics beyond idle-timeout are not documented (gap).
- Verdict: feasible technically, but WS cannot fix §2's findings (frames come from the same engine) and the free plan is non-commercial anyway. **REST polling remains the safer first implementation** — it matches the app's existing transport, quota is ample, and session gating must live server-side regardless.

## 5. API quota and commercial-use findings (official docs only)

| Item | Verified fact | Source |
|---|---|---|
| Free monthly quota | 10,000 REST calls/mo (header `x-quota-limit: 10000`, `x-quota-used` increments per call) | Pricing page + measured headers |
| Free rate limit | 60 req/min; burst bucket measured `x-ratelimit-limit: 5` | Docs + headers |
| Free WS | 1 connection · 5 subscriptions | Pricing page + WS ack example |
| History | "10+ years of history" on every tier; 1m–1mo intervals | Pricing + bars docs |
| **Commercial use** | **Free = "Internal, non-commercial use. Individual usage"; Builder ($79/mo) = "Internal use and personal side projects"; Pro ($239/mo)/Ultra ($639/mo) = "Includes commercial use and customer-facing display"** | Pricing page (explicit) |
| Retention/access restrictions | None documented beyond plan tiers; Terms of Use page itself is not publicly reachable (404) — access/redistribution "governed by our Terms of Use" per the site-wide Market data notice | Disclaimer page |
| Attribution/redistribution | **No attribution or redistribution clause found in any public page** — cannot claim permission; the Market data notice defers to the (non-public) Terms of Use | All fetched pages |
| Upgrade path if usage grows | Commodities: Free → Builder $79/mo (250k calls) → Pro $239/mo (5M, commercial + customer-facing) → Ultra $639/mo (unlimited) | Pricing page |

**Production quota math (if migration ever proceeds):** current client-side 1s browser poll must move behind `/api/quotes` (30s TTL overlay already exists) → steady state ≈ 2 trade calls/min + recorder 1/min + occasional bars ≈ ~130k calls/mo → exceeds Free (10k), fits Builder (250k) in volume but Pro is the first commercially-permitted tier. **Assumption flagged:** exact per-call pricing of "pay-per-call x402" not evaluated; per-market prices on pricing page list "from $79/mo" — annual billing −20%.

## 6. Current Gold-API dependency map (from read-only repo audit)

Only two production endpoints exist: `GET /api.gold-api.com/price/XAU` and `/price/XAG`. The `/ohlc` and `/history` endpoints have **zero production references** (P69/P70 test tooling only). `GOLD_API_KEY` is referenced only in docs/test scripts — **no production code reads it** (keyless endpoints).

Five independent call sites (no dispatcher abstraction; literal URL inlined at each):

| # | Location | Purpose |
|---|---|---|
| 1 | `client/src/lib/market-data.ts:1212` (`spotPoll`, shared 1s ticker :1174–1195) | Browser live spot + client self-recorder; backoff, frozen-stamp weekend branch (>600s, :1225–1237), provider `updatedAt` honored (:1222) |
| 2 | `api/_src/quotes.ts:204` (`fetchSpot`) | Server spot overlay — 30s TTL (:194), >10-min stamp = closed market (:195,211), fail-open; stooq/Yahoo bar-tail painting; Market Watch batch |
| 3 | `api/_src/lib/spot-recorder.ts:76` (`fetchSpotSample`) | Server recorder — trading-cron chain hop, ≥15s claim gap, session gate, 2% glitch guard, `providerMinuteBucket`, `foldSample` → RTDB |
| 4 | `api/_src/trading/prices.ts:73` (`fetchSpot`) | Execution mids (5s TTL :30) — **deliberately fail-closed** (503 on outage, never substitute instrument) |
| 5 | `api/_src/alerts-cron.ts:315` | Daily alert evaluation + recorder floor (prev-day range from Yahoo — gold-api has no OHLC) |

Provider identity also embedded in: `shared/terminal.ts:44–56` (instrument catalog `spotCode`, `feedLabel`, `SPOT_PRICE_BANDS`), symbol maps (`quotes.ts:193`, `prices.ts:70`, `market-data.ts:1340`, `spot-recorder.ts:39–40`), badge string `PriceChart.tsx:2621` (`provName="gold-api"`), feed messages (`market-data.ts:1670,1683,1685`), status disclosure (`quotes.ts:571`).

Data flow: provider (30s cadence, `updatedAt` stamp) → client 1s recorder (localStorage 3-day cap, flush `POST /api/quotes?action=spot-record`) + server recorder (trading-cron self-continuing chain, Firestore lease) → **RTDB `spotTicks/{XAU|XAG}/{minuteEpochSec}` = `{o,h,l,c,s}`** (s = 1s samples ≤60; **s=0 = provider-origin bar**, e.g. TwelveData backfill) → `aggregateBars` (`shared/terminal.ts:269`) / server tf>60 fold → client REST polling (`QuotesProvider.subscribe` + `mergeSpotTail` live-bucket painting + 30s resync). Execution path is parallel and same-provider by design (Phase 18 contract).

Status semantics (`shared/spot-recorder-core.ts:98`): delay = provider stamp age → **LIVE ≤15s / DELAYED ≤90s / STALE beyond / ERROR ≥3 fails**; thresholds tuned to gold-api's 25–35s cadence (test-asserted). Weekend: stamp-age >600s = frozen branch; `marketHours` NY-session engine (metals Sun 18:00 → Fri 17:00 NY, daily 17–18h NY pause) gates all write doors; `purge-weekend` admin action exists.

Vercel: 12/12 functions (Hobby limit). A swap touches 4 bundles' *sources* (quotes, trading, alerts-cron, admin-transitive) rebuilt via `scripts/build-api.mjs`; bundles are committed → source edits are inert until rebuild. No new function needed — `/api/quotes` dispatcher absorbs provider work.

`.time` crash note: `client/src/lib/market-data.ts` remains the structural suspect (snapshot poisoning + empty-payload emission, both already fixed in P63R/P77) — a provider swap must not touch snapshot logic without re-reading those fixes.

## 7. Exact proposed replacement architecture (design only — NOT implemented)

**Principle: one seam, server-side only, session-gated, provider-tagged.**

1. Introduce `api/_src/lib/sifting.ts` — the single SiftingIO client: `getSpot(code) → {price, size, providerAtMs, isStale}` (wraps `last/trade/commodities/XAUUSD`) and `getBars1m(code, start, end)` (wraps bars + cursor walk). Key read from `process.env.SIFTING_API_KEY` **server-side only** — never in any client bundle; the browser's direct gold-api poll (site #1) is rerouted through the existing `/api/quotes` dispatcher (30s TTL cache + 60 req/min client-side pacing budget).
2. Route all five call sites through this seam (quotes overlay, recorder, execution mids, alerts, client proxy). No new Vercel function; rebuild the 4 affected bundles (`quotes`, `trading`, `alerts-cron`, `admin`).
3. **Staleness model must be re-designed, not ported.** SiftingIO's trade timestamps are always-fresh (§2) → `healthFromDelay` on stamp age would report LIVE forever on weekends. Replacement: session-aware staleness = `marketHours().open ? now − last_price_change : CLOSED` (price-change age, not timestamp age), keeping LIVE/DELAYED/STALE labels for open sessions and honest `MARKET CLOSED` otherwise. Thresholds re-tuned after Phase 73 measures SiftingIO's real open-market cadence.
4. Recorder unchanged structurally: same `providerMinuteBucket`/`foldSample`/s≤60 schema; `s=0` reused to tag SiftingIO-origin bars; glitch guard (2%/30-min) retained; closed-session gates stay — they are what would have caught the §2 phantom.
5. Server-side quota budget (TwelveData pattern): `config/siftingUsage/{date}` counter + 60 req/min pacer + `Retry-After`/429 handling with fail-closed execution (503 preserved from `prices.ts`).
6. Frontend: `provName` from provider tag in stored data (not a constant); keep `SPOT_PRICE_BANDS` re-derived for the new basis; no chart schema changes.

## 8. Historical transition strategy (no silent mixing)

- **Never merge inside a candle series.** Existing `spotTicks` (gold-api basis) stays untouched — values, semantics, and `feedLabel` history preserved verbatim.
- Migration instant T (a UTC minute, chosen in an open session): every bar with `t < T` keeps provider=gold-api; every bar with `t ≥ T` is provider=siftingio. Tag bars individually (`{...,p:"sio"}` on new writes) so any reader can segment the series; `spot-history` serves the single continuous candle series but the chart shows a provider-boundary marker at T and the feed badge discloses the basis change.
- No backfill over the seam: SiftingIO bars must NOT overwrite or pre-fill minutes owned by gold-api history (and vice versa) — the `s=0` provider-envelope protection in `quotes.ts:634` extends to per-provider identity.
- Known consequence, stated openly: a **basis seam at T** (mean |Δo| ≈ $1.24, |Δc| ≈ $0.99, mixed signs per P71 §4). Mitigations: pick T at a session boundary (weekend close Sun 23:00Z) so the seam coincides with a natural gap; re-anchor `SPOT_PRICE_BANDS`; execution mids switch atomically with the chart (Phase 18 same-provider contract preserved).
- Rollback: provider tag makes the swap reversible — stop writing siftingio bars, resume gold-api writes; both series remain queryable by tag.

## 9. Risks and unresolved questions

1. **Commercial terms (blocking):** Pro $239/mo/market required for customer-facing display; public Terms of Use unreachable → redistribution/attribution obligations unverified. Do not proceed without the actual Terms text.
2. **Open-market same-instant behavior unverified (blocking):** all same-instant data was closed-market; in-progress-vs-finalized revision behavior, trade-vs-bar consistency during live sessions, and true cadence are unknown. Phase 73 must run the identical 12-cycle design during an open session (Fri or Mon).
3. **Recent-window cache integrity (blocking):** one proven phantom page on a closed market; unquantified for open markets. Phase 73 adds a "closed-market recent-window probe" every hour to measure phantom frequency/duration.
4. **Staleness semantics:** SiftingIO gives no stale/closed signal on the trade feed (fresh stamps on frozen price); the snapshot endpoint's 503 `stale_snapshot` is documented but untested. Client-side staleness must be derived from session engine + price-change age.
5. **Basis seam:** ~$1 mean offset vs gold-api spot; `SPOT_PRICE_BANDS` and the Duka-BID offset measurement (`diag/spotOffset`) would need re-measurement on the new basis.
6. **Quota vs UI:** browser 1s direct polling is incompatible with both the key secrecy rule and the quota — the quotes-proxy reroute is mandatory and changes client latency characteristics slightly (30s TTL already the design).
7. **WS reconnect semantics undocumented** beyond idle-timeout; snapshot-on-subscribe P=0 convention applies to crypto/US-stocks only (commodities P semantics untested).
8. **Two sub-feeds (commodities vs forex venues) disagree slightly** — a replacement must pick one (commodities is the natural one; `com` WS product matches).

## 10. Final recommendation

**NOT READY — DO NOT REPLACE YET.** Keep gold-api as the production provider. The blocking order is: (1) commercial terms — Pro $239/mo or written permission from SiftingIO for customer-facing use; (2) Phase 73 open-market evidence — 12-cycle same-instant run during a live session + recent-window phantom probe + cadence measurement; (3) staleness redesign + quota budgeting proof on staging (sandbox only, no production deploy). If all three pass, the architecture in §7–§8 makes the actual migration a small, reversible, single-seam change (4 bundle rebuilds, no new functions, no schema break).

*Uzbek xulosa — qisqacha:* **SiftingIO hozircha Gold-API ni to'liq almashtirishga TAYYOR EMAS.** Tarixiy M1 sifati juda yaxshi (3 991 bar: 0 dublikat, 0 xato, 0 revisiya, bayram/dam olish sessiyalari to'g'ri), o'yin rejalari kuchli (10 000 so'rov/oy, 1m–1mo OHLCV, WebSocket bid/ask bilan, 10+ yil tarix). Lekin: (1) Free reja rasmiy ravishda **tijoriy bo'lmagan** foydalanish uchun — mijozga ko'rsatiladigan ilova uchun Pro $239/oy/market kerak; (2) yopiq sessiyada live-trade feed **muzlagan narxni yangi timestamp'lar bilan** jo'natadi (ilova "LIVE" deb noto'g'ri ishonadi); (3) bars endpoint yopiq sessiyada bir marta **soxta (phantom) shamlar** berdi (−11h surilgan eski snapshot, keyin o'chib ketdi) — bu InspireTrade 27–28 fazalarda yo'q qilgan "soxta dam olish kuni shama" defekti. Migratsiya arxitekturasi va provayder-orientirli tarixiy o'tish strategiyasi tayyor (§7–§8); Gold-API saqlanadi, hech qanday aralashtirish yo'q. Keyingi qadam: Pro narxi yoki rasmiy ruxsat + Phase 73 ochiq sessiyada xuddi shu test.

## Appendix — request accounting (28 SiftingIO calls, all 200; 0 auth/limit errors)

Census: c1-p1, c1-p2, c2-recheck (3) · Same-instant: 12×(trade + bars) (24) · Follow-up: c3-recheck-today (1) · P71 legacy: 5. Quota header-verified after each call; repo-wide key-leak sweep after every request and at end: **0 files contain the key** (outside gitignored `upload/`).
