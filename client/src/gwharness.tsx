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
import { GiveawayModalHost } from "@/components/giveaway/GiveawayModalHost";
import { AuthProvider } from "@/hooks/use-auth";
import "./index.css";

/* ---- network stubs: the giveaway surfaces read REAL server config ----
   P310 — URL params drive the state-machine scenarios across reloads:
     ?joined=1 → the server answers entered:true AND the cache seeds joined
     ?fail=1   → the status endpoint fails like a cold-start 5xx */
const HARNESS_GW = new URLSearchParams(window.location.search);
if (HARNESS_GW.get("joined") === "1") (window as any).__gwEntered = true;
if (HARNESS_GW.get("fail") === "1") (window as any).__gwFail = true;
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
    /* P310 — runtime failure toggle for the error-state verification:
       `window.__gwFail = true` → the status endpoint fails like a cold-start
       5xx, so the popup/modal must land in the English error + Retry state.
       `window.__gwEntered = true/false` overrides the participation flag to
       verify both server-truth states of the state machine. */
    const s = { ...STATUS, entered: (window as any).__gwEntered ?? STATUS.entered };
    if ((window as any).__gwFail) return new Response(JSON.stringify({ ok: false, error: "INTERNAL" }), { status: 500, headers: { "Content-Type": "application/json" } });
    return new Response(JSON.stringify(s), { status: 200, headers: { "Content-Type": "application/json" } });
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
  /* seeded WITH the mock uid (P310: the cache is uid-scoped) so the popup
     opens instantly exactly like on a real signed-in site entry */
  localStorage.setItem("it-giveaway-status-cache", JSON.stringify({ at: Date.now(), uid: "testuid", status: { ...STATUS, entered: (window as any).__gwEntered ?? STATUS.entered } }));
} catch { /* private mode */ }

function Harness() {
  useEffect(() => {
    document.documentElement.classList.add("dark");
  }, []);
  return (
    <AuthProvider>
      <LanguageProvider>
        <div className="min-h-screen bg-background p-4 text-foreground" style={{ maxWidth: 1100 }}>
          <h1 className="mb-3 text-lg font-bold text-white">P310 — Session Tracker + gift box + state machine (desktop)</h1>
          <SessionTracker />
          <h1 className="mb-3 mt-8 text-lg font-bold text-white">P295 — phone width (390)</h1>
          <div style={{ width: 390 }}>
            <SessionTracker />
          </div>
          {/* the REAL popup auto-opens on mount from the seeded cache */}
          <GiveawayPopup />
          {/* the REAL modal host: the gift box click / any it-giveaway:open mounts the shell INSTANTLY */}
          <GiveawayModalHost />
        </div>
      </LanguageProvider>
    </AuthProvider>
  );
}

createRoot(document.getElementById("root")!).render(<Harness />);
