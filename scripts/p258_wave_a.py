#!/usr/bin/env python3
"""P258 wave A: hero cleanup (right block, wave video, chrome ball -> canvas),
minimal frameless header, static B/W SVG card covers."""
import re

P = "client/src/components/landing/AgenciyClone.tsx"
s = open(P).read()

def rep(old, new, cnt=1):
    global s
    assert s.count(old) >= 1, "MISSING: " + old[:90]
    s = s.replace(old, new, cnt)

def kill_span(start, end):
    """delete [start..end)"""
    global s
    i = s.index(start)
    j = s.index(end, i)
    s = s[:i] + s[j:]

# ---------- 1. imports: drop social icons; add HeroCanvas ----------
s = re.sub(r', Facebook, Instagram, Dribbble,', ',', s, count=1)
rep('import Lenis from "lenis";',
    'import Lenis from "lenis";\nimport HeroCanvas from "@/components/landing/HeroCanvas";')

# ---------- 2. IMG constants: remove now-unused media ----------
for key in ["cover1", "cover2", "cover3", "awardLogo1", "heroWaves", "dots", "waveVideo"]:
    s = re.sub(r'\n\s*%s: ["`][^"`]+["`],' % key, '', s, count=1)

# ---------- 3. NAV: Blog -> #faq (awards section no longer exists) ----------
rep('["Blog", "#awards"],', '["Blog", "#faq"], /* was #awards — section removed; FAQ is the closest content section */')

# ---------- 4. Header: minimal frameless menu + sliding underline ----------
kill_span("function Header({ reduced, onLogin, onSignup }: Props) {",
          "/* ---------------- P257 flip hover + P256 invert buttons ---------------- */")
NEW_HEADER = '''function Header({ reduced, onLogin, onSignup }: Props) {
  const [open, setOpen] = useState(false);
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
        className={`absolute inset-0 bg-gradient-to-b from-black/85 via-black/50 to-transparent transition-opacity duration-300 ${scrolled || open ? "opacity-100" : "opacity-0"}`}
      />
      <div className="relative mx-auto flex max-w-[1920px] items-center justify-between px-4 py-5 sm:px-6">
        <a href="#top" className="flex items-center" aria-label="InspireTrade home">
          <img src={IMG.logo} alt="InspireTrade" className="h-6 w-auto sm:h-7" draggable={false} />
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
        <div className="flex items-center gap-2">
          <InvertGhost onClick={onLogin} className="hidden sm:block">Login</InvertGhost>
          <InvertPill onClick={onSignup}>Get Started</InvertPill>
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
      {/* full-width simple mobile menu */}
      {open && (
        <motion.nav
          initial={reduced ? undefined : { opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
          className="w-full border-t border-white/10 bg-[#0a0a0a]/95 px-6 py-4"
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

'''
s = s.replace("/* ---------------- P257 flip hover + P256 invert buttons ---------------- */", NEW_HEADER + "/* ---------------- P257 flip hover + P256 invert buttons ---------------- */", 1)

# ---------- 5. remove FlipIcon (hero socials gone) ----------
kill_span("/* Same flip interaction for single glyphs (social icons). */\nfunction FlipIcon",
          "\n\n/* P256 — Agenciy")

# ---------- 6. remove WaveVideo component ----------
kill_span("function WaveVideo({ reduced }: { reduced: boolean }) {", "/* Per-section decorative background layer")

# ---------- 7. Hero: drop parallax values + words + right block + ball; mount canvas ----------
rep('''function Hero({ reduced, onSignup }: Pick<Props, "reduced" | "onSignup">) {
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
    >''',
'''function Hero({ reduced, onSignup }: Pick<Props, "reduced" | "onSignup">) {
  return (
    <section id="top" className="relative overflow-hidden pt-28 sm:pt-32">''')

rep('''      {/* reference background: the animated particle-wave terrain video (the
          flowing dunes behind the whole hero) + a readability gradient */}
      <motion.div className="absolute inset-0 z-0 overflow-hidden" style={reduced ? undefined : { y: vy }}>
        <WaveVideo reduced={reduced} />
        <div className="absolute inset-0 bg-gradient-to-b from-black/65 via-black/15 to-black/45" />
      </motion.div>''',
'''      {/* P258 background: one canvas — waves + particles + the candle chart
          (replaces the wave <video> and the chrome-ball SVG, 60fps-friendly) */}
      <div className="absolute inset-0 z-0 overflow-hidden">
        <HeroCanvas reduced={reduced} />
        <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-black/10 to-black/40" />
      </div>''')

# remove the chrome-ball + dots block (whole pointer-events-none container)
i = s.index('      {/* reference: the chrome "3D Ball" backdrop')
j = s.index('</section>', i)
seg = s[i:j]
k = seg.index('\n      </div>\n')  # close of that container
s = s[:i] + s[i + k + len('\n      </div>\n'):]

# ---------- 8. hero right block (© We Build Brands... + Contact Us + socials) ----------
kill_span("<Reveal reduced={reduced} delay={0.15} y={0} x={-50} className=\"lg:pt-8\">",
          "        {/* We do — service list bottom-left of the hero */}")

# ---------- 9. PROJECTS: static SVG covers (regex swap) ----------
import re as _re2
_arr = 'const PROJECTS = [\n  {\n    tags: ["Live Spot Data", "Professional Charting"],\n    badges: [["Server-enforced", "Live now"], ["Real-time", "Free included"]],\n    d: "Live spot terminal with alerts and a focused workspace",\n    t: "Trading Terminal",\n    art: "candles",\n  },\n  {\n    tags: ["Server-enforced Rules", "Real Payouts"],\n    badges: [["Up to $1,000,000", "Funding"], ["Certificates", "2026"]],\n    d: "Challenge rules evaluated server-side with verifiable payouts",\n    t: "Prop Challenge Engine",\n    art: "target",\n  },\n  {\n    tags: ["Auto-logged", "CSV Export"],\n    badges: [["Analytics", "Built-in"], ["Replay", "Low-key"]],\n    d: "Every trade auto-logged with stats, calendar and export",\n    t: "Trade Journal",\n    art: "curve",\n  },\n];'
s = _re2.sub(r'const PROJECTS = \[.*?\n\];', lambda m: _arr, s, count=1, flags=_re2.DOTALL)

# BadgeRow: drop the "W." mark image
s = re.sub(r'\n\s*<img src=\{IMG\.awardLogo1\}[^/]*/>', '', s, count=1)

# card image -> CardArt (regex, indentation-agnostic)
s = re.sub(
    r'<img src=\{p\.img\} alt=\{p\.t\} loading="lazy" draggable=\{false\}\s*\n\s*className="h-full w-full object-cover[^"]*" />',
    '<CardArt kind={p.art} />',
    s, count=1)

# insert CardArt component before PROJECTS
rep("const PROJECTS = [",
'''/* P258 — static black-and-white inline SVG covers (no photos/videos load).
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

const PROJECTS = [''')

open(P, "w").write(s)
for gone in ["WaveVideo", "FlipIcon", "awardLogo1", "heroWaves", "waveVideo", "IMG.dots", "We Build Brands", "Contact Us</a>", "Get Traded", "IMG.cover1", "cover1"]:
    assert gone not in s, "leftover: " + gone
print("wave A OK")
