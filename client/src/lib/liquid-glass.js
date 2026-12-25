/** Indicator movement: snappy (~300ms settle), interruptible, retarget-safe. */
export const LIQUID_SPRING = { type: "spring", stiffness: 460, damping: 34, mass: 0.8 };
/** Softer spring for icon/label micro-motion. */
export const LIQUID_SPRING_SOFT = { type: "spring", stiffness: 400, damping: 26 };
/** The glass surface recipe — one static blur layer, hairline border, soft depth. */
export const GLASS_PILL_CLASS = "relative overflow-hidden rounded-full border border-white/10 bg-black/40 backdrop-blur-[18px] shadow-[0_12px_32px_-14px_rgba(0,0,0,0.75)]";
/** The vertical glass shading painted over the pill (single static gradient). */
export const GLASS_SURFACE_IMAGE = "linear-gradient(180deg, rgba(255,255,255,0.10), rgba(255,255,255,0.02) 42%, rgba(0,0,0,0.16))";
/** Hover raise for glass items (desktop). */
export const GLASS_ITEM_HOVER = "hover:bg-white/[0.06]";
