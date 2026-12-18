# PHASE 71 — SiftingIO DECISIVE PROBE (final report)

Date: 2026-11-28 (sandbox UTC) · Predecessor: Phase 70 (gold-api free /ohlc test → KEEP CURRENT RECORDER)
Evidence dir: `download/p71_siftingio/` · Probe script: `scripts/p71-sifting-probe.sh` · Analysis: `scripts/p71-analyze.py`

## 1. Constraints honored

| Requirement | Status |
|---|---|
| Secure env-var mechanism identified | `upload/siftingio.env.txt` (user-uploaded file); `upload/` + `*.env` gitignored (`.gitignore:18-19`) — key can never reach GitHub; no sandbox env var, no Vercel change |
| Never ask to paste key in chat | Key arrived as a file upload; chat paste never requested |
| Never print/log/expose/commit/save key | Value verified by name + length only (47 chars, non-empty); repo-wide sweep: **0 files outside `upload/` contain the key**; probe greps every saved artifact for the value and deletes on reflection |
| No production code / Vercel / deploy changes | Zero — read-only probe, sandbox scripts + evidence files only |
| No API requests before explicit go | Environment check done first; probe ran only after key delivery + user go-ahead |

Request budget actually used: **5 SiftingIO calls** (planned cap 6, stop-on-401/403/429 armed) **+ 1 keyless gold-api public call** (`/price/XAU`, the same endpoint the production client polls).

## 2. SiftingIO API facts (from official docs, sifting.io/docs)

- Base URL `https://api.sifting.io/v1/` · Auth: `X-API-Key` header · JSON, gzip required on `/hist/*` (406 `gzip_required` otherwise)
- Gold (XAUUSD) endpoints, all documented and now verified live:
  - `GET /v1/hist/commodities/XAUUSD/bars?start&end&interval&order&limit&cursor` — OHLCV, intervals `1m 5m 15m 30m 1h 1d 1w 1mo`, `t`=epoch ms open time, half-open `[t, t+interval)`, limit ≤2000/page, opaque `next_cursor` (decodes to epoch-second boundary, e.g. `1795842299`)
  - `GET /v1/hist/forex/XAUUSD/bars` — same schema (XAUUSD is a documented example on both)
  - `GET /v1/last/trade/:venue/:symbol` — venue enum `stocks|crypto|forex|commodities|dex`; response `{s, p, P(size), t(ms)}`
  - `GET /v1/snapshot/:venue` (not tested — budget)
- Plan limits (docs + headers agree): **Free = 10,000 calls/month, 60 req/min, 1 WS connection, 5 WS subscriptions**. Measured headers: `x-ratelimit-limit: 5` (burst bucket), `x-quota-limit: 10000`, `x-quota-used: 0`.
  - Context: gold-api free = 10 requests/**hour**. SiftingIO free ≈ 13× the monthly volume with per-second burst room instead of a hard hourly cap.
- Errors: 401 `unauthorized`, 403 `not entitled`, 404 `not_found`, 406 `gzip_required`, 429 `rate_limit_exceeded` (+`Retry-After`), 503 `stale_snapshot` (live snapshot >5s old). Rate-limit headers on every response.

## 3. Probe results (HTTP evidence)

| # | Request | HTTP | Result |
|---|---|---|---|
| 1 | `last/trade/commodities/XAUUSD` | 200 | `p=3654.4284`, size 48, `t=2026-11-28T06:04:22.420Z` |
| 2 | `last/trade/forex/XAUUSD` | 404 | `not_found` — no live FX-venue XAUUSD trade (bars exist, live trade doesn't) |
| 3 | `hist/commodities/XAUUSD 1m, 2026-11-26T15:30–16:00Z` | 200 | **31/31 bars, no gaps**, last page (no cursor) |
| 4 | `hist/forex/XAUUSD 1m, same window` | 200 | 31/31 bars, slightly different values from commodities feed |
| 5 | `hist/commodities/XAUUSD 1m, today, desc, limit 60` | 200 | 60 bars 05:05→06:04 UTC; **in-progress minute served** (06:04 bar fetched at 06:04:39); per-minute tick counts `v` = 21–48 |
| 6 | gold-api `/price/XAU` (keyless, public) | 200 | `3650.0` @ 06:06:21Z |

## 4. Decisive comparison — SiftingIO 1m bars vs Phase 70 recorded minutes (10 min, 2026-11-26 15:36–15:45 UTC, XAU/USD spot)

| Metric | commodities venue | forex venue |
|---|---|---|
| Minutes covered | 10/10 (no missing minutes) | 10/10 |
| mean \|Δo\| | 1.2389 USD | 1.3140 USD |
| mean \|Δh\| | 0.8159 USD | 0.8430 USD |
| mean \|Δl\| | 0.8089 USD | 0.8290 USD |
| mean \|Δc\| | 0.9930 USD | 1.0140 USD |
| max minute diff | 2.7220 (15:37) | 2.8700 (15:37) |
| provider H above recorded H | **6/10** | 6/10 |
| provider L below recorded L | **4/10** | 4/10 |

Interpretation:
- **Richer movement**: SiftingIO's source aggregated ~21–48 ticks/min (today's `v` field) vs gold-api's ~2 stamps/min (30s cadence). 6 of 10 recorded minutes show provider highs our recorder never saw; 4 show lower lows. Structurally finer data — Phase 70's Q2 answer is YES for SiftingIO as a source.
- **Not bit-compatible**: Δo/Δc ≈ 1 USD with **mixed signs** (not a constant offset) — a different aggregation feed. Both SiftingIO venues differ from each other too (e.g. 15:36 open 3573.303 commodities vs 3573.500 forex). No clean conversion exists; mixing this feed into gold-api-based chart history creates a visible seam.
- **"More accurate" is unverifiable here**: no LBMA/authoritative reference available in the sandbox. Both are aggregated third-party feeds.

## 5. ⚠ Key data-quality finding — internal inconsistency (same provider, same minute)

- `last/trade/commodities/XAUUSD`: **3654.4284** at 06:04:22.420Z
- `hist/commodities/XAUUSD` 1m bar for minute 06:04 (fetched 06:04:39Z): o=3640.12 h=3641.15 l=3640.12 c=3641
- The live trade sits **13.28 USD ABOVE the same-minute bar high** — the provider's own two feeds disagree. The whole 05:05–06:04 bar page (closes ≈3639–3643) sits ~10 USD below both live values (SiftingIO trade 3654.43, gold-api 3650.0 @06:06:21).
- Candidate causes (docs admit recent windows are "cached server-side for 5 minutes"): stale recent-bar cache during a fast market, or different price bases between the trade stream and the bars pipeline. On Nov 26 the bars aligned with gold-api spot (~$1 mean diff), so the divergence is not a stable basis offset.
- This is resolvable only with a controlled same-instant test (live trade + in-progress bar fetched simultaneously, repeated) — **Phase 72 candidate, not resolvable within today's budget**.

## 6. Phase 70's five questions, answered for SiftingIO

1. **More accurate H/L than our recorder?** Finer, yes (6/4 of 10 minutes beyond recorded range; 21–48 ticks/min vs 2 stamps/min). "More accurate" — unprovable without a reference; and the §5 inconsistency weakens trust.
2. **Movement our 1s recorder missed?** Yes — structurally (their source carries per-minute tick counts; our fold sees only ~2 gold-api stamps/min).
3. **Consistent enough to improve historical candles?** No — mean Δ≈1 USD with mixed signs vs our existing gold-api history; a seam, not an enhancement.
4. **Justifies integration today?** No. Basis mismatch + §5 unresolved + production semantics (gold-api spot LIVE/DELAYED/STALE states) would all need rework.
5. **Extra benefit over current provider?** Quota 10,000/mo vs 10/hr; true 1m–1mo OHLCV with pagination; WebSocket (1 conn/5 subs free); live trade endpoint. Clear capacity advantage; quality advantage unproven.

## 7. Final recommendation

**KEEP CURRENT RECORDER.** SiftingIO is a promising **secondary/historical source** (capacity + true 1m bars), but Phase 71 produced one open data-quality question (live-vs-bars, ~$13) and one structural blocker (basis mismatch with existing history). Do not integrate on this evidence.

Proposed **Phase 72** (optional, low cost, zero production risk): controlled same-instant quality study — N× (live trade + in-progress bar + gold-api price) triples, basis-stability measurement over a few hours, 1m-bar gap census over several days, WebSocket trial on the free plan. Decision gate: if (a) same-instant inconsistency < ~$0.5 and (b) bar coverage ≥ 99% for XAUUSD over 3 days, SiftingIO becomes worth testing as a candle-history enhancer behind the existing recorder; otherwise it stays unused.

Artifacts: `01-last-trade-commodities.json`, `02-last-trade-forex-1m`→`04-hist-*` JSONs + `.headers` (rate-limit evidence), `05-hist-commodities-today.json`, `06-goldapi-price-now.json` — all in `download/p71_siftingio/`, none containing the key (grep-verified after every request and repo-wide at the end).
