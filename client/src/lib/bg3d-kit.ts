/**
 * P127 Part B — shared kit for the 3D premium trading-terminal backgrounds.
 *
 * Zero static `three` imports: every helper takes the THREE namespace as its
 * first argument, so the library (and the whole registry) imports safely in
 * Node (tests) and keeps `three` in a lazy chunk only fetched when a 3D
 * scene is actually selected.
 *
 * All textures here are procedural canvas art — original, no network assets.
 */
import type * as THREE_NS from "three";

export type T3 = typeof THREE_NS;

export interface Bg3DBuild {
  THREE: T3;
  width: number;
  height: number;
  /** shared PMREM room environment — metals/gems look real, built once per renderer */
  env: THREE_NS.Texture | null;
}

export interface Built3D {
  scene: THREE_NS.Scene;
  camera: THREE_NS.PerspectiveCamera;
  /** advance the scene; t = seconds, dt = seconds since the last update */
  update(t: number, dt: number): void;
}

/** procedural canvas texture */
export function canvasTex(THREE: T3, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): THREE_NS.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** soft radial glow sprite for Points / additive planes */
export function radialSprite(THREE: T3, rgb: string, size = 64): THREE_NS.CanvasTexture {
  return canvasTex(THREE, size, size, (g, w, h) => {
    const r = w / 2;
    const grad = g.createRadialGradient(r, r, 0, r, r, r);
    grad.addColorStop(0, `rgba(${rgb},1)`);
    grad.addColorStop(0.35, `rgba(${rgb},0.45)`);
    grad.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
  });
}

/** glowing particle field (Points, additive) */
export function stars(THREE: T3, count: number, spread: [number, number, number], size: number, rgb: string, opacity = 0.8): THREE_NS.Points {
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    pos[i * 3] = (Math.random() - 0.5) * spread[0];
    pos[i * 3 + 1] = (Math.random() - 0.5) * spread[1];
    pos[i * 3 + 2] = (Math.random() - 0.5) * spread[2];
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    size,
    map: radialSprite(THREE, rgb),
    color: 0xffffff,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  return new THREE.Points(geo, mat);
}

/** neon floor grid */
export function gridFloor(THREE: T3, size: number, divisions: number, c1: string, c2: string): THREE_NS.GridHelper {
  const g = new THREE.GridHelper(size, divisions, new THREE.Color(c1), new THREE.Color(c2));
  (g.material as THREE_NS.Material).transparent = true;
  (g.material as THREE_NS.Material).opacity = 0.55;
  return g;
}

/** skyscraper facade with lit windows (emissiveMap for tower boxes) */
export function windowsTexture(THREE: T3, rgbs: string[], litRatio = 0.4): THREE_NS.CanvasTexture {
  return canvasTex(THREE, 128, 256, (g, w, h) => {
    g.fillStyle = "#05070e";
    g.fillRect(0, 0, w, h);
    const cw = 10, ch = 14;
    for (let y = 6; y < h - 8; y += ch + 4) {
      for (let x = 6; x < w - 8; x += cw + 4) {
        if (Math.random() < litRatio) {
          const rgb = rgbs[Math.floor(Math.random() * rgbs.length)];
          g.fillStyle = `rgba(${rgb},${(0.55 + Math.random() * 0.45).toFixed(2)})`;
          g.fillRect(x, y, cw, ch);
        }
      }
    }
  });
}

/** scrolling ticker band — abstract green/red/gold price bars (no fake text) */
export function stripesTexture(THREE: T3, colors: string[], seed = 1): THREE_NS.CanvasTexture {
  let a = seed >>> 0 || 1;
  const rnd = () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
  return canvasTex(THREE, 512, 32, (g, w, h) => {
    g.fillStyle = "rgba(4,6,12,0.9)";
    g.fillRect(0, 0, w, h);
    let x = 0;
    while (x < w) {
      const bw = 8 + rnd() * 26;
      const bh = (0.25 + rnd() * 0.6) * h;
      const up = rnd() > 0.42;
      const col = up ? colors[0] : colors[1];
      const yy = up ? h - bh : 0;
      g.fillStyle = col;
      g.globalAlpha = 0.9;
      g.fillRect(x, yy, bw, bh);
      g.globalAlpha = 1;
      x += bw + 3 + rnd() * 5;
    }
  });
}

/** flat silhouette / shape plane from a canvas draw fn (bull, bear, holo panels…) */
export function shapePlane(THREE: T3, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): THREE_NS.Mesh {
  const tex = canvasTex(THREE, Math.round(w * 64), Math.round(h * 64), draw);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
  );
  return mesh;
}

/** additive glow billboard (halo behind silhouettes, light shafts) */
export function glowPlane(THREE: T3, rgb: string, w: number, h: number, opacity: number): THREE_NS.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({
      map: radialSprite(THREE, rgb, 128),
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  return mesh;
}

/** glowing polyline (price line) */
export function priceLine(THREE: T3, pts: [number, number, number][], color: string, opacity = 0.9): THREE_NS.Line {
  const geo = new THREE.BufferGeometry().setFromPoints(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const mat = new THREE.LineBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity, blending: THREE.AdditiveBlending });
  return new THREE.Line(geo, mat);
}

/** a candlestick group: emissive body + bright edges + wick */
export function candlestick(THREE: T3, bodyW: number, bodyH: number, rgb: string, hex: string): THREE_NS.Group {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(bodyW, bodyH, bodyW),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(hex), emissive: new THREE.Color(hex), emissiveIntensity: 0.9, roughness: 0.35, metalness: 0.1 }),
  );
  group.add(body);
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(body.geometry),
    new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }),
  );
  group.add(edges);
  const wickH = bodyH * 1.7;
  const wick = new THREE.Mesh(
    new THREE.BoxGeometry(bodyW * 0.12, wickH, bodyW * 0.12),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(hex), transparent: true, opacity: 0.8 }),
  );
  group.add(wick);
  return group;
}

/** dispose every geometry / material / texture under a root object */
export function disposeTree(root: THREE_NS.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE_NS.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = (mesh as unknown as { material?: THREE_NS.Material | THREE_NS.Material[] }).material;
    const mats = Array.isArray(mat) ? mat : mat ? [mat] : [];
    for (const m of mats) {
      const rec = m as unknown as Record<string, { dispose?: () => void } | undefined>;
      for (const key of ["map", "emissiveMap", "alphaMap", "roughnessMap", "metalnessMap", "normalMap"]) {
        rec[key]?.dispose?.();
      }
      m.dispose();
    }
  });
}
