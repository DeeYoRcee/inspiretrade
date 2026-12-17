/**
 * P183 (owner) — the PURE prop-trade XP rules (no runtime dependencies, safe
 * to bundle/test anywhere). The api/_src/lib/trade-xp.ts grant engine imports
 * these and adds the server-side RTDB idempotent award on top.
 *
 * ELIGIBILITY (owner brief §1 — enforced server-side, never trusted from the
 * client):
 *  - only the official InspireTrade Prop Account ("CHALLENGE") qualifies —
 *    DEMO / practice / unknown account types never do;
 *  - Trade Replay is excluded STRUCTURALLY: replay trades live in the
 *    client-only replay engine (RTDB replaySessions) and never reach the
 *    server store, so they can never call this path at all;
 *  - only POSITIVE realized profit (≥ $1) awards XP — losses never deduct.
 * AMOUNT: 1 XP per $1 of realized profit (floor — partial dollars never
 * round up), computed from the realized PnL the trading engine itself
 * calculated; the client never submits an XP number. Partial closes are
 * naturally safe: every close event writes its own trade doc and the XP
 * idempotency key is that trade id.
 */

export const TRADE_PROFIT_XP_PER_DOLLAR = 1;

/** PURE — the eligibility rule. Only real Prop closes with ≥$1 profit qualify. */
export function tradeProfitXpEligible(accountType: string | null | undefined, pnl: number): boolean {
  if (accountType !== "CHALLENGE") return false;
  const v = Number(pnl);
  return Number.isFinite(v) && v >= 1;
}

/** PURE — base XP for one close: floor(realized profit) × 1 XP/$1. */
export function tradeProfitBaseXp(pnl: number): number {
  return Math.floor(Number(pnl) * TRADE_PROFIT_XP_PER_DOLLAR);
}
