#!/usr/bin/env python3
"""P66 part 3 — PropsBar trend-family text controls (+center), context-menu
z-order, PriceChart wiring for reorderDrawing."""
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

# ============ DrawingPropsBar: text controls for trend family too ============
PB = "client/src/components/terminal/chart/DrawingPropsBar.tsx"
patch(PB, [
    ('''        {TEXT_LIKE.has(drawing.type) && (
        <>''',
     '''        {/* P66 §2 — the text-styling controls now cover the trend family as
            well (label position left/center/right · above/below), so a
            trendline's label can be placed like TradingView's */}
        {(TEXT_LIKE.has(drawing.type) || isTrend) && (
        <>'''),
    ('''        <select
          title="Text position"
          value={style.textPos || "start"}
          onChange={(e) => setStyle({ textPos: e.target.value as "start" | "end" | "above" | "below" })}
          className="h-5 rounded border border-slate-700 bg-slate-800 px-1 text-slate-200"
        >
          <option value="start">At start</option>
          <option value="end">At end</option>
          <option value="above">Above middle</option>
          <option value="below">Below middle</option>
        </select>''',
     '''        <select
          title="Text position"
          value={style.textPos || "start"}
          onChange={(e) => setStyle({ textPos: e.target.value as "start" | "center" | "end" | "above" | "below" })}
          className="h-5 rounded border border-slate-700 bg-slate-800 px-1 text-slate-200"
        >
          <option value="start">Left end</option>
          <option value="center">Center</option>
          <option value="end">Right end</option>
          <option value="above">Above middle</option>
          <option value="below">Below middle</option>
        </select>'''),
], "props bar text")

# ============ dialogs.tsx: z-order in the context menu ============
DG = "client/src/components/terminal/chart/dialogs.tsx"
patch(DG, [
    ('''    deleteDrawing: (id: string) => void;
    duplicateDrawing: (id: string) => void;
    toggleHide: (id: string) => void;''',
     '''    deleteDrawing: (id: string) => void;
    duplicateDrawing: (id: string) => void;
    /** P66 §7 — z-order also lives in the context menu (parity with the
     *  object tree; no separate settings UI per tool) */
    bringToFront: (id: string) => void;
    sendToBack: (id: string) => void;
    toggleHide: (id: string) => void;'''),
    ('''    items.push({ label: "Duplicate drawing", onClick: () => actions.duplicateDrawing(state.hitDrawingId!) });''',
     '''    items.push({ label: "Duplicate drawing", onClick: () => actions.duplicateDrawing(state.hitDrawingId!) });
    items.push({ label: "Bring to front", onClick: () => actions.bringToFront(state.hitDrawingId!) });
    items.push({ label: "Send to back", onClick: () => actions.sendToBack(state.hitDrawingId!) });'''),
], "context menu z-order")

# ============ PriceChart: wire reorderDrawing ============
PC = "client/src/components/terminal/PriceChart.tsx"
patch(PC, [
    ('''  mergeDrawingLists, stampChangedDrawings, newDrawingId, magnetSnapTime, type Drawing, type DrawingType, type DrawingRenderEnv } from "@/lib/drawings";''',
     '''  mergeDrawingLists, stampChangedDrawings, newDrawingId, magnetSnapTime, reorderDrawing, type Drawing, type DrawingType, type DrawingRenderEnv } from "@/lib/drawings";'''),
    ('''          duplicateDrawing: duplicateDrawingById,
          toggleHide: toggleDrawingHidden,''',
     '''          duplicateDrawing: duplicateDrawingById,
          // P66 §7 — z-order from the right-click menu (same canonical path
          // as the object tree buttons)
          bringToFront: (id) => commitDrawings(reorderDrawing(drawingsRef.current, id, "front")),
          sendToBack: (id) => commitDrawings(reorderDrawing(drawingsRef.current, id, "back")),
          toggleHide: toggleDrawingHidden,'''),
], "pricechart z-order wiring")

print("P66 PART 3 APPLIED")
