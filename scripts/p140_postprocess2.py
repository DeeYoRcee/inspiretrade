#!/usr/bin/env python3
"""P140-1 postprocess — pass-2 AI outputs -> 3840x2160 (stepwise LANCZOS +
stronger final unsharp for the 2x-clarity ask), JPEG q80."""
import sys, os
from PIL import Image, ImageFilter, ImageEnhance

SRC = "/tmp/p140ai"
DST = sys.argv[1].rstrip("/") + "/client/public/backgrounds/"
for src, dst in [("fallen-crown.png", "fallen-crown.jpg"), ("crimson-moon.png", "crimson-moon.jpg"), ("gt3-rs.png", "gt3-rs.jpg")]:
    im = Image.open(os.path.join(SRC, src)).convert("RGB")
    print("AI pass2 out:", src, im.size)
    for target in [(2016, 1152), (3024, 1728), (3840, 2160)]:
        im = im.resize(target, Image.LANCZOS)
        im = im.filter(ImageFilter.UnsharpMask(radius=1.3, percent=80, threshold=2))
    im = ImageEnhance.Contrast(im).enhance(1.04)
    im = ImageEnhance.Sharpness(im).enhance(1.25)
    out = os.path.join(DST, dst)
    im.save(out, quality=82, optimize=True)
    print("WROTE", out, im.size, os.path.getsize(out), "bytes")
