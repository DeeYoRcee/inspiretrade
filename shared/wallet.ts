/**
 * P75 — InspireTrade USD wallet + prop-order domain math (PURE — no node or
 * firebase imports; safe to import from the client bundle AND api bundles).
 *
 * Currency model: the account balance is `economy/{uid}.coins`, which has
 * ALWAYS been 1:1 with USD (the wallet displayed "1 INSP = $1"). Phase 75
 * makes USD the DISPLAY currency everywhere (no database migration, no
 * invented exchange rate — the internal value keeps its precision).
 *
 * The price model below promotes CustomAccountBuilder's placeholder list to
 * the OFFICIAL price list (it was the only pricing that ever existed) and adds
 * the Phase 75 burn-after-payout modifier: keeping the account alive after a
 * payout costs +25% of the base price at PURCHASE time; burning it is free.
 */

/** Account sizes the platform supports (server clamp: 5,000…5,000,000). */
// P247 (owner) — $500,000 and $1,000,000 join the custom sizes; the price
// tables below define their standard-configuration base prices.
export const PROP_SIZES = [5000, 10000, 25000, 50000, 100000, 200000, 500000, 1000000] as const;

/** Official 2-Step base price list in USD (owner's fixed table, Phase 78 —
 *  kept as the legacy export; the per-kind tables below are authoritative). */
export const PROP_BASE_PRICE_USD: Record<number, number> = {
  5000: 20,
  10000: 40,
  25000: 100,
  50000: 189,
  100000: 350,
  200000: 650,
  500000: 1400,
  1000000: 2550,
};

/**
 * P81 §2 — per-kind price tables (the owner's exact numbers). 2-Step keeps
 * the Phase 78 table; 1-Step keeps its own; Instant gets the owner's P81
 * table (supersedes the earlier $100,000=$3,000 pin). All bases still move
 * with the P79 custom-rule factors and the Burn/Keep +25% surcharge.
 */
export const PROP_PRICE_TABLES: Record<PropKind, Record<number, number | null>> = {
  // P247 — 2-Step: $500K=$1,400 / $1M=$2,550 · 1-Step: $2,300 / $4,350 ·
  // Instant: $6,100 / $11,100 (standard configuration: 6% DD, 3% daily,
  // 10% target, 80% split)
  "2step": { 5000: 20, 10000: 40, 25000: 100, 50000: 189, 100000: 350, 200000: 650, 500000: 1400, 1000000: 2550 },
  "1step": { 5000: 40, 10000: 75, 25000: 180, 50000: 300, 100000: 550, 200000: 1000, 500000: 2300, 1000000: 4350 },
  instant: { 5000: 109, 10000: 199, 25000: 439, 50000: 859, 100000: 1489, 200000: 2899, 500000: 6100, 1000000: 11100 },
};

/** Keeping the account alive after a payout = +25% of the base price. */
export const BURN_SURCHARGE_PCT = 25;

/** P81 §1 — the leverage stops the SERVER enforces (ALLOWED_LEVERAGES in
 *  trading/store.ts mirrors this list; admin settings may narrow it). */
export const LEVERAGE_STOPS = [10, 20, 30, 50, 100, 200, 500] as const;

/** Withdrawal/deposit limits (USD — coins are 1:1). P81 §3: withdraw min $10. */
export const MIN_WITHDRAW_USD = 10;
export const MIN_DEPOSIT_USD = 10;
export const MAX_DEPOSIT_USD = 100000;

export type PropKind = "2step" | "1step" | "instant";

export interface PropOrderSpec {
  /** simulated account size in USD (5,000…200,000) */
  size: number;
  kind: PropKind;
  /** profit target % (5–20; instant has no evaluation and ignores it) */
  profitTargetPct?: number | null;
  /** max drawdown % (4–10) */
  maxDrawdownPct?: number | null;
  /** max DAILY loss % (2–6) */
  dailyDrawdownPct?: number | null;
  /** profit split % (default 80) */
  profitSplitPct?: number | null;
  /** an admin-defined challenge type may pin its own price */
  challengeTypePriceUsd?: number | null;
  /** Phase 75 — NO (keep account after payout) adds the +25% surcharge */
  burnAfterPayout: boolean;
}

/** The account rules shape (structurally identical; type-only import keeps
 *  this module client-bundle safe). */
export type StoredRules = {
  dailyLossLimitPct: number | null;
  maxDrawdownPct: number | null;
  profitTargetPct: number | null;
  minTradingDays: number;
  maxLotsTotal: number | null;
  maxLotsPerOrder: number | null;
  maxOpenPositions: number | null;
  maxTradingDays: number | null;
};

/**
 * P79 — Custom-account rule pricing. The builder's DEFAULT rule set is the
 * "standard custom configuration" and prices exactly at the fixed USD table.
 * Every rule that deviates makes the challenge easier or harder for the firm
 * to support and moves the price by a transparent, linear, capped factor:
 *   · wider Max/Daily drawdown = more loss the firm underwrites → pricier;
 *   · lower profit target = payout reached sooner → pricier, higher = cheaper;
 *   · higher profit split = the trader keeps more of every payout → pricier.
 * Instant accounts have no evaluation — the profit target is not a payout
 * gate there and is never priced.
 */
export const CUSTOM_RULE_BASELINE = {
  profitTargetPct: 10,
  maxDrawdownPct: 6,
  dailyDrawdownPct: 3,
  profitSplitPct: 80,
} as const;

/** per-point price sensitivity (share of the base price per 1% of rule change) */
const RULE_SENSITIVITY = {
  maxDrawdownPct: 0.025, // ±2.5% price per ±1% Max DD (range 4–10 → ±10%)
  dailyDrawdownPct: 0.04, // ±4% price per ±1% Daily DD (range 2–6 → ±12%)
  profitTargetPct: 0.015, // ∓1.5% price per ±1% target (easier = pricier)
  profitSplitPct: 0.0075, // ±0.75% price per ±1% split (range 70–95 → ±11%)
} as const;

const RULE_FACTOR_CLAMP = {
  maxDrawdownPct: [0.85, 1.3] as const,
  dailyDrawdownPct: [0.82, 1.3] as const,
  profitTargetPct: [0.85, 1.2] as const,
  profitSplitPct: [0.9, 1.15] as const,
};
const TOTAL_FACTOR_CLAMP: [number, number] = [0.7, 1.6];

const round2 = (v: number) => Math.round(v * 100) / 100;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** one rule's price factor + its human-readable modifier line (null = baseline) */
function ruleFactor(
  value: number | null | undefined,
  baseline: number,
  sensitivity: number,
  clampRange: readonly [number, number],
  label: string,
  /** instant: the rule is not priced at all */
  skip: boolean,
  /** target-style inverted rules: BELOW baseline costs more */
  inverted: boolean,
): { factor: number; modifier: string | null } {
  const v = Number(value);
  if (skip || !Number.isFinite(v) || v === baseline) return { factor: 1, modifier: null };
  const delta = v - baseline;
  const raw = 1 + (inverted ? -1 : 1) * delta * sensitivity;
  const factor = clamp(raw, clampRange[0], clampRange[1]);
  const pct = Math.round((factor - 1) * 1000) / 10; // one decimal
  const sign = factor >= 1 ? "+" : "";
  return { factor, modifier: `${label} ${v}% (baseline ${baseline}%) ${sign}${pct}%` };
}

/**
 * P79 — the fixed USD table remains the price of the STANDARD custom
 * configuration; every deviating custom rule moves the price through
 * transparent capped factors. Server-authoritative: the server recomputes
 * this on every order — client values are display-only.
 */
export function computePropPriceUsd(spec: PropOrderSpec): {
  baseUsd: number;
  factor: number;
  modifiers: string[];
  priceUsd: number;
  burnSurchargeUsd: number;
} {
  const size = Math.round(Number(spec.size) || 0);
  // P80 — the per-kind table IS the price of the standard configuration
  // (null = the owner has not agreed a price for this size → unpurchasable).
  const base = PROP_PRICE_TABLES[spec.kind]?.[size] ?? 0;
  // An admin-defined challenge type may pin its own base price.
  const pinned = Number(spec.challengeTypePriceUsd);
  const effectiveBase = Number.isFinite(pinned) && pinned > 0 ? pinned : base;

  const isInstant = spec.kind === "instant";
  const parts = [
    ruleFactor(spec.maxDrawdownPct, CUSTOM_RULE_BASELINE.maxDrawdownPct, RULE_SENSITIVITY.maxDrawdownPct, RULE_FACTOR_CLAMP.maxDrawdownPct, "Max. Drawdown", false, false),
    ruleFactor(spec.dailyDrawdownPct, CUSTOM_RULE_BASELINE.dailyDrawdownPct, RULE_SENSITIVITY.dailyDrawdownPct, RULE_FACTOR_CLAMP.dailyDrawdownPct, "Daily Drawdown", false, false),
    ruleFactor(spec.profitTargetPct, CUSTOM_RULE_BASELINE.profitTargetPct, RULE_SENSITIVITY.profitTargetPct, RULE_FACTOR_CLAMP.profitTargetPct, "Profit Target", isInstant, true),
    ruleFactor(spec.profitSplitPct, CUSTOM_RULE_BASELINE.profitSplitPct, RULE_SENSITIVITY.profitSplitPct, RULE_FACTOR_CLAMP.profitSplitPct, "Profit Split", false, false),
  ];
  const rawFactor = parts.reduce((acc, p) => acc * p.factor, 1);
  // 4-dp factor keeps the documented per-point sensitivities exact (the
  // final price still rounds to cents below)
  const factor = clamp(Math.round(rawFactor * 10000) / 10000, TOTAL_FACTOR_CLAMP[0], TOTAL_FACTOR_CLAMP[1]);
  const modifiers = parts.map((p) => p.modifier).filter((m): m is string => m != null);
  if (factor !== 1) modifiers.unshift(`Custom rules ×${factor.toFixed(2)}`);

  const ruledBase = round2(effectiveBase * factor);
  // Phase 75/78 — burn-after-payout: YES = burn (base price); NO = keep
  // alive (+25% of the ruled base). The server recomputes this on every
  // order — the client value is display-only.
  const burnSurchargeUsd = spec.burnAfterPayout ? 0 : round2(ruledBase * (BURN_SURCHARGE_PCT / 100));
  // P80 — the $5 floor only applies when the table actually prices the size:
  // an unpinned Instant size must surface as 0 (TBA), never as a fake $5.
  const priceUsd = effectiveBase > 0 ? Math.max(5, round2(ruledBase + burnSurchargeUsd)) : 0;
  if (burnSurchargeUsd > 0) modifiers.push(`Keep after payout +${BURN_SURCHARGE_PCT}%`);
  return { baseUsd: effectiveBase, factor, modifiers, priceUsd, burnSurchargeUsd };
}

/** Validates a purchase spec (server-authoritative; inputs untrusted). */
export function validatePropSpec(spec: any): { ok: true; value: PropOrderSpec } | { ok: false; error: string } {
  const size = Math.round(Number(spec?.size));
  if (!PROP_SIZES.includes(size as any)) return { ok: false, error: "BAD_SIZE" };
  const kind = String(spec?.kind || "");
  if (!["2step", "1step", "instant"].includes(kind)) return { ok: false, error: "BAD_KIND" };
  // Phase 78 — the burn/keep choice is REQUIRED and explicit: an order
  // without a strict boolean can never be priced (fail-closed).
  if (typeof spec?.burnAfterPayout !== "boolean") return { ok: false, error: "BAD_BURN_CHOICE" };
  // P79 — the custom rule sliders' ranges, enforced server-side (the builder
  // UI mirrors them; anything outside is rejected, never silently clamped
  // into a price).
  const clampRule = (v: any, lo: number, hi: number) =>
    v == null ? null : Math.min(hi, Math.max(lo, Number(v)));
  const split = clampRule(spec?.profitSplitPct, 70, 95);
  const dd = clampRule(spec?.maxDrawdownPct, 4, 10);
  const dailyDd = clampRule(spec?.dailyDrawdownPct, 2, 6);
  const target = clampRule(spec?.profitTargetPct, 5, 20);
  const pinned = spec?.challengeTypePriceUsd == null ? null : Math.min(100000, Math.max(0, Number(spec.challengeTypePriceUsd)));
  return {
    ok: true,
    value: {
      size,
      kind: kind as PropKind,
      profitTargetPct: target,
      maxDrawdownPct: dd,
      dailyDrawdownPct: dailyDd,
      profitSplitPct: split,
      challengeTypePriceUsd: pinned,
      burnAfterPayout: spec.burnAfterPayout,
    },
  };
}

/**
 * PHASE 98.7 — build the rules object SERVER-SIDE that gets stored on a
 * purchased account. The four PRICED rules (max drawdown, daily drawdown,
 * profit target, split) come from the VALIDATED purchase spec — never from
 * the raw client `rules` payload — so a tampered order can no longer pay the
 * standard price and store looser rules (the pre-98.7 vulnerability: the
 * stored rules were the client's own object, clamped only to the generic
 * 1–50% ranges). Instant accounts get the canonical unreachable pseudo-target
 * (+100%, 365 days, 0 min days) applied SERVER-side — "no artificial
 * challenge target" stops depending on client honesty. Non-priced
 * constraints (min trading days, lot caps, position cap, period length) pass
 * through from the client rules and are clamped later by sanitizeRules.
 */
export function storedRulesFromSpec(
  spec: PropOrderSpec,
  clientRules: Record<string, unknown> | null,
): StoredRules {
  const passthrough = clientRules && typeof clientRules === "object" ? clientRules : {};
  const instant = spec.kind === "instant";
  const num = (v: unknown): number | null =>
    v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v);
  const int = (v: unknown): number | null => (num(v) == null ? null : Math.floor(Number(v)));
  return {
    dailyLossLimitPct: spec.dailyDrawdownPct ?? null,
    maxDrawdownPct: spec.maxDrawdownPct ?? null,
    profitTargetPct: instant ? 100 : spec.profitTargetPct ?? null,
    minTradingDays: instant ? 0 : Math.max(0, int(passthrough.minTradingDays) ?? 0),
    maxLotsTotal: num(passthrough.maxLotsTotal),
    maxLotsPerOrder: num(passthrough.maxLotsPerOrder),
    maxOpenPositions: int(passthrough.maxOpenPositions),
    maxTradingDays: instant ? 365 : num(passthrough.maxTradingDays),
  };
}

/** USD formatting shared by the client and admin surfaces ($1,234.56). */
export function formatUsdAmount(v: number, opts?: { compact?: boolean }): string {
  const n = Number(v) || 0;
  if (opts?.compact && Math.abs(n) >= 10000) {
    return `$${(n / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })}k`;
  }
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Webhook payment amount tolerance (cents) for underpaid/overpaid checks. */
export function amountsMatchUsd(a: number, b: number, toleranceUsd = 0.01): boolean {
  return Math.abs(Number(a) - Number(b)) <= toleranceUsd;
}

/** Order status machine (payments + prop orders share it). */
export type PayStatus = "pending" | "paid" | "failed" | "canceled" | "mismatch" | "expired";
