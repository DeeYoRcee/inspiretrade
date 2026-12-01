#!/usr/bin/env python3
"""P90 Part 1 — XAUUSD M1 accuracy: one price convention everywhere."""

M = "client/src/lib/market-data.ts"
s = open(M, encoding="utf-8").read()

# ---------------------------------------------------------------------------
# 1. ticker entry gains a gold-api anchor + sanity counters
# ---------------------------------------------------------------------------
old_e = "    e = { handlers: new Map(), timer: null, inflight: false, fails: 0, lastPrice: 0, lastChangeAt: 0, intervals: [], tailFilled: false };"
new_e = "    e = { handlers: new Map(), timer: null, inflight: false, fails: 0, lastPrice: 0, lastChangeAt: 0, intervals: [], tailFilled: false, lastGaSpot: null as { price: number; at: number } | null, sanityRejects: 0 };"
assert s.count(old_e) == 1
s = s.replace(old_e, new_e)

# find the SpotTickerEntry type and extend it
import re
m = re.search(r"interface SpotTickerEntry[^{]*\{[^}]*\}", s)
if m:
    block = m.group(0)
    if "lastGaSpot" not in block:
        s = s.replace(block, block.rstrip("}") + "  lastGaSpot?: { price: number; at: number } | null;\n  sanityRejects?: number;\n}")

# ---------------------------------------------------------------------------
# 2. gold-api fetch becomes a reusable helper (primary source)
# ---------------------------------------------------------------------------
old_ga = """    const controller = new AbortController();
    const abortTimer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(`https://api.gold-api.com/price/${code}`, { signal: controller.signal });
    clearTimeout(abortTimer);
    if (!res.ok) throw new Error(`gold-api ${res.status}`);
    const data: any = await res.json();
    // P77 — the provider serves float32 artifacts (3565.199951); every use
    // below gets the price rounded to the instrument tick (XAU 0.01, XAG 0.001)
    const tick = code === "XAG" ? 0.001 : 0.01;
    const price = Math.round(Number(data?.price) / tick) * tick;
    // the provider stamps its own price — that stamp is the honest latency
    // number the badge reports (not our poll round-trip)
    const providerAt = Date.parse(data?.updatedAt || "") || 0;
    if (!Number.isFinite(price) || price <= 0) throw new Error("BAD_SPOT");
    applySpotTick(e, code, price, providerAt, "gold-api");
  } catch {"""
new_ga = """    // P90 — gold-api is the PRIMARY tick: it is the SAME convention as the
    // quote panel (execution mids) and the server recorder, so the chart and
    // the panel can never disagree by a provider level gap. Live proof
    // 2026-11-30 16:05 UTC: biquote XAUUSD mid 3640.4 vs gold-api spot 3662.7
    // vs COMEX GC=F 3670.0 — biquote sat $22-30 below BOTH while claiming a
    // fresh stamp; its old primary role minted the tall thin candles and the
    // multi-dollar chart-vs-quote mismatch the owner reported.
    const ga = fetchGoldApiSpot(code);
    if (ga) {
      e.lastGaSpot = { price: ga.price, at: Date.now() };
      applySpotTick(e, code, ga.price, ga.providerAt, "gold-api");
      return;
    }
    // gold-api unreachable → biquote as the FALLBACK, gated by the freshest
    // gold-api anchor (see applySpotTick) so an off-level feed can never fold
    const bi = await fetchBiquoteSpot(code);
    if (bi) {
      applySpotTick(e, code, bi.price, bi.providerAt, "biquote");
      return;
    }
    throw new Error("both spot providers failed");
  } catch {"""
assert s.count(old_ga) == 1
s = s.replace(old_ga, new_ga)

# the helper itself, placed before spotPoll
old_sp = "async function spotPoll(code: string): Promise<void> {"
helper = """/** P90 — gold-api spot fetch extracted from the poll loop so the tail
 *  back-fill gate can reuse the SAME anchor. Null on any failure. */
function fetchGoldApiSpot(code: string): { price: number; providerAt: number } | null {
  const controller = new AbortController();
  const abortTimer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = fetchSyncGoldApi(code, controller.signal);
    clearTimeout(abortTimer);
    if (!res.ok) return null;
    const data: any = JSON.parse(res.text);
    // P77 — float32 artifacts (3565.199951) round to the instrument tick
    const tick = code === "XAG" ? 0.001 : 0.01;
    const price = Math.round(Number(data?.price) / tick) * tick;
    const providerAt = Date.parse(data?.updatedAt || "") || 0;
    if (!Number.isFinite(price) || price <= 0 || !providerAt) return null;
    return { price, providerAt };
  } catch {
    clearTimeout(abortTimer);
    return null;
  }
}

/** gold-api is a plain GET — the tiny sync wrapper keeps the helper readable. */
async function fetchSyncGoldApi(code: string, signal: AbortSignal): Promise<{ ok: boolean; text: string }> {
  const res = await fetch(`https://api.gold-api.com/price/${code}`, { signal });
  return { ok: res.ok, text: await res.text() };
}

async function spotPoll(code: string): Promise<void> {"""
assert s.count(old_sp) == 1
s = s.replace(old_sp, helper)

# ---------------------------------------------------------------------------
# 3. applySpotTick — the cross-source sanity gate BEFORE record/dispatch
# ---------------------------------------------------------------------------
old_apply = """  logSourceSwitch(code, e.lastSource, source, e.lastPrice ? price - e.lastPrice : 0);
  e.lastSource = source;"""
new_apply = """  // P90 — CROSS-SOURCE SANITY GATE: a fallback tick is only accepted while
  // it sits within 0.5% of the freshest gold-api anchor. biquote's live
  // off-level episodes ($22-30 on XAUUSD) must never reach a candle, the
  // current-price line or the recorder — rejected ticks are counted for the
  // diagnostics chip. With NO fresh anchor (gold-api down) the fallback rides
  // ungated: a consistent-level fallback beats a frozen chart.
  if (source === "biquote" && e.lastGaSpot && Date.now() - e.lastGaSpot.at <= 120_000) {
    const dev = Math.abs(price - e.lastGaSpot.price) / e.lastGaSpot.price;
    if (dev > 0.005) {
      e.sanityRejects = (e.sanityRejects || 0) + 1;
      if (e.sanityRejects === 1 || e.sanityRejects % 25 === 0) {
        console.info(`[spot-feed] ${code}: biquote tick ${price} rejected — ${ (dev * 100).toFixed(2) }% off the gold-api anchor ${e.lastGaSpot.price} (rejects: ${e.sanityRejects})`);
      }
      return false;
    }
  }
  logSourceSwitch(code, e.lastSource, source, e.lastPrice ? price - e.lastPrice : 0);
  e.lastSource = source;"""
assert s.count(old_apply) == 1
s = s.replace(old_apply, new_apply)

# ---------------------------------------------------------------------------
# 4. tail back-fill gate — biquote history may only fold at a consistent level
# ---------------------------------------------------------------------------
old_bf = """    const rows: any[] = await res.json();
    if (!Array.isArray(rows) || !rows.length) return;
    const chronological = [...rows].reverse(); // newest → oldest served"""
new_bf = """    const rows: any[] = await res.json();
    if (!Array.isArray(rows) || !rows.length) return;
    // P90 — LEVEL GATE: biquote history folds only when its newest tick sits
    // within 0.5% of the live gold-api spot. An off-level biquote episode
    // back-filling 1000 minutes at a $25-wrong level poisoned whole chart
    // segments (the owner's flat bands + tall wicks) — refuse and keep the
    // recorded store instead.
    try {
      const anchor = fetchGoldApiSpot(code);
      const newest = Number(rows[0]?.mid ?? rows[0]?.last);
      if (anchor && Number.isFinite(newest) && Math.abs(newest - anchor.price) / anchor.price > 0.005) {
        console.info(`[spot-feed] ${code}: biquote history back-fill REFUSED — newest ${newest} is ${(((newest - anchor.price) / anchor.price) * 100).toFixed(2)}% off gold-api ${anchor.price}`);
        return;
      }
    } catch { /* anchor unavailable — the recorded store still guards buckets */ }
    const chronological = [...rows].reverse(); // newest → oldest served"""
assert s.count(old_bf) == 1
s = s.replace(old_bf, new_bf)

# ---------------------------------------------------------------------------
# 5. diagnostics getters + chip source truth
# ---------------------------------------------------------------------------
old_meas = """/** Measured mean interval (s) between DISTINCT provider prices — null until
 *  at least two different prices were observed this session. */"""
new_meas = """/** P90 — the ticker's ACTIVE provider (the chip must never hardcode one). */
export function spotActiveSource(code: string): string | null {
  return spotTicker.get(code)?.lastSource ?? null;
}

/** P90 — rejected off-convention fallback ticks this session (diagnostics). */
export function spotSanityRejects(code: string): number {
  return spotTicker.get(code)?.sanityRejects ?? 0;
}

/** Measured mean interval (s) between DISTINCT provider prices — null until
 *  at least two different prices were observed this session. */"""
assert s.count(old_meas) == 1
s = s.replace(old_meas, new_meas)

open(M, "w", encoding="utf-8").write(s)
print("market-data.ts: priority swap + gates + getters")
