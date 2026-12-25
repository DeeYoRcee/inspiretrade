#!/usr/bin/env python3
"""P49 — dedupe the re-inserted blocks (the sandbox recycle re-ran earlier
patch scripts, so several P41 blocks exist twice+). Removes ALL duplicate
regions and re-inserts exactly one canonical copy."""

import re

def drop_regions(text, pattern, keep=1):
    """Remove regex-matched regions, keeping the first `keep` occurrences."""
    if hasattr(pattern, "finditer"):
        ms = list(pattern.finditer(text))
    else:
        ms = list(re.finditer(pattern, text, re.DOTALL))
    if len(ms) <= keep:
        return text, len(ms)
    for m in reversed(ms[keep:]):
        text = text[:m.start()] + text[m.end():]
    return text, len(ms)

# ---------------- chart-persistence.ts ---------------------------------------
P = "client/src/lib/chart-persistence.ts"
s = open(P).read()

imp = 'import { readFavoritesLocal, writeFavoritesLocal, MAX_FAVORITES } from "@/lib/drawing-favorites";\n'
n = s.count(imp)
while s.count(imp) > 1:
    s = s.replace(imp, "", 1)
if n == 0:
    raise SystemExit("favorites import missing entirely")
print("cp: import dupes removed, kept 1 of", n)

# big regions: banner→first col0 '}' (banner + const + first fn), then the
# remaining exported functions individually
banner_a = re.compile(r"// -{20,}\n// P41 — the global chart look[\s\S]*?\n\}\n")
s, c1 = drop_regions(s, banner_a, keep=0)
load_cloud = re.compile(r"export async function loadChartSettingsCloud\(uid: string\): Promise<Record<string, unknown> \| null> \{[\s\S]*?\n\}\n")
s, c2 = drop_regions(s, load_cloud, keep=0)
banner_b = re.compile(r"// -{20,}\n// P41 §2 — favorites: RTDB[\s\S]*?\n\}\n")
s, c3 = drop_regions(s, banner_b, keep=0)
sub_fav = re.compile(r"export function subscribeFavorites\(uid: string, cb: \(list: string\[\]\) => void\): \(\) => void \{[\s\S]*?\n\}\n")
s, c4 = drop_regions(s, sub_fav, keep=0)
save_fav = re.compile(r"export function saveFavorites\(uid: string, list: string\[\]\): void \{[\s\S]*?\n\}\n")
s, c5 = drop_regions(s, save_fav, keep=0)
print("cp: regions removed:", c1, c2, c3, c4, c5)

canonical = '''// ---------------------------------------------------------------------------
// P41 — the global chart look (candle colors, chart type, grid…) syncs to
// RTDB as well: it used to be localStorage-only, so a fresh browser or a
// logout/login lost the user's candle colors even though drawings survived.
// ---------------------------------------------------------------------------

const pendingChartSettingsWrites = new Map<string, ReturnType<typeof setTimeout>>();

export function saveChartSettingsCloud(uid: string, cfg: Record<string, unknown>): void {
  if (!uid) return;
  const key = `chartSettings|${uid}`;
  const prev = pendingChartSettingsWrites.get(key);
  if (prev) clearTimeout(prev);
  pendingChartSettingsWrites.set(key, setTimeout(() => {
    pendingChartSettingsWrites.delete(key);
    void set(rtdb(`users/${uid}/chartSettings`), { ...cfg, savedAt: Date.now() })
      .catch((err) => console.warn("[chart] settings save failed:", err));
  }, 500));
}

export async function loadChartSettingsCloud(uid: string): Promise<Record<string, unknown> | null> {
  try {
    const snap = await get(rtdb(`users/${uid}/chartSettings`));
    const val = snap.val() as Record<string, unknown> | null;
    return val && typeof val === "object" ? val : null;
  } catch { return null; }
}

// ---------------------------------------------------------------------------
// P41 §2 — favorites: RTDB `chart/{uid}/favorites` (owner-only rules) with
// the LS mirror for the first paint; the pure toggle/reorder logic lives in
// drawing-favorites.ts and is unit-tested.
// ---------------------------------------------------------------------------

export function saveFavorites(uid: string, list: string[]): void {
  writeFavoritesLocal(uid, list);
  if (!uid) return; // anonymous → localStorage only
  void set(rtdb(`chart/${uid}/favorites`), list.slice(0, MAX_FAVORITES))
    .catch((err) => console.warn("[chart] favorites save failed — kept in localStorage:", err));
}

export function subscribeFavorites(uid: string, cb: (list: string[]) => void): () => void {
  const cached = readFavoritesLocal(uid);
  if (cached.length) cb(cached);
  if (!uid) return () => {};
  return onValue(
    dbRef(db, `chart/${uid}/favorites`),
    (snap) => {
      const val = snap.val();
      const list = Array.isArray(val)
        ? [...new Set(val.filter((x): x is string => typeof x === "string" && x.length > 0))].slice(0, MAX_FAVORITES)
        : [];
      cb(list);
      writeFavoritesLocal(uid, list);
    },
    (err) => console.warn("[chart] favorites listener error (LS mirror active):", err),
  );
}

'''
anchor = "/** P40 — drop this user's chart localStorage mirrors (logout hygiene). */"
assert anchor in s, "clearChartLocalCache anchor missing"
if s.count("export function saveChartSettingsCloud") == 0:
    s = s.replace(anchor, canonical + anchor, 1)
    print("cp: canonical block inserted")
else:
    print("cp: canonical block already present — skip insert")
open(P, "w").write(s)
print("OK chart-persistence deduped + canonical block restored")

# ---------------- App.tsx ------------------------------------------------------
A = "client/src/App.tsx"
s = open(A).read()
imp = 'import { loadChartSettingsCloud } from "@/lib/chart-persistence";\n'
while s.count(imp) > 1:
    s = s.replace(imp, "", 1)
print("app: import count now", s.count(imp))
# effect block dedupe — the inserted block ends right before '}, [user?.uid]);'
block = re.compile(r"    // P41 — restore the user's chart look \(candle colors, chart type\) from[\s\S]*?\n    \}\n  \}, [user?\.uid]\);")
s, c = drop_regions(s, block, keep=1)
print("app: cloud-apply blocks:", c)
open(A, "w").write(s)

# ---------------- LeftRail.tsx -------------------------------------------------
L = "client/src/components/terminal/chart/LeftRail.tsx"
s = open(L).read()
fn = re.compile(r"/\*\* P41 — human label for tooltips \(floating favorites toolbar, object tree\). \*/\nexport function toolDisplayName\(id: DrawingType\): string \{[\s\S]*?\n\}\n")
s, c = drop_regions(s, fn, keep=1)
print("leftrail: toolDisplayName occurrences:", c)
open(L, "w").write(s)
print("OK dedupe complete")
