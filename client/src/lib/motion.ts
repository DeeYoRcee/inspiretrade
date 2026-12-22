/**
 * motion — PHASE 160 animation design system tokens + shared helpers.
 *
 * One vocabulary for the whole app: durations, easing curves and the default
 * spring. Everything is transform/opacity-first (GPU-composited, no layout
 * thrash), interruptible by design (springs retarget; nothing queues), and
 * reduced-motion is always respected by callers via framer-motion's
 * useReducedMotion(). No new animation dependency — framer-motion 11 is the
 * single system (PART 1).
 */
import { useEffect, useState } from "react";

export const MOTION_DUR = {
  /** micro feedback (press, icon swaps) */
  fast: 0.15,
  /** standard UI motion (cards, indicators) */
  base: 0.24,
  /** larger reveals (dialogs, expanding cards) */
  slow: 0.38,
} as const;

export const MOTION_EASE = {
  /** iOS-like ease-out — default for enters */
  out: [0.22, 1, 0.36, 1] as const,
  /** symmetric — for moves that also exit */
  inOut: [0.4, 0, 0.2, 1] as const,
} as const;

/** The default interruptible spring: retargets instantly, never queues. */
export const MOTION_SPRING = { type: "spring", stiffness: 380, damping: 30, mass: 0.9 } as const;

/** Softer spring for large surfaces (expanding cards). */
export const MOTION_SPRING_SOFT = { type: "spring", stiffness: 260, damping: 28, mass: 1 } as const;

/**
 * True when the device has a precise pointer AND supports hover — gates every
 * mouse-dependent effect (magnetic buttons, cursor spotlight) off on touch
 * devices (PART 5). Listener is cleaned up on unmount.
 */
export function useFinePointer(): boolean {
  const [fine, setFine] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
    const update = () => setFine(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return fine;
}

/**
 * Cursor-follow spotlight: sets --mx/--my CSS variables on the element so a
 * single radial-gradient overlay can track the cursor. Uses ONE passive
 * listener per mounted card, no re-renders, and is desktop-only by caller.
 */
export function spotlightHandlers() {
  return {
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const el = e.currentTarget;
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${e.clientX - r.left}px`);
      el.style.setProperty("--my", `${e.clientY - r.top}px`);
    },
    onPointerLeave: (e: React.PointerEvent<HTMLElement>) => {
      e.currentTarget.style.removeProperty("--mx");
      e.currentTarget.style.removeProperty("--my");
    },
  };
}

/** The shared spotlight overlay class — cheap radial gradient, no blur. */
export const SPOTLIGHT_CLASS =
  "pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 hover:opacity-100 [background:radial-gradient(320px_circle_at_var(--mx,50%)_var(--my,50%),rgba(120,140,255,0.10),transparent_65%)] group-hover:opacity-100";
