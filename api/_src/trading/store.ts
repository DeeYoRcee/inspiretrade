/**
 * Trading store — all Firestore writes for the trading domain happen here,
 * server-side only (clients have zero direct access; firestore.rules denies
 * the whole domain to clients, the Admin SDK bypasses rules).
 *
 * Every mutation runs inside a Firestore transaction that first applies the
 * engine evaluator (SL/TP hits, pending triggers, stop-out) so the account is
 * always in a consistent, fully-evaluated state before and after the change.
 * Fills use the server price service — never a client-reported price.
 */
import { HttpError, firestore, rtdb, logLedger } from "../lib/firebase";
import * as adminNamespace from "firebase-admin";
const admin = (adminNamespace as any).default ?? adminNamespace;
import { pushNotif, pushTradeDigestNotif, utcDayKey, r2 } from "../lib/notify";
import { getPlatformSettings, writeAdminAlert } from "../lib/platform";
import { getInstrument } from "../../../shared/terminal";
import { marketHours } from "../../../shared/market-hours";
import { sanitizeAccountName, ACCOUNT_NAME_MAX } from "../../../shared/account-name";
import {
  DEFAULT_LEVERAGE, MIN_LOTS, MAX_LOTS, computeMetrics, evaluateAccount, exitPriceFor,
  positionPnlUsd, validateNewOrder, dayKey, evaluatePropRules, swapForPosition, nightsHeld,
  validateAgainstRules, validateOrderModify, validatePositionModify, periodExpired, bumpTradeStats, tradeBlockReason,
  roundToTick,
  type Quote, type PositionLike, type OrderLike, type OrderKind, type Side,
  type PropRules, type AccountStatus, type RuleEvaluation, type TradeStats,
  metricsWriteSkippable,
} from "../../../shared/trading-engine";
import { getQuotes, withConversionSymbols } from "./prices";
import { awardTradeProfitXp, type TradeXpCandidate } from "../lib/trade-xp";
import { transitionToPhase2, targetInfoFor, type TargetAccount, type TargetInfo } from "../../../shared/prop-target";
import { payoutCertRecord, type PayoutCertificate } from "../../../shared/prop-payout-core";
import { sendPayoutEmail } from "../lib/mail";
import {
  payoutSummary, validatePayoutRequest, transitionPayout,
  PAYOUT_SETTINGS_DEFAULTS, PROP_PAYOUT_STATES,
  type PayoutAccount, type PayoutSettings, type PayoutLedgerRow, type PayoutDoc, type PayoutState,
} from "../../../shared/prop-payout-core";

const MAX_ACCOUNTS = 100; // P223 — owner raised the prop-account ceiling from 20 to 100
const MAX_OPEN_POSITIONS = 30;
const MAX_PENDING_ORDERS = 30;
const TRADE_HISTORY_KEEP = 500;
const ALLOWED_LEVERAGES = [10, 20, 30, 50, 100, 200, 500];

// ---------------------------------------------------------------------------
// Firestore handles
// ---------------------------------------------------------------------------

const db = () => firestore();
const accountsCol = (uid: string) => db().collection("users").doc(uid).collection("accounts");
const posCol = (uid: string, aid: string) => accountsCol(uid).doc(aid).collection("positions");
const ordCol = (uid: string, aid: string) => accountsCol(uid).doc(aid).collection("orders");
const tradeCol = (uid: string, aid: string) => accountsCol(uid).doc(aid).collection("trades");
const eventCol = (uid: string, aid: string) => accountsCol(uid).doc(aid).collection("events");

/**
 * PHASE 62 §9 — server-side trading event audit log. Written INSIDE the
 * same Firestore transaction as the state mutation, so an event can never
 * exist without its effect (and vice versa) — duplicate records are
 * structurally impossible under tx semantics. Clients have no write path
 * to this collection: the authoritative execution history is append-only.
 */
function writeEventTx(
  tx: any, uid: string, aid: string,
  type: string, data: Record<string, unknown> = {},
) {
  tx.set(eventCol(uid, aid).doc(), {
    type,
    at: Date.now(),
    ...data,
  });
}

interface AccountDoc {
  label: string;
  /** P99.4 — custom display name (metadata only; never affects trading) */
  customName?: string | null;
  type: "DEMO" | "CHALLENGE";
  /** challenge template this account was assigned from (admin-managed) */
  challengeTypeId: string | null;
  challengeName: string | null;
  balance: number;
  startingBalance: number;
  leverage: number;
  status: AccountStatus;
  /** P248e — one-time stamp of the failed/payout_burned finish (30-day display TTL) */
  finishedAt?: number | null;
  /** prop-firm rules; null/absent for DEMO accounts */
  rules: PropRules | null;
  /** failed hard-breach reason (status failed) */
  failedReason: string | null;
  /** admin freeze — trading is blocked while set; rules still evaluate */
  adminSuspended: boolean;
  /** P92 — 2-Step phase machine ("phase1" → "phase2"); null = n/a */
  phase?: "phase1" | "phase2" | null;
  /** P92 — balance when phase 2 began (phase-2 eligible-profit base) */
  phaseStartBalance?: number | null;
  /** challenge period start (resets on reset) */
  startedAt: number;
  /** high-water mark for stats */
  peakEquity: number;
  /** dayKey → closed trades that day (minimum-trading-days rule) */
  tradingDays: Record<string, number>;
  /** running win/loss counters (server-side only) */
  stats: TradeStats;
  createdAt: number;
  dayStart: Record<string, number>;
  /** P113 — persisted last-computed metrics (the write-skip baseline) */
  metrics?: { balance: number; floatingPnl: number; equity: number; usedMargin: number; freeMargin: number; marginLevel: number | null; openCount: number; updatedAt?: number };
}

type StorePosition = PositionLike & { comment?: string | null; swapAccrued?: number; swapNights?: number; slModifiedAt?: number };

interface AccountState {
  id: string;
  account: AccountDoc;
  positions: StorePosition[];
  orders: OrderLike[];
  /** USD commission per closed lot from platform settings (0 = off) */
  commissionRate: number;
}

// ---------------------------------------------------------------------------
// Quote plumbing
// ---------------------------------------------------------------------------

/** Live two-sided quotes for every symbol the account touches (+ conversions). */
async function quotesForState(state: { positions: { symbol: string }[]; orders: { symbol: string }[] }, extra: string[] = []) {
  const symbols = withConversionSymbols([
    ...state.positions.map((p) => p.symbol),
    ...state.orders.map((o) => o.symbol),
    ...extra,
  ]);
  // P111 — a total price-feed failure (Binance IP ban, gold-api outage,
  // Yahoo down) must NEVER 5xx the reads: listAccounts and evaluate call this
  // for EVERY account on EVERY request — an empty quote set degrades honestly
  // (floating P/L 0, margin anchored to entry, evaluation skips unquoted
  // positions) while the ORDER path still fails loudly via requireQuote.
  const quotes = await getQuotes(symbols).catch(() => ({}) as Record<string, Quote>);
  const prices: Record<string, number> = {};
  for (const [sym, q] of Object.entries(quotes)) prices[sym] = q.mid;
  return { quotes, prices };
}

/** P203 — a risk-REDUCING close must never be trapped by a stale quote:
 *  the strict P179 gate made manual close / closeAll throw 503 NO_QUOTE for
 *  the whole provider outage (FX TrueFX down → the stale flag → minutes of
 *  unclosable positions — the owner's "orders can't be closed" report).
 *  Closes now fall back to the LAST KNOWN mid (bid/ask derived from it when
 *  the degraded feed omits them); order entry, modify and the automated
 *  evaluator keep the strict gate. A full no-quote symbol still refuses. */
function requireQuoteForClose(quotes: Record<string, Quote>, symbol: string): Quote {
  const fresh = filterExecutableQuotes(quotes, Date.now())[symbol];
  if (fresh) return fresh;
  const last = quotes[symbol];
  if (!last || !(last.mid > 0)) throw new HttpError(503, "NO_QUOTE", `No executable price for ${symbol} right now — try again`);
  console.warn(`[exec] close on degraded quote: ${symbol} (age ${Date.now() - (last.time || 0)}ms, stale=${(last as { stale?: boolean }).stale === true})`);
  return { ...last, bid: last.bid > 0 ? last.bid : last.mid, ask: last.ask > 0 ? last.ask : last.mid };
}

function requireQuote(quotes: Record<string, Quote>, symbol: string): Quote {
  // P179 (forensic audit P1) — the Phase-64 execution gate now covers EVERY
  // execution path, not only the automated evaluator: the order and manual
  // paths used to fill on stale-flagged Binance last-known quotes (served
  // during a circuit-open outage at unbounded age) and on 15-minute-delayed
  // FX fallbacks, while SL/TP/stop-out correctly refused the very same
  // prices. One gate here protects order entry, manual close, modify,
  // order-modify and closeAll with the documented "nothing ever executes on
  // a stale quote" contract (503 NO_QUOTE — the caller retries fresh).
  const q = filterExecutableQuotes(quotes, Date.now())[symbol];
  if (!q) throw new HttpError(503, "NO_QUOTE", `No executable price for ${symbol} right now — try again`);
  return q;
}

/**
 * PHASE 64 §9 — quotes the server is allowed to EXECUTE against.
 *
 * A price is executable only when the platform trusts its freshness:
 *  - live sources (Binance/gold spot/TrueFX): must be ≤ EXEC_STALE_MS old
 *    (their cache TTLs are 3-5s, so in practice they are always fresh);
 *  - `stale: true` quotes (PHASE 64 prices.ts flag — an FX symbol whose
 *    real-time TrueFX provider is DOWN and which fell back to the delayed
 *    Yahoo feed) must NEVER drive an execution: a 15-minute-delayed price
 *    would fabricate SL/TP fills, stop-outs and breach closures.
 *    Those positions are skipped + alerted instead of executed blind.
 *  - live:false Yahoo quotes for NON-FX instruments remain usable (they are
 *    the ONLY source for those symbols — hard-gating would leave exotic
 *    positions unmonitored forever); every execution against one is recorded
 *    (delayed-execution diagnostics) so provider outages stay visible.
 */
export const EXEC_STALE_MS = 120_000;

export function filterExecutableQuotes(quotes: Record<string, Quote>, now: number): Record<string, Quote> {
  const out: Record<string, Quote> = {};
  for (const [sym, q] of Object.entries(quotes)) {
    if (!q || !(q.mid > 0)) continue;
    if (q.live === true && now - (q.time || 0) > EXEC_STALE_MS) continue;
    if ((q as { stale?: boolean }).stale === true) continue;
    out[sym] = q;
  }
  return out;
}

/** Diagnostics counters returned to the caller of store.evaluate() so the
 *  cron can aggregate provider health into the monitoring document. */
export interface EvalDiag { skipped: number; delayed: number;
  /** P222 — detection-lag samples (ms past the last trusted quote) of this
   *  evaluation's automated closes; the cron aggregates mean/max into the
   *  monitoring document for trigger-to-settlement visibility. */
  lagSamples?: number[]; }

// ---------------------------------------------------------------------------
// Evaluation application (shared by every mutation)
// ---------------------------------------------------------------------------

interface CloseOutcome { symbol: string; side: Side; lots: number; entry: number; exit: number; pnl: number; swap: number; reason: string; openedAt: number; closedAt: number; positionId: string; commission?: number;
  // P238 — the TRIGGER LEVEL recorded next to the fill price (exit): makes
  // the trigger-vs-execution difference per trade auditable (offline gap
  // closes settle at the executable price, never silently at the trigger)
  sl?: number | null; tp?: number | null;
  /** P222 (owner PART 2 §5) — trigger-to-settlement latency on AUTOMATED
   *  closes (sl/tp/stopout): quoteAt = the executable quote's own timestamp
   *  (lastQuoteAt), detectedAt = the server evaluation instant
   *  (triggerDetectedAt ≈ closeRequestedAt — the close IS the settlement,
   *  one transaction), detectionLagMs = how far the trigger ran past the
   *  last trusted quote. settlementCompletedAt = closedAt (same commit).
   *  Manual closes never carry it (they are user-initiated, not triggers). */
  trigger?: { quoteAt: number | null; detectedAt: number; detectionLagMs: number | null } }

function writeTradeDoc(tx: any, uid: string, aid: string, o: CloseOutcome): string {
  // P183 — an EXPLICIT trade doc id, returned to the caller: it becomes the
  // XP idempotency key (xpGrants/trade_profit/trade:{id}) so every close
  // event — including each partial close — pays exactly once.
  const tid = tradeCol(uid, aid).doc().id;
  tx.set(tradeCol(uid, aid).doc(tid), { ...o });
  return tid;
}

/**
 * Record one realized close against the account: immutable trade doc +
 * trading-day count (min-days rule) + win/loss stats (dashboard/leaderboard).
 * CHALLENGE accounts also append a top-level leaderboardLog entry — the
 * public leaderboard must range-filter by close time, and TOP-LEVEL
 * collections keep the automatic single-field index (the trades COLLECTION
 * GROUP scope has no closedAt index exemption, which 500s that query).
 */
function recordClose(state: AccountState, tx: any, uid: string, aid: string, o: CloseOutcome): string {
  // platform commission (settings) is charged on top of the raw P/L
  const commission = Math.round((o.lots || 0) * (state.commissionRate || 0) * 100) / 100;
  if (commission > 0) {
    o.commission = commission;
    state.account.balance = Math.round((state.account.balance - commission) * 100) / 100;
  }
  const tradeId = writeTradeDoc(tx, uid, aid, o);
  writeEventTx(tx, uid, aid, "position_closed", {
    positionId: o.positionId ?? null, symbol: o.symbol, side: o.side, lots: o.lots,
    entry: o.entry, exit: o.exit, pnl: o.pnl, swap: o.swap, commission: o.commission ?? 0,
    reason: o.reason, openedAt: o.openedAt, closedAt: o.closedAt,
    trigger: o.trigger ?? null, // P222 — trigger-to-settlement latency
  });
  bumpTradingDay(state.account, o.closedAt);
  state.account.stats = bumpTradeStats(state.account.stats, o.pnl);
  // P155 — the daily trade-activity digest: ONE rolling notification per
  // account per UTC day (count + realized net accumulate atomically in the
  // RTDB transaction), so closed trades never flood the bell. Fire-and-forget
  // after the authoritative commit — never blocks or fails the close.
  void pushTradeDigestNotif(rtdb(), uid, `trade_digest_${aid}_${utcDayKey(o.closedAt)}`, 1, r2(o.pnl + o.swap));
  // P226 (owner) — an SL/TP close is a STANDALONE event the trader must see
  // immediately, even when the terminal is closed: ONE idempotent
  // notification per trade doc (the key embeds the trade doc id, so partial
  // closes and repeated evaluations can never duplicate) carrying the ACTUAL
  // server settlement values — never client-calculated numbers. Manual and
  // other closes keep the daily digest only. Best-effort: never blocks the
  // settlement transaction; push failure still leaves the in-app record.
  if (o.reason === "sl" || o.reason === "tp") {
    const hit = o.reason === "tp" ? "Take Profit Hit!" : "Stop Loss Hit!";
    const net = r2(o.pnl + o.swap - (o.commission || 0));
    const sign = net >= 0 ? "+" : "-";
    const entry = Number(o.entry), exit = Number(o.exit);
    const body = [
      `${String(o.symbol).toUpperCase()} ${String(o.side).toUpperCase()} position closed ${o.reason === "tp" ? "successfully" : "automatically"}.`,
      `Entry: ${Number.isFinite(entry) ? entry.toFixed(2) : String(o.entry)} | Exit: ${Number.isFinite(exit) ? exit.toFixed(2) : String(o.exit)}`,
      // P245 — the closing record also reports the position size
      `Size: ${Number(o.lots).toFixed(2)} lots`,
      `Realized PnL: ${sign}$${Math.abs(net).toFixed(2)}`,
    ].join("\n");
    const title = `${String(o.symbol).toUpperCase()} — ${hit}`;
    void pushNotif(rtdb(), uid, `sltp_${tradeId}`, {
      category: "trading", priority: "important", title, body, url: "/terminal", at: o.closedAt,
    });
    // P226 — browser push while the site is in the background / closed
    // (existing web-push infra). The user's tradeNotifs preference gates the
    // PUSH only — the in-app history record above always lands.
    void (async () => {
      try {
        const { sendUserPush, pushEnabledFor } = await import("../lib/webpush-server");
        if (await pushEnabledFor(uid, "tradeNotifs")) {
          await sendUserPush(uid, { title, body, url: "/terminal", tag: `sltp_${tradeId}` });
        }
      } catch { /* push is best-effort */ }
    })();
  }
  if (state.account.type === "CHALLENGE") {
    tx.set(firestore().collection("leaderboardLog").doc(), {
      at: o.closedAt,
      uid,
      aid,
      net: Math.round((o.pnl + o.swap - (o.commission || 0)) * 100) / 100,
    });
  }
  // P184 (owner) — LIFETIME PROFIT PRESTIGE counter: positive realized pnl
  // from CHALLENGE (prop) accounts only, incremented ATOMICALLY inside the
  // SAME transaction that writes the immutable trade doc. One increment per
  // close event → partial closes each count their own realized profit; a
  // loss never subtracts, swap/commission never touch it, demo/replay never
  // reach this path (account type gate). Qualification = ONE doc read of
  // prestigeProfit/{uid} (see lib/prestige.ts — thresholds stay server-only).
  if (state.account.type === "CHALLENGE" && o.pnl > 0) {
    tx.set(
      firestore().collection("prestigeProfit").doc(uid),
      // P205 — admin here is the firebase-admin NAMESPACE object (never
      // callable): admin() threw "TypeError: admin is not a function" inside
      // the close transaction, aborting EVERY profitable CHALLENGE close
      // (balance settlement rolled back, position stayed open, the client
      // saw the generic "Unexpected server error"). Plain property access.
      { total: admin.firestore.FieldValue.increment(o.pnl), updatedAt: o.closedAt },
      { merge: true },
    );
  }
  return tradeId;
}

/** Delete the leaderboardLog feed of one account (on authorized resets). */
export async function clearLeaderboardLog(aid: string) {
  const snap = await firestore().collection("leaderboardLog").where("aid", "==", aid).limit(500).get();
  if (snap.empty) return;
  const batch = firestore().batch();
  for (const d of snap.docs) batch.delete(d.ref);
  await batch.commit();
}

/**
 * Settle overnight swap owed by one position into the account balance
 * (whole UTC nights crossed minus the already-charged nights). Mutates the
 * position's swapAccrued/swapNights and the state balance in place; returns
 * the position's total accumulated swap (USD, signed).
 */
function settleSwap(state: AccountState, pos: StorePosition, now: number): number {
  const spec = getInstrument(pos.symbol);
  if (!spec) return pos.swapAccrued ?? 0;
  const nights = Math.max(nightsHeld(pos.openedAt, now), 0);
  const charged = pos.swapNights ?? 0;
  if (nights <= charged) return pos.swapAccrued ?? 0;
  const owed = swapForPosition(spec, pos.side, pos.lots, pos.openedAt + charged * 86_400_000, now);
  state.account.balance = Math.round((state.account.balance + owed) * 100) / 100;
  pos.swapAccrued = Math.round(((pos.swapAccrued ?? 0) + owed) * 100) / 100;
  pos.swapNights = nights;
  return pos.swapAccrued;
}

/**
 * Apply SL/TP exits + stop-out + pending fills to the in-transaction state.
 * Mutates state.positions / state.orders / state.account.balance and queues
 * all Firestore writes. Returns the realized close outcomes and fill count.
 *
 * Also runs, in order: (1) overnight swap accrual — whole UTC nights crossed
 * since the last charge are settled into the balance; (2) prop-rule checks —
 * a hard breach force-closes the book, cancels pendings and fails the
 * account, a satisfied target + flat book + enough trading days passes it.
 */
function applyEvaluationTx(
  tx: any, uid: string, aid: string, state: AccountState,
  quotes: Record<string, Quote>, prices: Record<string, number>,
): { closed: CloseOutcome[]; filled: number; ruleState: RuleEvaluation | null; diag: EvalDiag; xpCloses: TradeXpCandidate[] } {
  const leverage = state.account.leverage || DEFAULT_LEVERAGE;
  const now = Date.now();
  // PHASE 64 §9 — execution decisions run ONLY on quotes the server trusts;
  // display/margin math keeps the full set (margin anchors to entry when a
  // symbol is unquotable — the existing worst-case rule).
  const exec = filterExecutableQuotes(quotes, now);
  const diag: EvalDiag = { skipped: 0, delayed: 0 };
  for (const sym of Object.keys(quotes)) {
    if (!exec[sym]) diag.skipped++;
  }
  const result = evaluateAccount({
    balance: state.account.balance,
    positions: state.positions,
    orders: state.orders,
    quotes: exec,
    prices,
    leverage,
  });
  const closed: CloseOutcome[] = [];
  // P183 (owner) — realized-profit XP candidates (CHALLENGE accounts only;
  // awarded after the transaction commits, idempotent per trade id)
  const xpCloses: TradeXpCandidate[] = [];

  // ---- stop-out force-closes everything; otherwise close the SL/TP hits --
  // PHASE 64 §5 — a symbol with no trustworthy price must NOT abort the whole
  // stop-out (the old requireQuote throw killed evaluation for the account
  // when ONE symbol was unquotable): close what is quotable, record the rest.
  const toClose: { pos: StorePosition; exit: number; reason: string }[] = [];
  if (result.stopOut) {
    for (const p of state.positions) {
      const q = exec[p.symbol];
      if (!q) {
        diag.skipped++;
        writeEventTx(tx, uid, aid, "evaluation_skipped", { positionId: p.id, symbol: p.symbol, reason: "stopout_no_quote" });
        continue;
      }
      toClose.push({ pos: p, exit: exitPriceFor(p.side, q), reason: "stopout" });
    }
  } else {
    for (const e of result.exits) {
      const pos = state.positions.find((p) => p.id === e.positionId);
      if (pos) toClose.push({ pos, exit: e.exit, reason: e.reason });
    }
  }
  // delayed-source executions stay visible (PHASE 64 §12 provider health)
  for (const t of toClose) {
    if ((quotes[t.pos.symbol] as { source?: string })?.source === "yahoo") {
      diag.delayed++;
      void writeAdminAlert({
        type: "engine_error", severity: "warning",
        text: `Executed ${t.reason} on a DELAYED quote for ${t.pos.symbol}`,
        uid, details: { aid, symbol: t.pos.symbol },
      }, `delayed_execution:${t.pos.symbol}`, 30 * 60_000);
    }
  }
  for (const { pos, exit, reason } of toClose) {
    const spec = getInstrument(pos.symbol)!;
    const swap = settleSwap(state, pos, now);
    const pnl = positionPnlUsd(spec, pos.side, pos.lots, pos.entry, exit, prices);
    state.account.balance = Math.round((state.account.balance + pnl) * 100) / 100;
    // P222 — trigger latency measurement (sl/tp/stopout only): the gap
    // between the last TRUSTED quote and this detection is exactly the
    // monitoring-delay the owner needs to see; the cron aggregates it.
    const triggerQuote = exec[pos.symbol];
    closed.push({
      symbol: pos.symbol, side: pos.side, lots: pos.lots, entry: pos.entry, exit,
      pnl, swap, reason, openedAt: pos.openedAt, closedAt: now, positionId: pos.id,
      sl: pos.sl ?? null, tp: pos.tp ?? null, // P238 — trigger level vs fill price
      trigger: {
        quoteAt: (triggerQuote as { time?: number })?.time ?? null,
        detectedAt: now,
        detectionLagMs: (triggerQuote as { time?: number })?.time ? Math.max(0, now - (triggerQuote as { time?: number }).time!) : null,
      },
    });
    tx.delete(posCol(uid, aid).doc(pos.id));
    state.positions = state.positions.filter((p) => p.id !== pos.id);
  }
  for (const o of closed) {
    const tid = recordClose(state, tx, uid, aid, o);
    if (state.account.type === "CHALLENGE" && o.pnl >= 1) {
      xpCloses.push({ tradeId: tid, positionId: o.positionId, pnl: o.pnl, accountType: state.account.type });
    }
  }

  // P54 §4 — persist trailing-stop ratchet updates (only for positions that
  // are still open — an exit this tick wins, the next tick re-ratchets)
  for (const u of result.slUpdates || []) {
    const pos = state.positions.find((p) => p.id === u.positionId);
    if (!pos || pos.sl === u.sl) continue;
    pos.sl = u.sl;
    pos.slModifiedAt = now;
    tx.update(posCol(uid, aid).doc(pos.id), { sl: u.sl, slModifiedAt: now });
    writeEventTx(tx, uid, aid, "trailing_updated", {
      positionId: pos.id, symbol: pos.symbol, sl: u.sl,
    });
  }

  // ---- pending fills -------------------------------------------------------
  // Phase 27 §6: a pending order NEVER triggers against a frozen closed-market
  // quote (weekend FX/metals). The order stays armed and fills at the reopen —
  // no false executions while the provider has not actually updated.
  result.fills = result.fills.filter((f: any) => {
    const order = state.orders.find((o) => o.id === f.orderId);
    if (!order) return false;
    return marketHours(order.symbol).open;
  });
  // P54 §2 — expire stale pending orders (removed, not faked into history)
  for (const oid of result.expired || []) {
    const order = state.orders.find((o) => o.id === oid);
    if (!order) continue;
    tx.delete(ordCol(uid, aid).doc(oid));
    writeEventTx(tx, uid, aid, "order_expired", { orderId: oid, symbol: order.symbol });
    state.orders = state.orders.filter((o) => o.id !== oid);
  }
  for (const f of result.fills) {
    const order = state.orders.find((o) => o.id === f.orderId);
    if (!order) continue;
    const posRef = posCol(uid, aid).doc();
    const pos: StorePosition = {
      id: posRef.id, symbol: order.symbol, side: order.side, lots: order.lots,
      entry: f.entry, sl: order.sl, tp: order.tp, tsPct: order.tsPct ?? 0, openedAt: now,
      swapAccrued: 0, swapNights: 0,
    };
    tx.set(posRef, { symbol: pos.symbol, side: pos.side, lots: pos.lots, entry: pos.entry, sl: pos.sl, tp: pos.tp, tsPct: pos.tsPct, openedAt: pos.openedAt, swapAccrued: 0, swapNights: 0 });
    tx.delete(ordCol(uid, aid).doc(order.id));
    writeEventTx(tx, uid, aid, "pending_filled", {
      orderId: order.id, positionId: posRef.id, symbol: order.symbol, side: order.side,
      lots: order.lots, entry: f.entry, kind: order.kind, trigger: order.price,
    });
    state.orders = state.orders.filter((o) => o.id !== order.id);
    state.positions.push(pos);
  }

  // ---- swap accrual for positions that stay open ---------------------------
  for (const p of state.positions) {
    const spec = getInstrument(p.symbol);
    if (!spec) continue;
    const nights = Math.max(nightsHeld(p.openedAt, now), 0);
    if (nights > (p.swapNights ?? 0)) {
      const chargedNights = nights - (p.swapNights ?? 0);
      const swapBefore = p.swapAccrued ?? 0;
      settleSwap(state, p, now);
      tx.update(posCol(uid, aid).doc(p.id), { swapAccrued: p.swapAccrued, swapNights: p.swapNights });
      writeEventTx(tx, uid, aid, "swap_charged", {
        positionId: p.id, symbol: p.symbol, nights: chargedNights,
        amount: Math.round(((p.swapAccrued ?? 0) - swapBefore) * 100) / 100,
      });
    }
  }

  // ---- daily balance snapshot (for daily-drawdown rules) -------------------
  // PHASE 64 §8 — the anchor is the day-start EQUITY (balance + floating
  // P/L): floating profit held across UTC midnight previously escaped the
  // daily-drawdown denominator and let a losing day hide inside carry.
  const today = dayKey();
  const dayStart = { ...(state.account.dayStart || {}) };
  if (dayStart[today] == null) {
    const m0 = computeMetrics(state.account.balance, state.positions, exec, prices, leverage);
    dayStart[today] = Math.round(m0.equity * 100) / 100;
  }
  // P98.7 — prune stale anchors (keep the last 8 UTC days): the map used to
  // grow one key per day forever on long-lived accounts
  const dayKeys = Object.keys(dayStart).sort();
  if (dayKeys.length > 8) for (const k of dayKeys.slice(0, dayKeys.length - 8)) delete dayStart[k];
  state.account.dayStart = dayStart;

  // ---- prop-rule enforcement ----------------------------------------------
  let rules = state.account.rules ?? null;
  if (rules && state.account.status !== "failed") {
    const prevStatus = state.account.status || "active";
    const leverage2 = state.account.leverage || DEFAULT_LEVERAGE;
    const metrics = computeMetrics(state.account.balance, state.positions, quotes, prices, leverage2);
    // P92 — 2-Step phase machine: reaching the PHASE-1 target (flat book,
    // min days) moves the account to PHASE 2 (target ×0.5, profit re-based)
    // instead of passing; only phase 2 can pass and fund the account.
    const kind2step = (state.account as any).kind === "2step";
    const prePhase2 = kind2step && (state.account as any).phase !== "phase2";
    const preRules = prePhase2 ? rules : rules;
    const preEval = prePhase2 ? evaluatePropRules({
      rules: preRules,
      status: state.account.status || "active",
      balance: state.account.balance,
      equity: metrics.equity,
      startingBalance: state.account.startingBalance,
      dayStartBalance: dayStart[today] ?? state.account.balance,
      peakEquity: state.account.peakEquity ?? state.account.balance,
      tradingDays: Object.keys(state.account.tradingDays || {}).length,
      openPositions: state.positions.length,
      openLots: state.positions.reduce((s, p) => s + p.lots, 0),
      periodExpired: false, // phase transitions never fire the expiry path
    }) : null;
    if (preEval?.canPass) {
      const tr = transitionToPhase2(state.account as TargetAccount);
      if (tr) {
        state.account.phase = tr.phase;
        state.account.phaseStartBalance = tr.phaseStartBalance;
        state.account.rules = tr.rules;
        rules = tr.rules;
        writeEventTx(tx, uid, aid, "phase2_entered", {
          phase1TargetUsd: Math.round((metrics.equity - state.account.startingBalance) * 100) / 100,
          phase2TargetPct: tr.rules.profitTargetPct,
          phaseStartBalance: tr.phaseStartBalance,
        });
        void writeAdminAlert({
          type: "account_state", severity: "info",
          text: `2-Step PHASE 2 entered — account ${aid} (${uid}); target now ${tr.rules.profitTargetPct}%`,
        }).catch(() => {});
      }
    }

    const ruleState = evaluatePropRules({
      rules,
      status: state.account.status || "active",
      balance: state.account.balance,
      equity: metrics.equity,
      startingBalance: state.account.startingBalance,
      targetBaseBalance: (state.account as any).phase === "phase2"
        ? (state.account as any).phaseStartBalance || state.account.startingBalance
        : undefined,
      dayStartBalance: dayStart[today] ?? state.account.balance,
      peakEquity: state.account.peakEquity ?? state.account.balance,
      tradingDays: Object.keys(state.account.tradingDays || {}).length,
      openPositions: state.positions.length,
      openLots: state.positions.reduce((s, p) => s + p.lots, 0),
      periodExpired: periodExpired(rules, state.account.startedAt || state.account.createdAt, now),
    });
  state.account.peakEquity = ruleState.peakEquity;
  state.account.status = ruleState.status;
  state.account.failedReason = ruleState.status === "failed" ? ruleState.failedReason : null;
    // admin notifications on PASSED / FAILED transitions (fire-and-forget —
    // must never block or fail the trading transaction)
    if (ruleState.status !== prevStatus && ruleState.status === "passed") {
      void writeAdminAlert({
        type: "challenge_passed", severity: "info",
        text: `Challenge PASSED — profit target reached on ${state.account.challengeName || state.account.label}`,
        uid, details: { aid, balance: state.account.balance },
      });
    } else if (ruleState.status !== prevStatus && ruleState.status === "failed") {
      // P248e (owner) — stamp WHEN the challenge finished (one-time). The
      // Prop Firm page hides finished accounts from the Finished section 30
      // days after this stamp (records are kept — display-only cleanup).
      state.account.finishedAt = Date.now();
      void writeAdminAlert({
        type: "challenge_failed", severity: "critical",
        text: `Challenge FAILED — ${state.account.failedReason || "rule breached"}`,
        uid, details: { aid, reason: state.account.failedReason },
      });
    }
    // P98.7 — notify the TRADER through the existing site-notification system
    // (same channel the payout decisions use). Idempotent by notifId — a
    // repeated evaluation can never duplicate the event; transition-guarded
    // above so it fires exactly once per status change.
    if (ruleState.status !== prevStatus && (ruleState.status === "failed" || ruleState.status === "passed")) {
      const failed = ruleState.status === "failed";
      rtdb().ref(`notifications/${uid}/challenge_${ruleState.status}_${aid}`).update({
        category: "challenges",
        priority: "important", // P155 — challenge status is an important event
        title: failed
          ? `Challenge failed — ${state.account.challengeName || state.account.label}`
          : `Challenge passed — ${state.account.challengeName || state.account.label}`,
        body: failed
          ? `${state.account.failedReason || "A risk rule was breached"} — trading on this account is disabled.`
          : "Congratulations — the profit target was reached and your funded account is activated. Payout options are unlocked on the Prop Firm page.",
        url: "/prop-firm",
        at: Date.now(),
        readAt: null,
      }).catch(() => { /* best-effort — never block the trading transaction */ });
    }

    // P155 — RISK WARNINGS from the authoritative rule engine (only real
    // computed metrics; idempotent keys so a re-evaluation never duplicates):
    // daily-loss approaching (≥80% of the limit) fires once per UTC day,
    // max-drawdown approaching (≥80%) fires once per account and is CRITICAL
    // (financial/imminent-drawdown — never suppressible).
    if (ruleState.status === "active" || !ruleState.status) {
      const dayKey = utcDayKey(Date.now());
      if (Number(ruleState.dailyLossLimitUsd) > 0 && Number(ruleState.dailyLossUsed) >= 0.8) {
        void pushNotif(rtdb(), uid, `warn_dailyloss_${aid}_${dayKey}`, {
          category: "trading",
          priority: "important",
          title: `Daily loss limit approaching — ${state.account.challengeName || state.account.label}`,
          body: `Today's loss is $${Math.abs(Number(ruleState.dailyLossUsd)).toFixed(2)} of the -$${Number(ruleState.dailyLossLimitUsd).toFixed(2)} limit (${Math.round(Number(ruleState.dailyLossUsed) * 100)}% used). Consider pausing trading today.`,
          url: "/prop-firm",
        });
      }
      if (Number(ruleState.maxDrawdownUsd) > 0 && Number(ruleState.drawdownUsed) >= 0.8) {
        void pushNotif(rtdb(), uid, `warn_maxdd_${aid}`, {
          category: "trading",
          priority: "critical",
          title: `Maximum drawdown warning — ${state.account.challengeName || state.account.label}`,
          body: `Drawdown is $${Math.abs(Number(ruleState.drawdownUsd ?? 0)).toFixed(2)} of the -$${Number(ruleState.maxDrawdownUsd).toFixed(2)} maximum (${Math.round(Number(ruleState.drawdownUsed) * 100)}% used). Trading further risks failing the challenge.`,
          url: "/prop-firm",
        });
      }
    }

    if (ruleState.hardBreach) {
      // terminate the account: close the whole book at market, kill pendings.
      // PHASE 64 §8 — same partial-close discipline as stop-out: a symbol
      // without a trustworthy price is skipped + recorded, it does not abort
      // the breach handling for the rest of the book (status change is the
      // authoritative outcome either way — no new trades are possible on a
      // failed account).
      writeEventTx(tx, uid, aid, "challenge_breached", {
        reason: ruleState.failedReason || null, status: ruleState.status,
      });
      const remaining: StorePosition[] = [];
      for (const p of state.positions) {
        const q = exec[p.symbol];
        if (!q) {
          diag.skipped++;
          writeEventTx(tx, uid, aid, "evaluation_skipped", { positionId: p.id, symbol: p.symbol, reason: "breach_no_quote" });
          remaining.push(p);
          continue;
        }
        const spec = getInstrument(p.symbol)!;
        const swap = settleSwap(state, p, now);
        const exit = exitPriceFor(p.side, q);
        const pnl = positionPnlUsd(spec, p.side, p.lots, p.entry, exit, prices);
        state.account.balance = Math.round((state.account.balance + pnl) * 100) / 100;
        const outcome: CloseOutcome = {
          symbol: p.symbol, side: p.side, lots: p.lots, entry: p.entry, exit,
          pnl, swap, reason: "rule-breach", openedAt: p.openedAt, closedAt: now, positionId: p.id,
        };
        closed.push(outcome);
        const breachTid = recordClose(state, tx, uid, aid, outcome);
        if (state.account.type === "CHALLENGE" && outcome.pnl >= 1) {
          xpCloses.push({ tradeId: breachTid, positionId: outcome.positionId, pnl: outcome.pnl, accountType: state.account.type });
        }
        tx.delete(posCol(uid, aid).doc(p.id));
      }
      state.positions = remaining;
      for (const o of state.orders) tx.delete(ordCol(uid, aid).doc(o.id));
      state.orders = [];
    }
    diag.lagSamples = closed.filter((c) => c.trigger?.detectionLagMs != null).map((c) => c.trigger!.detectionLagMs as number);
    return { closed, filled: result.fills.length, ruleState, diag, xpCloses };
  }

  diag.lagSamples = closed.filter((c) => c.trigger?.detectionLagMs != null).map((c) => c.trigger!.detectionLagMs as number);
  return { closed, filled: result.fills.length, ruleState: null, diag, xpCloses };
}

/** Count the day of a closed trade toward the minimum-trading-days rule. */
function bumpTradingDay(account: AccountDoc, closedAt: number) {
  const key = dayKey(closedAt);
  const days = { ...(account.tradingDays || {}) };
  days[key] = (days[key] || 0) + 1;
  account.tradingDays = days;
}

/** Persist account balance/dayStart + cached metrics after evaluation. */
function persistAccountTx(tx: any, uid: string, aid: string, state: AccountState, quotes: Record<string, Quote>, prices: Record<string, number>, force = false) {
  const leverage = state.account.leverage || DEFAULT_LEVERAGE;
  const metrics = computeMetrics(state.account.balance, state.positions, quotes, prices, leverage);
  // P113 — skip the doc write when nothing changed and the stamp is young:
  // the 10s client heartbeat + the cron sweep used to write an IDENTICAL doc
  // for every idle account (flat equity, no closes). Governance changes and
  // closes pass force=true and always write.
  if (!force && metricsWriteSkippable(state.account.metrics, metrics, Date.now())) return metrics;
  tx.update(accountsCol(uid).doc(aid), {
    // PHASE 64 §12 — per-account freshness: the monitoring surface can list
    // accounts the scheduler has not reached for too long.
    lastEvaluatedAt: Date.now(),
    balance: state.account.balance,
    dayStart: state.account.dayStart,
    status: state.account.status || "active",
    rules: state.account.rules ?? null,
    failedReason: state.account.failedReason ?? null,
    finishedAt: state.account.finishedAt ?? null,
    peakEquity: state.account.peakEquity ?? state.account.balance,
    tradingDays: state.account.tradingDays || {},
    stats: state.account.stats || { totalTrades: 0, wins: 0, losses: 0 },
    adminSuspended: !!state.account.adminSuspended,
    startedAt: state.account.startedAt || state.account.createdAt || Date.now(),
    challengeTypeId: state.account.challengeTypeId ?? null,
    challengeName: state.account.challengeName ?? null,
    balanceUpdatedAt: Date.now(),
    metrics: { ...metrics, updatedAt: Date.now() },
  });
  return metrics;
}

// ---------------------------------------------------------------------------
// Read model
// ---------------------------------------------------------------------------

async function readState(uid: string, aid: string): Promise<AccountState> {
  const accSnap = await accountsCol(uid).doc(aid).get();
  if (!accSnap.exists) throw new HttpError(404, "NO_ACCOUNT", "Account not found");
  const [posSnap, ordSnap, settings] = await Promise.all([
    posCol(uid, aid).get(),
    ordCol(uid, aid).get(),
    getPlatformSettings(),
  ]);
  const positions = posSnap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
  const orders = ordSnap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
  return {
    id: aid,
    account: accSnap.data() as AccountDoc,
    positions,
    orders,
    commissionRate: settings.commissionPerLotUsd || 0,
  };
}

// ---------------------------------------------------------------------------
// PHASE 91 — PROP ACCOUNT PROFIT PAYOUT SYSTEM (server-authoritative)
//
// Money never moves inside this system: the operator pays externally and
// records the transfer reference (the published product is manual-payout —
// SeoLandingPages: "every payout is reviewed and paid by the operator
// manually"). The ledger (accounts/{aid}/payouts/{pid}) is append-only:
// status transitions ride shared/prop-payout-core.transitionPayout, and the
// Firestore transaction below makes eligibility + reservation + ledger write
// atomic (no double request, no double payment, safe release on rejection).
// ---------------------------------------------------------------------------

const payoutCol = (uid: string, aid: string) => accountsCol(uid).doc(aid).collection("payouts");
// P98.7 — payout certificates are no longer stored at request time; the read
// model derives them from the payout ledger (approval issues the certificate).
// payoutCertificates/{uid}/certs is only written by the APPROVE paths as an
// audit mirror.
const payoutMirror = (pid: string) => rtdb().ref(`propPayoutIndex/${pid}`);

function payoutSettingsOf(s: Awaited<ReturnType<typeof getPlatformSettings>>): PayoutSettings {
  return {
    minPayoutUsd: s.propPayout?.minPayoutUsd ?? PAYOUT_SETTINGS_DEFAULTS.minPayoutUsd,
    cooldownDays: s.propPayout?.cooldownDays ?? PAYOUT_SETTINGS_DEFAULTS.cooldownDays,
    defaultProfitSplitPct: s.propPayout?.defaultProfitSplitPct ?? PAYOUT_SETTINGS_DEFAULTS.defaultProfitSplitPct,
  };
}

/** human messages for the pure-core validation errors */
const PAYOUT_ERROR_TEXT: Record<string, string> = {
  CHALLENGE_NOT_COMPLETED: "Payout unlocks after the challenge evaluation completes (funded).",
  NOT_FUNDED: "The account is not funded — complete the challenge first.",
  FAILED_ACCOUNT: "Failed accounts cannot request payouts.",
  BURNED_ACCOUNT: "This account was burned after a payout — no further payouts.",
  SUSPENDED: "The account is suspended by an administrator.",
  DEMO_ACCOUNTS_NO_PAYOUT: "Demo accounts carry no payout.",
  LEGACY_SETTLED: "This account already received its one-time payout.",
  COOLDOWN: "The next payout unlocks after the cooldown between payouts.",
  EXCEEDS_AVAILABLE: "The requested amount exceeds the available payout.",
  BELOW_MIN_PAYOUT: "The requested amount is below the minimum payout.",
  BAD_AMOUNT: "Enter a valid payout amount.",
  NOT_ELIGIBLE: "The account is not eligible for a payout yet.",
};

async function payoutLedger(uid: string, aid: string): Promise<PayoutDoc[]> {
  const snap = await payoutCol(uid, aid).get();
  return snap.docs.map((d: any) => ({ id: d.id, ...(d.data() as Omit<PayoutDoc, "id">) }));
}

/** keep the admin mirror row in sync with the authoritative payout doc */
async function mirrorPayout(payout: PayoutDoc, extra: Record<string, unknown> = {}) {
  await payoutMirror(payout.id).set({
    pid: payout.id, uid: payout.uid, aid: payout.aid,
    status: payout.status, amountUsd: payout.amountUsd, kind: payout.kind,
    reference: payout.reference ?? null, note: payout.note ?? null,
    createdAt: payout.createdAt, updatedAt: payout.updatedAt, paidAt: payout.paidAt,
    ...extra,
  }).catch(() => {});
}

/** the full payout surface for one account (summary + immutable history) */
/* P265 — Firestore read-quota audit: the payout surfaces were UNCACHED and
   payoutCertificatesRead/payoutHistoryRead did 1 accounts read + 1 ledger
   query PER ACCOUNT on every call. With react-query refetches and retries
   that multiplied into the quota-exceeded errors on the Payouts panel.
   These are display-only reads → a small per-uid TTL cache (60s) is safe:
   payout STATE changes only through payout-request/cancel/admin actions,
   and those flows keep reading through to Firestore (cache-free). */
const payoutCache = new Map<string, { at: number; val: unknown }>();
const PAYOUT_CACHE_TTL = 60_000;
function cachedPayout<T>(key: string, run: () => Promise<T>): Promise<T> {
  const hit = payoutCache.get(key);
  if (hit && Date.now() - hit.at < PAYOUT_CACHE_TTL) return Promise.resolve(hit.val as T);
  return run().then((val) => {
    payoutCache.set(key, { at: Date.now(), val });
    if (payoutCache.size > 400) {
      const cutoff = Date.now() - PAYOUT_CACHE_TTL;
      for (const [k, v] of payoutCache) if (v.at < cutoff) payoutCache.delete(k);
    }
    return val;
  });
}

async function payoutSummaryReadInner(uid: string, aid: string) {
  const [accSnap, settings] = await Promise.all([
    accountsCol(uid).doc(aid).get(), getPlatformSettings(),
  ]);
  if (!accSnap.exists) throw new HttpError(404, "NO_ACCOUNT", "Account not found");
  const acc = (accSnap.data() || {}) as Record<string, any>;
  const ledger = await payoutLedger(uid, aid);
  // P98.7 — certificates are DERIVED from the payout ledger, not stored: the
  // owner's APPROVAL issues a certificate (approved|paid only). Requests and
  // rejections never mint one, and legacy P93 "Pending" certificates are no
  // longer served.
  const certificates: Record<string, PayoutCertificate> = {};
  // P112 — the certificate must carry the trader's SITE NAME: prefer the
  // account's display name, then the challenge name, then the RTDB profile.
  // P113.4 — profile.displayName (the Firebase-Auth nick the whole site
  // shows as the trader's name) comes BEFORE the @username handle: a payout
  // certificate must never present a raw handle when the trader has a real
  // name. "Trader" stays the last resort when nothing is set at all.
  let trader = String((acc as any).displayName || acc.challengeName || "");
  if (!trader) {
    try {
      const prof = await rtdb().ref(`users/${uid}/profile`).get();
      const v = prof?.val?.() || {};
      trader = typeof v.displayName === "string" ? v.displayName.trim() : "";
      if (!trader) {
        const uname = v.username ?? v.usernameKey;
        if (typeof uname === "string" && uname.trim()) trader = uname.trim();
      }
    } catch { /* profile unavailable — keep the fallback chain */ }
  }
  if (!trader) trader = "Trader";
  for (const p of ledger) {
    if (p.status !== "approved" && p.status !== "paid") continue;
    const kl = p.kind === "instant" ? "Instant" : p.kind === "1step" ? "1-Step" : p.kind === "2step" ? "2-Step" : "Custom";
    certificates[p.id] = payoutCertRecord(p, trader, kl, Number(p.snapshot?.startingBalance ?? acc.startingBalance) || 0);
  }
  const summary = payoutSummary(acc as PayoutAccount, ledger, payoutSettingsOf(settings));
  return { summary, history: ledger.sort((a, b) => b.createdAt - a.createdAt), certificates };
}
/** P265 — cached public entry (mutations bypass the cache). */
export function payoutSummaryRead(uid: string, aid: string) {
  return cachedPayout(`sum:${uid}:${aid}`, () => payoutSummaryReadInner(uid, aid));
}

/** P112.4 — the user's payout CERTIFICATE HISTORY across ALL their accounts
 *  (newest first): one accounts-list read + one tiny ledger read per account,
 *  deriving the exact same certificate records the per-account payout surface
 *  serves (approved|paid only — rejections never mint one). Own-subtree only:
 *  every path is under users/{uid}/…. */
async function payoutCertificatesReadInner(uid: string) {
  const accs = await accountsCol(uid).get();
  // P113.4 — the trader's SITE NAME once per call (profile.displayName, then
  // the @username handle) so every certificate row carries the real name
  // instead of a bare "Trader" or a raw handle
  let siteName = "";
  try {
    const prof = await rtdb().ref(`users/${uid}/profile`).get();
    const v = prof?.val?.() || {};
    siteName = typeof v.displayName === "string" ? v.displayName.trim() : "";
    if (!siteName && typeof v.username === "string") siteName = v.username.trim();
  } catch { /* profile unavailable — keep the per-account fallback */ }
  // P265 — ledgers fetched in PARALLEL (N sequential Firestore reads became
  // one concurrent batch; same rows, same derivation, just not serialized)
  const rows = await Promise.all(accs.docs.map(async (d: any) => {
    const acc = (d.data() || {}) as Record<string, any>;
    const ledger = await payoutLedger(uid, d.id);
    const name = String(acc.displayName || acc.challengeName || siteName || "Trader");
    return ledger
      .filter((p) => p.status === "approved" || p.status === "paid")
      .map((p) => {
        const kl = p.kind === "instant" ? "Instant" : p.kind === "1step" ? "1-Step" : p.kind === "2step" ? "2-Step" : "Custom";
        return {
          ...payoutCertRecord(p, name, kl, Number(p.snapshot?.startingBalance ?? acc.startingBalance) || 0),
          accountName: name,
        } as PayoutCertificate & { accountName: string };
      });
  }));
  const out = rows.flat();
  out.sort((a, b) => b.createdAt - a.createdAt);
  return { certificates: out };
}
/** P265 — cached public entry (mutations bypass the cache). */
export function payoutCertificatesRead(uid: string) {
  return cachedPayout(`certs:${uid}`, () => payoutCertificatesReadInner(uid));
}

/**
 * P116 (owner request) — the user's GLOBAL payout history across ALL their
 * accounts: every ledger row of every status (pending/approved/paid/rejected)
 * plus the derived certificates, newest first. Read-only, own-subtree only —
 * every path is under users/{uid}/….
 */
async function payoutHistoryReadInner(uid: string) {
  const accs = await accountsCol(uid).get();
  const rows: Array<{
    id: string; aid: string; accountName: string; kindLabel: string;
    status: string; amountUsd: number; createdAt: number; paidAt: number | null;
  }> = [];
  // P265 — parallel ledger batch (same rows; not serialized one-by-one)
  const batches = await Promise.all(accs.docs.map(async (d: any) => {
    const acc = (d.data() || {}) as Record<string, any>;
    const ledger = await payoutLedger(uid, d.id);
    return ledger.map((p) => ({
      id: String(p.id), aid: d.id,
      accountName: String(acc.displayName || acc.challengeName || "Account"),
      kindLabel: p.kind === "instant" ? "Instant" : p.kind === "1step" ? "1-Step" : p.kind === "2step" ? "2-Step" : "Custom",
      status: String(p.status || "pending"),
      amountUsd: Math.round((Number(p.amountUsd) || 0) * 100) / 100,
      createdAt: Number(p.createdAt) || 0,
      paidAt: (p as any).paidAt ?? null,
    }));
  }));
  for (const b of batches) rows.push(...b);
  rows.sort((a, b) => b.createdAt - a.createdAt);
  const certs = await payoutCertificatesRead(uid);
  return { ok: true, rows: rows.slice(0, 100), certificates: certs.certificates };
}
/** P265 — cached public entry (mutations bypass the cache). */
export function payoutHistoryRead(uid: string) {
  return cachedPayout(`hist:${uid}`, () => payoutHistoryReadInner(uid));
}

/**
 * Request a payout of realized profit (the TRADER share). Everything is
 * re-derived server-side from the Firestore account doc inside a transaction:
 * client-supplied balances/profits/splits are ignored. `amountUsd === null`
 * requests the full available amount. Idempotent on requestId.
 */
export async function payoutRequest(uid: string, aid: string, amountUsd: number | null, requestId: string | null) {
  const settings = await getPlatformSettings();
  const ps = payoutSettingsOf(settings);
  const now = Date.now();

  const outcome = await firestore().runTransaction(async (tx: any) => {
    const accRef = accountsCol(uid).doc(aid);
    const accSnap = await tx.get(accRef);
    if (!accSnap.exists) throw new HttpError(404, "NO_ACCOUNT", "Account not found");
    const acc = (accSnap.data() || {}) as Record<string, any>;

    const rows = await tx.get(payoutCol(uid, aid));
    let ledger: PayoutDoc[] = rows.docs.map((d: any) => ({ id: d.id, ...(d.data() as Omit<PayoutDoc, "id">) }));

    // legacy migration — a P90.5 open payoutRequest with no ledger row becomes
    // a proper pending payout (its reserved amount is the max available at its
    // own snapshot); this keeps one accounting source of truth.
    const legacy = acc.payoutRequest || null;
    const hasOpenRow = ledger.some((l) => l.status === "pending" || l.status === "approved");
    if (legacy?.status === "open" && !hasOpenRow) {
      const legacySummary = payoutSummary(acc as PayoutAccount, ledger, ps, now);
      const v = validatePayoutRequest(legacySummary, null);
      if (v.ok) {
        const pid = payoutCol(uid, aid).doc().id;
        const doc: PayoutDoc = {
          id: pid, uid, aid, status: "pending", amountUsd: v.amountUsd,
          kind: legacySummary.kind,
          snapshot: {
            balanceAtRequest: Number(acc.balance) || 0,
            startingBalance: Number(acc.startingBalance) || 0,
            realizedProfit: legacySummary.realizedProfit,
            splitPct: legacySummary.splitPct,
            traderShare: legacySummary.traderShare,
            firmShare: legacySummary.firmShare,
            availableAtRequest: legacySummary.availableUsd,
            burnAfterPayout: !!acc.burnAfterPayout,
          },
          requestId: null, reference: null, note: "migrated from the P90.5 request",
          createdAt: Number(legacy.at) || now, updatedAt: now, paidAt: null,
          history: [{ at: Number(legacy.at) || now, from: "pending", to: "pending", by: uid, note: "requested (legacy)" }],
        };
        tx.set(payoutCol(uid, aid).doc(pid), doc);
        // P98.7 — no certificate at request time: the certificate is issued
        // when the owner APPROVES the payout (derived read model)
        tx.update(accRef, { payoutRequest: null, payoutReservation: { pid, amountUsd: v.amountUsd, at: now } });
        return { ok: true, duplicate: false, payout: doc };
      }
      // the legacy request is on an ineligible account — clear it and fall
      // through to the normal (rejected-by-eligibility) path
      tx.update(accRef, { payoutRequest: null });
      ledger = ledger; // eligibility will reject below
    }

    // idempotency — the same requestId returns the existing open payout
    if (requestId) {
      const dup = ledger.find((l) => l.requestId === requestId && (l.status === "pending" || l.status === "approved"));
      if (dup) return { ok: true, duplicate: true, payout: dup as unknown as PayoutDoc };
    }

    const summary = payoutSummary(acc as PayoutAccount, ledger, ps, now);
    const v = validatePayoutRequest(summary, amountUsd);
    if (!v.ok) {
      throw new HttpError(409, v.error || "NOT_ELIGIBLE", PAYOUT_ERROR_TEXT[v.error || "NOT_ELIGIBLE"] || "Payout not available");
    }

    const pid = payoutCol(uid, aid).doc().id;
    const doc: PayoutDoc = {
      id: pid, uid, aid, status: "pending", amountUsd: v.amountUsd,
      kind: summary.kind,
      snapshot: {
        balanceAtRequest: Number(acc.balance) || 0,
        startingBalance: Number(acc.startingBalance) || 0,
        realizedProfit: summary.realizedProfit,
        splitPct: summary.splitPct,
        traderShare: summary.traderShare,
        firmShare: summary.firmShare,
        availableAtRequest: summary.availableUsd,
        burnAfterPayout: !!acc.burnAfterPayout,
      },
      requestId: requestId || null, reference: null, note: null,
      createdAt: now, updatedAt: now, paidAt: null,
      history: [{ at: now, from: "pending", to: "pending", by: uid, note: "requested" }],
    };
    tx.set(payoutCol(uid, aid).doc(pid), doc);
    // P98.7 — no certificate at request time: the certificate is issued when
    // the owner APPROVES the payout (derived read model)
    tx.update(accRef, { payoutRequest: null, payoutReservation: { pid, amountUsd: v.amountUsd, at: now } });
    return { ok: true, duplicate: false, payout: doc };
  });

  const payout = outcome.payout;
  if (payout && !outcome.duplicate) {
    await mirrorPayout(payout, { accountLabel: null });
    await logLedger({ type: "prop_payout_request", uid, aid, pid: payout.id, amountUsd: payout.amountUsd });
    await writeAdminAlert({
      type: "account_state", severity: "info",
      text: `Prop payout REQUEST — $${payout.amountUsd.toLocaleString("en-US")} (account ${aid}, user ${uid})`,
    }).catch(() => {});
  }

    // P93 — automatic email confirmation: ONLY on a genuinely new request
    // (never on the idempotent duplicate path, never blocking the outcome)
    if (outcome.ok && !outcome.duplicate) {
      const p = outcome.payout as PayoutDoc;
      const kl = p.kind === "instant" ? "Instant" : p.kind === "1step" ? "1-Step" : p.kind === "2step" ? "2-Step" : "Custom";
      void sendPayoutEmail("payout_request_received", {
        uid, pid: p.id, kindLabel: kl, accountSizeUsd: p.snapshot.startingBalance,
        amountUsd: p.amountUsd, reference: null, status: "Pending", createdAt: p.createdAt,
      }, String((p as any).traderName || "Trader"), "").catch(() => {});
    }

  return { ok: true, duplicate: outcome.duplicate, payout };
}

/** the user cancels their own open payout — releases the reservation */
export async function payoutCancel(uid: string, aid: string, pid: string) {
  const settings = await getPlatformSettings(); // (kept for symmetry/audit text)
  void settings;
  const now = Date.now();
  await firestore().runTransaction(async (tx: any) => {
    const ref = payoutCol(uid, aid).doc(pid);
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpError(404, "NO_PAYOUT", "Payout not found");
    const payout = snap.data() as PayoutDoc;
    if (payout.uid !== uid) throw new HttpError(403, "FORBIDDEN", "Not your payout");
    const accSnap = await tx.get(accountsCol(uid).doc(aid));
    const res = transitionPayout(payout, "cancelled", { by: uid, now, account: (accSnap.data() || {}) as PayoutAccount });
    if (!res.ok) throw new HttpError(409, res.error || "BAD_TRANSITION", "This payout can no longer be cancelled");
    tx.set(ref, res.payout);
    if (res.accountPatch) tx.update(accountsCol(uid).doc(aid), res.accountPatch);
  });
  await payoutMirror(pid).child("status").set("cancelled").catch(() => {});
  await logLedger({ type: "prop_payout_cancel", uid, aid, pid });
  return { ok: true };
}

export async function listAccounts(uid: string) {
  const snap = await accountsCol(uid).orderBy("createdAt", "asc").get();
  const today = dayKey();
  const out = [];
  for (const doc of snap.docs) {
    const state = await readState(uid, doc.id);
    const { quotes, prices } = await quotesForState(state);
    const leverage = state.account.leverage || DEFAULT_LEVERAGE;
    const metrics = computeMetrics(state.account.balance, state.positions, quotes, prices, leverage);
    const acc = state.account;
    const ruleState = acc.rules
      ? evaluatePropRules({
          rules: acc.rules,
          status: acc.status || "active",
          balance: acc.balance,
          equity: metrics.equity,
          startingBalance: acc.startingBalance,
          dayStartBalance: acc.dayStart?.[today] ?? acc.balance,
          peakEquity: acc.peakEquity ?? acc.balance,
          tradingDays: Object.keys(acc.tradingDays || {}).length,
          openPositions: state.positions.length,
          openLots: state.positions.reduce((s, p) => s + p.lots, 0),
          periodExpired: periodExpired(acc.rules, acc.startedAt || acc.createdAt, Date.now()),
        })
      : null;
    out.push({
      id: doc.id, label: acc.label, type: acc.type,
      // P99.4 — custom display name (metadata only; label stays the fallback)
      customName: acc.customName ?? null,
      challengeTypeId: acc.challengeTypeId ?? null,
      challengeName: acc.challengeName ?? null,
      balance: acc.balance, startingBalance: acc.startingBalance,
      leverage: acc.leverage, createdAt: acc.createdAt,
      status: acc.status || "active",
      rules: acc.rules ?? null,
      failedReason: acc.failedReason ?? null,
      adminSuspended: !!acc.adminSuspended,
      startedAt: acc.startedAt ?? acc.createdAt ?? null,
      phase: (acc as any).phase ?? null,
      phaseStartBalance: (acc as any).phaseStartBalance ?? null,
      targetInfo: targetInfoFor({ ...(acc as TargetAccount), balance: acc.balance }, metrics.equity),
      peakEquity: acc.peakEquity ?? acc.balance,
      tradingDays: Object.keys(acc.tradingDays || {}).length,
      stats: acc.stats || { totalTrades: 0, wins: 0, losses: 0 },
      dayStart: acc.dayStart ?? {},
      ruleState,
      positions: state.positions, orders: state.orders, metrics,
      quotes: Object.fromEntries(Object.entries(quotes).filter(([s]) =>
        state.positions.some((p) => p.symbol === s) || state.orders.some((o) => o.symbol === s))),
    });
  }
  return out;
}

export async function history(uid: string, aid: string, limit = 100) {
  const snap = await tradeCol(uid, aid).orderBy("closedAt", "desc").limit(Math.min(200, Math.max(1, limit))).get();
  return snap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
}

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

export interface CreateAccountOptions {
  /** leverage for margin math — clamped to ALLOWED_LEVERAGES (default 100) */
  leverage?: number | null;
  /** prop-firm rules → account type CHALLENGE; null/absent → DEMO */
  rules?: PropRules | null;
  /** challenge template this account was assigned from */
  challengeTypeId?: string | null;
  /** display name of the challenge template */
  challengeName?: string | null;
  /** P75 — burn-after-payout purchase option (YES = terminate after payout) */
  burnAfterPayout?: boolean;
  /** P75 — the paid order that purchased this challenge (audit trail) */
  orderId?: string | null;
  /** PHASE 91 — the purchased account kind (priced since P79, persisted now) */
  kind?: "1step" | "2step" | "instant" | null;
  /** PHASE 91 — the purchased profit split (70–95; priced since P79) */
  profitSplitPct?: number | null;
  /** Stable document key for server-granted rewards that may be retried. */
  idempotencyKey?: string | null;
}

function sanitizeRules(raw: any): PropRules | null {
  if (!raw || typeof raw !== "object") return null;
  const pct = (v: unknown, lo: number, hi: number): number | null => {
    const n = Number(v);
    if (v == null || v === "" || !Number.isFinite(n)) return null;
    return Math.min(hi, Math.max(lo, n));
  };
  const rules: PropRules = {
    dailyLossLimitPct: pct(raw.dailyLossLimitPct, 1, 50),
    maxDrawdownPct: pct(raw.maxDrawdownPct, 1, 50),
    profitTargetPct: pct(raw.profitTargetPct, 1, 100),
    minTradingDays: Math.min(60, Math.max(0, Math.floor(Number(raw.minTradingDays) || 0))),
    maxLotsTotal: pct(raw.maxLotsTotal, 0.01, 100),
    maxLotsPerOrder: pct(raw.maxLotsPerOrder, 0.01, 100),
    maxOpenPositions: raw.maxOpenPositions == null ? null : Math.min(30, Math.max(1, Math.floor(Number(raw.maxOpenPositions) || 1))),
    maxTradingDays: pct(raw.maxTradingDays, 0, 365),
  };
  // at least one constraint must be set for it to count as a challenge
  const hasAny = rules.dailyLossLimitPct != null || rules.maxDrawdownPct != null
    || rules.profitTargetPct != null || rules.minTradingDays > 0
    || rules.maxLotsTotal != null || rules.maxLotsPerOrder != null || rules.maxOpenPositions != null
    || rules.maxTradingDays != null;
  return hasAny ? rules : null;
}

export async function createAccount(uid: string, label?: string, startingBalance?: number, opts: CreateAccountOptions = {}) {
  const deterministicId = typeof opts.idempotencyKey === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(opts.idempotencyKey)
    ? opts.idempotencyKey
    : null;
  const deterministicRef = deterministicId ? accountsCol(uid).doc(deterministicId) : null;
  if (deterministicRef) {
    const existingAccount = await deterministicRef.get();
    if (existingAccount.exists) {
      const account = existingAccount.data() as AccountDoc;
      return {
        id: existingAccount.id,
        ...account,
        metrics: computeMetrics(account.balance, [], {}, {}, account.leverage),
        positions: [],
        orders: [],
      };
    }
  }
  const existing = await accountsCol(uid).get();
  if (existing.size >= MAX_ACCOUNTS) throw new HttpError(409, "TOO_MANY_ACCOUNTS", `Maximum ${MAX_ACCOUNTS} accounts`);
  const settings = await getPlatformSettings();
  const balance = Math.round(Math.min(5_000_000, Math.max(5_000, Number(startingBalance) || settings.defaultAccountBalance)) * 100) / 100;
  const rules = sanitizeRules(opts.rules);
  const leverageRaw = Number(opts.leverage) || settings.defaultLeverage;
  const allowed = settings.allowedLeverages?.length ? settings.allowedLeverages : ALLOWED_LEVERAGES;
  const leverage = allowed.includes(leverageRaw) ? leverageRaw : allowed.includes(settings.defaultLeverage) ? settings.defaultLeverage : DEFAULT_LEVERAGE;
  const today = dayKey();
  const doc = {
    label: String(label || (rules ? "CHALLENGE" : "DEMO")).slice(0, 32) || "DEMO",
    type: rules ? ("CHALLENGE" as const) : ("DEMO" as const),
    challengeTypeId: opts.challengeTypeId ?? null,
    challengeName: String(opts.challengeName || "").slice(0, 60) || null,
    balance, startingBalance: balance,
    leverage,
    status: "active" as AccountStatus,
    rules,
    failedReason: null,
    adminSuspended: false,
    // P75 — burn-after-payout purchase option rides the account document
    burnAfterPayout: !!opts.burnAfterPayout,
    payoutSettled: false,
    orderId: opts.orderId ?? null,
    // PHASE 91 — payout-relevant purchase facts persist on the account
    kind: opts.kind ?? null,
    // P92 — 2-Step accounts start in phase 1 (10%); phase 2 (×0.5) unlocks
    // via the evaluation transition
    phase: opts.kind === "2step" ? ("phase1" as const) : null,
    phaseStartBalance: null,
    payoutSplitPct: opts.profitSplitPct != null && Number.isFinite(Number(opts.profitSplitPct))
      ? Math.min(95, Math.max(70, Math.round(Number(opts.profitSplitPct)))) : null,
    startedAt: Date.now(),
    peakEquity: balance,
    tradingDays: {},
    stats: { totalTrades: 0, wins: 0, losses: 0 },
    createdAt: Date.now(),
    dayStart: { [today]: balance },
  };
  if (deterministicRef) {
    const stored = await db().runTransaction(async (tx: any) => {
      const snap = await tx.get(deterministicRef);
      if (snap.exists) return snap.data() as AccountDoc;
      tx.create(deterministicRef, doc);
      return doc;
    });
    return {
      id: deterministicRef.id,
      ...stored,
      metrics: computeMetrics(stored.balance, [], {}, {}, stored.leverage),
      positions: [],
      orders: [],
    };
  }
  const ref = await accountsCol(uid).add(doc);
  return { id: ref.id, ...doc, metrics: computeMetrics(balance, [], {}, {}, leverage), positions: [], orders: [] };
}

/** P81 §1 — post-purchase leverage change. The owner wants the leverage a
 *  user picked at checkout to stay adjustable afterwards. Rules:
 *   · the account must belong to the caller (routes enforce, we re-check
 *     by uid-scoped collection) and still be ACTIVE (closed/burned = frozen);
 *   · no OPEN positions or PENDING ORDERS — the engine prices margin from
 *     this value on every tick, so changing it mid-trade would silently
 *     rewrite the risk of open positions (an honest limitation, reported);
 *   · the value must be one of the server-allowed stops (the same whitelist
 *     createAccount uses) — the engine then genuinely enforces it. */
export async function setLeverage(uid: string, aid: string, leverageRaw: number) {
  const accRef = accountsCol(uid).doc(aid);
  const accSnap = await accRef.get();
  if (!accSnap.exists) throw new HttpError(404, "NO_ACCOUNT", "Account not found");
  const account = accSnap.data() as AccountDoc;
  if (account.status !== "active") {
    throw new HttpError(409, "ACCOUNT_NOT_ACTIVE", "Leverage can only be changed on an active account");
  }
  const [posSnap, ordSnap] = await Promise.all([posCol(uid, aid).get(), ordCol(uid, aid).get()]);
  if (posSnap.size || ordSnap.size) {
    throw new HttpError(409, "ACCOUNT_BUSY", "Close all positions and pending orders before changing leverage");
  }
  const settings = await getPlatformSettings();
  const allowed = settings.allowedLeverages?.length ? settings.allowedLeverages : ALLOWED_LEVERAGES;
  const leverage = Math.floor(Number(leverageRaw));
  if (!allowed.includes(leverage)) {
    throw new HttpError(400, "BAD_LEVERAGE", `Leverage must be one of: ${allowed.join(", ")}`);
  }
  await accRef.update({ leverage, updatedAt: Date.now() });
  return { id: aid, leverage };
}

/**
 * PHASE 99.4 — rename a challenge/prop account (custom display name).
 * METADATA ONLY: an atomic transaction reads the exact account doc, then
 * writes exactly ONE field (`customName`). Balance, equity, positions,
 * history, rules, leverage, phase, payout records and — critically — the
 * ORIGINAL `label` are never touched, and the status (active/failed/passed/
 * burned/closed) is left exactly as it was: failed accounts stay visibly
 * FAILED after a rename. Renaming works on any own account (failed or
 * completed included); admin/ownership gating happens on the route.
 */
/**
 * P99.7 — pick which HELD username is the PRIMARY profile handle.
 * The registry (`usernames/{key}` → uid) must point at the caller and the
 * key must already sit in the caller's profile.usernames collection — a
 * user can only switch among handles they provably own. An atomic RTDB
 * transaction flips exactly two fields (username + usernameKey); public
 * snapshot republishing stays on the client's existing publish flow.
 */
export async function selectUsername(uid: string, rawKey: string) {
  const key = String(rawKey || "").trim().toLowerCase();
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(key)) throw new HttpError(400, "BAD_KEY", "Invalid username");
  const owner = (await rtdb().ref(`usernames/${key}`).get()).val() || null;
  if (owner !== uid) throw new HttpError(403, "NOT_OWNED", "That username is not yours");
  const profRef = rtdb().ref(`users/${uid}/profile`);
  const out: { username: string; usernameKey: string } | null = await profRef.transaction((profile: any) => {
    if (!profile) return profile; // profile not loaded yet — abort without change
    const entry = profile.usernames?.[key] || null;
    if (!entry || typeof entry !== "object") throw new HttpError(404, "NOT_HELD", "That username is not in your collection");
    profile.username = String(entry.username || key);
    profile.usernameKey = key;
    return profile;
  });
  if (!out) throw new HttpError(409, "PROFILE_BUSY", "Profile is not loaded — try again in a moment");
  return out;
}

export async function renameAccount(uid: string, aid: string, rawName: unknown) {
  // null (JSON null) = explicit RESET — clear the custom name and fall back
  // to the original label. An empty STRING is still rejected (a user clearing
  // the field by accident must not silently wipe their name).
  if (rawName === null) {
    const accRef = accountsCol(uid).doc(aid);
    const dbRef = db();
    await dbRef.runTransaction(async (tx: any) => {
      const snap = await tx.get(accRef);
      if (!snap.exists) throw new HttpError(404, "NO_ACCOUNT", "Account not found");
      tx.update(accRef, { customName: null });
    });
    return { id: aid, customName: null };
  }
  const verdict = sanitizeAccountName(rawName);
  if (!verdict.ok) {
    const why = verdict.reason === "EMPTY" ? "The account name cannot be empty"
      : verdict.reason === "TOO_LONG" ? `The account name cannot exceed ${ACCOUNT_NAME_MAX} characters`
      : "The account name contains unsupported characters (<, > and backticks are not allowed)";
    throw new HttpError(400, "BAD_ACCOUNT_NAME", why);
  }
  const accRef = accountsCol(uid).doc(aid);
  const dbRef = db();
  await dbRef.runTransaction(async (tx: any) => {
    const snap = await tx.get(accRef);
    if (!snap.exists) throw new HttpError(404, "NO_ACCOUNT", "Account not found");
    tx.update(accRef, { customName: verdict.name });
  });
  return { id: aid, customName: verdict.name };
}

export async function resetAccount(uid: string, aid: string) {
  const dbRef = db();
  const accRef = accountsCol(uid).doc(aid);
  // the fresh attempt also drops the account's public leaderboard feed
  await clearLeaderboardLog(aid);
  return dbRef.runTransaction(async (tx: any) => {
    const accSnap = await tx.get(accRef);
    if (!accSnap.exists) throw new HttpError(404, "NO_ACCOUNT", "Account not found");
    const [posSnap, ordSnap, tradeSnap] = await Promise.all([
      tx.get(posCol(uid, aid)),
      tx.get(ordCol(uid, aid)),
      tx.get(tradeCol(uid, aid).limit(TRADE_HISTORY_KEEP + 1)),
    ]);
    if (posSnap.size || ordSnap.size) {
      throw new HttpError(409, "ACCOUNT_BUSY", "Close all positions and pending orders before resetting");
    }
    if (tradeSnap.size > TRADE_HISTORY_KEEP) throw new HttpError(409, "TOO_MANY_TRADES", "Reset keeps the last 500 trades — this account has more");
    for (const d of tradeSnap.docs) tx.delete(d.ref);
    const account = accSnap.data() as AccountDoc;
    const balance = account.startingBalance;
    tx.update(accRef, {
      balance,
      // a reset starts a fresh attempt: challenge status back to active
      status: "active" as AccountStatus,
      failedReason: null,
      adminSuspended: false,
      startedAt: Date.now(),
      peakEquity: balance,
      tradingDays: {},
      stats: { totalTrades: 0, wins: 0, losses: 0 },
      dayStart: { [dayKey()]: balance },
      metrics: { ...computeMetrics(balance, [], {}, {}, account.leverage || DEFAULT_LEVERAGE), updatedAt: Date.now() },
      balanceUpdatedAt: Date.now(),
    });
    return { balance };
  });
}

export async function evaluate(uid: string, aid: string) {
  const dbRef = db();
  const accRef = accountsCol(uid).doc(aid);
  // PHASE 64 §10 — quotes are fetched INSIDE the transaction callback: the
  // SDK retries the whole callback on contention, so every retry re-prices
  // instead of reusing the snapshot captured before the race.
  return withTradeXp(uid, dbRef.runTransaction(async (tx: any) => {
    const state = await txGetState(tx, uid, aid);
    const { quotes, prices } = await quotesForState(state);
    const before = state.account.balance;
    // P113 — a governance change (breach status / failed reason) or any closed
    // position FORCES the metrics write even when the numbers are identical
    const statusBefore = state.account.status;
    const failedBefore = state.account.failedReason ?? null;
    const { closed, diag, xpCloses } = applyEvaluationTx(tx, uid, aid, state, quotes, prices);
    const force = closed.length > 0 || state.account.status !== statusBefore || (state.account.failedReason ?? null) !== failedBefore;
    const metrics = persistAccountTx(tx, uid, aid, state, quotes, prices, force);
    return { metrics, realized: Math.round((state.account.balance - before) * 100) / 100, closed, diag, xpCloses };
  }));
}

/** Transaction-only state read (same shape as readState). */
async function txGetState(tx: any, uid: string, aid: string): Promise<AccountState> {
  const accRef = accountsCol(uid).doc(aid);
  const [accSnap, posSnap, ordSnap] = await Promise.all([
    tx.get(accRef),
    tx.get(posCol(uid, aid)),
    tx.get(ordCol(uid, aid)),
  ]);
  if (!accSnap.exists) throw new HttpError(404, "NO_ACCOUNT", "Account not found");
  const settings = await getPlatformSettings();
  return {
    id: aid,
    account: accSnap.data() as AccountDoc,
    positions: posSnap.docs.map((d: any) => ({ id: d.id, ...d.data() })),
    orders: ordSnap.docs.map((d: any) => ({ id: d.id, ...d.data() })),
    commissionRate: settings.commissionPerLotUsd || 0,
  };
}

export interface PlaceOrderRequest {
  accountId: string;
  symbol: string;
  side: Side;
  lots: number;
  kind: OrderKind;
  price?: number | null;
  sl?: number | null;
  tp?: number | null;
  comment?: string;
  /** PHASE 61 §10 — forwarded from the order route; "Day" expiry (UNIX ms) */
  expiryAt?: number | null;
  /** PHASE 61 §10 — trailing-stop percent for the future position (0-10) */
  tsPct?: number | null;
  /** PHASE 61 §3/§10 — idempotency key; a repeated submit is rejected 409 */
  requestId?: string | null;
}

export async function placeOrder(uid: string, req: PlaceOrderRequest) {
  const spec = getInstrument(req.symbol || "");
  if (!spec) throw new HttpError(400, "BAD_SYMBOL", `Unknown instrument: ${req.symbol}`);
  if (req.side !== "buy" && req.side !== "sell") throw new HttpError(400, "BAD_SIDE", "side must be buy or sell");
  // Phase 27 §2: authoritative market-session gate — the BACKEND blocks
  // market AND pending orders for closed instruments (weekend FX/metals),
  // independent of any frontend state. No order, no balance change, no
  // margin reservation is created when this rejects. Cancellation of
  // pending orders stays allowed (see cancelOrder — deliberately not gated).
  const mh = marketHours(spec.symbol);
  if (!mh.open) {
    throw new HttpError(422, "MARKET_CLOSED", "MARKET_CLOSED: Trading is unavailable for this instrument at the moment.");
  }
  const kind: OrderKind = req.kind === "limit" || req.kind === "stop" ? req.kind : "market";
  const dbRef = db();
  const accRef = accountsCol(uid).doc(req.accountId);

  // platform-level guards (Phase 7): maintenance mode, user restriction,
  // instrument whitelist and the global lot cap — all server-side.
  // P99.3 — the two independent roundtrips used to run SERIALLY on the order
  // critical path; they now run in parallel, and the traded symbol's quotes
  // prefetch CONCURRENTLY so the execution price is already in the module
  // cache when the transaction reads it (freshness unchanged — the tx still
  // re-prices on retries and filterExecutableQuotes still gates on time).
  const t0 = Date.now();
  const [settings, restrictedSnap] = await Promise.all([
    getPlatformSettings(),
    rtdb().ref(`restricted/${uid}`).once("value"),
  ]);
  const checksMs = Date.now() - t0;
  if (settings.maintenanceMode) {
    throw new HttpError(503, "MAINTENANCE", "Trading is temporarily disabled for platform maintenance");
  }
  if (restrictedSnap.val()) {
    throw new HttpError(403, "ACCOUNT_RESTRICTED", "Trading is restricted for this account by an administrator");
  }
  if (settings.symbolsMode === "custom" && !settings.customSymbols.includes(spec.symbol)) {
    throw new HttpError(403, "SYMBOL_DISABLED", `${spec.symbol} is not enabled on the platform right now`);
  }
  if (settings.maxLotPerOrder != null && Number(req.lots) > settings.maxLotPerOrder) {
    throw new HttpError(403, "LOT_LIMIT", `Max lot per order is ${settings.maxLotPerOrder}`);
  }
  // P99.3 — warm the quote cache while the transaction's Firestore reads run;
  // a cold upstream fetch (gold-api/Binance/Yahoo) no longer sits INSIDE the
  // transaction window. Failure is non-fatal: quotesForState below fetches
  // normally if the prefetch could not complete.
  const quoteT0 = Date.now();
  const quotePrefetch = getQuotes(withConversionSymbols([spec.symbol])).catch(() => null);

  return withTradeXp(uid, dbRef.runTransaction(async (tx: any) => {
    const txT0 = Date.now();
    const state = await txGetState(tx, uid, req.accountId);
    // P99.3 — drain the prefetch that started before the transaction; by now
    // it has usually landed, so quotesForState below is a cache-hit
    await quotePrefetch;
    const quotesT0 = Date.now();
    // PHASE 64 §10 — quotes re-price on every SDK retry (fetched inside the
    // transaction callback, after the reads, before the first write)
    const { quotes, prices } = await quotesForState(state, [spec.symbol]);
    const quotesMs = Date.now() - quotesT0;
    if (!quotes[spec.symbol]) {
      void writeAdminAlert({
        type: "engine_error", severity: "warning",
        text: `No executable price for ${spec.symbol}`,
        uid, details: { aid: req.accountId, symbol: spec.symbol },
      }, `no_quote:${spec.symbol}`, 30 * 60_000);
    }
    // bring the account fully up to date first (SL/TP/pending/stop-out/rules)
    // P183 — evaluation may realize SL/TP/stop-out closes on a CHALLENGE
    // account; their profit XP rides the same post-commit award as the close paths
    const placeXp: TradeXpCandidate[] = applyEvaluationTx(tx, uid, req.accountId, state, quotes, prices).xpCloses;

    // PHASE 61 §3/§10 — duplicate-submission protection: a retried submit with
    // the same requestId never opens a second position/order. PHASE 64 §10 —
    // the check is DURABLE: live-doc matching alone loses the key once the
    // first attempt fills AND closes, so a late replay would duplicate. The
    // requestIds/{uid}_{account}_{key} doc is checked+written here in the SAME
    // transaction (reads precede the evaluation writes); entries older than
    // 7 days count as expired and self-clean. A rejected order aborts the
    // whole transaction, so the marker is never consumed by a failure.
    if (req.requestId) {
      const dup = state.orders.find((o) => o.requestId === req.requestId)
        ?? state.positions.find((p) => p.requestId === req.requestId);
      if (dup) throw new HttpError(409, "DUPLICATE_REQUEST", "This exact order was already submitted moments ago — check your open positions and orders");
      const reqKey = String(req.requestId).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 120);
      if (reqKey && reqKey === String(req.requestId)) {
        const reqRef = firestore().collection("requestIds").doc(`${uid}_${req.accountId}_${reqKey}`);
        const reqSnap = await tx.get(reqRef);
        if (reqSnap.exists && Date.now() - (reqSnap.get("at") || 0) < 7 * 86_400_000) {
          throw new HttpError(409, "DUPLICATE_REQUEST", "This exact order was already submitted — check your open positions and orders");
        }
        tx.set(reqRef, { at: Date.now(), symbol: req.symbol, kind, lots: req.lots });
      }
    }

    const leverage = state.account.leverage || DEFAULT_LEVERAGE;
    const metrics = computeMetrics(state.account.balance, state.positions, quotes, prices, leverage);

    // terminated challenges cannot trade (P98.7 — the durable predicate is
    // unit-tested; the check runs INSIDE this transaction, so a direct API
    // request can never bypass the UI)
    const block = tradeBlockReason(state.account.rules, state.account.status, state.account.failedReason);
    if (block) throw new HttpError(403, "ACCOUNT_NOT_ACTIVE", block);
    // admin freeze — challenge accounts only, DEMO accounts never freeze
    if (state.account.rules && state.account.adminSuspended) {
      throw new HttpError(403, "ACCOUNT_SUSPENDED", "Account suspended by an administrator — trading is disabled");
    }

    const lots = Number(req.lots);
    const quote = requireQuote(quotes, spec.symbol);
    const rules = state.account.rules ?? null;
    const rulesCheck = validateAgainstRules({
      rules,
      lots,
      openPositions: state.positions.length,
      openOrders: state.orders.length,
      openLots: state.positions.reduce((s, p) => s + p.lots, 0) + state.orders.reduce((s, o) => s + o.lots, 0),
    });
    if (!rulesCheck.ok) {
      void writeAdminAlert({
        type: "order_rejected", severity: "warning",
        text: `Order rejected by prop rules: ${rulesCheck.error}`,
        uid, details: { aid: req.accountId, symbol: spec.symbol, lots },
      }, `order_reject:${uid}`);
      throw new HttpError(403, "RULE_REJECTED", rulesCheck.error || "Prop rule breached");
    }

    // P99.2 — round user-supplied prices to tradable precision up front so
    // validation, persistence and the blotter all see one identical value
    const slR = req.sl != null ? roundToTick(spec, Number(req.sl)) : null;
    const tpR = req.tp != null ? roundToTick(spec, Number(req.tp)) : null;
    const priceR = req.price != null ? roundToTick(spec, Number(req.price)) : null;
    const v = validateNewOrder({
      spec, side: req.side, kind, lots, price: priceR,
      sl: slR, tp: tpR, quote,
      balance: state.account.balance, floatingPnl: metrics.floatingPnl, usedMargin: metrics.usedMargin,
      prices, leverage,
    });
    if (!v.ok) throw new HttpError(400, "ORDER_REJECTED", v.error || "Order rejected");

    if (kind === "market") {
      if (state.positions.length >= MAX_OPEN_POSITIONS) {
        throw new HttpError(409, "TOO_MANY_POSITIONS", `Maximum ${MAX_OPEN_POSITIONS} open positions`);
      }
      const posRef = posCol(uid, req.accountId).doc();
      const pos = {
        symbol: spec.symbol, side: req.side, lots,
        entry: v.entry!, sl: slR, tp: tpR,
        openedAt: Date.now(), comment: String(req.comment || "").slice(0, 120) || null,
        swapAccrued: 0, swapNights: 0,
        requestId: req.requestId ?? null,
      };
      tx.set(posRef, pos);
      // PHASE 62 HIGH-fix: the account write MUST go through persistAccountTx
      // — applyEvaluationTx above can already realize SL/TP closes, stop-out,
      // swap and commission that mutate state.account.balance; the old inline
      // update omitted `balance` (and failedReason/stats), silently dropping
      // the pre-evaluation P/L credit.
      state.positions = [...state.positions, { id: posRef.id, ...pos }];
      const metricsOut = persistAccountTx(tx, uid, req.accountId, state, quotes, prices);
      writeEventTx(tx, uid, req.accountId, "position_opened", {
        positionId: posRef.id, symbol: spec.symbol, side: req.side, lots,
        entry: v.entry, sl: pos.sl, tp: pos.tp, requestId: req.requestId ?? null,
      });
      return { position: { id: posRef.id, ...pos }, order: null, entry: v.entry, quote, closed: [] as CloseOutcome[], metrics: metricsOut, xpCloses: placeXp, timing: { checksMs, quotesMs, txMs: Date.now() - txT0, totalMs: Date.now() - t0 } };
    }

    if (state.orders.length >= MAX_PENDING_ORDERS) {
      throw new HttpError(409, "TOO_MANY_ORDERS", `Maximum ${MAX_PENDING_ORDERS} pending orders`);
    }
    const ordRef = ordCol(uid, req.accountId).doc();
    const order = {
      symbol: spec.symbol, side: req.side, kind, lots,
      price: priceR, sl: slR, tp: tpR,
      tsPct: Math.min(10, Math.max(0, Number(req.tsPct) || 0)),
      // P54 §2 — optional expiry: "Day" dies at the end of the current UTC
      // day; GTC omits it. Server-enforced at evaluation time.
      expiryAt: Number.isFinite(Number(req.expiryAt)) && Number(req.expiryAt) > Date.now()
        ? Math.min(Number(req.expiryAt), Date.now() + 31 * 86400_000)
        : null,
      createdAt: Date.now(),
      requestId: req.requestId ?? null,
    };
    tx.set(ordRef, order);
    // PHASE 62 — same persistAccountTx invariant for the pending path (the
    // pre-evaluation may have mutated balance/dayStart/status too).
    const metricsOut = persistAccountTx(tx, uid, req.accountId, state, quotes, prices);
    writeEventTx(tx, uid, req.accountId, "order_placed", {
      orderId: ordRef.id, symbol: spec.symbol, side: req.side, kind, lots,
      price: order.price, sl: order.sl, tp: order.tp, expiryAt: order.expiryAt,
      requestId: req.requestId ?? null,
    });
    return { position: null, order: { id: ordRef.id, ...order }, entry: v.entry, quote, closed: [] as CloseOutcome[], metrics: metricsOut, xpCloses: placeXp, timing: { checksMs, quotesMs, txMs: Date.now() - txT0, totalMs: Date.now() - t0 } };
  }));
}

/**
 * P183 — post-commit profit-XP award wrapper: runs the idempotent XP grant
 * AFTER the Firestore transaction has committed and merges `xpAwarded` into
 * the close-path response (the client renders the "+N XP" toast from it).
 * A retry of the SAME close can never double-grant: the trade doc id (created
 * inside the committed transaction) is the unique XP idempotency key, and a
 * replayed close request 404s long before any XP code runs.
 */
// (loosely typed on purpose — the Firestore runTransaction callbacks here are
// `any`-based, and the response shape stays whatever the path returned plus
// the extra xpAwarded field)
async function withTradeXp(uid: string, p: Promise<{ xpCloses?: TradeXpCandidate[] } & Record<string, any>>): Promise<Record<string, any>> {
  const result = await p;
  const xpAwarded = await awardTradeProfitXp(uid, result?.xpCloses ?? []).catch(() => null);
  // P184 (owner) — after a qualifying close commits, run the prestige
  // unlock check once (fire-and-forget, idempotent — the marker transaction
  // makes repeated calls no-ops). The client also re-syncs on app open.
  if (result?.xpCloses?.some((c) => c.accountType === "CHALLENGE" && c.pnl > 0)) {
    void import("../lib/prestige.ts")
      .then((m) => m.syncPrestigeUnlocks(uid))
      .catch(() => null);
  }
  return { ...result, xpAwarded };
}

export async function closePosition(uid: string, accountId: string, positionId: string, lots?: number | null) {
  const spec = getInstrument((await posCol(uid, accountId).doc(positionId).get()).data()?.symbol || "");
  if (!spec) throw new HttpError(404, "NO_POSITION", "Position not found");

  return withTradeXp(uid, db().runTransaction(async (tx: any) => {
    const state = await txGetState(tx, uid, accountId);
    // PHASE 64 §10 — quotes re-price on every SDK retry
    const { quotes, prices } = await quotesForState(state);
    // evaluate first so the position set is current (a pending SL may have hit)
    applyEvaluationTx(tx, uid, accountId, state, quotes, prices);
    const pos = state.positions.find((p) => p.id === positionId);
    if (!pos) throw new HttpError(404, "NO_POSITION", "Position not found (maybe SL/TP already closed it)");
    // P203 — manual close uses the soft gate (never trapped by a stale feed)
    const quote = requireQuoteForClose(quotes, pos.symbol);
    const exit = exitPriceFor(pos.side, quote);
    const closeLots = lots == null ? pos.lots : Math.round(Number(lots) * 100) / 100;
    if (!Number.isFinite(closeLots) || closeLots < MIN_LOTS) throw new HttpError(400, "BAD_LOTS", `Minimum close size ${MIN_LOTS}`);
    if (closeLots > pos.lots) throw new HttpError(400, "BAD_LOTS", `Position holds ${pos.lots} lots`);
    // settle any unsettled overnight swap before realizing the close
    const lotsBefore = pos.lots;
    const swapTotal = settleSwap(state, pos, Date.now());
    const swapShare = closeLots === lotsBefore
      ? swapTotal
      : Math.round(swapTotal * (closeLots / lotsBefore) * 100) / 100;
    const pnl = positionPnlUsd(spec, pos.side, closeLots, pos.entry, exit, prices);
    state.account.balance = Math.round((state.account.balance + pnl) * 100) / 100;
    const outcome: CloseOutcome = {
      symbol: pos.symbol, side: pos.side, lots: closeLots, entry: pos.entry, exit,
      pnl, swap: swapShare, reason: "manual", openedAt: pos.openedAt, closedAt: Date.now(), positionId: pos.id,
    };
    const closeTid = recordClose(state, tx, uid, accountId, outcome);
    const xpCloses: TradeXpCandidate[] = state.account.type === "CHALLENGE" && outcome.pnl >= 1
      ? [{ tradeId: closeTid, positionId: outcome.positionId, pnl: outcome.pnl, accountType: state.account.type }]
      : [];
    if (closeLots === pos.lots) {
      tx.delete(posCol(uid, accountId).doc(pos.id));
      state.positions = state.positions.filter((p) => p.id !== pos.id);
    } else {
      const remaining = Math.round((pos.lots - closeLots) * 100) / 100;
      tx.update(posCol(uid, accountId).doc(pos.id), {
        lots: remaining,
        swapAccrued: Math.round((swapTotal - swapShare) * 100) / 100,
        swapNights: pos.swapNights ?? 0,
      });
      pos.lots = remaining;
    }
    const metrics = persistAccountTx(tx, uid, accountId, state, quotes, prices);
    return { closed: outcome, metrics, exit, quote, xpCloses };
  }));
}


export async function modifyPosition(uid: string, accountId: string, positionId: string, sl: number | null | undefined, tp: number | null | undefined, tsPct?: number) {
  return db().runTransaction(async (tx: any) => {
    const state = await txGetState(tx, uid, accountId);
    // PHASE 64 §10 — quotes re-price on every SDK retry
    const { quotes, prices } = await quotesForState(state);
    // evaluate first so SL/TP set is current (a stale TP would fail validation)
    applyEvaluationTx(tx, uid, accountId, state, quotes, prices);
    // P99.2 — a FAILED challenge account is read-only: SL/TP modification is a
    // trading action and must not run server-side even via a direct API call
    // (the failure closure already liquidated open positions under the
    // existing breach policy — this guards any edge leftovers, and DEMO
    // accounts without rules are never blocked)
    if (state.account.rules && state.account.status === "failed") {
      throw new HttpError(403, "ACCOUNT_NOT_ACTIVE", "Challenge failed — this account is read-only, SL/TP changes are disabled");
    }
    const pos = state.positions.find((p) => p.id === positionId);
    if (!pos) throw new HttpError(404, "NO_POSITION", "Position not found (maybe SL/TP already closed it)");
    const spec = getInstrument(pos.symbol);
    if (!spec) throw new HttpError(400, "BAD_SYMBOL", `Unknown instrument: ${pos.symbol}`);
    // P204 — a TP/SL edit persists a LEVEL; it executes nothing. The strict
    // P179 gate here made every SL/TP set/change 503 for the whole provider
    // outage ("cannot set or modify TP/SL"): the soft gate keeps the sanity
    // validation against the last-known price while the edit always lands.
    const quote = requireQuoteForClose(quotes, pos.symbol);
    const num = (x: unknown) => (x == null || x === "" ? null : Number(x));
    // undefined = leave the field unchanged; null = clear it;
    // P99.2 — a chart drag releases full floats: snap to the instrument's
    // tradable precision BEFORE validation, so what is validated, persisted
    // and displayed is one identical value
    const rawSl = sl !== undefined ? num(sl) : null;
    const rawTp = tp !== undefined ? num(tp) : null;
    const slNum = sl !== undefined ? (rawSl == null ? null : roundToTick(spec, rawSl)) : pos.sl;
    const tpNum = tp !== undefined ? (rawTp == null ? null : roundToTick(spec, rawTp)) : pos.tp;
    const v = validatePositionModify({ pos, quote, sl: slNum, tp: tpNum });
    if (!v.ok) throw new HttpError(400, "BAD_SLTP", v.error || "Invalid SL/TP");
    // P54 §4 — trailing stop distance (percent of price; 0/null = off)
    const tsNum = tsPct === undefined ? pos.tsPct ?? 0 : Number(tsPct) || 0;
    if (!Number.isFinite(tsNum) || tsNum < 0 || tsNum > 10) {
      throw new HttpError(400, "BAD_SLTP", "Trailing stop distance must be 0–10%");
    }
    tx.update(posCol(uid, accountId).doc(positionId), { sl: slNum, tp: tpNum, tsPct: tsNum, slModifiedAt: Date.now() });
    const metrics = persistAccountTx(tx, uid, accountId, state, quotes, prices);
    return { ok: true, sl: slNum, tp: tpNum, tsPct: tsNum, metrics };
  });
}

export async function modifyOrder(
  uid: string, accountId: string, orderId: string,
  patch: { price?: number | null; sl?: number | null; tp?: number | null; lots?: number | null; tsPct?: number | null; expiryAt?: number | null },
) {
  return db().runTransaction(async (tx: any) => {
    const state = await txGetState(tx, uid, accountId);
    // PHASE 64 §10 — quotes re-price on every SDK retry
    const { quotes, prices } = await quotesForState(state);
    applyEvaluationTx(tx, uid, accountId, state, quotes, prices);
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) throw new HttpError(404, "NO_ORDER", "Order not found (maybe it already filled)");
    const spec = getInstrument(order.symbol);
    if (!spec) throw new HttpError(400, "BAD_SYMBOL", `Unknown instrument: ${order.symbol}`);
    // P99.2 — a FAILED challenge account is read-only (same gate as positions)
    if (state.account.rules && state.account.status === "failed") {
      throw new HttpError(403, "ACCOUNT_NOT_ACTIVE", "Challenge failed — this account is read-only, order changes are disabled");
    }
    // P204 — same soft gate as modifyPosition: pending-order edits execute
    // nothing, so a degraded feed must not block them (validation runs on the
    // last-known quote; strict gating stays on order ENTRY).
    const quote = requireQuoteForClose(quotes, order.symbol);
    const num = (x: unknown, fallback: number | null) => (x == null || x === "" ? fallback : Number(x));
    const newPrice = patch.price != null ? roundToTick(spec, Number(patch.price)) : order.price;
    const newLots = patch.lots != null ? Math.round(Number(patch.lots) * 100) / 100 : order.lots;
    const rawSl = num(patch.sl, order.sl);
    const rawTp = num(patch.tp, order.tp);
    const newSl = patch.sl !== undefined && rawSl != null ? roundToTick(spec, rawSl) : rawSl;
    const newTp = patch.tp !== undefined && rawTp != null ? roundToTick(spec, rawTp) : rawTp;
    if (!Number.isFinite(newLots) || newLots < MIN_LOTS || newLots > MAX_LOTS) {
      throw new HttpError(400, "BAD_LOTS", `Volume must be ${MIN_LOTS}–${MAX_LOTS} lots`);
    }
    const rules = state.account.rules ?? null;
    const othersLots = state.orders.filter((o) => o.id !== orderId).reduce((s, o) => s + o.lots, 0)
      + state.positions.reduce((s, p) => s + p.lots, 0);
    const rulesCheck = validateAgainstRules({ rules, lots: newLots, openPositions: state.positions.length, openOrders: state.orders.length - 1, openLots: othersLots });
    if (!rulesCheck.ok) throw new HttpError(403, "RULE_REJECTED", rulesCheck.error || "Prop rule breached");
    const v = validateOrderModify({ order, quote, price: newPrice, sl: newSl, tp: newTp });
    if (!v.ok) throw new HttpError(400, "BAD_ORDER", v.error || "Invalid order modification");
    const newTs = patch.tsPct != null ? Math.min(10, Math.max(0, Number(patch.tsPct) || 0)) : order.tsPct ?? 0;
    // PHASE 61 §7 — pending-order expiry is editable: null clears it (GTC),
    // a future timestamp re-arms it (clamped to +31 days like placement).
    let newExpiry = order.expiryAt ?? null;
    if (patch.expiryAt !== undefined) {
      if (patch.expiryAt == null) newExpiry = null;
      else {
        const n = Number(patch.expiryAt);
        if (!Number.isFinite(n) || n <= Date.now()) throw new HttpError(400, "BAD_EXPIRY", "Order expiry must be a future time (or empty for GTC)");
        newExpiry = Math.min(n, Date.now() + 31 * 86400_000);
      }
    }
    const updated = { price: newPrice, lots: newLots, sl: newSl, tp: newTp, tsPct: newTs, expiryAt: newExpiry, modifiedAt: Date.now() };
    tx.update(ordCol(uid, accountId).doc(orderId), updated);
    const metrics = persistAccountTx(tx, uid, accountId, state, quotes, prices);
    return { ok: true, order: { ...order, ...updated, modifiedAt: undefined }, metrics };
  });
}

/** Close every open position at market (evaluates first so SL/TP settle). */
export async function closeAll(uid: string, accountId: string) {
  const evalXp: TradeXpCandidate[] = [];
  return withTradeXp(uid, db().runTransaction(async (tx: any) => {
    const state = await txGetState(tx, uid, accountId);
    // PHASE 64 §10 — quotes re-price on every SDK retry
    const { quotes, prices } = await quotesForState(state);
    const ev = applyEvaluationTx(tx, uid, accountId, state, quotes, prices);
    evalXp.push(...ev.xpCloses);
    const closed: CloseOutcome[] = [];
    const now = Date.now();
    for (const pos of [...state.positions]) {
      const spec = getInstrument(pos.symbol)!;
      // P203 — closeAll uses the soft gate (never trapped by a stale feed)
      const quote = requireQuoteForClose(quotes, pos.symbol);
      const exit = exitPriceFor(pos.side, quote);
      const swap = settleSwap(state, pos, now);
      const pnl = positionPnlUsd(spec, pos.side, pos.lots, pos.entry, exit, prices);
      state.account.balance = Math.round((state.account.balance + pnl) * 100) / 100;
      const outcome: CloseOutcome = {
        symbol: pos.symbol, side: pos.side, lots: pos.lots, entry: pos.entry, exit,
        pnl, swap, reason: "manual", openedAt: pos.openedAt, closedAt: now, positionId: pos.id,
      };
      closed.push(outcome);
      const closeTid = recordClose(state, tx, uid, accountId, outcome);
      if (state.account.type === "CHALLENGE" && outcome.pnl >= 1) {
        evalXp.push({ tradeId: closeTid, positionId: outcome.positionId, pnl: outcome.pnl, accountType: state.account.type });
      }
      tx.delete(posCol(uid, accountId).doc(pos.id));
    }
    state.positions = [];
    const metrics = persistAccountTx(tx, uid, accountId, state, quotes, prices);
    return { closed, metrics, xpCloses: evalXp };
  }));
}

export async function cancelOrder(uid: string, accountId: string, orderId: string) {
  // PHASE 64 §10 — cancellation is now transactional and evaluate-first like
  // every other mutation: a pending order whose trigger just hit is FILLED
  // (the tx shows it gone) instead of racing a bare ref.delete() against the
  // fill transaction; balance/metrics stay consistent; the event is auditable.
  return db().runTransaction(async (tx: any) => {
    const state = await txGetState(tx, uid, accountId);
    const { quotes, prices } = await quotesForState(state);
    applyEvaluationTx(tx, uid, accountId, state, quotes, prices);
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) throw new HttpError(404, "NO_ORDER", "Order not found (it may have already filled, expired or been cancelled)");
    tx.delete(ordCol(uid, accountId).doc(orderId));
    writeEventTx(tx, uid, accountId, "order_cancelled", {
      orderId, symbol: order.symbol, kind: order.kind, side: order.side, lots: order.lots,
    });
    persistAccountTx(tx, uid, accountId, state, quotes, prices);
    return { ok: true };
  });
}
