# PHASE 128 — FINAL REPORT: FULL-LENGTH MUSIC RESTORED + P127 3D BACKGROUNDS REMOVED

**Commit:** `5a048ce` (pushed to GitHub main: `e318a59..5a048ce`) · **Deploy:** Vercel Production verified (`index-Du2riICh.js`, `TerminalPage-B2I6Kb9p.js`) · **Live check:** homepage loads clean, `readyState === "complete"`.

---

## 1. Root cause of the 30-second playback regression (with evidence)

P127 extended the resolve memo to HLS playlists ("memo HLS too", 25-min TTL). **Production forensics** (scripts/p128_probe*.py, live probes against inspiretrade.site):

| Observation | Result |
|---|---|
| Fresh resolve of an SC track (Hello — Adele) | `200` → valid `#EXTM3U` VOD playlist from `playback.media-streaming.soundcloud.cloud/…/aac_160k/…` |
| That playlist fetched immediately | **31 segments, EXTINF sum = 301 s — the FULL track** (row lists 301 s) |
| The URL resolved ~10 minutes earlier | **`403 Forbidden`** — DEAD |
| Same track, fresh re-resolve | works again (per-resolve URL) |

SoundCloud's playback edge issues **per-resolve CloudFront URLs that die within minutes** — the P126 audit's guidance was explicit: the transcodings hint is *unsigned* and must be **"re-resolved per play"**. The P127 memo violated that: every replay within 25 minutes served a **dead playlist → hls.js 403 → onError → rescueTrack → no full-capable alt row → silent 30-second iTunes preview**. First plays worked; replays degraded — exactly the reported regression. This was a **code defect** (P127), not a provider change on the resolve path.

## 2. Fixes (root cause, not UI cosmetics)

1. **Memo reverted to DIRECT URLs only** — `if (!url.includes(".m3u8")) resolvedStreamCache.set(...)` (HLS re-resolves every play; direct googlevideo/sndcdn mp3 URLs stay memoized, P122-verified safe). The root cause is documented at the fix site in the code.
2. `audioOk` HEAD budget 5s → **8s** — bounded but tolerant of the P123-documented slow googlevideo HEADs (defense-in-depth; not the regression cause — the 403s fail fast, not by timeout).
3. InnerTube POST budget 5s → **8s** — raced, still inside the client's 10s per-attempt budget (same reasoning).
4. **Preview fallback is explicit**: `setNote("Full stream unavailable — playing the 30-second preview")` — never silent.
5. Verified existing protections: `rescueTrack` only rides **full-capable rows** (`duration > 60` excludes 0:30 previews — a preview can never impersonate a full source); `playPreviewFor` never caches a preview under a full track's id and is tried once per track id (no cross-track preview URL reuse).

## 3. Before / after evidence

- **Before (P127 production):** SC replay → memoized playlist (up to 25 min old) → **403 Forbidden** → HLS error → 30-second preview. Measured: URL dead at ~10 min.
- **After (P128 production):** SC resolve `200` → fresh playlist `200` → **31 segments = 301 s full-length**. HLS playlists are re-resolved per play, so the dead-URL window no longer exists.
- HLS duration/seek fix (durationchange) retained; user-pause protection (`userPausedRef`) retained; all p128 §A3–A8 pins still green.

## 4. Provider-side limitations (separate from code defects)

- **YouTube full-length streams: still provider-blocked.** 3/3 probes returned honest `502` in ~0.3 s (Google egress gating / PO-token era, documented since P126). The P127 timeout bounds never bind at 0.3 s fast-fails — this is **not** a P127/P128 code defect and no bypass was implemented (policy). YouTube rows remain first in the catalog; they fall back honestly to the explicitly-labeled 30-second preview.
- SoundCloud's new playback edge is undocumented and its URL lifetimes are short — the per-play re-resolve contract is the stable behavior; resolve latency (~0.3–0.45 s per play) is the honest cost.
- Audius and iTunes paths untouched (Audius searches client-side from the browser; iTunes previews only ever surface as explicitly-labeled fallback rows).

## 5. Part B — all 10 P127 3D backgrounds removed, P125 system restored

- `animated-backgrounds.ts` + `AnimatedBg.tsx` restored **verbatim from `56840f5`** — the 10 code-drawn canvas scenes (Cosmic Nebula, Electric Aurora, Cyber Grid, Liquid Chrome, Deep Ocean, Golden Storm, Plasma Flow, Solar Flare, Holographic Wave, Dark Matter) with the `animIntensity` slider (default 100%), live canvas thumbnails, retired-id → Cosmic Nebula migration.
- Deleted: `bg3d-kit.ts`, `bg3d-scenes.ts`, `scripts/bg3d-qa-entry.ts`, `tests/p128-backgrounds3d.test.ts`. Removed deps: **`three` + `@types/three`** (bun; zero references remain — grep clean, no WebGLRenderer in any production chunk).
- Production verified: `TerminalPage-B2I6Kb9p.js` contains **10/10 P125 scene ids, 0 P127 3D ids**, `animIntensity` wiring present, `WebGLRenderer` absent; None / video / custom-upload / VIP gates / cloud persistence untouched (ChartToolbar, dialogs, PriceChart already matched `56840f5` — no stale ids or blank previews).

## 6. QA results

- **Suite: 1059/1059 pass** (p128-music updated: m3u8-memo-exclusion regression pin, 8s budgets, explicit-preview pins, no-preview-cache pin, full-capable-rescue pin; p122 §4 budget pin updated 5s→8s with rationale; p125 background pins restored).
- `tsc --noEmit` clean · `build:api` ✓ · `vite build` ✓ (no three chunk).
- Playback-duration evidence is measured from the **actual playlist EXTINF data** (301 s), not mocked durations.
- Live site: homepage `readyState complete`, no JS errors, all probed assets/API 200.

## 7. Delivery

- Commit **`5a048ce`** → GitHub main ✓ · Vercel Production ✓ · production markers verified ✓ · live pipeline probes ✓.
- Files: `client/src/components/music/MusicPlayer.tsx`, `api/_src/music/index.ts`, restored `client/src/lib/animated-backgrounds.ts` + `AnimatedBg.tsx` + 2 p125 test files, deleted 4 3D files, `package.json`/`bun.lock` (−three), `tests/p128-music-reliability.test.ts`, `tests/p122-owner-fixes.test.ts`, probe scripts under `scripts/`.
