#!/usr/bin/env python3
# P72 decisive: are the "Nov 28 05:05-06:04" morning bars real, or relabeled historical bars?
import json, datetime

C = pathlib = None
morning = json.load(open('/home/z/my-project/download/p71_siftingio/05-hist-commodities-today.json'))['data']
census = []
for p in ('c1-p1', 'c1-p2'):
    census += json.load(open(f'/home/z/my-project/download/p72_siftingio/census/{p}.json'))['data']

u = lambda t: datetime.datetime.fromtimestamp(t/1000, datetime.timezone.utc).strftime('%m-%d %H:%M')

# index census bars by OHLC value tuple
val_idx = {}
for b in census:
    val_idx.setdefault((b['o'], b['h'], b['l'], b['c']), []).append(b['t'])

print(f'morning bars: {len(morning)}  census bars: {len(census)}')
matched, unmatched = 0, 0
offsets = {}
for m in morning:
    key = (m['o'], m['h'], m['l'], m['c'])
    if key in val_idx:
        # unique match?
        cands = val_idx[key]
        matched += 1
        for ct in cands:
            off_min = (m['t'] - ct) // 60000
            offsets[off_min] = offsets.get(off_min, 0) + 1
    else:
        unmatched += 1
print(f'value-matched to census: {matched}/{len(morning)}  unmatched: {unmatched}')
print(f'offset histogram (morning_t - census_t, minutes): {dict(sorted(offsets.items(), key=lambda x: -x[1])[:8])}')

# also check partial matches (o,c only)
oc_idx = {}
for b in census:
    oc_idx.setdefault((b['o'], b['c']), []).append(b['t'])
oc_match = sum(1 for m in morning if (m['o'], m['c']) in oc_idx)
print(f'partial (o,c) match: {oc_match}/{len(morning)}')

# show first 6 morning bars and their candidates
print('\nmorning bar -> census candidates:')
for m in morning[:6]:
    key = (m['o'], m['h'], m['l'], m['c'])
    cands = val_idx.get(key, [])
    cs = ', '.join(u(t) for t in cands[:3]) or 'NO MATCH'
    print(f"  {u(m['t'])} o={m['o']} c={m['c']}  <-> census: {cs}")

# live-trade frozen check across all P71+P72 trade samples
trades = []
for f in ['/home/z/my-project/download/p71_siftingio/01-last-trade-commodities.json']:
    t = json.load(open(f)); trades.append((t['t'], float(t['p'])))
for i in range(1, 13):
    f = f'/home/z/my-project/download/p72_siftingio/same_instant/t-{i}.json'
    try:
        t = json.load(open(f)); trades.append((t['t'], float(t['p'])))
    except Exception: pass
print('\nlive trade samples (time -> price):')
for t, p in trades:
    print(f'  {u(t)}  {p}')
ps = [p for _, p in trades]
print(f'price spread over {len(trades)} samples / {(trades[-1][0]-trades[0][0])/60000:.0f} min: {max(ps)-min(ps):.4f} USD')
