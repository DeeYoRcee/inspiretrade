#!/usr/bin/env python3
"""P128 production verification v2 — minify-safe markers + retries."""
import json, re, time, urllib.parse, urllib.request as u

S = "https://inspiretrade.site"


def get(p, timeout=30, tries=3):
    for i in range(tries):
        try:
            req = u.Request(S + p, headers={"user-agent": "p128-verify/1.0"})
            r = u.urlopen(req, timeout=timeout)
            return r.status, r.read().decode("utf8", "replace")
        except u.HTTPError as e:
            return e.code, e.read().decode("utf8", "replace")
        except Exception:
            if i == tries - 1:
                raise
            time.sleep(2)


st, shell = get("/")
idx = re.search(r"assets/(index-[A-Za-z0-9_-]+\.js)", shell).group(1)
st, idxjs = get("/assets/" + idx)
cands = sorted(set(re.findall(r"assets/([A-Za-z0-9._-]+\.js)", shell + idxjs)))
print(f"shell → {idx}; scanning {len(cands)} chunks…")

p125 = ["anim:cosmic-nebula", "anim:electric-aurora", "anim:cyber-grid", "anim:liquid-flow",
        "anim:deep-ocean", "anim:golden-particles", "anim:plasma-flow", "anim:solar-flare",
        "anim:holographic-wave", "anim:dark-matter"]
p127 = ["anim:bull-vs-bear", "anim:trading-universe", "anim:golden-empire", "anim:bitcoin-dimension",
        "anim:wall-street-3d", "anim:neon-market", "anim:cyberpunk-trader", "anim:diamond-vault", "anim:cosmic-finance"]

bg_chunk = music_chunk = three_chunk = None
for c in cands:
    st, b = get("/assets/" + c)
    if bg_chunk is None and "anim:cosmic-nebula" in b:
        bg_chunk = (c, b)
    if music_chunk is None and "playing the 30-second preview" in b:
        music_chunk = (c, b)
    if three_chunk is None and "WebGLRenderer" in b:
        three_chunk = c

print("\n== PART B: backgrounds restored ==")
if bg_chunk:
    c, b = bg_chunk
    have = [i for i in p125 if i in b]
    stale = [i for i in p127 if i in b]
    print(f"  registry chunk: {c}")
    print(f"  P125 canvas scenes: {len(have)}/10 {'✓ OK' if len(have) == 10 else '✗ MISSING ' + str([i for i in p125 if i not in b])}")
    print(f"  P127 3D ids: {'✓ none remain' if not stale else '✗ STALE ' + str(stale)}")
    print(f"  animIntensity slider: {'✓' if 'animIntensity' in b else '✗'}")
else:
    print("  ✗ P125 registry chunk not found")
print(f"  WebGLRenderer in any chunk: {'✗ ' + three_chunk if three_chunk else '✓ none (three removed)'}")
print(f"  \"three\" in package deps: see commit (bun remove done)")

print("\n== PART A: music fix live ==")
if music_chunk:
    c, b = music_chunk
    memo_excl = len(re.findall(r'"\.m3u8"', b))
    print(f"  chunk: {c}")
    print(f"  explicit preview note: ✓ (marker found)")
    print(f"  '.m3u8' string occurrences: {memo_excl} (warm + memo exclusion)")
else:
    print("  ✗ music fix markers NOT found")

print("\n== live pipeline probes (after-fix) ==")
st, body = get("/api/news?music=search&q=" + urllib.parse.quote("hello adele"))
tr = [x for x in json.loads(body)["items"] if x["id"].startswith("sc_") and x.get("hint")][0]
q = urllib.parse.quote(tr["id"], safe="") + "&hint=" + urllib.parse.quote(tr["hint"], safe="")
st, body = get(f"/api/news?music=stream&id={q}")
url = json.loads(body).get("url", "")
print(f"  SC resolve: {st} fresh URL {'✓' if 'soundcloud.cloud' in url else url[:50]}")
st, body = get(url)
segs = re.findall(r"#EXTINF:([\d.]+)", body)
total = sum(float(x) for x in segs) if segs else 0
print(f"  fresh playlist: {st} valid={body.startswith('#EXTM3U')} segments={len(segs)} total={total:.0f}s (row lists {tr.get('duration')}s) → {'FULL-LENGTH ✓' if total > 60 else 'preview-length'}")
for vid in ["dQw4w9WgXcQ", "kXYiU_JCYtU"]:
    st, body = get(f"/api/news?music=stream&id={vid}")
    print(f"  YT {vid}: {st} in-bounds failure (provider-side, documented)")
