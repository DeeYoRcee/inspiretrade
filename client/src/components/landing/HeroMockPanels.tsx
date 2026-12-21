/**
 * P206 (owner) — the landing hero's right-side decorative mock panels, built
 * from the owner's reference design: a section pill row, a QUICK STATS panel,
 * a RANKINGS panel and a trade-analytics sentiment gauge, floating over the
 * candle art. PURELY DECORATIVE (same spirit as the illustrated candle art):
 * pointer-events-none, aria-hidden, sample values, no live claims. Names use
 * OUR sections only (Terminal / Journal / Prop Firm / Eco Calendar /
 * Rankings).
 */
import { TerminalSquare, BookOpenText, Briefcase, CalendarDays, Settings2 } from "lucide-react";

const PILLS = [
  { icon: TerminalSquare, label: "Terminal" },
  { icon: BookOpenText, label: "Journal" },
  { icon: Briefcase, label: "Prop Firm" },
  { icon: CalendarDays, label: "Eco Calendar" },
];

const WINNERS = [
  { name: "Svan", when: "2 years ago", amount: "$12,450.00" },
  { name: "Barlane", when: "2 years ago", amount: "$8,320.50" },
  { name: "Savo", when: "2 years ago", amount: "$6,100.00" },
];

const GAINERS = [
  { sym: "BTCUSD", pct: "+4.2%", up: 9 },
  { sym: "XAUUSD", pct: "+2.1%", up: 5 },
  { sym: "ETHUSD", pct: "+5.8%", up: 12 },
];

function Spark({ points, className = "" }: { points: number; className?: string }) {
  // tiny deterministic zig-zag sparkline
  const w = 64, h = 22;
  const seq = Array.from({ length: 12 }, (_, i) => {
    const y = h / 2 + Math.sin(i * 1.7 + points) * (h / 3) - (i * 0.9);
    return `${(i / 11) * w},${Math.max(2, Math.min(h - 2, y)).toFixed(1)}`;
  }).join(" ");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} fill="none" className={className}>
      <polyline points={seq} stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

function Donut({ pct }: { pct: number }) {
  const r = 17, c = 2 * Math.PI * r;
  return (
    <svg width="52" height="52" viewBox="0 0 52 52">
      <circle cx="26" cy="26" r={r} stroke="rgba(255,255,255,0.10)" strokeWidth="6" fill="none" />
      <circle
        cx="26" cy="26" r={r} stroke="url(#p206donut)" strokeWidth="6" fill="none" strokeLinecap="round"
        strokeDasharray={`${(pct / 100) * c} ${c}`} transform="rotate(-90 26 26)"
      />
      <defs>
        <linearGradient id="p206donut" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#34d399" />
          <stop offset="100%" stopColor="#38bdf8" />
        </linearGradient>
      </defs>
    </svg>
  );
}

function Gauge({ pct }: { pct: number }) {
  // semicircular sentiment arc (BULLISH 74% in the reference design)
  const w = 120, h = 62, r = 46, cx = w / 2, cy = h - 6;
  const len = Math.PI * r;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`} stroke="rgba(255,255,255,0.10)" strokeWidth="9" fill="none" strokeLinecap="round" />
      <path
        d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
        stroke="url(#p206gauge)" strokeWidth="9" fill="none" strokeLinecap="round"
        strokeDasharray={`${(pct / 100) * len} ${len}`}
      />
      <defs>
        <linearGradient id="p206gauge" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#34d399" />
        </linearGradient>
      </defs>
    </svg>
  );
}

const avatarTints = ["from-emerald-500/70 to-teal-500/70", "from-sky-500/70 to-indigo-500/70", "from-amber-500/70 to-orange-500/70"];

export function HeroMockPanels() {
  return (
    <div className="absolute inset-0 hidden lg:block" aria-hidden>
      {/* OUR sections — the pill row under the garland (owner: names follow
          our own sections only) */}
      <div className="absolute left-4 top-7 flex flex-wrap items-center gap-2">
        {PILLS.map(({ icon: Icon, label }) => (
          <span key={label} className="glass-panel inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold text-muted-foreground">
            <Icon className="h-3.5 w-3.5 text-emerald-300/90" />
            {label}
          </span>
        ))}
      </div>

      {/* QUICK STATS · MARKET SUMMARY */}
      <div className="hero-panel-float glass-panel absolute left-4 top-16 w-[47%] max-w-[340px] rounded-2xl p-3" style={{ animationDelay: "0.6s" }}>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[10px] font-bold uppercase tracking-widest text-foreground/80">Quick Stats <span className="text-muted-foreground/70">· Market Summary</span></p>
          <Settings2 className="h-3 w-3 text-muted-foreground/60" />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-lg bg-black/25 p-2">
            <p className="text-[9px] uppercase tracking-widest text-muted-foreground">Active Traders</p>
            <p className="mt-0.5 text-sm font-bold font-number text-foreground">124,850</p>
            <div className="mt-1 flex items-center justify-between">
              <p className="text-[9px] font-semibold text-emerald-400">+4.6%</p>
              <Spark points={1} className="text-emerald-400/80" />
            </div>
          </div>
          <div className="rounded-lg bg-black/25 p-2">
            <p className="text-[9px] uppercase tracking-widest text-muted-foreground">24h Volume</p>
            <p className="mt-0.5 text-sm font-bold font-number text-foreground">$1.42B</p>
            <div className="mt-1 flex items-center justify-between">
              <p className="text-[9px] font-semibold text-emerald-400">+6.4%</p>
              <Spark points={2} className="text-emerald-400/80" />
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-lg bg-black/25 p-2">
            <Donut pct={68} />
            <div>
              <p className="text-[9px] uppercase tracking-widest text-muted-foreground">Win Rate</p>
              <p className="text-sm font-bold font-number text-emerald-400">68.4%</p>
            </div>
          </div>
          <div className="rounded-lg bg-black/25 p-2">
            <p className="text-[9px] uppercase tracking-widest text-muted-foreground">Top Gainers</p>
            {GAINERS.map((g) => (
              <div key={g.sym} className="mt-1 flex items-center justify-between">
                <span className="text-[9px] font-semibold text-foreground/80">{g.sym}</span>
                <span className="scale-75 text-emerald-400/80"><Spark points={g.up} /></span>
                <span className="text-[9px] font-semibold text-emerald-400">{g.pct}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* RANKINGS · RECENT WINNERS */}
      <div className="hero-panel-float glass-panel absolute right-4 top-14 w-[36%] max-w-[250px] rounded-2xl p-3" style={{ animationDelay: "1.4s" }}>
        <div className="mb-2 flex items-center gap-1.5">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-70" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
          </span>
          <p className="text-[10px] font-bold uppercase tracking-widest text-foreground/80">Rankings</p>
          <p className="text-[9px] uppercase tracking-widest text-muted-foreground/70">· Recent Winners</p>
        </div>
        {WINNERS.map((wr, i) => (
          <div key={wr.name} className="mb-2 flex items-center justify-between last:mb-0">
            <div className="flex items-center gap-2">
              <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br text-[10px] font-bold text-white/90 ${avatarTints[i % avatarTints.length]}`}>{wr.name.slice(0, 1)}</span>
              <div>
                <p className="text-[10px] font-semibold leading-tight text-foreground/85">{wr.name}</p>
                <p className="text-[8px] leading-tight text-muted-foreground/70">{wr.when}</p>
              </div>
            </div>
            <p className="text-[10px] font-bold font-number text-emerald-400">{wr.amount}</p>
          </div>
        ))}
      </div>

      {/* QUICK TRADE ANALYTICS · MARKET SENTIMENT */}
      <div className="hero-panel-float glass-panel absolute left-[8%] top-[62%] w-[40%] max-w-[280px] rounded-2xl p-3" style={{ animationDelay: "2.2s" }}>
        <p className="text-[10px] font-bold uppercase tracking-widest text-foreground/80">Quick Trade Analytics</p>
        <p className="mt-2 text-[9px] uppercase tracking-widest text-muted-foreground">Market Sentiment</p>
        <div className="flex items-end justify-center gap-1.5">
          <Gauge pct={74} />
          <p className="pb-1 text-[11px] font-bold text-emerald-400">BULLISH 74%</p>
        </div>
      </div>

      {/* decorative skeleton rows (the reference design's loading bars) */}
      <div className="absolute right-6 top-[64%] w-[26%] space-y-2.5">
        {[88, 64, 76].map((w, i) => (
          <div key={i} className="h-2 rounded-full bg-white/10" style={{ width: `${w}%` }} />
        ))}
      </div>
      <div className="absolute right-[38%] top-[40%] flex flex-col gap-1.5">
        {[0, 1, 2].map((i) => (
          <span key={i} className="h-1 w-1 rounded-full bg-emerald-300/50" />
        ))}
      </div>
    </div>
  );
}
