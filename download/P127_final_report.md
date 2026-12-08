# PHASE 127 — FINAL REPORT: MUSIC RELIABILITY + PREMIUM 3D TRADING BACKGROUNDS

**Commit:** `e318a59` (pushed to GitHub main, linear on `56840f5`) · **Deploy:** Vercel Production verified (`index-fPHfW8m_.js`, `TerminalPage-up3uFh6s.js`, lazy `three.module-CxQtXCnH.js`) · **Date:** 2026-12-08
**Constraints honored:** YouTube NOT removed (rows stay first in the picker), no source disabled, no DRM/access-control bypass, no payment/auth/security surface touched.

---

## 1. Music player root causes fixed (from the P126 audit)

| P126 bug | Fix in P127 |
|---|---|
| B-4 watchdog nudge can auto-play a user-paused track | `userPausedRef`: set only by the user's pause action, cleared on play; every watchdog verdict bails out on it (no nudge, no rescue, counters reset). NUDGE-FIRST thresholds untouched (20/25/16/12s + 8s seek grace). |
| B-2 HLS duration → dead seek bar | `durationchange` listener + `Number.isFinite(el.duration) && el.duration > 0` guard — real SoundCloud HLS level duration now reaches the progress bar. |
| B-3 unmount never pauses audio | effect cleanup calls `el.pause()` (genuine unmount: sign-out / desktop→mobile flip). "Hide (keep playing)" unchanged — view switches keep the element mounted. |
| B-7 blob eviction can revoke the playing URL | `activeAudioSrc` guard — eviction stops at the live entry; cache cap 15→8 (bounded memory). |
| B-5 unbounded `ytApiSearch` | 8s AbortController (all client fetches now bounded). |
| B-6 SC double resolution | `scStream` resolves progressive ONCE (single round-trip + single audioOk). |
| B-8 unbounded InnerTube POSTs | 5s AbortController each — worst path to the preview rescue dropped from ~21s to ≤~7s. |
| unbounded `audioOk` HEAD | the abort signal was never passed — now it is. |
| no diagnostics | sanitized `musicDiag/{uid}` RTDB ledger (below). |

## 2. Playback optimizations (A2)

- HLS loader (hls.js) prefetched on search intent → the first SoundCloud full-track play skips the ~100–300 ms lazy-chunk fetch.
- Resolve memo now covers HLS too (probe showed SC signed playlists live ≈24 h ≫ 25-min TTL) → **replays skip the resolver entirely**.
- Obsolete-request guard unchanged (`idxRef` generation check) — picking a new song while the old resolves never plays stale audio.
- Search stays parallel (`Promise.all`), all branches bounded; no sequential waste added.

## 3. Before/after startup measurements (live production probes)

| Path | Before (P123 prod) | After (P127 prod) |
|---|---|---|
| SoundCloud full resolve (hint path) | 0.42 s | **0.34 s** |
| SoundCloud replay (resolver round-trip) | ~0.4 s each play | **0.04 s** (CDN) / instant via memo |
| SC first HLS play | lazy hls.js fetched at play time | prefetched at search (−100–300 ms) |
| YouTube row → honest preview | up to ~21 s (unbounded POSTs × 2 client retries) | **≤ ~7 s** (502 in 0.31 s provider-fail, bounded) |
| Time-to-first-audio | not measured | measured per play via `first_audio` diag event |

## 4. Remaining music limitations (honest)

- **YouTube full-track playback remains provider-blocked** (PO-token/bot gating from datacenter egress — confirmed 502 in 0.31 s). Per A1 the YouTube rows stay in the catalog and resolve honestly to the 30 s preview rescue; no bypass was implemented (policy).
- Mobile playback stays disabled by design (P64R2 owner decision) — the lifecycle fixes still close the orphan-audio hole on viewport flips.
- Diagnostics land per signed-in user in RTDB `musicDiag/` — a small dashboard/analysis query is a future nicety, not yet built.

## 5–6. The 10 new backgrounds + technology

**Genuine three.js** (r171, lazy chunk 689 KB / **176 KB gzip**, fetched only when a 3D scene or preview runs — absent from the boot bundle; PMREM RoomEnvironment PBR lighting): `bg3d-kit.ts` (shared procedural-texture kit), `bg3d-scenes.ts` (10 scene builders), `animated-backgrounds.ts` (registry; every retired `anim:*` id migrates to `anim:bull-vs-bear`).

1. **Bull vs Bear** — glowing silhouette duel on a neon grid arena + market-line backdrop. QA found and fixed a real bug: the π-rotated bear plane was invisible (FrontSide culling) → DoubleSide.
2. **Trading Universe** — endless camera flight through an instanced glowing candle tunnel + animated price rail.
3. **Golden Empire** — PBR gold coins/bars (metalness 1) rotating in golden dust.
4. **Bitcoin Dimension** — textured ₿ coin (canvas texture), tilted so faces show while spinning, + energy rings + blockchain cubes.
5. **Wall Street 3D** — tower canyon with lit-window facades + 6 scrolling ticker bands + glossy street.
6. **Neon Market** — giant neon candles mirrored on a glossy floor + animated price line.
7. **Liquid Chrome** — custom vertex-displacement/fresnel shader blobs (silver→electric-blue→purple).
8. **Cyberpunk Trader** — neon city, two-layer rain, holographic panels, wet street.
9. **Diamond Vault** — octahedron gems, light shafts, sparkle fields, silver ring.
10. **Cosmic Finance** — procedural nebula dome, planet + ring, candle constellations, pulsing energy tube.

## 7. Visual QA evidence (rendered, not source-only)

`download/P127_bg3d_qa_sheet1.png` + `sheet2.png` — real headless-Chromium WebGL renders (10 scenes × 480×270, mock candles + price labels on top), taken 1.8 s apart. Iterations after inspection: scene motion boosted ×2–3 on flagged scenes, Bitcoin coin face tilt, Diamond gem size/light, Liquid Chrome color base, Bear visibility fix.

## 8. Performance & memory observations

- QA metrics (PIL over the two sheets): luminance **15.1–50.6/255** (all visible at 100%), motion diff **4.0–12.5%** (all unmistakably animated), candle-band luminance **≤67.8** (candles/labels readable), **zero WebGL errors** (`window.errs === []`), zero console errors.
- Contract enforced by the engine: only the selected scene renders; one WebGL context per component (renderer reused across switches); DPR ≤ 1.5; 30 fps cap; rAF paused on `document.hidden`; `prefers-reduced-motion` renders one real static frame (t = 4.2 s); `disposeTree` disposes every geometry/material/texture on switch/resize/unmount; CSS-gradient fallback when WebGL fails.
- Selector previews: ONE shared offscreen renderer round-robined across thumbs (~150 ms/tick) blitted into 2D canvases — animated real previews with a single GPU context.
- Memory: blob cache capped at 8 tracks; scene resources fully disposed.

## 9. Mobile & desktop

- Backgrounds: responsive (ResizeObserver refits; thumbs 2-col grid on desktop; same WebGL path on mobile Safari with native-gradient fallback if WebGL is unavailable).
- Music: desktop-only by existing design; the unmount-pause fix protects the desktop→mobile transition.

## 10. Files changed (18 vs `56840f5`)

`client/src/components/music/MusicPlayer.tsx` (+133/−) · `api/_src/music/index.ts` (+57/−) · `client/src/lib/bg3d-kit.ts` (new, 196) · `client/src/lib/bg3d-scenes.ts` (new, 766) · `client/src/lib/animated-backgrounds.ts` (rewritten, −753) · `client/src/components/terminal/chart/AnimatedBg.tsx` (+269/−) · `scripts/bg3d-qa-entry.ts` (new) · `tests/p128-*.test.ts` (new) · `tests/p125-*`, `tests/p124-*` (removed) · `package.json`/`bun.lock` (+three@0.171.0, @types/three) · `download/P126_music_player_forensic_audit.md` · 4 resurrected P118 car JPEGs re-deleted. (ChartToolbar/dialogs/PriceChart already carried the intensity-slider/migration wiring from `56840f5` — no delta needed.)

## 11. Tests & builds

- **Suite: 1055/1055 pass** (includes new `p128-music-reliability` 8 tests + `p128-backgrounds3d` 4 tests; P126-era P122 pins all green).
- `tsc --noEmit` clean; `build:api` ✓; `vite build` ✓ (three chunk verified lazy: 0 WebGLRenderer strings in the boot index chunks).
- Lint: no ESLint config exists in this repo (checked `package.json`) — not applicable.

## 12–14. Commit / push / deploy

- Commit **`e318a59`** → pushed: `56840f5..e318a59 main -> main` ✓ (linear history; a sandbox recycle had rolled local HEAD back to the pre-P125 commit — reconciled via `fetch` + `reset --soft origin/main`, staged delta verified P127-only before committing).
- Vercel Production deployed and verified: shell `index-fPHfW8m_.js`; `TerminalPage-up3uFh6s.js` contains all **10 new 3D ids**, zero old canvas-scene ids; music markers (`musicDiag/`, `durationchange`, `mediaSession`, `setActionHandler`, `Resolving stream`) present in the main chunk; lazy `three.module-CxQtXCnH.js` (689 KB) served and referenced.
- Live check: homepage loads, `document.readyState === "complete"`, 0 captured JS errors; all probed asset/API requests returned 200.

## 15. Incomplete work / known limitations

- YouTube full tracks: provider-blocked (see §4) — the only honest fix is an official/licensed or residential-egress source, explicitly out of scope (no bypass per the phase rules).
- `musicDiag` has no viewer UI yet (raw RTDB ledger).
- No ESLint config in the repo → "lint checks" not applicable.
- The intensity slider/VIP gates are unchanged from `56840f5` and were re-verified through the live production bundle markers rather than a logged-in manual session (no credentials available in this sandbox).
