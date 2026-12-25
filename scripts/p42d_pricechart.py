#!/usr/bin/env python3
"""P42-D — PriceChart.tsx: per-drawing LWW merge replaces the 15s echo
window (deleted drawings can no longer resurrect across devices), commit/
undo/redo stamp updatedAt + tombstones, per-child writes, collision-proof
ids, flush pending writes on symbol switch/unmount."""

def patch(path, pairs, label=""):
    s = open(path).read()
    for old, new in pairs:
        if old not in s:
            print(f"FAIL[{path}]: anchor missing:\n{old[:240]}")
            raise SystemExit(1)
        s = s.replace(old, new, 1)
    open(path, "w").write(s)
    print(f"OK {path} {label}")

P = "client/src/components/terminal/PriceChart.tsx"
patch(P, [
    # 1) extend the drawings import
    ('import {\n  reorderDrawing, effectiveName, isVisibleOnTf, __sanitizeDrawingList, type Drawing, type DrawingType } from "@/lib/drawings";',
     'import {\n  reorderDrawing, effectiveName, isVisibleOnTf, __sanitizeDrawingList,\n  mergeDrawingLists, stampChangedDrawings, newDrawingId, type Drawing, type DrawingType } from "@/lib/drawings";'),

    # 2) drop the echo-arbitration ref
    ("""  /** timestamp of the last local drawing save — echo/merge arbitration */
  const lastDrawingsSaveAtRef = useRef(0);
""", ""),
    ("""    setEditingDrawing(null);
    lastDrawingsSaveAtRef.current = 0;
""", """    setEditingDrawing(null);
"""),

    # 3) subscription callback: merge instead of discard/re-assert
    ("""    const offD = subscribeDrawings(uid, symbol, (list) => {
      setDrawingsRestoring(false);
      // echo/merge arbitration: a local edit from the last 15s wins over the
      // (possibly stale) remote snapshot — offline deletions can no longer
      // resurrect when RTDB answers after the fact, and we re-assert local.
      if (Date.now() - lastDrawingsSaveAtRef.current < 15000) {
        saveDrawings(uid, symbolRef.current, drawingsRef.current);
        return;
      }
      setDrawings(list);
    });""",
     """    const offD = subscribeDrawings(uid, symbol, (list) => {
      setDrawingsRestoring(false);
      // P40 — per-drawing LWW merge replaces the old 15s echo window:
      // local edits whose write is still in flight survive, remote edits and
      // deletions propagate, tombstoned (locally deleted) echoes are already
      // filtered out by subscribeDrawings. Identical echoes return the local
      // reference → no re-render, no mid-drag flicker.
      const merged = mergeDrawingLists(drawingsRef.current, list);
      if (merged === drawingsRef.current) return;
      setDrawings(merged);
      drawingsRef.current = merged;
    });"""),

    # 4) flush pending writes on cleanup (symbol switch / unmount)
    ("    return () => { offD(); offI(); };",
     "    return () => { offD(); offI(); flushPendingDrawingWrites(); };"),

    # 5) commit/undo/redo: shared stamp+tombstone+save helper
    ("""  const commitDrawings = useCallback((next: Drawing[]) => {
    historyRef.current.push(drawingsRef.current);
    if (historyRef.current.length > 100) historyRef.current.shift();
    futureRef.current = [];
    setDrawings(next);
    drawingsRef.current = next;
    if (uid) saveDrawings(uid, symbolRef.current, next);
    lastDrawingsSaveAtRef.current = Date.now();
    setHistLens({ u: historyRef.current.length, r: futureRef.current.length });
  }, [uid]);

  const undoDrawings = useCallback(() => {
    const prev = historyRef.current.pop();
    if (!prev) return;
    futureRef.current.push(drawingsRef.current);
    setDrawings(prev);
    drawingsRef.current = prev;
    if (uid) saveDrawings(uid, symbolRef.current, prev);
    lastDrawingsSaveAtRef.current = Date.now();
    setHistLens({ u: historyRef.current.length, r: futureRef.current.length });
  }, [uid]);

  const redoDrawings = useCallback(() => {
    const next = futureRef.current.pop();
    if (!next) return;
    historyRef.current.push(drawingsRef.current);
    setDrawings(next);
    drawingsRef.current = next;
    if (uid) saveDrawings(uid, symbolRef.current, next);
    lastDrawingsSaveAtRef.current = Date.now();
    setHistLens({ u: historyRef.current.length, r: futureRef.current.length });
  }, [uid]);""",
     """  /** P40 — stamp updatedAt on changed drawings, tombstone removals, then
   *  persist (LS immediate, RTDB debounced per-child diff). Shared by
   *  commit / undo / redo. */
  const persistDrawings = useCallback((prev: Drawing[], next: Drawing[]) => {
    const stamped = stampChangedDrawings(prev, next, Date.now());
    if (uid) {
      const nextIds = new Set(stamped.map((d) => d.id));
      recordDrawingTombstones(uid, symbolRef.current, prev.filter((d) => !nextIds.has(d.id)).map((d) => d.id));
      saveDrawings(uid, symbolRef.current, stamped);
    }
    return stamped;
  }, [uid]);

  const commitDrawings = useCallback((next: Drawing[]) => {
    historyRef.current.push(drawingsRef.current);
    if (historyRef.current.length > 100) historyRef.current.shift();
    futureRef.current = [];
    const stamped = persistDrawings(drawingsRef.current, next);
    setDrawings(stamped);
    drawingsRef.current = stamped;
    setHistLens({ u: historyRef.current.length, r: futureRef.current.length });
  }, [uid, persistDrawings]);

  const undoDrawings = useCallback(() => {
    const prev = historyRef.current.pop();
    if (!prev) return;
    futureRef.current.push(drawingsRef.current);
    const stamped = persistDrawings(drawingsRef.current, prev);
    setDrawings(stamped);
    drawingsRef.current = stamped;
    setHistLens({ u: historyRef.current.length, r: futureRef.current.length });
  }, [persistDrawings]);

  const redoDrawings = useCallback(() => {
    const next = futureRef.current.pop();
    if (!next) return;
    historyRef.current.push(drawingsRef.current);
    const stamped = persistDrawings(drawingsRef.current, next);
    setDrawings(stamped);
    drawingsRef.current = stamped;
    setHistLens({ u: historyRef.current.length, r: futureRef.current.length });
  }, [persistDrawings]);"""),

    # 6) collision-proof ids (paste / duplicate / add hline / add note / style dialog / template apply)
    ("const pasted = copyRef.current.map((d) => ({ ...d, id: `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}${d.id}`, locked: false, points: d.points.map((q) => ({ time: q.time + dt, price: q.price })) }));",
     "const pasted = copyRef.current.map((d) => ({ ...d, id: newDrawingId(), locked: false, points: d.points.map((q) => ({ time: q.time + dt, price: q.price })) }));"),
    ("const copies = drawingsRef.current.filter((d) => ids.includes(d.id)).map((d) => ({ ...d, id: `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}${d.id}`, locked: false, points: d.points.map((q) => ({ time: q.time + dt, price: q.price })) }));",
     "const copies = drawingsRef.current.filter((d) => ids.includes(d.id)).map((d) => ({ ...d, id: newDrawingId(), locked: false, points: d.points.map((q) => ({ time: q.time + dt, price: q.price })) }));"),
    ('const d: Drawing = { id: `d${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`, type: "hline", points: [{ time: 0, price }], style: { color: "#38bdf8", width: 1, dash: "solid", fontSize: 12 } };',
     'const d: Drawing = { id: newDrawingId(), type: "hline", points: [{ time: 0, price }], style: { color: "#38bdf8", width: 1, dash: "solid", fontSize: 12 } };'),
    ('const d: Drawing = { id: `d${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`, type: "text", points: [{ time, price }], style: { color: "#e2e8f0", width: 1, dash: "solid", fontSize: 12 }, text: "Note" };',
     'const d: Drawing = { id: newDrawingId(), type: "text", points: [{ time, price }], style: { color: "#e2e8f0", width: 1, dash: "solid", fontSize: 12 }, text: "Note" };'),
    ("                  id: `d${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`,",
     "                  id: newDrawingId(),"),
    ("              id: `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,",
     "              id: newDrawingId(),"),
], "PriceChart")


# self-heal: the regex extension could produce a double comma
_pc = "client/src/components/terminal/PriceChart.tsx"
_s = open(_pc).read()
_s = s_fix = _s.replace("type LayoutSnapshot,, recordDrawingTombstones", "type LayoutSnapshot, recordDrawingTombstones", 1)
open(_pc, "w").write(_s)
print("OK double-comma self-heal")
# 7) extend the chart-persistence import (recordDrawingTombstones, flushPendingDrawingWrites)
s = open(P).read()
old = 'import { subscribeDrawings, saveDrawings'  # find the actual import list
if old not in s:
    # locate any import from "@/lib/chart-persistence"
    import re
    m = re.search(r'import \{([^}]*)\} from "@/lib/chart-persistence";', s)
    if not m:
        print("FAIL: chart-persistence import not found")
        raise SystemExit(1)
    inner = m.group(1)
    if "recordDrawingTombstones" not in inner:
        s = s.replace(inner, inner.rstrip().rstrip(",") + ", recordDrawingTombstones, flushPendingDrawingWrites ", 1)
    open(P, "w").write(s)
    print("OK chart-persistence import extended (regex)")
else:
    s = s.replace(old, old, 1)
    print("OK chart-persistence import (prefix form found — inspect manually)")
