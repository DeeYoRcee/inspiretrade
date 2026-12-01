/**
 * Phase 35 — "Create Your Custom Account" builder on the Prop Firm Hub,
 * modeled on the reference flow the owner shared (Vest Markets): account-size
 * slider, 2-Step / 1-Step / Instant format, optional rule sliders and a live
 * "Your Build" summary with a one-time payment line.
 *
 * Buy Now opens the unified purchase flow (wallet balance / 402pay) — the
 * server re-prices everything independently.
 *
 * PHASE 78 PRICING: the owner's fixed USD table in shared/wallet.ts is the
 * ONLY price driver (base by account size — no rule/kind factors). The
 * Optional Rules section carries the REQUIRED Burn/Keep choice: YES = base
 * price, NO = keep after payout (+25%). The exact same shared function the
 * server prices with is used here for display, so client and server can
 * never drift.
 */
import { useMemo, useState } from "react";
import { PropPurchaseDialog, type PropPurchaseSpec } from "@/components/prop/PropPurchaseDialog";
import { Flame, Rocket } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useTrading } from "@/hooks/use-trading";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { PropRules } from "@shared/trading-engine";
import { computePropPriceUsd, LEVERAGE_STOPS } from "@shared/wallet";
import { cn } from "@/lib/utils";
import { CHALLENGES_ENABLED } from "@shared/roles";

/** Server clamps startingBalance to 5,000…5,000,000 (store.createAccount). */
const SIZE_STOPS = [5000, 10000, 25000, 50000, 100000, 200000];

/** Server-allowed leverage stops (shared source — see LEVERAGE_STOPS). */
const LEVERAGES: number[] = [...LEVERAGE_STOPS];

type Kind = "2step" | "1step" | "instant";

const KINDS: { id: Kind; label: string; hint: string }[] = [
  { id: "2step", label: "2-Step", hint: "Two evaluation phases" },
  { id: "1step", label: "1-Step", hint: "One evaluation phase" },
  { id: "instant", label: "Instant", hint: "No evaluation" },
];

const money = (v: number) => `$${Math.round(v).toLocaleString("en-US")}`;
const money2 = (v: number) =>
  `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function tierFor(size: number): { label: string; cls: string } {
  if (size >= 100000) return { label: "ELITE", cls: "from-sky-300 to-indigo-400" };
  if (size >= 50000) return { label: "DIAMOND", cls: "from-cyan-200 to-sky-400" };
  if (size >= 25000) return { label: "PLATINUM", cls: "from-slate-200 to-slate-400" };
  if (size >= 10000) return { label: "GOLD", cls: "from-amber-300 to-yellow-500" };
  if (size >= 5000) return { label: "SILVER", cls: "from-zinc-300 to-zinc-400" };
  return { label: "BRONZE", cls: "from-orange-300 to-amber-500" };
}

function SummaryRow({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted-foreground">{k}</dt>
      <dd className={cn("font-number tabular-nums", strong ? "text-base font-bold" : "text-sm font-semibold")}>{v}</dd>
    </div>
  );
}

function RuleSlider({ label, value, min, max, step, suffix, onChange }: {
  label: string; value: number; min: number; max: number; step: number; suffix: string; onChange: (v: number) => void;
}) {
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between">
        <span className="text-xs text-muted-foreground">{label}</span>
        <span className="font-number text-sm font-bold">{value}{suffix}</span>
      </div>
      <input
        type="range" min={min} max={max} step={step} value={value} aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-emerald-400"
      />
      <div className="flex justify-between font-number text-[9px] text-muted-foreground">
        <span>{min}{suffix}</span><span>{max}{suffix}</span>
      </div>
    </div>
  );
}

export function CustomAccountBuilder({ onCreated }: { onCreated: (accountId: string) => void }) {
  const { user } = useAuth();
  const { toast } = useToast();
  void onCreated;

  const [sizeIdx, setSizeIdx] = useState(1); // $10,000
  const [kind, setKind] = useState<Kind>("2step");
  const [target, setTarget] = useState(10);
  const [maxDd, setMaxDd] = useState(6);
  const [dailyLoss, setDailyLoss] = useState(3);
  const [split, setSplit] = useState(80);
  const [leverage, setLeverage] = useState(100);
  // Phase 78 — REQUIRED Burn/Keep choice: null until the buyer explicitly
  // picks one of the two cards in Optional Rules (Buy stays disabled).
  const [burnChoice, setBurnChoice] = useState<boolean | null>(null);

  const size = SIZE_STOPS[sizeIdx];
  const tier = tierFor(size);
  // the EXACT function the server prices with — display-only here; while the
  // choice is unset (null) the base price is shown and the purchase is locked
  // P79 — custom rules now MOVE the price (baseline = this builder's default
  // rule set prices at the fixed table; deviations apply transparent factors)
  const price = useMemo(() => computePropPriceUsd({
    size,
    kind,
    profitTargetPct: kind === "instant" ? null : target,
    profitSplitPct: split,
    maxDrawdownPct: maxDd,
    dailyDrawdownPct: dailyLoss,
    burnAfterPayout: burnChoice !== false,
  }), [size, kind, target, split, maxDd, dailyLoss, burnChoice]);
  const priceKnown = burnChoice !== null;
  // P80 §3 — null table entries (unpinned Instant sizes) = no agreed price
  const priceMissing = price.baseUsd <= 0;
  const kindLabel = KINDS.find((k) => k.id === kind)!.label;

  // Instant = no evaluation: the engine only "passes" at the unreachable
  // +100 % target, so the account behaves as a risk-limited funded account.
  const rules: PropRules = useMemo(() => ({
    dailyLossLimitPct: dailyLoss,
    maxDrawdownPct: maxDd,
    profitTargetPct: kind === "instant" ? 100 : target,
    minTradingDays: 0,
    maxLotsTotal: null,
    maxLotsPerOrder: null,
    maxOpenPositions: null,
    maxTradingDays: kind === "instant" ? 365 : null,
  }), [kind, target, maxDd, dailyLoss]);

  // P75 — Buy Now opens the unified PURCHASE flow (wallet balance / 402pay).
  // Direct account creation was a free path and is closed server-side; the
  // server re-prices everything it displays here. Phase 78 — the required
  // Burn/Keep choice rides in the spec (server rejects orders without it).
  const [purchaseSpec, setPurchaseSpec] = useState<PropPurchaseSpec | null>(null);
  const submit = () => {
    if (!user) {
      toast({ title: "Sign in required", description: "Sign in to purchase your custom challenge account." });
      return;
    }
    if (burnChoice === null) {
      toast({ title: "Burn account after payout?", description: "Choose YES (terminate after payout) or NO (keep the account, +25%) before buying.", variant: "destructive" });
      return;
    }
    setPurchaseSpec({
      challengeTypeId: null,
      label: `Custom ${kindLabel} ${size / 1000}K`.slice(0, 32),
      size,
      kind,
      rules,
      leverage,
      profitSplitPct: split,
      maxDrawdownPct: maxDd,
      dailyDrawdownPct: dailyLoss,
      profitTargetPct: kind === "instant" ? null : target,
      burnAfterPayout: burnChoice,
    });
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
      {/* ---- controls ---- */}
      <Card className="border-border/60 bg-card/50">
        <CardContent className="space-y-6 p-5 sm:p-6">
          <div className="text-center">
            <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">Create Your Custom Account</h2>
            <p className="mt-1 text-sm text-muted-foreground">How much do you want to trade with?</p>
            <p className="mt-2 font-number text-5xl font-bold tracking-tight sm:text-6xl">{money(size)}</p>
          </div>

          <div>
            <input
              type="range" min={0} max={SIZE_STOPS.length - 1} step={1} value={sizeIdx} aria-label="Account size"
              onChange={(e) => setSizeIdx(Number(e.target.value))}
              className="w-full accent-emerald-400"
            />
            <div className="mt-1 flex justify-between gap-0.5 overflow-x-auto font-number text-[10px] text-muted-foreground">
              {SIZE_STOPS.map((s, i) => (
                <button key={s} onClick={() => setSizeIdx(i)} className={cn("tabular-nums hover:text-foreground", i === sizeIdx && "font-bold text-foreground")}>
                  {s >= 1000 ? `$${s / 1000}K` : `$${s}`}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-center text-xs font-semibold uppercase tracking-wider text-muted-foreground">Choose Account Type</p>
            <div className="grid grid-cols-3 gap-2">
              {KINDS.map((k) => (
                <button
                  key={k.id} onClick={() => setKind(k.id)} aria-pressed={kind === k.id}
                  className={cn(
                    "rounded-xl border px-2 py-3 text-center transition-colors",
                    kind === k.id ? "border-primary/60 bg-primary/10" : "border-border/60 bg-card/40 hover:border-primary/30",
                  )}
                >
                  <span className="block text-sm font-semibold">{k.label}</span>
                  <span className="mt-0.5 block text-[10px] leading-tight text-muted-foreground">{k.hint}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-border/50 bg-card/40 p-4">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {kind === "instant" ? "Instant Account Risk Rules" : "Optional Rules"}
            </p>
            {/* P79 — custom rules MOVE the price: the builder's default rule
                set prices at the fixed USD table; every deviating rule applies
                a transparent factor (wider drawdowns and a higher split cost
                more, a higher profit target costs less). */}
            <p className="mb-3 text-[10px] leading-snug text-muted-foreground">
              Rules shape your price: the default set prices at the standard table — wider drawdowns, a lower profit target or a higher split each adjust it.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              {kind !== "instant" && (
                <RuleSlider label="Profit Target" value={target} min={5} max={20} step={1} suffix="%" onChange={setTarget} />
              )}
              <RuleSlider label="Max. Drawdown" value={maxDd} min={4} max={10} step={1} suffix="%" onChange={setMaxDd} />
              <RuleSlider label="Max. Daily Loss" value={dailyLoss} min={2} max={6} step={1} suffix="%" onChange={setDailyLoss} />
              <RuleSlider label="Profit Split" value={split} min={70} max={95} step={5} suffix="%" onChange={setSplit} />
            </div>
            <div className="mt-4">
              <div className="mb-1 flex items-baseline justify-between">
                <p className="text-[10px] font-medium text-muted-foreground">Leverage</p>
                <span className="font-number text-sm font-bold">1:{leverage}</span>
              </div>
              {/* P80 §4 — free leverage selection over the SERVER-enforced stops
                  (ALLOWED_LEVERAGES in trading/store.ts validates every order;
                  the engine prices margin from the saved value). A slider instead
                  of the two fixed 1:100 / 1:500 chips — the range stays sensible
                  (1:10…1:500) and the exact selected value is shown above and in
                  the summary before purchase. */}
              <input
                type="range" min={0} max={LEVERAGES.length - 1} step={1}
                value={LEVERAGES.indexOf(leverage) < 0 ? LEVERAGES.indexOf(100) : LEVERAGES.indexOf(leverage)}
                aria-label="Leverage"
                onChange={(e) => setLeverage(LEVERAGES[Number(e.target.value)])}
                className="w-full accent-emerald-400"
              />
              <div className="flex justify-between font-number text-[9px] text-muted-foreground">
                {LEVERAGES.map((l) => (
                  <span key={l}>{l}</span>
                ))}
              </div>
            </div>

            {/* Phase 78 — REQUIRED Burn/Keep choice: two explicit cards, never
                a hidden checkbox. YES = base price · NO = +25% surcharge. */}
            <div className="mt-5">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <Flame className="h-3.5 w-3.5 text-orange-400" />Burn account after payout?
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button" onClick={() => setBurnChoice(true)} aria-pressed={burnChoice === true}
                  className={cn(
                    "rounded-xl border p-3 text-left transition-colors sm:p-3.5",
                    burnChoice === true ? "border-emerald-500/60 bg-emerald-500/10" : "border-border/60 bg-card/40 hover:border-emerald-500/40",
                  )}
                >
                  <span className="block text-xs font-bold uppercase tracking-wide text-emerald-400">YES — Burn</span>
                  <span className="mt-1 block text-[11px] leading-snug text-muted-foreground">
                    The account is terminated right after the first payout. You pay the base price.
                  </span>
                </button>
                <button
                  type="button" onClick={() => setBurnChoice(false)} aria-pressed={burnChoice === false}
                  className={cn(
                    "rounded-xl border p-3 text-left transition-colors sm:p-3.5",
                    burnChoice === false ? "border-amber-500/60 bg-amber-500/10" : "border-border/60 bg-card/40 hover:border-amber-500/40",
                  )}
                >
                  <span className="block text-xs font-bold uppercase tracking-wide text-amber-400">NO — Keep</span>
                  <span className="mt-1 block text-[11px] leading-snug text-muted-foreground">
                    The account stays active after payouts for continued trading — adds <b className="text-amber-300">+25%</b> to the price.
                  </span>
                </button>
              </div>
              {burnChoice === null && (
                <p className="mt-2 text-[10px] font-medium text-amber-400/90">Choose YES or NO to unlock the purchase.</p>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ---- Your Build ---- */}
      <Card className="h-fit border-border/60 bg-card/50 lg:sticky lg:top-6">
        <CardContent className="space-y-4 p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold">Your Build</h3>
            <span className={cn("rounded-full bg-gradient-to-r px-2.5 py-0.5 text-[10px] font-black tracking-wider text-black", tier.cls)}>
              {tier.label}
            </span>
          </div>

          <dl className="space-y-2">
            <SummaryRow k="Account Size" v={money(size)} strong />
            {kind !== "instant" && kind === "2step" && (
              <>
                <SummaryRow k="Step 1 Profit Target" v={`${money((size * target) / 100)} (${target} %)`} />
                <SummaryRow k="Step 2 Profit Target" v={`${money((size * target) / 200)} (${target / 2} %)`} />
              </>
            )}
            {kind === "1step" && (
              <SummaryRow k="Profit Target" v={`${money((size * target) / 100)} (${target} %)`} />
            )}
            {kind === "instant" && (
              <SummaryRow k="Evaluation" v="None (risk rules only)" />
            )}
            <SummaryRow k="Max. Drawdown" v={`${money((size * maxDd) / 100)} (${maxDd} %)`} />
            <SummaryRow k="Max. Daily Loss" v={`${money((size * dailyLoss) / 100)} (${dailyLoss} %)`} />
            <SummaryRow k="Profit Split" v={`${split} %`} />
            <SummaryRow k="Leverage" v={`1:${leverage}`} />
          </dl>

          {price.modifiers.length > 0 && (
            <div>
              <p className="mb-1.5 text-[10px] font-medium text-muted-foreground">Cost modifiers</p>
              <div className="flex flex-wrap gap-1.5">
                {price.modifiers.map((m: string) => (
                  <span key={m} className="rounded-full border border-amber-500/50 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-400">
                    {m}
                  </span>
                ))}
              </div>
            </div>
          )}
          <SummaryRow k="After payout" v={burnChoice === null ? "Choose YES or NO" : burnChoice ? "Burn (base price)" : "Keep (+25%)"} />

          <div className="rounded-xl border border-border/50 bg-card/60 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm text-muted-foreground">One-Time Payment</span>
              <span className="text-right">
                {/* P80 §3 — Instant sizes without an agreed owner price stay TBA
                    (server refuses the order too — never $0) */}
                {!priceMissing ? (
                  <>
                    {priceKnown && price.burnSurchargeUsd > 0 && (
                      <span className="mr-2 font-number text-xs text-muted-foreground line-through">{money2(price.baseUsd)}</span>
                    )}
                    <span className="font-number text-2xl font-bold">{money2(priceKnown ? price.priceUsd : price.baseUsd)}</span>
                  </>
                ) : (
                  <span className="font-number text-2xl font-bold">TBA</span>
                )}
              </span>
            </div>
            <p className="mt-1 text-[10px] text-muted-foreground">
              {priceMissing
                ? "This Instant size has no agreed price yet — pick $100,000 ($3,000) or another challenge type."
                : priceKnown
                  ? "Final price confirmed server-side at checkout (keep-after-payout adds +25%)."
                  : "Choose the Burn/Keep option in Optional Rules to see the final price."}
            </p>
          </div>

          {!CHALLENGES_ENABLED && (
            <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-center text-[11px] font-medium text-amber-400">
              Challenge purchases are temporarily unavailable — they will open at launch.
            </p>
          )}

          <Button
            className="w-full rounded-xl bg-emerald-500 font-semibold text-black hover:bg-emerald-400"
            disabled={!CHALLENGES_ENABLED || !priceKnown || priceMissing}
            onClick={submit}
          >
            {<><Rocket className="mr-2 h-4 w-4" />{priceMissing ? "Price TBA" : priceKnown ? <>Buy Now · {money2(price.priceUsd)}</> : "Choose Burn / Keep to continue"}</>}
          </Button>
          {!user && <p className="text-center text-[10px] text-muted-foreground">Sign in to purchase the account.</p>}

          <p className="text-center text-[10px] leading-4 text-muted-foreground">
            The account is created instantly with server-enforced rules. The engine enforces one
            evaluation phase today — the 2-Step format's Step 2 target activates with payouts.
          </p>
        </CardContent>
      </Card>
      <PropPurchaseDialog spec={purchaseSpec} onClose={() => setPurchaseSpec(null)} />
    </div>
  );
}
