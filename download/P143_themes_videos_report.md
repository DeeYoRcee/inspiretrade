# PHASE 143 — owner's theme & UI package (9 tasks)

**Date**: 2026-12-10 · **Commit**: `65e7600` (pushed `0b88457..65e7600` → GitHub main) · **Vercel Production**: **06:34 GMT** build, live-verified with cache-busted probes · tsc clean · vite build pass · p143 suite **6/6** · full suite **1087/1088** (only the long-documented P118 §2c→P119 pin).

---

## 1) The three wallpaper THEMES retired (T1 — owner: "theme bo'limida haliham turipti")
- Removed from the site-theme set entirely: `THEMES`, `VIP_THEMES`, `THEME_LABELS` ("Fallen Crown"/"Crimson Moon"/"GT3 RS"), the theme-color map and the picker dot CSS. Saved picks auto-migrate to the default theme via `normalizeTheme`.
- `ThemeBackdrop` is now **video-only** (the P142 route-scoping superseded — `THEME_IMAGES`, the img branch and the wouter hook are gone).
- **Terminal**: both background pickers (`ChartToolbar`, `InstrumentSettingsPanel`) and the chart renderer (`PriceChart`: `CHART_BG_IMAGE` map + the legacy `bg:` remaps + the `<img>` src line) no longer carry the wallpapers; stale saved ids fall through to the legacy remap (`video:rain`) — never a blank layer.
- **KEPT**: the 4K renders + profile catalog entries (profile backgrounds keep the wallpapers per the earlier instruction).

## 2) Profile backgrounds cleanup (T2)
- **Nebula** and **Gold** entries removed from the catalog (profiles carrying those ids fall through to the plain look).
- The **Owner — upload video/image** and **Owner — custom background** blocks are removed from `BackgroundPickerDialog` (the `media-upload` machinery, its state and imports machined out; the site gallery itself stays; already-stored `media:`/URL ids still render for existing profiles — nothing new can be created).

## 3–5, 8, 9) Five video themes added (dashboard theme + terminal background + profile background each)
| Theme id | Label | Colors (owner brief) | Video | Veil |
|---|---|---|---|---|
| `rain-traffic` | Rainy Traffic | brown / gray | new upload → 720p 2.4 MB | warm brown-gray |
| `silver-surfer` | Silver Surfer | black / gray | new upload → 720p 295 KB | neutral dark |
| `porsche` | Porsche | black / gray / translucent | new upload → 720p 153 KB | lightest (translucent feel) |
| `vanquished-knight` | Vanquished Knight | pink / black | `knight.mp4` (the kneeling-knight live clip, committed) | pink over black |
| `sword-girl` | Sword Girl | blue / pink | `sword.mp4` (crossed-swords loop) | blue→pink gradient |

All five are Premium (VIP) like every other video theme; the free theme set is unchanged. Theme dots added to the picker CSS. Terminal: both pickers list the five (`✦` VIP mark); the chart video map carries them; legacy normalization passes them through.

**Honest note on "Sword Girl"**: the repo's `sword.mp4` was byte-identical to `knight.mp4` (both were the kneeling-knight upload — the real sword-girl clip never reached the site). The theme keeps the site's crossed-swords loop for now; replacing `/videos/sword.mp4` with your sword-girl file switches it instantly (id and wiring already point there).

## 6) Community stats (T6)
The five period pills (Daily/Weekly/Monthly/Yearly/All Time) now sit **directly right of the "Community stats" title** in a left-aligned wrap row — the far side of the header is free for whatever you add next. Phone behavior (single nowrap swipe strip) preserved.

## 7) Wallet P2P note (T7)
The P2P Credit Card Transfer route now explains the actual flow: *"P2P card transfer — send the amount to the merchant's card shown in the next step, then the operator confirms your payment and credits your balance."* (ru/uz/ar translated). The card route keeps the crypto-fee note — the mixed message is gone.

## Tests
- New `tests/p143-themes-videos.test.ts` (6): theme retirement + profile survival, terminal lists, catalog changes, owner-UI excision, five-theme wiring with the color briefs, five distinct MP4 assets.
- Historical pins updated to the new reality (assets/profile asserts kept, theme/terminal asserts flipped): p134 §12, p137 §2/§3/§4, p138 §4, p139 §5, p140 §4, p141 §5, p142 §4.
- tsc clean; vite build pass; **1087/1088** (documented P118 pin only).

## Deployment + live verification (commit `65e7600`)
- Entry chunk `index-cFB4TfbV.js`: `Vanquished Knight`, `Sword Girl`, `Rainy Traffic`, `Silver Surfer` ✓; `depositP2pNote` ×4 ✓; `fallen-knight` ×0 and `scenicHidden` ×0 (retired) ✓.
- `/videos/rain-traffic.mp4` 2,511,606 B ✓ · `silver-surfer` 302,129 B ✓ · `porsche-rs` 156,608 B ✓ · `knight` 804,127 B (vanquished clip) ✓ · `sword` 74,714 B (crossed swords — distinct from knight) ✓.
- Wallpapers still served for profiles (`gt3-rs.jpg` 200 ✓). `/api/leaderboard` 200, `/api/health` 200 ✓.

## Infrastructure notes
- The main working tree had drifted to an old commit (`75ce17d`) with the whole phase history as uncommitted edits; it was re-synced to `origin/main` and `node_modules` reinstalled (it had become a self-referencing symlink). The working tree is now exactly the deployed state.
- Deploy build took ~4 minutes (videos) — the first probe caught the previous deployment mid-build; cache-busted re-probes confirmed the new content.
