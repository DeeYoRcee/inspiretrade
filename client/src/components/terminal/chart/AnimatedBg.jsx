/**
 * P125 — renderer for the ORIGINAL animated chart backgrounds (the registry
 * lives in @/lib/animated-backgrounds). ONE canvas, only the SELECTED scene,
 * DPR capped at 1, 30fps cap, rAF paused on document.hidden. The layer's
 * opacity IS the user's intensity setting (animIntensity, DEFAULT 100%) —
 * scenes are designed to be unmistakably visible at 100% while the vignette
 * inside each scene keeps candles/labels readable.
 *
 * prefers-reduced-motion renders ONE REAL FRAME (developed art state, fixed
 * t) instead of animating — the static fallback still looks like the scene.
 * A CSS gradient div (the scene's own colors) always sits BEHIND the canvas,
 * so an unsupported device shows the scene's palette with zero JS.
 *
 * The layer is pointer-events-none + aria-hidden and lives behind the panes
 * (z-0) — chart interaction, crosshair and drawings are never touched.
 */
import { useEffect, useRef } from "react";
import { getAnimatedBg, paintStaticGradient } from "@/lib/animated-backgrounds";
/** full-size chart layer: animate only the selected scene */
export function AnimatedBg({ id, intensity }) {
    const canvasRef = useRef(null);
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas)
            return;
        const scene = getAnimatedBg(id);
        if (!scene)
            return;
        const ctx = canvas.getContext("2d");
        if (!ctx)
            return; // gradient fallback div stays visible
        let state = null;
        let raf = 0;
        let last = 0;
        let w = 0;
        let h = 0;
        let disposed = false;
        const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const FRAME_MS = 1000 / 30; // 30fps cap — smooth yet cheap on CPU/GPU
        const fit = () => {
            const rect = canvas.getBoundingClientRect();
            // DPR 1 — backgrounds are soft art; retina cost buys nothing here
            w = Math.max(1, Math.round(rect.width));
            h = Math.max(1, Math.round(rect.height));
            canvas.width = w;
            canvas.height = h;
            state = scene.init(w, h);
            if (reduced)
                scene.draw(ctx, state, w, h, 3.7); // static real frame
        };
        const frame = (ts) => {
            if (disposed)
                return;
            raf = requestAnimationFrame(frame);
            if (document.hidden)
                return; // no drawing while the tab is hidden
            if (ts - last < FRAME_MS)
                return;
            last = ts;
            if (!state)
                return;
            scene.draw(ctx, state, w, h, ts / 1000);
        };
        fit();
        const ro = typeof ResizeObserver === "function" ? new ResizeObserver(fit) : null;
        ro?.observe(canvas);
        if (!reduced)
            raf = requestAnimationFrame(frame);
        return () => {
            disposed = true;
            if (raf)
                cancelAnimationFrame(raf);
            ro?.disconnect();
        };
    }, [id]);
    const colors = getAnimatedBg(id)?.colors ?? ["#060810", "#0b0f1e", "#121830"];
    const gradient = `linear-gradient(135deg, ${colors[0]} 0%, ${colors[1]} 55%, ${colors[2]} 100%)`;
    return (<div aria-hidden className="pointer-events-none absolute inset-0 z-0 h-full w-full select-none" style={{ opacity: intensity }}>
      <div className="absolute inset-0" style={{ background: gradient }}/>
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full"/>
    </div>);
}
/**
 * LIVE mini-preview for the picker (small canvas, shared ~11fps ticker so 10
 * thumbnails cost almost nothing, and only while the dropdown is open — the
 * previews ARE the real scenes at the real composition, not placeholders).
 */
const thumbSubs = new Set();
let thumbTimer = null;
function thumbTick() {
    thumbSubs.forEach((fn) => fn());
}
function subscribeThumb(fn) {
    thumbSubs.add(fn);
    if (!thumbTimer)
        thumbTimer = setInterval(thumbTick, 90); // ~11fps
    return () => {
        thumbSubs.delete(fn);
        if (!thumbSubs.size && thumbTimer) {
            clearInterval(thumbTimer);
            thumbTimer = null;
        }
    };
}
const reducedMotion = typeof window !== "undefined" && typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
export function AnimatedBgThumb({ id, className }) {
    const canvasRef = useRef(null);
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas)
            return;
        const scene = getAnimatedBg(id);
        if (!scene)
            return;
        const ctx = canvas.getContext("2d");
        if (!ctx)
            return;
        const w = canvas.width = canvas.offsetWidth || 96;
        const h = canvas.height = canvas.offsetHeight || 48;
        const state = scene.init(w, h);
        paintStaticGradient(ctx, scene.colors, w, h);
        if (reducedMotion)
            return;
        const unsub = subscribeThumb(() => scene.draw(ctx, state, w, h, Date.now() / 1000));
        return unsub;
    }, [id]);
    return <canvas ref={canvasRef} aria-hidden className={className}/>;
}
