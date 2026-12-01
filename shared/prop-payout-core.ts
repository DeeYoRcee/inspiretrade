/**
 * prop-payout-core — PHASE 91 pure payout engine (NO I/O, NO Firebase).
 *
 * Shared by the Firestore transaction layer (api/_src/trading/store.ts), the
 * route validators and the regression tests, so the eligibility, amount and
 * state-machine logic exists EXACTLY ONCE and is fully unit-testable.
 *
 * ---------------------------------------------------------------------------
 * DESIGN — how the PHASE 91 spec maps onto the EXISTING product
 * ---------------------------------------------------------------------------
 * · "Funded" ≡ AccountStatus "passed" (the evaluation completed). The codebase
 *   has no separate funded status and none is invented. "passed" accounts are
 *   trading-closed by the existing product rule ("Challenge passed — trading
 *   is disabled") — that condition is preserved, not weakened.
 * · Account KIND: "1step" | "2step" | "instant" — chosen and priced in the
 *   CustomAccountBuilder since P79 but never persisted. PHASE 91 persists it
 *   (orders.ts → CreateAccountOptions.kind → account doc). Legacy accounts are
 *   classified by their exact builder signature:
 *   Instant = profitTargetPct === 100 && maxTradingDays === 365 && minTradingDays === 0;
 *   label prefixes ("Instant $…", "1-Step $…", "2-Step $…") are the fallback.
 *   The codebase runs ONE evaluation cycle per challenge (no Phase 1/Phase 2
 *   state machine exists) — the payout gate (evaluation complete → funded)
 *   covers both marketing phases; nothing new is invented here.
 * · Profit SPLIT: stored on the account doc (payoutSplitPct, 70–95) at
 *   purchase; accounts without a stored split use the admin-configurable
 *   platform default (80). 2-Step has no hard-coded 80 anywhere — the stored
 *   value always wins, per spec.
 * · REALIZED profit only: balance − startingBalance. The balance moves on
 *   closed trades; floating P/L (equity) NEVER enters payout math.
 * · Ledger accounting prevents double payment: availableUsd =
 *   max(0, realizedProfit·split − paidTotal − reservedOpen). Paid amounts are
 *   immutable ledger rows; rejected rows release their reservation.
 * · BURN vs KEEP: burnAfterPayout already rides the purchase. Burning happens
 *   ONLY in the PAID transition (never on request/approve). Keep accounts
 *   return to "active" for a fresh evaluation cycle under the SAME rules
 *   (spec: "Allow further trading under the original account rules"); the
 *   paid-ledger accounting makes the same profit un-payable twice. The +25%
 *   surcharge was charged at purchase and is never charged again.
 * · MANUAL processing: the operator pays externally and records the
 *   reference. Nothing here pretends to transfer money.
 * ---------------------------------------------------------------------------
 */

import type { AccountStatus, PropRules } from "./trading-engine";

export type PropKind = "1step" | "2step" | "instant";

/** minimal account shape the core needs (subset of the Firestore doc) */
export interface PayoutAccount {
  kind?: PropKind | null;
  label?: string | null;
  type?: "DEMO" | "CHALLENGE" | string;
  status: AccountStatus;
  rules?: PropRules | null;
  adminSuspended?: boolean;
  burnAfterPayout?: boolean;
  payoutSplitPct?: number | null;
  balance: number;
  startingBalance: number;
  /** legacy P90.5 flag — a one-shot settled account can never payout again */
  payoutSettled?: boolean;
}

export interface PayoutSettings {
  /** minimum payout in USD (trader share) — safe default 50 */
  minPayoutUsd: number;
  /** days between PAID payouts per account — safe default 14, 0 = off */
  cooldownDays: number;
  /** split used when the account has none stored — safe default 80 */
  defaultProfitSplitPct: number;
}

export const PAYOUT_SETTINGS_DEFAULTS: PayoutSettings = {
  minPayoutUsd: 50,
  cooldownDays: 14,
  defaultProfitSplitPct: 80,
};

export const PROP_PAYOUT_STATES = ["pending", "approved", "paid", "rejected", "cancelled"] as const;
export type PayoutState = (typeof PROP_PAYOUT_STATES)[number];

const r2 = (v: number) => Math.round(v * 100) / 100;
const floor2 = (x: number): number => Math.floor(Number((x * 100).toFixed(4))) / 100; // P95: (x*100).toFixed(4) kills the 65.96→6595.999… float artifact
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** exact Instant builder signature (CustomAccountBuilder since P79) */
function matchesInstantSignature(rules: PropRules | null | undefined): boolean {
  return !!rules
    && rules.profitTargetPct === 100
    && rules.maxTradingDays === 365
    && rules.minTradingDays === 0;
}

/** classify an account: stored kind wins; legacy accounts are inferred */
export function inferAccountKind(acc: PayoutAccount): PropKind | null {
  if (acc.kind === "1step" || acc.kind === "2step" || acc.kind === "instant") return acc.kind;
  if (acc.rules && matchesInstantSignature(acc.rules)) return "instant";
  const label = String(acc.label || "");
  if (label.startsWith("Instant")) return "instant";
  if (label.startsWith("1-Step")) return "1step";
  if (label.startsWith("2-Step")) return "2step";
  return null;
}

/** the account's stored split (70–95) or the admin-configurable default */
export function resolveSplitPct(acc: PayoutAccount, settings: PayoutSettings): number {
  const v = Number(acc.payoutSplitPct);
  if (Number.isFinite(v) && v > 0) return clamp(Math.round(v), 70, 95);
  return clamp(Math.round(Number(settings.defaultProfitSplitPct) || PAYOUT_SETTINGS_DEFAULTS.defaultProfitSplitPct), 70, 95);
}

export interface PayoutLedgerRow {
  id: string;
  status: PayoutState;
  /** trader USD amount of this row */
  amountUsd: number;
  createdAt: number;
  paidAt?: number | null;
}

export interface PayoutSummary {
  kind: PropKind | null;
  eligible: boolean;
  /** human-readable reason when not eligible */
  reason: string | null;
  realizedProfit: number;
  splitPct: number;
  traderShare: number;
  firmShare: number;
  paidTotal: number;
  reservedUsd: number;
  availableUsd: number;
  minPayoutUsd: number;
  /** epoch ms when the cooldown lifts (null = no cooldown applies) */
  nextEligibleAt: number | null;
  burnAfterPayout: boolean;
}

/**
 * Server-authoritative payout summary. `now` is injected (pure/testable).
 * Floating P/L never enters: realized profit is balance − startingBalance.
 */
export function payoutSummary(
  acc: PayoutAccount,
  ledger: PayoutLedgerRow[],
  settings: PayoutSettings,
  now: number = Date.now(),
): PayoutSummary {
  const kind = inferAccountKind(acc);
  const realizedProfit = r2(Number(acc.balance) - Number(acc.startingBalance));
  const splitPct = resolveSplitPct(acc, settings);
  const traderShare = floor2((realizedProfit * splitPct) / 100);
  const firmShare = r2(realizedProfit - traderShare);

  const paidTotal = floor2(ledger.filter((l) => l.status === "paid")
    .reduce((s, l) => s + Number(l.amountUsd || 0), 0));
  const reserved = ledger.filter((l) => l.status === "pending" || l.status === "approved");
  const reservedUsd = floor2(reserved.reduce((s, l) => s + Number(l.amountUsd || 0), 0));
  const availableUsd = Math.max(0, floor2(traderShare - paidTotal - reservedUsd));

  const lastPaidAt = ledger.filter((l) => l.status === "paid" && l.paidAt)
    .reduce((m, l) => Math.max(m, Number(l.paidAt)), 0);
  const cooldownMs = Math.max(0, Number(settings.cooldownDays) || 0) * 86400_000;
  const nextEligibleAt = lastPaidAt && cooldownMs ? lastPaidAt + cooldownMs : null;

  // ---- eligibility -------------------------------------------------------
  let reason: string | null = null;
  if (acc.type !== "CHALLENGE" || !acc.rules) reason = "DEMO_ACCOUNTS_NO_PAYOUT";
  else if (acc.payoutSettled) reason = "LEGACY_SETTLED";
  else if (acc.adminSuspended) reason = "SUSPENDED";
  else if (acc.status === "failed") reason = "FAILED_ACCOUNT";
  else if (acc.status === "payout_burned") reason = "BURNED_ACCOUNT";
  else if (kind === "instant") {
    if (acc.status !== "active") reason = "NOT_FUNDED";
  } else if (acc.status !== "passed") {
    // 1-Step / 2-Step: payout is unavailable DURING the challenge — the
    // evaluation must complete (become funded) first
    reason = acc.status === "active" ? "CHALLENGE_NOT_COMPLETED" : "NOT_FUNDED";
  }
  if (!reason && nextEligibleAt && now < nextEligibleAt) reason = "COOLDOWN";

  return {
    kind,
    eligible: reason === null,
    reason,
    realizedProfit,
    splitPct,
    traderShare,
    firmShare,
    paidTotal,
    reservedUsd,
    availableUsd,
    minPayoutUsd: Math.max(0, Number(settings.minPayoutUsd) || 0),
    nextEligibleAt,
    burnAfterPayout: !!acc.burnAfterPayout,
  };
}

export interface RequestedPayout {
  ok: boolean;
  /** trader USD amount reserved for this payout (rounded down to cents) */
  amountUsd: number;
  error: string | null;
}

/**
 * Validate a requested trader amount against the summary. `max` (null/
 * undefined/NaN) requests the full available amount. Floor to cents so a
 * payout can never exceed the reserved pool by a rounding cent.
 */
export function validatePayoutRequest(
  summary: PayoutSummary,
  requestedUsd: number | null | undefined,
): RequestedPayout {
  if (!summary.eligible) return { ok: false, amountUsd: 0, error: summary.reason || "NOT_ELIGIBLE" };
  // ONLY null/undefined/NaN (a non-numeric input) means "the full available
  // amount" — a negative or zero NUMBER is junk input, not a max request
  // (P91.23: client-side manipulation must be rejected, never re-interpreted).
  const n = Number(requestedUsd);
  const wantsMax = requestedUsd == null || !Number.isFinite(n);
  if (wantsMax) {
    const amountUsd = floor2(summary.availableUsd);
    if (amountUsd < summary.minPayoutUsd) {
      return { ok: false, amountUsd, error: "BELOW_MIN_PAYOUT" };
    }
    return { ok: true, amountUsd, error: null };
  }
  const usd = Math.floor(n * 100) / 100;
  if (usd <= 0) return { ok: false, amountUsd: 0, error: "BAD_AMOUNT" };
  if (usd > summary.availableUsd) return { ok: false, amountUsd: 0, error: "EXCEEDS_AVAILABLE" };
  if (usd < summary.minPayoutUsd) return { ok: false, amountUsd: 0, error: "BELOW_MIN_PAYOUT" };
  return { ok: true, amountUsd: usd, error: null };
}

/** legal payout state transitions (the state machine) */
const TRANSITIONS: Record<PayoutState, PayoutState[]> = {
  pending: ["approved", "rejected", "cancelled", "paid"],
  approved: ["paid", "rejected"],
  paid: [],
  rejected: [],
  cancelled: [],
};

export function canTransition(from: PayoutState, to: PayoutState): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false;
}

export interface PayoutDoc {
  id: string;
  uid: string;
  aid: string;
  status: PayoutState;
  amountUsd: number;
  kind: PropKind | null;
  /** immutable snapshot at request time — client values are never trusted */
  snapshot: {
    balanceAtRequest: number;
    startingBalance: number;
    realizedProfit: number;
    splitPct: number;
    traderShare: number;
    firmShare: number;
    availableAtRequest: number;
    burnAfterPayout: boolean;
  };
  requestId: string | null;
  reference: string | null;
  note: string | null;
  createdAt: number;
  updatedAt: number;
  paidAt: number | null;
  /** append-only audit trail: every transition with actor + time */
  history: Array<{ at: number; from: PayoutState; to: PayoutState; by: string; note?: string | null }>;
}

export interface TransitionResult {
  ok: boolean;
  error: string | null;
  payout?: PayoutDoc;
  /** account-doc mutations the caller must apply inside the same transaction */
  accountPatch?: {
    status?: AccountStatus;
    burnedAt?: number;
    lastPayoutAt?: number;
    paidTotal?: number;
    payoutReservation?: null;
    payoutSettled?: boolean;
  };
}

/**
 * The ONE reducer for every admin transition. Pure: it takes the payout doc
 * + account (as of the transaction read) and returns the next payout doc and
 * the account patch. Idempotency and double-payment protection live here:
 *   · paid → anything is refused (an account can never be burned twice);
 *   · marking PAID twice returns an explicit ALREADY_PAID error;
 *   · rejection/cancellation releases the reservation (no account patch beyond
 *     clearing it — the ledger rows themselves stay immutable forever).
 */
export function transitionPayout(
  payout: PayoutDoc,
  to: PayoutState,
  opts: { by: string; now?: number; reference?: string | null; note?: string | null; account?: PayoutAccount },
): TransitionResult {
  const now = Number(opts.now) || Date.now();
  if (!canTransition(payout.status, to)) {
    if (payout.status === "paid" && to === "paid") return { ok: false, error: "ALREADY_PAID" };
    return { ok: false, error: "BAD_TRANSITION" };
  }
  if (to === "paid") {
    // the operator must record a real external transfer reference
    const reference = String(opts.reference || "").trim();
    if (!reference) return { ok: false, error: "REFERENCE_REQUIRED" };
    const account = opts.account;
    if (!account) return { ok: false, error: "ACCOUNT_REQUIRED" };
    // a legacy-settled or burned account can never pay again
    if (account.payoutSettled) return { ok: false, error: "LEGACY_SETTLED" };
    if (account.status === "payout_burned") return { ok: false, error: "BURNED_ACCOUNT" };
    const next: PayoutDoc = {
      ...payout,
      status: "paid",
      reference,
      note: opts.note ?? payout.note,
      paidAt: now,
      updatedAt: now,
      history: [...payout.history, { at: now, from: payout.status, to, by: opts.by, note: opts.note ?? null }],
    };
    // BURN only AFTER payment; KEEP returns to an active fresh cycle
    const burn = !!account.burnAfterPayout;
    const accountPatch: NonNullable<TransitionResult["accountPatch"]> = {
      payoutReservation: null,
      lastPayoutAt: now,
      payoutSettled: burn, // burn accounts are one-shot (legacy-compatible)
      ...(burn
        ? { status: "payout_burned" as AccountStatus, burnedAt: now }
        : { status: "active" as AccountStatus }),
    };
    return { ok: true, error: null, payout: next, accountPatch };
  }
  // approved / rejected / cancelled
  const next: PayoutDoc = {
    ...payout,
    status: to,
    note: opts.note ?? payout.note,
    updatedAt: now,
    history: [...payout.history, { at: now, from: payout.status, to, by: opts.by, note: opts.note ?? null }],
  };
  return {
    ok: true,
    error: null,
    payout: next,
    // approved keeps the reservation; rejected/cancelled release it
    accountPatch: to === "approved" ? undefined : { payoutReservation: null },
  };
}

/** decimal/currency normalization for any client-supplied amount string */
export function sanitizeAmountUsd(v: unknown): number | null {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.floor(n * 100) / 100;
}

/** PHASE 93 — the per-request payout certificate record (pure). Embedded on
 *  the payout doc and mirrored at payoutCertificates/{uid}/{pid}; status is
 *  "pending" at creation and follows the payout transition — it must never
 *  claim a completed payment while the request is pending. */
export interface PayoutCertificate {
  pid: string; uid: string; aid: string;
  kindLabel: string; accountSizeUsd: number;
  amountUsd: number; currency: "USD";
  traderName: string;
  status: "Pending" | "Approved" | "Rejected" | "Paid";
  createdAt: number;
  paidAt: number | null; reference: string | null;
}

export function payoutCertRecord(
  payout: Pick<PayoutDoc, "id" | "uid" | "aid" | "amountUsd" | "createdAt" | "status" | "reference" | "paidAt">,
  traderName: string, kindLabel: string, accountSizeUsd: number,
): PayoutCertificate {
  const st = payout.status === "paid" ? "Paid" : payout.status === "approved" ? "Approved"
    : payout.status === "rejected" ? "Rejected" : "Pending";
  return {
    pid: payout.id, uid: payout.uid, aid: payout.aid,
    kindLabel, accountSizeUsd, amountUsd: payout.amountUsd, currency: "USD",
    traderName, status: st, createdAt: payout.createdAt,
    paidAt: payout.paidAt ?? null, reference: payout.reference ?? null,
  };
}
