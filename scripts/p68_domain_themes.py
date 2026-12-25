#!/usr/bin/env python3
"""P68 — domain migration (inspiretrade.site), CR7 gold palette, username
prompt removal, padded PWA icons (any + maskable)."""
import sys
from PIL import Image

def patch(path, pairs, label):
    s = open(path).read()
    for i, (a, b) in enumerate(pairs):
        n = s.count(a)
        if n != 1:
            print(f"FAIL {label} #{i}: count={n}"); sys.exit(1)
        s = s.replace(a, b)
    open(path, "w").write(s)
    print(f"ok: {label}")

OLD = "https://freetradejournal.gt.tc"
NEW = "https://inspiretrade.site"

# ---- 4) DOMAIN MIGRATION -----------------------------------------------------
IH = "client/index.html"
s = open(IH).read()
n = s.count(OLD)
assert n == 6, f"index.html old refs = {n}"
open(IH, "w").write(s.replace(OLD, NEW))
print(f"ok: index.html {n} domain refs → inspiretrade.site")

patch("client/public/robots.txt", [(OLD, NEW)], "robots.txt")
patch("client/public/sitemap.xml", [(OLD, NEW)], "sitemap.xml")

# ---- 1) USERNAME PROMPT: not required anymore --------------------------------
AP = "client/src/App.tsx"
patch(AP, [
    ('import { UsernamePrompt } from "@/components/UsernamePrompt";\n', ""),
    ('      <UsernamePrompt />\n', ""),
], "username prompt removed")

# ---- 2) CR7 → black + gold (Skywalker stays red-black; f1 stays red) ---------
CSS = "client/src/index.css"
patch(CSS, [
    ('''  :root[data-theme="cr7"] {
    color-scheme: dark;
    /* CR7 — United red, chalk white, carbon black */
    --background: 0 24% 4%; --foreground: 0 0% 96%; --card: 0 18% 7%; --card-foreground: 0 0% 96%; --popover: 0 18% 8%; --popover-foreground: 0 0% 96%; --primary: 0 84% 52%; --primary-foreground: 0 0% 99%; --secondary: 0 8% 14%; --secondary-foreground: 0 0% 94%; --muted: 0 8% 12%; --muted-foreground: 0 0% 64%; --accent: 0 26% 16%; --accent-foreground: 0 0% 97%; --destructive: 0 84% 55%; --destructive-foreground: 0 0% 100%; --success: 144 61% 45%; --success-foreground: 0 0% 100%; --border: 0 10% 17%; --input: 0 10% 17%; --ring: 0 84% 52%;
  }''',
     '''  :root[data-theme="cr7"] {
    color-scheme: dark;
    /* CR7 — carbon black + championship gold (P68 user request: the old
       red palette was indistinguishable from the red-black Skywalker and
       F1 themes; gold is CR7's own brand color and clearly distinct) */
    --background: 40 22% 4%; --foreground: 42 20% 96%; --card: 40 18% 7%; --card-foreground: 42 20% 96%; --popover: 40 18% 8%; --popover-foreground: 42 20% 96%; --primary: 43 78% 55%; --primary-foreground: 40 30% 6%; --secondary: 40 10% 14%; --secondary-foreground: 42 16% 94%; --muted: 40 10% 12%; --muted-foreground: 42 8% 66%; --accent: 42 24% 16%; --accent-foreground: 44 24% 97%; --destructive: 0 84% 55%; --destructive-foreground: 0 0% 100%; --success: 144 61% 45%; --success-foreground: 0 0% 100%; --border: 42 12% 17%; --input: 42 12% 17%; --ring: 43 78% 55%;
  }'''),
    (''':root[data-theme="cr7"]    { --term-bg: #0b0505; --term-pane: #090404; --term-solid: #190a0a; --term-panel: rgb(25 10 10 / 0.92); --term-panel-95: rgb(25 10 10 / 0.96); --term-border: rgb(220 38 38 / 0.45); --term-border2: rgb(74 20 20 / 0.6); }''',
     ''':root[data-theme="cr7"]    { --term-bg: #0b0805; --term-pane: #090604; --term-solid: #191207; --term-panel: rgb(25 18 10 / 0.92); --term-panel-95: rgb(25 18 10 / 0.96); --term-border: rgb(234 179 8 / 0.4); --term-border2: rgb(74 58 20 / 0.6); }'''),
    (''':root[data-theme="cr7"] body::before {
  content: "";
  position: fixed;
  inset: 0;
  z-index: -3;
  pointer-events: none;
  background:
    radial-gradient(ellipse 42% 40% at 72% 72%, rgb(220 38 38 / 0.16), transparent 66%),
    radial-gradient(ellipse 26% 18% at 72% 88%, rgb(220 38 38 / 0.2), transparent 72%);
  animation: it-cr7-glow 7s ease-in-out infinite alternate;
}''',
     ''':root[data-theme="cr7"] body::before {
  content: "";
  position: fixed;
  inset: 0;
  z-index: -3;
  pointer-events: none;
  background:
    radial-gradient(ellipse 42% 40% at 72% 72%, rgb(234 179 8 / 0.13), transparent 66%),
    radial-gradient(ellipse 26% 18% at 72% 88%, rgb(234 179 8 / 0.17), transparent 72%);
  animation: it-cr7-glow 7s ease-in-out infinite alternate;
}'''),
], "cr7 gold palette")

TC = "client/src/lib/theme-context.tsx"
patch(TC, [
    ('cr7: "#0b0505"', 'cr7: "#0b0805"'),
], "cr7 swatch")

# ---- 3) PWA ICONS: padded "any" + a real maskable variant --------------------
LOGO = Image.open("client/public/logo.png").convert("RGBA")
LW, LH = LOGO.size  # 1600 × 147
BG = (10, 10, 15, 255)  # manifest background_color #0a0a0f

def build_icon(size, logo_w_ratio):
    canvas = Image.new("RGBA", (size, size), BG)
    w = int(size * logo_w_ratio)
    h = max(1, int(w * LH / LW))
    logo = LOGO.resize((w, h), Image.LANCZOS)
    canvas.alpha_composite(logo, ((size - w) // 2, (size - h) // 2))
    return canvas

build_icon(512, 0.86).save("client/public/icon-512.png")
build_icon(192, 0.86).save("client/public/icon-192.png")
build_icon(512, 0.58).save("client/public/icon-maskable-512.png")  # inside the 80% safe zone
build_icon(64, 0.88).save("client/public/favicon.png")
print("ok: icons regenerated (any + maskable)")

MF = "client/public/manifest.json"
s = open(MF).read()
a = '''    {
      "src": "/icon-512.png",
      "sizes": "512x512",
      "type": "image/png",
      "purpose": "maskable"
    }'''
b = '''    {
      "src": "/icon-maskable-512.png",
      "sizes": "512x512",
      "type": "image/png",
      "purpose": "maskable"
    }'''
assert s.count(a) == 1
open(MF, "w").write(s.replace(a, b))
print("ok: manifest maskable entry")

print("P68 SCRIPT DONE")
