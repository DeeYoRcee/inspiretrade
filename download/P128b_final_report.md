# PHASE 128 (b) — PREMATURE TRACK-SKIP: FORENSIC AUDIT & PERMANENT FIX — FINAL REPORT

**Commit:** `b5e4979` → GitHub main ✓ (`5a048ce..b5e4979`) · **Deploy:** Vercel Production `index-tcsTbr0w.js` ✓ · **Live:** `readyState: "complete"`, console clean · **Suite:** 1066/1066 · **tsc:** clean · **Builds:** api + vite ✓ · **Lint:** no lint config exists in the repo (checked — nothing to run).

---

## 1. Exact root cause of premature track skipping

The player had **four distinct code paths that advanced the playlist from non-natural events**, plus one race. All in `client/src/components/music/MusicPlayer.tsx`:

1. **The P122 stall watchdog `fire()`** (the main culprit): after ~16–28 s of buffering / frozen time mid-song it ran the rescue chain and — if no alternative source matched — called `playIndex(nextIndex(...))` with the note *"That one kept stopping — skipped to the next song"*. A user listening to a song over a slow CDN window (16–28 s of rebuffering) had their song **replaced by the next one** while it was still playing. This is exactly the reported behavior.
2. **The media `error` handler** did the same (*"That one didn't load — skipped to the next song"*, capped by `failRef < 3`): a transient provider error mid-song auto-advanced the playlist.
3. **hls.js had NO error handling at all**: SoundCloud playback URLs expire within minutes (verified in P128 — 403 after ~10 min). A long track could hit segment/playlist 403s **mid-song** → hls.js fatal error → silent stall → the watchdog then skipped. This made long SoundCloud tracks especially vulnerable.
4. **`ended` had no dedup guard**: a duplicate `ended` event, or an `ended` racing a pending recovery, could advance the playlist twice.
5. **Race**: `rescueTrack` (async, iTunes search ~300 ms+) had no generation guard — a rescue completing after the user manually picked another song would **hijack their pick**.

## 2. Exact files and functions changed

**`client/src/components/music/MusicPlayer.tsx`** (single file, surgical):
- **Watchdog interval** — `nudge()` kept; `fire()` **deleted**; new `hardRecover()` (same source reload + position restore; resolvable rows re-resolve a FRESH url); new `verdict()` ladder: nudge → hard recovery ×2 → honest stop.
- **`onEnd`** — per-track `endedGuardRef` dedup; repeat-one re-arms the guard.
- **`onError`** — generation guard (`myIdx`); rescue stays same-song; failure = honest stop (no next-song skip).
- **`onCan`** — consumes `resumeAtRef` exactly once (position restore, never issues `play()`).
- **`onSeeked`** — clears `resumeAtRef` (the user's position wins).
- **`rescueTrack`** — generation guards on both the alt-full and preview paths.
- **`playUrl`** — new `hls.on(Hls.Events.ERROR)` handler: non-fatal → hls.js internal; fatal MEDIA_ERROR → `recoverMediaError()`; fatal network → fresh-url re-resolve of the SAME track at the interrupted position; bounded by `hlsFatalRef` (3) → honest stop.
- **`playIndex`** — resets `endedGuardRef` / `resumeAtRef` / `recoverRef` / `hlsFatalRef` per episode.
- **New refs:** `endedGuardRef`, `resumeAtRef`, `recoverRef`, `hlsFatalRef`.

**Tests:** `tests/p128-playback-integrity.test.ts` (new, 7 tests); `tests/p122-owner-fixes.test.ts` §4 + `tests/p128-music-reliability.test.ts` §A3/§A7 pins updated to the new policy with rationale.

## 3. Why the player moved to the next song before the current one finished

Because the P122 design classified a *temporary stall* (rebuffer >16 s, frozen time >12 s, initial buffer >25 s) as a dead source: after one soft nudge it ran the rescue chain and **advanced the playlist as the final step**. A temporary network/provider interruption was therefore interpreted as "this source is broken" and the player moved on — while the track was still mid-song. Same for transient `error` events. The new policy inverts this: **interruption → recover the SAME track at the SAME position; only a genuine natural `ended` advances; recovery failure = an honest stop the user controls.**

## 4. Was the 30-second preview issue the same or a separate cause?

**Separate cause, now both fixed.** The P128 (morning) regression was the resolve memo serving dead SoundCloud playlists → rescue → silent preview; it is fixed (m3u8 never memoized — re-resolved per play) and verified live again today (fresh playlist = 31 segments = **301 s full**). Today's premature-skip issue was the watchdog/error auto-advance paths — a different mechanism that *presented* similarly (song stops early). Protections re-verified unchanged: previews are only ever a same-song last resort, explicitly labeled ("Full stream unavailable — playing the 30-second preview"), rows show 0:30, rescue only rides full-capable rows (`duration > 60`), and HEAD/URL success is never treated as proof of playback — real stalls now recover instead of downgrading.

## 5. Provider-by-provider results (live probes)

| Provider | Result |
|---|---|
| **SoundCloud (HLS full-length)** | resolve 200 → valid playlist → **31 segments, 301 s = FULL** ✓ (fresh per play) |
| **YouTube** | 502 ×2 (fast, honest) — **provider-side** egress gating/PO-token era, documented since P126; unchanged by this phase; rows stay first-class, fail honestly |
| **Audius** | browser-side direct (api.audius.co); code paths untouched this phase; covered by existing pins |
| **iTunes previews** | still explicit-labeled fallback rows only (0:30 shown; never impersonate full) |
| **HLS streams** | new fatal-error recovery at position; non-fatal internal to hls.js |
| **Blob cache / MediaSession / repeat / shuffle / seek** | untouched and pinned (manual controls, MediaSession actions preserved) |

## 6. New regression tests and results

`tests/p128-playback-integrity.test.ts` — 7 tests, all green:
1. stall/buffer/recoverable-error **never** skips (the watchdog interval contains **no** `playIndex`/`nextIndex`; no `setNote(...skipped to the next song)` anywhere; hard recovery preserves position + re-resolves fresh URLs with generation guard)
2. only a genuine `ended` advances; duplicates absorbed; repeat-one re-arms
3. position restore on canplay, never issuing `play()`; user seek wins
4. hls.js fatal: same-track fresh-url recovery at position, bounded → honest stop
5. stale async rescues bail (generation guards on all paths)
6. recovery failure is honest (no silent fake finish; preview still explicitly labeled)
7. rapid manual next/prev, user pause, MediaSession preserved

Plus updated P122 §4 and P128 §A3/§A7 pins. **Suite: 1066/1066 pass.**

## 7. Test suite / TypeScript / build / lint

Suite **1066/1066** · `tsc --noEmit` clean · `build:api` ✓ · `vite build` ✓ · **lint: no lint config exists in the repository** (checked `.eslintrc*` / `eslint.config.*`) — nothing to run.

## 8. Git commit

`b5e4979` — pushed to GitHub `main` (`5a048ce..b5e4979`).

## 9. Vercel Production deployment

Deployed and verified: shell → `index-tcsTbr0w.js`; production bundle contains the honest-stop notes, **zero** auto-skip `setNote` calls; homepage loads with `readyState: "complete"`, console clean; live SC pipeline probe full-length ✓.

## 10. Remaining limitations that could not be verified

- **Real-device playback** (actual buffered interruptions, background-tab returns, iOS media sessions) cannot be exercised headlessly — covered by source-contract pins + live provider probes. Manual test checklist for the owner: play a full SoundCloud track, throttle the network mid-song (DevTools), verify it recovers at the same position instead of skipping.
- **Minification note:** the production bundle check for `resumeAtRef` shows "missing" because local identifiers are minified — the behavior is verified via the source-contract pins and the surviving user-facing note strings.
- **YouTube full-length remains provider-blocked** (502, fast) — outside code control; no bypass implemented (policy).
- A media `error` for the *old* source arriving after the user already switched tracks targets the new track's rescue — outcome equals resolving the track the user actually picked (documented, benign).
- iTunes preview rows did not surface in today's probe query (they are failure-time fallbacks; the labeling pins guarantee disclosure).
