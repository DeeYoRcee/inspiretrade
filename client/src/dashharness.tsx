/**
 * dash-harness (P313, dev-only, NOT routed) — mounts the REAL Dashboard page
 * (providers included) without auth so the calendar selected-day fix, the
 * Community Stats cell redesign, the mobile Giveaway strip, the tracker/level
 * row and the vader background figure can be screenshot-verified at desktop
 * and phone widths. Same pattern as tp-harness / gw-harness.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { Router as WouterRouter, Route } from "wouter";
import Dashboard from "@/pages/Dashboard";
import { AuthProvider } from "@/hooks/use-auth";
import { ThemeProvider } from "@/lib/theme-context";
import { LanguageProvider } from "@/lib/language-context";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/toaster";
import "./index.css";

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });

function Harness() {
  useEffect(() => {
    document.documentElement.classList.add("dark");
  }, []);
  return (
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        <ThemeProvider>
          <AuthProvider>
            <TooltipProvider>
              <WouterRouter>
                <Route path="/" component={Dashboard} />
                <Route component={Dashboard} />
              </WouterRouter>
              <Toaster />
            </TooltipProvider>
          </AuthProvider>
        </ThemeProvider>
      </LanguageProvider>
    </QueryClientProvider>
  );
}

createRoot(document.getElementById("root")!).render(<Harness />);
