#!/usr/bin/env bash
# P72-B — Historical M1 census + revision re-check (4 requests, fail-closed)
set -u
KEYFILE="/home/z/my-project/upload/siftingio.env.txt"
OUT="/home/z/my-project/download/p72_siftingio/census"
mkdir -p "$OUT"
[ -s "$KEYFILE" ] || { echo "BLOCKED — no key"; exit 1; }
set -a; . "$KEYFILE"; set +a
[ -n "${SIFTING_API_KEY:-}" ] || { echo "BLOCKED — empty key"; exit 1; }

B="https://api.sifting.io/v1"
AUTH=(-H "X-API-Key: $SIFTING_API_KEY")
GZ=(-H "Accept-Encoding: gzip" --compressed)
N=0
req() {
  local n="$1"; shift
  local code
  N=$((N+1))
  code=$(curl -sS -o "$OUT/$n.json" -D "$OUT/$n.headers" -w '%{http_code}' --max-time 40 "$@" 2>"$OUT/$n.err")
  echo "[$N] $n -> HTTP $code"
  if grep -rqF "$SIFTING_API_KEY" "$OUT" 2>/dev/null; then echo "!! KEY LEAK — removing $n"; rm -f "$OUT/$n.json" "$OUT/$n.headers"; fi
  case "$code" in 401|403|429) echo "STOP ($code) after $N requests"; exit 2;; 000) echo "NETSTOP after $N"; exit 3;; esac
  sleep 3
}
cur() { python3 -I -c "
import json
try: print(json.load(open('$OUT/$1.json')).get('meta',{}).get('next_cursor',''))
except Exception: print('')
"; }

# 3-day census walk: 2026-11-25 00:00Z -> 2026-11-28 00:00Z, 1m, asc, 2000/page
req "c1-p1" "${AUTH[@]}" "${GZ[@]}" "$B/hist/commodities/XAUUSD/bars?start=2026-11-25T00:00:00Z&end=2026-11-28T00:00:00Z&interval=1m&order=asc&limit=2000"
C2=$(cur c1-p1); echo "cursor2=${C2:-NONE}"
if [ -n "$C2" ]; then
  req "c1-p2" "${AUTH[@]}" "${GZ[@]}" "$B/hist/commodities/XAUUSD/bars?cursor=$C2&end=2026-11-28T00:00:00Z&interval=1m&order=asc&limit=2000"
fi
C3=$(cur c1-p2 2>/dev/null); echo "cursor3=${C3:-NONE}"
if [ -n "$C3" ]; then
  req "c1-p3" "${AUTH[@]}" "${GZ[@]}" "$B/hist/commodities/XAUUSD/bars?cursor=$C3&end=2026-11-28T00:00:00Z&interval=1m&order=asc&limit=2000"
fi
C4=$(cur c1-p3 2>/dev/null); echo "cursor4=${C4:-NONE (walk complete if none)}"

# revision re-check: same window as P71 req-03, fetched 2 days later
req "c2-recheck-20261126-1530" "${AUTH[@]}" "${GZ[@]}" "$B/hist/commodities/XAUUSD/bars?start=2026-11-26T15:30:00Z&end=2026-11-26T16:00:00Z&interval=1m&order=asc"
echo "CENSUS DONE — $N requests"
