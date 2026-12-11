# P156 — Trader DNA: personal trading behavior analytics

**Commit**: `2af1735` (with P155 in the same push) · GitHub `main` · **Vercel Production deployed** · tsc **0** · full suite **1176/1177** (only the long-documented P118 owner pin) · `tests/p156-trader-dna.test.ts` **8/8** with hand-derived score fixtures · live bundle verified (`ProfilePage-*.js` carries "Trader DNA", "DNA score", "Not enough data", "Personal insights").

## 1. What was built

`client/src/lib/trader-dna.ts` — a pure, dependency-free analytics engine (unit-tested under node --test, memoized in the UI) — and `client/src/components/profile/TraderDna.tsx`, mounted on the Profile page below the profile card. It analyzes the journal's REAL trade records (`useTrades` — the react-query cache, so **zero extra Firebase reads**) and never invents data: every dimension is gated, and "Not enough data" renders until the gate passes.

## 2. Data integrity (spec §5)

- **Source of truth**: journal `profit` = REALIZED PnL of a completed trade. Unrealized PnL does not exist in journal records and is never simulated; the stats block reports realized net only.
- **Completed vs incomplete**: a completed trade has an exit price > 0 and a finite profit. Open/incomplete records are counted and displayed ("N open/incomplete excluded") but excluded from every completed-trade metric.
- **Dedupe**: by record id AND by intrinsic identity (`symbol|side|entry|exit|open-minute|pnl`) — CSV re-imports and double-syncs cannot double-count. Duplicates are reported in the sample line.
- **Sources**: classification rides the existing `tradeSource()` semantics — `prop` (server-synced) / `external` (broker) / `manual` (default for legacy rows) — with the same filter choices as the journal.
- **Count vs positions**: one journal record = one closed position result; prop partial closes each arrive as their own record (documented, not merged).
- **Missing/invalid**: records without a valid timestamp or finite profit are skipped (never invented); trades without exit timestamps are excluded from hold-time metrics (the Position gate requires ≥60% timestamp coverage).
- **Sessions**: fixed UTC open-time windows — Asia 22:00–06:59, London 07:00–12:59, New York 13:00–21:59 (the same fixed-window concept as the server's `hist-sessions.ts`).
- **Immutability**: pinned by a test — the engine never mutates the caller's records.

## 3. Formulas (printed on every dimension card's hover)

Gate for all trade-count gates: ≥10 completed trades; Consistency additionally needs ≥5 active days.

| Dimension | Formula (0–100) |
|---|---|
| Risk Discipline | 45% × SL-recorded share + 35% × position-size consistency (1 − CV of lots; only when ≥60% of trades carry lots) + 20% × (1 − worst loss streak / trades) |
| Trading Consistency | 50% × profitable-day share + 50% × day-PnL stability 1/(1 + CV of daily net) |
| Patience | 100·ln(1 + median minutes between consecutive entries)/ln(181), capped, × 0.85 penalty when >6 trades/active day |
| Win/Loss Balance | 50% × PF score (50 + 50·ln PF/ln 3; PF 1 → 50, PF 3 → 100) + 50% × win rate × 125 |
| Session Performance | trade-count-weighted win rate across Asia/London/New York ± 20 × (profitable-session share − ½) |
| Position Management | 40% × TP-recorded share + 30% × SL&TP-both share + 30% × holding-time consistency (1 − CV), gated on timestamp coverage |

**Overall DNA** = mean of the scored dimensions, rendered only when ≥4 dimensions are sufficient. Strongest / weakest dimension, a rule-based style summary (scalping/intraday/swing by median hold + trades/day + strongest session), sample size, duplicates, analysis period and a last-updated timestamp are all shown.

## 4. Personal insights — every line backed by a calculation

- Best session by net (≥8 trades in it): cites trades, win rate and average net vs overall average.
- Avg win vs avg loss asymmetry (fires at ≥1.3× or ≤0.77×, ≥3 losses): cites the dollar figures and the percentage.
- Revenge-gap check (≥8 gaps each side): fires only when the median post-loss entry gap is ≥25% shorter than the post-win gap.
- Profit factor verdict with the exact value and the gross win/loss dollars.
- SL-usage share; most profitable weekday (≥8 trades that weekday).

No motivational or psychological claims beyond these rules.

## 5. UI / performance

Dark fintech design with electric-blue accents: animated custom SVG radar (spring scale-in, per-dimension score dots — no chart dependency added), animated score count-ups, per-dimension progress bars, strongest/weakest call-outs, insight list, sample/period/footer, an animated "Not enough data" empty state, 7/30/90/All + Prop/External/Manual filters. Responsive two-column → single-column on mobile. Performance: the engine is O(n log n), memoized on (trades, window, source) via `useMemo`; the trades come from the existing react-query cache — no recalculation loops, no new reads; `prefers-reduced-motion` disables the animations.

## 6. Test results (tests/p156-trader-dna.test.ts — 8/8)

Hand-derived fixture: 12 completed prop trades (7 wins +10, 5 losses −5, London-only, 6 active days × 2, 60-min holds, SL+TP everywhere, worst streak 1) → Risk **98**, Consistency **78**, Patience **79**, Balance **85** (PF 2.8, WR 58.3%), Sessions **55**, Position **100**, Overall **83**; stats netPnl 45, avgWin 10, avgLoss 5, PF 2.8, median hold 60 min, 2 trades/active day, best session London. Verified: zero trades → all gates fail, overall null, zero insights; one trade → insufficient; duplicates ignored (intrinsic key) with scores identical to the clean fixture; incomplete trades excluded and reported; prop/manual source filters; 30-day window excludes a 40-day-old trade; missing exit timestamps disable Position scoring honestly; engine purity (input snapshot unchanged).

## 7. Deployment & honest limitations

- Pushed to `main` (`2af1735`), Vercel Production deployed; the live `ProfilePage-*.js` chunk carries the feature (verified by content).
- The Trader DNA section lives on the authenticated Profile page — visual confirmation with real account data needs a signed-in session (not available in this sandbox); the engine is fully covered by the hand-derived fixtures above, and the live chunk content check confirms deployment.
- Insight thresholds (1.3/0.77 asymmetry, 25% revenge gap, ≥8-sample floors) are transparent, documented rules — they bound every claim the section can make.
