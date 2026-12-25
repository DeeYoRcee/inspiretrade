#!/usr/bin/env python3
"""P41b — ML background removal for the Anakin poster (rembg / isnet), then
alpha cleanup: kill residual semi-transparent wall pixels, save
client/public/vader-anakin.png + a dark-backdrop preview for inspection."""
from PIL import Image
import numpy as np
from rembg import remove, new_session

im = Image.open("client/public/vader-anakin.jpg").convert("RGB")
try:
    session = new_session("isnet-general-use")
except Exception as e:
    print("isnet unavailable, falling back to u2net:", e)
    session = new_session("u2net")

cut = remove(im, session=session)
cut = cut.convert("RGBA")
a = np.asarray(cut).copy()
alpha = a[..., 3]

# wall remnants sit at the borders of the frame — any pixel that is strongly
# wall-red AND still semi-transparent near the frame edge gets dropped
R = a[..., 0].astype(np.int16); G = a[..., 1].astype(np.int16); B = a[..., 2].astype(np.int16)
wallred = (R > 70) & (R - np.maximum(G, B) > 30)
h, w = alpha.shape
edge_zone = np.zeros((h, w), dtype=bool)
edge_zone[:14, :] = True; edge_zone[-14:, :] = True
edge_zone[:, :14] = True; edge_zone[:, -14:] = True
alpha[(alpha > 0) & (alpha < 200) & wallred] = 0          # soft red fringe → gone
alpha[wallred & edge_zone & (alpha < 255)] = 0            # red edge remnants
# despeckle tiny isolated opaque islands
from scipy import ndimage as ndi  # noqa
lbl, n = ndi.label(alpha > 0)
sizes = ndi.sum(np.ones_like(lbl), lbl, range(1, n + 1)) if n else []
for i, s in enumerate(sizes, start=1):
    if s < 40:
        alpha[lbl == i] = 0
a[..., 3] = alpha
Image.fromarray(a).save("client/public/vader-anakin.png")

prev = Image.new("RGB", (w, h), (11, 15, 22))
fg = Image.fromarray(a)
prev.paste(fg, (0, 0), fg)
prev.save("/tmp/anakin_preview2.jpg", quality=90)
print("opaque fraction:", round((alpha > 128).mean(), 3))
