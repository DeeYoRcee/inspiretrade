#!/usr/bin/env python3
"""P88 — server-side candle-integrity fixes (quotes.ts, spot-recorder-core.ts, hist.ts)."""
import re

Q = "api/_src/quotes.ts"
s = open(Q, encoding="utf-8").read()

# ---------------------------------------------------------------------------
# B2 — recordFxLiveBids: bucket was computed ONCE from Date.now() BEFORE the
# loop (fetch-time, not provider time) and could cross a minute boundary,
# mutating a just-closed candle. Fix: provider-stamped bucket computed PER
# WRITE, clamped like the spot recorder, and any resolved bucket older than
# the previous minute is dropped (closed-candle immutability).
# ---------------------------------------------------------------------------
old_sig = """async function recordFxLiveBids(bids: Record<string, number | undefined>): Promise<void> {
  const t = Math.floor(Date.now() / 1000 / 60) * 60;
  const touched: string[] = [];"""
new_sig = """async function recordFxLiveBids(bids: Record<string, number | undefined>, providerTsMs?: number): Promise<void> {
  // P88 — the bucket is resolved PER WRITE (the old pre-loop fetch-time
  // bucket silently folded a boundary-crossing loop into a just-closed
  // minute). A sane TrueFX provider stamp (within MAX_STAMP_SKEW_SEC of the
  // local clock) is the market time and wins; the local clock is the
  // fallback. A resolved bucket older than the PREVIOUS minute can only be
  // a stale buffer replay → dropped (closed-candle immutability).
  const touched: string[] = [];"""
assert s.count(old_sig) == 1
s = s.replace(old_sig, new_sig)

old_loop = """    for (const [code, bidRaw] of Object.entries(bids)) {
      const bid = Number(bidRaw);
      if (!DUKA_MAP[code] || !(bid > 0)) continue;"""
new_loop = """    for (const [code, bidRaw] of Object.entries(bids)) {
      const bid = Number(bidRaw);
      if (!DUKA_MAP[code] || !(bid > 0)) continue;
      const nowSec = Math.floor(Date.now() / 1000);
      const nowBucket = Math.floor(nowSec / 60) * 60;
      let t = nowBucket;
      if (providerTsMs && Number.isFinite(providerTsMs) && providerTsMs > 0) {
        const providerAtSec = Math.floor(providerTsMs / 1000);
        const skewed = Math.abs(nowSec - providerAtSec) <= MAX_STAMP_SKEW_SEC;
        if (skewed) t = Math.floor(Math.min(providerAtSec, nowSec + 5) / 60) * 60;
      }
      if (t < nowBucket - 60) continue; // late print beyond the provider-lag window — drop"""
assert s.count(old_loop) == 1
s = s.replace(old_loop, new_loop)

# pass the provider stamp at every call site (q.ts / t.ts is the TrueFX quote ts)
old_cs = "      void recordFxLiveBids(Object.fromEntries(Object.entries(tfx).map(([c, q]) => [c, q.bid])));"
assert s.count(old_cs) == 1
s = s.replace(old_cs, "      void recordFxLiveBids(Object.fromEntries(Object.entries(tfx).map(([c, q]) => [c, q.bid])), Math.max(...Object.values(tfx).map((q) => q.ts || 0)) || undefined);")
for old_call, new_call in [
    ("      if (t && marketHours(bareCode).open) void recordFxLiveBids({ [bareCode]: t.bid });",
     "      if (t && marketHours(bareCode).open) void recordFxLiveBids({ [bareCode]: t.bid }, t.ts || undefined);"),
    ("          void recordFxLiveBids({ [bareCode]: t.bid });",
     "          void recordFxLiveBids({ [bareCode]: t.bid }, t.ts || undefined);"),
]:
    s = s.replace(old_call, new_call)

# MAX_STAMP_SKEW_SEC import — check what quotes.ts already imports from spot-recorder-core
m = re.search(r"import \{([^}]*)\} from \"\.\./\.\./shared/spot-recorder-core\";", s)
assert m, "spot-recorder-core import not found"
if "MAX_STAMP_SKEW_SEC" not in m.group(1):
    s = s.replace(m.group(0), m.group(0).replace("import {", "import {\n  MAX_STAMP_SKEW_SEC,"))

# ---------------------------------------------------------------------------
# B1 + B4 + B11 — spot-record ingest: transactional fold, h/l band check,
# and CLOSED-CANDLE IMMUTABILITY: clients may only feed the FORMING minute —
# the old path accepted up to 8-day-old candles and blindly overwrote the
# stored close (quote-back) with a last-writer-wins non-transactional update.
# ---------------------------------------------------------------------------
old_filter = """          if (c.o < loBand || c.o > hiBand || c.c < loBand || c.c > hiBand) return false;
          if (!Number.isFinite(c.s) || c.s < 1 || c.s > 60) return false;
          return true;
        });"""
new_filter = """          // P88 — the band now covers H/L too: a candle with o/c in band and
          // a 1e9 wick used to sail straight into the shared store
          if (c.o < loBand || c.o > hiBand || c.c < loBand || c.c > hiBand) return false;
          if (c.h > hiBand || c.l < loBand) return false;
          if (!Number.isFinite(c.s) || c.s < 1 || c.s > 60) return false;
          return true;
        });"""
assert s.count(old_filter) == 1
s = s.replace(old_filter, new_filter)

old_write = """      if (!incoming.length) continue;
      const ref = rtdb().ref(`spotTicks/${code}`);
      const snap = await ref.once("value");
      const existing: Record<string, any> = snap.val() || {};
      const update: Record<string, { o: number; h: number; l: number; c: number; s: number }> = {};
      for (const inc of incoming) {
        const ex = existing[String(inc.t)];
        if (!ex) { update[String(inc.t)] = { o: inc.o, h: inc.h, l: inc.l, c: inc.c, s: inc.s }; accepted += 1; continue; }
        // deterministic merge (mirror of client mergeSpotCandles): the stored
        // candle holds the earlier open, the incoming one the newest close,
        // high/low/samples take the envelope.
        // Phase 18: a PROVIDER bar (s = 0 — genuine Twelve Data minute OHLC)
        // must not be degraded by a 1-2 sample recorded dot: only its envelope
        // expands; with s ≥ 3 the observations are dense enough to take over
        // the close honestly.
        update[String(inc.t)] = Number(ex.s || 0) === 0 && inc.s < 3
          ? { o: Number(ex.o) || inc.o, c: Number(ex.c) || inc.c, h: Math.max(inc.h, Number(ex.h) || inc.h), l: Math.min(inc.l, Number(ex.l) || inc.l), s: Math.max(inc.s, Number(ex.s || 0)) }
          : {
              o: Number(ex.o) || inc.o,
              c: inc.c,
              h: Math.max(inc.h, Number(ex.h) || inc.h),
              l: Math.min(inc.l, Number(ex.l) || inc.l),
              s: Math.max(inc.s, Number(ex.s || 0)),
            };
        accepted += 1;
      }
      if (Object.keys(update).length) await ref.update(update);
    }
    return res.json({ ok: true, accepted });
  }"""
new_write = """      if (!incoming.length) continue;
      // P88 — CLOSED-CANDLE IMMUTABILITY: a client buffer may only feed the
      // FORMING minute. The old path accepted candles up to 8 days old and
      // blind-updated the stored close — a delayed/replayed buffer rewrote
      // candles the server recorder had already finalized (quote-back), and
      // the read-then-update race let two instances erase each other's
      // extremes. Offline history stays the recorder's and backfill's job —
      // those are the controlled correction paths.
      const fresh = incoming.filter((c: any) => c.t >= minuteNow);
      if (!fresh.length) continue;
      for (const inc of any_ = fresh) {
        // per-minute RTDB transaction: concurrent folds merge their envelopes,
        // nobody's write can erase another's high/low/close (same semantics as
        // the server recorder's foldSample). The stored candle holds the
        // earlier open, the incoming one the newest close; a PROVIDER bar
        // (s = 0 — genuine Twelve Data minute OHLC) is not degraded by a
        // 1-2 sample recorded dot: only its envelope expands.
        const tx = await rtdb().ref(`spotTicks/${code}/${inc.t}`).transaction((cur: any) => {
          const exO = Number(cur?.o), exH = Number(cur?.h), exL = Number(cur?.l), exC = Number(cur?.c), exS = Number(cur?.s || 0);
          if (cur && [exO, exH, exL, exC].every(Number.isFinite) && exO > 0) {
            return exS === 0 && inc.s < 3
              ? { o: exO, c: exC, h: Math.max(inc.h, exH), l: Math.min(inc.l, exL), s: Math.max(inc.s, exS) }
              : { o: exO, c: inc.c, h: Math.max(inc.h, exH), l: Math.min(inc.l, exL), s: Math.max(inc.s, exS) };
          }
          return { o: inc.o, h: inc.h, l: inc.l, c: inc.c, s: inc.s };
        });
        if (tx.committed) accepted += 1;
      }
    }
    return res.json({ ok: true, accepted });
  }"""
assert s.count(old_write) == 1
s = s.replace(old_write, new_write)
# tiny helper for the for-of target (kept readable)
s = s.replace("for (const inc of any_ = fresh) {", "for (const inc of fresh) {")

# ---------------------------------------------------------------------------
# B9 — fetchSpot cached fallback: age-check the cached price too, so a frozen
# provider price cannot keep painting the forming bucket during outages.
# ---------------------------------------------------------------------------
old_catch = """  } catch {
    return cached?.price ?? null; // transient error → last known spot
  }
}"""
new_catch = """  } catch {
    // P88 — a transient error may fall back to the cached spot ONLY while the
    // cached value itself is within the freshness window; a frozen provider
    // price must not keep painting the forming bucket
    if (cached && Date.now() - cached.at <= SPOT_MAX_AGE_MS) return cached.price;
    return null;
  }
}"""
assert s.count(old_catch) == 1
s = s.replace(old_catch, new_catch)

# ---------------------------------------------------------------------------
# B6 — stooq payloads reported delaySec: undefined → the staleness chain
# classified a day-old tail as fresh. Report the MEASURED delay.
# ---------------------------------------------------------------------------
old_delay = """    return {
      source: live ? "spot+stooq" : "stooq",
      delayed: !live,
      delaySec: live ? 0 : undefined,"""
new_delay = """    return {
      source: live ? "spot+stooq" : "stooq",
      delayed: !live,
      // P88 — measured staleness (newest bar age): `undefined` read as 0 in
      // the chain's freshness test and let a day-old tail win over a
      // 45-min-delayed but HONEST Yahoo payload
      delaySec: live ? 0 : last ? Math.max(0, Math.floor(Date.now() / 1000) - Number(last.time)) : undefined,"""
assert s.count(old_delay) == 1
s = s.replace(old_delay, new_delay)

# ---------------------------------------------------------------------------
# B10 — the flat close-only FX gate: the 0.9 threshold was unreachable (the
# block only ran for 1m). Run it for every interval with the right threshold.
# ---------------------------------------------------------------------------
old_flat = """    if (DUKA_MAP[bareCode] && interval === "1m" && bars.length > 20) {
      const flat = bars.filter((b) => b.open === b.high && b.high === b.low && b.low === b.close).length;
      if (flat / bars.length >= (interval === "1m" ? 0.25 : 0.9)) {"""
new_flat = """    if (DUKA_MAP[bareCode] && bars.length > 20) {
      const flat = bars.filter((b) => b.open === b.high && b.high === b.low && b.low === b.close).length;
      // 1m: 25% flat = close-only wire data; 5m+: 90% flat (quiet minutes
      // carry real OHLC) — previously the second branch was dead code
      if (flat / bars.length >= (interval === "1m" ? 0.25 : 0.9)) {"""
assert s.count(old_flat) == 1
s = s.replace(old_flat, new_flat)

# ---------------------------------------------------------------------------
# B8 — mergeSpotBars minted a one-tick SYNTHETIC D1 candle from prev-close +
# one spot value. The forming-bar paint stays for intraday only.
# ---------------------------------------------------------------------------
old_merge = "      if (spot != null && mergeSpotBars(capped, spot, si === \"d\" ? \"1d\" : interval === \"5m\" ? \"5m\" : interval)) live = true;"
new_merge = """      // P88 — never synthesize a DAILY candle from two prices: the
      // one-bucket paint is only honest while a bar is FORMING (intraday)
      if (spot != null && si !== "d" && mergeSpotBars(capped, spot, interval === "5m" ? "5m" : interval)) live = true;"""
assert s.count(old_merge) == 1
s = s.replace(old_merge, new_merge)

open(Q, "w", encoding="utf-8").write(s)
print("quotes.ts patched")

# ---------------------------------------------------------------------------
# B3 — spot-recorder-core: bound the provider-stamp retro-window to ONE
# minute. A provider-stamped sample whose own minute closed within the lag
# window is a legitimate late print (the stamp IS the market time); anything
# older is a stale replay and must not rewrite a finished candle.
# ---------------------------------------------------------------------------
C = "shared/spot-recorder-core.ts"
c = open(C, encoding="utf-8").read()
old_b = """  if (minute && bucket < minute.t) return null; // late sample for a finished minute — drop
  return bucket;
}"""
new_b = """  if (minute && bucket < minute.t) return null; // late sample for a finished minute — drop
  // P88 — closed-candle immutability: a stamp may only fold into the FORMING
  // minute or the ONE just-closed minute (gold-api publishes 25–90 s behind;
  // a stamp inside that window is the genuine late print of its own minute).
  // Anything older is a stale/replayed stamp — a finished candle must never
  // be rewritten by it.
  if (bucket < Math.floor(nowSec / 60) * 60 - 60) return null;
  return bucket;
}"""
assert c.count(old_b) == 1
c = c.replace(old_b, new_b)
open(C, "w", encoding="utf-8").write(c)
print("spot-recorder-core.ts patched")

# ---------------------------------------------------------------------------
# B5 — hist readRange: folding 1d→W/M without a completeness gate presented a
# partial week/month as a complete candle. Gate CLOSED buckets on source
# coverage; the FORMING bucket still folds live.
# ---------------------------------------------------------------------------
H = "api/_src/lib/hist.ts"
h = open(H, encoding="utf-8").read()
old_fold = """      const src = await readShards(symbol, agg.src, fromSec, toSec);
      if (!src.bars.length) continue;
      const folded = aggregateBars(src.bars, agg.factorMin) as RawBar[];
      const out = repairOutlierExtremes(folded).bars;"""
new_fold = """      const src = await readShards(symbol, agg.src, fromSec, toSec);
      if (!src.bars.length) continue;
      // P88 — fold completeness: a closed weekly (monthly) candle must fold
      // from ≥4 (≥25) source dailies; a thinner bucket is a PARTIAL candle
      // and is withheld (honest gap) instead of masquerading as complete.
      const nowSec2 = Math.floor(Date.now() / 1000);
      const minCount = agg.factorMin >= 43200 ? 25 : agg.factorMin >= 10080 ? 4 : 0;
      const counts = new Map<number, number>();
      for (const b of src.bars) {
        const key = agg.factorMin >= 10080 ? bucketStart(b.time, agg.factorMin) : Math.floor(b.time / (agg.factorMin * 60)) * (agg.factorMin * 60);
        counts.set(key, (counts.get(key) || 0) + 1);
      }
      const folded = (aggregateBars(src.bars, agg.factorMin) as RawBar[]).filter((b) => {
        const n = counts.get(b.time) || 0;
        if (n >= minCount) return true;
        return b.time + agg.factorMin * 60 > nowSec2; // forming bucket — live fold is correct
      });
      if (!folded.length) continue;
      const out = repairOutlierExtremes(folded).bars;"""
assert h.count(old_fold) == 1
h = h.replace(old_fold, new_fold)
open(H, "w", encoding="utf-8").write(h)
print("hist.ts patched")
