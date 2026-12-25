#!/usr/bin/env python3
"""P50 — PHASE 42 wiring: Drawing.group field + sanitizer, toolGroupTitle,
groups persistence (chart/{uid}/groups/{symbol}), PriceChart handlers
(groups/bulk/locate/duplicate) and the ObjectTree panel replacing the old
inline popover (templates + indicators kept inside the same panel)."""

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

# 1) drawings.ts — group field + sanitizer
patch("client/src/lib/drawings.ts", [
    ("""  /** user-visible name (object tree); defaults to the tool type */
  name?: string;""",
     """  /** user-visible name (object tree); defaults to the tool type */
  name?: string;
  /** P42 — object tree group id (undefined = Ungrouped root) */
  group?: string;"""),
    ("""...(typeof r.name === "string" && r.name ? { name: r.name.slice(0, 60) } : {}),""",
     """...(typeof r.name === "string" && r.name ? { name: r.name.slice(0, 60) } : {}),
      ...(typeof r.group === "string" && r.group ? { group: r.group.slice(0, 40) } : {}),"""),
], "drawing group field")

# 2) LeftRail — palette category for the tree filter
patch("client/src/components/terminal/chart/LeftRail.tsx", [(
    """/** P41 — human label for tooltips (floating favorites toolbar, object tree). */
export function toolDisplayName(id: DrawingType): string {""",
     """/** P42 — palette category of a tool, for the object tree's type filter. */
export function toolGroupTitle(id: DrawingType): string {
  for (const grp of GROUPS) {
    if (grp.tools.some((t) => t.id === id)) return grp.title;
  }
  return "Other";
}

/** P41 — human label for tooltips (floating favorites toolbar, object tree). */
export function toolDisplayName(id: DrawingType): string {""")], "toolGroupTitle")

# 3) chart-persistence — groups collection
patch("client/src/lib/chart-persistence.ts", [
    ('import { readFavoritesLocal, writeFavoritesLocal, MAX_FAVORITES } from "@/lib/drawing-favorites";',
     'import { readFavoritesLocal, writeFavoritesLocal, MAX_FAVORITES } from "@/lib/drawing-favorites";\nimport { sanitizeGroups, type DrawingGroup } from "@/lib/drawing-tree";'),
    ("""export async function loadChartSettingsCloud(uid: string): Promise<Record<string, unknown> | null> {""",
     """// ---------------------------------------------------------------------------
// P42 — object tree GROUPS per chart: `chart/{uid}/groups/{symbol}` +
// LS mirror (LS-first paint). Groups are metadata only — the member states
// (hidden/locked/group id) live on the drawings themselves, so nothing here
// needs tombstones: a stale remote just re-sends the same small record.
// ---------------------------------------------------------------------------

const pendingGroupWrites = new Map<string, ReturnType<typeof setTimeout>>();

export function subscribeGroups(uid: string, symbol: string, cb: (groups: Record<string, DrawingGroup>) => void): () => void {
  try {
    const raw = localStorage.getItem(`it_chart_groups_${uid}_${symbol}`);
    if (raw) {
      const g = sanitizeGroups(JSON.parse(raw));
      if (Object.keys(g).length) cb(g);
    }
  } catch { /* private mode */ }
  if (!uid) return () => {};
  return onValue(
    rtdb(`chart/${uid}/groups/${symbol}`),
    (snap) => {
      const val = snap.val() as Record<string, unknown> | null;
      const clean = val && typeof val === "object" ? sanitizeGroups(val) : {};
      cb(clean);
      try { localStorage.setItem(`it_chart_groups_${uid}_${symbol}`, JSON.stringify(clean)); } catch { /* private mode */ }
    },
    (err) => console.warn("[chart] groups listener error (LS mirror active):", err),
  );
}

export function saveGroups(uid: string, symbol: string, groups: Record<string, DrawingGroup>): void {
  try { localStorage.setItem(`it_chart_groups_${uid}_${symbol}`, JSON.stringify(groups)); } catch { /* private mode */ }
  if (!uid) return;
  const key = `groups|${uid}|${symbol}`;
  const prev = pendingGroupWrites.get(key);
  if (prev) clearTimeout(prev);
  pendingGroupWrites.set(key, setTimeout(() => {
    pendingGroupWrites.delete(key);
    void set(rtdb(`chart/${uid}/groups/${symbol}`), groups)
      .catch((err) => console.warn("[chart] groups save failed — kept in localStorage:", err));
  }, 400));
}

export async function loadChartSettingsCloud(uid: string): Promise<Record<string, unknown> | null> {"""),
], "groups persistence")

# 4) PriceChart — imports
patch("client/src/components/terminal/PriceChart.tsx", [
    ('import { FavoritesToolbar } from "@/components/terminal/chart/FavoritesToolbar";',
     'import { FavoritesToolbar } from "@/components/terminal/chart/FavoritesToolbar";\nimport { ObjectTree } from "@/components/terminal/chart/ObjectTree";\nimport { newGroupId, moveToGroup, groupFlag, groupMemberIds, dissolveGroup, type DrawingGroup } from "@/lib/drawing-tree";\nimport { subscribeGroups, saveGroups as persistGroups } from "@/lib/chart-persistence";'),
], "PriceChart imports")

# 5) PriceChart — handlers after toggleDrawingHidden
patch("client/src/components/terminal/PriceChart.tsx", [(
    """  const toggleDrawingHidden = useCallback((id: string) => {
    commitDrawings(drawingsRef.current.map((d) => (d.id === id ? { ...d, hidden: !d.hidden } : d)));
  }, [commitDrawings]);""",
     """  const toggleDrawingHidden = useCallback((id: string) => {
    commitDrawings(drawingsRef.current.map((d) => (d.id === id ? { ...d, hidden: !d.hidden } : d)));
  }, [commitDrawings]);

  // ---- P42 — object tree: single/bulk patches, locate, duplicate, groups ----
  const patchDrawing = useCallback((id: string, patch: Partial<Drawing>) => {
    commitDrawings(drawingsRef.current.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  }, [commitDrawings]);

  const patchManyDrawings = useCallback((ids: string[], patch: Partial<Drawing>) => {
    const set = new Set(ids);
    if (!set.size) return;
    commitDrawings(drawingsRef.current.map((d) => (set.has(d.id) ? { ...d, ...patch } : d)));
  }, [commitDrawings]);

  /** bulk delete — locked objects are NEVER deleted (safe & predictable) */
  const deleteManyTree = useCallback((ids: string[]) => {
    const set = new Set(ids);
    commitDrawings(drawingsRef.current.filter((d) => !set.has(d.id) || d.locked || locked));
  }, [commitDrawings, locked]);

  const duplicateDrawingById = useCallback((id: string) => {
    const src = drawingsRef.current.find((d) => d.id === id);
    if (!src) return;
    // one tf-bucket to the right + a hair of price offset — clearly a
    // separate object, immediately selectable
    const step = TF_SECONDS[timeframeRef.current] ?? 60;
    const copy: Drawing = {
      ...src,
      id: newDrawingId(),
      points: src.points.map((q) => ({ time: q.time + step, price: q.price * 1.001 })),
    };
    commitDrawings([...drawingsRef.current, copy]);
    setSelectedDrawingId(copy.id);
  }, [commitDrawings]);

  /** select + scroll the time scale to the object's first anchor */
  const locateDrawing = useCallback((id: string) => {
    const d = drawingsRef.current.find((x) => x.id === id);
    if (!d) return;
    const t0 = d.points[0]?.time;
    if (!t0) return;
    let idx = timeIdxRef.current.get(t0);
    const data = barsRef.current;
    if (idx == null && data.length) {
      idx = data.findIndex((b) => b.time >= t0);
      if (idx < 0) idx = data.length - 1;
    }
    if (idx != null && chartRef.current) {
      try { chartRef.current.timeScale().setVisibleLogicalRange({ from: idx - 30, to: idx + 30 }); } catch { /* race */ }
    }
  }, []);

  // groups — RTDB `chart/{uid}/groups/{symbol}` + LS mirror (LS-first paint)
  const [groups, setGroups] = useState<Record<string, DrawingGroup>>({});
  const groupsRef = useRef(groups);
  groupsRef.current = groups;
  useEffect(() => {
    if (!uid) { setGroups({}); return; }
    return subscribeGroups(uid, symbol, setGroups);
  }, [uid, symbol]);
  const commitGroups = useCallback((next: Record<string, DrawingGroup>) => {
    setGroups(next);
    persistGroups(uid ?? "", symbolRef.current, next);
  }, [uid]);

  const createGroup = useCallback((name: string): string => {
    const g: DrawingGroup = { id: newGroupId(), name: name.slice(0, 40) || "Group", createdAt: Date.now() };
    commitGroups({ ...groupsRef.current, [g.id]: g });
    return g.id;
  }, [commitGroups]);

  const renameGroup = useCallback((id: string, name: string) => {
    const g = groupsRef.current[id];
    if (!g || !name.trim()) return;
    commitGroups({ ...groupsRef.current, [id]: { ...g, name: name.trim().slice(0, 40) } });
  }, [commitGroups]);

  const deleteGroup = useCallback((id: string) => {
    // members return to the ungrouped root — nothing is silently deleted
    commitDrawings(dissolveGroup(drawingsRef.current, id));
    const next = { ...groupsRef.current };
    delete next[id];
    commitGroups(next);
  }, [commitDrawings, commitGroups]);

  const toggleGroupHiddenById = useCallback((id: string) => {
    const all = groupFlag(drawingsRef.current, id, "hidden");
    patchManyDrawings(groupMemberIds(drawingsRef.current, id), { hidden: !all });
  }, [patchManyDrawings]);

  const toggleGroupLockedById = useCallback((id: string) => {
    const all = groupFlag(drawingsRef.current, id, "locked");
    patchManyDrawings(groupMemberIds(drawingsRef.current, id), { locked: !all });
  }, [patchManyDrawings]);

  const moveToGroupTree = useCallback((ids: string[], groupId: string | null) => {
    commitDrawings(moveToGroup(drawingsRef.current, ids, groupId));
  }, [commitDrawings]);"""),
], "PriceChart handlers")

# 6) context actions reuse the extracted duplicate callback
patch("client/src/components/terminal/PriceChart.tsx", [(
    """          deleteDrawing: (id) => commitDrawings(drawingsRef.current.filter((d) => d.id !== id)),
          duplicateDrawing: (id) => {
            const src = drawingsRef.current.find((d) => d.id === id);
            if (!src) return;
            // one tf-bucket to the right + a hair of price offset — clearly a
            // separate object, immediately selectable
            const step = TF_SECONDS[timeframeRef.current] ?? 60;
            const copy: Drawing = {
              ...src,
              id: newDrawingId(),
              points: src.points.map((q) => ({ time: q.time + step, price: q.price * 1.001 })),
            };
            commitDrawings([...drawingsRef.current, copy]);
            setSelectedDrawingId(copy.id);
          },""",
     """          deleteDrawing: (id) => commitDrawings(drawingsRef.current.filter((d) => d.id !== id)),
          duplicateDrawing: duplicateDrawingById,"""),
], "context actions reuse")

# 7) replace the old inline popover with the ObjectTree panel ---------------
P = "client/src/components/terminal/PriceChart.tsx"
s = open(P).read()
start = "        {/* object tree — drawings & indicators (real objects, real actions) */}\n        {objectsOpen && ("
end = '        {loaded.status === "error" && ('
i = s.find(start)
j = s.find(end)
assert i >= 0 and j > i, f"popover markers: i={i} j={j}"
new_block = '''        {/* P42 — Object Tree manager: grouped drawings, rename / visibility
            / lock, two-way selection sync, bulk actions, search + category
            filter, context menu. Templates & indicators stay PriceChart-
            owned and render inside the same panel. */}
        {objectsOpen && (
          <ObjectTree
            drawings={drawings}
            selectedDrawingId={selectedDrawingId}
            selectedIds={selectedIds}
            groups={groups}
            onSelect={(id) => { setSelectedDrawingId(id); setSelectedIds([]); }}
            onToggleSelect={(id) => {
              const cur = new Set(selectedIds);
              if (cur.has(id)) cur.delete(id); else cur.add(id);
              const next = [...cur];
              setSelectedIds(next);
              setSelectedDrawingId(next[next.length - 1] ?? null);
            }}
            onLocate={locateDrawing}
            onRename={(id, name) => patchDrawing(id, { name: name.trim().slice(0, 60) || undefined })}
            onPatch={patchDrawing}
            onPatchMany={patchManyDrawings}
            onDelete={deleteManyTree}
            onDuplicate={duplicateDrawingById}
            onEditProperties={(id) => {
              const d = drawingsRef.current.find((x) => x.id === id);
              if (d) setEditingDrawing(d);
            }}
            onReorder={(id, action) => commitDrawings(reorderDrawing(drawingsRef.current, id, action))}
            onGroupsChange={commitGroups}
            onCreateGroup={createGroup}
            onRenameGroup={renameGroup}
            onDeleteGroup={deleteGroup}
            onToggleGroupHidden={toggleGroupHiddenById}
            onToggleGroupLocked={toggleGroupLockedById}
            onMoveToGroup={moveToGroupTree}
            onClose={() => setObjectsOpen(false)}
          >
            {/* drawing templates — save the current set, apply on any symbol */}
            <div className="mb-2 mt-1 flex flex-wrap items-center gap-1 border-t border-slate-800 pt-2">
              <button
                title="Save the current drawings as a reusable template"
                disabled={!drawings.length || !uid}
                onClick={async () => {
                  const name = window.prompt("Template name", `${symbolRef.current} set`)?.trim();
                  if (!name || !uid) return;
                  saveDrawingTemplate(uid, name, drawingsRef.current);
                  setTemplates(await loadDrawingTemplates(uid));
                }}
                className="rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-slate-800 disabled:opacity-40"
              >
                Save template
              </button>
              <select
                title="Apply a saved template"
                value=""
                disabled={!templates.length}
                onChange={async (e) => {
                  const tpl = templates.find((t) => t.name === e.target.value);
                  if (!tpl) return;
                  const suffix = `t${Date.now().toString(36)}`;
                  commitDrawings(__sanitizeDrawingList(tpl.drawings.map((d) => ({ ...d, id: `${d.id}${suffix}` }))));
                  e.currentTarget.value = "";
                }}
                className="rounded border border-slate-700 bg-slate-800 px-1 py-0.5 text-[10px] text-slate-300 disabled:opacity-40"
              >
                <option value="">Apply template…</option>
                {templates.map((t) => <option key={t.name} value={t.name}>{t.name} ({t.drawings.length})</option>)}
              </select>
              {templates.length > 0 && (
                <button
                  title="Delete the selected template — choose via prompt"
                  onClick={async () => {
                    const name = window.prompt("Template to delete", templates[0]?.name || "")?.trim();
                    if (!name || !uid) return;
                    deleteDrawingTemplate(uid, name);
                    setTemplates(await loadDrawingTemplates(uid));
                  }}
                  className="rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-400 hover:bg-red-500/15 hover:text-red-300"
                >
                  Del
                </button>
              )}
            </div>
            <p className="mb-1 mt-1 border-t border-slate-800 pt-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">Indicators · {indicators.length}</p>
            <div className="max-h-32 overflow-y-auto pb-1">
              {indicators.length === 0 && <p className="py-1 text-slate-600">No indicators</p>}
              {indicators.map((cfg) => (
                <div key={cfg.id} className="flex items-center gap-1 rounded px-1 py-0.5">
                  <button className="min-w-0 flex-1 truncate text-left text-slate-300 hover:text-sky-300" onClick={() => setEditingIndicator(cfg)}>
                    {INDICATOR_CATALOG[cfg.type].label}
                  </button>
                  <button title="Move up" onClick={() => moveIndicator(cfg.id, -1)} className="text-slate-500 hover:text-slate-200"><ChevronUp className="h-3 w-3" /></button>
                  <button title="Move down" onClick={() => moveIndicator(cfg.id, 1)} className="text-slate-500 hover:text-slate-200"><ChevronDown className="h-3 w-3" /></button>
                  <button title={cfg.visible ? "Hide" : "Show"} onClick={() => commitIndicators(indicatorsRef.current.map((i) => (i.id === cfg.id ? { ...i, visible: !i.visible } : i)))} className="text-slate-500 hover:text-slate-200">
                    {cfg.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                  </button>
                  <button
                    title="Remove"
                    onClick={() => {
                      commitIndicators(indicatorsRef.current.filter((i) => i.id !== cfg.id));
                      for (const [key, s] of [...overlayRef.current]) {
                        if (key.startsWith(`${cfg.id}:`)) { try { chartRef.current?.removeSeries(s); } catch { /* gone */ } overlayRef.current.delete(key); }
                      }
                    }}
                    className="text-slate-500 hover:text-red-400"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          </ObjectTree>
        )}
'''
s = s[:i] + new_block + s[j:]
open(P, "w").write(s)
print("OK ObjectTree panel replaces popover")
