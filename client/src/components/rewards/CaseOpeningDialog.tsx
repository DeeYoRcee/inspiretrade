import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { case3dAsset } from "@/components/rewards/CaseArt";
import { CASES, RARITY_META, type CaseType, type FragmentDef } from "@shared/fragments";
import { FragmentCard } from "./FragmentCard";
import { Sparkles, Lock } from "lucide-react";
import { useLanguage } from "@/lib/language-context";
import { casePop, caseRattle, caseReveal, caseSpin, caseSpinStop } from "@/lib/sfx";
import { cn } from "@/lib/utils";

const STEP = 120; // px per reel item (w-[112px] + 8px gap)
const WINNER_INDEX = 46;
const SHAKE_MS = 1300; // the case rattles before it pops open
const SPIN_MS = 5100; // reel scroll duration

type Stage = "preview" | "case" | "reel" | "result";

export interface BlackResult {
  label: string;
  accountSize: number;
  set: CaseType | string;
  claimId?: string;
  reference?: string;
}

interface CaseOpeningDialogProps {
  open: boolean;
  result: FragmentDef | null;
  /** P77 — the BLACK special drop result (a pending prop-account claim) */
  black?: BlackResult | null;
  /** which case is being opened — decides the drop pool and the case skin */
  caseType?: CaseType | string;
  /** custom cases: the drop pool + display name (built-ins use CASES) */
  pool?: FragmentDef[];
  caseName?: string;
  onClose: () => void;
  /** P77 — when provided, the dialog opens on the CS2-style PREVIEW stage
   *  (3D case + "Contains one of the following:" grid, no percentages) and
   *  only calls this to roll when the user presses Open. Legacy callers that
   *  pass a pre-rolled result skip the preview entirely. */
  onConfirm?: () => Promise<{ fragment?: FragmentDef | null; black?: BlackResult | null }>;
}

/** P208 — hex (#rrggbb) → "rgba(r,g,b," prefix helper for conic rays. */
function hexToRgbA(hex: string): string {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},`;
}

function pickFiller(list: FragmentDef[]): FragmentDef {
  const roll = Math.random();
  const rarity = roll < 0.5 ? "common" : roll < 0.78 ? "rare" : roll < 0.91 ? "epic" : roll < 0.98 ? "covert" : "mythic";
  const pool = list.filter((f) => f.rarity === rarity);
  return pool[Math.floor(Math.random() * pool.length)] || list[0];
}

/** P77 — the black pseudo-item rides the reel and the reveal like a fragment. */
function blackAsItem(black: BlackResult): FragmentDef {
  return { id: "__prop_black__", name: black.label, icon: "Crown", rarity: "black", dropPercent: 0 };
}

/**
 * P208 — one-shot particle burst when the case pops: a dozen accent shards
 * fly outward and fade. Transform/opacity only (no layout, no canvas), mounts
 * for a single animation and then sits invisible; skipped entirely under
 * reduced-motion.
 */
function CaseBurst({ accent }: { accent: string }) {
  const shards = useMemo(
    () => Array.from({ length: 12 }, (_, i) => ({
      ang: (i / 12) * Math.PI * 2 + Math.random() * 0.45,
      dist: 58 + Math.random() * 74,
      dur: 0.8 + Math.random() * 0.55,
      sz: 3 + Math.random() * 4,
      delay: Math.random() * 0.12,
    })),
    [],
  );
  const reduced = useReducedMotion();
  if (reduced) return null;
  return (
    <div aria-hidden className="pointer-events-none absolute left-1/2 top-[38%] z-40 h-0 w-0">
      {shards.map((s, i) => (
        <motion.span
          key={i}
          className="absolute rounded-full"
          style={{ width: s.sz, height: s.sz, background: accent, boxShadow: `0 0 9px ${accent}` }}
          initial={{ x: 0, y: 0, opacity: 0.95, scale: 1 }}
          animate={{ x: Math.cos(s.ang) * s.dist, y: Math.sin(s.ang) * s.dist - 34, opacity: 0, scale: 0.35 }}
          transition={{ duration: s.dur, delay: s.delay, ease: "easeOut" }}
        />
      ))}
    </div>
  );
}

/**
 * P331 — the case itself is the PRESERVED 3D RENDER from the ONE shared map
 * (CaseArt.tsx — the same tiles the Rewards/Trader Pass/market surfaces
 * show). object-contain, per-case glow from the map. The pop/shake/idle show
 * and the light beam stay; the lid no longer separates because the render is
 * a single object — the pop tips the whole case toward the viewer instead.
 */
function Case3D({ kind, name, open: popped, shake, size = 1 }: {
  kind: CaseType | string;
  name: string;
  open: boolean;
  shake: boolean;
  size?: number;
}) {
  const asset = case3dAsset(String(kind));
  const accent = asset.glow;
  const w = 208 * size; // stage width px (kept from the cuboid layout)
  const h = 124 * size; // stage height px
  const d = 84 * size; // depth px (kept for the beam/aura geometry)
  const lidH = 32 * size;
  // P208 — reduced-motion users get a still case; everyone else gets the
  // gentle shelf life: a slow rotateY sway layered over the float.
  const reduced = useReducedMotion();
  const idleMotion = reduced
    ? { x: 0, rotateY: -14, rotateX: 0, y: 0 }
    : { x: 0, rotateY: [-14, -8, -14], rotateX: [0, 2.2, 0], y: [0, -3.5, 0] };
  return (
    <div className="relative" style={{ width: w + d, height: h + lidH + 26 * size, perspective: 880 }}>
      {/* P208 — stage-aware aura: idle subtle, activation brighter, open max */}
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{
          width: (w + d) * 1.4, height: (h + lidH) * 1.6,
          background: `radial-gradient(ellipse, ${accent}36, transparent 64%)`,
          filter: "blur(6px)",
          opacity: popped ? 0.95 : shake ? 0.62 : 0.4,
          transition: "opacity 0.5s ease",
        }}
      />
      {/* floor shadow */}
      <div
        className="absolute rounded-[50%]"
        style={{
          left: d * 0.4, right: 0, bottom: -8 * size, height: 26 * size,
          background: "radial-gradient(ellipse at center, rgba(0,0,0,0.55), transparent 68%)",
          transform: "rotateX(72deg)",
        }}
      />
      {/* P172 (owner, item 13) — the opening reads like a REAL case: when the
          lid pops, a light beam pours out of the case mouth (pure CSS, sits
          behind the 3D body), and the case tips toward the viewer */}
      {popped && (
        <div
          aria-hidden
          className="pointer-events-none absolute"
          style={{
            left: d / 2 + w * 0.08, width: w * 0.84, bottom: 6 * size, height: h + lidH + 88 * size,
            background: `linear-gradient(180deg, transparent 0%, ${accent}26 45%, ${accent}aa 100%)`,
            clipPath: "polygon(28% 100%, 72% 100%, 104% 0%, -4% 0%)",
            filter: "blur(7px)",
          }}
        />
      )}
      <motion.div
        className="absolute inset-0"
        style={{ transformStyle: "preserve-3d" }}
        initial={false}
        animate={
          popped
            ? { x: 0, rotateY: -14, rotateX: 7, y: -6 * size }
            : shake
              ? { x: [0, -9, 9, -7, 7, -4, 4, -2, 2, 0], rotateY: [-14, -11, -17, -12, -16, -13, -15, -14] }
              : idleMotion // P208 — gentle floating + a very slow perspective sway
        }
        transition={
          popped
            ? { duration: 0.45, ease: "easeOut" }
            : shake
              ? { duration: 1.3, ease: "easeInOut" }
              : { duration: 7.5, repeat: Infinity, ease: "easeInOut" }
        }
      >
        {/* P331 — the preserved 3D render from the ONE shared map: centered,
            object-contain, glow drop-shadows tinted per case. The motion.div
            above still drives the idle sway / shake / pop choreography. */}
        <img
          src={asset.src}
          alt={`${name} case`}
          draggable={false}
          className="pointer-events-none absolute left-1/2 top-1/2 max-h-full -translate-x-1/2 -translate-y-1/2 object-contain"
          style={{
            width: (w + d) * 0.92,
            filter: `drop-shadow(0 0 ${(16 * size).toFixed(0)}px ${accent}55) drop-shadow(0 0 ${(42 * size).toFixed(0)}px ${accent}2e)`,
          }}
        />
      </motion.div>
    </div>
  );
}

/**
 * CS2-style case opening — pure presentation, the outcome is decided
 * server-side. P77 flow: preview (3D container + "Contains one of the
 * following:" WITHOUT percentages) → Open → the case rattles, pops open,
 * the reel scrolls and lands on the winner (fragment or the BLACK prop
 * account).
 */
export function CaseOpeningDialog({ open, result, black = null, caseType = "inspire", pool, caseName, onClose, onConfirm }: CaseOpeningDialogProps) {
  const { t } = useLanguage();
  const reducedMotion = useReducedMotion();
  const containerRef = useRef<HTMLDivElement>(null);
  const timersRef = useRef<number[]>([]);
  const [stage, setStage] = useState<Stage>(onConfirm ? "preview" : "case");
  const [offset, setOffset] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [rolledBlack, setRolledBlack] = useState<BlackResult | null>(null);
  const [rolledFragment, setRolledFragment] = useState<FragmentDef | null>(null);

  // built-ins come from CASES; owner-made custom cases carry their own pool
  const isBuiltin = caseType === "inspire" || caseType === "gold" || caseType === "trading";
  const caseDef = isBuiltin
    ? CASES[caseType as CaseType]
    : { id: caseType as CaseType, name: caseName || caseType, fragments: pool || [], blackDrop: null };
  const activeBlack = rolledBlack ?? black;
  const activeFragment = rolledFragment ?? result;
  const hasPool = caseDef.fragments.length > 0;

  // the "Contains one of the following" list — fragments + (built-ins) the
  // ★ black prop account card. Percentages are NEVER shown (P77 user request).
  const contains = useMemo(() => {
    if (!hasPool) return [];
    return caseDef.fragments;
  }, [hasPool, caseDef]);

  // the winner as a reelable item — the BLACK drop rides the same show as a
  // pseudo-fragment (never an inventory item). Memoized: a fresh object every
  // render would restart the stage machine on every parent re-render.
  const winnerItem: FragmentDef | null = useMemo(() => {
    if (rolledBlack) return blackAsItem(rolledBlack);
    if (activeFragment) return activeFragment;
    return black ? blackAsItem(black) : null;
  }, [rolledBlack, activeFragment, black]);
  const items = useMemo(() => {
    if (!open || !winnerItem) return [];
    const fillers: FragmentDef[] = Array.from({ length: WINNER_INDEX + 12 }, () => pickFiller(caseDef.fragments.length ? caseDef.fragments : pool || []));
    fillers[WINNER_INDEX] = winnerItem;
    return fillers;
  }, [open, winnerItem, caseDef, pool]);

  // preview → (Open) → rattle → reel → reveal
  useEffect(() => {
    if (!open || !winnerItem) return;
    setStage("case");
    setOffset(null);
    caseRattle();
    timersRef.current = [
      window.setTimeout(() => { setStage("reel"); casePop(); caseSpin(SPIN_MS); }, SHAKE_MS),
      window.setTimeout(() => { setStage("result"); caseReveal(rolledBlack ? "black" : winnerItem.rarity); }, SHAKE_MS + SPIN_MS + 600),
    ];
    return () => { timersRef.current.forEach((tid) => window.clearTimeout(tid)); timersRef.current = []; caseSpinStop(); };
  }, [open, winnerItem, rolledBlack]);

  // reset when the dialog closes
  useEffect(() => {
    if (!open) {
      setStage(onConfirm ? "preview" : "case");
      setRolledBlack(null);
      setRolledFragment(null);
      setOffset(null);
      setConfirming(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const confirmOpen = async () => {
    if (!onConfirm || confirming) return;
    setConfirming(true);
    try {
      const res = await onConfirm();
      setRolledFragment(res.fragment ?? null);
      setRolledBlack(res.black ?? null);
    } catch {
      // the mutation's error toast fires upstream; stay on the preview
    } finally {
      setConfirming(false);
    }
  };

  /** Click-to-skip: jump straight to the reveal (the drop is already decided
   * and credited server-side, skipping only shortens the show). */
  const skipToResult = () => {
    if (!open || !activeFragment || stage === "result") return;
    timersRef.current.forEach((tid) => window.clearTimeout(tid));
    timersRef.current = [];
    caseSpinStop();
    setStage("result");
    caseReveal(activeBlack ? "black" : activeFragment.rarity);
  };

  // kick off the reel scroll once the reel stage mounts
  useEffect(() => {
    if (stage !== "reel") return;
    const width = containerRef.current?.clientWidth || 640;
    const winnerCenter = WINNER_INDEX * STEP + 56;
    const jitter = (Math.random() - 0.5) * 48;
    const target = Math.max(0, winnerCenter - width / 2 + jitter);

    let cancelled = false;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        if (!cancelled) setOffset(target);
      });
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [stage]);

  const meta = RARITY_META[activeBlack ? "black" : (activeFragment?.rarity ?? "common")];

  // P100 — ONE dismissal path for the X close, "Nice!" and "Not now": stop
  // the show's audio (idempotent) and hand the close to the parent. The
  // parent only nulls its result state and refreshes the reward queries —
  // the drop was already credited server-side, so closing never re-claims,
  // re-rolls or undoes anything. Repeated clicks are equally safe.
  const dismissResult = () => {
    caseSpinStop();
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) dismissResult(); }}>
      {/* P184 R2 (owner) — the dialog no longer swallows a phone screen:
          capped width/height with internal scroll */}
      <DialogContent className="glass-panel max-h-[86dvh] w-[calc(100vw-1.5rem)] max-w-[26rem] overflow-y-auto border-border/60 p-4 sm:max-w-3xl sm:p-6">
        <DialogTitle className="sr-only">{t("caseOpeningTitle")}</DialogTitle>

        <AnimatePresence mode="wait">
          {stage === "preview" ? (
            /* ---- P77 PREVIEW — Unlock Container (CS2) ---- */
            <motion.div
              key="preview"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.25 }}
              className="flex w-full min-w-0 flex-col items-center gap-4"
            >
              <div className="text-center">
                <h3 className="text-2xl font-black tracking-wide">Unlock Container</h3>
                <p className="text-sm text-muted-foreground">Unlock <span className="font-semibold text-foreground">{caseDef.name}</span></p>
              </div>
              <div className="flex justify-center py-2">
                <div className="scale-[0.82] sm:scale-100">
                  <Case3D kind={caseType} name={caseDef.name} open={false} shake={false} />
                </div>
              </div>
              <div className="w-full min-w-0">
                <div className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  <span>Contains one of the following:</span>
                  <span className="flex items-center gap-1 text-foreground/70"><Lock className="h-3 w-3" /> odds hidden</span>
                </div>
                <div className="grid max-h-44 grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-5">
                  {contains.map((f) => {
                    const m = RARITY_META[f.rarity];
                    return (
                      <div key={f.id} className="flex h-16 flex-col items-center justify-center gap-0.5 rounded-lg border text-center" style={{ borderColor: `${m.color}55`, background: `linear-gradient(180deg, transparent 40%, ${m.color}22 100%)` }}>
                        <span className="px-1 text-[11px] font-bold leading-tight" style={{ color: m.color === "#1c1f26" ? "#c8d0dc" : m.color }}>{f.name}</span>
                        <span className="text-[8px] font-semibold uppercase tracking-wider text-muted-foreground">{m.label}</span>
                      </div>
                    );
                  })}
                  {isBuiltin && CASES[caseType as CaseType].blackDrop && (
                    <div className="flex h-16 flex-col items-center justify-center gap-0.5 rounded-lg border border-white/25 bg-gradient-to-b from-black/80 via-[#0b0c10] to-black text-center shadow-[0_0_18px_-6px_rgba(230,240,255,0.4)]">
                      <span className="px-1 text-[11px] font-bold leading-tight text-slate-200">★ {CASES[caseType as CaseType].blackDrop.label} ★</span>
                    </div>
                  )}
                </div>
              </div>
              <Button
                onClick={confirmOpen}
                disabled={confirming || !hasPool}
                className="rounded-xl px-8 font-bold tracking-wide"
              >
                {confirming ? "Opening…" : "Open"}
              </Button>
            </motion.div>
          ) : stage !== "result" ? (
            /* ---- OPENING SHOW — rattle + pop + reel ---- */
            <motion.div
              key="opening"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.25 }}
              className="relative flex w-full min-w-0 flex-col items-center gap-4"
            >
              {/* P208 stage 1 — the room darkens a touch while the case works */}
              <div aria-hidden className="pointer-events-none absolute inset-0 -z-10" style={{ background: "radial-gradient(ellipse at 50% 34%, transparent 34%, rgba(0,0,0,0.5) 100%)" }} />
              {/* the case */}
              <div className="relative flex items-end justify-center pt-6">
                {stage !== "case" && (
                  <motion.div
                    initial={{ opacity: 0.95, scale: 0.4 }}
                    animate={{ opacity: 0, scale: 2.6 }}
                    transition={{ duration: 0.7, ease: "easeOut" }}
                    className="absolute bottom-2 h-24 w-44 rounded-full"
                    style={{ background: `radial-gradient(ellipse at center, ${case3dAsset(caseType).glow}8c, transparent 65%)` }}
                  />
                )}
                <Case3D kind={caseType} name={caseDef.name} open={stage !== "case"} shake={true} />
                {/* P208 stage 2 — mechanical pop releases an accent burst
                    (case-accent on purpose: no rarity hint before the reel lands) */}
                {stage !== "case" && <CaseBurst accent={case3dAsset(caseType).glow} />}
              </div>

              {/* fragments dropping from the case */}
              {stage === "reel" ? (
                <motion.div
                  initial={{ opacity: 0, y: -34, scale: 0.94 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 0.4, ease: "easeOut" }}
                  className="w-full min-w-0 cursor-pointer select-none"
                  onClick={skipToResult}
                  title="Click to skip"
                >
                  <div className="relative">
                    <div
                      className="pointer-events-none absolute left-1/2 top-0 z-20 h-full w-0.5 -translate-x-1/2"
                      style={{ background: `linear-gradient(180deg, transparent, ${activeBlack ? "#a8b3c4" : meta.color}, transparent)`, boxShadow: `0 0 12px 2px ${activeBlack ? "#a8b3c488" : meta.color + "88"}` }}
                    />
                    <div ref={containerRef} className="case-reel overflow-hidden py-3">
                      <div
                        className="flex gap-2"
                        style={{
                          transform: offset === null ? "translateX(0px)" : `translateX(-${offset}px)`,
                          transition: offset === null ? "none" : `transform ${SPIN_MS}ms cubic-bezier(0.12, 0.75, 0.12, 1)`,
                        }}
                      >
                        {items.map((item, index) => {
                          const itemMeta = RARITY_META[item.rarity];
                          const isBlack = item.rarity === "black";
                          return (
                            <div
                              key={index}
                              className={cn(
                                "flex h-24 w-28 shrink-0 flex-col items-center justify-center gap-1 rounded-xl border px-1 text-center",
                                isBlack && "border-white/30 bg-gradient-to-b from-black via-[#0b0c10] to-black shadow-[0_0_16px_-4px_rgba(230,240,255,0.5)]",
                              )}
                              style={isBlack ? undefined : { borderColor: `${itemMeta.color}66`, background: `linear-gradient(180deg, transparent 30%, ${itemMeta.color}2e 100%)` }}
                            >
                              <span className="text-sm font-bold" style={{ color: isBlack ? "#dfe6ef" : itemMeta.color }}>
                                {item.name}
                              </span>
                              {/* P78 user request — the special drop's name already
                                  reads "… Prop Account"; no second copy underneath */}
                              <span className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                                {isBlack ? "" : itemMeta.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    <p className="text-center text-xs text-muted-foreground">{t("caseOpeningSpinning")}</p>
                  </div>
                </motion.div>
              ) : (
                <p className="text-center text-xs text-muted-foreground">{t("openingCase")}</p>
              )}
            </motion.div>
          ) : (
            /* ---- RESULT ---- */
            <motion.div
              key="result"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.35, ease: "easeOut" }}
              className="relative flex flex-col items-center gap-4 py-2"
            >
              <div className="absolute inset-0 pointer-events-none" style={{ background: activeBlack
                ? "radial-gradient(ellipse at 50% 30%, rgba(120,135,160,0.14), transparent 60%)"
                : `radial-gradient(ellipse at 50% 30%, ${meta.color}2e, transparent 60%)` }} />
              {/* P208 stage 4 — rarity-appropriate reveal light: slow silver
                  rays for the BLACK prop drop, colored rays for Covert, and
                  for Mythic a counter-rotating second disc + a one-shot pulse
                  ring. Reduced-motion users get a static faint disc. */}
              {(() => {
                const showRays = activeBlack || activeFragment?.rarity === "mythic" || activeFragment?.rarity === "covert";
                if (!showRays) return null;
                const c = activeBlack ? "rgba(200,212,228," : hexToRgbA(meta.color);
                const disc = (opacity: number, dur: number, dir: number) => (
                  <motion.div
                    aria-hidden
                    className="pointer-events-none absolute h-80 w-80 rounded-full"
                    style={{
                      left: "50%", top: "46%", marginLeft: -160, marginTop: -160,
                      background: `conic-gradient(${c}0) 0deg, ${c}0.42) 42deg, ${c}0) 84deg, ${c}0) 200deg, ${c}0.3) 242deg, ${c}0) 284deg)`,
                      filter: "blur(4px)", opacity,
                    }}
                    animate={reducedMotion ? undefined : { rotate: dir * 360 }}
                    transition={{ duration: dur, repeat: Infinity, ease: "linear" }}
                  />
                );
                return (
                  <>
                    {disc(0.45, 24, 1)}
                    {!activeBlack && activeFragment?.rarity === "mythic" && (
                      <>
                        {disc(0.32, 32, -1)}
                        <motion.div
                          aria-hidden
                          className="pointer-events-none absolute h-80 w-80 rounded-full border-2"
                          style={{ left: "50%", top: "46%", marginLeft: -160, marginTop: -160, borderColor: meta.color }}
                          initial={{ opacity: 0.8, scale: 0.55 }}
                          animate={reducedMotion ? undefined : { opacity: 0, scale: 1.35 }}
                          transition={{ duration: 1.1, ease: "easeOut" }}
                        />
                      </>
                    )}
                  </>
                );
              })()}
              {(activeBlack || activeFragment?.rarity === "mythic") && (
                <p className="flex items-center gap-2 text-lg font-bold tracking-widest" style={{ color: activeBlack ? "#dfe6ef" : meta.color }}>
                  <Sparkles className="h-5 w-5" /> {activeBlack ? "PROP ACCOUNT" : t("mythicDrop")} <Sparkles className="h-5 w-5" />
                </p>
              )}
              {activeBlack ? (
                /* the BLACK card — a pending prop-account claim, not a fragment */
                <div className="relative z-10 flex h-56 w-64 flex-col items-center justify-center gap-2 rounded-2xl border border-white/25 bg-gradient-to-b from-black via-[#0b0c10] to-black shadow-[0_0_44px_-8px_rgba(230,240,255,0.55)]">
                  <span className="text-3xl font-black tracking-[0.3em] text-slate-200">★ ★ ★</span>
                  <span className="px-3 text-center text-lg font-bold text-slate-100">{activeBlack.label}</span>
                  <span className="mt-1 px-4 text-center text-[11px] text-muted-foreground">
                    A pending prop-account claim has been deposited — check your Wallet claims.
                  </span>
                  {activeBlack.reference && <span className="text-[9px] text-muted-foreground/70">Ref {activeBlack.reference}</span>}
                </div>
              ) : activeFragment ? (
                <div className="relative z-10 w-44">
                  <FragmentCard fragmentId={activeFragment.id} highlight className="shadow-2xl" />
                </div>
              ) : null}
              <div className="relative z-10 flex flex-col items-center gap-2">
                <p className="text-sm text-muted-foreground">{activeBlack ? "Prop account deposited" : t("fragmentCollected")}</p>
                <div className="flex items-center gap-2">
                  <Button onClick={dismissResult} className="rounded-xl font-semibold" style={{ backgroundColor: activeBlack ? "rgba(200,210,225,0.14)" : `${meta.color}26`, color: activeBlack ? "#dfe6ef" : meta.color, border: `1px solid ${activeBlack ? "rgba(230,240,255,0.4)" : meta.color + "55"}` }}>
                    {activeBlack ? "Collect" : t("addToCollection")}
                  </Button>
                  <Button variant="ghost" onClick={dismissResult} className="rounded-xl text-muted-foreground">
                    {t("notNow")}
                  </Button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </DialogContent>
    </Dialog>
  );
}
