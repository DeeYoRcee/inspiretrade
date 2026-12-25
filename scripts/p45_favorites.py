#!/usr/bin/env python3
"""P45 — PHASE 41 Part 2: TradingView-style Favorites.
- client/src/lib/drawing-favorites.ts: per-user favorites store (LS mirror +
  RTDB chart/{uid}/favorites).
- LeftRail: external favorites support + exported tool display names.
- FavoritesToolbar: floating quick-access bar on the chart (activate,
  tooltip, live drag-reorder, hover-remove).
- PriceChart: subscribes favorites per uid, hosts the toolbar, passes them
  to LeftRail; admin diag buttons shifted so they never collide."""

import os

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

# 1) favorites store — PURE module (node-testable, no firebase imports) ------
open("client/src/lib/drawing-favorites.ts", "w").write('''/**
 * P41 §2 — favorite drawing tools, per authenticated user. PURE part:
 * sanitize / LS mirror / toggle / reorder. The RTDB sync lives in
 * chart-persistence.ts (saveFavorites / subscribeFavorites). Order IS
 * data — the floating toolbar renders and drag-reorders this array.
 */

const LS_KEY = (uid: string) => `it_chart_favorites_${uid || "anon"}`;
export const MAX_FAVORITES = 16;

function sanitize(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  return [...new Set(list.filter((x): x is string => typeof x === "string" && x.length > 0))].slice(0, MAX_FAVORITES);
}

export function readFavoritesLocal(uid: string): string[] {
  try {
    const raw = localStorage.getItem(LS_KEY(uid));
    return raw ? sanitize(JSON.parse(raw)) : [];
  } catch { return []; }
}

export function writeFavoritesLocal(uid: string, list: string[]): void {
  const clean = sanitize(list);
  try { localStorage.setItem(LS_KEY(uid), JSON.stringify(clean)); } catch { /* private mode */ }
}

/** Pure toggle — dedupes and caps the list. Order of existing entries kept. */
export function toggleFavorite(list: string[], id: string): string[] {
  if (list.includes(id)) return list.filter((x) => x !== id);
  return [...list, id].slice(0, MAX_FAVORITES);
}

/** Pure reorder used by the toolbar's drag & drop. */
export function reorderFavorites(list: string[], from: number, to: number): string[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = list.slice();
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}
''')
print("OK drawing-favorites.ts (pure)")

# 1b) firebase side of the favorites store lives in chart-persistence.ts
patch("client/src/lib/chart-persistence.ts", [
    ('import { __sanitizeDrawingList, filterTombstonedDrawings } from "@/lib/drawings";',
     'import { __sanitizeDrawingList, filterTombstonedDrawings } from "@/lib/drawings";\nimport { readFavoritesLocal, writeFavoritesLocal, MAX_FAVORITES } from "@/lib/drawing-favorites";'),
    ("""export async function loadChartSettingsCloud(uid: string): Promise<Record<string, unknown> | null> {""",
     """// ---------------------------------------------------------------------------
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

export async function loadChartSettingsCloud(uid: string): Promise<Record<string, unknown> | null> {"""),
], "persistence favorites")

# 2) LeftRail — external favorites + display-name export ----------------------
patch("client/src/components/terminal/chart/LeftRail.tsx", [
    ("""const GROUPS: ToolGroup[] = [""",
     """/** P41 — human label for tooltips (floating favorites toolbar, object tree). */
export function toolDisplayName(id: DrawingType): string {
  for (const grp of GROUPS) {
    const t = grp.tools.find((x) => x.id === id);
    if (t) return t.label;
  }
  return id;
}

const GROUPS: ToolGroup[] = ["""),
    ("""export function LeftRail({
  activeTool, onToolSelect, magnet, onMagnetToggle,
  locked, onLockToggle, hiddenAll, onHideAllToggle,
  drawingsCount, onDeleteAll,
  stayDrawing, onStayDrawingToggle,
  hasSelected, onDeleteSelected,
  objectsOpen, onObjectsToggle,
  cursorMode, onCursorMode,
}: {""",
     """export function LeftRail({
  activeTool, onToolSelect, magnet, onMagnetToggle,
  locked, onLockToggle, hiddenAll, onHideAllToggle,
  drawingsCount, onDeleteAll,
  stayDrawing, onStayDrawingToggle,
  hasSelected, onDeleteSelected,
  objectsOpen, onObjectsToggle,
  cursorMode, onCursorMode,
  favs: favsProp, onToggleFav,
}: {"""),
    ("""  cursorMode: CursorMode;
  onCursorMode: (m: CursorMode) => void;
}) {""",
     """  cursorMode: CursorMode;
  onCursorMode: (m: CursorMode) => void;
  /** P41 — per-user favorites from PriceChart (LS+RTDB store); when absent
   *  the rail falls back to its own local pinned list (standalone usage) */
  favs?: string[];
  onToggleFav?: (id: string) => void;
}) {"""),
    ("""  const [lastTool, setLastTool] = useState<Partial<Record<string, DrawingType>>>(readLastTool);
  const [favs, setFavs] = useState<string[]>(readFavs);
  const toggleFav = useCallback((id: string) => {
    setFavs((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id].slice(0, 12);
      try { localStorage.setItem(FAV_KEY, JSON.stringify(next)); } catch { /* private mode */ }
      return next;
    });
  }, []);""",
     """  const [lastTool, setLastTool] = useState<Partial<Record<string, DrawingType>>>(readLastTool);
  const [localFavs, setLocalFavs] = useState<string[]>(readFavs);
  // P41 — the shared per-user store wins when PriceChart provides it
  const favs = favsProp ?? localFavs;
  const toggleFav = useCallback((id: string) => {
    if (onToggleFav) { onToggleFav(id); return; }
    setLocalFavs((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id].slice(0, 12);
      try { localStorage.setItem(FAV_KEY, JSON.stringify(next)); } catch { /* private mode */ }
      return next;
    });
  }, [onToggleFav]);"""),
], "LeftRail")

# 3) FavoritesToolbar (new) ----------------------------------------------------
open("client/src/components/terminal/chart/FavoritesToolbar.tsx", "w").write('''/**
 * FavoritesToolbar — P41 §2: TradingView-style floating quick-access bar for
 * favorited drawing tools, hosted inside the chart area (data-chart-ui so
 * canvas capture handlers ignore it). Click = activate the real tool;
 * hover shows the tool name; drag = live reorder; the × removes. Hidden
 * entirely when empty (elegant empty state).
 */
import { useState } from "react";
import { X } from "lucide-react";
import { ToolIcon, toolDisplayName } from "./LeftRail";
import type { DrawingType } from "@/lib/drawings";
import { cn } from "@/lib/utils";

export function FavoritesToolbar({
  favs, activeTool, onActivate, onToggleFav, onReorder,
}: {
  favs: string[];
  activeTool: DrawingType | "cursor";
  onActivate: (t: DrawingType) => void;
  onToggleFav: (id: string) => void;
  onReorder: (from: number, to: number) => void;
}) {
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  if (!favs.length) return null;
  return (
    <div
      data-chart-ui
      className="pointer-events-auto absolute left-2 top-14 z-30 flex max-w-[calc(100%-5.5rem)] flex-wrap items-center gap-0.5 rounded-lg border border-slate-700 bg-slate-900/95 px-1 py-1 shadow-xl backdrop-blur"
    >
      {favs.map((t, i) => (
        <div
          key={t}
          draggable
          onDragStart={(e) => {
            e.dataTransfer.effectAllowed = "move";
            try { e.dataTransfer.setData("text/plain", t); } catch { /* older engines */ }
            setDragIdx(i);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            if (dragIdx == null || dragIdx === i) return;
            onReorder(dragIdx, i);
            setDragIdx(i);
          }}
          onDrop={(e) => e.preventDefault()}
          onDragEnd={() => setDragIdx(null)}
          className={cn(
            "group/f relative flex h-7 w-7 items-center justify-center rounded transition-colors",
            activeTool === t ? "bg-sky-600 text-white" : "text-slate-400 hover:bg-slate-800 hover:text-slate-200",
            dragIdx === i && "opacity-30",
          )}
        >
          <button
            title={toolDisplayName(t as DrawingType)}
            aria-label={toolDisplayName(t as DrawingType)}
            onClick={() => onActivate(t as DrawingType)}
            className="flex h-full w-full items-center justify-center"
          >
            <ToolIcon id={t as DrawingType} className="h-4 w-4" />
          </button>
          <button
            title={`Remove ${toolDisplayName(t as DrawingType)} from favorites`}
            onClick={(e) => { e.stopPropagation(); onToggleFav(t); }}
            className="absolute -right-1 -top-1 hidden h-3.5 w-3.5 items-center justify-center rounded-full border border-slate-600 bg-slate-800 text-slate-300 hover:border-red-500 hover:bg-red-500 hover:text-white group-hover/f:flex"
          >
            <X className="h-2 w-2" />
          </button>
        </div>
      ))}
    </div>
  );
}
''')
print("OK FavoritesToolbar.tsx")

# 4) PriceChart wiring ---------------------------------------------------------
patch("client/src/components/terminal/PriceChart.tsx", [
    ("""  reorderDrawing, effectiveName, isVisibleOnTf, __sanitizeDrawingList,
  mergeDrawingLists, stampChangedDrawings, newDrawingId, type Drawing, type DrawingType } from "@/lib/drawings";""",
     """  reorderDrawing, effectiveName, isVisibleOnTf, __sanitizeDrawingList,
  mergeDrawingLists, stampChangedDrawings, newDrawingId, type Drawing, type DrawingType, type DrawingRenderEnv } from "@/lib/drawings";
import { readFavoritesLocal, toggleFavorite, reorderFavorites } from "@/lib/drawing-favorites";
import { saveFavorites, subscribeFavorites } from "@/lib/chart-persistence";
import { FavoritesToolbar } from "@/components/terminal/chart/FavoritesToolbar";"""),
    ("""  replayStatus = null,
}: {""",
     """  replayStatus = null,
  accountBalance = null,
}: {"""),
    ("""  replayStatus?: string | null;
}""",
     """  replayStatus?: string | null;
  /** P41 — live account balance (live mode) for the position size calc */
  accountBalance?: number | null;
}"""),
], "PriceChart imports/props")

patch("client/src/components/terminal/PriceChart.tsx", [
    # env + favorites state — right after the per-instrument digits block
    ("""  const effDigits = precisionOverride ?? digits;""",
     """  const effDigits = precisionOverride ?? digits;
  // P41 §1 — real instrument metadata + live balance for position drawings
  const renderEnv = useMemo<DrawingRenderEnv>(() => ({
    digits: effDigits,
    contractSize: inst?.contractSize,
    pipSize: inst?.pipSize,
    balance: accountBalance ?? undefined,
    symbol,
  }), [effDigits, inst, accountBalance, symbol]);

  // ---- P41 §2 — per-user favorite drawing tools (LS mirror + RTDB) -------
  const [favTools, setFavTools] = useState<string[]>(() => readFavoritesLocal(uid ?? ""));
  useEffect(() => {
    setFavTools(readFavoritesLocal(uid ?? ""));
    if (!uid) return;
    return subscribeFavorites(uid, (list) => setFavTools(list));
  }, [uid]);
  const toggleFavTool = useCallback((id: string) => {
    setFavTools((prev) => {
      const next = toggleFavorite(prev, id);
      saveFavorites(uid ?? "", next);
      return next;
    });
  }, [uid]);
  const reorderFavTools = useCallback((from: number, to: number) => {
    setFavTools((prev) => {
      const next = reorderFavorites(prev, from, to);
      if (next !== prev) saveFavorites(uid ?? "", next);
      return next;
    });
  }, [uid]);"""),
    # favorites toolbar host — right before the restore chip comment
    ("""        {/* Phase 35 §6 — drawings restore feedback (per-user, per-instrument) */}""",
     """        {/* P41 §2 — floating favorites toolbar (quick-access drawing tools) */}
        <FavoritesToolbar
          favs={favTools}
          activeTool={activeTool}
          onActivate={(t) => setActiveTool(t)}
          onToggleFav={toggleFavTool}
          onReorder={reorderFavTools}
        />

        {/* Phase 35 §6 — drawings restore feedback (per-user, per-instrument) */}"""),
    # LeftRail gets the shared favorites
    ("""        <LeftRail
          activeTool={activeTool}
          onToolSelect={(t) => setActiveTool((cur) => (cur === t ? "cursor" : t))}""",
     """        <LeftRail
          activeTool={activeTool}
          favs={favTools}
          onToggleFav={toggleFavTool}
          onToolSelect={(t) => setActiveTool((cur) => (cur === t ? "cursor" : t))}"""),
    # canvas gets the render env
    ("          tfSeconds={TF_SECONDS[timeframe] ?? 0}\n          digits={digits}",
     "          tfSeconds={TF_SECONDS[timeframe] ?? 0}\n          digits={digits}\n          renderEnv={renderEnv}"),
    # admin diag buttons — shift below the favorites toolbar zone
    ('"absolute left-2 top-[4.4rem] z-10 flex h-6 w-6 items-center justify-center rounded border border-slate-700/60 bg-slate-900/80 backdrop-blur transition-colors"',
     '"absolute left-2 top-[7.5rem] z-10 flex h-6 w-6 items-center justify-center rounded border border-slate-700/60 bg-slate-900/80 backdrop-blur transition-colors"'),
    ('"absolute left-2 top-[6.5rem] z-10 flex h-6 w-6 items-center justify-center rounded border border-slate-700/60 bg-slate-900/80 backdrop-blur transition-colors"',
     '"absolute left-2 top-[9.6rem] z-10 flex h-6 w-6 items-center justify-center rounded border border-slate-700/60 bg-slate-900/80 backdrop-blur transition-colors"'),
], "PriceChart wiring")

# 5) TerminalPage passes the live balance
s = open("client/src/pages/TerminalPage.tsx").read()
import re
m = re.search(r"(<PriceChart[\s\S]{0,1600}?)(/>)", s)
if not m:
    print("FAIL: PriceChart JSX not found"); raise SystemExit(1)
print("PriceChart props head:", m.group(1)[:180].replace("\n", " "))
s = s[:m.end(1)] + "  accountBalance={mode === \"live\" ? metrics?.balance ?? null : null}\n        " + s[m.end(1):]
open("client/src/pages/TerminalPage.tsx", "w").write(s)
print("OK TerminalPage accountBalance")
