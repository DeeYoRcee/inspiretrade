#!/usr/bin/env python3
"""P73-D analysis — Capital.com candles integrity + basis + depth, from saved JSONs."""
import json, pathlib, datetime, glob

OUT = pathlib.Path("/home/z/my-project/download/p73_capitalcom")
u = lambda s: s  # snapshotTimeUTC is ISO-ish string already

def bars(fn):
    try:
        d = json.loads(open(fn).read())
        return d.get("prices", []), d
    except Exception as e:
        return None, str(e)

def to_ts(p):
    s = p.get("snapshotTimeUTC")
    return datetime.datetime.fromisoformat(s).replace(tzinfo=datetime.timezone.utc).timestamp() if s else None

print("== per-resolution table ==")
rows = []
for res in ("MINUTE","MINUTE_5","MINUTE_15","MINUTE_30","HOUR","HOUR_4","DAY","WEEK","MONTH"):
    fn = OUT / f"05-prices-{res}.json"
    if not fn.exists(): continue
    bs, err = bars(fn)
    if bs is None: print(f"{res}: PARSE FAIL {err}"); continue
    ts = [to_ts(b) for b in bs]
    ok_ts = all(t % 60 == 0 for t in ts) if ts else True
    dup = len(ts) - len(set(ts)) if ts else 0
    asc = all(ts[i] < ts[i+1] for i in range(len(ts)-1)) if ts else True
    viol = 0
    for b in bs:
        o, c = b["openPrice"]["bid"], b["closePrice"]["bid"]
        h, l = b["highPrice"]["bid"], b["lowPrice"]["bid"]
        if not (h >= max(o, c) and l <= min(o, c) and h >= l): viol += 1
    fmt = lambda s: (s or "")[:16]
    newest = fmt(bs[-1]["snapshotTimeUTC"]) if bs else "-"
    oldest = fmt(bs[0]["snapshotTimeUTC"]) if bs else "-"
    rows.append((res, len(bs), oldest, newest, dup, asc, ok_ts, viol))
    print(f"{res:9} n={len(bs):5} {oldest} -> {newest} dup={dup} asc={asc} min-aligned={ok_ts} integrity_viol={viol}")

print("\n== incomplete current candle ==")
for res in ("MINUTE", "HOUR", "DAY"):
    fn = OUT / f"05-prices-{res}.json"
    if not fn.exists(): continue
    bs, _ = bars(fn)
    if not bs: continue
    last = bs[-1]
    print(f"{res}: newest snapshotTimeUTC={last['snapshotTimeUTC']} (compare with server time / session time)")

print("\n== depth probe ==")
for n in ("d1-max50","d1-max500","d-depth-m7","d-depth-m30","d-depth-h30","d-depth-h180","d-depth-d180","d-depth-d400"):
    fn = OUT / f"{n}.json"
    if not fn.exists(): continue
    bs, err = bars(fn)
    if bs is None:
        body = open(fn).read()[:180]
        print(f"{n}: HTTP err body {body}")
        continue
    if not bs:
        print(f"{n}: EMPTY or error: {str(err)[:180]}")
        continue
    print(f"{n}: n={len(bs)} {bs[0]['snapshotTimeUTC'][:16]} -> {bs[-1]['snapshotTimeUTC'][:16]}")

print("\n== basis check: last candle close-bid vs last snapshot bid ==")
import os
snap = None
for i in range(10, 0, -1):
    fn = OUT / f"04-snap-{i}.json"
    if fn.exists():
        d = json.load(open(fn)); md = d.get("markets", [{}])[0]
        snap = (md.get("snapshotTimeUTC"), md.get("bid"), md.get("offer") or md.get("ask")); break
fn = OUT / "05-prices-MINUTE.json"
if fn.exists() and snap:
    bs, _ = bars(fn)
    if bs:
        last = bs[-1]
        print("snapshot:", snap)
        print("last M1 candle:", last["snapshotTimeUTC"], "close bid:", last["closePrice"]["bid"],
              "close ask:", last["closePrice"]["ask"])
        print("mid-basis: snapshot mid vs candle mid (see numbers above)")
