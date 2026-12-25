/**
 * P239 (owner §6E) — scroll-driven cinematic parallax wrapper.
 *
 * A small outer div becomes the scroll observer; the inner motion.div drifts
 * `amount` px (default ±20) and tilts a few degrees of rotateX as the block
 * travels through the viewport — pure transform, no pinning, no extra WebGL.
 * `reduced` renders children statically (no observers, no transforms).
 * Cleanup: framer-motion owns the scroll subscription and disposes it with
 * the component.
 */
import { useRef } from "react";
import { motion, useScroll, useTransform } from "framer-motion";

export function ParallaxBox({
  reduced,
  children,
  className,
  id,
  amount = 20,
}: {
  reduced: boolean;
  children: React.ReactNode;
  className?: string;
  id?: string;
  amount?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [amount, -amount]);
  const rotX = useTransform(scrollYProgress, [0, 0.5, 1], [3.5, 0, 3.5]);
  return (
    <div ref={ref} id={id} className={className}>
      <motion.div
        style={reduced ? undefined : { y, rotateX: rotX, transformPerspective: 1100 }}
      >
        {children}
      </motion.div>
    </div>
  );
}
