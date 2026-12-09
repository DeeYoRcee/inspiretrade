#!/usr/bin/env python3
"""P137 — (1) UZS equivalent only for Uzcard (Uzbekistan) picks;
(2) the three P135 wallpaper themes re-backed by the owner's new
high-quality images on every surface (profile, site theme, terminal),
cover-fit so nothing is cropped or gaps at top/bottom; legacy ids remap
so saved preferences never go blank; the 10 MB of retired loops deleted."""
import io, os, shutil
from PIL import Image, ImageFilter

BASE = "/home/z/my-project/"
def rd(p): return io.open(BASE + p, encoding="utf-8").read()
def wr(p, s): io.open(BASE + p, "w", encoding="utf-8").write(s); print(f"OK  {p}")
def rep(s, old, new, what):
    assert s.count(old) == 1, f"{what}: count={s.count(old)}"
    return s.replace(old, new)

# ---------- A. assets: jfif -> 1600x900 jpg (LANCZOS + light sharpen) ----------
JOBS = [
    ("upload/fallen crown.jfif",   "client/public/backgrounds/fallen-crown.jpg"),
    ("upload/Без названия (2).jfif", "client/public/backgrounds/crimson-moon.jpg"),
    ("upload/Без названия (3).jfif", "client/public/backgrounds/gt3-rs.jpg"),
]
for src, dst in JOBS:
    im = Image.open(BASE + src).convert("RGB")
    im = im.resize((1600, 900), Image.LANCZOS)
    im = im.filter(ImageFilter.UnsharpMask(radius=1.6, percent=70, threshold=2))
    im.save(BASE + dst, quality=82, optimize=True)
    print("ASSET", dst, im.size, os.path.getsize(BASE + dst), "bytes")
# the retired P135 loops + the old RB22 wallpaper leave the repo (-10.6 MB)
for gone in ["client/public/videos/fallen-knight.mp4", "client/public/videos/warrior.mp4", "client/public/backgrounds/rb22.jpg"]:
    os.remove(BASE + gone); print("DEL ", gone)

# ---------- B1. profile-backgrounds.tsx ----------
p = "client/src/lib/profile-backgrounds.tsx"
s = rd(p)
s = rep(s, '''  // P135 owner request — three new wallpapers (2 silent loops + 1 image).
  // GT3 RS and Force await their files — only entries with delivered assets ship.
  { id: "fallen-knight", name: "Fallen Knight", src: "/videos/fallen-knight.mp4", tint: "linear-gradient(140deg, #0a0d12, #2c3844 55%, #4c5a6b)" },
  { id: "warrior", name: "Warrior", src: "/videos/warrior.mp4", tint: "linear-gradient(140deg, #04070d, #12253d 55%, #1f3d5c)" },
  { id: "rb22", name: "RB22", src: "/backgrounds/rb22.jpg", tint: "linear-gradient(140deg, #0a0a0c, #1d2530 55%, #3d1418)" },''',
'''  // P137 owner request — the P135 video loops retire (rough in the terminal,
  // cropped at the edges); the SAME three slots now carry the owner-supplied
  // high-quality wallpapers (static, cover-fit, centered — never gapped or
  // cropped at the top/bottom). The ids are STABLE: saved picks keep working.
  { id: "fallen-knight", name: "Fallen Crown", src: "/backgrounds/fallen-crown.jpg", tint: "linear-gradient(140deg, #0a0b0e, #23262e 55%, #3a3f4b)" },
  { id: "warrior", name: "Crimson Moon", src: "/backgrounds/crimson-moon.jpg", tint: "linear-gradient(140deg, #0c0406, #3d0d18 55%, #6b1420)" },
  { id: "rb22", name: "GT3 RS", src: "/backgrounds/gt3-rs.jpg", tint: "linear-gradient(140deg, #0b0b0d, #26282e 55%, #43464f)" },''', "profile-backgrounds 3 slots")
wr(p, s)

# ---------- B2. theme-context.tsx (labels; ids stable) ----------
p = "client/src/lib/theme-context.tsx"
s = rd(p)
s = rep(s, '''  "fallen-knight": "Fallen Knight",
  warrior: "Warrior",
  rb22: "RB22",''',
'''  // P137 — labels follow the replacement artwork (ids stay stable)
  "fallen-knight": "Fallen Crown",
  warrior: "Crimson Moon",
  rb22: "GT3 RS",''', "THEME_LABELS")
s = rep(s, '"fallen-knight", "warrior", "rb22"] as const; // P96: storm removed (owner); P135: +3 wallpapers',
'"fallen-knight", "warrior", "rb22"] as const; // P96: storm removed (owner); P135: +3 wallpapers (P137: re-backed by owner images)', "THEMES comment")
wr(p, s)

# ---------- B3. ThemeBackdrop.tsx (site-wide backdrop) ----------
p = "client/src/components/layout/ThemeBackdrop.tsx"
s = rd(p)
s = rep(s, '''const THEME_VIDEOS: Record<string, { src: string; opacity: number; veil: string }> = {
  f1: { src: "/videos/f1.mp4", opacity: 0.55, veil: "linear-gradient(180deg, rgba(18,4,4,0.62), rgba(60,8,8,0.30) 45%, rgba(18,4,4,0.66))" },
  // P135 owner request — the new wallpaper loops (silent, dimmed by the veil)
  "fallen-knight": { src: "/videos/fallen-knight.mp4", opacity: 0.5, veil: "linear-gradient(180deg, rgba(8,10,14,0.60), rgba(28,38,50,0.28) 45%, rgba(8,10,14,0.64))" },
  warrior: { src: "/videos/warrior.mp4", opacity: 0.5, veil: "linear-gradient(180deg, rgba(5,10,18,0.58), rgba(16,34,56,0.26) 45%, rgba(5,10,18,0.62))" },
};
/** P135 — static-image themes (RB22): same contract as the video backdrops */
const THEME_IMAGES: Record<string, { src: string; opacity: number; veil: string }> = {
  rb22: { src: "/backgrounds/rb22.jpg", opacity: 0.42, veil: "linear-gradient(180deg, rgba(10,13,18,0.58), rgba(24,30,40,0.26) 45%, rgba(10,13,18,0.62))" },
};''',
'''const THEME_VIDEOS: Record<string, { src: string; opacity: number; veil: string }> = {
  f1: { src: "/videos/f1.mp4", opacity: 0.55, veil: "linear-gradient(180deg, rgba(18,4,4,0.62), rgba(60,8,8,0.30) 45%, rgba(18,4,4,0.66))" },
};
/** P137 — the P135 loops retire (rough/cropped in the terminal pane); the SAME
 *  three site themes are re-backed by the owner's static wallpapers. The <img>
 *  branch renders them cover-fit + centered on every viewport — no gaps and
 *  no cut edges at the top/bottom — under the same readability veil contract. */
const THEME_IMAGES: Record<string, { src: string; opacity: number; veil: string }> = {
  "fallen-knight": { src: "/backgrounds/fallen-crown.jpg", opacity: 0.45, veil: "linear-gradient(180deg, rgba(10,12,16,0.60), rgba(30,34,44,0.26) 45%, rgba(8,10,14,0.66))" },
  warrior: { src: "/backgrounds/crimson-moon.jpg", opacity: 0.46, veil: "linear-gradient(180deg, rgba(12,6,8,0.58), rgba(60,12,24,0.24) 45%, rgba(10,4,6,0.64))" },
  rb22: { src: "/backgrounds/gt3-rs.jpg", opacity: 0.42, veil: "linear-gradient(180deg, rgba(12,13,16,0.60), rgba(28,30,38,0.26) 45%, rgba(10,11,14,0.64))" },
};''', "ThemeBackdrop images")
wr(p, s)

# ---------- B4. PriceChart.tsx (terminal chart background) ----------
p = "client/src/components/terminal/PriceChart.tsx"
s = rd(p)
s = rep(s, '''  // P135 owner request — the new wallpaper loops
  "video:fallen-knight": "/videos/fallen-knight.mp4",
  "video:warrior": "/videos/warrior.mp4",
};

/** P135 — static image presets (rendered via the <img> branch below) */
const CHART_BG_IMAGE: Record<string, string> = {
  "bg:rb22": "/backgrounds/rb22.jpg",
};''',
'''};

/** P137 — the owner's static wallpapers replace the retired P135 loops
 *  (rendered via the <img> branch below: object-cover + centered, so the
 *  chart area is always filled edge-to-edge — nothing cropped away at the
 *  top or bottom and no empty bands on any pane size). */
const CHART_BG_IMAGE: Record<string, string> = {
  "bg:fallen-crown": "/backgrounds/fallen-crown.jpg",
  "bg:crimson-moon": "/backgrounds/crimson-moon.jpg",
  "bg:gt3-rs": "/backgrounds/gt3-rs.jpg",
};''', "CHART_BG maps")
s = rep(s, '''  if (id === "video:knight" || id === "video:fallen-knight" || id === "video:warrior") return id;
  // P135 — the static wallpaper image preset survives normalization
  if (id === "bg:rb22") return id;''',
'''  if (id === "video:knight") return id;
  // P137 — the P135 wallpaper ids remap onto their replacement images so a
  // saved preference made before this phase still resolves (never a blank layer)
  if (id === "video:fallen-knight") return "bg:fallen-crown";
  if (id === "video:warrior") return "bg:crimson-moon";
  if (id === "bg:rb22") return "bg:gt3-rs";
  if (id === "bg:fallen-crown" || id === "bg:crimson-moon" || id === "bg:gt3-rs") return id;''', "normalizeChartBg")
wr(p, s)

# ---------- B5. the two terminal pickers ----------
p = "client/src/components/terminal/InstrumentSettingsPanel.tsx"
s = rd(p)
s = rep(s, '''                  { id: "video:fallen-knight", label: "Fallen Knight ✦", video: "/videos/fallen-knight.mp4" },
                  { id: "video:warrior", label: "Warrior ✦", video: "/videos/warrior.mp4" },
                  { id: "bg:rb22", label: "RB22", img: "/backgrounds/rb22.jpg" },''',
'''                  { id: "bg:fallen-crown", label: "Fallen Crown ✦", img: "/backgrounds/fallen-crown.jpg" },
                  { id: "bg:crimson-moon", label: "Crimson Moon ✦", img: "/backgrounds/crimson-moon.jpg" },
                  { id: "bg:gt3-rs", label: "GT3 RS ✦", img: "/backgrounds/gt3-rs.jpg" },''', "InstrumentSettingsPanel picker")
wr(p, s)
p = "client/src/components/terminal/chart/ChartToolbar.tsx"
s = rd(p)
s = rep(s, '''                { id: "video:fallen-knight", label: "Fallen Knight ✦", video: "/videos/fallen-knight.mp4" },
                { id: "video:warrior", label: "Warrior ✦", video: "/videos/warrior.mp4" },
                { id: "bg:rb22", label: "RB22", img: "/backgrounds/rb22.jpg" },''',
'''                { id: "bg:fallen-crown", label: "Fallen Crown ✦", img: "/backgrounds/fallen-crown.jpg" },
                { id: "bg:crimson-moon", label: "Crimson Moon ✦", img: "/backgrounds/crimson-moon.jpg" },
                { id: "bg:gt3-rs", label: "GT3 RS ✦", img: "/backgrounds/gt3-rs.jpg" },''', "ChartToolbar picker")
wr(p, s)

# ---------- C. UZS equivalent ONLY for the Uzcard (Uzbekistan) rail ----------
p = "client/src/components/wallet/P2pDepositDialog.tsx"
s = rd(p)
s = rep(s, '''  // P136 — UZS equivalent for Uzbekistan visitors only (display-only)
  const showUzs = isUzbekistanVisitor(cfg?.country);''',
'''  // P136/P137 — UZS equivalent ONLY while the Uzbekistan rail (Uzcard) is the
  // selected plan, and only for Uzbekistan visitors; Visa stays USD-only and
  // nothing shows before a plan is picked (display-only, USD untouched)
  const showUzs = isUzbekistanVisitor(cfg?.country) && plan === "uzcard";''', "showUzs uzcard gate")
wr(p, s)

print("ALL SECTIONS APPLIED")
