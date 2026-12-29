/**
 * Dev harness for the real 5k$, 10k$ and 25k$ fragment collections
 * (NOT routed in production). Open: /frag-harness.html
 */
import { FragmentCard } from "@/components/rewards/FragmentCard";
import { FRAGMENTS, GOLD_FRAGMENTS, TRADING_FRAGMENTS } from "@shared/fragments";
import "@/index.css";

const COLLECTIONS = [
  { title: "5k$ Prop", fragments: FRAGMENTS },
  { title: "10k$ Prop", fragments: GOLD_FRAGMENTS },
  { title: "25k$ Prop", fragments: TRADING_FRAGMENTS },
] as const;

function Harness() {
  return (
    <div className="min-h-screen bg-background p-6 text-foreground">
      {COLLECTIONS.map(({ title, fragments }) => (
        <section key={title} className="mb-8">
          <h1 className="mb-4 text-lg font-bold text-white">{title} energy fragments</h1>
          <div className="grid max-w-[900px] grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-5">
            {fragments.map((fragment, index) => (
              <FragmentCard
                key={fragment.id}
                fragmentId={fragment.id}
                count={index === 8 ? 0 : index % 4 === 0 ? 2 + index : undefined}
              />
            ))}
          </div>
        </section>
      ))}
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
