#!/usr/bin/env python3
"""P192 R11 (owner) — the social/Telegram preview card: a clean 1200x630
banner with the InspireTrade wordmark CENTERED (the old preview grabbed the
raw logo.png, which read as a stretched strip on a grid background)."""
from PIL import Image

logo = Image.open('/home/z/my-project/client/public/logo.png').convert('RGBA')
W, H = 1200, 630

# dark canvas with a subtle vertical gradient like the site background
bg = Image.new('RGBA', (W, H))
px = bg.load()
for y in range(H):
    t = y / H
    r = int(10 + 6 * t)
    g = int(10 + 6 * t)
    b = int(15 + 8 * t)
    for x in range(W):
        px[x, y] = (r, g, b, 255)

# soft emerald glow behind the mark
glow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
gp = glow.load()
cx, cy = W // 2, H // 2
import math
for y in range(H):
    for x in range(0, W, 2):
        d = math.hypot((x - cx) / 520, (y - cy) / 210)
        if d < 1:
            a = int(26 * (1 - d) ** 2)
            gp[x, y] = (52, 211, 153, a)
bg = Image.alpha_composite(bg, glow)

# the wordmark, centered, 72% of the canvas width
target_w = int(W * 0.72)
ratio = logo.height / logo.width
logo_r = logo.resize((target_w, int(target_w * ratio)), Image.LANCZOS)
pos = ((W - logo_r.width) // 2, (H - logo_r.height) // 2)
bg.alpha_composite(logo_r, pos)

bg.convert('RGB').save('/home/z/my-project/client/public/og-banner.png', 'PNG')
print('og-banner saved', bg.size)
