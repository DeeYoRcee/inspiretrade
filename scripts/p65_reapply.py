#!/usr/bin/env python3
"""PHASE 65 — re-apply all changes onto the origin/main (PHASE 63/64-era) tree
after the sandbox recycled the working directory to a stale snapshot.
Every patch is anchored to the CURRENT origin/main content."""
import sys

def patch(path, pairs, label):
    s = open(path).read()
    for i, (a, b) in enumerate(pairs):
        n = s.count(a)
        if n == 0 and s.count(b) >= 1:
            continue  # already applied in a previous partial run
        if n != 1:
            print(f"FAIL {label} #{i}: count={n}")
            sys.exit(1)
        s = s.replace(a, b)
    open(path, "w").write(s)
    print(f"ok: {label}")

# ============ PriceChart.tsx ============
PC = "client/src/components/terminal/PriceChart.tsx"
patch(PC, [
    # §5a full date/time helpers
    ('''const fmtHM = (d: Date) => d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tzOpt() });
const fmtDM = (d: Date) => d.toLocaleDateString([], { day: "2-digit", month: "short", timeZone: tzOpt() });
const fmtMY = (d: Date) => d.toLocaleDateString([], { month: "short", year: "numeric", timeZone: tzOpt() });''',
     '''const fmtHM = (d: Date) => d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tzOpt() });
const fmtDM = (d: Date) => d.toLocaleDateString([], { day: "2-digit", month: "short", timeZone: tzOpt() });
const fmtMY = (d: Date) => d.toLocaleDateString([], { month: "short", year: "numeric", timeZone: tzOpt() });
// PHASE 65 §5 — complete date AND time for the crosshair, e.g. "24 Nov 2026 — 16:15".
// Always built from the CANDLE's own timestamp and always in the SAME timezone
// the chart is configured for ("" = viewer locale) — never the system "now".
const fmtStampParts = (d: Date) => {
  const parts = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tzOpt() }).formatToParts(d);
  const get = (t: string) => parts.find((x) => x.type === t)?.value ?? "";
  return { day: get("day"), mon: get("month"), year: get("year"), hm: `${get("hour")}:${get("minute")}` };
};
const fmtFullDT = (d: Date) => {
  const p = fmtStampParts(d);
  return `${p.day} ${p.mon} ${p.year} — ${p.hm}`;
};'''),
    # §5b BOTH axis crosshair formatters (main chart + the replay/review chart)
    ('timeFormatter: (t: number) => fmtHM(new Date(t * 1000)),',
     'timeFormatter: (t: number) => fmtFullDT(new Date(t * 1000)),'),
    ('localization: { timeFormatter: (t: number) => fmtHM(new Date(t * 1000)) },',
     'localization: { timeFormatter: (t: number) => fmtFullDT(new Date(t * 1000)) }, // PHASE 65 §5'),
    # §5c legend stamp gains the year (tz-consistent)
    ('''    const tfSec2 = TF_SECONDS[timeframeRef.current] ?? 60;
    // honor the per-instrument timezone override — the axis/crosshair already
    // do (fmtDM/fmtHM); legend and axis must agree on the same candle
    const stamp = tfSec2 >= 86400
      ? fmtDM(ts2) + (tfSec2 >= 2592000 ? ` ${fmtMY(ts2).split(" ")[1]}` : "")
      : `${fmtDM(ts2)} ${fmtHM(ts2)}`;''',
     '''    const tfSec2 = TF_SECONDS[timeframeRef.current] ?? 60;
    // PHASE 65 §5 — full day/month/year (+ time intraday) in the configured
    // chart timezone; the legend, the axis label and the crosshair agree
    const sp = fmtStampParts(ts2);
    const stamp = tfSec2 >= 86400 ? `${sp.day} ${sp.mon} ${sp.year}` : `${sp.day} ${sp.mon} ${sp.year} ${sp.hm}`;'''),
    # §1 strict marker anchoring
    ('''function findBarIndex(data: Bar[], ts: number): number | null {
  if (!data.length) return null;
  // binary search: last bar whose time <= ts
  let lo = 0;
  let hi = data.length - 1;
  if (ts < data[0].time) return 0;
  if (ts >= data[hi].time) return hi;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (data[mid].time === ts) return mid;
    if (data[mid].time < ts) lo = mid + 1;
    else hi = mid - 1;
  }
  return Math.max(0, hi);
}''',
     '''function findBarIndex(data: Bar[], ts: number): number | null {
  return findBarIndexOpt(data, ts, false, 0);
}

/**
 * Binary search: last bar whose time <= ts. `strict` mode (PHASE 65 §1) is
 * for HISTORICAL MARKERS: a trade outside the loaded range (older than the
 * first bar, or newer than one bar past the newest) returns null instead of
 * being clamped to the edge — a clamped marker renders at a FALSE historical
 * position (bar 0 / last bar) and appears to "drift" as new bars arrive or
 * history loads. Strict markers are skipped until the range covers them
 * (applyMarkers re-runs on history growth and on every appended live bar),
 * never mispositioned.
 */
function findBarIndexOpt(data: Bar[], ts: number, strict: boolean, tfSec: number): number | null {
  if (!data.length) return null;
  let lo = 0;
  let hi = data.length - 1;
  if (ts < data[0].time) return strict ? null : 0;
  if (ts >= data[hi].time) {
    // one bar of tolerance covers a still-open live candle forming "now";
    // anything beyond that would be a false anchor
    if (strict && tfSec > 0 && ts > data[hi].time + 1.5 * tfSec) return null;
    return hi;
  }
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (data[mid].time === ts) return mid;
    if (data[mid].time < ts) lo = mid + 1;
    else hi = mid - 1;
  }
  return Math.max(0, hi);
}'''),
    # §1 applyMarkers: strict + dedupe (PHASE 63 version: positions + trades)
    ('''    const markers: SeriesMarker<Time>[] = [];
    // PHASE 63 §2 + user request: the B/S icon must appear the moment the
    // position opens and STAY on its execution candle while the position is
    // live (the closed-fills ledger used to be the only source, so open
    // positions had no marker at all for up to 30s).
    for (const pos of positionsRef.current) {
      if (pos.symbol !== sym) continue;
      const idx = findBarIndex(data, pos.openedAt);
      if (idx == null) continue;''',
     '''    // PHASE 65 §1 — markers anchor STRICTLY to each event's own execution
    // timestamp: a trade outside the loaded range is skipped (never clamped
    // to bar 0 / last bar), and duplicate markers (same time+position+shape+
    // text) collapse to one. The tf period bounds the live-candle tolerance.
    const tfSec = TF_SECONDS[timeframeRef.current] ?? 60;
    const markers: SeriesMarker<Time>[] = [];
    // PHASE 63 §2 + user request: the B/S icon must appear the moment the
    // position opens and STAY on its execution candle while the position is
    // live (the closed-fills ledger used to be the only source, so open
    // positions had no marker at all for up to 30s).
    for (const pos of positionsRef.current) {
      if (pos.symbol !== sym) continue;
      const idx = findBarIndexOpt(data, pos.openedAt, true, tfSec);
      if (idx == null) continue;'''),
    ('''    for (const tr of tradesRef.current) {
      if (tr.symbol !== sym) continue;
      const idx = findBarIndex(data, tr.openedAt);
      if (idx == null) continue;
      markers.push({
        time: data[idx].time as UTCTimestamp,
        position: tr.side === "buy" ? "belowBar" : "aboveBar",
        color: tr.side === "buy" ? "#22c55e" : "#ef4444",
        shape: tr.side === "buy" ? "arrowUp" : "arrowDown",
        text: `${tr.side === "buy" ? "B" : "S"} ${tr.lots}`,
      });
      const exitIdx = findBarIndex(data, tr.closedAt);
      if (exitIdx != null && exitIdx !== idx) {
        markers.push({
          time: data[exitIdx].time as UTCTimestamp,
          position: tr.side === "buy" ? "aboveBar" : "belowBar",
          color: tr.pnl >= 0 ? "rgba(34,197,94,0.85)" : "rgba(239,68,68,0.85)",
          shape: "circle",
          text: `${tr.pnl >= 0 ? "+" : "−"}$${Math.abs(tr.pnl).toFixed(0)}`,
        });
      }
    }
    markers.sort((a, b) => (a.time as number) - (b.time as number));
    candle.setMarkers(markers);''',
     '''    for (const tr of tradesRef.current) {
      if (tr.symbol !== sym) continue;
      const idx = findBarIndexOpt(data, tr.openedAt, true, tfSec);
      if (idx == null) continue;
      markers.push({
        time: data[idx].time as UTCTimestamp,
        position: tr.side === "buy" ? "belowBar" : "aboveBar",
        color: tr.side === "buy" ? "#22c55e" : "#ef4444",
        shape: tr.side === "buy" ? "arrowUp" : "arrowDown",
        text: `${tr.side === "buy" ? "B" : "S"} ${tr.lots}`,
      });
      const exitIdx = findBarIndexOpt(data, tr.closedAt, true, tfSec);
      if (exitIdx != null && exitIdx !== idx) {
        markers.push({
          time: data[exitIdx].time as UTCTimestamp,
          position: tr.side === "buy" ? "aboveBar" : "belowBar",
          color: tr.pnl >= 0 ? "rgba(34,197,94,0.85)" : "rgba(239,68,68,0.85)",
          shape: "circle",
          text: `${tr.pnl >= 0 ? "+" : "−"}$${Math.abs(tr.pnl).toFixed(0)}`,
        });
      }
    }
    const seen = new Set<string>();
    const unique = markers.filter((m) => {
      const key = `${m.time}|${m.position}|${m.shape}|${m.text}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    unique.sort((a, b) => (a.time as number) - (b.time as number));
    candle.setMarkers(unique);'''),
    # §1 live-append: markers re-applied the moment a new bar lands
    ('''            const idx = timeIdxRef.current;
            for (let i = prev.length; i < bars.length; i++) idx.set(bars[i].time, i);
            applyBarsToSeries("update"); // indicators + tail refresh''',
     '''            const idx = timeIdxRef.current;
            for (let i = prev.length; i < bars.length; i++) idx.set(bars[i].time, i);
            applyBarsToSeries("update"); // indicators + tail refresh
            // PHASE 65 §1 — a freshly appended bar can now cover a trade's
            // execution time (strict anchoring skipped it before): re-apply
            // markers immediately instead of waiting for the 30s poll
            applyMarkers();'''),
], "PriceChart")

# ============ drawings.ts: L/S redesign + multiline annotations ============
D = "client/src/lib/drawings.ts"
patch(D, [
    # §3 — clean TV-style labels: prices at the right edge (collision-aware),
    # compact header in the reward zone; %/pips/lots/$ stats behind a flag
    ('''      ctx.save();
      ctx.setLineDash([]);
      ctx.font = `bold ${d.style.fontSize}px ui-sans-serif, system-ui`;
      if (d.style.showLabels !== false) {
        ctx.fillStyle = lossCol;
        ctx.fillText(`Stop ${fmtPositionPrice(stopP, digits)}`, xL + 4, stop.y + (stop.y > entry.y ? -4 : d.style.fontSize + 2));
        ctx.fillStyle = profitCol;
        ctx.fillText(`Target ${fmtPositionPrice(targetP, digits)}`, xL + 4, target.y + (target.y > entry.y ? -4 : d.style.fontSize + 2));
        ctx.fillStyle = d.style.color;
        ctx.fillText(`Entry ${fmtPositionPrice(entryP, digits)}`, xL + 4, entry.y + d.style.fontSize + 4);
        // right-aligned % distances (chart-measured, always exact)
        ctx.textAlign = "right";
        ctx.fillStyle = lossCol;
        ctx.fillText(`−${calc.riskPctOfPrice.toFixed(2)}%${riskPips ? ` · ${riskPips.toFixed(1)}p` : ""}`, xR - 4, stop.y + (stop.y > entry.y ? -4 : d.style.fontSize + 2));
        ctx.fillStyle = profitCol;
        ctx.fillText(`+${calc.rewardPctOfPrice.toFixed(2)}%${rewardPips ? ` · ${rewardPips.toFixed(1)}p` : ""}`, xR - 4, target.y + (target.y > entry.y ? -4 : d.style.fontSize + 2));
        ctx.textAlign = "left";
      }
      // header: direction · RR · size + money (money ONLY when the live
      // balance was provided — never fabricated). P46 §1.2: the whole text
      // block honours showLabels — off means a clean, label-free box.
      const dir = isLong ? "Long" : "Short";
      if (d.style.showLabels !== false) {
        let header = `${dir} · RR ${calc.rr.toFixed(2)}`;
        if (calc.lots != null) header += ` · ${calc.lots.toFixed(2)} lots`;
        if (calc.riskAmount != null && calc.rewardAmount != null) {
          header += ` · Risk $${calc.riskAmount.toFixed(0)} / Reward $${calc.rewardAmount.toFixed(0)}`;
        }
        ctx.fillStyle = d.style.color;
        ctx.fillText(header, xL + 4, yTop - 6);
      }
      ctx.restore();''',
     '''      ctx.save();
      ctx.setLineDash([]);
      ctx.font = `bold ${d.style.fontSize}px ui-sans-serif, system-ui`;
      if (d.style.showLabels !== false) {
        // PHASE 65 §3 — TradingView-clean default view: Entry/Stop/Target
        // prices OUTSIDE the right band edge (collision-aware vertical layout)
        // + ONE compact direction·RR label centered in the reward zone. The
        // verbose stats (% distance, pips, position size, $ risk/reward) live
        // behind the "Stats" toggle in the properties bar — not on the chart.
        ctx.font = `${d.style.fontWeight === "bold" ? "bold " : ""}${d.style.fontSize}px ui-sans-serif, system-ui`;
        type Lbl = { y: number; text: string; color: string };
        const labels: Lbl[] = [
          { y: entry.y, text: fmtPositionPrice(entryP, digits), color: d.style.color },
          { y: stop.y, text: fmtPositionPrice(stopP, digits), color: lossCol },
          { y: target.y, text: fmtPositionPrice(targetP, digits), color: profitCol },
        ].sort((a, b) => a.y - b.y);
        const lh = d.style.fontSize + 3;
        for (let i = 1; i < labels.length; i++) {
          if (labels[i].y - labels[i - 1].y < lh) labels[i].y = labels[i - 1].y + lh;
        }
        ctx.textAlign = "left";
        for (const l of labels) {
          ctx.fillStyle = l.color;
          // the label may shift to fit; the level LINE keeps the true price
          ctx.fillText(l.text, xR + 6, l.y + d.style.fontSize / 2 - 1);
        }
        // compact identifier centered in the reward zone
        const dir = isLong ? "Long" : "Short";
        ctx.textAlign = "center";
        ctx.font = `bold ${d.style.fontSize}px ui-sans-serif, system-ui`;
        ctx.fillStyle = "rgba(226,232,240,0.92)";
        ctx.fillText(`${dir} · RR ${calc.rr.toFixed(2)}`, (xL + xR) / 2, Math.min(entry.y, target.y) + (Math.abs(target.y - entry.y) / 2) + d.style.fontSize / 2 - 2);
        // verbose stats ONLY when the user enables them (properties bar)
        if (d.style.showStats === true) {
          ctx.textAlign = "right";
          ctx.font = `${d.style.fontWeight === "bold" ? "bold " : ""}${d.style.fontSize}px ui-sans-serif, system-ui`;
          ctx.fillStyle = lossCol;
          ctx.fillText(`−${calc.riskPctOfPrice.toFixed(2)}%${riskPips ? ` · ${riskPips.toFixed(1)}p` : ""}${calc.riskAmount != null ? ` · $${calc.riskAmount.toFixed(0)}` : ""}`, xR - 4, Math.min(entry.y, stop.y) + d.style.fontSize + 2);
          ctx.fillStyle = profitCol;
          ctx.fillText(`+${calc.rewardPctOfPrice.toFixed(2)}%${rewardPips ? ` · ${rewardPips.toFixed(1)}p` : ""}${calc.rewardAmount != null ? ` · $${calc.rewardAmount.toFixed(0)}` : ""}${calc.lots != null ? ` · ${calc.lots.toFixed(2)} lots` : ""}`, xR - 4, Math.max(entry.y, target.y) - 4);
        }
        ctx.textAlign = "left";
      }
      ctx.restore();'''),
    # §4 multiline annotations
    ('''  ctx.fillStyle = d.style.textColor || d.style.color;
  ctx.fillText(d.text, at.x + 4, at.y + dy);
  ctx.restore();
}''',
     '''  ctx.fillStyle = d.style.textColor || d.style.color;
  // PHASE 65 §4 — multiline annotations: every \\n becomes its own line under
  // the same anchor, so "Strong Resistance\\nSupply Zone" renders stacked
  const lines = String(d.text).split("\\n").slice(0, 8);
  const lineH = d.style.fontSize * 1.3;
  if (d.style.textBg && lines.length > 1) {
    const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const bx = ctx.textAlign === "center" ? at.x + 4 - widest / 2 : ctx.textAlign === "right" ? at.x + 4 - widest + 3 : at.x + 1;
    ctx.fillStyle = d.style.textBg;
    ctx.globalAlpha = 0.8 * (d.style.opacity ?? 1);
    ctx.fillRect(bx, at.y + dy - d.style.fontSize, widest + 6, lineH * lines.length + 3);
    ctx.globalAlpha = 1;
    ctx.fillStyle = d.style.textColor || d.style.color;
  }
  lines.forEach((line, i) => ctx.fillText(line, at.x + 4, at.y + dy + i * lineH));
  ctx.restore();
}'''),
], "drawings")

# ============ dialogs.tsx ============
DG = "client/src/components/terminal/chart/dialogs.tsx"
patch(DG, [
    # task 3 — TradingView-like first-visit defaults (white, green/red)
    ('''export const DEFAULT_SETTINGS: ChartSettings = {
  // user request: the chart grid ships OFF for everyone — the background
  // lines stay quiet unless a user turns "Show grid" on in the settings
  grid: false, countdown: true, legend: true, magnet: true, magnetMode: 1, bidAsk: true,
  upColor: "#e9edf4", downColor: "#9598a1",
  bgColor: "#0a0a0a", gridColor: "#171717", crosshairColor: "rgba(163,163,163,0.45)",
  drawColor: "#38bdf8", drawWidth: 2, drawDash: "solid", drawFontSize: 12,
};''',
     '''export const DEFAULT_SETTINGS: ChartSettings = {
  // the chart grid ships OFF for everyone — the background lines stay quiet
  // unless a user turns "Show grid" on in the settings.
  // PHASE 65 (user request) — TradingView-style FIRST-VISIT defaults: clean
  // white chart, classic green/red candles. Users who already saved settings
  // (localStorage it_chart_settings) keep their own values.
  grid: false, countdown: true, legend: true, magnet: true, magnetMode: 1, bidAsk: true,
  upColor: "#22c55e", downColor: "#ef4444",
  bgColor: "#ffffff", gridColor: "#e5e7eb", crosshairColor: "rgba(120,123,134,0.5)",
  drawColor: "#2962ff", drawWidth: 2, drawDash: "solid", drawFontSize: 12,
};'''),
    # §4 dialog annotation field for EVERY type (multiline)
    ('''        {drawing.type === "text" && (
          <label className="col-span-2"><span className="mb-0.5 block text-[10px] text-slate-400">Text</span>
            <input value={text} onChange={(e) => setText(e.target.value)} className="num-input" /></label>
        )}''',
     '''        {/* PHASE 65 §4 — annotation support for EVERY drawing type: a
            multiline text field ("Strong Resistance\\nSupply Zone"). For the
            dedicated text tools it is the object's own content; for all other
            tools it is the attached annotation that moves with the object. */}
        <label className="col-span-2"><span className="mb-0.5 block text-[10px] text-slate-400">Text annotation</span>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={200}
            placeholder="Add a description (multiline supported)…"
            className="num-input w-full resize-y" /></label>'''),
    ('''            if (drawing.type === "text" && text !== (drawing.text ?? "")) patch.text = text.slice(0, 200);''',
     '''            if (text !== (drawing.text ?? "")) patch.text = text.length ? text.slice(0, 200) : undefined;'''),
    # §4 context-menu annotation actions
    ('''    items.push({ label: state.hitHidden ? "Show drawing" : "Hide drawing", onClick: () => actions.toggleHide(state.hitDrawingId!) });
    items.push({ label: "Duplicate drawing", onClick: () => actions.duplicateDrawing(state.hitDrawingId!) });''',
     '''    items.push({ label: state.hitHidden ? "Show drawing" : "Hide drawing", onClick: () => actions.toggleHide(state.hitDrawingId!) });
    items.push({ label: "Duplicate drawing", onClick: () => actions.duplicateDrawing(state.hitDrawingId!) });
    // PHASE 65 §4 — annotation actions on ANY drawing: add/edit opens the
    // properties dialog on the (multiline) text field; remove clears it
    items.push({ label: "Add/Edit annotation…", onClick: () => actions.editDrawingText(state.hitDrawingId!) });
    if (state.hitHasText) items.push({ label: "Remove annotation", danger: true, onClick: () => actions.removeDrawingText(state.hitDrawingId!) });'''),
    ('''  hitDrawingId: string | null;
  /** the hit drawing's visibility — labels the hide/show action */
  hitHidden?: boolean;''',
     '''  hitDrawingId: string | null;
  /** the hit drawing's visibility — labels the hide/show action */
  hitHidden?: boolean;
  /** PHASE 65 §4 — the hit drawing carries an annotation */
  hitHasText?: boolean;'''),
    ('''    duplicateDrawing: (id: string) => void;
    toggleHide: (id: string) => void;''',
     '''    duplicateDrawing: (id: string) => void;
    toggleHide: (id: string) => void;
    /** PHASE 65 §4 — open the properties dialog on the annotation field */
    editDrawingText: (id: string) => void;
    /** clear the attached annotation */
    removeDrawingText: (id: string) => void;'''),
], "dialogs")

# ============ DrawingPropsBar: Stats toggle for position tools ============
PB = "client/src/components/terminal/chart/DrawingPropsBar.tsx"
s = open(PB).read()
count = s.count('<ToggleBtn label="Labels" on={style.showLabels !== false} onClick={() => setStyle({ showLabels: style.showLabels === false ? undefined : false })} />')
assert count == 2, f"labels toggle count {count}"
s = s.replace('<ToggleBtn label="Labels" on={style.showLabels !== false} onClick={() => setStyle({ showLabels: style.showLabels === false ? undefined : false })} />',
              '<ToggleBtn label="Labels" on={style.showLabels !== false} onClick={() => setStyle({ showLabels: style.showLabels === false ? undefined : false })} />\n'
              '                  {/* PHASE 65 §3 — verbose stats (%/pips/lots/$) are off the\n'
              '                      chart by default; this toggle brings them back */}\n'
              '                  <ToggleBtn label="Stats" on={style.showStats === true} onClick={() => setStyle({ showStats: style.showStats === true ? undefined : true })} />')
open(PB, "w").write(s)
print("ok: props bar Stats toggle")

# ============ ReferralMilestones: bottom-aligned Claim ============
RM = "client/src/components/wallet/ReferralMilestones.tsx"
patch(RM, [
    ('''                {isClaimed ? (
                  <Badge variant="outline" className="gap-1 border-success/50 text-success">
                    <CheckCircle2 className="h-3 w-3" /> Claimed
                  </Badge>
                ) : (
                  <Button size="sm" className="h-7 px-3 text-xs" disabled={!reached || claim.isPending} onClick={() => claim.mutate(i)}>
                    {claim.isPending && claim.variables === i ? "…" : "Claim"}
                  </Button>
                )}''',
     '''                {/* pinned to the tile bottom so all five controls sit on one
                    baseline regardless of how many reward chips the tier has */}
                <div className="mt-auto flex items-center justify-center pt-1.5">
                  {isClaimed ? (
                    <Badge variant="outline" className="gap-1 border-success/50 text-success">
                      <CheckCircle2 className="h-3 w-3" /> Claimed
                    </Badge>
                  ) : (
                    <Button size="sm" className="h-7 px-3 text-xs" disabled={!reached || claim.isPending} onClick={() => claim.mutate(i)}>
                      {claim.isPending && claim.variables === i ? "…" : "Claim"}
                    </Button>
                  )}
                </div>'''),
], "milestones")

# ============ TerminalPage: remove Backtest ============
TP = "client/src/pages/TerminalPage.tsx"
patch(TP, [
    ('import BacktestWorkspace from "@/components/terminal/BacktestWorkspace";\n', ''),
    ('type TerminalMode = "live" | "replay" | "backtest" | "analytics" | "calendar" | "news";',
     'type TerminalMode = "live" | "replay" | "analytics" | "calendar" | "news";'),
    ('''  { id: "replay", label: "Replay" },
  { id: "backtest", label: "Backtest" },''',
     '''  { id: "replay", label: "Replay" },'''),
    ('  if (mode === "backtest" || mode === "analytics" || mode === "calendar" || mode === "news") {',
     '  if (mode === "analytics" || mode === "calendar" || mode === "news") {'),
    ('''          {mode === "backtest" && <BacktestWorkspace />}
          {mode === "analytics" && <AnalyticsWorkspace />}''',
     '''          {mode === "analytics" && <AnalyticsWorkspace />}'''),
], "terminal backtest removal")

# sanitize a stale persisted mode
s = open(TP).read()
a = '''  const [mode, setMode] = useState<TerminalMode>(
    () => (localStorage.getItem(MODE_KEY) as TerminalMode) || "live",
  );'''
b = '''  const [mode, setMode] = useState<TerminalMode>(() => {
    const stored = localStorage.getItem(MODE_KEY) as TerminalMode | null;
    // "backtest" was removed — never restore a stale persisted mode
    return stored && MODES.some((m) => m.id === stored) ? stored : "live";
  });'''
assert s.count(a) == 1, "mode sanitize"
open(TP, "w").write(s.replace(a, b))
print("ok: mode sanitize")

# ============ index.css: remove the f1 diagonal streaks ============
IC = "client/src/index.css"
patch(IC, [
    (''':root[data-theme="f1"] body::before {
  content: "";
  position: fixed;
  inset: -20% -30%;
  z-index: -1;
  pointer-events: none;
  background-image: repeating-linear-gradient(
    100deg,
    transparent 0px, transparent 118px,
    hsl(0 85% 55% / 0.055) 121px, transparent 127px,
    transparent 150px,
    hsl(0 0% 100% / 0.03) 152px, transparent 156px
  );
  animation: f1-streaks 3.6s linear infinite;
}
@keyframes f1-streaks {
  from { transform: translate3d(0, 0, 0); }
  to { transform: translate3d(-160px, 36px, 0); }
}''',
     '''/* PHASE 65 §2 — the f1 animated diagonal streak layer was REMOVED at the
   source: the repeating-linear-gradient swept diagonal red/white streaks
   across the page behind the terminal and chart. f1 keeps its identity
   colors; the streak decoration is gone. */'''),
    ('''@media (prefers-reduced-motion: reduce) {
  :root[data-theme="money"] body { animation: none; }
  :root[data-theme="f1"] body::before { animation: none; }
}''',
     '''@media (prefers-reduced-motion: reduce) {
  :root[data-theme="money"] body { animation: none; }
}'''),
], "index.css streaks")

print("ALL PATCHES APPLIED")
