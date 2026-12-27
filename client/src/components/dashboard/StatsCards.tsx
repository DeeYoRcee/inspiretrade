import { useTrades } from "@/hooks/use-trades";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { motion } from "framer-motion";
import { TrendingUp, TrendingDown, Target, ActivitySquare } from "lucide-react";
import { useLanguage } from "@/lib/language-context";
import { AnimatedNumber } from "@/components/ui/motion-primitives";
import { SPOTLIGHT_CLASS, spotlightHandlers, useFinePointer } from "@/lib/motion";

/* Phase 34d: the sparkline chips are gone — the big decorative sticker icons
   (Trend / Target / Activity, top-right, faint) are back per user request. */

export function StatsCards({ category = "ALL" }: { category?: string }) {
  const { t } = useLanguage();
  const { data: allTrades, isLoading } = useTrades();
  // P160 #6 — the cursor spotlight is a desktop-only enhancement
  const fine = useFinePointer();

  if (isLoading) {
    return (
      <div className="grid grid-cols-3 md:grid-cols-3 gap-2 md:gap-6">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-20 rounded-2xl bg-card md:h-32" />
        ))}
      </div>
    );
  }

  const trades = allTrades?.filter(t => category === "ALL" || t.category === category) || [];
  const totalTrades = trades.length;
  // P197 (owner) — coerce defensively: one non-numeric profit used to
  // concatenate the whole sum into a stretched digit string
  const totalProfit = trades.reduce((acc, trade) => acc + (Number(trade.profit) || 0), 0);
  const winningTrades = trades.filter((t) => t.profit > 0).length;
  const winRate = totalTrades > 0 ? (winningTrades / totalTrades) * 100 : 0;

  const isProfitable = totalProfit >= 0;

  const container = {
    hidden: { opacity: 0 },
    show: { opacity: 1, transition: { staggerChildren: 0.1 } }
  };

  // P172 (owner) — simple fade entrance instead of the slide-up spring: the
  // per-card y-transforms contributed to dashboard jank on weaker devices.
  const item = {
    hidden: { opacity: 0 },
    show: { opacity: 1, transition: { duration: 0.3, ease: "easeOut" as const } }
  };

  return (
    /* PHASE 103 (phone) — the three cards share ONE row in a 3-column grid
       with compact paddings/numbers; the old stacked full-width cards used
       to eat the whole first phone screen. md+ is pixel-identical. */
    <motion.div
      variants={container}
      initial="hidden"
      animate="show"
      className="grid grid-cols-3 md:grid-cols-3 gap-2 md:gap-6"
    >
      <motion.div variants={item}>
        <Card className="p253-enter p-3 md:p-6 relative overflow-hidden group rounded-2xl border border-border/25 bg-card/[0.08]" style={{ animationDelay: "0.14s" }} {...(fine ? spotlightHandlers() : {})}>
          <span aria-hidden className={SPOTLIGHT_CLASS} />
          <div className={`absolute top-0 right-0 p-1.5 md:p-4 opacity-10 transition-transform duration-500 group-hover:scale-110 ${isProfitable ? "text-success" : "text-destructive"}`} aria-hidden>
            {isProfitable ? <TrendingUp className="w-10 h-10 md:w-24 md:h-24" /> : <TrendingDown className="w-10 h-10 md:w-24 md:h-24" />}
          </div>
          <div className="relative z-10">
            <p className="text-[9px] md:text-sm font-medium text-muted-foreground uppercase tracking-wider mb-1 md:mb-2">
              {t("totalNetPnl")}
            </p>
            {/* P160 #3 — the counter tweens from the previous value and
                retargets mid-flight; display-only, the data is untouched */}
            <h2 className={`text-lg md:text-4xl font-bold font-number tracking-tight ${isProfitable ? 'text-success' : 'text-destructive'}`}>
              <AnimatedNumber nearTarget value={totalProfit} prefix="$" format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }} />
            </h2>
          </div>
        </Card>
      </motion.div>

      <motion.div variants={item}>
        <Card className="p253-enter p-3 md:p-6 relative overflow-hidden group rounded-2xl border border-border/25 bg-card/[0.08]" style={{ animationDelay: "0.19s" }} {...(fine ? spotlightHandlers() : {})}>
          <span aria-hidden className={SPOTLIGHT_CLASS} />
          <div className="absolute top-0 right-0 p-1.5 md:p-4 opacity-10 transition-transform duration-500 group-hover:scale-110 text-primary" aria-hidden>
            <Target className="w-10 h-10 md:w-24 md:h-24" />
          </div>
          <div className="relative z-10">
            <p className="text-[9px] md:text-sm font-medium text-muted-foreground uppercase tracking-wider mb-1 md:mb-2">
              {t("winRate")}
            </p>
            <h2 className="text-lg md:text-4xl font-bold font-number tracking-tight text-primary">
              <AnimatedNumber nearTarget value={winRate} suffix="%" format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }} />
            </h2>
            <p className="hidden md:block text-sm text-muted-foreground mt-2">
              <AnimatedNumber nearTarget value={winningTrades} format={{ maximumFractionDigits: 0 }} /> {t("wins").toLowerCase()} {t("winningOutOf")}{" "}
              <AnimatedNumber nearTarget value={totalTrades} format={{ maximumFractionDigits: 0 }} />
            </p>
          </div>
        </Card>
      </motion.div>

      <motion.div variants={item}>
        <Card className="p253-enter p-3 md:p-6 relative overflow-hidden group rounded-2xl border border-border/25 bg-card/[0.08]" style={{ animationDelay: "0.24s" }} {...(fine ? spotlightHandlers() : {})}>
          <span aria-hidden className={SPOTLIGHT_CLASS} />
          <div className="absolute top-0 right-0 p-1.5 md:p-4 opacity-10 transition-transform duration-500 group-hover:scale-110 text-primary" aria-hidden>
            <ActivitySquare className="w-10 h-10 md:w-24 md:h-24" />
          </div>
          <div className="relative z-10">
            <p className="text-[9px] md:text-sm font-medium text-muted-foreground uppercase tracking-wider mb-1 md:mb-2">
              {t("totalTrades")}
            </p>
            <h2 className="text-lg md:text-4xl font-bold font-number tracking-tight text-foreground">
              <AnimatedNumber nearTarget value={totalTrades} format={{ maximumFractionDigits: 0 }} />
            </h2>
          </div>
        </Card>
      </motion.div>
    </motion.div>
  );
}
