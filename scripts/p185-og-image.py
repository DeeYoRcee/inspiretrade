#!/usr/bin/env python3
"""P185 R1 (owner task 2) — regenerate the Open Graph image: the old asset had
"inspiretrade.site" baked into the artwork (visible in Telegram link previews).
New 1200x630 card: dark glass surface, subtle green ambient light, the real
logo wordmark, the new tagline and the .app domain."""
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H = 1200, 630
img = Image.new("RGB", (W, H), (10, 12, 16))
d = ImageDraw.Draw(img)

# ambient green glow (top-left) + faint grid
glow = Image.new("RGB", (W, H), (0, 0, 0))
gd = ImageDraw.Draw(glow)
gd.ellipse((-260, -220, 560, 380), fill=(12, 78, 48))
gd.ellipse((760, 300, 1500, 900), fill=(10, 62, 40))
glow = glow.filter(ImageFilter.GaussianBlur(180))
img = Image.blend(img, Image.composite(glow, img, Image.new("L", (W, H), 110)), 0.75)
d = ImageDraw.Draw(img)
for x in range(0, W, 60):
    d.line([(x, 0), (x, H)], fill=(255, 255, 255, 6), width=1)
for y in range(0, H, 60):
    d.line([(0, y), (W, y)], fill=(255, 255, 255, 5), width=1)

FONT_DIR = "/usr/share/fonts/truetype/dejavu/"
def font(sz, bold=True):
    return ImageFont.truetype(FONT_DIR + ("DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"), sz)

# the real wordmark from the shipped logo asset
logo = Image.open("/home/z/my-project/client/public/logo.png").convert("RGBA")
scale = 640 / logo.width
logo = logo.resize((640, int(logo.height * scale)), Image.LANCZOS)
img.paste(logo, ((W - logo.width) // 2, 130), logo)

# tagline
tag = "Everything about trading. All in one place."
tw = d.textlength(tag, font=font(40))
d.text(((W - tw) / 2, 386), tag, font=font(40), fill=(210, 216, 224))

# domain pill
pill = "inspiretrade.app"
pf = font(34)
pw = d.textlength(pill, font=pf)
px, py = (W - pw) / 2 - 34, 470
d.rounded_rectangle((px, py, px + pw + 68, py + 74), radius=37, fill=(16, 20, 26), outline=(52, 199, 123), width=2)
d.text((px + 34, py + 20), pill, font=pf, fill=(70, 220, 140))

img.save("/home/z/my-project/client/public/og-image.png", "PNG")
print("og-image regenerated", img.size)
