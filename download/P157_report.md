# P157 — Premium iOS Liquid Glass Navigation + Zero-Jank Page Transitions + News Unification + 4 New Video Themes

**Commit**: `df489b0` → GitHub `main` · **Vercel Production deployed & verified** · Vite + API builds pass · tsc **0** · full suite **1175/1176** (the only failure is the long-documented P118 §2c→P119 owner pin) · `tests/p157-navigation.test.ts` **7/7** · live console/page errors: **0**.

## 1. Performance audit — the actual root causes of navigation jank

1. **News was a parallel application shell (the biggest real issue).** Since P107, `/news` was handled by `CalendarKeepAlive`, a component that mounted its OWN `Navbar` + `MobileTabBar` copies OUTSIDE the animated route wrapper, with `NullRoute` returning null at the outer switch. Navigating to News therefore: tore down nothing of the real shell but mounted a SECOND header/tab-bar set, skipped the P153 transition system entirely, and made the section read as a different website (the owner's exact complaint). It also rendered `NotFound` invisibly inside the real shell behind the parallel one.
2. **First-visit chunk suspension.** Every lazy page fetched on first click; inside `AnimatePresence mode="wait"` the incoming page suspends and flashes the loading logo after the outgoing slide — perceived as "navigation lag" even though the shell persisted (P98.3) and the transition itself was already GPU-friendly (P153: transform+opacity spring, direction-aware, frozen child router).
3. **Stale pin conflicts** (not runtime jank, but correctness): the P118/P143/P146/P152 test pins still referenced the pre-P157 keep-alive architecture and the old clarity numbers.

## 2. Exact fixes

- **News unified into the app shell** (`client/src/App.tsx`): the outer route now maps `/news → AuthedShell` (identical to every other section); the inner switch has an explicit empty `/news` match so `NotFound` can never swallow it; `NullRoute` and `CalendarKeepAlive` are deleted. The P107 keep-alive guarantee is PRESERVED: the `NewsPage` INSTANCE mounts ONCE inside `AuthedPages` as a persistent layer (`p153-news-layer`) that is a sibling of the keyed page wrapper — it is never keyed by path, so React never unmounts it, and the economic-calendar iframe + its filters survive navigation exactly as before. While hidden it is inert (`opacity 0`, `pointer-events-none`, `aria-hidden`); when active it animates with the SAME direction-aware P153 variants (spring 300/32) and keeps its own Suspense boundary (no full-router fallback flash — the P118 guarantee).
- **Route-chunk preloading** (`client/src/lib/preload-routes.ts`): every section chunk is imported on `pointerdown` (mobile tab bar — the thumb lands before the click commits) and `pointerenter`/`pointerdown` (desktop pill bar). Fires once per route (deduped), no-throw, zero Firebase reads; the module cache dedupes with React.lazy so the click path never waits on the network.
- **No other transition changes were needed**: the P153 system (GPU transforms only, no width/height/top/left, no blurred surfaces animated, mode="wait", stable path keys, frozen child router) already met the iOS-motion bar; the audit confirmed no nested competing AnimatePresence, no will-change leaks (`.p153-route` carries none), and persistent shell components mount once.

## 3. Liquid Glass mobile navigation (`MobileTabBar.tsx`)

- Floating pill INSIDE the reserved shell row (still not a fixed overlay → content can never hide behind it, stable during scrolling): `rounded-[26px]`, translucent `bg-black/40` + one static `backdrop-blur-xl` layer (never animated), hairline `border-white/10`, gradient glass body, inner top highlight (`via-white/40`) + bottom sheen, soft layered shadow `0 12px 32px -14px rgba(0,0,0,.75)`, safe-area padding `env(safe-area-inset-bottom)`.
- **Traveling active indicator**: ONE framer `layoutId="it-tab-indicator"` element rendered inside the active tab — a pure-transform spring (stiffness 420, damping 34) glides it between items; no per-tab remount, no indicator jumping, correct active state via wouter location (links, back/forward, direct URLs all work).
- Icon scale pop on activation (`motion.span` spring), `prefers-reduced-motion` disables the spring and the pop, labels stay crisp, 52px touch targets, all six destinations unchanged, hidden on `/terminal` (own action bar) and at md+.
- **Desktop**: structure untouched (per spec) — only hover/press preloading added so section switches match the new motion feel.

## 4. Themes — 4 new video themes + clarity pass (owner brief)

| Theme | Video | Palette (owner brief) |
|---|---|---|
| Campfire | `campfire.mp4` (3.1 MB) | orange / gray |
| Mountains | `mountains.mp4` (1.4 MB) | dark green / black |
| Rainy City | `rainy-city.mp4` (8.8 MB) | purple / black |
| Fallen Knight | `fallen-knight-hd.mp4` (2.4 MB) | gray / orange |

All 1280×720 H.264 CRF 23, faststart, muted loop. Wired to all three surfaces as with every previous set: site theme list + VIP set (`theme-context.tsx`), `ThemeBackdrop` video entries with the owner hue veils, profile-background catalog, terminal background picker (`InstrumentSettingsPanel`), and the chart id→file map + normalization passthrough in `PriceChart` (a fresh pick can never silently remap to Rain).

**Clarity pass #2** (owner: "tiniq qilib qo'ya qol, xira qilib qoyma" — nothing dim): every site-theme video opacity 0.78 → **0.88**, every readability veil sheds another ~35% of its darkening alpha (hue briefs unchanged), Money/Snow canvas veils lightened, profile videos 0.5 → **0.72**. Pins updated: P143 C / P146 §3 / P152 §5 now assert the NEW values while still locking the owner hue stops.

## 5. Removed per owner request

- **Trader DNA** (P156): the ProfilePage section, the component, the engine (`trader-dna.ts`) and its test file are deleted. The P155 notification-preferences card stays on Profile. Dashboard session colors no longer use three hardcoded hues (cyan/sky/amber) — the active Asia/London/NY row rides the theme `primary`, others muted.

## 6. Verification

- **Live production** (browser, mobile 390×844 + desktop 1440×900): entry chunk carries `it-tab-indicator`, `p153-news-layer`, all four theme names; terminal chunk carries the four new picker options + map entries; profile chunk has the prefs card and ZERO Trader DNA; `/news` stays a client-side route (no reload, guest → in-shell auth screen); all four videos serve 200 with exact sizes; **0 console errors, 0 page errors**.
- **Screenshots**: `download/p157-mobile-landing.png`, `download/p157-mobile-news-route.png`, `download/p157-desktop-landing.png` (live site), `download/p157-mobile-glass-nav-preview.png` (STATIC REPLICA of the shipped component markup — the live bar animates its indicator; the real animated bar needs a signed-in device).
- **Tests**: 1175/1176 in the clean worktree (only the long-documented P118 §2c→P119 owner pin); P157 suite 7/7; tsc 0; Vite + API builds pass.
- Rapid section switching / back-forward / direct URLs: covered by the pinned path-key + frozen-router behavior (P153, unchanged) plus the new preload; no console errors observed during the live navigation checks.

## 7. Remaining known limitations (honest)

1. The animated in-app states (glass indicator gliding, page transitions, News keep-alive) live behind authentication — this sandbox has no trading account, so those surfaces were verified via the deployed bundle contents, the pin suite, and the static replica image, not visually with a logged-in session. A signed-in phone is the final reviewer.
2. `backdrop-blur` costs GPU on old devices; it is a single small static layer (the bar only), but iOS Safari still bills blur per-frame — if a mid-range device ever stutters, the fallback is dropping to `backdrop-blur-lg`, not removing the glass.
3. The calendar iframe still reloads only in one case: a full page refresh on `/news` (browser-level, same as before P107).
4. First-ever visit to a section still shows a brief loading state when the prefetch hasn't fired yet (e.g., deep-link straight into Terminal on a cold cache) — the pointerdown preload removes this for every in-app navigation.

**Deployment URL**: https://inspiretrade.site (live, commit `df489b0`).
