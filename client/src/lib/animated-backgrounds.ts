/**
 * P127 Part B — the ANIMATED BACKGROUND REGISTRY, now a genuine 3D library.
 *
 * The P125 canvas-2D scenes were REMOVED at the owner's direction ("not
 * visually impressive enough") and REPLACED by 10 real three.js scenes:
 * real geometry, PBR materials, lighting, fog depth and continuous cinematic
 * camera movement (see bg3d-scenes.ts / bg3d-kit.ts).
 *
 *   1. Bull vs Bear      — blue/red battle of glowing silhouettes on a grid arena
 *   2. Trading Universe  — endless flight through a tunnel of glowing candles
 *   3. Golden Empire     — floating 3D gold coins, bars and golden dust
 *   4. Bitcoin Dimension — the ₿ coin, energy rings, blockchain cubes
 *   5. Wall Street 3D    — tower canyon with scrolling market tickers
 *   6. Neon Market       — giant neon candles mirrored on a glossy floor
 *   7. Liquid Chrome     — shader-displaced liquid metal blobs
 *   8. Cyberpunk Trader  — neon city, rain, holographic panels
 *   9. Diamond Vault     — floating gems, light shafts, luxury depth
 *  10. Cosmic Finance    — planets, candle constellations, energy arcs in space
 *
 * `three` is a LAZY dependency: it is only fetched when a 3D scene runs
 * (or a preview renders), never at app boot. Zero network assets — every
 * texture is procedural canvas art in this library.
 *
 * Performance contract (enforced by the renderer in AnimatedBg.tsx):
 *   • only the SELECTED scene is built and rendered; ONE WebGL context;
 *   • DPR capped at 1.5, frame rate capped at 30fps;
 *   • rAF pauses on document.hidden; prefers-reduced-motion renders one
 *     static frame; WebGL failure falls back to the CSS gradient;
 *   • every geometry/material/texture is disposed on scene switch/unmount.
 *
 * Node-safe: no static three import anywhere — the registry imports cleanly
 * in Node (tests verify metadata + retired-id migration).
 */
import { SCENE_BUILDERS } from "./bg3d-scenes";
import type { Bg3DBuild, Built3D } from "./bg3d-kit";

export interface AnimatedBgScene {
  /** unique picker id — always prefixed "anim:" */
  id: string;
  label: string;
  /** [base, mid, accent] — CSS gradient (fallback behind the WebGL canvas) */
  colors: [string, string, string];
  /** build the real 3D scene (THREE is the lazily-loaded namespace) */
  build(b: Bg3DBuild): Built3D;
}

/** paint the scene's static gradient (canvas-less / WebGL-failure fallback) */
export function paintStaticGradient(ctx: CanvasRenderingContext2D, colors: [string, string, string], w: number, h: number): void {
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, colors[0]);
  g.addColorStop(0.55, colors[1]);
  g.addColorStop(1, colors[2]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

const meta: [string, string, [string, string, string]][] = [
  ["anim:bull-vs-bear", "Bull vs Bear", ["#05070f", "#0b1230", "#1a2a5e"]],
  ["anim:trading-universe", "Trading Universe", ["#04060d", "#0a1a34", "#123a6e"]],
  ["anim:golden-empire", "Golden Empire", ["#0e0803", "#2a1c08", "#4a340e"]],
  ["anim:bitcoin-dimension", "Bitcoin Dimension", ["#06070e", "#1a1428", "#3a2408"]],
  ["anim:wall-street-3d", "Wall Street 3D", ["#070b16", "#0c1730", "#14264e"]],
  ["anim:neon-market", "Neon Market", ["#050509", "#0c0f18", "#14203a"]],
  ["anim:liquid-chrome", "Liquid Chrome", ["#030408", "#0a1020", "#101c3a"]],
  ["anim:cyberpunk-trader", "Cyberpunk Trader", ["#080a1c", "#10142e", "#1c2448"]],
  ["anim:diamond-vault", "Diamond Vault", ["#05060e", "#0c1024", "#16204a"]],
  ["anim:cosmic-finance", "Cosmic Finance", ["#040410", "#0c1030", "#1a1850"]],
];

export const ANIMATED_BGS: AnimatedBgScene[] = meta.map(([id, label, colors]) => ({
  id,
  label,
  colors,
  build: (b: Bg3DBuild): Built3D => SCENE_BUILDERS[id](b),
}));

export const ANIMATED_BG_PREFIX = "anim:";
export const ANIMATED_BG_IDS: ReadonlySet<string> = new Set(ANIMATED_BGS.map((s) => s.id));
export const DEFAULT_ANIMATED_BG = "anim:bull-vs-bear";

export function isAnimatedBg(id: string | undefined | null): boolean {
  return typeof id === "string" && id.startsWith(ANIMATED_BG_PREFIX);
}

/** valid scene id passes through; RETIRED/unknown anim:* maps to the flagship */
export function normalizeAnimatedBgId(id: string | undefined | null): string {
  if (!id || !id.startsWith(ANIMATED_BG_PREFIX)) return id || "";
  return ANIMATED_BG_IDS.has(id) ? id : DEFAULT_ANIMATED_BG;
}

export function getAnimatedBg(id: string): AnimatedBgScene | null {
  return ANIMATED_BGS.find((s) => s.id === id) ?? null;
}
