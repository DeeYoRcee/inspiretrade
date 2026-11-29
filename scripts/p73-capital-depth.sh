#!/usr/bin/env bash
# P73-D2 — Historical depth probe (read-only). Tests REST max bounds and per-resolution
# depth with date ranges. All secrets travel via stdin curl-config (never argv);
# tokens stay in memory only; stop on auth errors.
set -u
DIR="/home/z/my-project"
OUT="$DIR/download/p73_capitalcom"
# credential file resolution: .secrets/ (normal fs, real chmod 600) preferred;
# upload/ fallback (FUSE ossfs mount forces mode 777 there, but it is gitignored)
if [ -s "$DIR/.secrets/capitalcom.env" ]; then ENVF="$DIR/.secrets/capitalcom.env"
elif [ -s "$DIR/upload/capitalcom.env.txt" ]; then ENVF="$DIR/upload/capitalcom.env.txt"
else echo "BLOCKED — no credentials file"; exit 1; fi
chmod 600 "$ENVF" 2>/dev/null || true
set -a; . "$ENVF"; set +a
B="https://demo-api-capital.backend-capital.com/api/v1"
CST=""; SEC=""
hdr=$({ P73_CST="" P73_SEC="" P73_JSON_ID="$CAPITAL_IDENTIFIER" P73_JSON_PW="$CAPITAL_API_PASSWORD" \
        python3 -I "$DIR/scripts/p73-curl-config.py" POST "$B/session" \
      | curl -sS -D - -o "$OUT/d-session.json" -w '\n%{http_code}' --max-time 30 --config -; } 2>"$OUT/d-session.err")
code=$(echo "$hdr" | tail -1); echo "session -> $code"
case "$code" in *401*|*403*) echo "STOP auth"; exit 2;; *000*) echo NETSTOP; exit 3;; esac
CST=$(printf '%s' "$hdr" | sed -n 's/^[Cc][Ss][Tt]:[[:space:]]*//p' | tr -d '\r' | head -1)
SEC=$(printf '%s' "$hdr" | sed -n 's/^X-SECURITY-TOKEN:[[:space:]]*//p' | tr -d '\r' | head -1)
[ -n "$CST" ] || { echo "STOP — no CST token"; exit 2; }

EPIC=$(python3 -I -c "
import json
d = json.load(open('$OUT/03-search-XAUUSD.json'))
ms = d.get('markets', [])
g = [m for m in ms if 'XAU' in (m.get('epic') or '').upper() and 'USD' in (m.get('epic') or '').upper()]
print(g[0]['epic'] if g else (ms[0]['epic'] if ms else ''))")
echo "EPIC=$EPIC"

probe() { # name query
  local n="$1" q="$2" code
  code=$({ P73_CST="$CST" P73_SEC="$SEC" python3 -I "$DIR/scripts/p73-curl-config.py" GET "$B/prices/$EPIC?$q" \
         | curl -sS -o "$OUT/$n.json" -w '%{http_code} %{time_total}' --max-time 40 --config -; } 2>"$OUT/$n.err")
  echo "[$n] $q -> $code"
  sleep 1.2
}
NOW=$(date -u +%Y-%m-%dT%H:%M:%S)
D1=$(date -u -d "-1 day" +%Y-%m-%dT%H:%M:%S)
D7=$(date -u -d "-7 day" +%Y-%m-%dT%H:%M:%S)
D30=$(date -u -d "-30 day" +%Y-%m-%dT%H:%M:%S)
D180=$(date -u -d "-180 day" +%Y-%m-%dT%H:%M:%S)
D400=$(date -u -d "-400 day" +%Y-%m-%dT%H:%M:%S)

# max-bounds discovery (documented example max=10; test real bounds gently)
probe "d1-max50"  "resolution=MINUTE&max=50&from=$D1&to=$NOW"
probe "d1-max500" "resolution=MINUTE&max=500&from=$D7&to=$NOW"
# depth: MINUTE over 7d/30d; HOUR 30d/180d; DAY 180d/400d
probe "d-depth-m7"   "resolution=MINUTE&from=$D7&to=$NOW"
probe "d-depth-m30"  "resolution=MINUTE&from=$D30&to=$NOW"
probe "d-depth-h30"  "resolution=HOUR&from=$D30&to=$NOW"
probe "d-depth-h180" "resolution=HOUR&from=$D180&to=$NOW"
probe "d-depth-d180" "resolution=DAY&from=$D180&to=$NOW"
probe "d-depth-d400" "resolution=DAY&from=$D400&to=$NOW"
echo "DEPTH PROBE DONE"
