#!/usr/bin/env python3
"""Phase 64 — favicon/PWA/social assets from the EXISTING InspireTrade logo.

Source of truth: client/public/logo.png (1600x147 wordmark). The full
wordmark is unreadable at 16-48px, so compact sizes use the brand's own
bull-horns "T" glyph (cropped from the wordmark) on the brand dark #0a0a0f —
identity preserved, tab/bookmark sizes readable.
"""
from PIL import Image, ImageDraw, ImageOps
import os

ROOT = "/home/z/my-project/InspireTrade/client/public"
BG = (10, 10, 15, 255)  # #0a0a0f brand dark

logo = Image.open(os.path.join(ROOT, "logo.png")).convert("RGBA")

# 1) crop the horns-T of "TRADE" (region located visually: x ~880-1045)
glyph = logo.crop((875, 0, 1050, 147))
bbox = glyph.getbbox()  # trim to actual ink
glyph = glyph.crop(bbox)
print("glyph size:", glyph.size)
glyph.save("/tmp/p64_glyph.png")

def render_icon(size: int, glyph_ratio: float = 0.66) -> Image.Image:
    """Dark square + centered glyph at glyph_ratio of the canvas width."""
    canvas = Image.new("RGBA", (size, size), BG)
    g = glyph.copy()
    target_w = int(size * glyph_ratio)
    target_h = int(g.size[1] * target_w / g.size[0])
    if target_h > int(size * glyph_ratio) * 2:  # sanity cap
        target_h = int(size * glyph_ratio)
        target_w = int(g.size[0] * target_h / g.size[1])
    g = g.resize((target_w, max(1, target_h)), Image.LANCZOS)
    canvas.alpha_composite(g, ((size - target_w) // 2, (size - target_h) // 2))
    return canvas

def render_wordmark_banner(size: int) -> Image.Image:
    """Dark square + full wordmark band across the middle (192/512 style)."""
    canvas = Image.new("RGBA", (size, size), BG)
    w = int(size * 0.86)
    h = max(1, int(logo.size[1] * w / logo.size[0]))
    lm = logo.resize((w, h), Image.LANCZOS)
    canvas.alpha_composite(lm, ((size - w) // 2, (size - h) // 2))
    return canvas

# 2) favicon PNGs (glyph)
for s in (16, 32, 48):
    render_icon(s, 0.7).save(os.path.join(ROOT, f"favicon-{s}.png"))
print("favicon pngs ok")

# 3) favicon.ico (16/32/48 glyph frames from a 256 master)
master = render_icon(256, 0.7)
master.save(os.path.join(ROOT, "favicon.ico"), sizes=[(16, 16), (32, 32), (48, 48)])
print("favicon.ico ok")

# 4) apple-touch-icon 180 (glyph on brand dark; iOS rounds the corners)
render_icon(180, 0.62).convert("RGB").save(os.path.join(ROOT, "apple-touch-icon.png"))
print("apple-touch ok")

# 5) regenerate the PWA icons from the same wordmark for crispness
render_wordmark_banner(192).save(os.path.join(ROOT, "icon-192.png"))
render_wordmark_banner(512).save(os.path.join(ROOT, "icon-512.png"))
m = render_wordmark_banner(512)
# maskable: shrink content into the 80% safe zone
canvas = Image.new("RGBA", (512, 512), BG)
inner = m.resize((410, 410), Image.LANCZOS)
canvas.alpha_composite(inner, ((512 - 410) // 2, (512 - 410) // 2))
canvas.convert("RGB").save(os.path.join(ROOT, "icon-maskable-512.png"))
print("pwa icons ok")

# 6) og-image 1200x630 — wordmark centered on brand dark + domain line
og = Image.new("RGB", (1200, 630), (10, 10, 15))
draw = ImageDraw.Draw(og)
# subtle radial-ish vignette: two soft rectangles lighter than bg
for i, alpha in ((300, 6), (520, 4)):
    draw.rounded_rectangle((600 - i, 315 - i, 600 + i, 315 + i), radius=i, fill=(16, 18, 26))
w = 780
h = max(1, int(logo.size[1] * w / logo.size[0]))
lm = logo.resize((w, h), Image.LANCZOS)
og.paste(lm, ((1200 - w) // 2, 315 - h // 2 - 20), lm)
try:
    font = ImageFont = __import__("PIL.ImageFont", fromlist=["truetype"]).truetype(
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 34)
    fdom = font
except Exception:
    fdom = None
if fdom:
    text = "inspiretrade.site"
    tw = draw.textlength(text, font=fdom)
    draw.text(((1200 - tw) // 2, 315 + h // 2 + 18), text, font=fdom, fill=(120, 130, 145))
og.save(os.path.join(ROOT, "og-image.png"))
print("og-image ok")

# verify all files exist with nonzero sizes
for f in ("favicon.ico", "favicon-16.png", "favicon-32.png", "favicon-48.png",
          "apple-touch-icon.png", "icon-192.png", "icon-512.png",
          "icon-maskable-512.png", "og-image.png"):
    pth = os.path.join(ROOT, f)
    im = Image.open(pth)
    print(f"{f}: {im.size} {os.path.getsize(pth)}B")
