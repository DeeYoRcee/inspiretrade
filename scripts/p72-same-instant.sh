#!/usr/bin/env bash
# P72-C — Same-instant internal consistency test (SiftingIO only)
# 12 cycles, ~155s apart (~31 min). Per cycle (2 requests):
#   (1) last/trade/commodities/XAUUSD   -> live price at instant T
#   (2) hist/commodities/XAUUSD 1m bars start=M-120s end=M  -> candles M-2, M-1, M(in-progress)
# Overlap between consecutive cycles => each candle observed in-progress AND after close
# (revision detection). Stop on 401/403/429. Key never printed. Evidence -> download/p72_siftingio/same_instant/
set -u
KEYFILE="/home/z/my-project/upload/siftingio.env.txt"
OUT="/home/z/my-project/download/p72_siftingio/same_instant"
mkdir -p "$OUT"
[ -s "$KEYFILE" ] || { echo "BLOCKED — no key"; exit 1; }
set -a; . "$KEYFILE"; set +a
[ -n "${SIFTING_API_KEY:-}" ] || { echo "BLOCKED — empty key"; exit 1; }

B="https://api.sifting.io/v1"
AUTH=(-H "X-API-Key: $SIFTING_API_KEY")
LOG="$OUT/cycles.log"
CYCLES=12
N=0

for i in $(seq 1 "$CYCLES"); do
  NOW=$(date -u +%s)
  M=$(( NOW / 60 * 60 ))                    # current minute open (epoch s)
  M2=$(( M - 120 )); MSTR=$(date -u -d "@$M" +%Y-%m-%dT%H:%M:%SZ)
  M2STR=$(date -u -d "@$M2" +%Y-%m-%dT%H:%M:%SZ)

  # (1) live trade
  N=$((N+1))
  C1=$(curl -sS -o "$OUT/t-$i.json" -D "$OUT/t-$i.headers" -w '%{http_code}' --max-time 30 \
       -H "X-API-Key: $SIFTING_API_KEY" "$B/last/trade/commodities/XAUUSD" 2>>"$OUT/curl.err")
  if grep -rqF "$SIFTING_API_KEY" "$OUT" 2>/dev/null; then rm -f "$OUT/t-$i.json" "$OUT/t-$i.headers"; echo "!! leak t-$i removed"; fi
  case "$C1" in 401|403|429) echo "STOP trade HTTP $C1 at cycle $i (total $N)" >> "$LOG"; exit 2;; esac
  sleep 4

  # (2) candles M-2..M in one request
  N=$((N+1))
  C2=$(curl -sS -o "$OUT/b-$i.json" -D "$OUT/b-$i.headers" -w '%{http_code}' --max-time 30 \
       -H "X-API-Key: $SIFTING_API_KEY" -H "Accept-Encoding: gzip" --compressed \
       "$B/hist/commodities/XAUUSD/bars?start=$M2STR&end=$MSTR&interval=1m&order=asc" 2>>"$OUT/curl.err")
  if grep -rqF "$SIFTING_API_KEY" "$OUT" 2>/dev/null; then rm -f "$OUT/b-$i.json" "$OUT/b-$i.headers"; echo "!! leak b-$i removed"; fi
  case "$C2" in 401|403|429) echo "STOP bars HTTP $C2 at cycle $i (total $N)" >> "$LOG"; exit 2;; esac

  # concise monitor line (prices are public data; key never appears)
  LINE=$(python3 -I -c "
import json, datetime
try:
    t = json.load(open('$OUT/t-$i.json')); b = json.load(open('$OUT/b-$i.json'))
    tp = t.get('p'); tt = datetime.datetime.fromtimestamp(t['t']/1000, datetime.timezone.utc).strftime('%H:%M:%S')
    bars = b.get('data', [])
    bs = ' '.join(f\"{datetime.datetime.fromtimestamp(x['t']/1000, datetime.timezone.utc).strftime('%H:%M')}:o{x['o']}h{x['h']}l{x['l']}c{x['c']}\" for x in bars)
    inside = '-'
    if bars and tp:
        last = bars[-1]
        inside = 'YES' if last['l'] <= float(tp) <= last['h'] else f'NO({float(tp)-last[chr(104)]:+.2f}/{float(tp)-last[chr(108)]:+.2f})'
    print(f'cycle={i} fetch={tt} trade={tp} inbar={inside} bars[{len(bars)}]: {bs}')
except Exception as e:
    print(f'cycle=$i PARSE-ERR {e}')
" 2>>"$OUT/curl.err")
  echo "$LINE" >> "$LOG"
  echo "$LINE"
  [ "$i" -lt "$CYCLES" ] && sleep 145
done
echo "SAME-INSTANT DONE — $N requests total" >> "$LOG"
