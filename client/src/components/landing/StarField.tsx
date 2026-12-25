/**
 * P239 (owner §3) — full-page starfield. CSS-only (zero WebGL, zero JS work):
 * three fixed repeating radial-gradient layers with a slow twinkle, mounted
 * ONCE at the guest-landing root so the cosmic atmosphere continues across
 * the WHOLE homepage and follows it on scroll (the hero globe canvas keeps
 * its own three/R3F particles — this layer only fills the page background).
 * pointer-events-none: it can never block clicks/hover; reduced-motion
 * renders a static (non-twinkling) field via the CSS media query.
 */
export function StarField() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
      <div className="stars-a absolute inset-0" />
      <div className="stars-b absolute inset-0" />
      <div className="stars-c absolute inset-0" />
      {/* P240 §3 — two faint drifting light trails (CSS only, no WebGL) */}
      <div className="stars-trail-a absolute inset-0" />
      <div className="stars-trail-b absolute inset-0" />
    </div>
  );
}
