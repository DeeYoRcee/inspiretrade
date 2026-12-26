/**
 * P252 — EXACT AGENCIY REFERENCE HOMEPAGE RECREATION (owner phase 1).
 * A 1:1 reconstruction of https://agenciy.framer.website/ — structure, copy,
 * typography (Inter + Playfair Display italic), colors (black #000, white,
 * #999 muted), spacing, marquees, count-ups, accordions and hover states.
 *
 * Per the owner's spec this phase does NOT adapt the content to InspireTrade
 * — that is a separate later phase. The only InspireTrade-specific wiring is
 * the authentication entry points (Log In / Get Started → the existing auth
 * modes) and the removal of Framer's own "Made in Framer"/"NEW TEMPLATES"
 * overlay chrome (platform ads, not part of the design).
 *
 * Reference assets (logo, hero waves, services domes, project covers, member
 * portraits, testimonial avatars, pattern SVGs) are hotlinked from the
 * reference's public CDN (framerusercontent.com) with no-referrer policy —
 * they will be re-hosted/replaced during the adaptation phase.
 */
import { useEffect, useRef, useState } from "react";
import { motion, useInView, useScroll, useTransform, useSpring, useMotionValue } from "framer-motion";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import {
  Palette, Layers, Code2, Megaphone, PenTool, MonitorSmartphone,
  Plus, Minus, ArrowUp, ArrowUpRight, ChevronDown, Star, Check, Facebook, Instagram, Dribbble,
} from "lucide-react";

const CD = "https://framerusercontent.com/images";
const IMG = {
  logo: "/logo.png",
  heroWaves: `${CD}/1unviV3defPmI81PQUtSqRTQYY.svg`,
  ticker1: `${CD}/Os7ysPpNF81KXSwoiKe05fqaug.svg`,
  ticker2: `${CD}/IiHC7c0IrE5gCeVJ5uuD6MpFB4o.svg`,
  ticker3: `${CD}/xQD7ksKN1zo25trsYz1zfhQF3s.svg`,
  ticker4: `${CD}/PwEx7CMnmSjZlq05ledcnMg0nA.svg`,
  ticker5: `${CD}/gkkSyTiBsQ6NpzUiFeoxGL3mVwc.svg`,
  featured: `${CD}/kJJrWRLfOnlr1d8RHlDLgRsGag.png`,
  svc1: `${CD}/kSNWwZnlXmObrxxkf8A0ATWAqUM.png`,
  svc2: `${CD}/9I7Qx7g7CBfFZ73OXVEkVFSQ.png`,
  svc3: `${CD}/8k6Berw12UVQksnDsQX0hgMEs.png`,
  svc4: `${CD}/zPbOW46xOX0IqHUqx1WsHTkDEeo.png`,
  dome: `${CD}/oPQWgRocD3jqCH2gmrM6yfyrg0.svg`,
  dots: `${CD}/BpfOumvX8P7lsL2wQSQv5LuVKg.svg`,
  /* the reference's animated background: a looping particle-wave terrain video
     (framerusercontent asset, 1280x860, ~4MB, plays muted/looped, paused offscreen) */
  waveVideo: "https://framerusercontent.com/assets/shkethPArotkZlMS0MbrQ6WEC78.mp4",
  bgPattern: `${CD}/Mgx0Qq7ew3h1frg8a3PNel.svg`,
  cover1: `${CD}/2atPLR2IqGGvLEIP5GYe8EnOOeo.png`,
  cover2: `${CD}/NH3j2ImSbnpK9zkiaepQLR9qlY.png`,
  cover3: `${CD}/i1M8Jv2eLyenDXYjYmMXoV0by4.png`,
  awardLogo1: `${CD}/6SP1oPVXHqs19LXZsgi8u7Q3yA.svg`,
  awardLogo2: `${CD}/ksY8c0VbV1WYU7hXMXut4NbTWHU.svg`,
  m1: `${CD}/uSHHVp64IbFCGv1iRvQ4mi47kU.png`,
  m2: `${CD}/xVgSCCsvizEBKn9olbCsvPejLbQ.png`,
  m3: `${CD}/dH3E745rPwqwvIEDowEWp3cpmC4.png`,
  m4: `${CD}/kMmJL8Lh388UlTu330n0AScPrbE.png`,
  m5: `${CD}/5oeaWFgXfxXfxP3JKNg5Xk6E.png`,
  t1: `${CD}/R5C9E9dqFAvJrv0g9dLqaUvnNT0.png`,
  t2: `${CD}/L20k7SPWAbx9kHfan5W4WR514g.png`,
  t3: `${CD}/3cgQeJYcAexgICvg7JYOYiUt30E.png`,
  t4: `${CD}/8MseiF3JqiiEF1hCSU56AnC1Ow.png`,
  patternA: `${CD}/Wyx3vnXhu5GNGk97dfJ58QbuQ.png`,
  patternB: `${CD}/Mgx0Qq7ew3h1frg8a3PNelTetM.svg`,
  ctaBg: `${CD}/aR3TKcVMliXQPWIhQTclJhXcTMg.png`,
  footerImg: `${CD}/2imGhJ8W7zz903r9rdhC0j26gE.png`,
};

type Props = {
  reduced: boolean;
  onLogin: () => void;
  onSignup: () => void;
};

/* ---------------- primitives ---------------- */

/* Entrance reveal driven by spring physics (Framer's appear behaviour):
   critically-damped settle ~1s, optional x/scale variants per the reference
   catalog (headings rise 56-60px, card text rows y30+scale, hero right x-50). */
function Reveal({ reduced, children, className = "", delay = 0, y = 24, x = 0, scale = 1 }: { reduced: boolean; children: React.ReactNode; className?: string; delay?: number; y?: number; x?: number; scale?: number }) {
  if (reduced) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y, x, scale }}
      whileInView={{ opacity: 1, y: 0, x: 0, scale: 1 }}
      viewport={{ once: true, margin: "-70px" }}
      transition={{ type: "spring", stiffness: 60, damping: 17, mass: 1, delay }}
    >
      {children}
    </motion.div>
  );
}

/** count-up number triggered when scrolled into view (reference stats) */
function CountUp({ to, suffix = "", reduced }: { to: number; suffix?: string; reduced: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-40px" });
  const [n, setN] = useState(reduced ? to : 0);
  useEffect(() => {
    if (!inView || reduced) { setN(to); return; }
    let raf = 0; const t0 = performance.now(); const dur = 1200;
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / dur);
      setN(Math.round(to * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [inView, to, reduced]);
  return <span ref={ref}>{n}{suffix}</span>;
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-[#999999]">{children}</p>;
}

/** two-line section heading: sans line + Playfair italic accent line */
function Head({ l1, l2, className = "" }: { l1: string; l2: string; className?: string }) {
  return (
    <h2 className={`font-sans text-[clamp(2.4rem,5.2vw,4rem)] font-medium leading-[1.08] tracking-tight text-white ${className}`}>
      {l1}
      <span className="block font-serif italic text-[#bdbdbd]" style={{ fontWeight: 400 }}>{l2}</span>
    </h2>
  );
}

/** Reference scroll behavior: the big "page" cards sit at scale(0.9) in the
 *  initial SSR state and interpolate to scale(1) as they scroll into view —
 *  the incoming section visibly grows. Scroll-linked (continuous), like the
 *  Framer original; reduced-motion renders it static. */
function ScrollScale({ reduced, children, className = "" }: { reduced: boolean; children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "start 0.5"] });
  const scaleRaw = useTransform(scrollYProgress, [0, 1], [0.9, 1]);
  const scale = useSpring(scaleRaw, { stiffness: 90, damping: 26, restDelta: 0.001 });
  if (reduced) return <div ref={ref} className={className}>{children}</div>;
  return (
    <div ref={ref} className={className}>
      <motion.div style={{ scale, willChange: "transform" }}>{children}</motion.div>
    </div>
  );
}

/* ---------------- header ---------------- */

const NAV = [
  ["Services", "#services"],
  ["About", "#about"],
  ["Projects", "#projects"],
  ["Blog", "#awards"],
  ["Contact", "#contact"],
] as const;

function Header({ reduced, onLogin, onSignup }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <header className="fixed inset-x-0 top-0 z-50">
      <div className="relative mx-auto flex max-w-[1920px] items-center justify-between px-4 py-5 sm:px-6">
        <a href="#top" className="flex items-center" aria-label="InspireTrade home">
          <img src={IMG.logo} alt="InspireTrade" className="h-6 w-auto sm:h-7" draggable={false} />
        </a>
        {/* reference: centered glass pill nav */}
        <nav className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2 py-1.5 backdrop-blur-md md:flex">
          {NAV.map(([label, href]) => (
            <a key={href} href={href} className="rounded-full px-4 py-1.5 text-sm text-white/85 transition-colors hover:bg-white/10 hover:text-white">{label}</a>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <button onClick={onLogin} className="hidden rounded-full border border-white/25 px-5 py-2.5 text-sm font-medium text-white transition-transform duration-200 hover:scale-[1.05] hover:bg-white/10 active:scale-95 sm:block">
            Login
          </button>
          <button onClick={onSignup} className="flex items-center gap-2.5 rounded-full bg-white py-2 pl-5 pr-2 text-sm font-semibold text-black transition-transform duration-200 hover:scale-[1.05] active:scale-95">
            Get Traded
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-black text-white"><ArrowUpRight className="h-3.5 w-3.5" /></span>
          </button>
        </div>
        <button
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="relative flex h-10 w-10 flex-col items-center justify-center gap-[7px] md:hidden"
        >
          <span className={`h-[1.5px] w-7 bg-white transition-transform duration-200 ${open ? "translate-y-[4.2px] rotate-45" : ""}`} />
          <span className={`h-[1.5px] w-7 bg-white transition-transform duration-200 ${open ? "-translate-y-[4.2px] -rotate-45" : ""}`} />
        </button>
      </div>
      {/* dropdown — animates open like the reference's menu overlay */}
      {open && (
        <motion.nav
          initial={reduced ? undefined : { opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
          className="mx-6 rounded-2xl border border-white/10 bg-[#0a0a0a]/95 p-6 backdrop-blur-xl"
        >
          <ul className="grid gap-1">
            {NAV.map(([label, href]) => (
              <li key={href}>
                <a href={href} onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2 text-2xl font-medium text-white transition-colors hover:bg-white/5 hover:text-[#999999]">{label}</a>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex gap-2 border-t border-white/10 pt-4">
            <button onClick={() => { setOpen(false); onLogin(); }} className="flex-1 rounded-full border border-white/15 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-white/10">Log In</button>
            <button onClick={() => { setOpen(false); onSignup(); }} className="flex-1 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black transition-transform hover:scale-[1.02]">Get Started</button>
          </div>
        </motion.nav>
      )}
    </header>
  );
}

/* ---------------- hero ---------------- */

/* The Agenciy hero's animated wave terrain — a looping video layer. Paused via
   IntersectionObserver whenever the hero scrolls out of view (the reference
   does the same); reduced-motion keeps a single static frame. */
function WaveVideo({ reduced }: { reduced: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (reduced) { v.pause(); return; }
    const io = new IntersectionObserver(
      ([e]) => (e.isIntersecting ? v.play().catch(() => {}) : v.pause()),
      { threshold: 0.05 },
    );
    io.observe(v);
    return () => io.disconnect();
  }, [reduced]);
  return (
    <video
      ref={ref}
      src={IMG.waveVideo}
      autoPlay={!reduced}
      muted
      loop
      playsInline
      preload="metadata"
      aria-hidden
      className="absolute inset-0 h-full w-full object-cover opacity-80"
    />
  );
}

/* Per-section decorative background layer with slow scroll-linked drift
   (reference uses these "BG-Pattern" layers between sections). */
function BgPattern({ reduced, src, className, drift = 34 }: { reduced: boolean; src: string; className: string; drift?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const yRaw = useTransform(scrollYProgress, [0, 1], [drift, -drift]);
  const y = useSpring(yRaw, { stiffness: 55, damping: 24, restDelta: 0.01 });
  return (
    <div ref={ref} aria-hidden className={`pointer-events-none absolute overflow-hidden ${className}`}>
      <motion.img src={src} alt="" draggable={false} style={reduced ? undefined : { y }} className="h-[140%] w-full object-cover" />
    </div>
  );
}

function Hero({ reduced, onSignup }: Pick<Props, "reduced" | "onSignup">) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollY } = useScroll();
  const ballYRaw = useTransform(scrollY, [0, 500], [-10, 0]);
  const ballY = useSpring(ballYRaw, { stiffness: 55, damping: 22, restDelta: 0.01 });
  /* mouse parallax on the chrome ball — reference-quality ambient response */
  const vyRaw = useTransform(scrollY, [0, 600], [0, 46]);
  const vy = useSpring(vyRaw, { stiffness: 55, damping: 24, restDelta: 0.01 });
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const ballMX = useSpring(useTransform(mx, (v) => v * 18), { stiffness: 45, damping: 18 });
  const ballMY = useSpring(useTransform(my, (v) => v * 10), { stiffness: 45, damping: 18 });
  const words = [
    ["© ", 1], ["We ", 1], ["Build ", 1], ["Brands,websites ", 1], ["and ", 1], ["digital ", 1], ["experience ", 1],
    ["with ", 0], ["intension, ", 0], ["clarity ", 0], ["and ", 0], ["care", 0],
  ] as const;
  return (
    <section
      id="top"
      ref={ref}
      onMouseMove={
        reduced
          ? undefined
          : (e) => {
              const r = e.currentTarget.getBoundingClientRect();
              mx.set((e.clientX - r.left) / r.width - 0.5);
              my.set((e.clientY - r.top) / r.height - 0.5);
            }
      }
      className="relative overflow-hidden pt-28 sm:pt-32"
    >
      {/* reference background: the animated particle-wave terrain video (the
          flowing dunes behind the whole hero) + a readability gradient */}
      <motion.div className="absolute inset-0 z-0 overflow-hidden" style={reduced ? undefined : { y: vy }}>
        <WaveVideo reduced={reduced} />
        <div className="absolute inset-0 bg-gradient-to-b from-black/65 via-black/15 to-black/45" />
      </motion.div>
      {/* reference: the chrome "3D Ball" backdrop (948x667, left ~14%). Layered
          motion — scroll parallax (-10→0px, springed) → mouse parallax →
          infinite float (mirror loop, no visible reset) — plus the dotted-wave
          pattern drifting at the right edge */}
      <div className="pointer-events-none absolute inset-x-0 top-[clamp(110px,21vh,210px)] bottom-0 z-0 overflow-hidden">
        <motion.div
          className="absolute inset-x-0 top-0 mx-auto h-[667px] w-[948px] max-w-full md:inset-x-auto md:mx-0 md:left-[14%] md:h-[min(667px,60vh)] md:w-[min(948px,70vw)]"
          style={reduced ? undefined : { y: ballY }}
        >
          <motion.div className="h-full w-full" style={reduced ? undefined : { x: ballMX, y: ballMY }}>
            <motion.img
              src={IMG.heroWaves}
              alt=""
              aria-hidden
              draggable={false}
              animate={reduced ? undefined : { y: [0, -9, 0] }}
              transition={reduced ? undefined : { duration: 9.5, repeat: Infinity, ease: "easeInOut" }}
              className="h-full w-full object-cover"
            />
          </motion.div>
        </motion.div>
        <motion.img
          src={IMG.dots}
          alt=""
          aria-hidden
          draggable={false}
          animate={reduced ? undefined : { x: [0, -16, 0] }}
          transition={reduced ? undefined : { duration: 13, repeat: Infinity, ease: "easeInOut" }}
          className="absolute right-[-4%] top-[10%] w-[min(460px,34vw)] opacity-80"
        />
      </div>
      <div className="relative z-10 mx-auto flex min-h-[94svh] max-w-[1920px] flex-col px-6 pb-28 sm:pb-40">
        <div className="flex flex-col justify-between gap-10 pt-4 lg:flex-row lg:items-start">
          <motion.div
            initial={reduced ? undefined : { opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ type: "spring", stiffness: 55, damping: 16, delay: 0.05 }}
          >
            <h1 className="font-sans text-[clamp(3.2rem,9vw,6.8rem)] font-medium leading-[1.04] tracking-tight text-white">
              Create,
              <span className="block bg-gradient-to-r from-white via-white to-[#8a8a8a] bg-clip-text font-serif italic text-transparent" style={{ fontWeight: 400 }}>
                Impactful
              </span>
            </h1>
          </motion.div>
          <Reveal reduced={reduced} delay={0.15} y={0} x={-50} className="lg:pt-8">
            <div className="max-w-md text-center lg:text-center">
              <p className="text-xl leading-snug text-[#999999] sm:text-2xl">
                {words.map(([w, bright], i) => (
                  <span key={i} className={bright ? "text-white" : ""}>{w}</span>
                ))}
              </p>
              <div className="mt-7 border-t border-white/15 pt-5">
                <a href="#contact" className="text-lg font-medium text-white underline-offset-8 hover:underline">Contact Us</a>
              </div>
              <div className="mt-6 flex justify-start gap-2.5 lg:justify-end">
                {[Facebook, Instagram, Dribbble].map((I, i) => (
                  <span key={i} className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 text-white/80 transition-colors hover:border-white/40 hover:text-white">
                    <I className="h-4 w-4" />
                  </span>
                ))}
                <span className="flex h-9 items-center justify-center rounded-full border border-white/15 px-2.5 text-[11px] font-bold text-white/80 transition-colors hover:border-white/40 hover:text-white">Be</span>
              </div>
            </div>
          </Reveal>
        </div>
        {/* We do — service list bottom-left of the hero */}
        <Reveal reduced={reduced} delay={0.25} className="relative z-10 mt-auto pt-16">
          {/* scroll-down cue pinned to the hero bottom */}
          <a href="#services" aria-label="Scroll down"
            className="absolute -bottom-16 left-1/2 z-10 flex h-11 w-11 -translate-x-1/2 items-center justify-center rounded-full border border-white/15 bg-black/40 text-white/80 backdrop-blur transition-colors hover:text-white">
            <ChevronDown className="h-4 w-4" />
          </a>
          <div className="flex items-end justify-between">
            <div className="text-white/90">
              <p className="mb-3 text-sm text-[#999999]">We do</p>
              <p className="text-base font-medium sm:text-lg">Brand Identity&ensp;/&ensp;UI/UX Design</p>
              <p className="mt-2 text-base font-medium sm:text-lg">Development&ensp;/&ensp;Marketing</p>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ---------------- featured strip ---------------- */

function Featured({ reduced }: { reduced: boolean }) {
  return (
    <Reveal reduced={reduced} className="relative z-10 mx-auto -mt-10 max-w-[1920px] px-4 sm:px-6">
      <div className="ml-auto flex w-fit items-center gap-4 rounded-2xl border border-white/10 bg-[#0a0a0a]/90 p-3 pr-5 backdrop-blur-md">
        <img src={IMG.featured} alt="featured project" className="h-14 w-[88px] rounded-xl object-cover" loading="lazy" draggable={false} />
        <div>
          <p className="text-xs text-[#999999]">Featured</p>
          <p className="font-serif italic text-lg text-white">(02)</p>
        </div>
      </div>
    </Reveal>
  );
}

/* ---------------- services ---------------- */

const SERVICES = [
  { n: "/01", t: "Brand Identity", d: "Create visual identities that align with your voice and make lasting impressions.", img: IMG.svc1, icon: Palette },
  { n: "/02", t: "UI/UX Design", d: "Focus on user-first interfaces that are both beautiful, intiative, and purposes.", img: IMG.svc2, icon: MonitorSmartphone },
  { n: "/03", t: "Web Development", d: "Develop high-performance websites and apps built to grow with you.", img: IMG.svc3, icon: Code2 },
  { n: "/04", t: "Digital Marketing", d: "Craft data-driven campaigns that attract, engage, and convert — across channels.", img: IMG.svc4, icon: Megaphone },
];

function Services({ reduced }: { reduced: boolean }) {
  return (
    <section id="services" className="scroll-mt-24 py-20 sm:py-28">
      <div className="mx-auto max-w-[1920px] px-4 sm:px-6">
        <Reveal reduced={reduced} y={56}>
          <Eyebrow>Our Services</Eyebrow>
          <Head l1="What" l2="We Do" className="mt-3" />
          <p className="mt-6 max-w-xl text-base leading-relaxed text-[#999999]">
            We craft digital experiences from idea to launch — blending strategy, design, and engineering to build products that performs.
          </p>
        </Reveal>
        <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          {SERVICES.map((s, i) => (
            <Reveal key={s.n} reduced={reduced} delay={(i % 4) * 0.07} y={30} scale={0.95}>
              <div className="group relative overflow-hidden rounded-[1.75rem] border border-white/10 bg-[#0a0a0a] transition-colors duration-300 hover:border-white/25">
                <div className="relative h-72 overflow-hidden lg:h-52">
                  <img src={s.img} alt={s.t} loading="lazy" draggable={false}
                    className="absolute inset-0 h-full w-full object-cover opacity-80 transition-transform duration-500 group-hover:scale-[1.04]" />
                  {/* dome + dotted texture overlay with the white icon chip */}
                  <img src={IMG.dome} alt="" aria-hidden draggable={false} className="absolute inset-x-0 bottom-0 mx-auto h-[86%] w-auto max-w-none" />
                  <span className="absolute bottom-14 left-1/2 flex h-14 w-14 -translate-x-1/2 items-center justify-center rounded-full bg-white text-black shadow-[0_0_30px_rgba(255,255,255,0.25)] transition-transform duration-300 group-hover:scale-110">
                    <s.icon className="h-5 w-5" />
                  </span>
                </div>
                <div className="relative z-10 p-7 pt-2">
                  <p className="font-mono text-sm text-[#999999]">{s.n}</p>
                  <h3 className="mt-3 text-2xl font-medium text-white">{s.t}</h3>
                  <p className="mt-3 max-w-sm text-sm leading-relaxed text-[#999999]">{s.d}</p>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------------- about ---------------- */

const ABOUT_BRIGHT = ["help", "ambitious", "brands", "startups", "digital", "products", "stand", "out", "scale."];
const ABOUT_DIM = ["We", "and", "build", "that", "We", "believe", "in", "working", "smart,", "building", "fast,", "and", "designing", "with", "purpose."];

function About({ reduced }: { reduced: boolean }) {
  const wmRef = useRef<HTMLElement>(null);
  const { scrollYProgress: wmProg } = useScroll({ target: wmRef, offset: ["start end", "end start"] });
  const wmYRaw = useTransform(wmProg, [0, 1], [46, -46]);
  const wmY = useSpring(wmYRaw, { stiffness: 55, damping: 24, restDelta: 0.01 });
  return (
    <section id="about" ref={wmRef} className="scroll-mt-24 py-20 sm:py-28">
      <div className="mx-auto max-w-[1920px] px-4 sm:px-6">
        <Reveal reduced={reduced} className="relative">
          {/* giant watermark word behind the about copy (reference) */}
          <span aria-hidden className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2 select-none whitespace-nowrap font-serif italic leading-none text-white/[0.05]" style={{ fontWeight: 400, fontSize: "clamp(4.5rem,14vw,12rem)" }}>
            <motion.span className="inline-block" style={reduced ? undefined : { y: wmY }}>
              InspireTrade
            </motion.span>
          </span>
          <div className="relative flex flex-col items-center text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.04] px-4 py-2 text-sm text-white/90">
              <Star className="h-3.5 w-3.5" /> About Us
            </span>
            <p className="mx-auto mt-8 max-w-2xl font-sans text-[clamp(1.35rem,2.6vw,1.9rem)] font-medium leading-snug tracking-tight">
              <span className="text-white">We help ambitious brands and startups build digital products that stand out and scale.</span>{" "}
              <span className="text-[#8a8a8a]">We believe in working smart, building fast, and designing with purpose.</span>
            </p>
          </div>
          <span className="hidden">{ABOUT_BRIGHT.join("")}{ABOUT_DIM.join("")}</span>
        </Reveal>
        <div className="mt-16 grid grid-cols-3 gap-6 sm:gap-10">
          {[
            { to: 139, suffix: "+", label: "Projects Launced" },
            { to: 10, suffix: "+", label: "Years Of Experience" },
            { to: 49, suffix: "+", label: "Happy Clients" },
          ].map((s, i) => (
            <Reveal key={s.label} reduced={reduced} delay={i * 0.08} y={40}>
              <p className="text-sm text-[#999999]">{s.label}</p>
              <motion.div
                className="mt-3 h-px w-full origin-left bg-white/10"
                initial={reduced ? undefined : { scaleX: 0 }}
                whileInView={{ scaleX: 1 }}
                viewport={{ once: true }}
                transition={{ type: "spring", stiffness: 60, damping: 20, delay: 0.15 }}
              />
              <p className="mt-6 font-sans text-5xl font-medium tracking-tight text-white sm:text-7xl">
                <CountUp to={s.to} suffix={s.suffix} reduced={reduced} />
              </p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------------- projects ---------------- */

const PROJECTS = [
  {
    tags: ["Web & App Design", "Responsive Frontends"],
    badges: [["Honor Mentions", "June 2024"], ["UI/UX Featured", "August 2024"]],
    d: "Landing page design for news platform",
    t: "The News",
    img: IMG.cover1,
  },
  {
    tags: ["Brand Identity", "Web Development"],
    badges: [["Honor Mentions", "May 2024"], ["UI/UX Featured", "July 2024"]],
    d: "Futuristic scene with a sleek VR headset",
    t: "Virtual Reality Encounter",
    img: IMG.cover2,
  },
  {
    tags: ["Brand Identity", "SEO"],
    badges: [["Honor Mentions", "March 2024"], ["UI/UX Featured", "August 2024"]],
    d: "New brand identity theo UK Theo Agency",
    t: "Theo Agency  Re-branding",
    img: IMG.cover3,
  },
];

function BadgeRow({ label, date }: { label: string; date: string }) {
  return (
    <div className="flex items-center justify-between rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5">
      <span className="flex items-center gap-2 text-xs text-[#999999]">
        <img src={IMG.awardLogo1} alt="" aria-hidden className="h-3 w-auto opacity-70" />
        {label}
      </span>
      <span className="text-xs text-[#777777]">{date}</span>
    </div>
  );
}

function Projects({ reduced }: { reduced: boolean }) {
  return (
    <section id="projects" className="scroll-mt-24 py-20 sm:py-28">
      <div className="mx-auto max-w-[1920px] px-4 sm:px-6">
        <div className="grid gap-5 md:grid-cols-2">
          {PROJECTS.map((p, i) => (
            <ScrollScale key={p.t} reduced={reduced} className={i === 0 ? "md:col-span-2" : ""}>
              <div className="group overflow-hidden rounded-[1.75rem] border border-white/10 bg-[#0a0a0a] transition-colors duration-300 hover:border-white/25">
                <div className={`overflow-hidden ${i === 0 ? "h-72 sm:h-96" : "h-64"}`}>
                  {/* reference "Cover Image": starts scale(1.15), settles to 1 */}
                  <motion.div
                    className="h-full w-full"
                    initial={reduced ? undefined : { scale: 1.15 }}
                    whileInView={{ scale: 1 }}
                    viewport={{ once: true, margin: "-80px" }}
                    transition={{ type: "spring", stiffness: 50, damping: 18 }}
                  >
                    <img src={p.img} alt={p.t} loading="lazy" draggable={false}
                      className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]" />
                  </motion.div>
                </div>
                <div className="p-7">
                  <motion.div
                    className="flex flex-wrap gap-2"
                    initial={reduced ? undefined : { opacity: 0, y: 30, scale: 0.95 }}
                    whileInView={{ opacity: 1, y: 0, scale: 1 }}
                    viewport={{ once: true, margin: "-60px" }}
                    transition={{ type: "spring", stiffness: 70, damping: 16, delay: 0.08 }}
                  >
                    {p.tags.map((t) => (
                      <span key={t} className="rounded-full border border-white/12 px-3 py-1 text-xs text-[#bbbbbb]">{t}</span>
                    ))}
                  </motion.div>
                  <motion.div
                    className="mt-4 grid gap-2 sm:grid-cols-2"
                    initial={reduced ? undefined : { opacity: 0, y: 30, scale: 0.95 }}
                    whileInView={{ opacity: 1, y: 0, scale: 1 }}
                    viewport={{ once: true, margin: "-60px" }}
                    transition={{ type: "spring", stiffness: 70, damping: 16, delay: 0.16 }}
                  >
                    {p.badges.map(([l, d]) => <BadgeRow key={l + d} label={l} date={d} />)}
                  </motion.div>
                  <motion.div
                    className="mt-4"
                    initial={reduced ? undefined : { opacity: 0, y: 30, scale: 0.95 }}
                    whileInView={{ opacity: 1, y: 0, scale: 1 }}
                    viewport={{ once: true, margin: "-60px" }}
                    transition={{ type: "spring", stiffness: 70, damping: 16, delay: 0.24 }}
                  >
                    <p className="text-sm text-[#999999]">{p.d}</p>
                    <h3 className="mt-1 text-2xl font-medium text-white">{p.t}</h3>
                  </motion.div>
                </div>
              </div>
            </ScrollScale>
          ))}
        </div>
        <Reveal reduced={reduced} className="mt-10 text-center">
          <button className="rounded-full bg-white px-7 py-3.5 text-sm font-semibold text-black transition-transform hover:scale-[1.02]">
            View All Projects
          </button>
        </Reveal>
      </div>
    </section>
  );
}

/* ---------------- process ---------------- */

const PROCESS = [
  { n: "/01", t: "Discover", d: "Create visual identities that align with your voice and make lasting impressions.", icon: PenTool },
  { n: "/02", t: "Design", d: "Shape powerful experiences with purpose-driven creativity and thoughtful execution.", icon: Layers },
  { n: "/03", t: "Develop", d: "Build scalable solutions that bring your vision to life with precision and performance.", icon: Code2 },
  { n: "/04", t: "Launch & Grow", d: "Introduce your brand with impact through strategic rollouts that captivate and convert.", icon: ArrowUp },
];

function Process({ reduced }: { reduced: boolean }) {
  return (
    <section id="process" className="scroll-mt-24 py-20 sm:py-28">
      <div className="mx-auto max-w-[1920px] px-4 sm:px-6">
        <Reveal reduced={reduced} y={56}>
          <Eyebrow>Our Process</Eyebrow>
          <Head l1="The Journey to a" l2="Successful Product" className="mt-3" />
          <p className="mt-6 max-w-xl text-base leading-relaxed text-[#999999]">
            We keep things lean and collaborative — so ideas go from concept to launch without the chaos.
          </p>
        </Reveal>
        <div className="mt-12 grid gap-5 md:grid-cols-2">
          {PROCESS.map((p, i) => (
            <Reveal key={p.n} reduced={reduced} delay={(i % 4) * 0.07} y={30} scale={0.95}>
              <div className="group relative overflow-hidden rounded-[1.75rem] border border-white/10 bg-[#0a0a0a] p-8 transition-colors duration-300 hover:border-white/25">
                <p className="font-mono text-sm text-[#999999]">{p.n}</p>
                <h3 className="mt-4 text-3xl font-medium text-white">{p.t}</h3>
                <p className="mt-4 max-w-md text-sm leading-relaxed text-[#999999]">{p.d}</p>
                {/* dome + white icon chip (reference card motif) */}
                <div className="relative mt-10 h-36">
                  <img src={IMG.dome} alt="" aria-hidden draggable={false} className="absolute inset-x-0 bottom-[-46%] mx-auto w-[120%] max-w-none opacity-90" />
                  <span className="absolute bottom-6 left-1/2 flex h-14 w-14 -translate-x-1/2 items-center justify-center rounded-full bg-white text-black shadow-[0_0_30px_rgba(255,255,255,0.25)] transition-transform duration-300 group-hover:scale-110">
                    <p.icon className="h-5 w-5" />
                  </span>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------------- awards ---------------- */

const AWARDS = [
  ["Awwwards", "SOTY 2025 - 1st Winner", "A.I Car Landing page"],
  ["Css Awards", "Top 5 Best of eCommerce Websites 2024", "Theo Agency, Re-branding"],
  ["Behance", "Winner - US Behance Portfolio Review 2024", "Virtual Reality, Encounter"],
  ["Awwwards", "Honor SOTD November, 2024", "The News"],
];

function Awards({ reduced }: { reduced: boolean }) {
  return (
    <section id="awards" className="scroll-mt-24 py-20 sm:py-28">
      <div className="mx-auto max-w-[1920px] px-4 sm:px-6">
        <Reveal reduced={reduced} y={56}>
          <Eyebrow>Our Award</Eyebrow>
        </Reveal>
        <div className="mt-10">
          {AWARDS.map(([platform, achievement, project], i) => (
            <Reveal key={achievement} reduced={reduced} delay={i * 0.04}>
              <div className="group grid grid-cols-[1fr] items-center gap-2 border-t border-white/10 px-2 py-6 transition-colors duration-200 last:border-b hover:bg-white/[0.03] sm:grid-cols-[220px_1fr_260px] sm:gap-6">
                <p className="text-lg font-medium text-white">{platform}</p>
                <p className="text-[#999999]">{achievement}</p>
                <p className="text-right text-sm text-[#777777] transition-colors group-hover:text-white">{project}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------------- team marquee ---------------- */

const TEAM = [
  { dept: "Development Team", name: "Jordan Miles", role: "Full Stack Engineer", img: IMG.m1 },
  { dept: "Leadership", name: "Avery James", role: "Founder & Product Lead", img: IMG.m2 },
  { dept: "Marketing Team", name: "Ryan Adams", role: "Growth & Marketing Lead", img: IMG.m3 },
  { dept: "Frontend Team", name: "Ethan Chen", role: "Lead Frontend", img: IMG.m4 },
  { dept: "Design Team", name: "Riley Thompson", role: "Design Director", img: IMG.m5 },
];

function TeamCard({ m }: { m: (typeof TEAM)[number] }) {
  return (
    <div className="w-60 shrink-0">
      <img src={m.img} alt={m.name} loading="lazy" draggable={false} className="h-72 w-full rounded-2xl object-cover" />
      <p className="mt-4 text-xs text-[#999999]">{m.dept}</p>
      <p className="mt-1 text-lg font-medium text-white">{m.name}</p>
      <p className="text-sm text-[#999999]">{m.role}</p>
    </div>
  );
}

function Team({ reduced }: { reduced: boolean }) {
  const row = (hidden: boolean) => (
    <div aria-hidden={hidden || undefined} className="flex shrink-0 gap-5 pr-5">
      {TEAM.map((m) => <TeamCard key={m.name} m={m} />)}
    </div>
  );
  return (
    <section id="team" className="scroll-mt-24 py-20 sm:py-28">
      <div className="mx-auto max-w-[1920px] px-4 sm:px-6">
        <Reveal reduced={reduced} y={56}>
          <Eyebrow>Team Members</Eyebrow>
          <Head l1="Meet Our" l2="Team Members" className="mt-3" />
        </Reveal>
      </div>
      <div className="mt-12 overflow-hidden">
        <div className={reduced ? "flex overflow-x-auto px-6" : "p252-marquee flex"}>
          {row(false)}
          {!reduced && row(true)}
        </div>
      </div>
    </section>
  );
}

/* ---------------- pricing ---------------- */

const PLANS = [
  {
    n: "1", name: "Starter Plan", aud: "For early-stage ideas or small projects",
    price: "$2,500+", per: "/ Project", popular: false,
    feats: ["Discovery session & roadmap", "Basic frontend development", "2 rounds of revisions", "1-week turnaround"],
  },
  {
    n: "2", name: "Growth Plan", aud: "For growing brands or MVP launches",
    price: "$6,500+", per: "/ Project", popular: true,
    feats: ["End-to-end design & dev", "Responsive frontend & CMS", "Light brand styling", "SEO-ready & launch support", "2-3 weeks delivery"],
  },
  {
    n: "3", name: "Custom Plan", aud: "For complex products or long-term builds",
    price: "Custom", per: "/ Project", popular: false,
    feats: ["Full product design + development", "Feature-rich platforms or apps", "Advanced backend integrations", "Dedicated team & PM"],
  },
];

function Plan({ p, reduced, onSignup, delay }: { p: (typeof PLANS)[number]; reduced: boolean; onSignup: () => void; delay: number }) {
  const [open, setOpen] = useState(false);
  return (
    <Reveal reduced={reduced} delay={delay} className="h-full">
      <div className={`relative flex h-full flex-col rounded-[1.75rem] border p-7 ${p.popular ? "border-white/30 bg-[#101010]" : "border-white/10 bg-[#0a0a0a]"}`}>
        {p.popular && (
          <span className="absolute right-6 top-6 rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-black">Popular</span>
        )}
        <p className="font-mono text-sm text-[#999999]">{p.n}</p>
        <h3 className="mt-3 text-2xl font-medium text-white">{p.name}</h3>
        <p className="mt-1 text-sm text-[#999999]">{p.aud}</p>
        <p className="mt-6 flex items-baseline gap-2">
          <span className="text-4xl font-medium text-white">{p.price}</span>
          <span className="text-sm text-[#999999]">{p.per}</span>
        </p>
        <button
          onClick={onSignup}
          className="mt-6 w-full rounded-full bg-white px-5 py-3 text-sm font-semibold text-black transition-transform hover:scale-[1.02]"
        >
          Get Started
        </button>
        {/* Plan Detail expander */}
        <div className="mt-6 flex items-center gap-3">
          <span className="h-px flex-1 bg-white/10" />
          <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex items-center gap-1.5 text-sm text-[#999999] transition-colors hover:text-white">
            Plan Detail {open ? <Minus className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          </button>
          <span className="h-px flex-1 bg-white/10" />
        </div>
        {open && (
          <ul className="mt-4 space-y-2.5">
            {p.feats.map((f) => (
              <li key={f} className="flex items-start gap-2.5 text-sm text-[#cccccc]">
                <span className="mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-white/10"><Check className="h-2.5 w-2.5" /></span>
                {f}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Reveal>
  );
}

function Pricing({ reduced, onSignup }: { reduced: boolean; onSignup: () => void }) {
  return (
    <section id="pricing" className="relative overflow-hidden scroll-mt-24 py-20 sm:py-28">
      {/* reference "Light": a soft ambient glow behind the pricing cards */}
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-[8%] h-[380px] w-[min(680px,90vw)] -translate-x-1/2 rounded-full bg-white/[0.05] blur-[130px]" />
      <div className="mx-auto max-w-[1920px] px-4 sm:px-6">
        <Reveal reduced={reduced} y={56}>
          <Eyebrow>Pricing Plan</Eyebrow>
          <Head l1="Plans" l2="That Scale With You" className="mt-3" />
          <p className="mt-6 max-w-xl text-base leading-relaxed text-[#999999]">
            Whether you're launching a startup or growing a product, we've got a plan that fits your stage — no fluff, just what you need.
          </p>
        </Reveal>
        <div className="mt-12 grid gap-5 md:grid-cols-3">
          {PLANS.map((p, i) => <Plan key={p.n} p={p} reduced={reduced} onSignup={onSignup} delay={i * 0.07} />)}
        </div>
      </div>
    </section>
  );
}

/* ---------------- testimonials ---------------- */

const QUOTES = [
  { q: "InspireTrade felt like an extension of our team. Their design instincts and speed were exactly what we needed to launch on time — and with style.", n: "Sarah Coleman", r: "CEO at NovaTech", img: IMG.t1 },
  { q: "From the first call to the final handoff, everything was seamless. The UI/UX work was some of the best we've seen.", n: "Daniel Reyes", r: "Product Manager at Clarity CRM", img: IMG.t2 },
  { q: "We came to InspireTrade with a rough idea, and they turned it into a beautiful, functional MVP in weeks. Highly recommended.", n: "Rachel Lin", r: "Co-Founder at Driftly", img: IMG.t3 },
  { q: "Their process is clear, communication is fast, and the results speak for themselves. We saw a 40% boost in engagement post-launch.", n: "Jason Ford", r: "Marketing Lead at BrightChain", img: IMG.t4 },
];

function Testimonials({ reduced }: { reduced: boolean }) {
  return (
    <section id="testimonials" className="relative overflow-hidden scroll-mt-24 py-20 sm:py-28">
      <BgPattern reduced={reduced} src={IMG.bgPattern} className="inset-x-0 bottom-0 h-[340px] opacity-[0.14]" />
      <div className="mx-auto max-w-[1920px] px-4 sm:px-6">
        <Reveal reduced={reduced} y={56}>
          <Eyebrow>Testimonials</Eyebrow>
          <Head l1="Hear from" l2="the Clients" className="mt-3" />
        </Reveal>
        <div className="mt-12 grid gap-5 md:grid-cols-2">
          {QUOTES.map((t, i) => (
            <Reveal key={t.n} reduced={reduced} delay={(i % 2) * 0.08} y={30} scale={0.95}>
              <div className="h-full rounded-[1.75rem] border border-white/10 bg-[#0a0a0a] p-7 transition-colors duration-300 hover:border-white/25">
                <p className="text-base leading-relaxed text-[#dddddd]">"{t.q}"</p>
                <div className="mt-6 flex items-center gap-3">
                  <img src={t.img} alt={t.n} loading="lazy" draggable={false} className="h-11 w-11 rounded-full object-cover" />
                  <div>
                    <p className="text-sm font-medium text-white">{t.n}</p>
                    <p className="text-xs text-[#999999]">{t.r}</p>
                  </div>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------------- partnered ticker ---------------- */

function Partnered({ reduced }: { reduced: boolean }) {
  const row = (hidden: boolean) => (
    <div aria-hidden={hidden || undefined} className="flex shrink-0 items-center gap-16 pr-16">
      {[IMG.ticker1, IMG.ticker2, IMG.ticker3, IMG.ticker4, IMG.ticker5].map((src, i) => (
        <img key={i} src={src} alt="" aria-hidden loading="lazy" className="h-5 w-auto opacity-70 transition-opacity hover:opacity-100" />
      ))}
    </div>
  );
  return (
    <section className="py-14">
      <div className="mx-auto max-w-[1920px] px-4 sm:px-6">
        <Reveal reduced={reduced} y={56}>
          <p className="text-center text-sm text-[#999999]">We've Partnered With</p>
        </Reveal>
      </div>
      <div className="mt-8 overflow-hidden">
        <div className={reduced ? "flex justify-center overflow-x-auto" : "p252-marquee flex"}>
          {row(false)}
          {!reduced && row(true)}
        </div>
      </div>
    </section>
  );
}

/* ---------------- FAQ ---------------- */

const FAQS = [
  ["How long does a typical project take?", "Project timelines vary based on scope, but most branding or website projects take between 2–4 weeks. Complex apps or platforms may take longer — we'll always give you a clear timeline upfront."],
  ["Do you offer ongoing support after launch?", "Yes — every project ships with a support window, and we offer flexible retainers for teams that want us on call after launch."],
  ["What if I only need design or development, not both?", "That's completely fine. Our plans are modular, so you can engage us for design, development, or both — whichever your stage needs."],
  ["Can you work with my internal team?", "Absolutely. We regularly embed with in-house teams and adapt to your tools, rituals and review cycles."],
  ["Do you work with startups or only established companies?", "Both. We love early-stage ideas that need a strong start as much as established brands that need to scale."],
];

function Faq({ reduced }: { reduced: boolean }) {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section id="faq" className="scroll-mt-24 py-20 sm:py-28">
      <div className="mx-auto max-w-[1920px] px-4 sm:px-6">
        <Reveal reduced={reduced} y={56}>
          <Eyebrow>FAQs</Eyebrow>
          <Head l1="FAQs" l2="" className="mt-3" />
        </Reveal>
        <div className="mt-10">
          {FAQS.map(([q, a], i) => (
            <Reveal key={q} reduced={reduced} delay={i * 0.03}>
              <div className="border-t border-white/10 last:border-b">
                <button
                  onClick={() => setOpen(open === i ? null : i)}
                  aria-expanded={open === i}
                  className="flex w-full items-center justify-between gap-6 px-2 py-6 text-left"
                >
                  <span className="text-lg font-medium text-white sm:text-xl">{q}</span>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/15 text-white transition-colors hover:bg-white/10">
                    {open === i ? <Minus className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                  </span>
                </button>
                {open === i && (
                  <motion.p
                    initial={reduced ? undefined : { opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                    className="overflow-hidden px-2 pb-6 text-sm leading-relaxed text-[#999999]"
                  >
                    {a}
                  </motion.p>
                )}
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------------- contact + footer ---------------- */

function Contact({ reduced }: { reduced: boolean }) {
  const [sent, setSent] = useState(false);
  return (
    <section id="contact" className="scroll-mt-24 px-6 pb-20">
      <Reveal reduced={reduced} className="mx-auto max-w-[1920px]">
        <div className="relative overflow-hidden rounded-[2.5rem] border border-white/10 bg-[#0a0a0a]">
          <img src={IMG.ctaBg} alt="" aria-hidden draggable={false} className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-40" />
          <div className="relative px-8 pb-12 pt-16 sm:px-14 sm:pt-20">
            <h2 className="font-sans text-[clamp(2.4rem,6vw,4.5rem)] font-medium leading-[1.08] tracking-tight text-white">
              Let's Talk
              <span className="block bg-gradient-to-r from-white via-white to-[#8a8a8a] bg-clip-text font-serif italic text-transparent" style={{ fontWeight: 400 }}>
                Your Next Big Idea
              </span>
            </h2>
            <p className="mt-10 text-xl text-[#999999] sm:text-2xl">Fill This Form Below</p>
            {sent ? (
              <p className="mt-8 text-lg text-white">Message sent — we'll get back to you shortly.</p>
            ) : (
              <form
                className="mt-8 max-w-xl space-y-7"
                onSubmit={(e) => { e.preventDefault(); setSent(true); }}
              >
                {[
                  ["Your Name", "Enter your full name", "text"],
                  ["Your Email", "Enter the e-mail", "email"],
                ].map(([label, ph, type]) => (
                  <div key={label} className="border-b border-white/15 pb-2">
                    <label className="text-sm font-semibold text-white">{label}</label>
                    <input required type={type} placeholder={ph} className="mt-2 w-full bg-transparent text-white placeholder:text-[#666666] focus:outline-none" />
                  </div>
                ))}
                <div className="border-b border-white/15 pb-2">
                  <label className="text-sm font-semibold text-white">More About The Project</label>
                  <textarea rows={3} placeholder="Tell us about your project" className="mt-2 w-full resize-none bg-transparent text-white placeholder:text-[#666666] focus:outline-none" />
                </div>
                <button type="submit" className="rounded-full bg-white px-7 py-3.5 text-sm font-semibold text-black transition-transform hover:scale-[1.02]">
                  Send Message
                </button>
              </form>
            )}
          </div>
        </div>
      </Reveal>
    </section>
  );
}

function Footer({ reduced }: { reduced: boolean }) {
  return (
    <footer className="relative overflow-hidden border-t border-white/10">
      <img src={IMG.footerImg} alt="" aria-hidden draggable={false} className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-25" />
      <div className="relative mx-auto max-w-[1920px] px-4 sm:px-6 py-14">
        <img src={IMG.logo} alt="InspireTrade" className="h-5 w-auto opacity-90" draggable={false} />
        <div className="mt-10 grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="text-sm font-semibold text-white">Location</p>
            <p className="mt-3 text-sm leading-relaxed text-[#999999]">1234 Market Street, Suite 500<br />San Francisco, CA 94103, US</p>
          </div>
          <div>
            <p className="text-sm font-semibold text-white">Contact</p>
            <p className="mt-3 text-sm leading-relaxed text-[#999999]">info@inspiretrade.app<br />+1 (415) 555-0132</p>
          </div>
          <div>
            <p className="text-sm font-semibold text-white">Links</p>
            <ul className="mt-3 space-y-2 text-sm text-[#999999]">
              {NAV.slice(0, 4).map(([label, href]) => (
                <li key={href}><a href={href} className="transition-colors hover:text-white">{label === "Projects" ? "Project" : label === "Contact" ? "Blogs" : label}</a></li>
              ))}
            </ul>
          </div>
          <div>
            <p className="text-sm font-semibold text-white">Socials</p>
            <ul className="mt-3 space-y-2 text-sm text-[#999999]">
              {["Instagram", "X(Twitter)", "Behance", "Dribbble"].map((s) => (
                <li key={s}><span className="cursor-pointer transition-colors hover:text-white">{s}</span></li>
              ))}
            </ul>
          </div>
        </div>
        <div className="mt-12 flex items-center justify-between border-t border-white/10 pt-6">
          <p className="text-xs text-[#777777]">© 2025 InspireTrade. All Right Reserved</p>
          <button onClick={() => window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" })} className="flex items-center gap-2 text-xs text-[#999999] transition-colors hover:text-white">
            Back to Top <ArrowUp className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </footer>
  );
}

/* ---------------- page ---------------- */

/* P255 addendum — premium white cursor glow: a soft spotlight springing after
   the mouse, brightening over interactive elements, fading in/out at the page
   edges. Pointer-fine devices only, off for reduced motion, pointer-events:none
   so it never blocks clicks, selection or scrolling; pure motion values, zero
   React re-renders. */
function CursorGlow({ reduced }: { reduced: boolean }) {
  const [enabled] = useState(
    () => !reduced && typeof window !== "undefined" && !!window.matchMedia?.("(hover: hover) and (pointer: fine)").matches,
  );
  const x = useMotionValue(-560);
  const y = useMotionValue(-560);
  const vis = useMotionValue(0);
  const boost = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 150, damping: 24, mass: 0.55 });
  const sy = useSpring(y, { stiffness: 150, damping: 24, mass: 0.55 });
  const sVis = useSpring(vis, { stiffness: 80, damping: 22 });
  const sBoost = useSpring(boost, { stiffness: 150, damping: 20 });
  const opacity = useTransform([sVis, sBoost], ([v, b]: number[]) => v * (0.085 + 0.075 * b));
  const scale = useTransform(sBoost, (b) => 1 + 0.16 * b);
  useEffect(() => {
    if (!enabled) return;
    const move = (e: MouseEvent) => { x.set(e.clientX); y.set(e.clientY); vis.set(1); };
    const over = (e: MouseEvent) => boost.set((e.target as HTMLElement).closest?.("a,button,input,select,textarea,[role='button']") ? 1 : 0);
    const out = (e: MouseEvent) => { if (!e.relatedTarget) vis.set(0); };
    const enter = () => vis.set(1);
    window.addEventListener("mousemove", move, { passive: true });
    window.addEventListener("mouseover", over, { passive: true });
    document.addEventListener("mouseleave", out);
    document.addEventListener("mouseenter", enter);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseover", over);
      document.removeEventListener("mouseleave", out);
      document.removeEventListener("mouseenter", enter);
    };
  }, [enabled, x, y, vis, boost]);
  if (!enabled) return null;
  return (
    <motion.div aria-hidden className="pointer-events-none fixed left-0 top-0 z-[60] will-change-transform" style={{ x: sx, y: sy, opacity }}>
      <motion.div style={{ scale }}>
        <div
          className="h-[460px] w-[460px] -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{ background: "radial-gradient(circle, rgba(255,255,255,0.12) 0%, rgba(255,255,255,0.055) 30%, rgba(255,255,255,0.02) 52%, transparent 70%)" }}
        />
      </motion.div>
    </motion.div>
  );
}

export default function AgenciyClone({ reduced, onLogin, onSignup }: Props) {
  /* Lenis inertial scrolling — the premium glide the reference is known for.
     Component-scoped: mounted only on the clone homepage, native scroll
     elsewhere. Disabled for prefers-reduced-motion users. */
  useEffect(() => {
    if (reduced) return;
    const lenis = new Lenis({
      lerp: 0.085,
      smoothWheel: true,
      syncTouch: false,
      touchMultiplier: 1.6,
      wheelMultiplier: 1,
    });
    let raf = 0;
    const loop = (time: number) => { lenis.raf(time); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest?.('a[href^="#"]') as HTMLAnchorElement | null;
      if (!a) return;
      const id = a.getAttribute("href") || "";
      if (id.length < 2) return;
      const el = document.querySelector(id);
      if (el) {
        e.preventDefault();
        lenis.scrollTo(el as HTMLElement, { offset: -80, duration: 1.4 });
      }
    };
    document.addEventListener("click", onClick);
    return () => {
      cancelAnimationFrame(raf);
      lenis.destroy();
      document.removeEventListener("click", onClick);
    };
  }, [reduced]);

  return (
    <div className="bg-black font-sans text-white antialiased">
      <Header reduced={reduced} onLogin={onLogin} onSignup={onSignup} />
      <main>
        <Hero reduced={reduced} onSignup={onSignup} />
        <Featured reduced={reduced} />
        <Services reduced={reduced} />
        <About reduced={reduced} />
        <Projects reduced={reduced} />
        <Process reduced={reduced} />
        <Awards reduced={reduced} />
        <Team reduced={reduced} />
        <Pricing reduced={reduced} onSignup={onSignup} />
        <Testimonials reduced={reduced} />
        <Partnered reduced={reduced} />
        <Faq reduced={reduced} />
        <Contact reduced={reduced} />
      </main>
      <Footer reduced={reduced} />
      <CursorGlow reduced={reduced} />
    </div>
  );
}
