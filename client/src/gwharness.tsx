/**
 * Dev-only P295/P296 giveaway visual harness (never shipped).
 * Stubs the giveaway endpoints at the network level and mounts the REAL
 * SessionTracker (with the new SVG gift box + wiggle/lid animations) and the
 * REAL GiveawayPopup (snow-globe redesign) — no component code is copied,
 * the harness exercises exactly what ships.
 */
import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { LanguageProvider } from "@/lib/language-context";
import { SessionTracker } from "@/components/dashboard/SessionTracker";
import { GiveawayPopup } from "@/components/giveaway/GiveawayPopup";
import "./index.css";

/* ---- network stubs: the giveaway surfaces read REAL server config ---- */
const STATUS = {
  ok: true,
  event: "christmas-giveaway-2026",
  poolUsd: 725000,
  winners: 50,
  distribution: [
    { size: 5000, count: 25, label: "$5,000" },
    { size: 10000, count: 10, label: "$10,000" },
    { size: 25000, count: 10, label: "$25,000" },
    { size: 50000, count: 5, label: "$50,000" },
  ],
  deadlineMs: Date.now() + 28 * 86_400_000,
  tzLabel: "UTC",
  closed: false,
  drawn: false,
  ended: false,
  entrantCount: 3,
  entered: false,
  username: "demo_trader",
  usernameRequired: false,
};

const realFetch = window.fetch.bind(window);
window.fetch = async (input: any, init?: any) => {
  const url = typeof input === "string" ? input : String(input?.url ?? "");
  if (url.includes("giveaway-status")) {
    return new Response(JSON.stringify(STATUS), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  if (url.includes("giveaway-entrants")) {
    return new Response(JSON.stringify({
      ok: true, count: 3,
      entrants: [
        { username: "goldking", enteredAt: Date.now() - 42_000 },
        { username: "pip_hunter", enteredAt: Date.now() - 3600_000 },
        { username: "deyo", enteredAt: Date.now() - 7200_000 },
      ],
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  if (url.includes("giveaway-enter")) {
    return new Response(JSON.stringify({ ok: true, firstTime: true, entrantCount: 4 }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  return realFetch(input, init);
};

/* seed the P287 instant-open cache so the popup opens like on real site entry */
try {
  localStorage.setItem("it-giveaway-status-cache", JSON.stringify({ at: Date.now(), status: STATUS }));
} catch { /* private mode */ }

function Harness() {
  useEffect(() => {
    document.documentElement.classList.add("dark");
  }, []);
  return (
    <LanguageProvider>
      <div className="min-h-screen bg-background p-4 text-foreground" style={{ maxWidth: 1100 }}>
        <h1 className="mb-3 text-lg font-bold text-white">P295 — Session Tracker + gift box (desktop)</h1>
        <SessionTracker />
        <h1 className="mb-3 mt-8 text-lg font-bold text-white">P295 — phone width (390)</h1>
        <div style={{ width: 390 }}>
          <SessionTracker />
        </div>
        {/* the REAL popup auto-opens on mount from the seeded cache */}
        <GiveawayPopup />
      </div>
    </LanguageProvider>
  );
}

createRoot(document.getElementById("root")!).render(<Harness />);
