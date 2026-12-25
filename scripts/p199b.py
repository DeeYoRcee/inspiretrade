#!/usr/bin/env python3
"""P199 part 2 — AuthPage seamless hero + glow, price strip component,
public batch quotes for the logged-out landing."""

import sys
ROOT = "/home/z/my-project"

def edit(path, pairs):
    p = f"{ROOT}/{path}"
    s = open(p, encoding="utf-8").read()
    for old, new in pairs:
        n = s.count(old)
        if n != 1:
            print(f"FAIL [{path}] anchor x{n}: {old[:90]!r}")
            sys.exit(1)
        s = s.replace(old, new)
    open(p, "w", encoding="utf-8").write(s)
    print(f"ok {path}")

# ---------- 6. NEW HeroPriceStrip component ----------
STRIP = '''/**
 * P199 (owner) — the landing LIVE PRICE STRIP: a thin full-width bar right
 * under the header (logo / Log In / Get Traded) showing XAUUSD, EURUSD,
 * GBPUSD, BTCUSD and NAS100 with the real price and the daily % change.
 *
 * Data: the project's OWN /api/quotes batch endpoint — the SAME real source
 * the Market Watch panel uses (TrueFX live majors, Yahoo meta for BTC/NAS100
 * and the gold-api spot overwrite for XAUUSD; the batch branch is PUBLIC so
 * the strip works logged-out). No synthetic prices anywhere: a symbol whose
 * quote is unavailable renders "—". The strip scrolls horizontally INSIDE
 * itself on phones — never the page.
 */
import { useEffect, useRef, useState } from "react";

const STRIP_SYMBOLS = [
  { label: "XAUUSD", yahoo: "GC=F" },
  { label: "EURUSD", yahoo: "EURUSD=X" },
  { label: "GBPUSD", yahoo: "GBPUSD=X" },
  { label: "BTCUSD", yahoo: "BTC-USD" },
  { label: "NAS100", yahoo: "^NDX" },
] as const;

interface StripQuote { symbol: string; price: number | null; previousClose: number | null }

function fmtPrice(p: number): string {
  const dp = p >= 100 ? 2 : 4;
  return p.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
}

export function HeroPriceStrip({ className }: { className?: string }) {
  const [quotes, setQuotes] = useState<Record<string, StripQuote>>({});
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    const load = async () => {
      try {
        const syms = STRIP_SYMBOLS.map((s) => encodeURIComponent(s.yahoo)).join(",");
        const res = await fetch(`/api/quotes?symbols=${syms}`, { signal: AbortSignal.timeout(15000) });
        if (!res.ok) throw new Error(String(res.status));
        const data = await res.json() as { ok?: boolean; quotes?: StripQuote[] };
        if (!alive.current) return;
        const bySym: Record<string, StripQuote> = {};
        for (const q of data?.quotes ?? []) bySym[q.symbol] = q;
        setQuotes(bySym);
      } catch { /* keep the last good quotes — never fabricate prices */ }
    };
    void load();
    const iv = setInterval(load, 60000);
    return () => { alive.current = false; clearInterval(iv); };
  }, []);

  return (
    <div
      className={className}
      style={{ background: "#111115", borderBottom: "1px solid #2a2a30" }}
      role="status"
      aria-label="Live market prices"
    >
      {/* phones: the strip scrolls sideways INSIDE its own bar (hidden
          scrollbar) — the page itself never scrolls horizontally */}
      <div className="flex h-full items-center gap-8 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:gap-4 lg:justify-around">
        {STRIP_SYMBOLS.map((s) => {
          const q = quotes[s.yahoo];
          const pct = q?.price != null && q?.previousClose != null && q.previousClose !== 0
            ? ((q.price - q.previousClose) / q.previousClose) * 100
            : null;
          return (
            <span key={s.label} className="flex shrink-0 items-center gap-2 px-2 text-xs">
              <span className="font-bold tracking-wide text-foreground/90">{s.label}</span>
              <span className="font-number text-foreground/70">{q?.price != null ? fmtPrice(q.price) : "—"}</span>
              {pct != null && Number.isFinite(pct) ? (
                <span className="font-number font-semibold" style={{ color: pct >= 0 ? "#2fe0b0" : "#ff6b6b" }}>
                  {pct >= 0 ? "+" : ""}{pct.toFixed(2)}%
                </span>
              ) : (
                <span className="font-number text-muted-foreground">—</span>
              )}
            </span>
          );
        })}
      </div>
    </div>
  );
}
'''
open(f"{ROOT}/client/src/components/landing/HeroPriceStrip.tsx", "w", encoding="utf-8").write(STRIP)
print("ok HeroPriceStrip.tsx (new)")

# ---------- 7. AuthPage ----------
edit("client/src/pages/AuthPage.tsx", [
    # import
    ("""import { HeroCandleArt, HeroMiniCandles } from "@/components/landing/HeroCandleArt";""",
     """import { HeroCandleArt, HeroMiniCandles } from "@/components/landing/HeroCandleArt";
import { HeroPriceStrip } from "@/components/landing/HeroPriceStrip";"""),
    # root: ONE page background + the full-page glow layer behind all content
    ("""    <div className={`min-h-dvh w-full bg-background text-foreground grid ${authOpen ? "lg:grid-cols-[1.15fr_1fr]" : "lg:grid-cols-[1.08fr_0.92fr]"}`}>""",
     """    <div className={`relative min-h-dvh w-full overflow-x-clip bg-[#09090c] text-foreground grid ${authOpen ? "lg:grid-cols-[1.15fr_1fr]" : "lg:grid-cols-[1.08fr_0.92fr]"}`}>
      {/* P199 (owner) — ONE soft glow layer across the FULL page, behind all
          content: it replaces the per-half gradients that used to split the
          hero into two visibly different background colors */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          background:
            "radial-gradient(ellipse 60% 75% at 75% 80%, rgba(47,224,176,0.16), transparent), radial-gradient(ellipse 58% 70% at 45% 20%, rgba(77,141,255,0.14), transparent)",
        }}
      />"""),
    # price strip right under the header
    ("""      </header>
      {/* ================= HERO — trading universe (desktop left) ============ */}""",
     """      </header>
      {/* P199 (owner) — the live price strip sits directly under the header
          (absolute: the hero layout itself does not shift) */}
      <HeroPriceStrip className="absolute inset-x-0 top-16 z-20 h-14 sm:top-[72px]" />
      {/* ================= HERO — trading universe (desktop left) ============ */}"""),
    # left column: drop the private gradient + border (one seamless bg now)
    ("""        className={`relative hidden min-h-dvh flex-col justify-center overflow-hidden px-10 py-16 pt-20 xl:px-16 ${authOpen ? "lg:flex border-r border-border/40" : "lg:flex"}`}
        onMouseMove={onHeroMove}
        style={{
          background:
            "radial-gradient(1100px 500px at 20% 10%, hsl(210 40% 98% / 0.05), transparent 60%), radial-gradient(900px 600px at 85% 85%, hsl(142 71% 45% / 0.06), transparent 55%), linear-gradient(160deg, hsl(240 10% 5%) 0%, hsl(240 10% 3%) 100%)",
        }}
      >""",
     """        className="relative hidden min-h-dvh flex-col justify-center overflow-hidden px-10 py-16 pt-20 xl:px-16 lg:flex"
        onMouseMove={onHeroMove}
      >"""),
    # auth panel: drop its own wash + the column border
    ("""        className="relative flex scroll-mt-16 items-center justify-center p-4 pt-16 sm:p-8 sm:pt-16 min-h-dvh border-l border-border/40"
        style={{ background: "radial-gradient(700px 420px at 50% 0%, hsl(210 40% 98% / 0.04), transparent 65%)" }}
      >""",
     """        className="relative flex scroll-mt-16 items-center justify-center p-4 pt-16 sm:p-8 sm:pt-16 min-h-dvh"
      >"""),
    # candle art container: start BELOW the strip (72px header + 56px strip)
    ("""          <div className="pointer-events-none absolute inset-x-0 bottom-0 top-[52px] hidden lg:block" aria-hidden>""",
     """          <div className="pointer-events-none absolute inset-x-0 bottom-0 top-[128px] hidden lg:block" aria-hidden>"""),
])

# ---------- 8. quotes.ts — batch branch becomes PUBLIC (before requireUser) ----------
p = f"{ROOT}/api/_src/quotes.ts"
s = open(p, encoding="utf-8").read()

BATCH_START = "  // ---- Batch quote mode: GET /api/quotes?symbols=EURUSD=X,GC=F ----------"
BATCH_END = """    res.setHeader("Cache-Control", "s-maxage=30, stale-while-revalidate=60");
    return res.status(200).json(payload);
  }
"""
i = s.find(BATCH_START)
j = s.find(BATCH_END, i)
assert i > 0 and j > i, "batch block not found"
batch_block = s[i:j + len(BATCH_END)]
# remove from the old position
s = s[:i] + s[j + len(BATCH_END):]

# insert right after the symbols parsing, BEFORE requireUser
anchor = """  await requireUser(req);

  const url = new URL(req.url || "/", "http://localhost");
  const batch = (url.searchParams.get("symbols") || "").trim();
  let symbols = (url.searchParams.get("symbol") || "").trim();"""
assert s.count(anchor) == 1, "handler head anchor not found"
public_batch = batch_block.replace(
    "  // ---- Batch quote mode: GET /api/quotes?symbols=EURUSD=X,GC=F ----------\n  // Light last-price snapshot for the Market Watch panel.",
    "  // ---- Batch quote mode: GET /api/quotes?symbols=EURUSD=X,GC=F ----------\n  // Light last-price snapshot for the Market Watch panel.\n  // P199 — PUBLIC: the landing price strip renders logged-out and needs the\n  // same real data. It touches NO user state (TrueFX/Yahoo/stooq/gold-api\n  // only) and stays edge-cached; everything below still requires a session.",
)
replacement = """  const url = new URL(req.url || "/", "http://localhost");
  const batch = (url.searchParams.get("symbols") || "").trim();
  let symbols = (url.searchParams.get("symbol") || "").trim();

""" + public_batch + """
  await requireUser(req);"""
s = s.replace(anchor, replacement)
open(p, "w", encoding="utf-8").write(s)
print("ok quotes.ts (public batch)")

print("PART 2 done")
