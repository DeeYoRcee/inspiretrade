# P152 — LIVE PAYOUT COUNTER: On-Load Zero→Total Intro + owner batch

**Commit**: `4415113` · pushed `547ca05..4415113` → GitHub `main` · **Vercel Production deployed** · tsc **0** · Vite + API builds ✓ · full suite in the clean worktree **1150/1151** (only the long-documented P118 §2c→P119 owner pin) · P152 suite **6/6**.

---

## 1. On-load zero→total intro (the P152 spec)

The first time the counter receives its **real** fetch in a page session, the mechanical digit board rolls `$0.00 → the real lifetime total`:

- **Source**: the existing `GET /api/payout-stats` (shared loader, unchanged — one request per 45s TTL, visible-tab polling, visibility refresh). No example values, no fake events, no endpoint changes.
- **Start value**: zero only AFTER the real total has landed (`loadedRef` gate — a placeholder is never animated; a `$0` backend total simply stays `$0.00`, no forced animation).
- **Duration proportional to digits, ~2–4s**: `dur = clamp(2000, 2000 + digits×180, 4000)` — a 7-slot board (~$15k) sweeps ≈3.3s, wider boards cap at 4s.
- **Easing/motion**: the P149 mechanical odometer is untouched — easeOutCubic rAF committed in 90ms mechanical ticks, only CHANGED digits roll forward with correct 9→0 carry, staggered settle at the end.
- **Exactness**: the final displayed amount equals `Math.round(totalPaidUsd × 100)` — currency formatting, decimals and separators preserved (`Intl.NumberFormat` en-US, 2 decimals).
- **Session scoping**: a module-scope `introPlayed` flag (lives for the whole page session) — client-side remounts (Dashboard ⇄ Terminal navigation) land on the real total **instantly** instead of replaying; a genuine page reload re-evaluates the module and may replay the intro.
- **Live payouts (preserved)**: subsequent updates animate from the **currently displayed** value to the newest authoritative total — never restart from zero, never lose an increment (the delta detection between fetches is byte-identical; several updates during an animation converge to the newest total on the next apply).
- **API error**: the shared loader resolves to the cached data or the shared ZERO fallback — **no fabricated total** (existing P148 behavior, pinned).
- **reduced-motion**: lands on the real total instantly (and marks the intro played).

## 2. Financial data integrity (CRITICAL — verified by tests)

Zero is ONLY the initial visual value of the digit board. The component performs **no writes at all**: no POST/fetch besides `GET /api/payout-stats`, no Firebase access, `paidIds` / `successfulCount` / historical records untouched, withdrawal processing untouched. P148's data-flow pins are re-asserted in `tests/p152-payout-intro.test.ts` §3.

## 3. Owner batch shipped in the same commit

1. **Terminal backgrounds (owner: "terminal backgroundiga qo'shmabsanku")** — the four P150 clips were missing from the THIRD surface: the terminal chart-background picker. Added end-to-end: `InstrumentSettingsPanel` picker options (`video:seamless/lake/queen/moonlight`), `PriceChart.normalizeChartBg` passthrough (a fresh pick could otherwise "become Rain"), and the `CHART_BG_VIDEO` id→src map (an unmapped id would render an EMPTY layer). Same VIP gate as every other clip.
2. **Owner panel diag removed (owner: "endi nega kerak")** — BOTH diag surfaces are gone: the P140 auto-diag banner (state + mount-time `?action=diag` fetch + gate/quota/error JSX) AND the PHASE 98 `ServerDiagCard` (the whole "Diag" tab incl. the 402pay probe — 12.9k chars). Server-side `?action=diag` untouched; `ownerErrorToast` error-code toasts remain the single failure surface. P140 §3 / P141 §4 pins updated to equivalent-intent removal pins.
3. **Video clarity pass (owner: "hamma videolar xira — tiniqlashtirib chiq")** — ALL 12 owner clips re-encoded from their ORIGINAL uploads at 1080p (source-capped), slow preset, no audio (liquid/moonlight balanced at crf 26/27 → every file 0.6–13.5MB). ThemeBackdrop: every video theme plays at **opacity 0.78** (was 0.55) and every veil sheds ~35% darkening alpha — **hue stops (the locked color briefs) unchanged**. The terminal chart background default rides the same pass: `bgOpacity ?? 0.55` → `0.78` (the user's transparency slider still wins). P143-C / P138 §4 pins updated to the equivalent hue/lighter-alpha values.

## 4. Tests

- `tests/p152-payout-intro.test.ts` (NEW, 6 tests): session flag semantics (intro once per session, remounts jump, reload may replay), duration formula + easeOutCubic + `useState(0)` board, live-payout "never restart from zero", no-writes/no-fake + `ZERO` error fallback, the 4 terminal-picker entries + normalize passthrough, the clarity pass (13× `opacity: 0.78`, hue stops), diag removal.
- Updated pins: p140 §3 (diag removal), p141 §4 (banner removal, quota toast kept), p143 C (veil alphas), p138 §4 (opacity defaults), p145 §8 / p147 §2 (from P150), p139 §3 (per-row busy state), p148 §6/§9 (order + easing pins intact). **No assertion weakened** — each replaced pin still enforces its original guarantee in its new form.
- Full suite (clean worktree on `547ca05` + this phase): **1150/1151** — the single failure is the long-documented P118 §2c→P119 owner pin.

## 5. Deployment + live verification

- **Commit/push**: `547ca05..4415113 HEAD -> main` ✓.
- **Vercel Production**: deployed; verified on the live chunks —
  - entry `index-DnnvAqMf.js`: `opacity:.78` ×13, `autoDiag` ×0, the payout fetch + easing present;
  - `TerminalPage-TcwIMl2Z.js`: `video:queen/seamless/moonlight/lake` ×3 each (picker + normalize + map), the "Seamless/Moonlight" labels, `bgOpacity??.78` ×3, `ServerDiagCard` ×0;
  - `AdminPage-DYkOFLs3.js`: `autoDiag` ×0, `action=diag` ×0;
  - all re-encoded clips serve (`/videos/*.mp4` → 206 + bytes).
- **Animation captured live** (mocked `/api/payout-stats` = $15,000 via network-route; the real backend total is currently `$0`, and per spec §6 a `$0` backend correctly stays `$0.00` with no forced animation):
  - `P152_intro_mid_roll.png` — the odometer caught mid-roll (`$0,009,…` climbing);
  - `P152_intro_settled.png` — settled at exactly **$0,015,000.00** (= $15,000.00 on the full 9-slot premium board).

## 6. Remaining limitations

- The real backend total is `$0` today, so the intro's visible effect in production is instant `$0.00` — by design (spec §6). The moment the first real payout is approved, every new visitor sees the roll-up to the real total.
- The terminal chart backgrounds are VIP-gated (unchanged rule — chart backgrounds are part of Premium).
- Video clarity: the clips are served as progressive MP4 (H.264 1080p). Mobile data users on a slow connection may see the backdrop pop in slightly later (the UI itself never waits on it).
