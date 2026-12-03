/**
 * P90.5 — pure time↔logical coordinate math for the terminal charts,
 * extracted from PriceChart so the drawing-anchor fix is unit-testable.
 * Symmetric by design: logicalToTime(timeToLogical(x)) round-trips, including
 * INSIDE gaps (the metals M1 store deliberately keeps gap minutes) and past
 * both ends of the loaded series (extrapolation, never null for finite
 * inputs).
 */
import type { Bar } from "@shared/terminal";

/** binary search: last bar whose time <= ts (non-strict, clamps to edges) */
export function findBarIndex(data: Bar[], ts: number): number | null {
  return findBarIndexOpt(data, ts, false, 0);
}

/**
 * Binary search: last bar whose time <= ts. `strict` mode (PHASE 65 §1) is
 * for HISTORICAL MARKERS: a trade outside the loaded range (older than the
 * first bar, or newer than one bar past the newest) returns null instead of
 * being clamped to the edge — a clamped marker renders at a FALSE historical
 * position (bar 0 / last bar) and appears to "drift" as new bars arrive or
 * history loads. Strict markers are skipped until the range covers them
 * (applyMarkers re-runs on history growth and on every appended live bar),
 * never mispositioned.
 */
export function findBarIndexOpt(data: Bar[], ts: number, strict: boolean, tfSec: number): number | null {
  if (!data.length) return null;
  let lo = 0;
  let hi = data.length - 1;
  if (ts < data[0].time) return strict ? null : 0;
  if (ts >= data[hi].time) {
    // one bar of tolerance covers a still-open live candle forming "now";
    // anything beyond that would be a false anchor
    if (strict && tfSec > 0 && ts > data[hi].time + 1.5 * tfSec) return null;
    return hi;
  }
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (data[mid].time === ts) return mid;
    if (data[mid].time < ts) lo = mid + 1;
    else hi = mid - 1;
  }
  return Math.max(0, hi);
}

/**
 * Piecewise-linear time ↔ logical mapping through the knots
 * (i, data[i].time): inside a GAP between two bars the position interpolates
 * across the REAL time span of that gap (not tfSec), and past the ends it
 * extrapolates along the adjacent segment's slope.
 *
 * WHY (P90.5): a drawing drawn over a gap gets its anchor from
 * logicalToTime — a time that matches NO bar. The old timeToLogical then
 * computed idx + (time - data[idx].time) / tfSec across the gap, placing the
 * anchor ~10 bars away (drawings "jumped" or vanished on metals M1, where
 * the recorded store keeps every weekend/no-tick gap). These two functions
 * are exact inverses now, so draw → redraw round-trips stably.
 */

/** bar-index space position for an epoch time (exact inverse of
 *  logicalToTime; interpolates inside gaps, extrapolates past the ends) */
export function timeToLogical(data: Bar[], tfSec: number, time: number): number | null {
  if (!data.length || !tfSec) return null;
  const last = data.length - 1;
  if (last === 0) return (time - data[0].time) / tfSec;
  if (time <= data[0].time) {
    // extrapolate left along the first segment's slope
    const slope = (data[1].time - data[0].time) || tfSec;
    return (time - data[0].time) / slope;
  }
  if (time >= data[last].time) {
    // extrapolate right along the last segment's slope
    const slope = (data[last].time - data[last - 1].time) || tfSec;
    return last + (time - data[last].time) / slope;
  }
  // binary search the bracketing bars: data[lo].time <= time < data[hi].time
  let lo = 0, hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (data[mid].time <= time) lo = mid; else hi = mid;
  }
  const span = data[hi].time - data[lo].time;
  return lo + (span ? (time - data[lo].time) / span : 0);
}

/** P99.8 — logical position for a DRAWING anchor with left-edge pinning.
 *
 * The "stretched trendline" bug: a drawing anchored in an era the CURRENT
 * timeframe's series does not cover (a TF whose deep history has not
 * backfilled yet, a failed/empty hist fetch, a short Yahoo range) fell into
 * timeToLogical's left EXTRAPOLATION — the anchor got a far off-pane
 * coordinate and the trendline stretched across the whole canvas. Anchors
 * older than the loaded series now PIN to index 0 instead; because anchors
 * are stored in market time, the pin is temporary — the drawing jumps to its
 * true position the moment the history loads. The 0.5·tfSec tolerance keeps
 * genuinely adjacent anchors exact. */
export function anchorLogical(data: Bar[], tfSec: number, time: number): number | null {
  if (!data.length || !tfSec) return null;
  if (time < data[0].time - 0.5 * tfSec) return 0;
  return timeToLogical(data, tfSec, time);
}

/** epoch time for a bar-index space position (exact inverse of timeToLogical;
 *  interpolates across real gap spans, extrapolates along the end slopes) */
export function logicalToTime(data: Bar[], tfSec: number, logical: number): number | null {
  if (!data.length || !tfSec) return null;
  const last = data.length - 1;
  if (last === 0) return data[0].time + logical * tfSec;
  if (logical <= 0) {
    const slope = (data[1].time - data[0].time) || tfSec;
    return data[0].time + logical * slope;
  }
  if (logical >= last) {
    const slope = (data[last].time - data[last - 1].time) || tfSec;
    return data[last].time + (logical - last) * slope;
  }
  const i = Math.floor(logical);
  const span = data[i + 1].time - data[i].time;
  return data[i].time + (logical - i) * span;
}
