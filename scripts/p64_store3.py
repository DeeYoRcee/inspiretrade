#!/usr/bin/env python3
"""PHASE 64 — store.ts part 3 (fixed): durable requestId dedupe (read-first),
transactional cancelOrder, quotes-inside-tx for the remaining mutation paths."""
p = "api/_src/trading/store.ts"
s = open(p).read()

# ---- 7. placeOrder: quotes inside tx ----------------------------------------
a = '''  const preState = await readState(uid, req.accountId);
  const { quotes, prices } = await quotesForState(preState, [spec.symbol]);
  if (!quotes[spec.symbol]) {
    void writeAdminAlert({
      type: "engine_error", severity: "warning",
      text: `No executable price for ${spec.symbol}`,
      uid, details: { aid: req.accountId, symbol: spec.symbol },
    }, `no_quote:${spec.symbol}`, 30 * 60_000);
  }

  return dbRef.runTransaction(async (tx: any) => {
    const state = await txGetState(tx, uid, req.accountId);
    // bring the account fully up to date first (SL/TP/pending/stop-out/rules)
    applyEvaluationTx(tx, uid, req.accountId, state, quotes, prices);'''
b = '''  return dbRef.runTransaction(async (tx: any) => {
    const state = await txGetState(tx, uid, req.accountId);
    // PHASE 64 §10 — quotes re-price on every SDK retry (fetched inside the
    // transaction callback, after the reads, before the first write)
    const { quotes, prices } = await quotesForState(state, [spec.symbol]);
    if (!quotes[spec.symbol]) {
      void writeAdminAlert({
        type: "engine_error", severity: "warning",
        text: `No executable price for ${spec.symbol}`,
        uid, details: { aid: req.accountId, symbol: spec.symbol },
      }, `no_quote:${spec.symbol}`, 30 * 60_000);
    }
    // bring the account fully up to date first (SL/TP/pending/stop-out/rules)
    applyEvaluationTx(tx, uid, req.accountId, state, quotes, prices);'''
assert s.count(a) == 1, "placeOrder quotes"
s = s.replace(a, b)

# ---- 8. durable requestId dedupe — reads BEFORE the first write --------------
a = '''    // PHASE 61 §3/§10 — duplicate-submission protection: a retried submit with
    // the same requestId never opens a second position/order.
    if (req.requestId) {
      const dup = state.orders.find((o) => o.requestId === req.requestId)
        ?? state.positions.find((p) => p.requestId === req.requestId);
      if (dup) throw new HttpError(409, "DUPLICATE_REQUEST", "This exact order was already submitted moments ago — check your open positions and orders");
    }'''
b = '''    // PHASE 61 §3/§10 — duplicate-submission protection: a retried submit with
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
        tx.set(reqRef, { at: Date.now(), symbol: req.symbol, kind, lots });
      }
    }'''
assert s.count(a) == 1, "requestId durable"
s = s.replace(a, b)

# ---- 9. transactional cancelOrder (evaluate-first, event, persists metrics) --
a = '''export async function cancelOrder(uid: string, accountId: string, orderId: string) {
  const ref = ordCol(uid, accountId).doc(orderId);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpError(404, "NO_ORDER", "Order not found");
  await ref.delete();
  return { ok: true };
}'''
b = '''export async function cancelOrder(uid: string, accountId: string, orderId: string) {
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
}'''
assert s.count(a) == 1, "cancelOrder tx"
s = s.replace(a, b)

# ---- 10. closePosition / modifyPosition / modifyOrder / closeAll: quotes-in-tx
for extra in ("close", "modify-pos", "modify-ord", "close-all"):
    pass
import re
pattern = re.compile(
    r"  const preState = await readState\(uid, accountId\);\n"
    r"  const \{ quotes, prices \} = await quotesForState\(preState\);\n"
)
count = len(pattern.findall(s))
s = pattern.sub("", s)
# add quotes fetch inside each of those tx callbacks, right after txGetState
a = '''    const state = await txGetState(tx, uid, accountId);
    // evaluate first so the position set is current (a pending SL may have hit)
    applyEvaluationTx(tx, uid, accountId, state, quotes, prices);'''
b = '''    const state = await txGetState(tx, uid, accountId);
    // PHASE 64 §10 — quotes re-price on every SDK retry
    const { quotes, prices } = await quotesForState(state);
    // evaluate first so the position set is current (a pending SL may have hit)
    applyEvaluationTx(tx, uid, accountId, state, quotes, prices);'''
assert s.count(a) == 1, "closePosition"
s = s.replace(a, b)

a = '''    const state = await txGetState(tx, uid, accountId);
    // evaluate first so SL/TP set is current (a stale TP would fail validation)
    applyEvaluationTx(tx, uid, accountId, state, quotes, prices);'''
b = '''    const state = await txGetState(tx, uid, accountId);
    // PHASE 64 §10 — quotes re-price on every SDK retry
    const { quotes, prices } = await quotesForState(state);
    // evaluate first so SL/TP set is current (a stale TP would fail validation)
    applyEvaluationTx(tx, uid, accountId, state, quotes, prices);'''
assert s.count(a) == 1, "modifyPosition"
s = s.replace(a, b)

a = '''    const state = await txGetState(tx, uid, accountId);
    // evaluate first (a pending order may have just filled)
    applyEvaluationTx(tx, uid, accountId, state, quotes, prices);'''
b = '''    const state = await txGetState(tx, uid, accountId);
    // PHASE 64 §10 — quotes re-price on every SDK retry
    const { quotes, prices } = await quotesForState(state);
    // evaluate first (a pending order may have just filled)
    applyEvaluationTx(tx, uid, accountId, state, quotes, prices);'''
if s.count(a) == 1:
    s = s.replace(a, b)
    print("modifyOrder patched")
else:
    print("modifyOrder anchor differs — check separately")

a = '''    const state = await txGetState(tx, uid, accountId);
    // evaluate first so closes reflect the current book
    applyEvaluationTx(tx, uid, accountId, state, quotes, prices);'''
b = '''    const state = await txGetState(tx, uid, accountId);
    // PHASE 64 §10 — quotes re-price on every SDK retry
    const { quotes, prices } = await quotesForState(state);
    // evaluate first so closes reflect the current book
    applyEvaluationTx(tx, uid, accountId, state, quotes, prices);'''
if s.count(a) == 1:
    s = s.replace(a, b)
    print("closeAll patched")
else:
    print("closeAll anchor differs — check separately")

print("stripped pre-quote blocks:", count)
open(p, "w").write(s)
print("store.ts part 3 ok")
