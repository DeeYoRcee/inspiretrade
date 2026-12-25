/**
 * P238 — PART B: cinematic homepage journey (sections 04-06).
 *
 * The hero keeps its own 3D Earth (Section 01); sections 02-03 live inline
 * in AuthPage (#platform-overview features + #preview terminal). This file
 * adds the Trade Journal / Prop Firm Tools / Rewards & Marketplace chapters
 * and is mounted between the existing preview section and the final CTA.
 *
 * Rules honored here:
 *  - REAL FEATURES ONLY: every card describes a shipped InspireTrade
 *    surface (journal + CSV import + replay harness, server-enforced prop
 *    rules + payout certificates, the 7-day case cycle + fragments market +
 *    XP levels). No pricing, no statistics, no invented numbers — metric
 *    chips show labels and where the REAL numbers live (in-app).
 *  - No extra WebGL contexts: depth comes from CSS perspective/floats and
 *    animated SVG; the only canvas on the page stays the hero globe.
 *  - Scroll behavior: framer-motion whileInView reveals (fire once), never
 *    pinned; `reduced` renders everything instantly and static.
 *  - framer-motion is already a dependency; nothing new is imported lazily.
 */
import { motion } from "framer-motion";
import { BookOpen, ShieldCheck, Award, Layers, Gift, Sparkles, FileSpreadsheet, History, TrendingUp, ScrollText } from "lucide-react";
import { ParallaxBox } from "@/components/landing/ParallaxBox";

type Reduced = { reduced: boolean };

function Reveal({ reduced, children, className, delay = 0 }: Reduced & { children: React.ReactNode; className?: string; delay?: number }) {
  if (reduced) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      style={{ transformPerspective: 900 }}
      initial={{ opacity: 0, y: 26, rotateX: 8 }}
      whileInView={{ opacity: 1, y: 0, rotateX: 0 }}
      viewport={{ once: true, amount: 0.25 }}
      transition={{ duration: 0.55, delay, ease: "easeOut" }}
    >
      {children}
    </motion.div>
  );
}

function Eyebrow({ n, label }: { n: string; label: string }) {
  return (
    <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em] text-primary">
      <span className="inline-block h-px w-8 bg-primary/40" aria-hidden />
      {n} — {label}
    </p>
  );
}

/* ---------------------------------------------------------------- */
/* 04 — TRADE JOURNAL                                                  */
/* ---------------------------------------------------------------- */
/* P240 Scene 03 — decorative challenge-phase panel: phases and progress
   bars animate into place, purely visual (NO account sizes, percentages,
   pricing or results — the real numbers live in the Prop Firm page). */
function PropArt({ reduced }: Reduced) {
  return (
    <div className="relative rounded-3xl border border-border/50 bg-card/40 p-5 backdrop-blur-md">
      <div className="pointer-events-none absolute inset-0 rounded-3xl bg-[radial-gradient(ellipse_at_top_left,rgba(77,141,255,0.10),transparent_60%)]" aria-hidden />
      <div className="flex items-center justify-between text-[10px] text-muted-foreground">
        <span className="font-bold uppercase tracking-[0.18em] text-foreground/80">Challenge Phases</span>
        <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> rules enforced in code</span>
      </div>
      <div className="mt-4 space-y-3">
        {[
          { label: "Phase 1", w: "78%", d: 0.1 },
          { label: "Phase 2", w: "52%", d: 0.28 },
        ].map((row) => (
          <div key={row.label} className="flex items-center gap-3">
            <span className="w-16 shrink-0 text-[11px] font-semibold text-muted-foreground">{row.label}</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-border/60">
              <motion.div
                className="h-full rounded-full bg-gradient-to-r from-[#2f8bff] to-[#4d9fff]"
                initial={reduced ? undefined : { scaleX: 0 }}
                whileInView={reduced ? undefined : { scaleX: 1 }}
                viewport={{ once: true, amount: 0.6 }}
                transition={{ duration: 0.9, delay: row.d, ease: "easeOut" }}
                style={{ width: row.w, transformOrigin: "left" }}
              />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {["Daily drawdown", "Profit target", "Payout splits", "Rules engine"].map((chip, i) => (
          <span key={chip} className={`rounded-full border border-border/50 bg-card/60 px-3 py-1 text-[11px] text-muted-foreground it-hero-float ${i % 2 ? "it-hero-float-slow" : ""}`}>
            {chip}
          </span>
        ))}
      </div>
    </div>
  );
}

function JournalArt({ reduced }: Reduced) {
  // decorative equity curve (SVG art, NO numbers) — the real statistics
  // are computed from the user's own trades inside the Journal page
  return (
    <div className="it-hero-float-slow relative rounded-3xl border border-border/50 bg-card/40 p-5 backdrop-blur-md">
      <div className="pointer-events-none absolute inset-0 rounded-3xl bg-[radial-gradient(ellipse_at_top_right,rgba(77,141,255,0.10),transparent_60%)]" aria-hidden />
      <svg viewBox="0 0 320 140" className="h-36 w-full" aria-hidden>
        <defs>
          <linearGradient id="p238-eq" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#4d9fff" stopOpacity="0.15" />
            <stop offset="1" stopColor="#4d9fff" stopOpacity="0.55" />
          </linearGradient>
        </defs>
        {[30, 60, 90, 120].map((y) => (
          <line key={y} x1="0" x2="320" y1={y} y2={y} stroke="#7fb4ff" strokeOpacity="0.08" strokeWidth="1" />
        ))}
        <motion.path
          d="M0,118 L26,112 L48,116 L74,98 L96,102 L124,84 L148,88 L172,68 L200,74 L224,52 L252,58 L286,34 L320,26"
          fill="none" stroke="url(#p238-eq)" strokeWidth="2.4" strokeLinecap="round"
          initial={reduced ? undefined : { pathLength: 0 }}
          whileInView={reduced ? undefined : { pathLength: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 1.6, ease: "easeOut" }}
        />
        <motion.path
          d="M0,118 L26,112 L48,116 L74,98 L96,102 L124,84 L148,88 L172,68 L200,74 L224,52 L252,58 L286,34 L320,26 L320,140 L0,140"
          fill="#4d9fff" fillOpacity="0.07" stroke="none"
          initial={reduced ? undefined : { opacity: 0 }}
          whileInView={reduced ? undefined : { opacity: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 1.2, delay: 0.7 }}
        />
      </svg>
      <div className="mt-2 flex flex-wrap gap-2">
        {["Win rate", "Profit factor", "Avg R:R", "Streaks"].map((m, i) => (
          <span key={m} className={`rounded-full border border-border/50 bg-card/60 px-3 py-1 text-[11px] text-muted-foreground it-hero-float ${i % 2 ? "it-hero-float-slow" : ""}`}>
            {m}
          </span>
        ))}
      </div>
      <p className="mt-3 text-[10px] leading-relaxed text-muted-foreground">
        Real numbers are computed from your own trades inside the Journal — never shown as marketing figures.
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* 05 — PROP FIRM TOOLS                                                */
/* ---------------------------------------------------------------- */
const PROP_CARDS = [
  { icon: Layers, title: "2-Step Challenge", desc: "Clear phases from evaluation to funded — every rule enforced server-side." },
  { icon: ShieldCheck, title: "Daily & max drawdown", desc: "Risk limits checked by the trading engine itself — not by promises." },
  { icon: ScrollText, title: "Payout certificates", desc: "Completed payouts produce verifiable, shareable certificates." },
];

/* ---------------------------------------------------------------- */
/* 06 — REWARDS & MARKETPLACE                                          */
/* ---------------------------------------------------------------- */
const REWARD_CARDS = [
  { icon: Gift, title: "7-day login cycle", desc: "Claim daily rewards — Inspire cases through the week, a Gold case on day 7." },
  { icon: Sparkles, title: "Fragments marketplace", desc: "Open cases, collect fragments, trade them in the marketplace." },
  { icon: Award, title: "XP levels & titles", desc: "Earn XP for real activity and climb visible levels with unlockable titles." },
];

function CardRow({ cards, reduced }: { cards: typeof PROP_CARDS; reduced: boolean }) {
  return (
    <div className="mt-8 grid gap-3 sm:grid-cols-3">
      {cards.map(({ icon: Icon, title, desc }, i) => (
        <Reveal key={title} reduced={reduced} delay={i * 0.08}>
          <motion.div
            className="group h-full rounded-2xl border border-border/50 bg-card/40 p-4 backdrop-blur-md transition-colors duration-300 hover:border-primary/40 hover:bg-card/70 sm:p-5"
            style={{ transformPerspective: 800 }}
            whileHover={reduced ? undefined : { y: -4, rotateX: 2.5 }}
            transition={{ type: "spring", stiffness: 260, damping: 20 }}
          >
            <span className="it-hero-float flex h-9 w-9 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary shadow-[0_0_14px_rgba(22,119,255,0.25)] transition-all duration-300 group-hover:border-primary/60">
              <Icon className="h-4 w-4" />
            </span>
            <p className="mt-3 text-sm font-semibold">{title}</p>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{desc}</p>
          </motion.div>
        </Reveal>
      ))}
    </div>
  );
}

export default function PlatformSections({ reduced }: Reduced) {
  return (
    <>
      {/* ================= 04 — TRADE JOURNAL ============================ */}
      <ParallaxBox reduced={reduced} id="journal" className="mt-16 scroll-mt-24" amount={18}>
        <div>
        <div className="grid items-center gap-8 lg:grid-cols-[1fr_1.05fr]">
          <Reveal reduced={reduced}>
            <Eyebrow n="04" label="Trade Journal" />
            <h3 className="mt-3 font-display text-2xl font-semibold tracking-tight sm:text-3xl">Your edge, measured</h3>
            <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
              {[
                { icon: BookOpen, text: "Multi-account journal — every trade recorded server-side" },
                { icon: FileSpreadsheet, text: "CSV import for trades from anywhere" },
                { icon: History, text: "Replay & backtest harness to re-walk your sessions" },
                { icon: TrendingUp, text: "Win/loss statistics, streaks and per-symbol breakdowns" },
              ].map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-start gap-2">
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary/70" />
                  {text}
                </li>
              ))}
            </ul>
          </Reveal>
          <Reveal reduced={reduced} delay={0.1}>
            <JournalArt reduced={reduced} />
          </Reveal>
        </div>
        </div>
      </ParallaxBox>

      {/* ================= 05 — PROP FIRM TOOLS ========================== */}
      <ParallaxBox reduced={reduced} id="prop" className="mt-16 scroll-mt-24" amount={-14}>
        <div>
        <Reveal reduced={reduced}>
          <Eyebrow n="05" label="Prop Firm Tools" />
          <h3 className="mt-3 max-w-xl font-display text-2xl font-semibold tracking-tight sm:text-3xl">
            Prove your edge, get funded
          </h3>
          <p className="mt-2 max-w-xl text-sm text-muted-foreground">
            Challenge accounts run on the same engine as the live terminal — rules, phases and payouts all enforced in code.
          </p>
        </Reveal>
        <CardRow cards={PROP_CARDS} reduced={reduced} />
        <Reveal reduced={reduced} delay={0.1}>
          <PropArt reduced={reduced} />
        </Reveal>
        </div>
      </ParallaxBox>

      {/* ================= 06 — REWARDS & MARKETPLACE ==================== */}
      <ParallaxBox reduced={reduced} id="rewards" className="mt-16 scroll-mt-24" amount={16}>
        <div>
        <Reveal reduced={reduced}>
          <Eyebrow n="06" label="Rewards & Marketplace" />
          <h3 className="mt-3 max-w-xl font-display text-2xl font-semibold tracking-tight sm:text-3xl">
            Rewards that compound
          </h3>
          <p className="mt-2 max-w-xl text-sm text-muted-foreground">
            Showing up pays: streaks, cases, fragments and levels — all server-authoritative, none of it manual.
          </p>
        </Reveal>
        <CardRow cards={REWARD_CARDS} reduced={reduced} />
        </div>
      </ParallaxBox>
    </>
  );
}
