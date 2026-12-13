/**
 * P149 — pure helpers for the mechanical LIVE PAYOUT ticker (no React, no
 * side effects — unit-tested in tests/p149-payout-ticker.test.ts and shared
 * by client/src/components/PayoutCounter.tsx).
 *
 * The P148 financial logic is untouched: these helpers ONLY render whatever
 * the authoritative aggregate (withdrawals with status "paid", exactly-once
 * via paidIds, public /api/payout-stats) already serves.
 */

/**
 * The forward roll sequence a digit cell plays from `from` to `to`.
 * Always rolls FORWARD (mechanical odometer carry): 9→0 continues into the
 * next cycle [9, 0] instead of jumping backward; 5→3 spins 5,6,7,8,9,0,1,2,3.
 */
export function rollSequence(from: number, to: number): number[] {
  const f = ((Math.round(from) % 10) + 10) % 10;
  const t = ((Math.round(to) % 10) + 10) % 10;
  const diff = ((t - f) % 10 + 10) % 10;
  return Array.from({ length: diff + 1 }, (_, i) => (f + i) % 10);
}

/**
 * Cents → fixed-slot ticker digits. Integer digits are zero-padded to
 * `minInt` (the airport-board look: every slot always present, so the
 * $0.00 board is full and premium, never a lonely "0"), decimals are
 * always 2 digits. `grouped` carries thousands separators for the
 * accessibility label ("1,234,567.89") while the visible board stays
 * separator-free apart from the comma cells built by buildTickerCells.
 */
export function tickerDigits(cents: number, minInt = 7): { int: string; dec: string; grouped: string } {
  const total = Math.max(0, Math.round(Number(cents) || 0));
  const int = String(Math.floor(total / 100));
  const dec = String(total % 100).padStart(2, "0");
  const padded = int.padStart(minInt, "0");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return { int: padded, dec, grouped: `${grouped}.${dec}` };
}

/**
 * The full cell list for one row of the board: every digit gets a rolling
 * cell; thousands commas and the decimal point are static separator marks
 * between cells (never inside a rolling cell).
 */
export function buildTickerCells(int: string, dec: string): Array<{ ch: string; sep: boolean }> {
  const cells: Array<{ ch: string; sep: boolean }> = [];
  for (let i = 0; i < int.length; i++) {
    cells.push({ ch: int[i], sep: false });
    const rem = int.length - i - 1;
    if (rem > 0 && rem % 3 === 0) cells.push({ ch: ",", sep: true });
  }
  cells.push({ ch: ".", sep: true });
  for (const d of dec) cells.push({ ch: d, sep: false });
  return cells;
}

/** right-align the previous digit array to the new length (growth adds leading zeros) */
export function alignDigits(prev: number[], len: number): number[] {
  if (prev.length === len) return prev;
  if (prev.length > len) return prev.slice(prev.length - len);
  return [...Array(len - prev.length).fill(0), ...prev];
}
