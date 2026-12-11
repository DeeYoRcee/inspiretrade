#!/usr/bin/env python3
"""P141-5 postprocess — pass-3 VIVID AI outputs -> 3840x2160: stepwise
LANCZOS + unsharp, then explicit brightness/color/contrast lift so nothing
stays dull. JPEG q82."""
import sys, os
from PIL import Image, ImageFilter, ImageEnhance

SRC = "/tmp/p141ai"
DST = sys.argv[1].rstrip("/") + "/client/public/backgrounds/"
for src, dst in [("fallen-crown.png", "fallen-crown.jpg"), ("crimson-moon.png", "crimson-moon.jpg"), ("gt3-rs.png", "gt3-rs.jpg")]:
    im = Image.open(os.path.join(SRC, src)).convert("RGB")
    print("AI pass3 out:", src, im.size)
    im = ImageEnhance.Brightness(im).enhance(1.10)
    im = ImageEnhance.Color(im).enhance(1.22)
    im = ImageEnhance.Contrast(im).enhance(1.05)
    for target in [(2016, 1152), (3024, 1728), (3840, 2160)]:
        im = im.resize(target, Image.LANCZOS)
        im = im.filter(ImageFilter.UnsharpMask(radius=1.3, percent=75, threshold=2))
    im = ImageEnhance.Sharpness(im).enhance(1.22)
    out = os.path.join(DST, dst)
    im.save(out, quality=82, optimize=True)
    print("WROTE", out, im.size, os.path.getsize(out), "bytes")
