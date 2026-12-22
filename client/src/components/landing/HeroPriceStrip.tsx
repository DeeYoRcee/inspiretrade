/**
 * P200 (owner) — the landing LIVE PRICE STRIP, marquee edition:
 *   • 32px tall, 13px text, directly under the header (no internal padding);
 *   • the sequence drifts continuously LEFT→RIGHT (~30s per loop) — the
 *     track is TWO identical halves translated from -50% to 0, so the loop
 *     is seamless with no jump and no empty space;
 *   • paused on hover, fully static for prefers-reduced-motion users;
 *   • the strip scrolls as one rigid bar — the PAGE never scrolls sideways,
 *     on any viewport.
 *
 * Data (unchanged from P199): the project's OWN /api/quotes batch endpoint —
 * the SAME real source the Market Watch panel uses (TrueFX live majors,
 * Yahoo meta for BTC/NAS100 and the gold-api spot overwrite for XAUUSD; the
 * batch branch is PUBLIC so the strip works logged-out). No synthetic
 * prices anywhere: a symbol whose quote is unavailable renders "—".
 */
import { useEffect, useRef, useState } from "react";

const STRIP_SYMBOLS = [
  { label: "XAUUSD", yahoo: "GC=F" },
  { label: "EURUSD", yahoo: "EURUSD=X" },
  { label: "GBPUSD", yahoo: "GBPUSD=X" },
  { label: "BTCUSD", yahoo: "BTC-USD" },
  { label: "NAS100", yahoo: "^NDX" },
] as const;

/** one HALF of the marquee track must be wider than any viewport —
 *  4 copies ≈ 4800px covers 4K; the track duplicates the half once more */
const REPEATS = 4;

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

  const seq = Array.from({ length: REPEATS }, () => STRIP_SYMBOLS).flat();

  const half = (hidden: boolean) => (
    <div aria-hidden={hidden || undefined} className="flex h-full shrink-0 items-center">
      {seq.map((s, i) => {
        const q = quotes[s.yahoo];
        const pct = q?.price != null && q?.previousClose != null && q.previousClose !== 0
          ? ((q.price - q.previousClose) / q.previousClose) * 100
          : null;
        return (
          <span key={`${s.label}-${i}`} className="mx-5 flex shrink-0 items-center gap-2 whitespace-nowrap text-[13px]">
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
  );

  return (
    <div
      className={className}
      style={{ background: "#111115", borderBottom: "1px solid #2a2a30" }}
      aria-label="Live market prices"
    >
      {/* the rigid marquee viewport: overflow stays INSIDE the strip — the
          page itself never gains a horizontal scrollbar */}
      <div className="strip-marquee h-full overflow-hidden">
        <div className="strip-marquee-track flex h-full w-max items-center">
          {half(false)}
          {half(true)}
        </div>
      </div>
    </div>
  );
}
