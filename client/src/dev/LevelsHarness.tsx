/**
 * Dev-only levels harness (never shipped): mounts the REAL LevelsPage without
 * the auth gate so the Levels section layout (hero, progress bar, reward
 * roadmap, badges, milestones) can be verified in a real browser at
 * /levels-harness.html. Economy is empty → level-1 defaults render.
 */
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LanguageProvider } from "@/lib/language-context";
import LevelsPage from "@/pages/LevelsPage";
import "../index.css";

// P74 — react-query provider backs useEconomy (no user → empty economy state)
const harnessQc = new QueryClient();
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={harnessQc}>
    <LanguageProvider>
      <LevelsPage />
    </LanguageProvider>
  </QueryClientProvider>,
);
