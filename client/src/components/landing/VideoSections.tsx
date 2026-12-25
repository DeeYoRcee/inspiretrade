/**
 * VideoSections — P251 (owner): the entry page's below-hero scroll story,
 * rebuilt to match the uploaded reference recording (Fxology-style):
 *
 *   1. "How does it work?"   — headline + silk-lit dashboard mockup + STEP 1/2/3 tabs
 *   2. "Choose one of our programs" — centered headline + one advanced-trader card
 *   3. "Who we are?"         — full-bleed black panel, liquid green ribbons,
 *                              floating glowing tickers, huge centered line
 *   4. "Start Trading"       — iridescent glass discs behind an infinite marquee
 *
 * Everything is decorative CSS/SVG (no external assets), scroll-revealed with
 * framer-motion whileInView, fully static under reduced motion. Our brand copy
 * and actions — the reference's structure, InspireTrade's words.
 */
import { useState } from "react";
import { motion } from "framer-motion";
import { ArrowUpRight, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const GRAD_WORD = "bg-gradient-to-r from-white via-[#86efac] to-[#34d97b] bg-clip-text text-transparent";

function Reveal({ children, className, delay = 0 }: { children: React.ReactNode; className?: string; delay?: number }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 26, filter: "blur(6px)" }}
      whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.7, delay, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  );
}

/* ------------------------------------------------------------------ */
/* 1 — HOW DOES IT WORK                                                */
/* ------------------------------------------------------------------ */

const STEPS = [
  { id: 1, label: "STEP 1", title: "Open an account", body: "Pick your size — from $5,000 up to $1,000,000 — and your challenge type. Custom rules set the exact price before you pay, with no hidden fees." },
  { id: 2, label: "STEP 2", title: "Pass the evaluation", body: "Reach the profit target while respecting the drawdown and daily-loss rules. No time limit — trade at your own pace, on your own schedule." },
  { id: 3, label: "STEP 3", title: "Get funded", body: "Trade a funded account and withdraw your share — up to 80% profit split, with fast payouts straight from the dashboard." },
] as const;

function HowItWorks(): JSX.Element {
  const [step, setStep] = useState(1);
  const active = STEPS.find((s) => s.id === step)!;
  return (
    <div className="mx-auto max-w-6xl">
      <Reveal className="text-center">
        <h2 className="font-display text-3xl font-light leading-tight tracking-tight sm:text-5xl">
          How does it <span className={GRAD_WORD}>work?</span>
        </h2>
        <p className="mt-3 text-sm text-white/55">Your pathway to professional trading</p>
      </Reveal>

      {/* silk-lit dashboard mockup — pure CSS: layered green waves under a dark panel */}
      <Reveal delay={0.08} className="relative mt-10">
        <div aria-hidden className="pointer-events-none absolute -inset-8 overflow-hidden rounded-[2rem]">
          <div className="absolute left-[-10%] top-[12%] h-[70%] w-[55%] rotate-[-8deg] rounded-full opacity-70 blur-2xl" style={{ background: "radial-gradient(ellipse at 40% 50%, rgba(18,51,24,0.95), rgba(46,204,113,0.35) 55%, transparent 75%)" }} />
          <div className="absolute right-[-6%] top-[30%] h-[62%] w-[52%] rotate-[10deg] rounded-full opacity-60 blur-2xl" style={{ background: "radial-gradient(ellipse at 60% 45%, rgba(24,74,32,0.9), rgba(52,217,123,0.28) 55%, transparent 78%)" }} />
        </div>
        <div className="relative overflow-hidden rounded-2xl border border-white/8 bg-[#0b0f0b]/90 shadow-[0_30px_80px_-30px_rgba(0,0,0,0.9)]">
          <div className="grid gap-4 p-5 sm:grid-cols-[1fr_auto] sm:p-7">
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 font-number text-[10px] tracking-[0.18em] text-white/50">DASHBOARD</span>
              <p className="mt-4 font-number text-4xl font-bold tracking-tight text-white sm:text-5xl">$38,650<span className="text-[#34d97b]">.45</span></p>
              <p className="mt-1 text-[11px] text-white/40">Payout requested · 12 Dec — processed in 6h</p>
              <div className="mt-5 flex items-end gap-1" aria-hidden>
                {[9, 14, 11, 18, 13, 22, 17, 26, 21, 30, 25, 34].map((h, i) => (
                  <span key={i} className={cn("w-1.5 rounded-sm sm:w-2", i % 3 === 2 ? "bg-[#ef4d4d]/70" : "bg-[#34d97b]/80")} style={{ height: `${h + 6}px` }} />
                ))}
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#101410]/90 p-4 text-right sm:w-56">
              <p className="text-[10px] uppercase tracking-[0.16em] text-white/40">Profit split</p>
              <p className="mt-1 font-number text-3xl font-bold text-[#34d97b]">80%</p>
              <p className="mt-3 text-[10px] uppercase tracking-[0.16em] text-white/40">No time limit</p>
              <p className="mt-1 font-number text-3xl font-bold text-white">∞</p>
            </div>
          </div>
        </div>
      </Reveal>

      {/* STEP 1/2/3 tabs */}
      <Reveal delay={0.1} className="mt-10 text-center">
        <div className="mx-auto flex max-w-md items-stretch justify-between gap-2">
          {STEPS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStep(s.id)}
              aria-pressed={step === s.id}
              className={cn(
                "flex-1 pb-2 text-[11px] font-semibold uppercase tracking-[0.22em] transition-colors",
                step === s.id ? "border-b-2 border-[#34d97b] text-white" : "border-b border-white/10 text-white/35 hover:text-white/60",
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
        <motion.div key={active.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} className="mx-auto mt-6 max-w-2xl">
          <h3 className="text-lg font-medium text-white">
            {active.title.split(" ")[0]} <span className="text-[#34d97b]">{active.title.split(" ").slice(1).join(" ")}</span>
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-white/55">{active.body}</p>
        </motion.div>
      </Reveal>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 2 — PROGRAMS                                                        */
/* ------------------------------------------------------------------ */

function Programs({ onCta }: { onCta: () => void }): JSX.Element {
  return (
    <div className="mx-auto max-w-6xl">
      <Reveal className="text-center">
        <h2 className="font-display text-3xl font-light leading-tight tracking-tight sm:text-5xl">
          Choose one of our <span className={GRAD_WORD}>programs</span>
        </h2>
        <p className="mt-3 text-sm text-white/55">What is your experience and what do you prefer?</p>
      </Reveal>
      <Reveal delay={0.08} className="relative mx-auto mt-10 max-w-3xl">
        <div aria-hidden className="pointer-events-none absolute -top-10 left-1/2 h-40 w-[120%] -translate-x-1/2" style={{ background: "radial-gradient(ellipse 60% 60% at 50% 20%, rgba(74,222,128,0.14), transparent 70%)" }} />
        <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#0d110d]/90 p-6 sm:p-8">
          {/* ghost numeral + circuit lines */}
          <span aria-hidden className="pointer-events-none absolute -right-4 -top-10 select-none font-number text-[10rem] font-black leading-none text-white/[0.05]">2</span>
          <svg aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-24 w-full opacity-30" viewBox="0 0 400 96" fill="none">
            <path d="M0 80 L60 80 L80 60 L150 60 L170 78 L260 78 L280 58 L400 58" stroke="#34d97b" strokeWidth="1" />
            <circle cx="80" cy="60" r="2.2" fill="#34d97b" /><circle cx="280" cy="58" r="2.2" fill="#34d97b" />
            <path d="M0 92 L110 92 L130 74 L220 74" stroke="#1d7a44" strokeWidth="1" />
          </svg>
          <p className="text-[11px] tracking-wide text-[#86efac]">✦ ✦ ✦ For more advanced traders.</p>
          <h3 className="mt-3 font-display text-4xl font-semibold tracking-tight text-white sm:text-5xl">Inspire 2</h3>
          <p className="mt-2 max-w-md text-sm text-white/55">The custom two-phase trading program — $5K to $1M accounts, your rules, up to 80% profit split.</p>
          <Button
            className="mt-6 rounded-full bg-white px-5 font-semibold text-black transition-transform hover:scale-[1.02]"
            onClick={onCta}
          >
            LEARN MORE <ArrowUpRight className="ml-1 h-4 w-4" />
          </Button>
        </div>
      </Reveal>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 3 — WHO WE ARE                                                      */
/* ------------------------------------------------------------------ */

const TICKERS = ["-59,1", "70,5", "77,5", "13,6", "-58,1", "7800", "-2,9", "7800", "+41,2", "-6,7"];

function WhoWeAre(): JSX.Element {
  return (
    <Reveal className="relative my-4 overflow-hidden rounded-none border-y border-white/5 bg-black py-24 sm:py-32">
      {/* liquid chrome-green ribbons (layered blurred gradients) */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute left-[-15%] top-[8%] h-[42%] w-[80%] rotate-[-12deg] rounded-full opacity-70 blur-xl" style={{ background: "linear-gradient(100deg, transparent 0%, #0e2f16 30%, #2ecc71 50%, #123318 70%, transparent 100%)" }} />
        <div className="absolute right-[-18%] bottom-[6%] h-[46%] w-[85%] rotate-[-9deg] rounded-full opacity-60 blur-xl" style={{ background: "linear-gradient(80deg, transparent 0%, #123318 25%, #34d97b 48%, #0e2f16 72%, transparent 100%)" }} />
        <div className="absolute left-[20%] bottom-[-10%] h-[38%] w-[60%] rotate-[6deg] rounded-full opacity-40 blur-2xl" style={{ background: "radial-gradient(ellipse, rgba(52,217,123,0.5), transparent 70%)" }} />
      </div>
      {/* glowing floating ticker values */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        {TICKERS.map((t, i) => (
          <motion.span
            key={i}
            className={cn("absolute font-number text-sm font-bold drop-shadow-[0_0_10px_rgba(52,217,123,0.6)]", t.startsWith("-") ? "text-[#e05252]/90" : "text-[#34d97b]")}
            style={{ left: `${6 + ((i * 11) % 88)}%`, top: `${12 + ((i * 23) % 72)}%`, opacity: 0.7 }}
            animate={undefined}
          >
            {t}
          </motion.span>
        ))}
      </div>
      <h2 className="relative text-center font-display text-5xl font-light tracking-tight text-white sm:text-7xl">Who we are?</h2>
      <p className="relative mx-auto mt-4 max-w-xl text-center text-sm text-white/50">A prop firm built by traders — real capital, real payouts, zero time limits.</p>
    </Reveal>
  );
}

/* ------------------------------------------------------------------ */
/* 4 — CTA MARQUEE                                                     */
/* ------------------------------------------------------------------ */

function CtaMarquee({ onCta }: { onCta: () => void }): JSX.Element {
  const line = "START TRADING ✦ ";
  return (
    <Reveal className="relative overflow-hidden bg-black py-20 sm:py-28">
      {/* iridescent glass discs */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute left-[8%] top-1/2 h-56 w-56 -translate-y-1/2 rounded-full opacity-70 blur-[1px]" style={{ background: "conic-gradient(from 210deg, #7cf7a0, #1b4fd8, #34d97b, #7cf7a0)", mask: "radial-gradient(circle, black 62%, transparent 70%)", WebkitMask: "radial-gradient(circle, black 62%, transparent 70%)" }} />
        <div className="absolute right-[10%] top-[30%] h-40 w-40 rounded-full opacity-60 blur-[1px]" style={{ background: "conic-gradient(from 30deg, #1b4fd8, #7cf7a0, #34d97b, #1b4fd8)", mask: "radial-gradient(circle, black 58%, transparent 68%)", WebkitMask: "radial-gradient(circle, black 58%, transparent 68%)" }} />
        <div className="absolute right-[28%] bottom-[6%] h-32 w-32 rounded-full opacity-50 blur-[1px]" style={{ background: "conic-gradient(from 120deg, #34d97b, #1b4fd8, #7cf7a0, #34d97b)", mask: "radial-gradient(circle, black 55%, transparent 66%)", WebkitMask: "radial-gradient(circle, black 55%, transparent 66%)" }} />
      </div>
      <a
        href="#start"
        onClick={(e) => { e.preventDefault(); onCta(); }}
        className="video-marquee relative block whitespace-nowrap font-display text-[16vw] font-semibold leading-none tracking-tight text-white/95 sm:text-[9rem]"
        aria-label="Start trading — open an account"
      >
        <span className="video-marquee-track inline-block pr-8">{line.repeat(6)}</span>
        <span className="video-marquee-track inline-block pr-8" aria-hidden>{line.repeat(6)}</span>
      </a>
      <div className="relative mt-10 text-center">
        <Button
          className="group rounded-full bg-white px-6 py-2 text-sm font-semibold text-black shadow-[0_10px_30px_-10px_rgba(255,255,255,0.4)] transition-transform hover:scale-[1.03]"
          onClick={onCta}
        >
          Start a Challenge
          <span aria-hidden className="ml-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#4ade80] text-black transition-transform group-hover:rotate-45">
            <ArrowRight className="h-3 w-3" strokeWidth={2.5} />
          </span>
        </Button>
      </div>
    </Reveal>
  );
}

export function VideoSections({ reduced, onCta }: { reduced: boolean; onCta: () => void }): JSX.Element {
  return (
    <div
      className="video-sections bg-[#060806] text-white"
      style={reduced ? undefined : undefined}
      data-reduced={reduced ? "1" : "0"}
    >
      <style>{`
        .video-sections [data-reduced="0"] .video-marquee-track { animation: video-marquee 22s linear infinite; }
        @keyframes video-marquee { from { transform: translateX(0); } to { transform: translateX(-100%); } }
        @media (prefers-reduced-motion: reduce) { .video-marquee-track { animation: none !important; } }
      `}</style>
      <section className="px-6 py-20 sm:px-10 sm:py-24 xl:px-16"><HowItWorks /></section>
      <section className="border-t border-white/5 px-6 py-20 sm:px-10 sm:py-24 xl:px-16"><Programs onCta={onCta} /></section>
      <WhoWeAre />
      <CtaMarquee onCta={onCta} />
    </div>
  );
}
