#!/usr/bin/env python3
"""P256/P257 + batch: content adaptation, removals, invert buttons, flip nav."""
import re

P = "client/src/components/landing/AgenciyClone.tsx"
s = open(P).read()

def rep(old, new, cnt=1):
    global s
    c = s.count(old)
    assert c >= 1, "MISSING: " + old[:100]
    s = s.replace(old, new, cnt if c == 1 else c)

def span_delete(start_marker, end_marker, replacement):
    """Replace [start_marker..end_marker) with replacement."""
    global s
    i = s.index(start_marker)
    j = s.index(end_marker, i)
    s = s[:i] + replacement + s[j:]

# ---------- lucide icons ----------
s = re.sub(r'import \{([^}]+)\} from "lucide-react";',
           lambda m: 'import {' + m.group(1).rstrip() + ', Trophy, TerminalSquare, BookOpen, Gift } from "lucide-react";'
           if "Trophy" not in m.group(1) else m.group(0),
           s, count=1)

# ---------- 1. hero h1 ----------
rep("""            <h1 className="font-sans text-[clamp(3.2rem,9vw,6.8rem)] font-medium leading-[1.04] tracking-tight text-white">
              Create,
              <span className="block bg-gradient-to-r from-white via-white to-[#8a8a8a] bg-clip-text font-serif italic text-transparent" style={{ fontWeight: 400 }}>
                Impactful
              </span>
            </h1>""",
"""            <h1 className="font-sans text-[clamp(2.6rem,6.4vw,5.4rem)] font-medium leading-[1.05] tracking-tight text-white">
              Everything about trading
              <span className="block bg-gradient-to-r from-white via-white to-[#8a8a8a] bg-clip-text font-serif italic text-transparent" style={{ fontWeight: 400 }}>
                all in one place
              </span>
            </h1>""")

# ---------- 2. remove "We do" block (keep scroll chevron) ----------
rep("""          <div className="flex items-end justify-between">
            <div className="text-white/90">
              <p className="mb-3 text-sm text-[#999999]">We do</p>
              <p className="text-base font-medium sm:text-lg">Brand Identity&ensp;/&ensp;UI/UX Design</p>
              <p className="mt-2 text-base font-medium sm:text-lg">Development&ensp;/&ensp;Marketing</p>
            </div>
          </div>
""", "")

# ---------- 3. hero socials: flip animation (P257) ----------
rep("""                {[Facebook, Instagram, Dribbble].map((I, i) => (
                  <span key={i} className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 text-white/80 transition-colors hover:border-white/40 hover:text-white">
                    <I className="h-4 w-4" />
                  </span>
                ))}""",
"""                {[Facebook, Instagram, Dribbble].map((I, i) => <FlipIcon key={i} icon={I} />)}""")

# ---------- 4. SERVICES: InspireTrade platform cards ----------
s = re.sub(r'const SERVICES = \[.*?\n\];',
'''const SERVICES = [
  { n: "/01", t: "Prop Firm", d: "Server-enforced challenge rules, real payouts up to $1,000,000, and certificates that mean something.", img: IMG.svc1, icon: Trophy },
  { n: "/02", t: "Terminal", d: "Live spot data, professional charting, alerts and a focused workspace — included free.", img: IMG.svc2, icon: TerminalSquare },
  { n: "/03", t: "Trade Journal", d: "Every trade auto-logged with analytics and CSV export — zero manual input.", img: IMG.svc3, icon: BookOpen },
  { n: "/04", t: "Rewards", d: "Streaks, badges and seasonal programs that reward consistent traders.", img: IMG.svc4, icon: Gift },
];''', s, count=1, flags=re.DOTALL)

# dark images that light up on hover
rep("""                    className="absolute inset-0 h-full w-full object-cover opacity-80 transition-transform duration-500 group-hover:scale-[1.04]" />""",
"""                    className="absolute inset-0 h-full w-full object-cover opacity-80 brightness-[0.45] transition-[filter,transform] duration-500 group-hover:brightness-110 group-hover:scale-[1.04]" />""")

# ---------- 5. PROJECTS: InspireTrade products ----------
s = re.sub(r'const PROJECTS = \[.*?\n\];',
'''const PROJECTS = [
  {
    tags: ["Live Spot Data", "Professional Charting"],
    badges: [["Server-enforced", "Live now"], ["Real-time", "Free included"]],
    d: "Live spot terminal with alerts and a focused workspace",
    t: "Trading Terminal",
    img: IMG.cover1,
  },
  {
    tags: ["Server-enforced Rules", "Real Payouts"],
    badges: [["Up to $1,000,000", "Funding"], ["Certificates", "2025"]],
    d: "Challenge rules evaluated server-side with verifiable payouts",
    t: "Prop Challenge Engine",
    img: IMG.cover2,
  },
  {
    tags: ["Auto-logged", "CSV Export"],
    badges: [["Analytics", "Built-in"], ["Replay", "Low-key"]],
    d: "Every trade auto-logged with stats, calendar and export",
    t: "Trade Journal",
    img: IMG.cover3,
  },
];''', s, count=1, flags=re.DOTALL)

# ---------- 6. PROCESS: trading journey ----------
s = re.sub(r'const PROCESS = \[.*?\n\];',
'''const PROCESS = [
  { n: "/01", t: "Create Account", d: "One free account unlocks the terminal, journal and the challenge system.", icon: Trophy },
  { n: "/02", t: "Trade Live", d: "Trade real spot markets with live data and professional tools from day one.", icon: TerminalSquare },
  { n: "/03", t: "Auto-Track", d: "Every position is auto-logged and scored against server-enforced challenge rules.", icon: BookOpen },
  { n: "/04", t: "Get Funded", d: "Pass the challenge, earn real payouts up to $1,000,000 and claim rewards.", icon: Gift },
];''', s, count=1, flags=re.DOTALL)

rep('''          <Head l1="The Journey to a" l2="Successful Product" className="mt-3" />''',
    '''          <Head l1="The Road to" l2="Your First Payout" className="mt-3" />''')
rep('''            We keep things lean and collaborative — so ideas go from concept to launch without the chaos.''',
    '''            We keep things lean and transparent — so you go from signup to payouts without the chaos.''')

# ---------- 7. About copy: trading ecosystem ----------
rep('''              <span className="text-white">We help ambitious brands and startups build digital products that stand out and scale.</span>{" "}
              <span className="text-[#8a8a8a]">We believe in working smart, building fast, and designing with purpose.</span>''',
'''              <span className="text-white">A complete trading ecosystem — terminal, prop firm and journal — built with intention, clarity and care.</span>{" "}
              <span className="text-[#8a8a8a]">One account opens the whole platform: live data, server-enforced challenges and a journal that logs every trade for you.</span>''')

# ---------- 8. FAQS: trading content ----------
s = re.sub(r'const FAQS = \[.*?\n\];',
'''const FAQS = [
  ["What is InspireTrade?", "InspireTrade is a complete trading ecosystem — a live terminal, server-enforced prop challenges and an automatic trade journal, all in one free account."],
  ["How does the prop challenge work?", "Pick a challenge size up to $1,000,000, trade within server-enforced rules and earn real payouts when you pass — every rule check is verifiable in your journal."],
  ["Is the terminal really free?", "Yes. Live spot data, professional charting, alerts and the journal are included free — no hidden subscriptions."],
  ["How do payouts work?", "Payouts are calculated server-side and credited to your account whenever you hit the profit target — the journal records every step."],
  ["Can I use it on mobile?", "Yes — the platform is fully responsive, so you can trade, track and claim rewards from any device."],
];''', s, count=1, flags=re.DOTALL)

rep('''        <Reveal reduced={reduced} y={56}>
          <Eyebrow>FAQs</Eyebrow>
          <Head l1="FAQs" l2="" className="mt-3" />
        </Reveal>
        <div className="mt-10">''',
'''        <Reveal reduced={reduced} y={56} className="text-center">
          <Eyebrow>FAQs</Eyebrow>
          <Head l1="Frequently Asked" l2="Questions" className="mt-3" />
        </Reveal>
        <div className="mx-auto mt-10 max-w-3xl">''')

# ---------- 9. delete Awards+Team+old Pricing; insert new Pricing ($1M prop) ----------
NEW_PRICING = '''/* ---------------- pricing: $1M prop showcase ---------------- */

function Pricing({ reduced, onSignup }: { reduced: boolean; onSignup: () => void }) {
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
              animate={reduced ? undefined : { rotateY: [-8, 8, -8], rotateX: [7, 2, 7] }}
              transition={reduced ? undefined : { duration: 11, repeat: Infinity, ease: "easeInOut" }}
              className="relative overflow-hidden rounded-[2rem] border border-white/12 bg-gradient-to-b from-[#101112] to-[#0a0a0a] p-8 shadow-[0_40px_120px_rgba(0,0,0,0.6)] sm:p-12"
              style={{ transformStyle: "preserve-3d" }}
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

'''
span_delete("const AWARDS = [", "function Testimonials({ reduced }: { reduced: boolean }) {", NEW_PRICING)

# ---------- 10. delete Contact section ----------
span_delete("function Contact({ reduced }: { reduced: boolean }) {", "function Footer({ reduced }: { reduced: boolean }) {", "")

# ---------- 11. root assembly: drop Team/Awards/Contact ----------
s = re.sub(r'\n\s*<Team reduced=\{reduced\} />', '', s)
s = re.sub(r'\n\s*<Awards reduced=\{reduced\} />', '', s)
s = re.sub(r'\n\s*<Contact reduced=\{reduced\} />', '', s)

# ---------- 12. footer: logo watermark instead of the "agenCy" image + Links/Socials only ----------
rep('''      <img src={IMG.footerImg} alt="" aria-hidden draggable={false} className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-25" />''',
'''      {/* P256: the old footer render carried an "agenCy" watermark — replaced
          by the InspireTrade logo, scaled to fit without overflow */}
      <img src={IMG.logo} alt="" aria-hidden draggable={false} className="pointer-events-none absolute left-1/2 top-1/2 w-[min(1100px,92vw)] max-w-none -translate-x-1/2 -translate-y-1/2 opacity-[0.07]" />''')
rep('<footer className="relative overflow-hidden border-t border-white/10">',
    '<footer id="contact" className="relative overflow-hidden border-t border-white/10">')
rep('''        <div className="mt-10 grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="text-sm font-semibold text-white">Location</p>
            <p className="mt-3 text-sm leading-relaxed text-[#999999]">1234 Market Street, Suite 500<br />San Francisco, CA 94103, US</p>
          </div>
          <div>
            <p className="text-sm font-semibold text-white">Contact</p>
            <p className="mt-3 text-sm leading-relaxed text-[#999999]">info@inspiretrade.app<br />+1 (415) 555-0132</p>
          </div>
          <div>''',
'''        <div className="mt-10 grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div aria-hidden className="hidden lg:block" />
          <div aria-hidden className="hidden lg:block" />
          <div>''')
rep('''              {["Instagram", "X(Twitter)", "Behance", "Dribbble"].map((s) => (
                <li key={s}><span className="cursor-pointer transition-colors hover:text-white">{s}</span></li>
              ))}''',
'''              {["Instagram", "X(Twitter)", "Telegram", "Dribbble"].map((s) => (
                <li key={s}><FlipLink label={s} /></li>
              ))}''')

# ---------- 13. header nav: FlipLink ----------
rep('''            <a key={href} href={href} className="rounded-full px-4 py-1.5 text-sm text-white/85 transition-colors hover:bg-white/10 hover:text-white">{label}</a>''',
'''            <FlipLink key={href} label={label} href={href} />''')

# ---------- 14. header CTAs: P256 color-inverting buttons ----------
rep('''        <div className="flex items-center gap-2">
          <button onClick={onLogin} className="hidden rounded-full border border-white/25 px-5 py-2.5 text-sm font-medium text-white transition-transform duration-200 hover:scale-[1.05] hover:bg-white/10 active:scale-95 sm:block">
            Login
          </button>
          <button onClick={onSignup} className="flex items-center gap-2.5 rounded-full bg-white py-2 pl-5 pr-2 text-sm font-semibold text-black transition-transform duration-200 hover:scale-[1.05] active:scale-95">
            Get Traded
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-black text-white"><ArrowUpRight className="h-3.5 w-3.5" /></span>
          </button>
        </div>''',
'''        <div className="flex items-center gap-2">
          <InvertGhost onClick={onLogin} className="hidden sm:block">Login</InvertGhost>
          <InvertPill onClick={onSignup}>Get Traded</InvertPill>
        </div>''')

# ---------- 15. new components: FlipLink / FlipIcon / Invert buttons ----------
rep("/* ---------------- hero ---------------- */",
'''/* ---------------- P257 flip hover + P256 invert buttons ---------------- */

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

/* Same flip interaction for single glyphs (social icons). */
function FlipIcon({ icon: I }: { icon: (props: { className?: string }) => React.ReactNode }) {
  return (
    <span className="group flex h-9 w-9 items-center justify-center rounded-full border border-white/15 text-white/80 transition-colors hover:border-white/40 hover:text-white">
      <span className="relative block h-4 w-4 overflow-hidden">
        <I className="h-4 w-4 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-[130%]" />
        <I aria-hidden className="absolute inset-0 h-4 w-4 translate-y-[130%] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-y-0" />
      </span>
    </span>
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

function InvertPill({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button onClick={onClick} className="group relative overflow-hidden rounded-full bg-white py-2 pl-5 pr-2 text-sm font-semibold text-black transition-transform duration-200 active:scale-95">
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

/* ---------------- hero ---------------- */''')

open(P, "w").write(s)
assert "<<<<<<<" not in s and "agenciy.agency" not in s
for gone in ["Awwwards", "Jordan Miles", "1234 Market Street", "Send Message", "We do</p>", "Impactful"]:
    assert gone not in s, "leftover: " + gone
print("clone edits OK")
