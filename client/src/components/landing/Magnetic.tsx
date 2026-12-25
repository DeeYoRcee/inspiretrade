/**
 * P239 (owner §5) — premium magnetic hover for the landing header buttons.
 *
 * Effect: the button drifts a few pixels TOWARD the cursor while it is over
 * the element and eases back on leave. The pull is hard-clamped to ±3px and
 * the spring (stiffness 240 / damping 16) keeps the motion soft and premium
 * — never bouncy, never strong. The buttons' own hover:scale handles the
 * 1-3px scale-up and the CTA glow; this wrapper only adds the drift.
 *
 * Enabled ONLY for fine pointers (mouse/trackpad) — touch devices skip the
 * handlers entirely — and fully disabled under prefers-reduced-motion.
 * One tiny framer-motion wrapper; no new dependency.
 */
import { useRef } from "react";
import { motion, useMotionValue, useSpring } from "framer-motion";

export function Magnetic({ children, className }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const gx = useSpring(mx, { stiffness: 240, damping: 16, mass: 0.4 });
  const gy = useSpring(my, { stiffness: 240, damping: 16, mass: 0.4 });
  const enabled = useRef<boolean | null>(null);
  const can = () => {
    if (enabled.current === null) {
      enabled.current =
        typeof window !== "undefined" &&
        window.matchMedia("(pointer: fine)").matches &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }
    return enabled.current;
  };
  return (
    <motion.div
      ref={ref}
      className={className ?? "inline-flex"}
      style={{ x: gx, y: gy }}
      onMouseMove={(e) => {
        if (!can() || !ref.current) return;
        const r = ref.current.getBoundingClientRect();
        const dx = (e.clientX - (r.left + r.width / 2)) * 0.22;
        const dy = (e.clientY - (r.top + r.height / 2)) * 0.22;
        mx.set(Math.max(-3, Math.min(3, dx)));
        my.set(Math.max(-3, Math.min(3, dy)));
      }}
      onMouseLeave={() => {
        mx.set(0);
        my.set(0);
      }}
    >
      {children}
    </motion.div>
  );
}
