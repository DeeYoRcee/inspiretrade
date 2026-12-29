/**
 * P301 — the HOMEPAGE IS THE V0 (VERCEL AI) DESIGN AGAIN — restored 1:1 from
 * the owner's reference screenshot (the v0.dev project that used to deploy to
 * inspiretrade.app; its code lives in the owner's private v0 repo, so this is
 * a faithful recreation from the screenshot).
 *
 * HERO (the screenshot, verbatim):
 *  - warm near-black scene full of white light streams flowing from the
 *    upper-left, bowing down and converging into a bright flare at the right
 *    edge + soft bokeh and tiny drifting dots (ONE 2D canvas, rAF, paused
 *    offscreen / tab-hidden, static frame under prefers-reduced-motion);
 *  - nav: INSPIRE TRADE logo · ABOUT ECOSYSTEM SOLUTIONS GIVEAWAY DASHBOARD
 *    · LOGIN + GET STARTED pills (the existing floating auth card);
 *  - hero copy: gold-ring eyebrow "TRADING ECOSYSTEM", "Everything about
 *    trading" (bold) / "all in one place" (italic), the exact paragraph,
 *    GET STARTED (white pill) + EXPLORE SITE (dark pill);
 *  - bottom-right: the tilted Christmas Giveaway card (green hairline border,
 *    green glow, ECHO copies behind it) in front of a drawn Christmas scene —
 *    grayscale Santa with sunglasses holding the black gift with the glowing
 *    green N, a decorated tree, dark gifts with green ribbons, snow ground,
 *    green aurora + green rays; "JOIN THE GIVEAWAY" opens the shared giveaway
 *    modal (guests get the signup card);
 *  - "INSPIRETRADE LOGIN ↗" link bottom-right and the 01–04 pager that
 *    highlights the section currently in view.
 *
 * SECTIONS below (so every nav anchor has a real target) reuse ONLY real
 * InspireTrade facts: challenge rules from the actual config (10% / 5% / 6% /
 * 3% / 80%), the REAL account ladder from shared/xp's PROP_PURCHASE_XP keys,
 * the REAL payout/global aggregates (same loaders as the old homepage) and
 * the REAL giveaway status/countdown. No invented numbers anywhere.
 */
import { useEffect, useRef, useState } from "react";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { useAuth } from "@/hooks/use-auth";
import { useGlobalStats } from "@/hooks/use-trades";
import { fetchPayoutStats } from "@/components/PayoutCounter";
import { AnimatedNumber } from "@/components/ui/motion-primitives";
import { PROP_PURCHASE_XP } from "@shared/xp";
import {
  ActivitySquare, ArrowUpRight, BarChart3, BookOpen, Gift, LineChart,
  ShieldCheck, TerminalSquare, Trophy,
} from "lucide-react";

type Props = { reduced?: boolean; onLogin: () => void; onSignup: () => void };

/* ------------------------------------------------------------------ */
/* the light-stream field — one 2D canvas (the hero's signature)       */
/* ------------------------------------------------------------------ */
function StreamField({ reduced }: { reduced: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let W = 0, H = 0, raf = 0, last = 0, onscreen = true, hidden = document.hidden;
    type Trail = { x0: number; y0: number; cx: number; cy: number; t: number; sp: number; w: number; a: number; wob: number; wp: number };
    type Mote = { x: number; y: number; r: number; a: number; vx: number; vy: number };
    let trails: Trail[] = [];
    let bokeh: Mote[] = [];
    let dots: Mote[] = [];

    const focus = () => ({ x: W * 0.985, y: H * 0.47 });

    function seed() {
      const f = focus();
      trails = [];
      const n = Math.max(84, Math.min(150, Math.round(W / 9)));
      for (let i = 0; i < n; i++) {
        const fromLeft = Math.random() < 0.62;
        const x0 = fromLeft ? -60 + Math.random() * W * 0.34 : Math.random() * W * 0.5;
        const y0 = fromLeft ? Math.random() * H * 0.66 : -40 + Math.random() * H * 0.34;
        const trough = Math.min(H * 0.93, Math.max(f.y - H * 0.05, (y0 * 0.55 + H * 0.52) + (Math.random() - 0.35) * H * 0.34));
        trails.push({
          x0, y0,
          cx: W * (0.4 + Math.random() * 0.24),
          cy: trough,
          t: Math.random(),
          sp: (0.028 + Math.random() * 0.05) * (Math.random() < 0.24 ? 0.5 : 1),
          w: 0.6 + Math.random() * 1.9,
          a: 0.1 + Math.random() * 0.4,
          wob: 4 + Math.random() * 14,
          wp: Math.random() * Math.PI * 2,
        });
      }
      bokeh = [];
      for (let i = 0; i < 24; i++) {
        bokeh.push({ x: Math.random() * W, y: Math.random() * H, r: 7 + Math.random() * 40, a: 0.04 + Math.random() * 0.1, vx: (Math.random() - 0.5) * 3, vy: (Math.random() - 0.5) * 3 });
      }
      dots = [];
      for (let i = 0; i < 46; i++) {
        dots.push({ x: Math.random() * W, y: Math.random() * H, r: 0.8 + Math.random() * 1.8, a: 0.16 + Math.random() * 0.44, vx: (Math.random() - 0.5) * 5, vy: (Math.random() - 0.5) * 5 });
      }
    }

    function layout() {
      W = cv!.clientWidth; H = cv!.clientHeight;
      cv!.width = Math.round(W * dpr); cv!.height = Math.round(H * dpr);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      seed();
    }

    function pt(p: Trail, u: number): [number, number] {
      const f = focus();
      const v = 1 - u;
      const wob = Math.sin(u * 7 + p.wp + last * 0.0004) * p.wob * v;
      return [
        v * v * p.x0 + 2 * v * u * p.cx + u * u * f.x,
        v * v * p.y0 + 2 * v * u * p.cy + u * u * f.y + wob,
      ];
    }

    function strokeTrail(p: Trail, tail: number, head: number) {
      const seg = 14;
      let prev = pt(p, tail);
      for (let k = 1; k <= seg; k++) {
        const u = tail + (head - tail) * (k / seg);
        const cur = pt(p, u);
        const hk = k / seg;
        ctx!.strokeStyle = `rgba(236,233,226,${(p.a * (0.14 + 0.86 * hk * hk)).toFixed(3)})`;
        ctx!.lineWidth = p.w * (0.45 + 0.55 * hk);
        ctx!.beginPath();
        ctx!.moveTo(prev[0], prev[1]);
        ctx!.lineTo(cur[0], cur[1]);
        ctx!.stroke();
        prev = cur;
      }
    }

    function drawMotes(list: Mote[], dt: number) {
      for (const m of list) {
        m.x += m.vx * dt; m.y += m.vy * dt;
        if (m.x < -60) m.x = W + 60; if (m.x > W + 60) m.x = -60;
        if (m.y < -60) m.y = H + 60; if (m.y > H + 60) m.y = -60;
        const g = ctx!.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r);
        g.addColorStop(0, `rgba(240,237,230,${m.a})`);
        g.addColorStop(1, "rgba(240,237,230,0)");
        ctx!.fillStyle = g;
        ctx!.beginPath();
        ctx!.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx!.fill();
      }
    }

    function frame(dt: number) {
      ctx!.clearRect(0, 0, W, H);
      drawMotes(bokeh, dt);
      drawMotes(dots, dt);
      ctx!.lineCap = "round";
      for (const p of trails) {
        p.t += p.sp * dt;
        if (p.t > 1.14) p.t = -0.06;
        strokeTrail(p, Math.max(0, p.t - 0.36), Math.min(1, p.t));
      }
      /* the convergence flare */
      const f = focus();
      ctx!.globalCompositeOperation = "lighter";
      const r = Math.max(80, W * 0.065);
      const g = ctx!.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
      g.addColorStop(0, "rgba(255,253,247,0.9)");
      g.addColorStop(0.25, "rgba(255,250,240,0.32)");
      g.addColorStop(1, "rgba(255,250,240,0)");
      ctx!.fillStyle = g;
      ctx!.fillRect(f.x - r, f.y - r, r * 2, r * 2);
      const st = ctx!.createLinearGradient(f.x - W * 0.2, f.y, f.x, f.y);
      st.addColorStop(0, "rgba(255,252,246,0)");
      st.addColorStop(1, "rgba(255,252,246,0.5)");
      ctx!.fillStyle = st;
      ctx!.fillRect(f.x - W * 0.2, f.y - 1.1, W * 0.2, 2.2);
      ctx!.globalCompositeOperation = "source-over";
    }

    /* reduced motion → one static, fully drawn frame */
    function staticFrame() {
      ctx!.clearRect(0, 0, W, H);
      drawMotes(bokeh, 0);
      drawMotes(dots, 0);
      ctx!.lineCap = "round";
      for (const p of trails) strokeTrail(p, 0, 1);
      const f = focus();
      ctx!.globalCompositeOperation = "lighter";
      const r = Math.max(80, W * 0.065);
      const g = ctx!.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
      g.addColorStop(0, "rgba(255,253,247,0.85)");
      g.addColorStop(1, "rgba(255,250,240,0)");
      ctx!.fillStyle = g;
      ctx!.fillRect(f.x - r, f.y - r, r * 2, r * 2);
      ctx!.globalCompositeOperation = "source-over";
    }

    layout();
    if (reduced || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      staticFrame();
      const onR = () => { layout(); staticFrame(); };
      window.addEventListener("resize", onR);
      return () => { window.removeEventListener("resize", onR); };
    }

    const io = new IntersectionObserver((es) => { onscreen = es.some((e) => e.isIntersecting); }, { threshold: 0.02 });
    io.observe(cv);
    const vis = () => { hidden = document.hidden; };
    document.addEventListener("visibilitychange", vis);
    function onResize() { layout(); if (reduced) staticFrame(); }
    window.addEventListener("resize", onResize);

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
      last = now;
      if (!onscreen || hidden) return;
      frame(dt);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      document.removeEventListener("visibilitychange", vis);
      window.removeEventListener("resize", onResize);
    };
  }, [reduced]);

  return <canvas ref={ref} aria-hidden className="absolute inset-0 h-full w-full" />;
}

/* ------------------------------------------------------------------ */
/* the drawn Christmas scene (grayscale Santa + green gifts + tree)    */
/* ------------------------------------------------------------------ */
function SantaScene() {
  return (
    <svg viewBox="0 0 620 400" className="absolute inset-x-0 bottom-0 h-full w-full" aria-hidden preserveAspectRatio="xMidYMax meet" style={{ maskImage: "linear-gradient(to bottom, black 80%, transparent 100%)", WebkitMaskImage: "linear-gradient(to bottom, black 80%, transparent 100%)" }}>
      <defs>
        <linearGradient id="v0-gift" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#191512" />
          <stop offset="1" stopColor="#0b0908" />
        </linearGradient>
        <linearGradient id="v0-tree" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#12301c" />
          <stop offset="1" stopColor="#0a1a10" />
        </linearGradient>
        <filter id="v0-glow" x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="4" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
        <radialGradient id="v0-aur" cx="0.5" cy="0.6" r="0.6">
          <stop offset="0" stopColor="#2ee27a" stopOpacity="0.42" />
          <stop offset="1" stopColor="#2ee27a" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* green aurora behind the whole scene */}
      <ellipse cx="320" cy="330" rx="310" ry="120" fill="url(#v0-aur)" />

      {/* snow ground */}
      <path d="M0 352 Q90 326 210 344 T430 340 T620 348 L620 400 L0 400 Z" fill="#e8e5df" opacity="0.16" />
      <path d="M0 366 Q140 344 300 358 T620 362 L620 400 L0 400 Z" fill="#efede8" opacity="0.1" />

      {/* left gift (fully visible, left of the card) */}
      <g>
        <rect x="14" y="278" width="72" height="58" rx="5" fill="url(#v0-gift)" stroke="#000" strokeOpacity="0.5" />
        <rect x="14" y="270" width="78" height="15" rx="4" fill="#0d0b09" stroke="#000" strokeOpacity="0.5" />
        <rect x="44" y="270" width="11" height="66" fill="#2ee27a" opacity="0.85" />
        <path d="M49 268 c-10 -15 -25 -11 -19 -2 c4 6 13 5 19 2 Z M49 268 c10 -15 25 -11 19 -2 c-4 6 -13 5 -19 2 Z" fill="#2ee27a" opacity="0.9" />
      </g>

      {/* the big N gift — its top + bow peek above the card */}
      <g>
        <rect x="150" y="128" width="140" height="150" rx="8" fill="url(#v0-gift)" stroke="#000" strokeOpacity="0.6" />
        <rect x="150" y="118" width="148" height="24" rx="6" fill="#0c0a08" stroke="#000" strokeOpacity="0.6" />
        <rect x="212" y="118" width="16" height="160" fill="#2ee27a" opacity="0.9" />
        <path d="M220 114 c-13 -20 -33 -16 -26 -3 c5 9 17 7 26 3 Z M220 114 c13 -20 33 -16 26 -3 c-5 9 -17 7 -26 3 Z" fill="#2ee27a" opacity="0.95" />
        <text x="166" y="164" fontFamily="Inter, sans-serif" fontSize="40" fontWeight="800" fontStyle="italic" fill="#2ee27a" filter="url(#v0-glow)">N</text>
      </g>

      {/* Santa — grayscale, sunglasses, raised mitten */}
      <g>
        {/* body (lower half sits behind the card) */}
        <path d="M310 252 q-8 -78 38 -102 q44 -22 78 8 q26 26 22 62 l-4 32 Z" fill="#161311" />
        {/* raised right arm + mitten thumbs-up */}
        <path d="M416 194 q22 -46 40 -56 q10 -4 12 6 q2 10 -12 24 q-16 16 -28 32 Z" fill="#121010" />
        <rect x="438" y="110" width="26" height="34" rx="12" fill="#0d0c0b" />
        <rect x="444" y="96" width="10" height="22" rx="5" fill="#0d0c0b" />
        {/* beard */}
        <path d="M356 138 q0 -36 38 -36 q40 0 40 36 q0 34 -14 54 q-14 20 -26 20 q-13 0 -25 -20 q-13 -20 -13 -54 Z" fill="#dddad3" />
        {/* face (upper strip above the beard line) */}
        <path d="M362 122 q8 -26 34 -24 q26 2 26 26 l-2 12 l-56 0 Z" fill="#8a857c" />
        {/* sunglasses */}
        <rect x="366" y="112" width="26" height="14" rx="7" fill="#0b0a09" />
        <rect x="396" y="112" width="26" height="14" rx="7" fill="#0b0a09" />
        <rect x="390" y="116" width="8" height="4" rx="2" fill="#0b0a09" />
        {/* hat dome + folded tip + pompom */}
        <path d="M354 96 q4 -46 44 -44 q34 2 32 36 l-2 12 q-36 -20 -72 -4 Z" fill="#242019" />
        <path d="M428 62 q22 -4 30 10 q4 9 -7 10 q-14 2 -26 -6 Z" fill="#242019" />
        <circle cx="456" cy="78" r="11" fill="#e4e1da" />
        <rect x="348" y="88" width="84" height="16" rx="8" fill="#dddad3" />
      </g>

      {/* tree */}
      <g>
        <rect x="536" y="330" width="20" height="24" fill="#171310" />
        <path d="M546 214 L586 282 L506 282 Z" fill="url(#v0-tree)" />
        <path d="M546 248 L596 324 L496 324 Z" fill="url(#v0-tree)" />
        <path d="M546 284 L606 366 L486 366 Z" fill="url(#v0-tree)" />
        {[[546, 234], [534, 260], [560, 266], [520, 296], [552, 302], [576, 296], [512, 340], [548, 344], [584, 336], [564, 320]].map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r="2.4" fill={i % 3 === 0 ? "#2ee27a" : "#c9f2d8"} opacity="0.9" filter="url(#v0-glow)" />
        ))}
        <path d="M506 282 l40 -6 40 6 l-8 6 -32 -4 -32 4 Z" fill="#e8e5df" opacity="0.22" />
        <path d="M496 324 l50 -7 50 7 l-9 6 -41 -5 -41 5 Z" fill="#e8e5df" opacity="0.18" />
      </g>

      {/* right gift */}
      <g>
        <rect x="516" y="296" width="62" height="52" rx="5" fill="url(#v0-gift)" stroke="#000" strokeOpacity="0.5" />
        <rect x="516" y="288" width="68" height="14" rx="4" fill="#0d0b09" stroke="#000" strokeOpacity="0.5" />
        <rect x="541" y="288" width="11" height="60" fill="#2ee27a" opacity="0.85" />
        <path d="M546 286 c-9 -14 -23 -11 -17 -2 c3 6 12 5 17 2 Z M546 286 c9 -14 23 -11 17 -2 c-3 6 -12 5 -17 2 Z" fill="#2ee27a" opacity="0.9" />
      </g>

      {/* snow specks */}
      {[[210, 210], [260, 150], [420, 120], [470, 200], [180, 120], [500, 140], [120, 160]].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={1.4 + (i % 3) * 0.7} fill="#f0eee9" opacity="0.5" />
      ))}
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* the tilted giveaway card with its echo copies                       */
/* ------------------------------------------------------------------ */
function PromoCardText({ echo }: { echo?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-1 px-8 py-6 sm:px-10 sm:py-7">
      <p className={`text-[22px] font-extrabold italic leading-none tracking-tight sm:text-[26px] ${echo ? "text-[#0f2b1d]" : "text-[#f2efe9]"}`}>CHRISTMAS</p>
      <p className={`text-[30px] font-extrabold italic leading-none tracking-tight sm:text-[36px] ${echo ? "text-[#0c2418]" : "text-[#2ee27a]"}`} style={echo ? undefined : { textShadow: "0 0 26px rgba(46,226,122,0.45)" }}>GIVEAWAY</p>
      <p className={`mt-2 text-[12px] font-bold tracking-[0.1em] sm:text-[13.5px] ${echo ? "text-[#0e2a1c]" : "text-white"}`}>$725,000 IN PROP ACCOUNTS</p>
      <span className={`mt-3 inline-flex items-center gap-2 rounded-full border px-6 py-2.5 text-[11px] font-bold tracking-[0.14em] ${echo ? "border-[#0f2b1d] text-[#0f2b1d]" : "border-[#2ee27a]/70 bg-black/40 text-white"}`}>
        JOIN THE GIVEAWAY <ArrowUpRight className="h-3.5 w-3.5" />
      </span>
    </div>
  );
}

function GiveawayCard({ onSignup, reduced }: { onSignup: () => void; reduced: boolean }) {
  const { user } = useAuth();
  const join = () => {
    if (user) window.dispatchEvent(new CustomEvent("it-giveaway:open"));
    else onSignup();
  };
  return (
    <div className="relative">
      {/* echo copies */}
      <div aria-hidden className="absolute inset-0 -translate-x-[26px] translate-y-[30px] scale-[0.94] opacity-25">
        <div className="rounded-[26px] bg-[#0a140e]/95"><PromoCardText echo /></div>
      </div>
      <div aria-hidden className="absolute inset-0 -translate-x-[12px] translate-y-[14px] scale-[0.97] opacity-50">
        <div className="rounded-[26px] bg-[#0b170f]/95"><PromoCardText echo /></div>
      </div>
      {/* the card */}
      <button
        onClick={join}
        disabled={reduced ? false : undefined}
        className="group relative block rotate-[-2.5deg] rounded-[26px] border-[1.5px] border-[#2ee27a]/70 bg-gradient-to-b from-[#0c2117]/95 to-[#081410]/95 text-center shadow-[0_0_90px_rgba(46,226,122,0.3),0_34px_70px_-24px_rgba(0,0,0,0.85)] backdrop-blur-md transition-transform duration-300 hover:rotate-[-1.2deg] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#2ee27a]/70"
      >
        <PromoCardText />
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* nav                                                                 */
/* ------------------------------------------------------------------ */
const NAV: [string, string][] = [
  ["ABOUT", "#about"],
  ["ECOSYSTEM", "#ecosystem"],
  ["SOLUTIONS", "#solutions"],
  ["GIVEAWAY", "#giveaway"],
];

function Nav({ onLogin, onSignup }: Pick<Props, "onLogin" | "onSignup">) {
  return (
    <header className="absolute inset-x-0 top-0 z-30">
      <div className="mx-auto flex max-w-[1560px] items-center gap-3 px-4 py-3.5 sm:gap-4 sm:px-9 sm:py-5">
        <a href="#top" className="flex shrink-0 items-center" aria-label="InspireTrade home">
          <img src="/logo.png" alt="InspireTrade" className="h-5 w-auto sm:h-7" draggable={false} />
        </a>
        <nav className="mx-auto hidden items-center gap-8 lg:flex">
          {NAV.map(([label, href]) => (
            <a key={href} href={href} className="text-[11.5px] font-semibold tracking-[0.18em] text-white/85 transition-colors duration-200 hover:text-white">{label}</a>
          ))}
          <button onClick={onLogin} className="text-[11.5px] font-semibold tracking-[0.18em] text-white/85 transition-colors duration-200 hover:text-white">DASHBOARD</button>
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2 lg:ml-0">
          <button onClick={onLogin} className="hidden rounded-full border border-white/25 bg-white/[0.05] px-3.5 py-2 text-[10px] font-bold tracking-[0.14em] text-white transition-colors duration-200 hover:bg-white/[0.12] sm:block sm:px-5 sm:py-2.5 sm:text-[11px]">LOGIN</button>
          <button onClick={onSignup} className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-white/30 bg-white/[0.12] px-3.5 py-2 text-[10px] font-bold tracking-[0.14em] text-white transition-colors duration-200 hover:bg-white/[0.2] sm:gap-1.5 sm:px-5 sm:py-2.5 sm:text-[11px]">
            GET STARTED <ArrowUpRight className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
}

/* ------------------------------------------------------------------ */
/* the 01–04 pager — highlights the section currently in view          */
/* ------------------------------------------------------------------ */
const PAGER = [
  ["01", "about"], ["02", "ecosystem"], ["03", "solutions"], ["04", "giveaway"],
] as const;

function Pager() {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    const obs = new IntersectionObserver(
      (es) => { for (const e of es) if (e.isIntersecting) setActive(e.target.id); },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    for (const [, id] of PAGER) {
      const el = document.getElementById(id);
      if (el) obs.observe(el);
    }
    return () => obs.disconnect();
  }, []);
  return (
    <div aria-hidden className="pointer-events-none absolute bottom-6 left-1/2 z-20 flex -translate-x-1/2 gap-7">
      {PAGER.map(([n, id]) => (
        <span key={id} className={`font-mono text-[11px] tracking-[0.2em] transition-colors duration-500 ${active === id ? "text-white/90" : "text-white/30"}`}>{n}</span>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* hero                                                                */
/* ------------------------------------------------------------------ */
function Hero({ reduced, onLogin, onSignup }: Props) {
  return (
    <section id="top" className="relative flex min-h-[100svh] flex-col overflow-hidden bg-[#15100b]">
      {/* warm vignette base */}
      <div aria-hidden className="absolute inset-0" style={{ background: "radial-gradient(120% 90% at 42% 30%, #1a140d 0%, #150f0a 46%, #0d0906 100%)" }} />
      <StreamField reduced={!!reduced} />
      {/* green aurora + rays behind the promo */}
      <div aria-hidden className="pointer-events-none absolute bottom-[-140px] right-[-80px] h-[520px] w-[820px]" style={{ background: "radial-gradient(ellipse at 55% 70%, rgba(46,226,122,0.27), transparent 65%)" }} />
      <div aria-hidden className="pointer-events-none absolute bottom-[-60px] right-[300px] h-[300px] w-[340px] opacity-60" style={{ background: "repeating-linear-gradient(125deg, rgba(46,226,122,0.12) 0px, rgba(46,226,122,0.12) 2px, transparent 2px, transparent 22px)", maskImage: "radial-gradient(ellipse at 30% 80%, black 0%, transparent 72%)", WebkitMaskImage: "radial-gradient(ellipse at 30% 80%, black 0%, transparent 72%)" }} />

      <Nav onLogin={onLogin} onSignup={onSignup} />

      {/* hero copy */}
      <div className="relative z-10 mx-auto flex w-full max-w-[1560px] flex-1 flex-col justify-center px-5 pb-10 pt-24 sm:px-9 sm:pt-28 lg:pb-24">
        <div className="max-w-[720px]">
          <p className="flex items-center gap-3 text-[12px] font-semibold tracking-[0.3em] text-white sm:text-[13px]">
            <span aria-hidden className="h-[15px] w-[15px] rounded-full border-2 border-[#d9a441]" />
            TRADING ECOSYSTEM
          </p>
          <h1 className="mt-6 text-[clamp(2.35rem,4.6vw,3.75rem)] font-bold leading-[1.04] tracking-[-0.03em] text-[#f4f1ea]">
            Everything about trading
            <span className="block font-semibold italic text-[#e7e3db]">all in one place</span>
          </h1>
          <p className="mt-7 max-w-[560px] text-[15px] leading-[1.75] text-[#a39d93] sm:text-[16.5px]">
            Your complete trading ecosystem. Trade global markets, unlock funded opportunities, track your progress and turn your trading potential into performance.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-3.5">
            <button onClick={onSignup} className="rounded-full bg-[#f3efe6] px-7 py-3.5 text-[12px] font-bold tracking-[0.14em] text-[#141009] transition-transform duration-200 hover:scale-[1.03] active:scale-95">GET STARTED</button>
            <a href="#about" className="rounded-full border border-white/10 bg-white/[0.07] px-7 py-3.5 text-[12px] font-bold tracking-[0.14em] text-white/90 transition-colors duration-200 hover:bg-white/[0.13]">EXPLORE SITE</a>
          </div>
        </div>
      </div>

      {/* the Christmas promo — scene behind, card in front */}
      <div className="pointer-events-none absolute bottom-4 right-0 z-10 hidden w-[640px] max-w-[52vw] lg:block">
        <div className="pointer-events-auto relative h-[440px]">
          <SantaScene />
          <div className="absolute bottom-9 left-[88px] w-[420px] max-w-[74%]">
            <GiveawayCard onSignup={onSignup} reduced={!!reduced} />
          </div>
        </div>
      </div>
      <a href="#top" onClick={(e) => { e.preventDefault(); onLogin(); }} className="absolute bottom-5 right-8 z-10 hidden items-center gap-1.5 text-[11px] font-bold tracking-[0.18em] text-white/55 transition-colors duration-200 hover:text-white lg:inline-flex">
        INSPIRETRADE LOGIN <ArrowUpRight className="h-3 w-3" />
      </a>

      {/* mobile promo: a small block under the hero copy */}
      <div className="relative z-10 mx-auto w-full max-w-[420px] px-5 pb-8 pt-2 lg:hidden">
        <div className="relative h-[300px] scale-[0.8]">
          <SantaScene />
          <div className="absolute bottom-6 left-1/2 w-[330px] max-w-[86%] -translate-x-1/2">
            <GiveawayCard onSignup={onSignup} reduced={!!reduced} />
          </div>
        </div>
      </div>

      <Pager />
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* shared section heading (same language as the hero)                  */
/* ------------------------------------------------------------------ */
function SectionHead({ eyebrow, l1, l2 }: { eyebrow: string; l1: string; l2: string }) {
  return (
    <div>
      <p className="flex items-center gap-3 text-[11.5px] font-semibold tracking-[0.3em] text-white/85">
        <span aria-hidden className="h-[13px] w-[13px] rounded-full border-2 border-[#d9a441]" />
        {eyebrow}
      </p>
      <h2 className="mt-5 text-[clamp(1.9rem,3.4vw,2.9rem)] font-bold leading-[1.06] tracking-[-0.02em] text-[#f4f1ea]">
        {l1}
        <span className="block font-semibold italic text-[#dad5cb]">{l2}</span>
      </h2>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* about — REAL aggregates only                                        */
/* ------------------------------------------------------------------ */
function AboutSection() {
  const { data } = useGlobalStats("allTime");
  const [paid, setPaid] = useState(0);
  useEffect(() => {
    let on = true;
    void fetchPayoutStats().then((d) => { if (on) setPaid(d.totalPaidUsd || 0); });
    return () => { on = false; };
  }, []);
  const items = [
    { label: "Total Paid Out", value: <AnimatedNumber nearTarget value={paid} prefix="$" format={{ maximumFractionDigits: 0 }} /> },
    { label: "Total Net PNL", value: <AnimatedNumber nearTarget value={Number(data?.netPnl ?? 0)} prefix="$" format={{ maximumFractionDigits: 2 }} /> },
    { label: "Win Rate", value: <AnimatedNumber nearTarget value={Number(data?.winRate ?? 0)} format={{ maximumFractionDigits: 1 }} suffix="%" /> },
    { label: "Total Trades", value: <AnimatedNumber nearTarget value={Number(data?.totalTrades ?? 0)} format={{ maximumFractionDigits: 0 }} /> },
  ];
  return (
    <section id="about" className="relative scroll-mt-20 border-t border-white/[0.06] py-24 sm:py-32">
      <div className="mx-auto max-w-[1200px] px-5 sm:px-9">
        <SectionHead eyebrow="ABOUT INSPIRETRADE" l1="One account opens" l2="the whole platform" />
        <p className="mt-7 max-w-[620px] text-[15px] leading-[1.8] text-[#a39d93] sm:text-[16.5px]">
          InspireTrade is a complete trading ecosystem: a free terminal with live data and professional charting, a server-enforced prop challenge, a journal that logs every trade while you trade, and a rewards economy that pays you back for consistency.
        </p>
        <div className="mt-14 grid grid-cols-2 gap-x-8 gap-y-10 sm:grid-cols-4">
          {items.map((it) => (
            <div key={it.label}>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8f8a80]">{it.label}</p>
              <div aria-hidden className="mt-3 h-px w-full origin-left bg-white/10" style={{ transform: "scaleX(1)" }} />
              <p className="mt-4 font-mono text-[clamp(1.5rem,2.6vw,2.2rem)] font-semibold tracking-tight text-white">{it.value}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* ecosystem — the four REAL pillars                                   */
/* ------------------------------------------------------------------ */
const PILLARS = [
  { icon: TerminalSquare, name: "Trading Terminal", body: "Live spot data, professional charting and a multi-chart workspace — with price and news alerts built in." },
  { icon: ShieldCheck, name: "Prop Challenge", body: "Two-step evaluation: 10% Phase 1 target, 5% Phase 2, 6% max drawdown and a 3% daily loss limit — enforced server-side." },
  { icon: BookOpen, name: "Trade Journal", body: "Every trade logged while you trade. Replay, calendar and statistics with zero manual input." },
  { icon: Gift, name: "Rewards", body: "Streaks, cases, fragments and trader levels 1–50 — XP for every trade you close." },
];

function EcosystemSection() {
  return (
    <section id="ecosystem" className="relative scroll-mt-20 border-t border-white/[0.06] py-24 sm:py-32">
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-0 h-[420px] w-[min(760px,92vw)] -translate-x-1/2 rounded-full bg-white/[0.04] blur-[130px]" />
      <div className="relative mx-auto max-w-[1200px] px-5 sm:px-9">
        <SectionHead eyebrow="THE ECOSYSTEM" l1="Everything about trading," l2="all in one place" />
        <div className="mt-14 grid gap-4 sm:grid-cols-2">
          {PILLARS.map((p) => (
            <div key={p.name} className="rounded-3xl border border-white/[0.08] bg-white/[0.03] p-7 transition-colors duration-300 hover:border-white/[0.16] hover:bg-white/[0.05]">
              <p.icon className="h-5 w-5 text-[#2ee27a]" />
              <p className="mt-4 text-[17px] font-semibold text-[#f4f1ea]">{p.name}</p>
              <p className="mt-2.5 text-[13.5px] leading-[1.7] text-[#a39d93]">{p.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* solutions — the REAL funding ladder from shared/xp                  */
/* ------------------------------------------------------------------ */
function SolutionsSection({ onSignup }: { onSignup: () => void }) {
  const sizes = Object.keys(PROP_PURCHASE_XP).map(Number).sort((a, b) => a - b);
  return (
    <section id="solutions" className="relative scroll-mt-20 border-t border-white/[0.06] py-24 sm:py-32">
      <div className="mx-auto max-w-[1200px] px-5 sm:px-9">
        <SectionHead eyebrow="PROP SOLUTIONS" l1="Get funded up to" l2="$1,000,000" />
        <p className="mt-7 max-w-[620px] text-[15px] leading-[1.8] text-[#a39d93] sm:text-[16.5px]">
          Pass the two-step challenge and trade funded accounts with an 80% profit split. No time limits — trade at your own pace. Every approved payout is recorded and issued as a verifiable certificate.
        </p>
        <div className="mt-12 flex flex-wrap gap-2.5">
          {sizes.map((s) => (
            <span key={s} className="rounded-full border border-white/12 bg-white/[0.04] px-5 py-2.5 font-mono text-[13px] font-semibold text-white/90">
              ${s.toLocaleString("en-US")}
            </span>
          ))}
        </div>
        <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-3 text-[12px] font-semibold uppercase tracking-[0.14em] text-[#8f8a80]">
          <span className="inline-flex items-center gap-2"><LineChart className="h-4 w-4 text-[#2ee27a]" /> 80% profit split</span>
          <span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-[#2ee27a]" /> server-side risk rules</span>
          <span className="inline-flex items-center gap-2"><Trophy className="h-4 w-4 text-[#2ee27a]" /> verified payout certificates</span>
        </div>
        <button onClick={onSignup} className="mt-12 rounded-full bg-[#f3efe6] px-8 py-4 text-[12px] font-bold tracking-[0.14em] text-[#141009] transition-transform duration-200 hover:scale-[1.03] active:scale-95">GET STARTED</button>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* giveaway — REAL status + countdown (server deadline)                */
/* ------------------------------------------------------------------ */
function GiveawaySection({ onSignup }: { onSignup: () => void }) {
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
  const join = () => {
    if (user) window.dispatchEvent(new CustomEvent("it-giveaway:open"));
    else onSignup();
  };
  return (
    <section id="giveaway" className="relative scroll-mt-20 overflow-hidden border-t border-white/[0.06] py-24 sm:py-32">
      <div aria-hidden className="pointer-events-none absolute bottom-[-180px] left-1/2 h-[480px] w-[min(860px,94vw)] -translate-x-1/2 rounded-full" style={{ background: "radial-gradient(ellipse at 50% 60%, rgba(46,226,122,0.16), transparent 68%)" }} />
      <div className="relative mx-auto max-w-[1200px] px-5 sm:px-9">
        <SectionHead eyebrow="LIMITED EVENT" l1="Christmas" l2="Giveaway" />
        <p className="mt-7 text-[clamp(1.15rem,2vw,1.5rem)] font-bold tracking-tight text-white">
          <span className="text-[#2ee27a]">$725,000 IN PROP ACCOUNT BALANCES</span>
          <span className="text-white/50"> · </span>
          <span>50 WINNERS</span>
        </p>
        <p className="mt-3 max-w-[620px] text-[14.5px] leading-[1.75] text-[#a39d93]">
          Trade funded 2-Step challenges up to $50,000 — drawn server-side on January 25, 2027. One entry per trader, no purchase needed.
        </p>
        {status?.ok && (
          <div className="mt-10 grid w-full max-w-md grid-cols-4 gap-2">
            {cd.map((c) => (
              <div key={c.l} className="rounded-2xl border border-[#2ee27a]/25 bg-[#2ee27a]/[0.06] px-1 py-3 text-center">
                <p className="font-mono text-2xl font-bold tabular-nums text-white sm:text-3xl">{c.v}</p>
                <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#2ee27a]/80">{c.l}</p>
              </div>
            ))}
          </div>
        )}
        <button onClick={join} className="mt-10 inline-flex items-center gap-2 rounded-full border border-[#2ee27a]/70 bg-black/40 px-8 py-4 text-[12px] font-bold tracking-[0.14em] text-white transition-colors duration-200 hover:bg-[#2ee27a]/10">
          JOIN THE GIVEAWAY <ArrowUpRight className="h-4 w-4 text-[#2ee27a]" />
        </button>
        <p className="mt-4 font-mono text-[11px] text-white/40">free entry · drawn server-side after the deadline</p>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* footer                                                              */
/* ------------------------------------------------------------------ */
function Footer({ onLogin }: { onLogin: () => void }) {
  return (
    <footer className="border-t border-white/[0.08] py-10">
      <div className="mx-auto flex max-w-[1200px] flex-col items-start justify-between gap-6 px-5 sm:flex-row sm:items-center sm:px-9">
        <img src="/logo.png" alt="InspireTrade" className="h-5 w-auto opacity-90" draggable={false} />
        <div className="flex items-center gap-6 text-[11px] font-semibold tracking-[0.16em] text-white/55">
          <a href="https://t.me/inspiretrade" target="_blank" rel="noreferrer" className="transition-colors hover:text-white">TELEGRAM</a>
          <a href="https://instagram.com/inspiretrade" target="_blank" rel="noreferrer" className="transition-colors hover:text-white">INSTAGRAM</a>
          <button onClick={onLogin} className="inline-flex items-center gap-1.5 transition-colors hover:text-white">
            INSPIRETRADE LOGIN <ArrowUpRight className="h-3 w-3" />
          </button>
        </div>
        <p className="text-[11px] text-white/35">© 2025 InspireTrade</p>
      </div>
    </footer>
  );
}

/* ------------------------------------------------------------------ */
/* the homepage                                                        */
/* ------------------------------------------------------------------ */
export default function V0Home({ reduced, onLogin, onSignup }: Props) {
  /* Lenis inertial glide + smooth anchor scrolling (same as the old
     homepage; disabled for prefers-reduced-motion users) */
  useEffect(() => {
    if (reduced) return;
    const lenis = new Lenis({ lerp: 0.085, smoothWheel: true, syncTouch: false, touchMultiplier: 1.6, wheelMultiplier: 1 });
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
        lenis.scrollTo(el as HTMLElement, { offset: -70, duration: 1.3 });
      }
    };
    document.addEventListener("click", onClick);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("click", onClick);
      lenis.destroy();
    };
  }, [reduced]);

  return (
    <div className="bg-[#100c08] font-sans text-white antialiased">
      <Hero reduced={reduced} onLogin={onLogin} onSignup={onSignup} />
      <main>
        <AboutSection />
        <EcosystemSection />
        <SolutionsSection onSignup={onSignup} />
        <GiveawaySection onSignup={onSignup} />
      </main>
      <Footer onLogin={onLogin} />
    </div>
  );
}
