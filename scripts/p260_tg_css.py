#!/usr/bin/env python3
"""Replace the .tg-liquid block in index.css with the full P260 spec."""

p = "client/src/index.css"
s = open(p).read()
i = s.index("/* ================= P257 — Terminal \"Liquid Glass\" theme (real water) =================")
j = s.index("/* ================= P259 — News liquid-glass symbol filter bar =================")

NEW = '''/* ================= P257/P260 — Terminal "Liquid Glass" theme =================
   Scope: body.tg-liquid (the project's [data-terminal-theme="liquid-glass"]).
   The Default terminal theme and every other site theme stay untouched.
   Panels = glass (.tg-panel look), actives = white drops (.tg-drop look),
   dark blue removed, neutral #0a0a0c page + two static dark red glows.
   NO backdrop-filter anywhere near the chart; NO looping animations. */
body.tg-liquid {
  --tg-panel:
    radial-gradient(ellipse 45% 40% at 20% 0%, rgba(255, 255, 255, 0.22), transparent 70%),
    rgba(255, 255, 255, 0.05);
  --tg-shadow:
    inset 0 2px 5px rgba(255, 255, 255, 0.28),
    inset 0 -6px 12px rgba(255, 255, 255, 0.08),
    0 8px 18px rgba(0, 0, 0, 0.55);
}
/* page + default chart backdrop: neutral #0a0a0c (candles keep green/red) */
body.tg-liquid [data-tg="root"] {
  background: #0a0a0c !important;
}
body.tg-liquid [data-tg="root"]::before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  background:
    radial-gradient(circle at 12% 18%, rgba(127, 29, 29, 0.30), transparent 36%),
    radial-gradient(circle at 86% 84%, rgba(127, 29, 29, 0.22), transparent 34%);
}
/* the chart host + sub-pane backgrounds lose their dark blue under the theme */
body.tg-liquid [data-tg="root"] [class*="bg-[#0b1220]"],
body.tg-liquid [data-tg="root"] [class*="bg-[#0a101f]"] {
  background: rgba(255, 255, 255, 0.03) !important;
}
/* ── .tg-panel: every terminal container ───────────────────────────────── */
body.tg-liquid [data-tg="panel"],
body.tg-liquid [data-tg="rail"],
body.tg-liquid [data-tg="bar"],
body.tg-liquid [class*="bg-slate-900/80"],
body.tg-liquid [class*="bg-slate-900/85"],
body.tg-liquid [class*="bg-slate-900/95"],
body.tg-liquid [class*="bg-slate-900/60"],
body.tg-liquid [class*="bg-slate-950/80"],
body.tg-liquid [class*="bg-slate-900"] {
  background: var(--tg-panel) !important;
  border: 1px solid rgba(255, 255, 255, 0.24);
  border-radius: 18px;
  box-shadow: var(--tg-shadow);
}
/* small buttons inside the panels: quiet glass chips, still readable */
body.tg-liquid [class*="bg-slate-800"],
body.tg-liquid [class*="bg-slate-950"] {
  background: rgba(255, 255, 255, 0.07) !important;
  border-color: rgba(255, 255, 255, 0.16);
  border-radius: 12px;
}
body.tg-liquid [class*="border-slate-800"],
body.tg-liquid [class*="border-slate-700"] {
  border-color: rgba(255, 255, 255, 0.18);
}
/* ── .tg-drop: every active state (all sky/purple-blue highlights gone) ── */
body.tg-liquid [class*="bg-sky-600"],
body.tg-liquid [class*="bg-sky-500/10"],
body.tg-liquid [class*="bg-sky-950"],
body.tg-liquid [class*="text-sky-300"][class*="bg-"],
body.tg-liquid .bg-sky-600\\/80,
body.tg-liquid [class*="bg-sky-500"] {
  background:
    radial-gradient(ellipse 60% 35% at 30% 12%, rgba(255, 255, 255, 0.85), transparent 70%),
    rgba(255, 255, 255, 0.16) !important;
  color: #fff !important;
  border: 1px solid rgba(255, 255, 255, 0.45) !important;
  border-radius: 999px !important;
  box-shadow:
    inset 0 2px 6px rgba(255, 255, 255, 0.5),
    inset 0 -4px 8px rgba(255, 255, 255, 0.2),
    0 5px 10px rgba(0, 0, 0, 0.5) !important;
  transition: background 0.4s ease, box-shadow 0.4s ease;
}
/* text/icon-only actives (crosshair, chart type, etc.) keep the accent white */
body.tg-liquid [class*="text-sky-300"] {
  color: #ffffff !important;
  text-shadow: 0 0 8px rgba(255, 255, 255, 0.35);
}
body.tg-liquid [class*="border-sky-500"],
body.tg-liquid [class*="border-sky-700"] {
  border-color: rgba(255, 255, 255, 0.45) !important;
}
/* the mode switcher droplet slides to the new selection (transform only) */
body.tg-liquid .tg-mode-drop {
  position: absolute;
  top: 2px;
  bottom: 2px;
  left: 0;
  border-radius: 999px;
  background:
    radial-gradient(ellipse 60% 35% at 30% 12%, rgba(255, 255, 255, 0.85), transparent 70%),
    rgba(255, 255, 255, 0.16);
  border: 1px solid rgba(255, 255, 255, 0.45);
  box-shadow:
    inset 0 2px 6px rgba(255, 255, 255, 0.5),
    inset 0 -4px 8px rgba(255, 255, 255, 0.2),
    0 5px 10px rgba(0, 0, 0, 0.5);
  transition: transform 0.4s cubic-bezier(0.34, 1.4, 0.64, 1);
  pointer-events: none;
}
@media (prefers-reduced-motion: reduce) {
  body.tg-liquid .tg-mode-drop { transition: none; }
  body.tg-liquid [class*="bg-sky-"] { transition: none; }
}
/* dropdowns / popovers (Radix portals live at body level, still scoped) */
body.tg-liquid [data-radix-popper-content-wrapper] [class*="bg-slate-9"],
body.tg-liquid [data-radix-popper-content-wrapper] [class*="bg-slate-8"] {
  background: var(--tg-panel) !important;
  border: 1px solid rgba(255, 255, 255, 0.24) !important;
  border-radius: 14px !important;
  box-shadow: var(--tg-shadow) !important;
}
/* the music dock sits BELOW the toolbar rows — never covers "Live" */
body.tg-liquid .music-dock {
  top: 11rem !important;
}
/* the BUY/SELL panel must not cover the price scale: no left-side glow
   spread and a clean straight left edge next to the chart */
body.tg-liquid [data-tg="panel"] {
  border-top-left-radius: 6px;
  border-bottom-left-radius: 6px;
}
/* price strip + balance/equity rows stay glass but slightly denser */
body.tg-liquid [class*="bg-slate-900/95"] {
  border-radius: 14px;
}
/* keep hover feedback fast — no filters anywhere near the chart */
body.tg-liquid [class*="hover:bg-slate-800"]:hover {
  background: rgba(255, 255, 255, 0.12) !important;
}

'''
s = s[:i] + NEW + s[j:]
open(p, "w").write(s)
print("css ok")
