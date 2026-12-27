#!/usr/bin/env python3
"""P257/P260 landing+auth+counters: mobile header, candle reposition, services
copy/anim, step SVG art, pricing mouse-tilt, removals (featured/partners/footer
cols), Total Payouts stat, View All Projects -> login, near-target counters."""
import re

def edit(path, fn):
    s = open(path).read()
    s2 = fn(s)
    with open(path, "w") as fh:
        fh.write(s2)
    print(path, "OK")

# ================= AgenciyClone.tsx =================
def clone(s):
    # 1. header: compact logo, no hamburger/mobile menu, both buttons visible
    s = s.replace('className="h-6 w-auto sm:h-7" draggable={false}',
                  'className="h-5 w-auto sm:h-7" draggable={false}', 1)
    old = '''        <div className="flex items-center gap-2">
          <InvertGhost onClick={onLogin} className="hidden sm:block">Login</InvertGhost>
          <InvertPill onClick={onSignup}>Get Started</InvertPill>
        </div>'''
    assert old in s, "header buttons"
    s = s.replace(old, '''        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* P260 — mobile: both buttons compact in the top-right, no hamburger */}
          <InvertGhost onClick={onLogin} className="px-3.5 text-xs sm:px-5 sm:text-sm">Login</InvertGhost>
          <InvertPill onClick={onSignup} className="px-3.5 text-xs sm:px-5 sm:text-sm">Get Started</InvertPill>
        </div>''', 1)
    # remove hamburger button + mobile menu + open state
    i = s.index('        <button\n          aria-label={open ? "Close menu" : "Open menu"}')
    j = s.index('</button>\n', i) + len('</button>\n')
    s = s[:i] + s[j:]
    i = s.index('      {/* full-width simple mobile menu */}')
    j = s.index('</motion.nav>\n', i) + len('</motion.nav>\n')
    s = s[:i] + s[j:]
    s = s.replace('  const [open, setOpen] = useState(false);\n', '', 1)
    s = s.replace('  const [active, setActive] = useState("#top");',
                  '  const [active, setActive] = useState("#top");', 1)

    # 2. (moved to HeroCanvas — separate edit below)

    # 3. About stats: Happy Clients 49+ -> Total Payouts (real value, near-target)
    old = '''            { to: 49, suffix: "+", label: "Happy Clients" },'''
    assert old in s, "happy clients"
    s = s.replace(old, '''            { payout: true, label: "Total Payouts" },''', 1)
    old = '''              <p className="mt-6 font-sans text-5xl font-medium tracking-tight text-white sm:text-7xl">
                <CountUp to={s.to} suffix={s.suffix} reduced={reduced} />
              </p>'''
    assert old in s, "countup row"
    s = s.replace(old, '''              <p className="mt-6 font-sans text-5xl font-medium tracking-tight text-white sm:text-7xl">
                {s.payout ? <PayoutStat reduced={reduced} /> : <CountUp to={s.to} suffix={s.suffix} reduced={reduced} />}
              </p>''', 1)

    # 4. Featured strip removed (task 20) + IMG.featured key
    i = s.index("/* ---------------- featured strip ---------------- */")
    j = s.index("/* ---------------- services ---------------- */")
    s = s[:i] + s[j:]
    s = re.sub(r'\n\s*featured: `[^`]+`,', '', s, count=1)
    s = s.replace('        <Featured reduced={reduced} />\n', '', 1)
    s = re.sub(r'\n\s*<Eyebrow>Our Services</Eyebrow>', '', s, count=1)  # task 20

    # 5. services intro copy + stronger entrance animation
    old = '''            We craft digital experiences from idea to launch — blending strategy, design, and engineering to build products that performs.'''
    assert old in s, "services copy"
    s = s.replace(old, '''            One free account opens the whole platform — live markets, a server-enforced prop challenge and a journal that logs every trade while you trade.''', 1)
    old = '''            <Reveal key={s.n} reduced={reduced} delay={(i % 4) * 0.07} y={30} scale={0.95}>'''
    assert old in s, "services reveal"
    s = s.replace(old, '''            <Reveal key={s.n} reduced={reduced} delay={(i % 4) * 0.09} y={52} scale={0.9}>''', 1)

    # 6. View All Projects -> opens login (task 14)
    s = s.replace('function Projects({ reduced }: { reduced: boolean }) {',
                  'function Projects({ reduced, onLogin }: { reduced: boolean; onLogin: () => void }) {', 1)
    old = '''          <button className="rounded-full bg-white px-7 py-3.5 text-sm font-semibold text-black transition-transform hover:scale-[1.02]">
            View All Projects
          </button>'''
    assert old in s, "view all"
    s = s.replace(old, '''          <button onClick={onLogin} className="rounded-full bg-white px-7 py-3.5 text-sm font-semibold text-black transition-transform hover:scale-[1.02]">
            View All Projects
          </button>''', 1)
    s = s.replace('<Projects reduced={reduced} />', '<Projects reduced={reduced} onLogin={onLogin} />', 1)

    # 7. process steps: B/W SVG art per step (task 15)
    s = s.replace('''                {/* dome + white icon chip (reference card motif) */}
                <div className="relative mt-10 h-36">
                  <img src={IMG.dome} alt="" aria-hidden draggable={false} className="absolute inset-x-0 bottom-[-46%] mx-auto w-[120%] max-w-none opacity-90" />
                  <span className="absolute bottom-6 left-1/2 flex h-14 w-14 -translate-x-1/2 items-center justify-center rounded-full bg-white text-black shadow-[0_0_30px_rgba(255,255,255,0.25)] transition-transform duration-300 group-hover:scale-110">
                    <p.icon className="h-5 w-5" />
                  </span>
                </div>''',
'''                {/* P260 — black-and-white SVG art per step (static, glow on the shape) */}
                <div className="relative mt-10 h-36 overflow-hidden rounded-2xl">
                  <StepArt kind={p.t} />
                  <span className="absolute bottom-4 left-1/2 flex h-12 w-12 -translate-x-1/2 items-center justify-center rounded-full bg-white text-black shadow-[0_0_30px_rgba(255,255,255,0.25)] transition-transform duration-300 group-hover:scale-110">
                    <p.icon className="h-5 w-5" />
                  </span>
                </div>''', 1)
    # StepArt component before PROCESS
    s = s.replace("const PROCESS = [",
'''/* P260 — static B/W inline SVG art for the process steps (no photos load). */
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

const PROCESS = [''', 1)

    # 8. pricing card: mouse-tilt replaces the looping animation (task 16)
    old = '''            <motion.div
              animate={reduced ? undefined : { rotateY: [-8, 8, -8], rotateX: [7, 2, 7] }}
              transition={reduced ? undefined : { duration: 11, repeat: Infinity, ease: "easeInOut" }}
              className="relative overflow-hidden rounded-[2rem] border border-white/12 bg-gradient-to-b from-[#101112] to-[#0a0a0a] p-8 shadow-[0_40px_120px_rgba(0,0,0,0.6)] sm:p-12"
              style={{ transformStyle: "preserve-3d" }}
            >'''
    assert old in s, "pricing card"
    s = s.replace(old, '''            <motion.div
              onMouseMove={reduced ? undefined : (e) => {
                const r = e.currentTarget.getBoundingClientRect();
                tiltX.set(((e.clientY - r.top) / r.height - 0.5) * -7);
                tiltY.set(((e.clientX - r.left) / r.width - 0.5) * 9);
              }}
              onMouseLeave={reduced ? undefined : () => { tiltX.set(0); tiltY.set(0); }}
              className="relative overflow-hidden rounded-[2rem] border border-white/12 bg-gradient-to-b from-[#101112] to-[#0a0a0a] p-8 shadow-[0_40px_120px_rgba(0,0,0,0.6)] sm:p-12"
              style={{ transformStyle: "preserve-3d", rotateX: tiltX, rotateY: tiltY }}
            >''', 1)
    # tilt springs live in Pricing
    s = s.replace('''function Pricing({ reduced, onSignup }: { reduced: boolean; onSignup: () => void }) {
  return (''',
'''function Pricing({ reduced, onSignup }: { reduced: boolean; onSignup: () => void }) {
  /* P260 — the $1M card reacts to the cursor (spring tilt, transform-only;
     the old infinite loop animation is gone) */
  const tiltX = useSpring(useMotionValue(0), { stiffness: 120, damping: 18 });
  const tiltY = useSpring(useMotionValue(0), { stiffness: 120, damping: 18 });
  return (''', 1)
    # shine sweep: keep but slow is fine — leave as is.

    # 9. partners strip removed (task 17)
    i = s.index("/* ---------------- partners / ticker strip ---------------- */") if "partners / ticker" in s else None
    if i is None:
        # find the function containing We've Partnered With
        i = s.rindex("/* ----------------", 0, s.index("We've Partnered With"))
        # find the next section marker after it
        j = s.index("/* ----------------", s.index("We've Partnered With") + 10)
        s = s[:i] + s[j:]
        # remove its usage
    for name in ["<Partners", "<Ticker"]:
        s = re.sub(r'\n\s*<%s[^/]*/>' % name[1:], '', s)
    return s

CLONE_EXTRA = """
/* P257 — Total Payouts stat on the homepage: REAL aggregate from
   /api/payout-stats (same shared loader as the ticker), near-target counted. */
function PayoutStat({ reduced }: { reduced: boolean }) {
  const [total, setTotal] = useState(0);
  useEffect(() => {
    let on = true;
    void fetchPayoutStats().then((d) => { if (on) setTotal(d.totalPaidUsd || 0); });
    return () => { on = false; };
  }, []);
  return (
    <AnimatedNumber
      nearTarget
      value={total}
      prefix="$"
      format={{ maximumFractionDigits: 0 }}
      className="font-number"
    />
  );
}

"""
edit("client/src/components/landing/AgenciyClone.tsx", clone)

# ================= HeroCanvas reposition helper is inside clone() above =================

# ================= AuthPage: password restore + desktop scroll off =================
def auth(s):
    old = '''                      {/* P259 — Forgot password lives on Sign in only */}
                      {mode === "signin" && (
                        <div className="space-y-1.5">'''
    assert old in s, "forgot block"
    s = s.replace(old, '''                      {/* P260 — password on Sign in AND Sign up; Forgot on Sign in only */}
                      {mode !== "forgot" && (
                        <div className="space-y-1.5">''', 1)
    # inside that block, scope the forgot row to signin
    old = '''                        <div className="flex items-center justify-between">
                          <button type="button" onClick={openForgot} className="text-xs text-muted-foreground transition-colors hover:text-foreground">'''
    if old in s:
        s = s.replace(old, '''                        <div className={cn("flex items-center justify-between", mode !== "signin" && "hidden")}>
                          <button type="button" onClick={openForgot} className="text-xs text-muted-foreground transition-colors hover:text-foreground">''', 1)
    else:
        # fallback: wrap the forgot button row via regex
        s = re.sub(r'(\{/\* P259 — forgot[^\{]*\{)\s*<button type="button" onClick=\{openForgot\}',
                   r'\1 mode === "signin" && ( <button type="button" onClick={openForgot}', s, count=1)
    # desktop: no scroll — only small screens scroll the card
    old = '"authc-neutral relative flex max-h-[calc(100dvh-24px)] w-full items-center justify-center overflow-y-auto overscroll-contain rounded-2xl"'
    assert old in s, "overlay panel"
    s = s.replace(old, '"authc-neutral relative flex max-h-[calc(100dvh-24px)] w-full items-center justify-center overflow-y-auto overscroll-contain rounded-2xl lg:max-h-none lg:overflow-visible"', 1)
    return s

# ================= HeroCanvas.tsx: candle band reposition (task 12) =================
def hero_canvas(s):
    old = '''      const cw = Math.min(w * 0.62, 560);
      const cx = (w - cw) / 2;
      const top = h * 0.22, bot = h * 0.72;'''
    assert old in s, "candle band"
    s = s.replace(old, '''      // P260 — the chart starts BELOW the headline and stretches right
      const cw = Math.min(w * 0.72, 900);
      const cx = w >= 640 ? w * 0.24 : w * 0.10;
      const top = h * (w >= 640 ? 0.44 : 0.52), bot = h * (w >= 640 ? 0.86 : 0.90);''', 1)
    return s

edit("client/src/components/landing/HeroCanvas.tsx", hero_canvas)

edit("client/src/pages/AuthPage.tsx", auth)

# ================= AnimatedNumber: near-target mode =================
def motion_prims(s):
    old = '''export function AnimatedNumber({ value, format, prefix = "", suffix = "", className, duration = 0.45 }: AnimatedNumberProps) {'''
    assert old in s, "animnum"
    s = s.replace(old, '''export function AnimatedNumber({ value, format, prefix = "", suffix = "", className, duration = 0.45, nearTarget = false }: AnimatedNumberProps & { nearTarget?: boolean }) {''', 1)
    old = '''  const mv = useMotionValue(reduced ? value : 0);
  const [display, setDisplay] = useState(() => fmt(reduced ? value : 0));'''
    assert old in s, "mv init"
    s = s.replace(old, '''  const mv = useMotionValue(reduced ? value : 0);
  const [display, setDisplay] = useState(() => fmt(reduced ? value : 0));
  /* P257 — near-target mode: the counter starts at ~95% of the REAL value and
     smoothly finishes the last 5% (900-1300ms, ease-out), once per mount.
     Zero stays zero (no artificial animation); later live updates retarget. */
  const nearStartedRef = useRef(false);
  const nearDurRef = useRef(duration);''', 1)
    old = '''    const controls = animate(mv, value, {
      duration,
      ease: MOTION_EASE.out,
      onUpdate: (v) => setDisplay(fmt(v)),
    });
    return () => controls.stop();'''
    assert old in s, "animate"
    s = s.replace(old, '''    let from = value;
    let dur = duration;
    if (nearTarget && !nearStartedRef.current && value !== 0 && Number.isFinite(value)) {
      nearStartedRef.current = true;
      from = value * 0.95;
      dur = 1.1;
      nearDurRef.current = dur;
      mv.set(from);
    }
    const controls = animate(mv, value, {
      duration: dur,
      ease: MOTION_EASE.out,
      onUpdate: (v) => setDisplay(fmt(v)),
    });
    return () => controls.stop();''', 1)
    s = s.replace('  }, [value, reduced, duration, mv]);', '  }, [value, reduced, duration, nearTarget, mv]);', 1)
    return s

edit("client/src/components/ui/motion-primitives.tsx", motion_prims)

# ================= StatsCards: near-target counters =================
def stats(s):
    # find AnimatedNumber usages and add nearTarget
    n = s.count("<AnimatedNumber")
    s = s.replace("<AnimatedNumber", "<AnimatedNumber nearTarget")
    print("  statscards AnimatedNumber x", n)
    # winning trades / total trades numbers are plain text — wrap them
    old = '''              {winningTrades} {t("wins").toLowerCase()} {t("winningOutOf")} {totalTrades}'''
    if old in s:
        s = s.replace(old, '''              <AnimatedNumber nearTarget value={winningTrades} format={{ maximumFractionDigits: 0 }} /> {t("wins").toLowerCase()} {t("winningOutOf")}{" "}
              <AnimatedNumber nearTarget value={totalTrades} format={{ maximumFractionDigits: 0 }} />''', 1)
    return s

edit("client/src/components/dashboard/StatsCards.tsx", stats)

# ================= PayoutCounter: near-target intro =================
def payout(s):
    old = '''    const from = startedRef.current
      ? displayRef.current
      : introPlayed
        ? target // a remount mid-session: land on the real total instantly
        : 0; // the session intro: start the visual board at zero
    startedRef.current = true;'''
    assert old in s, "intro from"
    s = s.replace(old, '''    const isIntro = !startedRef.current && !introPlayed;
    const from = startedRef.current
      ? displayRef.current
      : introPlayed
        ? target // a remount mid-session: land on the real total instantly
        : Math.round(target * 0.95); // P257 — near-target intro: start at 95% of the real total
    startedRef.current = true;''', 1)
    old = '''    const dur = Math.max(2000, Math.min(4000, 2000 + digits * 180));'''
    assert old in s, "intro dur"
    s = s.replace(old, '''    const dur = isIntro ? 1100 : Math.max(2000, Math.min(4000, 2000 + digits * 180)); // P257 — intro finishes the last 5% in ~1.1s''', 1)
    return s

edit("client/src/components/PayoutCounter.tsx", payout)
