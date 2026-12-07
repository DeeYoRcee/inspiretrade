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
import { Flame, CreditCard, Wallet as WalletIcon, AlertTriangle } from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";
import { authedFetch } from "@/lib/api";
import { auth } from "@/lib/firebase";
import { onAuthStateChanged } from "firebase/auth";
import { isValidRampexEmail } from "@/lib/rampex-email";
import { Input } from "@/components/ui/input";
import { useEconomy } from "@/hooks/use-economy";
import { computePropPriceUsd, formatUsdAmount, type PropKind } from "@shared/wallet";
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
  const [payWith, setPayWith] = useState<"wallet" | "card" | "rampex">("wallet");
  // P113.3 — Rampex ships ON; the offer hides only while the admin EMERGENCY
  // OFF switch is set (pay-status providers.rampex=false). A failed status
  // lookup keeps the default-ON posture instead of hiding the rail.
  const [rampexOn, setRampexOn] = useState(true);
  // P113.4 — Rampex checkouts require a receipt email: prefilled from the
  // authenticated account's verified email, validated before the request,
  // kept across retries
  const [rampexEmail, setRampexEmail] = useState("");
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => { if (u?.email) setRampexEmail((e) => e || u.email!); });
    return () => unsub();
  }, []);
  useEffect(() => {
    if (!spec) return;
    let alive = true;
    authedFetch<{ providers?: { rampex?: boolean } }>("/api/wallet?action=pay-status", {})
      .then((res) => { if (alive) setRampexOn(res?.providers?.rampex !== false); })
      .catch(() => { /* keep the default-ON posture */ });
    return () => { alive = false; };
  }, [spec]);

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
      if (payWith === "rampex") {
        return authedFetch("/api/wallet?action=rampex-order", { ...body, customerEmail: rampexEmail.trim() }) as Promise<{ ok?: boolean; checkoutUrl?: string }>;
      }
      return authedFetch("/api/wallet?action=order-checkout", body) as Promise<{ ok?: boolean; checkoutUrl?: string }>;
    },
    onSuccess: async (data: any) => {
      queryClient.invalidateQueries({ queryKey: ["pf-accounts"] });
      queryClient.invalidateQueries({ queryKey: ["economy"] });
      if ((payWith === "card" || payWith === "rampex") && data?.checkoutUrl) {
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

            {/* PART 6 — payment method (P113: Rampex appears only when enabled) */}
            <div className={cn("grid gap-2", rampexOn ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2")}>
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
                <span className="flex items-center gap-1.5 text-xs font-bold"><CreditCard className="h-4 w-4 text-sky-400" />{t("payWithCard")}</span>
                <span className="text-[11px] text-muted-foreground">402pay</span>
              </button>
              {rampexOn && (
                <button
                  onClick={() => setPayWith("rampex")}
                  className={cn(
                    "flex flex-col items-start gap-1 rounded-xl border px-3 py-2.5 text-left transition-all",
                    payWith === "rampex" ? "border-primary/60 bg-primary/10" : "border-border/60 bg-card/40 hover:border-primary/40",
                  )}
                >
                  <span className="flex items-center gap-1.5 text-xs font-bold"><CreditCard className="h-4 w-4 text-violet-400" />{t("payWithRampex")}</span>
                  <span className="text-[11px] text-muted-foreground">Rampex</span>
                </button>
              )}
            </div>
            {payWith === "rampex" && (
              <>
                <p className="text-[11px] leading-relaxed text-muted-foreground">{t("rampexNote")}</p>
                {/* P113.4 — required receipt email, validated before the request */}
                <div className="space-y-1">
                  <label htmlFor="rampex-order-email" className="text-[11px] font-medium text-muted-foreground">{t("rampexEmailLabel")}</label>
                  <Input
                    id="rampex-order-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    value={rampexEmail}
                    onChange={(e) => setRampexEmail(e.target.value)}
                    placeholder="name@example.com"
                    className={cn("h-10 rounded-xl", rampexEmail !== "" && !isValidRampexEmail(rampexEmail) && "border-red-500/60 focus-visible:ring-red-500/40")}
                  />
                  {rampexEmail !== "" && !isValidRampexEmail(rampexEmail) && <p className="text-[11px] text-red-400">{t("rampexEmailInvalid")}</p>}
                </div>
              </>
            )}

            {insufficient && (
              <p className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] font-medium text-amber-300">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {t("insufficientBalanceDeposit").replace("{left}", formatUsdAmount(priceUsd - balance))}
              </p>
            )}

            <Button
              size="lg"
              className="w-full rounded-xl bg-emerald-500 font-semibold text-black hover:bg-emerald-400"
              disabled={orderMutation.isPending || (payWith === "wallet" && insufficient) || (payWith === "rampex" && !isValidRampexEmail(rampexEmail))}
              onClick={() => orderMutation.mutate()}
            >
              {orderMutation.isPending ? t("processing") : `${t("payNow")} · ${formatUsdAmount(priceUsd)}`}
            </Button>
            <p className="text-center text-[10px] leading-4 text-muted-foreground">{t("purchaseTermsNote")}</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
