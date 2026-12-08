/**
 * P127 Part B — WebGL renderer for the 3D animated chart backgrounds (the
 * registry lives in @/lib/animated-backgrounds, scenes in bg3d-scenes.ts).
 *
 * Performance contract:
 *   • ONE WebGL context per component lifetime — scenes rebuild into it on
 *     id change / resize, the renderer itself is reused;
 *   • DPR capped at 1.5 (soft art; retina cost buys nothing), 30fps cap;
 *   • rAF loop pauses on document.hidden; prefers-reduced-motion renders one
 *     real static frame (t = 4.2s, a developed composition) and stops;
 *   • on scene switch / resize / unmount EVERY geometry, material and
 *     texture of the old scene is disposed (bg3d-kit.disposeTree);
 *   • if WebGL / three fails, the CSS gradient div (the scene's palette)
 *     stays visible — a safe, zero-JS fallback.
 *
 * Readability: a 2D vignette overlay (radial, transparent center → dark
 * edges) is drawn once per resize — it darkens the EDGES (where the price
 * scale and toolbar sit) without ever covering the candles.
 *
 * The layer is pointer-events-none + aria-hidden and lives behind the panes
 * (z-0) — chart interaction, crosshair and drawings are never touched.
 */
import { useEffect, useRef } from "react";
import { getAnimatedBg, paintStaticGradient } from "@/lib/animated-backgrounds";
import { disposeTree, type Bg3DBuild, type Built3D } from "@/lib/bg3d-kit";

type T3 = typeof import("three");

let threePromise: Promise<T3> | null = null;
let threeCache: T3 | null = null;
/** lazy three loader — the 3D library is only fetched when actually needed */
export function loadThree(): Promise<T3> {
  threePromise ||= import("three").then((m) => {
    const T = ((m as { default?: T3 }).default ?? m) as unknown as T3;
    threeCache = T;
    return T;
  });
  return threePromise;
}
loadThree().catch(() => { /* WebGL-less environment — gradient fallbacks stay */ });

const FRAME_MS = 1000 / 30; // 30fps cap — smooth yet cheap on CPU/GPU

/** build the shared room environment once per renderer (metals/gems shine) */
async function buildEnv(THREE: T3, renderer: import("three").WebGLRenderer): Promise<import("three").Texture | null> {
  try {
    const { RoomEnvironment } = await import("three/examples/jsm/environments/RoomEnvironment.js");
    const pmrem = new THREE.PMREMGenerator(renderer);
    const tex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    return tex;
  } catch {
    return null;
  }
}

export function AnimatedBg({ id, intensity }: { id: string; intensity: number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const vignetteRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const sceneMeta = getAnimatedBg(id);
    if (!sceneMeta) return;

    let disposed = false;
    let raf = 0;
    let last = 0;
    let renderer: import("three").WebGLRenderer | null = null;
    let env: import("three").Texture | null = null;
    let built: Built3D | null = null;
    let w = 0;
    let h = 0;
    let gen = 0;
    const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const drawVignette = () => {
      const v = vignetteRef.current;
      if (!v) return;
      const rect = v.getBoundingClientRect();
      v.width = Math.max(1, Math.round(rect.width));
      v.height = Math.max(1, Math.round(rect.height));
      const g2 = v.getContext("2d");
      if (!g2) return;
      g2.clearRect(0, 0, v.width, v.height);
      const grad = g2.createRadialGradient(
        v.width / 2, v.height * 0.44, Math.min(v.width, v.height) * 0.32,
        v.width / 2, v.height / 2, Math.max(v.width, v.height) * 0.74,
      );
      grad.addColorStop(0, "rgba(0,0,0,0)");
      grad.addColorStop(1, "rgba(1,2,7,0.5)");
      g2.fillStyle = grad;
      g2.fillRect(0, 0, v.width, v.height);
    };

    const teardownScene = () => {
      if (built) {
        disposeTree(built.scene);
        built = null;
      }
    };

    const buildScene = async () => {
      const myGen = ++gen;
      const rect = canvas.getBoundingClientRect();
      w = Math.max(1, Math.round(rect.width));
      h = Math.max(1, Math.round(rect.height));
      try {
        const THREE = await loadThree();
        if (disposed || myGen !== gen) return;
        if (!renderer) {
          renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
          renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
          env = await buildEnv(THREE, renderer);
          if (disposed || myGen !== gen) return;
        }
        teardownScene();
        renderer.setSize(w, h, false);
        const b: Bg3DBuild = { THREE, width: w, height: h, env };
        built = sceneMeta.build(b);
        if (disposed || myGen !== gen) {
          if (built) disposeTree(built.scene);
          built = null;
          return;
        }
        if (reduced) {
          built.update(4.2, 0.016);
          renderer.render(built.scene, built.camera);
        }
      } catch {
        // WebGL unavailable / three failed — the gradient fallback stays
        const g2 = canvas.getContext("2d");
        if (g2) paintStaticGradient(g2, sceneMeta.colors, canvas.width, canvas.height);
      }
    };

    const fit = () => {
      drawVignette();
      const rect = canvas.getBoundingClientRect();
      const nw = Math.max(1, Math.round(rect.width));
      const nh = Math.max(1, Math.round(rect.height));
      if (nw === w && nh === h) return;
      void buildScene(); // re-fit: rebuild the scene into the reused renderer
    };

    const frame = (ts: number) => {
      if (disposed) return;
      raf = requestAnimationFrame(frame);
      if (document.hidden) return; // no GPU work while the tab is hidden
      if (ts - last < FRAME_MS) return;
      last = ts;
      if (!built || !renderer) return;
      const dt = Math.min(0.1, (ts - (lastPrevRef.current || ts - 16)) / 1000);
      lastPrevRef.current = ts;
      built.update(ts / 1000, dt);
      renderer.render(built.scene, built.camera);
    };
    const lastPrevRef = { current: 0 };

    drawVignette();
    void buildScene();
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(fit) : null;
    ro?.observe(canvas);
    if (!reduced) raf = requestAnimationFrame(frame);
    return () => {
      disposed = true;
      gen += 1;
      if (raf) cancelAnimationFrame(raf);
      ro?.disconnect();
      teardownScene();
      env?.dispose();
      env = null;
      renderer?.dispose();
      renderer = null;
    };
  }, [id]);

  const colors = getAnimatedBg(id)?.colors ?? ["#060810", "#0b0f1e", "#121830"];
  const gradient = `linear-gradient(135deg, ${colors[0]} 0%, ${colors[1]} 55%, ${colors[2]} 100%)`;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-0 h-full w-full select-none" style={{ opacity: intensity }}>
      <div className="absolute inset-0" style={{ background: gradient }} />
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      <canvas ref={vignetteRef} className="absolute inset-0 h-full w-full" />
    </div>
  );
}

/**
 * LIVE 3D previews for the picker. ONE shared offscreen WebGL renderer is
 * round-robined across all open thumbnails (~150ms per tick, one scene per
 * tick) and blitted into each thumb's 2D canvas — animated, real previews
 * that never spawn 10 GPU contexts. Reduced-motion: each thumb paints one
 * static frame.
 */
const thumbSubs = new Map<string, HTMLCanvasElement>();
const THUMB_W = 224;
const THUMB_H = 126;
const thumbTickMs = 150;
let studio: {
  THREE: T3;
  renderer: import("three").WebGLRenderer;
  env: import("three").Texture | null;
  scenes: Map<string, Built3D>;
  timer: ReturnType<typeof setInterval> | null;
  cursor: number;
} | null = null;

async function studioPaint(id: string): Promise<void> {
  if (!studio) return;
  const meta = getAnimatedBg(id);
  const target = thumbSubs.get(id);
  if (!meta || !target) return;
  try {
    let built = studio.scenes.get(id);
    if (!built) {
      built = meta.build({ THREE: studio.THREE, width: THUMB_W, height: THUMB_H, env: studio.env });
      studio.scenes.set(id, built);
    }
    built.update(Date.now() / 1000, 0.12);
    studio.renderer.render(built.scene, built.camera);
    const g2 = target.getContext("2d");
    if (g2) g2.drawImage(studio.renderer.domElement, 0, 0, target.width, target.height);
  } catch { /* preview failure is non-fatal — the gradient stays */ }
}

async function ensureStudio(): Promise<boolean> {
  if (studio) return true;
  try {
    const THREE = await loadThree();
    if (studio) return true;
    const canvas = document.createElement("canvas");
    canvas.width = THUMB_W;
    canvas.height = THUMB_H;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(1);
    renderer.setSize(THUMB_W, THUMB_H, false);
    const env = await buildEnv(THREE, renderer);
    studio = { THREE, renderer, env, scenes: new Map(), timer: null, cursor: 0 };
    studio.timer = setInterval(() => {
      if (!studio) return;
      const ids = [...thumbSubs.keys()];
      if (!ids.length) return;
      studio.cursor = (studio.cursor + 1) % ids.length;
      void studioPaint(ids[studio.cursor]);
    }, thumbTickMs);
    return true;
  } catch {
    return false; // WebGL unavailable — thumbs keep their gradient fallback
  }
}

export function AnimatedBgThumb({ id, className }: { id: string; className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = canvas.width = canvas.offsetWidth || 96;
    const h = canvas.height = canvas.offsetHeight || 48;
    const meta = getAnimatedBg(id);
    const g2 = canvas.getContext("2d");
    if (g2 && meta) paintStaticGradient(g2, meta.colors, w, h);
    let alive = true;
    void ensureStudio().then((ok) => {
      if (alive && ok) {
        thumbSubs.set(id, canvas);
        void studioPaint(id); // immediate first paint — no rotation wait
      }
    });
    return () => {
      alive = false;
      thumbSubs.delete(id);
      if (studio && !thumbSubs.size && studio.timer) {
        clearInterval(studio.timer);
        studio.scenes.forEach((b) => disposeTree(b.scene));
        studio.renderer.dispose();
        studio.env?.dispose();
        studio = null;
      }
    };
  }, [id]);

  return <canvas ref={canvasRef} aria-hidden className={className} />;
}
