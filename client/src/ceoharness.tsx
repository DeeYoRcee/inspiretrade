/**
 * P178 — CEO FRAME PREVIEW RIG (dev-only, never shipped: the vite build input
 * is index.html only). Renders the REAL ProfileFrame component with the
 * redesigned CEO catalog entry (shared/frames.ts) in the three owner-requested
 * surfaces:
 *   1. profile avatar (ring variant, story-ring)
 *   2. larger profile preview (large ring avatar + the hero card band with
 *      the nameplate — the two card-mode surfaces the profile actually uses)
 *   3. frame selection interface (gallery-style tiles + picker swatches)
 * No auth, no mocks — the frame catalog is a pure shared module, so this rig
 * shows exactly what the app will render for the CEO account.
 */
import { createRoot } from "react-dom/client";
import { ProfileFrame, FrameSwatch } from "@/components/profile/ProfileFrame";
import { cn } from "@/lib/utils";
import "./index.css";

function Monogram({ className, big }: { className?: string; big?: boolean }) {
  return (
    <div className={cn(
      "flex items-center justify-center rounded-full bg-gradient-to-br from-slate-700 via-slate-900 to-black text-amber-200",
      className,
    )}>
      <span className={cn("font-black tracking-widest", big ? "text-2xl" : "text-sm")}>CEO</span>
    </div>
  );
}

function Section({ n, title, children }: { n: string; title: string; children: React.ReactNode }) {
  return (
    <section className="mx-auto w-full max-w-3xl">
      <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.2em] text-slate-500">{n} · {title}</p>
      {children}
    </section>
  );
}

function CeoHarness() {
  return (
    <div className="min-h-full space-y-8 px-4 py-8 text-slate-200">
      <header className="mx-auto max-w-3xl">
        <h1 className="text-xl font-black tracking-tight text-amber-300">P178 — CEO frame, luxury redesign</h1>
        <p className="mt-1 text-xs text-muted-foreground">Real ProfileFrame + the shared catalog. Preview only — nothing pushed or deployed.</p>
      </header>

      {/* 1 — profile avatar (ring variant) */}
      <Section n="1" title="Profile avatar — ring variant">
        <div className="flex items-end gap-8 rounded-2xl border border-border/40 bg-[#0d1117] p-6">
          <ProfileFrame frame="ceo">
            <Monogram className="h-24 w-24" />
          </ProfileFrame>
          <ProfileFrame frame="ceo">
            <Monogram className="h-16 w-16 text-xs" />
          </ProfileFrame>
          <div className="pb-1 text-[11px] leading-5 text-slate-400">
            <p>24px ring footprint — same as every award frame</p>
            <p>graphite engraved hairline → champagne bezel → engraved gold band</p>
            <p>slow breathing glow + occasional gold glint (top-right)</p>
          </div>
        </div>
      </Section>

      {/* 2 — larger profile preview (hero card + poster avatar) */}
      <Section n="2" title="Larger profile preview — hero card (card variant) + poster avatar">
        <div className="grid gap-6 sm:grid-cols-[auto,1fr]">
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-border/40 bg-[#0d1117] p-6">
            <ProfileFrame frame="ceo">
              <Monogram big className="h-36 w-36" />
            </ProfileFrame>
            <p className="text-sm font-bold text-slate-100">D. RAKHIMOV</p>
            <p className="text-[11px] text-muted-foreground">@inspire-ceo · Founder &amp; CEO</p>
          </div>
          <ProfileFrame frame="ceo" variant="card" className="self-start">
            <div className="rounded-3xl bg-[#0f1420] p-6">
              <div className="flex items-center gap-4">
                <Monogram className="h-16 w-16" />
                <div>
                  <p className="text-lg font-black text-slate-100">InspireTrade</p>
                  <p className="text-[11px] text-muted-foreground">Official platform account</p>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                {[["Trades", "1 284"], ["Win rate", "63%"], ["Profit", "+$41 200"]].map(([k, v]) => (
                  <div key={k} className="rounded-xl border border-border/40 bg-card/40 py-2">
                    <p className="font-number text-sm font-black text-slate-100">{v}</p>
                    <p className="text-[10px] text-muted-foreground">{k}</p>
                  </div>
                ))}
              </div>
            </div>
          </ProfileFrame>
        </div>
      </Section>

      {/* 3 — frame selection interface (tiles + swatches, CEO vs neighbours) */}
      <Section n="3" title="Frame selection interface — gallery tiles + picker swatches">
        <div className="grid gap-4 rounded-2xl border border-border/40 bg-[#0d1117] p-6 sm:grid-cols-3">
          <div className="flex flex-col items-center gap-2 pb-3">
            <ProfileFrame frame="ceo" variant="card" compact plate>
              <div className="flex h-24 w-full items-center justify-center rounded-3xl bg-gradient-to-br from-slate-800 to-slate-950">
                <Monogram className="h-14 w-14" />
              </div>
            </ProfileFrame>
            <p className="text-xs font-bold text-amber-300">CEO</p>
            <p className="text-[10px] text-muted-foreground">exclusive · super_admin</p>
          </div>
          <div className="flex flex-col items-center gap-2 pb-3 opacity-90">
            <ProfileFrame frame="trader-year" variant="card" compact plate>
              <div className="flex h-24 w-full items-center justify-center rounded-3xl bg-gradient-to-br from-slate-800 to-slate-950">
                <Monogram className="h-14 w-14" />
              </div>
            </ProfileFrame>
            <p className="text-xs font-bold text-slate-200">Trader of the Year</p>
            <p className="text-[10px] text-muted-foreground">award · granted</p>
          </div>
          <div className="flex flex-col items-center gap-2 pb-3 opacity-90">
            <ProfileFrame frame="vip" variant="card" compact plate>
              <div className="flex h-24 w-full items-center justify-center rounded-3xl bg-gradient-to-br from-slate-800 to-slate-950">
                <Monogram className="h-14 w-14" />
              </div>
            </ProfileFrame>
            <p className="text-xs font-bold text-slate-200">VIP</p>
            <p className="text-[10px] text-muted-foreground">premium members</p>
          </div>
        </div>
        <div className="mt-4 flex items-center gap-3 rounded-2xl border border-border/40 bg-[#0d1117] p-5">
          <FrameSwatch frame="ceo" />
          <FrameSwatch frame="trader-year" />
          <FrameSwatch frame="vip" />
          <p className="ms-2 text-[11px] text-slate-400">picker swatches (CEO first)</p>
        </div>
      </Section>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<CeoHarness />);
