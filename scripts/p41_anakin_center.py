#!/usr/bin/env python3
"""P41 — Vader theme: center the Anakin poster and strip its red backdrop.
The backdrop is a smooth red wall; the figure is a dark silhouette, so the
wall is found as the border-connected region of strongly red-dominant pixels
(flood fill) — his rim-lit face/hair stay because they are enclosed by the
dark outline. Output: client/public/vader-anakin.png with alpha + CSS patch
(centered, no left-edge mask, glow re-centered)."""
from PIL import Image, ImageFilter
import numpy as np
from collections import deque

im = Image.open("client/public/vader-anakin.jpg").convert("RGB")
a = np.asarray(im).astype(np.int16)
h, w, _ = a.shape
R, G, B = a[..., 0], a[..., 1], a[..., 2]
wallish = (R > 60) & (R - np.maximum(G, B) > 32)

# flood fill from the borders, constrained to wall-ish pixels
bg = np.zeros((h, w), dtype=bool)
q = deque()
for x in range(w):
    q.append((0, x)); q.append((h - 1, x))
for y in range(h):
    q.append((y, 0)); q.append((y, w - 1))
while q:
    y, x = q.popleft()
    if y < 0 or y >= h or x < 0 or x >= w or bg[y, x] or not wallish[y, x]:
        continue
    bg[y, x] = True
    q.extend(((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)))
print("bg fraction:", round(bg.mean(), 3))

# 1px dilation so the red fringe at the silhouette edge goes too
bgm = Image.fromarray((bg * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(3))
alpha = 255 - np.asarray(bgm.filter(ImageFilter.GaussianBlur(1.4)), dtype=np.int16)
alpha = np.clip(alpha, 0, 255)
alpha[alpha < 50] = 0  # kill jpeg-noise speckles in the stripped area

out = np.dstack([np.asarray(im), alpha.astype(np.uint8)])
Image.fromarray(out, "RGBA").save("client/public/vader-anakin.png")

# preview over the app's dark backdrop for a visual check
prev = Image.new("RGB", (w, h), (11, 15, 22))
prev.paste(Image.fromarray(out, "RGBA"), (0, 0), Image.fromarray(out, "RGBA"))
prev.save("/tmp/anakin_preview.jpg", quality=90)
print("saved vader-anakin.png + preview")

# ---- CSS: centered, transparent png, no mask, glow centered ---------------
css = open("client/src/index.css").read()
old_after = '''  right: 1.5vw;
  bottom: 0;
  z-index: -2;
  height: min(88vh, 820px);
  max-width: min(60vw, 560px);
  aspect-ratio: 449 / 792;
  pointer-events: none;
  opacity: 0.92;
  background: url("/vader-anakin.jpg") center bottom / contain no-repeat;
  /* fade the left edge into the UI so the poster never reads as a pasted box */
  -webkit-mask-image: linear-gradient(100deg, transparent 0%, black 22%);
  mask-image: linear-gradient(100deg, transparent 0%, black 22%);
  animation: it-vader-breathe 9s ease-in-out infinite alternate;'''
new_after = '''  left: 0;
  right: 0;
  bottom: 0;
  z-index: -2;
  margin: 0 auto;
  height: min(92vh, 900px);
  max-width: min(88vw, 620px);
  aspect-ratio: 449 / 792;
  pointer-events: none;
  opacity: 0.94;
  background: url("/vader-anakin.png") center bottom / contain no-repeat;
  animation: it-vader-breathe 9s ease-in-out infinite alternate;'''
assert old_after in css, "::after block drifted"
css = css.replace(old_after, new_after, 1)

old_glow = '''    radial-gradient(ellipse 46% 44% at 74% 72%, rgb(220 38 38 / 0.16), transparent 66%),
    radial-gradient(ellipse 30% 22% at 76% 84%, rgb(220 38 38 / 0.2), transparent 72%);'''
new_glow = '''    radial-gradient(ellipse 44% 42% at 50% 70%, rgb(220 38 38 / 0.15), transparent 66%),
    radial-gradient(ellipse 30% 20% at 50% 82%, rgb(220 38 38 / 0.18), transparent 72%);'''
assert old_glow in css, "::before glow drifted"
css = css.replace(old_glow, new_glow, 1)

# margin-auto centering — the keyframes must not translate anymore
old_kf = '''  from { transform: translateX(-50%) scale(1); opacity: 0.72; }
  to { transform: translateX(-50%) scale(1.05); opacity: 0.95; }'''
new_kf = '''  from { transform: scale(1); opacity: 0.72; }
  to { transform: scale(1.05); opacity: 0.95; }'''
assert old_kf in css, "breathe keyframes drifted"
css = css.replace(old_kf, new_kf, 1)
open("client/src/index.css", "w").write(css)
print("CSS patched: centered + transparent png + centered glow")
