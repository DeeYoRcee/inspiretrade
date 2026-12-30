/**
 * tabs-harness (P317, dev-only, NOT routed) — mounts the REAL MarketPage,
 * NewsPage and PropFirmPage (providers included, unauthenticated) so the new
 * underline tab bars can be screenshot-verified at desktop and phone widths.
 * Same pattern as dash-harness.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import MarketPage from "@/pages/MarketPage";
import NewsPage from "@/pages/NewsPage";
import PropFirmPage from "@/pages/PropFirmPage";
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
              <div className="min-h-screen bg-background text-foreground">
                <section className="border-b border-dashed border-white/15 p-4">
                  <p className="mb-2 text-xs font-black uppercase tracking-widest text-amber-300">MarketPage</p>
                  <MarketPage />
                </section>
                <section className="border-b border-dashed border-white/15 p-4">
                  <p className="mb-2 text-xs font-black uppercase tracking-widest text-amber-300">NewsPage</p>
                  <NewsPage />
                </section>
                <section className="p-4">
                  <p className="mb-2 text-xs font-black uppercase tracking-widest text-amber-300">PropFirmPage</p>
                  <PropFirmPage />
                </section>
              </div>
              <Toaster />
            </TooltipProvider>
          </AuthProvider>
        </ThemeProvider>
      </LanguageProvider>
    </QueryClientProvider>
  );
}

createRoot(document.getElementById("root")!).render(<Harness />);
