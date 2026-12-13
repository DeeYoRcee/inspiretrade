# P173 — LEVEL REWARDS UX REDESIGN + ROOT-CAUSE SCROLL FIX

**Status: implemented, build-verified, deployed (see Deployment status at the end).**

## 1. The scroll bug — root cause (not a workaround)

**Symptom (owner):** the website keeps scrolling vertically even when there is no
additional content on screen.

**Investigation path:** the shell architecture was mapped first — on phones
(`html.it-app-shell`, <768px) the document never scrolls and `.app-shell-main` is
the only scroll surface; on desktop the document itself scrolls. Then a live DOM
measurement harness (agent-browser + a path-aware dev mock, `vite.p173.config.ts`
+ `client/src/dev-mocks/p173-mock-all.tsx`) measured `scrollHeight` vs the real
content bottom on every shell page.

**Root cause — the P157 News keep-alive layer.** Since P157 the NewsPage stays
mounted on EVERY route as a sibling of the page wrapper (so the calendar iframe
keeps its state). While hidden it was inert only via `opacity: 0` +
`pointer-events: none` + `aria-hidden` — none of which affect layout. The
NewsPage content (news list + the ~900px calendar widget) is taller than the
layer's `absolute inset-0` box, and neither the layer nor the motion wrapper had
`overflow: hidden`, so the invisible content overflowed the box and extended the
**scrollable overflow area** of the nearest scroll container on every single page:

- desktop: the document scrolled ~592–657px past the real content
  (measured on `/levels` at 1440×900: document scrollHeight 3300 vs content bottom 2643);
- phones: `.app-shell-main` scrollHeight inflated the same way — the user hit
  blank scroll after the page ended.

An element-probe with clipping-ancestor detection confirmed every offender was
inside `.p153-news-layer` (`inNews: true`) — no other element expanded the page.

**Fix (root-cause, 2 lines of behavior):**
- `client/src/App.tsx` — the layer now carries `data-hidden={String(!isNews)}`.
- `client/src/index.css` — `.p153-news-layer[data-hidden="true"]` gets
  `overflow: hidden` + `visibility: hidden` (with a 300ms delayed visibility
  transition so the 220ms exit fade of `/news` still plays);
  `[data-hidden="false"]` restores `overflow: visible`. While `/news` is active
  nothing changes at all.

**Measured result (browser, dev mock, level-42 economy):**

| Check | Before | After |
| --- | --- | --- |
| `/levels` desktop document excess | 657px | 66px (= the page's own bottom padding) |
| `/levels` mobile invisible tail | (same mechanism) | **0px** — scroll = real content |
| `/rewards`, `/wallet`, `/inventory` | inflated | 65–66px (own padding only) |
| `/news` active | scrolled | unchanged — `data-hidden=false`, overflow visible, scrolls normally |

Legitimate long-page scrolling, internal scrolling, terminal chart interactions,
modals/dropdowns and sticky navigation are untouched (the fix only clips an
already-invisible layer while it is hidden).

## 2. Level Rewards redesign (Part 1)

`client/src/pages/LevelsPage.tsx` rebuilt around the owner's brief:

- **Two clearly separated systems**, each with its own header, icon and intro line:
  1. **Level-up rewards** — case bundles, cosmetics, titles;
  2. **Free prop challenge milestones** — the four prop rewards only.
  The old UI literally had two sections both titled "Level rewards"
  (`rewardsRoadmapTitle` + `rewardsScheduleTitle`) — resolved.
- **Case bundles** rendered as 7 band cards (1–4, 5–9, 10–14, 15–19, 20–24,
  25–29, 30–39 — exactly `rewardsForLevel`'s ranges, one authoritative bundle per
  band) with per-case icon chips (Package/Coins/Briefcase ×N), XP threshold and
  reached/current/locked state.
- **Cosmetic gifts grouped by category**: Dashboard themes (10) / Profile
  backgrounds (10) / Terminal chart backgrounds (9), each row = state icon +
  level chip + label; locked rows dimmed with a lock, unlocked rows emerald.
- **Prop milestones**: 4 progression cards (20→$5,000, 30→$10,000, 40→$25,000,
  50→$50,000) with prominent level circles, a gradient progress bar (claimed/4)
  and explicit **Locked / Eligible / Claimed** states; the level-100 weekly
  eligibility is preserved as a slim note row (never dropped).
- **No nested scrollbars anywhere** — the old `max-h-80 overflow-y-auto`
  50-row schedule is gone; everything flows in the normal page scroll.
- **Premium fintech styling**: glass panels, restrained emerald/sky/violet
  accents, soft shadows, hover lift (`hover:-translate-y-0.5`), whileInView
  reveal (degrades to opacity-only under reduced motion via MotionConfig).
- Hero card, "How XP is earned" card and the titles/equip card are kept
  (including the PHASE 104 prestige-rank caption).

**Unchanged on purpose (verified by diff scope):** `shared/xp.ts`,
`shared/cosmetics.ts`, `api/_src/rewards/claim.ts`, all grant/entitlement logic,
XP math, VIP separation — the page still renders server-authoritative state
only; the auto-sync and title-equip flows are byte-identical.

**i18n:** 11 new keys × 4 locales (en/ru/uz/ar) in `language-context.tsx`.

## 3. Tests performed

1. tsc `--noEmit` — 0 errors.
2. `vite build` production build — success (28.4s).
3. Browser measurements (before/after) as tabled above; `/news` non-regression ✓.
4. Visual inspection desktop 1440×900 (4 screenshots: hero, case bands,
   cosmetics+titles, prop milestones) and mobile 375×812 — grids collapse,
   no horizontal overflow, tab bar intact.
5. Entitlement spot-check on the mock economy (level 42): prop5000 CLAIMED,
   prop10000 CLAIMED (freeProp30 marker), prop25000 ELIGIBLE, prop50000 LOCKED,
   L40 cosmetics unlocked / L50 locked, Contender title EQUIPPED — all rendered
   exactly per the shared rules.

**Diff scope:** `client/src/App.tsx`, `client/src/index.css`,
`client/src/lib/language-context.tsx`, `client/src/pages/LevelsPage.tsx`
(+ dev-only `vite.p173.config.ts`, `client/src/dev-mocks/p173-mock-all.tsx`).
No trading, wallet, payment, withdrawal, challenge-evaluation or payout files touched.

## 4. Deployment status

**DEPLOYED TO PRODUCTION (owner-approved standing instruction), 2026-12-13.**
- Commit `faca52d` pushed to `DeeYoRcee/inspiretrade` main; Vercel Git-integration built and shipped it automatically (~3 min).
- Live verification: production bundle `assets/index-kIJKwQN3.js` contains the new sections ("Level-up rewards", "Free prop challenge milestones", "Claimed") and the `data-hidden` wiring; the shipped stylesheet `assets/index-CXggsNg1.css` contains
  `p153-news-layer[data-hidden=true]{overflow:hidden;visibility:hidden;transition:visibility 0s linear .3s}`.
- The behavioral before/after numbers in §1 were measured in the sandbox browser (dev mock harness, level-42 economy). A logged-in re-check on the live site is a one-liner for the owner: open any page (e.g. Levels), scroll to the end — the page now stops at its real bottom instead of trailing into blank space.
