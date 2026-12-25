#!/usr/bin/env python3
"""P48 — fixups: double-comma import bug, LWW merge v2 (pendingIds +
updatedAt-aware differs), PriceChart pending computation, favorites test."""

def patch(path, pairs, label=""):
    s = open(path).read()
    for old, new in pairs:
        if old not in s:
            if new in s:
                print(f"SKIP[{path}]: already patched")
                continue
            print(f"FAIL[{path}]: anchor missing:\n{old[:240]}")
            raise SystemExit(1)
        s = s.replace(old, new, 1)
    open(path, "w").write(s)
    print(f"OK {path} {label}")

# 1) double-comma import bugs
patch("client/src/components/terminal/chart/DrawingCanvas.tsx", [(
    "type Drawing, type DrawingPoint, type DrawingType, type XY,, isPositionTool, positionAnchors, type DrawingRenderEnv } from \"@/lib/drawings\";",
    "type Drawing, type DrawingPoint, type DrawingType, type XY, isPositionTool, positionAnchors, type DrawingRenderEnv } from \"@/lib/drawings\";")], "XY comma")
patch("client/src/components/terminal/PriceChart.tsx", [(
    "type LayoutSnapshot,, recordDrawingTombstones, flushPendingDrawingWrites",
    "type LayoutSnapshot, recordDrawingTombstones, flushPendingDrawingWrites")], "LayoutSnapshot comma")

# prevent the regex extensions from re-creating double commas
import re
for f, marker in (
    ("/home/z/my-project/scripts/p46_position.py", 's = s.replace(m2.group(1), m2.group(1).rstrip() + ", isPositionTool, positionAnchors, type DrawingRenderEnv ", 1)'),
    ("/home/z/my-project/scripts/p42d_pricechart.py", 's = s.replace(inner, inner.rstrip() + ", recordDrawingTombstones, flushPendingDrawingWrites ", 1)'),
):
    t = open(f).read()
    t = t.replace(marker, marker.replace('.rstrip() + "', '.rstrip().rstrip(",") + "'), 1)
    open(f, "w").write(t)
print("OK script regexes hardened")

# 2) merge v2 — pendingIds + updatedAt-aware differs
patch("client/src/lib/drawings.ts", [(
    """export function mergeDrawingLists(local: Drawing[], remote: Drawing[]): Drawing[] {
  const rMap = new Map(remote.map((d) => [d.id, d]));
  const lMap = new Map(local.map((d) => [d.id, d]));
  const differs = local.length !== remote.length
    || local.some((l) => {
      const r = rMap.get(l.id);
      return !r || __drawingSig(r) !== __drawingSig(l);
    })
    || remote.some((r) => !lMap.has(r.id));
  if (!differs) return local;
  const ordered: string[] = local.map((d) => d.id);
  for (const r of remote) if (!lMap.has(r.id)) ordered.push(r.id);
  const out: Drawing[] = [];
  for (const id of ordered) {
    const l = lMap.get(id);
    const r = rMap.get(id);
    if (l && r) out.push((r.updatedAt ?? 0) > (l.updatedAt ?? 0) ? { ...r } : l);
    else if (l) out.push(l);
    else if (r) out.push({ ...r });
  }
  return out;
}""",
     """export function mergeDrawingLists(local: Drawing[], remote: Drawing[], pendingIds?: ReadonlySet<string>): Drawing[] {
  const rMap = new Map(remote.map((d) => [d.id, d]));
  const lMap = new Map(local.map((d) => [d.id, d]));
  // local-only drawings are kept ONLY while their write is in flight —
  // otherwise a remote deletion (another device) could never propagate
  const keepLocalOnly = (id: string): boolean => pendingIds?.has(id) ?? false;
  const differs = local.length !== remote.length
    || local.some((l) => {
      const r = rMap.get(l.id);
      if (!r) return !keepLocalOnly(l.id);
      return __drawingSig(r) !== __drawingSig(l) || (r.updatedAt ?? 0) !== (l.updatedAt ?? 0);
    })
    || remote.some((r) => !lMap.has(r.id));
  if (!differs) return local;
  const ordered: string[] = local.map((d) => d.id);
  for (const r of remote) if (!lMap.has(r.id)) ordered.push(r.id);
  const out: Drawing[] = [];
  for (const id of ordered) {
    const l = lMap.get(id);
    const r = rMap.get(id);
    if (l && r) out.push((r.updatedAt ?? 0) > (l.updatedAt ?? 0) ? { ...r } : l);
    else if (l && keepLocalOnly(id)) out.push(l);
    else if (r) out.push({ ...r });
  }
  return out;
}""")], "merge v2")

# 3) PriceChart caller computes the in-flight set
patch("client/src/components/terminal/PriceChart.tsx", [(
    """      const merged = mergeDrawingLists(drawingsRef.current, list);""",
     """      // drawings written <3s ago are still in flight — a remote snapshot
      // without them must not drop them (RTDB offline queue delivers later)
      const pendingIds = new Set(
        drawingsRef.current.filter((d) => (d.updatedAt ?? 0) > Date.now() - 3000).map((d) => d.id),
      );
      const merged = mergeDrawingLists(drawingsRef.current, list, pendingIds);""")], "pending merge caller")

# 4) favorites test: toggle semantics corrected
patch("tests/p41-position-favorites.test.ts", [(
    """  list = ["a", "b"];
  list = toggleFavorite(list, "a"); // no duplicates
  assert.deepEqual(list, ["a", "b"]);""",
     """  list = ["a", "b"];
  list = toggleFavorite(list, "c"); // add keeps order
  assert.deepEqual(list, ["a", "b", "c"]);
  list = toggleFavorite(list, "a"); // toggle OFF removes
  assert.deepEqual(list, ["b", "c"]);""")], "favorites test")
