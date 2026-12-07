#!/usr/bin/env python3
"""P118 — download the 4 car backdrops (landscape), resize to <=1920w JPEG
<=400KB and place them in client/public/backgrounds/."""
import io
import os
import subprocess
import sys

from PIL import Image

OUT = "/home/z/my-project/client/public/backgrounds"
os.makedirs(OUT, exist_ok=True)

# primary + fallback candidates per car (all OSS-hosted, landscape)
CARS = {
    "lamborghini": [
        "https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/03de70a72586.jpg",
        "https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/a1e836bc42b2.jpg",
        "https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/bcc865f9ac83.jpg",
    ],
    "bmw": [
        "https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/b98eb2d1f7bb.jpg",
        "https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/2d46b2c8dd8b.jpeg",
    ],
    "porsche": [
        "https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/2e035375387d.jpg",
        "https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/d5a0507d55c0.jpg",
        "https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/3088c2d11b9f.jpg",
    ],
    "mercedes": [
        "https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/6a9a3aa2c5c6.jpg",
        "https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/c468c9688c97.jpg",
    ],
}

MAX_W = 1920
MAX_BYTES = 400_000


def fetch(url: str) -> bytes | None:
    try:
        r = subprocess.run(["curl", "-sL", "--max-time", "60", url], capture_output=True, timeout=70)
        if r.returncode == 0 and len(r.stdout) > 30_000:
            return r.stdout
    except Exception as e:
        print("  fetch error", e)
    return None


def process(car: str, urls: list[str]) -> bool:
    dest = os.path.join(OUT, f"{car}.jpg")
    for url in urls:
        raw = fetch(url)
        if raw is None:
            print(f"{car}: fetch failed {url[:60]}")
            continue
        try:
            im = Image.open(io.BytesIO(raw)).convert("RGB")
        except Exception as e:
            print(f"{car}: decode failed {e}")
            continue
        if im.width < 900 or im.height < 500 or im.width <= im.height:
            print(f"{car}: rejected size {im.size}")
            continue
        if im.width > MAX_W:
            im = im.resize((MAX_W, round(im.height * MAX_W / im.width)), Image.LANCZOS)
        q = 82
        while True:
            buf = io.BytesIO()
            im.save(buf, "JPEG", quality=q, optimize=True, progressive=True)
            if len(buf.getvalue()) <= MAX_BYTES or q <= 55:
                break
            q -= 6
        with open(dest, "wb") as f:
            f.write(buf.getvalue())
        print(f"{car}: OK {im.size} q={q} {len(buf.getvalue())//1024}KB <- {url[:60]}")
        return True
    return False


ok = all(process(car, urls) for car, urls in CARS.items())
for car in CARS:
    p = os.path.join(OUT, f"{car}.jpg")
    if os.path.exists(p):
        im = Image.open(p)
        print("VERIFY", car, im.size, os.path.getsize(p), "bytes")
sys.exit(0 if ok else 1)
