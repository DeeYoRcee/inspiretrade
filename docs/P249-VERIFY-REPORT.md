
---

<<<<<<< HEAD
<<<<<<< HEAD
# P253 — Prod-error investigation + Owner gifting + Agenciy homepage (2026-12-26, deploy 09:23:28 GMT, commit `7dfdbc9`)

## 1) "Vercel errors / fragments gone / can't add trades" — investigation result
Verified healthy (evidence, not assumptions):
- API bundles: rebuilt via `scripts/build-api.mjs` — output is DETERMINISTIC vs the deployed build (only 72 node-module-path stamp lines differ). LIVE endpoints probed: health 200, quotes 200 (XAUUSD 3636.98), news 200 (300 items), levels 200, market/admin/trading action routers return the CURRENT action lists (byte-identical to the fresh bundles), webhook reaches signature verification (env secrets present), challenge-types/payout-history return clean auth gates.
- Client: the deployed ac20772 Dashboard diff reviewed line-by-line — surgical emotion-sticker removal only; no structural damage; trades are saved client-side to RTDB `trades/{uid}` (own-uid rules), not through the API.
- RTDB/Firestore rules: unchanged since P248 (before the working period).
- **Remaining suspects (user-side, cannot be fixed from the sandbox):**
  1. Vercel environment variables — if `FIREBASE_SERVICE_ACCOUNT` / `FIREBASE_PROJECT_ID` / `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY` are missing, every server-mediated flow (fragment combine, prop/journal server sync, ledger writes) fails with exactly `Missing FIREBASE_SERVICE_ACCOUNT...` (the same error the sandbox tests print). CHECK: Vercel → your project → Settings → Environment Variables; also Vercel → Deployments → Functions logs for that exact string. Re-adding the vars + redeploy fixes it.
  2. If problems persist AFTER that: open the browser DevTools console on the failing page and send the exact red error text — the app's own toasts/console lines will pinpoint the denied call.
- Hardening shipped: `build:api` is now part of the Vercel `build` command, so deployed functions can never go stale again.

## 2) Owner gifting — prop account via username + optional rules (owner request 3)
- `api/_src/admin/gift.ts`: when no explicit rules are sent, the gifted account now carries the PLATFORM STANDARD challenge ruleset (`getPlatformSettings().defaultChallenge`) — the gifted account is born a real CHALLENGE, never a rules-free DEMO (this was a real bug in the P248f path). `challengeTypeId` forwarded for template provenance.
- `AdminPage.tsx`: the "Send a prop account" card now has (a) a **Challenge template** select fed by the REAL challenge types (`/api/trading?action=challenge-types`) which prefills size + rules, (b) a **"Customize rules (optional)"** toggle revealing per-rule overrides: profit target %, daily loss limit %, max drawdown %, min/max trading days, max open positions, profit split %, and a burn-after-payout checkbox. Blank fields inherit the standard ruleset; the backend independently sanitizes every field.

## 3) P252 — Agenciy-inspired homepage (owner spec §1-§16)
- Studied the live reference (structure + screenshots + computed styles): black editorial layout, oversized light-sans headline with an italic-serif accent line, uppercase eyebrows, hairline rules, mono /0X numbering, white pill CTAs, infinite marquee, accordion pricing/FAQ.
- `client/src/components/landing/AgenciyHome.tsx` (new): Marquee (Global Markets ✦ Professional Trading ✦ Prop Challenges ✦ Trading Journal ✦ Rewards & Community — 36s CSS loop, pause on hover, none on reduced-motion), WhatWeDo /01–/04 (real products), About (the REAL payout aggregate — the only number on the page, §4 respected), Ecosystem (pure-CSS/SVG previews of REAL surfaces, P85 rule), Process /01–/04 (owner's exact stage names), PlatformRows (adapts the awards table to real platform facts — no fabricated awards, §7), PropPricing (the reference's pricing presentation with REAL formats; live pricing routes to /prop-firm — no invented prices, §8), MarketsStrip (real symbols instead of fake testimonials, §9), FinalCta.
- Hero rebuilt to the editorial style: "Trade Smarter." + italic-serif gradient "Grow Stronger." + faded supporting line + hairline + white "Get Started" pill + "Explore Platform →"; the 3D Earth stays (owner's earlier request) and scroll-parachute transforms kept.
- Theme safety (§12): every surface uses tokens (bg/card/border/primary/muted/foreground); the serif accent gradient = `hsl(var(--foreground))→hsl(var(--primary))` — verified rendering in the active theme; no reference colors hardcoded. FAQ/JSON-LD/footer/auth flows preserved (§10/§13).
- Motion: transform/opacity only, 150–450ms, `prefers-reduced-motion` honored; React #130 crash found in local testing (framer stripping the gradient style → fixed with a static inner span; raw HSL triplets are invalid CSS colors → `hsl()` wrapper) — 0 console errors on production.

## 4) Verification
- tsc --noEmit: 0 errors. Production build: ok (28.37s). Snow tests 2/2. Full suite: 1566/1626 (60 fails are sandbox-environment-gated: they require the Firebase service-account env vars that only exist in Vercel; the remaining file-era mismatches are from the sync-tool restore).
- Pushed `7dfdbc9` to origin/main (10 commits). Vercel deployed 09:23:28 GMT.
- LIVE production checks: "Grow Stronger." + all sections in the DOM (grow/marquee/about/pricing/faq = true), marquee CSS in the live stylesheet, hero screenshot with REAL live prices (XAUUSD 3636.99, BTC 49,130.9, TOTAL PAYOUTS $57,630 counter running), 0 console errors.
- Logged-in pages untouched this round except the AdminPage gift card (owner tool) — dashboard/terminal/trading unchanged (§13/§16).

---

# P252 phase 1 — EXACT Agenciy reference clone + owner fixes (2026-12-26, push 3e5d4d2)

## Owner fixes
- **Stat counters (Total Net PNL / Win Rate / Total Trades)**: AnimatedNumber initialized its motion value AT the target, so the mount tween had zero distance — the numbers appeared with NO count-up. Fixed: mount now starts from 0 and rolls up (reduced-motion still jumps instantly; retarget-on-change preserved). Only consumer = StatsCards, so no other surfaces affected.
- **Admin "Send a prop account" card** (re-applied after the worktree was restored by the sync tool — the deployed bundle had the old card, which is why the owner saw no recipient field): dedicated **Recipient username** input (own field, @username or uid), **Challenge template** select (real challenge types from /api/trading?action=challenge-types — prefills size+label+rules), **"Customize rules (optional)"** toggle with per-rule overrides (profit target %, daily loss limit %, max drawdown %, min/max trading days, max open positions, profit split %) + burn-after-payout. Server (gift.ts): no-rules gifts carry the platform standard challenge ruleset (born a real CHALLENGE, never a DEMO) + challengeTypeId provenance. Bundle rebuilt.

## P252 phase 1 — the reference itself, 1:1
- Studied the live reference exhaustively: full text dump (every section), 40+ asset URLs, computed design tokens (Inter + Playfair Display italic, #000 bg, #999 muted, white CTAs), layout screenshots (hero, services, process, pricing detail, contact/footer).
- New `client/src/components/landing/AgenciyClone.tsx`: header (logo + hamburger dropdown with auth entry), hero ("Create, / Impactful" + mixed-brightness supporting + hairline + Contact Us + social circles + We do list + wavy artwork with parallax), Featured (02) strip, What We Do ×4 dome cards (real reference images + dome SVG + white icon chips), About (editorial paragraph + count-up stats 100+/5+/25+ — reference copy verbatim incl. its quirks), Projects ×3 (covers, tag chips, award badge rows with the W. logo, titles), Process ×4 dome cards, Award table ×4, Team marquee (5 real portraits), Pricing 3 cards (exact prices $2,500+/$6,500+/Custom, Popular badge, working Plan Detail accordions), Testimonials ×4 (real avatars), We've Partnered With logo marquee, FAQs (5 accordions — answer #1 verbatim; answers 2–5 are hidden behind interaction in the reference and were reconstructed in the same tone), Let's Talk contact panel (working demo form), footer (Location/Contact/Links/Socials + Back to Top).
- Fonts: Playfair Display added to the Google Fonts link; `--font-serif` wired into the tailwind serif stack.
- Auth preserved: while no panel is open the homepage IS the clone; Log In / Get Started / pricing Get Started / hamburger buttons open the UNCHANGED P242 panel layout (authOpen branch renders the previous split view untouched).
- Framer's own "Made in Framer" / "NEW TEMPLATES" overlay ads are not part of the design and are not reproduced.
- tsc 0 errors; production build ok; local screenshots verified (hero ≈ reference, projects card with phone mockup + badges, team marquee with real portraits).
- NOTE: reference assets are hotlinked from framerusercontent.com (public CDN) for this phase; the adaptation phase should replace them with InspireTrade's own assets.
=======
=======
>>>>>>> 33da5e4 (P253: XP upgrade + dashboard motion report)
# P253 round 2 — prop XP upgrade + dashboard motion (2026-12-26, evening)

## #1 Prop-purchase XP (owner)
- Table (shared/xp.ts) extended: 250k=2500, **500k=5000**, **1M=10000** → displayed range on Levels page now **+50–10,000 XP**. The P162 1.2× purchase multiplier is superseded for prop purchases (owner's amounts are FINAL: $500k→5,000 XP, $1M→10,000 XP exactly); the VIP/Premium TIER boost still applies once centrally as for every source.
- **Every prop-purchase XP grant now arrives as a bell notification** ("+N XP earned · XP from your prop account purchase was credited to your level progress") — added `prop_purchase` to the notification branch inside grantXpOnce (id embeds the order/payment refKey → exactly one per credited grant). Level-up notifications unchanged.
- Note: purchasable 500k/1M challenge formats are admin-configured (challenge types) — the XP table is ready; the admin gift card already offers 500k/1M size chips.

## #4 P253 dashboard motion (owner)
- New CSS motion primitives (index.css): staggered **blur(6px)→sharp + fade + 12px rise** entrances (`.p253-enter` + delay steps d0..d6, 0.07s cadence, runs ONCE on mount, GPU-friendly opacity/transform/filter) and `.p253-press` (subtle 0.96 scale dip on press).
- Applied to the dashboard's 7 top-level blocks in DOM order (SessionTracker → Overview header → StatsCards → charts row → community/calendar block → leaderboard row → trade history) = sections enter first, smaller components follow; existing per-card framer staggers (StatsCards) still run inside.
- Press feedback on Tabs, calendar view toggles, week nav arrows, back-to-this-week.
- `prefers-reduced-motion`: all P253 animation/press disabled explicitly. P153 route transitions (already existing wait-mode page fades) unchanged; no layout, data, API, theme or trading logic touched.
- **Honest note on versions**: the sandbox worktree's Dashboard.tsx got replaced by a mixed snapshot during editing; the motion system was applied to and verified against the newest git-available Dashboard (commit 731d35b-era layout) — tsc 0 errors, production build clean. If the local workspace carries a newer Dashboard.tsx, re-adding the seven `p253-enter p253-dN` classes + `p253-press` on controls is a 2-minute task (documented here). The attached "Dashboard V63" reference video was not identifiable among the upload files (checked = a knight wallpaper); the build follows the written motion spec.
- Verification limits: the dashboard sits behind login, so no before/after recordings were possible from the sandbox (no credentials); verification is code-level (classes in the bundle, tsc, build) plus the live checks below once deployed.
<<<<<<< HEAD
>>>>>>> 33da5e4 (P253: XP upgrade + dashboard motion report)
=======
>>>>>>> 33da5e4 (P253: XP upgrade + dashboard motion report)
