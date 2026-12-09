#!/usr/bin/env python3
"""P135 PART C — wire the new wallpapers into all THREE surfaces.
(a) terminal chart background pickers + PriceChart (video presets + the
    static RB22 image preset, whitelisted in normalizeChartBg);
(b) profile background catalog (PROFILE_BACKGROUNDS);
(c) site THEMES (labels, VIP set, theme-color, animated THEME_VIDEOS
    backdrops for the two videos, image backdrop support for RB22, CSS)."""
import io

BASE = "/home/z/my-project/"
def rd(p): return io.open(BASE + p, encoding="utf-8").read()
def wr(p, s): io.open(BASE + p, "w", encoding="utf-8").write(s); print(f"OK  {p}")
def rep(s, old, new, what):
    if old not in s:
        assert new in s, f"{what}: neither old nor new present"
        return s
    assert s.count(old) == 1, f"{what}: multiple"
    return s.replace(old, new)

# ============ (b) profile background catalog ============
p = "client/src/lib/profile-backgrounds.tsx"
s = rd(p)
s = rep(s, '''  { id: "f1", name: "Formula 1", src: "/videos/f1.mp4", tint: "linear-gradient(140deg, #120404, #7a1414 55%, #b3270f)" },
];''',
'''  { id: "f1", name: "Formula 1", src: "/videos/f1.mp4", tint: "linear-gradient(140deg, #120404, #7a1414 55%, #b3270f)" },
  // P135 owner request — three new wallpapers (2 silent loops + 1 image).
  // GT3 RS and Force await their files — only entries with delivered assets ship.
  { id: "fallen-knight", name: "Fallen Knight", src: "/videos/fallen-knight.mp4", tint: "linear-gradient(140deg, #0a0d12, #2c3844 55%, #4c5a6b)" },
  { id: "warrior", name: "Warrior", src: "/videos/warrior.mp4", tint: "linear-gradient(140deg, #04070d, #12253d 55%, #1f3d5c)" },
  { id: "rb22", name: "RB22", src: "/backgrounds/rb22.jpg", tint: "linear-gradient(140deg, #0a0a0c, #1d2530 55%, #3d1418)" },
];''', "profile catalog")
wr(p, s)

# ============ (a) chart pickers + PriceChart ============
p = "client/src/components/terminal/chart/ChartToolbar.tsx"
s = rd(p)
s = rep(s, '''                { id: "video:rain", label: "Rain ✦", video: "/videos/rain.mp4" },
                { id: "video:snow", label: "Snow ✦", video: "/videos/snow.mp4" },
                { id: "video:knight", label: "Knight ✦", video: "/videos/knight.mp4" },
              ].map((o) => {''',
'''                { id: "video:rain", label: "Rain ✦", video: "/videos/rain.mp4" },
                { id: "video:snow", label: "Snow ✦", video: "/videos/snow.mp4" },
                { id: "video:knight", label: "Knight ✦", video: "/videos/knight.mp4" },
                // P135 owner request — the new wallpapers (videos + the RB22 image)
                { id: "video:fallen-knight", label: "Fallen Knight ✦", video: "/videos/fallen-knight.mp4" },
                { id: "video:warrior", label: "Warrior ✦", video: "/videos/warrior.mp4" },
                { id: "bg:rb22", label: "RB22", img: "/backgrounds/rb22.jpg" },
              ].map((o: { id: string; label: string; video?: string; img?: string }) => {''', "toolbar options")
s = rep(s, '''                    {o.video
                      ? (
                        <span className="relative h-4 w-7 shrink-0 overflow-hidden rounded-sm border border-slate-700">
                          <video src={o.video} aria-hidden autoPlay loop muted playsInline className="h-full w-full object-cover" />
                        </span>
                      )
                      : <span className="h-4 w-7 shrink-0 rounded-sm border border-slate-700 bg-slate-800" />}''',
'''                    {o.video
                      ? (
                        <span className="relative h-4 w-7 shrink-0 overflow-hidden rounded-sm border border-slate-700">
                          <video src={o.video} aria-hidden autoPlay loop muted playsInline className="h-full w-full object-cover" />
                        </span>
                      )
                      : o.img
                      ? (
                        <span className="relative h-4 w-7 shrink-0 overflow-hidden rounded-sm border border-slate-700">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={o.img} aria-hidden className="h-full w-full object-cover" />
                        </span>
                      )
                      : <span className="h-4 w-7 shrink-0 rounded-sm border border-slate-700 bg-slate-800" />}''', "toolbar thumb img")
wr(p, s)

p = "client/src/components/terminal/InstrumentSettingsPanel.tsx"
s = rd(p)
s = rep(s, '''{ id: "video:rain", label: "Rain ✦", video: "/videos/rain.mp4" },
                  { id: "video:snow", label: "Snow ✦", video: "/videos/snow.mp4" },
                ].map((o) => {''',
'''{ id: "video:rain", label: "Rain ✦", video: "/videos/rain.mp4" },
                  { id: "video:snow", label: "Snow ✦", video: "/videos/snow.mp4" },
                  // P135 owner request — the new wallpapers (videos + RB22 image)
                  { id: "video:fallen-knight", label: "Fallen Knight ✦", video: "/videos/fallen-knight.mp4" },
                  { id: "video:warrior", label: "Warrior ✦", video: "/videos/warrior.mp4" },
                  { id: "bg:rb22", label: "RB22", img: "/backgrounds/rb22.jpg" },
                ].map((o: { id: string; label: string; video?: string; img?: string }) => {''', "instrument options")
# instrument panel thumbnail: check how it renders (video vs swatch) — patch both video and img
i = s.find('const active = (global.bgImage ?? "") === o.id;')
# find the thumbnail render after it (video ? ... : span)
old_thumb = '''                      {o.video
                        ? (
                          <span className="relative h-4 w-7 shrink-0 overflow-hidden rounded-sm border border-slate-700">
                            <video src={o.video} aria-hidden autoPlay loop muted playsInline className="h-full w-full object-cover" />
                          </span>
                        )
                        : <span className="h-4 w-7 shrink-0 rounded-sm border border-slate-700 bg-slate-800" />}'''
if old_thumb in s:
    s = rep(s, old_thumb, '''                      {o.video
                        ? (
                          <span className="relative h-4 w-7 shrink-0 overflow-hidden rounded-sm border border-slate-700">
                            <video src={o.video} aria-hidden autoPlay loop muted playsInline className="h-full w-full object-cover" />
                          </span>
                        )
                        : o.img
                        ? (
                          <span className="relative h-4 w-7 shrink-0 overflow-hidden rounded-sm border border-slate-700">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={o.img} aria-hidden className="h-full w-full object-cover" />
                          </span>
                        )
                        : <span className="h-4 w-7 shrink-0 rounded-sm border border-slate-700 bg-slate-800" />}''', "instrument thumb img")
else:
    # the instrument panel renders "None" for non-video options — add the img branch
    old2 = '''                      {o.video ? (
                        <video src={o.video} aria-hidden autoPlay loop muted playsInline className="absolute inset-0 h-full w-full object-cover" />
                      ) : (
                        <span className="absolute inset-0 flex items-center justify-center bg-slate-900 text-[10px] font-semibold text-slate-400">None</span>
                      )}'''
    new2 = '''                      {o.video ? (
                        <video src={o.video} aria-hidden autoPlay loop muted playsInline className="absolute inset-0 h-full w-full object-cover" />
                      ) : o.img ? (
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={o.img} aria-hidden className="absolute inset-0 h-full w-full object-cover" />
                      ) : (
                        <span className="absolute inset-0 flex items-center justify-center bg-slate-900 text-[10px] font-semibold text-slate-400">None</span>
                      )}'''
    if old2 in s:
        s = rep(s, old2, new2, "instrument thumb img")
        print("   instrument thumb img branch added")
    else:
        print("   instrument thumb already has img branch")
wr(p, s)

p = "client/src/components/terminal/PriceChart.tsx"
s = rd(p)
s = rep(s, '''  "video:knight": "/videos/knight.mp4",
};''',
'''  "video:knight": "/videos/knight.mp4",
  // P135 owner request — the new wallpaper loops
  "video:fallen-knight": "/videos/fallen-knight.mp4",
  "video:warrior": "/videos/warrior.mp4",
};

/** P135 — static image presets (rendered via the <img> branch below) */
const CHART_BG_IMAGE: Record<string, string> = {
  "bg:rb22": "/backgrounds/rb22.jpg",
};''', "CHART_BG_VIDEO")
s = rep(s, '''  if (id === "video:rain" || id === "video:snow" || id === "video:storm") return id;
  if (id === "video:knight") return id;''',
'''  if (id === "video:rain" || id === "video:snow" || id === "video:storm") return id;
  if (id === "video:knight" || id === "video:fallen-knight" || id === "video:warrior") return id;
  // P135 — the static wallpaper image preset survives normalization
  if (id === "bg:rb22") return id;''', "normalize whitelist")
s = rep(s, '''              src={resolveProfileMediaSrc(bg) || undefined}''',
'''              src={CHART_BG_IMAGE[bg] || resolveProfileMediaSrc(bg) || undefined}''', "img src resolve")
wr(p, s)

# ============ (c) site themes ============
p = "client/src/lib/theme-context.tsx"
s = rd(p)
s = rep(s, 'export const THEMES = ["dark", "light", "ocean", "forest", "vader", "cr7", "knight", "neon", "cosmos", "money", "f1", "snow"] as const; // P96: storm removed (owner)',
          'export const THEMES = ["dark", "light", "ocean", "forest", "vader", "cr7", "knight", "neon", "cosmos", "money", "f1", "snow", "fallen-knight", "warrior", "rb22"] as const; // P96: storm removed (owner); P135: +3 wallpapers', "THEMES")
s = rep(s, 'export const VIP_THEMES: readonly Theme[] = ["cr7", "knight", "neon", "cosmos", "money", "f1"] as const; // P96: storm removed',
          'export const VIP_THEMES: readonly Theme[] = ["cr7", "knight", "neon", "cosmos", "money", "f1", "fallen-knight", "warrior", "rb22"] as const; // P96: storm removed; P135: +3 (premium, like the other wallpapers)', "VIP_THEMES")
s = rep(s, '''  f1: "Formula 1",
  snow: "Snow",
};''',
'''  f1: "Formula 1",
  snow: "Snow",
  "fallen-knight": "Fallen Knight",
  warrior: "Warrior",
  rb22: "RB22",
};''', "THEME_LABELS")
s = rep(s, 'const colors: Record<Theme, string> = { dark: "#0a0a0f", light: "#f6f8fa", ocean: "#07131f", forest: "#0b1711", vader: "#050505", cr7: "#0a0908", knight: "#07080c", neon: "#0d0618", cosmos: "#05060f", money: "#04140d", f1: "#120404", snow: "#070d16" };',
          'const colors: Record<Theme, string> = { dark: "#0a0a0f", light: "#f6f8fa", ocean: "#07131f", forest: "#0b1711", vader: "#050505", cr7: "#0a0908", knight: "#07080c", neon: "#0d0618", cosmos: "#05060f", money: "#04140d", f1: "#120404", snow: "#070d16", "fallen-knight": "#08090d", warrior: "#050a12", rb22: "#0a0d12" };', "theme-color record")
wr(p, s)

# ThemeBackdrop: video themes + image support
p = "client/src/components/layout/ThemeBackdrop.tsx"
s = rd(p)
s = rep(s, '''const THEME_VIDEOS: Record<string, { src: string; opacity: number; veil: string }> = {
  f1: { src: "/videos/f1.mp4", opacity: 0.55, veil: "linear-gradient(180deg, rgba(18,4,4,0.62), rgba(60,8,8,0.30) 45%, rgba(18,4,4,0.66))" },
};''',
'''const THEME_VIDEOS: Record<string, { src: string; opacity: number; veil: string }> = {
  f1: { src: "/videos/f1.mp4", opacity: 0.55, veil: "linear-gradient(180deg, rgba(18,4,4,0.62), rgba(60,8,8,0.30) 45%, rgba(18,4,4,0.66))" },
  // P135 owner request — the new wallpaper loops (silent, dimmed by the veil)
  "fallen-knight": { src: "/videos/fallen-knight.mp4", opacity: 0.5, veil: "linear-gradient(180deg, rgba(8,10,14,0.60), rgba(28,38,50,0.28) 45%, rgba(8,10,14,0.64))" },
  warrior: { src: "/videos/warrior.mp4", opacity: 0.5, veil: "linear-gradient(180deg, rgba(5,10,18,0.58), rgba(16,34,56,0.26) 45%, rgba(5,10,18,0.62))" },
};
/** P135 — static-image themes (RB22): same contract as the video backdrops */
const THEME_IMAGES: Record<string, { src: string; opacity: number; veil: string }> = {
  rb22: { src: "/backgrounds/rb22.jpg", opacity: 0.42, veil: "linear-gradient(180deg, rgba(10,13,18,0.58), rgba(24,30,40,0.26) 45%, rgba(10,13,18,0.62))" },
};''', "THEME_VIDEOS")
s = rep(s, '''  const conf = THEME_VIDEOS[theme];
  if (!conf || !themeBackdrop) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-[-2] overflow-hidden" aria-hidden>
      <video
        src={conf.src}''',
'''  const conf = THEME_VIDEOS[theme];
  const imgConf = THEME_IMAGES[theme];
  if ((!conf && !imgConf) || !themeBackdrop) return null;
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
  return (
    <div className="pointer-events-none fixed inset-0 z-[-2] overflow-hidden" aria-hidden>
      <video
        src={conf.src}''', "ThemeBackdrop img branch")
wr(p, s)

# index.css: 3 theme blocks + 3 term-var lines + 3 dots
p = "client/src/index.css"
s = rd(p)
s = rep(s, '''  :root[data-theme="snow"] {
    color-scheme: dark;''',
'''  :root[data-theme="fallen-knight"] {
    color-scheme: dark;
    /* P135 owner request — Fallen Knight: storm-steel on near-black */
    --background: 220 22% 4%; --foreground: 214 25% 93%; --card: 218 18% 8%; --card-foreground: 214 25% 93%; --popover: 218 18% 9%; --popover-foreground: 214 25% 93%; --primary: 213 26% 66%; --primary-foreground: 220 30% 6%; --secondary: 216 14% 15%; --secondary-foreground: 214 25% 93%; --muted: 216 14% 13%; --muted-foreground: 214 12% 62%; --accent: 214 20% 18%; --accent-foreground: 214 25% 93%; --destructive: 348 83% 58%; --destructive-foreground: 0 0% 100%; --success: 152 55% 46%; --success-foreground: 0 0% 100%; --border: 216 14% 20%; --input: 216 14% 20%; --ring: 213 26% 66%;
  }
  :root[data-theme="warrior"] {
    color-scheme: dark;
    /* P135 owner request — Warrior: frozen indigo wastes */
    --background: 224 38% 4%; --foreground: 212 30% 94%; --card: 223 30% 8%; --card-foreground: 212 30% 94%; --popover: 223 30% 9%; --popover-foreground: 212 30% 94%; --primary: 214 62% 56%; --primary-foreground: 224 40% 5%; --secondary: 222 22% 15%; --secondary-foreground: 212 30% 94%; --muted: 222 22% 13%; --muted-foreground: 212 14% 64%; --accent: 221 26% 20%; --accent-foreground: 212 30% 94%; --destructive: 348 83% 58%; --destructive-foreground: 0 0% 100%; --success: 152 55% 46%; --success-foreground: 0 0% 100%; --border: 222 20% 20%; --input: 222 20% 20%; --ring: 214 62% 56%;
  }
  :root[data-theme="rb22"] {
    color-scheme: dark;
    /* P135 owner request — RB22: paddock charcoal with racing red */
    --background: 222 14% 4%; --foreground: 210 18% 94%; --card: 221 13% 8%; --card-foreground: 210 18% 94%; --popover: 221 13% 9%; --popover-foreground: 210 18% 94%; --primary: 0 74% 50%; --primary-foreground: 0 0% 98%; --secondary: 220 12% 15%; --secondary-foreground: 210 18% 94%; --muted: 220 12% 13%; --muted-foreground: 214 10% 62%; --accent: 220 14% 18%; --accent-foreground: 210 18% 94%; --destructive: 0 84% 55%; --destructive-foreground: 0 0% 100%; --success: 152 55% 46%; --success-foreground: 0 0% 100%; --border: 220 12% 20%; --input: 220 12% 20%; --ring: 0 74% 50%;
  }
  :root[data-theme="snow"] {''', "css base blocks")
s = rep(s, '''  :root[data-theme="f1"]      { --term-bg: #120404; --term-pane: #0f0303; --term-solid: #220707; --term-panel: rgb(34 7 7 / 0.92); --term-panel-95: rgb(34 7 7 / 0.96); --term-border: rgb(220 38 38 / 0.45); --term-border2: rgb(74 20 20 / 0.6); }''',
'''  :root[data-theme="f1"]      { --term-bg: #120404; --term-pane: #0f0303; --term-solid: #220707; --term-panel: rgb(34 7 7 / 0.92); --term-panel-95: rgb(34 7 7 / 0.96); --term-border: rgb(220 38 38 / 0.45); --term-border2: rgb(74 20 20 / 0.6); }
  :root[data-theme="fallen-knight"] { --term-bg: #08090d; --term-pane: #07080b; --term-solid: #12151c; --term-panel: rgb(18 21 28 / 0.92); --term-panel-95: rgb(18 21 28 / 0.96); --term-border: rgb(148 163 184 / 0.4); --term-border2: rgb(56 66 84 / 0.6); }
  :root[data-theme="warrior"] { --term-bg: #050a12; --term-pane: #040810; --term-solid: #0b1524; --term-panel: rgb(11 21 36 / 0.92); --term-panel-95: rgb(11 21 36 / 0.96); --term-border: rgb(96 150 210 / 0.4); --term-border2: rgb(40 66 100 / 0.6); }
  :root[data-theme="rb22"]    { --term-bg: #0a0d12; --term-pane: #080b0f; --term-solid: #141924; --term-panel: rgb(20 25 36 / 0.92); --term-panel-95: rgb(20 25 36 / 0.96); --term-border: rgb(220 38 38 / 0.4); --term-border2: rgb(60 40 46 / 0.6); }''', "css term vars")
s = rep(s, '''.theme-dot-cosmos { background: linear-gradient(135deg, #05060f, #eab308); }''',
'''.theme-dot-cosmos { background: linear-gradient(135deg, #05060f, #eab308); }
.theme-dot-fallen-knight { background: linear-gradient(135deg, #08090d 38%, #64748b 72%, #cbd5e1); }
.theme-dot-warrior { background: linear-gradient(135deg, #050a12 38%, #2563eb 72%, #93c5fd); }
.theme-dot-rb22 { background: linear-gradient(135deg, #0a0d12 38%, #dc2626 70%, #1e3a8a); }''', "css dots")
wr(p, s)

import subprocess
out = subprocess.run(["bash", "-c", "grep -c 'fallen-knight' client/src/lib/theme-context.tsx client/src/lib/profile-backgrounds.tsx client/src/components/terminal/PriceChart.tsx client/src/index.css client/src/components/layout/ThemeBackdrop.tsx"], capture_output=True, text=True).stdout
print(out)
