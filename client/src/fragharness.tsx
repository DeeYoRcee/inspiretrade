/**
 * Dev harness — P303 plain fragment pieces (NOT routed in production).
 * Renders the real 5k$ 1–9 set, three 10k$ pieces and one custom-case
 * fallback card so the plain-puzzle redesign can be inspected without a
 * backend. Open: /frag-harness.html
 */
import { FragmentCard } from "@/components/rewards/FragmentCard";
import "@/index.css";

const FIVE_K = [
  ["discipline", 16], ["patience", 11], ["risk-management", 7],
  ["backtesting", 9], ["trading-plan", 2], ["psychology", 2],
  ["consistency", 0], ["execution", 3], ["master-trader", 0],
] as const;

function Harness() {
  return (
    <div className="min-h-screen bg-background p-6 text-foreground">
      <h1 className="mb-4 text-lg font-bold text-white">P303 — plain fragment pieces (5k$ 1…9)</h1>
      <div className="grid max-w-[900px] grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-5">
        {FIVE_K.map(([id, count]) => (
          <FragmentCard key={id} fragmentId={id} count={count > 1 ? count : undefined} />
        ))}
      </div>
      <h1 className="mb-4 mt-8 text-lg font-bold text-white">10k$ set (first three)</h1>
      <div className="grid max-w-[560px] grid-cols-3 gap-3">
        <FragmentCard fragmentId="gold-1" count={4} />
        <FragmentCard fragmentId="gold-2" count={1} />
        <FragmentCard fragmentId="gold-3" />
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
