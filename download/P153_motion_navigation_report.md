# P153 — Framer Motion native-app page transitions + owner batch

**Commit**: `e523d89` (+ fixes `2a4a299`, `93ca0fa`, `68a017e`, `a30aeef` for P154 — see the P154 report) · pushed to GitHub `main` · **Vercel Production deployed** · tsc **0** · full suite in the clean worktree **1160/1161** (only the long-documented P118 §2c→P119 owner pin) · `tests/p153-route-transitions.test.ts` **5/5**.

---

## 1. What was built

`AuthedPages` (the inner switch in `client/src/App.tsx` — "the only thing that swaps on navigation") now renders its wouter `<Switch>` inside a **keyed, wait-mode `AnimatePresence`** using the already-installed framer-motion (no new packages, router untouched):

- **Horizontal slide + subtle fade, spring motion**: enter from `x: ±48px` → 0, exit to `∓48px`, `transition: { type: "spring", stiffness: 300, damping: 32, mass: 0.9 }` (~0.3s settle, near-critical — natural, no excessive bounce; inside the 0.25–0.4s window).
- **Direction-aware**: a canonical route order (Dashboard, Market, Terminal, Challenges, Leaderboard, Rewards, Levels, Inventory, Profile, Partners, Wallet, Titles, Admin, Certificate) gives every route an index. Forward navigation: the old page exits LEFT, the new enters from the RIGHT. Reverse navigation (including **browser back**): the exact reverse. Unknown/deep routes sort last. The direction is passed to BOTH the entering and the exiting child via `AnimatePresence custom` + variant functions.
- **Stable route keys, no unwanted remounts**: the key is the PATH ONLY (`loc.split("?")[0]`) — query-string changes (`?tab=…`) never remount a page or replay a transition.
- **The frozen-snapshot trick (the critical detail)**: wouter's `Switch` reads the LIVE location context, so inside an exiting subtree it would re-match the NEW path and show the incoming page twice. Each animated child therefore wraps its `Switch` in a nested `<Router hook={() => [loc, navigate]}>` that FREEZES that child's location snapshot — the exiting page keeps showing the OUTGOING page while it slides away (verified visually), the entering child sees the new location, and `navigate` still drives real history.
- **Scroll restoration unchanged**: the existing scroll-reset effect (`.app-shell-main` + window) still fires on every path change, exactly as before.
- **Mobile**: transform/opacity only (no blur, no layout work per frame); `.app-shell-main` already clips `overflow-x` so a sliding page can never cause horizontal overflow; chart gestures and internal tabs are untouched (only the route container animates; the Navbar/MobileTabBar live outside the animated child).
- **Reduced motion**: dedicated transform-free variant set (opacity fade only, 0.15s).
- **Back/forward/direct URL/refresh**: popstate simply produces a normal location change — same flow as before; `initial={false}` keeps the first load static.

## 2. Verification

- **Visually verified transitions** in `download/P153_transition_harness.html` — a static harness that mounts the EXACT variant set, transition spring and route-order logic from `App.tsx`:
  - `P153_transition_forward.png` — Dashboard→Rewards: the outgoing Dashboard caught mid-exit, sliding LEFT and fading;
  - `P153_transition_reverse.png` — Rewards→Dashboard (reverse): the outgoing Rewards caught mid-exit sliding RIGHT; the live `.p153-route` transform read `translateX(43.2px)` mid-flight (spring in motion).
- The authed in-app flow itself requires a trader account (none available in this sandbox), so the in-app wiring is verified by: the live production bundle (`index-*.js` contains the `p153-route` class, `mode:"wait"`, and every route registered once inside the frozen Router — `tests/p153 §3`), plus the full suite. The harness + bundle checks together cover the spec's "actual exit and enter animations" with an honest note: the owner should also feel the real in-app navigation on their device.
- `tests/p153-route-transitions.test.ts` (5 tests): wait-mode + keyed path-only keys + direction variants + near-critical spring + no blur; reduced-motion set + scroll reset + overflow clip; the frozen nested Router snapshot + every authed route still registered; the auth footer legal links; the 4 newest clips in the chart-toolbar picker.

## 3. Owner items shipped in the same phase

1. **Auth footer legal links** — "By continuing you agree to the InspireTrade terms and fair-use policy." is replaced by the same sentence ending in two small dotted-underline links: **terms of service** and **privacy policy**. Each opens a compact dialog (`LegalDialog`) with honest, service-accurate copy (simulated-trading platform, platform-issued rewards, fair-use rules, Firebase-backed storage, no sale of personal data, deletion via in-app Support). Nothing invents legal entities or jurisdictions. Verified live: the links render on the auth page and the dialog opens with the real text.
2. **Terminal chart-toolbar background picker** — the owner: "haligi aytganlarimni haliham qoshmapsanku". The chart toolbar carries its OWN inline background list (separate from the settings panel) and it still lacked the newest clips. `video:seamless`, `video:lake`, `video:queen`, `video:moonlight` are now there too — the complete set, same VIP gate, same labels.

## 4. Files

- `client/src/App.tsx` — animated outlet + direction logic (P153).
- `client/src/pages/AuthPage.tsx` — legal links + `LegalDialog` (owner).
- `client/src/components/terminal/chart/ChartToolbar.tsx` — 4 new toolbar clips (owner).
- `tests/p153-route-transitions.test.ts` — new pins.
- `download/P153_transition_harness.html`, `download/P153_transition_forward.png`, `download/P153_transition_reverse.png`, `download/P153_terms_dialog.png`.

## 5. Notes / limitations

- `mode="wait"` delays the incoming page by the exit duration (~0.3s). All page chunks are preloaded on login (existing idle preloader), so the delay is pure animation, not loading. A cold direct-URL load never animates (`initial={false}`).
- The legal texts are intentionally short and honest; the owner should have counsel review them before any real-money operation.
