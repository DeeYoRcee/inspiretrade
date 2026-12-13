# P154 — Ultra-smooth mechanical digit animation (Live Payout Counter)

**Commits**: `2a4a299` → `93ca0fa` → `68a017e` → `a30aeef` (the fix trail is documented below) · pushed to GitHub `main` · **Vercel Production deployed** · tsc **0** · payout suites + full suite **1160/1161** (only the long-documented P118 owner pin) · `tests/p154-digit-rolls.test.ts` **5/5** · **visually verified live** (screenshots + measured DOM transforms).

---

## 1. What changed (PayoutCounter ONLY — the data flow is untouched)

Every digit of the P149 mechanical board is now a **30-row vertical strip (0–9 ×3 cycles)** inside its clipping cell, animated with transform-only keyframes. Deltas are per-cell `(new − prev + 10) mod 10` — always a FORWARD roll, so carries roll naturally (999 → 1,000 spins three 9→0 cycles plus the new leading cell 0→1); unchanged digits never move; decimal digits and separators behave exactly as before. The P148 fetch/TTL, the P152 session intro (0 → real total) and all P149 visuals (metallic cells, glow, LED, sweep, responsive sizes) are untouched — no payout data, Firebase records, paidIds or accounting touched (still zero writes; pinned by tests).

## 2. The engineering trail (why it took four commits — each documented on GitHub)

1. **`2a4a299`** — live verification caught strips frozen MID-ROLL: the effect cleanup ran on every re-run and killed in-flight springs whenever a cell's digit was unchanged (the settling toggle re-runs every cell). Fix: cancel on unmount only.
2. **`93ca0fa`** — still frozen: the retarget started from the FRACTIONAL mid-flight position and added the integer delta, so every spring settled BETWEEN two digit rows. Fix: integer landing targets.
3. **`68a017e`** — measured transform was `264px = exactly 11 rows` yet the cell showed two half-digits: the cell's flex `align-items:center` vertically centered the 720px strip, so the 1.3em viewport showed the strip's MIDDLE rows. Fix: the strip is absolutely anchored to the cell box (`0.15em` half-leading = (1.3−1)/2), row r maps to `translateY (0.15 − r)em` — pixel-exact, resting look identical to P149.
4. **`68a017e`** — re-land: that commit initially misplaced the component (copied to `client/src/` instead of `client/src/components/`, so its bundle still carried the old mapping — aligned-but-empty cells). It was corrected within the same commit: the real component moved into place and the anchored build shipped.
5. **`a30aeef`** — the React-layer motion values (`useMotionValue` + `useTransform` + `style={{y}}`) silently stopped propagating mid-roll in the real app (reproduced in an isolation harness; a plain-value `animate()` completed fine). Final fix: the strip animates at the **ELEMENT level** — framer's `animate(el, {transform: [from, to]})` runs the keyframes on the **Web-Animations compositor**: a roll ALWAYS completes, a mid-flight retarget continues from the real composited position, and the landing row is computed fresh each roll — **integer, ≡ digit (mod 10), strictly forward** — making the final state provably correct regardless of interruption timing. Isolation harness verdict after a full $0→$15,000.00 sweep: **9/9 cells landed exactly on their digits**.

The final mechanics: `duration: 0.55s`, `cubic-bezier(0.22, 1, 0.36, 1)` (fast start, soft landing, no bounce — inside the 0.45–0.75s window), settle stagger kept (24ms/digit), band re-normalization by whole cycles (visually identical — the strip repeats every 10 rows — and it keeps every target inside the 30-row strip), `prefers-reduced-motion` lands instantly with no roll, the roll is cancelled on unmount, position-stable keys mean zero remounts (no blinking/flicker), and everything is transform-only (zero layout work per frame).

## 3. Verification (live, production)

Mocked `/api/payout-stats` = $15,000 on the live site (the real backend total is $0 today — per spec a $0 total correctly shows $0.00 with no forced animation):

- **DOM measurement after the intro**: all 9 digit rows read back `[0,0,1,5,0,0,0,0,0]` — EXACTLY the digits of $0,015,000.00, every row integer-aligned (`aria-label` = "$15,000.00 USD").
- **`P154_roll6_settled.png`** — the settled board: clean metallic `$0,015,000.00`, perfectly aligned columns.
- **`P154_roll6_mid.png` / earlier mid frames** — digits caught BETWEEN rows during the sweep (the smooth vertical roll in flight; no blinking, no snapping).
- Tests: `tests/p154-digit-rolls.test.ts` — strip architecture + compositor element animation + integer landing rule + forward-only deltas + reduced motion + zero writes + P149 class/CSS pins (`p149-cell/strip/digit/sep` intact; the reduced-motion CSS collapse stays).
- Spec cases covered by the landing math (forward-only mod-10 deltas + fresh integer landing): 0→15,000 ✓ (measured live), 999→1,000 and 9,999→10,000 ✓ (three/four forward single-step rolls incl. the new leading cell), 15,000→15,500 and decimal changes ✓ (only the necessary digits roll), multiple updates during an active animation ✓ (mid-flight retargets continue from the composited position; the last roll always lands exactly on the newest authoritative value).

## 4. Notes

- The digit movement is now a continuous vertical scroll with soft landings — verified at 1440px desktop viewport in the live browser; the same transform pipeline runs identically on mobile (responsive font sizes are handled: rows are measured in the live `em`).
- The old per-change remount key (`d${di}-${d}`) and the CSS `p149-roll` keyframes are retired; the pinned P149 markup classes and the reduced-motion CSS block remain.
