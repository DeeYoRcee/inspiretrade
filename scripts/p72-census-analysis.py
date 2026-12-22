#!/usr/bin/env python3
# P72-B analysis — census integrity + revision check
import json, pathlib, datetime

C = pathlib.Path("/home/z/my-project/download/p72_siftingio/census")
P71 = pathlib.Path("/home/z/my-project/download/p71_siftingio")

bars = []
for p in ["c1-p1", "c1-p2", "c1-p3"]:
    f = C / f"{p}.json"
    if not f.exists(): continue
    d = json.loads(f.read_text())
    page = d.get("data", [])
    cur = d.get("meta", {}).get("next_cursor", "")
    print(f"{p}: {len(page)} bars, next_cursor={cur or 'ABSENT'}")
    bars.extend(page)

print(f"\nTOTAL BARS: {len(bars)}  window: 2026-11-25T00:00Z -> 2026-11-28T00:00Z (3 days, 4320 possible minutes)")

ts = [b["t"] for b in bars]
dup = len(ts) - len(set(ts))
print(f"unique t: {len(set(ts))}  duplicates: {dup}")
print(f"strictly ascending: {all(ts[i] < ts[i+1] for i in range(len(ts)-1))}")
print(f"all epoch-ms aligned to 60000: {all(t % 60000 == 0 for t in ts)}")
fmt = lambda t: datetime.datetime.fromtimestamp(t/1000, datetime.timezone.utc).strftime('%Y-%m-%d %H:%M')
if ts: print(f"first: {fmt(ts[0])}  last: {fmt(ts[-1])}")

# integrity
bad_h, bad_l, bad_rng = [], [], []
for b in bars:
    if not (b["h"] >= b["o"] and b["h"] >= b["c"]): bad_h.append(b)
    if not (b["l"] <= b["o"] and b["l"] <= b["c"]): bad_l.append(b)
    if b["h"] < b["l"]: bad_rng.append(b)
print(f"integrity violations: h<max(o,c)={len(bad_h)}  l>min(o,c)={len(bad_l)}  h<l={len(bad_rng)}")

# gap census
from collections import Counter
gaps = Counter()
missing_micro = []
for i in range(len(ts)-1):
    d = ts[i+1] - ts[i]
    if d == 60000: continue
    n_miss = d // 60000 - 1
    gaps[(d // 60000) if d // 60000 <= 5 else ('big' if d < 6*3600*1000 else ('daily' if d < 30*3600*1000 else 'weekend'))] += 1
    if 1 <= n_miss <= 5: missing_micro.append((fmt(ts[i]), n_miss))
print(f"\nGAP CENSUS (missing-minute buckets): {dict(gaps)}")
if missing_micro: print(f"micro-gaps (1-5 missing min): {len(missing_micro)} -> first 12: {missing_micro[:12]}")
big = [(fmt(ts[i]), fmt(ts[i+1]), (ts[i+1]-ts[i])//3600000) for i in range(len(ts)-1) if ts[i+1]-ts[i] >= 6*3600*1000]
print(f"big gaps (>=6h): {big}")

# flat minutes (o==h==l==c) = no movement recorded
flat = sum(1 for b in bars if b["o"] == b["h"] == b["l"] == b["c"])
zero_v = sum(1 for b in bars if not b.get("v"))
print(f"flat o=h=l=c minutes: {flat}/{len(bars)}  v==0 or absent: {zero_v}/{len(bars)}")
vs = [b.get("v", 0) for b in bars if b.get("v")]
if vs: print(f"v: min={min(vs)} median={sorted(vs)[len(vs)//2]} max={max(vs)}")

# price sanity over 3 days
clos = [b["c"] for b in bars]
print(f"close range: {min(clos)} .. {max(clos)}  (net {clos[-1]-clos[0]:+.2f})")

# revision re-check vs P71 snapshot (same window fetched 2 days earlier)
p71 = json.loads((P71 / "03-hist-commodities-1m.json").read_text())
re2 = json.loads((C / "c2-recheck-20261126-1530.json").read_text())
old = {b["t"]: b for b in p71["data"]}
new = {b["t"]: b for b in re2["data"]}
print(f"\nREVISION CHECK (window 2026-11-26 15:30-16:00Z): P71 bars={len(old)} recheck bars={len(new)}")
diffs = 0
for t in sorted(old):
    if t in new:
        for k in "ohlc":
            if old[t][k] != new[t][k]:
                diffs += 1
                print(f"  REVISED {fmt(t)} {k}: {old[t][k]} -> {new[t][k]}")
    else:
        print(f"  MISSING in recheck: {fmt(t)}")
for t in sorted(new):
    if t not in old: print(f"  NEW bar appeared: {fmt(t)} {new[t]}")
print(f"revised fields: {diffs} -> historical candles {'ARE' if diffs else 'are NOT'} revised after publication")
