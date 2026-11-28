#!/usr/bin/env bash
# P71 — SiftingIO decisive probe (read-only, no production changes)
# Discipline: key NEVER printed/logged/committed; stop on 401/403/429;
# <=6 requests total; responses saved as evidence under download/p71_siftingio/.
set -u

KEYFILE="/home/z/my-project/upload/siftingio.env.txt"
OUT="/home/z/my-project/download/p71_siftingio"
mkdir -p "$OUT"

# fail-closed: no key file -> zero requests
if [ ! -s "$KEYFILE" ]; then
  echo "BLOCKED — key file missing/empty. ZERO requests made."
  exit 1
fi
set -a
. "$KEYFILE"
set +a
if [ -z "${SIFTING_API_KEY:-}" ]; then
  echo "BLOCKED — SIFTING_API_KEY empty. ZERO requests made."
  exit 1
fi

COUNT=0
req() { # req <name> <curl args...>
  local name="$1"; shift
  local code
  COUNT=$((COUNT+1))
  code=$(curl -sS -o "$OUT/$name.json" -D "$OUT/$name.headers" \
    -w '%{http_code}' --max-time 30 "$@" 2>"$OUT/$name.err")
  echo "[$COUNT] $name -> HTTP $code"
  # key-leak check on every saved artifact (value stays in shell memory only)
  if grep -rqF "$SIFTING_API_KEY" "$OUT" 2>/dev/null; then
    echo "!! KEY VALUE REFLECTED IN SAVED ARTIFACT — scrubbing $name"
    rm -f "$OUT/$name.json" "$OUT/$name.headers"
  fi
  case "$code" in
    401|403|429) echo "STOP — auth/limit error ($code). Total requests: $COUNT"; exit 2 ;;
    000) echo "STOP — network failure. Total requests: $COUNT"; exit 3 ;;
  esac
  sleep 2
}

B="https://api.sifting.io/v1"
AUTH=(-H "X-API-Key: $SIFTING_API_KEY")
GZ=(-H "Accept-Encoding: gzip" --compressed)

# 1) live last trade — commodities venue
req "01-last-trade-commodities" "${AUTH[@]}" "$B/last/trade/commodities/XAUUSD"
# 2) live last trade — forex venue
req "02-last-trade-forex"       "${AUTH[@]}" "$B/last/trade/forex/XAUUSD"
# 3) 1m bars, commodities, the P70 recorded window (15:30–16:00 UTC 2026-11-26)
req "03-hist-commodities-1m"    "${AUTH[@]}" "${GZ[@]}" \
  "$B/hist/commodities/XAUUSD/bars?start=2026-11-26T15:30:00Z&end=2026-11-26T16:00:00Z&interval=1m&order=asc"
# 4) 1m bars, forex, same window
req "04-hist-forex-1m"          "${AUTH[@]}" "${GZ[@]}" \
  "$B/hist/forex/XAUUSD/bars?start=2026-11-26T15:30:00Z&end=2026-11-26T16:00:00Z&interval=1m&order=asc"
# 5) today's 1m bars, commodities (freshness check: does history reach NOW?)
req "05-hist-commodities-today" "${AUTH[@]}" "${GZ[@]}" \
  "$B/hist/commodities/XAUUSD/bars?start=$(date -u +%F)&interval=1m&order=desc&limit=60"

echo "DONE — total requests: $COUNT (budget 6)"
