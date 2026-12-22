/**
 * P112 settings harness — renders TerminalSettingsDialog directly with the
 * providers it needs so a render crash surfaces in the console (no app-level
 * error boundary to mask it). Dev-only, not routed in the app.
 */
import { createRoot } from "react-dom/client";
import { ThemeProvider } from "@/lib/theme-context";
import { QuotesProvider } from "@/lib/quotes-context";
import { TerminalSettingsDialog } from "@/components/terminal/TerminalSettingsDialog";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <ThemeProvider>
    <QuotesProvider>
      <div className="min-h-screen bg-slate-950 p-6">
        <TerminalSettingsDialog open onClose={() => {}} symbol="XAUUSDT" />
      </div>
    </QuotesProvider>
  </ThemeProvider>,
);
