/**
 * ChartToolbar — tool strip above the chart: cursor/drawing tools, indicator
 * add-menu + active chips, symbol search, settings, layouts, reset, fullscreen.
 * Every button is wired; nothing decorative.
 */
import React, { useEffect, useRef, useState } from "react";
import {
  Camera, ChevronDown, Eye, EyeOff, Image as ImageIcon, Lock, Maximize2, Palette, Plus, Redo2,
  RotateCcw, Rewind, Settings, Undo2, X, SlidersHorizontal, Waves, Droplet, Check } from "lucide-react";
import type { ChartType } from "@/lib/chart-types";
import type { DrawingType } from "@/lib/drawings";
import { indicatorLabel, type IndicatorConfig, type IndicatorType } from "@/lib/indicators-config";
import { displaySymbol } from "@shared/terminal";
import { cn } from "@/lib/utils";
// P188 R1 (owner) — the toolbar popovers (chart type · background · theme)
// used inline absolute panels: on phones the chart container's overflow-hidden
// + stacking context clipped or buried them. Radix Popover portals the panel
// to <body>, so it opens ABOVE the terminal on every device.
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { useIsMobile } from "@/hooks/use-mobile";
import { APPEARANCE_PRESETS, ChartThemeSwatch, type ChartSettings } from "@/components/terminal/chart/dialogs";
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
import { useTheme } from "@/lib/theme-context";
import { LEVEL_TERMINAL_BGS, VIP_TERMINAL_BGS, terminalBgAccess, sortCosmeticsUnlockedFirst } from "@shared/cosmetics";



/**
 * P188 R1 — phone pickers: Radix Popper could not resolve its placement for
 * anchors inside the phone terminal's horizontally-scrolled toolbar (the
 * content wrapper stayed on its hidden `translate(0, -200%)` seed position
 * — the panel appeared off-screen or "behind the terminal"). Phones get a
 * portal bottom-sheet instead; desktop keeps the anchored Popover.
 */
function PhoneSheet({ open, onOpenChange, children }: { open: boolean; onOpenChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="fixed inset-x-0 bottom-0 top-auto left-0 right-0 w-full max-w-full translate-x-0 translate-y-0 rounded-t-2xl border-x-0 border-b-0 border-t border-slate-700 bg-slate-900 p-3 max-h-[72dvh] overflow-y-auto">
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function ChartToolbar({
  symbol,
  indicators, onAddIndicator, onIndicatorToggle, onIndicatorRemove, onIndicatorConfigure,
  onOpenIndicatorLibrary, volumeNote,
  onOpenSettings, onOpenLayouts, onOpenSearch, onReset, onFullscreen,
  onOpenAlerts, onOpenReplay,
  chartType, onChartTypeChange,
  /** P194 — while the chart is browser-fullscreen the fullscreened element is
      the TOP layer; Radix portals default to <body>, which renders BEHIND it,
      so the theme / background / type popovers were invisible in fullscreen.
      When provided, the popovers portal into the fullscreen element itself. */
  portalContainer,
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
  portalContainer?: HTMLElement | null;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onScreenshot: () => void;
}) {


  const isPhone = useIsMobile();
  const [typeOpen, setTypeOpen] = useState(false);
  // Phase 34b: chart theme dropdown (minimal preset collection)
  const [themeOpen, setThemeOpen] = useState(false);
  const [terminalThemeOpen, setTerminalThemeOpen] = useState(false);
  /* P259 — Terminal Theme: Default / Liquid Glass. Pure CSS-class switch —
     the chart, its canvas and the price feeds are never touched. */
  const [terminalTheme, setTerminalTheme] = useState<"" | "liquid">(() => {
    try { return localStorage.getItem("tj-terminal-theme") === "liquid" ? "liquid" : ""; } catch { return ""; }
  });
  useEffect(() => {
    document.body.classList.toggle("tg-liquid", terminalTheme === "liquid");
    try { localStorage.setItem("tj-terminal-theme", terminalTheme); } catch { /* private mode */ }
    // P260 — the chart canvas reads this event to swap its background
    // (applyOptions only — the chart is never re-created on a theme change).
    window.dispatchEvent(new CustomEvent("tg-theme", { detail: terminalTheme }));
  }, [terminalTheme]);
  // P64R4 user request: chart BACKGROUND dropdown to the LEFT of the theme icon
  const [bgOpen, setBgOpen] = useState(false);
  /* P289 — the id of the background row currently hovered: exactly ONE
     preview <video> exists at a time (mounted for the hovered row only). */
  const [bgHover, setBgHover] = useState<string | null>(null);
  // P252 — the picker used to mount an autoPlay <video> for EVERY background
  // row at once (~10 simultaneous decoders + mp4 fetches) — that was the
  // freeze when opening the background picker. Previews mount only on the
  // hovered (or active) row now, one decoder at a time.
  const [bgPreview, setBgPreview] = useState<string | null>(null);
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
  // P172 — the player level gates the level-reward terminal backgrounds
  const { level } = useTheme();
  // P125 — animated-scene intensity slider draft (null = follow the persisted value)
  const readBgImage = (): string => {
    // P125 — retired anim ids normalize onto Cosmic Nebula so the active
    // marker can never point at a removed scene
    // P133 — the retired anim: canvas library maps onto Rain so a saved
    // preference can never point at a removed scene (no blank background)
    try { const id = String(JSON.parse(localStorage.getItem("it_chart_settings") || "{}").bgImage ?? ""); return id.startsWith("anim:") ? "video:rain" : id; }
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
      // P251 §2 (owner) — picking ANY background must fully leave the Snow
      // theme: snowFx used to linger in the blob and the caps/snowfall kept
      // rendering on top of the new background ("stuck weird background")
      next = { ...prev, bgImage: id, snowFx: false, bgOpacity: opacity ?? (typeof prev.bgOpacity === "number" ? prev.bgOpacity : 0.45) } as ChartSettings;
    } catch { next = { bgImage: id, snowFx: false, bgOpacity: opacity ?? 0.45 } as ChartSettings; }
    applyChartSettings(user?.uid, next); // P64R4 — cloud-save included
  };

  // P84 — VIP custom chart background image: resized to ≤1280px JPEG and
  // stored through the content-addressed media store (`media:{hash}`), which
  // is VIP-gated server-side and streams publicly to the chart layer.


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
    // P251 §2 — the Snow flag must never survive another preset (the preset
    // objects carry no snowFx key, so an uncleaned merge kept the overlay)
    if (!("snowFx" in s)) next.snowFx = false;
    applyChartSettings(user?.uid, next);
    for (const sym of Array.from(new Set<string>([symbol, ...SYMBOLS]))) {
      updateInstrumentSettings(sym, { upColor: undefined, downColor: undefined });
    }
  };

  // P188 R1 — picker bodies shared by the desktop Popover and the phone bottom-sheet
  const bgBody = (
    <>
      <p className="flex items-center gap-1 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-amber-400">
                      Background {!bgIsVip && <Lock className="h-3 w-3" />}
                    </p>
                    <div className="grid grid-cols-2 gap-1">
                    {[
                      { id: "", label: "None", video: "" },
                      // P172 (owner) — the terminal catalog now lives in
                      // shared/cosmetics.ts: FREE terminal backgrounds: none; the
                      // ten LEVEL gifts unlock at their level (Rain@2 … Blindfold@50);
                      // the eight Premium clips stay VIP-only. Legacy saved ids
                      // (video:snow/knight/storm) still apply via the PriceChart
                      // normalizer but are no longer offered here.
                      // P182 (owner) — unlocked backgrounds first, then the locked
                      // level gifts (ascending), then the VIP clips (catalog order)
                      ...sortCosmeticsUnlockedFirst(
                        [...LEVEL_TERMINAL_BGS, ...VIP_TERMINAL_BGS].map((o) => o.id),
                        (id) => terminalBgAccess(id, { isVip: bgIsVip, level }),
                      ).map((id) => [...LEVEL_TERMINAL_BGS, ...VIP_TERMINAL_BGS].find((o) => o.id === id)!),
                    ].map((o: { id: string; label: string; video?: string; img?: string; poster?: string }) => {
                      const active = readBgImage() === o.id;
                      // P184 (owner) — per-item OWNED/LOCKED state: locked options
                      // dim to grayscale and carry an amber "Lv N" / "VIP" chip, so
                      // a glance tells unlocked from locked
                      const acc = terminalBgAccess(o.id, { isVip: bgIsVip, level });
                      const locked = !!o.id && !acc.allowed;
                      /* P289 — the picker mounts ZERO decoding videos: every row
                         paints its static poster <img>; ONE preview <video> is
                         mounted only while a row is hovered (the old rows each
                         carried a preload="metadata" <video> — ~20 concurrent
                         first-frame decodes froze the whole panel open). */
                      const hovered = bgHover === o.id;
                      return (
                        <button
                          key={o.label}
                          onClick={() => {
                            // P172 — per-item gate: VIP clips need Premium, the
                            // level gifts need the level (VIP alone never opens them)
                            const acc = terminalBgAccess(o.id, { isVip: bgIsVip, level });
                            if (o.id && !acc.allowed) {
                              setBgOpen(false);
                              if (acc.status === "vip") {
                                toast({ title: "VIP background", description: "Chart backgrounds are part of Premium — unlock on the Premium page." });
                                navigate("/premium");
                              } else {
                                toast({ title: "Level reward", description: `${o.label.replace(" ✦", "")} unlocks as a Level ${acc.minLevel} reward.` });
                                navigate("/levels");
                              }
                              return;
                            }
                            setBgOpen(false);
                            applyBgImage(o.id);
                          }}
                          className={cn(
                            "flex w-full items-center gap-1.5 rounded px-1.5 py-1.5 text-left text-[10px] hover:bg-slate-800",
                            active ? "bg-slate-800 text-primary" : locked ? "text-slate-500" : "text-slate-300",
                          )}
                          onPointerEnter={() => setBgHover(o.id || null)}
                          onPointerLeave={() => setBgHover((h) => (h === o.id ? null : h))}
                        >
                          {o.video
                            ? (
                              <span className={cn("relative h-4 w-7 shrink-0 overflow-hidden rounded-sm border border-slate-700 bg-slate-800", locked && "grayscale brightness-[0.45]")}>
                                {/* P289 — static poster first-frame; ONE hover video */}
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={o.poster || ""} aria-hidden alt="" loading="lazy" className="h-full w-full object-cover" />
                                {hovered && (
                                  <video src={o.video} aria-hidden muted playsInline loop autoPlay preload="metadata" className="absolute inset-0 h-full w-full object-cover" />
                                )}
                              </span>
                            )
                            : o.img
                            ? (
                              <span className={cn("relative h-4 w-7 shrink-0 overflow-hidden rounded-sm border border-slate-700", locked && "grayscale brightness-[0.45]")}>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={o.img} aria-hidden className="h-full w-full object-cover" />
                              </span>
                            )
                            : <span className="h-4 w-7 shrink-0 rounded-sm border border-slate-700 bg-slate-800" />}
                          <span className={cn("truncate", locked && "opacity-80")}>{o.label}</span>
                          {locked && (
                            <span className="ml-auto flex shrink-0 items-center gap-0.5 rounded-full bg-amber-500/15 px-1 py-[1px] text-[8px] font-bold text-amber-300">
                              <Lock className="h-2 w-2" />
                              {acc.status === "vip" ? "VIP" : `Lv ${acc.minLevel ?? "?"}`}
                            </span>
                          )}
                        </button>
                      );
                    })}
                    </div>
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
                
    </>
  );
  const terminalThemeBody = (
    <div className="p-1">
      <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Terminal Theme</p>
      {([
        { id: "" as const, label: "Default" },
        { id: "liquid" as const, label: "Liquid Glass" },
      ]).map((o) => (
        <button
          key={o.id}
          onClick={() => { setTerminalTheme(o.id); setTerminalThemeOpen(false); }}
          className={cn(
            "flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-[11px] transition-colors hover:bg-slate-800",
            terminalTheme === o.id ? "bg-slate-800 text-primary" : "text-slate-300",
          )}
        >
          {o.label}
          {terminalTheme === o.id && <Check className="h-3.5 w-3.5" />}
        </button>
      ))}
    </div>
  );
  const themeBody = (
    <>
      {APPEARANCE_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        onClick={() => { applyPreset(p.s); setThemeOpen(false); }}
                        className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[11px] text-slate-300 hover:bg-slate-800"
                      >
                        {/* P187 R3 — the same mini-chart preview the settings panel shows */}
                        <ChartThemeSwatch s={p.s} className="h-5 w-9" />
                        {p.label}
                      </button>
                    ))}
    </>
  );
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
      {isPhone ? (
        <>
          <button
            onClick={() => setTypeOpen(true)}
            title="Chart type"
            aria-label="Chart type"
            aria-expanded={typeOpen}
            className={`flex h-6 shrink-0 items-center gap-1 rounded-md border border-slate-700/70 px-2 text-[10px] font-semibold hover:bg-slate-800 ${typeOpen ? "bg-slate-800 text-slate-100" : "text-slate-300"}`}
          >
            {CHART_TYPES.find((c) => c.id === chartType)?.icon}
            {CHART_TYPES.find((c) => c.id === chartType)?.label}
          </button>
          <PhoneSheet open={typeOpen} onOpenChange={setTypeOpen}>
            {CHART_TYPES.map((c) => (
              <button
                key={c.id}
                onClick={() => { onChartTypeChange(c.id); setTypeOpen(false); }}
                className={cn(
                  "flex w-full items-center gap-2 rounded px-3 py-2.5 text-left text-sm hover:bg-slate-800",
                  chartType === c.id ? "text-sky-300" : "text-slate-300",
                )}
              >
                {c.icon} {c.label}
              </button>
            ))}
          </PhoneSheet>
        </>
      ) : (
        <Popover open={typeOpen} onOpenChange={setTypeOpen}>
          <PopoverTrigger asChild>
            <button
              title="Chart type"
              aria-label="Chart type"
              aria-expanded={typeOpen}
              className={`flex h-6 shrink-0 items-center gap-1 rounded-md border border-slate-700/70 px-2 text-[10px] font-semibold hover:bg-slate-800 ${typeOpen ? "bg-slate-800 text-slate-100" : "text-slate-300"}`}
            >
              {CHART_TYPES.find((c) => c.id === chartType)?.icon}
              {CHART_TYPES.find((c) => c.id === chartType)?.label}
            </button>
          </PopoverTrigger>
          <PopoverContent container={portalContainer} align="start" sideOffset={6} className="w-44 rounded-lg border border-slate-700 bg-slate-900 p-1 shadow-xl">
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
          </PopoverContent>
        </Popover>
        )}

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
        {isPhone ? (
          <>
            <ToolButton title="Terminal Theme" active={terminalThemeOpen} onClick={() => setTerminalThemeOpen(true)}><Droplet className="h-4 w-4" /></ToolButton>
            <PhoneSheet open={terminalThemeOpen} onOpenChange={setTerminalThemeOpen}>{terminalThemeBody}</PhoneSheet>
            <ToolButton title="Chart background" active={bgOpen} onClick={() => setBgOpen(true)}><ImageIcon className="h-4 w-4" /></ToolButton>
            <ToolButton title="Chart theme" active={themeOpen} onClick={() => setThemeOpen(true)}><Palette className="h-4 w-4" /></ToolButton>
            <PhoneSheet open={bgOpen} onOpenChange={setBgOpen}>{bgBody}</PhoneSheet>
            <PhoneSheet open={themeOpen} onOpenChange={setThemeOpen}>{themeBody}</PhoneSheet>
          </>
        ) : (
          <>
            <Popover open={terminalThemeOpen} onOpenChange={setTerminalThemeOpen}>
              <PopoverTrigger asChild>
                <ToolButton title="Terminal Theme" active={terminalThemeOpen} onClick={() => {}}><Droplet className="h-4 w-4" /></ToolButton>
              </PopoverTrigger>
              <PopoverContent container={portalContainer} align="end" sideOffset={6} className="w-44 rounded-lg border border-slate-700 bg-slate-900/95 p-1 shadow-xl backdrop-blur-[10px]">
                {terminalThemeBody}
              </PopoverContent>
            </Popover>
            <Popover open={bgOpen} onOpenChange={setBgOpen}>
              <PopoverTrigger asChild>
                <ToolButton title="Chart background" active={bgOpen} onClick={() => {}}><ImageIcon className="h-4 w-4" /></ToolButton>
              </PopoverTrigger>
              <PopoverContent container={portalContainer} align="end" sideOffset={6} className="w-[21rem] max-w-[calc(100vw-2rem)] rounded-lg border border-slate-700 bg-slate-900 p-1.5 shadow-xl">
                {bgBody}
              </PopoverContent>
            </Popover>
            <Popover open={themeOpen} onOpenChange={setThemeOpen}>
              <PopoverTrigger asChild>
                <ToolButton title="Chart theme" active={themeOpen} onClick={() => {}}><Palette className="h-4 w-4" /></ToolButton>
              </PopoverTrigger>
              <PopoverContent container={portalContainer} align="end" sideOffset={6} className="w-44 rounded-lg border border-slate-700 bg-slate-900 p-1 shadow-xl">
                {themeBody}
              </PopoverContent>
            </Popover>
          </>
        )}
        <ToolButton title="Screenshot (PNG)" onClick={onScreenshot}><Camera className="h-4 w-4" /></ToolButton>
        <ToolButton title="General settings" onClick={onOpenSettings}><Settings className="h-4 w-4" /></ToolButton>
        {/* P323 (owner) — the "Chart layouts" toolbar icon is REMOVED (owner:
            'terminaldan chart layouts ni olib tashla — general settings
            oldidagi iconca'). The layouts dialog + its keyboard wiring stay
            intact in PriceChart, so nothing else regresses. */}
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

/* P193 R2 — the toolbar buttons are now forwardRef components: the theme
   and background buttons sit inside <PopoverTrigger asChild>, and Radix needs
   the forwarded ref to find its ANCHOR — without it every chart popover
   positioned itself off-screen (y ≈ -532) and the theme / background panels
   were impossible to open on desktop. */
const ToolButton = React.forwardRef<HTMLButtonElement, { title: string; onClick: () => void; disabled?: boolean; active?: boolean; children: React.ReactNode }>(function ToolButton({ title, onClick, disabled, children, active }, ref) {
  return (
    <button
      ref={ref}
      title={title}
      aria-label={title}
      onClick={onClick}
      disabled={disabled}
      className={`flex h-7 w-8 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-800 hover:text-slate-200 ${active ? "bg-sky-600/80 text-white hover:bg-sky-600 hover:text-white" : ""} ${disabled ? "opacity-30 hover:bg-transparent hover:text-slate-400" : ""}`}
    >
      {children}
    </button>
  );
});

// re-export for the params dialog in dialogs.tsx
export { SlidersHorizontal };
