#!/usr/bin/env python3
"""PHASE 64 — store.ts part 2: breach partial close, equity day-start anchor,
lastEvaluatedAt, fills exec-quotes note, evaluate() diag return."""
p = "api/_src/trading/store.ts"
s = open(p).read()

# ---- 3. breach force-close: skip unquotable symbols, never abort ------------
a = '''    if (ruleState.hardBreach) {
      // terminate the account: close the whole book at market, kill pendings
      writeEventTx(tx, uid, aid, "challenge_breached", {
        reason: ruleState.failedReason || null, status: ruleState.status,
      });
      for (const p of [...state.positions]) {
        const q = requireQuote(quotes, p.symbol);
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
        recordClose(state, tx, uid, aid, outcome);
        tx.delete(posCol(uid, aid).doc(p.id));
      }
      state.positions = [];
      for (const o of state.orders) tx.delete(ordCol(uid, aid).doc(o.id));
      state.orders = [];
    }'''
b = '''    if (ruleState.hardBreach) {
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
        recordClose(state, tx, uid, aid, outcome);
        tx.delete(posCol(uid, aid).doc(p.id));
      }
      state.positions = remaining;
      for (const o of state.orders) tx.delete(ordCol(uid, aid).doc(o.id));
      state.orders = [];
    }'''
assert s.count(a) == 1, "breach partial"
s = s.replace(a, b)

# ---- 4. day-start anchor seeded with EQUITY (balance + floating P/L) --------
a = '''  // ---- daily balance snapshot (for daily-drawdown rules) -------------------
  const today = dayKey();
  const dayStart = { ...(state.account.dayStart || {}) };
  if (dayStart[today] == null) dayStart[today] = state.account.balance;
  state.account.dayStart = dayStart;'''
b = '''  // ---- daily balance snapshot (for daily-drawdown rules) -------------------
  // PHASE 64 §8 — the anchor is the day-start EQUITY (balance + floating
  // P/L): floating profit held across UTC midnight previously escaped the
  // daily-drawdown denominator and let a losing day hide inside carry.
  const today = dayKey();
  const dayStart = { ...(state.account.dayStart || {}) };
  if (dayStart[today] == null) {
    const m0 = computeMetrics(state.account.balance, state.positions, exec, prices, leverage);
    dayStart[today] = Math.round(m0.equity * 100) / 100;
  }
  state.account.dayStart = dayStart;'''
assert s.count(a) == 1, "dayStart equity"
s = s.replace(a, b)

# ---- 5. persistAccountTx: per-account lastEvaluatedAt -----------------------
a = '''/** Persist account balance/dayStart + cached metrics after evaluation. */
function persistAccountTx(tx: any, uid: string, aid: string, state: AccountState, quotes: Record<string, Quote>, prices: Record<string, number>) {
  const leverage = state.account.leverage || DEFAULT_LEVERAGE;
  const metrics = computeMetrics(state.account.balance, state.positions, quotes, prices, leverage);
  tx.update(accountsCol(uid).doc(aid), {
    balance: state.account.balance,'''
b = '''/** Persist account balance/dayStart + cached metrics after evaluation. */
function persistAccountTx(tx: any, uid: string, aid: string, state: AccountState, quotes: Record<string, Quote>, prices: Record<string, number>) {
  const leverage = state.account.leverage || DEFAULT_LEVERAGE;
  const metrics = computeMetrics(state.account.balance, state.positions, quotes, prices, leverage);
  tx.update(accountsCol(uid).doc(aid), {
    // PHASE 64 §12 — per-account freshness: the monitoring surface can list
    // accounts the scheduler has not reached for too long.
    lastEvaluatedAt: Date.now(),
    balance: state.account.balance,'''
assert s.count(a) == 1, "lastEvaluatedAt"
s = s.replace(a, b)

# ---- 6. evaluate(): quotes INSIDE the tx + diag in the result ---------------
a = '''export async function evaluate(uid: string, aid: string) {
  const dbRef = db();
  const accRef = accountsCol(uid).doc(aid);
  const preState = await readState(uid, aid);
  const { quotes, prices } = await quotesForState(preState);
  return dbRef.runTransaction(async (tx: any) => {
    const state = await txGetState(tx, uid, aid);
    const before = state.account.balance;
    const { closed } = applyEvaluationTx(tx, uid, aid, state, quotes, prices);
    const metrics = persistAccountTx(tx, uid, aid, state, quotes, prices);
    return { metrics, realized: Math.round((state.account.balance - before) * 100) / 100, closed };
  });
}'''
b = '''export async function evaluate(uid: string, aid: string) {
  const dbRef = db();
  const accRef = accountsCol(uid).doc(aid);
  // PHASE 64 §10 — quotes are fetched INSIDE the transaction callback: the
  // SDK retries the whole callback on contention, so every retry re-prices
  // instead of reusing the snapshot captured before the race.
  return dbRef.runTransaction(async (tx: any) => {
    const state = await txGetState(tx, uid, aid);
    const { quotes, prices } = await quotesForState(state);
    const before = state.account.balance;
    const { closed, diag } = applyEvaluationTx(tx, uid, aid, state, quotes, prices);
    const metrics = persistAccountTx(tx, uid, aid, state, quotes, prices);
    return { metrics, realized: Math.round((state.account.balance - before) * 100) / 100, closed, diag };
  });
}'''
assert s.count(a) == 1, "evaluate quotes-in-tx"
s = s.replace(a, b)

open(p, "w").write(s)
print("store.ts part 2 ok")
