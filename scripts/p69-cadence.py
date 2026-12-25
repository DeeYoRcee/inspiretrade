#!/usr/bin/env python3
"""P69 — gold-api cadence test (2.5 min, 5s interval; unlimited /price) +
quantitative stats from the Phase 67 recorded-candle harness artifacts."""
import json, time, urllib.request, statistics, collections, re

OUT = "/home/z/my-project/download/p69_probes"

# ---- 1) live cadence test ------------------------------------------------
samples = []
for i in range(30):
    t0 = time.time()
    try:
        with urllib.request.urlopen("https://api.gold-api.com/price/XAU", timeout=10) as r:
            cc = r.headers.get("cache-control", "")
            d = json.loads(r.read().decode())
        samples.append({"i": i, "at": round(t0, 1), "rttMs": round((time.time() - t0) * 1000),
                        "price": d.get("price"), "updatedAt": d.get("updatedAt"),
                        "cc": cc})
    except Exception as e:
        samples.append({"i": i, "err": str(e)[:60]})
    time.sleep(5)

stamps = []
for s in samples:
    if "updatedAt" in s:
        from datetime import datetime, timezone
        e = datetime.fromisoformat(s["updatedAt"].replace("Z", "+00:00")).timestamp()
        stamps.append(e)
changes, intervals, delays = 0, [], []
last_stamp, last_price = None, None
for s in samples:
    if "err" in s: continue
    from datetime import datetime, timezone
    e = datetime.fromisoformat(s["updatedAt"].replace("Z", "+00:00")).timestamp()
    delays.append(round(time.time() - e, 1))
    if last_stamp is not None and e != last_stamp:
        changes += 1
        intervals.append(e - last_stamp)
    last_stamp, last_price = e, s["price"]

cadence = {
    "samples": len(samples), "errors": sum(1 for s in samples if "err" in s),
    "distinctStamps": len(set(stamps)), "priceChanges": changes,
    "stampIntervalSec": {"mean": round(statistics.mean(intervals), 1) if intervals else None,
                          "min": min(intervals) if intervals else None,
                          "max": max(intervals) if intervals else None},
    "providerDelaySec": {"mean": round(statistics.mean(delays), 1), "p50": round(statistics.median(delays), 1),
                          "max": max(delays)},
    "rttMs": {"mean": round(statistics.mean([s["rttMs"] for s in samples if "rttMs" in s]), 0)},
    "cacheControlSeen": sorted({s.get("cc", "") for s in samples if "cc" in s})[:8],
}
print(json.dumps({"cadence": cadence}, indent=2))
json.dump({"cadence": cadence, "samples": samples}, open(f"{OUT}/cadence-now.json", "w"), indent=1)

# ---- 2) P67 recorded-candle stats ----------------------------------------
rows = []
for line in open("/home/z/my-project/download/xauusd_m1_monitor/candles.jsonl"):
    line = line.strip()
    if not line: continue
    try: rows.append(json.loads(line))
    except Exception: continue

lvl_per_min, range_per_min, svals = [], [], []
for c in rows:
    sm = c.get("samples") or []
    distinct = len(set(sm))
    lvl_per_min.append(distinct)
    range_per_min.append(round(c["h"] - c["l"], 3))
    svals.append(c.get("s", len(sm)))

stats = {
    "candles": len(rows),
    "samplesPerCandle": {"mean": round(statistics.mean(svals), 1), "min": min(svals), "max": max(svals)},
    "distinctProviderPricesPerMinute": {"mean": round(statistics.mean(lvl_per_min), 2), "min": min(lvl_per_min), "max": max(lvl_per_min)},
    "distribution": dict(collections.Counter(lvl_per_min)),
    "hLRangeUsd": {"mean": round(statistics.mean(range_per_min), 3), "median": round(statistics.median(range_per_min), 3), "max": max(range_per_min)},
    "minutesWithSinglePrice": sum(1 for x in lvl_per_min if x <= 1),
}
print(json.dumps({"p67_recorded": stats}, indent=2))
json.dump(stats, open(f"{OUT}/p67-candle-stats.json", "w"), indent=1)