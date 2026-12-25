#!/usr/bin/env python3
"""P40-E — 'Something broke on this page' when using long/short position (and
other multi-point tools): mid-creation previews rendered a SHORT pts array and
the renderers indexed pts[2]/pts[3] → TypeError → React error boundary.
Fix: arity guards in every 3/4-point renderer + pad the live preview to the
tool's arity + belt-and-braces try/catch around the preview render."""

def patch(path, pairs, label=""):
    s = open(path).read()
    for old, new in pairs:
        if old not in s:
            print(f"FAIL[{path}]: anchor missing:\n{old[:220]}")
            raise SystemExit(1)
        s = s.replace(old, new, 1)
    open(path, "w").write(s)
    print(f"OK {path} {label}")

D = "client/src/lib/drawings.ts"
G3 = "      if (pts.length < 3) break; // P39b: mid-creation preview may be short\n"
G4 = "      if (pts.length < 4) break; // P39b: mid-creation preview may be short\n"

pairs = []
for case in ["forecast", "channel", "hchannel", "fib-extension", "fib-trend-ext",
             "fib-channel", "fib-wedge", "rrect", "triangle", "curve", "arc"]:
    pairs.append((f'    case "{case}": {{\n', f'    case "{case}": {{\n{G3}'))
for case in ["dchannel", "double-curve"]:
    pairs.append((f'    case "{case}": {{\n', f'    case "{case}": {{\n{G4}'))
# long/short share one block
pairs.append((
    '    case "long-position":\n    case "short-position": {\n',
    '    case "long-position":\n    case "short-position": {\n' + G3))
patch(D, pairs, "guards")

# --- live preview: pad to arity + never let a preview kill the page ---------
patch("client/src/components/terminal/chart/DrawingCanvas.tsx", [(
    """    const drag = dragRef.current;
    if (drag?.mode === "draw" && drag.drawing) {
      const pts = toCanvas(drag.drawing);
      const m = mouseRef.current;
      if (m && pts.length < TOOL_POINT_COUNT[drag.drawing.type]) {
        // P38 §5 — Shift-locked preview leg
        const last = drag.drawing.points[drag.drawing.points.length - 1];
        const anchor = last ? (() => { const ax = conv.x(last.time); const ay = conv.y(last.price); return ax != null && ay != null ? { x: ax, y: ay } : null; })() : null;
        pts.push(anchor ? snapLegScreen(anchor, m, shiftRef.current, drag.drawing.type) : m);
      }""",
     """    const drag = dragRef.current;
    if (drag?.mode === "draw" && drag.drawing) {
      const pts = toCanvas(drag.drawing);
      const m = mouseRef.current;
      const wantPts = TOOL_POINT_COUNT[drag.drawing.type];
      if (m && pts.length < wantPts) {
        // P38 §5 — Shift-locked preview leg
        const last = drag.drawing.points[drag.drawing.points.length - 1];
        const anchor = last ? (() => { const ax = conv.x(last.time); const ay = conv.y(last.price); return ax != null && ay != null ? { x: ax, y: ay } : null; })() : null;
        pts.push(anchor ? snapLegScreen(anchor, m, shiftRef.current, drag.drawing.type) : m);
      }
      // P39b — pad the preview to the tool's arity (repeat the last point):
      // 3/4-point tools used to render with a SHORT pts array mid-creation
      // and their renderers threw → the whole page hit the error boundary
      while (pts.length > 0 && pts.length < wantPts) {
        pts.push({ ...pts[pts.length - 1] });
      }"""),
    ("""      renderDrawing(ctx, drag.drawing, pts, W, H, true);
    } else if ((drag?.mode === "move" || drag?.mode === "handle") && drag.drawing) {""",
     """      try {
        renderDrawing(ctx, drag.drawing, pts, W, H, true);
      } catch { /* a bad preview must never take the page down */ }
    } else if ((drag?.mode === "move" || drag?.mode === "handle") && drag.drawing) {"""),
], "preview")
