#!/usr/bin/env python3
"""PHASE 64 — store.ts: quote-staleness gate, partial stop-out/breach, equity
day-start anchor, lastEvaluatedAt, transactional cancelOrder, durable requestId
dedupe, quotes-inside-transaction (re-price on SDK retries)."""
p = "api/_src/trading/store.ts"
s = open(p).read()

# ---- 1. Quote usability gate (§9) — pure + exported for tests ---------------
a = '''function requireQuote(quotes: Record<string, Quote>, symbol: string): Quote {
  const q = quotes[symbol];
  if (!q) throw new HttpError(503, "NO_QUOTE", `No executable price for ${symbol} right now — try again`);
  return q;
}'''
b = '''function requireQuote(quotes: Record<string, Quote>, symbol: string): Quote {
  const q = quotes[symbol];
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
export interface EvalDiag { skipped: number; delayed: number; }'''
assert s.count(a) == 1, "quote gate"
s = s.replace(a, b)

# ---- 2. applyEvaluationTx: gate quotes, partial stop-out/breach, diagnostics
a = '''function applyEvaluationTx(
  tx: any, uid: string, aid: string, state: AccountState,
  quotes: Record<string, Quote>, prices: Record<string, number>,
): { closed: CloseOutcome[]; filled: number; ruleState: RuleEvaluation | null } {
  const leverage = state.account.leverage || DEFAULT_LEVERAGE;
  const now = Date.now();
  const result = evaluateAccount({
    balance: state.account.balance,
    positions: state.positions,
    orders: state.orders,
    quotes,
    prices,
    leverage,
  });
  const closed: CloseOutcome[] = [];

  // ---- stop-out force-closes everything; otherwise close the SL/TP hits --
  const toClose: { pos: StorePosition; exit: number; reason: string }[] = [];
  if (result.stopOut) {
    for (const p of state.positions) {
      const q = requireQuote(quotes, p.symbol);
      toClose.push({ pos: p, exit: exitPriceFor(p.side, q), reason: "stopout" });
    }
  } else {
    for (const e of result.exits) {
      const pos = state.positions.find((p) => p.id === e.positionId);
      if (pos) toClose.push({ pos, exit: e.exit, reason: e.reason });
    }
  }'''
b = '''function applyEvaluationTx(
  tx: any, uid: string, aid: string, state: AccountState,
  quotes: Record<string, Quote>, prices: Record<string, number>,
): { closed: CloseOutcome[]; filled: number; ruleState: RuleEvaluation | null; diag: EvalDiag } {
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
  }'''
assert s.count(a) == 1, "applyEval head"
s = s.replace(a, b)

open(p, "w").write(s)
print("store.ts part 1 (gate + partial stopout + diag) ok")
