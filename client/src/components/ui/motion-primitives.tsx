/**
 * motion-primitives — PHASE 160 reusable interaction components.
 *
 * AnimatedNumber  — interruptible numeric tween (spring retarget, Intl
 *                   formatting preserved, negatives supported). DISPLAY ONLY:
 *                   it never touches the underlying financial data (PART 2 #3).
 * SubmitStateIcon — loading → success → error icon morph driven by REAL
 *                   mutation state; never fakes success (PART 2 #8).
 * MagneticButton  — subtle cursor attraction on desktop pointers only;
 *                   clicks and keyboard activation are never intercepted
 *                   (PART 2 #5).
 * Expandable      — smooth height/content reveal (PART 2 #4) with reduced-
 *                   motion fallback.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "framer-motion";
import { Check, Loader2, X } from "lucide-react";
import { MOTION_DUR, MOTION_EASE, MOTION_SPRING_SOFT, useFinePointer } from "@/lib/motion";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------- number

interface AnimatedNumberProps {
  value: number;
  /** Intl.NumberFormat options — formatting is preserved exactly. */
  format?: Intl.NumberFormatOptions;
  prefix?: string;
  suffix?: string;
  className?: string;
  /** seconds; keep short so financial info is never delayed */
  duration?: number;
}

export function AnimatedNumber({ value, format, prefix = "", suffix = "", className, duration = 0.45, nearTarget = false }: AnimatedNumberProps & { nearTarget?: boolean }) {
  const reduced = useReducedMotion() ?? false;
  // P253 (owner) — MOUNT starts the roll-up from 0 (previously the motion
  // value initialized AT the target, so the first tween had zero distance
  // and the counters appeared without any count-up animation). Later value
  // changes still retarget from the current position (P160 #12 preserved).
  const mv = useMotionValue(reduced ? value : 0);
  const [display, setDisplay] = useState(() => fmt(reduced ? value : 0));
  /* P257 — near-target mode: the counter starts at ~95% of the REAL value and
     smoothly finishes the last 5% (900-1300ms, ease-out), once per mount.
     Zero stays zero (no artificial animation); later live updates retarget. */
  const nearStartedRef = useRef(false);
  const nearDurRef = useRef(duration);
  const fmtRef = useRef(format);
  fmtRef.current = format;

  function fmt(v: number): string {
    try {
      return new Intl.NumberFormat("en-US", fmtRef.current ?? {}).format(v);
    } catch {
      return String(v);
    }
  }

  useEffect(() => {
    // P160 #12 — interruptible: each new value RETARGETS the running tween
    // instead of queueing; reduced motion jumps straight to the target.
    if (reduced) {
      mv.set(value);
      setDisplay(fmt(value));
      return;
    }
    let from = value;
    let dur = duration;
    if (nearTarget && !nearStartedRef.current && value !== 0 && Number.isFinite(value)) {
      nearStartedRef.current = true;
      from = value * 0.95;
      dur = 1.1;
      nearDurRef.current = dur;
      mv.set(from);
    }
    const controls = animate(mv, value, {
      duration: dur,
      ease: MOTION_EASE.out,
      onUpdate: (v) => setDisplay(fmt(v)),
    });
    return () => controls.stop();
  }, [value, reduced, duration, nearTarget, mv]);

  return (
    <span className={cn("tabular-nums", className)}>
      {prefix}
      {display}
      {suffix}
    </span>
  );
}

// ---------------------------------------------------------------- submit state

export type SubmitState = "idle" | "loading" | "success" | "error";

/**
 * The button's leading icon morphs between idle/loading/success/error.
 * `success`/`error` MUST come from an actual server result (mutation
 * isSuccess/isError) — a fake success state is never rendered.
 */
export function SubmitStateIcon({ state, idleIcon, className }: { state: SubmitState; idleIcon: ReactNode | null; className?: string }) {
  if (state === "idle" && !idleIcon) return null;
  return (
    <motion.span
      className={cn("inline-flex h-4 w-4 items-center justify-center", className)}
      animate={{ scale: state === "idle" ? 1 : 1.08, rotate: state === "error" ? [0, -8, 8, 0] : 0 }}
      transition={{ duration: MOTION_DUR.base, ease: MOTION_EASE.out }}
    >
      {state === "loading" ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
      ) : state === "success" ? (
        <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={MOTION_SPRING_SOFT}>
          <Check className="h-4 w-4" aria-hidden />
        </motion.span>
      ) : state === "error" ? (
        <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={MOTION_SPRING_SOFT}>
          <X className="h-4 w-4" aria-hidden />
        </motion.span>
      ) : (
        idleIcon
      )}
    </motion.span>
  );
}

// ---------------------------------------------------------------- magnetic

/**
 * Subtle magnetic hover (≤6px pull, spring return). Desktop pointers only —
 * the effect never renders on touch devices, and it never blocks clicks or
 * keyboard activation (pointer-only listeners).
 */
export function MagneticButton({ children, className, strength = 6 }: { children: ReactNode; className?: string; strength?: number }) {
  const fine = useFinePointer();
  const reduced = useReducedMotion() ?? false;
  const ref = useRef<HTMLSpanElement>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rx = useTransform(x, (v) => v * 0.4);
  const ry = useTransform(y, (v) => v * 0.4);

  if (!fine || reduced) return <span className={className}>{children}</span>;

  return (
    <motion.span
      ref={ref}
      className={cn("inline-block will-change-transform", className)}
      style={{ x, y }}
      onPointerMove={(e) => {
        const el = ref.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        const dx = e.clientX - (r.left + r.width / 2);
        const dy = e.clientY - (r.top + r.height / 2);
        x.set(Math.max(-strength, Math.min(strength, dx * 0.25)));
        y.set(Math.max(-strength, Math.min(strength, dy * 0.3)));
      }}
      onPointerLeave={() => {
        // smooth spring back to the resting position
        void animate(x, 0, MOTION_SPRING_SOFT);
        void animate(y, 0, MOTION_SPRING_SOFT);
      }}
    >
      {children}
    </motion.span>
  );
}

// ---------------------------------------------------------------- expandable

/** Smooth height auto-reveal (PART 2 #4). Quick open/close stays responsive. */
export function Expandable({ open, children, className }: { open: boolean; children: ReactNode; className?: string }) {
  const reduced = useReducedMotion() ?? false;
  if (reduced) {
    return open ? <div className={className}>{children}</div> : null;
  }
  return (
    <motion.div
      className={cn("overflow-hidden", className)}
      initial={false}
      animate={{ height: open ? "auto" : 0, opacity: open ? 1 : 0 }}
      transition={MOTION_SPRING_SOFT}
      style={{ display: open ? undefined : "none" }}
    >
      {children}
    </motion.div>
  );
}

/** Chevron that morphs between collapsed/expanded (PART 2 #7). */
export function MorphChevron({ open, className }: { open: boolean; className?: string }) {
  return (
    <motion.span
      className={cn("inline-flex", className)}
      animate={{ rotate: open ? 180 : 0 }}
      transition={{ duration: MOTION_DUR.base, ease: MOTION_EASE.out }}
      aria-hidden
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4">
        <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </motion.span>
  );
}
