import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { CASES, RARITY_META, type CaseType, type FragmentDef } from "@shared/fragments";
import { FragmentCard } from "./FragmentCard";
import { Gem, Sparkles, Crown, Lock, TrendingUp } from "lucide-react";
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

/** P313 — per-case REAL materials for the 3D container: each case now has
 *  its own metal (graphite+emerald / full gold / graphite+brushed silver),
 *  its own panel and ring — the case the user inspects in the preview is the
 *  same physical object the CaseArt tiles show on the Rewards page. */
const grain = (over: string) =>
  `repeating-linear-gradient(180deg, rgba(255,255,255,0.05) 0 1px, rgba(0,0,0,0.07) 1px 3px), ${over}`;

const CASE_SKIN: Record<CaseType, {
  border: string; glow: string; iconTint: string; badge: string; lid: string; body: string;
  metal: (dark: boolean) => string; panelBg: string; ringA: string; ringB: string;
}> = {
  inspire: {
    border: "border-emerald-500/50",
    glow: "rgba(52,211,153,0.75)",
    iconTint: "text-emerald-300",
    badge: "text-emerald-200/90",
    lid: "border-emerald-500/50 bg-gradient-to-b from-emerald-400/45 to-emerald-500/10",
    body: "from-emerald-500/25 via-emerald-500/10",
    metal: (dark) => grain(dark
      ? "linear-gradient(180deg, #1b2126 0%, #12171b 52%, #0a0d10 100%)"
      : "linear-gradient(180deg, #2b323a 0%, #1b2127 52%, #10141a 100%)"),
    panelBg: "radial-gradient(ellipse at 50% 40%, rgba(4,20,14,0.85), rgba(2,8,6,0.92) 75%)",
    ringA: "#3f4a55", ringB: "#1a2026",
  },
  gold: {
    border: "border-amber-500/60",
    glow: "rgba(245,158,11,0.75)",
    iconTint: "text-amber-300",
    badge: "text-amber-200/90",
    lid: "border-amber-400/60 bg-gradient-to-b from-amber-300/60 to-amber-600/15",
    body: "from-amber-500/35 via-amber-600/12",
    metal: (dark) => grain(dark
      ? "linear-gradient(180deg, #b98c2a 0%, #8a641a 52%, #563c0c 100%)"
      : "linear-gradient(180deg, #f0cd7c 0%, #cb9c34 52%, #8a6018 100%)"),
    panelBg: "radial-gradient(ellipse at 50% 40%, rgba(28,16,4,0.9), rgba(12,7,2,0.94) 75%)",
    ringA: "#ffe9a8", ringB: "#7d5510",
  },
  trading: {
    border: "border-emerald-500/60",
    glow: "rgba(16,185,129,0.7)",
    iconTint: "text-emerald-300",
    badge: "text-emerald-200/90",
    lid: "border-emerald-500/60 bg-gradient-to-b from-emerald-400/50 to-emerald-500/10",
    body: "from-emerald-500/25 via-emerald-600/10",
    metal: (dark) => grain(dark
      ? "linear-gradient(180deg, #20262f 0%, #161b22 52%, #0c0f14 100%)"
      : "linear-gradient(180deg, #3d4553 0%, #29303c 52%, #171c24 100%)"),
    panelBg: "radial-gradient(ellipse at 50% 40%, rgba(3,10,8,0.85), rgba(4,7,10,0.92) 75%)",
    ringA: "#c9d3e0", ringB: "#2a323d",
  },
};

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
 * P77 — the CS2-style 3D container, rebuilt to read like a REAL metal case:
 * brushed-steel faces, a recessed front panel with corner brackets and
 * rivets, twin latch plates with screws, a hasp lock on the lid, a metal
 * emblem ring and per-case accents (pure CSS 3D — no assets). One component
 * drives BOTH the preview ("Unlock Container") and the opening show, so the
 * case the user inspects is the case that opens.
 */
function Case3D({ skin, kind, name, open: popped, shake, size = 1 }: {
  skin: { border: string; lid: string; body: string; glow: string; iconTint: string; badge: string; metal: (dark: boolean) => string; panelBg: string; ringA: string; ringB: string };
  kind: CaseType | string;
  name: string;
  open: boolean;
  shake: boolean;
  size?: number;
}) {
  const w = 208 * size; // front face width px
  const h = 124 * size; // front face height px
  const d = 84 * size; // depth px
  const lidH = 32 * size;
  const accent = skin.glow;
  const Emblem = kind === "gold" ? Crown : kind === "trading" ? TrendingUp : Gem;
  // P208 — reduced-motion users get a still case; everyone else gets the
  // gentle shelf life: a slow rotateY sway layered over the float.
  const reduced = useReducedMotion();
  const idleMotion = reduced
    ? { x: 0, rotateY: -14, rotateX: 0, y: 0 }
    : { x: 0, rotateY: [-14, -8, -14], rotateX: [0, 2.2, 0], y: [0, -3.5, 0] };
  // P313 — per-case metal (was one shared steel ramp for every case)
  const steel = skin.metal;
  const Rivet = ({ className, style }: { className?: string; style?: React.CSSProperties }) => (
    <span className={cn("absolute h-1.5 w-1.5 rounded-full", className)} style={{ background: "radial-gradient(circle at 35% 30%, #8a93a5, #3a4150 65%, #161a22)", boxShadow: "0 1px 1px rgba(0,0,0,0.6)", ...style }} />
  );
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
        {/* LID — metal cap with a center hasp; pops up and tilts on open */}
        <motion.div
          className="absolute rounded-t-xl"
          style={{
            width: w, height: lidH, left: d / 2,
            transformStyle: "preserve-3d",
            transformOrigin: "bottom center",
            zIndex: 30,
            boxShadow: `0 0 26px -4px ${accent}`,
          }}
          initial={false}
          animate={popped
            ? { rotateX: -104, y: -14 * size, opacity: 0.9 }
            : { rotateX: 0, y: 0, opacity: 1 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
        >
          <div className="absolute inset-0 overflow-hidden rounded-t-xl" style={{ background: steel(false), boxShadow: `inset 0 1px 0 rgba(255,255,255,0.16), inset 0 -2px 0 ${accent}55` }}>
            {/* accent stripe along the lid */}
            <div className="absolute left-3 right-3 top-1.5 h-[3px] rounded-full" style={{ background: `linear-gradient(90deg, transparent, ${accent}, transparent)`, opacity: 0.8 }} />
            {/* hasp lock — a real clasp with a keyhole; P208: it flips open
                on its top hinge a beat before the lid rises */}
            <motion.div
              className="absolute left-1/2 top-1/2 h-[62%] w-9 rounded-b-md rounded-t-sm border border-black/60"
              style={{ background: steel(true), boxShadow: "0 2px 4px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.14)", transformOrigin: "top center" }}
              initial={false}
              animate={popped ? { rotateX: -80, x: "-50%", y: "-50%", opacity: 0 } : { rotateX: 0, x: "-50%", y: "-50%", opacity: 1 }}
              transition={{ duration: 0.28, ease: "easeOut" }}
            >
              <span className="absolute left-1/2 top-[58%] h-2 w-2 -translate-x-1/2 rounded-full border border-black/70 bg-[#0c0f15]" />
              <Rivet className="left-0.5 top-0.5" />
              <Rivet className="right-0.5 top-0.5" />
            </motion.div>
            {/* lid corner screws */}
            <Rivet className="left-1.5 bottom-1" />
            <Rivet className="right-1.5 bottom-1" />
          </div>
          {/* lid front edge (depth) */}
          <div className="absolute left-0 right-0 top-full origin-top"
            style={{ height: d * 0.42, transform: "rotateX(-88deg)", transformOrigin: "top center", background: steel(true), boxShadow: `inset 0 -2px 0 ${accent}44` }} />
        </motion.div>

        {/* BODY — front face: brushed steel with a recessed emblem panel */}
        <div
          className="absolute rounded-b-xl rounded-t-md border border-black/60"
          style={{ width: w, height: h, left: d / 2, top: lidH, transform: `translateZ(${d / 2}px)`, zIndex: 20, background: steel(false), boxShadow: `inset 0 2px 0 rgba(255,255,255,0.12), inset 0 -2px 0 rgba(0,0,0,0.5), 0 10px 26px -8px rgba(0,0,0,0.7)` }}
        >
          {/* accent seam under the lid */}
          <div className="absolute left-0 right-0 top-0 h-[3px]" style={{ background: `linear-gradient(90deg, transparent, ${accent}aa 30%, ${accent}aa 70%, transparent)` }} />
          {/* recessed panel — per-case interior */}
          <div className="absolute left-3 right-3 top-4 bottom-7 rounded-lg" style={{ background: skin.panelBg, boxShadow: "inset 0 2px 8px rgba(0,0,0,0.65), inset 0 -1px 0 rgba(255,255,255,0.08)", border: `1px solid ${accent}2e` }}>
            {/* metal emblem ring + icon */}
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full p-[3px]" style={{ background: `conic-gradient(from 210deg, ${skin.ringA}, ${skin.ringB} 25%, ${skin.ringA} 50%, ${skin.ringB} 75%, ${skin.ringA})`, boxShadow: `0 0 16px -3px ${accent}` }}>
              <div className="flex items-center justify-center rounded-full border border-black/50" style={{ width: h * 0.42, height: h * 0.42, background: "radial-gradient(circle at 38% 30%, #2e3542, #14181f 70%)", boxShadow: `inset 0 0 12px ${accent}33` }}>
                <Emblem className={cn("h-[46%] w-[46%]", skin.iconTint)} style={{ filter: `drop-shadow(0 0 6px ${accent})` }} />
              </div>
            </div>
            {/* corner brackets */}
            <span className="absolute left-1 top-1 h-3.5 w-3.5 rounded-tl border-l-2 border-t-2" style={{ borderColor: `${accent}66` }} />
            <span className="absolute right-1 top-1 h-3.5 w-3.5 rounded-tr border-r-2 border-t-2" style={{ borderColor: `${accent}66` }} />
            <span className="absolute bottom-1 left-1 h-3.5 w-3.5 rounded-bl border-b-2 border-l-2" style={{ borderColor: `${accent}66` }} />
            <span className="absolute bottom-1 right-1 h-3.5 w-3.5 rounded-br border-b-2 border-r-2" style={{ borderColor: `${accent}66` }} />
            {/* panel rivets */}
            <Rivet className="left-2 top-2" />
            <Rivet className="right-2 top-2" />
            <Rivet className="bottom-2 left-2" />
            <Rivet className="bottom-2 right-2" />
          </div>
          {/* P210 (owner) — hinge knuckles live on the BODY top edge (the real
              hinge line): they no longer fly away with the opening lid */}
          {[-0.24, 0.24].map((f) => (
            <span
              key={f}
              className="absolute h-3 w-5 rounded-b-sm border border-black/60"
              style={{ left: `calc(${50 + f * 100}% - 10px)`, top: -6, background: steel(true), boxShadow: "inset 0 1px 0 rgba(255,255,255,0.14)" }}
            >
              <Rivet className="left-1 top-0.5" />
              <Rivet className="right-1 top-0.5" />
            </span>
          ))}
          {/* latch plates, left + right */}
          <div className="absolute -left-0.5 top-3 h-6 w-3.5 rounded-l border border-black/60" style={{ background: steel(true), boxShadow: "inset 0 1px 0 rgba(255,255,255,0.12)" }}>
            <Rivet className="left-0.5 top-1" />
            <Rivet className="left-0.5 bottom-1" />
          </div>
          <div className="absolute -right-0.5 top-3 h-6 w-3.5 rounded-r border border-black/60" style={{ background: steel(true), boxShadow: "inset 0 1px 0 rgba(255,255,255,0.12)" }}>
            <Rivet className="right-0.5 top-1" />
            <Rivet className="right-0.5 bottom-1" />
          </div>
          {/* engraved name plate */}
          <span className="absolute bottom-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded border border-black/50 px-2 text-[8px] font-black uppercase tracking-[0.28em]" style={{ color: "inherit", background: "rgba(0,0,0,0.45)", boxShadow: "inset 0 1px 2px rgba(0,0,0,0.7), 0 1px 0 rgba(255,255,255,0.06)" }}>
            <span className={cn(skin.badge)}>{name}</span>
          </span>
        </div>

        {/* BODY — right side face: a true cuboid wall, hinged on the front
            face's right edge and swung 90° into depth (P210 (owner) — the old
            rotateY(64°)/right:0 hack rendered as slabs floating away) */}
        <div
          className="absolute rounded-r-md border border-black/60"
          style={{
            width: d, height: h, top: lidH, left: d / 2 + w - d,
            transform: `translateZ(${d / 2}px) rotateY(-90deg)`,
            transformOrigin: "right center",
            zIndex: 10,
            background: steel(true),
            filter: "brightness(0.8)",
            boxShadow: "inset -6px 0 12px rgba(0,0,0,0.45)",
          }}
        >
          {/* vent grooves */}
          <div className="absolute left-2 top-1/2 h-1/2 w-2/3 -translate-y-1/2 space-y-1.5">
            {[0, 1, 2, 3].map((i) => <div key={i} className="h-0.5 rounded-full bg-white/10" />)}
          </div>
        </div>

        {/* BODY — left side face (mostly hidden, closes the silhouette) */}
        <div
          className="absolute rounded-l-md border border-black/60"
          style={{
            width: d * 0.9, height: h, top: lidH, left: d / 2,
            transform: `translateZ(${d / 2}px) rotateY(90deg)`,
            transformOrigin: "left center",
            zIndex: 5,
            background: steel(true),
            filter: "brightness(0.65)",
          }}
        />

        {/* BODY — top face (visible under the open lid) */}
        <div
          className="absolute border border-black/60"
          style={{
            width: w, height: d * 0.92, left: d / 2, top: lidH,
            transform: `rotateX(90deg) translateZ(0px) translateY(-${d * 0.46}px)`,
            transformOrigin: "center",
            zIndex: 8,
            background: popped ? `radial-gradient(ellipse at 50% 32%, ${accent}59, rgba(8,10,14,0.92) 72%)` : steel(false),
            filter: popped ? "none" : "brightness(0.85)",
            boxShadow: popped ? `0 0 34px -6px ${accent}` : undefined,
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
  const skin = CASE_SKIN[caseType as CaseType] ?? CASE_SKIN.inspire;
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
                  <Case3D skin={skin} kind={caseType} name={caseDef.name} open={false} shake={false} />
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
                    style={{ background: `radial-gradient(ellipse at center, ${skin.glow.replace("hsl(var(--primary))", "hsl(var(--primary)/0.55)")}, transparent 65%)` }}
                  />
                )}
                <Case3D skin={skin} kind={caseType} name={caseDef.name} open={stage !== "case"} shake={true} />
                {/* P208 stage 2 — mechanical pop releases an accent burst
                    (case-accent on purpose: no rarity hint before the reel lands) */}
                {stage !== "case" && <CaseBurst accent={skin.glow} />}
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
