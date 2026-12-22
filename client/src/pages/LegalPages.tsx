/**
 * P187 R7 — PUBLIC LEGAL PAGES + PUBLIC PRICING (payment-provider compliance).
 *
 * Four standalone public pages, reachable WITHOUT login:
 *   /terms           — Terms of Service
 *   /privacy-policy  — Privacy Policy
 *   /risk-disclaimer — Financial Risk Disclaimer
 *   /pricing         — Prop Challenge pricing (source of truth: shared/wallet.ts)
 *
 * Content is grounded in the ACTUAL implementation: Firebase Auth
 * (email/password + Google, verification, password reset), Cloud RTDB
 * storage, Whop checkout subscriptions, the USD balance wallet with
 * owner-reviewed crypto deposits/withdrawals, and the prop-challenge
 * configuration from shared/wallet.ts + shared/roles.ts. No invented
 * certifications, no regulatory claims. Every page self-canonicals through
 * applySeo and is included in client/public/sitemap.xml (the prerender
 * script picks the routes up from the sitemap automatically).
 */
import { useEffect } from "react";
import { applySeo } from "@/lib/seo";
import { PROP_PRICE_TABLES, PROP_SIZES } from "@shared/wallet";
import type { PropKind } from "@shared/wallet";

const SITE = "https://inspiretrade.app";

/* ───────────────────────── shared document shell ───────────────────────── */

function LegalDoc({
  path,
  title,
  description,
  children,
}: {
  path: string;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  useEffect(() => {
    applySeo({ title, description, path });
  }, [path, title, description]);
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="sticky top-0 z-10 border-b border-border/60 bg-background/85 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3">
          <a href="/" className="font-display text-sm font-black uppercase tracking-[0.18em] text-foreground">
            Inspire<span className="text-primary">Trade</span>
          </a>
          <nav className="flex items-center gap-3 text-xs text-muted-foreground">
            <a href="/terms" className="hover:text-foreground">Terms</a>
            <a href="/privacy-policy" className="hover:text-foreground">Privacy</a>
            <a href="/risk-disclaimer" className="hover:text-foreground">Risk Disclaimer</a>
            <a href="/pricing" className="hover:text-foreground">Pricing</a>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 pb-16 pt-8">
        <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
        <p className="mt-1 text-xs text-muted-foreground">InspireTrade · inspiretrade.app · Last updated: December 2026</p>
        <div className="mt-6 space-y-4 text-[13px] leading-relaxed text-muted-foreground">{children}</div>
        <div className="mt-10 border-t border-border/50 pt-4 text-xs text-muted-foreground">
          <a href="/" className="font-medium text-primary hover:underline">← Back to InspireTrade</a>
        </div>
      </main>
    </div>
  );
}

function Section({ n, t, children }: { n: string; t: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-bold text-foreground">{n}. {t}</h2>
      {children}
    </section>
  );
}

const P = ({ children }: { children: React.ReactNode }) => (
  <p>{children}</p>
);

/* ─────────────────────────────── TERMS ─────────────────────────────────── */

export function TermsPage() {
  return (
    <LegalDoc
      path="/terms"
      title="Terms of Service"
      description="The terms that govern the use of InspireTrade: accounts, the trading terminal and journal, prop challenges, payments, subscriptions, withdrawals and fair use."
    >
      <P>InspireTrade ("InspireTrade", "the platform", "we") operates a trading-technology web application at inspiretrade.app. By creating an account or using the platform you agree to these Terms of Service. If you do not agree, do not use the platform.</P>

      <Section n="1" t="Registration and user responsibilities">
        <P>You register with an email address (verified by a confirmation link) or a Google account. You must provide accurate information, keep your credentials private, and are responsible for all activity under your account. One person may hold one main account — duplicate, colluding or falsely identified accounts can be restricted or removed. You must be of legal age in your jurisdiction to enter binding agreements.</P>
      </Section>

      <Section n="2" t="Platform services">
        <P>InspireTrade provides: a professional trading terminal with multi-chart workspaces, drawing tools and indicators; a trade journal with statistics; a demo trading economy with platform-issued rewards and cosmetics; proprietary-trading-style challenges evaluated on simulated accounts; a market for in-app collectibles; a wallet with a USD balance used inside the platform; and a partner referral program. Trading on the platform is simulated — no real brokerage account is opened and no real market orders are placed. See the Risk Disclaimer for what this does and does not mean.</P>
      </Section>

      <Section n="3" t="Trading terminal and journal">
        <P>The terminal renders third-party market data for informational purposes. Data can be delayed, adjusted or unavailable; it is not guaranteed to be complete or real-time. Your journal entries, workspaces, drawings and settings are stored for you inside the platform. You are responsible for the interpretations and decisions you base on any data shown.</P>
      </Section>

      <Section n="4" t="Prop Challenge eligibility and rules">
        <P>Prop challenges are simulated-trading evaluations on platform-issued demo accounts. Each challenge defines its account size, price, profit target, maximum and daily drawdown, profit split, minimum and maximum trading days and other restrictions — all shown before purchase, also publicly at inspiretrade.app/pricing. Eligibility requires an account in good standing. Violations of the rules of a challenge (breaching drawdown limits, exploiting pricing or data errors, trading in coordinated ways across accounts) invalidate the affected challenge. Passing a challenge under its rules makes the account eligible for the payout conditions in section 8.</P>
      </Section>

      <Section n="5" t="Payments and subscriptions">
        <P>Membership plans (Pro, Pro+, Premium) are sold through our payment processor (Whop) as monthly or yearly subscriptions, and — where offered — can be paid directly from your in-platform USD balance. Prop challenges and in-app items are one-time purchases from your USD balance or through the checkout shown at purchase. Prices are displayed before checkout. Your payment information is handled by the processor; we never see or store your card details.</P>
      </Section>

      <Section n="6" t="Renewals and cancellations">
        <P>Subscriptions renew at the end of each billing period until cancelled. You can cancel at any time through the manage page offered by the payment processor or, for balance purchases, by letting the plan lapse — access continues until the paid period ends. Cancelling does not retroactively refund periods already paid unless the law of your jurisdiction requires otherwise.</P>
      </Section>

      <Section n="7" t="Withdrawals and payout conditions">
        <P>USD balance withdrawals and approved challenge payouts are reviewed by the platform before payment. Withdrawals are processed manually to the payout method you specify, with a stated minimum amount (currently 10 USD) and identity/fair-use verification. A withdrawal request reserves the amount from your balance; if the request is rejected, the full amount is returned to your balance and the stated reason is sent to you. Payouts from prop challenges are released after the challenge result is verified and the required review is complete. Requests tied to cheating, exploit abuse, chargeback fraud or false identity are void.</P>
      </Section>

      <Section n="8" t="Prohibited activity">
        <P>You may not: exploit bugs or errors; automate, scrape or attack the APIs or infrastructure; manipulate leaderboards, reward systems or challenge results; use multiple accounts to bypass limits or collude; upload unlawful or infringing content; launder funds or use the wallet for purposes unrelated to the platform; or resell platform access. We may investigate violations, involving payment processors or law enforcement where applicable.</P>
      </Section>

      <Section n="9" t="Account restrictions">
        <P>Accounts can be limited, suspended or terminated for fair-use violations, payment fraud, chargebacks, or threats to other users or the service. Where feasible, the reason is communicated through the in-app notification center or support chat. Balances are not payable on accounts terminated for fraud or exploit abuse.</P>
      </Section>

      <Section n="10" t="Intellectual property">
        <P>The platform, its design, code, cosmetics, texts and trademarks belong to InspireTrade or its licensors. You keep the rights to your own journal content. You receive a limited, revocable, non-exclusive licence to use the platform for its intended purpose.</P>
      </Section>

      <Section n="11" t="Service availability">
        <P>The service is provided "as is" and "as available". Features, market data, rewards and rules can change as the product evolves; material changes are announced in the app. We are not liable for downtime, data loss beyond reasonable recovery efforts, or losses from delayed or incorrect market data.</P>
      </Section>

      <Section n="12" t="Dispute handling">
        <P>Contact support first — most issues resolve there. Where a dispute cannot be resolved informally, it is governed by the laws applicable to the platform operator's place of business, without prejudice to mandatory consumer rights in your country of residence.</P>
      </Section>

      <Section n="13" t="Contact">
        <P>Questions, account deletion or complaints: open the Support chat inside the app (the fastest channel — every request is answered there), or reach the official InspireTrade channels linked at the bottom of the landing page. These Terms were last updated in December 2026.</P>
      </Section>
    </LegalDoc>
  );
}

/* ──────────────────────────── PRIVACY POLICY ───────────────────────────── */

export function PrivacyPolicyPage() {
  return (
    <LegalDoc
      path="/privacy-policy"
      title="Privacy Policy"
      description="What personal data InspireTrade collects, how it is stored and processed, which third-party services are involved, and the privacy rights you have."
    >
      <P>This policy describes how InspireTrade handles personal data, based on the platform's actual implementation. We do not sell your personal data and we do not run third-party advertising trackers.</P>

      <Section n="1" t="Personal information we collect">
        <P><b className="text-foreground">Account and authentication data:</b> your email address (verified via a confirmation link) or the basic profile of a Google account when you sign in with Google; authentication state managed by Firebase Authentication; optional profile data you choose to set (display name, username, bio, avatar).</P>
        <P><b className="text-foreground">Payment-related information:</b> for Whop subscriptions, Whop processes the payment and shares membership status, plan and identifiers with us so we can grant access — full card details are never sent to us. For the in-platform USD wallet we store the balance, deposit and withdrawal records and the payout method details you provide for a manual payout (for example a crypto address). Deposits and withdrawals are reviewed by the platform.</P>
        <P><b className="text-foreground">Trading and platform usage data:</b> journal entries, trades, challenge state, XP/level progression, rewards and inventory, terminal settings and workspaces, support conversations and notifications — stored to operate the platform.</P>
        <P><b className="text-foreground">Technical data:</b> minimal data required to run the service securely (session, browser/device type, error logs).</P>
      </Section>

      <Section n="2" t="Cookies, local storage and analytics">
        <P>Essential cookies and browser local storage keep you signed in and remember preferences (theme, language, terminal settings, notification state). We do NOT use third-party analytics or advertising trackers on your profile; product statistics are computed from aggregate platform data (for example public payout counters), not from cross-site tracking.</P>
      </Section>

      <Section n="3" t="Data storage and processing">
        <P>Platform data is stored on managed Google Firebase infrastructure (Firebase Authentication and Cloud Realtime Database). Traffic runs over HTTPS. Data processing happens to provide the services you use: terminal, journal, challenges, rewards, wallet and support.</P>
      </Section>

      <Section n="4" t="Third-party service providers">
        <P><b className="text-foreground">Google (Firebase):</b> authentication and database hosting. <b className="text-foreground">Whop:</b> subscription checkout and membership management for Pro/Pro+/Premium. <b className="text-foreground">Market data providers:</b> they supply price data to the terminal; we send them no personal data. Providers receive only the data needed to perform their function.</P>
      </Section>

      <Section n="5" t="Data security">
        <P>Security rests on the managed infrastructure: Firebase Authentication handles credentials (passwords are not readable by us), database access rules restrict reads and writes to their owners, and administrative access is limited to the platform's owner and authorized admin roles. No method of transmission or storage is absolutely secure, and we cannot promise absolute security; we do promise to treat incidents seriously and to keep access minimal.</P>
      </Section>

      <Section n="6" t="Retention and deletion">
        <P>Account, journal and challenge data are kept while your account is active. You can request account and data deletion at any time through the in-app Support chat; we verify the request and delete the account's data. Financial records connected to payments and payouts are retained as long as required for accounting and fraud prevention.</P>
      </Section>

      <Section n="7" t="Your privacy rights">
        <P>You can access and correct your profile in the app, export your journal, control which data is public (leaderboards and public profiles show only what you publish), and request deletion via Support. Depending on your jurisdiction (for example the EU/UK GDPR), you may also have rights to data portability, restriction and objection; we answer every request personally through Support.</P>
      </Section>

      <Section n="8" t="Privacy contact">
        <P>Privacy questions and requests: open the Support chat inside the app, or use the official InspireTrade channels linked at the bottom of the landing page.</P>
      </Section>
    </LegalDoc>
  );
}

/* ────────────────────────── RISK DISCLAIMER ────────────────────────────── */

export function RiskDisclaimerPage() {
  return (
    <LegalDoc
      path="/risk-disclaimer"
      title="Risk Disclaimer"
      description="What InspireTrade is and is not: trading technology and education, simulated trading, prop-style challenges — and the risks of trading financial instruments."
    >
      <P>InspireTrade provides trading technology, educational tools, market information, and proprietary trading challenge services. InspireTrade is not a broker, investment adviser, or financial institution unless expressly stated otherwise. Content and market information provided through the platform are for informational and educational purposes only and do not constitute investment or financial advice. Trading financial instruments involves substantial risk and may result in financial losses. Past performance does not guarantee future results. Users are responsible for their own trading decisions.</P>

      <Section n="1" t="Simulated trading">
        <P>The InspireTrade terminal runs on simulated accounts with platform-issued demo capital. No real market orders are placed and no real brokerage account is opened. Results achieved in the terminal — including journal statistics and leaderboard performance — are simulation results.</P>
      </Section>

      <Section n="2" t="Proprietary trading challenges">
        <P>Prop challenges are evaluations of trading skill on those simulated accounts. Passing a challenge demonstrates disciplined execution under the challenge's rules; it is not a promise of future profitability in real markets. Payouts connected to challenges are made by InspireTrade under the published payout conditions and reviews, not by an external broker or exchange.</P>
      </Section>

      <Section n="3" t="No advice, no solicitation">
        <P>Nothing on the platform — charts, indicators, news items, calendar events, community content, cosmetics or marketing — is a recommendation to buy or sell any instrument or to use any real-money brokerage. Where the platform links to third-party services, that link is not an endorsement.</P>
      </Section>

      <Section n="4" t="Market data">
        <P>Market information may be delayed, incomplete or wrong. Do not base real-money decisions anywhere on data shown inside InspireTrade.</P>
      </Section>

      <Section n="5" t="Payments and local law">
        <P>Membership subscriptions, challenge purchases and wallet features are subject to the Terms of Service. Payment services are provided by third-party processors; their terms apply to the payment itself. You are responsible for complying with the laws of your jurisdiction.</P>
      </Section>
    </LegalDoc>
  );
}

/* ─────────────────────────── PUBLIC PRICING ────────────────────────────── */

const KIND_LABEL: Record<PropKind, string> = {
  "2step": "2-Step Challenge",
  "1step": "1-Step Challenge",
  instant: "Instant Funding",
};

export function PricingPage() {
  useEffect(() => {
    applySeo({
      title: "Prop Challenge Pricing — InspireTrade",
      description: "Public pricing for InspireTrade prop challenges: account sizes from $5,000 to $200,000, prices for 2-Step, 1-Step and Instant Funding, profit targets, drawdowns and profit split.",
      path: "/pricing",
    });
  }, []);
  const kinds: PropKind[] = ["2step", "1step", "instant"];
  return (
    <LegalDoc
      path="/pricing"
      title="Prop Challenge Pricing"
      description="Public pricing and plan details for InspireTrade prop challenges — account sizes, prices, targets, drawdowns and splits, straight from the platform configuration."
    >
      <P>All prices and rules below come directly from the live platform configuration — the same values the purchase flow charges. Purchases happen inside the app after a free account is created; nothing here requires payment details.</P>

      <Section n="1" t="Challenge types and prices (USD)">
        <P>Three challenge kinds are offered in six simulated account sizes. The price is one-time, paid at purchase.</P>
        <div className="overflow-x-auto rounded-xl border border-border/60">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead>
              <tr className="border-b border-border/60 bg-muted/40 text-foreground">
                <th className="px-3 py-2 font-semibold">Account size</th>
                {kinds.map((k) => <th key={k} className="px-3 py-2 font-semibold">{KIND_LABEL[k]}</th>)}
              </tr>
            </thead>
            <tbody>
              {PROP_SIZES.map((size) => (
                <tr key={size} className="border-b border-border/40 last:border-0">
                  <td className="px-3 py-2 font-number font-bold text-foreground">${size.toLocaleString("en-US")}</td>
                  {kinds.map((k) => {
                    const price = PROP_PRICE_TABLES[k][size];
                    return (
                      <td key={k} className="px-3 py-2 font-number">
                        {price == null ? "—" : `$${price.toLocaleString("en-US")}`}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section n="2" t="Challenge rules (standard configuration)">
        <P>The standard custom configuration — the baseline the purchase builder starts from — is: <b className="text-foreground">10% profit target</b> · <b className="text-foreground">6% maximum drawdown</b> · <b className="text-foreground">3% maximum daily drawdown</b> · <b className="text-foreground">80% profit split</b>. Instant Funding accounts have no evaluation and no profit-target gate. The builder inside the app can adjust targets, drawdowns and the split within permitted ranges; every adjustment changes the price transparently before checkout.</P>
      </Section>

      <Section n="3" t="Trading conditions and restrictions">
        <P><b className="text-foreground">Minimum trading days:</b> 3 · <b className="text-foreground">Maximum trading days:</b> 30 · <b className="text-foreground">Maximum open positions:</b> 10 · <b className="text-foreground">Allowed leverage:</b> 1:10, 1:20, 1:30, 1:50, 1:100, 1:200, 1:500 (1:100 default). Drawdown and position limits are enforced server-side.</P>
      </Section>

      <Section n="4" t="Payouts">
        <P>Profit split: 80% by default (adjustable in the builder). Minimum payout: $50. Payout cooldown: 14 days between payouts. Payouts are paid after the challenge result is verified — see the Terms of Service, section 7, for the full payout and withdrawal conditions.</P>
      </Section>

      <Section n="5" t="Membership plans (optional)">
        <P>Separate from challenges, optional membership plans (Pro $4.99/mo, Pro+ $6.99/mo, Premium $9.99/mo — yearly billing also available) add XP multipliers, case bundles, username slots and cosmetic privileges. They are never required to buy or pass a challenge, and the full benefit list is shown inside the app before checkout.</P>
      </Section>
    </LegalDoc>
  );
}
