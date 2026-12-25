#!/usr/bin/env python3
"""P252 — revert the entry page to the globe era per owner request:
- hero back to the two-column P249b layout (logo row, payout counter,
  ecosystem tiles, small text, left-aligned) with the 3D Earth column back
- the video's scroll story (VideoSections) replaced by the pre-P251 landing
  body: rebuilt 02/03 inline sections + PlatformSections (04-06) + final CTA
- the AUTH PANEL goes NEUTRAL (no green) while keeping the cursor-lit
  brightening (authc-neutral scope in index.css)
Git history for the P249b commits was rebuilt away, so the hero/else blocks
are restored VERBATIM from captured reads; sections 02/03 + 07 are faithful
reconstructions (REAL FEATURES ONLY rule kept)."""
import re, sys

P = "client/src/pages/AuthPage.tsx"
s = open(P).read()
def rep(old, new, n=1):
    global s
    assert old in s, "NF: " + old[:80]
    s = s.replace(old, new, n)

# ---------- A. imports ----------
rep('import { VideoSections } from "@/components/landing/VideoSections";\n',
    'import HeroGlobe from "@/components/landing/HeroGlobe";\n')
rep('import { motion, AnimatePresence, useReducedMotion } from "framer-motion";',
    'import { motion, AnimatePresence, useReducedMotion, useScroll, useTransform } from "framer-motion";')

# ---------- B. globe transforms (comment survived the P251 surgery) ----------
rep('''  // visitor scrolls into the platform sections the Earth gently grows and
  // lifts (pure transform, no pinning, skipped entirely for reduced motion).
  const heroHeadline = (''',
    '''  // visitor scrolls into the platform sections the Earth gently grows and
  // lifts (pure transform, no pinning, skipped entirely for reduced motion).
  const { scrollY } = useScroll();
  const globeScale = useTransform(scrollY, [0, 700], [1, 1.24]);
  const globeLift = useTransform(scrollY, [0, 700], [0, -36]);
  const heroHeadline = (''')

# ---------- C. ecosystemGrid def ----------
rep('''  // P184 (owner) — the top-right actions: Log In focuses the sign-in form,''',
    '''  const ecosystemGrid = (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-w-2xl">
      {ECOSYSTEM.map(({ icon: Icon, label }, i) => (
        <motion.div
          key={label}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25 + i * 0.06, duration: 0.4 }}
          className="group flex items-center gap-2.5 rounded-xl border border-border/50 bg-card/40 backdrop-blur-md px-3.5 py-2.5 transition-all duration-300 hover:border-primary/40 hover:bg-card/70 hover:-translate-y-0.5"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary shadow-[0_0_14px_rgba(22,119,255,0.25)] transition-all duration-300 group-hover:border-primary/60 group-hover:shadow-[0_0_20px_rgba(22,119,255,0.45)]">
            <Icon className="h-4 w-4" />
          </span>
          <span className="min-w-0 flex-1 truncate text-xs font-medium text-muted-foreground transition-colors group-hover:text-foreground">{label}</span>
        </motion.div>
      ))}
    </div>
  );

  // P184 (owner) — the top-right actions: Log In focuses the sign-in form,''')

# ---------- D. grid ----------
rep('${authOpen ? "md:grid-cols-[1.15fr_1fr]" : "md:grid-cols-1"}',
    '${authOpen ? "md:grid-cols-[1.15fr_1fr]" : "md:grid-cols-[1.08fr_0.92fr]"}')

# ---------- E. hero column + F. glide wrapper ----------
rep('        className="relative hidden min-h-dvh flex-col items-center justify-center px-6 py-16 pt-[104px] text-center md:flex lg:px-10 xl:px-16"',
    '        className="relative hidden min-h-dvh flex-col justify-center px-6 py-16 pt-[104px] md:flex lg:px-10 xl:px-16"')
rep('          className="relative z-10 flex flex-col items-center text-center transition-transform duration-200 ease-out will-change-transform"',
    '          className="relative z-10 transition-transform duration-200 ease-out will-change-transform"')

# ---------- G. hero content: logo row back + payout/ecosystem/text back ----------
rep('''        >
          {heroHeadline}
        </motion.div>''',
    '''        >
          <div className="mb-10 flex items-center gap-3">
            <img src="/logo.png" alt="InspireTrade" draggable={false} onDragStart={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()} className="select-none h-10 w-auto object-contain" />
          </div>
          {heroHeadline}
          {/* P148 — LIVE PAYOUT COUNTER: visible without scrolling on the
              desktop hero, real aggregate from /api/payout-stats */}
          <div className="p243-dotgrid relative mt-8 max-w-2xl">
            <PayoutCounter variant="compact" />
          </div>
          <div className="mt-10">{ecosystemGrid}</div>
          <p className="mt-8 text-xs text-muted-foreground/60 max-w-md">
            Real spot data · Professional charts · Prop-account rewards — one serious platform.
          </p>
        </motion.div>''')

# ---------- H. strip/CTA back to left-aligned ----------
rep('<div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[11px] text-white/55">',
    '<div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-white/55">')
rep('<div className="mt-7 flex flex-wrap items-center justify-center gap-3">',
    '<div className="mt-7 flex flex-wrap items-center gap-3">')

# ---------- I. else branch: the globe column verbatim ----------
rep('''        <div className="relative flex min-h-dvh flex-col items-center justify-center px-5 pt-24 text-center md:hidden">
          {/* P251 §1 (owner, video reference) — mobile entry: centered headline,
              feature strip, hero CTAs and the live payout counter — the 3D
              globe is gone from the landing entirely */}''',
    '''        {/* P190 R5b (owner) — the cramped 3D candle stack is replaced by a
           FULL-HEIGHT live terminal: big animated candles, instrument tabs,
           floating chips and an order ticket — the column owns the space
           top-to-bottom instead of leaving awkward bands above and below. */}
        {/* P197 — no column border/wash: the page background flows
           continuously across BOTH hero columns */}
        <div className="relative flex min-h-dvh flex-col justify-center p-4 pt-24 sm:p-8 sm:pt-[104px]">
          {/* P237 (owner) — GLOBAL MARKETS: the right half is now a REAL
              animated 3D Earth (R3F, lazy chunk) with floating real-data
              market cards. The decorative candle art and mock panels are
              replaced entirely; nothing else shares the column. */}''')
rep('''          <div className="p243-dotgrid mt-8 w-full max-w-sm">
            <PayoutCounter variant="compact" />
          </div>
        </div>
      )}''',
    '''          <div className="absolute inset-x-0 -bottom-12 top-[72px] hidden items-center justify-center md:flex" aria-hidden>
            <motion.div
              className="flex h-full w-full items-center justify-center md:translate-x-[5%] xl:translate-x-[7%]"
              style={reduced ? undefined : { scale: globeScale, y: globeLift }}
            >
              <HeroGlobe reduced={reduced} />
            </motion.div>
            {/* P243 §2 — green horizon arc: the video's planet glow, blending
                the blue Earth into the green stage (decorative) */}
            <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-44" style={{ background: "radial-gradient(ellipse 70% 60% at 50% 118%, rgba(74,222,128,0.22), rgba(74,222,128,0.07) 45%, transparent 70%)" }} />
          </div>
          {/* P194 mobile entry (owner task 3) — content-first: headline →
              description → Total Payouts → the SAME six feature tiles as the
              desktop left column → a small live XAUUSD preview. The auth form
              stays one tap away via the header's Log In / Get Traded buttons
              (P191 kept: once opened, the phone shows ONLY the form). */}
          <div className="relative z-10 flex flex-col gap-5 md:hidden">
            <div>
              <h2 className="font-display text-3xl font-semibold leading-[1.12] tracking-tight text-foreground">
                Everything About Trading.
                <span className="block text-[#4d9fff] drop-shadow-[0_0_14px_rgba(77,141,255,0.5)]">All in One Place.</span>
              </h2>
              <p className="mt-3 max-w-lg text-sm leading-relaxed text-muted-foreground">
                Free Trading Terminal. Prop Challenges. Real Performance. Infinite Opportunities.
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <Button
                  className="authc-btn rounded-full px-5 font-semibold"
                  onClick={() => gotoMode("signup")}
                >
                  Start Trading <ArrowRight className="ml-1 h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  className="rounded-full border border-border/60 bg-background/40 px-5 backdrop-blur-md"
                  onClick={scrollToPlatform}
                >
                  Explore Platform
                </Button>
              </div>
              {/* P238 (owner) — mobile chip row removed with the desktop one */}
            </div>
            {/* P202 (owner) — moved down a touch, and a New Year garland
                strung edge-to-edge right under it (every viewport) */}
            <div className="mt-4 max-w-md">
              <PayoutCounter variant="compact" />
            </div>
            {ecosystemGrid}
            {/* P237 — mobile globe: the same 3D Earth, stacked under the
                hero content (mobile-first fallback renders a CSS sphere
                while the 3D chunk lazy-loads) */}
            <div className="mx-auto w-full max-w-[360px]">
              <HeroGlobe reduced={reduced} />
            </div>
          </div>
        </div>
      )}''')

# ---------- J. landing body: old sections back ----------
rep('''          {/* P251 §1 (owner, video reference) — the below-hero scroll story:
              how-it-works → programs → who-we-are → marquee CTA. The Explore
              Platform buttons smooth-scroll to this story's first section. */}
          <div id="platform-overview" className="scroll-mt-24">
            <VideoSections reduced={reduced} onCta={() => gotoMode("signup")} />
          </div>

          ''',
    '''          {/* ---- 02 — ENTER THE PLATFORM (P238 Explore Platform target) ---- */}
          <div id="platform-overview" className="scroll-mt-24">
            <motion.p
              initial={reduced ? undefined : { opacity: 0, y: 10 }}
              whileInView={reduced ? undefined : { opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="text-center text-[11px] font-bold uppercase tracking-[0.28em] text-primary"
            >
              Enter the Platform
            </motion.p>
            <h2 className="mt-3 text-center font-display text-2xl font-semibold tracking-tight sm:text-3xl">
              Everything About Trading. <span className="text-primary">All in One Place.</span>
            </h2>
            <p className="mx-auto mt-2 max-w-xl text-center text-sm text-muted-foreground">
              Free Trading Terminal. Prop Challenges. Real Performance. Infinite Opportunities.
            </p>
            {/* REAL FEATURES ONLY — every tile describes a shipped surface */}
            <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[
                { icon: TerminalSquare, t: "Trading Terminal", d: "Live spot quotes, professional charts and one-click orders in one workspace." },
                { icon: BookOpen, t: "Trade Journal", d: "Every trade auto-logged — CSV import and a bar-by-bar replay harness included." },
                { icon: Briefcase, t: "Prop Firm Tools", d: "Server-enforced challenge rules, payout certificates and progress tracking." },
                { icon: Newspaper, t: "Market News", d: "A curated news feed for the instruments you actually trade." },
                { icon: CalendarDays, t: "Economic Calendar", d: "Upcoming events with impact levels, actual-vs-forecast and alerts." },
                { icon: Gift, t: "Rewards", d: "XP levels, the fragments market and the 7-day case cycle." },
              ].map(({ icon: Icon, t, d }, i) => (
                <motion.div
                  key={t}
                  initial={reduced ? undefined : { opacity: 0, y: 14 }}
                  whileInView={reduced ? undefined : { opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: i * 0.04, duration: 0.4 }}
                  className="rounded-xl border border-border/50 bg-card/40 p-4 transition-colors hover:border-primary/40"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary">
                    <Icon className="h-4 w-4" />
                  </span>
                  <p className="mt-3 text-sm font-semibold">{t}</p>
                  <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">{d}</p>
                </motion.div>
              ))}
            </div>
          </div>

          {/* ---- 03 — LIVE PREVIEW (P85: a lightweight mock of the real
              terminal — pure CSS/SVG, nothing fetched or faked) ---- */}
          <div id="preview" className="scroll-mt-24">
            <div className="mt-14 overflow-hidden rounded-2xl border border-border/50 bg-card/50">
              <div className="flex items-center gap-2 border-b border-border/40 px-4 py-2.5">
                {["XAUUSD", "EURUSD", "BTCUSD"].map((t, i) => (
                  <span key={t} className={cn("rounded-md px-2 py-1 text-[10px] font-semibold tracking-wide", i === 0 ? "bg-primary/15 text-primary" : "text-muted-foreground")}>{t}</span>
                ))}
                <span className="ml-auto font-number text-[10px] text-muted-foreground">M1 · LIVE</span>
              </div>
              <div className="relative p-4">
                <svg viewBox="0 0 600 120" className="h-28 w-full" aria-hidden>
                  {[[20, 52, 34], [50, 44, 62], [80, 58, 70], [110, 38, 50], [140, 62, 48], [170, 46, 66], [200, 54, 78], [230, 66, 58], [260, 48, 60], [290, 58, 82], [320, 44, 56], [350, 60, 74], [380, 52, 64], [410, 40, 52], [440, 56, 70], [470, 62, 50], [500, 46, 58], [530, 54, 76]].map(([x, o, c], i) => (
                    <g key={i}>
                      <line x1={x + 7} y1={Math.min(o, c) - 8} x2={x + 7} y2={Math.max(o, c) + 8} stroke={c > o ? "#34d97b" : "#ef4d4d"} strokeWidth="1" />
                      <rect x={x} y={Math.min(o, c)} width="14" height={Math.abs(c - o) + 4} rx="1.5" fill={c > o ? "#34d97b" : "#ef4d4d"} opacity="0.85" />
                    </g>
                  ))}
                </svg>
                <div className="absolute right-4 top-4 rounded-lg border border-border/50 bg-background/70 p-2.5 text-right backdrop-blur-sm">
                  <p className="text-[9px] uppercase tracking-wider text-muted-foreground">Order ticket</p>
                  <p className="mt-1 font-number text-sm font-bold text-primary">BUY · 0.10</p>
                  <p className="font-number text-[10px] text-muted-foreground">SL −$120 · TP +$240</p>
                </div>
              </div>
              <p className="border-t border-border/40 px-4 py-2.5 text-[11px] text-muted-foreground">
                A quick look at this section — the full surface ships free with your account.
              </p>
            </div>
          </div>

          {/* ---- 04-06 — journal / prop firm / rewards (P238 Part B) ---- */}
          <PlatformSections reduced={reduced} />

          {/* ---- 07 — FINAL CTA (P238 owner spec) ---- */}
          <div className="mt-16 text-center">
            <h2 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">
              Ready when you are.
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
              Open a free account and start on the terminal in minutes — keep the discipline, we keep the score.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Button size="lg" className="authc-btn rounded-full px-6 font-semibold" onClick={() => gotoMode("signup")}>
                Start Trading <ArrowRight className="ml-1.5 h-4 w-4" />
              </Button>
              <Button size="lg" variant="ghost" className="rounded-full border border-border/60 bg-background/40 px-6 font-medium backdrop-blur-md" onClick={() => gotoMode("signin")}>
                Log In
              </Button>
            </div>
          </div>

          ''')

open(P, "w").write(s)
print("revert OK —", len(s.split(chr(10))), "lines")
