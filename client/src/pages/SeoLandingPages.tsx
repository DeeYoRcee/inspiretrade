/**
 * P82-A — SEO landing pages for the six keyword clusters. Every page follows
 * the same rules as the P74 pair: REAL features only (verified against the
 * live product), one H1, honest conditions (rewards need Level 30 or nine
 * fragments; challenge accounts are paid from wallet balance; payouts are
 * operator-reviewed), FAQ + JSON-LD, internal links and a signup CTA.
 *
 * Pages (route + cluster):
 *   /free-prop-account            — Cluster 1 hub
 *   /how-to-get-a-free-prop-account — Cluster 1 guide
 *   /trading-rewards              — Cluster 2 (XP, cases, rewards)
 *   /free-funded-account          — Cluster 2/3
 *   /funded-trading-account       — Cluster 3
 *   /free-forex-trading-terminal  — Cluster 4 (forex-focused variant)
 *   /xauusd-trading-chart         — Cluster 4 (gold)
 *   /free-trading-journal-stats   — Cluster 5 (stats tracker variant)
 *   /forex-trading-journal        — Cluster 5
 *   /prop-firm-challenges         — Cluster 6 hub
 *   /two-step-prop-challenge      — Cluster 6 (2-Step rules)
 *   /instant-funding              — Cluster 6 (Instant accounts)
 */
import { Link } from "wouter";
import { CandlestickChart, BookOpen, ArrowRight, CheckCircle2, ShieldCheck, Smartphone, Activity, Target, Flame, Gift, Trophy } from "lucide-react";
import { LandingShell, Feature, H2, type FaqItem } from "@/pages/FreeLandingPages";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-10">
      <H2>{title}</H2>
      <div className="mt-3 space-y-3 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </section>
  );
}

function Bullets({ items }: { items: React.ReactNode[] }) {
  return (
    <ul className="mt-4 space-y-2.5">
      {items.map((it, i) => <Feature key={i}>{it}</Feature>)}
    </ul>
  );
}

function InternalLinks({ links }: { links: { href: string; label: string }[] }) {
  return (
    <ul className="mt-2 space-y-1.5">
      {links.map((l) => (
        <li key={l.href}><Link className="text-[#3390ec] hover:underline" href={l.href}>{l.label}</Link></li>
      ))}
      <li><Link className="text-[#3390ec] hover:underline" href="/">InspireTrade home — everything about trading in one place</Link></li>
    </ul>
  );
}

const PRICE_NOTE = "Challenge pricing (2026-11): 2-Step $20 / $40 / $100 / $189 / $350 / $650 for $5k–$200k; 1-Step $40–$1,000; Instant funding $109 / $199 / $439 / $859 / $1,489 / $2,899. Optional rule changes (target, drawdowns, split) and the keep-account-after-payout option move the price from these bases.";

// ---------------------------------------------------------------------------
// Cluster 1 — /free-prop-account
// ---------------------------------------------------------------------------
const FREE_PROP_FAQ: FaqItem[] = [
  { q: "How do I get a free prop account on InspireTrade?", a: "Two free paths exist. Reach Level 30 in the XP system and a free $5,000 2-Step account is granted automatically. Or open Inspire, Gold or Trading cases with the fragments you earn and combine nine matching fragments — that grants that case's account ($5,000, $10,000 or $25,000) instantly." },
  { q: "What rules does the free account have?", a: "The granted accounts are 2-Step challenges with the standard ruleset: 10% profit target, 6% maximum drawdown, 3% maximum daily loss and an 80% profit split. They burn after their payout — the account closes once your first payout is settled." },
  { q: "Is the free account really tradeable?", a: "Yes. It appears in the same Prop Firm section as purchased accounts, executes on the same server-side engine with the same rule checks, and its trades sync into your journal automatically." },
  { q: "Do I have to pay anything?", a: "No. The reward accounts are free — they are granted by the level system and by fragment assembly. Paid challenge accounts exist too, from $20 for a $5,000 2-Step, but they are optional." },
  { q: "Are payouts guaranteed?", a: "No. You must pass the challenge rules first, and every payout is reviewed and paid by the operator manually. Trading involves risk and there is no guarantee of profit." },
];

export function FreePropAccountLanding() {
  return (
    <LandingShell
      path="/free-prop-account"
      title="Free Prop Firm Account — Earn One by Level 30 or Case Fragments | InspireTrade"
      description="How a free prop firm account works on InspireTrade: reach Level 30 for a free $5,000 2-Step account, or combine nine case fragments for a $5k/$10k/$25k account — real rules, honest conditions."
      appName="InspireTrade Prop Firm"
      crossLink={{ href: "/how-to-get-a-free-prop-account", label: "How to get a free prop account — step by step" }}
      faq={FREE_PROP_FAQ}
    >
      <p className="text-sm font-semibold uppercase tracking-wider text-primary">Free prop firm accounts</p>
      <h1 className="mt-2 font-display text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">A free prop firm account you actually earn</h1>
      <p className="mt-4 text-base leading-relaxed text-muted-foreground">
        InspireTrade grants real, tradeable prop accounts for free through two systems that run inside the platform. There is no lottery and no waiting list: the Level 30 reward is automatic, and fragment assembly is a deterministic trade — nine fragments of one case for that case's account.
      </p>

      <Section title="Path 1 — the Level 30 reward">
        <p>Every action on the platform earns XP: the daily reward claim, opening cases, referrals and challenge activity. The level curve is public on the Levels page. When you reach Level 30, one free $5,000 2-Step account is added to your Prop Firm list automatically — no application, no payment.</p>
        <Bullets items={[
          <>Standard ruleset: <b>10% profit target, 6% max drawdown, 3% max daily loss, 80% profit split</b>.</>,
          <>It burns after payout — the account ends once your first payout is settled, exactly like the paid burn option.</>,
          <>The grant is one-time and marked in your account history, so it cannot be farmed by re-levelling.</>,
        ]} />
      </Section>

      <Section title="Path 2 — nine fragments from the cases">
        <p>Case openings drop collectible fragments. Nine different fragments of one case combine into an account of that case's size — instantly, without review:</p>
        <Bullets items={[
          <><b>Inspire Case</b> — nine fragments → a $5,000 2-Step account.</>,
          <><b>Gold Case</b> — nine fragments → a $10,000 2-Step account.</>,
          <><b>Trading Case</b> — nine fragments → a $25,000 2-Step account (also the day-7 VIP daily reward).</>,
        ]} />
        <p>All three assemble into the same standard ruleset and burn after payout. The combination is atomic — the fragments are burned, the account appears, and the reference is yours to keep.</p>
      </Section>

      <Section title="What happens after you pass">
        <p>Pass the profit target while respecting the drawdown limits and your account becomes eligible for a payout of its profit split. Payouts are reviewed and settled by the operator manually — nothing pays automatically, and because these reward accounts burn after payout, the account closes after the first settlement.</p>
      </Section>

      <Section title="Paid challenges, for comparison">
        <p>If you don't want to wait for the level curve or collect fragments, challenge accounts are available from your wallet balance — {PRICE_NOTE}</p>
      </Section>

      <section className="mt-10 grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-border/50 bg-card/40 p-4"><Gift className="h-5 w-5 text-primary" /><p className="mt-2 text-sm font-medium">Level 30 → free $5k account</p></div>
        <div className="rounded-2xl border border-border/50 bg-card/40 p-4"><Target className="h-5 w-5 text-primary" /><p className="mt-2 text-sm font-medium">10% target · 6% max DD · 3% daily</p></div>
        <div className="rounded-2xl border border-border/50 bg-card/40 p-4"><ShieldCheck className="h-5 w-5 text-primary" /><p className="mt-2 text-sm font-medium">80% split, operator-reviewed payouts</p></div>
      </section>
    </LandingShell>
  );
}

// ---------------------------------------------------------------------------
// Cluster 1 guide — /how-to-get-a-free-prop-account
// ---------------------------------------------------------------------------
const HOWTO_FAQ: FaqItem[] = [
  { q: "How long does it take to reach Level 30?", a: "It depends on your daily activity. The daily reward claim is the steady XP source (with streak bonuses), and cases, referrals and challenge milestones add more. Active users climb several levels a week — the Levels page shows your exact progress bar and what each level grants." },
  { q: "Which fragments do I need?", a: "Nine different fragment types of ONE case: fragments 1 through 9 of the Inspire, Gold or Trading case. Duplicates of the same fragment don't count — the combination burns exactly one of each." },
  { q: "Can I hold both a reward account and a paid account?", a: "Yes. Accounts are independent — each has its own balance, rules and progress, and every trade belongs to exactly one account." },
  { q: "What stops me from farming free accounts?", a: "The Level 30 grant is one-time per account, and fragment assembly consumes real drops you earned. Both paths are audited on the server." },
];

export function HowToFreePropLanding() {
  return (
    <LandingShell
      path="/how-to-get-a-free-prop-account"
      title="How to Get a Free Prop Account — Level 30 Reward & Fragment Guide | InspireTrade"
      description="A step-by-step guide: earn XP, reach Level 30 for a free $5,000 2-Step prop account, or collect nine case fragments and combine them — with the exact rules and honest conditions."
      appName="InspireTrade Prop Firm"
      crossLink={{ href: "/free-prop-account", label: "Free prop account — how the reward system works" }}
      faq={HOWTO_FAQ}
    >
      <p className="text-sm font-semibold uppercase tracking-wider text-primary">Step-by-step</p>
      <h1 className="mt-2 font-display text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">How to get a free prop account</h1>
      <p className="mt-4 text-base leading-relaxed text-muted-foreground">
        Two working paths, both free. Here is exactly how each one works — no vague promises, the same rules the platform enforces server-side.
      </p>

      <Section title="Step 1 — create a free account">
        <p>Registration takes a minute and needs no card. You land on a dashboard with a demo trading account, the journal and the rewards page — all free.</p>
      </Section>

      <Section title="Step 2 — earn XP every day">
        <Bullets items={[
          <>Claim the <b>daily reward</b> — a fixed XP amount plus a case that follows a 7-day cycle.</>,
          <>Open <b>cases</b> you receive — every opening drops fragments and grants XP.</>,
          <>Invite traders with your <b>referral link</b> — referral milestones pay XP and cases.</>,
          <>Trade on challenges — verified challenge activity grants XP.</>,
        ]} />
      </Section>

      <Section title="Step 3 — reach Level 30">
        <p>At Level 30 the platform grants one free $5,000 2-Step account (10% target, 6% max drawdown, 3% max daily loss, 80% split, burns after payout). You don't apply for it — it appears in your Prop Firm list with the reward reference.</p>
      </Section>

      <Section title="Alternative — the fragment puzzle">
        <p>Prefer collecting over levelling? Each case drops nine fragment types (common → mythic). Collect one of each of a case and press Combine: the fragments burn and the account is granted instantly — $5,000 for Inspire, $10,000 for Gold, $25,000 for the Trading Case. The Trading Case is also the day-7 VIP daily reward, so the biggest puzzle pieces arrive through the VIP reward track.</p>
      </Section>

      <Section title="Step 4 — trade the account">
        <p>Open the terminal, select the challenge account and trade. Every fill is server-executed, drawdown and daily-loss checks run on every tick, and your closed prop trades sync into the journal automatically so your statistics stay honest.</p>
      </Section>

      <section className="mt-10 grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-border/50 bg-card/40 p-4"><Flame className="h-5 w-5 text-primary" /><p className="mt-2 text-sm font-medium">Daily XP keeps the streak alive</p></div>
        <div className="rounded-2xl border border-border/50 bg-card/40 p-4"><Trophy className="h-5 w-5 text-primary" /><p className="mt-2 text-sm font-medium">Level 30 = one free $5k account</p></div>
        <div className="rounded-2xl border border-border/50 bg-card/40 p-4"><CandlestickChart className="h-5 w-5 text-primary" /><p className="mt-2 text-sm font-medium">Server-side execution, real rules</p></div>
      </section>
    </LandingShell>
  );
}

// ---------------------------------------------------------------------------
// Cluster 2 — /trading-rewards
// ---------------------------------------------------------------------------
const REWARDS_FAQ: FaqItem[] = [
  { q: "What rewards can I earn on InspireTrade?", a: "Daily reward claims with a 7-day case cycle, XP levels with case bundles and level titles, referral milestones, VIP reward-track cases, and account grants at Level 30 and through fragment combination." },
  { q: "Is the reward system free?", a: "Yes — the daily rewards, XP, levels, cases and referral milestones are part of the free plan. Premium (optional) adds a separate 7-day VIP reward track with bigger cases." },
  { q: "What is the 7-day case cycle?", a: "Your daily claim follows a repeating 7-day pattern: most days drop Inspire Cases, later days drop Gold Cases, and the exact schedule is shown on the Rewards page before you claim." },
  { q: "Do rewards expire?", a: "The daily streak resets if you skip days, and the case cycle restarts — but everything already granted (cases, fragments, XP, accounts) stays yours." },
];

export function TradingRewardsLanding() {
  return (
    <LandingShell
      path="/trading-rewards"
      title="Trading Rewards — Earn Cases, XP Levels & Prop Accounts | InspireTrade"
      description="Earn free trading rewards: a 7-day daily case cycle, XP levels with titles, referral milestones and free prop accounts at Level 30 or via fragment combination — honest conditions, no fake promises."
      appName="InspireTrade Rewards"
      crossLink={{ href: "/free-prop-account", label: "Free prop accounts — the Level 30 and fragment paths" }}
      faq={REWARDS_FAQ}
    >
      <p className="text-sm font-semibold uppercase tracking-wider text-primary">Rewards system</p>
      <h1 className="mt-2 font-display text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">Earn trading rewards every day</h1>
      <p className="mt-4 text-base leading-relaxed text-muted-foreground">
        InspireTrade's reward loop is simple: show up, claim, collect, combine. Every claim feeds XP and cases; every case feeds fragments; nine fragments feed a prop account. Everything below runs on the free plan.
      </p>

      <Section title="The daily reward — a 7-day case cycle">
        <p>Claim once a day to keep the streak. The cycle alternates Inspire Cases with Gold Cases; a skipped day resets the streak and the cycle restarts. VIP members run a second, richer track in parallel — its day 7 drops the $25,000 Trading Case.</p>
      </Section>

      <Section title="XP levels — titles, frames and account grants">
        <p>XP comes from daily claims, case openings, referrals and verified challenge activity. Levels unlock case bundles, profile titles and frames — and Level 30 grants a free $5,000 2-Step prop account. The Levels page shows the whole schedule openly.</p>
      </Section>

      <Section title="Referrals — milestones that pay">
        <p>Your referral link tracks invited traders; milestones along the way grant XP, cases and coins. The wallet page shows every milestone and its status.</p>
      </Section>

      <Section title="What rewards are NOT">
        <p>Rewards are platform perks, not cash payouts. Coins are platform balance for cases, marketplace items and challenge purchases; prop-account payouts only ever come from passing a challenge's rules and being settled by the operator. No guaranteed income — anywhere, in any form.</p>
      </Section>
    </LandingShell>
  );
}

// ---------------------------------------------------------------------------
// Cluster 2/3 — /free-funded-account
// ---------------------------------------------------------------------------
const FUNDED_FAQ: FaqItem[] = [
  { q: "Does InspireTrade give free funded accounts?", a: "It grants free CHALLENGE accounts — a $5,000 2-Step at Level 30 and accounts from fragment assembly ($5k/$10k/$25k). They carry real rules and an 80% split; a payout follows only after passing the rules and an operator review. It is not an instant cash grant and not a guarantee." },
  { q: "What is the profit split?", a: "The standard ruleset pays an 80% split to the trader. The split (and target/drawdown rules) can be customized on paid accounts through the builder, which also moves the price." },
  { q: "How are payouts paid?", a: "By the operator, manually, after the account passes evaluation. Nothing is automatic, and reward accounts burn after their first payout." },
  { q: "Can I try the platform without any challenge?", a: "Yes — every new account gets a free demo account with the full terminal, and the journal and rewards systems are free." },
];

export function FreeFundedAccountLanding() {
  return (
    <LandingShell
      path="/free-funded-account"
      title="Free Funded Trading Account — How the Reward Path Works | InspireTrade"
      description="Free funded-style accounts on InspireTrade: earn a $5,000 2-Step at Level 30 or build one from case fragments — standard 10%/6%/3% rules, 80% split, operator-reviewed payouts. Honest conditions."
      appName="InspireTrade Prop Firm"
      crossLink={{ href: "/funded-trading-account", label: "Funded trading accounts — rules, split and payouts" }}
      faq={FUNDED_FAQ}
    >
      <p className="text-sm font-semibold uppercase tracking-wider text-primary">Funded-style rewards</p>
      <h1 className="mt-2 font-display text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">A free funded account, earned — not given</h1>
      <p className="mt-4 text-base leading-relaxed text-muted-foreground">
        "Free funded account" usually means one of two things: a marketing hook that never pays, or a challenge you earn and then trade under real rules. InspireTrade is the second kind — and this page explains the difference honestly.
      </p>

      <Section title="What you can get for free">
        <Bullets items={[
          <>A <b>free demo account</b> on signup — full terminal, no limits on charts or tools.</>,
          <>A <b>free $5,000 2-Step challenge</b> at Level 30 (10% target, 6% max DD, 3% daily, 80% split, burns after payout).</>,
          <>Challenge accounts from <b>fragment assembly</b>: $5,000 / $10,000 / $25,000 by combining nine fragments of the matching case.</>,
        ]} />
      </Section>

      <Section title={String.fromCharCode(8220)+"funded"+String.fromCharCode(8221)+" — what it means here"}>
        <p>Passing the challenge rules makes the account eligible for a payout of its profit at the split. Payouts are reviewed and settled manually by the operator — deliberately, so that rule violations, duplicate closes or fraudulent fills can never mint money. There is no guarantee you pass, and trading always carries risk.</p>
      </Section>

      <Section title="If you want a bigger account sooner">
        <p>Paid challenge accounts run from your wallet balance: {PRICE_NOTE}</p>
      </Section>
    </LandingShell>
  );
}

// ---------------------------------------------------------------------------
// Cluster 3 — /funded-trading-account
// ---------------------------------------------------------------------------
const FUNDED2_FAQ: FaqItem[] = [
  { q: "How does a funded trading account work on InspireTrade?", a: "You trade a challenge account with a profit target and drawdown limits enforced on the server at execution time. Pass the target while respecting the limits and the account becomes payout-eligible; the operator settles the payout of your profit at the split." },
  { q: "What happens if I hit the max drawdown?", a: "The engine evaluates every tick — breaching the 6% maximum drawdown or the 3% daily loss fails the account immediately and honestly. No hidden extensions, no surprise resets sold later." },
  { q: "Can I reset a failed account?", a: "Failed accounts stay in your list with their full history. Starting again means a new account — free paths (Level 30, fragments) or a paid purchase." },
  { q: "Is my trading data verified?", a: "Every fill, balance and metric is server-authoritative. Nothing you see on a profile or leaderboard can be typed in by a user — the same feed powers the public profile and the rankings." },
];

export function FundedTradingAccountLanding() {
  return (
    <LandingShell
      path="/funded-trading-account"
      title="Funded Trading Account — Rules, Profit Split & Payouts | InspireTrade"
      description="Funded trading on InspireTrade: 1-Step, 2-Step and Instant accounts from $20, server-enforced drawdown rules, an 80% standard split and operator-reviewed payouts — with the whole mechanics explained."
      appName="InspireTrade Prop Firm"
      crossLink={{ href: "/prop-firm-challenges", label: "Prop firm challenges — every format compared" }}
      faq={FUNDED2_FAQ}
    >
      <p className="text-sm font-semibold uppercase tracking-wider text-primary">Funded mechanics</p>
      <h1 className="mt-2 font-display text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">How a funded trading account works here</h1>
      <p className="mt-4 text-base leading-relaxed text-muted-foreground">
        A funded account is a challenge account that passed its evaluation. This page explains the whole lifecycle on InspireTrade — evaluation, rules, split and payout — the way the engine actually enforces it.
      </p>

      <Section title="1. Get an account">
        <p>Three sources: buy one from your wallet balance ({PRICE_NOTE}), earn the Level 30 free $5,000 account, or combine nine case fragments. Every account is independent, with its own balance, rules and history.</p>
      </Section>

      <Section title="2. Pass the evaluation">
        <p>Standard 2-Step rules: 10% profit target, 6% maximum drawdown, 3% maximum daily loss. The drawdown and daily-loss checks run on every tick — they cannot be argued with after the fact, which is exactly the point. 1-Step and Instant formats use their own rule sets shown before you buy.</p>
      </Section>

      <Section title="3. Payout">
        <p>Payout eligibility is computed from the same server records the dashboard shows. Settlement is manual and operator-reviewed; the profit split defaults to 80% to the trader. Nothing pays automatically and nothing is guaranteed — a prop account is a performance contract, not an entitlement.</p>
      </Section>

      <Section title="4. Keep or burn">
        <p>Paid accounts offer a keep-after-payout option (+25% of the base price at purchase). Reward accounts always burn after their first payout — that is the cost of the free path, stated upfront.</p>
      </Section>

      <section className="mt-10 grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-border/50 bg-card/40 p-4"><Activity className="h-5 w-5 text-primary" /><p className="mt-2 text-sm font-medium">Server-side tick checks</p></div>
        <div className="rounded-2xl border border-border/50 bg-card/40 p-4"><ShieldCheck className="h-5 w-5 text-primary" /><p className="mt-2 text-sm font-medium">80% standard split</p></div>
        <div className="rounded-2xl border border-border/50 bg-card/40 p-4"><Trophy className="h-5 w-5 text-primary" /><p className="mt-2 text-sm font-medium">Verified leaderboard results</p></div>
      </section>
    </LandingShell>
  );
}

// ---------------------------------------------------------------------------
// Cluster 4 — /free-forex-trading-terminal
// ---------------------------------------------------------------------------
const FOREX_TERM_FAQ: FaqItem[] = [
  { q: "Is the forex trading terminal free?", a: "Yes. Charts, drawing tools, workspaces, alerts, the economic calendar and the journal are all free — Premium only adds community perks." },
  { q: "Which forex pairs are covered?", a: "The majors and popular minors, plus Spot Gold and Spot Silver with a self-recorded 1-second quote engine, crypto from Binance and stock indices. Each provider's delay is shown honestly on the chart's status badge." },
  { q: "Do I need a broker connection?", a: "No. The terminal is for charting, analysis, journaling and challenge trading inside InspireTrade — no broker account or API keys are required." },
  { q: "Does it work on a phone?", a: "Yes. The terminal is touch-first: pinch zoom, touch drawing, and controls sized for phones as well as desktop." },
];

export function FreeForexTerminalLanding() {
  return (
    <LandingShell
      path="/free-forex-trading-terminal"
      title="Free Forex Trading Terminal — Live Charts, Tools & Alerts | InspireTrade"
      description="A free forex trading terminal in the browser: live majors, gold and silver, drawing tools, multi-chart workspaces, alerts, replay and an economic calendar — no broker connection needed."
      appName="InspireTrade Trading Terminal"
      crossLink={{ href: "/free-trading-terminal", label: "The full terminal feature tour" }}
      faq={FOREX_TERM_FAQ}
    >
      <p className="text-sm font-semibold uppercase tracking-wider text-primary">Forex terminal</p>
      <h1 className="mt-2 font-display text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">A free forex trading terminal in your browser</h1>
      <p className="mt-4 text-base leading-relaxed text-muted-foreground">
        Chart the majors, gold and silver against real provider data, draw and measure, set alerts around the economic calendar, and journal what you did — all without installing anything or connecting a broker.
      </p>

      <Section title="Built for forex first">
        <Bullets items={[
          <>Majors and minors with a <b>2-second polling cadence</b> and the provider delay shown on the status badge.</>,
          <>A self-recorded <b>Spot Gold and Spot Silver</b> engine at 1-second resolution with long history backfill.</>,
          <>Drawing toolkit: trend lines, Fibonacci, shapes, text and <b>position-sizing tools</b>, with an object manager (groups, lock, hide, search).</>,
          <>Multi-chart workspaces (1–6 panes), saved layouts, JSON export/import, replay mode.</>,
          <>Alerts with pre-event reminders tied to the <b>economic calendar</b>, plus a market news feed.</>,
        ]} />
      </Section>

      <Section title="Honest about data">
        <p>No synthetic candles. Where a provider is delayed, the chart says so. Crypto streams live from Binance; forex folds the live interbank bid into the chart tail on a short cadence; gold and silver build from a recorded engine. The whole feed audit lives on the terminal's status badge.</p>
      </Section>

      <section className="mt-10 grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-border/50 bg-card/40 p-4"><CandlestickChart className="h-5 w-5 text-primary" /><p className="mt-2 text-sm font-medium">Real candles, real providers</p></div>
        <div className="rounded-2xl border border-border/50 bg-card/40 p-4"><Smartphone className="h-5 w-5 text-primary" /><p className="mt-2 text-sm font-medium">Touch-first on mobile</p></div>
        <div className="rounded-2xl border border-border/50 bg-card/40 p-4"><ShieldCheck className="h-5 w-5 text-primary" /><p className="mt-2 text-sm font-medium">Delays named, never hidden</p></div>
      </section>
    </LandingShell>
  );
}

// ---------------------------------------------------------------------------
// Cluster 4 — /xauusd-trading-chart
// ---------------------------------------------------------------------------
const GOLD_FAQ: FaqItem[] = [
  { q: "Is the XAUUSD chart free?", a: "Yes — open the terminal and add Spot Gold. No payment, no signup gate beyond a free account." },
  { q: "How fresh is the gold data?", a: "InspireTrade records its own Spot Gold engine at 1-second resolution from live quotes, with Twelve Data backfill for older history. The chart's status badge states the provider and its delay honestly." },
  { q: "Can I draw and analyze on the gold chart?", a: "Everything the terminal offers works on XAUUSD: trend lines, Fibonacci, position sizing, indicators, alerts, replay and multi-chart layouts next to other symbols." },
  { q: "Can I trade gold in a challenge?", a: "Yes — Spot Gold is one of the instruments challenge accounts trade, with the same server-side rule checks as every other symbol." },
];

export function XauusdChartLanding() {
  return (
    <LandingShell
      path="/xauusd-trading-chart"
      title="Free XAUUSD Chart — Live Spot Gold with 1-Second Data | InspireTrade"
      description="A free XAUUSD trading chart: live Spot Gold from a self-recorded 1-second engine, long history, drawing tools, indicators, alerts and replay — in the browser, no install."
      appName="InspireTrade Gold Chart"
      crossLink={{ href: "/free-forex-trading-terminal", label: "The free forex trading terminal" }}
      faq={GOLD_FAQ}
    >
      <p className="text-sm font-semibold uppercase tracking-wider text-primary">Spot Gold</p>
      <h1 className="mt-2 font-display text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">A free XAUUSD chart with real depth</h1>
      <p className="mt-4 text-base leading-relaxed text-muted-foreground">
        Gold is the most-traded symbol on the platform, so it gets its own engine: InspireTrade records Spot Gold quotes at 1-second resolution into a long history you can replay, measure and annotate — free.
      </p>

      <Section title="What the gold chart includes">
        <Bullets items={[
          <>A <b>1-second recorded engine</b> — the tail of the chart folds real live quotes, not approximations.</>,
          <>History backfill for context, replay mode to walk price forward bar by bar.</>,
          <>The full drawing and indicator toolkit, position-sizing tools and alerts.</>,
          <>Multi-chart layouts: gold next to DXY-listed majors, silver, crypto or indices.</>,
        ]} />
      </Section>

      <Section title="Why it matters for gold traders">
        <p>Gold moves on sub-minute bursts. A 1-second record catches the intra-minute range a 1-minute candle hides, and the replay mode lets you test entries against the real sequence instead of memory. Both run on the free plan.</p>
      </Section>
    </LandingShell>
  );
}

// ---------------------------------------------------------------------------
// Cluster 5 — /forex-trading-journal
// ---------------------------------------------------------------------------
const FXJ_FAQ: FaqItem[] = [
  { q: "Is the forex trading journal free?", a: "Yes — logging trades, statistics, the calendar, filters and the public profile are all free." },
  { q: "Do trades log themselves?", a: "Trades you close on InspireTrade challenge accounts sync into the journal automatically (demo fills stay out). Broker trades can be added manually or imported." },
  { q: "What statistics do I get?", a: "Win rate, net P&L, streaks, profit factor, per-instrument breakdowns, drawdown and a month-by-month calendar of every day's result." },
  { q: "Can I keep notes per trade?", a: "Yes — entry/exit reasons, market structure, psychology, mistakes, lessons, tags, ratings and screenshots, all editable later." },
];

export function ForexJournalLanding() {
  return (
    <LandingShell
      path="/forex-trading-journal"
      title="Forex Trading Journal — Free Log, Stats & Calendar | InspireTrade"
      description="A free forex trading journal: automatic prop-trade sync, manual broker entries, win rate and P&L statistics, a monthly calendar, deep review notes and a shareable public profile."
      appName="InspireTrade Journal"
      crossLink={{ href: "/free-trading-journal", label: "The free trading journal — full tour" }}
      faq={FXJ_FAQ}
    >
      <p className="text-sm font-semibold uppercase tracking-wider text-primary">Forex journal</p>
      <h1 className="mt-2 font-display text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">A forex trading journal that fills itself</h1>
      <p className="mt-4 text-base leading-relaxed text-muted-foreground">
        Trades closed on InspireTrade challenge accounts land in the journal automatically — entry, exit, lots, result and the account they belong to. Broker and manual entries take a minute to add. Your statistics are computed from the same records, so what you review is what actually happened.
      </p>

      <Section title="What the journal tracks">
        <Bullets items={[
          <>Per-trade: instrument, direction, entry/exit, lots, P&L, timestamps, and the <b>source</b> (prop auto-sync / manual).</>,
          <>Deep review fields: entry and exit reasons, market structure, psychology, mistakes, lessons, tags and screenshots.</>,
          <>Statistics: win rate, net P&L, streaks, profit factor, max drawdown, per-instrument breakdowns.</>,
          <>A monthly calendar showing each day's profit or loss, plus filters for asset, side and source.</>,
        ]} />
      </Section>

      <Section title="Share what you choose">
        <p>Publish a public trading profile (inspiretrade.site/@yourname) with exactly the sections you enable — stats, history, win rate, strategy notes. Private stays private by default.</p>
      </Section>
    </LandingShell>
  );
}

// ---------------------------------------------------------------------------
// Cluster 5 — /free-trading-journal-stats (performance tracker variant)
// ---------------------------------------------------------------------------
const STATS_FAQ: FaqItem[] = [
  { q: "What does the performance tracker calculate?", a: "Win rate, net P&L, profit factor, max drawdown, win/loss streaks, per-instrument performance and a daily P&L calendar — computed from your real, synced trades." },
  { q: "Can I track prop challenges and demo separately?", a: "Yes. Every journal entry carries its source; challenge accounts sync automatically and are labelled, so your challenge statistics stay clean." },
  { q: "Do you calculate a win rate for me?", a: "Yes — overall and per instrument, from the closed trades in your journal. It updates the moment a trade syncs or you save an entry." },
  { q: "Is the tracker free?", a: "Yes, entirely — statistics, filters, the calendar and history are part of the free plan." },
];

export function JournalStatsLanding() {
  return (
    <LandingShell
      path="/free-trading-journal-stats"
      title="Free Trading Performance Tracker — Win Rate & P&L Stats | InspireTrade"
      description="Track trading performance free: win rate calculator, P&L statistics, drawdown, streaks and per-instrument breakdowns from automatically synced prop trades and manual entries."
      appName="InspireTrade Journal"
      crossLink={{ href: "/forex-trading-journal", label: "The forex trading journal — logging and notes" }}
      faq={STATS_FAQ}
    >
      <p className="text-sm font-semibold uppercase tracking-wider text-primary">Performance tracking</p>
      <h1 className="mt-2 font-display text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">Your trading performance, computed for you</h1>
      <p className="mt-4 text-base leading-relaxed text-muted-foreground">
        The journal is not just a list — it is a performance engine. Every synced or saved trade feeds the same statistics layer, so win rate, drawdown and streaks are always current, never hand-counted.
      </p>

      <Section title="The numbers that matter">
        <Bullets items={[
          <>Win rate overall and per instrument — your <b>forex win rate calculator</b> that stays up to date by itself.</>,
          <>Net P&L, profit factor, maximum drawdown, longest win/loss streaks.</>,
          <>A monthly calendar with each day's result for pattern spotting.</>,
          <>Source-aware filtering: challenge, manual and imported entries analysed together or separately.</>,
        ]} />
      </Section>

      <Section title="Why automatic sync matters">
        <p>Manual journals die because typing every trade is work. On InspireTrade, challenge trades arrive by themselves with server-verified numbers — the review fields are the only part you write.</p>
      </Section>
    </LandingShell>
  );
}

// ---------------------------------------------------------------------------
// Cluster 6 — /prop-firm-challenges
// ---------------------------------------------------------------------------
const CH_FAQ: FaqItem[] = [
  { q: "What challenge formats exist?", a: "2-Step (evaluation in two phases), 1-Step (single phase), Instant (no evaluation, trade immediately) and a Custom builder that lets you set size, target, drawdowns, split and leverage yourself. Prices start at $20 for a $5,000 2-Step." },
  { q: "How do I pay for a challenge?", a: "From your InspireTrade wallet balance — top up by card, then buy in the Custom builder. Prices move with the rules you choose and with the keep-after-payout option." },
  { q: "What rules are enforced?", a: "Profit target, maximum drawdown and maximum daily loss are enforced on every tick by the trading engine — a breach fails the account immediately. Standard 2-Step is 10% target, 6% max DD, 3% daily loss, 80% split." },
  { q: "Are there free challenges?", a: "Yes — a free $5,000 2-Step at Level 30 and free accounts from combining nine case fragments. Free accounts burn after their first payout." },
  { q: "Is this a comparison of every prop firm?", a: "No — this page describes InspireTrade's own challenge formats. We don't rank competitors because we can't verify their data." },
];

export function PropChallengesLanding() {
  return (
    <LandingShell
      path="/prop-firm-challenges"
      title="Prop Firm Challenges — 1-Step, 2-Step, Instant & Custom | InspireTrade"
      description="Prop firm challenge formats on InspireTrade: 2-Step from $20, 1-Step from $40, Instant funding from $109, and a Custom builder — server-enforced drawdown rules and an 80% standard split."
      appName="InspireTrade Prop Firm"
      crossLink={{ href: "/two-step-prop-challenge", label: "The 2-Step challenge — rules in detail" }}
      faq={CH_FAQ}
    >
      <p className="text-sm font-semibold uppercase tracking-wider text-primary">Challenge formats</p>
      <h1 className="mt-2 font-display text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">Prop firm challenges, four formats</h1>
      <p className="mt-4 text-base leading-relaxed text-muted-foreground">
        Buy from your wallet balance or earn the free paths. Whichever format you pick, the rules are enforced by the same server engine that executes your trades — evaluation is computed, not promised.
      </p>

      <Section title="2-Step — the classic evaluation">
        <p>Phase rules: 10% profit target, 6% maximum drawdown, 3% maximum daily loss, 80% split. Sizes from $5,000 to $200,000 ($20–$650 base). The full breakdown lives on the dedicated 2-Step page.</p>
      </Section>

      <Section title="1-Step — one phase">
        <p>A single-phase evaluation with its own rule set and pricing ($40–$1,000 by size). One target, one evaluation, straight to payout eligibility.</p>
      </Section>

      <Section title="Instant — no evaluation">
        <p>Instant accounts trade immediately with drawdown limits as the only hard rules — no profit target to pass before requesting a payout. Instant funding prices: $109 / $199 / $439 / $859 / $1,489 / $2,899 for $5k–$200k.</p>
      </Section>

      <Section title="Custom — your own rules">
        <p>The builder sets size, kind, target, drawdowns, split and leverage; the price computes from those inputs in real time. Whatever you configure, the server enforces it — the builder only negotiates the price, never the enforcement.</p>
      </Section>

      <Section title="Free paths">
        <p>Level 30 grants a free $5,000 2-Step account; nine case fragments grant $5,000/$10,000/$25,000 accounts by case. Both burn after their first payout — a fair trade for free.</p>
      </Section>
    </LandingShell>
  );
}

// ---------------------------------------------------------------------------
// Cluster 6 — /two-step-prop-challenge
// ---------------------------------------------------------------------------
const TWOSTEP_FAQ: FaqItem[] = [
  { q: "What are the exact 2-Step rules?", a: "Standard: 10% profit target, 6% maximum drawdown, 3% maximum daily loss, 80% profit split, minimum trading days shown on your account before you buy. Every check runs on the server on every tick." },
  { q: "What does a 2-Step challenge cost?", a: "Base prices: $20 ($5k), $40 ($10k), $100 ($25k), $189 ($50k), $350 ($100k), $650 ($200k). Changing target or drawdowns, choosing a higher split, and the keep-after-payout option move the final price." },
  { q: "What happens when I pass?", a: "The account becomes payout-eligible. The operator reviews and settles payouts manually — the split is 80% by default. With the burn option the account ends after the payout; with keep it stays open." },
  { q: "Is the daily loss limit really automatic?", a: "Yes. The engine evaluates equity and daily loss on every tick — a breach fails the account at that moment, honestly and without negotiation." },
];

export function TwoStepChallengeLanding() {
  return (
    <LandingShell
      path="/two-step-prop-challenge"
      title="2-Step Prop Firm Challenge — 10% Target, 6% Max DD, 80% Split | InspireTrade"
      description="The 2-Step prop challenge on InspireTrade: 10% profit target, 6% maximum drawdown, 3% maximum daily loss, an 80% profit split — from $20, enforced server-side on every tick."
      appName="InspireTrade Prop Firm"
      crossLink={{ href: "/prop-firm-challenges", label: "All challenge formats compared" }}
      faq={TWOSTEP_FAQ}
    >
      <p className="text-sm font-semibold uppercase tracking-wider text-primary">2-Step challenge</p>
      <h1 className="mt-2 font-display text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">The 2-Step challenge, rule by rule</h1>
      <p className="mt-4 text-base leading-relaxed text-muted-foreground">
        The 2-Step is the format most traders know: prove a profit target without breaching drawdown limits, then get paid. Here is exactly how it runs on InspireTrade — the same numbers the engine enforces and your dashboard shows.
      </p>

      <Section title="The rules">
        <Bullets items={[
          <><b>Profit target: 10%</b> — measured on equity against the starting balance, same numbers as your dashboard progress bar.</>,
          <><b>Maximum drawdown: 6%</b> — evaluated on every tick; a breach fails the account immediately.</>,
          <><b>Maximum daily loss: 3%</b> — resets each day at the same boundary your daily reward uses (Asia/Tashkent).</>,
          <><b>Profit split: 80%</b> — the standard split on every standard 2-Step account.</>,
        ]} />
      </Section>

      <Section title="Sizes and prices">
        <p>$5,000 / $10,000 / $25,000 / $50,000 / $100,000 / $200,000 at base prices $20 / $40 / $100 / $189 / $350 / $650. The Custom builder can soften or tighten individual rules — each change prices transparently before you pay.</p>
      </Section>

      <Section title="Free 2-Step accounts">
        <p>Level 30 grants one free $5,000 2-Step with this exact ruleset; combining nine Inspire fragments grants the same. Both burn after their first payout — stated upfront, not in the small print.</p>
      </Section>
    </LandingShell>
  );
}

// ---------------------------------------------------------------------------
// Cluster 6 — /instant-funding
// ---------------------------------------------------------------------------
const INSTANT_FAQ: FaqItem[] = [
  { q: "What is instant funding here?", a: "An account you trade immediately — no profit target to pass first. Drawdown limits still apply and are enforced on every tick; payout eligibility follows the account's own terms, settled by the operator." },
  { q: "How much does instant funding cost?", a: "$109 ($5k), $199 ($10k), $439 ($25k), $859 ($50k), $1,489 ($100k), $2,899 ($200k). Optional rule changes and the keep-after-payout choice move the price from these bases." },
  { q: "Is instant funding really instant?", a: "The account is created the moment your wallet payment settles and appears in your Prop Firm list immediately — you can open the terminal and trade it right away." },
  { q: "What rules bind an instant account?", a: "Drawdown and daily-loss limits enforced by the engine, plus the standard payout review. There is no evaluation phase — that is the entire difference from 2-Step." },
];

export function InstantFundingLanding() {
  return (
    <LandingShell
      path="/instant-funding"
      title="Instant Funding Prop Accounts — Trade Immediately from $109 | InspireTrade"
      description="Instant funding on InspireTrade: skip the evaluation, trade a $5k–$200k account immediately ($109–$2,899), with server-enforced drawdown limits and operator-reviewed payouts."
      appName="InspireTrade Prop Firm"
      crossLink={{ href: "/prop-firm-challenges", label: "Prop firm challenges — every format" }}
      faq={INSTANT_FAQ}
    >
      <p className="text-sm font-semibold uppercase tracking-wider text-primary">Instant funding</p>
      <h1 className="mt-2 font-display text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">Instant funding — trade now, no evaluation</h1>
      <p className="mt-4 text-base leading-relaxed text-muted-foreground">
        Instant accounts remove the evaluation phase: your wallet payment creates the account, the terminal opens, you trade. Risk limits remain — instant never means unmanaged.
      </p>

      <Section title="The price list">
        <p>$5,000 — $109 · $10,000 — $199 · $25,000 — $439 · $50,000 — $859 · $100,000 — $1,489 · $200,000 — $2,899. Rule adjustments (split, drawdowns) and the keep-after-payout option are priced transparently in the builder.</p>
      </Section>

      <Section title="What still applies">
        <Bullets items={[
          <>Drawdown and daily-loss limits enforced by the server on every tick.</>,
          <>Payouts reviewed and settled manually by the operator — not automatic, not guaranteed.</>,
          <>Every fill, balance and metric is server-authoritative and feeds your journal and public profile.</>,
        ]} />
      </Section>

      <Section title="Instant vs 2-Step">
        <p>2-Step is cheaper because you earn the payout eligibility through evaluation. Instant skips the proving phase — that convenience is what the higher price buys. Both formats share the same engine, the same data feed and the same honest rule checks.</p>
      </Section>
    </LandingShell>
  );
}
