#!/usr/bin/env python3
"""P204 — terminal TP/SL & close fixes: soft quote gate for TP/SL modifies,
truthful close/cancel/order-entry failures in the UI, regression pins."""

import sys
ROOT = "/home/z/my-project"

def edit(path, pairs):
    p = f"{ROOT}/{path}"
    s = open(p, encoding="utf-8").read()
    for old, new, *cnt in pairs:
        want = cnt[0] if cnt else 1
        n = s.count(old)
        if n != want:
            print(f"FAIL [{path}] x{n} (want {want}): {old[:110]!r}")
            sys.exit(1)
        s = s.replace(old, new)
    open(p, "w", encoding="utf-8").write(s)
    print(f"ok {path}")

# ---- server: TP/SL modifications must not trap on a degraded feed ----------
edit("api/_src/trading/store.ts", [
    ("""    const pos = state.positions.find((p) => p.id === positionId);
    if (!pos) throw new HttpError(404, "NO_POSITION", "Position not found (maybe SL/TP already closed it)");
    const spec = getInstrument(pos.symbol);
    if (!spec) throw new HttpError(400, "BAD_SYMBOL", `Unknown instrument: ${pos.symbol}`);
    const quote = requireQuote(quotes, pos.symbol);
    const num = (x: unknown) => (x == null || x === "" ? null : Number(x));""",
     """    const pos = state.positions.find((p) => p.id === positionId);
    if (!pos) throw new HttpError(404, "NO_POSITION", "Position not found (maybe SL/TP already closed it)");
    const spec = getInstrument(pos.symbol);
    if (!spec) throw new HttpError(400, "BAD_SYMBOL", `Unknown instrument: ${pos.symbol}`);
    // P204 — a TP/SL edit persists a LEVEL; it executes nothing. The strict
    // P179 gate here made every SL/TP set/change 503 for the whole provider
    // outage ("cannot set or modify TP/SL"): the soft gate keeps the sanity
    // validation against the last-known price while the edit always lands.
    const quote = requireQuoteForClose(quotes, pos.symbol);
    const num = (x: unknown) => (x == null || x === "" ? null : Number(x));"""),
    ("""    const quote = requireQuote(quotes, order.symbol);
    const num = (x: unknown, fallback: number | null) => (x == null || x === "" ? fallback : Number(x));""",
     """    // P204 — same soft gate as modifyPosition: pending-order edits execute
    // nothing, so a degraded feed must not block them (validation runs on the
    // last-known quote; strict gating stays on order ENTRY).
    const quote = requireQuoteForClose(quotes, order.symbol);
    const num = (x: unknown, fallback: number | null) => (x == null || x === "" ? fallback : Number(x));"""),
])

# ---- frontend: closes/cancels/order entry stop failing silently ----------
edit("client/src/hooks/use-trading.ts", [
    ("""        return run(() => tradingApi.closePosition(acc.id, positionId, lots)).then((out) => {""",
     """        // P204 — runThrow: a rejected close must reach the blotter's catch
        // (the old run() swallowed it into state and the UI stayed silent)
        return runThrow(() => tradingApi.closePosition(acc.id, positionId, lots)).then((out) => {"""),
    ("""        return run(() => tradingApi.closeAll(acc.id)).then((out) => {""",
     """        // P204 — runThrow: see closePosition
        return runThrow(() => tradingApi.closeAll(acc.id)).then((out) => {"""),
    ("""    return run(() => tradingApi.cancelOrder(acc.id, orderId));""",
     """    // P204 — runThrow: cancel failures must surface in the blotter
    return runThrow(() => tradingApi.cancelOrder(acc.id, orderId));"""),
    ("""        const out = await tradingApi.placeOrder({ accountId: acc.id, requestId, ...args });""",
     """        const out = await tradingApi.placeOrder({ accountId: acc.id, requestId, ...args });"""),
])

# placeOrder's run wrapper → runThrow (the ticket must toast real rejections)
s = open(f"{ROOT}/client/src/hooks/use-trading.ts", encoding="utf-8").read()
anchor = """    return run(async () => {
        const out = await tradingApi.placeOrder({ accountId: acc.id, requestId, ...args });"""
assert s.count(anchor) == 1, f"placeOrder wrapper x{s.count(anchor)}"
s = s.replace(anchor, """    // P204 — runThrow: a rejected order (bad SL/TP side, NO_QUOTE, margin)
    // must reach the ticket's catch instead of vanishing
    return runThrow(async () => {
        const out = await tradingApi.placeOrder({ accountId: acc.id, requestId, ...args });""")
open(f"{ROOT}/client/src/hooks/use-trading.ts", "w", encoding="utf-8").write(s)
print("ok placeOrder runThrow")

# ---- blotter: close / close-half / close-all / cancel surface failures ----
edit("client/src/components/terminal/TradingBlotter.tsx", [
    ("""  const closeWithConfirm = async (p: ServerPosition) => {
    const r = await closePosition(p.id);
    if (r) toast({ title: `Closed ${displaySymbol(p.symbol)}`, description: `${r.closed.pnl >= 0 ? "+" : ""}$${r.closed.pnl.toFixed(2)} @ ${r.closed.exit.toFixed(getInstrument(p.symbol)?.digits ?? 2)}` });""",
     """  const closeWithConfirm = async (p: ServerPosition) => {
    // P204 — failures toast with the server's real reason (the old path
    // silently returned null and the button did "nothing")
    let r: Awaited<ReturnType<typeof closePosition>>;
    try {
      r = await closePosition(p.id);
    } catch (err: any) {
      toast({ title: `Close failed — ${displaySymbol(p.symbol)}`, description: String(err?.message || err), variant: "destructive" });
      return;
    }
    if (r) toast({ title: `Closed ${displaySymbol(p.symbol)}`, description: `${r.closed.pnl >= 0 ? "+" : ""}$${r.closed.pnl.toFixed(2)} @ ${r.closed.exit.toFixed(getInstrument(p.symbol)?.digits ?? 2)}` });"""),
    ("""  const closeHalf = async (p: ServerPosition) => {
    const r = await closePosition(p.id, Math.max(0.01, Math.round((p.lots / 2) * 100) / 100));
    if (r) toast({ title: `Closed 50% of ${displaySymbol(p.symbol)}`, description: `${r.closed.pnl >= 0 ? "+" : ""}$${r.closed.pnl.toFixed(2)}` });""",
     """  const closeHalf = async (p: ServerPosition) => {
    let r: Awaited<ReturnType<typeof closePosition>>;
    try {
      r = await closePosition(p.id, Math.max(0.01, Math.round((p.lots / 2) * 100) / 100));
    } catch (err: any) {
      toast({ title: `Partial close failed — ${displaySymbol(p.symbol)}`, description: String(err?.message || err), variant: "destructive" });
      return;
    }
    if (r) toast({ title: `Closed 50% of ${displaySymbol(p.symbol)}`, description: `${r.closed.pnl >= 0 ? "+" : ""}$${r.closed.pnl.toFixed(2)}` });"""),
    ("""                <AlertDialogAction onClick={() => { void closeAll(); }}>Close all</AlertDialogAction>""",
     """                <AlertDialogAction onClick={() => { closeAll().catch((err: any) => toast({ title: "Close all failed", description: String(err?.message || err), variant: "destructive" })); }}>Close all</AlertDialogAction>"""),
    ("""            onCancel={async (o) => { if (await cancelOrder(o.id)) toast({ title: "Order cancelled" }); }}""",
     """            onCancel={async (o) => {
              try {
                if (await cancelOrder(o.id)) toast({ title: "Order cancelled" });
              } catch (err: any) {
                toast({ title: "Cancel failed", description: String(err?.message || err), variant: "destructive" });
              }
            }}"""),
])

# ---- ticket: order-entry failures surface ----
edit("client/src/components/terminal/TradingPanel.tsx", [
    ("""    if (res) {
      // P99.3 — the server's own stage timing is surfaced (totalMs = checks +""",
     """    if (res) {
      // P99.3 — the server's own stage timing is surfaced (totalMs = checks +"""),
])
s = open(f"{ROOT}/client/src/components/terminal/TradingPanel.tsx", encoding="utf-8").read()
anchor = """    const res = await placeOrder({
      symbol, side: eff, lots: lotsNum, kind,
      price: orderKind !== "market" && limitPrice ? Number(limitPrice) : null,
      expiryAt: orderKind !== "market" && expiry === "day" ? endOfUtcDay() : null,
      sl: slPx, tp: tpPx,
    });
    if (res) {"""
assert s.count(anchor) == 1, f"ticket submit x{s.count(anchor)}"
s = s.replace(anchor, """    // P204 — a rejected order toasts the server's real reason (NO_QUOTE,
    // margin, bad SL/TP side…) instead of silently doing nothing
    let res: Awaited<ReturnType<typeof placeOrder>>;
    try {
      res = await placeOrder({
        symbol, side: eff, lots: lotsNum, kind,
        price: orderKind !== "market" && limitPrice ? Number(limitPrice) : null,
        expiryAt: orderKind !== "market" && expiry === "day" ? endOfUtcDay() : null,
        sl: slPx, tp: tpPx,
      });
    } catch (err: any) {
      toast({ title: "Order rejected", description: String(err?.message || err), variant: "destructive" });
      return;
    }
    if (res) {""")
open(f"{ROOT}/client/src/components/terminal/TradingPanel.tsx", "w", encoding="utf-8").write(s)
print("ok ticket toast")

print("P204 edits done")
