#!/usr/bin/env python3
"""P128 Part A evidence probes — production music pipeline (read-only)."""
import json, time, urllib.parse, urllib.request as u

BASE = "https://inspiretrade.site/api/news"


def api(path, timeout=45):
    req = u.Request(BASE + path, headers={"user-agent": "p128-probe/1.0"})
    t0 = time.time()
    try:
        r = u.urlopen(req, timeout=timeout)
        body = r.read()
        return r.status, body, time.time() - t0
    except u.HTTPError as e:
        return e.code, e.read(), time.time() - t0


def get(url, timeout=20):
    req = u.Request(url, headers={"user-agent": "p128-probe/1.0"})
    t0 = time.time()
    try:
        r = u.urlopen(req, timeout=timeout)
        return r.status, r.read(), time.time() - t0
    except u.HTTPError as e:
        return e.code, e.read(), time.time() - t0
    except Exception as ex:
        return -1, str(ex).encode(), time.time() - t0


print("== 1. SoundCloud hint resolve x2 (same track, separate calls) ==")
st, body, ms = api("?music=search&q=" + urllib.parse.quote("adele hello"))
rows = json.loads(body)["items"]
sc = [x for x in rows if x["id"].startswith("sc_") and x.get("hint")][0]
print(f"   SC row: {sc['title']} | listed duration {sc.get('duration')}s")
urls = []
for i in (1, 2):
    q = urllib.parse.quote(sc["id"], safe="") + "&hint=" + urllib.parse.quote(sc["hint"], safe="")
    st, body, ms = api(f"?music=stream&id={q}")
    j = json.loads(body)
    urls.append((j.get("url") or ""))
    print(f"   resolve#{i}: {st} {ms:.2f}s url={j.get('url','')[:72]}...")
print("   URLs identical:", urls[0] == urls[1] and urls[0] != "")

print("== 2. Playlist actual duration (EXTINF sum) + validity ==")
if urls[0]:
    st, body, ms = get(urls[0])
    txt = body.decode("utf8", "replace")
    is_pl = txt.startswith("#EXTM3U")
    extinf = [float(x.split(":")[1]) for x in txt.split("#EXTINF:") if ":" in x.split(",")[0]]
    total = sum(extinf) if extinf else 0
    print(f"   GET playlist: {st} {ms:.2f}s valid_m3u8={is_pl} variant_lines={txt.count('#EXT-X-STREAM-INF')}")
    print(f"   EXTINF segments={len(extinf)} sum={total:.1f}s {'(FULL-LENGTH)' if total > 60 else '(PREVIEW-LENGTH)'}")
    if not extinf and txt.count("#EXT-X-STREAM-INF"):
        # master playlist → fetch first variant
        line = [l for l in txt.splitlines() if not l.startswith("#") and l.strip()][0]
        vurl = urllib.parse.urljoin(urls[0], line.strip())
        st2, b2, ms2 = get(vurl)
        t2 = b2.decode("utf8", "replace")
        extinf = [float(x.split(":")[1]) for x in t2.split("#EXTINF:") if ":" in x.split(",")[0]]
        print(f"   variant: {st2} {ms2:.2f}s segments={len(extinf)} sum={sum(extinf):.1f}s")
    with open("/tmp/p128_playlist_url.txt", "w") as f:
        f.write(urls[0])

print("== 3. YouTube full-stream probes x3 ==")
for vid in ["dQw4w9WgXcQ", "kXYiU_JCYtU", "JGwWNGJdvx8"]:
    st, body, ms = api(f"?music=stream&id={vid}")
    j = json.loads(body) if st == 200 else {}
    print(f"   {vid}: {st} {ms:.2f}s url={'YES len=' + str(len(body)) if j.get('url') else 'none'}")

print("== 4. Audius direct stream probe ==")
st, body, ms = api("?music=search&q=" + urllib.parse.quote("adele hello"))
au = [x for x in json.loads(body)["items"] if x.get("url", "").startswith("http")]
if au:
    a = au[0]
    st2, b2, ms2 = get(a["url"], timeout=15)
    head = b2[:60] if isinstance(b2, bytes) else str(b2)[:60]
    print(f"   {a['title'][:36]}: GET {st2} {ms2:.2f}s bytes={len(b2)} ct_head={head[:30]}")
