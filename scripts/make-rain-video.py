#!/usr/bin/env python3
"""P84.1 — terminal background video: procedural RAIN loop.

640x360 @ 30fps, 8s (240 frames) — mathematically SEAMLESS: every drop's
position is (y0 + v*t) mod P with v chosen so 240*v is an exact multiple of
P, so frame 240 == frame 0. Dark navy-gold palette matches the terminal.
Output: client/public/videos/rain.mp4 (H.264, ~200KB).
"""
import numpy as np
from PIL import Image, ImageDraw
import imageio.v2 as imageio

W, H, FPS, N = 640, 360, 30, 240
P = H + 60  # wrap period (drops travel 60px past the bottom before wrapping)

# dark vertical gradient: deep navy → near-black (terminal-friendly)
grad = np.zeros((H, W, 3), dtype=np.uint8)
top = np.array([10, 14, 26], dtype=float)
bot = np.array([4, 5, 10], dtype=float)
for y in range(H):
    t = y / (H - 1)
    grad[y, :] = (top * (1 - t) + bot * t).astype(np.uint8)

rng = np.random.default_rng(84)
# drops: (x, y0, speed, length, alpha) — P84.2 (owner): the rain was TOO FAST
# and too dense; slower speeds + fewer drops read as clear individual streaks.
# Seamless family: base = P/N = 1.75 px/frame, speeds = m*base (m=1,2,3).
speeds = [s for s in (1.75, 3.5, 5.25) for _ in range(30)]
drops = []
for i, v in enumerate(speeds):
    drops.append((
        int(rng.integers(0, W)),
        int(rng.integers(0, P)),
        v,
        int(rng.integers(16, 34)),
        float(rng.uniform(0.24, 0.52)),
    ))

writer = imageio.get_writer(
    "client/public/videos/rain.mp4", fps=FPS, codec="libx264",
    macro_block_size=1, output_params=["-crf", "30", "-pix_fmt", "yuv420p"],
)

for t in range(N):
    frame = Image.fromarray(grad.copy())
    dr = ImageDraw.Draw(frame, "RGBA")
    # slow mist band — sine with a full 240-frame period (seamless)
    mist_phase = 2 * np.pi * t / N
    mist_y = int(H * 0.62 + 18 * np.sin(mist_phase))
    dr.rectangle([0, mist_y - 46, W, mist_y + 46], fill=(120, 140, 180, 10))
    for x, y0, v, ln, a in drops:
        y = (y0 + v * t) % P
        alpha = int(150 * a)
        # rain streak: slightly slanted line, brighter head
        dr.line([(x, y - ln), (x - 2, y)], fill=(170, 195, 235, alpha), width=1)
        dr.line([(x - 2, y), (x - 2, y - 3)], fill=(210, 228, 255, min(255, alpha + 60)), width=1)
    writer.append_data(np.asarray(frame))

writer.close()
print("rain.mp4 written")
