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
export const PROP_SIZES = [5000, 10000, 25000, 50000, 100000, 200000] as const;

/** Official base price list in USD (owner's fixed table, Phase 78 — replaces
 *  the Phase 75 placeholder list; the size is the ONLY base-price driver:
 *  no rule/kind modifiers are applied). */
export const PROP_BASE_PRICE_USD: Record<number, number> = {
  5000: 20,
  10000: 40,
  25000: 100,
  50000: 189,
  100000: 350,
  200000: 650,
};

/** Keeping the account alive after a payout = +25% of the base price. */
export const BURN_SURCHARGE_PCT = 25;

/** Withdrawal/deposit limits (USD — coins are 1:1). */
export const MIN_WITHDRAW_USD = 5;
export const MIN_DEPOSIT_USD = 10;
export const MAX_DEPOSIT_USD = 100000;

export type PropKind = "2step" | "1step" | "instant";

export interface PropOrderSpec {
  /** simulated account size in USD (5,000…200,000) */
  size: number;
  kind: PropKind;
  /** profit split % (default 80) */
  profitSplitPct?: number | null;
  /** max drawdown % (default 10) */
  maxDrawdownPct?: number | null;
  /** an admin-defined challenge type may pin its own price */
  challengeTypePriceUsd?: number | null;
  /** Phase 75 — NO (keep account after payout) adds the +25% surcharge */
  burnAfterPayout: boolean;
}

/** Mirrors CustomAccountBuilder.buildPrice exactly, then applies the burn modifier. */
/**
 * Phase 78 — the owner's fixed USD table IS the price: base by account size
 * only, plus the burn/keep modifier. No rule or format factors — any other
 * pricing is rejected. The pinned admin price remains for display presets.
 */
export function computePropPriceUsd(spec: PropOrderSpec): {
  baseUsd: number;
  factor: number;
  modifiers: string[];
  priceUsd: number;
  burnSurchargeUsd: number;
} {
  const size = Math.round(Number(spec.size) || 0);
  const base = PROP_BASE_PRICE_USD[size] ?? 0;
  // An admin-defined challenge type may pin its own base price.
  const pinned = Number(spec.challengeTypePriceUsd);
  const effectiveBase = Number.isFinite(pinned) && pinned > 0 ? pinned : base;
  // Phase 75/78 — burn-after-payout: YES = burn (base price); NO = keep
  // alive (+25% of the base price). The server recomputes this on every
  // order — the client value is display-only.
  const burnSurchargeUsd = spec.burnAfterPayout ? 0 : Math.round(effectiveBase * (BURN_SURCHARGE_PCT / 100) * 100) / 100;
  const priceUsd = Math.round((effectiveBase + burnSurchargeUsd) * 100) / 100;
  const modifiers: string[] = [];
  if (burnSurchargeUsd > 0) modifiers.push(`Keep after payout +${BURN_SURCHARGE_PCT}%`);
  return { baseUsd: effectiveBase, factor: 1, modifiers, priceUsd, burnSurchargeUsd };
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
  const split = spec?.profitSplitPct == null ? null : Math.min(95, Math.max(50, Number(spec.profitSplitPct)));
  const dd = spec?.maxDrawdownPct == null ? null : Math.min(50, Math.max(3, Number(spec.maxDrawdownPct)));
  const pinned = spec?.challengeTypePriceUsd == null ? null : Math.min(100000, Math.max(0, Number(spec.challengeTypePriceUsd)));
  return {
    ok: true,
    value: {
      size,
      kind: kind as PropKind,
      profitSplitPct: split,
      maxDrawdownPct: dd,
      challengeTypePriceUsd: pinned,
      burnAfterPayout: spec.burnAfterPayout,
    },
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
