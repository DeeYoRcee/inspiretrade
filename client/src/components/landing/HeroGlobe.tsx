/**
 * P237 (owner) — GLOBAL MARKETS HERO: a REAL animated 3D Earth for the
 * landing hero's right half, replacing the decorative candle illustration.
 *
 * Design contract (owner spec):
 *  - premium cinematic globe: dark ocean, stylized continents, subtle city
 *    lights, blue atmospheric fresnel glow, elegant orbital rings, gentle
 *    particle field, slow continuous axis rotation, mouse parallax;
 *  - REAL DATA ONLY: the floating glass cards read the platform's existing
 *    verified sources — P239: XAUUSD / NAS100 use the PUBLIC /api/quotes
 *    endpoint (the same source as the market ticker — works for guests; the
 *    engine quote route needs a token and stayed "—" on the landing), and
 *    BTCUSDT keeps the live Binance-WS display quote. No fabricated prices —
 *    a card renders only once a real value exists (explicit fallback).
 *  - performance: React.lazy splits three/R3F out of the entry bundle; dpr
 *    capped; procedural canvas textures (zero network assets); prefers-
 *    reduced-motion renders a static globe; no WebGL → CSS-sphere fallback.
 *
 * This file does NOT touch the trading pipeline: charts, execution and the
 * market-data providers are untouched — the cards are read-only consumers.
 */
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { useServerQuote } from "@/hooks/use-server-quote";

const GlobeCanvas = lazy(() => import("./HeroGlobeScene"));

/* ------------------------------------------------------------------ */
/* shared formatting helpers                                            */
/* ------------------------------------------------------------------ */
const fmtPrice = (v: number, digits: number) =>
  Number.isFinite(v) && v > 0
    ? v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })
    : null;

/* ------------------------------------------------------------------ */
/* floating glass card with a REAL rolling sparkline                    */
/* ------------------------------------------------------------------ */
function SparkLine({ samples, up }: { samples: number[]; up: boolean }) {
  if (samples.length < 2) return <div className="h-5 w-16" aria-hidden />;
  const min = Math.min(...samples);
  const max = Math.max(...samples);
  const span = max - min || 1;
  const pts = samples
    .map((v, i) => `${(i / (samples.length - 1)) * 100},${18 - ((v - min) / span) * 16}`)
    .join(" ");
  const color = up ? "#34d399" : "#f87171";
  return (
    <svg viewBox="0 0 100 20" className="h-5 w-16 shrink-0" preserveAspectRatio="none" aria-hidden>
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function MarketCard({ className, label, price, samples, digits, floatClass = "it-hero-float" }: {
  className: string; label: string; price: string | null; samples: number[]; digits: number;
  /** P240 §3 — float rhythm varies per card so the drift feels organic */
  floatClass?: string;
}) {
  const first = samples[0];
  const last = samples[samples.length - 1];
  const up = !(last < first);
  return (
    <div
      className={`absolute z-20 flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.045] px-3.5 py-2.5 shadow-[0_8px_32px_rgba(0,0,0,0.45)] backdrop-blur-md ${floatClass} ${className}`}
    >
      <div className="min-w-0">
        <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-sky-200/70">{label}</div>
        <div className="font-number text-sm font-semibold tabular-nums text-white sm:text-base">
          {price ? `$${price}` : <span className="text-white/40">—</span>}
        </div>
      </div>
      <SparkLine samples={samples} up={up} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* P239 — guest-safe public quotes for the hero cards                    */
/* ------------------------------------------------------------------ */
const publicQuoteCache = new Map<string, number>();

/** Polls the PUBLIC /api/quotes endpoint (no auth, same source as the
 *  market ticker) once per minute. Real values only: nothing is invented,
 *  and the last known value survives remounts via the module cache. */
function usePublicQuote(yahoo: string): number | null {
  const [price, setPrice] = useState<number | null>(publicQuoteCache.get(yahoo) ?? null);
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const r = await fetch(`/api/quotes?symbols=${encodeURIComponent(yahoo)}`, { signal: AbortSignal.timeout(12000) });
        const d = await r.json();
        const v = d?.quotes?.[0]?.price;
        if (alive && Number.isFinite(v) && v > 0) {
          publicQuoteCache.set(yahoo, v as number);
          setPrice(v as number);
        }
      } catch { /* keep the last known value — never fabricate prices */ }
    };
    void load();
    const iv = setInterval(load, 60_000);
    return () => { alive = false; clearInterval(iv); };
  }, [yahoo]);
  return price;
}

/* ------------------------------------------------------------------ */
/* the hero globe (right half)                                          */
/* ------------------------------------------------------------------ */
const MAX_SAMPLES = 40;

function useRollingSamples(value: number | null) {
  const ref = useRef<number[]>([]);
  const [, force] = useState(0);
  useEffect(() => {
    if (!Number.isFinite(value) || (value ?? 0) <= 0) return;
    const arr = ref.current;
    if (arr.length && arr[arr.length - 1] === value) return; // identical ticks don't add points
    arr.push(value as number);
    if (arr.length > MAX_SAMPLES) arr.shift();
    force((n) => n + 1);
  }, [value]);
  return ref.current;
}

export default function HeroGlobe({ reduced }: { reduced: boolean }) {
  const btc = useServerQuote("BTCUSD"); // live Binance-WS display quote
  const xau = usePublicQuote("GC=F"); // public gold quote (strip's source)
  const nas = usePublicQuote("^NDX"); // public NAS100 quote (strip's source)
  // P238 — pause the WebGL loop entirely while the hero is offscreen:
  // scrolling into the platform sections must not keep burning GPU.
  const wrapRef = useRef<HTMLDivElement>(null);
  const [offscreen, setOffscreen] = useState(false);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setOffscreen(!e.isIntersecting), { threshold: 0.02 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const xauSamples = useRollingSamples(xau);
  const btcSamples = useRollingSamples(btc?.mid ?? null);
  const nasSamples = useRollingSamples(nas);

  // WebGL support probe (one-time) — no WebGL ⇒ CSS sphere fallback
  const webgl = useMemo(() => {
    if (typeof document === "undefined") return false;
    try {
      const c = document.createElement("canvas");
      return !!(c.getContext("webgl2") || c.getContext("webgl"));
    } catch { return false; }
  }, []);

  return (
    <div ref={wrapRef} className="relative mx-auto aspect-square w-full max-w-[min(92vw,640px)] xl:max-w-[680px]" aria-hidden>
      {/* deep-space backdrop wash */}
      <div
        className="absolute inset-0 rounded-full"
        style={{ background: "radial-gradient(circle at 50% 55%, rgba(38,80,160,0.22), rgba(9,13,24,0.0) 62%)" }}
      />
      {webgl ? (
        <Suspense
          fallback={
            /* lightweight CSS sphere while the 3D chunk loads */
            <div className="absolute inset-[10%] rounded-full" style={{ background: "radial-gradient(circle at 34% 30%, #2f5fae, #0b1530 58%, #05080f 100%)", boxShadow: "0 0 80px rgba(77,141,255,0.25)" }} />
          }
        >
          <GlobeCanvas reduced={reduced} paused={offscreen} />
        </Suspense>
      ) : (
        <div className="absolute inset-[10%] rounded-full" style={{ background: "radial-gradient(circle at 34% 30%, #2f5fae, #0b1530 58%, #05080f 100%)", boxShadow: "0 0 80px rgba(77,141,255,0.25)" }} />
      )}
      {/* floating market cards — real data only; a card renders once its
          value exists (P239 owner §2: NAS100 replaces the duplicate Total
          Payouts card; XAUUSD now has a working guest-safe source) */}
      {xau != null && <MarketCard className="left-0 top-[12%]" label="XAUUSD" price={fmtPrice(xau, 2)} samples={xauSamples} digits={2} />}
      {btc?.mid != null && <MarketCard className="right-0 top-[44%]" label="BTCUSDT" price={fmtPrice(btc.mid, 1)} samples={btcSamples} digits={1} />}
      {nas != null && <MarketCard className="bottom-[6%] left-[4%]" label="NAS100" price={fmtPrice(nas, 1)} samples={nasSamples} digits={1} floatClass="it-hero-float-slow" />}
    </div>
  );
}
