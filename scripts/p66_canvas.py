#!/usr/bin/env python3
"""P66 part 2 — DrawingCanvas interaction fixes (v2, corrected anchors)."""
import sys, re

def patch(path, pairs, label):
    s = open(path).read()
    for i, (a, b) in enumerate(pairs):
        n = s.count(a)
        if n != 1:
            print(f"FAIL {label} #{i}: count={n}"); sys.exit(1)
        s = s.replace(a, b)
    open(path, "w").write(s)
    print(f"ok: {label}")

DC = "client/src/components/terminal/chart/DrawingCanvas.tsx"

# ---- A) imports: rect helpers (anchored to the drawings import) ----
patch(DC, [
    ('''import {
  hitTest, makeDrawing, renderDrawing, setupCanvas, regressionLine,''',
     '''import {
  hitTest, makeDrawing, renderDrawing, setupCanvas, regressionLine,
  rectHandlePoints, rectHandleApply,'''),
], "canvas imports")

# ---- B) chip rects: module array → per-instance ref ----
patch(DC, [
    ('''/** PHASE 63 — chip rects of the CURRENT frame, filled by drawTradeLine and
 *  consumed by the pointerdown hit-test (clicking a label opens the panel). */
const tradeChipRects: { t: TradeLine; x: number; y: number; w: number; h: number }[] = [];

const CHIP_H = 18;

function drawTradeLine(
  ctx: CanvasRenderingContext2D,
  price: number,
  t: TradeLine,
  conv: ChartConverter,
  dragging: boolean,
  /** vertical chip offset from label stacking (overlapping lines) */
  stackOffset = 0,
): void {''',
     '''/** PHASE 63 — trade-line chip rects. P66 §10: the array itself moved to a
 *  per-instance ref (chipRectsRef) — a module-level array was shared by every
 *  PriceChart on the page, so in multi-chart layouts a chip click could open
 *  the panel of a DIFFERENT chart. drawTradeLine receives the array to fill. */
type TradeChipRect = { t: TradeLine; x: number; y: number; w: number; h: number };

const CHIP_H = 18;

function drawTradeLine(
  ctx: CanvasRenderingContext2D,
  price: number,
  t: TradeLine,
  conv: ChartConverter,
  dragging: boolean,
  /** vertical chip offset from label stacking (overlapping lines) */
  stackOffset = 0,
  /** P66 §10 — the calling chart's rect collector */
  chipRects: TradeChipRect[] = [],
): void {'''),
    ('''  tradeChipRects.push({ t, x: chipX, y: chipY, w, h: CHIP_H });''',
     '''  chipRects.push({ t, x: chipX, y: chipY, w, h: CHIP_H });'''),
    ('''  /** P46 §2.5 — last snap location for the visual feedback ring (post-clip) */
  const snapFlashRef = useRef<XY | null>(null);''',
     '''  /** P46 §2.5 — last snap location for the visual feedback ring (post-clip) */
  const snapFlashRef = useRef<XY | null>(null);
  /** P66 §10 — THIS chart's clickable trade-line chips (per-instance) */
  const chipRectsRef = useRef<TradeChipRect[]>([]);'''),
    ('''    // ---- trade lines (positions) -------------------------------------------
    tradeChipRects.length = 0;''',
     '''    // ---- trade lines (positions) -------------------------------------------
    const chipRects = chipRectsRef.current;
    chipRects.length = 0;'''),
    ('''      if (dragged) drawTradeLine(ctx, dragged.price, dragged, conv, true);''',
     '''      if (dragged) drawTradeLine(ctx, dragged.price, dragged, conv, true, 0, chipRects);'''),
    ('''        drawTradeLine(ctx, t.price, t, conv, false, n * (CHIP_H - 3));''',
     '''        drawTradeLine(ctx, t.price, t, conv, false, n * (CHIP_H - 3), chipRects);'''),
    ('''      drawTradeLine(ctx, drag.trade.price, drag.trade, conv, true);''',
     '''      drawTradeLine(ctx, drag.trade.price, drag.trade, conv, true, 0, chipRectsRef.current);'''),
    ('''    for (const r of tradeChipRects) {''',
     '''    for (const r of chipRectsRef.current) {'''),
], "chip rects per-instance")

# ---- C) shared canvas-point mapper + cursorFor cursors ----
patch(DC, [
    ('''  const cursorFor = (p: XY): string => {''',
     '''  /** P66 §8 — ONE canvas-point mapper for hit-testing/cursors: off-scale
   * anchors clamp like the renderer does (never ±9999 sentinels poisoning
   * the geometry), so drawings anchored beyond the visible range still
   * select and drag predictably. */
  const canvasPts = (d: Drawing): XY[] => {
    const conv = converterRef.current;
    if (!conv) return [];
    const topPrice = conv.price(0);
    return d.points.map((q) => {
      const yRaw = conv.y(q.price);
      const y = yRaw ?? (topPrice != null && q.price > topPrice ? 1 : conv.paneH - 1);
      return { x: conv.x(q.time) ?? -conv.paneW * 0.25, y };
    });
  };

  const cursorFor = (p: XY): string => {'''),
    ('''    if (hit?.handle != null) return "grab";
    if (hit) return "move";''',
     '''    if (hit?.handle != null) {
      // P66 §6 — directional resize cursors on the semantic handles
      const hd = drawingsRef.current[hit.index];
      if (hd?.type === "rect") {
        if (hit.handle <= 3) return "nwse-resize";
        if (hit.handle <= 5) return "ns-resize";
        return "ew-resize";
      }
      if (hd && isPositionTool(hd.type)) {
        if (hit.handle <= 2) return "ns-resize";
        return "ew-resize";
      }
      return "grab";
    }
    if (hit) return "move";'''),
], "canvasPts + cursors")

s = open(DC).read()
old_map = "(d) => d.points.map((q) => ({ x: conv.x(q.time) ?? -9999, y: conv.y(q.price) ?? -9999 }))"
n = s.count(old_map)
s = s.replace(old_map, "canvasPts")
open(DC, "w").write(s)
print(f"ok: {n} hit maps → canvasPts")

# ---- D) magnet: preview + release commit snap ----
patch(DC, [
    ('''      } else if (m && pts.length < wantPts) {
        // P38 §5 — Shift-locked preview leg
        const last = drag.drawing.points[drag.drawing.points.length - 1];
        const anchor = last ? (() => { const ax = conv.x(last.time); const ay = conv.y(last.price); return ax != null && ay != null ? { x: ax, y: ay } : null; })() : null;
        pts.push(anchor ? snapLegScreen(anchor, m, shiftRef.current, drag.drawing.type) : m);
      }''',
     '''      } else if (m && pts.length < wantPts) {
        // P66 §3 — the in-flight preview leg snaps to OHLC live (magnet + flash
        // ring), so what the user sees while dragging is EXACTLY what commits
        let mp: XY = m;
        const tNow = conv.time(m.x), prNow = conv.price(m.y);
        if (tNow != null && prNow != null) {
          const sNow = snapPoint(tNow, prNow);
          if (sNow.time !== tNow || sNow.price !== prNow) {
            const sx = conv.x(sNow.time), sy = conv.y(sNow.price);
            if (sx != null && sy != null) mp = { x: sx, y: sy };
          }
        }
        // P38 §5 — Shift-locked preview leg
        const last = drag.drawing.points[drag.drawing.points.length - 1];
        const anchor = last ? (() => { const ax = conv.x(last.time); const ay = conv.y(last.price); return ax != null && ay != null ? { x: ax, y: ay } : null; })() : null;
        pts.push(anchor ? snapLegScreen(anchor, mp, shiftRef.current, drag.drawing.type) : mp);
      }'''),
    ('''              const finalPt = snapLegMarket(d.points[d.points.length - 1], { time, price }, e.shiftKey, tool);''',
     '''              // P66 §3 — the release point snaps to OHLC exactly like a
              // click-committed anchor (the old path skipped magnet entirely,
              // so press-drag-release — the primary gesture — never snapped)
              const sFinal = snapPoint(time, price);
              const finalPt = snapLegMarket(d.points[d.points.length - 1], sFinal, e.shiftKey, tool);'''),
], "magnet preview + release")

# ---- E) rect handle drag ----
patch(DC, [
    ('''      } else {
        let pt: DrawingPoint = { time, price };
        if (snapPx) {
          const s = snapPoint(time, price);
          if (s.time !== time || s.price !== price) { pt = s; flashAt(s.time, s.price); }
        }
        points[drag.handle] = pt;
      }''',
     '''      } else if (drag.original.type === "rect" && drag.original.points.length === 2) {
        // P66 §4 — eight-handle rectangle: corners 0-3, edges 4/5 (price
        // only) and 6/7 (time only). The pure market-space helper keeps the
        // semantics unit-tested; magnet applies to the dragged handle.
        let t2 = time, pr2 = price;
        if (snapPx) {
          const s = snapPoint(time, price);
          if (s.time !== time || s.price !== price) { t2 = s.time; pr2 = s.price; flashAt(s.time, s.price); }
        }
        const rp = rectHandleApply(points, drag.handle, t2, pr2);
        points[0] = rp[0];
        points[1] = rp[1];
      } else {
        let pt: DrawingPoint = { time, price };
        if (snapPx) {
          const s = snapPoint(time, price);
          if (s.time !== time || s.price !== price) { pt = s; flashAt(s.time, s.price); }
        }
        points[drag.handle] = pt;
      }'''),
], "rect drag")

# ---- F) active-handle dot (fixes the pts[3] crash) ----
patch(DC, [
    ('''        renderDrawing(ctx, drag.drawing, pts, W, H, true, renderEnvRef.current);
        if (drag.mode === "handle" && drag.handle != null) drawHandle(ctx, pts[drag.handle], true);''',
     '''        renderDrawing(ctx, drag.drawing, pts, W, H, true, renderEnvRef.current);
        if (drag.mode === "handle" && drag.handle != null) {
          // P66 — the active dot sits on the SEMANTIC handle (position tools
          // use the 5 derived anchors, rectangles the 8 derived handles); the
          // raw pts array has neither — pts[3] used to be undefined and the
          // drag preview crashed the redraw (width-resize looked impossible)
          const hp = isPositionTool(drag.drawing.type) && pts.length >= 3
            ? positionAnchors(pts)[drag.handle]
            : drag.drawing.type === "rect" && pts.length === 2
              ? rectHandlePoints(pts)[drag.handle]
              : pts[drag.handle];
          if (hp) drawHandle(ctx, hp, true);
        }'''),
], "active handle dot")

# ---- G) hover glow bbox ----
patch(DC, [
    ('''          ctx.strokeStyle = d.style.color;
          ctx.beginPath();
          if (d.type === "hline") { ctx.moveTo(0, pts[0].y); ctx.lineTo(W, pts[0].y); }
          else if (d.type === "vline") { ctx.moveTo(pts[0].x, 0); ctx.lineTo(pts[0].x, H); }
          else { ctx.moveTo(pts[0].x, pts[0].y); ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y); }
          ctx.stroke();
          ctx.restore();''',
     '''          ctx.strokeStyle = d.style.color;
          ctx.beginPath();
          if (d.type === "hline") { ctx.moveTo(0, pts[0].y); ctx.lineTo(W, pts[0].y); }
          else if (d.type === "vline") { ctx.moveTo(pts[0].x, 0); ctx.lineTo(pts[0].x, H); }
          else {
            // P66 §6 — highlight the object's BOUNDING BOX (the old diagonal
            // pts[0]→last told shapes/fibs nothing about their hit area)
            const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
            const x0 = Math.min(...xs) - 5, y0 = Math.min(...ys) - 5;
            const x1 = Math.max(...xs) + 5, y1 = Math.max(...ys) + 5;
            ctx.moveTo(x0, y0);
            ctx.lineTo(x1, y0);
            ctx.lineTo(x1, y1);
            ctx.lineTo(x0, y1);
            ctx.closePath();
          }
          ctx.stroke();
          ctx.restore();'''),
], "hover bbox")

# ---- H) price-scale drags redraw ----
patch(DC, [
    ('''    if (!drag) {
      const c0 = cursorFor(p); // one hit-test per move (was two full passes)''',
     '''    if (!drag) {
      // P66 §8 — dragging the PRICE SCALE (vertical zoom) fires no visible-
      // range event; a pressed pointer coalesces a redraw so drawings never
      // lag behind the scale. rAF-throttled by scheduleHover.
      if (e.buttons) scheduleHover();
      const c0 = cursorFor(p); // one hit-test per move (was two full passes)'''),
], "scale drag redraw")

print("P66 CANVAS DONE")
