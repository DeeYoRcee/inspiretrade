#!/usr/bin/env python3
# P71 analysis — compare SiftingIO 1m bars vs Phase 70 recorded minutes.
import json, pathlib, datetime

OUT = pathlib.Path("/home/z/my-project/download/p71_siftingio")
P70 = pathlib.Path("/home/z/my-project/download/p70_ohlc")

def load(p):
    return json.loads(p.read_text())

# --- rate-limit headers from successful responses ---
hdr = (OUT / "01-last-trade-commodities.headers").read_text()
keep = [l.strip() for l in hdr.splitlines()
        if any(k in l.lower() for k in ("x-ratelimit", "retry-after", "x-quota", "x-plan", "x-subscription"))]
print("== RATE-LIMIT HEADERS (01) ==")
for l in keep: print(" ", l)
hdr3 = (OUT / "03-hist-commodities-1m.headers").read_text()
keep3 = [l.strip() for l in hdr3.splitlines()
         if any(k in l.lower() for k in ("x-ratelimit", "retry-after"))]
print("== RATE-LIMIT HEADERS (03) ==")
for l in keep3: print(" ", l)

# --- live trade ---
t1 = load(OUT / "01-last-trade-commodities.json")
print("\n== LIVE LAST TRADE commodities/XAUUSD ==")
print(" raw:", json.dumps(t1))
if isinstance(t1.get("t"), (int, float)):
    print(" time UTC:", datetime.datetime.fromtimestamp(t1["t"]/1000, datetime.timezone.utc).isoformat())

# --- recorded side ---
sel = load(P70 / "selection.json")
rec = {m["t"]: m["recorded"] for m in sel["minutes"]}
print(f"\n== RECORDED P70 MINUTES: {len(rec)} ({sel['minutes'][0]['utc']} .. {sel['minutes'][-1]['utc']}) ==")

def cmp_bars(fname, label):
    resp = load(OUT / fname)
    bars = resp.get("data", [])
    print(f"\n== {label}: {len(bars)} bars in 15:30-16:00 window ==")
    if not bars:
        print(" EMPTY data — pair known but no bars in window")
        return
    print(" meta:", json.dumps(resp.get("meta", {}))[:300])
    idx = {b["t"]//1000: b for b in bars}
    n_cmp = 0; diffs = {"o": [], "h": [], "l": [], "c": []}
    print(f" {'minute':<20}{'rec o/h/l/c':>28}{'sifting o/h/l/c':>30}{'maxdiff':>9}")
    for t in sorted(rec):
        r = rec[t]
        ts = datetime.datetime.fromtimestamp(t, datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M")
        if t in idx:
            b = idx[t]; n_cmp += 1
            d = {k: abs(b[k] - r[k]) for k in "ohlc"}
            for k in "ohlc": diffs[k].append(d[k])
            md = max(d.values())
            print(f" {ts:<20}{r['o']:.3f}/{r['h']:.3f}/{r['l']:.3f}/{r['c']:.3f}:>{28-len(f'{r[chr(111)]:.3f}/{r[chr(104)]:.3f}/{r[chr(108)]:.3f}/{r[chr(99)]:.3f}')}{'':<1}"
                  f" {b['o']:.3f}/{b['h']:.3f}/{b['l']:.3f}/{b['c']:.3f}  {md:8.4f}")
        else:
            print(f" {ts:<20}  — NO SIFTING BAR for this minute —")
    if diffs["o"]:
        print(f" compared: {n_cmp}/10; mean|Δo|={sum(diffs['o'])/len(diffs['o']):.4f} "
              f"mean|Δh|={sum(diffs['h'])/len(diffs['h']):.4f} mean|Δl|={sum(diffs['l'])/len(diffs['l']):.4f} "
              f"mean|Δc|={sum(diffs['c'])/len(diffs['c']):.4f}")
        finer_h = sum(1 for t in sorted(rec) if t in idx and idx[t]["h"] > rec[t]["h"] + 1e-6)
        finer_l = sum(1 for t in sorted(rec) if t in idx and idx[t]["l"] < rec[t]["l"] - 1e-6)
        print(f" finer provider H: {finer_h}/10   finer provider L: {finer_l}/10")

cmp_bars("03-hist-commodities-1m.json", "SIFTING commodities/XAUUSD 1m")
cmp_bars("04-hist-forex-1m.json", "SIFTING forex/XAUUSD 1m")

# --- today freshness ---
today = load(OUT / "05-hist-commodities-today.json")
bars = today.get("data", [])
print(f"\n== TODAY (2026-11-28) commodities 1m bars: {len(bars)} ==")
if bars:
    first, last = bars[0], bars[-1]
    f = lambda t: datetime.datetime.fromtimestamp(t/1000, datetime.timezone.utc).strftime("%H:%M")
    print(f" newest bar: open {f(last['t'])} UTC, t={last['t']}, c={last['c']}, v={last.get('v')}")
    print(f" oldest of page: {f(first['t'])} UTC")
    print(" meta:", json.dumps(today.get("meta", {}))[:200])
    now = datetime.datetime.now(datetime.timezone.utc)
    age_min = (now.timestamp()*1000 - last["t"])/60000
    print(f" newest bar open age vs sandbox now: {age_min:.1f} min")
