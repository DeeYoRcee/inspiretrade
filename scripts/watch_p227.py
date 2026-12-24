#!/usr/bin/env python3
"""P227 production watcher — reads ONLY the public platform-status endpoint
(no auth, no dashboard, no writes) and logs timestamped chain state so the
autonomous continuation can be observed live. Stops after max_minutes."""
import json, time, datetime, sys, urllib.request

URL = "https://inspiretrade.app/api/trading?action=platform-status"
LOG = "/home/z/my-project/scripts/watch-p227.log"
MAX_MIN = float(sys.argv[1]) if len(sys.argv) > 1 else 30
EVERY = float(sys.argv[2]) if len(sys.argv) > 2 else 60

def log(msg):
    line = f"{datetime.datetime.now(datetime.timezone.utc).strftime('%H:%M:%S')} {msg}"
    with open(LOG, "a") as f:
        f.write(line + "\n")
    print(line, flush=True)

open(LOG, "w").close()
log(f"watch start (every {EVERY:.0f}s, max {MAX_MIN:.0f} min)")
end = time.time() + MAX_MIN * 60
prev_age = None
passes_seen = 0
while time.time() < end:
    try:
        with urllib.request.urlopen(URL, timeout=20) as r:
            c = json.load(r)["cron"]
        age = c.get("ageSec")
        hop_age = c.get("lastHopAgeSec")
        kicked = c.get("kickAgeSec")
        new_pass = prev_age is not None and age is not None and age < prev_age
        if new_pass:
            passes_seen += 1
        marker = " <<< NEW PASS" if new_pass else ""
        log(f"age={age}s processed={c.get('processed')} failed={c.get('failed')} "
            f"kickAge={kicked} lastKickOk={c.get('lastKickOk')} "
            f"hopAge={hop_age} lastHopOk={c.get('lastHopOk')} lastHopErr={c.get('lastHopError')} "
            f"nextHopIn={c.get('nextHopInSec')} idle={c.get('idleStreak')}{marker}")
        prev_age = age
    except Exception as e:
        log(f"probe error: {e}")
    time.sleep(EVERY)
log(f"watch end — consecutive new passes observed: {passes_seen}")
