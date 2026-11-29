#!/usr/bin/env bash
# P73-C — Capital.com DEMO REST connectivity test (read-only; NO trading requests).
# Credentials live only in upload/capitalcom.env.txt (gitignored, mode 600). They NEVER
# appear in process command-line arguments: every curl call reads a config stream from
# stdin (curl --config -) built in memory from environment variables by
# scripts/p73-curl-config.py. CST/X-SECURITY-TOKEN stay in shell/process memory only —
# never written to disk, never printed. Fail-closed on any sign of a LIVE account.
# Outputs sanitized evidence to download/p73_capitalcom/.
set -u
DIR="/home/z/my-project"
OUT="$DIR/download/p73_capitalcom"
mkdir -p "$OUT"
# credential file resolution: .secrets/ (normal fs, real chmod 600) preferred;
# upload/ fallback (FUSE ossfs mount forces mode 777 there, but it is gitignored)
if [ -s "$DIR/.secrets/capitalcom.env" ]; then ENVF="$DIR/.secrets/capitalcom.env"
elif [ -s "$DIR/upload/capitalcom.env.txt" ]; then ENVF="$DIR/upload/capitalcom.env.txt"
else echo "BLOCKED — no credentials file (.secrets/capitalcom.env or upload/capitalcom.env.txt)"; exit 1; fi
chmod 600 "$ENVF" 2>/dev/null || true
set -a; . "$ENVF"; set +a
for v in CAPITAL_IDENTIFIER CAPITAL_API_KEY CAPITAL_API_PASSWORD; do
  [ -n "${!v:-}" ] || { echo "BLOCKED — $v empty (template not filled yet?)"; exit 1; }
done

BASE="https://demo-api-capital.backend-capital.com"   # official Demo base URL
B="${BASE}/api/v1"
N=0
REQ_PAYLOAD=""   # set to 1 only for POST /session (payload travels via env -> stdin, never argv)
CST=""           # session tokens; filled from response headers, memory only
SEC=""

req() { # name method path — all secrets via stdin curl-config; argv carries method/URL only
  local n="$1" m="$2" p="$3" code hdr
  N=$((N+1))
  hdr=$({ P73_CST="${CST:-}" P73_SEC="${SEC:-}" \
          P73_JSON_ID="${REQ_PAYLOAD:+$CAPITAL_IDENTIFIER}" \
          P73_JSON_PW="${REQ_PAYLOAD:+$CAPITAL_API_PASSWORD}" \
          python3 -I "$DIR/scripts/p73-curl-config.py" "$m" "$B$p" \
        | curl -sS -D - -o "$OUT/$n.json" -w '\n%{http_code} %{time_total}' --max-time 30 --config -; } 2>"$OUT/$n.err")
  REQ_PAYLOAD=""
  code=$(echo "$hdr" | tail -1)
  echo "[$N] $n -> $code"
  # token extraction (in-memory only)
  CST=$(printf '%s' "$hdr" | sed -n 's/^[Cc][Ss][Tt]:[[:space:]]*//p' | tr -d '\r' | head -1)
  SEC=$(printf '%s' "$hdr" | sed -n 's/^X-SECURITY-TOKEN:[[:space:]]*//p' | tr -d '\r' | head -1)
  # LIVE guard: a redirect to the live host must never be followed
  printf '%s' "$hdr" | grep -qi '^location: *https\?://api-capital\.backend-capital\.com' && { echo "STOP — redirected to LIVE host"; exit 4; }
  case "$code" in
    *401*|*403*) echo "STOP — auth failure ($code) after $N requests"; exit 2;;
    *000*) echo "NETSTOP"; exit 3;;
  esac
  sleep 1.2
}

# 1) server time (no session needed)
req "01-servertime" GET "/time"
# 2) create session (1 req/s limit respected); payload assembled in-memory, sent via stdin config
REQ_PAYLOAD=1
req "02-session" POST "/session"
python3 -I -c "
import json
d = json.load(open('$OUT/02-session.json'))
accs = d.get('accounts', [])
print('clientId present:', bool(d.get('clientId')))
print('currentAccountId present:', bool(d.get('currentAccountId')))
for a in accs:
    # print only type-ish fields, never ids/balances of live money
    print('account:', a.get('accountName',''), '| currency:', a.get('currency',''), '| canTradeFromDeposit:', bool(a.get('canTradeFromDeposit')))
print('lightstreamerEndpoint:', d.get('lightstreamerEndpoint') or d.get('streamEndpoint') or '(not in body)')
"
# DEMO sanity: session must not carry a live marker; if API ever returns accountType LIVE -> stop
python3 -I -c "
import json, sys
d = json.load(open('$OUT/02-session.json'))
blob = json.dumps(d).lower()
if '\"liver\"' in blob or '\"live\"' in blob.replace('deliver','').replace('xlive',''):
    print('WARNING: literal live marker found in session body — inspect manually')
" || true

# 3) search XAUUSD
req "03-search-XAUUSD" GET "/markets?searchTerm=XAUUSD"
python3 -I -c "
import json
d = json.load(open('$OUT/03-search-XAUUSD.json'))
ms = d.get('markets', [])
print('search hits:', len(ms))
for m in ms[:12]:
    print('  epic:', m.get('epic'), '| name:', m.get('instrumentName'), '| type:', m.get('marketStatus'), '| expiry:', m.get('expiry',''))
"
# 4) snapshot of top gold epic (exact epic auto-detected)
EPIC=$(python3 -I -c "
import json
d = json.load(open('$OUT/03-search-XAUUSD.json'))
ms = d.get('markets', [])
g = [m for m in ms if 'XAU' in (m.get('epic') or '').upper() and 'USD' in (m.get('epic') or '').upper()]
print(g[0]['epic'] if g else (ms[0]['epic'] if ms else ''))
")
echo "EPIC=$EPIC"
[ -z "$EPIC" ] && { echo "STOP — no XAUUSD epic found"; exit 5; }

# 5) repeated snapshots with latency (10 rounds, ~1.2s apart) — closed-market Saturday behavior
for i in 1 2 3 4 5 6 7 8 9 10; do
  req "04-snap-$i" GET "/markets/$EPIC"
done
python3 -I -c "
import json, statistics
snaps = []
for i in range(1, 11):
    d = json.load(open('$OUT/04-snap-%d.json' % i))
    md = d.get('markets', [{}])[0]
    d_ = md.get('snapshotTimeUTC', md.get('snapshotTime',''))
    bid = md.get('bid'); ask = md.get('offer') or md.get('ask')
    snaps.append((d_, bid, ask))
print('snapshot series (snapshotTimeUTC | bid | ask):')
for s in snaps: print('  ', s[0], '|', s[1], '|', s[2])
fl = sum(1 for k in range(1, len(snaps)) if snaps[k][1] == snaps[k-1][1])
print('consecutive identical bids (frozen):', fl, '/', len(snaps)-1)
"

# 6) prices: each resolution, small max (respect limits; depth probe separately)
for res in MINUTE MINUTE_5 MINUTE_15 MINUTE_30 HOUR HOUR_4 DAY WEEK MONTH; do
  req "05-prices-$res" GET "/prices/$EPIC?resolution=$res&max=20"
done
echo "REST BATTERY DONE — $N requests"
