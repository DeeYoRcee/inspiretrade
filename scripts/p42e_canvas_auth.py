#!/usr/bin/env python3
"""P42-E — DrawingCanvas: clamp off-scale anchors instead of dropping the
whole drawing; use-auth: prune the user's chart LS mirrors on logout."""

def patch(path, pairs, label=""):
    s = open(path).read()
    for old, new in pairs:
        if old not in s:
            print(f"FAIL[{path}]: anchor missing:\n{old[:220]}")
            raise SystemExit(1)
        s = s.replace(old, new, 1)
    open(path, "w").write(s)
    print(f"OK {path} {label}")

patch("client/src/components/terminal/chart/DrawingCanvas.tsx", [(
    """    const toCanvas = (d: Drawing): XY[] => {
      const pts: XY[] = [];
      for (const p of d.points) {
        const x = conv.x(p.time);
        const y = conv.y(p.price);
        if (x == null || y == null) return [];
        pts.push({ x, y });
      }
      return pts;
    };""",
     """    const toCanvas = (d: Drawing): XY[] => {
      const pts: XY[] = [];
      const topPrice = conv.price(0);
      for (const p of d.points) {
        const x = conv.x(p.time);
        if (x == null) continue;
        let y = conv.y(p.price);
        if (y == null) {
          // P40 — clamp off-scale anchors instead of dropping the WHOLE
          // drawing (one anchor outside the visible price range used to
          // make the object unrenderable AND unselectable)
          y = topPrice != null && p.price > topPrice ? 1 : H - 1;
        }
        pts.push({ x, y });
      }
      return pts;
    };""")], "toCanvas")

patch("client/src/hooks/use-auth.tsx", [
    # import — extend the existing firebase import block with the helper
    ("""  const logout = async () => {
    try {
      await signOut(auth);""",
     """  const logout = async () => {
    try {
      // P40 — drop this user's chart localStorage mirrors on logout
      clearChartLocalCache(auth.currentUser?.uid ?? "");
      await signOut(auth);"""),
], "use-auth logout")

# add the import next to the firebase auth import in use-auth.tsx
s = open("client/src/hooks/use-auth.tsx").read()
if "clearChartLocalCache" not in s.split("const logout")[0]:
    import re
    m = re.search(r'(import \{[^}]*signOut[^}]*\} from "firebase/auth";)', s)
    assert m, "firebase/auth import not found"
    s = s.replace(m.group(1), m.group(1) + '\nimport { clearChartLocalCache } from "@/lib/chart-persistence";', 1)
    open("client/src/hooks/use-auth.tsx", "w").write(s)
    print("OK use-auth import added")
else:
    print("OK use-auth import already present")
