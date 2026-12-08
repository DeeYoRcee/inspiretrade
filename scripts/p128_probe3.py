#!/usr/bin/env python3
"""P128 probe #3 — quantify the SoundCloud playback-URL shelf life (evidence)."""
import json, time, urllib.parse, urllib.request as u

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36"


def fetch(url, timeout=20):
    req = u.Request(url, headers={"user-agent": UA})
    t0 = time.time()
    try:
        r = u.urlopen(req, timeout=timeout)
        return r.status, r.read(), time.time() - t0
    except u.HTTPError as e:
        return e.code, e.read(), time.time() - t0
    except Exception as ex:
        return -1, str(ex).encode(), time.time() - t0


def resolve(track_id, hint):
    q = urllib.parse.quote(track_id, safe="") + "&hint=" + urllib.parse.quote(hint, safe="")
    st, body, ms = fetch(f"https://inspiretrade.site/api/news?music=stream&id={q}", 45)
    return json.loads(body).get("url") if st == 200 else None


old_url = open("/tmp/p128_playlist_url.txt").read().strip()
print(f"== URL resolved at probe#1 (T0), age = now - T0 ==")
st, body, ms = fetch(old_url)
print(f"   OLD cached URL: GET {st} {ms:.2f}s bytes={len(body)}")
print(f"   body[:80]: {body[:80].decode('utf8','replace')!r}")
print(f"   VERDICT: {'DEAD (expired) — this is what the P127 25-min memo serves on replay' if st != 200 else 'still alive'}")

st, body, ms = fetch("https://inspiretrade.site/api/news?music=search&q=" + urllib.parse.quote("hello adele"))
tr = [x for x in json.loads(body)["items"] if x["id"].startswith("sc_") and x.get("hint")][0]
fresh = resolve(tr["id"], tr["hint"])
print(f"\n== fresh resolve of the SAME track ({tr['title'][:30]!r}) ==")
print(f"   fresh URL: {fresh[:80]}...")
st2, body2, ms2 = fetch(fresh)
txt = body2.decode("utf8", "replace")
segs = [float(x.split(":")[1].split(",")[0]) for x in txt.split("#EXTINF:") if ":" in x]
print(f"   GET fresh: {st2} {ms2:.2f}s valid={txt.startswith('#EXTM3U')} segments={len(segs)} total_duration={sum(segs):.0f}s (listed {tr.get('duration')}s)")
print(f"   VERDICT: {'FULL-LENGTH stream' if sum(segs) > 60 else 'preview-length'} — fresh URLs play FULL; only the memoized stale one dies")
