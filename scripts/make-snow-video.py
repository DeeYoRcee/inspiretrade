#!/usr/bin/env python3
"""P84.2 — terminal background video: procedural SNOW loop (site snow theme).

Matches the site's `snow` theme palette: night-blue surfaces (#060b14 →
#0a1424), icy silver-cyan accent (#7dd3fc), snow-white flakes (#f8fafc).
640x360 @ 30fps, 8s (240 frames), mathematically SEAMLESS:
  - fall: y = (y0 + v*t) mod P with v = m*(P/N)  → wraps exactly at N
  - drift: x = x0 + A*sin(2π(t/T + φ)) with T | N → wraps exactly at N
Output: client/public/videos/snow.mp4 (H.264, ~200KB).
"""
import numpy as np
from PIL import Image, ImageDraw
import imageio.v2 as imageio

W, H, FPS, N = 640, 360, 30, 240
P = H + 44  # flake wrap period

# night-blue vertical gradient (snow theme surfaces) + icy horizon glow
grad = np.zeros((H, W, 3), dtype=np.uint8)
top = np.array([8, 14, 28], dtype=float)     # #080e1c-ish night blue
bot = np.array([4, 8, 16], dtype=float)      # deeper floor
glow_y, glow_h, glow_c = int(H * 0.66), 60, np.array([26, 48, 76], dtype=float)
for y in range(H):
    t = y / (H - 1)
    px = top * (1 - t) + bot * t
    g = np.exp(-((y - glow_y) ** 2) / (2 * (glow_h / 2) ** 2))
    grad[y, :] = np.clip(px + glow_c * g * 0.35, 0, 255).astype(np.uint8)

rng = np.random.default_rng(184)
# flakes: (x, y0, v, r, alpha, driftA, driftT, phase)
base_v = P / N  # 1.683 px/frame — slow drift down
flakes = []
for _ in range(90):
    flakes.append((
        int(rng.integers(0, W)),
        float(rng.uniform(0, P)),
        base_v * float(rng.choice([1, 1, 2, 2, 3])),          # slow family
        float(rng.uniform(1.0, 2.6)),                          # radius px
        float(rng.uniform(0.35, 0.9)),                         # alpha
        float(rng.uniform(4, 14)),                             # drift amplitude
        float(rng.choice([120, 160, 240])),                    # drift period (divides N)
        float(rng.uniform(0, 2 * np.pi)),                      # phase
    ))

writer = imageio.get_writer(
    "client/public/videos/snow.mp4", fps=FPS, codec="libx264",
    macro_block_size=1, output_params=["-crf", "30", "-pix_fmt", "yuv420p"],
)

for t in range(N):
    frame = Image.fromarray(grad.copy())
    dr = ImageDraw.Draw(frame, "RGBA")
    for x, y0, v, r, a, drift_a, drift_t, ph in flakes:
        y = (y0 + v * t) % P
        x_t = (x + drift_a * np.sin(2 * np.pi * t / drift_t + ph)) % W
        # nearer (bigger/faster) flakes slightly brighter; icy-cyan tint on a few
        alpha = int(220 * a)
        color = (200, 228, 252, alpha) if r > 1.8 else (248, 250, 252, alpha)
        dr.ellipse([x_t - r, y - r, x_t + r, y + r], fill=color)
    writer.append_data(np.asarray(frame))

writer.close()
print("snow.mp4 written")
