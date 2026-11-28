#!/usr/bin/env bash
# P73 orchestrator — runs the full Capital.com Demo audit battery once credentials exist.
# Usage: bash /home/z/my-project/scripts/p73-run-all.sh
# Read-only: session + market data only; NO trading destinations. Tokens in memory only.
set -u
DIR="/home/z/my-project"
OUT="$DIR/download/p73_capitalcom"
mkdir -p "$OUT"
ENVF="$DIR/upload/capitalcom.env.txt"
[ -s "$ENVF" ] || { echo "BLOCKED — credentials file missing: $ENVF"; exit 1; }

echo "== STEP 1: REST battery (session/search/snapshots/resolutions) =="
bash "$DIR/scripts/p73-capital-rest.sh" || { echo "REST battery failed — stopping"; exit 1; }

echo; echo "== STEP 2: depth probe =="
bash "$DIR/scripts/p73-capital-depth.sh" || echo "depth probe failed (continuing)"

echo; echo "== STEP 3: WebSocket (fresh session, 120s) =="
set -a; . "$ENVF"; set +a
B="https://demo-api-capital.backend-capital.com/api/v1"
hdr=$(curl -sS -D - -o "$OUT/w-session.json" -w '' --max-time 30 \
  -H "X-CAP-API-KEY: $CAPITAL_API_KEY" -H "Content-Type: application/json" \
  -d "{\"identifier\":\"$CAPITAL_IDENTIFIER\",\"password\":\"$CAPITAL_API_PASSWORD\",\"encryptedPassword\":false}" \
  "$B/session")
CST=$(printf '%s' "$hdr" | sed -n 's/^[Cc][Ss][Tt]:[[:space:]]*//p' | tr -d '\r' | head -1)
SEC=$(printf '%s' "$hdr" | sed -n 's/^X-SECURITY-TOKEN:[[:space:]]*//p' | tr -d '\r' | head -1)
EPIC=$(python3 -I -c "
import json
d = json.load(open('$OUT/03-search-XAUUSD.json'))
ms = d.get('markets', [])
g = [m for m in ms if 'XAU' in (m.get('epic') or '').upper() and 'USD' in (m.get('epic') or '').upper()]
print(g[0]['epic'] if g else (ms[0]['epic'] if ms else ''))")
if [ -n "$CST" ] && [ -n "$EPIC" ]; then
  CST="$CST" SEC="$SEC" P73_EPIC="$EPIC" P73_OUT="$OUT" P73_WS_SEC=120 \
    python3 -I "$DIR/scripts/p73-capital-ws.py" || echo "WS test failed (connection refused/protocol mismatch?)"
else
  echo "WS skipped — could not obtain tokens/epic"
fi

echo; echo "== STEP 4: candle analysis =="
python3 -I "$DIR/scripts/p73-candles-analysis.py"

echo; echo "== STEP 5: credential leak sweep (must print CLEAN) =="
if grep -rqf "$ENVF" "$DIR" --exclude-dir=upload --exclude-dir=node_modules --exclude-dir=.git 2>/dev/null; then
  echo "!! LEAK DETECTED — check download/ files"; else echo "CLEAN: 0 files contain credentials"; fi
echo "ORCHESTRATOR DONE"
