#!/bin/bash
# PHASE 99 — Binance XAUUSDT Perpetual AUDIT (read-only, official public endpoints)
# Tests: symbol existence/contract status, NOT PAXGUSDT, REST availability, kline
# intervals, UTC timestamps, 24h stats, mark/index presence, rate-limit headers,
# weekend (24/7) candle behavior, historical coverage depth.
set -u
F="https://fapi.binance.com"
pass=0; fail=0
ok(){ echo "  ✔ $1"; pass=$((pass+1)); }
bad(){ echo "  ✖ $1"; fail=$((fail+1)); }
hdr(){ echo; echo "== $1"; }

hdr "1. exchangeInfo — XAUUSDT existence & contract"
EX=$(curl -sS --max-time 20 "$F/fapi/v1/exchangeInfo")
echo "$EX" | python3 -c "
import json,sys
d=json.load(sys.stdin)
xs=[s for s in d.get('symbols',[]) if s.get('symbol')=='XAUUSDT']
if not xs:
    print('  XAUUSDT: NOT FOUND'); exit(1)
s=xs[0]
print('  symbol:', s['symbol'], '| status:', s['status'], '| contractType:', s.get('contractType'))
print('  base/quote:', s.get('baseAsset'), '/', s.get('quoteAsset'), '| marginAsset:', s.get('marginAsset'))
print('  pricePrecision:', s.get('pricePrecision'), '| qtyPrecision:', s.get('quantityPrecision'))
print('  filters:', [f['filterType'] for f in s.get('filters',[])][:8])
" && ok "XAUUSDT found on USDⓈ-M futures" || bad "XAUUSDT missing"

hdr "2. PAXGUSDT contrast (must be a DIFFERENT symbol)"
echo "$EX" | python3 -c "
import json,sys
d=json.load(sys.stdin)
syms={s['symbol']: s.get('contractType') for s in d.get('symbols',[]) if 'XAU' in s['symbol'] or 'PAXG' in s['symbol'] or 'GOLD' in s['symbol'].upper()}
print('  gold-ish symbols on futures:', syms)
" 

hdr "3. REST klines — M1 (timestamps, OHLC, UTC)"
KL=$(curl -sS --max-time 20 "$F/fapi/v1/klines?symbol=XAUUSDT&interval=1m&limit=3")
echo "$KL" | python3 -c "
import json,sys,datetime
d=json.load(sys.stdin)
if isinstance(d, dict): print('  ERROR:', d); exit(1)
for k in d:
    t=datetime.datetime.fromtimestamp(k[0]/1000, datetime.UTC)
    t2=datetime.datetime.fromtimestamp(k[6]/1000, datetime.UTC)
    assert (k[0] % 60000)==0, 'not minute-aligned'
    print(f'  open {t:%Y-%m-%d %H:%M:%S} UTC  O={k[1]} H={k[2]} L={k[3]} C={k[4]}  closeTime {t2:%H:%M:%S} (align ok)')
" && ok "M1 klines minute-aligned UTC ms" || bad "M1 klines"

hdr "4. Supported intervals probe"
for iv in 1m 3m 5m 15m 30m 1h 2h 4h 1d 1w 1M; do
  code=$(curl -sS --max-time 15 -o /tmp/k.json -w "%{http_code}" "$F/fapi/v1/klines?symbol=XAUUSDT&interval=$iv&limit=2")
  if [ "$code" = "200" ]; then ok "interval $iv"; else bad "interval $iv → HTTP $code"; fi
done

hdr "5. 24h stats + last price + mark/index (convention check)"
curl -sS --max-time 15 "$F/fapi/v1/ticker/24hr?symbol=XAUUSDT" | python3 -c "
import json,sys; d=json.load(sys.stdin)
print('  lastPrice:', d.get('lastPrice'), '| weightedAvg:', d.get('weightedAvgPrice'), '| vol(coin):', d.get('volume'), '| count:', d.get('count'))
print('  priceChangePercent:', d.get('priceChangePercent'), '| high/low 24h:', d.get('highPrice'), d.get('lowPrice'))
" && ok "ticker/24hr" || bad "ticker/24hr"
curl -sS --max-time 15 "$F/fapi/v1/premiumIndex?symbol=XAUUSDT" | python3 -c "
import json,sys; d=json.load(sys.stdin)
print('  markPrice:', d.get('markPrice'), '| indexPrice:', d.get('indexPrice'), '| lastFundingRate:', d.get('lastFundingRate'), '| nextFundingTime:', d.get('nextFundingTime'))
" && ok "premiumIndex (mark/index visible — NOT used for chart)" || bad "premiumIndex"

hdr "6. Rate-limit weight headers"
curl -sS --max-time 15 -D /tmp/h.txt -o /dev/null "$F/fapi/v1/klines?symbol=XAUUSDT&interval=1m&limit=10"
grep -i "x-mbx-used-weight" /tmp/h.txt || echo "  (no weight header on this endpoint)"

hdr "7. Weekend / 24-7 behavior — last Saturday M1 candles"
SAT=$(python3 -c "
import datetime
d=datetime.datetime.now(datetime.UTC)
# most recent Saturday 12:00 UTC
delta=(d.weekday()-5)%7
sat=(d-datetime.timedelta(days=delta)).replace(hour=12,minute=0,second=0,microsecond=0)
print(int(sat.timestamp()*1000))")
curl -sS --max-time 20 "$F/fapi/v1/klines?symbol=XAUUSDT&interval=1m&startTime=$SAT&endTime=$((SAT+300000))&limit=10" | python3 -c "
import json,sys,datetime
d=json.load(sys.stdin)
if isinstance(d,dict): print('  ERROR:',d); exit(1)
if not d: print('  NO Saturday candles → market closed on weekend'); exit(0)
for k in d:
    t=datetime.datetime.fromtimestamp(k[0]/1000, datetime.UTC)
    print(f'  {t:%Y-%m-%d %H:%M} UTC  O={k[1]} C={k[4]} vol={k[5]}')
" 

hdr "8. Historical coverage depth — oldest available M1 (paged back)"
python3 - <<'EOF'
import json, urllib.request, datetime, time
def get(url):
    req=urllib.request.Request(url, headers={"User-Agent":"InspireTradeAudit/1.0"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.load(r), r.headers
start=int((datetime.datetime.now(datetime.UTC)-datetime.timedelta(days=1095)).timestamp()*1000)
end=int(datetime.datetime.now(datetime.UTC).timestamp()*1000)
oldest=None; probes=0
while start<end and probes<12:
    ks,_=get(f"https://fapi.binance.com/fapi/v1/klines?symbol=XAUUSDT&interval=1m&startTime={start}&endTime={end}&limit=1000")
    if not ks: break
    oldest=ks[0][0]
    start=ks[-1][0]+60000
    probes+=1
if oldest:
    print("  oldest fetched M1:", datetime.datetime.fromtimestamp(oldest/1000, datetime.UTC).strftime("%Y-%m-%d %H:%M"), "UTC after", probes, "pages")
else:
    print("  no history found")
EOF

hdr "9. USDⓈ-M server time + ping"
curl -sS --max-time 10 "$F/fapi/v1/time" | python3 -c "
import json,sys,datetime,time; d=json.load(sys.stdin)
lt=int(time.time()*1000)
print('  serverTime:', d['serverTime'], '| localNow:', lt, '| skew(ms):', d['serverTime']-lt, '(UTC epoch ms)')" && ok "time endpoint" || bad "time"
curl -sS --max-time 10 -o /dev/null -w "  ping HTTP %{http_code} in %{time_total}s\n" "$F/fapi/v1/ping"

echo; echo "AUDIT PASS=$pass FAIL=$fail"
