import { useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Dna, Info, Sparkles, TrendingUp, TrendingDown } from "lucide-react";
import { useTrades } from "@/hooks/use-trades";
import { computeTraderDna, type DnaResult, type DnaSourceFilter, type DnaWindow } from "@/lib/trader-dna";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * PHASE 156 — Trader DNA section (Profile page). Six behavior dimensions
 * computed from the journal's REAL trade records (useTrades — react-query
 * cache, so no extra Firebase reads; the memo recomputes only when the
 * trades array changes). Radar chart is a custom animated SVG — no new
 * dependencies.
 */

const WINDOWS: { id: DnaWindow; label: string }[] = [
  { id: 7, label: "7D" },
  { id: 30, label: "30D" },
  { id: 90, label: "90D" },
  { id: "all", label: "All" },
];
const SOURCES: { id: DnaSourceFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "prop", label: "Prop" },
  { id: "external", label: "External" },
  { id: "manual", label: "Manual" },
];

function ScoreCountUp({ value }: { value: number }) {
  const reduced = useReducedMotion();
  return (
    <motion.span
      key={value}
      initial={reduced ? false : { opacity: 0.4, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: "easeOut" }}
      className="tabular-nums"
    >
      {Math.round(value)}
    </motion.span>
  );
}

function Radar({ result }: { result: DnaResult }) {
  const size = 260;
  const cx = size / 2;
  const cy = size / 2;
  const R = 92;
  const dims = result.dimensions;
  const n = dims.length;
  const reduced = useReducedMotion();
  const point = (i: number, r: number): [number, number] => {
    const a = (Math.PI * 2 * i) / n - Math.PI / 2;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  };
  const poly = dims.map((d, i) => point(i, d.score != null ? (d.score / 100) * R : 0).join(",")).join(" ");
  const grid = [0.25, 0.5, 0.75, 1].map((f) =>
    dims.map((_, i) => point(i, R * f).join(",")).join(" "),
  );
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="mx-auto h-auto w-full max-w-[280px]" role="img" aria-label="Trader DNA radar chart">
      {grid.map((g, i) => (
        <polygon key={i} points={g} fill="none" stroke="hsl(215 20% 80% / 0.14)" strokeWidth="1" />
      ))}
      {dims.map((_, i) => {
        const [x, y] = point(i, R);
        return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="hsl(215 20% 80% / 0.10)" strokeWidth="1" />;
      })}
      <motion.polygon
        points={poly}
        fill="hsl(213 94% 60% / 0.16)"
        stroke="hsl(213 94% 62% / 0.9)"
        strokeWidth="2"
        initial={reduced ? false : { scale: 0.4, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 120, damping: 18 }}
        style={{ transformOrigin: `${cx}px ${cy}px` }}
      />
      {dims.map((d, i) => {
        const [x, y] = point(i, d.score != null ? (d.score / 100) * R : 0);
        return d.score != null ? <circle key={d.id} cx={x} cy={y} r="3.5" fill="hsl(213 94% 65%)" /> : null;
      })}
      {dims.map((d, i) => {
        const [x, y] = point(i, R + 20);
        return (
          <text
            key={d.id}
            x={x}
            y={y}
            textAnchor={x > cx + 6 ? "start" : x < cx - 6 ? "end" : "middle"}
            dominantBaseline="middle"
            className="fill-muted-foreground"
            style={{ fontSize: 9.5, fontWeight: 600 }}
          >
            {d.score != null ? `${d.score}` : "–"}
          </text>
        );
      })}
    </svg>
  );
}

export function TraderDnaSection() {
  const { data: trades, isLoading } = useTrades();
  const [win, setWin] = useState<DnaWindow>(30);
  const [src, setSrc] = useState<DnaSourceFilter>("all");
  // memoized: recomputes only when the cached trades array or a filter changes
  const result = useMemo(
    () => computeTraderDna(trades ?? [], { window: win, source: src }),
    [trades, win, src],
  );
  const anyData = result.stats.completed > 0;
  const scored = result.dimensions.filter((d) => d.score != null);

  return (
    <div className="rounded-2xl border border-border/50 bg-card/40 p-4 sm:p-5">
      <div className="mb-1 flex items-center gap-2">
        <Dna className="h-4 w-4 text-primary" />
        <h3 className="text-sm font-semibold">Trader DNA</h3>
        <span className="ml-auto text-[10px] text-muted-foreground">
          {result.stats.windowLabel} · {result.stats.sourceLabel}
        </span>
      </div>
      <p className="mb-3 text-[11px] leading-snug text-muted-foreground">
        Computed from your real journal records — realized PnL only. No estimates, no personality quiz.
      </p>

      {/* filters */}
      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        {WINDOWS.map((w) => (
          <button
            key={String(w.id)}
            onClick={() => setWin(w.id)}
            className={cn(
              "rounded-full px-2.5 py-0.5 text-[10px] font-semibold transition-colors",
              win === w.id ? "bg-primary text-primary-foreground" : "bg-secondary/60 text-muted-foreground hover:text-foreground",
            )}
          >
            {w.label}
          </button>
        ))}
        <span className="mx-1 h-4 w-px bg-border/60" />
        {SOURCES.map((s) => (
          <button
            key={s.id}
            onClick={() => setSrc(s.id)}
            className={cn(
              "rounded-full px-2.5 py-0.5 text-[10px] font-semibold transition-colors",
              src === s.id ? "bg-primary/80 text-primary-foreground" : "bg-secondary/60 text-muted-foreground hover:text-foreground",
            )}
          >
            {s.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <p className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading your journal…
        </p>
      ) : !anyData ? (
        <div className="flex flex-col items-center gap-2 py-10 text-center">
          <motion.div
            animate={{ rotate: [0, -8, 8, 0] }}
            transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
          >
            <Dna className="h-7 w-7 text-muted-foreground/50" />
          </motion.div>
          <p className="text-xs font-medium">Not enough data</p>
          <p className="max-w-[30ch] text-[11px] text-muted-foreground">
            Your DNA appears once completed trades land in the journal. {result.stats.incomplete > 0 ? `(${result.stats.incomplete} open/incomplete trade${result.stats.incomplete === 1 ? "" : "s"} excluded.)` : ""}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-[280px_1fr]">
          {/* radar + overall */}
          <div className="relative">
            <Radar result={result} />
            <div className="absolute inset-x-0 top-[38%] text-center">
              <p className="text-[9px] uppercase tracking-[0.2em] text-muted-foreground">DNA score</p>
              <p className="text-2xl font-bold text-foreground">
                {result.overall != null ? <ScoreCountUp value={result.overall} /> : <span className="text-sm text-muted-foreground">Not enough data</span>}
              </p>
              {result.overall != null && <p className="text-[10px] text-muted-foreground">{scored.length}/6 dimensions scored</p>}
            </div>
          </div>

          {/* dimension cards */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {result.dimensions.map((d) => (
              <div
                key={d.id}
                className={cn(
                  "rounded-xl border p-2.5 transition-colors",
                  d.score != null ? "border-primary/25 bg-primary/[0.06]" : "border-border/40 bg-background/40",
                )}
                title={d.formula}
              >
                <p className="text-[10px] font-semibold leading-tight text-foreground/90">{d.label}</p>
                {d.score != null ? (
                  <>
                    <p className="mt-1 text-lg font-bold leading-none text-primary">
                      <ScoreCountUp value={d.score} />
                      <span className="text-[10px] font-medium text-muted-foreground">/100</span>
                    </p>
                    <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-secondary">
                      <motion.div
                        className="h-full rounded-full bg-gradient-to-r from-sky-500 to-blue-400"
                        initial={{ width: 0 }}
                        animate={{ width: `${d.score}%` }}
                        transition={{ duration: 0.7, ease: "easeOut" }}
                      />
                    </div>
                  </>
                ) : (
                  <p className="mt-1.5 text-[10px] leading-tight text-muted-foreground">Not enough data</p>
                )}
                <p className="mt-1 text-[9.5px] leading-tight text-muted-foreground">{d.n} completed trades</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {anyData && (
        <>
          {/* strongest / weakest + style */}
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {result.strongest && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.07] p-2.5">
                <TrendingUp className="h-4 w-4 shrink-0 text-emerald-400" />
                <p className="text-[11px] leading-snug">
                  <span className="font-semibold">Strongest: {result.strongest.label}</span>{" "}
                  <span className="text-muted-foreground">— {result.strongest.score}/100</span>
                </p>
              </div>
            )}
            {result.weakest && (
              <div className="flex items-center gap-2 rounded-xl border border-amber-500/25 bg-amber-500/[0.07] p-2.5">
                <TrendingDown className="h-4 w-4 shrink-0 text-amber-400" />
                <p className="text-[11px] leading-snug">
                  <span className="font-semibold">Needs work: {result.weakest.label}</span>{" "}
                  <span className="text-muted-foreground">— {result.weakest.score}/100</span>
                </p>
              </div>
            )}
          </div>
          <div className="mt-2 flex items-start gap-2 rounded-xl border border-border/40 bg-background/40 p-2.5">
            <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
            <p className="text-[11px] leading-snug text-foreground/90">{result.style}</p>
          </div>

          {/* insights */}
          {result.insights.length > 0 && (
            <div className="mt-3">
              <p className="mb-1.5 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                <Info className="h-3 w-3" /> Personal insights
              </p>
              <ul className="space-y-1.5">
                {result.insights.map((ins) => (
                  <li key={ins.id} className="flex items-start gap-2 text-[11px] leading-snug text-foreground/85">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-primary" />
                    {ins.text}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* sample + transparency */}
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-border/40 pt-2 text-[10px] text-muted-foreground">
            <span>Sample: {result.stats.completed} completed trades</span>
            <span>{result.stats.activeDays} active days</span>
            {result.stats.incomplete > 0 && <span>{result.stats.incomplete} open/incomplete excluded</span>}
            {result.stats.duplicates > 0 && <span>{result.stats.duplicates} duplicates ignored</span>}
            {result.stats.firstTradeAt && (
              <span>
                Period: {new Date(result.stats.firstTradeAt).toLocaleDateString()} – {new Date(result.stats.lastTradeAt ?? Date.now()).toLocaleDateString()}
              </span>
            )}
            <span>Updated {new Date(result.stats.generatedAt).toLocaleTimeString()}</span>
            <span className="w-full">Net PnL (realized): {result.stats.netPnl >= 0 ? "+" : "-"}${Math.abs(result.stats.netPnl).toFixed(2)} · formulas are shown on each dimension card's hover.</span>
          </div>
        </>
      )}
    </div>
  );
}
