/**
 * P184 R2 (owner) — the landing's interactive 3D corner.
 *
 * The always-visible auth panel is GONE: Log In / Get Traded reveal it on
 * demand. What sits in its place (shifted left, filling the hero) is a
 * mouse-driven 3D stack of trading surfaces — a mini terminal card, a trade
 * ticket and a journal stat card — floating over the dark scene. Pure CSS
 * transforms driven by pointer position (desktop only), idle float kept
 * subtle, everything static under prefers-reduced-motion. Abstract shapes
 * only — NO numbers, no fake market data.
 */
import { useRef, useState } from "react";
import { TerminalSquare, BookOpen, Briefcase, TrendingUp } from "lucide-react";

export function HeroPlayground({ reduced }: { reduced: boolean }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });

  const onMove = (e: React.MouseEvent) => {
    if (reduced) return;
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect) return;
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ x: -py * 10, y: px * 12 });
  };

  const scene = (tiltX: number, tiltY: number) => ({
    transform: `rotateX(${tilt.x + tiltX}deg) rotateY(${tilt.y + tiltY}deg)`,
    transition: reduced ? "none" : "transform 0.25s cubic-bezier(0.22,1,0.36,1)",
  });

  return (
    <div
      ref={wrapRef}
      onMouseMove={onMove}
      onMouseLeave={() => setTilt({ x: 0, y: 0 })}
      className="relative mx-auto w-full max-w-xl lg:mx-0 lg:ml-0"
      style={{ perspective: "1200px" }}
    >
      <div className="relative h-[380px] sm:h-[420px]" style={{ transformStyle: "preserve-3d" }}>
        {/* back panel — the terminal surface */}
        <div
          className={`absolute left-0 top-6 w-[86%] rounded-2xl border border-border/50 bg-card/30 shadow-[0_28px_80px_-30px_rgba(0,0,0,0.9)] backdrop-blur-md ${reduced ? "" : "it-hero-float"}`}
          style={{ ...scene(0, 0), transformStyle: "preserve-3d" }}
        >
          <div className="flex items-center justify-between border-b border-border/40 bg-white/[0.03] px-4 py-2.5">
            <span className="flex items-center gap-2 text-[11px] font-bold tracking-wide text-foreground/80">
              <TerminalSquare className="h-3.5 w-3.5 text-primary" /> Terminal
            </span>
            <span className="flex gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-border/70" />
              <span className="h-1.5 w-1.5 rounded-full bg-primary/60" />
            </span>
          </div>
          <svg viewBox="0 0 300 130" className="block h-auto w-full" aria-hidden>
            <g stroke="rgba(148,163,184,0.12)" strokeWidth="0.6">
              {[26, 52, 78, 104].map((y) => <line key={y} x1="0" y1={y} x2="300" y2={y} />)}
            </g>
            {[18, 50, 82, 114, 146, 178, 210, 242, 274].map((x, i) => {
              const up = i % 3 !== 1;
              const top = 24 + (i % 4) * 12;
              const h = 34 + (i % 3) * 14;
              return (
                <g key={x}>
                  <line x1={x + 6} y1={top - 8} x2={x + 6} y2={top + h + 8} stroke={up ? "#4ade80" : "#f87171"} strokeWidth="1.2" opacity="0.85" />
                  <rect x={x} y={top} width="12" height={h} rx="1.5" fill={up ? "rgba(74,222,128,0.85)" : "rgba(248,113,113,0.8)"} />
                </g>
              );
            })}
            <path d="M8,104 L46,92 L84,98 L122,74 L160,82 L198,58 L236,66 L274,40 L296,46" fill="none" stroke="#22c55e" strokeWidth="1.6" opacity="0.8" strokeLinecap="round" />
          </svg>
        </div>

        {/* middle card — the trade ticket */}
        <div
          className="absolute right-0 top-0 w-[46%] rounded-2xl border border-primary/40 bg-card/60 p-3 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.9),0_0_30px_-10px_hsl(var(--primary)/0.4)] backdrop-blur-md"
          style={{ ...scene(6, -6), transform: `translateZ(50px) rotateX(${tilt.x + 6}deg) rotateY(${tilt.y - 6}deg)` }}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-foreground/80">Trade</span>
            <TrendingUp className="h-3.5 w-3.5 text-success" />
          </div>
          <div className="mt-2 space-y-1.5">
            <div className="h-1.5 w-full rounded-full bg-primary/50" />
            <div className="h-1.5 w-4/5 rounded-full bg-border/70" />
            <div className="h-1.5 w-3/5 rounded-full bg-border/50" />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-1.5">
            <span className="flex h-6 items-center justify-center rounded-md bg-success/20 text-[9px] font-black uppercase tracking-wider text-success">buy</span>
            <span className="flex h-6 items-center justify-center rounded-md bg-destructive/20 text-[9px] font-black uppercase tracking-wider text-destructive">sell</span>
          </div>
        </div>

        {/* front card — the journal stat */}
        <div
          className="absolute bottom-2 right-[8%] w-[52%] rounded-2xl border border-border/50 bg-card/70 p-3 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.95)] backdrop-blur-md"
          style={{ transform: `translateZ(90px) rotateX(${tilt.x + 4}deg) rotateY(${tilt.y + 7}deg)`, transition: reduced ? "none" : "transform 0.25s cubic-bezier(0.22,1,0.36,1)" }}
        >
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary">
              <BookOpen className="h-3.5 w-3.5" />
            </span>
            <span className="text-[10px] font-black uppercase tracking-[0.2em] text-foreground/80">Journal</span>
          </div>
          <div className="mt-2 flex items-end gap-1">
            {[38, 52, 44, 66, 58, 80, 72].map((h, i) => (
              <span key={i} className="w-3 rounded-sm bg-primary/70" style={{ height: h / 3.2 }} />
            ))}
          </div>
          <div className="mt-2 flex items-center gap-1.5">
            <Briefcase className="h-3 w-3 text-muted-foreground" />
            <span className="h-1.5 w-2/3 rounded-full bg-border/60" />
          </div>
        </div>
      </div>
    </div>
  );
}
