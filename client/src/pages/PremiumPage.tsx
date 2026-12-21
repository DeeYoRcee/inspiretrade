/**
 * P186 R1 (owner) — ROYAL MEMBERSHIP: the membership page redesigned as a
 * premium "royal" experience — deep black/charcoal backdrop, metallic
 * silver/platinum/gold materials, refined crown emblems, subtle royal-red
 * accents, dimensional glass cards and a visually dominant PREMIUM
 * centerpiece ("Royal Privilege").
 *
 * PRESERVED EXACTLY (owner brief):
 * - the Monthly | Yearly selector (monthly default, exactly three cards,
 *   all six never shown at once) and the single-source PLAN_CATALOG prices
 * - checkout behavior: Whop product IDs / URLs untouched; the click only
 *   marks PENDING — activation comes exclusively from the verified webhook
 *   / server verify; the site-balance purchase option stays
 * - the Current Plan / status card (real tier — a $4.99 Pro subscriber is
 *   never labeled Premium) with refresh
 * - backend recurring XP: untouched (the 500 XP/month line lives INSIDE the
 *   Premium card; the standalone explanatory paragraph is gone per brief §8)
 * - the separate "Premium Features" section is REMOVED — every plan's
 *   benefits now live inside its own card (brief §5)
 */
import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, X, ExternalLink, RefreshCw, Loader2, Clock, Zap, Gift, Package, AtSign, Crown, Wallet, CalendarDays, BadgeCheck, Frame as FrameIcon, Palette as PaletteIcon, LayoutGrid as LayoutGridIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/language-context";
import { useQueryClient } from "@tanstack/react-query";
import { useEconomy, useEconomyInvalidator } from "@/hooks/use-economy";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { authedFetch } from "@/lib/api";
import { useUserProfile, useWhopSubscription } from "@/hooks/use-premium";
import { whopPendingMs, setWhopPending, clearWhopPending, whopFormatDate, whopFormatExpiry, PLAN_CATALOG, planDisplayName, type BillingInterval, type PlanCatalogEntry, type VipTier } from "@/lib/whop";

/* ─────────────────────── Royal emblems (pure SVG) ───────────────────────
   Refined metallic crests — no clip-art crowns, no oversized decoration.
   Each emblem is a small layered crest with its own metal gradient. */

function MetalDefs({ id, stops }: { id: string; stops: [string, string, string][] }) {
  return (
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        {stops.map(([offset, color, opacity], i) => (
          <stop key={i} offset={offset} stopColor={color} stopOpacity={opacity} />
        ))}
      </linearGradient>
    </defs>
  );
}

/** PRO — P187 R2 (owner): a MINIMAL icon instead of the layered crest — a
    clean stroke shield, silver, no inner detailing. */
function SilverCrest({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 56" className={className} aria-hidden>
      <MetalDefs id="g-silver" stops={[["0", "#e8ecf3", "1"], ["0.5", "#aeb6c6", "1"], ["1", "#7d8598", "1"]]} />
      <path
        d="M32 6 L51 12 V27 C51 38.5 43.5 45.5 32 50 C20.5 45.5 13 38.5 13 27 V12 Z"
        fill="none" stroke="url(#g-silver)" strokeWidth="2.6" strokeLinejoin="round"
      />
      <path d="M24 28 L29 22 L32 27 L35 22 L40 28" fill="none" stroke="url(#g-silver)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** PRO+ — P187 R2 (owner): minimal icon — the same clean shield with a small
    plus badge, gold stroke. */
function GoldCrest({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 56" className={className} aria-hidden>
      <MetalDefs id="g-gold" stops={[["0", "#f6e6a6", "1"], ["0.5", "#dfba55", "1"], ["1", "#a67c22", "1"]]} />
      <path
        d="M32 6 L51 12 V27 C51 38.5 43.5 45.5 32 50 C20.5 45.5 13 38.5 13 27 V12 Z"
        fill="none" stroke="url(#g-gold)" strokeWidth="2.6" strokeLinejoin="round"
      />
      <path d="M24 27 L29 21.5 L32 26.5 L35 21.5 L40 27" fill="none" stroke="url(#g-gold)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="46.5" cy="18.5" r="7.5" fill="#120d05" stroke="url(#g-gold)" strokeWidth="2" />
      <path d="M46.5 15.2 V21.8 M43.2 18.5 H49.8" stroke="url(#g-gold)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** PREMIUM — the royal crown: dimensional, gem-set, softly luminous. */
/* P191 R2 (owner) — the gem-set dimensional crown is replaced by a plain,
   minimal stroke crown everywhere the old one appeared (hero + plan card). */
function RoyalCrown({ className }: { className?: string }) {
  return <Crown className={cn("h-8 w-8 text-amber-300/90", className)} />;
}

/* ─────────────────────── Tier visual identity ─────────────────────── */

const ROYAL_STYLE: Record<VipTier, {
  Emblem: (p: { className?: string }) => JSX.Element;
  statusKey: "statusSilver" | "statusGold" | "statusRoyal";
  card: string;
  emblemWrap: string;
  btn: string;
  label: string;
}> = {
  pro: {
    Emblem: SilverCrest,
    statusKey: "statusSilver",
    // silver/platinum glass — cool metallic hairline, dark glass
    card: "border-white/15 bg-gradient-to-b from-white/[0.07] to-white/[0.02] shadow-[0_24px_60px_-30px_rgba(0,0,0,0.9)]",
    emblemWrap: "bg-gradient-to-b from-white/[0.09] to-transparent border-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]",
    btn: "bg-gradient-to-b from-[#eef1f7] via-[#c9cfdb] to-[#9aa3b5] text-[#0e1116] shadow-[0_10px_26px_-12px_rgba(226,232,240,0.55)] hover:brightness-105",
    label: "PRO",
  },
  pro_plus: {
    Emblem: GoldCrest,
    statusKey: "statusGold",
    // rich gold — warm metallic border and illuminated edge
    card: "border-amber-400/35 bg-gradient-to-b from-amber-400/[0.09] to-white/[0.02] shadow-[0_24px_60px_-28px_rgba(202,138,4,0.4)]",
    emblemWrap: "bg-gradient-to-b from-amber-300/[0.14] to-transparent border-amber-300/30 shadow-[inset_0_1px_0_rgba(253,230,138,0.28)]",
    btn: "bg-gradient-to-b from-[#f7e08e] via-[#e3b74f] to-[#b98a24] text-[#191203] shadow-[0_10px_26px_-10px_rgba(234,179,8,0.5)] hover:brightness-105",
    label: "PRO+",
  },
  premium: {
    Emblem: RoyalCrown,
    statusKey: "statusRoyal",
    // obsidian + gold, illuminated animated border (wrapper adds the gradient frame)
    card: "border-transparent bg-gradient-to-b from-[#171208] via-[#0d0a05] to-[#090705]",
    emblemWrap: "bg-gradient-to-b from-amber-300/[0.16] to-transparent border-amber-300/40 shadow-[inset_0_1px_0_rgba(253,230,138,0.35)]",
    btn: "bg-gradient-to-b from-[#fbe27a] via-[#d9a93c] to-[#8f6b1d] text-[#1a1002] shadow-[0_14px_34px_-10px_rgba(245,158,11,0.55)] hover:brightness-105",
    label: "PREMIUM",
  },
};

/** The per-plan benefit rows — data-driven from the audited plan catalog. */
function PlanBenefits({ p, accent }: { p: PlanCatalogEntry; accent: string }) {
  const { t } = useLanguage();
  const rows = [
    { icon: Zap, node: <><b className="font-number">{p.multiplier}×</b>&nbsp;{t("membershipXpMultiplier")}</> },
    { icon: Gift, node: <><b className="font-number">{p.initialXp.toLocaleString()}</b>&nbsp;{t("membershipInitialXp")}</> },
    { icon: Package, node: <><b className="font-number">{p.casesPerType}×</b>&nbsp;{t("membershipCases")}</> },
    { icon: AtSign, node: <>{t("membershipUpTo")}&nbsp;<b className="font-number">{p.usernameCap}</b>&nbsp;{t("membershipUsernames")}</> },
    // P189 R5 (owner) — the shared VIP cosmetics/allowances are listed on
    // EVERY plan card, plus the workspace grid size per tier (Pro+ 2×2,
    // Premium 2×3)
    { icon: CalendarDays, node: <>{t("vipBenefitDaily")}</> },
    { icon: BadgeCheck, node: <>{t("vipBenefitBadge")}</> },
    { icon: FrameIcon, node: <>{t("vipBenefitFrame")}</> },
    { icon: PaletteIcon, node: <>{t("vipBenefitThemes")}</> },
    ...(p.tier === "pro_plus" ? [{ icon: LayoutGridIcon, node: <>{t("vipBenefitScreens4")}</> }] : []),
    ...(p.tier === "premium" ? [{ icon: LayoutGridIcon, node: <>{t("vipBenefitScreens6")}</>, premium: true }] : []),
    // P190 R6 (owner) — the "+500 XP every month while active" line is off
    // the plan cards; the recurring grant itself is untouched.
  ];
  return (
    <ul className="mb-6 space-y-2.5">
      {rows.map(({ icon: Icon, node, premium }, i) => (
        <li
          key={i}
          className={cn(
            "flex items-start gap-2.5 rounded-lg border px-2.5 py-2 text-[13px] leading-snug",
            premium
              ? "border-amber-400/30 bg-amber-400/[0.08] text-amber-200"
              : "border-white/[0.07] bg-white/[0.03] text-foreground/85",
          )}
        >
          <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", premium ? "text-amber-300" : accent)} />
          <span>{node}</span>
        </li>
      ))}
    </ul>
  );
}

/** P194 — localized compact "time remaining" from a backend timestamp.
 *  uz uses full words (no plural suffix exists in the language); the other
 *  languages use the unambiguous short forms. */
function whopRemainingText(msLeft: number, language: string): string {
  const totalMin = Math.max(0, Math.floor(msLeft / 60000));
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;
  if (language === "uz") {
    if (days > 0) return `${days} kun ${hours} soat qoldi`;
    if (hours > 0) return `${hours} soat ${mins} daqiqa qoldi`;
    return `${mins} daqiqa qoldi`;
  }
  if (language === "ru") {
    const d = days > 0 ? [`${days}д`] : [];
    const h = hours > 0 || days > 0 ? [`${hours}ч`] : [];
    const m = days === 0 ? [`${mins}м`] : [];
    return `осталось ${[...d, ...h, ...m].join(" ")}`;
  }
  if (language === "ar") {
    if (days > 0) return `متبقي ${days}ي ${hours}س`;
    if (hours > 0) return `متبقي ${hours}س ${mins}د`;
    return `متبقي ${mins}د`;
  }
  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h ${mins}m left`;
  return `${mins}m left`;
}

export default function PremiumPage({ onClose }: { onClose?: () => void }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const { t, language } = useLanguage();
  const reduced = useReducedMotion() ?? false;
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
  // P194 (owner) — the real purchase timestamp from the backend (whop
  // subscribe / the balance mirror); null = unknown, never fabricated.
  const subscribedAt = sub.data?.subscribedAt ?? null;
  // the access actually runs to the next renewal (whop) or the entitlement
  // end (balance/admin) — whichever the backend reports first
  const accessEnd = periodEnd ?? premiumUntil;
  // live "time remaining" — re-ticked every 30s from the backend timestamp
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    if (!accessEnd) return;
    const id = setInterval(() => setNowTick(Date.now()), 30000);
    return () => clearInterval(id);
  }, [accessEnd]);
  const msLeft = accessEnd ? accessEnd - nowTick : null;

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
  // P190 T1 (owner) — a client-generated purchase key makes a replayed click
  // a server-side no-op; regenerated every time the pay dialog reopens.
  const [purchaseKey, setPurchaseKey] = useState(() => crypto.randomUUID());
  // P191 R4 (owner) — after a successful balance purchase the page says it
  // plainly: "Congratulations — you are now a PREMIUM user".
  const [celebrate, setCelebrate] = useState<string | null>(null);
  const buyWithBalance = async (entry: PlanCatalogEntry) => {
    if (balanceBusy || !user) return;
    setBalanceBusy(true);
    try {
      const res = await authedFetch<{ ok?: boolean; balance?: number; error?: string; extended?: boolean }>("/api/whop?action=balance-subscribe", {
        tier: entry.tier, interval: entry.interval, purchaseKey,
      });
      if (!res?.ok) throw new Error(res?.error || "purchase failed");
      invalidateEconomy();
      queryClient.invalidateQueries({ queryKey: ["premiumStatus", user.uid] });
      toast({
        title: t("balanceBuyDone"),
        description: `${planDisplayName(entry.tier)} · ${entry.priceLabel}${entry.periodLabel}${res.extended ? " · renewed" : ""}`,
      });
      setPayChoice(null);
      setPurchaseKey(crypto.randomUUID()); // the next purchase gets a fresh key
      setCelebrate(entry.tier);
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

  // P188 R3 (owner) — overflow-hidden REMOVED: on phones the page is taller
  // than the viewport and the clip made the bottom (cards, billing note,
  // benefits) unreachable.
  return (
    <div className="relative min-h-screen bg-[#050506] text-foreground flex flex-col items-center justify-start px-4 py-12">
      {/* royal backdrop — deep black/charcoal with restrained gold + red light */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(900px 420px at 50% -5%, rgba(240,212,124,0.09), transparent 60%), radial-gradient(700px 380px at 50% 105%, rgba(190,30,50,0.07), transparent 60%), radial-gradient(1200px 700px at 50% 50%, rgba(255,255,255,0.025), transparent 70%)",
        }}
      />
      {/* P188 R3 (owner) — the top-left "Back to Dashboard" pill is gone; the
          X close stays for the dialog contexts */}
      {onClose && (
        <button
          onClick={onClose}
          className="absolute top-6 right-6 z-20 p-2 rounded-full hover:bg-secondary transition-colors text-muted-foreground"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>
      )}

      {/* ── HERO: crown emblem · INSPIRETRADE MEMBERSHIP · Choose Your Status ── */}
      <motion.div
        initial={{ opacity: 0, y: -18 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative z-10 text-center mb-8"
      >
        <div className={cn("mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full border border-amber-300/25 bg-gradient-to-b from-amber-300/[0.08] to-transparent", !reduced && "it-royal-float")}>
          <Crown className="h-7 w-7 text-amber-300/90" />
        </div>
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-amber-300/25 bg-amber-300/[0.06] px-4 py-1.5">
          <Crown className="w-3.5 h-3.5 text-amber-300/90" />
          <span className="text-[11px] font-bold tracking-[0.22em] text-amber-200/90">{t("membershipHeroLabel")}</span>
        </div>
        <h1 className="font-display text-4xl font-bold sm:text-5xl tracking-tight">
          <span className="bg-gradient-to-b from-[#f7ead0] via-[#e7cf9a] to-[#a8874a] bg-clip-text text-transparent">{t("chooseYourStatus")}</span>
        </h1>
        <p className="mt-3 max-w-md mx-auto text-sm text-muted-foreground sm:text-base">{t("membershipHeroSub")}</p>
      </motion.div>

      {/* P183 — the Monthly | Yearly selector, prominent above the plans */}
      <div className="relative z-10 mb-8 inline-flex items-center rounded-full border border-white/12 bg-white/[0.04] p-1 backdrop-blur">
        {(["monthly", "yearly"] as BillingInterval[]).map((iv) => (
          <button
            key={iv}
            type="button"
            onClick={() => setBilling(iv)}
            className={cn(
              "rounded-full px-6 py-2 text-sm font-bold transition-all",
              billing === iv
                ? "bg-gradient-to-b from-[#f2df9d] via-[#dfb757] to-[#b98d2a] text-[#1a1002] shadow-[0_6px_20px_-6px_rgba(234,179,8,0.5)]"
                : "text-muted-foreground hover:text-foreground",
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
          className="relative z-10 order-3 w-full max-w-4xl mb-6 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-center text-sm"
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
        <Card className="relative z-10 glass-panel border-primary/30 order-3 w-full max-w-4xl mb-6">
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
              {/* P201 — every date row ALWAYS renders while premium: a
                  missing backend value shows an honest unavailable state
                  instead of silently hiding the section. Dates are never
                  invented — the backend's nulls become "not available". */}
              <div>
                <p className="text-xs text-muted-foreground">{t("whopMemberSince")}</p>
                <p className="text-sm font-semibold font-number">
                  {premiumSince ? whopFormatDate(new Date(premiumSince).toISOString(), language) : <span className="text-muted-foreground">{t("whopDateUnavailable")}</span>}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{premiumUntil ? t("whopExpires") : t("whopRenews")}</p>
                {premiumUntil || periodEnd ? (
                  <p className={cn("text-sm font-semibold font-number", premiumUntil && "text-amber-400")}>
                    {whopFormatExpiry(premiumUntil ?? periodEnd, language)}
                  </p>
                ) : (
                  <p className="text-sm font-semibold text-muted-foreground">{t("whopDateUnavailable")}</p>
                )}
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{t("whopPurchased")}</p>
                <p className="text-sm font-semibold font-number">
                  {subscribedAt ? whopFormatDate(new Date(subscribedAt).toISOString(), language) : <span className="text-muted-foreground">{t("whopDateUnavailable")}</span>}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{t("whopRemaining")}</p>
                {msLeft != null ? (
                  <p className={cn("text-sm font-semibold font-number", msLeft <= 0 ? "text-destructive" : "text-success")}>
                    {msLeft <= 0 ? t("whopExpired") : whopRemainingText(msLeft, language)}
                  </p>
                ) : (
                  <p className="text-sm font-semibold text-muted-foreground">{t("whopDateUnavailable")}</p>
                )}
              </div>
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

      {/* P191 R4 (owner) — the congratulations strip replaces the plain hint
          right after a successful balance purchase */}
      {celebrate && (
        <p className="relative z-10 flex items-center justify-center gap-2 w-full max-w-4xl mb-3 rounded-xl border border-emerald-500/40 bg-emerald-500/[0.08] px-4 py-2.5 text-sm font-semibold text-emerald-300 text-center">
          <Crown className="w-4 h-4 shrink-0" />
          {t("vipCongrats").replace("{tier}", celebrate === "premium" ? "PREMIUM" : celebrate === "pro_plus" ? "PRO+" : "PRO")}
        </p>
      )}
      {isPremiumNow && !celebrate && (
        <p className="relative z-10 flex items-center justify-center gap-2 w-full max-w-4xl mb-4 text-xs text-muted-foreground text-center">
          <Crown className="w-3.5 h-3.5 text-primary shrink-0" />
          {t("whopExtendHint")}
        </p>
      )}

      {/* P186 — exactly THREE royal cards for the selected billing interval.
          Premium is the visual centerpiece: gradient frame, animated glow,
          lifted on desktop. */}
      <div className="relative z-10 order-3 grid grid-cols-1 md:grid-cols-3 gap-5 w-full max-w-5xl mb-10 items-stretch">
        {plans.map((p, i) => {
          const royal = ROYAL_STYLE[p.tier];
          const isPremiumTier = p.tier === "premium";
          const inner = (
            <div className={cn(
              "relative flex h-full flex-col overflow-hidden rounded-2xl",
              royal.card,
              isPremiumTier && "it-royal-glow",
            )}>
              {/* metallic top hairline */}
              <div aria-hidden className={cn(
                "absolute top-0 inset-x-0 h-px",
                p.tier === "pro" && "bg-gradient-to-r from-transparent via-white/50 to-transparent",
                p.tier === "pro_plus" && "bg-gradient-to-r from-transparent via-amber-300/70 to-transparent",
                isPremiumTier && "bg-gradient-to-r from-transparent via-amber-200/90 to-transparent",
              )} />
              {/* P190 R7 (owner minimalism) — the underlight is subtler */}
              {isPremiumTier && (
                <div aria-hidden className="absolute inset-x-12 bottom-0 h-14 rounded-full bg-rose-700/10 blur-2xl" />
              )}
              <CardContent className="relative flex flex-col flex-1 p-6">
                {/* emblem + status identity */}
                <div className="mb-4 flex items-center gap-3">
                  <div className={cn("flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border", royal.emblemWrap)}>
                    <royal.Emblem className="h-9 w-auto" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-display text-lg font-bold tracking-wide">{royal.label}</p>
                    <p className={cn(
                      "text-[10px] font-bold uppercase tracking-[0.18em]",
                      p.tier === "pro" ? "text-slate-300/80" : p.tier === "pro_plus" ? "text-amber-300/90" : "text-amber-200/90",
                    )}>
                      {t(royal.statusKey)}
                    </p>
                  </div>
                  {p.highlight && !isPremiumTier && <Crown className="ms-auto h-4 w-4 text-primary" />}
                </div>

                {/* price */}
                <div className="mb-5 flex items-baseline justify-center gap-1.5">
                  <span className={cn(
                    "font-number text-4xl font-bold",
                    isPremiumTier ? "bg-gradient-to-b from-[#f9efc8] to-[#caa04c] bg-clip-text text-transparent" : "text-foreground",
                  )}>{p.priceLabel}</span>
                  <span className="text-sm text-muted-foreground">{p.periodLabel}</span>
                </div>
                {/* ALL benefits live inside the card (brief §5) */}
                <PlanBenefits p={p} accent={p.tier === "pro" ? "text-slate-300" : "text-amber-300/80"} />
                {/* subscribe — silver / gold / royal gold, checkout untouched */}
                <Button
                  className={cn(
                    "relative mt-auto w-full gap-2 overflow-hidden rounded-xl font-bold",
                    royal.btn,
                  )}
                  variant="default"
                  onClick={() => { onSubscribe(p); setPayChoice(p); }}
                >
                  <Crown className="w-4 h-4" />
                  {t("whopSubscribe")}
                </Button>
              </CardContent>
            </div>
          );
          return (
            <motion.div
              key={p.tier}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.08 }}
              className={cn(
                "h-full",
                // the centerpiece lifts ONLY where there is room (no mobile squeeze)
                isPremiumTier && "md:-my-3 md:scale-[1.035] md:z-10",
              )}
            >
              {isPremiumTier ? (
                <div
                  aria-hidden={false}
                  className="h-full rounded-2xl p-[1.5px]"
                  style={{ background: "linear-gradient(180deg, rgba(253,230,138,0.85), rgba(180,130,40,0.35) 45%, rgba(253,230,138,0.55))" }}
                >
                  {inner}
                </div>
              ) : inner}
            </motion.div>
          );
        })}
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
    </div>
  );
}
