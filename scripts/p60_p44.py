#!/usr/bin/env python3
"""P44 — drawing tools overhaul patches. Ordered, assertion-guarded."""
import re, sys

ROOT = "/home/z/my-project/InspireTrade/client/src/"

def patch(path, pairs):
    p = ROOT + path
    s = open(p).read()
    for old, new in pairs:
        if old not in s:
            if new in s:
                print(f"SKIP {path} (already)")
                continue
            print(f"FAIL {path}\n---\n{old[:400]}\n---")
            sys.exit(1)
        s = s.replace(old, new, 1)
    open(p, "w").write(s)
    print(f"OK {path} ({len(pairs)})")

def patch_all(path, old, new, expect):
    p = ROOT + path
    s = open(p).read()
    n = s.count(old)
    if n == 0 and new in s:
        print(f"SKIP {path} (already)")
        return
    if n != expect:
        print(f"FAIL {path}: {old[:60]!r} count {n} != {expect}")
        sys.exit(1)
    open(p, "w").write(s.replace(old, new))
    print(f"OK {path} ×{n}")

# ================= LeftRail — T3: slightly bigger drawing tools =============
patch_all("components/terminal/chart/LeftRail.tsx",
          '"flex h-7 w-7 items-center justify-center rounded transition-colors"',
          '"flex h-8 w-8 items-center justify-center rounded transition-colors"', 5)
patch_all("components/terminal/chart/LeftRail.tsx",
          'className="h-4 w-4"', 'className="h-[18px] w-[18px]"', 14)
patch("components/terminal/chart/LeftRail.tsx", [
    ('className="relative flex w-10 shrink-0 flex-col items-center gap-0.5 border-r border-slate-800 bg-[#0b1220] py-1"',
     'className="relative flex w-11 shrink-0 flex-col items-center gap-0.5 border-r border-slate-800 bg-[#0b1220] py-1"'),
    ('<div className="my-0.5 h-px w-6 bg-slate-800" />',
     '<div className="my-0.5 h-px w-7 bg-slate-800" />'),
])

# ================= drawings.ts — hit radius, handle size, zones, pips =======
patch("lib/drawings.ts", [
    ('const HANDLE_HIT = 8;   // px radius around endpoints',
     'const HANDLE_HIT = 10;  // px radius around endpoints (P44: touch-friendlier)'),
    ('ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);',
     'ctx.arc(p.x, p.y, 5.5, 0, Math.PI * 2);'),
    ('''      ctx.save();
      ctx.globalAlpha = 0.16 * alpha;
      ctx.fillStyle = lossCol;''',
     '''      ctx.save();
      // P44 §6 — per-zone opacity is user-configurable (style.fill.opacity)
      ctx.globalAlpha = (d.style.fill?.opacity ?? 0.16) * alpha;
      ctx.fillStyle = lossCol;'''),
    ('''      const calc = positionCalc(entryP, stopP, targetP, spec, env?.balance, d.riskPct);
      ctx.save();''',
     '''      const calc = positionCalc(entryP, stopP, targetP, spec, env?.balance, d.riskPct);
      // P44 §6 — pip distances next to the % labels when the instrument has pips
      const pipSize = env?.pipSize ?? 0;
      const riskPips = pipSize > 0 ? calc.riskDist / pipSize : null;
      const rewardPips = pipSize > 0 ? calc.rewardDist / pipSize : null;
      ctx.save();'''),
    ('''        ctx.fillStyle = lossCol;
        ctx.fillText(`−${calc.riskPctOfPrice.toFixed(2)}%`, xR - 4, stop.y + (stop.y > entry.y ? -4 : d.style.fontSize + 2));
        ctx.fillStyle = profitCol;
        ctx.fillText(`+${calc.rewardPctOfPrice.toFixed(2)}%`, xR - 4, target.y + (target.y > entry.y ? -4 : d.style.fontSize + 2));
        ctx.textAlign = "left";''',
     '''        ctx.fillStyle = lossCol;
        ctx.fillText(`−${calc.riskPctOfPrice.toFixed(2)}%${riskPips ? ` · ${riskPips.toFixed(1)}p` : ""}`, xR - 4, stop.y + (stop.y > entry.y ? -4 : d.style.fontSize + 2));
        ctx.fillStyle = profitCol;
        ctx.fillText(`+${calc.rewardPctOfPrice.toFixed(2)}%${rewardPips ? ` · ${rewardPips.toFixed(1)}p` : ""}`, xR - 4, target.y + (target.y > entry.y ? -4 : d.style.fontSize + 2));
        ctx.textAlign = "left";'''),
])

# ================= DrawingPropsBar — ColorPicker + per-type controls ========
patch("components/terminal/chart/DrawingPropsBar.tsx", [
    # imports: react useState + Save icon + ColorPicker
    ('import { RotateCcw, Copy, Lock, LockOpen, Eye, EyeOff, Trash2, PenLine, ChevronUp, ChevronDown, ChevronsUp, ChevronsDown } from "lucide-react";',
     'import { useState } from "react";\nimport { RotateCcw, Copy, Lock, LockOpen, Eye, EyeOff, Trash2, PenLine, ChevronUp, ChevronDown, ChevronsUp, ChevronsDown, Save } from "lucide-react";\nimport { ColorPicker } from "./ColorPicker";'),
    # drop the old 8-color palette
    ('const COLORS = ["#38bdf8", "#22c55e", "#f59e0b", "#ef4444", "#a78bfa", "#e2e8f0", "#14b8a6", "#f472b6"];\n\n', ''),
    # TEXT_LIKE set after SHAPE_TOOLS
    ('''const tfLabel = (tf: Timeframe) => (tf === "1W" ? "W1" : tf === "1M" ? "MN" : tf.toUpperCase());''',
     '''/** P44 §2 — tools that carry their own text styling controls */
const TEXT_LIKE: ReadonlySet<DrawingType> = new Set<DrawingType>([
  "text", "anchored-text", "note", "price-note", "price-label", "callout", "comment", "signpost", "flag",
]);

const tfLabel = (tf: Timeframe) => (tf === "1W" ? "W1" : tf === "1M" ? "MN" : tf.toUpperCase());'''),
    # preset name state
    ('''  const isFib = FIB_TOOLS.has(drawing.type);''',
     '''  const isFib = FIB_TOOLS.has(drawing.type);
  const [presetName, setPresetName] = useState("");'''),
    # container: mobile width guard
    ('className="pointer-events-auto absolute bottom-3 left-1/2 z-30 -translate-x-1/2 rounded-lg border border-slate-700 bg-slate-900/95 px-2 py-1.5 shadow-2xl backdrop-blur"',
     'className="pointer-events-auto absolute bottom-3 left-1/2 z-30 max-w-[calc(100vw-1rem)] -translate-x-1/2 rounded-lg border border-slate-700 bg-slate-900/95 px-2 py-1.5 shadow-2xl backdrop-blur"'),
    # ---- color row → single TradingView-style picker ----
    ('''        {/* color swatches */}
        <div className="flex items-center gap-1">
          {COLORS.map((c) => (
            <button
              key={c}
              title={`Color ${c}`}
              onClick={() => setStyle({ color: c, fill: style.fill ? { ...style.fill, color: c } : undefined })}
              className={cn(
                "h-4 w-4 rounded-full border",
                style.color === c ? "border-white ring-1 ring-white/60" : "border-transparent",
              )}
              style={{ background: c }}
            />
          ))}
          <input
            type="color"
            title="Custom color"
            value={style.color}
            onChange={(e) => setStyle({ color: e.target.value })}
            className="h-4 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
          />
        </div>
        <span className="h-4 w-px bg-slate-700" />''',
     '''        {/* P44 §1 — TradingView-style compact color picker */}
        <ColorPicker
          value={style.color}
          title="Line color"
          onChange={(c) => setStyle({ color: c, fill: style.fill ? { ...style.fill, color: c } : undefined })}
        />
        <span className="h-4 w-px bg-slate-700" />'''),
    # ---- set-as-default button next to reset ----
    ('''        {/* P39 §9 — reset to defaults */}
        <button
          title="Reset style to defaults"
          onClick={() => setStyle({ ...DEFAULT_STYLE })}
          className="flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:bg-slate-800 hover:text-slate-200"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>''',
     '''        {/* P39 §9 — reset to defaults */}
        <button
          title="Reset style to defaults"
          onClick={() => setStyle({ ...DEFAULT_STYLE })}
          className="flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:bg-slate-800 hover:text-slate-200"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
        {/* P44 §5 — save this style as the per-tool default (Firebase-backed) */}
        {onSetDefault && (
          <button
            title={`Save this style as the default for new ${drawing.type} objects`}
            onClick={onSetDefault}
            className="flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:bg-sky-500/15 hover:text-sky-300"
          >
            <Save className="h-3.5 w-3.5" />
          </button>
        )}'''),
    # ---- fill: separate fill COLOR picker + opacity slider ----
    ('''            <span className="h-4 w-px bg-slate-700" />
            <label className="flex items-center gap-1 text-slate-400" title="Fill opacity">
              <span>Fill</span>
              <input
                type="range" min={0} max={0.4} step={0.02}
                value={style.fill?.opacity ?? 0}
                onChange={(e) => {
                  const opacity = Number(e.target.value);
                  setStyle({ fill: opacity > 0 ? { color: style.color, opacity } : undefined });
                }}
                className="h-3 w-14 accent-sky-500"
              />
            </label>''',
     '''            <span className="h-4 w-px bg-slate-700" />
            <ColorPicker
              value={style.fill?.color ?? style.color}
              title="Fill color"
              onChange={(c) => setStyle({ fill: { color: c, opacity: style.fill?.opacity ?? 0.15 } })}
            />
            <label className="flex items-center gap-1 text-slate-400" title="Fill opacity">
              <span>Fill</span>
              <input
                type="range" min={0} max={0.4} step={0.02}
                value={style.fill?.opacity ?? 0}
                onChange={(e) => {
                  const opacity = Number(e.target.value);
                  setStyle({ fill: opacity > 0 ? { color: style.fill?.color ?? style.color, opacity } : undefined });
                }}
                className="h-3 w-14 accent-sky-500"
              />
            </label>'''),
    # ---- position zone colors → ColorPicker + zone opacity ----
    ('''                <div className="mt-2 flex items-center gap-2">
                  <label className="flex items-center gap-1" title="Take-profit zone color">
                    <span className="text-slate-500">Profit</span>
                    <input type="color" value={style.profitColor || "#22c55e"} onChange={(e) => setStyle({ profitColor: e.target.value })} className="h-4 w-6 cursor-pointer rounded border-0 bg-transparent p-0" />
                  </label>
                  <label className="flex items-center gap-1" title="Stop-loss zone color">
                    <span className="text-slate-500">Loss</span>
                    <input type="color" value={style.lossColor || "#ef4444"} onChange={(e) => setStyle({ lossColor: e.target.value })} className="h-4 w-6 cursor-pointer rounded border-0 bg-transparent p-0" />
                  </label>''',
     '''                <div className="mt-2 flex items-center gap-2">
                  <label className="flex items-center gap-1.5" title="Take-profit zone color">
                    <span className="text-slate-500">Profit</span>
                    <ColorPicker value={style.profitColor || "#22c55e"} title="Take-profit zone color" onChange={(c) => setStyle({ profitColor: c })} />
                  </label>
                  <label className="flex items-center gap-1.5" title="Stop-loss zone color">
                    <span className="text-slate-500">Loss</span>
                    <ColorPicker value={style.lossColor || "#ef4444"} title="Stop-loss zone color" onChange={(c) => setStyle({ lossColor: c })} />
                  </label>
                  <label className="flex items-center gap-1" title="Zone opacity">
                    <span className="text-slate-500">Zones</span>
                    <input
                      type="range" min={0.05} max={0.4} step={0.01}
                      value={style.fill?.opacity ?? 0.16}
                      onChange={(e) => setStyle({ fill: { color: style.fill?.color ?? style.color, opacity: Number(e.target.value) } })}
                      className="h-3 w-14 accent-sky-500"
                    />
                  </label>'''),
])

# text controls gate (separate replace — big block)
patch("components/terminal/chart/DrawingPropsBar.tsx", [
    ('''        {/* attached text — every drawing can carry a label that moves with it */}
        <span className="h-4 w-px bg-slate-700" />
        <input
          value={drawing.text ?? ""}''',
     '''        {/* P44 §2 — text styling only for text-bearing tools (relevant
            controls only; other drawings keep any previously-set label) */}
        {TEXT_LIKE.has(drawing.type) && (
        <>
        <span className="h-4 w-px bg-slate-700" />
        <input
          value={drawing.text ?? ""}'''),
    ('''        <button title="Edit text" onClick={onEditText} className="flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:bg-slate-800 hover:text-slate-200">
          <PenLine className="h-3.5 w-3.5" />
        </button>

        {/* Fibonacci level toggles */}''',
     '''        <button title="Edit text" onClick={onEditText} className="flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:bg-slate-800 hover:text-slate-200">
          <PenLine className="h-3.5 w-3.5" />
        </button>
        </>
        )}

        {/* Fibonacci level toggles */}'''),
])

# fib level color → ColorPicker + per-level width + inline preset save/delete
patch("components/terminal/chart/DrawingPropsBar.tsx", [
    ('''                    <select
                      value={lvl.dash ?? ""}
                      title="Level line style"
                      onChange={(e) => setLevel(i, { ...lvl, dash: (e.target.value || undefined) as FibLevel["dash"] })}
                      className="h-5 rounded border border-slate-700 bg-slate-950 text-[10px]"
                    >
                      <option value="">—</option>
                      <option value="solid">solid</option>
                      <option value="dashed">dash</option>
                      <option value="dotted">dot</option>
                    </select>
                    <input
                      type="color"
                      value={lvl.color || style.color}
                      title="Level color"
                      onChange={(e) => setLevel(i, { ...lvl, color: e.target.value })}
                      className="h-4 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
                    />''',
     '''                    <select
                      value={lvl.dash ?? ""}
                      title="Level line style"
                      onChange={(e) => setLevel(i, { ...lvl, dash: (e.target.value || undefined) as FibLevel["dash"] })}
                      className="h-5 rounded border border-slate-700 bg-slate-950 text-[10px]"
                    >
                      <option value="">—</option>
                      <option value="solid">solid</option>
                      <option value="dashed">dash</option>
                      <option value="dotted">dot</option>
                    </select>
                    <select
                      value={lvl.width ?? ""}
                      title="Level line width"
                      onChange={(e) => setLevel(i, { ...lvl, width: e.target.value ? Number(e.target.value) : undefined })}
                      className="h-5 rounded border border-slate-700 bg-slate-950 text-[10px]"
                    >
                      <option value="">—</option>
                      <option value="1">1px</option>
                      <option value="2">2px</option>
                      <option value="3">3px</option>
                    </select>
                    <ColorPicker
                      value={lvl.color || style.color}
                      title="Level color"
                      align="right"
                      onChange={(c) => setLevel(i, { ...lvl, color: c })}
                    />'''),
    ('''                {/* Phase 37 §5 — custom Fibonacci presets (per user) */}
                {fibPresets && fibPresets.length > 0 && (
                  <div className="mt-1.5 border-t border-slate-800 pt-1.5">
                    <select
                      value=""
                      onChange={(e) => {
                        const preset = fibPresets.find((x) => x.name === e.target.value);
                        if (preset) onChange({ levels: preset.levels.map((l) => ({ ...l })) });
                      }}
                      className="h-6 w-full rounded border border-slate-700 bg-slate-950 text-[10px] text-slate-300"
                    >
                      <option value="">Apply preset…</option>
                      {fibPresets.map((p) => <option key={p.name} value={p.name}>{p.name} ({p.levels.length})</option>)}
                    </select>
                    <div className="mt-1 flex justify-between">
                      <button
                        onClick={() => {
                          const name = window.prompt("Preset name", drawing.type);
                          if (name?.trim()) onSaveFibPreset?.(name.trim(), baseLevels);
                        }}
                        className="text-[10px] font-semibold text-sky-400 hover:text-sky-300"
                      >Save current as preset</button>
                      <button
                        onClick={() => {
                          const name = window.prompt("Delete which preset?", fibPresets[0]?.name || "");
                          if (name?.trim()) onDeleteFibPreset?.(name.trim());
                        }}
                        className="text-[10px] text-red-400 hover:text-red-300"
                      >Delete preset</button>
                    </div>
                  </div>
                )}
                {(!fibPresets || fibPresets.length === 0) && onSaveFibPreset && (
                  <button
                    onClick={() => {
                      const name = window.prompt("Preset name", drawing.type);
                      if (name?.trim()) onSaveFibPreset(name.trim(), baseLevels);
                    }}
                    className="mt-1.5 block text-[10px] font-semibold text-sky-400 hover:text-sky-300"
                  >Save levels as preset</button>
                )}''',
     '''                {/* P44 §4 — custom Fibonacci templates (per user, Firebase) */}
                {onSaveFibPreset && (
                  <div className="mt-1.5 border-t border-slate-800 pt-1.5">
                    {fibPresets && fibPresets.length > 0 && (
                      <select
                        value=""
                        onChange={(e) => {
                          const preset = fibPresets.find((x) => x.name === e.target.value);
                          if (preset) onChange({ levels: preset.levels.map((l) => ({ ...l })) });
                        }}
                        className="h-6 w-full rounded border border-slate-700 bg-slate-950 text-[10px] text-slate-300"
                      >
                        <option value="">Apply preset…</option>
                        {fibPresets.map((p) => <option key={p.name} value={p.name}>{p.name} ({p.levels.length})</option>)}
                      </select>
                    )}
                    <div className="mt-1 flex items-center gap-1">
                      <input
                        value={presetName}
                        onChange={(e) => setPresetName(e.target.value.slice(0, 32))}
                        placeholder="Preset name…"
                        className="num-input h-6 min-w-0 flex-1 px-1 text-[10px]"
                      />
                      <button
                        disabled={!presetName.trim()}
                        onClick={() => { onSaveFibPreset(presetName.trim(), baseLevels); setPresetName(""); }}
                        className="h-6 shrink-0 rounded bg-sky-600 px-2 text-[10px] font-semibold text-white disabled:opacity-40"
                      >Save</button>
                      {fibPresets && fibPresets.length > 0 && onDeleteFibPreset && (
                        <select
                          value=""
                          onChange={(e) => { if (e.target.value) { onDeleteFibPreset(e.target.value); } }}
                          className="h-6 rounded border border-red-900/50 bg-slate-950 text-[10px] text-red-400"
                        >
                          <option value="">Delete…</option>
                          {fibPresets.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
                        </select>
                      )}
                    </div>
                  </div>
                )}'''),
])

# onSetDefault prop plumbing
patch("components/terminal/chart/DrawingPropsBar.tsx", [
    ('''  /** P41 — instrument metadata + live balance for the position panel */
  positionEnv?: DrawingRenderEnv;
}) {''',
     '''  /** P41 — instrument metadata + live balance for the position panel */
  positionEnv?: DrawingRenderEnv;
  /** P44 §5 — persist the current style as this tool's default */
  onSetDefault?: () => void;
}) {'''),
])

# ================= dialogs — ColorPicker in the properties dialog ===========
s = open(ROOT + "components/terminal/chart/dialogs.tsx").read()
if 'from "./ColorPicker"' not in s:
    m = re.search(r'import \{ cn \} from "@/lib/utils";\n', s)
    if not m:
        print("FAIL dialogs: cn import anchor")
        sys.exit(1)
    s = s[:m.end()] + 'import { ColorPicker } from "./ColorPicker";\n' + s[m.end():]
patch("components/terminal/chart/dialogs.tsx", [
    ('''        <label><span className="mb-0.5 block text-[10px] text-slate-400">Color</span>
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-7 w-full rounded border border-slate-700 bg-slate-950" /></label>''',
     '''        <label><span className="mb-0.5 block text-[10px] text-slate-400">Color</span>
          <div className="pt-1"><ColorPicker value={color} onChange={setColor} title="Color" placement="bottom" /></div></label>'''),
])

# ================= chart-persistence — drawing defaults (P44 §5) ============
patch("lib/chart-persistence.ts", [
    ('import { sanitizeGroups, type DrawingGroup } from "@/lib/drawing-tree";',
     'import { sanitizeGroups, type DrawingGroup } from "@/lib/drawing-tree";\nimport { sanitizeDefaultsMap, type DrawingDefaultsMap } from "@/lib/drawing-defaults";'),
])

s = open(ROOT + "lib/chart-persistence.ts").read()
BLOCK = '''
// ---------------------------------------------------------------------------
// P44 §5 — per-tool drawing style defaults: RTDB `users/{uid}/drawingDefaults`
// (covered by the owner-only users/$uid rules) with an LS mirror for first
// paint. Writes are debounced so flipping style knobs produces ONE write per
// pause; anonymous users get localStorage only.
// ---------------------------------------------------------------------------

const DEFAULTS_MAX_TOOLS = 80;
const defaultsWriteTimers = new Map<string, ReturnType<typeof setTimeout>>();

export function saveDrawingDefaults(uid: string, map: DrawingDefaultsMap): void {
  const entries = Object.entries(sanitizeDefaultsMap(map)).slice(0, DEFAULTS_MAX_TOOLS);
  const clean = Object.fromEntries(entries);
  try { localSet(uid, "defaults", "-", clean); } catch { /* private mode */ }
  if (!uid) return; // anonymous → localStorage only
  const prev = defaultsWriteTimers.get(uid);
  if (prev) clearTimeout(prev);
  defaultsWriteTimers.set(uid, setTimeout(() => {
    defaultsWriteTimers.delete(uid);
    void set(rtdb(`users/${uid}/drawingDefaults`), { ...clean, savedAt: Date.now() })
      .catch((err) => console.warn("[chart] drawing defaults save failed — kept in localStorage:", err));
  }, 600));
}

export function subscribeDrawingDefaults(uid: string, cb: (map: DrawingDefaultsMap) => void): () => void {
  const cached = localGet<DrawingDefaultsMap>(uid, "defaults", "-");
  if (cached) cb(sanitizeDefaultsMap(cached));
  if (!uid) return () => {}; // anonymous → localStorage only
  return onValue(
    dbRef(db, `users/${uid}/drawingDefaults`),
    (snap) => {
      const val = snap.val();
      if (!val || typeof val !== "object") return;
      const clean = sanitizeDefaultsMap(val);
      cb(clean);
      try { localSet(uid, "defaults", "-", clean); } catch { /* private mode */ }
    },
    (err) => console.warn("[chart] drawing defaults listener error (LS mirror active):", err),
  );
}
'''
if "P44 §5 — per-tool drawing style defaults" not in s:
    s += BLOCK
    open(ROOT + "lib/chart-persistence.ts", "w").write(s)
    print("OK chart-persistence.ts (defaults block)")

# ================= PriceChart — defaults wiring =============================
patch("components/terminal/PriceChart.tsx", [
    ('''  const reorderFavTools = useCallback((from: number, to: number) => {
    setFavTools((prev) => {
      const next = reorderFavorites(prev, from, to);
      if (next !== prev) saveFavorites(uid ?? "", next);
      return next;
    });
  }, [uid]);''',
     '''  const reorderFavTools = useCallback((from: number, to: number) => {
    setFavTools((prev) => {
      const next = reorderFavorites(prev, from, to);
      if (next !== prev) saveFavorites(uid ?? "", next);
      return next;
    });
  }, [uid]);

  // ---- P44 §5 — per-tool drawing style defaults (LS mirror + RTDB) -------
  const [toolDefaultMap, setToolDefaultMap] = useState<DrawingDefaultsMap>({});
  useEffect(() => {
    setToolDefaultMap({});
    if (!uid) return;
    return subscribeDrawingDefaults(uid, setToolDefaultMap);
  }, [uid]);'''),
    ('''          toolDefaults={{
            color: settingsRef.current.drawColor,
            width: settingsRef.current.drawWidth,
            dash: settingsRef.current.drawDash,
            fontSize: settingsRef.current.drawFontSize,
          }}''',
     '''          toolDefaults={styleForTool(toolDefaultMap, activeTool === "cursor" ? null : activeTool, {
            color: settingsRef.current.drawColor,
            width: settingsRef.current.drawWidth,
            dash: settingsRef.current.drawDash,
            fontSize: settingsRef.current.drawFontSize,
          })}'''),
    ('''              drawing={sel}
              positionEnv={renderEnv}''',
     '''              drawing={sel}
              positionEnv={renderEnv}
              onSetDefault={() => {
                if (uid) saveDrawingDefaults(uid, { ...toolDefaultMap, [sel.type]: newDefaultFromStyle(sel.style) });
              }}'''),
])

# PriceChart imports
s = open(ROOT + "components/terminal/PriceChart.tsx").read()
if 'from "@/lib/drawing-defaults"' not in s:
    m = re.search(r'(import \{[^}]*subscribeFavorites[^}]*\} from "@/lib/chart-persistence";\n)', s)
    if not m:
        print("FAIL PriceChart: persistence import anchor")
        sys.exit(1)
    s = s[:m.end()] + 'import { saveDrawingDefaults, subscribeDrawingDefaults } from "@/lib/chart-persistence";\nimport { styleForTool, newDefaultFromStyle, type DrawingDefaultsMap } from "@/lib/drawing-defaults";\n' + s[m.end():]
    open(ROOT + "components/terminal/PriceChart.tsx", "w").write(s)
    print("OK PriceChart imports")

print("ALL-PATCHES-DONE")
