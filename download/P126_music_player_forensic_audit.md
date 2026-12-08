# P126 — COMPLETE INSPIRETRADE MUSIC PLAYER FORENSIC AUDIT (AUDIT ONLY)

**Date:** 2026-12-08 · **No source files modified, no commit, no push, no deploy, no provider changes, no external transactions.**
**Method:** full read of `client/src/components/music/MusicPlayer.tsx` (1237 L), `api/_src/music/index.ts` (283 L), the `api/news.js` dispatch layer (music routes), all music-related test pins (`tests/p122-owner-fixes.test.ts`) — plus four read-only live probes of public endpoints (2026-12-08, evidence in §E). Every issue below is either **CONFIRMED** (code line / live probe) or explicitly marked ASSUMPTION. No secrets, tokens or signed URLs are reproduced (truncated evidence only).

---

## A. Current music system architecture

**Sources (3 live + 1 dead):** search merges YouTube-mirror rows (server: Piped→Invidious race, 23 hosts), **SoundCloud** full-length rows (server: unofficial `api-v2.soundcloud.com` with a web `client_id` scraped from SoundCloud's own JS bundles, 1h cache; rows lead the list by design), **Audius** full-length rows (CLIENT-side discovery race across 4 hosts, 6s per node, first non-empty wins), **iTunes** 30s previews (client-side, official public API).

**Track lifecycle (search → playback):**
1. `search()` → `Promise.all(ytApiSearch, audiusSearch, itunesSearch)` + server `?music=search` (SC + YT mirrors; CDN-cached 5 min) → dedupe by `title|artist` → YT rows first in the UI queue (SC rows are inside the server list but the CLIENT spreads `[...yt, ...au, ...it]`, so **YouTube rows sit on top of the picker** — relevant to §F).
2. Pick a row → `playIndex()` resets watchdog episode state → direct URL rows (Audius/iTunes) play via `<audio preload="auto">`; YT rows resolve server-side (`?music=stream` → InnerTube ANDROID/IOS/TV race + `audioOk` HEAD/ranged-GET verification, 5s budgets) or via a 25-min resolved-URL memo; SoundCloud rows resolve via the search-row `hint` (transcodings → progressive mp3 or HLS m3u8 played through lazily-imported hls.js).
3. Session replay: blob cache (direct sources, LRU 15, warmed 15s after first play) / resolved-URL memo (non-HLS YT).
4. Recovery: `onError` and STALL WATCHDOG v2 (2s poll; verdicts: >20s dead-load, >25s initial buffer, >16s post-playback rebuffer after ≥1s of real audio, >12s frozen time; 8s seek grace; **first verdict = soft pause→play nudge, second = source switch**) → `rescueTrack`: same-song alternate full row → iTunes 30s preview → next row (`failRef<3` cap) → honest note.
5. Persistence: widget prefs (view/volume/opacity/position/pin) in localStorage `inspire_music_v2` + RTDB `musicPrefs/{uid}` (freshness rule: newest `savedAt` wins); favorites in localStorage (200 cap). **The queue and playback state do NOT persist** — a refresh always lands empty (design choice, listed as UX gap not bug).

**Dispatch:** `GET /api/news?music=search|stream` on the public read-only function (Hobby 12-function cap). `search` sets `Cache-Control: s-maxage=300, stale-while-revalidate=600`; `stream` sets `public, max-age=1800`. **No authentication, no rate limiting** on either route (B-10).

## B. All confirmed bugs, ranked by severity

| # | Sev | Issue | Evidence |
|---|---|---|---|
| B-1 | **HIGH** | **YouTube full-track resolution is dead in production** — every YouTube row in the picker fails to resolve and degrades to the 30s iTunes preview. Live probe: `GET /api/news?music=stream&id=dQw4w9WgXcQ` → **HTTP 502 "no stream" in 0.3s** (all three InnerTube clients fail instantly from Vercel egress — PO-token / bot-gating). The code itself documents the same verdict ("PO-token gated from datacenter IPs… mostly ends in the 30s preview rescue"). ~half of a real search's rows are YouTube rows (probe: 43 results = 23 SC + 20 YT), and they sit at the TOP of the picker. | live probe + `api/_src/music/index.ts:258-282` |
| B-2 | **MED** | **No `durationchange` listener → broken seek/progress for HLS full tracks.** SoundCloud full-length tracks now resolve to **HLS `playlist.m3u8`** (live probe: SC resolve = 200, `aac_160k/playlist.m3u8`) — played via hls.js, where `el.duration` is `Infinity` at `loadedmetadata`. `onMeta` falls back to the search-row duration or **0**; with `dur===0` the seek input is dead (`seek()` guards `dur > 0`) and `cur/dur` progress is wrong. This affects the ONLY mainstream source that currently works. | `MusicPlayer.tsx:683-686, 891-894` + probe |
| B-3 | **MED** | **Unmount never pauses the audio.** The component early-returns `null` when `!user \|\| isMobile` (`MusicPlayer.tsx:933`); the effect cleanup removes listeners and destroys hls.js but **does not call `el.pause()`**. Sign-out or the desktop→mobile viewport flip detaches a playing element, which browsers can keep sounding with no UI — the reported "audio continues after closing the player" class (the visible X only minimizes to dot, which is intentional "keep playing"). | `MusicPlayer.tsx:808-825, 933, 937` |
| B-4 | **MED** | **Watchdog nudge can auto-start audio the user paused.** `onSeeked`/`onWait` set `loadingRef=true` + `loadStartRef` even while PAUSED; if buffering after a paused-scrub stalls >20s, verdict (a) fires and the nudge calls `el.play()` — playback starts unprompted. Narrow window, but a real autonomy violation. | `MusicPlayer.tsx:692, 702, 775-776, 747-755` |
| B-5 | **MED** | **`ytApiSearch` has no client-side timeout** (the only client fetch without an AbortController). A stalled transport leaves the spinner on "Searching…" indefinitely; every other client fetch is bounded (6s/8s). | `MusicPlayer.tsx:215-235` vs `166-207, 302-326` |
| B-6 | LOW-MED | **`scStream` resolves progressive twice** — `if (prog && (await resolveScHint(prog))) return resolveScHint(prog)` doubles the round-trip (2× transcodings call + 2× audioOk) for the same URL. | `api/_src/music/index.ts:165` |
| B-7 | LOW-MED | **Blob-cache eviction can kill the playing track.** LRU cap 15 `revokeObjectURL`s the evicted entry — after 15 later warms, the CURRENTLY PLAYING track's blob URL can be revoked mid-stream. Also bounded-but-heavy memory (~15 full tracks ≈ tens of MB). | `MusicPlayer.tsx:258-268` |
| B-8 | LOW | **Server InnerTube POSTs have no timeout** (raw `fetch`, only `jget` bounds its own calls) — a hung POST holds the function while the client aborts at 10s and retries (worst ≈21s before the preview rescue). | `api/_src/music/index.ts:261-281` |
| B-9 | LOW | **Audius race leaks the losing hosts' requests** (no loser abort) — 4 × 40-row searches per query where one wins. | `MusicPlayer.tsx:176-206` |
| B-10 | LOW | **Music endpoints are unauthenticated and unthrottled** — anyone can drive the resolver fan-out at platform cost (`search` mitigated by 5-min CDN cache; `stream` cached 30 min per id). | `api/news.js:776-793` |
| B-11 | LOW | **SoundCloud client_id scraping is a silent single point of failure** — 1h cache; a failed scrape empties SC from the catalog with no log or fallback id list, removing the only working full-length mainstream source. | `api/_src/music/index.ts:90-118` |
| B-12 | INFO | **`?music=stream` CDN-caches resolved googlevideo URLs 30 min** — correct only while ANDROID-client URLs stay non-IP-locked; if that ever changes, a cached IP-locked URL breaks for every other user. | `api/news.js:784-791` |
| B-13 | INFO/UX | No MediaSession integration (no OS lockscreen controls/metadata); playback state and queue do not survive refresh; duplicate-paste of a track into favorites impossible (`toggleFav` dedupes by id) — gaps, not failures. | `MusicPlayer.tsx` UI |

**Explicitly checked and NOT broken (verified in code):** duplicate playback (one element, last `src` wins), double hls.js instances (destroyed before re-attach), listener leaks (full cleanup), warm-timer leak (cleared on track change + unmount), repeat/shuffle/next/prev index math (`nextIndex` handles repeat-one, shuffle-skip-self, queue end × repeat-all), favorites play now swaps BOTH `queue` state and ref (title/prev-next stay consistent), watchdog event-name wiring (`playing`/`canplay` both reset loading; `seeked` grace), volume persistence, autoplay policy (first play is always a user gesture).

## C. Root cause of each confirmed bug

- **B-1:** YouTube requires a PO token / bot attestation for stream extraction from datacenter IPs; InnerTube ANDROID/IOS/TV player responses return no playable `adaptiveFormats` for our egress. Not fixable client-side; needs an official/licensed source or a residential-egress resolver (both out of scope for an audit).
- **B-2:** hls.js updates media duration only after the first level load; the player listens once to `loadedmetadata` and never to `durationchange`.
- **B-3:** the early `return null` renders before the cleanup path, and the cleanup was written for the listeners only — no pause of the element it still holds.
- **B-4:** loading state (`loadingRef/loadStartRef`) is set without a "user paused on purpose" flag; verdict (a) treats a paused-but-buffering element as a dead load.
- **B-5:** `ytApiSearch` predates the timeout discipline applied to every other client fetch in P122/P123.
- **B-6:** a pure coding slip — the truthiness check and the return call resolve twice.
- **B-7:** LRU eviction revokes URLs unconditionally, without checking `el.src`.
- **B-8/B-9:** racing helpers (`firstOk`, Audius race) abort neither losers nor the unbounded raw fetch.
- **B-10:** the music routes piggyback on the public news function; no `requireUser` and no throttle were added when P38 moved music there.
- **B-11:** the scraper has one path and one cache slot; failures are swallowed (`catch { return null }`).

## D. P122 and later regression analysis (do the mechanisms work as intended?)

| Mechanism | Current state | Verdict |
|---|---|---|
| Server `audioOk` timeouts | **5s HEAD + 5s ranged-GET** (P123 reverted the P122 3.5s tightening that false-negatived slow googlevideo HEADs) | ✅ works as intended now; the 3.5s regression is gone (pinned by tests) |
| Watchdog v2 NUDGE-FIRST | generous verdicts (20/25/16/12s), seek grace 8s, progress-gated rebuffer verdicts, nudge → rescue order | ✅ logic verified line-by-line; the P122 over-eagerness (8s verdicts) is fixed; one residual hole = B-4 (nudge vs user pause) |
| Full → alt-full → preview → next chain | `fullTriedRef`/`previewTriedRef` caps, `failRef<3`, dedupe by normalized title | ✅ as designed; loop-safe |
| Resolver retry + 10s cap | 2 attempts × 10s client-side | ✅, but combined with B-8's unbounded server POST the worst path is slow (~21s) before preview |
| Audius node race | 4 hosts, 6s each, first non-empty wins | ✅ works; loser leak = B-9 |
| Blob warm 15s delay | starts after the buffer fills; single timer, cancelled on switch | ✅ |
| "Why full tracks became 30s previews" | **dominant cause is B-1 (YouTube provider-side dead), NOT the P122/P123 code** — the P122 audioOk tightening briefly made it worse; P123 already reverted that. SoundCloud (full) and Audius (full) resolve correctly today. | CONFIRMED (live probes §E) |

## E. Audio source reliability comparison (live-probed 2026-12-08)

| Source | Provides | Resolve today | URL expiry | CORS/range | Official? | Production-ready? |
|---|---|---|---|---|---|---|
| **SoundCloud** (unofficial api-v2, scraped web client_id) | **FULL tracks** where `policy !== "SNIPPET"`; progressive mp3 or HLS | ✅ **200 in 0.38s** → `…soundcloud.cloud/…aac_160k/playlist.m3u8` (CloudFront-signed) | signed CDN URL, ~24h-class expiry; hint (transcodings URL) unsigned, re-resolved per play | server-side (no CORS); HLS via hls.js; range handled by CDN | ❌ undocumented API, client_id scraping | **MED — works now, fragile (B-11), unofficial; acceptable with fallbacks + monitoring** |
| **Audius** (official public discovery + creator nodes) | **FULL tracks** (original/indie catalog) | ✅ 302 → signed creator-node `cidstream` (per-request signature) | signature/timestamp-bound per request | ✅ CORS `*` (verified in earlier phases); direct mp3 streams | ✅ official public API | **GOOD — reliable; niche catalog only** |
| **iTunes Search** (official) | **30s previews only** (rows honestly labeled 0:30) | ✅ (static CDN previews) | long-lived | ✅ CORS-open | ✅ official | ✅ — as fallback/preview rail only |
| **YouTube** (InnerTube ANDROID/IOS/TV; Piped/Invidious already removed server-side) | intended FULL | ❌ **502 "no stream" in 0.3s** (PO-token/bot gate from datacenter egress) | n/a | n/a | ❌ unofficial, ToS-gray | **NOT production-ready — dead today** |

No DRM or access controls were bypassed during this audit; probes were read-only searches/resolves of publicly served content.

## F. Full-track vs preview fallback analysis

The chain order is correct and loop-safe: full attempt (once per id per session) → same-song alternate full row → iTunes 30s preview → next row (≤3 consecutive) → honest note. **But the practical outcome today is source-dependent:** SoundCloud/Audius rows play FULL; YouTube rows (≈half the picker, and the topmost) resolve-null → preview. Since the client puts `[...yt, ...au, ...it]` with YT first while the SERVER deliberately puts SoundCloud first, the catalog ordering contradicts reality — the picker promotes the source that cannot play full. Confirmed by probe: the same "adele hello" search returned SC rows leading server-side, but the client will render YouTube rows on top.

## G. Performance and mobile findings

- **Latency:** prod search ≈ **1.0s** (CDN-cached 5 min); SC resolve ≈ **0.4s**; direct replays start instantly from the blob cache; YT rows burn 10-21s before the honest preview (B-1/B-8). Track switching on direct sources is fast; the `Promise.all` search is bounded except B-5.
- **CPU/memory:** one `<audio>` element + one hls.js instance; blob cache bounded at 15 full tracks (heavy but bounded, B-7); watchdog is a 2s interval doing property reads — negligible.
- **Mobile:** the player is intentionally desktop-only (`isMobile → null`) — the mobile complaints class is by-design N/A; **but the same early-return creates the B-3 orphan-audio hole on viewport flips**.
- **Background tab:** audio keeps playing (no visibility-based pausing — correct for a music player); timers throttle to ≥1s in background tabs, which only makes the watchdog slightly coarser, not wrong.
- **UI consistency:** honest notes on every degradation; spinner only while actually loading; the "Hide (keep playing)" X is explicit.

## H. Missing tests and diagnostic tools

**Existing coverage:** only `tests/p122-owner-fixes.test.ts` §4 — source-string pins (watchdog constants, race shape, retry, audioOk 5s, warm delay). **Missing behavioral coverage:** full-track playback happy path per source; preview fallback order; slow-source initial buffer (no premature rescue); expired/invalid URL handling; rebuffer recovery; seeking incl. HLS duration; track-switch races (pick another song mid-resolve); watchdog nudge-then-rescue sequence; autoplay-block first gesture; duplicate playback; blob eviction safety; client timeout on search. (Per the audit constraints, none were added in this phase.)

**Missing diagnostics:** no structured client events (resolve latency, which source won, audioOk verdict, stall verdict type, error codes, nudge/rescue outcome) and no server-side timing logs for the SC/InnerTube paths — today a "song didn't play" report cannot be distinguished between network delay / invalid source / unsupported format / expired URL / permission gate / buffering stall. Recommended: a tiny opt-in `music_diag` ledger (uid, ts, stage, source, duration_ms, error kind — **never** logging signed stream URLs, tokens or keys) + a server console-timing line per resolve. This single addition would make every future "music broke" report diagnosable in minutes.

## I. Recommended fixes in priority order

1. **P0 — Realign the catalog with reality (B-1):** make SoundCloud (and Audius) the primary rows client-side (`[...sc, ...yt, ...it]` by consuming the server's order), and either drop YouTube rows or label them honestly ("preview only") until a working full-track path exists. This alone removes the dominant "30s previews" complaint.
2. **P0 — HLS duration/seek (B-2):** add a `durationchange` listener (and seed hls.js `totalduration`) so the seek bar works on the primary full-length source.
3. **P1 — Orphan-audio pause (B-3):** `el.pause()` in the effect cleanup / before the `!user || isMobile` early return.
4. **P1 — User-pause guard (B-4):** a `userPausedRef` (set on explicit pause, cleared on play) so the watchdog never nudges a deliberately paused track.
5. **P1 — Search timeout (B-5):** 8s AbortController on `ytApiSearch` (+ the same discipline for any future client fetch).
6. **P1 — Server hygiene (B-6/B-8/B-11):** single SC resolve; AbortController on InnerTube POSTs; persist a known-good client_id fallback list + a console warning when the scrape fails (B-11 monitoring).
7. **P2 — Blob-cache safety (B-7):** never revoke `el.src`'s URL; consider cap 6-8.
8. **P2 — Diagnostics (§H):** `music_diag` events + server resolve timing.
9. **P2 — Abuse cost (B-10):** require auth on `music=stream` (the player is already sign-in only) or a light per-uid throttle; keep `search` CDN-cached.
10. **P3 — UX polish (B-13):** MediaSession metadata/controls; optional queue persistence.

## J. Proposed implementation plan for the next phase

**P127 — "Music reliability II: sources, seek, safety" (single deploy):**
1. Client: reorder catalog to server order (SC-first), source badges on rows (FULL/PREVIEW), `durationchange` fix, `userPausedRef`, unmount pause, `ytApiSearch` timeout, blob-eviction guard, MediaSession metadata — all in `MusicPlayer.tsx`.
2. Server (`api/_src/music/index.ts`): SC single-resolve, InnerTube timeouts, client_id fallback list + failure log; keep `audioOk` at 5s.
3. Diagnostics: `music_diag` RTDB ledger (opt-in, sanitized fields only) + server timing logs.
4. Tests: extend `tests/p122-owner-fixes.test.ts` pins + add behavioral tests for the rescue order, HLS duration listener, user-pause guard and eviction guard; run suite + tsc + builds; deploy; verify via prod probes (SC resolve 200, YT rows labeled, seek works on an SC full track).
5. Explicitly out of scope: any YouTube resolution workaround that bypasses PO-token/attestation gates (policy + fragility), and any DRM circumvention.

**Finish-line recommendation:** the player's architecture and recovery logic are sound and the P122/P123 regressions are fixed; what remains is (a) stop promoting a source that cannot play full (YouTube), (b) make the working full-length source (SoundCloud HLS) fully first-class (seek/duration + resilience), and (c) add the diagnostics layer so the next incident is measured, not guessed.
