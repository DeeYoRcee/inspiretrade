/**
 * P165 — SHARED LIQUID GLASS design language.
 *
 * One source of truth for the two navigation systems (desktop top navbar,
 * mobile bottom tab bar): the spring that moves the active indicator, the
 * glass surface recipe and the highlight layers. Both systems stay
 * independently optimized for their screen size, but read the SAME tokens so
 * timing, easing and depth feel identical.
 *
 * Performance contract (owner requirement):
 * - exactly ONE static backdrop-filter per surface (never animated);
 * - the indicator moves as a single GPU transform (framer layoutId) —
 *   springs are naturally interruptible, so rapid tab switching retargets
 *   instead of queuing;
 * - no continuously animated backgrounds; highlights are static gradients.
 */
import type { Transition } from "framer-motion";

/** Indicator movement: snappy (~300ms settle), interruptible, retarget-safe. */
export const LIQUID_SPRING: Transition = { type: "spring", stiffness: 460, damping: 34, mass: 0.8 };

/** Softer spring for icon/label micro-motion. */
export const LIQUID_SPRING_SOFT: Transition = { type: "spring", stiffness: 400, damping: 26 };

/** The glass surface recipe — one static blur layer, hairline border, soft depth. */
export const GLASS_PILL_CLASS =
  "relative overflow-hidden rounded-full border border-white/10 bg-black/40 backdrop-blur-[18px] shadow-[0_12px_32px_-14px_rgba(0,0,0,0.75)]";

/** The vertical glass shading painted over the pill (single static gradient). */
export const GLASS_SURFACE_IMAGE =
  "linear-gradient(180deg, rgba(255,255,255,0.10), rgba(255,255,255,0.02) 42%, rgba(0,0,0,0.16))";

/** Hover raise for glass items (desktop). */
export const GLASS_ITEM_HOVER = "hover:bg-white/[0.06]";
