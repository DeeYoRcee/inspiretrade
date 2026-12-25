#!/usr/bin/env python3
"""P88 — client-side candle-integrity fixes."""
FV = "shared/feed-validation.ts"
s = open(FV, encoding="utf-8").read()

# C7 + C10 — validateBars: reject FUTURE-dated bars (clock-skew tolerance 5min;
# no provider bar may paint into the future) and normalize NaN volume to 0.
old = """export function validateBars(bars: RawBar[]): ValidateResult {
  const out: RawBar[] = [];
  let invalid = 0;
  let repaired = 0;
  for (const b of bars) {
    const check = checkBar(b);
    if (!check.ok) {
      invalid++;
      continue;
    }
    if (check.repaired) {
      repaired++;
      out.push({
        ...b,
        high: Math.max(b.high, b.open, b.close),
        low: Math.min(b.low, b.open, b.close),
      });
      continue;
    }
    out.push(b);
  }
  return { bars: out, invalid, repaired };
}"""
new = """export function validateBars(bars: RawBar[]): ValidateResult {
  const out: RawBar[] = [];
  let invalid = 0;
  let repaired = 0;
  // P88 — no candle may be dated in the future: a provider row stamped ahead
  // of the wall clock (5 min skew tolerated) is broken metadata, not data.
  const maxTimeSec = Date.now() / 1000 + 300;
  for (const b of bars) {
    if (typeof b?.time === "number" && Number.isFinite(b.time) && b.time > maxTimeSec) {
      invalid++;
      continue;
    }
    const check = checkBar(b);
    if (!check.ok) {
      invalid++;
      continue;
    }
    // P88 — NaN volume must not ride into aggregation (sum(NaN) is NaN)
    const vol = Number(b?.volume);
    const normVol = b?.volume != null && !Number.isFinite(vol) ? 0 : b?.volume;
    if (check.repaired) {
      repaired++;
      out.push({
        ...b,
        high: Math.max(b.high, b.open, b.close),
        low: Math.min(b.low, b.open, b.close),
        volume: normVol,
      });
      continue;
    }
    out.push(normVol === b?.volume ? b : { ...b, volume: normVol });
  }
  return { bars: out, invalid, repaired };
}"""
assert s.count(old) == 1
s = s.replace(old, new)
open(FV, "w", encoding="utf-8").write(s)
print("feed-validation.ts patched")

# C3 — history-loader: replay/backtest history gets the SAME validation as
# the live chart + widest-range-wins dedupe (last-wins kept Yahoo's phantom
# flat duplicate).
HL = "client/src/lib/history-loader.ts"
h = open(HL, encoding="utf-8").read()
old_d = """function dedupeSort(bars: Bar[]): Bar[] {
  const map = new Map<number, Bar>();
  // P63R — drop null/malformed elements: a null entry in a period response
  // crashed exactly like the recurring "reading 'time'" terminal error
  for (const b of bars) {
    if (!b || typeof b.time !== "number" || !Number.isFinite(b.time)) continue;
    map.set(b.time, b);
  }
  return [...map.values()].sort((a, b) => a.time - b.time);
}"""
new_d = """function dedupeSort(bars: Bar[]): Bar[] {
  const map = new Map<number, Bar>();
  // P63R — drop null/malformed elements: a null entry in a period response
  // crashed exactly like the recurring "reading 'time'" terminal error
  // P88 — replay history now runs the same OHLC validation as the live
  // chart (finite positive OHLC, envelope sane) and duplicate timestamps
  // keep the bar with the WIDEST range — last-wins let a provider's phantom
  // flat duplicate (O=H=L=C) overwrite the genuine candle in replays.
  for (const b of bars) {
    if (!b || typeof b.time !== "number" || !Number.isFinite(b.time)) continue;
    const v = [b.open, b.high, b.low, b.close];
    if (!v.every((x) => typeof x === "number" && Number.isFinite(x) && x > 0)) continue;
    if (b.high < Math.max(b.open, b.close) || b.low > Math.min(b.open, b.close) || b.high < b.low) continue;
    const ex = map.get(b.time);
    if (!ex || b.high - b.low > ex.high - ex.low) map.set(b.time, b);
  }
  return [...map.values()].sort((a, b) => a.time - b.time);
}"""
assert h.count(old_d) == 1
h = h.replace(old_d, new_d)
open(HL, "w", encoding="utf-8").write(h)
print("history-loader.ts patched")

MD = "client/src/lib/market-data.ts"
m = open(MD, encoding="utf-8").read()

# C1 — mergeSpotTail bridging fill: maxFill 30 → 0. Flat invented candles
# ("o=h=l=c=prevClose") appeared on the chart and then VANISHED at the next
# 30s store resync — fabrication, exactly what the phase forbids. Gaps stay
# gaps; the live tick paints only its own forming bucket.
old_m = "          const merged = mergeSpotTail(bars, price, sec, 30, providerAt ? providerAt / 1000 : undefined);"
new_m = "          // P88 — maxFill 0: NO bridging filler candles (the invented flat\n" \
      "          // bars vanished again at the next store resync — fabrication).\n" \
      "          const merged = mergeSpotTail(bars, price, sec, 0, providerAt ? providerAt / 1000 : undefined);"
assert m.count(old_m) == 1
m = m.replace(old_m, new_m)

# C6 — index H2/H4 anchor derived from the sliding window's first bar made
# every bucket boundary shift when the window rolled (labels of PAST candles
# changed). Pure UTC epoch floors are deterministic and stable.
old_a = """      const baseSec = TF_SECONDS[agg as Timeframe];
      const targetSec = TF_SECONDS[tf];
      const anchorSec = inst.assetClass === "index" && baseSec && targetSec > baseSec && bars.length
        ? bars[0].time % targetSec
        : undefined;
      bars = aggregateBars(bars, targetSec / 60, anchorSec);"""
new_a = """      const targetSec = TF_SECONDS[tf];
      // P88 — the old session-anchored grid (anchor = first bar of the
      // CURRENT window) re-labelled every historical H2/H4 candle each time
      // the window rolled or DST shifted the open. Pure UTC epoch floors are
      // deterministic: the same history always aggregates to the same buckets.
      void inst;
      bars = aggregateBars(bars, targetSec / 60);"""
assert m.count(old_a) == 1
m = m.replace(old_a, new_a)

# C9 — resync `changed` ignored `open`: an open-only correction mutated the
# shared array in place, then returned WITHOUT notifying — provider state and
# painted chart silently diverged.
old_u = "      if (!prev || prev.close !== b.close || prev.high !== b.high || prev.low !== b.low || prev.volume !== b.volume) changed = true;"
new_u = "      if (!prev || prev.open !== b.open || prev.close !== b.close || prev.high !== b.high || prev.low !== b.low || prev.volume !== b.volume) changed = true;"
assert m.count(old_u) == 1
m = m.replace(old_u, new_u)

# C2 — snapshot paint: a forming candle frozen in a ≤3-min-old snapshot whose
# bucket CLOSED during the refresh gap stayed on screen as a wrong "closed"
# candle forever (the live feed only appends new buckets). Drop the bars that
# closed during the gap — the live feed repaints them within a second.
old_s = "  const snap = snapRead(key);"
assert m.count(old_s) == 1
# snapRead signature + the call both need the tf bucket seconds
old_sig = "function snapRead(key: string): Bar[] | null {"
new_sig = "function snapRead(key: string, tfSec: number): Bar[] | null {"
assert m.count(old_sig) == 1
m = m.replace(old_sig, new_sig)
m = m.replace(old_s, "const snap = snapRead(key, TF_SECONDS[tf]);")
# trim inside snapRead: after schema validation, before return
old_ret = """    for (const b of parsed.bars) {
      if (!b || typeof (b as Bar).time !== "number" || typeof (b as Bar).close !== "number") {
        localStorage.removeItem(SNAP_PREFIX + key);
        return null;
      }
    }
    return parsed.bars as Bar[];"""
new_ret = """    for (const b of parsed.bars) {
      if (!b || typeof (b as Bar).time !== "number" || typeof (b as Bar).close !== "number") {
        localStorage.removeItem(SNAP_PREFIX + key);
        return null;
      }
    }
    // P88 — a bar whose bucket CLOSED while the snapshot sat in storage
    // (closed after `at`, still past by now) carries a stale partial close:
    // drop those instead of painting a wrong "closed" candle. Bars still
    // forming stay (the live feed keeps updating them).
    const at = parsed.at ?? 0;
    const nowSec = Math.floor(Date.now() / 1000);
    const trimmed = (parsed.bars as Bar[]).filter((b) => {
      const closes = b.time + tfSec;
      return !(closes > at && closes <= nowSec);
    });
    return trimmed.length ? trimmed : null;"""
assert m.count(old_ret) == 1
m = m.replace(old_ret, new_ret)

open(MD, "w", encoding="utf-8").write(m)
print("market-data.ts patched")

# C5 — foldPair (cross-source hybrid candles: open from one provider, close
# from another, volume double-counted) → later-wins overwrite, the SAME
# policy the intraday class already uses. Layer order in the callers is
# deepest-source-first / recorded-latest, so later layers legitimately win.
old_fp = """      const foldPair = (a: Bar, b: Bar, t: number): Bar => ({
        time: t,
        open: a.open,
        close: b.close,
        high: Math.max(a.high, b.high),
        low: Math.min(a.low, b.low),
        volume: (a.volume ?? 0) + (b.volume ?? 0),
      });
      const recAgg = aggregateBars(m1, sec / 60) as Bar[];"""
new_fp = """      // P88 — cross-source hybrid candles removed: folding stooq daily into
      // a store daily (open from A, close from B, volumes summed) minted a
      // candle NO provider ever printed. Later layers overwrite (deepest
      // source first → recorded wins), same policy as the intraday class.
      const recAgg = aggregateBars(m1, sec / 60) as Bar[];"""
assert m.count(old_fp) == 1
m = m.replace(old_fp, new_fp)
m = m.replace("          dailyByTime.set(t, ex ? foldPair(ex, b, t) : { ...b, time: t });",
              "          void ex; dailyByTime.set(t, { ...b, time: t }); // P88 later-wins")
m = m.replace("          target.set(t, ex ? foldPair(ex, b, t) : { ...b, time: t });",
              "          void ex; target.set(t, { ...b, time: t }); // P88 later-wins")
open(MD, "w", encoding="utf-8").write(m)
print("foldPair removed")

# C8 — replay resume: the persisted cursor is an ABSOLUTE index into the
# loaded bars array (which already includes the ~300-bar pre-window); adding
# windowOffset again jumped every resume ~300 bars forward.
R = "client/src/hooks/use-replay.ts"
r = open(R, encoding="utf-8").read()
old_c = "      cur = Math.max(0, Math.min(windowOffset + savedCur, res.bars.length - 1));"
new_c = """      // P88 — the saved cursor is an ABSOLUTE index into this same loaded
      // array (it already includes the pre-window): adding windowOffset again
      // made every restore jump ~300 bars and trade from the wrong candle.
      void windowOffset;
      cur = Math.max(0, Math.min(savedCur, res.bars.length - 1));"""
assert r.count(old_c) == 1
r = r.replace(old_c, new_c)
open(R, "w", encoding="utf-8").write(r)
print("use-replay.ts patched")
