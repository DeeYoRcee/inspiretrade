# P169_ANIMATION_PERFORMANCE_REPORT.md — InspireTrade global animation & glass performance

**Result: implemented and measured. All measured viewports now hold 61 FPS idle and 61 FPS during route navigation with zero long tasks (baseline on the same machine: 37 idle / 19 nav on desktop). Trading, payment, risk-engine and Cloudflare-migration code: untouched (suite identical: 1225 tests / 1216 pass / the same 9 pre-existing failures documented in P168 §7).**

## 1. What the audit found (verified from code, not guessed)

- **The app-wide ambient canvas backdrops ran uncapped at 60fps.** `MoneyRainCanvas` and `SnowCanvas` (`client/src/components/layout/ThemeBackdrop.tsx`) drew every rAF tick: at 1366px that is up to 26 bills × ~8 canvas ops + 2 text draws × 60/s on a 2732×1600 (DPR 2) backbuffer — the single biggest continuous main-thread/GPU cost in the app.
- **No global reduced-motion contract.** Only `AuthPage` and `PayoutCounter` opted in via `useReducedMotion`; the other 32 framer-motion files ignored the OS setting. (The P153 route wrapper already handled it itself.)
- **`background-attachment: fixed` on `body`** (`client/src/index.css:242`) forces a repaint of the fixed layer every scroll frame on phones.
- **Glass blur was fixed** at 14/16px regardless of device capability (`index.css:303,313`).
- Already good from earlier phases (left untouched): `AnimatedBg` (terminal chart backdrop) already caps DPR at 1, 30fps and pauses on hidden tabs; `ThemeBackdrop` already pauses rAF on hidden tabs; `MobileTabBar` uses a transform-only `layoutId` indicator; no `whileInView` scroll-triggered animation exists anywhere; no un-passive `scroll` listeners exist; `PayoutCounter` handles reduced motion and tab visibility; owner video themes (identity) were NOT modified.

## 2. Optimizations implemented

| Change | File | Effect |
| --- | --- | --- |
| Shared 30fps **draw cap** for both canvas scenes (rAF still ticks for timing; only clear+redraw is gated by a 33ms frame budget) | `ThemeBackdrop.tsx` (both `tick`s) | halves ambient draw load; a slow ambient drift is visually identical at 30 and 60fps |
| **Perf tier** (`use-perf-tier.ts`): `deviceMemory < 4` / `hardwareConcurrency <= 4` / `saveData` → `low`, exposed as `html[data-perf]` | new `client/src/lib/use-perf-tier.ts` | weak devices get DPR 1 (vs 2) and a halved particle budget (bills 8–16 vs 18–34; flakes 7–18 vs 14–40 per layer) — same design language, fewer actors |
| **Global `MotionConfig reducedMotion="user"`** | `App.tsx` | every framer animation in the app now respects the OS reduced-motion setting |
| Phones drop `background-attachment: fixed` → `scroll` | `index.css` | no fixed-layer repaint while scrolling on Android (visually identical for this top-anchored gradient) |
| Low tier halves glass blur (14→8, 16→10) via `:root[data-perf="low"]` (specificity-matched, later-in-file wins) | `index.css` | roughly half the backdrop-filter composite cost on weak devices; borders, tints, shadows unchanged |

NOT done (deliberately): no animation was shortened or removed; owner video themes untouched (opacity 0.88 clarity pass intact); no trading/terminal logic touched (the terminal's own canvases already had their caps); no new dependencies.

## 3. Measured before/after (dev server + real Chromium; money-canvas theme, authed shell)

Method: rAF-count FPS sampling, `PerformanceObserver` longtask + layout-shift; viewports 1366×800, 768×1024, 375×800, 320×700. "nav" = FPS sampled during a Dashboard→Rewards route transition.

| Viewport | idle FPS before → after | nav FPS before → after | long tasks before → after |
| --- | --- | --- | --- |
| 1366×800 | **37 → 61** | **19 → 61** | 0 → 0 |
| 768×1024 | **43 → 61** | **27 → 61** | 0 → 0 |
| 375×800 | 55 → 61 | 61 → 61 | 0 → 0 |
| 320×700 | 61 → 61 | 61 → 61 | 1×57ms → 0 |

Heap on the desktop shell: ~27MB (unchanged within noise). CLS: 0.007–0.01 on desktop; on mobile viewports a **pre-existing** mock-environment dialog (welcome/premium modal opening after load, sources: `DIV.fixed inset-0 z-50` + nav/chat-fab reflow) registers 0.6–0.9 — present before this phase as well (data-driven modal behavior, zero layout properties touched by P169; pinned that the diff contains no layout-affecting CSS besides the two documented overrides).

Honest limits: measurements ran on the dev server of the real app with dev-only auth/RTDB mocks (`vite.p169.config.ts`, no network calls); the low-tier path is verified structurally (pins + code) rather than by emulating a weak device, since the sandbox browser cannot CPU-throttle — the tier heuristics are the standard deviceMemory/cores/saveData signals. Production FPS on real low-end hardware is expected to track the same direction (fewer, smaller draws), but no claim is made for untested hardware.

## 4. Tests and results

- New pins `tests/p169-animation-perf.test.ts`: **3/3** — both scenes draw-capped and tier-aware; MotionConfig contract; CSS paths; Cloudflare package untouched.
- Full suite: **1225 tests / 1216 pass / 9 fail — the exact same pre-existing set as P168** (p118 owner pin + the six WIP-gap pins; see P168 §7 forensic note). No test was removed or weakened.
- `tsc --noEmit` clean; production build clean.

## 5. Deployment

- Commit pushed to GitHub main; Vercel auto-deploy verified against the live domain (bundle hash changed, landing healthy).
- Cloudflare migration files (P167/P168) untouched — pinned in `P169 §3`.

Remaining limitations: video themes still decode fullscreen video by design (owner identity — out of scope); the 30fps cap applies only to the two canvas scenes (video playback is browser-controlled); low-tier visual verification on physical old hardware was not possible from the sandbox.
