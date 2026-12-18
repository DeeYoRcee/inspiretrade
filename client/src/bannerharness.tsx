/**
 * Dev-only Partner Banner Studio harness (never shipped): mounts the REAL
 * PromoBannerCard with canned partner data so a headless browser can verify
 * the studio UI (style cards, format cards, empty/error states, saved strip)
 * without an approved partner account.
 */
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { LanguageProvider } from "@/lib/language-context";
import { Toaster } from "@/components/ui/toaster";
import { PromoBannerCard } from "@/components/profile/PartnerSection";
import type { PartnerInfo } from "@/lib/partner-api";
import "./index.css";

const data: PartnerInfo = {
  ok: true,
  status: "approved",
  application: { name: "QA Studio Partner", country: "QA", channels: [], description: "", appliedAt: 0, reviewedAt: null, rejectionReason: null, canReapply: false },
  referralCode: "QA186TEST",
  referralLink: "https://inspiretrade.app/?ref=QA186TEST",
  promoCode: "QA186TEST",
  commissionPct: 7,
  stats: null,
  balances: null,
  minWithdrawUsd: 50,
  commissions: [],
  withdrawals: [],
  banners: [
    { hash: "s1", code: "QA186TEST", template: "neon-trading", seed: 1, format: "landscape", at: Date.now(), url: "/samples/A-neon-16x9.png" },
    { hash: "s2", code: "QA186TEST", template: "market-terminal", seed: 2, format: "vertical", at: Date.now() - 1, url: "/samples/D-term-9x16-v2.png" },
  ],
} as unknown as PartnerInfo;

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={queryClient}>
    <LanguageProvider>
      <div className="min-h-dvh bg-background p-4 max-w-xl mx-auto">
        <PromoBannerCard data={data} onRefetch={() => {}} />
      </div>
      <Toaster />
    </LanguageProvider>
  </QueryClientProvider>,
);
