# P159 + P160 — Final Report (InspireTrade)

**Repo:** DeeYoRCEE/inspiretrade `main` · **Commits this session:** `fcc828d` (P158 owner: notifications always-on, deployed earlier) → `9e37301` (PHASE 159) → `95bb8ac` (P159 D5 measured-cache correction) → `080d25b` (repo hygiene: node_modules untracked) → `8cd4bc8` (bundle path cosmetics) → `eb78e77` (PHASE 160) → `450ef98` (hygiene: untrack one-off scripts). **Live bundle:** `index-K6DBnjzQ.js` (P160) — verified reachable with the new code strings. **Tests: 1186/1187** (the single failure is the long-documented P118 §2c→P119 owner pin). **tsc: 0. Production build: ✓.**

---

## PART 0 — Owner UI fixes (same session, shipped with P159)

1. **Theme names unreadable (image request)** — the All-settings dialog widened `520px → 640px`, theme chips `3/4-col → 2/3-col`, chip height `h-11 → h-12`, text `text-sm → text-base`, bigger dot/check. "Vanquished Knight", "Rainy Traffic", "Fallen Knight" now render in full. Files: `client/src/components/layout/AllSettingsDialog.tsx`.
2. **Terminal backgrounds left behind (item 3)** — the chart-toolbar Background picker was missing the four P157 clips; it now has all 20 options and falls into a **2-per-row grid** (was one long column): `client/src/components/terminal/chart/ChartToolbar.tsx`. (The settings-panel picker already had all clips; the PriceChart renderer supported them since P157.)

---

## PHASE 159 — CPU optimization (Vercel-only; no Cloudflare; no paid services)

### A. Duplicate PropFirmPage accounts request — REMOVED
- Before: `GET /api/trading?action=accounts` every **30 s** per Prop-page visit (react-query `["pf-accounts"]`), on top of the 10 s heartbeat that already returns the same authoritative accounts payload (P115-CPU §2 merge).
- After: the page reads the trading singleton store (`useTrading()`); 5 action handlers refresh via the new exported `refreshTradingAccounts()` (one store refresh, no react-query poll). Live chunk verified: `action=accounts` **0** occurrences in the deployed PropFirmPage chunk.
- Account switching/status/challenge progress unchanged (same payload, same apply path). Files: `client/src/hooks/use-trading.ts`, `client/src/pages/PropFirmPage.tsx`.

### B. challenge-types cache
- Server: `propAdmin.listChallengeTypes` now serves a **60 s per-instance cache** (was a full Firestore collection read per call); `saveChallengeType`/`deleteChallengeType` drop it. Client: shared react-query cache `staleTime 5 min, gcTime 10 min` (was refetch-per-mount). Owner saves invalidate the public catalog instantly (`PropFirmAdmin.tsx`). Checkout prices stay safe — the server re-prices every order authoritatively (`computePropPriceUsd`), never from this cache. Files: `api/_src/trading/admin.ts`, `client/src/pages/PropFirmPage.tsx`, `client/src/components/admin/PropFirmAdmin.tsx`.

### C. Owner Panel polling
- Live Monitor **20 s → 45 s**, Analytics **60 s → 180 s** (+ manual refresh button), admin alerts **30 s → 60 s**, support threads **30 s → 60 s**, open thread **15 s → 30 s**, reward-pending **30 s → 60 s**. Polling pauses while the tab is hidden (react-query default; `refetchIntervalInBackground: true` pinned absent). Manual refresh buttons preserved/added. Payment verification, webhooks and trading enforcement untouched. Files: `PlatformAdmin.tsx`, `SupportInbox.tsx`, `AdminPage.tsx`.

### D. News pipeline (stays on Vercel — measured honestly)
- **D1/D5 shared cache — the honest, MEASURED answer:** live checks show **Vercel strips `s-maxage` from function responses on this deployment** (`/api/news` and even the P148 `/api/payout-stats` answer browser-only `Cache-Control`), so responses are NOT edge-cached across instances here. The handler documents this limitation instead of pretending it is solved (`api/_src/news/index.ts`, `MEASURED on this deployment` block). What actually bounds duplicate work now:
  - **single-flight** per feed (concurrent misses share one fetch per warm instance),
  - **ETag / Last-Modified conditional requests** — unchanged sources answer 304 and skip download+parse entirely (graceful when a provider does not support validators),
  - **failure backoff** — a dead feed is not re-hit for 60 s and serves its previous items, so one broken provider can never blank the page (`Promise.allSettled` isolation kept),
  - **translation reuse across cold starts** — translations persist to RTDB `newsTrans/{lang}` (FNV-1a content-hash keyed, capped 600/lang ≈ 120 KB, oldest pruned, one batched update per request); the per-instance memory cache stays first layer. Only genuinely NEW translations are ever persisted.
- Client polling unchanged (45 s alerts engine / 5 min workspace) and the public response format is unchanged. Test results live: `ok:true, items:300, calendar:8, calendarOk:true`.

### E. Binance direct WebSocket display quotes
- E1 findings (all code-verified): the chart is **TradingView Lightweight Charts 5.3.0**; crypto spot + the XAUUSDT USDⓈ-M perpetual already feed candles browser-direct (combined WS kline streams + REST klines, watchdog/backoff/rotation, gap `resync()`), forex/indices keep `/api/quotes`, metals keep the 1 s gold-api poll — nothing was rerouted.
- The remaining Vercel redundancy was `useServerQuote` (one shared 3 s poll per symbol feeding TradingPanel/ChartTradeOverlay/ExecutionBar/MarketInfoPanel/chart bid-ask lines). For **Binance-fed instruments only** it now: polls once for the authoritative spread width → re-anchors every **30 s** → re-centers the quote on every fresh WS tick with **zero Vercel calls** → falls back to the original 3 s poll whenever the WS tick is stale **> 6 s** (geo-block, socket loss). Snapshot sources disclose the path (`binance-ws` / `binance-futures-ws`); the MarketInfoPanel chip already renders live/stale from these fields (the on-chart badge stays hidden per the earlier owner request). Files: `client/src/hooks/use-server-quote.ts`.
- **E6 safety (pinned by test):** the browser quote is DISPLAY-ONLY — order execution, entry validation, SL/TP, drawdown, challenge rules, equity/settlement remain server-authoritative from the engine's own price service; the client never sends this quote back for any financial decision. Forex/metals were not touched; no symbol mappings changed.

### F/G. Verification and deployment
- tsc 0 · production build ✓ (`npm run build` + `build:api`) · suite **1186/1187** (only the documented P118 owner pin). Pins: `tests/p159-cpu-optimizations.test.ts` §A–§E.
- **Live verification (measured):** entry hash changed → `index-xxYFohR7.js` (P159) → `index-K6DBnjzQ.js` (P160); deployed TerminalPage chunk contains the `binance-ws` path ×1; deployed PropFirmPage chunk has **zero** `action=accounts` occurrences; `/api/news` answers `ok:true` with 300 items + 8 calendar events; `/api/trading?action=platform-status` 200.
- **Measured vs theoretical:** the request-rate reductions (accounts 30 s → 0, crypto quote 3 s → 30 s re-anchor + WS ticks, owner polls −50…−67%, challenge-types per-mount → 5 min) are code-level facts. The **Vercel Active CPU reduction is NOT measured** — no dashboard export was available; Section 8 of the P158 audit (`download/P158_complete_cpu_forensic_report.md`) lists the exact Observability exports to quantify it.

### Incident found and fixed during the phase (repo hygiene)
- `node_modules` had been **committed as a symlink** back in PHASE 138; any `git checkout/reset` wrote a self-referential link over the real dependency directory (the "Too many levels of symbolic links" breakage encountered mid-phase). Fixed: untracked + gitignored (`080d25b`), dependencies reinstalled from `bun.lock` (532 packages), bundles rebuilt from the main tree. Also swept restored research debris (rampex docs chunks, `p134_r1_rampex_server.py`, retired videos) that the P134/P137 deletion pins track, and untracked one-off phase scripts accidentally staged with the P160 commit (`450ef98`).

---

## PHASE 160 — premium microinteraction system

**Architecture (PART 1/3):** framer-motion 11 remains the ONLY animation library (pinned). One vocabulary in `client/src/lib/motion.ts` (durations 0.15/0.24/0.38 s, iOS-like ease-out `[0.22,1,0.36,1]`, default interruptible spring `{380/30/0.9}`, `useFinePointer()` gating, shared spotlight handlers) + reusable primitives in `client/src/components/ui/motion-primitives.tsx`. Transform/opacity first; listeners cleaned up; `prefers-reduced-motion` respected in every primitive and the tab indicator.

| # | Interaction | Where | Status |
|---|---|---|---|
| 1 | Button press | global `Button` base — subtle `active:scale-[0.97]`, no bounce; disabled never reacts | ✅ |
| 2 | Tab indicator | `ui/tabs.tsx` — the active pill **slides** between triggers (MutationObserver on Radix `data-state`, ResizeObserver re-measure); applies to Dashboard, Rewards, Market, Inventory, AdminPage, PlatformAdmin | ✅ |
| 3 | Number counter | dashboard Total Net PnL / Win rate / Total trades (`AnimatedNumber` — spring retarget, Intl formatting, negatives, display-only) | ✅ |
| 4 | Expanding cards | Prop Firm challenge cards reveal rules in place (`Expandable` + `MorphChevron`); full Rules page unchanged | ✅ |
| 5 | Magnetic buttons | landing "Get Started Free" CTA only (≤6 px pull, spring return, desktop pointers only) | ✅ |
| 6 | Mouse spotlight | the three dashboard stat cards (CSS-var radial gradient, no blur, desktop-only) | ✅ |
| 7 | Icon morphing | navbar bell idle↔has-unread spring crossfade; expanding-card chevrons | ✅ |
| 8 | Expanding buttons | Rewards claim + Prop purchase — loading/success/error morph driven by the REAL mutation result; fake success is impossible by construction (pinned) | ✅ |
| 9 | Slide direction | already implemented by the P153 keyed directional route system (`custom` variants + reduced-mode) — coordinated, NOT duplicated | ✅ (pre-existing) |
| 10 | Animated sorting | LeaderboardPanel rows glide to their new rank on stable trader-name keys (`motion.tr layout="position"`, no remounts) | ✅ |
| 11 | Drag & drop | **intentionally excluded** — the multi-list RTDB watchlist reorder would change persisted user-data shape, and the spec forbids unnecessary DnD in the trading terminal; exclusion is pinned by test | ⛔ (documented) |
| 12 | Interruptible | springs retarget on every new input; no queues; navigation cleans up (architecture, not a component) | ✅ (systemic) |
| 13 | Animated undo | journal trade delete: optimistic removal, rollback on failure, translated toast (en/ru/uz/ar) restores the RTDB record. Journal data only — deposits, payouts and executed trades are NEVER undoable | ✅ |

**Performance (PART 4/5):** zero new API calls, zero new Firebase reads/writes for animation; transform/opacity only; the spotlight uses one passive pointer listener per card with `pointerleave` cleanup; magnetic/spotlight never mount on touch; the trading terminal internals (chart, SL/TP lines, drawing tools) were deliberately left untouched. Verified live: `active:scale-[0.97]` and the spotlight `radial-gradient` are in the deployed CSS; `tradeDeletedTitle` ×4 in the bundle.

**Tests:** `tests/p160-microinteractions.test.ts` §1–§4 (including the exclusion pins) — tsc 0, build ✓, suite 1186/1187.

---

## Remaining risks & limitations (truthful)

1. **CPU savings are unquantified** until the Vercel Observability export (Active CPU ms + invocations per function) is compared pre/post `9e37301`.
2. **News cross-instance cache:** two cold instances can still each collect once per 5-min feed-TTL window (measured Vercel behavior strips s-maxage here); a true shared cache would need the RTDB-mirror pattern — deliberately not built to keep the news path Firebase-free.
3. **WS quote fallback:** in regions where `fstream.binance.com` is blocked, XAUUSDT display quotes fall back to the 30 s re-anchor + 6 s-stale 3 s polls automatically — behavior degrades gracefully to the previous path.
4. The tab indicator changes the visual source of the active-tab background on all six tab surfaces (the pill replaces per-trigger backgrounds) — visually consistent, but worth an owner glance.
5. The P118 §2c→P119 owner pin remains the only failing test, exactly as documented in previous phases.
