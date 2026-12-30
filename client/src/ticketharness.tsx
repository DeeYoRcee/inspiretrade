/**
 * ticket-harness (P323, dev-only, NOT routed) — mounts the REAL TradingPanel
 * (the terminal order ticket) at desktop and mobile sizes with a synthetic
 * price feed (priceBusUpdate ticks BTCUSD around 48677), so the P323
 * glassmorphism redesign can be screenshot-verified without a live account.
 * Quote endpoint is left unstubbed: the panel gracefully falls back to the
 * price-bus estimate ("spread … · estimating…"), which is exactly what it
 * does in production when the engine quote is briefly unavailable.
 */
import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { TradingPanel } from "@/components/terminal/TradingPanel";
import { queryClient } from "@/lib/queryClient";
import { ThemeProvider } from "@/lib/theme-context";
import { LanguageProvider } from "@/lib/language-context";
import { AuthProvider } from "@/hooks/use-auth";
import { TooltipProvider } from "@/components/ui/tooltip";
import { priceBusUpdate } from "@/lib/price-store";
import "./index.css";

function Harness() {
  useEffect(() => {
    document.documentElement.classList.add("dark");
    let base = 48677.5;
    const tick = () => {
      base += (Math.random() - 0.5) * 4;
      priceBusUpdate("BTCUSD", Math.round(base * 100) / 100);
    };
    tick();
    const id = window.setInterval(tick, 900);
    return () => window.clearInterval(id);
  }, []);
  return (
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        <ThemeProvider>
          <AuthProvider>
            <TooltipProvider>
              <div className="min-h-screen bg-[#0A0D14] p-4 text-foreground">
                <div className="mx-auto grid max-w-5xl gap-4 lg:grid-cols-2">
                  <div className="h-[780px] rounded-2xl border border-white/10 bg-slate-900/40 p-2">
                    <TradingPanel symbol="BTCUSD" className="h-full w-full" />
                  </div>
                  <div className="h-[780px] rounded-2xl border border-white/10 bg-slate-900/40 p-2">
                    <TradingPanel symbol="BTCUSD" mobile className="h-full w-full" />
                  </div>
                </div>
              </div>
            </TooltipProvider>
          </AuthProvider>
        </ThemeProvider>
      </LanguageProvider>
    </QueryClientProvider>
  );
}

createRoot(document.getElementById("root")!).render(<Harness />);
