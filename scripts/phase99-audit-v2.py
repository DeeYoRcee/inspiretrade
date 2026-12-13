#!/usr/bin/env python3
"""PHASE 99 audit v2 — careful re-test: proper UA, delays, 418 retries, raw prints."""
import json, time, datetime, urllib.request, urllib.error, sys

UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36"
F = "https://fapi.binance.com"

def get(path, tries=4):
    url = F + path
    for i in range(tries):
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=25) as r:
                return r.status, json.load(r)
        except urllib.error.HTTPError as e:
            body = e.read()[:200]
            if e.code in (418, 429, 403) and i < tries - 1:
                print(f"  [retry] {path} → HTTP {e.code}, sleep {2*(i+1)}s")
                time.sleep(2 * (i + 1)); continue
            return e.code, {"_raw": body.decode(errors="replace")}
        except Exception as e:
            if i < tries - 1:
                time.sleep(2); continue
            return 0, {"_err": str(e)}
    return 0, {"_err": "unreachable"}

print("== exchangeInfo full parse")
st, ex = get("/fapi/v1/exchangeInfo?showPermissionSets=true")
syms = ex.get("symbols", [])
print(f"  HTTP {st} | total symbols listed: {len(syms)}")
hits = {s["symbol"]: {"status": s.get("status"), "type": s.get("contractType"), "base": s.get("baseAsset"), "quote": s.get("quoteAsset"), "underlyingType": s.get("underlyingType")} for s in syms if s["symbol"] in ("XAUUSDT", "PAXGUSDT", "XAGUSDT")}
print("  gold/paxg hits:", json.dumps(hits, indent=2) if hits else "NONE")

print("== ticker/24hr XAUUSDT (raw)")
st, t = get("/fapi/v1/ticker/24hr?symbol=XAUUSDT")
print(f"  HTTP {st} → {json.dumps(t)[:400]}")

print("== ticker/price XAUUSDT")
st, p = get("/fapi/v1/ticker/price?symbol=XAUUSDT")
print(f"  HTTP {st} → {json.dumps(p)[:200]}")

print("== bookTicker XAUUSDT (best bid/ask)")
st, b = get("/fapi/v1/ticker/bookTicker?symbol=XAUUSDT")
print(f"  HTTP {st} → {json.dumps(b)[:200]}")

print("== premiumIndex XAUUSDT (mark/index — convention contrast only)")
st, m = get("/fapi/v1/premiumIndex?symbol=XAUUSDT")
print(f"  HTTP {st} → {json.dumps(m)[:300]}")

print("== server time skew")
st, tm = get("/fapi/v1/time")
if st == 200:
    skew = tm["serverTime"] - int(time.time() * 1000)
    print(f"  serverTime {tm['serverTime']} | skew {skew} ms")

print("== coverage depth: oldest M1 via binary search of empty windows (≤8 probes)")
lo, hi = 0, int(datetime.datetime.now(datetime.UTC).timestamp() * 1000)
# probe 3y back
start = int((datetime.datetime.now(datetime.UTC) - datetime.timedelta(days=1095)).timestamp() * 1000)
st, ks = get(f"/fapi/v1/klines?symbol=XAUUSDT&interval=1m&startTime={start}&limit=5")
if st == 200 and isinstance(ks, list) and ks:
    print("  3y-back M1 exists from:", datetime.datetime.fromtimestamp(ks[0][0]/1000, datetime.UTC).strftime("%Y-%m-%d %H:%M"), "UTC")
    for d in (730, 500, 365):
        s2 = int((datetime.datetime.now(datetime.UTC) - datetime.timedelta(days=d)).timestamp() * 1000)
        st2, k2 = get(f"/fapi/v1/klines?symbol=XAUUSDT&interval=1m&startTime={s2}&limit=2")
        if st2 == 200 and isinstance(k2, list) and k2:
            print(f"  {d}d-back: first candle {datetime.datetime.fromtimestamp(k2[0][0]/1000, datetime.UTC).strftime('%Y-%m-%d %H:%M')} UTC")
        else:
            print(f"  {d}d-back: empty/error (HTTP {st2})")
        time.sleep(1.5)
else:
    print(f"  3y-back probe HTTP {st}: {json.dumps(ks)[:200]}")

print("== WS probe: fstream.binance.com xauusdt@aggTrade (3s window)")
try:
    import subprocess
    code = r"""
const ws = new WebSocket("wss://fstream.binance.com/ws/xauusdt@aggTrade");
let n = 0, first = null;
ws.onmessage = (ev) => { const d = JSON.parse(ev.data); if (first === null) first = Date.now() - d.E; n++; };
setTimeout(() => { console.log("  aggTrade msgs:", n, "| first event latency(E vs recv):", first, "ms"); process.exit(0); }, 4000);
ws.onopen = () => console.log("  ws OPEN ok");
ws.onerror = (e) => { console.log("  ws ERROR", String(e.message || e)); process.exit(1); };
"""
    r = subprocess.run(["node", "-e", code], capture_output=True, text=True, timeout=20)
    print(r.stdout.strip() or r.stderr.strip())
except Exception as e:
    print("  ws probe failed:", e)

print("== WS kline_1m probe")
try:
    import subprocess
    code = r"""
const ws = new WebSocket("wss://fstream.binance.com/ws/xauusdt@kline_1m");
ws.onmessage = (ev) => { const d = JSON.parse(ev.data); const k = d.k;
  console.log("  kline event: t=" + k.t + " O=" + k.o + " C=" + k.c + " closed=" + k.x);
  process.exit(0); };
setTimeout(() => { console.log("  no kline in 5s"); process.exit(1); }, 5000);
ws.onerror = () => { console.log("  ws ERROR"); process.exit(1); };
"""
    r = subprocess.run(["node", "-e", code], capture_output=True, text=True, timeout=20)
    print(r.stdout.strip() or r.stderr.strip())
except Exception as e:
    print("  ws kline probe failed:", e)
