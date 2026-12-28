/**
 * P292 — INSPIRETRADE EXPERIENCE HOMEPAGE (owner: "make the homepage 1:1
 * like aboutluca.com — in place of the current homepage").
 *
 * A faithful rebuild of the reference experience in React, adapted to
 * InspireTrade's REAL content (no invented facts, no fabricated numbers):
 *  - the intro gate: near-black screen, a hairline gradient rule and the
 *    letterspaced italic "loading" that hands over to "enter" (IBM Plex
 *    Mono, 0.65rem / 0.25rem tracking) — enter fades the gate away;
 *  - the fixed frame: header (name left · actions right, 0.875rem light,
 *    0.056rem tracking) and footer (socials left · sound toggle right);
 *  - the scroll journey: 24 full-viewport steps, each carrying its giant
 *    index number (fluid ~11vw mono, exactly the reference's 10rem-on-
 *    1.111vw-root scale) that fades in near the viewport center with a
 *    small uppercase caption of a REAL InspireTrade fact;
 *  - the WebGL field behind everything: a GPU particle scene with the
 *    reference's mouse-reactive displacement + breathing sizes + camera
 *    fade, drifting/rotating with scroll progress. One draw call, paused
 *    offscreen and when the tab hides, disposed on unmount; static for
 *    prefers-reduced-motion (P238 rule).
 *  - Lenis inertial scrolling (already a dependency) for the glide;
 *  - the sound toggle synthesizes a quiet ambient pad via WebAudio — no
 *    copyrighted asset, starts muted.
 *
 * Everything animates with transform/opacity only. The auth entry points
 * (Log In / Get Started) open the existing floating auth card — the flow
 * around the homepage is untouched.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import * as THREE from "three";

type Reduced = { reduced: boolean };
type Props = Reduced & { onLogin: () => void; onSignup: () => void; /** P292 — the floating auth card is up: skip the intro gate so it is never covered */ overlayOpen?: boolean };

/* ------------------------------------------------------------------ */
/* the 24 steps — REAL InspireTrade facts only                          */
/* ------------------------------------------------------------------ */
const STEPS: { n: number; cap: string }[] = [
  { n: 1, cap: "InspireTrade" },
  { n: 2, cap: "Everything about trading, all in one place" },
  { n: 3, cap: "Free trading terminal — live data, professional charting" },
  { n: 4, cap: "Trade journal — every trade logged while you trade" },
  { n: 5, cap: "The two-step prop challenge" },
  { n: 6, cap: "Phase 1 — 10% profit target" },
  { n: 7, cap: "Phase 2 — 5% consistency confirmation" },
  { n: 8, cap: "6% maximum drawdown, enforced server-side" },
  { n: 9, cap: "3% daily loss limit" },
  { n: 10, cap: "Up to $1,000,000 in funding" },
  { n: 11, cap: "80% profit split" },
  { n: 12, cap: "Christmas Giveaway — $725,000 in prop accounts" },
  { n: 13, cap: "50 winners drawn server-side" },
  { n: 14, cap: "Rewards — streaks, cases, fragments" },
  { n: 15, cap: "Collect 9 fragments — assemble a prop account" },
  { n: 16, cap: "Trader levels 1–50" },
  { n: 17, cap: "XP for every trade you close" },
  { n: 18, cap: "Leaderboard — rank among the community" },
  { n: 19, cap: "Premium — badges, frames, themes" },
  { n: 20, cap: "Multi-chart workspace" },
  { n: 21, cap: "Economic calendar + market news" },
  { n: 22, cap: "Price & news alerts" },
  { n: 23, cap: "Verified payout certificates" },
  { n: 24, cap: "Start free — no card required" },
];

/* ------------------------------------------------------------------ */
/* the WebGL field — one GPU particle system, reference-faithful        */
/* ------------------------------------------------------------------ */
function ParticleField({ reduced, progressRef }: { reduced: boolean; progressRef: { current: number } }) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: "low-power" });
    } catch {
      return; // no WebGL → the CSS gradient backdrop stays, page still works
    }
    const r = renderer;
    r.setClearColor(0x000000, 0);
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
    r.setSize(host.clientWidth, host.clientHeight);
    host.appendChild(r.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(55, host.clientWidth / Math.max(1, host.clientHeight), 0.1, 120);
    camera.position.set(0, 0, 26);

    /* GPU particles: breathing sizes, mouse displacement, camera fade —
       the reference shader's behaviour, one draw call */
    const isPhone = host.clientWidth < 700;
    const COUNT = reduced ? 1200 : isPhone ? 2600 : 7000;
    const pos = new Float32Array(COUNT * 3);
    const rnd = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 58;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 34;
      pos[i * 3 + 2] = -30 + Math.random() * 42;
      rnd[i] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aRnd", new THREE.BufferAttribute(rnd, 1));

    const uniforms = {
      uTime: { value: 0 },
      uMouse: { value: new THREE.Vector2(10, 10) },
      uScroll: { value: 0 },
      uPR: { value: Math.min(window.devicePixelRatio || 1, 1.6) },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute float aRnd;
        uniform float uTime;
        uniform vec2 uMouse;
        uniform float uScroll;
        uniform float uPR;
        varying float vAlpha;
        varying float vRnd;
        void main() {
          vec3 p = position;
          // slow scroll-driven drift: the field rotates as the story advances
          float a = uScroll * 2.4;
          float ca = cos(a), sa = sin(a);
          p.xy = mat2(ca, -sa, sa, ca) * p.xy;
          // gentle breathing of the whole field
          p.y += sin(uTime * 0.35 + aRnd * 12.56) * 0.9;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          // mouse displacement (NDC space, like the reference)
          vec4 clip = projectionMatrix * mv;
          vec2 ndc = clip.xy / max(clip.w, 0.0001);
          vec2 diff = ndc - uMouse;
          float d = length(diff);
          float push = smoothstep(0.55, 0.0, d) * 0.45;
          ndc += normalize(diff + 0.0001) * push;
          // camera fade + per-particle depth dim
          float camFade = smoothstep(-55.0, -6.0, mv.z);
          vAlpha = (0.16 + 0.5 * aRnd) * camFade;
          vRnd = aRnd;
          gl_Position = projectionMatrix * vec4(ndc * clip.w, clip.z, clip.w);
          float sizeRnd = mix(0.4, 1.5, aRnd);
          gl_PointSize = (1.2 + 2.6 * sizeRnd) * uPR * (1.0 + 0.25 * sin(uTime * 0.8 + aRnd * 20.0));
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        varying float vRnd;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float d = length(c);
          if (d > 0.5) discard;
          float soft = smoothstep(0.5, 0.08, d);
          gl_FragColor = vec4(vec3(0.86, 0.9, 0.95), soft * vAlpha);
        }
      `,
    });

    const points = new THREE.Points(geo, mat);
    scene.add(points);

    /* interaction + lifecycle */
    const mouse = new THREE.Vector2(10, 10);
    const onMove = (e: PointerEvent) => {
      const rect = host.getBoundingClientRect();
      mouse.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
    };
    const fine = window.matchMedia?.("(hover: hover) and (pointer: fine)")?.matches;
    if (fine && !reduced) host.addEventListener("pointermove", onMove, { passive: true });

    let offscreen = false;
    const io = typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver(([e]) => { offscreen = !e.isIntersecting; }, { threshold: 0.01 })
      : null;
    io?.observe(host);
    let hidden = false;
    const onVis = () => { hidden = document.hidden; };
    document.addEventListener("visibilitychange", onVis);

    const onResize = () => {
      if (!host.clientWidth) return;
      r.setSize(host.clientWidth, host.clientHeight);
      camera.aspect = host.clientWidth / Math.max(1, host.clientHeight);
      camera.updateProjectionMatrix();
      if (reduced) r.render(scene, camera); // keep the static frame crisp
    };
    window.addEventListener("resize", onResize);

    let raf = 0;
    const start = performance.now();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (offscreen || hidden) return; // burn zero GPU offscreen
      const t = (performance.now() - start) / 1000;
      uniforms.uTime.value = t;
      uniforms.uScroll.value += (progressRef.current - uniforms.uScroll.value) * 0.045;
      uniforms.uMouse.value.lerp(mouse, 0.08);
      r.render(scene, camera);
    };
    if (reduced) {
      // one static frame — the field is present but never animates
      uniforms.uScroll.value = progressRef.current;
      r.render(scene, camera);
    } else {
      raf = requestAnimationFrame(loop);
    }

    return () => {
      cancelAnimationFrame(raf);
      io?.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("resize", onResize);
      if (fine && !reduced) host.removeEventListener("pointermove", onMove);
      geo.dispose();
      mat.dispose();
      r.dispose();
      host.removeChild(r.domElement);
    };
  }, [reduced, progressRef]);

  return (
    <div
      ref={hostRef}
      aria-hidden
      className="pointer-events-none fixed inset-0 z-0"
      style={{ background: "radial-gradient(ellipse 90% 60% at 50% 30%, rgba(38,42,48,0.5), rgba(12,13,14,0) 65%)" }}
    />
  );
}

/* ------------------------------------------------------------------ */
/* the sound toggle — synthesized ambient pad (no assets, starts muted) */
/* ------------------------------------------------------------------ */
function useAmbientPad(reduced: boolean) {
  const ctxRef = useRef<AudioContext | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const [on, setOn] = useState(false);

  useEffect(() => {
    if (!on || reduced) return;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = ctxRef.current ?? new AC();
    ctxRef.current = ctx;
    if (ctx.state === "suspended") void ctx.resume();
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    gainRef.current = master;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 640;
    filter.connect(master);
    const oscs = [110, 164.8, 220.5].map((f, i) => {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = f;
      o.detune.value = i * 4 - 4;
      const g = ctx.createGain();
      g.gain.value = 0.32 / (i + 1);
      o.connect(g).connect(filter);
      o.start();
      return { o, g };
    });
    // slow swell so the pad breathes instead of humming flat
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.06;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.05;
    lfo.connect(lfoGain).connect(master.gain);
    lfo.start();
    master.gain.linearRampToValueAtTime(0.075, ctx.currentTime + 2.2);
    return () => {
      try {
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.4);
        window.setTimeout(() => {
          oscs.forEach(({ o }) => o.stop());
          lfo.stop();
          master.disconnect();
        }, 500);
      } catch { /* already torn down */ }
      gainRef.current = null;
    };
  }, [on, reduced]);

  return { on, toggle: () => setOn((v) => !v) };
}

/* ------------------------------------------------------------------ */
/* the homepage                                                         */
/* ------------------------------------------------------------------ */
export default function ExperienceHome({ reduced, onLogin, onSignup, overlayOpen }: Props) {
  /* gate: "loading" → "enter" → fade out into the experience */
  const [ready, setReady] = useState(reduced); // reduced users skip the theatrics
  const [entered, setEntered] = useState(false);
  const [gateGone, setGateGone] = useState(false);
  useEffect(() => {
    if (reduced) return;
    const id = window.setTimeout(() => setReady(true), 1500);
    return () => window.clearTimeout(id);
  }, [reduced]);

  const enter = () => {
    if (!ready) return;
    setEntered(true);
    if (reduced) setGateGone(true);
    else window.setTimeout(() => setGateGone(true), 650);
  };

  /* P292 — the floating auth card opened (Login / Get started before, or
     while, the gate was up): enter instantly and drop the gate so the card
     is never trapped behind it. Closing the overlay reveals the entered
     experience directly. */
  useEffect(() => {
    if (!overlayOpen || entered) return;
    setReady(true);
    setEntered(true);
    setGateGone(true);
  }, [overlayOpen, entered]);

  /* scroll progress → the particle field drifts with the story */
  const progressRef = useRef(0);
  const [active, setActive] = useState(1);
  useEffect(() => {
    if (!entered) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const vh = window.innerHeight || 1;
        const doc = document.documentElement;
        const max = Math.max(1, doc.scrollHeight - vh);
        progressRef.current = Math.min(1, Math.max(0, (window.scrollY || doc.scrollTop || 0) / max));
        const idx = Math.min(24, Math.max(1, Math.round((window.scrollY || 0) / vh) + 1));
        setActive((prev) => (prev === idx ? prev : idx));
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { cancelAnimationFrame(raf); window.removeEventListener("scroll", onScroll); };
  }, [entered]);

  /* Lenis glide — component-scoped, same pattern as the previous homepage */
  useEffect(() => {
    if (!entered || reduced) return;
    const lenis = new Lenis({ duration: 1.15, smoothWheel: true });
    let raf = 0;
    const loop = (time: number) => { lenis.raf(time); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); lenis.destroy(); };
  }, [entered, reduced]);

  /* lock the page scroll while the gate is up */
  useEffect(() => {
    if (gateGone) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [gateGone]);

  const pad = useAmbientPad(reduced);

  const stepNodes = useMemo(
    () =>
      STEPS.map((s) => (
        <section
          key={s.n}
          aria-label={`Step ${s.n} of 24 — ${s.cap}`}
          className="luca-step relative flex h-[100dvh] w-full items-center justify-center"
        >
          <div
            className="luca-step-inner pointer-events-none relative flex flex-col items-center justify-center text-center"
            data-active={active === s.n || (reduced ? true : undefined) ? "true" : "false"}
          >
            <span className="luca-step-num">{s.n}</span>
            <span className="luca-step-cap">{s.cap}</span>
          </div>
        </section>
      )),
    [active, reduced],
  );

  return (
    <div className="luca-root relative min-h-dvh bg-[#0f0f0f] text-white">
      {/* the WebGL field — mounts after enter so the gate owns the first paint */}
      {entered && <ParticleField reduced={reduced} progressRef={progressRef} />}

      {/* fixed frame: header */}
      <header
        aria-hidden={!entered}
        className={`fixed inset-x-0 top-0 z-[90] transition-opacity duration-500 ${entered ? "opacity-100" : "pointer-events-none opacity-0"}`}
      >
        <div className="flex items-center justify-between px-4 py-4 sm:px-5">
          <button
            onClick={() => window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" })}
            className="luca-lnk"
          >
            InspireTrade
          </button>
          <div className="flex items-center gap-6 sm:gap-8">
            <button onClick={onLogin} className="luca-lnk">Log in</button>
            <button onClick={onSignup} className="luca-lnk luca-lnk--strong">Get started</button>
          </div>
        </div>
      </header>

      {/* fixed frame: footer */}
      <footer
        aria-hidden={!entered}
        className={`fixed inset-x-0 bottom-0 z-[90] transition-opacity duration-500 ${entered ? "opacity-100" : "pointer-events-none opacity-0"}`}
      >
        <div className="flex items-end justify-between px-4 py-4 sm:px-5">
          <ul className="flex w-full max-w-[520px] list-none items-center justify-between gap-4 p-0">
            <li><a className="luca-lnk" href="https://t.me/DeeYoRcee_Inspire" target="_blank" rel="noreferrer">Telegram</a></li>
            <li><a className="luca-lnk" href="https://instagram.com/DeeYoRcee_Inspire" target="_blank" rel="noreferrer">Instagram</a></li>
            <li><button className="luca-lnk" onClick={onSignup}>Prop challenge</button></li>
          </ul>
          <button
            type="button"
            onClick={pad.toggle}
            aria-pressed={pad.on}
            aria-label={pad.on ? "Disable sound" : "Enable sound"}
            className="flex h-9 w-9 items-center justify-center rounded-full text-white/45 transition-colors hover:text-white"
          >
            {/* the reference's waveform mark — animated while playing */}
            <svg width="24" height="24" viewBox="0 0 10 10" aria-hidden="true">
              <polyline
                points="1,5 2.14,4.08 3.29,3.55 4.43,3.82 5.57,4.8 6.71,5.9 7.86,6.45 9,6.08"
                fill="none"
                stroke="currentColor"
                strokeWidth="0.55"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={pad.on && !reduced ? "luca-wave" : undefined}
              />
            </svg>
          </button>
        </div>
      </footer>

      {/* the 24-step journey */}
      <main className={entered ? "relative z-10 opacity-100 transition-opacity duration-700" : "relative z-10 opacity-0"}>
        {stepNodes}
        {/* closing plate — the same typographic voice as the reference footer */}
        <section aria-label="Closing" className="relative flex min-h-[60dvh] w-full flex-col items-center justify-center gap-6 pb-24 text-center">
          <p className="luca-step-cap" style={{ opacity: 1, transform: "none" }}>© InspireTrade — everything about trading, all in one place</p>
          <button onClick={onSignup} className="luca-enter-btn">Get started</button>
        </section>
      </main>

      {/* the intro gate (aboutluca's loader, 1:1) */}
      {!gateGone && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Intro"
          className={`fixed inset-0 z-[999] flex items-center justify-center bg-[#0f0f0f] ${entered ? "pointer-events-none opacity-0" : "opacity-100"} transition-opacity duration-500`}
        >
          <div className="relative flex h-16 w-[min(30%,560px)] items-center justify-center">
            {/* hairline gradient rule */}
            <span aria-hidden className="absolute top-1/2 h-px w-full -translate-y-1/2 bg-[linear-gradient(90deg,transparent,rgba(255,255,255,0.4)_40%,rgba(255,255,255,0.4)_60%,transparent)]" />
            {!ready ? (
              <i className="luca-gate-txt text-[#5b5b5b]">loading</i>
            ) : (
              <button onClick={enter} className="luca-gate-txt luca-enter-btn absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-white">
                enter
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
