#!/usr/bin/env python3
"""P89 — terminal background videos: BRIGHTER + SLOWER (owner: both loops
were too dim and too fast).

Changes vs P84.2:
  - 16 s seamless loop (N=480) instead of 8 s → the seamless speed family
    halves: v = m*(P/N), so m=1..3 now crawls instead of rushing.
  - Rain: 90 drops (was 90 at 8s → now effectively sparser per second),
    alpha 0.24-0.52 → 0.55-0.95, longer streaks 26-52 px, brighter heads,
    stronger mist band. Reads as real rain on a dark terminal.
  - Snow: 130 flakes, radius 1.2-3.4 px, alpha 0.55-1.0, near-white.
Both stay mathematically seamless: y = (y0 + v*t) mod P with v = m*P/N.
"""
import numpy as np
from PIL import Image, ImageDraw
import imageio.v2 as imageio

N = 480  # 16 s @ 30 fps — the longer loop halves every seamless speed


def make_rain():
    W, H, FPS = 640, 360, 30
    P = H + 60
    grad = np.zeros((H, W, 3), dtype=np.uint8)
    top = np.array([10, 14, 26], dtype=float)
    bot = np.array([4, 5, 10], dtype=float)
    for y in range(H):
        t = y / (H - 1)
        grad[y, :] = (top * (1 - t) + bot * t).astype(np.uint8)

    rng = np.random.default_rng(84)
    base = P / N  # 0.875 px/frame — half of the 8 s loop's base
    speeds = [s for s in (base, 2 * base, 3 * base) for _ in range(30)]
    drops = []
    for v in speeds:
        drops.append((
            int(rng.integers(0, W)),
            int(rng.integers(0, P)),
            v,
            int(rng.integers(26, 52)),
            float(rng.uniform(0.55, 0.95)),
        ))

    writer = imageio.get_writer(
        "client/public/videos/rain.mp4", fps=FPS, codec="libx264",
        macro_block_size=1, output_params=["-crf", "28", "-pix_fmt", "yuv420p"],
    )
    for t in range(N):
        frame = Image.fromarray(grad.copy())
        dr = ImageDraw.Draw(frame, "RGBA")
        mist_phase = 2 * np.pi * t / N
        mist_y = int(H * 0.62 + 18 * np.sin(mist_phase))
        dr.rectangle([0, mist_y - 46, W, mist_y + 46], fill=(120, 140, 180, 18))
        for x, y0, v, ln, a in drops:
            y = (y0 + v * t) % P
            alpha = int(210 * a)
            # bright slanted streak + strong head — reads as a real drop
            dr.line([(x, y - ln), (x - 2, y)], fill=(185, 205, 240, alpha), width=1)
            dr.line([(x - 2, y), (x - 2, y - 4)], fill=(235, 244, 255, min(255, alpha + 70)), width=1)
        writer.append_data(np.asarray(frame))
    writer.close()
    print("rain.mp4 written")


def make_snow():
    W, H, FPS = 640, 360, 30
    P = H + 44
    grad = np.zeros((H, W, 3), dtype=np.uint8)
    top = np.array([8, 14, 28], dtype=float)
    bot = np.array([4, 8, 16], dtype=float)
    glow_y, glow_h, glow_c = int(H * 0.66), 60, np.array([26, 48, 76], dtype=float)
    for y in range(H):
        t = y / (H - 1)
        px = top * (1 - t) + bot * t
        g = np.exp(-((y - glow_y) ** 2) / (2 * (glow_h / 2) ** 2))
        grad[y, :] = np.clip(px + glow_c * g * 0.35, 0, 255).astype(np.uint8)

    rng = np.random.default_rng(184)
    base = P / N  # ~0.81 px/frame — a slow drift
    flakes = []
    for _ in range(130):
        flakes.append((
            int(rng.integers(0, W)),
            float(rng.uniform(0, P)),
            base * float(rng.choice([1, 1, 2, 2, 3])),
            float(rng.uniform(1.2, 3.4)),
            float(rng.uniform(0.55, 1.0)),
            float(rng.uniform(4, 14)),
            float(rng.choice([160, 240, 480])),  # drift period must divide N
            float(rng.uniform(0, 2 * np.pi)),
        ))

    writer = imageio.get_writer(
        "client/public/videos/snow.mp4", fps=FPS, codec="libx264",
        macro_block_size=1, output_params=["-crf", "28", "-pix_fmt", "yuv420p"],
    )
    for t in range(N):
        frame = Image.fromarray(grad.copy())
        dr = ImageDraw.Draw(frame, "RGBA")
        for x, y0, v, r, a, drift_a, drift_t, ph in flakes:
            y = (y0 + v * t) % P
            x_t = (x + drift_a * np.sin(2 * np.pi * t / drift_t + ph)) % W
            alpha = int(255 * a)
            color = (215, 238, 255, alpha) if r > 2.0 else (255, 255, 255, alpha)
            dr.ellipse([x_t - r, y - r, x_t + r, y + r], fill=color)
        writer.append_data(np.asarray(frame))
    writer.close()
    print("snow.mp4 written")


if __name__ == "__main__":
    make_rain()
    make_snow()
