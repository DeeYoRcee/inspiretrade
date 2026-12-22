/**
 * P220 §4 probe — reproduce the owner's M15→H1 scenario against the EXISTING
 * pure coordinate helpers (timeToLogical / anchorLogical / logicalToTime).
 * PASS ⇒ the math is right and the bug lives in live wiring; FAIL ⇒ math bug.
 */
import { timeToLogical, logicalToTime, anchorLogical } from "../client/src/lib/chart-coords";
import type { Bar } from "../shared/terminal";

const bar = (t: number, c: number): Bar => ({ time: t, open: c, high: c + 1, low: c - 1, close: c } as Bar);

// 6 hours of M15 bars from T0 (24 bars), then H1 bars (6 bars)
const T0 = 1734800400; // arbitrary epoch, aligned to grids
const m15: Bar[] = Array.from({ length: 24 }, (_, i) => bar(T0 + i * 900, 100 + i));
const h1: Bar[] = Array.from({ length: 6 }, (_, i) => bar(T0 + i * 3600, 100 + i * 4));

// trend drawn on M15 from bar 0 to bar 3 (4 candles apart)
const a = { time: T0, price: 100 };
const b = { time: T0 + 3 * 900, price: 103 };

const round = (x: number) => Math.round(x * 1e6) / 1e6;

// on H1: b sits 2700s after T0 → 0.75 bars past T0
const lb0 = anchorLogical(h1, 3600, a.time)!;
const lb1 = anchorLogical(h1, 3600, b.time)!;
console.log("H1 logicals:", round(lb0), round(lb1), "span:", round(lb1 - lb0), "(expected 0.75)");
if (Math.abs(lb1 - lb0 - 0.75) > 1e-9) { console.log("FAIL: H1 span stretched"); process.exit(1); }

// back to M15: anchors must round-trip EXACTLY
const rt0 = logicalToTime(m15, 900, timeToLogical(m15, 900, a.time)!);
const rt1 = logicalToTime(m15, 900, timeToLogical(m15, 900, b.time)!);
console.log("M15 round-trip:", rt0 === a.time ? "exact" : `DRIFT ${rt0 - a.time}`, rt1 === b.time ? "exact" : `DRIFT ${rt1 - b.time}`);
if (rt0 !== a.time || rt1 !== b.time) { console.log("FAIL: M15 round-trip"); process.exit(1); }

// H1→M5→H4→D1 chain: the anchor TIMES must survive every transition
const m5: Bar[] = Array.from({ length: 72 }, (_, i) => bar(T0 + i * 300, 100 + i));
const h4: Bar[] = Array.from({ length: 2 }, (_, i) => bar(T0 + i * 14400, 100 + i));
const d1: Bar[] = [bar(T0, 100), bar(T0 + 86400, 120)];
for (const [name, data, tf] of [["M5", m5, 300], ["H4", h4, 14400], ["D1", d1, 86400]] as const) {
  const l0 = anchorLogical(data, tf, a.time)!;
  const back = logicalToTime(data, tf, l0)!;
  console.log(`${name}: logical=${round(l0)} roundtrip ${back === a.time ? "EXACT" : `drift ${back - a.time}`}`);
  if (back !== a.time) { console.log(`FAIL: ${name} anchor drifted`); process.exit(1); }
}
console.log("PROBE PASS — pure math is timeframe-exact; bug is in live wiring (if any)");
