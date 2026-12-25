#!/usr/bin/env python3
"""P66 assets: profile backgrounds + theme poster cutouts (CR7, Knight)."""
from PIL import Image, ImageEnhance, ImageOps
from rembg import remove, new_session
import os

UP = "/home/z/my-project/upload"
OUT_BG = "/home/z/my-project/InspireTrade/client/public/backgrounds"
OUT_TH = "/home/z/my-project/InspireTrade/client/public"
os.makedirs(OUT_BG, exist_ok=True)

# ---- 1) profile background: skywalker (Anakin hood portrait) ----------------
im = Image.open(f"{UP}/pasted_image_1795520997056.jpg").convert("RGB")
w, h = im.size
nw = 900
im = im.resize((nw, int(h * nw / w)), Image.LANCZOS)
im.save(f"{OUT_BG}/skywalker.jpg", quality=82, optimize=True)
print("skywalker bg:", im.size, os.path.getsize(f"{OUT_BG}/skywalker.jpg"))

# ---- 2) profile background: knight in the flower field ----------------------
im = Image.open(f"{UP}/pasted_image_1795521261620.jpg").convert("RGB")
w, h = im.size
im = im.resize((900, int(h * 900 / w)), Image.LANCZOS)
im.save(f"{OUT_BG}/knight.jpg", quality=82, optimize=True)
print("knight bg:", im.size, os.path.getsize(f"{OUT_BG}/knight.jpg"))

# ---- 3) + 4) theme poster cutouts ------------------------------------------
session = new_session("u2net")

def cutout(src, dst, name, dark_boost=1.0, contrast=1.0):
    im = Image.open(src).convert("RGB")
    fg = remove(im, session=session)  # RGBA
    # trim fully transparent margins
    bbox = fg.getbbox()
    fg = fg.crop(bbox)
    w, h = fg.size
    nh = 900
    fg = fg.resize((int(w * nh / h), nh), Image.LANCZOS)
    if contrast != 1.0:
        r, g, b, a = fg.split()
        rgb = Image.merge("RGB", (r, g, b))
        rgb = ImageEnhance.Contrast(rgb).enhance(contrast)
        if dark_boost != 1.0:
            rgb = ImageEnhance.Brightness(rgb).enhance(dark_boost)
        fg = Image.merge("RGBA", (*rgb.split(), a))
    fg.save(dst, optimize=True)
    print(name, fg.size, os.path.getsize(dst))

# Ronaldo → CR7 poster (slight darkening so it sits well on dark UIs)
cutout(f"{UP}/pasted_image_1795521076617.jpg", f"{OUT_TH}/cr7.png", "cr7 poster", dark_boost=0.94)
# Dark knight → Knight poster (already grayscale-dark)
cutout(f"{UP}/pasted_image_1795521158889.jpg", f"{OUT_TH}/knight.png", "knight poster")
