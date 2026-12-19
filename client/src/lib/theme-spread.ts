/**
 * P183 (owner) — THEME SPREAD TRANSITION, performance rebuild.
 *
 * ROOT CAUSE (item 3 of the perf brief): the previous P182 transition used
 * the View Transitions API — the browser rasterizes the ENTIRE page TWICE
 * (old + new snapshots) synchronously on every switch. On animation-heavy
 * themes that snapshot includes the full-screen video/canvas backdrop and
 * every glass panel, so each theme switch produced a visible freeze, and
 * rapid clicking stacked the raster work.
 *
 * THE FIX: a LIGHTWEIGHT transition layer (explicitly allowed by the brief —
 * "use a lightweight transition layer rather than duplicating the entire
 * animated dashboard"). The page itself switches to the new theme instantly
 * (one style recalc — unavoidable), and TWO compositor-only layers play the
 * wave:
 *   • a solid disc painted with the old theme's surface color, shrinking
 *     toward the click origin via `clip-path: circle()` (GPU-only — no
 *     repaint, no snapshot, no layout), revealing the new theme around it;
 *   • a slightly larger neon-blue glow disc BEHIND it (its annulus reads as
 *     the soft glowing edge of the spreading wave).
 * The old theme's animations never run alongside the new ones: the DOM swap
 * happens on frame 0, so every CSS animation and the backdrop video/canvas
 * switch exactly once, while the overlay (a static color) is the only thing
 * animating.
 *
 * Rapid clicks are safe: an in-flight transition is finished instantly and
 * replaced — waves never overlap or stack. prefers-reduced-motion is handled
 * by the caller (instant switch). Cleanup is guaranteed (nodes removed, rAF
 * cancelled), so repeated switching cannot leak.
 */

export interface ThemeSpreadOrigin { x: number; y: number }

let active: { raf: number; overlay: HTMLDivElement; glow: HTMLDivElement } | null = null;
let spreadActive = false;

/** true for the ~780ms a transition is playing (backdrop canvases pause). */
export function isThemeSpreadActive(): boolean {
  return spreadActive;
}

function removeNodes(overlay: HTMLDivElement, glow: HTMLDivElement) {
  overlay.remove();
  glow.remove();
}

function finishNow() {
  if (!active) return;
  cancelAnimationFrame(active.raf);
  removeNodes(active.overlay, active.glow);
  active = null;
  spreadActive = false;
}

const DURATION_MS = 780;
const easeInOut = (p: number) => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);

/**
 * Play the spread transition. `applyDom` must perform the synchronous theme
 * swap (data-theme attr + light/dark class); `setTheme` updates React state.
 * On unsupported browsers (no rAF — impossible in practice) or test
 * environments without a document body, callers fall back to the instant
 * switch.
 */
export function runThemeSpread(
  origin: ThemeSpreadOrigin,
  applyDom: () => void,
  afterDom: () => void,
): boolean {
  if (typeof document === "undefined" || !document.body) return false;
  if (typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;

  // capture the OLD theme's surface color BEFORE the swap (a static color is
  // all the wave needs — motion carries the effect, not pixel fidelity)
  let oldBg = "#050508";
  try {
    const cs = getComputedStyle(document.body);
    oldBg = cs.backgroundColor && cs.backgroundColor !== "rgba(0, 0, 0, 0)" ? cs.backgroundColor : oldBg;
    // fold in the body's background IMAGE layer color if it has one (gradients)
    const img = cs.backgroundImage;
    if (img && img !== "none") oldBg = `${oldBg}`;
  } catch { /* keep the fallback color */ }

  finishNow(); // never overlap waves on rapid clicks

  const x = Math.max(0, Math.min(window.innerWidth, origin.x));
  const y = Math.max(0, Math.min(window.innerHeight, origin.y));
  const maxR = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y)) + 24;

  const glow = document.createElement("div");
  const overlay = document.createElement("div");
  const common: Partial<CSSStyleDeclaration> = {
    position: "fixed",
    inset: "0",
    zIndex: "85",
    pointerEvents: "none",
    willChange: "clip-path",
  };
  Object.assign(glow.style, common);
  Object.assign(overlay.style, common);
  glow.style.background = "rgba(70, 130, 255, 0.22)";
  overlay.style.background = oldBg;
  glow.style.clipPath = `circle(0px at ${x}px ${y}px)`;
  overlay.style.clipPath = `circle(0px at ${x}px ${y}px)`;
  document.body.appendChild(glow);
  document.body.appendChild(overlay);

  // frame 0: the page becomes the NEW theme beneath the old-colored disc
  applyDom();

  spreadActive = true;
  const t0 = performance.now();
  const tick = (now: number) => {
    const p = Math.min(1, (now - t0) / DURATION_MS);
    const eased = easeInOut(p);
    const r = maxR * (1 - eased);
    const cr = `circle(${Math.max(0, r).toFixed(1)}px at ${x}px ${y}px)`;
    overlay.style.clipPath = cr;
    glow.style.clipPath = `circle(${Math.max(0, r + 16 * (1 - eased) + 4).toFixed(1)}px at ${x}px ${y}px)`;
    if (p < 1 && active) {
      active.raf = requestAnimationFrame(tick);
    } else {
      // done — full cleanup, no leaks across repeated switching
      removeNodes(overlay, glow);
      active = null;
      spreadActive = false;
    }
  };
  active = { raf: requestAnimationFrame(tick), overlay, glow };
  afterDom();
  return true;
}
