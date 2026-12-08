#!/usr/bin/env python3
"""P128 probe #2 — SoundCloud new playback edge forensics (read-only)."""
import json, time, urllib.parse, urllib.request as u

BASE = "https://inspiretrade.site/api/news"
UA_BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"


def api(path, timeout=45):
    req = u.Request(BASE + path, headers={"user-agent": UA_BROWSER})
    t0 = time.time()
    try:
        r = u.urlopen(req, timeout=timeout)
        return r.status, r.read(), time.time() - t0, dict(r.headers)
    except u.HTTPError as e:
        return e.code, e.read(), time.time() - t0, dict(e.headers)


def fetch(url, ua, origin=None, timeout=20):
    h = {"user-agent": ua}
    if origin:
        h["origin"] = origin
        h["referer"] = "https://inspiretrade.site/"
    req = u.Request(url, headers=h)
    t0 = time.time()
    try:
        r = u.urlopen(req, timeout=timeout)
        return r.status, r.read(), time.time() - t0, dict(r.headers)
    except u.HTTPError as e:
        return e.code, e.read(), time.time() - t0, dict(e.headers)
    except Exception as ex:
        return -1, str(ex).encode(), time.time() - t0, {}


st, body, ms, hd = api("?music=search&q=" + urllib.parse.quote("hello adele"))
rows = json.loads(body)["items"]
sc_rows = [x for x in rows if x["id"].startswith("sc_") and x.get("hint")]
print(f"SC rows in search: {len(sc_rows)} of {len(rows)}; audius rows: {sum(1 for x in rows if x.get('url','').startswith('http'))}")

targets = sc_rows[:3]
resolved = []
for tr in targets:
    q = urllib.parse.quote(tr["id"], safe="") + "&hint=" + urllib.parse.quote(tr["hint"], safe="")
    st, body, ms, _ = api(f"?music=stream&id={q}")
    j = json.loads(body) if st == 200 else {}
    url = j.get("url") or ""
    resolved.append(url)
    print(f"resolve {tr['title'][:28]!r}: {st} {ms:.2f}s -> {url[:88]}")

u0 = next((x for x in resolved if x), None)
if u0:
    print("\n== playback edge access matrix (same URL, 4 header shapes) ==")
    for label, ua, origin in [("probe-UA", "p128-probe/1.0", None),
                              ("browser-UA", UA_BROWSER, None),
                              ("browser-UA+Origin", UA_BROWSER, "https://inspiretrade.site"),
                              ("hls.js-like XHR", UA_BROWSER, None)]:
        st, body, ms, hd = fetch(u0, ua, origin)
        txt = body[:120].decode("utf8", "replace").replace("\n", " ")
        print(f"   {label:<20} GET {st} {ms:.2f}s bytes={len(body)} ct={hd.get('Content-Type','-')} body[:100]={txt[:100]!r}")

print("\n== CORS preflight check on the transcodings exchange endpoint ==")
hint = targets[0]["hint"] if targets else ""
if hint:
    sep = "&" if "?" in hint else "?"
    # no client_id yet — expect 401/403 but READ THE CORS HEADERS
    st, body, ms, hd = fetch(hint + sep + "client_id=INVALIDTEST", UA_BROWSER, "https://inspiretrade.site")
    acao = hd.get("Access-Control-Allow-Origin") or hd.get("access-control-allow-origin")
    print(f"   exchange with bad client_id: {st} ACAO={acao}")

print("\n== legacy edge shape check (what did P126 see?) ==")
for url in resolved:
    if url:
        host = urllib.parse.urlsplit(url).netloc
        print(f"   edge host: {host}  (.m3u8 in path: {'.m3u8' in url})")
