/**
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
