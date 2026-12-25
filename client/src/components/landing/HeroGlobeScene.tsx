/**
 * P237/P238 — the actual Three.js/R3F scene behind HeroGlobe (lazy-loaded
 * chunk: three + fiber only enter the bundle when the hero mounts).
 * Self-contained: procedural canvas textures — no network assets, no CDN.
 *
 * P238 (owner) — CINEMATIC REALISM PASS:
 *  - higher-detail continents + more islands, two-tone land, ocean glint
 *    (Phong specular), soft procedural cloud layer on its own sphere,
 *    clustered city lights, an inner atmospheric rim in addition to the
 *    outer fresnel shell, a third wide faint orbital ring and glowing
 *    light-trails riding the rings;
 *  - `paused` (offscreen) switches the render loop off entirely;
 *  - reduced-motion keeps everything static (no spin, no trails, no parallax).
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
// fintech globe" shapes, not cartography (P238 adds vertices + islands)
const LAND: [number, number][][] = [
  // North America (more coastline detail)
  [[-168,66],[-158,71],[-140,70],[-128,71],[-120,72],[-110,73],[-95,74],[-85,72],[-80,70],[-70,62],[-60,62],[-55,48],[-66,44],[-75,42],[-80,32],[-81,25],[-90,29],[-95,25],[-97,22],[-105,22],[-110,26],[-115,30],[-122,37],[-125,40],[-132,55],[-140,58],[-152,60]],
  // Greenland
  [[-45,82],[-25,80],[-20,72],[-30,68],[-40,62],[-48,64],[-52,70],[-55,76]],
  // South America
  [[-80,10],[-72,12],[-60,12],[-50,5],[-45,-2],[-38,-6],[-35,-12],[-40,-22],[-48,-28],[-55,-35],[-62,-40],[-70,-42],[-75,-30],[-78,-15],[-80,0]],
  // Europe + Scandinavia
  [[-10,60],[-5,62],[5,64],[10,66],[18,68],[28,68],[30,62],[38,56],[40,50],[35,45],[28,42],[20,40],[15,38],[8,44],[0,45],[-8,48],[-10,52]],
  // UK + Ireland
  [[-10,51],[-6,54],[-5,58],[-2,58],[0,53],[-3,50]],
  [[-10,52],[-9,55],[-7,55],[-8,52]],
  // Iceland
  [[-24,65],[-18,66],[-14,65],[-18,63]],
  // Africa (more detail)
  [[-15,35],[-5,36],[10,37],[20,33],[32,32],[36,25],[42,15],[50,10],[42,2],[40,-6],[35,-16],[32,-24],[25,-32],[19,-34],[14,-26],[12,-16],[8,-2],[0,4],[-8,5],[-14,14],[-17,22]],
  // Madagascar
  [[44,-12],[50,-16],[48,-24],[44,-25],[43,-18]],
  // Asia (incl. India wedge)
  [[40,55],[50,60],[60,70],[75,73],[90,72],[105,73],[120,72],[135,70],[145,64],[155,60],[148,55],[140,52],[132,44],[126,38],[122,30],[115,24],[108,20],[100,14],[95,10],[85,8],[78,8],[72,20],[65,24],[58,26],[52,30],[45,36],[42,44]],
  // Arabia
  [[36,30],[42,28],[52,24],[56,22],[54,16],[45,13],[39,17],[35,24]],
  // SE Asia islands
  [[95,5],[105,3],[115,1],[122,-2],[130,-3],[138,-5],[141,-8],[132,-9],[120,-9],[108,-7],[98,-3]],
  // Japan
  [[130,32],[135,34],[139,36],[141,40],[142,44],[139,43],[134,36],[130,34]],
  // Philippines
  [[120,18],[124,14],[126,8],[122,7],[119,12]],
  // Sri Lanka
  [[80,9],[82,7],[81,6],[79,8]],
  // Australia + NZ
  [[114,-22],[120,-18],[128,-14],[135,-12],[142,-12],[147,-18],[151,-24],[150,-30],[146,-37],[140,-38],[132,-34],[124,-34],[117,-32]],
  [[167,-45],[172,-42],[174,-38],[172,-35],[168,-42]],
  // Antarctica band (wavy-ish top edge, full width)
  [[-180,-70],[-150,-72],[-120,-71],[-90,-73],[-60,-72],[-30,-73],[0,-71],[30,-72],[60,-71],[90,-72],[120,-71],[150,-72],[180,-70],[180,-89],[-180,-89]],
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

// population-weighted boxes for the night lights: [lonMin, lonMax, latMin, latMax, weight]
const HOTSPOTS: [number, number, number, number, number][] = [
  [-82, -68, 28, 45, 0.14], // US east
  [-124, -102, 30, 46, 0.08], // US west
  [-52, -38, -28, -12, 0.05], // Brazil coast
  [-10, 28, 40, 56, 0.16], // Europe
  [32, 56, 24, 42, 0.07], // Middle East
  [62, 92, 6, 34, 0.14], // India
  [98, 126, 18, 42, 0.16], // East Asia
  [128, 142, 32, 40, 0.06], // Japan
  [100, 108, 4, 16, 0.05], // SE Asia
  [-12, -2, 55, 62, 0.03], // UK
];

function buildTextures(): { day: THREE.CanvasTexture; lights: THREE.CanvasTexture; clouds: THREE.CanvasTexture } {
  // ---- day map: layered deep ocean + two-tone stylized continents ----
  const day = document.createElement("canvas");
  day.width = TEX_W; day.height = TEX_H;
  const d = day.getContext("2d")!;
  const ocean = d.createLinearGradient(0, 0, 0, TEX_H);
  ocean.addColorStop(0, "#0a1526");
  ocean.addColorStop(0.5, "#0e1d36");
  ocean.addColorStop(1, "#0a1526");
  d.fillStyle = ocean;
  d.fillRect(0, 0, TEX_W, TEX_H);
  // faint ocean depth streaks (subtle horizontal washes)
  const rnd0 = mulberry32(3);
  for (let i = 0; i < 26; i++) {
    const y = rnd0() * TEX_H;
    const h = 6 + rnd0() * 26;
    d.fillStyle = `rgba(30,58,96,${(0.05 + rnd0() * 0.06).toFixed(3)})`;
    d.fillRect(0, y, TEX_W, h);
  }
  d.fillStyle = "#17344d";
  for (const poly of LAND) tracePoly(d, poly);
  // land highlight + soft edge glow
  d.save();
  d.shadowColor = "rgba(90,140,190,0.5)";
  d.shadowBlur = 6;
  d.fillStyle = "rgba(78,120,162,0.20)";
  d.translate(0, -2);
  for (const poly of LAND) tracePoly(d, poly);
  d.restore();
  // polar caps
  const cap = d.createLinearGradient(0, 0, 0, 60);
  cap.addColorStop(0, "rgba(205,225,245,0.25)");
  cap.addColorStop(1, "rgba(205,225,245,0)");
  d.fillStyle = cap;
  d.fillRect(0, 0, TEX_W, 60);

  // ---- night-light emissive map: warm dots, population-weighted ----
  const lights = document.createElement("canvas");
  lights.width = TEX_W; lights.height = TEX_H;
  const l = lights.getContext("2d")!;
  l.fillStyle = "#000";
  l.fillRect(0, 0, TEX_W, TEX_H);
  const mask = document.createElement("canvas");
  mask.width = TEX_W; mask.height = TEX_H;
  const m = mask.getContext("2d")!;
  m.fillStyle = "#fff";
  for (const poly of LAND) tracePoly(m, poly);
  const land = m.getImageData(0, 0, TEX_W, TEX_H).data;
  const isLand = (x: number, y: number) => land[(y * TEX_W + x) * 4] > 128;
  const rnd = mulberry32(7);
  const pickSpot = (): [number, number] => {
    if (rnd() < 0.62) {
      // weighted hotspot pick
      let r = rnd() * HOTSPOTS.reduce((a, h) => a + h[4], 0);
      for (const [lo0, lo1, la0, la1, w] of HOTSPOTS) {
        r -= w;
        if (r <= 0) return [lo0 + rnd() * (lo1 - lo0), la0 + rnd() * (la1 - la0)];
      }
    }
    return [rnd() * 360 - 180, rnd() * 130 - 55];
  };
  for (let i = 0; i < 3200; i++) {
    const [lon, lat] = pickSpot();
    const x = Math.floor(px(lon));
    const y = Math.floor(py(lat));
    if (x < 0 || x >= TEX_W || y < 0 || y >= TEX_H || !isLand(x, y)) continue;
    const r = 0.6 + rnd() * 1.5;
    const a = 0.28 + rnd() * 0.62;
    l.fillStyle = `rgba(255,214,150,${a.toFixed(2)})`;
    l.beginPath();
    l.arc(x, y, r, 0, Math.PI * 2);
    l.fill();
    // micro glow around brighter towns
    if (rnd() < 0.14) {
      l.fillStyle = `rgba(255,190,110,${(a * 0.3).toFixed(2)})`;
      l.beginPath();
      l.arc(x, y, r * 2.6, 0, Math.PI * 2);
      l.fill();
    }
  }

  // ---- cloud map: soft white blobs, mid-latitudes, transparent bg ----
  const clouds = document.createElement("canvas");
  clouds.width = TEX_W; clouds.height = TEX_H;
  const c = clouds.getContext("2d")!;
  const rndC = mulberry32(11);
  for (let i = 0; i < 240; i++) {
    const lon = rndC() * 360 - 180;
    const lat = 78 - rndC() * 156; // avoid the extreme poles
    const x = px(lon);
    const y = py(lat);
    const w = 26 + rndC() * 90;
    const h = 7 + rndC() * 20;
    const a = 0.16 + rndC() * 0.4;
    c.save();
    c.translate(x, y);
    c.rotate((rndC() - 0.5) * 0.7);
    const g = c.createRadialGradient(0, 0, 1, 0, 0, w);
    g.addColorStop(0, `rgba(255,255,255,${a.toFixed(2)})`);
    g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g;
    c.filter = "blur(6px)";
    c.beginPath();
    c.ellipse(0, 0, w, h, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  const mk = (cnv: HTMLCanvasElement) => {
    const t = new THREE.CanvasTexture(cnv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  return { day: mk(day), lights: mk(lights), clouds: mk(clouds) };
}

let textureCache: { day: THREE.CanvasTexture; lights: THREE.CanvasTexture; clouds: THREE.CanvasTexture } | null = null;

/* ---------------------------------------------------------------- */
/* atmosphere: outer fresnel shell + inner limb rim                    */
/* ---------------------------------------------------------------- */
function fresnelMaterial(side: THREE.Side, power: number, intensity: number) {
  return new THREE.ShaderMaterial({
    vertexShader: `
      varying vec3 vN;
      void main() {
        vN = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec3 vN;
      void main() {
        float i = pow(max(0.72 - dot(vN, vec3(0.0, 0.0, 1.0)), 0.0), ${power.toFixed(1)});
        gl_FragColor = vec4(0.30, 0.62, 1.0, 1.0) * i * ${intensity.toFixed(2)};
      }`,
    side,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
}

function Atmosphere() {
  const outer = useMemo(() => fresnelMaterial(THREE.BackSide, 2.4, 1.0), []);
  const inner = useMemo(() => fresnelMaterial(THREE.FrontSide, 3.6, 0.55), []);
  return (
    <>
      <mesh scale={1.19} material={outer}>
        <sphereGeometry args={[1, 48, 48]} />
      </mesh>
      <mesh scale={1.015} material={inner}>
        <sphereGeometry args={[1, 48, 48]} />
      </mesh>
    </>
  );
}

/* ring + glowing light-trail riding the same tilted, spinning frame */
function Ring({ radius, tilt, speed, color, opacity, trail, reduced }: {
  radius: number; tilt: number; speed: number; color: string; opacity: number; trail: number | null; reduced: boolean;
}) {
  const spin = useRef<THREE.Group>(null);
  const dot = useRef<THREE.Mesh>(null);
  useFrame((state, delta) => {
    if (reduced) return;
    if (spin.current) spin.current.rotation.z += delta * speed * 0.25;
    if (dot.current) {
      const a = state.clock.elapsedTime * (speed * 3) + radius * 2.4;
      dot.current.position.set(Math.cos(a) * radius, Math.sin(a) * radius, 0);
    }
  });
  return (
    <group rotation={[tilt, 0.25, 0]}>
      <group ref={spin}>
        <mesh>
          <ringGeometry args={[radius, radius + 0.012, 160]} />
          <meshBasicMaterial color={color} transparent opacity={opacity} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
        {trail !== null && !reduced && (
          <mesh ref={dot}>
            <sphereGeometry args={[0.02, 8, 8]} />
            <meshBasicMaterial color={trail ? "#ffe9b8" : "#bfe0ff"} transparent opacity={0.95} blending={THREE.AdditiveBlending} depthWrite={false} />
          </mesh>
        )}
      </group>
    </group>
  );
}

function Particles({ reduced }: { reduced: boolean }) {
  const ref = useRef<THREE.Points>(null);
  const geo = useMemo(() => {
    const rnd = mulberry32(21);
    const n = 560;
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
    if (ref.current && !reduced) ref.current.rotation.y += delta * 0.03;
  });
  return (
    <points ref={ref} geometry={geo}>
      <pointsMaterial size={0.014} color="#9fc4ff" transparent opacity={0.5} blending={THREE.AdditiveBlending} depthWrite={false} sizeAttenuation />
    </points>
  );
}

function Earth({ reduced, paused }: { reduced: boolean; paused: boolean }) {
  const group = useRef<THREE.Group>(null);
  const earth = useRef<THREE.Mesh>(null);
  const cloudMesh = useRef<THREE.Mesh>(null);
  const mouse = useRef({ x: 0, y: 0 });
  // window-level parallax — the hero container is decorative and intentionally
  // pointer-events-none, so fiber's canvas pointer would never fire
  useEffect(() => {
    if (reduced) return;
    const onMove = (e: MouseEvent) => {
      mouse.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      mouse.current.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => window.removeEventListener("mousemove", onMove);
  }, [reduced]);
  const tex = useMemo(() => (textureCache ??= buildTextures()), []);
  useFrame((_, delta) => {
    if (!group.current || reduced || paused) return;
    if (earth.current) earth.current.rotation.y += delta * 0.045; // slow continuous spin (~140s/rev)
    if (cloudMesh.current) cloudMesh.current.rotation.y += delta * 0.062; // clouds drift faster
    const targetY = mouse.current.x * 0.14;
    const targetX = -mouse.current.y * 0.08;
    group.current.rotation.y += (targetY - group.current.rotation.y) * Math.min(1, delta * 2.2);
    group.current.rotation.x += (targetX - group.current.rotation.x) * Math.min(1, delta * 2.2);
  });
  return (
    <group ref={group} rotation={[0.22, 0, 0.08]}>
      <mesh ref={earth}>
        <sphereGeometry args={[1, 72, 72]} />
        <meshPhongMaterial map={tex.day} specularMap={tex.day} specular={new THREE.Color("#1e3350")} shininess={22} emissiveMap={tex.lights} emissive={new THREE.Color("#ffd9a0")} emissiveIntensity={0.95} />
      </mesh>
      {/* P238 — soft procedural cloud layer, drifting slightly faster */}
      <mesh ref={cloudMesh} scale={1.024}>
        <sphereGeometry args={[1, 48, 48]} />
        <meshLambertMaterial map={tex.clouds} transparent opacity={0.5} depthWrite={false} />
      </mesh>
      <Atmosphere />
      <Ring radius={1.42} tilt={1.18} speed={0.1} color="#7fb4ff" opacity={0.30} trail={1} reduced={reduced} />
      <Ring radius={1.66} tilt={1.38} speed={-0.07} color="#e6c98f" opacity={0.18} trail={0} reduced={reduced} />
      {/* P238 — wide faint outer ring for depth */}
      <Ring radius={1.95} tilt={1.05} speed={0.045} color="#7fb4ff" opacity={0.10} trail={null} reduced={reduced} />
      <Particles reduced={reduced} />
    </group>
  );
}

export default function HeroGlobeScene({ reduced, paused }: { reduced: boolean; paused?: boolean }) {
  return (
    <Canvas
      camera={{ position: [0, 0.35, 3.35], fov: 42 }}
      dpr={[1, 1.75]}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      frameloop={paused ? "never" : "always"}
      style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
    >
      <ambientLight intensity={0.3} />
      <directionalLight position={[4, 2.4, 3]} intensity={2.4} color="#fff2dd" />
      <pointLight position={[-3, -1.2, -2]} intensity={0.55} color="#4d9fff" />
      <Earth reduced={reduced} paused={paused === true} />
    </Canvas>
  );
}
