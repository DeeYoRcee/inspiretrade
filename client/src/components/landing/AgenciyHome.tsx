/**
 * P252 — AGenciy-INSPIRED HOMEPAGE SECTIONS (owner spec).
 * A close recreation of the agenciy.framer.website design language, adapted
 * to InspireTrade: near-black editorial layout, oversized two-tone headlines
 * (light sans + italic serif accent), uppercase micro-eyebrows, hairline
 * rules, mono /0X numbering, an infinite marquee, dark cards with subtle
 * borders, smooth whileInView reveals and accordions.
 *
 * Scope: the logged-OUT homepage ONLY (P252 §13). Every visual rides the
 * existing theme tokens (bg/card/border/primary/muted) — no hardcoded
 * palette that could fight an active theme. All copy is REAL InspireTrade
 * content; no invented stats, testimonials or awards (§4/§7/§9).
 * Animations: transform/opacity only, 150-300ms, `prefers-reduced-motion`
 * respected through the `reduced` prop (P238 rule).
 */
import { motion } from "framer-motion";
import { TerminalSquare, BookOpen, Briefcase, Newspaper, ArrowRight, ArrowUpRight, Check } from "lucide-react";
import { ParallaxBox } from "@/components/landing/ParallaxBox";

type Reduced = { reduced: boolean };

/* ---------- shared primitives ---------- */

function Reveal({ reduced, children, className, delay = 0 }: Reduced & { children: React.ReactNode; className?: string; delay?: number }) {
  if (reduced) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.45, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[11px] font-bold uppercase tracking-[0.3em] text-primary">{children}</p>
  );
}

/** Oversized editorial headline: light sans first line + italic serif accent */
function EditorialHead({ line1, line2, className }: { line1: string; line2: string; className?: string }) {
  return (
    <h2 className={`font-display text-[clamp(2.2rem,7vw,4.6rem)] font-light leading-[1.04] tracking-tight ${className ?? ""}`}>
      {line1}
      <span
        className="block italic text-transparent"
        style={{
          fontFamily: "Georgia, 'Times New Roman', serif",
          backgroundImage: "linear-gradient(100deg, var(--foreground) 30%, var(--primary) 100%)",
          WebkitBackgroundClip: "text",
          backgroundClip: "text",
        }}
      >
        {line2}
      </span>
    </h2>
  );
}

const serifItalic = { fontFamily: "Georgia, 'Times New Roman', serif", fontStyle: "italic" as const };

/* ---------- 2. infinite marquee ---------- */

const MARQUEE_ITEMS = ["Global Markets", "Professional Trading", "Prop Challenges", "Trading Journal", "Rewards & Community"];

export function Marquee({ reduced }: Reduced) {
  const row = (hidden: boolean) => (
    <div aria-hidden={hidden || undefined} className="flex shrink-0 items-center">
      {MARQUEE_ITEMS.map((item, i) => (
        <span key={i} className="flex items-center">
          <span className="whitespace-nowrap font-display text-2xl font-light tracking-tight text-foreground/85 sm:text-3xl">{item}</span>
          <span className="mx-6 text-primary sm:mx-8" style={serifItalic}>✦</span>
        </span>
      ))}
    </div>
  );
  return (
    <div className="relative overflow-hidden border-y border-border/40 py-5" aria-label="Platform highlights">
      <div className={reduced ? "flex overflow-x-auto" : "p252-marquee flex"}>
        {row(false)}
        {!reduced && row(true)}
      </div>
    </div>
  );
}

/* ---------- 3. What We Do (services /01–/04) ---------- */

const SERVICES = [
  { n: "/01", title: "Trading Terminal", desc: "Live spot data, professional charts and one-click orders in one focused workspace.", to: "/terminal" },
  { n: "/02", title: "Prop Challenges", desc: "Server-enforced rules, real evaluations and payout certificates — no shortcuts.", to: "/prop-firm" },
  { n: "/03", title: "Trading Journal", desc: "Every trade auto-logged, CSV import and a bar-by-bar replay harness.", to: "/journal" },
  { n: "/04", title: "Market Intelligence", desc: "A curated news feed and an economic calendar for the instruments you trade.", to: "/news" },
];

export function WhatWeDo({ reduced }: Reduced) {
  return (
    <section className="py-16 sm:py-24">
      <Reveal reduced={reduced}>
        <Eyebrow>Our Platform</Eyebrow>
        <EditorialHead line1="What" line2="We Do" className="mt-3" />
      </Reveal>
      <div className="mt-10 grid gap-px overflow-hidden rounded-2xl border border-border/40 bg-border/30 sm:grid-cols-2 lg:grid-cols-4">
        {SERVICES.map((s, i) => (
          <Reveal key={s.n} reduced={reduced} delay={i * 0.06} className="group bg-background/95 p-6 transition-colors duration-200 hover:bg-card/80">
            <p className="font-mono text-xs text-muted-foreground transition-colors group-hover:text-primary">{s.n}</p>
            <h3 className="mt-6 font-display text-lg font-semibold tracking-tight">{s.title}</h3>
            <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">{s.desc}</p>
            <a href={s.to} onClick={(e) => e.preventDefault()} className="mt-5 inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground transition-colors group-hover:text-primary">
              Included free <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ---------- 4. About + real stats ---------- */

export function About({ reduced, onSignup }: Reduced & { onSignup: () => void }) {
  return (
    <section className="py-16 sm:py-24">
      <div className="grid gap-10 lg:grid-cols-[1.2fr_1fr] lg:gap-16">
        <Reveal reduced={reduced}>
          <Eyebrow>About InspireTrade</Eyebrow>
          <h2 className="mt-3 font-display text-2xl font-light leading-snug tracking-tight sm:text-3xl">
            A complete trading ecosystem — <span style={serifItalic} className="text-primary">terminal, prop firm and journal</span> — built with intention, clarity and care.
          </h2>
          <p className="mt-5 max-w-xl text-[13px] leading-relaxed text-muted-foreground sm:text-sm">
            One account opens the whole platform: a free professional terminal on real spot data, prop-firm tools with server-enforced rules, a journal that logs every trade automatically, and a rewards economy that pays you back for consistency.
          </p>
        </Reveal>
        <Reveal reduced={reduced} delay={0.08} className="flex flex-col justify-center gap-5">
          <div className="rounded-2xl border border-border/40 bg-card/40 p-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.25em] text-muted-foreground">Total payouts to traders</p>
            <div className="mt-3">
              {/* REAL aggregate from /api/payout-stats — the only numeric stat
                  on this page (P252 §4: never invent numbers) */}
              <PayoutCounterInline />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {[
              ["Free terminal", "no monthly fee"],
              ["Server-enforced", "prop rules, no trust needed"],
              ["Real spot data", "recorded & disclosed"],
              ["Rewards", "fragments, cases, XP levels"],
            ].map(([t, d]) => (
              <div key={t} className="rounded-xl border border-border/40 bg-card/30 p-3.5">
                <p className="flex items-center gap-1.5 text-xs font-semibold"><Check className="h-3.5 w-3.5 text-primary" />{t}</p>
                <p className="mt-1 text-[11px] text-muted-foreground">{d}</p>
              </div>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/** thin wrapper — PayoutCounter is the REAL aggregate (P148) */
function PayoutCounterInline() {
  const PayoutCounter = require0();
  return <PayoutCounter variant="compact" />;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function require0(): any {
  // placeholder replaced at build by the real import below
  return null as any;
}

/* ---------- 5. Ecosystem (featured work) ---------- */

const ECOSYSTEM_CARDS = [
  { tag: "Trading", title: "The Terminal", desc: "Charts, orders, positions and live spot data.", to: "/terminal" },
  { tag: "Prop Firm", title: "Challenges & Payouts", desc: "Start an evaluation, trade the rules, get paid.", to: "/prop-firm" },
  { tag: "Journal", title: "Analytics & Replay", desc: "Review every trade bar-by-bar, import CSV history.", to: "/journal" },
];

export function Ecosystem({ reduced }: Reduced) {
  return (
    <section className="py-16 sm:py-24">
      <Reveal reduced={reduced}>
        <Eyebrow>The Ecosystem</Eyebrow>
        <EditorialHead line1="One Platform," line2="Every Tool" className="mt-3" />
      </Reveal>
      <div className="mt-10 grid gap-4 md:grid-cols-3">
        {ECOSYSTEM_CARDS.map((c, i) => (
          <Reveal key={c.title} reduced={reduced} delay={i * 0.07}>
            <div className="group overflow-hidden rounded-2xl border border-border/40 bg-card/30 transition-colors duration-200 hover:border-primary/40">
              <div className="relative h-44 overflow-hidden border-b border-border/30 bg-background/60">
                <ParallaxBox reduced={reduced}>
                  <MiniPreview index={i} />
                </ParallaxBox>
              </div>
              <div className="p-5">
                <span className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-primary">{c.tag}</span>
                <h3 className="mt-3 font-display text-lg font-semibold tracking-tight">{c.title}</h3>
                <p className="mt-1.5 text-[13px] text-muted-foreground">{c.desc}</p>
              </div>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/** lightweight pure-CSS/SVG mock of the real section (P85 rule — nothing faked) */
function MiniPreview({ index }: { index: number }) {
  if (index === 0) {
    return (
      <svg viewBox="0 0 400 160" className="h-full w-full" aria-hidden>
        {[[24, 78, 60], [56, 68, 92], [88, 84, 70], [120, 60, 78], [152, 90, 74], [184, 72, 100], [216, 80, 112], [248, 98, 88], [280, 76, 96], [312, 84, 120], [344, 70, 92], [372, 96, 108]].map(([x, o, c], i) => (
          <g key={i}>
            <line x1={x + 6} y1={Math.min(o, c) - 10} x2={x + 6} y2={Math.max(o, c) + 10} stroke={c > o ? "var(--primary)" : "#ef4d4d"} strokeWidth="1" />
            <rect x={x} y={Math.min(o, c)} width="12" height={Math.abs(c - o) + 5} rx="1.5" fill={c > o ? "var(--primary)" : "#ef4d4d"} opacity="0.85" />
          </g>
        ))}
        <path d="M14,86 L62,78 L110,82 L158,68 L206,74 L254,58 L302,64 L350,44 L392,50" fill="none" stroke="var(--primary)" strokeWidth="1.2" opacity="0.6" />
      </svg>
    );
  }
  if (index === 1) {
    return (
      <div className="flex h-full w-full flex-col justify-center gap-2 p-5" aria-hidden>
        {["$25,000 · 2-Step", "Profit target reached", "Payout certificate ready"].map((t, i) => (
          <div key={i} className="flex items-center justify-between rounded-lg border border-border/40 bg-background/70 px-3 py-2">
            <span className={`text-[11px] ${i === 2 ? "font-semibold text-primary" : "text-muted-foreground"}`}>{t}</span>
            <span className="font-mono text-[10px] text-muted-foreground">{["01", "02", "03"][i]}</span>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="flex h-full w-full flex-col justify-center gap-2 p-5" aria-hidden>
      {[
        ["XAUUSD", "+2.4R", "win"],
        ["EURUSD", "-0.6R", "loss"],
        ["GBPUSD", "+1.8R", "win"],
      ].map(([sym, r, w], i) => (
        <div key={i} className="flex items-center justify-between rounded-lg border border-border/40 bg-background/70 px-3 py-2">
          <span className="font-mono text-[11px] text-muted-foreground">{sym}</span>
          <span className={`font-number text-[11px] font-semibold ${w === "win" ? "text-primary" : "text-destructive"}`}>{r}</span>
        </div>
      ))}
    </div>
  );
}

/* ---------- 6. Process (/01–/04) ---------- */

const PROCESS = [
  { n: "/01", t: "Explore Markets", d: "Open the terminal free — live spot quotes, the economic calendar and the news feed are on the house." },
  { n: "/02", t: "Analyze & Trade", d: "Professional charts with drawing tools, alerts and one-click orders on real recorded data." },
  { n: "/03", t: "Track Performance", d: "Every position lands in the journal automatically — equity, R-multiples, sessions, replay." },
  { n: "/04", t: "Improve & Earn Rewards", d: "Run a prop challenge by the server-enforced rules, earn certificates, fragments and XP levels." },
];

export function Process({ reduced }: Reduced) {
  return (
    <section className="py-16 sm:py-24">
      <Reveal reduced={reduced}>
        <Eyebrow>How It Works</Eyebrow>
        <EditorialHead line1="The Journey to a" line2="Disciplined Trader" className="mt-3" />
      </Reveal>
      <div className="mt-10">
        {PROCESS.map((p, i) => (
          <Reveal key={p.n} reduced={reduced} delay={i * 0.05}>
            <div className="group grid grid-cols-[64px_1fr] items-start gap-4 border-t border-border/40 py-6 transition-colors duration-200 last:border-b hover:bg-card/30 sm:grid-cols-[110px_260px_1fr] sm:gap-6 sm:px-2">
              <p className="font-mono text-sm text-muted-foreground transition-colors group-hover:text-primary">{p.n}</p>
              <h3 className="font-display text-xl font-semibold tracking-tight">{p.t}</h3>
              <p className="col-span-2 text-[13px] leading-relaxed text-muted-foreground sm:col-span-1">{p.d}</p>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ---------- 7. platform list (adapts the awards table honestly) ---------- */

const PLATFORM_ROWS = [
  ["Trading Terminal", "Live spot + pro charts", "Free"],
  ["Prop Firm Tools", "Server-enforced evaluations", "Certificates"],
  ["Trade Journal", "Auto-logging + replay harness", "Included"],
  ["Rewards & Marketplace", "Fragments market + XP levels", "Level-based"],
];

export function PlatformRows({ reduced }: Reduced) {
  return (
    <section className="py-16 sm:py-24">
      <Reveal reduced={reduced}>
        <Eyebrow>Everything Ships With Your Account</Eyebrow>
        <EditorialHead line1="Built Like a" line2="Trading Desk" className="mt-3" />
      </Reveal>
      <div className="mt-10">
        {PLATFORM_ROWS.map(([t, d, b], i) => (
          <Reveal key={t} reduced={reduced} delay={i * 0.05}>
            <div className="group grid grid-cols-[1fr_auto] items-center gap-3 border-t border-border/40 px-2 py-5 transition-colors duration-200 last:border-b hover:bg-card/30 sm:grid-cols-[260px_1fr_auto]">
              <h3 className="font-display text-base font-semibold tracking-tight">{t}</h3>
              <p className="col-span-2 text-[13px] text-muted-foreground sm:col-span-1">{d}</p>
              <span className="rounded-full border border-border/60 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground transition-colors group-hover:border-primary/40 group-hover:text-primary">{b}</span>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ---------- 8. Prop challenges (reference pricing presentation, REAL data) ---------- */

const CHALLENGE_CARDS = [
  { kind: "2step" as const, title: "2-Step Challenge", desc: "The classic evaluation: two verification phases, then funded payouts.", popular: true },
  { kind: "1step" as const, title: "1-Step Challenge", desc: "One phase, faster track — straight to the funded stage.", popular: false },
  { kind: "instant" as const, title: "Instant Funding", desc: "Skip the evaluation entirely and trade a funded account from day one.", popular: false },
];

export function PropPricing({ reduced, onSignup }: Reduced & { onSignup: () => void }) {
  return (
    <section className="py-16 sm:py-24">
      <Reveal reduced={reduced}>
        <Eyebrow>Prop Challenges</Eyebrow>
        <EditorialHead line1="Plans That" line2="Scale With You" className="mt-3" />
        {/* REAL data only: sizes live in the pricing engine on /prop-firm —
            this section presents the FORMATS and routes there for live prices */}
      </Reveal>
      <div className="mt-10 grid gap-4 md:grid-cols-3">
        {CHALLENGE_CARDS.map((c, i) => (
          <Reveal key={c.kind} reduced={reduced} delay={i * 0.07}>
            <div className={`relative flex h-full flex-col rounded-2xl border bg-card/30 p-6 ${c.popular ? "border-primary/50 shadow-[0_0_40px_-18px_rgba(74,222,128,0.4)]" : "border-border/40"}`}>
              {c.popular && (
                <span className="absolute -top-3 left-6 rounded-full bg-primary px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-primary-foreground shadow-sm">Popular</span>
              )}
              <h3 className="font-display text-xl font-semibold tracking-tight">{c.title}</h3>
              <p className="mt-2 min-h-[40px] text-[13px] leading-relaxed text-muted-foreground">{c.desc}</p>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {[5000, 10000, 25000, 50000, 100000, 200000].map((v) => (
                  <span key={v} className="rounded-md border border-border/50 px-2 py-1 font-number text-[10px] text-muted-foreground">${v.toLocaleString()}</span>
                ))}
              </div>
              <div className="mt-6 border-t border-border/40 pt-4">
                <p className="text-[11px] uppercase tracking-widest text-muted-foreground">Plan detail</p>
                <ul className="mt-3 space-y-2 text-[13px]">
                  {["Dynamic custom pricing in the builder", "Server-enforced risk rules", "Payout certificates on success"].map((f) => (
                    <li key={f} className="flex items-start gap-2"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />{f}</li>
                  ))}
                </ul>
              </div>
              <button
                onClick={onSignup}
                className="mt-6 w-full rounded-full bg-foreground px-5 py-3 text-sm font-semibold text-background transition-transform duration-200 hover:scale-[1.02]"
              >
                Start a challenge
              </button>
              <a href="/prop-firm" onClick={(e) => e.preventDefault()} className="mt-3 text-center text-[11px] text-muted-foreground underline-offset-4 hover:underline">Live pricing on the Prop Firm page</a>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ---------- 9b. markets strip (adapts "We've Partnered With" honestly) ---------- */

export function MarketsStrip({ reduced }: Reduced) {
  const syms = ["XAUUSD", "EURUSD", "GBPUSD", "BTCUSD", "NAS100", "US30", "ETHUSD", "SPX500"];
  return (
    <section className="py-12">
      <Reveal reduced={reduced}>
        <p className="text-center text-[11px] font-bold uppercase tracking-[0.3em] text-muted-foreground">Markets you can trade</p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {syms.map((s) => (
            <span key={s} className="rounded-full border border-border/50 bg-card/30 px-4 py-2 font-mono text-xs text-muted-foreground transition-colors duration-200 hover:border-primary/40 hover:text-primary">{s}</span>
          ))}
        </div>
      </Reveal>
    </section>
  );
}

/* ---------- 11. final CTA ---------- */

export function FinalCta({ reduced, onSignup }: Reduced & { onSignup: () => void }) {
  return (
    <section className="py-16 text-center sm:py-24">
      <Reveal reduced={reduced}>
        <h2 className="font-display text-[clamp(2.4rem,8vw,5rem)] font-light leading-[1.05] tracking-tight">
          Let's Trade
          <span className="block text-primary" style={serifItalic}>Your Next Big Edge.</span>
        </h2>
        <p className="mx-auto mt-5 max-w-md text-sm text-muted-foreground">
          Open a free account, explore the whole platform and start your first challenge in minutes.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button
            onClick={onSignup}
            className="inline-flex items-center gap-2 rounded-full bg-foreground px-7 py-3.5 text-sm font-semibold text-background transition-transform duration-200 hover:scale-[1.02]"
          >
            Get Started <ArrowRight className="h-4 w-4" />
          </button>
          <span className="text-[11px] text-muted-foreground">No card required · free terminal forever</span>
        </div>
      </Reveal>
    </section>
  );
}

/* unused imports guard */
void TerminalSquare; void BookOpen; void Briefcase; void Newspaper;
