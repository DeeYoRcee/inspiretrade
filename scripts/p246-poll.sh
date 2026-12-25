#!/bin/bash
# P246 live E2E poller: signs in the controlled probe account and checks the
# DEMO account's fills ledger for the automated TP close (with trigger telemetry).
KEY=$(cat /tmp/fbkey.txt)
ACC="sH0dbICwavdKxxvIRdbK"
for i in $(seq 1 14); do
  TOK=$(curl -s -m 15 -X POST "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=$KEY" \
    -H 'content-type: application/json' \
    -d '{"email":"p244probe4@gmail.com","password":"P244probe4!","returnSecureToken":true}' | python3 -c "import sys,json;print(json.load(sys.stdin).get('idToken',''))")
  if [ -z "$TOK" ]; then echo "authfail"; sleep 30; continue; fi
  RESP=$(curl -s -m 20 "https://inspiretrade.app/api/trading?action=history&accountId=$ACC&limit=5" -H "Authorization: Bearer $TOK")
  echo "--- poll $i $(date -u +%H:%M:%S) ---"
  echo "$RESP" | python3 -c "
import sys, json
d = json.load(sys.stdin)
trades = d.get('trades') or []
print('trades:', len(trades))
for t in trades[:3]:
    print(json.dumps({k: t.get(k) for k in ('reason','symbol','side','lots','entry','exit','pnl','openedAt','closedAt','sl','tp','positionId')}, default=str)[:220])
    tr = t.get('trigger') or {}
    print('  trigger:', json.dumps(tr)[:160])
"
  echo "$RESP" | grep -q '"reason":"tp"' && echo "TP_CLOSE_FOUND" && break
  sleep 40
done
