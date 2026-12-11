# PHASE 149 — LIVE PAYOUT COUNTER redesigned into a premium MECHANICAL TICKER

**Commit**: `39c1d83` (on `7e70576`) · pushed `7e70576..39c1d83` → GitHub main · **Vercel Production deployed** (live entry chunk `index-CUarzHp_.js`) · tsc 0 · Vite + API builds pass · full suite **1138/1139** (only the long-documented P118 §2c→P119 pin) · P148 suite **10/10** · P149 suite **10/10**.

## Owner's corrections (items 1 & 2) — done and enforced by tests

- **Dashboard**: the "0 / Successful Payouts" row and the "Realtime aggregate of completed withdrawals" subtitle are **removed**.
- **Login**: the "0 / Successful Payouts" text is **removed**.
- Verified live: the deployed bundle contains **zero** occurrences of "Successful Payouts" / "Realtime aggregate"; P149 §9 pins these removals as assertions so they cannot regress. The successful count is still served by the API and used internally to detect real payout deltas; dead i18n keys were removed from en/ru/uz.

## What the redesign is (not a font-size bump)

Every digit is now an **individual dark-metallic rolling cell** (em-sized slot, silver border, inset depth shadow, electric-blue digit glow, mechanical tick nudge):

- **Only changed digits roll** — unchanged cells keep their DOM element (stable keys), so a change animates only the affected cells.
- **Correct odometer carry** — each rolling cell plays `rollSequence(from, to)`: the FORWARD sequence from its previous digit to the new one, so 9→0 rolls forward through the cycle (9,0) exactly like a mechanical counter, and 5→3 spins forward through 6,7,8,9,0,1,2,3. One-shot CSS `@keyframes p149-roll` on a remounted strip (`--p149-to` var) — no continuous JS loops.
- **Count-up** — a FINITE rAF sequence (easeOutCubic) committed in ~90ms mechanical ticks; the final digits settle with a slower 500ms staggered roll; the loop stops when settled (idle JS cost zero).
- **Board layout** — fixed 7 integer slots + 2 decimals with comma cells and a metallic `$`, so the board is full and premium even at **$0,000,000.00** (the current honest production value); values beyond $9,999,999.99 expand the board; the a11y label carries the thousands-grouped value ("$12,854.40 USD").
- **Live effects** — pulsing LED with "LIVE PAYOUTS", a subtle light sweep across the board, per-digit glow + tick on rolling cells, and a temporary **"▲ +$X · Paid Out"** floating note fired ONLY by a real delta between fetches.
- **Performance** — decorative layers are pure CSS and pause via `animation-play-state` when the tab is hidden; the data flow is untouched (same `/api/payout-stats`, 45s shared TTL, 60s visible-only poll) — **animations never trigger requests**.
- **prefers-reduced-motion** — cells render the final digit directly, the count-up jumps to the value, LED/sweep/flash collapse via a CSS media query.

## Placement (unchanged contracts, wide composition)

- **Dashboard**: the ticker is the right column beside Community Stats (wide `380px` column on xl, stacked below on smaller screens; the stats card itself untouched).
- **Login**: compact ticker in the desktop hero (visible without scrolling, does not obstruct the form) + compact strip above the card on mobile (no horizontal overflow at 390px — verified in-browser).

## P148 financial logic — untouched (verified)

Same data source (`withdrawals/{uid}/{id}` with `status === "paid"`), same `publicStats/payouts` exactly-once aggregate with `paidIds` markers, same claim-winner-only increment in the withdrawals flow, same privacy-stripping `publicView`, same endpoint + 30s server cache. Re-pinned by P149 §10 and the full P148 suite.

## Evidence (files in download/)

- `P149_login_desktop.png` — LIVE login page, desktop: mechanical board in the hero, LED, no removed labels.
- `P149_login_mobile.png` — LIVE login page, mobile: compact strip above the form, no overflow.
- `P149_dashboard_panel.png` — Dashboard panel variant at production size (local harness page: the real Dashboard is auth-gated; the harness replays a demo value purely to exercise the animation — production always renders the real aggregate).
- `P149_roll_midroll.png` — frame captured mid-count-up: individual cells rolling between values (the mechanical carry in action).

## Deployment verification (live, 2026-12-11)

- `https://inspiretrade.site/api/payout-stats` → `{"ok":true,"totalPaidUsd":0,"successfulCount":0,...}` — real aggregate, honestly zero (no completed payouts exist yet; exactly-once wiring unchanged and proven by tests).
- Live entry chunk contains the ticker code (`p149-roll`, `p149-cell`, `p149-sweep`, `p149-flash`, the `/api/payout-stats` fetch, `justPaidOut` ×4 = 3 languages + usage) and **zero** occurrences of the removed labels.
- Live CSS contains the `p149-*` mechanical cell styles; the old `p148-od-*` classes are gone.
- In-browser DOM checks on the live login page: 18 digit cells mounted (desktop + mobile instances), LIVE label present, "Successful Payouts" text absent, `scrollWidth == clientWidth` (no mobile overflow).

## Honest limitations

- The real Dashboard placement is behind authentication (no owner credentials in the sandbox): its screenshot comes from a local-only harness rendering the exact production component at production size; the live bundle + Dashboard chunk carry the same component, and the removed-label verification covers both pages.
- Watching a REAL payout roll the board exactly once still requires an actual withdrawal to be marked paid — the wiring is unchanged from P148 (claim-winner-only + `paidIds` marker) and pinned by tests §2/§8/§10.
