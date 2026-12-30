/**
 * tp-harness (P311/P313, dev-only, NOT routed) — mounts the REAL TraderPassSection
 * with the /api/rewards/claim endpoint stubbed at the network level, so the
 * premium redesign can be inspected at desktop and phone widths with
 * realistic state (level 7, 742 season XP, premium not owned, some claims).
 * Same pattern as gw-harness / cal-harness.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { TraderPassSection } from "@/components/rewards/TraderPassSection";
import { Toaster } from "@/components/ui/toaster";
import { auth } from "@/lib/firebase";
import "./index.css";

/* dev-only: shadow auth.currentUser so authedFetch reaches the fetch stub
   (locally Firebase runs on dummy config and can never sign in) */
try {
  Object.defineProperty(auth, "currentUser", {
    configurable: true,
    get: () => ({ uid: "testuid", getIdToken: async () => "harness-token" }),
  });
} catch { /* real session wins */ }


const PASS = {
  ok: true,
  pass: {
    season: { id: "season-1", number: 1, name: "SEASON 1", startsAt: Date.UTC(2027, 0, 1), endsAt: Date.UTC(2027, 1, 1) },
    seasonStatus: "upcoming",
    seasonXp: 742,
    level: 7,
    premium: false,
    claims: {
      "1": { status: "claimed", claimedAt: Date.now() - 86_400_000 },
      "3": { status: "claimed", claimedAt: Date.now() - 43_200_000 },
    } as any,
    notifications: {},
    pendingCelebrations: [],
    history: [] as any[],
    fragmentProgress: {
      "5000/7": { count: 1, denominator: 7, label: "$5,000 Prop Account (2-Step)" },
    },
    /* P313 — ?nopurchase=1 exercises the checkout-not-configured state
       (disabled "Coming soon" button, no technical message) */
    purchaseConfigured: !new URLSearchParams(window.location.search).has("nopurchase"),
  },
};

const realFetch = window.fetch.bind(window);
window.fetch = async (input: any, init?: any) => {
  const url = typeof input === "string" ? input : String(input?.url ?? "");
  if (url.includes("/api/rewards/claim")) {
    return new Response(JSON.stringify(PASS), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  return realFetch(input, init);
};

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

function Harness() {
  useEffect(() => {
    document.documentElement.classList.add("dark");
  }, []);
  return (
    <QueryClientProvider client={queryClient}>
      <div className="min-h-screen bg-[#0b0e13] px-3 py-6 text-foreground">
        <div className="mx-auto max-w-6xl">
          <TraderPassSection />
        </div>
      </div>
      <Toaster />
    </QueryClientProvider>
  );
}

createRoot(document.getElementById("root")!).render(<Harness />);
