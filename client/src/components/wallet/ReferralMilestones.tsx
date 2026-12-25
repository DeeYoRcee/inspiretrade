import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Users, Package, Gem, DollarSign, CheckCircle2, Gift } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { authedFetch } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { REFERRAL_MILESTONES } from "@shared/fragments";
import { useLanguage } from "@/lib/language-context";

/**
 * Phase 32 — referral milestone rewards (claimed one-time per tier):
 *   3 invited → 1 InspireCase · 10 → 3 InspireCase · 25 → 5 InspireCase +
 *   1 GoldCase · 50 → 7 InspireCase + 3 GoldCase + 5 USD · 100 → 10
 *   InspireCase + 5 GoldCase + 10 USD. Server-verified (referrals count)
 * and transactional (a tier can be claimed exactly once).
 */

interface MilestoneTier { invited: number; cases: number; goldCases: number; insp: number }

const CHIP_TONES = {
  sky: "bg-sky-500/10 text-sky-400",
  amber: "bg-amber-500/10 text-amber-400",
  yellow: "bg-yellow-500/10 text-yellow-500",
  violet: "bg-violet-500/10 text-violet-400",
} as const;

/** P80 R7 — a reward chip with a VISIBLE hover/focus tooltip (pure CSS, no
    dependency): the tiny icon+number explains itself on mouse-over and on
    keyboard focus (touch devices show it on tap via the focus state). */
function RewardChip({ tone, icon, label, tip }: {
  tone: keyof typeof CHIP_TONES;
  icon: React.ReactNode;
  label: string;
  tip: string;
}) {
  return (
    <span
      tabIndex={0}
      aria-label={tip}
      title={tip}
      className={cn(
        "group/chip relative inline-flex cursor-help items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9px] font-bold outline-none focus-visible:ring-1 focus-visible:ring-primary/60",
        CHIP_TONES[tone],
      )}
    >
      {icon}{label}
      <span
        role="tooltip"
        className="pointer-events-none absolute -top-1 left-1/2 z-30 hidden w-max max-w-[180px] -translate-x-1/2 -translate-y-full whitespace-normal rounded-lg border border-border/60 bg-popover px-2 py-1 text-center text-[10px] font-medium leading-snug text-popover-foreground shadow-md group-hover/chip:block group-focus-within/chip:block group-focus/chip:block"
      >
        {tip}
      </span>
    </span>
  );
}
interface ReferralInfo {
  ok: boolean;
  code: string;
  invited: number;
  milestones?: MilestoneTier[];
  claimedMilestones?: number[];
}

export function ReferralMilestones() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data } = useQuery({
    queryKey: ["referralInfo"],
    queryFn: async () => (await authedFetch("/api/referral?action=info")) as unknown as ReferralInfo,
    staleTime: 30_000,
  });

  const claim = useMutation({
    mutationFn: async (tier: number) =>
      authedFetch("/api/referral?action=milestone", { tier }),
    onSuccess: () => {
      toast({ title: "Reward claimed", description: "Cases and USD were added to your account." });
      queryClient.invalidateQueries({ queryKey: ["referralInfo"] });
      queryClient.invalidateQueries({ queryKey: ["economy"] });
    },
    onError: (e: any) => {
      toast({ title: t("error"), description: e?.message || "Could not claim the reward", variant: "destructive" });
    },
  });

  const invited = data?.invited ?? 0;
  const claimed = new Set(data?.claimedMilestones ?? []);
  const tiers = data?.milestones ?? REFERRAL_MILESTONES;

  return (
    <Card className="glass-panel border-border/50">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg">
          <Gift className="h-5 w-5 text-violet-400" />
          Referral milestones
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          One-time rewards for every referral milestone — invited so far: <span className="font-semibold text-foreground">{invited}</span>
        </p>
      </CardHeader>
      <CardContent className="space-y-2.5">
        {/* Phase 33: compact — five tiles in one row on desktop, 2-3 on mobile */}
        {/* P184 R2 (owner) — phones: compact THREE columns (was 2) */}
        <div className="grid grid-cols-3 gap-1.5 sm:gap-2 lg:grid-cols-5">
          {tiers.map((tier, i) => {
            const reached = invited >= tier.invited;
            const isClaimed = claimed.has(i);
            return (
              <div
                key={tier.invited}
                className={cn(
                  "flex flex-col items-center gap-1 rounded-xl border px-1.5 py-2 text-center transition-all sm:gap-1.5 sm:px-2 sm:py-3",
                  isClaimed ? "border-success/40 bg-success/5"
                    : reached ? "border-primary/40 bg-primary/5"
                    : "border-border/50 bg-card/40",
                )}
              >
                <div className={cn(
                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border font-number text-sm font-bold",
                  isClaimed ? "border-success/50 text-success" : reached ? "border-primary/50 text-primary" : "border-border/60 text-muted-foreground",
                )}>
                  {tier.invited}
                </div>
                <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">referrals</p>
                <div className="flex flex-wrap items-center justify-center gap-1">
                  {/* P80 R7 — a visible hover/focus tooltip (the native title
                      attribute was invisible on most devices): hovering any
                      reward chip now explains exactly what it is */}
                  {tier.cases > 0 && (
                    <RewardChip
                      tone="sky"
                      icon={<Package className="h-2.5 w-2.5" />}
                      label={String(tier.cases)}
                      tip={`${tier.cases} Inspire Case — openable on the Rewards page`}
                    />
                  )}
                  {tier.goldCases > 0 && (
                    <RewardChip
                      tone="amber"
                      icon={<Gem className="h-2.5 w-2.5" />}
                      label={String(tier.goldCases)}
                      tip={`${tier.goldCases} Gold Case — rarer rewards, openable on the Rewards page`}
                    />
                  )}
                  {/* P84.1 — Trading Case bonus chips (25-ref tier and up) */}
                  {(tier as MilestoneTier & { tradingCases?: number }).tradingCases ? (
                    <RewardChip
                      tone="violet"
                      icon={<Gem className="h-2.5 w-2.5" />}
                      label={String((tier as MilestoneTier & { tradingCases?: number }).tradingCases)}
                      tip={`${(tier as MilestoneTier & { tradingCases?: number }).tradingCases} Trading Case — the rarest rewards, openable on the Rewards page`}
                    />
                  ) : null}
                  {tier.insp > 0 && (
                    <RewardChip
                      tone="yellow"
                      icon={<DollarSign className="h-2.5 w-2.5" />}
                      label={String(tier.insp)}
                      tip={`${tier.insp} USD — added straight to your Inspire balance`}
                    />
                  )}
                </div>
                {/* pinned to the tile bottom so all five controls sit on one
                    baseline regardless of how many reward chips the tier has */}
                <div className="mt-auto flex items-center justify-center pt-1.5">
                  {isClaimed ? (
                    <Badge variant="outline" className="gap-1 border-success/50 text-success">
                      <CheckCircle2 className="h-3 w-3" /> Claimed
                    </Badge>
                  ) : (
                    <Button size="sm" className="h-7 px-3 text-xs" disabled={!reached || claim.isPending} onClick={() => claim.mutate(i)}>
                      {claim.isPending && claim.variables === i ? "…" : "Claim"}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <p className="text-[11px] text-muted-foreground">
          Share your referral link (left) — when friends join with it, the counter grows and milestones unlock.
        </p>
      </CardContent>
    </Card>
  );
}
