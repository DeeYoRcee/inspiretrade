#!/usr/bin/env python3
"""P66 part 1 — drawings.ts: rect 8-handle system (pure), position level-line
drag, textPos center, selection handle sets, blue frame removal, hit radius."""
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

D = "client/src/lib/drawings.ts"

# ---- 1) textPos gains "center" (P66 §2) -------------------------------------
patch(D, [
    ('''  /** where the attached text sits relative to the anchors */
  textPos?: "start" | "end" | "above" | "below";''',
     '''  /** where the attached text sits relative to the anchors — P66 §2 adds
   * "center" (midpoint) between the two ends */
  textPos?: "start" | "center" | "end" | "above" | "below";'''),

    # ---- 2) drawAttachedText renders center ----
    ('''  if (pos === "end") at = pts[pts.length - 1];
  else if (pos === "above" || pos === "below") {
    const a = pts[0], b = pts[pts.length - 1];
    at = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  } else at = pts[0];''',
     '''  if (pos === "end") at = pts[pts.length - 1];
  else if (pos === "center" || pos === "above" || pos === "below") {
    // P66 §2 — center shares the midpoint with above/below; the vertical
    // offset below decides which side of the line the text sits on
    const a = pts[0], b = pts[pts.length - 1];
    at = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  } else at = pts[0];'''),

    # ---- 3) rectHandlePoints + rectHandleApply (pure, after positionAnchors) ----
    ('''// ---------------------------------------------------------------------------
// P46 §1 — TradingView-grade position interactions (pure, unit-tested)
// ---------------------------------------------------------------------------''',
     '''/**
 * P66 §4 — the EIGHT interactive handles of a rectangle, canvas px:
 * 0/1 = the two anchor corners · 2/3 = the two derived corners ·
 * 4/5 = top/bottom edge midpoints (vertical-only resize) · 6/7 = left/right
 * edge midpoints (horizontal-only resize). hitTest and the drag logic in
 * DrawingCanvas share this exact encoding.
 */
export function rectHandlePoints(pts: XY[]): XY[] {
  if (pts.length < 2) return pts;
  const [a, b] = pts;
  const xL = Math.min(a.x, b.x), xR = Math.max(a.x, b.x);
  const yT = Math.min(a.y, b.y), yB = Math.max(a.y, b.y);
  const xM = (xL + xR) / 2, yM = (yT + yB) / 2;
  return [
    a, b,
    { x: a.x, y: b.y }, { x: b.x, y: a.y },
    { x: xM, y: yT }, { x: xM, y: yB },
    { x: xL, y: yM }, { x: xR, y: yM },
  ];
}

/**
 * P66 §4 — apply a rectangle handle drag in MARKET coordinates (pure):
 * corners 0-3 reposition their corner; edges 4/5 move ONLY the top/bottom
 * boundary (prices of the other side untouched); edges 6/7 move ONLY the
 * left/right boundary. Flips normalize at render time, so dragging a corner
 * past the opposite one just mirrors the rect like TradingView.
 */
export function rectHandleApply(
  points: DrawingPoint[],
  handle: number,
  time: number,
  price: number,
): DrawingPoint[] {
  if (points.length < 2) return points;
  const a = { ...points[0] };
  const b = { ...points[1] };
  switch (handle) {
    case 0: a.time = time; a.price = price; break;
    case 1: b.time = time; b.price = price; break;
    case 2: a.time = time; b.price = price; break;
    case 3: b.time = time; a.price = price; break;
    case 4:
    case 5: {
      const extreme = handle === 4 ? Math.max(a.price, b.price) : Math.min(a.price, b.price);
      if (a.price === extreme) a.price = price; else b.price = price;
      break;
    }
    case 6:
    case 7: {
      const extreme = handle === 6 ? Math.min(a.time, b.time) : Math.max(a.time, b.time);
      if (a.time === extreme) a.time = time; else b.time = time;
      break;
    }
  }
  return [a, b];
}

// ---------------------------------------------------------------------------
// P46 §1 — TradingView-grade position interactions (pure, unit-tested)
// ---------------------------------------------------------------------------'''),

    # ---- 4) hit radius 10 → 12 px (P66 §6: precise selection zoomed out) ----
    ('''const HANDLE_HIT = 10;  // px radius around endpoints (P44: touch-friendlier)''',
     '''const HANDLE_HIT = 12;  // px radius around endpoints (P44/P66: touch-friendlier)'''),

    # ---- 5) hitTest: rect 8-handle block right after the position block ----
    ('''    // endpoint handles first — they win over the body
    for (let h = 0; h < pts.length; h++) {
      if ((p.x - pts[h].x) ** 2 + (p.y - pts[h].y) ** 2 <= HANDLE_HIT * HANDLE_HIT) {
        return { index: i, handle: h };
      }
    }''',
     '''    // P66 §4 — rectangle: EIGHT handles (4 corners + 4 edge midpoints) win
    // over the body; the whole interior stays a move target
    if (d.type === "rect" && pts.length === 2) {
      const handles = rectHandlePoints(pts);
      for (let h = 0; h < handles.length; h++) {
        if ((p.x - handles[h].x) ** 2 + (p.y - handles[h].y) ** 2 <= HANDLE_HIT * HANDLE_HIT) {
          return { index: i, handle: h };
        }
      }
      if (pointInRect(p, pts[0], pts[1], LINE_HIT)) return { index: i };
      continue;
    }

    // endpoint handles first — they win over the body
    for (let h = 0; h < pts.length; h++) {
      if ((p.x - pts[h].x) ** 2 + (p.y - pts[h].y) ** 2 <= HANDLE_HIT * HANDLE_HIT) {
        return { index: i, handle: h };
      }
    }'''),

    # ---- 6) position: the LEVEL LINES become drag targets (P66 §5) ----
    ('''      const xL = Math.min(pts[0].x, pts[1].x);
      const xR = Math.max(pts[0].x, pts[1].x);
      const y0 = Math.min(pts[0].y, pts[1].y, pts[2].y);
      const y1 = Math.max(pts[0].y, pts[1].y, pts[2].y);
      if (p.x >= xL - LINE_HIT && p.x <= xR + LINE_HIT && p.y >= y0 - LINE_HIT && p.y <= y1 + LINE_HIT) {
        return { index: i };
      }
      continue;''',
     '''      // P66 §5 — grab ANYWHERE along Entry/Stop/Target to move that level
      // vertically (TradingView behavior); the right-edge dots still win
      // because the anchor check above runs first
      const xL = Math.min(pts[0].x, pts[1].x);
      const xR = Math.max(pts[0].x, pts[1].x);
      if (p.x >= xL - LINE_HIT && p.x <= xR + LINE_HIT) {
        for (let h = 0; h < 3; h++) {
          if (Math.abs(p.y - pts[h].y) <= LINE_HIT) return { index: i, handle: h };
        }
      }
      const y0 = Math.min(pts[0].y, pts[1].y, pts[2].y);
      const y1 = Math.max(pts[0].y, pts[1].y, pts[2].y);
      if (p.x >= xL - LINE_HIT && p.x <= xR + LINE_HIT && p.y >= y0 - LINE_HIT && p.y <= y1 + LINE_HIT) {
        return { index: i };
      }
      continue;'''),

    # ---- 7) selected handles: rect shows all eight dots ----
    ('''  if (selected) {
    // P41 — position tools show their five semantic handles, not raw anchors
    const handlePts = isPositionTool(d.type) ? positionAnchors(pts) : pts;
    for (const p of handlePts) drawHandle(ctx, p, false);
  }''',
     '''  if (selected) {
    // P41 — position tools show their five semantic handles, not raw anchors;
    // P66 §4 — rectangles show all EIGHT (4 corners + 4 edge midpoints)
    const handlePts = isPositionTool(d.type) && pts.length >= 3
      ? positionAnchors(pts)
      : d.type === "rect" && pts.length === 2 ? rectHandlePoints(pts)
        : pts;
    for (const p of handlePts) drawHandle(ctx, p, false);
  }'''),

    # ---- 8) position render: drop the blue outer band frame (P66 §5) ----
    ('''      const xL = Math.min(entry.x, stop.x);
      const xR = Math.max(entry.x, stop.x);
      const w = Math.max(1, xR - xL);
      const yTop = Math.min(entry.y, stop.y, target.y);
      const yBot = Math.max(entry.y, stop.y, target.y);''',
     '''      const xL = Math.min(entry.x, stop.x);
      const xR = Math.max(entry.x, stop.x);
      const w = Math.max(1, xR - xL);'''),
    ('''      ctx.strokeStyle = profitCol;
      drawSegment(ctx, { x: xL, y: target.y }, { x: xR, y: target.y });
      ctx.strokeStyle = d.style.color;
      ctx.globalAlpha = 0.75 * alpha;
      drawSegment(ctx, { x: xL, y: yTop }, { x: xL, y: yBot });
      drawSegment(ctx, { x: xR, y: yTop }, { x: xR, y: yBot });
      ctx.restore();''',
     '''      ctx.strokeStyle = profitCol;
      drawSegment(ctx, { x: xL, y: target.y }, { x: xR, y: target.y });
      // P66 §5 — the blue outer band frame is GONE (user request): the clean
      // TradingView look keeps only the three level lines + the zone fills;
      // band edges remain fully editable through their dedicated handles
      ctx.restore();'''),
], "drawings.ts core")

print("P66 PART 1 APPLIED")
