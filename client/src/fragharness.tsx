/**
 * Dev harness for the real 5k$, 10k$ and 25k$ fragment collections
 * (NOT routed in production). Open: /frag-harness.html
 * P312 — the top half now shows the NEW assembled 3×3 FragmentBoard in the
 * three ownership states (partial / empty / complete); the FragmentCard grid
 * below stays for the Inventory surface comparison.
 */
import { FragmentBoard } from "@/components/rewards/FragmentBoard";
import { FragmentCard } from "@/components/rewards/FragmentCard";
import { FRAGMENTS, GOLD_FRAGMENTS, TRADING_FRAGMENTS } from "@shared/fragments";
import { useState } from "react";
import "@/index.css";

const COLLECTIONS = [
  { set: "inspire" as const, title: "5k$ Prop", fragments: FRAGMENTS },
  { set: "gold" as const, title: "10k$ Prop", fragments: GOLD_FRAGMENTS },
  { set: "trading" as const, title: "25k$ Prop", fragments: TRADING_FRAGMENTS },
] as const;

const PARTIAL: Record<string, number> = {
  discipline: 2, patience: 1, "risk-management": 1, "trading-plan": 1,
  "gold-1": 1, "gold-3": 3, "gold-5": 1,
  "trading-1": 1,
};

function Harness() {
  const [set, setSet] = useState<"inspire" | "gold" | "trading">("inspire");
  const current = COLLECTIONS.find((c) => c.set === set)!;
  const complete = current.fragments.every((f) => (PARTIAL[f.id] || 0) >= 1);
  return (
    <div className="min-h-screen bg-background p-6 text-foreground">
      <h1 className="mb-2 text-lg font-bold text-white">P312 — assembled FragmentBoard (Rewards section)</h1>
      <div className="mb-4 flex gap-2">
        {COLLECTIONS.map((c) => (
          <button key={c.set} onClick={() => setSet(c.set)}
            className={"rounded-full border px-4 py-1.5 text-xs font-bold " + (set === c.set ? "border-emerald-400/60 bg-emerald-400/15 text-emerald-200" : "border-white/15 text-white/60")}>
            {c.title}
          </button>
        ))}
      </div>
      <div className="rounded-2xl border border-white/10 bg-card/30 p-5" style={{ maxWidth: 560 }}>
        <FragmentBoard fragments={current.fragments} inventory={PARTIAL} set={set} complete={complete} />
      </div>

      <h1 className="mb-3 mt-10 text-lg font-bold text-white">empty / complete states (5k$)</h1>
      <div className="grid max-w-[900px] grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-card/30 p-4">
          <p className="mb-2 text-center text-xs text-white/50">nothing owned</p>
          <FragmentBoard fragments={FRAGMENTS} inventory={{}} set="inspire" complete={false} />
        </div>
        <div className="rounded-2xl border border-white/10 bg-card/30 p-4">
          <p className="mb-2 text-center text-xs text-white/50">all 9 owned (complete)</p>
          <FragmentBoard fragments={FRAGMENTS} inventory={Object.fromEntries(FRAGMENTS.map((f) => [f.id, 1]))} set="inspire" complete />
        </div>
      </div>

      <h1 className="mb-4 mt-10 text-lg font-bold text-white">FragmentCard (Inventory surface, unchanged)</h1>
      <div className="grid max-w-[900px] grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-5">
        {FRAGMENTS.map((fragment, index) => (
          <FragmentCard
            key={fragment.id}
            fragmentId={fragment.id}
            count={index === 8 ? 0 : index % 4 === 0 ? 2 + index : undefined}
          />
        ))}
      </div>
      <h1 className="mb-4 mt-8 text-lg font-bold text-white">custom-case fallback</h1>
      <div className="grid max-w-[240px] grid-cols-2 gap-3">
        <FragmentCard fragmentId="unknown-custom" />
        <FragmentCard fragmentId="unknown-custom" highlight />
      </div>
    </div>
  );
}

import { createRoot } from "react-dom/client";
createRoot(document.getElementById("root")!).render(<Harness />);

