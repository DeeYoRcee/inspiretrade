/**
 * P272 — the FACH-Glass hero (owner: "make the homepage like the uploaded
 * facet-glass file, 1:1"). A full port of the reference single-file scene to
 * React: a tilted glass panel cut into Voronoi shards, InspireTrade content
 * printed on the glass, pointer-lean drift, hover lift, a shatter transition
 * into the "how it works" definitions view and the fly-back.
 *
 * Fidelity notes:
 *  - three.js is imported locally (already in the bundle via other scenes);
 *  - VW/VH follow the hero section box (the page scrolls below the hero,
 *    the reference's body overflow:hidden is NOT applied to the document);
 *  - the scene pauses when the hero scrolls offscreen or the tab hides;
 *  - no WebGL or prefers-reduced-motion → the reference's flat CSS fallback;
 *  - all copy is InspireTrade's real content (rules from the actual
 *    challenge config: 10% step-1 target, 5% step-2, 6% max drawdown, 3%
 *    daily loss, 80% split, up to $1,000,000 funding).
 */
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

const FALLBACK_HINT = /Firefox\/([0-9]+)/.test(navigator.userAgent) && !(Number((navigator.userAgent.match(/Firefox\/([0-9]+)/) || [])[1]) >= 95);

/* the five REAL InspireTrade facts shown after the shatter */
const TERMS = [
  ["Two-Step Challenge", "Pass Phase 1 with a 10% profit target, then confirm consistency in Phase 2 (5%) under the same risk limits. No time limits — trade at your own pace."],
  ["Max drawdown", "A 6% overall drawdown and a 3% daily loss limit are enforced server-side on every account. Both are computed from balance and equity in real time."],
  ["Profit split", "Traders keep 80% of the profits on funded accounts, with payouts reviewed and settled through the payout queue."],
  ["Funded account", "Prove the rules and get funded — challenge accounts scale up to $1,000,000 in simulated capital, with the same engine as the live terminal."],
  ["Payout certificate", "Every approved payout is recorded and issued as a verifiable certificate — the history stays in your account permanently."],
];

export function FacetHero({ reduced, onSignup, onLogin }: {
  reduced?: boolean;
  onSignup: () => void;
  onLogin: () => void;
}) {
  const hostRef = useRef<HTMLElement>(null);
  const [nogl, setNogl] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const RM = reduced || matchMedia("(prefers-reduced-motion: reduce)").matches;
    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch { /* keep null → fallback */ }
    if (!renderer || RM) { setNogl(true); return; }

    const canvas = renderer.domElement;
    canvas.className = "absolute inset-0 h-full w-full";
    canvas.setAttribute("aria-hidden", "true");
    host.querySelector(".facet-gl-slot")!.appendChild(canvas);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    const pm = new THREE.PMREMGenerator(renderer);
    const envTex = pm.fromScene(new RoomEnvironment(), 0.03).texture;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050507);
    scene.environment = envTex;
    const camera = new THREE.PerspectiveCamera(30, 1, 10, 20000);

    scene.environmentIntensity = 0.42;
    const key = new THREE.DirectionalLight(0xe6eeff, 0.55); key.position.set(-900, 1400, 1600); scene.add(key);
    const glow = new THREE.PointLight(0x8f86b8, 0, 0, 1.6); scene.add(glow);

    const root = new THREE.Group(); scene.add(root);

    /* ---------- layout (from the reference, section-scoped) ---------- */
    let VW = host.clientWidth, VH = host.clientHeight, S = 1;
    let BW = 0, NH = 0, GAP = 0, PW = 0, PH = 0, R = 0, T = 0, BEV = 0, blockTop = 0, panelTop = 0;
    function layout() {
      VW = host!.clientWidth; VH = host!.clientHeight;
      const mx = VW < 760 ? 16 : Math.max(16, VW * 0.055), my = VW < 760 ? VH * 0.06 : VH * 0.085;
      BW = VW - 2 * mx; const BH = VH - 2 * my;
      S = BW / 1730;
      NH = Math.round(Math.max(56, BH * 0.108)); GAP = Math.max(8, 14 * S);
      PW = BW; PH = BH - NH - GAP;
      R = Math.max(10, 20 * S); T = Math.max(8, 13 * S); BEV = Math.max(2, 2.6 * S);
      blockTop = BH / 2; panelTop = blockTop - NH - GAP;
      const dist = (VH / 2) / Math.tan(THREE.MathUtils.degToRad(15));
      camera.aspect = VW / VH; camera.position.set(0, 0, dist); camera.near = dist / 20; camera.far = dist * 10; camera.updateProjectionMatrix();
      renderer!.setSize(VW, VH, false);
    }

    /* ---------- page textures (content printed on the glass) ---------- */
    const DPR = Math.min(2, Math.max(1.5, window.devicePixelRatio));
    const pageCv = document.createElement("canvas"), navCv = document.createElement("canvas");
    const pageTex = new THREE.CanvasTexture(pageCv), navTex = new THREE.CanvasTexture(navCv);
    for (const t of [pageTex, navTex]) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; }
    const hov = { open: false, read: false, nav: "" };
    function L() {
      const M = VW < 760, f = M ? PW / 620 : PW / 1730, x0 = (M ? 28 : 70) * f;
      const h1 = Math.round(Math.min(PW * (M ? 0.2 : 0.078), PH * 0.2));
      return {
        eyebrow: { x: x0, y: PH * 0.135, s: Math.max(9, 11 * f), ls: 0.2 },
        h1: { x: x0 - h1 * 0.04, y: PH * 0.2, s: h1, lh: h1 * 0.97 },
        sub: {
          x: x0, y: PH * 0.2 + h1 * 0.97 * 2 + h1 * 0.3, s: Math.max(11, 15.5 * f), lh: Math.max(15, 24 * f),
          lines: M
            ? ["Free Trading Terminal, Prop Challenges,", "Journal, Rewards and more."]
            : ["Free Trading Terminal, Prop Challenges, Journal,", "Rewards and more."],
        },
        btn: { x: x0 + 12 * f, y: PH * 0.2 + h1 * 1.94 + h1 * 0.3 + Math.max(15, 24 * f) * (M ? 3 : 2) + 44 * f, w: Math.max(92, 116 * f), h: Math.max(30, 40 * f), s: Math.max(11, 13.5 * f) },
        foot: { x: x0 + 18 * f, y: PH - (M ? 30 : 34) * f, s: Math.max(9, 11 * f) },
        label: { x: PW - (M ? 24 : 64) * f, y: PH - (M ? 30 : 34) * f, s: Math.max(9, 11 * f) },
      };
    }
    const bl = (y: number, s: number, Lh = s) => y + (Lh - 1.2109 * s) / 2 + 0.96875 * s;
    function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
      c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
    }
    function drawPage() {
      pageCv.width = Math.round(PW * DPR); pageCv.height = Math.round(PH * DPR);
      const c = pageCv.getContext("2d")!; c.setTransform(DPR, 0, 0, DPR, 0, 0); c.clearRect(0, 0, PW, PH);
      const l = L(); c.textBaseline = "alphabetic";
      c.font = `500 ${l.eyebrow.s}px Inter`; c.letterSpacing = `${l.eyebrow.s * l.eyebrow.ls}px`; c.fillStyle = "rgba(255,255,255,.38)";
      c.fillText("REAL-TIME TRADING PLATFORM", l.eyebrow.x, bl(l.eyebrow.y, l.eyebrow.s));
      c.font = `500 ${l.h1.s}px Inter`; c.letterSpacing = `${-l.h1.s * 0.045}px`;
      const g = c.createLinearGradient(0, l.h1.y, 0, l.h1.y + l.h1.lh * 2); g.addColorStop(0, "#dcdce0"); g.addColorStop(1, "#bdbdc3"); c.fillStyle = g;
      c.fillText("Everything", l.h1.x, bl(l.h1.y, l.h1.s, l.h1.lh)); c.fillText("in one place.", l.h1.x, bl(l.h1.y + l.h1.lh, l.h1.s, l.h1.lh));
      c.font = `400 ${l.sub.s}px Inter`; c.letterSpacing = "0px"; c.fillStyle = "rgba(255,255,255,.56)";
      l.sub.lines.forEach((t, i) => c.fillText(t, l.sub.x, bl(l.sub.y + l.sub.lh * i, l.sub.s, l.sub.lh)));
      const b = l.btn;
      c.fillStyle = hov.open ? "#10b981" : "#d9d9dd"; rr(c, b.x, b.y, b.w, b.h, 6 * PW / 1730); c.fill();
      c.font = `500 ${b.s}px Inter`; c.fillStyle = hov.open ? "#04140a" : "#111114"; c.textBaseline = "middle"; c.textAlign = "center";
      c.fillText("Get Started", b.x + b.w / 2, b.y + b.h / 2 + 0.5);
      c.textAlign = "left"; c.fillStyle = hov.read ? "#ffffff" : "rgba(255,255,255,.88)";
      c.fillText("How it works →", b.x + b.w + 28 * PW / 1730, b.y + b.h / 2 + 0.5);
      if (hov.read) { const w = c.measureText("How it works →").width; c.fillRect(b.x + b.w + 28 * PW / 1730, b.y + b.h / 2 + b.s * 0.72, w, 1); }
      c.textBaseline = "alphabetic"; c.font = `400 ${l.foot.s}px Inter`; c.fillStyle = "rgba(255,255,255,.34)";
      c.fillText("© InspireTrade", l.foot.x, bl(l.foot.y, l.foot.s));
      c.textAlign = "right"; c.fillText("up_to_$1M_funding", l.label.x, bl(l.label.y, l.label.s)); c.textAlign = "left";
      pageTex.needsUpdate = true;
    }
    function navSpec() {
      const f = VW < 760 ? PW / 620 : PW / 1730, s = Math.max(11, 14 * f), y = NH / 2;
      const x = 58 * f;
      const items: Array<[string, string, number]> = [
        ["n-services", "Services", x + 118 * f],
        ["n-pricing", "Pricing", x + 196 * f],
        ["n-about", "About", x + 262 * f],
      ];
      return { f, s, y, x, logoX: x + 18 * f, items, sign: PW - 62 * f };
    }
    function drawNav() {
      navCv.width = Math.round(PW * DPR); navCv.height = Math.round(NH * DPR);
      const c = navCv.getContext("2d")!; c.setTransform(DPR, 0, 0, DPR, 0, 0); c.clearRect(0, 0, PW, NH);
      const n = navSpec(); c.textBaseline = "middle";
      c.fillStyle = "rgba(255,255,255,.85)"; rr(c, n.x, n.y - n.s * 0.3, n.s * 0.6, n.s * 0.6, 1.5); c.fill();
      for (const [id, txt, x] of n.items) {
        c.font = `450 ${n.s * 0.95}px Inter`;
        c.fillStyle = hov.nav === id ? "#ffffff" : "rgba(255,255,255,.6)"; c.fillText(txt, x, n.y + 0.5);
      }
      c.font = `550 ${n.s * 1.06}px Inter`; c.fillStyle = "#f2f2f4";
      c.fillText("InspireTrade", n.logoX, n.y + 0.5);
      c.font = `450 ${n.s * 0.95}px Inter`; c.textAlign = "right"; c.fillStyle = hov.nav === "n-sign" ? "#fff" : "rgba(255,255,255,.75)";
      c.fillText("Sign in", n.sign, n.y + 0.5); c.textAlign = "left";
      navTex.needsUpdate = true;
    }

    /* ---------- DOM layer (selection + hit areas) ---------- */
    const el = <T extends HTMLElement>(id: string) => host.querySelector(`#${id}`) as T;
    function placeDom() {
      const l = L();
      const set = (id: string, o: { x: number; y: number; s: number }, w?: number, h?: number) => {
        const e = el<HTMLElement>(id); e.style.left = o.x + "px"; e.style.top = o.y + "px"; e.style.fontSize = o.s + "px";
        if (w) e.style.width = w + "px"; if (h) e.style.height = h + "px";
      };
      const P = el<HTMLElement>("panelL"); P.style.width = PW + "px"; P.style.height = PH + "px";
      set("t-eyebrow", l.eyebrow); el<HTMLElement>("t-eyebrow").style.letterSpacing = l.eyebrow.ls + "em"; el<HTMLElement>("t-eyebrow").style.fontWeight = "500";
      set("t-h1", l.h1); Object.assign(el<HTMLElement>("t-h1").style, { lineHeight: l.h1.lh + "px", letterSpacing: -l.h1.s * 0.045 + "px", fontWeight: "500" });
      set("t-sub", l.sub); el<HTMLElement>("t-sub").style.lineHeight = l.sub.lh + "px"; el<HTMLElement>("t-sub").textContent = l.sub.lines.join("\n");
      set("b-open", l.btn, l.btn.w, l.btn.h); el<HTMLElement>("b-open").style.fontSize = l.btn.s + "px";
      const n = navSpec();
      const rx = l.btn.x + l.btn.w + 28 * PW / 1730; Object.assign(el<HTMLElement>("b-read").style, { left: rx - 6 + "px", top: l.btn.y + "px", height: l.btn.h + "px", width: l.btn.s * 8.6 + "px", fontSize: l.btn.s + "px" });
      set("t-foot", l.foot); set("t-label", { ...l.label, x: l.label.x - l.label.s * 10.6 });
      const N = el<HTMLElement>("navL"); N.style.width = PW + "px"; N.style.height = NH + "px";
      for (const [id, , x] of n.items) Object.assign(el<HTMLElement>(id).style, { left: x + "px", top: n.y - n.s * 0.6 + "px", fontSize: n.s + "px", height: n.s * 1.2 + "px" });
      Object.assign(el<HTMLElement>("n-logo").style, { left: n.logoX + "px", top: n.y - n.s * 0.6 + "px", fontSize: n.s * 1.06 + "px" });
      Object.assign(el<HTMLElement>("n-sign").style, { left: n.sign - n.s * 3.4 + "px", top: n.y - n.s * 0.6 + "px", fontSize: n.s + "px" });
    }
    function mapLayer(el2: HTMLElement, w: number, h: number, P: Array<{ x: number; y: number }>) {
      const [p0, p1, p2, p3] = P;
      const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, dx3 = p0.x - p1.x + p2.x - p3.x, dy1 = p1.y - p2.y, dy2 = p3.y - p2.y, dy3 = p0.y - p1.y + p2.x - p3.x;
      const den = dx1 * dy2 - dx2 * dy1, g = (dx3 * dy2 - dx2 * dy3) / den, hh = (dx1 * dy3 - dx3 * dy1) / den;
      const a = p1.x - p0.x + g * p1.x, b = p3.x - p0.x + hh * p3.x, d = p1.y - p0.y + g * p1.y, e = p3.y - p0.y + hh * p3.y;
      el2.style.transform = `matrix3d(${a / w},${d / w},0,${g / w},${b / h},${e / h},0,${hh / h},0,0,1,0,${p0.x},${p0.y},0,1)`;
    }
    const _v = new THREE.Vector3();
    function toScreen(x: number, y: number, z: number) { _v.set(x, y, z); root.localToWorld(_v); _v.project(camera); return { x: (_v.x + 1) / 2 * VW, y: (1 - _v.y) / 2 * VH }; }

    /* ---------- Voronoi cells (verbatim from the reference) ---------- */
    const PTS: Record<string, [number, number, string]> = {
      tAB: [0.22, 0, "x"], tBC: [0.515, 0, "x"], tCE: [0.84, 0, "x"], bAD: [0.34, 1, "x"], bDE: [0.865, 1, "x"],
      J0: [0.385, 0.72, "xy"], J1: [0.48, 0.62, "xy"], J2: [0.716, 0.49, "xy"],
    };
    const pts = Object.fromEntries(Object.entries(PTS).map(([k, [x, y, m]], i) => [k, { bx: x, by: y, x, y, m, ph: i * 1.37, f: 0.05 + i * 0.011 }]));
    const CELLS = [
      ["00", "tAB", "J0", "bAD", "01"],
      ["tAB", "tBC", "J1", "J0"],
      ["tBC", "tCE", "J2", "J1"],
      ["J0", "J1", "J2", "bDE", "bAD"],
      ["tCE", "10", "11", "bDE", "J2"],
    ];
    function cellPolys() {
      const W = PW, H = PH, tr = H > W;
      const P = (k: string) => { const [u, v] = k.length === 2 && !(pts as any)[k] ? [+k[0], +k[1]] : [(pts as any)[k].x, (pts as any)[k].y]; return tr ? [v * W, u * H] : [u * W, v * H]; };
      return CELLS.map((c) => { let q = c.map(P); if (tr) q = q.reverse(); return inset(q as Array<[number, number]>, GAP / 2); });
    }
    function clip(poly: Array<[number, number]>, ux: number, uy: number, cl: number) {
      const out: Array<[number, number]> = [];
      for (let k = 0; k < poly.length; k++) {
        const a = poly[k], b = poly[(k + 1) % poly.length], da = a[0] * ux + a[1] * uy - cl, db = b[0] * ux + b[1] * uy - cl;
        if (da <= 0) out.push(a);
        if (da * db < 0) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
      }
      return out;
    }
    function roundedShape(poly: Array<[number, number]>, cx: number, cy: number, r: number) {
      let P = poly.slice();
      for (let changed = true; changed && P.length > 2;) {
        changed = false;
        for (let i = 0; i < P.length; i++) { const q = P[(i + 1) % P.length]; if (Math.hypot(P[i][0] - q[0], P[i][1] - q[1]) < 1) { P.splice(i, 1); changed = true; break; } }
      }
      const sh = new THREE.Shape(), n = P.length, v = (p: [number, number]) => [p[0] - cx, -(p[1] - cy)];
      for (let i = 0; i < n; i++) {
        const p0 = v(P[(i - 1 + n) % n]), p1 = v(P[i]), p2 = v(P[(i + 1) % n]);
        const l1 = Math.hypot(p0[0] - p1[0], p0[1] - p1[1]), l2 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
        const rr2 = Math.min(r, l1 * 0.45, l2 * 0.45);
        const a = [p1[0] + (p0[0] - p1[0]) / l1 * rr2, p1[1] + (p0[1] - p1[1]) / l1 * rr2], b = [p1[0] + (p2[0] - p1[0]) / l2 * rr2, p1[1] + (p2[1] - p1[1]) / l2 * rr2];
        if (i === 0) sh.moveTo(a[0], a[1]); else sh.lineTo(a[0], a[1]);
        sh.quadraticCurveTo(p1[0], p1[1], b[0], b[1]);
      }
      sh.closePath(); return sh;
    }
    function inset(poly: Array<[number, number]>, d: number) {
      const c = poly.reduce((a, p) => [a[0] + p[0] / poly.length, a[1] + p[1] / poly.length], [0, 0]);
      let out = poly;
      for (let k = 0; k < poly.length; k++) {
        const a = poly[k], b = poly[(k + 1) % poly.length]; let nx = b[1] - a[1], ny = -(b[0] - a[0]); const l = Math.hypot(nx, ny); if (l < 1e-6) continue; nx /= l; ny /= l;
        if ((c[0] - a[0]) * nx + (c[1] - a[1]) * ny > 0) { nx = -nx; ny = -ny; }
        out = clip(out, nx, ny, a[0] * nx + a[1] * ny - d);
      }
      return out;
    }

    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x17171b, roughness: 0.36, metalness: 0, clearcoat: 0.7, clearcoatRoughness: 0.12,
      iridescence: 0.55, iridescenceIOR: 1.3, iridescenceThicknessRange: [250, 650], specularIntensity: 0.7, envMapIntensity: 1,
    });
    const glowU = { uGlowPos: { value: new THREE.Vector3() }, uGlowI: { value: 0 }, uGlowR: { value: 300 } };
    const baseOnBeforeCompile = glassMat.onBeforeCompile;
    glassMat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, glowU);
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vWPos;")
        .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vWPos; uniform vec3 uGlowPos; uniform float uGlowI; uniform float uGlowR;")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\nfloat gd = length(vWPos.xy - uGlowPos.xy) / uGlowR; totalEmissiveRadiance += vec3(.42,.37,.62) * uGlowI * exp(-gd * gd * 1.6);");
    };
    const printMat = new THREE.MeshBasicMaterial({ map: pageTex, transparent: true, depthWrite: false, toneMapped: false });
    const navPrintMat = new THREE.MeshBasicMaterial({ map: navTex, transparent: true, depthWrite: false, toneMapped: false });

    interface Piece { g: THREE.Group; glass: THREE.Mesh; print: THREE.Mesh | null; cx: number; cy: number; lift: number; liftv: number; rx: number; rxv: number; ry: number; ryv: number; hv: number; ex: any; base?: { x: number; y: number }; labelCv?: HTMLCanvasElement; labelTex?: THREE.CanvasTexture; label?: THREE.Mesh; c?: number[]; k?: number }
    const mkPiece = (mat: THREE.Material | null): Piece => {
      const g = new THREE.Group();
      const m = glassMat.clone(); m.onBeforeCompile = glassMat.onBeforeCompile; (m as any).customProgramCacheKey = () => "glass";
      const glass = new THREE.Mesh(new THREE.BufferGeometry(), m); g.add(glass);
      let print: THREE.Mesh | null = null;
      if (mat) { print = new THREE.Mesh(new THREE.BufferGeometry(), mat); print.renderOrder = 2; g.add(print); }
      root.add(g);
      return { g, glass, print, cx: 0, cy: 0, lift: 0, liftv: 0, rx: 0, rxv: 0, ry: 0, ryv: 0, hv: 0, ex: null };
    };
    const cells = CELLS.map(() => mkPiece(printMat));
    const nav = mkPiece(navPrintMat);
    const backPiece = mkPiece(null);

    function setGeom(p: Piece, poly: Array<[number, number]>, uvW: number, uvH: number, oy: number) {
      const ins = inset(poly, BEV);
      const c = ins.reduce((a, q) => [a[0] + q[0] / ins.length, a[1] + q[1] / ins.length], [0, 0]);
      p.cx = c[0]; p.cy = c[1];
      const sh = roundedShape(ins, c[0], c[1], Math.max(2, R - BEV));
      p.glass.geometry.dispose();
      p.glass.geometry = new THREE.ExtrudeGeometry(sh, { depth: T, bevelEnabled: true, bevelThickness: BEV * 1.1, bevelSize: BEV, bevelSegments: 3, curveSegments: 5 });
      if (p.print) {
        const sh2 = roundedShape(inset(poly, Math.max(1, BEV * 0.6)), c[0], c[1], Math.max(2, R - BEV * 0.6));
        const pg = new THREE.ShapeGeometry(sh2, 5), pos = pg.attributes.position, uv = pg.attributes.uv;
        for (let i = 0; i < pos.count; i++) { const X = pos.getX(i) + c[0], Y = -pos.getY(i) + c[1]; uv.setXY(i, X / uvW, 1 - Y / uvH); }
        uv.needsUpdate = true; p.print.geometry.dispose(); p.print.geometry = pg; p.print.position.z = T + BEV * 1.1 + 0.4;
      }
      p.base = { x: -PW / 2 + c[0], y: oy - c[1] };
    }

    /* ---------- state ---------- */
    let mode: "in" | "idle" | "out" | "terms" | "back" = "in", modeT = 0;
    const ptr = { x: 0.5, y: 0.5, has: false, sx: 0, sy: 0 };
    let tilt = { x: 0, y: 0 }, hovered = -1, time = 0, glowI = 0, termsO = 0, backHover = false;
    const hitPt = new THREE.Vector3();
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    function seedExplode() {
      [...cells, nav].forEach((p, i) => {
        const dx = p.base!.x / (PW / 2), dy = p.base!.y / (PH / 2);
        p.ex = {
          vx: dx * 760 * S + (Math.random() - 0.5) * 360 * S, vy: dy * 380 * S - 260 * S - Math.random() * 260 * S, vz: (420 + Math.random() * 380) * S,
          ax: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, (Math.random() - 0.5) * 0.4).normalize(), ang: (2.0 + Math.random() * 1.6) * (Math.random() < 0.5 ? -1 : 1), delay: p === nav ? 0 : 0.03 * i,
        };
      });
    }
    function rebuild() {
      const polys = cellPolys();
      cells.forEach((p, i) => setGeom(p, polys[i], PW, PH, panelTop));
      setGeom(nav, [[0, 0], [PW, 0], [PW, NH], [0, NH]], PW, NH, blockTop);
    }
    const BACK: Array<[number, number]> = [[0.147, 0.243], [0.252, 0.169], [0.287, 0.277], [0.151, 0.258]];
    function drawBackLabel() {
      const fs = Math.max(10, VW * 0.0066), w = fs * 6, h = fs * 2, cv = backPiece.labelCv || (backPiece.labelCv = document.createElement("canvas"));
      cv.width = Math.round(w * 2); cv.height = Math.round(h * 2); const c = cv.getContext("2d")!; c.scale(2, 2);
      c.font = `500 ${fs}px Inter`; c.fillStyle = backHover ? "#b9abff" : "#ffffff"; c.textBaseline = "middle"; c.textAlign = "center"; c.fillText("← Back", w / 2, h / 2 + 0.5);
      if (!backPiece.label) {
        backPiece.labelTex = new THREE.CanvasTexture(cv); backPiece.labelTex.colorSpace = THREE.SRGBColorSpace;
        backPiece.label = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: backPiece.labelTex, transparent: true, depthWrite: false, toneMapped: false }));
        backPiece.label.renderOrder = 3; backPiece.g.add(backPiece.label);
      }
      backPiece.label.scale.set(w, h, 1); backPiece.labelTex!.needsUpdate = true;
    }
    function rebuildBack() {
      const poly = BACK.map(([x, y]) => [x * VW, y * VH]);
      const k = VW / 1918, bev = Math.max(1.5, 2.4 * k);
      const ins = inset(poly as Array<[number, number]>, bev), c = ins.reduce((a, q) => [a[0] + q[0] / ins.length, a[1] + q[1] / ins.length], [0, 0]);
      backPiece.glass.geometry.dispose();
      backPiece.glass.geometry = new THREE.ExtrudeGeometry(roundedShape(ins, c[0], c[1], Math.max(6, 16 * k)), { depth: Math.max(6, 11 * k), bevelEnabled: true, bevelThickness: bev * 1.1, bevelSize: bev, bevelSegments: 3, curveSegments: 6 });
      (backPiece.glass.material as THREE.MeshPhysicalMaterial).iridescence = 0.35;
      (backPiece.glass.material as THREE.MeshPhysicalMaterial).envMapIntensity = 0.8;
      backPiece.c = c; backPiece.k = k;
      backPiece.label && (backPiece.label.position.set(0.219 * VW - c[0], -(0.238 * VH - c[1]), Math.max(6, 11 * k) + bev * 1.1 + 0.6));
      drawBackLabel(); backPiece.label!.position.set(0.219 * VW - c[0], -(0.238 * VH - c[1]), Math.max(6, 11 * k) + bev * 1.1 + 0.6);
      const B = el<HTMLElement>("back"); Object.assign(B.style, { left: 0.148 * VW + "px", top: 0.174 * VH + "px", width: (0.286 - 0.148) * VW + "px", height: (0.280 - 0.174) * VH + "px" });
    }

    function resize() { layout(); drawPage(); drawNav(); placeDom(); rebuild(); rebuildBack(); }
    resize(); seedExplode();

    /* ---------- input ---------- */
    const onMove = (e: PointerEvent) => { ptr.sx = e.clientX - host.getBoundingClientRect().left; ptr.sy = e.clientY - host.getBoundingClientRect().top; ptr.has = true; };
    const onLeave = () => { ptr.has = false; };
    host.addEventListener("pointermove", onMove, { passive: true });
    host.addEventListener("pointerleave", onLeave);
    const hoverOn = (id: string, k: "open" | "read" | "nav", v?: string) => {
      const e = el<HTMLElement>(id);
      e.addEventListener("pointerenter", () => { (hov as any)[k] = v === undefined ? true : v; k === "nav" ? drawNav() : drawPage(); });
      e.addEventListener("pointerleave", () => { (hov as any)[k] = k === "nav" ? "" : false; k === "nav" ? drawNav() : drawPage(); });
    };
    hoverOn("b-open", "open"); hoverOn("b-read", "read");
    ["n-services", "n-pricing", "n-about", "n-sign"].forEach((id) => hoverOn(id, "nav", id));
    const clickOpen = (e: Event) => { e.preventDefault(); onSignup(); };
    const clickRead = (e: Event) => { e.preventDefault(); go("out"); };
    const clickBack = () => go("back");
    el<HTMLElement>("b-open").addEventListener("click", clickOpen);
    el<HTMLElement>("b-read").addEventListener("click", clickRead);
    el<HTMLElement>("back").addEventListener("click", clickBack);
    const navClicks: Array<[HTMLElement, (e: Event) => void]> = [];
    for (const id of ["n-services", "n-pricing", "n-about"]) {
      const a = el<HTMLElement>(id);
      const fn = (e: Event) => { e.preventDefault(); const t = a.getAttribute("data-target"); if (t) document.querySelector(t)?.scrollIntoView({ behavior: "smooth" }); };
      a.addEventListener("click", fn); navClicks.push([a, fn]);
    }
    const signEl = el<HTMLElement>("n-sign");
    const signFn = (e: Event) => { e.preventDefault(); onLogin(); };
    signEl.addEventListener("click", signFn);

    function go(m: "out" | "back") {
      if (m === "out" && mode !== "idle") return; if (m === "back" && mode !== "terms") return;
      mode = m; modeT = 0;
      if (m === "out") { seedExplode(); hov.read = false; drawPage(); el<HTMLElement>("terms").classList.add("on"); }
      if (m === "back") { el<HTMLElement>("terms").classList.remove("on"); el<HTMLElement>("back").classList.remove("on"); }
    }

    /* ---------- springs + frame (verbatim) ---------- */
    const ease = {
      inCubic: (t: number) => t * t * t,
      outBack: (t: number) => { const c1 = 1.25, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
      outCubic: (t: number) => 1 - Math.pow(1 - t, 3),
    };
    function spring(p: Piece, k: "lift" | "rx" | "ry", target: number, dt: number, stiff = 170, damp = 19) {
      const v = k + "v" as "liftv" | "rxv" | "ryv";
      (p as any)[v] += (-(p[k] - target) * stiff - (p as any)[v]) * dt; p[k] += (p as any)[v] * dt;
    }
    let lastRebuild = -1;
    let visible = true;
    const io = new IntersectionObserver((es) => { visible = es[0]?.isIntersecting ?? true; }, { threshold: 0.02 });
    io.observe(host);
    const ro = new ResizeObserver(() => resize());
    ro.observe(host);
    function panelPoint() {
      ndc.set(ptr.sx / VW * 2 - 1, -(ptr.sy / VH * 2 - 1)); ray.setFromCamera(ndc, camera);
      const pl = new THREE.Plane(new THREE.Vector3(0, 0, 1), -T).applyMatrix4(root.matrixWorld);
      const hit = new THREE.Vector3();
      if (!ray.ray.intersectPlane(pl, hit)) return null; root.worldToLocal(hit);
      return { x: (hit.x + PW / 2) / PW, y: (panelTop - hit.y) / PH };
    }
    function screenToWorld(x: number, y: number) {
      ndc.set(x / VW * 2 - 1, -(y / VH * 2 - 1)); ray.setFromCamera(ndc, camera);
      const t = -camera.position.z / ray.ray.direction.z;
      return camera.position.clone().add(ray.ray.direction.clone().multiplyScalar(t));
    }
    function step(dt: number) {
      time += dt; modeT += dt;
      const pn = ptr.has && mode === "idle" ? panelPoint() : null;
      for (const q of Object.values(pts) as Array<any>) {
        let tx = q.bx + Math.sin(time * q.f * 6.283 + q.ph) * 0.03, ty = q.by + (q.m === "xy" ? Math.cos(time * q.f * 5.1 + q.ph * 1.3) * 0.05 : 0);
        if (pn) {
          const dx = (q.bx - pn.x) * PW / PH, dy = q.by - pn.y, d = Math.hypot(dx, dy);
          if (d < 0.6) { const f = 0.02 * (1 - d / 0.6); tx += dx / (d + 1e-3) * f * PH / PW; if (q.m === "xy") ty += dy / (d + 1e-3) * f; }
        }
        q.x += (tx - q.x) * Math.min(1, dt * 2.5); q.y += (ty - q.y) * Math.min(1, dt * 2.5);
      }
      if (time - lastRebuild > 1 / 45) { const polys = cellPolys(); cells.forEach((p, i) => setGeom(p, polys[i], PW, PH, panelTop)); lastRebuild = time; }
      const nx = ptr.has ? ptr.sx / VW * 2 - 1 : 0, ny = ptr.has ? -(ptr.sy / VH * 2 - 1) : 0;
      const k = 1 - Math.exp(-dt / 0.3);
      tilt.y += ((nx * 4.5 - 1.2) * Math.PI / 180 - tilt.y) * k; tilt.x += ((-ny * 3.5 + 0.8) * Math.PI / 180 - tilt.x) * k;
      root.rotation.set(tilt.x, tilt.y, 0);
      hovered = -1;
      if (ptr.has && mode === "idle") {
        ndc.set(ptr.sx / VW * 2 - 1, -(ptr.sy / VH * 2 - 1)); ray.setFromCamera(ndc, camera);
        const hit = ray.intersectObjects([...cells.map((c) => c.glass), nav.glass], false)[0];
        if (hit) { hovered = [...cells, nav].findIndex((p) => p.glass === hit.object); hitPt.copy(hit.point); }
      }
      const all = [...cells, nav];
      all.forEach((p, i) => {
        let lift = 0, rx = 0, ry = 0;
        if (i === hovered) {
          lift = (i === all.length - 1 ? 14 : 18) * S;
          const lp = root.worldToLocal(hitPt.clone()); lp.x -= p.base!.x; lp.y -= p.base!.y;
          const hx = THREE.MathUtils.clamp(lp.x / (PW * 0.14), -1, 1), hy = THREE.MathUtils.clamp(lp.y / (PH * 0.22), -1, 1);
          ry = -hx * 0.09; rx = hy * 0.09;
        }
        spring(p, "lift", lift, dt);
        p.hv = p.hv + ((i === hovered ? 1 : 0) - p.hv) * Math.min(1, dt * 7);
        (p.glass.material as THREE.MeshPhysicalMaterial).iridescence = 0.5 + p.hv * 0.5;
        (p.glass.material as THREE.MeshPhysicalMaterial).envMapIntensity = 1 + p.hv * 0.9;
        spring(p, "rx", rx, dt, 110, 15); spring(p, "ry", ry, dt, 110, 15);
        let ox = 0, oy = 0, oz = 0, ang = 0, vis = true;
        if (p.ex && (mode === "out" || mode === "terms" || mode === "in" || mode === "back")) {
          let u: number;
          if (mode === "out") u = ease.inCubic(THREE.MathUtils.clamp((modeT - p.ex.delay) / 0.72, 0, 1));
          else if (mode === "terms") u = 1;
          else { const d = (i === all.length - 1 ? 0 : 0.05 + 0.03 * i) + (mode === "back" ? 0.02 : 0.1); u = 1 - ease.outBack(THREE.MathUtils.clamp((modeT - d) / 0.72, 0, 1)); }
          const tt = u * 1.4; ox = p.ex.vx * tt; oy = p.ex.vy * tt - 420 * S * tt * tt; oz = p.ex.vz * tt; ang = p.ex.ang * u; vis = u < 0.999;
        }
        p.g.visible = vis;
        p.g.position.set(p.base!.x + ox, p.base!.y + oy, p.lift + oz);
        p.g.quaternion.setFromAxisAngle(p.ex ? p.ex.ax : new THREE.Vector3(0, 0, 1), ang);
        p.g.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(p.rx, p.ry, 0)));
      });
      if (mode === "out" && modeT > 1.0) { mode = "terms"; modeT = 0; el<HTMLElement>("back").classList.add("on"); }
      if ((mode === "in" || mode === "back") && modeT > 1.12) { mode = "idle"; modeT = 0; }
      const showBack = mode === "terms" || (mode === "out" && modeT > 0.3) || (mode === "back" && modeT < 0.3);
      const bs = mode === "back" ? 1 - ease.outCubic(Math.min(1, modeT / 0.3)) : mode === "out" ? ease.outCubic(Math.min(1, (modeT - 0.3) / 0.45)) : 1;
      backPiece.g.visible = showBack;
      if (showBack) {
        if (backPiece.g.parent !== scene) scene.attach(backPiece.g);
        backPiece.g.position.set(backPiece.c![0] - VW / 2, VH / 2 - backPiece.c![1], 0);
        backPiece.g.scale.setScalar(Math.max(0.001, 0.55 + 0.45 * bs));
        (backPiece.glass.material as THREE.MeshPhysicalMaterial).opacity = 1;
        const bx = 0.219 * VW, by = 0.228 * VH, hw = 0.07 * VW, hh = 0.055 * VH;
        const bh = mode === "terms" && ptr.has && Math.abs(ptr.sx - bx) < hw && Math.abs(ptr.sy - by) < hh;
        if (bh !== backHover) { backHover = bh; drawBackLabel(); }
        spring(backPiece as any, "rx", bh ? (ptr.sy - by) / hh * 0.12 : 0, dt, 120, 14);
        spring(backPiece as any, "ry", bh ? (ptr.sx - bx) / hw * 0.14 : 0, dt, 120, 14);
        const wob = mode === "out" ? (1 - bs) * 1.2 : 0;
        backPiece.g.rotation.set(0.08 + Math.sin(time * 1.3) * 0.03 + (backPiece as any).rx + wob * 0.6, -0.16 + Math.cos(time * 1.05) * 0.04 + (backPiece as any).ry - wob, Math.sin(time * 0.9) * 0.012);
      }
      const tTarget = mode === "terms" ? 1 : mode === "out" ? THREE.MathUtils.clamp((modeT - 0.28) / 0.4, 0, 1) : 0;
      termsO = mode === "back" ? Math.max(0, termsO - dt / 0.25) : tTarget;
      el<HTMLElement>("terms").style.opacity = termsO.toFixed(3);
      glowI += (((ptr.has && mode === "idle") ? 1 : 0) - glowI) * k;
      const gp = screenToWorld(ptr.sx, ptr.sy);
      glow.position.set(gp.x, gp.y, 260 * S); glow.intensity = 0;
      glowU.uGlowPos.value.copy(gp); glowU.uGlowI.value = glowI * 0.16; glowU.uGlowR.value = 300 * S; glow.distance = 0;
      mapLayer(el<HTMLElement>("panelL"), PW, PH, [toScreen(-PW / 2, panelTop, T), toScreen(PW / 2, panelTop, T), toScreen(PW / 2, panelTop - PH, T), toScreen(-PW / 2, panelTop - PH, T)]);
      mapLayer(el<HTMLElement>("navL"), PW, NH, [toScreen(-PW / 2, blockTop, T), toScreen(PW / 2, blockTop, T), toScreen(PW / 2, blockTop - NH, T), toScreen(-PW / 2, blockTop - NH, T)]);
      const dimDom = mode !== "idle";
      el<HTMLElement>("panelL").style.visibility = el<HTMLElement>("navL").style.visibility = dimDom ? "hidden" : "visible";
    }
    function render() { renderer!.render(scene, camera); }

    /* reduced motion: one static idle frame; otherwise the live loop */
    let raf = 0;
    mode = "idle"; [...cells, nav].forEach((p) => { p.ex = null; });
    document.fonts?.ready?.then(() => { drawPage(); drawNav(); }).catch(() => { /* fonts not ready — textures already drawn */ });
    let last = performance.now();
    const loop = (nowT: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(1 / 30, (nowT - last) / 1000); last = nowT;
      if (!visible || document.hidden) return;
      step(dt); render();
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect(); io.disconnect();
      host.removeEventListener("pointermove", onMove);
      host.removeEventListener("pointerleave", onLeave);
      el<HTMLElement>("b-open").removeEventListener("click", clickOpen);
      el<HTMLElement>("b-read").removeEventListener("click", clickRead);
      el<HTMLElement>("back").removeEventListener("click", clickBack);
      signEl.removeEventListener("click", signFn);
      navClicks.forEach(([a, fn]) => a.removeEventListener("click", fn));
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as THREE.Material | THREE.Material[];
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else if (mat) mat.dispose();
      });
      pm.dispose();
      renderer!.dispose();
      canvas.remove();
    };
  }, [reduced, onSignup, onLogin]);

  /* no-WebGL / reduced-motion fallback — the reference's flat panels */
  if (nogl) {
    return (
      <section ref={hostRef} className="facet-hero relative h-[100svh] min-h-[560px] w-full overflow-hidden bg-[#050507]">
        <div className="absolute inset-x-4 top-[6vh] bottom-[6vh] rounded-[20px] border border-white/10 bg-gradient-to-b from-[#101014] to-[#0a0a0d] p-7 sm:inset-x-[5.5vw]">
          <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-white/40">Real-time trading platform</p>
          <h1 className="mt-5 font-sans text-[clamp(2.6rem,7.5vw,5.5rem)] font-medium leading-[1.02] tracking-tight text-[#dcdce0]">
            Everything<br />in one place.
          </h1>
          <p className="mt-6 max-w-lg text-[15px] leading-relaxed text-white/55">Free Trading Terminal, Prop Challenges, Journal, Rewards and more.</p>
          <div className="mt-8 flex items-center gap-6">
            <button onClick={onSignup} className="rounded-md bg-[#d9d9dd] px-5 py-2.5 text-[13.5px] font-medium text-[#111114] transition-colors hover:bg-[#10b981]">Get Started</button>
            <a href="#services" className="text-[13.5px] font-medium text-white/85">How it works →</a>
          </div>
          <p className="absolute bottom-6 left-7 text-[11px] text-white/35">© InspireTrade</p>
          <p className="absolute bottom-6 right-7 text-[11px] text-white/35">up_to_$1M_funding</p>
        </div>
        <nav className="absolute inset-x-4 top-[calc(6vh+8px)] flex h-14 items-center rounded-[16px] border border-white/10 bg-[#0c0c10]/80 px-6 sm:inset-x-[5.5vw]">
          <span className="mr-2 h-2 w-2 rounded-full bg-white/80" />
          <span className="font-semibold text-white">InspireTrade</span>
          <a className="ml-6 text-sm text-white/60 hover:text-white" href="#services">Services</a>
          <a className="ml-5 text-sm text-white/60 hover:text-white" href="#pricing">Pricing</a>
          <a className="ml-5 text-sm text-white/60 hover:text-white" href="#about">About</a>
          <button onClick={onLogin} className="ml-auto text-sm text-white/75 hover:text-white">Sign in</button>
        </nav>
      </section>
    );
  }

  return (
    <section ref={hostRef} className="facet-hero relative h-[100svh] min-h-[560px] w-full overflow-hidden bg-[#050507]" aria-label="InspireTrade hero">
      <div className="facet-gl-slot absolute inset-0" />
      {/* invisible text layers mapped onto the tilted glass (selectable) */}
      <div className="facet-layer absolute left-0 top-0 origin-top-left text-transparent" id="navL" aria-label="Main navigation">
        <a className="facet-sel absolute whitespace-pre" id="n-logo" data-target="#top" href="#top">InspireTrade</a>
        <a className="absolute whitespace-pre" id="n-services" data-target="#services" href="#services">Services</a>
        <a className="absolute whitespace-pre" id="n-pricing" data-target="#pricing" href="#pricing">Pricing</a>
        <a className="absolute whitespace-pre" id="n-about" data-target="#about" href="#about">About</a>
        <a className="absolute whitespace-pre" id="n-sign" href="#">Sign in</a>
      </div>
      <main className="facet-layer absolute left-0 top-0 origin-top-left text-transparent" id="panelL">
        <p className="facet-sel absolute whitespace-pre" id="t-eyebrow">REAL-TIME TRADING PLATFORM</p>
        <h1 className="facet-sel absolute whitespace-pre" id="t-h1">{"Everything\nin one place."}</h1>
        <p className="facet-sel absolute whitespace-pre" id="t-sub" />
        <button id="b-open" type="button">Get Started</button>
        <button id="b-read" type="button">How it works →</button>
        <p className="facet-sel absolute whitespace-pre" id="t-foot">© InspireTrade</p>
        <p className="facet-sel absolute whitespace-pre" id="t-label">up_to_$1M_funding</p>
      </main>
      {/* the definitions view revealed by the shatter */}
      <section id="terms" className="pointer-events-none absolute inset-0 opacity-0" aria-hidden>
        <div className="absolute left-[8vw] top-[24vh] w-[84vw] sm:left-[32.4vw] sm:top-[35.9vh] sm:w-[33.9vw]">
          <h2 className="mb-4 text-[17px] font-semibold tracking-[-0.022em] text-white sm:text-[1.36vw]">Prop trading, in five terms.</h2>
          {TERMS.map(([t, d]) => (
            <p key={t} className="mb-3 text-[12.5px] leading-[1.72] text-white/60 sm:text-[0.73vw]">
              <b className="font-semibold text-white">{t}</b> — {d}
            </p>
          ))}
        </div>
      </section>
      <button id="back" type="button" aria-label="Back" className="absolute hidden" />
    </section>
  );
}
