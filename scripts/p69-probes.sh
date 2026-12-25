#!/bin/bash
# P69-3 probes — all READ-ONLY GETs. Production is never modified.
set -u
OUT=/home/z/my-project/download/p69_probes
mkdir -p "$OUT"
NOW=$(date +%s)
FROM90=$((NOW - 90*60))
FROM8D=$((NOW - 8*86400))
BASE="https://inspiretrade.vercel.app/api/quotes"

echo "== 1) production spot-history tail (90 min) =="
curl -s --max-time 30 -o "$OUT/spot-history-90min.json" -w "http=%{http_code} bytes=%{size_download} time=%{time_total}s\n" \
  "$BASE?action=spot-history&code=XAU&from=$FROM90"

echo "== 2) production spot-history (8 days) =="
curl -s --max-time 60 -o "$OUT/spot-history-8d.json" -w "http=%{http_code} bytes=%{size_download} time=%{time_total}s\n" \
  "$BASE?action=spot-history&code=XAU&from=$FROM8D"

echo "== 3) production spot-history aggregated 1h tail (tf=3600, 3 days) =="
curl -s --max-time 30 -o "$OUT/spot-history-1h.json" -w "http=%{http_code} bytes=%{size_download} time=%{time_total}s\n" \
  "$BASE?action=spot-history&code=XAU&tf=3600&from=$((NOW - 3*86400))"

echo "== 4) live gold-api spot (provider, unlimited) =="
for i in 1 2 3; do
  curl -s --max-time 15 -D "$OUT/live-spot-hdr-$i.txt" -o "$OUT/live-spot-$i.json" -w "http=%{http_code} time=%{time_total}s\n" \
    "https://api.gold-api.com/price/XAU"
  sleep 2
done

echo "== 5) gold-api /ohlc WITHOUT key (auth requirement evidence) =="
curl -s --max-time 15 -o "$OUT/ohlc-nokey.json" -w "http=%{http_code} time=%{time_total}s\n" \
  "https://api.gold-api.com/ohlc/XAU?startTimestamp=$((NOW - 3600))&endTimestamp=$NOW"

echo "== 6) gold-api /history WITHOUT key (same shared limit) =="
curl -s --max-time 15 -o "$OUT/history-nokey.json" -w "http=%{http_code} time=%{time_total}s\n" \
  "https://api.gold-api.com/history?symbol=XAU&startTimestamp=$((NOW - 86400))&endTimestamp=$NOW&groupBy=day"

echo "== probe heads =="
for f in "$OUT"/ohlc-nokey.json "$OUT"/history-nokey.json "$OUT"/live-spot-1.json; do
  echo "--- $f"; head -c 300 "$f"; echo
done