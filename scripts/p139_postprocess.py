#!/usr/bin/env python3
"""P139-1 postprocess — AI outputs (1344x768) -> 3840x2160 with a gentle
stepwise stretch + unsharp, JPEG q80, swapped into client/public/backgrounds/
(same file names -> no code change needed)."""
import sys, os
from PIL import Image, ImageFilter, ImageEnhance

SRC = "/tmp/p139ai"
DST = sys.argv[1].rstrip("/") + "/client/public/backgrounds/"

JOBS = [
    ("fallen-crown.png", "fallen-crown.jpg"),
    ("crimson-moon.png", "crimson-moon.jpg"),
    ("gt3-rs.png", "gt3-rs.jpg"),
]
for src, dst in JOBS:
    im = Image.open(os.path.join(SRC, src)).convert("RGB")
    print("AI out:", src, im.size)
    for target in [(2016, 1152), (3024, 1728), (3840, 2160)]:
        im = im.resize(target, Image.LANCZOS)
        im = im.filter(ImageFilter.UnsharpMask(radius=1.2, percent=45, threshold=2))
    # keep the AI crispness but calm any artifacts; hold contrast
    im = ImageEnhance.Contrast(im).enhance(1.03)
    out = os.path.join(DST, dst)
    im.save(out, quality=80, optimize=True)
    print("WROTE", out, im.size, os.path.getsize(out), "bytes")
