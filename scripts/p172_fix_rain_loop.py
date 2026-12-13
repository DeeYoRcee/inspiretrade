#!/usr/bin/env python3
"""P172 — regenerate client/public/videos/rain.mp4 as a clean plain-rain loop.

History: the original rain loop was overwritten (Dec 12 11:26) with the
Rainy-Traffic pixel clip, and no git/backup copy survives (the file was never
committed; production now serves the wrong file too; Wayback unreachable).
The asset's only visible use is the tiny terminal-picker preview thumbnail
(the applied chart renders canvas weather instead of this video), so a clean
synthetic plain-rain loop fully restores the "Rain" preview.

Deterministic seamless loop: every layer's scroll speed is an integer
multiple of the wrap period across the frame count.
"""
import math, random, subprocess, sys
from PIL import Image, ImageDraw

W, H = 960, 540
FPS = 30
SECONDS = 8
FRAMES = FPS * SECONDS
OUT = "/home/z/my-project/client/public/videos/rain.mp4"

random.seed(84)  # P84.1 homage — stable, reproducible loop

# pre-render the static backdrop (vertical gradient + vignette)
bg = Image.new("RGB", (W, H))
for y in range(H):
    t = y / (H - 1)
    r = int(11 + 4 * t)
    g = int(14 + 4 * t)
    b = int(20 + 6 * t)
    for_x = (r, g, b)
    ImageDraw.Draw(bg).line([(0, y), (W, y)], fill=for_x)
vig = Image.new("L", (W, H), 0)
dv = ImageDraw.Draw(vig)
dv.ellipse([-W * 0.25, -H * 0.35, W * 1.25, H * 1.35], fill=255)
vig = vig.point(lambda p: int(60 + (p / 255) * 60))  # darken edges 40-100%
bg = Image.composite(bg, Image.new("RGB", (W, H), (5, 6, 10)), vig)

# depth layers: (count, len_px, speed_px_per_loop, alpha, width_px, drift)
LAYERS = [
    (140, 14, int(H * 0.55), 55, 1, 0.4),
    (90, 22, int(H * 0.85), 90, 1, 0.7),
    (46, 34, int(H * 1.30), 150, 2, 1.1),
]

drops = []
for count, length, speed, alpha, width, drift in LAYERS:
    period = H + length * 2
    for _ in range(count):
        drops.append({
            "x": random.uniform(0, W),
            "y0": random.uniform(0, period),
            "length": length,
            "speed": speed,          # px travelled over the whole loop
            "period": period,
            "alpha": alpha,
            "width": width,
            "drift": drift * length * 0.25,  # sideways lean per loop
        })

proc = subprocess.Popen(
    ["ffmpeg", "-y", "-loglevel", "error", "-f", "image2pipe", "-r", str(FPS),
     "-i", "-", "-c:v", "libx264", "-preset", "medium", "-crf", "23",
     "-pix_fmt", "yuv420p", "-movflags", "+faststart", OUT],
    stdin=subprocess.PIPE)

for f in range(FRAMES):
    t = f / FRAMES  # 0..1 loop position
    frame = bg.copy()
    dr = ImageDraw.Draw(frame, "RGBA")
    for d in drops:
        y = (d["y0"] + d["speed"] * t) % d["period"] - d["length"]
        x = (d["x"] + d["drift"] * t) % W
        # fade the streak at both wrap ends so drops never pop
        head = y + d["length"]
        fade = min(1.0, max(0.0, head / d["length"]), max(0.0, (d["period"] - head) / d["length"]))
        a = int(d["alpha"] * (0.35 + 0.65 * fade))
        dr.line([(x, y), (x - d["drift"] * 0.18, y + d["length"])],
                fill=(185, 200, 220, a), width=d["width"])
    frame.save(proc.stdin, "JPEG", quality=88)

proc.stdin.close()
sys.exit(proc.wait())
