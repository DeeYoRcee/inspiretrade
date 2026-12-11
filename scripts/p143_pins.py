#!/usr/bin/env python3
"""P143 — update the P134/P137/P138/P139/P140 wallpaper pins to the owner's
new reality: the three wallpapers LIVE ON as PROFILE backgrounds, but are
RETIRED from site themes, the theme backdrop and the terminal background
picks (the five new video themes own those surfaces now)."""
import sys, io
BASE = sys.argv[1].rstrip("/") + "/"
def rd(p): return io.open(BASE + p, encoding="utf-8").read()
def wr(p, s): io.open(BASE + p, "w", encoding="utf-8").write(s); print(f"OK  {BASE}{p}")
def rep(s, old, new, what, count=1):
    c = s.count(old)
    assert c == count, f"{what}: count={c} != {count}"
    return s.replace(old, new)

# ---- p137 §2 ----
p = "tests/p137-themes-uszs-gate.test.ts"; s = rd(p)
s = rep(s, '''  for (const f of ["client/src/lib/profile-backgrounds.tsx", "client/src/components/layout/ThemeBackdrop.tsx", "client/src/components/terminal/PriceChart.tsx", "client/src/components/terminal/InstrumentSettingsPanel.tsx", "client/src/components/terminal/chart/ChartToolbar.tsx"]) {
    const s = read(f);
    for (const id of ["fallen-crown.jpg", "crimson-moon.jpg", "gt3-rs.jpg"]) {
      assert.ok(s.includes(id), `${f} references ${id}`);
    }
  }''',
'''  // P143 — the wallpapers live in the PROFILE catalog only (owner retired
  // them from site themes + terminal picks in favor of the video set)
  const pb = read("client/src/lib/profile-backgrounds.tsx");
  for (const id of ["fallen-crown.jpg", "crimson-moon.jpg", "gt3-rs.jpg"]) {
    assert.ok(pb.includes(id), `profile catalog references ${id}`);
  }''', "p137 s2 surfaces")
s = rep(s, '''  // cover-fit: backdrops fill their area, centered — never gapped or cropped
  const tb = read("client/src/components/layout/ThemeBackdrop.tsx");
  assert.ok(tb.includes('className="h-full w-full object-cover"'), "ThemeBackdrop renders cover-fit");
  const pc = read("client/src/components/terminal/PriceChart.tsx");
  assert.ok(pc.includes("select-none object-cover"), "terminal chart bg renders cover-fit");
});''',
'''  const tb = read("client/src/components/layout/ThemeBackdrop.tsx");
  assert.ok(!tb.includes("fallen-crown.jpg"), "P143 — theme backdrop no longer carries the wallpapers");
  const pc = read("client/src/components/terminal/PriceChart.tsx");
  assert.ok(pc.includes("select-none object-cover"), "terminal chart bg renders cover-fit");
});''', "p137 s2 tail")
# ---- p137 §3 ----
s = rep(s, '''  assert.ok(pc.includes('if (id === "video:fallen-knight") return "bg:fallen-crown";'), "old video:fallen-knight remaps");
  assert.ok(pc.includes('if (id === "video:warrior") return "bg:crimson-moon";'), "old video:warrior remaps");
  assert.ok(pc.includes('if (id === "bg:rb22") return "bg:gt3-rs";'), "old bg:rb22 remaps");''',
'''  // P143 — the wallpaper ids are retired from the chart: stale prefs fall
  // through to the legacy remap (video:rain), never a blank layer
  assert.ok(!pc.includes("bg:fallen-crown") && !pc.includes("bg:crimson-moon") && !pc.includes("bg:gt3-rs"), "no wallpaper ids left in the chart renderer");''', "p137 s3")
# ---- p137 §4 ----
s = rep(s, '''  const tc = read("client/src/lib/theme-context.tsx");
  assert.ok(tc.includes('"fallen-knight": "Fallen Crown"'), "Fallen Crown label");
  assert.ok(tc.includes('warrior: "Crimson Moon"'), "Crimson Moon label");
  assert.ok(tc.includes('rb22: "GT3 RS"'), "GT3 RS label");
  for (const id of ['"fallen-knight"', '"warrior"', '"rb22"']) {
    assert.ok(tc.includes(id), `theme id ${id} is stable (saved picks keep working)`);
  }''',
'''  const tc = read("client/src/lib/theme-context.tsx");
  // P143 — the three ids RETIRED from the theme set (saved picks migrate to
  // the default via normalizeTheme); the profile gallery keeps the names
  for (const id of ['"fallen-knight"', '"warrior"', '"rb22"']) {
    assert.ok(!tc.includes(id), `theme id ${id} retired from THEMES`);
  }''', "p137 s4")
wr(p, s)

# ---- p138 §4 ----
p = "tests/p138-themes-4k-deposit-fix.test.ts"; s = rd(p)
s = rep(s, '''  const tb = read("client/src/components/layout/ThemeBackdrop.tsx");
  assert.ok(tb.includes('"/backgrounds/fallen-crown.jpg", opacity: 0.62'), "fallen-crown brighter");
  assert.ok(tb.includes('"/backgrounds/crimson-moon.jpg", opacity: 0.62'), "crimson-moon brighter");
  assert.ok(tb.includes('"/backgrounds/gt3-rs.jpg", opacity: 0.58'), "gt3-rs brighter");
  assert.ok(tb.includes("rgba(10,12,16,0.42)") && tb.includes("rgba(8,10,14,0.46)"), "veils lightened");''',
'''  // P143 — the wallpapers left the theme backdrop; the 4K renders serve the
  // profile catalog (brighter still: opacity 0.62 pins live there as tints)
  const tb = read("client/src/components/layout/ThemeBackdrop.tsx");
  assert.ok(!tb.includes("/backgrounds/"), "P143 — backdrop carries videos only");
  const pb = read("client/src/lib/profile-backgrounds.tsx");
  assert.ok(pb.includes('"/backgrounds/fallen-crown.jpg"') && pb.includes('"/backgrounds/crimson-moon.jpg"') && pb.includes('"/backgrounds/gt3-rs.jpg"'), "4K renders wired in the profile catalog");''', "p138 s4")
wr(p, s)

# ---- p139 §5 ----
p = "tests/p139-ai-wallpapers-withdrawals.test.ts"; s = rd(p)
s = rep(s, '''  const tb = read("client/src/components/layout/ThemeBackdrop.tsx");
  assert.ok(tb.includes('"/backgrounds/fallen-crown.jpg", opacity: 0.62'), "brightness pins hold");''',
'''  // P143 — the AI 4K renders now serve the profile catalog only
  const pb = read("client/src/lib/profile-backgrounds.tsx");
  assert.ok(pb.includes('"/backgrounds/fallen-crown.jpg"'), "AI renders live in the profile catalog");''', "p139 s5")
wr(p, s)

# ---- p140 §4 ----
p = "tests/p140-prod-forensics.test.ts"; s = rd(p)
s = rep(s, '''  const tb = read("client/src/components/layout/ThemeBackdrop.tsx");
  assert.ok(tb.includes('"/backgrounds/fallen-crown.jpg", opacity: 0.62'), "P138 brightness pins hold");''',
'''  // P143 — pass-2 renders live in the profile catalog only
  const pb = read("client/src/lib/profile-backgrounds.tsx");
  assert.ok(pb.includes('"/backgrounds/fallen-crown.jpg"'), "pass-2 renders live in the profile catalog");''', "p140 s4")
wr(p, s)

# ---- p134 §12 ----
p = "tests/p134-p2p-deposits.test.ts"; s = rd(p)
s = rep(s, '''  const themes = read("../client/src/lib/theme-context.tsx");
  for (const id of ["fallen-knight", "warrior", "rb22"]) assert.ok(themes.includes(`"${id}"`), "THEMES has " + id);
  assert.ok(themes.includes('"fallen-knight", "warrior", "rb22"] as const'), "the three themes are premium (VIP set)");
  const backdrop = read("../client/src/components/layout/ThemeBackdrop.tsx");
  assert.ok(backdrop.includes('"/backgrounds/fallen-crown.jpg"') && backdrop.includes('"/backgrounds/crimson-moon.jpg"'), "theme backdrops wired to the owner images");
  assert.ok(backdrop.includes("THEME_IMAGES") && backdrop.includes('"/backgrounds/gt3-rs.jpg"'), "the GT3 RS image theme renders via THEME_IMAGES");
  const chart = read("../client/src/components/terminal/PriceChart.tsx");
  assert.ok(chart.includes('"bg:fallen-crown"') && chart.includes('"bg:crimson-moon"') && chart.includes('"bg:gt3-rs"'), "chart presets whitelisted");
  assert.ok(chart.includes('if (id === "video:fallen-knight") return "bg:fallen-crown";'), "legacy saved ids remap (never a blank layer)");
  const css = read("../client/src/index.css");
  for (const id of ["fallen-knight", "warrior", "rb22"]) assert.ok(css.includes(`:root[data-theme="${id}"]`), "css theme block " + id);
});''',
'''  // P143 — the owner retired the three wallpaper THEMES (site themes, theme
  // backdrop, terminal picks); the profile catalog + assets keep them
  const themes = read("../client/src/lib/theme-context.tsx");
  for (const id of ["fallen-knight", "warrior", "rb22"]) assert.ok(!themes.includes(`"${id}"`), "THEMES no longer has " + id);
  const backdrop = read("../client/src/components/layout/ThemeBackdrop.tsx");
  assert.ok(!backdrop.includes("THEME_IMAGES") && !backdrop.includes("/backgrounds/"), "backdrop is video-only (five owner video themes)");
  const chart = read("../client/src/components/terminal/PriceChart.tsx");
  assert.ok(!chart.includes('"bg:fallen-crown"'), "chart wallpaper presets retired");
  const css = read("../client/src/index.css");
  for (const id of ["fallen-knight", "warrior", "rb22"]) assert.ok(css.includes(`:root[data-theme="${id}"]`), "css theme block " + id);
});''', "p134 s12")
wr(p, s)
print("PINS UPDATED FOR", BASE)
