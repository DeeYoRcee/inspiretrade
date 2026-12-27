#!/usr/bin/env python3
"""P258 wave D+E: market listing glass cards (8), water droplet tabs (9),
terminal bg previews always visible (2), Terminal Theme switcher (10)."""
import re

def edit(path, fn):
    s = open(path).read()
    s2 = fn(s)  # transform first (truncation-safe)
    with open(path, "w") as fh:
        fh.write(s2)
    print(path, "OK")

# ================= FragmentCard.tsx: liquid glass (task 8) =================
NEW_CARD = '''import { useMemo } from "react";
import { getFragment, RARITY_META, type FragmentDef, type Rarity } from "@shared/fragments";
import { cn } from "@/lib/utils";

export function rarityStyle(rarity: Rarity) {
  const meta = RARITY_META[rarity];
  return {
    color: meta.color,
    borderColor: `${meta.color}55`,
    background: `linear-gradient(180deg, transparent 55%, ${meta.color}1f 100%)`,
  };
}

/* P259 — readable text on every rarity color: white fill + soft dark stroke */
function isDarkColor(hex: string): boolean {
  const m = hex.replace("#", "");
  const r = parseInt(m.slice(0, 2), 16), g = parseInt(m.slice(2, 4), 16), b = parseInt(m.slice(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.55;
}

interface FragmentCardProps {
  fragmentId: string;
  count?: number;
  className?: string;
  footer?: React.ReactNode;
  highlight?: boolean;
}

/* P259 — puzzle piece art (110px) filled with the rarity color, showing the
   prop size and the fragment number from the item data. */
function PuzzleArt({ color, sizeLabel, num }: { color: string; sizeLabel: string; num: string }) {
  const light = !isDarkColor(color);
  const txt = light ? "rgba(0,0,0,0.78)" : "rgba(255,255,255,0.95)";
  return (
    <svg viewBox="0 0 100 100" width={110} height={110} aria-hidden className="shrink-0">
      <path
        d="M18 22 h24 a11 11 0 1 1 16 0 h24 v24 a11 11 0 1 0 0 16 v24 h-24 a11 11 0 1 0 -16 0 h-24 v-24 a11 11 0 1 1 0 -16 z"
        fill={color}
        opacity="0.92"
      />
      <text x="50" y="47" textAnchor="middle" fontSize="15" fontWeight="800" fill={txt} style={{ paintOrder: "stroke" }} stroke="rgba(0,0,0,0.25)" strokeWidth="0.6">
        {sizeLabel}
      </text>
      <text x="50" y="66" textAnchor="middle" fontSize="12" fontWeight="700" fill={txt} opacity="0.85">
        {num}
      </text>
    </svg>
  );
}

/* P259 — "liquid glass" listing/inventory card. Rarity colors come from the
   ONE shared mapping (RARITY_META) — never invented here. Hover lifts 3px
   with a soft glow in the rarity color (transform-only animation). */
export function FragmentCard({ fragmentId, count, className, footer, highlight }: FragmentCardProps) {
  const fragment = useMemo<FragmentDef>(() => getFragment(fragmentId) || FRAGMENTS_FALLBACK, [fragmentId]);
  const meta = RARITY_META[fragment.rarity];
  const c = meta.color;
  const m = fragment.name.match(/\\$?\\s*(\\d+\\s*[kK]?\\$?)\\s*(\\d+)?/);
  const sizeLabel = m ? (m[1].includes("$") ? m[1].replace(/\\s+/, "") : `$${m[1].replace(/\\s+/, "")}`) : "Prop";
  const num = m?.[2] ? `#${m[2]}` : "";
  const badgeText = isDarkColor(c) ? "rgba(255,255,255,0.95)" : "rgba(0,0,0,0.8)";

  return (
    <div
      className={cn(
        "group relative flex flex-col items-center gap-3 overflow-hidden rounded-[22px] border p-[18px] text-center transition-transform duration-200",
        "fragment-glass",
        className,
      )}
      style={{
        borderColor: c,
        background: `linear-gradient(160deg, ${c}66, ${c}14 45%, ${c}40)`,
        boxShadow: `inset 0 1px 1px rgba(255,255,255,.6), 0 14px 30px rgba(0,0,0,.55)${highlight ? `, 0 0 26px ${c}59` : ""}`,
        // @ts-expect-error CSS custom property
        "--frag-c": c,
      }}
    >
      {typeof count === "number" && count > 1 && (
        <span className="absolute right-2 top-2 rounded-full px-2 py-0.5 text-xs font-bold" style={{ backgroundColor: `${c}33`, color: badgeText }}>
          ×{count}
        </span>
      )}
      <PuzzleArt color={c} sizeLabel={sizeLabel} num={num} />
      <p className="text-base font-bold leading-tight text-white">{fragment.name}</p>
      <span className="rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider" style={{ backgroundColor: c, color: badgeText }}>
        {meta.label}
      </span>
      {footer}
      {/* CS2-style rarity bar */}
      <div className="absolute bottom-0 left-0 h-1 w-full opacity-80" style={{ background: `linear-gradient(90deg, ${c}00, ${c}, ${c}00)` }} />
    </div>
  );
}

const FRAGMENTS_FALLBACK: FragmentDef = {
  id: "unknown",
  name: "Unknown",
  icon: "Crown",
  rarity: "common",
  dropPercent: 0,
};
'''
with open("client/src/components/rewards/FragmentCard.tsx", "w") as fh:
    fh.write(NEW_CARD)
print("FragmentCard OK")

# ================= MarketPage.tsx: water tabs + avatar footer + glass buy =================
def market(s):
    # controlled tabs + droplet measurement
    i0 = s.index('<Tabs defaultValue="market">')
    j0 = s.index("</TabsList>", i0) + len("</TabsList>")
    old = s[i0:j0]
    assert old in s, "tabs list"
    new = '''  <Tabs value={tab} onValueChange={setTab}>
    {/* P259 — water droplet tab switcher: a clear droplet flows to the active
        tab (springy, transform-only), idle micro-wobble via SVG turbulence on
        the droplet layer only — text stays sharp. Reduced motion: no wobble/flow. */}
    <TabsList className="market-water relative grid w-full grid-cols-3 rounded-full border border-white/25 sm:inline-flex sm:w-auto">
      <span aria-hidden className="market-droplet" style={{ transform: `translateX(${drop.x}px)`, width: drop.w }} />
      {ripple && <span key={ripple.id} aria-hidden className="market-ripple" style={{ left: ripple.x }} onAnimationEnd={() => setRipple(null)} />}
      <TabsTrigger ref={(el) => { tabRefs.current.market = el as HTMLButtonElement | null; }} value="market" className="gap-1.5 rounded-full"><Store className="h-4 w-4" />{t("marketTab")}</TabsTrigger>
      <TabsTrigger ref={(el) => { tabRefs.current.usernames = el as HTMLButtonElement | null; }} value="usernames" className="gap-1.5 rounded-full"><AtSign className="h-4 w-4" />{t("usernamesTab")}</TabsTrigger>
      <TabsTrigger ref={(el) => { tabRefs.current.mine = el as HTMLButtonElement | null; }} value="mine" className="gap-1.5 rounded-full"><ShoppingBag className="h-4 w-4" />{t("myListings")}</TabsTrigger>
    </TabsList>'''
    indent = old[:len(old) - len(old.lstrip())]
    new_ind = new.replace("\n  ", "\n" + indent)
    s = s.replace(old, new_ind, 1)

    # component state (insert right after the component's first useState or function head)
    anchor = "export default function MarketPage()"
    assert anchor in s, "page fn"
    state = anchor + '''
/* P259 — droplet position + ripple for the water tab switcher */
  const [tab, setTab] = useState("market");
  const tabRefs = useRef<Record<string, HTMLElement | null>>({ market: null, usernames: null, mine: null });
  const [drop, setDrop] = useState({ x: 0, w: 0 });
  const [ripple, setRipple] = useState<{ x: number; id: number } | null>(null);
  useEffect(() => {
    const el = tabRefs.current[tab];
    if (el) setDrop({ x: el.offsetLeft, w: el.offsetWidth });
  }, [tab]);
  const TAB_IDS = ["market", "usernames", "mine"] as const;'''
    s = s.replace(anchor, state, 1)

    # imports: useEffect/useRef may be missing
    s = re.sub(r'^import \{ useState(.*?) \} from "react";$',
               lambda m: f'import {{ useState{m.group(1)}, useEffect, useRef }} from "react";'
               if "useEffect" not in m.group(1) else m.group(0),
               s, count=1, flags=re.MULTILINE)

    # ripple on click: TabsTrigger onClick (Radix passes it through)
    for tid in ["market", "usernames", "mine"]:
        s = s.replace(f'<TabsTrigger ref={{(el) => {{ tabRefs.current.{tid} = el as HTMLButtonElement | null; }}}}',
                      f'<TabsTrigger ref={{(el) => {{ tabRefs.current.{tid} = el as HTMLButtonElement | null; }}}} onClick={{(e) => {{ const r = (e.currentTarget as HTMLElement).parentElement?.getBoundingClientRect(); if (r) setRipple({{ x: e.clientX - r.left, id: Date.now() }}); }}}}', 1)

    # fragment footer: seller avatar (all listing cards)
    s = re.sub(
        r'<span className="max-w-\[120px\] truncate">@\{listing\.sellerName\}</span>',
        '<span className="flex min-w-0 items-center gap-1.5">\n' +
        '                <span aria-hidden className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/15 text-[9px] font-bold uppercase text-white">{(listing.sellerName || "?").slice(0, 1)}</span>\n' +
        '                <span className="max-w-[110px] truncate">@{listing.sellerName}</span>\n' +
        '              </span>',
        s)

    # glass buy button
    s = s.replace('className="w-full rounded-xl font-semibold"',
                  'className="glass-btn w-full rounded-xl font-semibold"')
    return s

edit("client/src/pages/MarketPage.tsx", market)

# ================= ChartToolbar.tsx: previews always visible (2) + theme switcher (10) =================
def toolbar(s):
    # previews: always mounted, first frame via metadata preload; only active plays
    old = '''                          onMouseEnter={() => setBgPreview(o.id)}
                          onMouseLeave={() => setBgPreview((cur) => (cur === o.id ? null : cur))}
'''
    if old in s:
        s = s.replace(old, "", 1)
    old = '''                                {(bgPreview === o.id || active) && (
                                  <video src={o.video} aria-hidden autoPlay loop muted playsInline className="h-full w-full object-cover" />
                                )}'''
    assert old in s, "video gate"
    s = s.replace(old, '''                                {/* P259 — preview always visible (first frame); only the ACTIVE one plays */}
                                <video src={o.video} aria-hidden muted playsInline loop autoPlay={active} preload="metadata" className="h-full w-full object-cover" />''', 1)
    # drop the now-unused state
    s = re.sub(r'\n\s*const \[bgPreview, setBgPreview\] = useState<string \\| null>\\(null\\);', '', s, count=1)

    # Terminal Theme switcher state + persistence
    old = '  const [themeOpen, setThemeOpen] = useState(false);'
    assert old in s, "themeOpen"
    s = s.replace(old, old + '''
  /* P259 — Terminal Theme: Default / Liquid Glass. Pure CSS-class switch —
     the chart, its canvas and the price feeds are never touched. */
  const [terminalTheme, setTerminalTheme] = useState<"" | "liquid">(() => {
    try { return localStorage.getItem("tj-terminal-theme") === "liquid" ? "liquid" : ""; } catch { return ""; }
  });
  useEffect(() => {
    document.body.classList.toggle("tg-liquid", terminalTheme === "liquid");
    try { localStorage.setItem("tj-terminal-theme", terminalTheme); } catch { /* private mode */ }
  }, [terminalTheme]);''', 1)

    # buttons: desktop — Terminal Theme before Chart background
    old = '''            <Popover open={bgOpen} onOpenChange={setBgOpen}>
              <PopoverTrigger asChild>
                <ToolButton title="Chart background" active={bgOpen} onClick={() => {}}><ImageIcon className="h-4 w-4" /></ToolButton>
              </PopoverTrigger>'''
    assert old in s, "desktop bg btn"
    s = s.replace(old, '''            <Popover open={terminalThemeOpen} onOpenChange={setTerminalThemeOpen}>
              <PopoverTrigger asChild>
                <ToolButton title="Terminal Theme" active={terminalThemeOpen} onClick={() => {}}><Droplet className="h-4 w-4" /></ToolButton>
              </PopoverTrigger>
              <PopoverContent container={portalContainer} align="end" sideOffset={6} className="w-44 rounded-lg border border-slate-700 bg-slate-900/95 p-1 shadow-xl backdrop-blur-[10px]">
                {terminalThemeBody}
              </PopoverContent>
            </Popover>
''' + old, 1)
    # phone variant
    old = '''            <ToolButton title="Chart background" active={bgOpen} onClick={() => setBgOpen(true)}><ImageIcon className="h-4 w-4" /></ToolButton>'''
    assert old in s, "phone bg btn"
    s = s.replace(old, '''            <ToolButton title="Terminal Theme" active={terminalThemeOpen} onClick={() => setTerminalThemeOpen(true)}><Droplet className="h-4 w-4" /></ToolButton>
            <PhoneSheet open={terminalThemeOpen} onOpenChange={setTerminalThemeOpen}>{terminalThemeBody}</PhoneSheet>
''' + old, 1)

    # state + body for the menu
    s = s.replace('  const [themeOpen, setThemeOpen] = useState(false);',
                  '  const [themeOpen, setThemeOpen] = useState(false);\n  const [terminalThemeOpen, setTerminalThemeOpen] = useState(false);', 1)
    anchor = '  const themeBody = ('
    assert anchor in s, "themeBody"
    body = '''  const terminalThemeBody = (
    <div className="p-1">
      <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Terminal Theme</p>
      {([
        { id: "" as const, label: "Default" },
        { id: "liquid" as const, label: "Liquid Glass" },
      ]).map((o) => (
        <button
          key={o.id}
          onClick={() => { setTerminalTheme(o.id); setTerminalThemeOpen(false); }}
          className={cn(
            "flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-[11px] transition-colors hover:bg-slate-800",
            terminalTheme === o.id ? "bg-slate-800 text-primary" : "text-slate-300",
          )}
        >
          {o.label}
          {terminalTheme === o.id && <Check className="h-3.5 w-3.5" />}
        </button>
      ))}
    </div>
  );
''' + anchor
    s = s.replace(anchor, body, 1)

    # icons: Droplet (+ Check if missing)
    s = re.sub(r'import \{([^}]+)\} from "lucide-react";',
               lambda m: 'import {' + m.group(1).rstrip().rstrip(',') + ', Droplet } from "lucide-react";'
               if '"lucide-react"' in m.group(0) and "Droplet" not in m.group(1) else m.group(0),
               s, count=1)
    if not re.search(r'\bCheck\b', s.split('from "lucide-react"')[0]):
        s = re.sub(r'import \{([^}]+)\} from "lucide-react";',
                   lambda m: 'import {' + m.group(1).rstrip().rstrip(',') + ', Check } from "lucide-react";',
                   s, count=1)
    return s

edit("client/src/components/terminal/chart/ChartToolbar.tsx", toolbar)

# ================= PriceChart root + TradingPanel root: data-tg hooks =================
def pricechart(s):
    old = '<div ref={wrapperRef} data-chart-dark="1"'
    assert old in s, "chart root"
    s = s.replace(old, '<div ref={wrapperRef} data-chart-dark="1" data-tg="root"', 1)
    return s
edit("client/src/components/terminal/PriceChart.tsx", pricechart)

def tradingpanel(s):
    m = re.search(r'<aside[^>]*className="([^"]*border-l[^"]*)"', s)
    if m:
        s = s.replace(m.group(0), m.group(0).replace("<aside", '<aside data-tg="panel"', 1), 1)
    else:
        m2 = re.search(r'<div[^>]*className="([^"]*border-l[^"]*)"', s)
        assert m2, "trading panel root"
        s = s.replace(m2.group(0), m2.group(0).replace("<div", '<div data-tg="panel"', 1), 1)
    return s
edit("client/src/components/terminal/TradingPanel.tsx", tradingpanel)

# ================= index.css: market water + fragment glass + tg-liquid =================
s = open("client/src/index.css").read()
CSS = '''

/* ================= P259 — Market water tab switcher ================= */
.market-water {
  background: rgba(255, 255, 255, 0.05);
  -webkit-backdrop-filter: blur(6px) saturate(180%);
  backdrop-filter: blur(6px) saturate(180%);
  box-shadow:
    inset 0 2px 3px rgba(255, 255, 255, 0.45),
    inset 0 -3px 8px rgba(255, 255, 255, 0.12),
    0 10px 30px rgba(0, 0, 0, 0.5);
}
.market-water [role="tab"] {
  background: transparent;
  border: none;
  z-index: 1;
  color: rgba(255, 255, 255, 0.72);
}
.market-water [role="tab"][data-state="active"] {
  background: transparent;
  color: #ffffff;
}
.market-droplet {
  position: absolute;
  top: 4px;
  bottom: 4px;
  left: 0;
  border-radius: 9999px;
  pointer-events: none;
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.55) 0%, rgba(255, 255, 255, 0.12) 38%, rgba(255, 255, 255, 0.05) 72%, rgba(255, 255, 255, 0.18) 100%);
  box-shadow:
    inset 0 1px 2px rgba(255, 255, 255, 0.65),
    inset 0 -2px 6px rgba(255, 255, 255, 0.25),
    0 4px 14px rgba(0, 0, 0, 0.35);
  transition: transform 0.6s cubic-bezier(0.34, 1.3, 0.64, 1);
  filter: url(#water-wobble);
}
.market-water [role="tab"] {
  transition: none;
}
.market-ripple {
  position: absolute;
  top: 50%;
  width: 120px;
  height: 120px;
  border-radius: 9999px;
  border: 2px solid rgba(255, 255, 255, 0.5);
  pointer-events: none;
  transform: translate(0, -50%) scale(0.1);
  opacity: 0.6;
  animation: market-ripple 0.55s ease-out forwards;
}
@keyframes market-ripple {
  to {
    transform: translate(0, -50%) scale(1);
    opacity: 0;
  }
}

/* ================= P259 — fragment liquid-glass cards ================= */
.fragment-glass {
  -webkit-backdrop-filter: blur(18px) saturate(180%);
  backdrop-filter: blur(18px) saturate(180%);
}
.fragment-glass:hover {
  transform: translateY(-3px);
  box-shadow:
    inset 0 1px 1px rgba(255, 255, 255, 0.6),
    0 14px 30px rgba(0, 0, 0, 0.55),
    0 0 26px var(--frag-c, rgba(255, 255, 255, 0.3));
}
.glass-btn {
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.18), rgba(255, 255, 255, 0.06)) !important;
  border: 1px solid rgba(255, 255, 255, 0.3);
  -webkit-backdrop-filter: blur(8px);
  backdrop-filter: blur(8px);
}
.glass-btn:hover {
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.26), rgba(255, 255, 255, 0.10)) !important;
}

/* ================= P259 — Terminal "Liquid Glass" theme =================
   Gradients + shadows only on large surfaces (no backdrop-filter anywhere
   near the canvas); menus keep a small blur; transform/opacity animations. */
.tg-liquid [data-tg="root"]::before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  background:
    radial-gradient(46% 38% at 8% 4%, rgba(127, 29, 29, 0.22), transparent 60%),
    radial-gradient(42% 34% at 94% 96%, rgba(127, 29, 29, 0.16), transparent 60%);
}
.tg-liquid [data-tg="panel"] {
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.12), rgba(255, 255, 255, 0.03));
  border: 1px solid rgba(255, 255, 255, 0.18);
  box-shadow:
    inset 0 1px 1px rgba(255, 255, 255, 0.4),
    inset 0 -1px 2px rgba(255, 255, 255, 0.12),
    0 8px 24px rgba(0, 0, 0, 0.5);
  border-radius: 14px;
}
.tg-liquid .bg-sky-600\\/80 {
  background:
    radial-gradient(ellipse 70% 55% at 50% 0%, rgba(255, 255, 255, 0.5), rgba(255, 255, 255, 0.14) 48%, rgba(255, 255, 255, 0.05) 100%) !important;
  border: 1px solid rgba(255, 255, 255, 0.4);
  box-shadow:
    inset 0 1px 2px rgba(255, 255, 255, 0.55),
    inset 0 -2px 6px rgba(255, 255, 255, 0.2);
}
.tg-liquid .bg-slate-800:hover {
  background: rgba(255, 255, 255, 0.1);
}
@media (prefers-reduced-motion: reduce) {
  .market-droplet {
    transition: none;
    filter: none;
  }
  .market-ripple {
    display: none;
  }
  .fragment-glass,
  .fragment-glass:hover {
    transition: none;
    transform: none;
  }
}
'''
if ".market-water" not in s:
    open("client/src/index.css", "w").write(s + CSS)
    print("index.css OK")
