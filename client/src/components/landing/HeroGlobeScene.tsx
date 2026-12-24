/**
 * P237 — the actual Three.js/R3F scene behind HeroGlobe (lazy-loaded chunk:
 * three + fiber only enter the bundle when the hero mounts). Self-contained:
 * procedural canvas textures — no network assets, no CDN.
 */
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { Canvas, useFrame } from "@react-three/fiber";

/* ---------------------------------------------------------------- */
/* procedural equirectangular earth textures (deterministic)          */
/* ---------------------------------------------------------------- */
const TEX_W = 1024;
const TEX_H = 512;

// stylized continent outlines [lon, lat] — deliberately low-poly "premium
// fintech globe" shapes, not cartography
const LAND: [number, number][][] = [
  // North America
  [[-168,66],[-140,70],[-120,72],[-95,74],[-80,70],[-60,62],[-55,48],[-75,42],[-80,30],[-95,25],[-105,22],[-115,30],[-125,40],[-140,58]],
  // Greenland
  [[-45,82],[-25,80],[-20,72],[-40,62],[-55,66],[-52,76]],
  // South America
  [[-80,10],[-60,12],[-45,-2],[-38,-10],[-40,-22],[-55,-35],[-70,-40],[-75,-20]],
  // Europe
  [[-10,60],[10,66],[30,66],[40,55],[35,45],[25,42],[15,38],[0,45],[-10,52]],
  // Africa
  [[-15,35],[15,35],[32,32],[42,15],[50,8],[42,-8],[35,-18],[25,-32],[18,-34],[12,-20],[8,-2],[-8,5],[-15,20]],
  // Asia (incl. India wedge)
  [[40,55],[60,70],[90,72],[120,72],[140,68],[155,62],[140,55],[130,42],[122,30],[108,22],[95,15],[78,8],[68,22],[58,25],[45,35]],
  // Indonesia / SE Asia islands
  [[95,5],[115,2],[130,-3],[140,-6],[128,-9],[110,-8],[98,-2]],
  // Japan + UK small blobs
  [[130,32],[137,36],[141,42],[140,46],[134,34]],
  [[-8,54],[-4,58],[0,58],[-2,50],[-8,50]],
  // Australia
  [[114,-22],[122,-16],[135,-12],[145,-15],[150,-24],[146,-36],[134,-38],[120,-34]],
];

const px = (lon: number) => ((lon + 180) / 360) * TEX_W;
const py = (lat: number) => ((90 - lat) / 180) * TEX_H;

function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function tracePoly(ctx: CanvasRenderingContext2D, poly: [number, number][]) {
  ctx.beginPath();
  poly.forEach(([lon, lat], i) => (i === 0 ? ctx.moveTo(px(lon), py(lat)) : ctx.lineTo(px(lon), py(lat))));
  ctx.closePath();
  ctx.fill();
}

function buildTextures(): { day: THREE.CanvasTexture; lights: THREE.CanvasTexture } {
  // ---- day map: deep ocean + stylized slate-teal continents ----
  const day = document.createElement("canvas");
  day.width = TEX_W; day.height = TEX_H;
  const d = day.getContext("2d")!;
  const ocean = d.createLinearGradient(0, 0, 0, TEX_H);
  ocean.addColorStop(0, "#0a1526");
  ocean.addColorStop(0.5, "#0c1a30");
  ocean.addColorStop(1, "#0a1526");
  d.fillStyle = ocean;
  d.fillRect(0, 0, TEX_W, TEX_H);
  d.fillStyle = "#16324a";
  for (const poly of LAND) tracePoly(d, poly);
  // subtle land highlight pass (north-lit feel)
  d.fillStyle = "rgba(70,110,150,0.16)";
  d.save();
  d.translate(0, -3);
  for (const poly of LAND) tracePoly(d, poly);
  d.restore();
  // faint polar caps
  const cap = d.createLinearGradient(0, 0, 0, 60);
  cap.addColorStop(0, "rgba(200,220,240,0.22)");
  cap.addColorStop(1, "rgba(200,220,240,0)");
  d.fillStyle = cap;
  d.fillRect(0, 0, TEX_W, 60);

  // ---- night-light emissive map: warm dots on land only ----
  const lights = document.createElement("canvas");
  lights.width = TEX_W; lights.height = TEX_H;
  const l = lights.getContext("2d")!;
  l.fillStyle = "#000";
  l.fillRect(0, 0, TEX_W, TEX_H);
  const rnd = mulberry32(7);
  const mask = document.createElement("canvas");
  mask.width = TEX_W; mask.height = TEX_H;
  const m = mask.getContext("2d")!;
  m.fillStyle = "#fff";
  for (const poly of LAND) tracePoly(m, poly);
  const land = m.getImageData(0, 0, TEX_W, TEX_H).data;
  const isLand = (x: number, y: number) => land[(y * TEX_W + x) * 4] > 128;
  for (let i = 0; i < 1500; i++) {
    const x = Math.floor(rnd() * TEX_W);
    const y = Math.floor(rnd() * TEX_H * 0.86); // no lights in the far south
    if (!isLand(x, y)) continue;
    const r = 0.7 + rnd() * 1.5;
    const a = 0.3 + rnd() * 0.6;
    l.fillStyle = `rgba(255,214,150,${a.toFixed(2)})`;
    l.beginPath();
    l.arc(x, y, r, 0, Math.PI * 2);
    l.fill();
  }

  const mk = (c: HTMLCanvasElement) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  return { day: mk(day), lights: mk(lights) };
}

let textureCache: { day: THREE.CanvasTexture; lights: THREE.CanvasTexture } | null = null;

/* ---------------------------------------------------------------- */
/* atmosphere fresnel shell (additive BackSide)                        */
/* ---------------------------------------------------------------- */
function Atmosphere() {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: `
          varying vec3 vN;
          void main() {
            vN = normalize(normalMatrix * normal);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: `
          varying vec3 vN;
          void main() {
            float i = pow(max(0.72 - dot(vN, vec3(0.0, 0.0, 1.0)), 0.0), 2.4);
            gl_FragColor = vec4(0.30, 0.62, 1.0, 1.0) * i;
          }`,
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    [],
  );
  return (
    <mesh scale={1.18} material={mat}>
      <sphereGeometry args={[1, 48, 48]} />
    </mesh>
  );
}

function Ring({ radius, tilt, speed, color, opacity }: { radius: number; tilt: number; speed: number; color: string; opacity: number }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((_, delta) => {
    if (ref.current) ref.current.rotation.z += delta * speed;
  });
  return (
    <mesh ref={ref} rotation={[tilt, 0.25, 0]}>
      <ringGeometry args={[radius, radius + 0.012, 160]} />
      <meshBasicMaterial color={color} transparent opacity={opacity} side={THREE.DoubleSide} depthWrite={false} />
    </mesh>
  );
}

function Particles() {
  const ref = useRef<THREE.Points>(null);
  const geo = useMemo(() => {
    const rnd = mulberry32(21);
    const n = 520;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const r = 2.0 + rnd() * 1.3;
      const th = rnd() * Math.PI * 2;
      const ph = Math.acos(2 * rnd() - 1);
      pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      pos[i * 3 + 1] = r * Math.cos(ph) * 0.72;
      pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);
  useFrame((_, delta) => {
    if (ref.current) ref.current.rotation.y += delta * 0.03;
  });
  return (
    <points ref={ref} geometry={geo}>
      <pointsMaterial size={0.014} color="#9fc4ff" transparent opacity={0.5} blending={THREE.AdditiveBlending} depthWrite={false} sizeAttenuation />
    </points>
  );
}

function Earth({ reduced }: { reduced: boolean }) {
  const group = useRef<THREE.Group>(null);
  const earth = useRef<THREE.Mesh>(null);
  const mouse = useRef({ x: 0, y: 0 });
  // window-level parallax — the hero container is decorative and intentionally
  // pointer-events-none, so fiber's canvas pointer would never fire
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      mouse.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      mouse.current.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => window.removeEventListener("mousemove", onMove);
  }, []);
  const tex = useMemo(() => (textureCache ??= buildTextures()), []);
  useFrame((_, delta) => {
    if (!group.current) return;
    if (!reduced) {
      if (earth.current) earth.current.rotation.y += delta * 0.045; // slow continuous spin (~140s/rev)
      const targetY = mouse.current.x * 0.14;
      const targetX = -mouse.current.y * 0.08;
      group.current.rotation.y += (targetY - group.current.rotation.y) * Math.min(1, delta * 2.2);
      group.current.rotation.x += (targetX - group.current.rotation.x) * Math.min(1, delta * 2.2);
    }
  });
  return (
    <group ref={group} rotation={[0.22, 0, 0.08]}>
      <mesh ref={earth}>
        <sphereGeometry args={[1, 64, 64]} />
        <meshStandardMaterial map={tex.day} emissiveMap={tex.lights} emissive={new THREE.Color("#ffd9a0")} emissiveIntensity={0.9} roughness={0.92} metalness={0.04} />
      </mesh>
      <Atmosphere />
      <Ring radius={1.42} tilt={1.18} speed={0.1} color="#7fb4ff" opacity={0.30} />
      <Ring radius={1.66} tilt={1.38} speed={-0.07} color="#e6c98f" opacity={0.18} />
      <Particles />
    </group>
  );
}

export default function HeroGlobeScene({ reduced }: { reduced: boolean }) {
  return (
    <Canvas
      camera={{ position: [0, 0.35, 3.35], fov: 42 }}
      dpr={[1, 1.75]}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      style={{ position: "absolute", inset: 0 }}
    >
      <ambientLight intensity={0.3} />
      <directionalLight position={[4, 2.4, 3]} intensity={2.4} color="#fff2dd" />
      <pointLight position={[-3, -1.2, -2]} intensity={0.55} color="#4d9fff" />
      <Earth reduced={reduced} />
    </Canvas>
  );
}
