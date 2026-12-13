# PHASE 165 — Fluid Experience — Final Report

**Repo:** DeeYoRCEE/inspiretrade `main` · **Commits:** `0b4f091` (fluid experience + liquid glass) + `7d852d0` (xl strip shared glass) · **Live bundle:** `index-*.js` verified containing `it-nav-indicator` + landing 200 ✓ · **tsc 0 · build ✓ · suite 1197/1198** (only the long-documented P118 owner pin).

---

## PART 1 — Reproducing the "empty scroll" complaint: NOT REPRODUCIBLE on the current build

**Method:** agent-browser against the REAL app booted under the sanctioned P112 mock-auth config, plus production public pages. The metric measures the blank gap below the last IN-FLOW content element at maximum scroll — internal scroll containers (task lists, table wrappers, toolbar) are excluded so their content never pollutes the reading.

**Measured (mobile 375×667):** all 14 routes — Dashboard, Prop Firm, Leaderboard, Rewards, Levels, Profile, News, Market, Wallet, Inventory, Terminal, Partner, Titles, Frames — gap **0–1px** (Terminal reads 24px but has ZERO scroll: that's its internal padding). **Desktop 1280×800:** gap 0–1px everywhere. **Production** public routes (landing, /news): 0 horizontal overflow, negative-gap readings traced to clipped decorative absolute layers, not reachable content.

**Journey tests (all clean):** Dashboard→Rewards→Dashboard and Dashboard→Terminal→Dashboard; rapid switching (5 tabs @200ms and 8 tabs @160ms — every navigation lands, the active indicator finishes in the correct tab, no animation queues); scrolling DURING a transition (user scroll is never fought or locked); dialog open/close (Radix scroll-lock heals immediately; the P99.11 watchdog stays); short pages stop scrolling at content end.

**Conclusion:** the complaint matches the pre-P161 build (that fix reached production only hours before the report). The P161/P164 scroll architecture is correct and was left untouched — no speculative "fix" was added. Remaining honest limitation: real iOS/Android devices were not available; the P83 fixed-shell architecture (the document never scrolls on phones) remains the iOS-safe design.

## PART 2 — Liquid Glass navigation: BOTH systems, one design language

**New shared tokens** (`client/src/lib/liquid-glass.ts`): `LIQUID_SPRING` (460/34/0.8 — snappy, interruptible by nature), `LIQUID_SPRING_SOFT`, the glass surface recipe (one static `backdrop-blur(18px)`, hairline border, static highlight gradients, soft shadow). No continuously animated layers anywhere.

- **Desktop top navbar** (Navbar.tsx): the active nav pill is now ONE shared element that travels between items (`layoutId="it-nav-indicator"` — a single GPU transform; rapid clicking retargets, never queues); glass hover raises on items; the action cluster and the xl nav strip carry the same glass recipe as the mobile pill (verified `blur(18px)` computed). All items, handlers, `aria-current` and preloading preserved.
- **Mobile bottom tab bar** (MobileTabBar.tsx): rides the same tokens (blur weight 24→18px for the mobile GPU budget), immediate `whileTap` scale feedback on touch, existing traveling indicator + safe-area + pointerdown preloading preserved. Distinct layoutIds — the two systems never cross-animate.

**Evidence:** `download/p165-screens/` — desktop navbar (Dashboard + Rewards active states, 1280px, local real-app build) and mobile tab bar (375px). The user's reference screenshot is the "before". Authed production screenshots are NOT included because the sandbox has no production credentials; the deployed bundle was verified to contain the new systems, and production public routes show zero regressions.

## PART 3/4 — Transitions and Dashboard performance: measured, then fixed

**Root cause of "heavy navigation":** with zero long tasks on every transition (PerformanceObserver), the cost was never compute — it was animation sequencing. `AnimatePresence mode="wait"` runs the exit leg BEFORE the new page mounts; the old 48px/300-spring exit alone cost ~400ms of waiting: **click→content measured 737ms** (Rewards→Dashboard).

**Fix:** exit is now a 160ms deterministic tween with 28/20px travel; the enter keeps a snappy 480/36 spring (interruptible, retarget-safe). **Measured after: 410ms (−45%), still zero long tasks.** Dashboard stays `React.lazy` with pointerdown preloading on BOTH nav systems (verified in code and live); reduced-motion variants unchanged; scroll-to-top on route change preserved. No data-layer, trading, risk or payment code touched.

## PART 5/6 — Mobile & terminal spot verification

360/390/430px probes: horizontal overflow 0, navbar pill fits (350/380/420 ≤ viewport). Tab-bar touch targets 52×50px; safe-area insets respected; terminal keeps its dedicated mobile layout with its own action bar (tab bar intentionally hidden there — by design since P94) and scrolls internally in landscape; dialogs fit 320px with internal scrolling.

## Sandbox-recycle incident (transparency)

The sandbox restored an older disk snapshot this turn: local git state was stale (origin/main was intact and is the single source of truth — reset to it, nothing was lost) and **untracked debris from another agent lineage** appeared (copies of files the owner had ordered deleted: Rampex/HighRiskPay adapters, TraderDna, bg3d/animated backgrounds, prefs card, car JPEGs + 6 foreign test files). This debris broke 28 absence-pins and would have shipped dead code. It was removed (foreign tests quarantined under `scripts/_foreign_leftover_tests/`); after cleanup the suite returned to 1197/1198. Two legitimate pins (P153 §1, P157 §3) were updated to the new canonical strings — design intent unchanged.

## Remaining limitations

1. **No physical device testing** — all mobile validation is browser simulation (Playwright Chromium); stated per the phase's honesty requirement.
2. **Authed production navigation** verified via deployed-bundle inspection + local real-app behavior; production screenshots cover public routes (no credentials in sandbox).
3. The P118 §2c→P119 owner pin remains the only failing test (documented since P118).
4. `backdrop-filter` cost on low-end Android GPUs is mitigated (single static 18px blur per surface, no animated filters) but not physically benchmarked.
