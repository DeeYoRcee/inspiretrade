/**
 * P183 (owner) — the MEMBERSHIP page: THREE tiers (Pro / Pro+ / Premium)
 * × Monthly | Yearly, rebuilt from the single-source plan catalog
 * (shared/plan-benefits.ts). The old two-card layout (the legacy $4.99
 * "Premium" product shown as the whole membership) is replaced: the
 * Monthly | Yearly selector shows exactly three plan cards with the exact
 * prices, benefits and the official Whop checkout links. Premium is
 * highlighted as the highest tier and carries the recurring 500 XP/month
 * benefit. Checkout behavior is unchanged: the click only marks a PENDING
 * state — activation comes exclusively from the verified webhook / server
 * verify (never from visiting a success URL). Existing subscribers keep the
 * Current Plan / Active status card and now see their REAL tier (a $4.99
 * Pro subscriber is never labeled Premium).
 */
import { useState } from "react";
import { motion } from "framer-motion";
import { ArrowLeft, Crown, Check, X, ExternalLink, RefreshCw, Loader2, Clock, Gift, Frame as FrameIcon, AtSign, BadgeCheck, Package, Image as ImageIcon, Zap, Trophy as TrophyIcon, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";
import { useQueryClient } from "@tanstack/react-query";
// P184 R2 (owner) — a SECOND payment option: pay with the site balance
import { useEconomy, useEconomyInvalidator } from "@/hooks/use-economy";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { authedFetch } from "@/lib/api";
import { useUserProfile, useWhopSubscription } from "@/hooks/use-premium";
import { whopPendingMs, setWhopPending, clearWhopPending, whopFormatDate, whopFormatExpiry, PLAN_CATALOG, planDisplayName, type BillingInterval, type PlanCatalogEntry } from "@/lib/whop";

// P81 §7 — the AUDITED perk list: every row maps to a REAL server-side gate
// (rewards/claim.ts VIP streak, market/buy.ts username cap, admin/media.ts
// media uploads, whop/welcome.ts welcome bundle) — nothing invented.
const FEATURES = [
  { icon: Gift, tint: "text-violet-400 bg-violet-500/10 border-violet-500/25", title: "7 days — 7 prizes", desc: "The VIP streak: Gold Cases daily, then a $25,000 Trading Case on day 7. Free accounts never see this track." },
  { icon: Package, tint: "text-emerald-400 bg-emerald-500/10 border-emerald-500/25", title: "Instant welcome bundle", desc: "Subscribe and your tier's case bundle (3 types — Inspire, Gold, Trading) lands in your account within seconds." },
  { icon: AtSign, tint: "text-sky-400 bg-sky-500/10 border-sky-500/25", title: "Collect usernames", desc: "Hold more usernames at once — Pro 2, Pro+ 3, Premium 5. Free accounts are stuck with one." },
  { icon: ImageIcon, tint: "text-fuchsia-400 bg-fuchsia-500/10 border-fuchsia-500/25", title: "Profile that stands out", desc: "Upload your own background and avatar media — a VIP-only privilege." },
  { icon: FrameIcon, tint: "text-amber-400 bg-amber-500/10 border-amber-500/25", title: "The gold frame", desc: "A shining VIP frame around your avatar — visible everywhere in the app." },
  { icon: BadgeCheck, tint: "text-emerald-400 bg-emerald-500/10 border-emerald-500/25", title: "VIP title", desc: "The badge everyone sees next to your name — profile and public page." },
  { icon: TrophyIcon, tint: "text-cyan-400 bg-cyan-500/10 border-cyan-500/25", title: "Leaderboard fame", desc: "Your name on the trader leaderboard and the top-trader rankings." },
  { icon: Zap, tint: "text-violet-400 bg-violet-500/10 border-violet-500/25", title: "Every future drop", desc: "New premium features unlock for you automatically — zero extra cost." },
] as const;

export default function PremiumPage({ onClose }: { onClose?: () => void }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const { t, language } = useLanguage();
  const queryClient = useQueryClient();
  const profile = useUserProfile();
  const sub = useWhopSubscription();
  const [billing, setBilling] = useState<BillingInterval>("monthly");
  const pending = whopPendingMs(user?.uid ?? "") != null;
  const isPremiumNow = sub.data?.isPremium === true || profile.data?.isPremium === true;
  const plan = (sub.data?.plan as string | null | undefined) ?? (profile.data?.premiumPlan as string | null | undefined) ?? null;
  const interval = sub.data?.interval ?? ((profile.data?.premiumInterval as BillingInterval) ?? null);
  const status = sub.data?.status ?? null;
  const manageUrl = sub.data?.manageUrl ?? null;
  const periodEnd = sub.data?.currentPeriodEnd ?? null;
  const premiumSince = sub.data?.premiumSince ?? null;
  // PHASE 103 — the exact VIP end time (admin grants carry premiumUntil;
  // Whop subscriptions show the renewal date instead)
  const premiumUntil = sub.data?.premiumUntil ?? null;

  const plans = PLAN_CATALOG.filter((p) => p.interval === billing);
  const activeTierLabel = planDisplayName(plan);

  const statusKey = status === "past_due" ? "whopStatusPastDue"
    : status === "canceling" ? "whopStatusCanceling"
    : "whopStatusActive";

  // P119 (owner) + P134 — premium/VIP is purchased through the Whop checkout
  // only. The click marks PENDING (never "active"); activation comes from the
  // verified webhook / server verify.
  // P184 R2 (owner) — payment CHOICE dialog: Whop or the site balance.
  const economyQ = useEconomy();
  const balance = Number((economyQ.data as unknown as { coins?: number })?.coins) || 0;
  const invalidateEconomy = useEconomyInvalidator();
  const [payChoice, setPayChoice] = useState<PlanCatalogEntry | null>(null);
  const [balanceBusy, setBalanceBusy] = useState(false);
  const buyWithBalance = async (entry: PlanCatalogEntry) => {
    if (balanceBusy || !user) return;
    setBalanceBusy(true);
    try {
      const res = await authedFetch<{ ok?: boolean; balance?: number; error?: string }>("/api/whop?action=balance-subscribe", {
        tier: entry.tier, interval: entry.interval,
      });
      if (!res?.ok) throw new Error(res?.error || "purchase failed");
      invalidateEconomy();
      queryClient.invalidateQueries({ queryKey: ["premiumStatus", user.uid] });
      toast({ title: t("balanceBuyDone"), description: `${planDisplayName(entry.tier)} · ${entry.priceLabel}${entry.periodLabel}` });
      setPayChoice(null);
    } catch (e: any) {
      const msg = String(e?.message || "");
      toast({
        title: msg.includes("402") || msg.toLowerCase().includes("insufficient") ? t("balanceBuyNoFunds") : t("serverError"),
        description: msg.slice(0, 140),
        variant: "destructive",
      });
    } finally {
      setBalanceBusy(false);
    }
  };

  const onSubscribe = (entry: PlanCatalogEntry) => {
    if (!user) {
      toast({ title: t("signInFirst"), variant: "destructive" });
      return;
    }
    // P183 — buying the SAME active plan only extends the current period
    // (that is how the existing Whop checkout behaves); buying a HIGHER tier
    // upgrades. Either way the webhook applies the entitlement — no XP or
    // cases are ever granted from this click.
    setWhopPending(user.uid);
    queryClient.invalidateQueries({ queryKey: ["premiumStatus", user.uid] });
  };

  const reverify = async () => {
    if (!user) return;
    clearWhopPending(user.uid);
    await queryClient.invalidateQueries({ queryKey: ["premiumStatus", user.uid] });
    if (whopPendingMs(user.uid) == null && !isPremiumNow) setWhopPending(user.uid);
  };

  return (
    // P185 R1 (owner) — phones: content flows from the TOP. justify-center on
    // a tall page pushed the header + billing toggle above the scrollable
    // area, so the membership page looked EMPTY on phones.
    <div className="relative min-h-screen bg-background flex flex-col items-center justify-start px-4 py-12 sm:justify-center">
      {onClose && (
        <Button
          variant="ghost"
          onClick={onClose}
          className="absolute top-5 left-5 gap-2 text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="w-4 h-4" />
          {t("backToDashboard")}
        </Button>
      )}
      {onClose && (
        <button
          onClick={onClose}
          className="absolute top-6 right-6 p-2 rounded-full hover:bg-secondary transition-colors text-muted-foreground"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>
      )}

      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        className="text-center mb-8"
      >
        <div className="inline-flex items-center gap-2 bg-primary/10 border border-primary/20 rounded-full px-4 py-1.5 mb-4">
          <Crown className="w-4 h-4 text-primary" />
          <span className="text-sm font-semibold text-primary">InspireTrade Membership</span>
        </div>
        <h1 className="text-4xl font-display font-bold mb-3">{t("becomeProfessional")}</h1>
        <p className="text-muted-foreground max-w-md mx-auto">{t("premiumDescription")}</p>
      </motion.div>

      {/* P183 — the Monthly | Yearly selector, prominent above the plans */}
      <div className="mb-8 inline-flex items-center rounded-full border border-border/60 bg-card/60 p-1 backdrop-blur">
        {(["monthly", "yearly"] as BillingInterval[]).map((iv) => (
          <button
            key={iv}
            type="button"
            onClick={() => setBilling(iv)}
            className={cn(
              "rounded-full px-6 py-2 text-sm font-bold transition-all",
              billing === iv ? "bg-primary text-primary-foreground shadow-[0_0_18px_hsl(var(--primary)/0.35)]" : "text-muted-foreground hover:text-foreground",
            )}
            aria-pressed={billing === iv}
          >
            {iv === "monthly" ? t("monthlyPlan") : t("yearlyPlan")}
          </button>
        ))}
      </div>

      {/* §6 — pending verification (webhook has not landed yet) */}
      {pending && !isPremiumNow && (
        <div
          role="status"
          className="order-3 w-full max-w-4xl mb-6 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-center text-sm"
        >
          <p className="flex items-center justify-center gap-2 font-semibold">
            <Clock className="w-4 h-4 text-amber-400" />
            {t("whopPending")}
          </p>
          <p className="mt-1 text-muted-foreground">{t("whopPendingDesc")}</p>
          <Button size="sm" variant="outline" className="mt-2 gap-2" onClick={reverify} disabled={sub.isFetching}>
            {sub.isFetching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            {t("whopVerifyNow")}
          </Button>
        </div>
      )}

      {/* §7 — subscription management for existing members (REAL tier shown) */}
      {isPremiumNow && (
        <Card className="glass-panel border-primary/30 order-3 w-full max-w-4xl mb-6">
          <CardContent className="p-5">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              <div className="flex items-center gap-2">
                <Crown className="w-5 h-5 text-primary" />
                <div>
                  <p className="text-xs text-muted-foreground">{t("whopCurrentPlan")}</p>
                  <p className="font-display font-bold">
                    {activeTierLabel}
                    {interval ? <span className="text-muted-foreground font-normal"> · {interval === "monthly" ? t("monthlyPlan") : t("yearlyPlan")}</span> : null}
                    {sub.isFetching && <Loader2 className="ms-2 inline w-3 h-3 animate-spin text-muted-foreground" />}
                  </p>
                </div>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Status</p>
                <p className={cn("text-sm font-semibold", statusKey === "whopStatusActive" ? "text-success" : "text-amber-400")}>
                  {t(statusKey as Parameters<typeof t>[0])}
                </p>
              </div>
              {premiumSince && (
                <div>
                  <p className="text-xs text-muted-foreground">{t("whopMemberSince")}</p>
                  <p className="text-sm font-semibold font-number">{whopFormatDate(new Date(premiumSince).toISOString(), language)}</p>
                </div>
              )}
              {premiumUntil ? (
                <div>
                  <p className="text-xs text-muted-foreground">{t("whopExpires")}</p>
                  <p className="text-sm font-semibold font-number text-amber-400">{whopFormatExpiry(premiumUntil, language)}</p>
                </div>
              ) : periodEnd ? (
                <div>
                  <p className="text-xs text-muted-foreground">{t("whopRenews")}</p>
                  <p className="text-sm font-semibold font-number">{whopFormatDate(periodEnd, language)}</p>
                </div>
              ) : null}
              <div className="ms-auto flex items-center gap-2">
                <Button size="sm" variant="ghost" onClick={reverify} disabled={sub.isFetching} className="gap-1.5">
                  {sub.isFetching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                </Button>
                {manageUrl && (
                  <a href={manageUrl} target="_blank" rel="noreferrer">
                    <Button size="sm" variant="outline" className="gap-1.5">
                      {t("whopManage")}
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Button>
                  </a>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {isPremiumNow && (
        <p className="flex items-center justify-center gap-2 w-full max-w-4xl mb-4 text-xs text-muted-foreground text-center">
          <Crown className="w-3.5 h-3.5 text-primary shrink-0" />
          {t("whopExtendHint")}
        </p>
      )}

      {/* P183 — exactly THREE plan cards for the selected billing interval */}
      <div className="order-3 grid grid-cols-1 md:grid-cols-3 gap-4 w-full max-w-5xl mb-8 items-stretch">
        {plans.map((p, i) => (
          <motion.div
            key={p.tier}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.08 }}
            className="h-full"
          >
            <Card className={cn(
              "glass-panel relative flex h-full flex-col overflow-hidden transition-all",
              p.highlight
                ? "border-primary ring-2 ring-primary/40 shadow-[0_0_30px_hsl(var(--primary)/0.2)]"
                : "border-border/50 hover:border-primary/40",
            )}>
              {p.highlight && (
                <div className="absolute top-0 inset-x-0 bg-primary text-primary-foreground text-xs font-bold py-1 text-center">
                  {t("mostPopular")}
                </div>
              )}
              <CardContent className={cn("p-5 flex flex-col flex-1", p.highlight && "pt-8")}>
                <div className="flex items-center gap-2 mb-1">
                  <h3 className="text-lg font-display font-bold">{p.label}</h3>
                  {p.highlight && <Crown className="w-4 h-4 text-primary" />}
                </div>
                <div className="flex items-baseline gap-1 mb-3">
                  <span className="text-3xl font-bold font-number">{p.priceLabel}</span>
                  <span className="text-muted-foreground text-sm">{p.periodLabel}</span>
                </div>
                <ul className="mb-5 space-y-2 text-sm">
                  <li className="flex items-start gap-2">
                    <Zap className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <span><b className="font-number">{p.multiplier}×</b> {t("membershipXpMultiplier")}</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Gift className="mt-0.5 h-4 w-4 shrink-0 text-violet-400" />
                    <span><b className="font-number">{p.initialXp.toLocaleString()}</b> {t("membershipInitialXp")}</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Package className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    <span><b className="font-number">{p.casesPerType}×</b> {t("membershipCases")}</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <AtSign className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
                    <span>{t("membershipUpTo")} <b className="font-number">{p.usernameCap}</b> {t("membershipUsernames")}</span>
                  </li>
                  {p.recurringXp > 0 && (
                    <li className="flex items-start gap-2 text-primary">
                      <RefreshCw className="mt-0.5 h-4 w-4 shrink-0" />
                      <span><b className="font-number">+{p.recurringXp} XP</b> {t("membershipRecurring")}</span>
                    </li>
                  )}
                </ul>
                <Button
                  className={cn("mt-auto w-full gap-2", p.highlight && "bg-primary hover:bg-primary/90")}
                  variant={p.highlight ? "default" : "outline"}
                  onClick={() => { onSubscribe(p); setPayChoice(p); }}
                >
                  <Crown className="w-4 h-4" />
                  {t("whopSubscribe")}
                </Button>
              </CardContent>
            </Card>
          </motion.div>
        ))}
      </div>

      {/* P184 R2 (owner) — pay with Whop OR with the site balance (instant,
          like buying a prop account; no 402 wall) */}
      <Dialog open={!!payChoice} onOpenChange={(v) => { if (!v) setPayChoice(null); }}>
        <DialogContent className="glass-panel max-w-sm rounded-2xl border-border/60">
          <DialogHeader>
            <DialogTitle className="text-base">{t("balanceBuyTitle")}</DialogTitle>
          </DialogHeader>
          {payChoice && (
            <div className="space-y-2.5">
              <p className="text-sm text-muted-foreground">
                {payChoice.label} · {payChoice.priceLabel}{payChoice.periodLabel}
              </p>
              <button
                onClick={() => {
                  setWhopPending(user?.uid ?? "");
                  queryClient.invalidateQueries({ queryKey: ["premiumStatus", user?.uid] });
                  window.open(payChoice.checkoutUrl, "_blank", "noopener");
                  setPayChoice(null);
                }}
                className="flex w-full items-center justify-between rounded-xl border border-border/50 bg-card/40 px-3 py-3 text-left transition-colors hover:border-primary/50"
              >
                <span className="flex flex-col">
                  <span className="text-sm font-semibold">Whop</span>
                  <span className="text-[11px] text-muted-foreground">{t("balanceBuyWhopHint")}</span>
                </span>
                <Crown className="h-4 w-4 text-amber-400" />
              </button>
              <button
                onClick={() => buyWithBalance(payChoice)}
                disabled={balanceBusy || balance < payChoice.price}
                className={cn(
                  "flex w-full items-center justify-between rounded-xl border px-3 py-3 text-left transition-colors",
                  balance < payChoice.price
                    ? "cursor-not-allowed border-border/30 opacity-60"
                    : "border-primary/40 bg-primary/10 hover:border-primary",
                )}
              >
                <span className="flex flex-col">
                  <span className="text-sm font-semibold">{t("balanceBuyOption")}</span>
                  <span className="text-[11px] text-muted-foreground">
                    {t("balanceBuyBal").replace("{b}", balance.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }))}
                  </span>
                </span>
                {balanceBusy ? <span className="text-xs text-muted-foreground">…</span> : <Wallet className="h-4 w-4 text-primary" />}
              </button>
              {balance < payChoice.price && (
                <p className="text-[11px] text-muted-foreground">{t("balanceBuyNoFunds")}</p>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* P183 — the Premium recurring rule, explained clearly */}
      <p className="order-3 max-w-2xl mb-10 text-center text-xs leading-relaxed text-muted-foreground">
        {t("membershipRecurringNote")}
      </p>

      <Card className="glass-panel border-border/40 order-3 w-full max-w-lg">
        <CardContent className="p-6">
          <h3 className="font-display font-semibold mb-4 text-center">{t("premiumFeatures")}</h3>
          <ul className="space-y-2.5">
            {FEATURES.map((f, i) => (
              <li key={i} className="flex items-start gap-3 rounded-xl border border-border/40 bg-secondary/25 p-3">
                <span className={cn("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border", f.tint)}>
                  <f.icon className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{f.title}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{f.desc}</span>
                </span>
                <Check className="mt-1 h-4 w-4 shrink-0 text-success ml-auto" />
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
