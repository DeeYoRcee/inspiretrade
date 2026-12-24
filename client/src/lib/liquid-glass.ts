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

/** P224 (owner) — PREMIUM LIQUID GLASS upgrade. The material reads as real
 *  glass, not an opaque dark pill: a translucent dark fill over a strong
 *  saturating blur, a hairline top-lit border, layered inner highlights
 *  (top light seam + bottom bounce), a soft deep outer shadow and a faint
 *  ambient one. ONE static backdrop-filter per surface — never animated. */
export const GLASS_PILL_CLASS =
  "relative overflow-hidden rounded-full border border-white/[0.14] bg-white/[0.045] backdrop-blur-[22px] backdrop-saturate-150 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),inset_0_-1px_0_rgba(255,255,255,0.06),inset_0_0_0_1px_rgba(255,255,255,0.03),0_16px_40px_-16px_rgba(0,0,0,0.85),0_4px_16px_-8px_rgba(0,0,0,0.5)]";

/** The vertical glass shading painted over the pill (single static gradient). */
export const GLASS_SURFACE_IMAGE =
  "linear-gradient(180deg, rgba(255,255,255,0.12), rgba(255,255,255,0.03) 38%, rgba(255,255,255,0.01) 62%, rgba(0,0,0,0.18))";

/** P224 — the specular REFLECTION layer rendered as a child overlay of every
 *  glass surface: a vertical shading sweep + two static diagonal light
 *  streaks that visually refract the background behind the bar. Pure CSS
 *  gradients, GPU-cheap, never animated. */
export const GLASS_SHEEN_CLASS =
  "pointer-events-none absolute inset-0 -z-10 rounded-[inherit] bg-[linear-gradient(180deg,rgba(255,255,255,0.12),rgba(255,255,255,0.03)_38%,rgba(255,255,255,0.01)_62%,rgba(0,0,0,0.18)),linear-gradient(115deg,transparent_12%,rgba(255,255,255,0.075)_20%,transparent_30%),linear-gradient(115deg,transparent_58%,rgba(255,255,255,0.05)_66%,transparent_76%)]";

/** Hover raise for glass items (desktop). */
export const GLASS_ITEM_HOVER = "hover:bg-white/[0.06]";
