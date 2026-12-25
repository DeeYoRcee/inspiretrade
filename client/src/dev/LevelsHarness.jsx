/**
 * Dev-only levels harness (never shipped): mounts the REAL LevelsPage without
 * the auth gate so the Levels section layout (hero, progress bar, reward
 * roadmap, badges, milestones) can be verified in a real browser at
 * /levels-harness.html. Economy is empty → level-1 defaults render.
 * P78 — the `?celebrate=1` query also mounts the LevelUpOverlay statically
 * so the birthday-style animation can be desktop/mobile reviewed.
 */
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LanguageProvider, useLanguage } from "@/lib/language-context";
import { useReducedMotion } from "framer-motion";
import { useState } from "react";
import LevelsPage from "@/pages/LevelsPage";
import { LevelUpOverlay } from "@/components/level/LevelUpCelebration";
import "../index.css";
function CelebrationPeek() {
    const { t } = useLanguage();
    const reduced = useReducedMotion() ?? false;
    const [open, setOpen] = useState(new URLSearchParams(window.location.search).get("celebrate") === "1");
    if (!open)
        return null;
    return <LevelUpOverlay from={1} to={2} onClose={() => setOpen(false)} soundOn={false} onToggleSound={() => { }} reduced={reduced} t={t}/>;
}
// P74 — react-query provider backs useEconomy (no user → empty economy state)
const harnessQc = new QueryClient();
createRoot(document.getElementById("root")).render(<QueryClientProvider client={harnessQc}>
    <LanguageProvider>
      <LevelsPage />
      <CelebrationPeek />
    </LanguageProvider>
  </QueryClientProvider>);
