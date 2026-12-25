#!/usr/bin/env python3
"""P67 quick fixes: markers off, chip pnl off, prop full-open, titles public,
CR7 poster centered, knight poster lower, storm bolt stronger."""
import sys

def patch(path, pairs, label):
    s = open(path).read()
    for i, (a, b) in enumerate(pairs):
        n = s.count(a)
        if n != 1:
            print(f"FAIL {label} #{i}: count={n}"); sys.exit(1)
        s = s.replace(a, b)
    open(path, "w").write(s)
    print(f"ok: {label}")

PC = "client/src/components/terminal/PriceChart.tsx"

# ---- 1) remove trade markers from candles (P67 user request) ----------------
patch(PC, [
    ('''  const applyMarkers = useCallback(() => {
    const candle = candleRef.current;
    if (!candle) return;
    const sym = symbolRef.current;
    const data = barsRef.current;
    if (!data.length) { candle.setMarkers([]); return; }''',
     '''  // P67 user request: the trade-history markers on the candles (the B/S
  // arrows and the +$x / −$x profit circles) are no longer wanted — the chart
  // stays clean; positions and orders are still visible as the MT5-style
  // entry/SL/TP lines. applyMarkers is kept as a no-op so every call site
  // (symbol switch, account switch, position changes) still clears markers.
  const applyMarkers = useCallback(() => {
    const candle = candleRef.current;
    if (!candle) return;
    candle.setMarkers([]);'''),
], "applyMarkers noop")

s = open(PC).read()
# drop the rest of the old body between the new no-op and the effect
a = s[s.find("    candle.setMarkers([]);"):]
start = a.find("\n", a.find("candle.setMarkers([]);"))
end = a.find("  useEffect(() => {")
if end == -1 or start == -1:
    print("FAIL markers tail"); sys.exit(1)
s = s.replace(a[start:end], "\n")

# remove the history-poll effect that only fed the markers
a2 = '''  useEffect(() => {
    if (!accountId) { tradesRef.current = []; applyMarkers(); return; }
    let disposed = false;
    const fetchTrades = () => {
      void tradingApi.getHistory(accountId, 200)
        .then((trades) => { if (!disposed) { tradesRef.current = trades; applyMarkers(); } })
        .catch(() => { /* transient — the interval retries */ });
    };
    fetchTrades();
    const timer = setInterval(fetchTrades, 30_000);
    return () => { disposed = true; clearInterval(timer); };
  }, [accountId, applyMarkers]);
'''
assert s.count(a2) == 1, "fetch effect"
s = s.replace(a2, "")
open(PC, "w").write(s)
print("ok: markers fetch removed")

# ---- 2) trade-line chip: drop the floating +/−$ pnl segment -----------------
DC = "client/src/components/terminal/chart/DrawingCanvas.tsx"
patch(DC, [
    ('''    segs.push({ text: priceText, fg: "#e2e8f0" });
    if (t.pnl != null) {
      segs.push({
        text: `${t.pnl >= 0 ? "+" : "\\u2212"}$${Math.abs(t.pnl).toFixed(2)}`,
        fg: t.pnl >= 0 ? "#4ade80" : "#f87171",
        bold: true,
      });
    }
  } else {''',
     '''    segs.push({ text: priceText, fg: "#e2e8f0" });
    // P67 user request: the floating +/−$ profit label no longer renders on
    // the entry chip — the chart carries no per-trade profit text anymore.
  } else {'''),
], "chip pnl removed")

# ---- 3) prop page: footer/ad section back on the first screen ---------------
PF = "client/src/pages/PropFirmPage.tsx"
patch(PF, [
    ('<main className="min-h-screen ', '<main className="'),
], "prop min-h-screen")

# ---- 4) titles visible to everyone on profiles ------------------------------
PR = "client/src/components/public-profile/ProfilePresentation.tsx"
patch(PR, [
    ('import { getProfileBackground, BackgroundVideo } from "@/lib/profile-backgrounds";',
     'import { getProfileBackground, BackgroundVideo } from "@/lib/profile-backgrounds";\nimport { titlesForProfile, TitleStrip } from "@/pages/TitlesPage";'),
    ('''        <p className="relative text-sm text-emerald-50/60">@{profile.username}</p>''',
     '''        <p className="relative text-sm text-emerald-50/60">@{profile.username}</p>
        {/* P67 user request: earned titles (CEO / VIP / Collector) render on
            every public profile — computed from the published snapshot. */}
        <TitleStrip size="sm" titles={titlesForProfile({ ceo: profile.ceo, isPremium: profile.vip, usernames: profile.usernames })} />'''),
], "public titles")

PG = "client/src/pages/ProfilePage.tsx"
patch(PG, [
    ('''          {/* Telegram-collectible style — every handle this account holds */}
          {heldUsernames.length > 1 && (''',
     '''          {/* P67 user request: earned titles (CEO / VIP / Collector) show on
              the profile card for everyone */}
          <TitleStrip size="sm" titles={titlesForProfile({ ceo: profile?.ceo, isPremium: isVip, usernames: profile?.usernames })} />
          {/* Telegram-collectible style — every handle this account holds */}
          {heldUsernames.length > 1 && ('''),
], "own titles")

s = open(PG).read()
anchor = 'import type { PublicProfileSettings } from "@/lib/public-profile";'
assert s.count(anchor) == 1
s = s.replace(anchor, anchor + '\nimport { titlesForProfile, TitleStrip } from "@/pages/TitlesPage";')
open(PG, "w").write(s)
print("ok: ProfilePage import")

# ---- 5/6/7) css: cr7 centered, knight lower, storm bolt ---------------------
CSS = "client/src/index.css"
patch(CSS, [
    (''':root[data-theme="cr7"] body::after {
  content: "";
  position: fixed;
  bottom: 0;
  right: 2vw;
  z-index: -2;''',
     ''':root[data-theme="cr7"] body::after {
  content: "";
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  margin: 0 auto;
  z-index: -2;'''),
    (''':root[data-theme="knight"] body::after {
  content: "";
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;''',
     ''':root[data-theme="knight"] body::after {
  content: "";
  position: fixed;
  left: 0;
  right: 0;
  /* P67 user request: the knight poster sits a touch lower */
  bottom: -7vh;'''),
    ('''.bg-fx-storm {
  background-image:''',
     '''.bg-fx-storm::before {
  /* P67 user request: a visible lightning bolt flashes across the storm
     overlay twice per cycle (steps() so the flash is snappy, not eased) */
  content: "";
  position: absolute;
  inset: 0;
  background:
    linear-gradient(115deg, transparent 46%, rgb(226 240 255 / 0.3) 49.6%, rgb(255 255 255 / 0.5) 50%, transparent 53.5%),
    linear-gradient(112deg, transparent 58%, rgb(226 240 255 / 0.18) 60%, transparent 62%);
  opacity: 0;
  animation: bgfx-bolt 7s steps(1) infinite;
}
@keyframes bgfx-bolt {
  0%, 79.9%, 82.1%, 86.9%, 88.1%, 100% { opacity: 0; }
  80%, 82% { opacity: 1; }
  87%, 88% { opacity: 0.75; }
}
.bg-fx-storm {
  background-image:'''),
    ('''      rgb(190 205 225 / 0.07) 34px 36px,''',
     '''      rgb(190 205 225 / 0.09) 34px 36px,'''),
    ('''      rgb(190 205 225 / 0.05) 52px 54px,''',
     '''      rgb(190 205 225 / 0.07) 52px 54px,'''),
    ('''  .bg-fx-storm, .bg-fx-storm::after, .bg-fx-petals { animation: none; }''',
     '''  .bg-fx-storm, .bg-fx-storm::after, .bg-fx-storm::before, .bg-fx-petals { animation: none; }'''),
], "css fixes")

print("ALL P67 QUICK FIXES APPLIED")
