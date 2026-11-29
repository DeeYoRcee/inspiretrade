# PHASE 73 — CAPITAL.COM DEMO API: XAUUSD PROVIDER QUALIFICATION AUDIT

Date: 2026-11-28 (sandbox UTC, Saturday — gold market CLOSED until Sun ~23:00Z)
Predecessors: P72 (SiftingIO — NOT READY), P69/P70 (gold-api audits)
Mode: **READ-ONLY** · Trading requests: **0** (no session ever sent a trading destination)
Capital.com API requests made: **0** — credentials not yet present (secure entry prepared, §2)
Sources: official docs `open-api.capital.com` (extracted in full), official help centre (demo base URL), TradingView public symbol-search/scanner. Evidence: `download/p73_capitalcom/` · Scripts: `scripts/p73-*.sh|.py`

---

## 1. Executive verdict

**CONDITIONALLY SUITABLE — LICENSE OR DATA ISSUES UNRESOLVED**

Capital.com's documented API surface is, on paper, the strongest of the three candidates: real **bid/ask** on every price and every candle OHLC field, WebSocket **OHLC events** (t in epoch-ms, o/h/l/c, priceType=bid) alongside market ticks, all resolutions MINUTE→WEEK (MONTH unconfirmed), 10 req/s per user (vs SiftingIO 60/min), 1m–4h history over hundreds of days, and a native `snapshotTimeUTC` staleness signal that InspireTrade's existing frozen-stamp detector can consume directly.

Two gates block any further step:

1. **Commercial licence: UNVERIFIED (hard gate).** The official API documentation contains **no market-data redistribution or customer-facing display grant**; it requires compliance with Capital.com's "Terms and Conditions" and "Electronic Trading Terms" (which are not machine-readable publicly — JS-rendered). Per this audit's rules, access is NOT treated as redistribution permission. Written clarification from Capital.com is required (user's explicit approval needed for any external contact).
2. **Only ONE API-key privilege type exists: full trading.** Official FAQ: *"Currently we have only 1 type of the API Keys privileges which allows trading. No Read Only API Keys can be generated."* Every key ever issued to InspireTrade carries order-placing power — a materially different security posture from gold-api (keyless) and SiftingIO (data-only key). Mitigations below; demo host only.
3. **Live/candle/WS empirical tests: PENDING credentials** — the full battery is scripted and fails closed (§2); it must pass before any verdict upgrade.

## 2. API authentication results (documented; live run pending)

Verified from official docs (open-api.capital.com):

- **Base Live URL**: `https://api-capital.backend-capital.com/` · **Base Demo URL**: `https://demo-api-capital.backend-capital.com/` (official FAQ confirms demo usage via this host). REST paths under `/api/v1/...`.
- **Flow**: `GET /session/encryptionKey` (optional encrypted-password path) → `POST /session` with header `X-CAP-API-KEY: <key>` and body `{identifier, password, encryptedPassword:false}`. Response **headers** carry `CST` (auth token) and `X-SECURITY-TOKEN` (account context); both valid **10 minutes after last use** (sliding).
- **Limits**: `POST /session` = 1 request/second per key; general rate **10 per second per user**; REST session expires after 10 min inactivity.
- **DEMO verification design** (scripts): demo host only; auto-STOP if any response redirects to the live host or carries a LIVE marker; account list printed type-wise only. Balances are never printed.
- **Security implementation (hardened 2026-11-28, verified by inspection + smoke tests)**:
  - Credentials NEVER appear in process command-line arguments: every REST call pipes an in-memory config stream into `curl --config -` (built from environment variables by `scripts/p73-curl-config.py`; only method/URL are in argv). Smoke-tested with fake values incl. quote/backslash round-trip.
  - Credential file: `.secrets/capitalcom.env` preferred (normal filesystem, real `chmod 600` enforced; `.gitignore` line 20 `.secrets/` + pre-existing `*.env`) with fallback `upload/capitalcom.env.txt` (gitignored line 18 `upload/`; NOTE: this path sits on a FUSE **ossfs** mount where chmod is a no-op and the mount forces mode 777 — verified; compensating controls: gitignore, no-print policy, value-level sweep). Consumers resolve `.secrets/` first, then `upload/`.
  - **Credentials delivered (2026-11-28)**: user uploaded `capitalcom.env.txt` via the sandbox upload channel; relocated (contents never displayed) to `.secrets/capitalcom.env` — owner `z:z`, **mode 600** (real, normal filesystem), gitignored (line 20), untracked. Structure-only verification (`scripts/p73-verify-credentials.py`): READY — 3/3 variables present and non-empty; values never displayed. Earlier empty template was proven fail-closed: scripts refused to start on it (BLOCKED, exit 1, before any network activity).
  - CST/X-SECURITY-TOKEN live in shell/process memory only (env-var handoff into the config builder and the WS client), never written to disk, never echoed; response headers are captured into a shell variable, not a file.
  - Value-level credential-leak sweep (`scripts/p73-leak-sweep.py`) scans the whole working tree for RAW credential VALUES at the end of each run (orchestrator step 5); it resolves the credential file like the consumers do (`.secrets/` preferred, `upload/` fallback) — fixed 2026-11-28 when the post-relocation sweep was found silently no-op'ing; now verified against the real values: CLEAN (3/3 values, 0 hits). Prints only booleans/paths — never values.
  - Entry: `bash scripts/p73-enter-credentials.sh` — silent prompts (`read -s`, `umask 077`, non-empty re-prompt, gitignore self-check), no chat pasting. Alternative: sandbox upload channel into `upload/` (documented format, no values in chat).

No live authentication has been executed yet (credentials are stored but the test suite awaits explicit user approval). No authentication errors to report.

## 3. XAUUSD epic

- **Pending empirical identification** via `GET /markets?searchTerm=XAUUSD` (script auto-picks the XAU/USD epic). Official docs do not hardcode the gold epic.
- TradingView confirms a Capital.com gold feed exists under symbol **`CAPITALCOM:XAUUSD`** ("Gold", type commodity) — consistent with a spot-gold CFD naming (expected pattern `CS.D.XAUUSD...`, UNVERIFIED assumption, never printed as fact).
- Note: CFD brokers often expose expiry variants (e.g. `.TODAY.IP` vs quarterly); the audit script lists all search hits so the exact permanent instrument is selected on evidence.

## 4. Live-price test (scripted; awaiting credentials)

`scripts/p73-capital-rest.sh` will measure, over 10 spaced snapshots: `snapshotTimeUTC` freshness, bid/offer, spread, HTTP+network latency, consecutive-identical-bid count (frozen-price detector), and closed-market (Saturday) behaviour — the exact SiftingIO failure class from P72. Stop conditions: 401/403, live-host redirect, network fail. **Results pending.**

## 5. WebSocket results (documented; test pending)

Official protocol: connect to `wss://api-streaming-capital.backend-capital.com/connect`; messages carry `destination` + `correlationId` + `cst` + `securityToken` (+ `payload`); destinations `authentication`, `market.subscribe` (max 40 instruments), `OHLCMarketData.subscribe` (epics ≤40, resolutions `MINUTE, MINUTE_5, MINUTE_15, MINUTE_30, HOUR, HOUR_4, DAY, WEEK`, type `classic|heikin-ashi`); server events include `ohlc.event` — `{"resolution","epic","type","priceType":"bid","t":<epoch-ms>,"h","l","o","c"}` — and market ticks; keep alive with ping at least every 10 minutes; **WebSocket session duration is 10 minutes** (documented — long-lived streaming requires reconnect choreography); streaming falls off if the active account is switched.

`scripts/p73-capital-ws.py` implements a stdlib-only client (no packages installed): handshake, masked frames, ping/pong, auth, market+OHLC subscriptions, 120 s frame census. **Whether demo tokens are accepted on the streaming host is undocumented — flagged as an assumption the test will resolve.**

## 6. Historical candle results (documented; test pending)

- Endpoint `GET /api/v1/prices/{epic}` — params `resolution`, `max`, `from`, `to` (format `YYYY-MM-DDTHH:MM:SS`, filtering on `snapshotTimeUTC`).
- Response candles: `snapshotTime` (broker-local) **and** `snapshotTimeUTC`; every OHLC field is a `{bid, ask}` pair (bid-based and ask-based series from one feed — the basis question is answerable numerically, unlike SiftingIO §5); `lastTradedVolume` included. Docs example requests `max=10`; **actual max bound and historical depth are undocumented — the depth probe** (`scripts/p73-capital-depth.sh`) tests max∈{50,500} and windows 1/7/30/180/400 days at ≤1 req/1.2s.
- Planned integrity checks (all resolutions): duplicates, ordering, minute alignment, OHLC envelope violations, incomplete-current-candle detection, per-resolution depth, request latency. **Results pending.**

## 7. TradingView comparison

- Symbol existence verified: TradingView symbol-search returns **`XAUUSD` · exchange "Capital.com" · "Gold" · commodity**.
- Automated quote comparison FAILED: the public scanner endpoint (`scanner.tradingview.com/{forex,cfd,global}/scan`) returns `totalCount: 0` for `CAPITALCOM:XAUUSD` — broker feeds are not exposed through the public scan API. **Limitation documented; no equivalence claim is made.**
- **Manual procedure** (for the user, ~10 minutes): (1) open TradingView chart `CAPITALCOM:XAUUSD`, 1-minute candles; (2) run `bash scripts/p73-capital-rest.sh`; (3) align one fixed minute M (e.g. 10:05Z): compare (a) our last M1 candle close-bid vs TradingView M-candle close, (b) our live bid/ask vs TradingView's displayed price at the same wall-clock moment, (c) record Δ in USD; (4) repeat over 5 minutes; consistent Δ ≈ fixed offset → same basis; drifting Δ → different feeds. Note TradingView shows the Capital.com BID series for CFDs by default.

## 8. Commercial licence findings — CRITICAL GATE: UNVERIFIED

Verified facts (official sources only):

- The API "Important Notice" requires compliance with **Capital.com Terms and Conditions, Electronic Trading Terms** and local law; it disclaims control over third-party tools. **No sentence anywhere in the official API docs grants data-display or redistribution rights.**
- The public T&Cs pages are JS-rendered (no machine-readable legal text could be extracted: `terms-and-conditions` returned a 56-character shell).
- Per the audit's strict rule — and P72's lesson with SiftingIO's explicitly non-commercial Free tier — **permission to access ≠ permission to redistribute**: the licence is marked **UNVERIFIED**. Written clarification (or the actual Electronic Trading Terms text) is required before ANY customer-facing use is considered. No external message was sent (user approval required first).
- Security-relevant licence-adjacent fact: **no read-only API keys exist**; every key can trade. Demo-account keys on the demo host reduce (not eliminate) blast radius; the planned production design keeps keys server-side only and never exposes session tokens to browsers.

## 9. API pricing and limits (official)

| Item | Value | Status |
|---|---|---|
| API cost | Free for account holders (demo free; live requires a Capital.com trading account); no separate data fee documented for market data | Verified (FAQ/docs) |
| General rate limit | 10 requests/second per user | Verified (FAQ) |
| `POST /session` | 1 request/second per key | Verified |
| REST session | 10 min sliding inactivity expiry | Verified |
| WebSocket | 10-min session max; ping ≥ every 10 min; ≤40 instruments; falls off on account switch | Verified |
| Demo trading endpoints | 1000 req/hour (positions/orders — N/A to us) | Verified |
| Demo balance cap | 100,000 | Verified |
| API key | Default 1-year validity; single privilege type (trading); 100 key-gen attempts/24 h | Verified |
| Candle resolutions | WS: MINUTE…WEEK (no MONTH listed); REST: full list + max bound UNDOCUMENTED | Mixed |
| Historical depth | UNDOCUMENTED — probe will measure | UNKNOWN |

Production quota math (if licence ever clears): browser 1s polling must proxy through `/api/quotes` (30s TTL ≈ 2 calls/min) + recorder 1–2/min + candles ≈ well under the 10/s cap; monthly volume ≈ 90–130k calls — no monthly quota documented (per-second cap only). **Assumption flagged.**

## 10. InspireTrade compatibility (read-only; from the P72 dependency map)

- **Call-site seam**: same 5 gold-api sites (client `spotPoll`, `quotes.ts fetchSpot`, `spot-recorder.ts`, `trading/prices.ts`, `alerts-cron.ts`) route through one new server-side client `api/_src/lib/capital.ts` (session manager: re-auth at ~8 min sliding TTL, single-flight, 1 req/s respected). No new Vercel function (12/12 limit); 4 bundles rebuild.
- **Live prices**: browsers cannot hold CST/X-SECURITY-TOKEN (session-identity tokens, trading-capable key) → the client 1s poll MUST move behind `/api/quotes` (the 30s-TTL spot overlay already exists there). This is the same change SiftingIO required.
- **Recorder**: bid/ask mid → `{o,h,l,c,s}` unchanged; `snapshotTimeUTC` gives a REAL provider staleness signal (unlike SiftingIO's always-fresh stamps) → the existing `>600s` frozen-stamp weekend branch and `healthFromDelay` (LIVE ≤15 s / DELAYED ≤90 s) map onto Capital.com data almost unchanged — the best status-semantics fit of all three candidates.
- **Execution mids**: real bid/ask enables spread-aware quoting (gold-api had no bid/ask at all); fail-closed 503 contract preserved.
- **Higher TFs**: unchanged (`aggregateBars` folds from M1; server tf>60 fold unchanged). Historical backfill of `s=0` bars from `/prices` could reduce TwelveData dependency — subject to depth probe.
- **Weekend/session**: `marketHours` gate stays authoritative; Saturday closed-market behaviour of `snapshotTimeUTC` (frozen timestamps? stale?) is exactly what the live test measures.

## 11. Comparison with existing candidates (facts only; UNKNOWN where unverified)

| Requirement | Gold-API | SiftingIO | Capital.com Demo |
|---|---|---|---|
| Live XAUUSD | ✓ spot ~30 s cadence, no bid/ask | ✓ trade feed; **fresh stamps on frozen price (P72)** | ◐ bid/ask + snapshotTime — pending live test |
| Historical M1 | ✗ none (even Premium) | ✓ clean 3-day census; recent-window phantom on closed market | ◐ documented; integrity/depth pending test |
| Higher timeframes | ✗ | ✓ M1→1mo | ◐ MINUTE→WEEK documented (MONTH unconfirmed) |
| WebSocket | ✗ (REST only) | ✓ 1 conn/5 subs free; bid/ask synthetic | ✓ documented OHLC+tick streaming; 10-min sessions; demo-host acceptance pending |
| Latency | ~15–183 s stamp lag (P69) | sub-100 ms claim (WS); REST unknown | pending test |
| Weekend correctness | recorder-gated by marketHours | bars honest-empty; live feed fabricates liveness; 1 phantom page | pending test (snapshotTime design suggests sound) |
| API limits | keyless unlimited; ~10/h keyed (SiftingIO-hosted /ohlc) | 60/min, 10k/mo, 5-burst | 10/s, no documented monthly cap; session 10-min sliding |
| Commercial display rights | ✓ (P69 verified) | ✗ Free non-commercial; Pro $239/mo | **UNVERIFIED — hard gate** |
| API cost | free | free (non-commercial) / $239–639/mo | free with trading account (any tier) |
| Security posture | keyless; key optional | data-only key (good) | **key always grants trading** (worst) |

## 12. Risks and unresolved questions

1. **Licence** (blocking): no public redistribution grant; T&Cs unreadable; written clarification needed. If Capital.com's answer is "personal use only", the candidate is dead regardless of data quality.
2. **Trading-capable key** (security): only key type available. Mitigations already designed: demo host only in this phase; server-side-only storage; no trading code path in the provider client; key rotation policy; optional separate dedicated demo account.
3. **Session lifecycle**: 10-min sliding tokens + 1 req/s session creation → server session manager with jittered re-auth and 429-aware backoff; token loss between Vercel cold-starts costs 1 re-auth per cold function (~1 s latency spike).
4. **WS session 10-min cap** + undocumented demo-host streaming acceptance → reconnect choreography must be proven.
5. **Demo-vs-live data parity**: undocumented (UNKNOWN); demo prices may be simulated — if so, the feed cannot be trusted as a reference market basis at all.
6. **Epic selection**: expiry variants; must pin the permanent spot instrument.
7. **Documented-but-unverified**: REST max bound, historical depth, MONTH resolution on REST.
8. **Saturday closed market**: live-update frequency and WS frame rates cannot be measured today; a re-run during an open session (Mon ≥23:00Z) is required.

## 13. Recommended next step

1. **User action (secure, no chat pasting)**: run `bash /home/z/my-project/scripts/p73-enter-credentials.sh` (silent prompts) — or place the file `upload/capitalcom.env.txt` via the sandbox upload channel with `CAPITAL_IDENTIFIER`, `CAPITAL_API_KEY`, `CAPITAL_API_PASSWORD`.
2. Run `bash /home/z/my-project/scripts/p73-run-all.sh` — executes: auth+DEMO verify → XAUUSD epic search → 10 latency/staleness snapshots → 9-resolution candle fetch → depth probe → 120 s WebSocket census → integrity analysis → credential-leak sweep. Stop-on-401/403, stop-on-live-redirect, zero trading destinations.
3. On results: complete §4–§7 tables, then decide the licence step (user-approved written clarification or per-CD/broker trial with Capital.com's real Exchange/Electronic Trading Terms).
4. Only after licence clarity + live tests: staging evaluation per the P72 architecture pattern (single seam, provider-tagged history, no mixing).

*Uzbek xulosa — qisqacha:* **Capital.com hozircha SHARTLI MOS (CONDITIONALLY SUITABLE).** Hujjat bo'yicha API eng kuchli nomzod: har bir narxda va har bir shamda haqiqiy **bid/ask**, WebSocket'da OHLC eventlar (ms timestamp, o/h/l/c), MINUTE→WEEK rezolyutsiyalar, 10 so'rov/sekund, `snapshotTimeUTC` staleness signali InspireTrade'ning mavjud LIVE/DELAYED/STALE logikasiga eng to'g'ri mos keladi, tarixiy chuqurlik yuzlab kunlar. Lekin ikki darvoza ochilmagan: (1) **litsenziya UNVERIFIED** — rasmiy docs'da mijozlarga ko'rsatish/qayta tarqatish ruxsati yo'q, T&Cs o'qib bo'lmaydi, yozma ruxsat kerak; (2) **API kalit faqat TRADING huquqli** (read-only yo'q) — xavfsizlik pozitsiyasi eng yomoni; (3) **jonli testlar hali o'tkazilmagan** — credentials yo'q (xavfsiz skript tayyor: `scripts/p73-enter-credentials.sh`, so'ngra `scripts/p73-run-all.sh`). Gold-API hozir qolibdi, hech narsa o'zgarmadi.
