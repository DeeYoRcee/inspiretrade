#!/usr/bin/env python3
"""P40-A — Vader theme background: use the user's Anakin Skywalker poster
(cropped from their screenshot) instead of the hand-drawn SVG silhouette,
correctly sized (portrait, right-anchored, bottom-aligned, edge-faded)."""
from PIL import Image
import re

# 1) crop the center pin out of the 1920x1080 Pinterest screenshot
src = Image.open("/home/z/my-project/upload/pasted_image_1795338515724.png").convert("RGB")
crop = src.crop((737, 168, 1186, 960))
crop.save("client/public/vader-anakin.jpg", quality=88)
print("cropped:", crop.size, "-> client/public/vader-anakin.jpg")

# 2) swap the CSS layers to use the image (glow follows the poster)
css = open("client/src/index.css").read()
before_pat = re.compile(r':root\[data-theme="vader"\] body::before \{.*?\n\}', re.S)
after_pat = re.compile(r':root\[data-theme="vader"\] body::after \{.*?\n\}', re.S)
assert before_pat.search(css), "vader ::before not found"
assert after_pat.search(css), "vader ::after not found"

new_before = ''':root[data-theme="vader"] body::before {
  content: "";
  position: fixed;
  inset: 0;
  z-index: -3;
  pointer-events: none;
  background:
    radial-gradient(ellipse 46% 44% at 74% 72%, rgb(220 38 38 / 0.16), transparent 66%),
    radial-gradient(ellipse 30% 22% at 76% 84%, rgb(220 38 38 / 0.2), transparent 72%);
  animation: it-vader-glow 7s ease-in-out infinite alternate;
}'''
new_after = ''':root[data-theme="vader"] body::after {
  content: "";
  position: fixed;
  right: 1.5vw;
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
  animation: it-vader-breathe 9s ease-in-out infinite alternate;
}'''
css = before_pat.sub(new_before.replace("\\", "\\\\"), css, count=1)
css = after_pat.sub(new_after.replace("\\", "\\\\"), css, count=1)
open("client/src/index.css", "w").write(css)
print("OK index.css vader poster")
