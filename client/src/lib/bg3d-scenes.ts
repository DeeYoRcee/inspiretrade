/**
 * P127 Part B — THE 10 PREMIUM 3D TRADING-TERMINAL BACKGROUNDS.
 *
 * Genuine three.js scenes: real geometry, materials, lighting, depth of
 * field via fog, and continuous cinematic camera movement. Original
 * procedural art (canvas textures + code-built geometry), no network assets.
 *
 * Composition contract (chart readability): hero objects live in the LOWER
 * third / edges of the frame, the band behind the candles stays the darkest,
 * and every scene is checked in the browser QA sheet with mock candles.
 */
import type { Bg3DBuild, Built3D } from "./bg3d-kit";
import {
  canvasTex, candlestick, glowPlane, gridFloor, priceLine,
  shapePlane, stars, stripesTexture, windowsTexture,
} from "./bg3d-kit";
import type * as THREE_NS from "three";

type SceneBuilder = (b: Bg3DBuild) => Built3D;

// ---- silhouette art (procedural canvas paths — original) -------------------

function drawBull(g: CanvasRenderingContext2D, w: number, h: number): void {
  g.fillStyle = "#ffffff";
  g.beginPath();
  g.moveTo(0.02 * w, 0.34 * h);
  g.bezierCurveTo(0.10 * w, 0.16 * h, 0.30 * w, 0.12 * h, 0.44 * w, 0.20 * h);
  g.bezierCurveTo(0.52 * w, 0.24 * h, 0.58 * w, 0.28 * h, 0.62 * w, 0.30 * h);
  g.bezierCurveTo(0.68 * w, 0.30 * h, 0.74 * w, 0.32 * h, 0.78 * w, 0.38 * h);
  g.bezierCurveTo(0.83 * w, 0.44 * h, 0.84 * w, 0.50 * h, 0.80 * w, 0.53 * h);
  g.bezierCurveTo(0.75 * w, 0.55 * h, 0.70 * w, 0.54 * h, 0.66 * w, 0.52 * h);
  g.bezierCurveTo(0.62 * w, 0.58 * h, 0.58 * w, 0.64 * h, 0.52 * w, 0.66 * h);
  g.lineTo(0.50 * w, 0.95 * h); g.lineTo(0.44 * w, 0.95 * h); g.lineTo(0.44 * w, 0.68 * h);
  g.lineTo(0.30 * w, 0.66 * h);
  g.lineTo(0.28 * w, 0.95 * h); g.lineTo(0.22 * w, 0.95 * h); g.lineTo(0.22 * w, 0.67 * h);
  g.lineTo(0.12 * w, 0.66 * h);
  g.lineTo(0.10 * w, 0.95 * h); g.lineTo(0.04 * w, 0.95 * h); g.lineTo(0.05 * w, 0.62 * h);
  g.bezierCurveTo(0.00 * w, 0.55 * h, 0.00 * w, 0.44 * h, 0.02 * w, 0.34 * h);
  g.closePath(); g.fill();
  // horns
  g.beginPath();
  g.moveTo(0.72 * w, 0.30 * h);
  g.quadraticCurveTo(0.76 * w, 0.16 * h, 0.87 * w, 0.14 * h);
  g.quadraticCurveTo(0.78 * w, 0.26 * h, 0.74 * w, 0.33 * h);
  g.closePath(); g.fill();
  // tail
  g.beginPath();
  g.moveTo(0.02 * w, 0.36 * h);
  g.quadraticCurveTo(-0.04 * w, 0.48 * h, 0.02 * w, 0.58 * h);
  g.lineWidth = 0.02 * w; g.strokeStyle = "#ffffff"; g.stroke();
}

function drawBear(g: CanvasRenderingContext2D, w: number, h: number): void {
  g.fillStyle = "#ffffff";
  g.beginPath();
  g.moveTo(0.05 * w, 0.42 * h);
  g.quadraticCurveTo(0.02 * w, 0.48 * h, 0.06 * w, 0.52 * h);
  g.bezierCurveTo(0.12 * w, 0.56 * h, 0.18 * w, 0.56 * h, 0.24 * w, 0.52 * h);
  g.bezierCurveTo(0.30 * w, 0.58 * h, 0.34 * w, 0.62 * h, 0.36 * w, 0.68 * h);
  g.lineTo(0.38 * w, 0.95 * h); g.lineTo(0.44 * w, 0.95 * h); g.lineTo(0.44 * w, 0.70 * h);
  g.lineTo(0.58 * w, 0.68 * h);
  g.lineTo(0.60 * w, 0.95 * h); g.lineTo(0.66 * w, 0.95 * h); g.lineTo(0.66 * w, 0.66 * h);
  g.lineTo(0.80 * w, 0.66 * h);
  g.lineTo(0.82 * w, 0.95 * h); g.lineTo(0.88 * w, 0.95 * h); g.lineTo(0.88 * w, 0.62 * h);
  g.bezierCurveTo(0.96 * w, 0.52 * h, 0.98 * w, 0.40 * h, 0.94 * w, 0.30 * h);
  g.bezierCurveTo(0.86 * w, 0.12 * h, 0.62 * w, 0.10 * h, 0.42 * w, 0.22 * h);
  g.bezierCurveTo(0.30 * w, 0.28 * h, 0.16 * w, 0.30 * h, 0.08 * w, 0.36 * h);
  g.bezierCurveTo(0.05 * w, 0.38 * h, 0.04 * w, 0.40 * h, 0.05 * w, 0.42 * h);
  g.closePath(); g.fill();
  g.beginPath(); g.arc(0.14 * w, 0.30 * h, 0.05 * w, 0, Math.PI * 2); g.fill();
}

// 1 — BULL VS BEAR: the financial battlefield --------------------------------
export const bullVsBear: SceneBuilder = ({ THREE, width, height }) => {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#05070f");
  scene.fog = new THREE.Fog("#05070f", 10, 42);
  const camera = new THREE.PerspectiveCamera(55, width / height, 0.1, 120);
  camera.position.set(0, 2.4, 9);
  scene.add(new THREE.AmbientLight("#405080", 1.2));
  const key = new THREE.PointLight("#5aa8ff", 60, 40); key.position.set(-6, 5, 4); scene.add(key);
  const key2 = new THREE.PointLight("#ff6a5a", 60, 40); key2.position.set(6, 5, 4); scene.add(key2);
  scene.add(gridFloor(THREE, 60, 46, "#1d2a52", "#131c3a"));
  // glowing energy behind each beast
  const blue = glowPlane(THREE, "60,130,255", 13, 8, 0.7); blue.position.set(-4.6, 2.4, -7.5); scene.add(blue);
  const red = glowPlane(THREE, "255,80,70", 13, 8, 0.7); red.position.set(4.6, 2.4, -7.5); scene.add(red);
  // the combatants
  const bull = shapePlane(THREE, 7.4, 4.4, drawBull);
  (bull.material as unknown as { color: THREE_NS.Color }).color = new THREE.Color("#cfe4ff");
  bull.position.set(-4.4, 1.35, -3.4); scene.add(bull);
  const bear = shapePlane(THREE, 7.4, 4.4, drawBear);
  (bear.material as unknown as { color: THREE_NS.Color }).color = new THREE.Color("#ffc9c4");
  // P127 QA — the π-rotated plane shows its BACK face: FrontSide culling made
  // the bear INVISIBLE; DoubleSide renders the mirrored silhouette
  (bear.material as unknown as { side: number }).side = 2; // THREE.DoubleSide
  bear.position.set(4.4, 1.35, -3.4);
  bear.rotation.y = Math.PI; // face the bull
  scene.add(bear);
  // market line backdrop + dust of both sides
  const pts: [number, number, number][] = [];
  for (let i = 0; i <= 90; i += 1) pts.push([-22 + i * 0.5, 4.6 + Math.sin(i * 0.4) * 1.4 + Math.sin(i * 0.13) * 2.0, -12]);
  const line = priceLine(THREE, pts, "#7fb2ff", 0.55); scene.add(line);
  const dustA = stars(THREE, 140, [26, 10, 14], 0.16, "110,170,255", 0.7); dustA.position.set(0, 3, -4); scene.add(dustA);
  const dustB = stars(THREE, 140, [26, 10, 14], 0.16, "255,120,110", 0.7); dustB.position.set(0, 3, -4); scene.add(dustB);
  return {
    scene, camera,
    update(t, dt) {
      camera.position.x = Math.sin(t * 0.24) * 1.1;
      camera.position.y = 2.4 + Math.sin(t * 0.15) * 0.3;
      camera.position.z = 9 + Math.sin(t * 0.11) * 0.9;
      camera.lookAt(0, 1.6, -3.4);
      (blue.material as THREE_NS.MeshBasicMaterial).opacity = 0.5 + 0.2 * Math.sin(t * 2.2);
      (red.material as THREE_NS.MeshBasicMaterial).opacity = 0.5 + 0.2 * Math.sin(t * 1.9 + 2);
      bull.position.y = 1.35 + Math.sin(t * 1.6) * 0.09;
      bear.position.y = 1.35 + Math.sin(t * 1.6 + 1.4) * 0.09;
      dustA.rotation.z += dt * 0.14;
      dustB.rotation.z -= dt * 0.14;
    },
  };
};

// 2 — TRADING UNIVERSE: flight through a 3D candle tunnel --------------------
export const tradingUniverse: SceneBuilder = ({ THREE, width, height }) => {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#04060d");
  scene.fog = new THREE.Fog("#04060d", 12, 78);
  const camera = new THREE.PerspectiveCamera(62, width / height, 0.1, 160);
  camera.position.set(0, 1.5, 6);
  scene.add(new THREE.AmbientLight("#2a3a66", 1.4));
  const p1 = new THREE.PointLight("#3fdc8a", 90, 60); p1.position.set(-8, 6, -14); scene.add(p1);
  const p2 = new THREE.PointLight("#ff5d6c", 90, 60); p2.position.set(8, 6, -30); scene.add(p2);
  const N = 44;
  const mkInst = (hex: string) => {
    const m = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.5, 1, 0.5),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(hex), emissive: new THREE.Color(hex), emissiveIntensity: 1.0, roughness: 0.3 }),
      N,
    );
    scene.add(m);
    return m;
  };
  const green = mkInst("#2ce08a");
  const red = mkInst("#ff5563");
  const dummy = new THREE.Object3D();
  const seeds = Array.from({ length: N }, (_, i) => ({
    x: (Math.random() - 0.5) * 34,
    y: (Math.random() - 0.5) * 15,
    z: -(i / N) * 96 - Math.random() * 3,
    h: 1.2 + Math.random() * 3.4,
    green: i % 2 === 0,
  }));
  // glowing price rail threading the tunnel
  const lineGeo = new THREE.BufferGeometry();
  const linePts = new Float32Array(121 * 3);
  lineGeo.setAttribute("position", new THREE.BufferAttribute(linePts, 3));
  const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: "#59e6ff", transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending }));
  scene.add(line);
  const dust = stars(THREE, 260, [40, 18, 90], 0.14, "150,190,255", 0.75); scene.add(dust);
  return {
    scene, camera,
    update(t, dt) {
      void dt;
      for (let i = 0; i < N; i += 1) {
        const s = seeds[i];
        const z = -(((s.z + t * 7) % 96) + 96) % 96 + 2;
        dummy.position.set(s.x + Math.sin(t * 0.3 + i) * 0.4, s.y + Math.sin(t * 0.5 + i * 1.7) * 0.5, z);
        dummy.scale.set(1, s.h, 1);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        (s.green ? green : red).setMatrixAt(i, dummy.matrix);
      }
      green.instanceMatrix.needsUpdate = true;
      red.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < 121; i += 1) {
        const x = -15 + i * 0.25;
        linePts[i * 3] = x;
        linePts[i * 3 + 1] = -1.5 + Math.sin(x * 0.22 + t * 1.1) * 1.6 + Math.sin(x * 0.07 - t * 0.6) * 2.2;
        linePts[i * 3 + 2] = -14;
      }
      (lineGeo.attributes.position as THREE_NS.BufferAttribute).needsUpdate = true;
      camera.position.z = 6;
      camera.position.x = Math.sin(t * 0.14) * 1.4;
      camera.rotation.z = Math.sin(t * 0.1) * 0.03;
      camera.lookAt(0, 0.5, -20);
    },
  };
};

// 3 — GOLDEN EMPIRE: floating 3D coins, bars and golden dust -----------------
export const goldenEmpire: SceneBuilder = ({ THREE, width, height, env }) => {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#0e0803");
  scene.fog = new THREE.Fog("#140c04", 9, 44);
  if (env) scene.environment = env;
  const camera = new THREE.PerspectiveCamera(55, width / height, 0.1, 120);
  scene.add(new THREE.AmbientLight("#5a3d10", 1.1));
  const key = new THREE.PointLight("#ffcf7a", 160, 50); key.position.set(4, 8, 6); scene.add(key);
  const rim = new THREE.PointLight("#8a5a16", 120, 46); rim.position.set(-7, 4, -8); scene.add(rim);
  const goldMat = new THREE.MeshStandardMaterial({ color: "#ffc95e", metalness: 1, roughness: 0.24, emissive: "#5e3c00", emissiveIntensity: 0.4 });
  const coinGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.09, 28);
  const coins = new THREE.InstancedMesh(coinGeo, goldMat, 42);
  scene.add(coins);
  const seeds = Array.from({ length: 42 }, () => ({
    x: (Math.random() - 0.5) * 13, y: 0.6 + Math.random() * 5.2, z: -1.5 - Math.random() * 22,
    rx: Math.random() * Math.PI, ry: Math.random() * Math.PI, sp: 0.6 + Math.random() * 1.3, ph: Math.random() * Math.PI * 2,
  }));
  const dummy = new THREE.Object3D();
  const bars = new THREE.Group();
  for (let i = 0; i < 9; i += 1) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.55, 0.95), goldMat);
    const row = Math.floor(i / 5);
    bar.position.set(-5.4 + (i % 5) * 1.85 + row * 0.9, 0.3 + row * 0.58, -3.5 + row * 1.1);
    bar.rotation.y = (Math.random() - 0.5) * 0.2;
    bars.add(bar);
  }
  scene.add(bars);
  const dust = stars(THREE, 300, [24, 12, 30], 0.15, "255,200,110", 0.8); dust.position.set(0, 3, -8); scene.add(dust);
  return {
    scene, camera,
    update(t, dt) {
      for (let i = 0; i < 42; i += 1) {
        const s = seeds[i];
        dummy.position.set(s.x, s.y + Math.sin(t * 0.8 + s.ph) * 0.35, s.z);
        dummy.rotation.set(s.rx + t * s.sp * 0.7, s.ry + t * s.sp, s.rx * 0.3);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        coins.setMatrixAt(i, dummy.matrix);
      }
      coins.instanceMatrix.needsUpdate = true;
      const a = t * 0.09;
      camera.position.set(Math.sin(a) * 11, 3.4 + Math.sin(t * 0.2) * 0.5, Math.cos(a) * 11 + 2);
      camera.lookAt(0, 2.2, -6);
      dust.rotation.y += dt * 0.02;
    },
  };
};

// 4 — BITCOIN DIMENSION: the coin, energy rings, blockchain cubes ------------
export const bitcoinDimension: SceneBuilder = ({ THREE, width, height, env }) => {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#06070e");
  scene.fog = new THREE.Fog("#070a16", 10, 46);
  if (env) scene.environment = env;
  const camera = new THREE.PerspectiveCamera(55, width / height, 0.1, 120);
  scene.add(new THREE.AmbientLight("#26304a", 1.2));
  const warm = new THREE.PointLight("#ff9a2a", 130, 40); warm.position.set(0, 4, 5); scene.add(warm);
  const cool = new THREE.PointLight("#3f9dff", 110, 44); cool.position.set(-6, 3, -6); scene.add(cool);
  const face = canvasTex(THREE, 256, 256, (g, w, h) => {
    const r = w / 2;
    const grad = g.createRadialGradient(r, r, r * 0.2, r, r, r);
    grad.addColorStop(0, "#ffbe42");
    grad.addColorStop(0.75, "#f7931a");
    grad.addColorStop(1, "#c06d08");
    g.fillStyle = grad;
    g.beginPath(); g.arc(r, r, r - 2, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#ffffff";
    g.font = `bold ${Math.round(w * 0.56)}px Arial`;
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("₿", r, r + w * 0.03);
  });
  const coin = new THREE.Group();
  const cyl = new THREE.Mesh(
    new THREE.CylinderGeometry(1.7, 1.7, 0.24, 56),
    new THREE.MeshStandardMaterial({ color: "#f7931a", metalness: 0.95, roughness: 0.22, emissive: "#9a4d00", emissiveIntensity: 1.0 }),
  );
  coin.add(cyl);
  const capMat = new THREE.MeshStandardMaterial({ map: face, metalness: 0.6, roughness: 0.3, emissive: "#8a4a00", emissiveIntensity: 0.8 });
  const cap1 = new THREE.Mesh(new THREE.CircleGeometry(1.56, 48), capMat); cap1.position.y = 0.125; cap1.rotation.x = -Math.PI / 2; coin.add(cap1);
  const cap2 = new THREE.Mesh(new THREE.CircleGeometry(1.56, 48), capMat); cap2.position.y = -0.125; cap2.rotation.x = Math.PI / 2; coin.add(cap2);
  coin.position.set(0, 2.6, -2.5);
  coin.rotation.x = 0.55; coin.rotation.z = 0.18; // faces stay visible while it spins
  scene.add(coin);
  const mkRing = (r: number, tube: number, hex: string) => new THREE.Mesh(
    new THREE.TorusGeometry(r, tube, 10, 90),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(hex), emissive: new THREE.Color(hex), emissiveIntensity: 3.2, roughness: 0.3 }),
  );
  const ring1 = mkRing(2.7, 0.06, "#4db5ff"); ring1.position.copy(coin.position); scene.add(ring1);
  const ring2 = mkRing(3.4, 0.05, "#8a6bff"); ring2.position.copy(coin.position); scene.add(ring2);
  const cubes = new THREE.Group();
  for (let i = 0; i < 12; i += 1) {
    const cube = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.62, 0.62),
      new THREE.MeshStandardMaterial({ color: "#0a1630", metalness: 0.6, roughness: 0.4, emissive: "#123a7a", emissiveIntensity: 0.55 }),
    );
    cube.add(new THREE.LineSegments(
      new THREE.EdgesGeometry(cube.geometry),
      new THREE.LineBasicMaterial({ color: "#6ab0ff", transparent: true, opacity: 0.9 }),
    ));
    cube.position.set((Math.random() - 0.5) * 18, 0.5 + Math.random() * 7, -7 - Math.random() * 16);
    cubes.add(cube);
  }
  scene.add(cubes);
  const dust = stars(THREE, 300, [26, 12, 26], 0.22, "90,170,255", 0.9); dust.position.set(0, 3.5, -6); scene.add(dust);
  const halo = glowPlane(THREE, "255,150,40", 10, 7, 0.3); halo.position.set(0, 2.6, -6.4); scene.add(halo);
  return {
    scene, camera,
    update(t, dt) {
      coin.rotation.y += dt * 0.55;
      coin.position.y = 2.6 + Math.sin(t * 0.7) * 0.16;
      ring1.rotation.x = t * 0.6; ring1.rotation.y = t * 0.4;
      ring2.rotation.x = -t * 0.4; ring2.rotation.z = t * 0.5;
      ring1.position.y = ring2.position.y = coin.position.y;
      cubes.children.forEach((c, i) => {
        c.rotation.x = t * (0.2 + (i % 3) * 0.1);
        c.rotation.y = t * (0.16 + (i % 4) * 0.08);
        c.position.y += Math.sin(t * 0.8 + i) * dt * 0.18;
      });
      camera.position.set(Math.sin(t * 0.2) * 3.6, 2.7 + Math.sin(t * 0.28) * 0.5, 8.2 + Math.cos(t * 0.16) * 0.9);
      camera.lookAt(0, 2.5, -2.5);
      dust.rotation.y += dt * 0.08;
      (halo.material as THREE_NS.MeshBasicMaterial).opacity = 0.24 + 0.1 * Math.sin(t * 1.7);
    },
  };
};

// 5 — WALL STREET 3D: the tower canyon with scrolling tickers -----------------
export const wallStreet3d: SceneBuilder = ({ THREE, width, height, env }) => {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#070b16");
  scene.fog = new THREE.Fog("#0a1226", 7, 52);
  if (env) scene.environment = env;
  const camera = new THREE.PerspectiveCamera(58, width / height, 0.1, 140);
  camera.position.set(0, 3.4, 9);
  scene.add(new THREE.AmbientLight("#2c3a5e", 1.3));
  const gold = new THREE.PointLight("#ffce6a", 140, 46); gold.position.set(0, 8, 2); scene.add(gold);
  const blue = new THREE.PointLight("#4d8dff", 130, 50); blue.position.set(0, 5, -18); scene.add(blue);
  const winTex = windowsTexture(THREE, ["80,150,255", "150,190,255", "255,200,110", "110,160,240"], 0.42);
  const towerMat = new THREE.MeshStandardMaterial({ color: "#0c1424", roughness: 0.55, metalness: 0.35, map: winTex, emissiveMap: winTex, emissive: "#ffffff", emissiveIntensity: 1.15 });
  const towers = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), towerMat, 26);
  scene.add(towers);
  const dummy = new THREE.Object3D();
  const seeds = Array.from({ length: 26 }, (_, i) => {
    const side = i % 2 === 0 ? -1 : 1;
    const hgt = 5 + Math.random() * 14;
    return { x: side * (3.6 + Math.random() * 8.5), z: -3 - Math.random() * 46, h: hgt, w: 1.6 + Math.random() * 1.4 };
  });
  for (let i = 0; i < 26; i += 1) {
    const s = seeds[i];
    dummy.position.set(s.x, s.h / 2, s.z);
    dummy.scale.set(s.w, s.h, s.w);
    dummy.updateMatrix();
    towers.setMatrixAt(i, dummy.matrix);
  }
  towers.instanceMatrix.needsUpdate = true;
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 90),
    new THREE.MeshStandardMaterial({ color: "#05080f", metalness: 0.75, roughness: 0.28 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, -18);
  scene.add(floor);
  const tickers: { mesh: THREE_NS.Mesh; tex: THREE_NS.CanvasTexture; v: number }[] = [];
  for (let i = 0; i < 6; i += 1) {
    const tex = stripesTexture(THREE, ["#35e08a", "#ff5563", "#ffce6a"], 7 + i * 13);
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.set(5, 1);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(46, 0.5),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    );
    mesh.position.set(0, 3.2 + i * 0.95, -6 - i * 7.5);
    mesh.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.02;
    scene.add(mesh);
    tickers.push({ mesh, tex, v: (i % 2 === 0 ? 1 : -1) * (0.05 + i * 0.012) });
  }
  const haze = stars(THREE, 160, [30, 14, 46], 0.18, "120,160,255", 0.4); haze.position.set(0, 6, -16); scene.add(haze);
  return {
    scene, camera,
    update(t, dt) {
      for (const tk of tickers) tk.tex.offset.x += tk.v * dt;
      camera.position.x = Math.sin(t * 0.12) * 1.1;
      camera.position.y = 3.4 + Math.sin(t * 0.2) * 0.22;
      camera.lookAt(0, 4.2, -22);
      haze.rotation.y += dt * 0.01;
    },
  };
};

// 6 — NEON MARKET: giant neon candles over a glossy black floor --------------
export const neonMarket: SceneBuilder = ({ THREE, width, height, env }) => {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#050509");
  scene.fog = new THREE.Fog("#06060c", 10, 46);
  if (env) scene.environment = env;
  const camera = new THREE.PerspectiveCamera(55, width / height, 0.1, 120);
  scene.add(new THREE.AmbientLight("#30364a", 1.2));
  const g1 = new THREE.PointLight("#35e08a", 120, 44); g1.position.set(-7, 6, 4); scene.add(g1);
  const g2 = new THREE.PointLight("#ff5563", 120, 44); g2.position.set(7, 6, 4); scene.add(g2);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(50, 70),
    new THREE.MeshStandardMaterial({ color: "#07070d", metalness: 0.85, roughness: 0.12 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, -14);
  scene.add(floor);
  const candleRow = new THREE.Group();
  const heights = [3.4, 2.4, 4.6, 3.0, 5.2, 2.8, 4.0, 3.6, 4.8];
  for (let i = 0; i < 9; i += 1) {
    const green = i % 2 === 0;
    const c = candlestick(THREE, 1.15, heights[i], green ? "60,255,150" : "255,80,95", green ? "#2ce08a" : "#ff5563");
    (c.children[0] as THREE_NS.Mesh & { material: THREE_NS.MeshStandardMaterial }).material.emissiveIntensity = 1.35;
    c.position.set(-9.6 + i * 2.4, heights[i] / 2 + 1.2, -3 - (i % 3) * 3.4);
    candleRow.add(c);
    // fake reflection: mirrored clone under the glossy floor
    const refl = c.clone(true);
    refl.scale.y = -1;
    refl.position.y = -(heights[i] / 2 + 1.2);
    (refl.children as THREE_NS.Object3D[]).forEach((ch) => {
      const mm = (ch as THREE_NS.Mesh).material as THREE_NS.Material;
      mm.transparent = true;
      mm.opacity = 0.22;
      mm.depthWrite = false;
    });
    candleRow.add(refl);
  }
  scene.add(candleRow);
  const pts: [number, number, number][] = [];
  for (let i = 0; i <= 80; i += 1) pts.push([-18 + i * 0.46, 7.6 + Math.sin(i * 0.5) * 1.1 + Math.sin(i * 0.19) * 1.6, -12]);
  const line = priceLine(THREE, pts, "#8fffd0", 0.5); scene.add(line);
  return {
    scene, camera,
    update(t, dt) {
      void dt;
      camera.position.x = Math.sin(t * 0.3) * 2.3;
      camera.position.y = 3.6 + Math.sin(t * 0.2) * 0.45;
      camera.position.z = 9.5 + Math.sin(t * 0.14) * 1.0;
      camera.lookAt(0, 3.2, -8);
      candleRow.children.forEach((c, i) => {
        if (i % 2 === 0) c.position.y += Math.sin(t * 1.7 + i) * dt * 0.45;
      });
    },
  };
};

// 7 — LIQUID CHROME: shader-displaced liquid metal blobs ----------------------
export const liquidChrome: SceneBuilder = ({ THREE, width, height }) => {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#030408");
  const camera = new THREE.PerspectiveCamera(55, width / height, 0.1, 100);
  const uniforms = { uT: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      uniform float uT;
      varying vec3 vN; varying vec3 vP;
      void main() {
        vec3 p = position;
        float d = sin(p.x * 3.1 + uT * 2.6) * sin(p.y * 2.3 - uT * 2.1) * sin(p.z * 2.7 + uT * 1.7);
        p += normal * d * 0.38;
        vN = normalMatrix * normal;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vP = mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 vN; varying vec3 vP;
      void main() {
        vec3 V = normalize(-vP);
        float fr = pow(1.0 - abs(dot(normalize(vN), V)), 1.7);
        vec3 silver = vec3(0.55, 0.60, 0.72);
        vec3 blue = vec3(0.30, 0.62, 1.0);
        vec3 purple = vec3(0.72, 0.40, 1.0);
        vec3 col = mix(silver, blue, fr);
        col = mix(col, purple, pow(fr, 3.0) * 0.85);
        float spec = pow(max(dot(normalize(vN), normalize(vec3(0.4, 0.8, 0.6))), 0.0), 18.0);
        col += vec3(1.0) * spec * 1.15;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const blob1 = new THREE.Mesh(new THREE.SphereGeometry(1.5, 128, 96), mat);
  blob1.position.set(-2.4, 2.0, -4.5);
  scene.add(blob1);
  const mat2 = mat.clone();
  (mat2.uniforms as typeof uniforms).uT = uniforms.uT; // share the clock
  const blob2 = new THREE.Mesh(new THREE.SphereGeometry(1.0, 100, 76), mat2);
  blob2.position.set(2.9, 1.3, -3.2);
  scene.add(blob2);
  const halo = glowPlane(THREE, "90,140,255", 14, 9, 0.16); halo.position.set(0, 2.2, -9); scene.add(halo);
  const dust = stars(THREE, 140, [22, 10, 16], 0.13, "170,200,255", 0.55); dust.position.set(0, 2.5, -5); scene.add(dust);
  return {
    scene, camera,
    update(t, dt) {
      void dt;
      uniforms.uT.value = t;
      blob1.rotation.y = t * 0.4; blob1.rotation.x = Math.sin(t * 0.5) * 0.3;
      blob2.rotation.y = -t * 0.5; blob2.rotation.z = Math.cos(t * 0.4) * 0.35;
      blob2.position.x = 2.9 + Math.sin(t * 0.7) * 1.4;
      blob2.position.y = 1.3 + Math.cos(t * 0.55) * 0.8;
      camera.position.set(Math.sin(t * 0.26) * 2.6, 2.3 + Math.sin(t * 0.34) * 0.55, 7.4);
      camera.lookAt(0.2, 1.9, -4);
    },
  };
};

// 8 — CYBERPUNK TRADER: neon city, rain, holo panels --------------------------
export const cyberpunkTrader: SceneBuilder = ({ THREE, width, height, env }) => {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#080a1c");
  scene.fog = new THREE.Fog("#0a0d24", 8, 50);
  if (env) scene.environment = env;
  const camera = new THREE.PerspectiveCamera(58, width / height, 0.1, 140);
  scene.add(new THREE.AmbientLight("#323a6a", 1.3));
  const blue = new THREE.PointLight("#4d8dff", 130, 50); blue.position.set(-8, 7, 2); scene.add(blue);
  const purple = new THREE.PointLight("#a35dff", 120, 50); purple.position.set(8, 6, -10); scene.add(purple);
  const red = new THREE.PointLight("#ff4d6a", 70, 34); red.position.set(2, 2.5, 3); scene.add(red);
  const winTex = windowsTexture(THREE, ["80,150,255", "160,90,255", "255,80,120", "90,200,255"], 0.4);
  const towerMat = new THREE.MeshStandardMaterial({ color: "#0b1024", roughness: 0.5, metalness: 0.4, map: winTex, emissiveMap: winTex, emissive: "#ffffff", emissiveIntensity: 1.2 });
  const towers = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), towerMat, 30);
  scene.add(towers);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 30; i += 1) {
    const side = i % 2 === 0 ? -1 : 1;
    const h = 4 + Math.random() * 15;
    dummy.position.set(side * (3.4 + Math.random() * 9), h / 2, -3 - Math.random() * 44);
    dummy.scale.set(1.5 + Math.random() * 1.5, h, 1.5 + Math.random() * 1.5);
    dummy.updateMatrix();
    towers.setMatrixAt(i, dummy.matrix);
  }
  towers.instanceMatrix.needsUpdate = true;
  const street = new THREE.Mesh(
    new THREE.PlaneGeometry(30, 84),
    new THREE.MeshStandardMaterial({ color: "#04060e", metalness: 0.85, roughness: 0.16 }),
  );
  street.rotation.x = -Math.PI / 2;
  street.position.set(0, 0, -16);
  scene.add(street);
  // rain — two layers of streak sprites falling at different speeds
  const streak = canvasTex(THREE, 8, 32, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "rgba(150,190,255,0)");
    grad.addColorStop(0.5, "rgba(160,200,255,0.85)");
    grad.addColorStop(1, "rgba(150,190,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
  });
  const mkRain = (count: number, speed: number, size: number, opacity: number) => {
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      pos[i * 3] = (Math.random() - 0.5) * 34;
      pos[i * 3 + 1] = Math.random() * 18;
      pos[i * 3 + 2] = 2 - Math.random() * 34;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ map: streak, size, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
    scene.add(pts);
    return { geo, pos, count, speed };
  };
  const rainA = mkRain(500, 11, 0.5, 0.5);
  const rainB = mkRain(380, 7, 0.36, 0.34);
  // holographic trading panels
  const holoTex = canvasTex(THREE, 128, 80, (g, w, h) => {
    g.strokeStyle = "rgba(90,200,255,0.8)";
    g.lineWidth = 1.5;
    for (let y = 0; y < h; y += 10) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    for (let x = 0; x < w; x += 10) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    g.fillStyle = "rgba(90,200,255,0.9)";
    for (let i = 0; i < 14; i += 1) g.fillRect(8 + i * 8, h - 10 - (i % 5) * 9, 5, (i % 5) * 9 + 4);
  });
  for (let i = 0; i < 4; i += 1) {
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(4.2, 2.6),
      new THREE.MeshBasicMaterial({ map: holoTex, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    );
    panel.position.set((i % 2 === 0 ? -1 : 1) * (5.5 + i * 0.6), 3.4 + (i % 3) * 1.5, -5 - i * 7);
    panel.rotation.y = (i % 2 === 0 ? 0.5 : -0.5);
    scene.add(panel);
  }
  return {
    scene, camera,
    update(t, dt) {
      for (const r of [rainA, rainB]) {
        for (let i = 0; i < r.count; i += 1) {
          r.pos[i * 3 + 1] -= r.speed * dt;
          if (r.pos[i * 3 + 1] < -1) r.pos[i * 3 + 1] = 18;
        }
        (r.geo.attributes.position as THREE_NS.BufferAttribute).needsUpdate = true;
      }
      camera.position.x = Math.sin(t * 0.13) * 1.2;
      camera.position.y = 3.2 + Math.sin(t * 0.18) * 0.25;
      camera.position.z = 9;
      camera.lookAt(0, 3.6, -18);
    },
  };
};

// 9 — DIAMOND VAULT: floating gems, light shafts, luxury ----------------------
export const diamondVault: SceneBuilder = ({ THREE, width, height, env }) => {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#05060e");
  scene.fog = new THREE.Fog("#070812", 9, 44);
  if (env) scene.environment = env;
  const camera = new THREE.PerspectiveCamera(55, width / height, 0.1, 120);
  scene.add(new THREE.AmbientLight("#3a4266", 1.15));
  const ice = new THREE.PointLight("#bfe2ff", 200, 52); ice.position.set(-4, 7, 5); scene.add(ice);
  const violet = new THREE.PointLight("#a678ff", 160, 50); violet.position.set(6, 4, -4); scene.add(violet);
  const halo = glowPlane(THREE, "140,180,255", 13, 9, 0.22); halo.position.set(0, 2.8, -10); scene.add(halo);
  const gems = new THREE.Group();
  const gemSeeds: { rot: number; sp: number; ph: number }[] = [];
  for (let i = 0; i < 16; i += 1) {
    const purpleTint = i % 4 === 3;
    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.55 + Math.random() * 0.5, 0),
      new THREE.MeshStandardMaterial({
        color: purpleTint ? "#c5a4ff" : "#a8d8ff",
        metalness: 0.95, roughness: 0.06,
        emissive: purpleTint ? "#7a58e0" : "#5f8fe0", emissiveIntensity: 0.65,
        flatShading: true,
      }),
    );
    gem.position.set((Math.random() - 0.5) * 13, 1.0 + Math.random() * 5.0, -1.5 - Math.random() * 10);
    gems.add(gem);
    gemSeeds.push({ rot: Math.random() * Math.PI * 2, sp: 0.4 + Math.random() * 0.7, ph: Math.random() * Math.PI * 2 });
  }
  scene.add(gems);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(5.2, 0.05, 10, 110),
    new THREE.MeshStandardMaterial({ color: "#9fb6d8", metalness: 1, roughness: 0.2, emissive: "#2a3c5e", emissiveIntensity: 0.4 }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(0, 0.1, -6);
  scene.add(ring);
  for (let i = 0; i < 4; i += 1) {
    const shaft = glowPlane(THREE, "170,210,255", 2.6, 12, 0.085);
    shaft.position.set(-6 + i * 4, 5.5, -7 - (i % 2) * 4);
    shaft.rotation.z = 0.3 + i * 0.06;
    (shaft.material as THREE_NS.MeshBasicMaterial).opacity = 0.14;
    scene.add(shaft);
  }
  const spark = stars(THREE, 260, [22, 11, 22], 0.22, "210,235,255", 0.95); spark.position.set(0, 3.2, -6); scene.add(spark);
  const spark2 = stars(THREE, 140, [20, 10, 20], 0.13, "180,150,255", 0.6); spark2.position.set(0, 3.2, -6); scene.add(spark2);
  return {
    scene, camera,
    update(t, dt) {
      gems.children.forEach((g, i) => {
        const s = gemSeeds[i];
        g.rotation.y = s.rot + t * s.sp;
        g.rotation.x = Math.sin(t * 0.5 + s.ph) * 0.4;
        g.position.y += Math.sin(t * 0.9 + s.ph) * dt * 0.16;
      });
      ring.rotation.z = t * 0.1;
      spark.rotation.y += dt * 0.09;
      (halo.material as THREE_NS.MeshBasicMaterial).opacity = 0.18 + 0.08 * Math.sin(t * 1.5);
      spark2.rotation.y -= dt * 0.016;
      const a = t * 0.08;
      camera.position.set(Math.sin(a) * 10, 3 + Math.sin(t * 0.15) * 0.5, Math.cos(a) * 10 + 1);
      camera.lookAt(0, 2.6, -6);
    },
  };
};

// 10 — COSMIC FINANCE: the financial universe ---------------------------------
export const cosmicFinance: SceneBuilder = ({ THREE, width, height }) => {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#040410");
  const camera = new THREE.PerspectiveCamera(55, width / height, 0.1, 220);
  scene.add(new THREE.AmbientLight("#3a3f6a", 1.2));
  const warm = new THREE.PointLight("#ffd57a", 120, 70); warm.position.set(6, 5, 6); scene.add(warm);
  const cool = new THREE.PointLight("#6a8aff", 130, 80); cool.position.set(-8, 4, -4); scene.add(cool);
  // nebula dome
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(90, 32, 24),
    new THREE.MeshBasicMaterial({ side: THREE.BackSide, depthWrite: false }),
  );
  dome.material.map = canvasTex(THREE, 1024, 512, (g, w, h) => {
    g.fillStyle = "#040412";
    g.fillRect(0, 0, w, h);
    const blobs: [number, number, number, string][] = [
      [0.22, 0.4, 0.34, "60,80,220"], [0.55, 0.3, 0.30, "130,60,220"],
      [0.78, 0.6, 0.36, "40,60,180"], [0.4, 0.72, 0.26, "180,120,60"], [0.9, 0.24, 0.2, "90,50,200"],
    ];
    for (const [fx, fy, fr, rgb] of blobs) {
      const grad = g.createRadialGradient(fx * w, fy * h, 0, fx * w, fy * h, fr * w);
      grad.addColorStop(0, `rgba(${rgb},0.5)`);
      grad.addColorStop(0.5, `rgba(${rgb},0.16)`);
      grad.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
    }
    for (let i = 0; i < 700; i += 1) {
      g.fillStyle = `rgba(255,255,255,${(0.25 + Math.random() * 0.6).toFixed(2)})`;
      const s = Math.random() < 0.94 ? 1 : 2;
      g.fillRect(Math.random() * w, Math.random() * h, s, s);
    }
  });
  scene.add(dome);
  // planet + ring planet
  const planet = new THREE.Mesh(
    new THREE.SphereGeometry(3.4, 48, 32),
    new THREE.MeshStandardMaterial({
      map: canvasTex(THREE, 256, 128, (g, w, h) => {
        const grad = g.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, "#2c6fd8"); grad.addColorStop(0.5, "#173a8a"); grad.addColorStop(1, "#0c1d4e");
        g.fillStyle = grad; g.fillRect(0, 0, w, h);
        g.fillStyle = "rgba(120,200,255,0.25)";
        for (let i = 0; i < 26; i += 1) { g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 8 + Math.random() * 26, 3 + Math.random() * 8, 0, 0, Math.PI * 2); g.fill(); }
      }),
      metalness: 0.25, roughness: 0.5, emissive: "#0a1e46", emissiveIntensity: 0.5,
    }),
  );
  planet.position.set(-7.5, 3.2, -14);
  scene.add(planet);
  const ringP = new THREE.Mesh(
    new THREE.TorusGeometry(5.4, 0.4, 2, 80),
    new THREE.MeshStandardMaterial({ color: "#8a6bd8", metalness: 0.6, roughness: 0.35, emissive: "#3a2470", emissiveIntensity: 0.5 }),
  );
  ringP.position.set(8.5, 4.4, -18);
  ringP.rotation.x = 1.15;
  ringP.rotation.y = -0.4;
  scene.add(ringP);
  // candlestick constellations
  for (let c = 0; c < 3; c += 1) {
    const cluster = new THREE.Group();
    const cx = (c - 1) * 6.5, cy = 1.5 + c * 0.8, cz = -6 - c * 5;
    for (let i = 0; i < 5; i += 1) {
      const green = i % 2 === 0;
      const candle = candlestick(THREE, 0.32, 0.9 + Math.random() * 1.4, green ? "60,255,150" : "255,80,95", green ? "#2ce08a" : "#ff5563");
      candle.position.set(i * 0.9 - 1.8, i * 0.5 - 1.0, 0);
      cluster.add(candle);
    }
    const pts: [number, number, number][] = Array.from({ length: 5 }, (_, i) => [i * 0.9 - 1.8, i * 0.5 - 1.0, 0]);
    cluster.add(priceLine(THREE, pts, "#7fd0ff", 0.75));
    cluster.position.set(cx, cy, cz);
    scene.add(cluster);
  }
  // golden energy arc
  const arcCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-10, 0.5, -4), new THREE.Vector3(-4, 3.6, -7),
    new THREE.Vector3(2, 1.2, -9), new THREE.Vector3(8, 4.2, -10), new THREE.Vector3(11, 1.8, -8),
  ]);
  const arc = new THREE.Mesh(
    new THREE.TubeGeometry(arcCurve, 64, 0.05, 8, false),
    new THREE.MeshBasicMaterial({ color: "#ffcf6a", transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending }),
  );
  scene.add(arc);
  const dustGold = stars(THREE, 260, [44, 20, 40], 0.16, "255,205,120", 0.7); dustGold.position.set(0, 3, -8); scene.add(dustGold);
  const dustBlue = stars(THREE, 260, [44, 20, 40], 0.16, "130,170,255", 0.7); dustBlue.position.set(0, 3, -8); scene.add(dustBlue);
  return {
    scene, camera,
    update(t, dt) {
      planet.rotation.y = t * 0.06;
      ringP.rotation.z = t * 0.05;
      arc.material.opacity = 0.6 + 0.35 * Math.sin(t * 2.2);
      dustGold.rotation.y += dt * 0.06;
      dustBlue.rotation.y -= dt * 0.05;
      const a = t * 0.09;
      camera.position.set(Math.sin(a) * 13, 3.6 + Math.sin(t * 0.11) * 0.7, Math.cos(a) * 13 + 4);
      camera.lookAt(0, 2.8, -9);
    },
  };
};

export type { SceneBuilder };

export const SCENE_BUILDERS: Record<string, SceneBuilder> = {
  "anim:bull-vs-bear": bullVsBear,
  "anim:trading-universe": tradingUniverse,
  "anim:golden-empire": goldenEmpire,
  "anim:bitcoin-dimension": bitcoinDimension,
  "anim:wall-street-3d": wallStreet3d,
  "anim:neon-market": neonMarket,
  "anim:liquid-chrome": liquidChrome,
  "anim:cyberpunk-trader": cyberpunkTrader,
  "anim:diamond-vault": diamondVault,
  "anim:cosmic-finance": cosmicFinance,
};
