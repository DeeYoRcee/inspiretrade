#!/bin/bash
# P68-3 — gold-api.com baseline benchmark (public read only; production pipeline untouched).
# 12 samples, 1s apart: latency, price, provider timestamp (updatedAt), timestamp delay.
URL="https://api.gold-api.com/price/XAU"
for i in $(seq 1 12); do
  t0=$(python3 -c "import time; print(time.time())")
  body=$(curl -s --max-time 10 -w "\n%{http_code} %{time_total}" "$URL" 2>/dev/null)
  t1=$(python3 -c "import time; print(time.time())")
  code_time=$(echo "$body" | tail -1)
  payload=$(echo "$body" | head -n -1)
  python3 - "$t0" "$t1" "$code_time" "$payload" <<'PY'
import sys, json, time
t0, t1 = float(sys.argv[1]), float(sys.argv[2])
ct = sys.argv[3].split()
code, total = ct[0], ct[1] if len(ct) > 1 else ""
try:
    d = json.loads(sys.argv[4])
    price = d.get("price"); upd = d.get("updatedAt")
    from datetime import datetime, timezone
    upd_epoch = datetime.fromisoformat(upd.replace("Z", "+00:00")).timestamp() if upd else 0
    delay = round(time.time() - upd_epoch, 1) if upd_epoch else -1
    print(f"code={code} curl_total={total}s rtt={round(t1-t0,3)}s price={price} updatedAt={upd} providerDelay={delay}s")
except Exception as e:
    print(f"code={code} curl_total={total}s ERR {e} payload={sys.argv[4][:120]}")
PY
  sleep 1
done