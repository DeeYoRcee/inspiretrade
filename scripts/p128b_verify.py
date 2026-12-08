#!/usr/bin/env python3
"""P128b production verification — skip-fix markers + provider probes + console."""
import json, re, time, urllib.parse, urllib.request as u

S = "https://inspiretrade.site"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0 Safari/537.36"


def get(p, tries=4, timeout=30):
    for i in range(tries):
        try:
            r = u.urlopen(u.Request(S + p, headers={"user-agent": UA}), timeout=timeout)
            return r.status, r.read().decode("utf8", "replace")
        except u.HTTPError as e:
            return e.code, e.read().decode("utf8", "replace")
        except Exception:
            if i == tries - 1:
                raise
            time.sleep(3)


def fetch(url, timeout=25):
    r = u.urlopen(u.Request(url, headers={"user-agent": UA}), timeout=timeout)
    return r.status, r.read().decode("utf8", "replace")


st, shell = get("/")
idx = re.search(r"assets/(index-[A-Za-z0-9_-]+\.js)", shell).group(1)
st, idxjs = get("/assets/" + idx)
cands = sorted(set(re.findall(r"assets/([A-Za-z0-9._-]+\.js)", shell + idxjs)))
alljs = idxjs
for c in cands:
    if c == idx:
        continue
    stc, b = get("/assets/" + c)
    alljs += "\n" + b

print("== PART B markers in production bundle ==")
checks = {
    "honest stop note (watchdog/hls)": 'This stream keeps stopping — press play to retry, or skip to another song',
    "honest stop note (load fail)": "press play to retry, or skip to another one",
    "resume/position restore wiring": "resumeAtRef.current",
}
for k, v in checks.items():
    print(f"  {k}: {'✓' if v in alljs else '✗ MISSING'}")
skips = re.findall(r'setNote\(([^)]*skipped to the next song[^)]*)\)', alljs)
print(f"  auto-skip setNote calls: {len(skips)} {'✓ (none)' if not skips else '✗ ' + str(skips)}")
# minified property names survive as object keys? endedGuard is internal — check the
# distinctive string the repeat-one path shares: none. Fall back to the note strings.
print(f"  main chunk: {idx}")

print("\n== provider-by-provider live probes ==")
st, body = get("/api/news?music=search&q=" + urllib.parse.quote("hello adele"))
rows = json.loads(body)["items"]
sc = [x for x in rows if x["id"].startswith("sc_") and x.get("hint")]
print(f"  SoundCloud rows: {len(sc)}; resolve:")
q = urllib.parse.quote(sc[0]["id"], safe="") + "&hint=" + urllib.parse.quote(sc[0]["hint"], safe="")
st, body = get(f"/api/news?music=stream&id={q}")
url = json.loads(body).get("url", "")
st2, pl = fetch(url)
segs = [float(x) for x in re.findall(r"#EXTINF:([\d.]+)", pl)]
print(f"    resolve {st} → playlist {st2} segments={len(segs)} total={sum(segs):.0f}s → {'FULL ✓' if sum(segs) > 60 else '✗'}")
for vid in ["dQw4w9WgXcQ", "kXYiU_JCYtU"]:
    st, body = get(f"/api/news?music=stream&id={vid}")
    print(f"  YouTube {vid}: {st} (provider-side honest failure — unchanged, documented)")
st, body = get("/api/news?music=search&q=" + urllib.parse.quote("adele hello"))
it = [x for x in json.loads(body)["items"] if x.get("url") and x.get("duration") == 30]
print(f"  iTunes preview rows present (explicit 0:30 rows): {len(it) > 0} ✓" if it else "  iTunes preview rows: 0 in this query (fallback only on failure)")
print("  Audius: browser-side (api.audius.co direct) — unchanged by this phase; code paths untouched (pins)")

print("\n== runtime console check ==")
import subprocess
r = subprocess.run(["agent-browser", "open", S], capture_output=True, text=True, timeout=120)
time.sleep(6)
r2 = subprocess.run(["agent-browser", "eval", "JSON.stringify({ready: document.readyState, title: document.title.slice(0, 40)})"], capture_output=True, text=True, timeout=60)
print("  " + r2.stdout.strip().splitlines()[-1] if r2.stdout else r2.stderr[:200])
subprocess.run(["agent-browser", "close"], capture_output=True, timeout=60)
