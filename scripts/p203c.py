#!/usr/bin/env python3
"""P203 part C — chart per-tick coalescing (legend + drawings redraw), the
soft close gate (server), the marketplace built-in-case ban (server), i18n."""

import sys, re
ROOT = "/home/z/my-project"

def edit(path, pairs):
    p = f"{ROOT}/{path}"
    s = open(p, encoding="utf-8").read()
    for old, new, *cnt in pairs:
        want = cnt[0] if cnt else 1
        n = s.count(old)
        if n != want:
            print(f"FAIL [{path}] x{n} (want {want}): {old[:100]!r}")
            sys.exit(1)
        s = s.replace(old, new)
    open(p, "w", encoding="utf-8").write(s)
    print(f"ok {path}")

# ---------- T7 client: coalesce the per-tick DOM/canvas work ----------
edit("client/src/components/terminal/PriceChart.tsx", [
    ("""          markChartUpdate();
          updateLegend(null);
          updateBidAsk(lastBar.close);
          canvasRef.current?.redraw();""",
     """          markChartUpdate();
          // P203 — per-delivery DOM/canvas work is coalesced: the drawings
          // canvas redraw scans the FULL bar array and the legend rebuilt its
          // HTML on every tick (gold/FX M1 delivers 1 Hz, crypto several/s).
          // Both go through rAF gates; the legend also skips identical writes.
          scheduleCanvasRedraw();
          updateBidAsk(lastBar.close);
          scheduleLegend();"""),
    # scheduleLegend rides right after scheduleCanvasRedraw's definition
    ("""  const redrawRafRef = useRef(0);
  const scheduleCanvasRedraw = useCallback(() => {
    if (redrawRafRef.current) return;
    redrawRafRef.current = requestAnimationFrame(() => {
      redrawRafRef.current = 0;
      canvasRef.current?.redraw();
    });
  }, []);""",
     """  const redrawRafRef = useRef(0);
  const scheduleCanvasRedraw = useCallback(() => {
    if (redrawRafRef.current) return;
    redrawRafRef.current = requestAnimationFrame(() => {
      redrawRafRef.current = 0;
      canvasRef.current?.redraw();
    });
  }, []);
  // P203 — the legend update rides the same rAF pattern (one write per frame
  // max, and updateLegend itself skips byte-identical writes)
  const legendRafRef = useRef(0);
  const scheduleLegend = useCallback(() => {
    if (legendRafRef.current) return;
    legendRafRef.current = requestAnimationFrame(() => {
      legendRafRef.current = 0;
      updateLegendRef.current();
    });
  }, []);"""),
    # the scheduleLegend closure runs before updateLegend's const — route it
    # through a ref set after updateLegend is defined
    ("""    el.innerHTML = html;
  }, []);""",
     """    // P203 — skip identical writes: on a quiet second the OHLC/indicator
    // legend is byte-identical; writing it anyway forces a style/layout pass
    if (el.innerHTML !== html) el.innerHTML = html;
  }, []);"""),
    # empty branch skip too
    ("""    if (!data.length) { el.innerHTML = ""; return; }""",
     """    if (!data.length) { if (el.innerHTML !== "") el.innerHTML = ""; return; }"""),
])

# wire the ref after updateLegend's definition
s = open(f"{ROOT}/client/src/components/terminal/PriceChart.tsx", encoding="utf-8").read()
anchor = """    if (el.innerHTML !== html) el.innerHTML = html;
  }, []);"""
n = s.count(anchor)
assert n == 1, f"legend tail x{n}"
s = s.replace(anchor, anchor + """

const updateLegendRef = useRef<() => void>(() => {});
updateLegendRef.current = updateLegend;""")
open(f"{ROOT}/client/src/components/terminal/PriceChart.tsx", "w", encoding="utf-8").write(s)
print("ok PriceChart legend ref")

# ---------- server: closes never trap on a stale quote ----------
edit("api/_src/trading/store.ts", [
    ("""function requireQuote(quotes: Record<string, Quote>, symbol: string): Quote {""",
     """/** P203 — a risk-REDUCING close must never be trapped by a stale quote:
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

function requireQuote(quotes: Record<string, Quote>, symbol: string): Quote {"""),
    # manual close (1576 area)
    ("""    const pos = state.positions.find((p) => p.id === positionId);
    if (!pos) throw new HttpError(404, "NO_POSITION", "Position not found (maybe SL/TP already closed it)");
    const quote = requireQuote(quotes, pos.symbol);
    const exit = exitPriceFor(pos.side, quote);""",
     """    const pos = state.positions.find((p) => p.id === positionId);
    if (!pos) throw new HttpError(404, "NO_POSITION", "Position not found (maybe SL/TP already closed it)");
    // P203 — manual close uses the soft gate (never trapped by a stale feed)
    const quote = requireQuoteForClose(quotes, pos.symbol);
    const exit = exitPriceFor(pos.side, quote);"""),
    # closeAll (1724 area)
    ("""      const spec = getInstrument(pos.symbol)!;
      const quote = requireQuote(quotes, pos.symbol);
      const exit = exitPriceFor(pos.side, quote);""",
     """      const spec = getInstrument(pos.symbol)!;
      // P203 — closeAll uses the soft gate (never trapped by a stale feed)
      const quote = requireQuoteForClose(quotes, pos.symbol);
      const exit = exitPriceFor(pos.side, quote);"""),
])

# ---------- server: the marketplace refuses the built-in cases ----------
edit("api/_src/market/buy.ts", [(
"""  if (listing.kind === "case") {
    // Case listing — deliver to the matching economy counter. A custom case
    // whose definition was deleted by the owner is undeliverable: revert.
    const caseId = String(listing.caseId || "");""",
"""  if (listing.kind === "case") {
    // Case listing — deliver to the matching economy counter. A custom case
    // whose definition was deleted by the owner is undeliverable: revert.
    const caseId = String(listing.caseId || "");
    // P203 (owner) — the three built-in cases (Inspire / Gold / Trading) are
    // no longer tradeable: buying one is refused, coins untouched
    if (caseId === "inspire" || caseId === "gold" || caseId === "trading") {
      throw new HttpError(403, "CASE_NOT_TRADEABLE", "Built-in cases are no longer sold on the marketplace");
    }""")])

edit("api/_src/market/list.ts", [(
"""  if (kind === "case") {
    const id = String(caseId || "");
    if (id === "inspire" || id === "gold" || id === "trading") {""",
"""  if (kind === "case") {
    const id = String(caseId || "");
    // P203 (owner) — the built-in cases can no longer be LISTED (and buying
    // them is refused in buy.ts): only custom cases stay tradeable
    if (id === "inspire" || id === "gold" || id === "trading") {
      throw new HttpError(403, "CASE_NOT_TRADEABLE", "Built-in cases are no longer sold on the marketplace");
    }
    if (id === "inspire" || id === "gold" || id === "trading") {""")])

# ---------- i18n: caseNotTradeable ×4 ----------
p = f"{ROOT}/client/src/lib/language-context.tsx"
s = open(p, encoding="utf-8").read()
blocks = [m.start() for m in re.finditer(r'noListings:', s)]
assert len(blocks) == 4, f"noListings x{len(blocks)}"
translations = {
    "en": 'caseNotTradeable: "Not tradeable",',
    "ru": 'caseNotTradeable: "Не продаётся",',
    "uz": 'caseNotTradeable: "Sotib olib bo‘lmaydi",',
    "ar": 'caseNotTradeable: "غير قابل للشراء",',
}
for pos, lang in zip(reversed(blocks), reversed(["en", "ru", "uz", "ar"])):
    line_end = s.find("\n", pos)
    s = s[:line_end + 1] + f"    {translations[lang]}\n" + s[line_end + 1:]
open(p, "w", encoding="utf-8").write(s)
print("ok language-context (+4 keys)")

print("PART C done")
