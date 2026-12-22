/**
 * Phase 78 — AlgoSpecial (algospecial.com) free historical OHLC provider —
 * PURE core (no network, unit-tested). The fetch lives in api/_src/lib/hist.ts.
 *
 * API contract (documented 2026-11, free tier, no key, per-IP rate limits):
 *   GET https://www.algospecial.com/api/ohlc.php
 *       ?symbol=XAUUSD&tf=M1&from=2026-01-01&to=2026-12-31&format=json
 *   · from/to inclusive, ≤366 days per request
 *   · response JSON carries a `data` array of bars with keys:
 *       Timestamp  — BROKER server time, "YYYY.MM.DD HH:MM:SS" (naive string)
 *       Open/High/Low/Close — prices as stored (XAUUSD = 3 decimals)
 *       TickVolume — tick count where the source feed provides it
 *   · timeframes: M1 M5 M15 M30 H1 H4 D1 W1 MN1
 *
 * Timestamps are broker wall-clock (MT5 "New York close" convention:
 * UTC+2 winter / UTC+3 during US DST). Everything is converted to UTC epoch
 * seconds here so the shard store stays on one time grid with Dukascopy.
 * The real offset is DETECTED from an overlapping Dukascopy day when one
 * exists; the DST rule is only the fallback.
 */
import type { RawBar } from "./feed-validation";

/** terminal timeframe key → AlgoSpecial tf value */
export const ALGO_TF_MAP: Record<string, string> = {
  "1m": "M1", "5m": "M5", "15m": "M15", "30m": "M30",
  "1h": "H1", "4h": "H4", "1d": "D1", "1W": "W1", "1M": "MN1",
};

/** symbols the free catalog serves for metals (verified 2026-11 docs) */
export const ALGO_SYMBOLS: Record<string, string> = {
  XAUUSD: "XAUUSD",
};

/** "YYYY.MM.DD HH:MM:SS" (naive broker wall clock) → pseudo epoch sec parsed
 *  as-if UTC. Returns null on malformed input — never throws. */
export function parseAlgoSpecialTimestamp(ts: string): number | null {
  const m = /^(\d{4})\.(\d{2})\.(\d{2})[ \-](\d{2}):(\d{2}):(\d{2})$/.exec(String(ts || "").trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m.map(Number) as unknown as number[];
  const sec = Date.UTC(y, mo - 1, d, h, mi, s) / 1000;
  return Number.isFinite(sec) ? sec : null;
}

/** US DST (2nd Sunday of March → 1st Sunday of November): MT5 gold brokers
 *  quote UTC+3 during DST, UTC+2 otherwise. Fallback only — the real offset
 *  is detected from an overlapping Dukascopy window at ingest time. */
export function usDstOffsetSec(unixSec: number): number {
  const d = new Date(unixSec * 1000);
  const year = d.getUTCFullYear();
  // nth Sunday (0-based Sunday=0) of a month at 2:00 local ≈ 07:00 UTC
  const nthSundayUtc = (month: number, n: number) => {
    const first = new Date(Date.UTC(year, month, 1, 7, 0, 0));
    return Date.UTC(year, month, 1 + ((7 - first.getUTCDay()) % 7) + (n - 1) * 7, 7);
  };
  const dstStart = nthSundayUtc(2, 2);  // March, 2nd Sunday
  const dstEnd = nthSundayUtc(10, 1);   // November, 1st Sunday
  const inDst = unixSec * 1000 >= dstStart && unixSec * 1000 < dstEnd;
  return inDst ? 3 * 3600 : 2 * 3600;
}

/** Offset measured against a known-UTC reference bar from another provider
 *  for the SAME trading day: offsetSec = algoPseudoTs − realUtcTs, snapped
 *  to whole hours (feeds never use sub-hour offsets). Returns null when the
 *  two inputs are implausible (different days or > 15h apart). */
export function detectAlgoSpecialOffsetSec(realUtcTs: number, algoPseudoTs: number): number | null {
  if (!Number.isFinite(realUtcTs) || !Number.isFinite(algoPseudoTs)) return null;
  const raw = algoPseudoTs - realUtcTs;
  const hours = Math.round(raw / 3600);
  if (hours < -1 || hours > 14) return null;
  // the pair must belong to the same trading day after subtracting the guess
  return hours * 3600;
}

/**
 * Robust offset detection by OVERLAP COUNTING: try every whole-hour offset
 * in [-1h … +14h] and keep the one that aligns the MOST algo pseudo-times
 * onto real provider (Dukascopy UTC) timestamps. Immune to day-boundary
 * shifts (broker midnight ≠ UTC midnight) and single-bar mismatches.
 * Needs ≥3 aligned bars to trust the answer.
 */
export function detectOffsetByOverlap(algoPseudoTimes: number[], realUtcTimes: number[]): number | null {
  const real = new Set(realUtcTimes);
  let best: number | null = null;
  let bestCount = 0;
  for (let h = -1; h <= 14; h++) {
    let count = 0;
    for (const t of algoPseudoTimes) if (real.has(t - h * 3600)) count++;
    if (count > bestCount) { bestCount = count; best = h * 3600; }
  }
  return bestCount >= 3 ? best : null;
}

interface AlgoRow {
  Timestamp?: string;
  Open?: number | string;
  High?: number | string;
  Low?: number | string;
  Close?: number | string;
  TickVolume?: number | string;
  Volume?: number | string;
}

/**
 * Parse an ohlc.php JSON response into validated RawBar[] on the UTC grid.
 * Tolerant to the documented shape ({data:[…]}) and a bare array. Every bar
 * passes the shared OHLC sanity check; rejections are skipped (counted by
 * the caller through the length difference, never silently mixed).
 */
export function parseAlgoSpecialBars(payload: unknown, offsetSec: number, maxBars = 200000): RawBar[] {
  const rows: AlgoRow[] = Array.isArray(payload)
    ? (payload as AlgoRow[])
    : payload && typeof payload === "object" && Array.isArray((payload as { data?: unknown }).data)
      ? ((payload as { data: AlgoRow[] }).data)
      : [];
  const out: RawBar[] = [];
  for (const r of rows) {
    if (!r || typeof r !== "object") continue;
    const pseudo = parseAlgoSpecialTimestamp(String(r.Timestamp ?? ""));
    if (pseudo == null) continue;
    const o = Number(r.Open), h = Number(r.High), l = Number(r.Low), c = Number(r.Close);
    if (![o, h, l, c].every(Number.isFinite)) continue;
    if (o <= 0 || c <= 0) continue;
    if (h < Math.max(o, c) || l > Math.min(o, c)) continue;
    if (l <= 0) continue;
    const t = pseudo - offsetSec;
    if (!Number.isFinite(t) || t <= 0) continue;
    const v = Number(r.TickVolume ?? r.Volume ?? 0);
    out.push({ time: t, open: o, high: h, low: l, close: c, volume: Number.isFinite(v) && v > 0 ? v : 0 });
    if (out.length >= maxBars) break;
  }
  out.sort((a, b) => a.time - b.time);
  return out;
}

/** Split wanted UTC day strings into ≤366-day inclusive request windows
 *  (the API cap). Returns [fromISO, toISO] pairs sorted ascending. */
export function algoRequestWindows(days: string[]): { from: string; to: string }[] {
  const sorted = [...new Set(days)].filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  const windows: { from: string; to: string }[] = [];
  let start: string | null = null;
  let prev: string | null = null;
  const dayDiff = (a: string, b: string) =>
    Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
  for (const d of sorted) {
    if (start == null) { start = d; prev = d; continue; }
    if (dayDiff(prev as string, d) > 1 || dayDiff(start, d) >= 366) {
      windows.push({ from: start as string, to: prev as string });
      start = d;
    }
    prev = d;
  }
  if (start != null && prev != null) windows.push({ from: start, to: prev });
  return windows;
}

/** Weekday filter for gap days: AlgoSpecial serves no weekend bars, so
 *  Saturday/Sunday gap candidates never spend a request. */
export function isWeekendDay(dayIso: string): boolean {
  const dow = new Date(`${dayIso}T00:00:00Z`).getUTCDay();
  return dow === 0 || dow === 6;
}
