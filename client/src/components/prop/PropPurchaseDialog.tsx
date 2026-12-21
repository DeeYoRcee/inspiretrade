/**
 * P75 — unified prop-challenge purchase dialog (PART 6/7). One flow for
 * 1-Step / 2-Step / Instant / admin-defined challenges:
 *   • pay with the Wallet balance (server-priced, instant account creation)
 *   • pay by card via the 402pay hosted checkout (pending order → verified
 *     webhook creates the account; the success redirect itself NEVER does)
 *   • burn-after-payout choice: YES = free (terminated after the payout,
 *     records kept) · NO = keep the account alive (+25% surcharge, computed
 *     server-side — the price shown here mirrors shared/wallet.ts exactly).
 */
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { SubmitStateIcon } from "@/components/ui/motion-primitives";
import { Flame, CreditCard, Landmark, Wallet as WalletIcon, AlertTriangle, Bitcoin } from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";
import { authedFetch } from "@/lib/api";
import { auth } from "@/lib/firebase";
import { Input } from "@/components/ui/input";
import { useEconomy } from "@/hooks/use-economy";
import { computePropPriceUsd, formatUsdAmount, type PropKind } from "@shared/wallet";
import { P2pDepositDialog } from "@/components/wallet/P2pDepositDialog";
import { cn } from "@/lib/utils";

export interface PropPurchaseSpec {
  challengeTypeId?: string | null;
  label: string;
  size: number;
  kind: PropKind;
  /** admin template rules (1:1 pass-through; the server re-validates) */
  rules?: unknown | null;
  leverage?: number | null;
  profitSplitPct?: number | null;
  maxDrawdownPct?: number | null;
  /** P79 — priced custom rules (server re-validates the ranges) */
  dailyDrawdownPct?: number | null;
  profitTargetPct?: number | null;
  /** Phase 78 — REQUIRED Burn/Keep choice, made in the builder's Optional
   *  Rules; the dialog displays it read-only and sends it with the order. */
  burnAfterPayout: boolean;
}

export function PropPurchaseDialog({ spec, onClose }: { spec: PropPurchaseSpec | null; onClose: () => void }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data: economy } = useEconomy();
  const balance = Number((economy as any)?.coins) || 0;
  // Phase 78 — the choice is locked to what the buyer picked in Optional
  // Rules; the server independently re-prices the order either way.
  const burnAfterPayout = spec?.burnAfterPayout ?? true;
  // P192 R12 — Card (Dodo Payments) is the FIRST method and the DEFAULT
  // (owner spec §1); wallet balance and P2P remain one tap away.
  // P199 (owner) — "crypto" joins the methods: it rides the SAME 402pay
  // hosted-checkout rail (payWith:"pay402" on the wire) but reads as Crypto
  const [payWith, setPayWith] = useState<"wallet" | "card" | "crypto" | "p2p">("card");
  // P135 — the P2P Credit Card Transfer purchase dialog (receipt → owner
  // approval creates the account; nothing activates on submission)
  const [p2pOpen, setP2pOpen] = useState(false);
  const [p2pSpec, setP2pSpec] = useState<Record<string, unknown> | null>(null);

  // same math the server runs — the client price is DISPLAY ONLY
  // P79 — custom rules ride the spec and move the price (see shared/wallet)
  const price = useMemo(() => spec
    ? computePropPriceUsd({
        size: spec.size,
        kind: spec.kind,
        profitTargetPct: spec.profitTargetPct ?? null,
        profitSplitPct: spec.profitSplitPct ?? 80,
        maxDrawdownPct: spec.maxDrawdownPct ?? 6,
        dailyDrawdownPct: spec.dailyDrawdownPct ?? 3,
        burnAfterPayout,
      })
    : null, [spec, burnAfterPayout]);
  const priceUsd = price?.priceUsd ?? 0;
  const insufficient = payWith === "wallet" && balance < priceUsd;
  const open = !!spec;

  const orderMutation = useMutation({
    mutationFn: async () => {
      const body = {
        ...spec,
        burnAfterPayout,
        orderKey: typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `k${Date.now()}${Math.random().toString(36).slice(2, 12)}`,
      };
      if (payWith === "wallet") {
        return authedFetch("/api/wallet?action=order-prop", body) as Promise<{ ok?: boolean; account?: { id: string } }>;
      }
      // card → the Dodo card rail · crypto → the 402pay rail (P199)
      return authedFetch("/api/wallet?action=order-checkout", { ...body, payWith: payWith === "crypto" ? "pay402" : "card" }) as Promise<{ ok?: boolean; checkoutUrl?: string }>;
    },
    onSuccess: async (data: any) => {
      queryClient.invalidateQueries({ queryKey: ["pf-accounts"] });
      queryClient.invalidateQueries({ queryKey: ["economy"] });
      if (payWith !== "wallet" && data?.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }
      toast({ title: t("purchaseSuccessTitle"), description: t("purchaseSuccessBody").replace("{id}", String(data?.account?.id || "")) });
      onClose();
    },
    onError: (error: any) => {
      const code = String(error?.code || "");
      if (code === "PAYMENT_UNAVAILABLE") {
        toast({ title: t("paymentUnavailableTitle"), description: t("paymentUnavailable"), variant: "destructive" });
        return;
      }
      if (code === "INSUFFICIENT_BALANCE") {
        toast({ title: t("insufficientBalance"), description: t("insufficientBalanceDeposit"), variant: "destructive" });
        return;
      }
      toast({ title: t("serverError"), description: String(error?.message || ""), variant: "destructive" });
    },
  });

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="glass-panel w-[min(26rem,calc(100vw-1.5rem))] max-w-md border-border/60 p-5">
        <DialogHeader className="text-left">
          <DialogTitle className="text-lg">{t("buyChallengeTitle")}</DialogTitle>
        </DialogHeader>
        {spec && price && (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-xl border border-border/50 bg-card/50 px-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold">{spec.label}</p>
                <p className="text-[11px] text-muted-foreground">${Number(spec.size).toLocaleString("en-US")} account</p>
              </div>
              <p className="font-number shrink-0 text-xl font-black text-amber-400">{formatUsdAmount(priceUsd)}</p>
            </div>
            {/* P79 — the rule pricing breakdown: why the price is what it is */}
            {price.modifiers.length > 0 && (
              <div className="rounded-xl border border-border/50 bg-card/50 px-3 py-2">
                {price.modifiers.map((m, i) => (
                  <p key={i} className="text-[10px] leading-relaxed text-muted-foreground">{m}</p>
                ))}
              </div>
            )}

            {/* PART 7 — burn after payout (Phase 78: read-only summary of the
                choice made in the builder's Optional Rules) */}
            <div className="space-y-1.5 rounded-xl border border-border/50 bg-card/50 p-3">
              <div className="flex items-center justify-between gap-3">
                <p className="flex min-w-0 items-center gap-2 text-xs font-bold uppercase tracking-wide"><Flame className="h-4 w-4 shrink-0 text-orange-400" />{t("burnAfterPayoutTitle")}</p>
                <span className={cn(
                  "shrink-0 rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wider",
                  burnAfterPayout ? "bg-emerald-500/15 text-emerald-400" : "bg-amber-500/15 text-amber-400",
                )}>
                  {burnAfterPayout ? "YES — Burn" : "NO — Keep +25%"}
                </span>
              </div>
              <p className="text-[11px] leading-snug text-muted-foreground">
                {burnAfterPayout ? t("burnYesNote") : t("burnNoNote").replace("{pct}", "25")}
              </p>
            </div>

            {/* PART 6 — payment method (P135: wallet balance, the 402pay card
                rail, or a manual P2P Credit Card Transfer with receipt) */}
            {/* P199 (owner) — 4 methods now: Wallet · Card · Crypto (402pay rail) · P2P */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <button
                onClick={() => setPayWith("wallet")}
                className={cn(
                  "flex flex-col items-start gap-1 rounded-xl border px-3 py-2.5 text-left transition-all",
                  payWith === "wallet" ? "border-primary/60 bg-primary/10" : "border-border/60 bg-card/40 hover:border-primary/40",
                )}
              >
                <span className="flex items-center gap-1.5 text-xs font-bold"><WalletIcon className="h-4 w-4 text-amber-400" />{t("payWithWallet")}</span>
                <span className="text-[11px] text-muted-foreground">{t("walletBalanceShort")}: {formatUsdAmount(balance)}</span>
              </button>
              <button
                onClick={() => setPayWith("card")}
                className={cn(
                  "flex flex-col items-start gap-1 rounded-xl border px-3 py-2.5 text-left transition-all",
                  payWith === "card" ? "border-primary/60 bg-primary/10" : "border-border/60 bg-card/40 hover:border-primary/40",
                )}
              >
                <span className="flex items-center gap-1.5 text-xs font-bold"><CreditCard className="h-4 w-4 text-sky-400" />{t("payWithCardLabel")}</span>
                <span className="text-[11px] text-muted-foreground">Visa · Mastercard</span>
              </button>
              <button
                onClick={() => setPayWith("crypto")}
                className={cn(
                  "flex flex-col items-start gap-1 rounded-xl border px-3 py-2.5 text-left transition-all",
                  payWith === "crypto" ? "border-primary/60 bg-primary/10" : "border-border/60 bg-card/40 hover:border-primary/40",
                )}
              >
                <span className="flex items-center gap-1.5 text-xs font-bold"><Bitcoin className="h-4 w-4 text-amber-400" />{t("payWithCryptoLabel")}</span>
                <span className="text-[11px] text-muted-foreground">{t("payWith402")}</span>
              </button>
              <button
                onClick={() => setPayWith("p2p")}
                className={cn(
                  "flex flex-col items-start gap-1 rounded-xl border px-3 py-2.5 text-left transition-all",
                  payWith === "p2p" ? "border-primary/60 bg-primary/10" : "border-border/60 bg-card/40 hover:border-primary/40",
                )}
              >
                <span className="flex items-center gap-1.5 text-xs font-bold"><Landmark className="h-4 w-4 text-emerald-400" />P2P</span>
                <span className="text-[11px] text-muted-foreground">{t("payWithP2pShort")}</span>
              </button>
            </div>
            {insufficient && (
              <p className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] font-medium text-amber-300">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {t("insufficientBalanceDeposit").replace("{left}", formatUsdAmount(priceUsd - balance))}
              </p>
            )}

            <Button
              size="lg"
              className="w-full rounded-xl bg-emerald-500 font-semibold text-black hover:bg-emerald-400"
              disabled={orderMutation.isPending || (payWith === "wallet" && insufficient)}
              onClick={() => {
                if (payWith === "p2p") {
                  setP2pSpec({ ...spec, burnAfterPayout, orderKey: typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `k${Date.now()}${Math.random().toString(36).slice(2, 12)}` });
                  setP2pOpen(true);
                  return;
                }
                orderMutation.mutate();
              }}
            >
              {/* P160 #8 — loading / success / error morph driven by the REAL
                  order mutation result; a fake success is never shown */}
              <SubmitStateIcon
                className="mr-2 h-4 w-4"
                state={orderMutation.isPending ? "loading" : orderMutation.isSuccess ? "success" : orderMutation.isError ? "error" : "idle"}
                idleIcon={null}
              />
              {orderMutation.isPending ? t("processing") : payWith === "p2p" ? t("payWithP2pBtn") : `${t("payNow")} · ${formatUsdAmount(priceUsd)}`}
            </Button>
            <p className="text-center text-[10px] leading-4 text-muted-foreground">{t("purchaseTermsNote")}</p>
          </div>
        )}
      </DialogContent>
      {/* P135 — the manual P2P Credit Card Transfer purchase dialog (reuses
          the deposit dialog in prop mode: card details, private receipt
          upload, submit-for-review; the account is created ONLY on approval) */}
      <P2pDepositDialog
        mode="prop"
        open={p2pOpen}
        onOpenChange={setP2pOpen}
        propSpec={p2pSpec}
        propPriceUsd={priceUsd}
        propLabel={spec?.label}
      />
    </Dialog>
  );
}
