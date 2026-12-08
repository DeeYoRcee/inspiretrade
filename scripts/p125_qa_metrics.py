#!/usr/bin/env python3
"""P125 QA metrics: per-scene luminance (visibility) + frame-diff (motion)."""
from PIL import Image
import sys

CELL_W, CELL_H, PAD_X, PAD_Y, COLS = 490, 278, 12, 12, 2  # cell + border/gap approx
ART_W, ART_H = 480, 270

def cells(img):
    px = img.convert("RGB")
    for i in range(10):
        col, row = i % COLS, i // COLS
        x0 = PAD_X + col * (CELL_W + 10)
        y0 = PAD_Y + row * (CELL_H + 10)
        yield i, px.crop((x0, y0, x0 + ART_W, y0 + ART_H))

def metrics(a, b):
    pa, pb = a.load(), b.load()
    w, h = a.size
    tot_lum = 0
    diff_px = 0
    total = w * h
    # candle-zone (center band) luminance for readability check
    band_lum = 0
    band_n = 0
    for y in range(0, h, 2):
        for x in range(0, w, 2):
            r1, g1, b1 = pa[x, y]
            r2, g2, b2 = pb[x, y]
            lum = 0.2126 * r1 + 0.7152 * g1 + 0.0722 * b1
            tot_lum += lum
            if abs(r1 - r2) + abs(g1 - g2) + abs(b1 - b2) > 24:
                diff_px += 1
            if h * 0.3 < y < h * 0.72 and w * 0.1 < x < w * 0.75:
                band_lum += lum
                band_n += 1
    mean_lum = tot_lum / (total / 4)
    diff_pct = 100 * diff_px / (total / 4)
    return mean_lum, diff_pct, band_lum / max(1, band_n)

s1 = Image.open("/tmp/bgqa3d/sheet1.png")
s2 = Image.open("/tmp/bgqa3d/sheet2.png")
names = ["Bull vs Bear", "Trading Universe", "Golden Empire", "Bitcoin Dimension", "Wall Street 3D",
         "Neon Market", "Liquid Chrome", "Cyberpunk Trader", "Diamond Vault", "Cosmic Finance"]
print(f"{'scene':<18}{'lum(0-255)':>11}{'motion%':>9}{'candle-band lum':>17}  verdict")
warn = 0
for i, (c1, c2) in enumerate(zip(cells(s1), cells(s2))):
    lum, diff, band = metrics(c1[1], c2[1])
    vis = "OK" if lum >= 14 else "TOO DIM"
    mot = "OK" if diff >= 2.5 else "TOO STATIC"
    rd = "OK" if band <= 120 else "CANDLE ZONE BRIGHT"
    if "OK" not in (vis, mot, rd) or "TOO" in vis + mot or "BRIGHT" in rd:
        warn += 1
    print(f"{names[i]:<18}{lum:>11.1f}{diff:>9.1f}{band:>17.1f}  {vis}/{mot}/{rd}")
print("WARNINGS:", warn)
sys.exit(1 if warn else 0)
