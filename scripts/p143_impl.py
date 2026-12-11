#!/usr/bin/env python3
"""P143 — owner's 9-part theme & UI package.

T1  the three wallpaper themes (Fallen Crown / Crimson Moon / GT3 RS) retire
    from the site-theme set AND the terminal background lists; they live on
    in the PROFILE background catalog only.
T2  Nebula + Gold leave the profile catalog; the Owner upload / custom-URL
    background blocks are removed from the picker.
T3-5/T8-9  five video themes join the site: Rainy Traffic (brown/gray),
    Silver Surfer (black/gray), Porsche (black/gray, lighter veil),
    Vanquished Knight (pink/black, the kneeling-knight live clip),
    Sword Girl (blue/pink) — each also a terminal background and a profile
    background.
T6  community-stats period pills sit directly right of the title.
T7  the P2P route gets its own P2P description instead of the crypto note.

Usage: python3 p143_impl.py <base-dir>"""
import sys, io
BASE = sys.argv[1].rstrip("/") + "/"
def rd(p): return io.open(BASE + p, encoding="utf-8").read()
def wr(p, s): io.open(BASE + p, "w", encoding="utf-8").write(s); print(f"OK  {BASE}{p}")
def rep(s, old, new, what, count=1):
    c = s.count(old)
    assert c == count, f"{what}: count={c} != {count}"
    return s.replace(old, new)

NEW_THEMES = '"rain-traffic", "silver-surfer", "porsche", "vanquished-knight", "sword-girl"'

# ---------- 1. theme-context ----------
p = "client/src/lib/theme-context.tsx"; s = rd(p)
s = rep(s, 'export const THEMES = ["dark", "light", "ocean", "forest", "vader", "cr7", "knight", "neon", "cosmos", "money", "f1", "snow", "fallen-knight", "warrior", "rb22"] as const; // P96: storm removed (owner); P135: +3 wallpapers (P137: re-backed by owner images)',
f'export const THEMES = ["dark", "light", "ocean", "forest", "vader", "cr7", "knight", "neon", "cosmos", "money", "f1", "snow", {NEW_THEMES}] as const; // P96: storm removed (owner); P143: the 3 wallpapers RETIRED from site themes (owner — they live in the profile catalog only); +5 owner video themes', "THEMES")
s = rep(s, 'export const VIP_THEMES: readonly Theme[] = ["cr7", "knight", "neon", "cosmos", "money", "f1", "fallen-knight", "warrior", "rb22"] as const; // P96: storm removed; P135: +3 (premium, like the other wallpapers)',
f'export const VIP_THEMES: readonly Theme[] = ["cr7", "knight", "neon", "cosmos", "money", "f1", {NEW_THEMES}] as const; // P96: storm removed; P143: wallpapers retired, +5 video themes (premium, like the other video themes)', "VIP_THEMES")
s = rep(s, """  // P137 — labels follow the replacement artwork (ids stay stable)
  "fallen-knight": "Fallen Crown",
  warrior: "Crimson Moon",
  rb22: "GT3 RS",
};""",
"""  // P143 — five owner-requested video themes (dashboard + terminal + profile)
  "rain-traffic": "Rainy Traffic",
  "silver-surfer": "Silver Surfer",
  porsche: "Porsche",
  "vanquished-knight": "Vanquished Knight",
  "sword-girl": "Sword Girl",
};""", "LABELS")
s = rep(s, '"fallen-knight": "#08090d", warrior: "#050a12", rb22: "#0a0d12" }',
'"rain-traffic": "#120d08", "silver-surfer": "#070709", porsche: "#0a0a0c", "vanquished-knight": "#100309", "sword-girl": "#050813" }', "colors")
wr(p, s)

# ---------- 2. ThemeBackdrop — video themes only ----------
p = "client/src/components/layout/ThemeBackdrop.tsx"; s = rd(p)
s = rep(s, """import { useTerminalSettings } from "@/lib/terminal-settings";
import { useLocation } from "wouter";""",
"""import { useTerminalSettings } from "@/lib/terminal-settings";""", "wouter import")
s = rep(s, """export function ThemeBackdrop() {
  const { theme } = useTheme();
  const [loc] = useLocation();
  const { themeBackdrop } = useTerminalSettings().appearance;""",
"""export function ThemeBackdrop() {
  const { theme } = useTheme();
  const { themeBackdrop } = useTerminalSettings().appearance;""", "hook")
s = rep(s, """const THEME_VIDEOS: Record<string, { src: string; opacity: number; veil: string }> = {
  f1: { src: "/videos/f1.mp4", opacity: 0.55, veil: "linear-gradient(180deg, rgba(18,4,4,0.62), rgba(60,8,8,0.30) 45%, rgba(18,4,4,0.66))" },
};""",
"""const THEME_VIDEOS: Record<string, { src: string; opacity: number; veil: string }> = {
  f1: { src: "/videos/f1.mp4", opacity: 0.55, veil: "linear-gradient(180deg, rgba(18,4,4,0.62), rgba(60,8,8,0.30) 45%, rgba(18,4,4,0.66))" },
  // P143 — five owner-requested video themes (veils follow the owner's color
  // brief: brown/gray, black/gray, black/gray-transparent, pink/black, blue/pink)
  "rain-traffic": { src: "/videos/rain-traffic.mp4", opacity: 0.55, veil: "linear-gradient(180deg, rgba(14,10,6,0.58), rgba(66,48,30,0.26) 45%, rgba(12,8,5,0.62))" },
  "silver-surfer": { src: "/videos/silver-surfer.mp4", opacity: 0.55, veil: "linear-gradient(180deg, rgba(5,5,8,0.58), rgba(56,56,66,0.22) 45%, rgba(4,4,6,0.62))" },
  porsche: { src: "/videos/porsche-rs.mp4", opacity: 0.55, veil: "linear-gradient(180deg, rgba(8,8,10,0.40), rgba(44,44,54,0.14) 45%, rgba(6,6,8,0.44))" },
  "vanquished-knight": { src: "/videos/knight.mp4", opacity: 0.55, veil: "linear-gradient(180deg, rgba(12,3,9,0.58), rgba(150,30,90,0.20) 45%, rgba(9,2,7,0.62))" },
  "sword-girl": { src: "/videos/sword.mp4", opacity: 0.55, veil: "linear-gradient(180deg, rgba(4,8,20,0.58), rgba(30,70,140,0.22) 45%, rgba(120,30,110,0.16) 75%, rgba(3,7,16,0.62))" },
};""", "THEME_VIDEOS")
s = rep(s, """/** P137 — the P135 loops retire (rough/cropped in the terminal pane); the SAME
 *  three site themes are re-backed by the owner's static wallpapers. The <img>
 *  branch renders them cover-fit + centered on every viewport — no gaps and
 *  no cut edges at the top/bottom — under the same readability veil contract. */
const THEME_IMAGES: Record<string, { src: string; opacity: number; veil: string }> = {
  // P138 — the owner found the wallpapers too faint behind the UI: the
  // sources are re-rendered at 4K and each image sits brighter (opacity up)
  // under a LIGHTER readability veil — clearly visible, text still crisp.
  "fallen-knight": { src: "/backgrounds/fallen-crown.jpg", opacity: 0.62, veil: "linear-gradient(180deg, rgba(10,12,16,0.42), rgba(30,34,44,0.15) 45%, rgba(8,10,14,0.46))" },
  warrior: { src: "/backgrounds/crimson-moon.jpg", opacity: 0.62, veil: "linear-gradient(180deg, rgba(12,6,8,0.40), rgba(60,12,24,0.13) 45%, rgba(10,4,6,0.44))" },
  rb22: { src: "/backgrounds/gt3-rs.jpg", opacity: 0.58, veil: "linear-gradient(180deg, rgba(12,13,16,0.42), rgba(28,30,38,0.15) 45%, rgba(10,11,14,0.44))" },
};
const MONEY_VEIL""", "const MONEY_VEIL", 1)  # placeholder guard
s = rep(s, "const MONEY_VEIL", "const MONEY_VEIL", "anchor noop")
s = rep(s, """  const conf = THEME_VIDEOS[theme];
  const imgConf = THEME_IMAGES[theme];
  if ((!conf && !imgConf) || !themeBackdrop) return null;
  // P142 — the owner scoped the three scenic wallpapers: they no longer sit
  // behind the Dashboard ("/") or the Terminal ("/terminal") — those panes
  // stay on the plain panel background. Profile and every other page keep
  // them. Video/canvas themes are untouched.
  const scenicHidden = loc === "/" || loc.startsWith("/terminal");
  if (imgConf && scenicHidden) return null;
  if (imgConf) {
    return (
      <div className="pointer-events-none fixed inset-0 z-[-2] overflow-hidden" aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={imgConf.src}
          aria-hidden
          className="h-full w-full object-cover"
          style={{ opacity: imgConf.opacity }}
        />
        <div className="absolute inset-0" style={{ background: imgConf.veil }} />
      </div>
    );
  }
  return (""",
"""  // P143 — the three static wallpaper themes RETIRED from the site-theme
  // set (owner request): the backdrop now plays video themes only, and the
  // wallpapers live on in the profile-background catalog.
  const conf = THEME_VIDEOS[theme];
  if (!conf || !themeBackdrop) return null;
  return (""", "branch")
wr(p, s)

# ---------- 3. index.css — theme dots ----------
p = "client/src/index.css"; s = rd(p)
s = rep(s, """.theme-dot-fallen-knight { background: linear-gradient(135deg, #08090d 38%, #64748b 72%, #cbd5e1); }
.theme-dot-warrior { background: linear-gradient(135deg, #050a12 38%, #2563eb 72%, #93c5fd); }
.theme-dot-rb22 { background: linear-gradient(135deg, #0a0d12 38%, #dc2626 70%, #1e3a8a); }""",
""".theme-dot-rain-traffic { background: linear-gradient(135deg, #17100a 35%, #8a6a44 65%, #b9a488); }
.theme-dot-silver-surfer { background: linear-gradient(135deg, #060608 35%, #9ca3af 65%, #e5e7eb); }
.theme-dot-porsche { background: linear-gradient(135deg, #0a0a0c 35%, #d4d4d8 65%, #f4f4f5); }
.theme-dot-vanquished-knight { background: linear-gradient(135deg, #100309 35%, #ec4899 70%, #f9a8d4); }
.theme-dot-sword-girl { background: linear-gradient(135deg, #050813 35%, #3b82f6 62%, #ec4899); }""", "dots")
wr(p, s)

# ---------- 4. ChartToolbar — terminal background list ----------
p = "client/src/components/terminal/chart/ChartToolbar.tsx"; s = rd(p)
s = rep(s, """                { id: "video:knight", label: "Knight ✦", video: "/videos/knight.mp4" },
                // P135 owner request — the new wallpapers (videos + the RB22 image)
                { id: "bg:fallen-crown", label: "Fallen Crown ✦", img: "/backgrounds/fallen-crown.jpg" },
                { id: "bg:crimson-moon", label: "Crimson Moon ✦", img: "/backgrounds/crimson-moon.jpg" },
                { id: "bg:gt3-rs", label: "GT3 RS ✦", img: "/backgrounds/gt3-rs.jpg" },""",
"""                // P143 — owner video set (the P135 wallpaper picks retired
                // from the terminal; they remain profile backgrounds)
                { id: "video:knight", label: "Vanquished Knight ✦", video: "/videos/knight.mp4" },
                { id: "video:sword", label: "Sword Girl ✦", video: "/videos/sword.mp4" },
                { id: "video:rain-traffic", label: "Rainy Traffic ✦", video: "/videos/rain-traffic.mp4" },
                { id: "video:silver-surfer", label: "Silver Surfer ✦", video: "/videos/silver-surfer.mp4" },
                { id: "video:porsche", label: "Porsche ✦", video: "/videos/porsche-rs.mp4" },""", "toolbar list")
wr(p, s)

# ---------- 5. InstrumentSettingsPanel — terminal background grid ----------
p = "client/src/components/terminal/InstrumentSettingsPanel.tsx"; s = rd(p)
s = rep(s, """{ id: "video:rain", label: "Rain ✦", video: "/videos/rain.mp4" },
                  { id: "video:snow", label: "Snow ✦", video: "/videos/snow.mp4" },
                  // P135 owner request — the new wallpapers (videos + RB22 image)
                  { id: "bg:fallen-crown", label: "Fallen Crown ✦", img: "/backgrounds/fallen-crown.jpg" },
                  { id: "bg:crimson-moon", label: "Crimson Moon ✦", img: "/backgrounds/crimson-moon.jpg" },
                  { id: "bg:gt3-rs", label: "GT3 RS ✦", img: "/backgrounds/gt3-rs.jpg" },""",
"""{ id: "video:rain", label: "Rain ✦", video: "/videos/rain.mp4" },
                  { id: "video:snow", label: "Snow ✦", video: "/videos/snow.mp4" },
                  // P143 — owner video set (the P135 wallpaper picks retired)
                  { id: "video:knight", label: "Vanquished Knight ✦", video: "/videos/knight.mp4" },
                  { id: "video:sword", label: "Sword Girl ✦", video: "/videos/sword.mp4" },
                  { id: "video:rain-traffic", label: "Rainy Traffic ✦", video: "/videos/rain-traffic.mp4" },
                  { id: "video:silver-surfer", label: "Silver Surfer ✦", video: "/videos/silver-surfer.mp4" },
                  { id: "video:porsche", label: "Porsche ✦", video: "/videos/porsche-rs.mp4" },""", "panel list")
wr(p, s)

# ---------- 6. PriceChart — maps + normalize + img branch ----------
p = "client/src/components/terminal/PriceChart.tsx"; s = rd(p)
s = rep(s, """  // P112 owner request — the storm-rider cinematic loop as "Knight" (the old
  // castle loop file is replaced; Veo watermark cropped off)
  "video:knight": "/videos/knight.mp4",
};""",
"""  // P143 — the owner's VANQUISHED KNIGHT live clip (kneeling knight under
  // storm clouds) is the Knight loop now; the sword slot keeps the
  // procedural crossed-swords loop as "Sword Girl"
  "video:knight": "/videos/knight.mp4",
  "video:sword": "/videos/sword.mp4",
  "video:rain-traffic": "/videos/rain-traffic.mp4",
  "video:silver-surfer": "/videos/silver-surfer.mp4",
  "video:porsche": "/videos/porsche-rs.mp4",
};""", "video map")
s = rep(s, """
/** P137 — the owner's static wallpapers replace the retired P135 loops
 *  (rendered via the <img> branch below: object-cover + centered, so the
 *  chart area is always filled edge-to-edge — nothing cropped away at the
 *  top or bottom and no empty bands on any pane size). */
const CHART_BG_IMAGE: Record<string, string> = {
  "bg:fallen-crown": "/backgrounds/fallen-crown.jpg",
  "bg:crimson-moon": "/backgrounds/crimson-moon.jpg",
  "bg:gt3-rs": "/backgrounds/gt3-rs.jpg",
};
""", "\n", "image map")
s = rep(s, """  // P137 — the P135 wallpaper ids remap onto their replacement images so a
  // saved preference made before this phase still resolves (never a blank layer)
  if (id === "video:fallen-knight") return "bg:fallen-crown";
  if (id === "video:warrior") return "bg:crimson-moon";
  if (id === "bg:rb22") return "bg:gt3-rs";
  if (id === "bg:fallen-crown" || id === "bg:crimson-moon" || id === "bg:gt3-rs") return id;""",
"""  // P143 — the owner video set passes through; the retired P135 wallpaper
  // ids fall through to the legacy remap below (the wallpapers live in the
  // profile-background catalog only now)
  if (id === "video:sword" || id === "video:rain-traffic" || id === "video:silver-surfer" || id === "video:porsche") return id;""", "normalize")
s = rep(s, "              src={CHART_BG_IMAGE[bg] || resolveProfileMediaSrc(bg) || undefined}",
"              src={resolveProfileMediaSrc(bg) || undefined}", "img src")
wr(p, s)

# ---------- 7. profile-backgrounds catalog ----------
p = "client/src/lib/profile-backgrounds.tsx"; s = rd(p)
s = rep(s, """  { id: "gold", name: "Gold", src: "/videos/gold.mp4", tint: "linear-gradient(140deg, #0d0703, #7a4a08 55%, #b3730f)" },
""", "", "gold out")
s = rep(s, """  { id: "nebula", name: "Nebula", src: "/videos/nebula.mp4", tint: "linear-gradient(140deg, #0c0316, #5b1785 55%, #9b2fa8)" },
""", "", "nebula out")
s = rep(s, """  // P112 owner request — the storm-rider cinematic loop replaces the retired
  // crossed-swords loop under the "Sword" name (Veo watermark cropped off)
  { id: "sword", name: "Sword", src: "/videos/sword.mp4", tint: "linear-gradient(140deg, #0a0f08, #1e3320 55%, #3a5a3a)" },""",
"""  // P143 — the owner names this slot "Sword Girl" (the procedural
  // crossed-swords loop carries it until the owner uploads their clip)
  { id: "sword", name: "Sword Girl", src: "/videos/sword.mp4", tint: "linear-gradient(140deg, #050813, #1e3a8a 55%, #be185d)" },
  // P143 owner request — the new video set joins the profile catalog
  { id: "rain-traffic", name: "Rainy Traffic", src: "/videos/rain-traffic.mp4", tint: "linear-gradient(140deg, #120d08, #6b4f30 55%, #a98b60)" },
  { id: "silver-surfer", name: "Silver Surfer", src: "/videos/silver-surfer.mp4", tint: "linear-gradient(140deg, #060608, #3f3f46 55%, #a1a1aa)" },
  { id: "porsche", name: "Porsche", src: "/videos/porsche-rs.mp4", tint: "linear-gradient(140deg, #0a0a0c, #3f3f46 55%, #d4d4d8)" },
  { id: "vanquished-knight", name: "Vanquished Knight", src: "/videos/knight.mp4", tint: "linear-gradient(140deg, #100309, #831843 55%, #be185d)" },""", "catalog")
wr(p, s)

# ---------- 8. BackgroundPickerDialog — owner upload/custom blocks out ----------
p = "client/src/components/profile/BackgroundPickerDialog.tsx"; s = rd(p)
s = rep(s, "import { useRef, useState } from \"react\";", "import { useState } from \"react\";", "react import")
s = rep(s, "import { Check, Clapperboard, Loader2, Lock, Upload } from \"lucide-react\";",
"import { Check, Clapperboard, Loader2, Lock } from \"lucide-react\";", "icons import")
s = rep(s, "import { authedFetch } from \"@/lib/api\";\n", "", "api import")
s = rep(s, """  const [customUrl, setCustomUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement | null>(null);
""", "", "state")

BLOCK_START = "{/* owner-only: upload a real video/image FILE"
i = s.find(BLOCK_START)
assert i >= 0, "upload block"
# back up to the start of the line containing the comment
i = s.rfind("\n", 0, i) + 1
j = s.find("        {/* owner-only: ANY image/video URL as profile background */}", i)
assert j > i, "second block start"
# include the comment line above it too
j = s.rfind("\n", 0, j) + 1
k = s.find("      </DialogContent>", j)
assert k > j, "dialog end"
removed = s[i:k]
assert "Choose file…" in removed and "Paste any image or video URL" in removed and removed.count("{/* owner-only") == 2
s = s[:i] + s[k:]
wr(p, s)

# ---------- 9. Dashboard — community stats pills right of the title ----------
p = "client/src/pages/Dashboard.tsx"; s = rd(p)
s = rep(s, """                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-primary">
                    <Globe className="w-5 h-5" />
                    <span className="text-sm font-semibold uppercase tracking-wider">{t("communityStats")}</span>
                  </div>""",
"""                {/* P143 — the five period pills sit directly RIGHT of the
                    title (left-aligned wrap row) so the far end of the header
                    stays free for more widgets later */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <div className="flex items-center gap-2 text-primary">
                    <Globe className="w-5 h-5" />
                    <span className="text-sm font-semibold uppercase tracking-wider">{t("communityStats")}</span>
                  </div>""", "community header")
wr(p, s)

# ---------- 10. WalletPage — P2P route gets its own note ----------
p = "client/src/pages/WalletPage.tsx"; s = rd(p)
s = rep(s, """                <p className="rounded-lg bg-card/60 px-2.5 py-2 text-[11px] leading-relaxed text-muted-foreground">
                  {t("depositCardFeeNote")}
                </p>""",
"""                {/* P143 — the card-fee/crypto note belongs to the card route;
                    the P2P route explains the peer-to-peer flow instead */}
                <p className="rounded-lg bg-card/60 px-2.5 py-2 text-[11px] leading-relaxed text-muted-foreground">
                  {payProvider === "p2p" ? t("depositP2pNote") : t("depositCardFeeNote")}
                </p>""", "wallet note")
wr(p, s)

# ---------- 11. language-context — depositP2pNote x4 ----------
p = "client/src/lib/language-context.tsx"; s = rd(p)
P2P = [
 ("en", "P2P card transfer — send the amount to the merchant's card shown in the next step, then the operator confirms your payment and credits your balance."),
 ("ru", "P2P-перевод с карты — отправьте сумму на карту продавца в следующем шаге, оператор подтвердит платёж и зачислит баланс."),
 ("uz", "P2P karta o'tkazmasi — summani keyingi qadamda ko'rsatilgan savdogar kartasiga yuboring, operator to'lovni tasdiqlab balansni to'ldiradi."),
 ("ar", "تحويل P2P بالبطاقة — أرسل المبلغ إلى بطاقة التاجر المعروضة في الخطوة التالية، ثم يؤكد المشغل الدفعة ويضاف إلى رصيدك."),
]
NOTE = '    depositCardFeeNote: "Crypto payments are recommended — funding with crypto avoids card processing entirely.",'
for lang, text in P2P:
    assert NOTE in s, lang
    s = s.replace(NOTE, NOTE + f'\n    depositP2pNote: "{text}",', 1)
wr(p, s)

print("P143 APPLIED TO", BASE)
