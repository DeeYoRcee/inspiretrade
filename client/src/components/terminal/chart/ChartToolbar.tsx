/**
 * ChartToolbar — tool strip above the chart: cursor/drawing tools, indicator
 * add-menu + active chips, symbol search, settings, layouts, reset, fullscreen.
 * Every button is wired; nothing decorative.
 */
import { useEffect, useRef, useState } from "react";
import {
  Camera, ChevronDown, Eye, EyeOff, Image as ImageIcon, LayoutTemplate, Lock, Maximize2, Palette, Plus, Redo2,
  RotateCcw, Rewind, Settings, Undo2, X, SlidersHorizontal, Waves,
} from "lucide-react";
import type { ChartType } from "@/lib/chart-types";
import type { DrawingType } from "@/lib/drawings";
import { indicatorLabel, type IndicatorConfig, type IndicatorType } from "@/lib/indicators-config";
import { displaySymbol } from "@shared/terminal";
import { cn } from "@/lib/utils";
import { APPEARANCE_PRESETS, type ChartSettings } from "@/components/terminal/chart/dialogs";
import { ANIMATED_BGS, normalizeAnimatedBgId } from "@/lib/animated-backgrounds";
import { AnimatedBgThumb } from "@/components/terminal/chart/AnimatedBg";
import { updateInstrumentSettings } from "@/lib/instrument-settings";
import { applyChartSettings } from "@/lib/chart-persistence";
import { SYMBOLS } from "@/lib/news-api";
import { useToolbarSlots } from "@/components/terminal/chart/ToolbarSlots";
import { useAuth } from "@/hooks/use-auth";
import { usePremiumStatus, useUserProfile } from "@/hooks/use-premium";
import { useIsAdmin } from "@/hooks/use-admin";
import { useToast } from "@/hooks/use-toast";
import { useLocation } from "wouter";
import { authedFetch } from "@/lib/api";



export function ChartToolbar({
  symbol,
  indicators, onAddIndicator, onIndicatorToggle, onIndicatorRemove, onIndicatorConfigure,
  onOpenIndicatorLibrary, volumeNote,
  onOpenSettings, onOpenLayouts, onOpenSearch, onReset, onFullscreen,
  onOpenAlerts, onOpenReplay,
  chartType, onChartTypeChange,
  canUndo, canRedo, onUndo, onRedo, onScreenshot,
}: {
  symbol: string;
  indicators: IndicatorConfig[];
  onAddIndicator: (t: IndicatorType) => void;
  onIndicatorToggle: (id: string) => void;
  onIndicatorRemove: (id: string) => void;
  onIndicatorConfigure: (id: string) => void;
  /** Phase 36 §7 — opens the searchable indicator library dialog */
  onOpenIndicatorLibrary: () => void;
  /** honest-volume note shown on the volume chip for non-crypto feeds */
  volumeNote?: string;
  onOpenSettings: () => void;
  onOpenLayouts: () => void;
  onOpenSearch: () => void;
  onReset: () => void;
  onFullscreen: () => void;
  onOpenAlerts: () => void;
  onOpenReplay: () => void;
  chartType: ChartType;
  onChartTypeChange: (t: ChartType) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onScreenshot: () => void;
}) {


  const [typeOpen, setTypeOpen] = useState(false);
  const typeRef = useRef<HTMLDivElement | null>(null);
  // Phase 34b: chart theme dropdown (minimal preset collection)
  const [themeOpen, setThemeOpen] = useState(false);
  const themeRef = useRef<HTMLDivElement | null>(null);
  // P64R4 user request: chart BACKGROUND dropdown to the LEFT of the theme icon
  const [bgOpen, setBgOpen] = useState(false);
  const bgRef = useRef<HTMLDivElement | null>(null);
  const { user } = useAuth();
  // PHASE 103 — optional shell-injected slots (mobile account chip)
  const slots = useToolbarSlots();
  const { data: bgIsPremium = false } = usePremiumStatus();
  const bgProfileQ = useUserProfile();
  const bgIsAdmin = useIsAdmin();
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const bgIsVip = bgIsPremium || bgIsAdmin
    || !!(bgProfileQ.data?.isPremium || (bgProfileQ.data as unknown as { ceo?: boolean } | null)?.ceo);
  // P125 — animated-scene intensity slider draft (null = follow the persisted value)
  const [animIntensityDraft, setAnimIntensityDraft] = useState<number | null>(null);
  useEffect(() => {
    if (!typeOpen && !themeOpen && !bgOpen) return;
    const close = (e: MouseEvent) => {
      if (typeRef.current && !typeRef.current.contains(e.target as Node)) setTypeOpen(false);
      if (themeRef.current && !themeRef.current.contains(e.target as Node)) setThemeOpen(false);
      if (bgRef.current && !bgRef.current.contains(e.target as Node)) setBgOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [typeOpen, themeOpen, bgOpen]);

  const readBgImage = (): string => {
    // P125 — retired anim ids normalize onto Cosmic Nebula so the active
    // marker can never point at a removed scene
    try { return normalizeAnimatedBgId(String(JSON.parse(localStorage.getItem("it_chart_settings") || "{}").bgImage ?? "")); }
    catch { return ""; }
  };
  // P78 — user-settable background transparency rides the same blob
  const readBgOpacity = (): number | undefined => {
    try {
      const v = JSON.parse(localStorage.getItem("it_chart_settings") || "{}").bgOpacity;
      return typeof v === "number" ? Math.min(1, Math.max(0, v)) : undefined;
    } catch { return undefined; }
  };
  const applyBgImage = (id: string, opacity?: number) => {
    let next: ChartSettings;
    try {
      const prev = JSON.parse(localStorage.getItem("it_chart_settings") || "{}") as Partial<ChartSettings>;
      next = { ...prev, bgImage: id, bgOpacity: opacity ?? (typeof prev.bgOpacity === "number" ? prev.bgOpacity : 0.45) } as ChartSettings;
    } catch { next = { bgImage: id, bgOpacity: opacity ?? 0.45 } as ChartSettings; }
    applyChartSettings(user?.uid, next); // P64R4 — cloud-save included
  };

  // P125 — animated-scene intensity (0..1, DEFAULT 100%): a dedicated control
  // so the vivid scenes never inherit bgOpacity's 0.45 dim; rides the same
  // settings blob (localStorage + cloud) as every other chart setting
  const readAnimIntensity = (): number => {
    try {
      const v = JSON.parse(localStorage.getItem("it_chart_settings") || "{}").animIntensity;
      return typeof v === "number" ? Math.min(1, Math.max(0, v)) : 1;
    } catch { return 1; }
  };
  const applyAnimIntensity = (v: number) => {
    let prev: Partial<ChartSettings> = {};
    try { prev = JSON.parse(localStorage.getItem("it_chart_settings") || "{}") as Partial<ChartSettings>; } catch { /* fresh blob */ }
    const next = { ...prev, animIntensity: Math.min(1, Math.max(0, v)) } as ChartSettings;
    applyChartSettings(user?.uid, next); // cloud-save included, live layer update included
  };

  // P84 — VIP custom chart background image: resized to ≤1280px JPEG and
  // stored through the content-addressed media store (`media:{hash}`), which
  // is VIP-gated server-side and streams publicly to the chart layer.
  const bgFileRef = useRef<HTMLInputElement | null>(null);
  const [bgUploading, setBgUploading] = useState(false);
  const uploadCustomBg = async (file: File) => {
    if (!bgIsVip) {
      toast({ title: "VIP background", description: "Chart backgrounds are part of Premium — unlock on the Premium page." });
      navigate("/premium");
      return;
    }
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
      toast({ title: "Unsupported image", description: "Use a PNG, JPEG or WebP image (≤ 6 MB)." });
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      toast({ title: "Image too large", description: "Maximum 6 MB — pick a smaller image." });
      return;
    }
    setBgUploading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const img = new Image();
        const url = URL.createObjectURL(file);
        img.onload = () => {
          try {
            const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
            const w = Math.max(1, Math.round(img.width * scale));
            const h = Math.max(1, Math.round(img.height * scale));
            const canvas = document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            canvas.getContext("2d")?.drawImage(img, 0, 0, w, h);
            resolve(canvas.toDataURL("image/jpeg", 0.82));
          } catch (e) { reject(e); } finally { URL.revokeObjectURL(url); }
        };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("decode failed")); };
        img.src = url;
      });
      const res = await authedFetch<{ ok?: boolean; id?: string; error?: string }>("/api/admin?action=media-upload", { data: dataUrl });
      if (!res?.ok || !res.id) throw new Error(res?.error || "upload failed");
      applyBgImage(`media:${res.id}`);
      toast({ title: "Custom background applied" });
    } catch (e: any) {
      toast({ title: "Upload failed", description: e?.message || "Try a different image.", variant: "destructive" });
    } finally {
      setBgUploading(false);
      setBgOpen(false);
    }
  };

  /** Apply an appearance preset globally and persist EVERYWHERE — local
   * mirror, broadcast AND the debounced cloud copy (P64R4: the missing cloud
   * write let SettingsSync resurrect the previous theme on the next visit —
   * the "theme not saved" report). The candle-color overrides of EVERY symbol
   * are cleared so no stale per-instrument colors can mask the preset. */
  const applyPreset = (s: Partial<ChartSettings>) => {
    let next: ChartSettings;
    try {
      next = { ...JSON.parse(localStorage.getItem("it_chart_settings") || "{}"), ...s };
    } catch { next = { ...(s as ChartSettings) }; }
    applyChartSettings(user?.uid, next);
    for (const sym of Array.from(new Set<string>([symbol, ...SYMBOLS]))) {
      updateInstrumentSettings(sym, { upColor: undefined, downColor: undefined });
    }
  };

  return (
    <div className="flex flex-nowrap items-center gap-1 overflow-x-auto border-b border-slate-800 bg-slate-900/80 px-1.5 py-1 sm:flex-wrap sm:overflow-x-visible">
      {/* P78 — one scrollable strip on small screens instead of wrapping into
          several rows that eat the chart height; wrapping returns from sm up */}
      {/* symbol — TV-style: opens the search dialog */}
      <button
        onClick={onOpenSearch}
        title="Symbol search (/)"
        className="flex h-6 shrink-0 items-center gap-1.5 rounded-md border border-slate-700/70 px-2 text-[11px] font-bold text-slate-100 hover:bg-slate-800"
      >
        {displaySymbol(symbol)}
        <ChevronDown className="h-3 w-3 text-slate-500" />
      </button>

      {/* chart type selector */}
      <div ref={typeRef} className="relative">
        <button
          onClick={() => setTypeOpen((v) => !v)}
          title="Chart type"
          aria-label="Chart type"
          aria-expanded={typeOpen}
          className={`flex h-6 shrink-0 items-center gap-1 rounded-md border border-slate-700/70 px-2 text-[10px] font-semibold hover:bg-slate-800 ${typeOpen ? "bg-slate-800 text-slate-100" : "text-slate-300"}`}
        >
          {CHART_TYPES.find((c) => c.id === chartType)?.icon}
          {CHART_TYPES.find((c) => c.id === chartType)?.label}
        </button>
        {typeOpen && (
          <div className="absolute left-0 top-7 z-40 w-44 rounded-lg border border-slate-700 bg-slate-900 p-1 shadow-xl">
            {CHART_TYPES.map((c) => (
              <button
                key={c.id}
                onClick={() => { onChartTypeChange(c.id); setTypeOpen(false); }}
                className={cn(
                  "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[11px] hover:bg-slate-800",
                  chartType === c.id ? "text-sky-300" : "text-slate-300",
                )}
              >
                {c.icon} {c.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* PHASE 103 — the mobile shell injects the ACCOUNT chip here (before
          Indicators): the shell's own top strip is gone on phones, so this is
          the account switcher's new home. Desktop provides no slots → no-op. */}
      {slots?.accountSlot}

      {/* indicators dropdown + chips */}
      <div>
        <button
          onClick={onOpenIndicatorLibrary}
          aria-label="Indicator library"
          className="flex h-6 shrink-0 items-center gap-1 rounded-md border border-slate-700/70 px-2 text-[10px] font-semibold text-slate-300 hover:bg-slate-800"
          title="Indicator library — search, categories, active list"
        >
          <Waves className="h-4 w-4" /> Indicators <Plus className="h-3 w-3" />
        </button>
      </div>
      {indicators.map((cfg) => (
        <div
          key={cfg.id}
          className={cn(
            "flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold",
            cfg.visible ? "border-sky-500/40 bg-sky-500/10 text-sky-300" : "border-slate-700 text-slate-500",
          )}
        >
          <button onClick={() => onIndicatorConfigure(cfg.id)} className="hover:underline">
            {cfg.type === "volume" && volumeNote ? "Vol · tick/sample" : indicatorLabel(cfg)}
          </button>
          <button onClick={() => onIndicatorToggle(cfg.id)} title={cfg.visible ? "Hide" : "Show"}>
            {cfg.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
          </button>
          <button onClick={() => onIndicatorRemove(cfg.id)} title="Remove" className="hover:text-red-400">
            <X className="h-3 w-3" />
          </button>
        </div>
      ))}

      {/* P77 user request — the Add-alert button is gone; Bar replay owns this spot */}
      <div className="mx-1 h-5 w-px bg-slate-800" />
      {/* P77 user request — the Bar replay icon glows GOLD so the entry point
          stands out from the ordinary gray tools */}
      <ToolButton title="Bar replay" onClick={onOpenReplay}><Rewind className="h-4 w-4 text-amber-400 drop-shadow-[0_0_5px_rgba(251,191,36,0.65)]" /></ToolButton>

      {/* undo / redo drawings */}
      <div className="mx-1 h-5 w-px bg-slate-800" />
      <ToolButton title="Undo drawing (Ctrl+Z)" onClick={onUndo} disabled={!canUndo}><Undo2 className="h-4 w-4" /></ToolButton>
      <ToolButton title="Redo drawing (Ctrl+Y)" onClick={onRedo} disabled={!canRedo}><Redo2 className="h-4 w-4" /></ToolButton>

      {/* right cluster — Phase 34b: chart theme dropdown leads it */}
      <div className="ml-auto flex items-center gap-0.5">
        {/* P64R4 user request — BACKGROUND sits to the LEFT of the theme
            (palette) icon: VIP-only image behind the candles. */}
        <div ref={bgRef} className="relative">
          <ToolButton title="Chart background" active={bgOpen} onClick={() => setBgOpen((v) => !v)}><ImageIcon className="h-4 w-4" /></ToolButton>
          {bgOpen && (
            <div className="absolute right-0 top-7 z-40 w-44 rounded-lg border border-slate-700 bg-slate-900 p-1 shadow-xl">
              <p className="flex items-center gap-1 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-amber-400">
                Background {!bgIsVip && <Lock className="h-3 w-3" />}
              </p>
              {[
                { id: "", label: "None", video: "" },
                // P84.1 — seamless VIDEO loops (owner: "videolroq bo'lsin");
                // the P83 CSS-art sets are retired, legacy ids remap onto these
                { id: "video:rain", label: "Rain ✦", video: "/videos/rain.mp4" },
                { id: "video:snow", label: "Snow ✦", video: "/videos/snow.mp4" },
                { id: "video:knight", label: "Knight ✦", video: "/videos/knight.mp4" },
              ].map((o) => {
                const active = readBgImage() === o.id;
                return (
                  <button
                    key={o.label}
                    onClick={() => {
                      setBgOpen(false);
                      if (!bgIsVip) {
                        toast({ title: "VIP background", description: "Chart backgrounds are part of Premium — unlock on the Premium page." });
                        navigate("/premium");
                        return;
                      }
                      applyBgImage(o.id);
                    }}
                    className={cn(
                      "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[11px] hover:bg-slate-800",
                      active ? "bg-slate-800 text-primary" : "text-slate-300",
                    )}
                  >
                    {o.video
                      ? (
                        <span className="relative h-4 w-7 shrink-0 overflow-hidden rounded-sm border border-slate-700">
                          <video src={o.video} aria-hidden autoPlay loop muted playsInline className="h-full w-full object-cover" />
                        </span>
                      )
                      : <span className="h-4 w-7 shrink-0 rounded-sm border border-slate-700 bg-slate-800" />}
                    {o.label}
                  </button>
                );
              })}
              {/* P124 — the ORIGINAL animated scene library: 15 live-previewed
                  canvas scenes (no videos, no downloads — code-drawn art).
                  The thumbnails run the REAL scene draw at ~11fps via a shared
                  ticker, only while this dropdown is open. Same VIP gate. */}
              <p className="mt-1 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-sky-400">
                Animated {!bgIsVip && <Lock className="inline h-3 w-3" />}
              </p>
              {/* P125 — intensity slider (default 100%): applies LIVE to the
                  layer via the shared settings blob; label follows the draft */}
              <div className="px-2 pb-1.5">
                <div className="flex items-center justify-between text-[10px] font-semibold text-slate-400">
                  <span>Intensity</span>
                  <span className="font-number">{Math.round((animIntensityDraft ?? readAnimIntensity()) * 100)}%</span>
                </div>
                <input
                  type="range" min={0} max={100} step={5} title="Animated background intensity"
                  value={Math.round((animIntensityDraft ?? readAnimIntensity()) * 100)}
                  onChange={(e) => { const v = Number(e.target.value) / 100; setAnimIntensityDraft(v); applyAnimIntensity(v); }}
                  className="mt-0.5 w-full accent-sky-400"
                />
              </div>
              {ANIMATED_BGS.map((o) => {
                const active = readBgImage() === o.id;
                return (
                  <button
                    key={o.id}
                    onClick={() => {
                      setBgOpen(false);
                      if (!bgIsVip) {
                        toast({ title: "VIP background", description: "Chart backgrounds are part of Premium — unlock on the Premium page." });
                        navigate("/premium");
                        return;
                      }
                      applyBgImage(o.id);
                    }}
                    className={cn(
                      "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[11px] hover:bg-slate-800",
                      active ? "bg-slate-800 text-primary" : "text-slate-300",
                    )}
                  >
                    <span className="relative h-4 w-7 shrink-0 overflow-hidden rounded-sm border border-slate-700">
                      <AnimatedBgThumb id={o.id} className="h-full w-full" />
                    </span>
                    <span className="flex-1 truncate">{o.label} ✦</span>
                    {active && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" title="Active background" />}
                  </button>
                );
              })}
              {/* P84 — VIP custom image: upload → content-addressed media id */}
              <button
                key="custom-upload"
                onClick={() => {
                  if (!bgIsVip) {
                    toast({ title: "VIP background", description: "Chart backgrounds are part of Premium — unlock on the Premium page." });
                    navigate("/premium");
                    return;
                  }
                  bgFileRef.current?.click();
                }}
                className={cn(
                  "mt-1 flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[11px] hover:bg-slate-800",
                  readBgImage().startsWith("media:") ? "bg-slate-800 text-primary" : "text-slate-300",
                )}
              >
                <span className="relative h-4 w-7 shrink-0 overflow-hidden rounded-sm border border-slate-700 bg-slate-800">
                  {readBgImage().startsWith("media:") && <span className="block h-full w-full bg-gradient-to-br from-amber-500/60 to-purple-500/60" />}
                </span>
                {bgUploading ? "Uploading…" : "Custom image…"}
              </button>
              <input
                ref={bgFileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void uploadCustomBg(f);
                }}
              />
              {readBgImage() && (
                <label className="mt-1 block px-2 pb-1 pt-0.5 text-[10px] text-slate-400">
                  <span className="mb-0.5 flex items-center justify-between">
                    <span>Transparency</span>
                    <span className="text-slate-300">{Math.round((readBgOpacity() ?? 0.45) * 100)}%</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round((readBgOpacity() ?? 0.45) * 100)}
                    onChange={(e) => {
                      if (!bgIsVip) return;
                      applyBgImage(readBgImage(), Number(e.target.value) / 100);
                    }}
                    className="w-full accent-amber-400"
                  />
                </label>
              )}
              <p className="px-2 pb-1 pt-1 text-[9px] leading-snug text-slate-500">VIP only — animated layer behind the candles</p>
            </div>
          )}
        </div>
        <div ref={themeRef} className="relative">
          <ToolButton title="Chart theme" active={themeOpen} onClick={() => setThemeOpen((v) => !v)}><Palette className="h-4 w-4" /></ToolButton>
          {themeOpen && (
            <div className="absolute right-0 top-7 z-40 w-44 rounded-lg border border-slate-700 bg-slate-900 p-1 shadow-xl">
              {APPEARANCE_PRESETS.map((p) => (
                <button
                  key={p.id}
                  onClick={() => { applyPreset(p.s); setThemeOpen(false); }}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[11px] text-slate-300 hover:bg-slate-800"
                >
                  {/* the theme's BACKGROUND is part of the preset — show it */}
                  <span className="relative h-4 w-7 shrink-0 overflow-hidden rounded-sm border border-slate-700" style={{ background: p.s.bgColor }}>
                    <span className="absolute left-1 top-0.5 h-3 w-1.5 rounded-[1px]" style={{ background: p.s.upColor }} />
                    <span className="absolute right-1 top-1 h-2.5 w-1.5 rounded-[1px]" style={{ background: p.s.downColor }} />
                  </span>
                  {p.label}
                </button>
              ))}
            </div>
          )}
        </div>
        <ToolButton title="Screenshot (PNG)" onClick={onScreenshot}><Camera className="h-4 w-4" /></ToolButton>
        <ToolButton title="General settings" onClick={onOpenSettings}><Settings className="h-4 w-4" /></ToolButton>
        <ToolButton title="Chart layouts" onClick={onOpenLayouts}><LayoutTemplate className="h-4 w-4" /></ToolButton>
        <ToolButton title="Reset chart view" onClick={onReset}><RotateCcw className="h-4 w-4" /></ToolButton>
        <ToolButton title="Fullscreen" onClick={onFullscreen}><Maximize2 className="h-4 w-4" /></ToolButton>
      </div>
    </div>
  );
}

const CHART_TYPES: { id: ChartType; label: string; icon: React.ReactNode }[] = [
  { id: "candles", label: "Candles", icon: <CandleChartIcon /> },
  { id: "hollow", label: "Hollow candles", icon: <CandleChartIcon hollow /> },
  { id: "line", label: "Line", icon: <LineIcon /> },
  { id: "area", label: "Area", icon: <AreaIcon /> },
];

/** tiny inline SVGs — lucide has no hollow-candle glyph */
function CandleChartIcon({ hollow = false }: { hollow?: boolean }) {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
      <rect x="2" y="3" width="3" height="7" rx="0.5" stroke="currentColor" fill={hollow ? "none" : "currentColor"} />
      <line x1="3.5" y1="0.5" x2="3.5" y2="3" stroke="currentColor" />
      <rect x="7" y="1.5" width="3" height="6" rx="0.5" stroke="currentColor" fill="currentColor" />
      <line x1="8.5" y1="7.5" x2="8.5" y2="11.5" stroke="currentColor" />
    </svg>
  );
}
function LineIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
      <polyline points="0.5,9 3.5,4 6.5,7 11.5,1.5" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}
function AreaIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
      <path d="M0.5 9 L3.5 4 L6.5 7 L11.5 1.5 L11.5 11.5 L0.5 11.5 Z" fill="currentColor" opacity="0.4" />
      <polyline points="0.5,9 3.5,4 6.5,7 11.5,1.5" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function ToolButton({ title, onClick, disabled, children, active }: { title: string; onClick: () => void; disabled?: boolean; active?: boolean; children: React.ReactNode }) {
  return (
    <button
      title={title}
      aria-label={title}
      onClick={onClick}
      disabled={disabled}
      className={`flex h-7 w-8 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-800 hover:text-slate-200 ${active ? "bg-sky-600/80 text-white hover:bg-sky-600 hover:text-white" : ""} ${disabled ? "opacity-30 hover:bg-transparent hover:text-slate-400" : ""}`}
    >
      {children}
    </button>
  );
}

// re-export for the params dialog in dialogs.tsx
export { SlidersHorizontal };
