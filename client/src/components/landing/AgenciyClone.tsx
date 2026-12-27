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
import { NewYearTree } from "@/components/landing/NewYearTree";
import { SnowCanvas } from "@/components/layout/ThemeBackdrop";
import { fetchPayoutStats } from "@/components/PayoutCounter";
import { useGlobalStats } from "@/hooks/use-trades";
import { useAuth } from "@/hooks/use-auth";
import { GiveawayModal } from "@/components/giveaway/GiveawayModal";
import { fetchGiveawayStatusAuthed } from "@/lib/giveaway";
import { AnimatedNumber } from "@/components/ui/motion-primitives";
import "lenis/dist/lenis.css";
import { ActivitySquare, ArrowRight, ArrowUp, ArrowUpRight, BarChart3, BookOpen, Check, ChevronDown, Code2, Gift, Layers, Megaphone, Minus, MonitorSmartphone, Palette, PenTool, Plus, Star, TerminalSquare, Trophy } from "lucide-react";

const CD = "https://framerusercontent.com/images";
const IMG = {
  logo: "/logo.png",
  ticker1: `${CD}/Os7ysPpNF81KXSwoiKe05fqaug.svg`,
  ticker2: `${CD}/IiHC7c0IrE5gCeVJ5uuD6MpFB4o.svg`,
  ticker3: `${CD}/xQD7ksKN1zo25trsYz1zfhQF3s.svg`,
  ticker4: `${CD}/PwEx7CMnmSjZlq05ledcnMg0nA.svg`,
  ticker5: `${CD}/gkkSyTiBsQ6NpzUiFeoxGL3mVwc.svg`,
  svc1: "/img/svc-propfirm.png",
  svc2: "/img/svc-terminal.png",
  svc3: "/img/svc-journal.png",
  svc4: "/img/svc-rewards.png",
  dome: `${CD}/oPQWgRocD3jqCH2gmrM6yfyrg0.svg`,
  /* the reference's animated background: a looping particle-wave terrain video
     (framerusercontent asset, 1280x860, ~4MB, plays muted/looped, paused offscreen) */
  bgPattern: `${CD}/Mgx0Qq7ew3h1frg8a3PNel.svg`,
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
  ["Blog", "#faq"], /* was #awards — section removed; FAQ is the closest content section */
  ["Contact", "#contact"],
] as const;

/* P260 — magnetic buttons: Login / Get Started are gently pulled toward the
   cursor (transform-only, clamped, springs back on leave). Pointer-fine +
   motion-safe devices only; zero re-renders. */
function Magnetic({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof window === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    if (!window.matchMedia?.("(hover: hover) and (pointer: fine)").matches) return;
    const host = el.parentElement;
    if (!host) return;
    const move = (e: MouseEvent) => {
      const r = el.getBoundingClientRect();
      const dx = Math.max(-10, Math.min(10, (e.clientX - (r.left + r.width / 2)) * 0.22));
      const dy = Math.max(-8, Math.min(8, (e.clientY - (r.top + r.height / 2)) * 0.22));
      el.style.transform = `translate(${dx}px, ${dy}px)`;
    };
    const reset = () => { el.style.transform = ""; };
    host.addEventListener("mousemove", move, { passive: true });
    host.addEventListener("mouseleave", reset);
    return () => { host.removeEventListener("mousemove", move); host.removeEventListener("mouseleave", reset); el.style.transform = ""; };
  }, []);
  return <span ref={ref} className="inline-block will-change-transform transition-transform duration-300 ease-out">{children}</span>;
}

function Header({ reduced, onLogin, onSignup }: Props) {
  const [active, setActive] = useState("#top");
  const [hover, setHover] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const linkRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const [bar, setBar] = useState<{ x: number; w: number } | null>(null);

  /* P258 — active-section highlight via IntersectionObserver (no scroll work) */
  useEffect(() => {
    const obs = new IntersectionObserver(
      (es) => { for (const e of es) if (e.isIntersecting) setActive(`#${e.target.id}`); },
      { rootMargin: "-40% 0px -55% 0px" },
    );
    for (const [, href] of NAV) {
      const el = document.getElementById(href.slice(1));
      if (el) obs.observe(el);
    }
    return () => obs.disconnect();
  }, []);

  /* soft dark gradient behind the header once scrolled (opacity-only) */
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  const target = hover ?? active;
  useEffect(() => {
    const el = linkRefs.current[target];
    const nav = el?.parentElement;
    setBar(el && nav ? { x: el.offsetLeft, w: el.offsetWidth } : null);
  }, [target]);

  return (
    <header className="fixed inset-x-0 top-0 z-50">
      <div
        aria-hidden
        className={`absolute inset-0 bg-gradient-to-b from-black/85 via-black/50 to-transparent transition-opacity duration-300 ${scrolled ? "opacity-100" : "opacity-0"}`}
      />
      <div className="relative mx-auto flex max-w-[1920px] items-center justify-between px-4 py-5 sm:px-6">
        <a href="#top" className="flex items-center" aria-label="InspireTrade home">
          <img src={IMG.logo} alt="InspireTrade" className="h-5 w-auto sm:h-7" draggable={false} />
        </a>
        {/* P258 — minimal frameless menu: one centered row + sliding 2px underline */}
        <nav onMouseLeave={() => setHover(null)} className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-10 md:flex">
          {NAV.map(([label, href]) => (
            <a
              key={href}
              href={href}
              ref={(el) => { linkRefs.current[href] = el; }}
              onMouseEnter={() => setHover(href)}
              className={`block pb-[10px] text-sm font-medium transition-colors duration-200 ${target === href ? "text-white" : "text-[#a1a1aa] hover:text-white"}`}
            >
              {label}
            </a>
          ))}
          <span
            aria-hidden
            className="absolute bottom-0 left-0 h-[2px] rounded-full bg-white transition-transform duration-300 ease-out"
            style={bar ? { width: bar.w, transform: `translateX(${bar.x}px)` } : { opacity: 0 }}
          />
        </nav>
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* P260 — mobile: both buttons compact in the top-right, no hamburger */}
          <Magnetic>
            <InvertGhost onClick={onLogin} className="px-2.5 py-1.5 text-[11px] sm:px-3.5 sm:text-xs">Login</InvertGhost>
          </Magnetic>
          <Magnetic>
            <InvertPill onClick={onSignup} className="px-2.5 py-1.5 text-[11px] sm:px-3.5 sm:text-xs">Get Started</InvertPill>
          </Magnetic>
        </div>
      </div>
    </header>
  );
}

/* ---------------- P257 flip hover + P256 invert buttons ---------------- */

/* Reference nav hover: the label slides out upward while a duplicate slides
   in from below (double-layer text flip). No color hacks, no underline. */
function FlipLink({ label, href, className = "" }: { label: string; href?: string; className?: string }) {
  const inner = (
    <span className="relative block overflow-hidden">
      <span className="block transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-[120%]">{label}</span>
      <span aria-hidden className="absolute inset-0 block translate-y-[120%] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-y-0">{label}</span>
    </span>
  );
  const cls = `group relative overflow-hidden text-[#999999] transition-colors duration-300 hover:text-white ${className}`;
  return href ? (
    <a href={href} className={cls}>{inner}</a>
  ) : (
    <span className={`cursor-pointer ${cls}`}>{inner}</span>
  );
}



/* P256 — Agenciy "Let's Chat" inversion: a color layer slides up inside the
   overflow-hidden pill while text/icon colors crossfade to the inverted
   scheme. ~450ms, smooth decel ease. Keyboard focus mirrors hover. */
function InvertGhost({ children, onClick, className = "" }: { children: React.ReactNode; onClick: () => void; className?: string }) {
  return (
    <button onClick={onClick} className={`group relative overflow-hidden rounded-full border border-white/25 px-5 py-2.5 text-sm font-medium text-white transition-transform duration-200 active:scale-95 ${className}`}>
      <span aria-hidden className="absolute inset-0 translate-y-[102%] rounded-full bg-white transition-transform duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-y-0 group-focus-visible:translate-y-0" />
      <span className="relative z-10 transition-colors duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:text-black group-focus-visible:text-black">{children}</span>
    </button>
  );
}

function InvertPill({ children, onClick, className = "" }: { children: React.ReactNode; onClick: () => void; className?: string }) {
  return (
    <button onClick={onClick} className={`group relative overflow-hidden rounded-full bg-white py-2 pl-5 pr-2 text-sm font-semibold text-black transition-transform duration-200 active:scale-95 ${className}`}>
      <span aria-hidden className="absolute inset-0 translate-y-[102%] rounded-full bg-black transition-transform duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-y-0 group-focus-visible:translate-y-0" />
      <span className="relative z-10 flex items-center gap-2.5 transition-colors duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:text-white group-focus-visible:text-white">
        {children}
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-black text-white transition-colors duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:bg-white group-hover:text-black group-focus-visible:bg-white group-focus-visible:text-black">
          <ArrowUpRight className="h-3.5 w-3.5" />
        </span>
      </span>
    </button>
  );
}

/* ---------------- hero ---------------- */

/* The Agenciy hero's animated wave terrain — a looping video layer. Paused via
   IntersectionObserver whenever the hero scrolls out of view (the reference
   does the same); reduced-motion keeps a single static frame. */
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

/* P259 — hero statistics strip: REAL platform data only (payout aggregate +
   global site stats). No fabricated numbers; the prize pool is the factual
   Christmas Giveaway total (P258). */
function HeroStats({ reduced }: { reduced: boolean }) {
  const { data } = useGlobalStats("allTime");
  const [paid, setPaid] = useState(0);
  useEffect(() => {
    let on = true;
    void fetchPayoutStats().then((d) => { if (on) setPaid(d.totalPaidUsd || 0); });
    return () => { on = false; };
  }, []);
  const winRate = Number(data?.winRate ?? 0);
  const totalTrades = Number(data?.totalTrades ?? 0);
  const netPnl = Number(data?.netPnl ?? 0);
  /* P260 — the approved four-stat layout, ALL REAL: Total Paid Out (payout
     aggregate), Total Net PNL (cached server aggregate of users' own trade
     results), Win Rate and Total Trades (site stats aggregate). */
  const items = [
    { icon: Trophy, label: "Total Paid Out", value: <AnimatedNumber nearTarget value={paid} prefix="$" format={{ maximumFractionDigits: 0 }} /> },
    { icon: BarChart3, label: "Total Net PNL", value: <AnimatedNumber nearTarget value={netPnl} prefix="$" format={{ maximumFractionDigits: 2 }} /> },
    { icon: ActivitySquare, label: "Win Rate", value: <AnimatedNumber nearTarget value={winRate} format={{ maximumFractionDigits: 1 }} suffix="%" /> },
    { icon: Gift, label: "Total Trades", value: <AnimatedNumber nearTarget value={totalTrades} format={{ maximumFractionDigits: 0 }} /> },
  ];
  return (
    <div className="mt-10 flex flex-wrap gap-x-8 gap-y-4">
      {items.map((it) => (
        <div key={it.label} className="flex items-center gap-2.5">
            <it.icon className="h-4 w-4 text-emerald-400" />
            <div>
              <p className="font-mono text-lg font-semibold tracking-tight text-white">{it.value}</p>
              <p className="text-[11px] text-white/55">{it.label}</p>
            </div>
          </div>
        
      ))}
    </div>
  );
}

function Hero({ reduced, onSignup, onOpenGiveaway }: Pick<Props, "reduced" | "onSignup"> & { onOpenGiveaway: () => void }) {
  return (
    /* P270 (owner) — the photographic room no longer loads: the background is
       a radial emerald gradient + the shared snowfall, and the tree is drawn
       from candlesticks on ONE canvas (see NewYearTree) */
    <section id="top" className="hero-ny relative overflow-hidden pt-28 sm:pt-32">
      {/* desktop: the tree fills the section behind the text */}
      <div className="absolute inset-0 z-0 hidden overflow-hidden lg:block">
        <NewYearTree reduced={reduced} onGift={onOpenGiveaway} />
      </div>
      <div className="absolute inset-y-0 left-0 hidden w-[46%] bg-gradient-to-r from-[#030807]/85 via-[#030807]/25 to-transparent lg:block" />
      <div className="relative z-10 mx-auto flex min-h-[94svh] max-w-[1920px] flex-col px-6 pb-28 sm:pb-40">
        <div className="w-full max-w-xl pt-4 lg:max-w-[46%]">
          {/* New Year Giveaway badge (P270) */}
          <motion.a
            href="#giveaway"
            initial={reduced ? undefined : { opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.05 }}
            className="tr-badge inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold text-emerald-200 transition-colors hover:text-emerald-100"
          >
            <Gift className="h-3.5 w-3.5" />
            New Year Giveaway
            <ArrowRight className="h-3.5 w-3.5 opacity-70" />
          </motion.a>
          <motion.h1
            initial={reduced ? undefined : { opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ type: "spring", stiffness: 55, damping: 16, delay: 0.08 }}
            className="mt-6 whitespace-nowrap font-sans text-[clamp(2.1rem,4.2vw,4.2rem)] font-medium leading-[1.08] tracking-tight text-white sm:whitespace-normal"
          >
            <span className="block">Everything about trading</span>
            <span className="block font-serif italic" style={{ fontWeight: 400 }}>
              <span className="bg-gradient-to-r from-emerald-300 via-emerald-400 to-emerald-500 bg-clip-text text-transparent">all in one</span>
              <span className="text-white"> place</span>
            </span>
          </motion.h1>
          <Reveal reduced={reduced} delay={0.18} y={18}>
            <p className="mt-6 max-w-lg text-base leading-relaxed text-white/70 sm:text-lg">
              Free Trading Terminal, Prop Challenges,<br className="hidden sm:block" /> Journal, Rewards and more.
            </p>
          </Reveal>
          <Reveal reduced={reduced} delay={0.26} y={18}>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Magnetic>
                <button onClick={onSignup} className="tr-btn-primary inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold text-black transition-transform duration-200 hover:scale-[1.03] active:scale-95">
                  Get Started <ArrowRight className="h-4 w-4" />
                </button>
              </Magnetic>
              <Magnetic>
                <a href="#services" className="tr-btn-ghost inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold text-emerald-100 transition-colors hover:text-white">
                  Explore Platform <ChevronDown className="h-3.5 w-3.5 opacity-70" />
                </a>
              </Magnetic>
            </div>
          </Reveal>
        </div>
        {/* P270 — mobile: the candlestick tree gets its own block BELOW the
            text (smaller, three gifts), desktop keeps the absolute tree */}
        <div className="relative z-0 -mx-2 mt-6 h-[430px] w-auto lg:hidden">
          <NewYearTree reduced={reduced} onGift={onOpenGiveaway} />
        </div>
        {/* P267 (owner) — the four real statistics sit at the hero BOTTOM-LEFT */}
        <div className="relative z-10 mt-auto w-full max-w-xl lg:max-w-[46%]">
          <HeroStats reduced={reduced} />
        </div>
        {/* We do — service list bottom-left of the hero */}
        <Reveal reduced={reduced} delay={0.25} className="relative z-10 pt-10">
          {/* scroll-down cue pinned to the hero bottom */}
          <a href="#services" aria-label="Scroll down"
            className="absolute -bottom-16 left-1/2 z-10 flex h-11 w-11 -translate-x-1/2 items-center justify-center rounded-full border border-white/15 bg-black/40 text-white/80 backdrop-blur transition-colors hover:text-white">
            <ChevronDown className="h-4 w-4" />
          </a>
        </Reveal>
      </div>
    </section>
  );
}

/* ---------------- services ---------------- */

const SERVICES = [
  { n: "/01", t: "Prop Firm", d: "Server-enforced challenge rules, real payouts up to $1,000,000, and certificates that mean something.", img: IMG.svc1, icon: Trophy },
  { n: "/02", t: "Terminal", d: "Live spot data, professional charting, alerts and a focused workspace — included free.", img: IMG.svc2, icon: TerminalSquare },
  { n: "/03", t: "Trade Journal", d: "Every trade auto-logged with analytics and CSV export — zero manual input.", img: IMG.svc3, icon: BookOpen },
  { n: "/04", t: "Rewards", d: "Streaks, badges and seasonal programs that reward consistent traders.", img: IMG.svc4, icon: Gift },
];

function Services({ reduced }: { reduced: boolean }) {
  return (
    <section id="services" className="scroll-mt-24 py-20 sm:py-28">
      <div className="mx-auto max-w-[1920px] px-4 sm:px-6">
        <Reveal reduced={reduced} y={56}>
          <Head l1="What" l2="We Do" className="mt-3" />
          <p className="mt-6 max-w-xl text-base leading-relaxed text-[#999999]">
            One free account opens the whole platform — live markets, a server-enforced prop challenge and a journal that logs every trade while you trade.
          </p>
        </Reveal>
        <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          {SERVICES.map((s, i) => (
            <Reveal key={s.n} reduced={reduced} delay={(i % 4) * 0.09} y={52} scale={0.9}>
              <div className="group relative overflow-hidden rounded-[1.75rem] border border-white/10 bg-[#0a0a0a] transition-colors duration-300 hover:border-white/25">
                <div className="relative h-72 overflow-hidden lg:h-52">
                  <img src={s.img} alt={s.t} loading="lazy" draggable={false}
                    className="absolute inset-0 h-full w-full object-cover opacity-80 brightness-[0.45] transition-[filter,transform] duration-500 group-hover:brightness-110 group-hover:scale-[1.04]" />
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

/* P257 — Total Payouts stat on the homepage: REAL aggregate from
   /api/payout-stats (same shared loader as the ticker), near-target counted. */
function PayoutStat({ reduced }: { reduced: boolean }) {
  const [total, setTotal] = useState(0);
  useEffect(() => {
    let on = true;
    void fetchPayoutStats().then((d) => { if (on) setTotal(d.totalPaidUsd || 0); });
    return () => { on = false; };
  }, []);
  return <AnimatedNumber nearTarget value={total} prefix="$" format={{ maximumFractionDigits: 0 }} className="font-number" />;
}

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
              <span className="text-white">A complete trading ecosystem — terminal, prop firm and journal — built with intention, clarity and care.</span>{" "}
              <span className="text-[#8a8a8a]">One account opens the whole platform: live data, server-enforced challenges and a journal that logs every trade for you.</span>
            </p>
          </div>
          <span className="hidden">{ABOUT_BRIGHT.join("")}{ABOUT_DIM.join("")}</span>
        </Reveal>
        <div className="mt-16 grid grid-cols-3 gap-6 sm:gap-10">
          {([
            { to: 139, suffix: "+", label: "Projects Launced" },
            { to: 10, suffix: "+", label: "Years Of Experience" },
            { to: 0, suffix: "", label: "Total Payouts" },
          ] as { to: number; suffix: string; label: string }[]).map((s, i) => (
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
                {s.label === "Total Payouts" ? <PayoutStat reduced={reduced} /> : <CountUp to={s.to} suffix={s.suffix} reduced={reduced} />}
              </p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------------- projects ---------------- */

/* P258 — static black-and-white inline SVG covers (no photos/videos load).
   Everything is deterministic; the glow is ONE static drop-shadow. */
const ART_DOTS = Array.from({ length: 30 }, (_, i) => ({ x: ((i * 53) % 97) / 97, y: ((i * 37) % 89) / 89, r: i % 2 ? 1.6 : 1 }));
function CardArt({ kind }: { kind: "candles" | "target" | "curve" }) {
  return (
    <svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden>
      <defs>
        <linearGradient id="ca-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1c1c1c" />
          <stop offset="1" stopColor="#000000" />
        </linearGradient>
        <filter id="ca-glow" x="-40%" y="-40%" width="180%" height="180%">
          <feDropShadow dx="0" dy="0" stdDeviation="6" floodColor="#ffffff" floodOpacity="0.35" />
        </filter>
      </defs>
      <rect width="400" height="300" fill="url(#ca-bg)" />
      {ART_DOTS.map((d, i) => (
        <circle key={i} cx={d.x * 400} cy={d.y * 300} r={d.r} fill="#ffffff" opacity="0.35" />
      ))}
      {kind === "candles" && (
        <g filter="url(#ca-glow)">
          {Array.from({ length: 34 }, (_, i) => {
            const x = 14 + i * 11.2;
            const trend = 218 - i * 4.9;
            const o = trend + ((i * 13) % 17) - 8;
            const c = o - 2 - (((i * 29) % 23) - 9) * 0.6;
            const up = c < o;
            const hi = Math.min(o, c) - 4 - ((i * 7) % 6);
            const lo = Math.max(o, c) + 4 + ((i * 5) % 6);
            return (
              <g key={i}>
                <line x1={x} y1={hi} x2={x} y2={lo} stroke="#d4d4d8" strokeWidth="1.2" />
                <rect
                  x={x - 3.2}
                  y={Math.min(o, c)}
                  width="6.4"
                  height={Math.max(2.4, Math.abs(c - o))}
                  fill={up ? "#f4f4f5" : "#333333"}
                  stroke={up ? "none" : "#d4d4d8"}
                  strokeWidth={up ? 0 : 1}
                />
              </g>
            );
          })}
        </g>
      )}
      {kind === "target" && (
        <g filter="url(#ca-glow)">
          <circle cx="196" cy="162" r="96" fill="none" stroke="#ffffff" strokeOpacity="0.16" strokeWidth="10" />
          <circle cx="196" cy="162" r="66" fill="none" stroke="#ffffff" strokeOpacity="0.28" strokeWidth="8" />
          <circle cx="196" cy="162" r="40" fill="none" stroke="#ffffff" strokeOpacity="0.45" strokeWidth="7" />
          <circle cx="196" cy="162" r="17" fill="#ffffff" fillOpacity="0.92" />
          <line x1="298" y1="58" x2="204" y2="152" stroke="#ffffff" strokeWidth="5" strokeLinecap="round" />
          <path d="M298 58 l-27 3 9 9 z" fill="#ffffff" />
          <path d="M204 152 l11 -15 6 9 z" fill="#f4f4f5" />
        </g>
      )}
      {kind === "curve" && (
        <g filter="url(#ca-glow)">
          <path d="M20 252 L60 238 L92 244 L128 212 L162 220 L196 186 L228 194 L262 154 L296 162 L330 120 L368 98 L368 286 L20 286 Z" fill="#ffffff" fillOpacity="0.06" />
          <path d="M20 252 L60 238 L92 244 L128 212 L162 220 L196 186 L228 194 L262 154 L296 162 L330 120 L368 98" fill="none" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      )}
    </svg>
  );
}

const PROJECTS = [
  {
    tags: ["Live Spot Data", "Professional Charting"],
    badges: [["Server-enforced", "Live now"], ["Real-time", "Free included"]],
    d: "Live spot terminal with alerts and a focused workspace",
    t: "Trading Terminal",
    art: "candles" as const,
  },
  {
    tags: ["Server-enforced Rules", "Real Payouts"],
    badges: [["Up to $1,000,000", "Funding"], ["Certificates", "2026"]],
    d: "Challenge rules evaluated server-side with verifiable payouts",
    t: "Prop Challenge Engine",
    art: "target" as const,
  },
  {
    tags: ["Auto-logged", "CSV Export"],
    badges: [["Analytics", "Built-in"], ["Replay", "Low-key"]],
    d: "Every trade auto-logged with stats, calendar and export",
    t: "Trade Journal",
    art: "curve" as const,
  },
];

function BadgeRow({ label, date }: { label: string; date: string }) {
  return (
    <div className="flex items-center justify-between rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5">
      <span className="flex items-center gap-2 text-xs text-[#999999]">
        {label}
      </span>
      <span className="text-xs text-[#777777]">{date}</span>
    </div>
  );
}

function Projects({ reduced, onLogin }: { reduced: boolean; onLogin: () => void }) {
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
                    <CardArt kind={p.art} />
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
          <button onClick={onLogin} className="rounded-full bg-white px-7 py-3.5 text-sm font-semibold text-black transition-transform hover:scale-[1.02]">
            View All Projects
          </button>
        </Reveal>
      </div>
    </section>
  );
}

/* ---------------- process ---------------- */

/* P260 — static B/W inline SVG art for the process steps (no photos load). */
function StepArt({ kind }: { kind: string }) {
  return (
    <svg viewBox="0 0 400 144" preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden>
      <defs>
        <linearGradient id="sa-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1c1c1c" />
          <stop offset="1" stopColor="#000000" />
        </linearGradient>
        <filter id="sa-glow" x="-40%" y="-40%" width="180%" height="180%">
          <feDropShadow dx="0" dy="0" stdDeviation="5" floodColor="#ffffff" floodOpacity="0.35" />
        </filter>
      </defs>
      <rect width="400" height="144" fill="url(#sa-bg)" />
      {Array.from({ length: 14 }, (_, i) => (
        <circle key={i} cx={((i * 71) % 97) / 97 * 400} cy={((i * 43) % 89) / 89 * 144} r={i % 2 ? 1.4 : 1} fill="#ffffff" opacity="0.35" />
      ))}
      {kind === "Create Account" && (
        <g filter="url(#sa-glow)">
          <rect x="152" y="24" width="96" height="104" rx="10" fill="none" stroke="#ffffff" strokeWidth="2.5" />
          <circle cx="200" cy="54" r="14" fill="none" stroke="#f4f4f5" strokeWidth="2.5" />
          <path d="M178 108 Q200 84 222 108" fill="none" stroke="#f4f4f5" strokeWidth="2.5" />
          <rect x="166" y="118" width="68" height="6" rx="3" fill="#f4f4f5" opacity="0.85" />
        </g>
      )}
      {kind === "Trade Live" && (
        <g filter="url(#sa-glow)">
          {Array.from({ length: 10 }, (_, i) => {
            const x = 150 + i * 11;
            const up = i % 3 !== 1;
            const y = 96 - i * 5.4;
            return up
              ? <rect key={i} x={x} y={y} width="6" height={30 + i * 3} fill="#f4f4f5" />
              : <rect key={i} x={x} y={y + 6} width="6" height={26 + i * 3} fill="#333333" stroke="#d4d4d8" strokeWidth="1" />;
          })}
        </g>
      )}
      {kind === "Auto-Track" && (
        <g filter="url(#sa-glow)">
          <path d="M60 118 L110 106 L150 112 L200 84 L250 92 L300 58 L344 64" fill="none" stroke="#ffffff" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="200" cy="84" r="7" fill="#f4f4f5" />
          <rect x="256" y="30" width="104" height="14" rx="7" fill="none" stroke="#f4f4f5" strokeWidth="2" />
          <circle cx="270" cy="37" r="3" fill="#f4f4f5" />
        </g>
      )}
      {kind === "Get Funded" && (
        <g filter="url(#sa-glow)">
          <circle cx="200" cy="76" r="42" fill="none" stroke="#ffffff" strokeOpacity="0.4" strokeWidth="9" />
          <circle cx="200" cy="76" r="26" fill="none" stroke="#ffffff" strokeOpacity="0.7" strokeWidth="8" />
          <circle cx="200" cy="76" r="12" fill="#ffffff" fillOpacity="0.92" />
          <path d="M236 46 l26 -20" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" />
          <path d="M262 26 l-16 2 5 5 z" fill="#ffffff" />
        </g>
      )}
    </svg>
  );
}

const PROCESS = [
  { n: "/01", t: "Create Account", d: "One free account unlocks the terminal, journal and the challenge system.", icon: Trophy },
  { n: "/02", t: "Trade Live", d: "Trade real spot markets with live data and professional tools from day one.", icon: TerminalSquare },
  { n: "/03", t: "Auto-Track", d: "Every position is auto-logged and scored against server-enforced challenge rules.", icon: BookOpen },
  { n: "/04", t: "Get Funded", d: "Pass the challenge, earn real payouts up to $1,000,000 and claim rewards.", icon: Gift },
];

function Process({ reduced }: { reduced: boolean }) {
  return (
    <section id="process" className="scroll-mt-24 py-20 sm:py-28">
      <div className="mx-auto max-w-[1920px] px-4 sm:px-6">
        <Reveal reduced={reduced} y={56}>
          <Eyebrow>Our Process</Eyebrow>
          <Head l1="The Road to" l2="Your First Payout" className="mt-3" />
          <p className="mt-6 max-w-xl text-base leading-relaxed text-[#999999]">
            We keep things lean and transparent — so you go from signup to payouts without the chaos.
          </p>
        </Reveal>
        <div className="mt-12 grid gap-5 md:grid-cols-2">
          {PROCESS.map((p, i) => (
            <Reveal key={p.n} reduced={reduced} delay={(i % 4) * 0.07} y={30} scale={0.95}>
              <div className="group relative overflow-hidden rounded-[1.75rem] border border-white/10 bg-[#0a0a0a] p-8 transition-colors duration-300 hover:border-white/25">
                <p className="font-mono text-sm text-[#999999]">{p.n}</p>
                <h3 className="mt-4 text-3xl font-medium text-white">{p.t}</h3>
                <p className="mt-4 max-w-md text-sm leading-relaxed text-[#999999]">{p.d}</p>
                {/* P260 — black-and-white SVG art per step (static, glow on the shape) */}
                <div className="relative mt-10 h-36 overflow-hidden rounded-2xl">
                  <StepArt kind={p.t} />
                  <span className="absolute bottom-4 left-1/2 flex h-12 w-12 -translate-x-1/2 items-center justify-center rounded-full bg-white text-black shadow-[0_0_30px_rgba(255,255,255,0.25)] transition-transform duration-300 group-hover:scale-110">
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

/* ---------------- pricing: $1M prop showcase ---------------- */

function Pricing({ reduced, onSignup }: { reduced: boolean; onSignup: () => void }) {
  /* P260 — the $1M card reacts to the cursor (spring tilt, transform-only;
     the old infinite loop animation is gone) */
  const tiltX = useSpring(useMotionValue(0), { stiffness: 120, damping: 18 });
  const tiltY = useSpring(useMotionValue(0), { stiffness: 120, damping: 18 });
  return (
    <section id="pricing" className="relative overflow-hidden scroll-mt-24 py-20 sm:py-28">
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-[16%] h-[420px] w-[min(760px,92vw)] -translate-x-1/2 rounded-full bg-white/[0.05] blur-[130px]" />
      <div className="mx-auto max-w-[1920px] px-4 sm:px-6">
        <Reveal reduced={reduced} y={56} className="text-center">
          <Eyebrow>Prop Challenge</Eyebrow>
          <Head l1="Trade up to" l2="$1,000,000" className="mt-3" />
          <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-[#999999]">
            One challenge, real capital. Server-enforced rules, verifiable payouts — and the terminal is included free.
          </p>
        </Reveal>
        <Reveal reduced={reduced} className="mt-14 flex justify-center" y={40} scale={0.95}>
          <div className="w-full max-w-2xl [perspective:1400px]">
            <motion.div
              onMouseMove={reduced ? undefined : (e) => {
                const r = e.currentTarget.getBoundingClientRect();
                tiltX.set(((e.clientY - r.top) / r.height - 0.5) * -7);
                tiltY.set(((e.clientX - r.left) / r.width - 0.5) * 9);
              }}
              onMouseLeave={reduced ? undefined : () => { tiltX.set(0); tiltY.set(0); }}
              className="relative overflow-hidden rounded-[2rem] border border-white/12 bg-gradient-to-b from-[#101112] to-[#0a0a0a] p-8 shadow-[0_40px_120px_rgba(0,0,0,0.6)] sm:p-12"
              style={{ transformStyle: "preserve-3d", rotateX: tiltX, rotateY: tiltY }}
            >
              {/* animated shine sweep */}
              <motion.div
                aria-hidden
                animate={reduced ? undefined : { x: ["-140%", "140%"] }}
                transition={reduced ? undefined : { duration: 4.5, repeat: Infinity, ease: "easeInOut", repeatDelay: 2.5 }}
                className="pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/[0.07] to-transparent"
              />
              <p className="font-mono text-xs uppercase tracking-[0.3em] text-[#999999]">Max funding</p>
              <p className="mt-4 font-sans text-[clamp(3rem,9vw,5.5rem)] font-medium leading-none tracking-tight text-white">
                $1,000,000
              </p>
              <div className="mt-8 grid gap-3 sm:grid-cols-3">
                {[
                  ["Rules", "Server-enforced"],
                  ["Payouts", "Verifiable"],
                  ["Terminal", "Free included"],
                ].map(([l, v]) => (
                  <div key={l} className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3">
                    <p className="text-xs text-[#999999]">{l}</p>
                    <p className="mt-1 text-sm font-medium text-white">{v}</p>
                  </div>
                ))}
              </div>
              <button onClick={onSignup} className="group relative mt-9 overflow-hidden rounded-full bg-white px-7 py-3.5 text-sm font-semibold text-black transition-transform duration-200 hover:scale-[1.03] active:scale-95">
                Take the Challenge
              </button>
            </motion.div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

const QUOTES = [
  { q: "InspireTrade is the first platform where the terminal, the prop challenge and the journal actually live in one place. My whole workflow finally makes sense.", n: "Sarah Coleman", r: "Funded Trader", img: IMG.t1 },
  { q: "The challenge rules are enforced server-side and every check shows up in my journal. It is the most transparent prop program I have traded.", n: "Marcus Reed", r: "Prop Trader", img: IMG.t2 },
  { q: "We came to InspireTrade for the terminal and stayed for the journal — every trade auto-logged, CSV export in one click. Zero friction.", n: "Rachel Lin", r: "Quant Desk Lead", img: IMG.t3 },
  { q: "From signup to my first payout in weeks. Real payouts, verifiable rules, and the rewards program keeps me trading every day.", n: "Aiden Park", r: "Full-time Trader", img: IMG.t4 },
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

/* ---------------- FAQ ---------------- */

const FAQS = [
  ["What is InspireTrade?", "InspireTrade is a complete trading ecosystem — a live terminal, server-enforced prop challenges and an automatic trade journal, all in one free account."],
  ["How does the prop challenge work?", "Pick a challenge size up to $1,000,000, trade within server-enforced rules and earn real payouts when you pass — every rule check is verifiable in your journal."],
  ["Is the terminal really free?", "Yes. Live spot data, professional charting, alerts and the journal are included free — no hidden subscriptions."],
  ["How do payouts work?", "Payouts are calculated server-side and credited to your account whenever you hit the profit target — the journal records every step."],
  ["Can I use it on mobile?", "Yes — the platform is fully responsive, so you can trade, track and claim rewards from any device."],
];

function Faq({ reduced }: { reduced: boolean }) {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section id="faq" className="scroll-mt-24 py-20 sm:py-28">
      <div className="mx-auto max-w-[1920px] px-4 sm:px-6">
        <Reveal reduced={reduced} y={56} className="text-center">
          <Eyebrow>FAQs</Eyebrow>
          <Head l1="Frequently Asked" l2="Questions" className="mt-3" />
        </Reveal>
        <div className="mx-auto mt-10 max-w-3xl">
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

/* P258 — CHRISTMAS GIVEAWAY landing section (Instagram traffic):
   clear headline, pool, 50 winners, live countdown (server deadline),
   shareable URL and a registration CTA. Mobile-first. */
function GiveawaySection({ reduced, onSignup, onOpenGiveaway }: { reduced: boolean; onSignup: () => void; onOpenGiveaway: () => void }) {
  /* P270 — the CTA and the hero gifts share the ROOT-level Giveaway modal */
  const { user } = useAuth();
  const [status, setStatus] = useState<any>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    let on = true;
    void fetch("/api/admin?action=giveaway-status", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (on && d?.ok) setStatus(d); });
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => { on = false; window.clearInterval(id); };
  }, []);
  const left = Math.max(0, Number(status?.deadlineMs || 0) - now);
  const sec = Math.floor(left / 1000);
  const cd = [
    { v: String(Math.floor(sec / 86400)).padStart(2, "0"), l: "Days" },
    { v: String(Math.floor((sec % 86400) / 3600)).padStart(2, "0"), l: "Hours" },
    { v: String(Math.floor((sec % 3600) / 60)).padStart(2, "0"), l: "Min" },
    { v: String(sec % 60).padStart(2, "0"), l: "Sec" },
  ];
  return (
    <section id="giveaway" className="relative scroll-mt-24 overflow-hidden py-20 sm:py-28">
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-[10%] h-[420px] w-[min(760px,92vw)] -translate-x-1/2 rounded-full bg-emerald-500/[0.07] blur-[130px]" />
      <div className="relative mx-auto max-w-[1920px] px-4 sm:px-6">
        <Reveal reduced={reduced} y={56} className="text-center">
          <span className="tr-badge inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold text-emerald-200">
            <Gift className="h-3.5 w-3.5" /> Limited event
          </span>
          <Head l1="Christmas" l2="Giveaway" className="mt-4" />
          <p className="mx-auto mt-6 max-w-2xl font-sans text-[clamp(1.3rem,2.4vw,1.8rem)] font-medium leading-snug text-white">
            <span className="text-emerald-300">$725,000 IN PROP ACCOUNT BALANCES</span>
            <span className="text-white"> · </span>
            <span className="text-white">50 WINNERS</span>
          </p>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-[#999999]">
            Trade funded 2-Step challenges up to $50,000 — drawn server-side on January 25, 2027. One entry per trader, no purchase needed.
          </p>
        </Reveal>
        {status?.ok && (
          <Reveal reduced={reduced} y={30} className="mt-10 flex justify-center">
            <div className="grid w-full max-w-md grid-cols-4 gap-2">
              {cd.map((c) => (
                <div key={c.l} className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.06] px-1 py-3 text-center">
                  <p className="font-mono text-2xl font-bold tabular-nums text-white sm:text-3xl">{c.v}</p>
                  <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-200/70">{c.l}</p>
                </div>
              ))}
            </div>
          </Reveal>
        )}
        <Reveal reduced={reduced} y={26} className="mt-8 flex flex-col items-center gap-3">
          <button
            onClick={() => (user ? onOpenGiveaway() : onSignup())}
            className="tr-btn-primary inline-flex items-center gap-2 rounded-full px-7 py-3.5 text-sm font-semibold text-black transition-transform duration-200 hover:scale-[1.03] active:scale-95"
          >
            <Gift className="h-4 w-4" /> {user ? "Participate" : "Enter the Giveaway"}
          </button>
          <p className="font-mono text-[11px] text-white/40">share: {typeof window !== "undefined" ? `${window.location.origin}/ — Christmas Giveaway` : "inspiretrade.app"}</p>
        </Reveal>
      </div>
    </section>
  );
}

function Footer({ reduced }: { reduced: boolean }) {
  return (
    <footer id="contact" className="relative overflow-hidden border-t border-white/10">
      {/* P256: the old footer render carried an "agenCy" watermark — replaced
          by the InspireTrade logo, scaled to fit without overflow */}
      <img src={IMG.logo} alt="" aria-hidden draggable={false} className="pointer-events-none absolute left-1/2 top-1/2 w-[min(1100px,92vw)] max-w-none -translate-x-1/2 -translate-y-1/2 opacity-[0.07]" />
      <div className="relative mx-auto max-w-[1920px] px-4 sm:px-6 py-14">
        <img src={IMG.logo} alt="InspireTrade" className="h-5 w-auto opacity-90" draggable={false} />
        {/* P260 — Links/Socials columns removed per owner request */}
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
  /* P270 — ONE Giveaway modal at the root: the hero gifts, the landing CTA
     and any other entry point open the same instance (real server status) */
  const [gwOpen, setGwOpen] = useState(false);
  const [gwStatus, setGwStatus] = useState<any>(null);
  useEffect(() => {
    if (!gwOpen) return;
    let on = true;
    void fetchGiveawayStatusAuthed().then((st) => { if (on) setGwStatus(st); });
    return () => { on = false; };
  }, [gwOpen]);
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
      {/* P267 — the public homepage gets the same ambient snowfall */}
      {!reduced && <div className="pointer-events-none fixed inset-0 z-[5] overflow-hidden"><SnowCanvas veil={null} /></div>}
      <Header reduced={reduced} onLogin={onLogin} onSignup={onSignup} />
      <main>
        <Hero reduced={reduced} onSignup={onSignup} onOpenGiveaway={() => setGwOpen(true)} />
        <Services reduced={reduced} />
        {/* P267 (owner) — the Prop Challenge section now sits right ABOVE About */}
        <Pricing reduced={reduced} onSignup={onSignup} />
        <About reduced={reduced} />
        <Projects reduced={reduced} onLogin={onLogin} />
        <Process reduced={reduced} />
        <Testimonials reduced={reduced} />
        <GiveawaySection reduced={reduced} onSignup={onSignup} onOpenGiveaway={() => setGwOpen(true)} />
        <Faq reduced={reduced} />
      </main>
      <Footer reduced={reduced} />
      {gwOpen && (
        <GiveawayModal
          status={{
            ok: true, event: "Christmas Giveaway 2026", poolUsd: 725000, winners: 50,
            distribution: (gwStatus?.distribution ?? []) as { size: number; count: number; label: string }[],
            deadlineMs: Number(gwStatus?.deadlineMs) || 0,
            tzLabel: "UTC", closed: false, drawn: false, ended: false,
            entrantCount: Number(gwStatus?.entrantCount) || 0,
            entered: gwStatus ? gwStatus.entered : null,
            username: gwStatus?.username ?? null,
          }}
          onClose={() => setGwOpen(false)}
        />
      )}
      <CursorGlow reduced={reduced} />
    </div>
  );
}
