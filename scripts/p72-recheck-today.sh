#!/usr/bin/env bash
# P72 follow-up (1 request): re-query the FULL today window after all cycles complete.
# Purpose: (a) do the morning phantom bars (05:05-06:04) persist? (b) do the 06:24-06:36
# cycle minutes ever materialize? Decides phantom vs persistent fabrication.
set -u
KEYFILE="/home/z/my-project/upload/siftingio.env.txt"
OUT="/home/z/my-project/download/p72_siftingio"
mkdir -p "$OUT"
[ -s "$KEYFILE" ] || { echo "BLOCKED"; exit 1; }
set -a; . "$KEYFILE"; set +a
[ -n "${SIFTING_API_KEY:-}" ] || { echo "BLOCKED-empty"; exit 1; }
NOW=$(date -u +%Y-%m-%dT%H:%M:%SZ)
code=$(curl -sS -o "$OUT/c3-recheck-today.json" -D "$OUT/c3-recheck-today.headers" -w '%{http_code}' --max-time 40 \
  -H "X-API-Key: $SIFTING_API_KEY" -H "Accept-Encoding: gzip" --compressed \
  "https://api.sifting.io/v1/hist/commodities/XAUUSD/bars?start=2026-11-28T00:00:00Z&end=$NOW&interval=1m&order=asc")
echo "recheck-today -> HTTP $code"
grep -rqF "$SIFTING_API_KEY" "$OUT" 2>/dev/null && echo "!! LEAK"
python3 -I -c "
import json
d = json.load(open('$OUT/c3-recheck-today.json'))
bars = d.get('data', [])
print('bars for Nov 28 00:00 -> now:', len(bars))
for b in bars[:3] + bars[-3:]:
    print('  ', b['t'], b['o'], b['h'], b['l'], b['c'], 'v', b.get('v'))
"
