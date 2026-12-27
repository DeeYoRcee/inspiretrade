#!/usr/bin/env python3
"""Terminal wave: bg-video defer (freeze fix), tg-theme live chart bg,
full Liquid Glass coverage CSS, music dock offset."""

def edit(path, fn):
    s = open(path).read()
    s2 = fn(s)
    with open(path, "w") as fh:
        fh.write(s2)
    print(path, "OK")

# ---------- ChartToolbar: dispatch tg-theme event ----------
def toolbar(s):
    old = '''  useEffect(() => {
    document.body.classList.toggle("tg-liquid", terminalTheme === "liquid");
    try { localStorage.setItem("tj-terminal-theme", terminalTheme); } catch { /* private mode */ }
  }, [terminalTheme]);'''
    assert old in s, "theme effect"
    s = s.replace(old, '''  useEffect(() => {
    document.body.classList.toggle("tg-liquid", terminalTheme === "liquid");
    try { localStorage.setItem("tj-terminal-theme", terminalTheme); } catch { /* private mode */ }
    // P260 — the chart canvas reads this event to swap its background
    // (applyOptions only — the chart is never re-created on a theme change).
    window.dispatchEvent(new CustomEvent("tg-theme", { detail: terminalTheme }));
  }, [terminalTheme]);''', 1)
    return s
edit("client/src/components/terminal/chart/ChartToolbar.tsx", toolbar)

# ---------- PriceChart: liquid-aware chart bg + video defer ----------
def chart(s):
    # 1. helper + default const near COLORS
    old = '''const COLORS = {'''
    assert old in s, "colors"
    s = s.replace(old, '''/* P260 — Terminal Liquid Glass: the DEFAULT dark-blue chart background is
   replaced by a neutral #0a0a0c (painted by CSS behind a transparent canvas).
   A user-chosen custom bgColor (chart style presets) is kept untouched. */
const TG_DEFAULT_BG = "#0b1220";
function tgLiquidBg(bgColor: string | undefined): string | null {
  if (typeof document === "undefined" || !document.body.classList.contains("tg-liquid")) return null;
  const custom = (bgColor || "").trim().toLowerCase();
  if (custom && custom !== TG_DEFAULT_BG.toLowerCase()) return custom;
  return "rgba(0,0,0,0)";
}

const COLORS = {''', 1)
    # 2. second chart creation (line ~1316)
    old = '''layout: { background: { type: ColorType.Solid, color: (mergedSettings.bgImage || mergedSettings.snowFx) ? "rgba(0,0,0,0)" : safeColor(mergedSettings.bgColor, COLORS.bg) }, textColor: safeColor(mergedSettings.textColor, COLORS.text), fontSize: 11 },'''
    assert old in s, "second chart"
    s = s.replace(old, '''layout: { background: { type: ColorType.Solid, color: (mergedSettings.bgImage || mergedSettings.snowFx) ? "rgba(0,0,0,0)" : (tgLiquidBg(mergedSettings.bgColor) ?? safeColor(mergedSettings.bgColor, COLORS.bg)) }, textColor: safeColor(mergedSettings.textColor, COLORS.text), fontSize: 11 },''', 1)
    # 3. main chart creation
    old = '''layout: { background: { type: ColorType.Solid, color: (s0.bgImage || s0.snowFx) ? "rgba(0,0,0,0)" : safeColor(s0.bgColor, COLORS.bg) }, textColor: safeColor(s0.textColor, COLORS.text), fontSize: 11, attributionLogo: false },'''
    assert old in s, "main chart"
    s = s.replace(old, '''layout: { background: { type: ColorType.Solid, color: (s0.bgImage || s0.snowFx) ? "rgba(0,0,0,0)" : (tgLiquidBg(s0.bgColor) ?? safeColor(s0.bgColor, COLORS.bg)) }, textColor: safeColor(s0.textColor, COLORS.text), fontSize: 11, attributionLogo: false },''', 1)
    # 4. live theme change → applyOptions (no re-create)
    old = '''    chartRef.current = chart;'''
    assert old in s, "chartRef"
    s = s.replace(old, '''    chartRef.current = chart;
    /* P260 — Terminal Liquid Glass: a theme switch swaps ONLY the canvas
       background (applyOptions) — the chart, its data and the feed persist. */
    const onTgTheme = (e: Event) => {
      const st = mergedSettingsRef.current;
      const c = st.bgImage || st.snowFx ? "rgba(0,0,0,0)" : (tgLiquidBg(st.bgColor) ?? safeColor(st.bgColor, COLORS.bg));
      chartRef.current?.applyOptions({ layout: { background: { type: ColorType.Solid, color: c } } });
    };
    window.addEventListener("tg-theme", onTgTheme);''', 1)
    # cleanup listener where chartRef.current = null
    old = '''      chartRef.current = null;'''
    if old in s:
        s = s.replace(old, '''      window.removeEventListener("tg-theme", onTgTheme);
      chartRef.current = null;''', 1)
    # 5. bg video defer — the freeze fix (previews untouched)
    old = '''  const [bgVideoGate, setBgVideoGate] = useState(false);'''
    if old not in s:
        anchor = "  const [replaySelect"
        if anchor in s:
            s = s.replace(anchor, '''  /* P260 — video backgrounds mount ~400ms AFTER the chart's first paint
     (a same-tick <video autoplay> decoding while the chart built froze the
     open animation on weaker GPUs). Previews are untouched. */
  const [bgVideoGate, setBgVideoGate] = useState(false);
  const bgImageId = mergedSettings.bgImage || "";
  useEffect(() => {
    setBgVideoGate(false);
    if (!bgImageId) return;
    const id = window.setTimeout(() => setBgVideoGate(true), 400);
    return () => window.clearTimeout(id);
  }, [bgImageId]);
''' + anchor, 1)
    # gate the video branch
    old = '''          if (videoSrc) {'''
    assert old in s, "video branch"
    s = s.replace(old, '''          if (videoSrc && bgVideoGate) {''', 1)
    return s
edit("client/src/components/terminal/PriceChart.tsx", chart)

# ---------- MusicPlayer: stable class name ----------
def music(s):
    old = 'className="fixed left-2 top-[7rem] z-[45] sm:left-3 sm:top-[4.25rem]"'
    if old in s:
        s = s.replace(old, 'className="music-dock fixed left-2 top-[7rem] z-[45] sm:left-3 sm:top-[4.25rem]"', 1)
        return s
    return s
edit("client/src/components/music/MusicPlayer.tsx", music)
