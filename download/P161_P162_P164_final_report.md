# P161 + P162 + P164 — Final Report

**Repo:** DeeYoRCEE/inspiretrade `main` · **Commits:** `5bb017a`+`a65ed8c` (P161 scroll fix) · `488725a`+`109209c`+`7ed580b` (P162 XP) · `7f7a6b4` (P164 mobile) · **Live bundle:** `index-ByivGxQd.js` (verified: shell-chrome CSS+JS, max-[380px] wrap compiled). **tsc 0 · build ✓ · suite 1194/1195** (only the long-documented P118 §2c→P119 owner pin fails).

---

## PHASE 161 — Global scroll boundary fix
**Commit:** `fix: normalize global scroll boundaries across application`

**Method:** the REAL app booted under the sanctioned P112 term-mock config (mocked Firebase, fully signed-in) and was measured with agent-browser at 375×667 and 1280×800 across 10 routes, plus production spot-checks.

**Measured root causes (before):**
1. `min-h-screen` pages INSIDE the P83 app shell claimed the full viewport while the visible main area is `(100dvh − navbar − tab bar)` → `/leaderboard` scrolled **131 px of blank** past its content on mobile and **65 px** past the document end on desktop.
2. Legacy `pb-24` nav-clearance paddings (LevelsPage, SettingsPage) date from the fixed-overlay tab-bar era — the tab bar has been an in-flow shell row since P83 → 64 px phantom scroll per page.
3. (investigated, NOT a bug) `/levels` "content beyond scroll boundary" reading was an artifact of a legitimate internal `max-h-80 overflow-y-auto` task list.

**Fix (architecture, not patches):**
- `App.tsx` — `useShellChromeVar()` measures the REAL navbar + tab-bar heights (ResizeObserver, safe-area aware) into `--shell-chrome` on `<html>`; mounted in both shells (AppLayout + PremiumRoute), cleaned up on unmount.
- `index.css` — every `.min-h-screen` inside `.app-shell-main` now means "fill the visible main area" (`100dvh/100vh − var(--shell-chrome)`, mobile + desktop rules; CSS fallbacks mirror the P83 constants for first paint). Standalone public pages keep plain `min-h-screen`.
- `pb-24 → pb-8` on LevelsPage + SettingsPage; `.p153-news-layer` made explicitly `absolute inset-0` (guaranteed out of flow).

**After (measured):** `/leaderboard` mobile 131→**0** px, desktop 65→**0** px; `/levels` loses exactly the 64 px of padding while long content stays fully scrollable; sticky navbar, tab bar, route transitions, scroll-to-top on navigation all unchanged; no global `overflow:hidden` added; trading/API/Firebase untouched.

---

## PHASE 162 — Prop purchase XP ×1.2
**Commit:** `feat: increase prop purchase XP rewards by 1.2x`

**Audit:** exactly **3 purchase settlement rails** grant `prop_purchase` XP, all behind real verification + `grantXpOnce` transaction idempotency (never twice): wallet-balance purchase (`orders.ts`), signature-verified 402pay webhook settlement (after the exclusive claim), owner-approved P2P card deposit (`deposits.ts`). Account sizes: the P76 table covers all six listed sizes (1-Step/2-Step/Instant all flow through the same rails; price/spec validated server-side).

**Exact values (base × 1.2, rounding policy `Math.round`, half-up, applied once — all sizes land on exact integers):**

| Size | Old XP | New XP |
|---|---|---|
| $5k | 30 | **36** |
| $10k | 50 | **60** |
| $25k | 80 | **96** |
| $50k | 150 | **180** |
| $100k | 250 | **300** |
| $200k | 400 | **480** |

Unlisted sizes still grant 0 + `prop_xp_unlisted` audit. **Deliberate exclusions (documented in code + pinned):** fragment-redemption reward stays 1.0× (in-app economy payout, not a purchase); level-30 free prop path unmultiplied; referrals/daily/cases/tasks untouched. **Not retroactive:** the base table, historical `economy.xpGrants` rows and existing balances are unchanged. Failed/pending/unverified payments still can never grant (grants sit strictly inside the settlement branches).

**Production verification honesty:** the multiplier is live in the deployed `api/trading.js` + `api/admin.js` bundles (committed `109209c` after I caught the admin bundle initially unstaged), and the behavior is pinned by a REAL-import test (`tests/p162-prop-purchase-xp.test.ts`). A **real production purchase was NOT executed** — creating one requires an actual charge and authorization I do not have; the old→new table above is computed from the shipped engine and asserted by test, not by a live purchase.

---

## PHASE 164 — Mobile-first audit + transformation
**Commit:** `feat: complete mobile-first platform transformation`

**Method:** real app + agent-browser at **320×568, 375×667, landscape 568×320** across **11 routes** (Dashboard, Prop Firm, Leaderboard, Rewards, Levels, Profile, News, Market, Wallet, Terminal, Inventory) + the settings / daily-reward dialog family; production re-verified at 320 px post-deploy. Evidence screenshots: `download/p164-screens/`.

**Found and FIXED (one real defect):** at ≤380 px the navbar brand + action pill overflowed and the shell clipped it at 320 px (pill right edge 366 > 320). The header now wraps to two rows (`max-[380px]:flex-wrap`) and the P161 measured `--shell-chrome` shrinks the main viewport live (main 536→389 px) — verified 320 px: pill right **310 ≤ 320**, horizontal overflow **0**; production landing/news at 320 px: **0 horizontal overflow**.

**Verified clean (measured, not assumed):** horizontal overflow 0 on every route × viewport; wide tables + terminal toolbar in legitimate internal `overflow-x` containers; tab-bar buttons **52×50 px** (≥44 touch-target rule); safe-area insets handled; dialogs fit 320×568 and scroll internally; terminal landscape scrolls internally; dedicated terminal mobile layout + P83/P103/P107/P157 mobile architecture intact. **Desktop untouched**; no trading/payment/XP logic changed.

**Honest limitations:** all mobile validation is **browser simulation** (Playwright Chromium via agent-browser on the real app + production); no physical Android/iOS device, no virtual-keyboard or slow-network field testing was possible from this sandbox; the deposit/checkout modal could not be driven under the mock (mock auth cannot pass the real `/api` gate) — that dialog family was verified via the settings/reward dialogs that share the same Dialog primitives.

---

## Remaining issues
1. The P118 §2c→P119 owner pin remains the only failing test (documented since P118).
2. Real-device matrix (iOS Safari/Android Chrome, keyboard, slow network) still open — browser-simulation only.
3. A live production purchase (for XP evidence) requires an authorized real charge.
4. `.p153-news-layer` had no CSS before; it is now explicitly positioned — behavior identical, robustness improved.
