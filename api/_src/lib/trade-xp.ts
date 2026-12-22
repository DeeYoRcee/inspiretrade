/**
 * P183 (owner) — PROP TRADING PROFIT XP: 1 XP for every $1 of REALIZED profit
 * on the user's official InspireTrade Prop Account (CHALLENGE type), awarded
 * once per close event through the central idempotent XP engine.
 *
 * ELIGIBILITY (enforced HERE, server-side, never trusted from the client):
 *  - account type MUST be "CHALLENGE" (the official Prop Account — accounts
 *    with prop rules). DEMO accounts never qualify.
 *  - Trade Replay can never qualify STRUCTURALLY: replay trades live in the
 *    client-only replay engine (RTDB replaySessions, shared/replay-engine.ts)
 *    and never pass through the server trading store — this module is called
 *    exclusively from the Firestore close paths in api/_src/trading/store.ts.
 *  - only POSITIVE realized profit awards XP (pnl >= $1 → floor(pnl) XP);
 *    losing trades NEVER deduct XP (no negative grants exist — the XP engine
 *    only adds).
 *  - partial closes: every close event writes its OWN immutable trade doc
 *    (Firestore auto-id), and the XP idempotency key is that trade id — the
 *    realized profit of each partial close is counted exactly once and
 *    already-realized lots can never be counted again.
 *  - duplicate close requests / reconnects / retries: the close paths are
 *    Firestore transactions (a retried close of an already-closed position
 *    404s), and the XP marker `xpGrants/trade_profit/trade:{tradeId}` is
 *    re-checked inside the RTDB transaction — a retry can never grant twice.
 *  - the XP AMOUNT is computed server-side from the realized PnL the engine
 *    itself calculated — the client never submits an XP number.
 *  - VIP tier multiplier applies centrally inside grantXpOnce (Pro 1.2×,
 *    Pro+ 1.5×, Premium 2×) — same single-source contract as every source.
 */
import { rtdb, logLedger } from "./firebase";
import { grantXpOnce } from "./xp-server";
import { tradeProfitXpEligible, tradeProfitBaseXp } from "../../../shared/trade-xp.ts";

export interface TradeXpCandidate {
  tradeId: string;
  positionId: string;
  pnl: number;
  accountType: string | null | undefined;
}

// the PURE rules (eligibility + amount) live in shared/trade-xp.ts —
// re-exported here for the API-side callers and re-export tests
export { tradeProfitXpEligible, tradeProfitBaseXp };

export interface TradeXpAward {
  baseTotal: number;
  gainedTotal: number;
  trades: number;
}

/**
 * Award the profit XP for a batch of close events (one call per close
 * transaction, AFTER the Firestore commit). Fire-and-forget safe: every
 * failure is logged and swallowed — XP can never break or roll back a
 * committed trade close, and the idempotency markers make a later retry
 * harmless.
 */
export async function awardTradeProfitXp(uid: string, candidates: TradeXpCandidate[]): Promise<TradeXpAward | null> {
  const eligible = (candidates || []).filter((c) => c && tradeProfitXpEligible(c.accountType, c.pnl) && c.tradeId);
  if (eligible.length === 0) return null;
  const now = Date.now();
  const award: TradeXpAward = { baseTotal: 0, gainedTotal: 0, trades: 0 };
  for (const c of eligible) {
    const base = tradeProfitBaseXp(c.pnl);
    if (base < 1) continue;
    try {
      const res = await grantXpOnce(rtdb(), uid, "trade_profit", `trade:${c.tradeId}`, base, now, (e) => logLedger(e as Record<string, unknown>));
      if (res.granted) {
        award.baseTotal += base;
        award.gainedTotal += res.gained;
        award.trades += 1;
      }
    } catch (e) {
      // non-fatal: the trade is committed; the marker simply stays absent so
      // nothing can double-grant, and the ledger records the failure path.
      console.error("[trade-xp] grant failed:", c.tradeId, e);
    }
  }
  return award.trades > 0 ? award : null;
}
