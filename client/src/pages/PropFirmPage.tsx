import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
// P99.4 — custom challenge names
import { AccountRenameDialog } from "@/components/accounts/AccountRenameDialog";
import { accountDisplayName } from "@shared/account-name";
import { Clock3, Pencil } from "lucide-react";
import {
  ArrowLeft, ArrowRight, Award, BarChart3, ChevronDown, LockKeyhole, Wallet, RefreshCw,
  CircleCheck, CircleX, PauseCircle, Activity, Target, ShieldAlert, TrendingUp, Scale, Settings2, Trophy,
  Loader2,
} from "lucide-react";
import { LEVERAGE_STOPS, formatUsdAmount } from "@shared/wallet";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useAuth } from "@/hooks/use-auth";
import { useTrading, refreshTradingAccounts } from "@/hooks/use-trading";
import { Expandable, MorphChevron } from "@/components/ui/motion-primitives";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  tradingApi, propApi,
  type ChallengeTypeInfo, type ServerAccount, type ServerTrade,
} from "@/lib/trading-api";
import { useLanguage } from "@/lib/language-context";
import { CustomAccountBuilder } from "@/components/prop/CustomAccountBuilder";
import { TraderIdentity, handleFromName } from "@/components/leaderboard/TraderIdentity";
import { cn } from "@/lib/utils";

type Phase6Type = {
  id: string;
  name: string;
  size: number;
  target: number | null;
  dailyDd: number | null;
  maxDd: number | null;
  minDays: number;
  maxDays: number | null;
  maxLotsPerOrder: number | null;
  maxLotsTotal: number | null;
  maxOpenPositions: number | null;
  leverage: number;
  description: string;
  demo?: boolean;
};

// Fallback shown to signed-out visitors — real formats come from the server
// (admin-configured challenge types) once authenticated.
const DEMO_TYPES: Phase6Type[] = [5000, 10000, 25000, 50000, 100000, 200000].map((size) => ({
  id: `demo-${size}`,
  name: `${size / 1000}K Challenge`,
  size,
  target: 10,
  dailyDd: 5,
  maxDd: 10,
  minDays: 3,
  maxDays: 30,
  maxLotsPerOrder: 5,
  maxLotsTotal: 10,
  maxOpenPositions: 10,
  leverage: 100,
  description: "",
  demo: true,
}));

/** P81 §10 — the verified profit leaderboard. The rows come straight from
 *  /api/trading?action=leaderboard (server-computed, admin can disable the
 *  feed). Two sorts: USD profit (default — "eng ko'p foyda qilganlar") and
 *  P90.5: USD-only ranking (the % toggle/column and the per-row status
 *  badge are removed by owner request); only real closed trades are counted. */
function PropLeaderboard({ t }: { t: (k: string) => string }) {
  // P90.5 (owner) — USD-only ranking: the % toggle/column are removed
  const sort = "usd" as const;
  const { data, isLoading, isError } = useQuery({
    queryKey: ["propLeaderboard"],
    queryFn: () => propApi.getLeaderboard("all"),
    staleTime: 60_000,
  });
  const rows = useMemo(() => {
    const list = [...(data?.rows || [])];
    list.sort((a, b) => (sort === "usd" ? b.profitUsd - a.profitUsd : b.profitPct - a.profitPct));
    return list;
  }, [data, sort]);

  if (isLoading) {
    return <Card className="border-border/60 bg-card/50"><CardContent className="p-8 text-center text-sm text-muted-foreground">…</CardContent></Card>;
  }
  if (isError || !data) {
    return <Card className="border-border/60 bg-card/50"><CardContent className="p-8 text-center text-sm text-muted-foreground">{t("serverError")}</CardContent></Card>;
  }
  if (!data.enabled || rows.length === 0) {
    return <Card className="border-border/60 bg-card/50"><CardContent className="p-8 text-center text-sm text-muted-foreground">{t("pfLeaderboardEmpty")}</CardContent></Card>;
  }
  return (
    <Card className="border-border bg-card">
      <CardContent className="p-0 sm:p-2">
        <div className="flex items-center justify-between gap-2 px-3 pt-3 pb-2 sm:px-4">
          <h2 className="flex items-center gap-2 text-lg font-semibold"><Trophy className="h-5 w-5 text-primary" />{t("pfLeaderboardTitle")}</h2>

        </div>
        {/* P202 (owner) — a fixed GRID instead of a scrolling table: # /
            Trader / Profit / Rewards always sit in ONE row on every screen.
            Total trades is gone; big profits fold to 20.5k-style compact
            money (full precision stays in the tooltip); the avatar keeps its
            size and the handle truncates instead of pushing the row wide. */}
        {/* P203 (owner) — the board no longer stretches across the whole
            wide card (a huge void before Profit/Rewards): it sits centered
            at a readable width on every screen */}
        <div className="w-full px-3 pb-1 sm:px-4">
          {/* P212 (owner) — PROFIT stands around the table's MIDDLE: the
              trader column no longer swallows every pixel of slack (that glued
              profit to the right edge). Slack is distributed across the three
              fr columns — floors keep 375px overflow-free. */}
          <div className="grid grid-cols-[1.75rem_minmax(6rem,1fr)_minmax(4.5rem,1fr)_minmax(6rem,0.8fr)] items-center gap-2 py-2 text-[11px] uppercase tracking-wide text-muted-foreground">
            <span>#</span>
            <span>{t("pfLeaderboardTrader")}</span>
            <span className="text-center">{t("pfLeaderboardProfit")}</span>
            <span className="text-right">{t("pfLeaderboardRewards")}</span>
          </div>
          {rows.map((r, i) => (
            <div key={`${r.name}-${i}`} className="grid grid-cols-[1.75rem_minmax(6rem,1fr)_minmax(4.5rem,1fr)_minmax(6rem,0.8fr)] items-center gap-2 rounded-lg border-t border-border/40 px-1 py-3 transition-colors hover:bg-primary/5">
              <span className={cn("font-number font-bold", i < 3 ? "text-amber-300" : "text-foreground/80")}>{i + 1}</span>
              <span className="min-w-0">
                {/* avatar + @handle — click opens the trader's public profile */}
                <TraderIdentity username={handleFromName(r.name)} fallback={r.name} />
              </span>
              <span
                className={cn("text-center font-number font-bold", r.profitUsd >= 0 ? "text-emerald-400" : "text-red-400")}
                title={money2(Math.abs(r.profitUsd))}
              >
                {r.profitUsd >= 0 ? "+" : "−"}{compactMoney(r.profitUsd)}
              </span>
              <span className="justify-self-end">
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-300">
                  <Clock3 className="h-3 w-3" />{t("pfRewardsIncoming")}
                </span>
              </span>
            </div>
          ))}
        </div>
        <p className="w-full px-4 pb-3 pt-1 text-[10px] text-muted-foreground">{t("pfLeaderboardNote")}</p>
      </CardContent>
    </Card>
  );
}

const money = (v: number) => `$${Math.round(v).toLocaleString("en-US")}`;
const money2 = (v: number) => `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** P202 (owner) — big leaderboard numbers fold to a compact form
 *  (20,500 → $20.5k) so the fixed grid fits one row; the exact value rides
 *  along in the cell's title tooltip. */
const compactMoney = (v: number) => {
  const a = Math.abs(v);
  if (a >= 1000000) return `$${(v / 1000000).toFixed(2).replace(/\.?0+$/, "")}M`;
  if (a >= 10000) return `$${(v / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return `$${a.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

/** P81 §1 — post-purchase leverage editor: the same slider the builder used
 *  at checkout, now available on the account dashboard. The server keeps the
 *  authority (whitelist + no-open-positions guard) — the chip just submits. */
function LeverageChip({ account, t }: { account: ServerAccount; t: (k: string) => string }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState<number>(account.leverage);
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: () => tradingApi.setLeverage(account.id, value),
    onSuccess: () => {
      void refreshTradingAccounts(); // P159A — the store is the single accounts source
      setOpen(false);
      setError(null);
    },
    onError: (e: any) => setError(String(e?.message || "Failed")),
  });
  const editable = account.status === "active";
  return (
    <>
      <button
        type="button"
        disabled={!editable}
        title={editable ? t("pfLeverageEditHint") : t("pfLeverageLockedHint")}
        onClick={() => { setValue(account.leverage); setError(null); setOpen(true); }}
        className="group inline-flex min-w-0 items-baseline gap-1.5 rounded-lg border border-border/50 bg-card/60 px-2 py-1 text-xs transition-colors hover:border-primary/50 disabled:opacity-60"
      >
        <span className="truncate text-muted-foreground">{t("pfLeverage")}</span>
        <span className="font-semibold text-foreground">1:{account.leverage}</span>
        {editable && <Settings2 className="h-3 w-3 shrink-0 self-center text-muted-foreground group-hover:text-primary" />}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-sm glass-panel border-border/60">
          <DialogHeader>
            <DialogTitle className="text-base">{t("pfLeverageEditTitle")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-muted-foreground">{account.label}</span>
              <span className="font-number text-2xl font-bold">1:{value}</span>
            </div>
            <input
              type="range" min={0} max={LEVERAGE_STOPS.length - 1} step={1}
              value={Math.max(0, LEVERAGE_STOPS.indexOf(value as any))}
              aria-label="Leverage"
              onChange={(e) => setValue(LEVERAGE_STOPS[Number(e.target.value)])}
              className="w-full accent-primary"
            />
            <div className="flex justify-between font-number text-[10px] text-muted-foreground">
              {LEVERAGE_STOPS.map((l) => <span key={l}>{l}</span>)}
            </div>
            <p className="text-[11px] leading-snug text-muted-foreground">{t("pfLeverageEditNote")}</p>
            {error && <p className="rounded-lg border border-red-500/40 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-400">{error}</p>}
            <Button className="w-full rounded-xl" disabled={save.isPending || value === account.leverage} onClick={() => save.mutate()}>
              {save.isPending ? "…" : t("pfSaveLeverage")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function StatChip({ label, value }: { label: string; value: string }) {
  return (
    <span className="inline-flex min-w-0 items-baseline gap-1.5 rounded-lg border border-border/50 bg-card/60 px-2 py-1 text-xs">
      <span className="truncate text-muted-foreground">{label}</span>
      <span className="font-semibold text-foreground">{value}</span>
    </span>
  );
}

/** Progress fill bar for target / drawdown gauges (value 0..1+). */
function FillBar({ value, tone }: { value: number; tone: "primary" | "amber" | "red" }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  const bg = tone === "primary" ? "bg-primary" : tone === "amber" ? "bg-amber-500" : "bg-red-500";
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted/60">
      <div className={cn("h-full rounded-full transition-all", bg)} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Server-trades → cumulative equity curve for the performance chart. */
function equityCurve(starting: number, trades: ServerTrade[]) {
  const sorted = [...trades].sort((a, b) => a.closedAt - b.closedAt);
  let eq = starting;
  const pts: { i: number; equity: number; label: string }[] = [{ i: 0, equity: Math.round(starting * 100) / 100, label: "start" }];
  sorted.forEach((t, idx) => {
    eq = Math.round((eq + t.pnl + t.swap) * 100) / 100;
    pts.push({ i: idx + 1, equity: eq, label: t.symbol });
  });
  return pts;
}

function StatusBadge({ account, t }: { account: ServerAccount; t: (k: string) => string }) {
  const map: Record<string, { label: string; cls: string; icon: any }> = {
    active: { label: t("pfActive"), cls: "bg-primary/15 text-primary border-primary/30", icon: Activity },
    passed: { label: t("pfPassed"), cls: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30", icon: CircleCheck },
    failed: { label: t("pfFailed"), cls: "bg-red-500/15 text-red-400 border-red-500/30", icon: CircleX },
  };
  const suspended = { label: t("pfSuspended"), cls: "bg-amber-500/15 text-amber-400 border-amber-500/30", icon: PauseCircle };
  const s = account.adminSuspended ? suspended : (map[account.status] || map.active);
  const Icon = s.icon;
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold uppercase tracking-wide", s.cls)}>
      <Icon className="h-3.5 w-3.5" />{s.label}
    </span>
  );
}

/** My-challenges switcher groups — account state → collapsible section.
 *  Order: Active challenges, Funded, Finished. */
const CHALLENGE_GROUPS: { id: string; label: string; statuses: ServerAccount["status"][] }[] = [
  { id: "active", label: "Active challenges", statuses: ["active"] },
  { id: "funded", label: "Funded", statuses: ["passed"] },
  { id: "finished", label: "Finished", statuses: ["failed", "payout_burned"] },
];

/** Account switcher with many challenges rendered as one messy button wall —
 *  buttons are now grouped by account state into collapsible sections (Active
 *  expanded by default, Funded/Finished collapsed), newest first inside each.
 *  The buttons themselves (content + selection behavior) are unchanged. */
function ChallengeSwitcher({ challenges, selected, onSelect, t }: {
  challenges: ServerAccount[];
  selected: ServerAccount | null;
  onSelect: (id: string) => void;
  t: (k: string) => string;
}) {
  /* P269 (owner) — every group starts EXPANDED: accounts used to hide behind
   collapsed sections, making "my challenges" hard to see at a glance */
const [collapsed, setCollapsed] = useState<Record<string, boolean>>({ active: false, funded: false, finished: false });
  // P99.4 — per-challenge rename: display name leads, original meta stays
  const [renameTarget, setRenameTarget] = useState<ServerAccount | null>(null);

  const groups = useMemo(
    () => CHALLENGE_GROUPS
      .map((g) => ({
        ...g,
        accounts: challenges
          .filter((a) => g.statuses.includes(a.status))
          // P248e (owner) — finished challenges leave the Finished section 30
          // days after their finish stamp (server records are kept; legacy
          // accounts without the stamp stay visible).
          .filter((a) => g.id !== "finished" || !a.finishedAt || Date.now() - a.finishedAt < 30 * 86_400_000)
          .sort((a, b) => b.createdAt - a.createdAt),
      }))
      .filter((g) => g.accounts.length > 0),
    [challenges],
  );

  return (
    <div className="space-y-2">
      {groups.map((g) => {
        const isCollapsed = collapsed[g.id] ?? true;
        return (
          <div key={g.id}>
            <button
              type="button"
              onClick={() => setCollapsed((c) => ({ ...c, [g.id]: !isCollapsed }))}
              aria-expanded={!isCollapsed}
              className="flex items-center gap-1.5 rounded-lg px-1 py-1 text-sm font-bold text-foreground/85 transition-colors hover:text-foreground"
            >
              <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", isCollapsed && "-rotate-90")} />
              {g.label}
              <span className="rounded-full bg-secondary/60 px-1.5 py-0.5 text-[10px] font-number font-bold">{g.accounts.length}</span>
            </button>
            {!isCollapsed && (
              <div className="mt-1 flex flex-wrap gap-2">
                {g.accounts.map((a) => (
                  <button
                    key={a.id} onClick={() => onSelect(a.id)}
                    className={cn(
                      "group flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-left text-sm transition-colors",
                      selected?.id === a.id ? "border-primary bg-primary/15 shadow-[0_0_0_1px_rgba(16,185,129,0.25)]" : "border-border bg-card hover:border-primary/40 hover:bg-card/80",
                    )}
                  >
                    {/* P99.4 — custom name leads; size/format stay visible next to it */}
                    <span className="font-semibold">{accountDisplayName(a)}</span>
                    <span className="text-muted-foreground">{money(a.startingBalance)}</span>
                    <StatusBadge account={a} t={t} />
                    <span
                      role="button"
                      tabIndex={0}
                      onClick={(e) => { e.stopPropagation(); setRenameTarget(a); }}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); setRenameTarget(a); } }}
                      className="ml-0.5 rounded p-1 text-muted-foreground/60 opacity-60 transition-opacity hover:text-foreground group-hover:opacity-100"
                      title="Rename this challenge"
                      aria-label={`Rename ${accountDisplayName(a)}`}
                    >
                      <Pencil className="h-3 w-3" />
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
      {/* P99.4 — compact rename dialog (My Challenges) */}
      <AccountRenameDialog account={renameTarget} open={!!renameTarget} onOpenChange={(v) => { if (!v) setRenameTarget(null); }} />
    </div>
  );
}

/** PHASE 91 — the prop-account payout section (Part 6 of the payout spec):
 *  server-authoritative summary, amount entry with review, history and clear
 *  eligibility messages. Never trusts client math — the numbers shown come
 *  from /api/trading?action=payout-summary and the submit re-validates. */
const PAYOUT_REASON_KEY: Record<string, string> = {
  CHALLENGE_NOT_COMPLETED: "pfPayoutR_CHALLENGE",
  NOT_FUNDED: "pfPayoutR_NOTFUNDED",
  FAILED_ACCOUNT: "pfPayoutR_FAILED",
  BURNED_ACCOUNT: "pfPayoutR_BURNED",
  SUSPENDED: "pfPayoutR_SUSPENDED",
  DEMO_ACCOUNTS_NO_PAYOUT: "pfPayoutR_DEMO",
  LEGACY_SETTLED: "pfPayoutR_LEGACY",
  COOLDOWN: "pfPayoutR_COOLDOWN",
};
const PAYOUT_STATUS_KEY: Record<string, string> = {
  pending: "pfPayoutSt_pending", approved: "pfPayoutSt_approved", paid: "pfPayoutSt_paid",
  rejected: "pfPayoutSt_rejected", cancelled: "pfPayoutSt_cancelled",
};

function PayoutPanel({ account, t }: { account: ServerAccount; t: (k: string) => string }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [amount, setAmount] = useState("");
  const [reviewOpen, setReviewOpen] = useState(false);

  /* P265 — quota-aware payout reads: bounded retries (no retry storms against
     an exhausted quota), longer stale times and a clear "quota exceeded"
     message with a Retry that stays honest. */
  const q = useQuery({
    queryKey: ["pf-payout", account.id],
    queryFn: () => propApi.payoutSummary(account.id),
    staleTime: 45_000,
    retry: 1,
    refetchOnWindowFocus: false,
  });
  // P112.4 — the user's payout certificate HISTORY across ALL accounts
  const certs = useQuery({
    queryKey: ["pf-certs"],
    queryFn: () => propApi.payoutCertificates(),
    staleTime: 120_000,
    retry: 1,
    refetchOnWindowFocus: false,
  });
  const sm = q.data?.summary;
  const history = q.data?.history || [];

  const request = useMutation({
    mutationFn: (usd: number | null) =>
      propApi.payoutRequest(account.id, usd, (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `po-${Date.now()}-${Math.random()}`)),
    onSuccess: () => {
      toast({ title: t("pfPayoutSentTitle") });
      setAmount(""); setReviewOpen(false);
      queryClient.invalidateQueries({ queryKey: ["pf-payout", account.id] });
      void refreshTradingAccounts(); // P159A — the store is the single accounts source
    },
    onError: (e: any) => {
      setReviewOpen(false);
      toast({ title: t("serverError"), description: String(e?.message || "").slice(0, 140), variant: "destructive" });
    },
  });
  const cancel = useMutation({
    mutationFn: (pid: string) => propApi.payoutCancel(account.id, pid),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["pf-payout", account.id] });
      void refreshTradingAccounts(); // P159A — the store is the single accounts source
    },
    onError: (e: any) => toast({ title: t("serverError"), description: String(e?.message || "").slice(0, 140), variant: "destructive" }),
  });

  // client-side mirror of the server validation (only to guide the input —
  // the server re-validates everything)
  const num = Number(amount);
  const parsed = amount.trim() !== "" && Number.isFinite(num) && num > 0 ? Math.floor(num * 100) / 100 : null;
  const tooSmall = parsed != null && sm ? parsed < sm.minPayoutUsd : false;
  const tooBig = parsed != null && sm ? parsed > sm.availableUsd : false;
  const canSubmit = !!sm?.eligible && parsed != null && !tooSmall && !tooBig;
  const pendingRow = history.find((h) => h.status === "pending" || h.status === "approved");
  // P113.4 — ACCOUNT TYPE must never render a bare dash: custom challenges
  // (kind outside the classic trio) show the account's own challenge name.
  const kindRaw = String((sm as any)?.kind ?? "");
  const kindLabel = kindRaw === "instant" ? "Instant" : kindRaw === "1step" ? "1-Step" : kindRaw === "2step" ? "2-Step" : kindRaw === "custom" ? (account.challengeName || "Custom") : (account.challengeName || kindRaw || "—");
  const statusChip = (st: string) =>
    st === "paid" ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
    : st === "pending" || st === "approved" ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
    : st === "rejected" ? "border-red-500/40 bg-red-500/15 text-red-300"
    : "border-border/60 bg-card/60 text-muted-foreground";

  return (
    <Card className="border-amber-500/25 bg-card/60">
      <CardContent className="space-y-4 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-base font-semibold"><Wallet className="h-5 w-5 text-amber-400" />{t("pfPayoutSection")}</h3>
          <span className={cn("rounded-full border px-2.5 py-1 text-[11px] font-bold", account.burnAfterPayout ? "border-red-500/40 bg-red-500/10 text-red-300" : "border-emerald-500/40 bg-emerald-500/15 text-emerald-300")}>
            {account.burnAfterPayout ? t("pfPayoutBurn") : t("pfPayoutKeep")}
          </span>
        </div>
        {/* P93 — per-request payout certificates (status follows the payout) */}
        {Object.entries(q.data?.certificates || {}).length > 0 && (
          <div className="flex flex-wrap gap-2">
            {Object.entries(q.data?.certificates || {}).map(([pid, c]) => (
              <a
                key={pid}
                href={`/certificate/payout/${pid}?aid=${encodeURIComponent(account.id)}`}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors hover:border-amber-400/60",
                  c.status === "Paid" ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  : c.status === "Rejected" ? "border-red-500/40 bg-red-500/10 text-red-300"
                  : "border-amber-500/40 bg-amber-500/10 text-amber-300",
                )}
              >
                🏅 Certificate · ${Number(c.amountUsd).toFixed(2)} · {c.status}
              </a>
            ))}
          </div>
        )}
        {/* P112.4 — CERTIFICATES HISTORY. P113.4 — scoped to the account the
            owner opened: this payout panel must NOT list certificates earned
            on the trader's OTHER accounts (that read as data leaking into a
            section where it does not belong). The per-account chips above
            already cover the current account; the rows add dates. */}
        {(certs.data?.certificates?.filter((c) => c.aid === account.id)?.length ?? 0) > 0 && (
          <div className="rounded-lg border border-border/60 bg-card/40 p-3">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <Award className="h-3.5 w-3.5 text-amber-400" />{t("pfCertHistory")}
            </p>
            <div className="mt-2 space-y-1">
              {certs.data!.certificates.filter((c) => c.aid === account.id).map((c) => (
                <a
                  key={c.pid}
                  href={`/certificate/payout/${c.pid}?aid=${encodeURIComponent(c.aid)}`}
                  className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-xs transition-colors hover:bg-accent/40"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-medium text-foreground">{c.accountName}</span>
                    <span className="shrink-0 text-[10px] text-muted-foreground">{c.kindLabel}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="hidden text-[10px] text-muted-foreground sm:inline">{new Date(c.createdAt).toLocaleDateString()}</span>
                    <span className="font-number font-bold text-emerald-300">${Number(c.amountUsd).toFixed(2)}</span>
                    <span className={cn(
                      "rounded-full border px-2 py-0.5 text-[10px] font-bold",
                      c.status === "Paid" ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                      : c.status === "Approved" ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                      : "border-red-500/40 bg-red-500/10 text-red-300",
                    )}>{c.status}</span>
                  </span>
                </a>
              ))}
            </div>
          </div>
        )}

        {q.isLoading ? (
          <p className="py-4 text-center text-sm text-muted-foreground"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" />…</p>
        ) : q.isError || !sm ? (
          /* P95 — a failed load is no longer a dead end: the real message is
             shown and the query can be retried from the UI itself */
          <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-3 text-sm">
            <p className="text-red-300">
              {q.isError
                ? /quota/i.test(String((q.error as any)?.message || ""))
                  ? "Firebase quota exceeded — operations will work again after the quota resets (or upgrade the Firebase plan)."
                  : t("serverError")
                : t("pfPayoutNoData")}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {String((q.error as any)?.message || "").slice(0, 140) || t("pfPayoutNoDataHint")}
            </p>
            <Button size="sm" variant="outline" className="mt-2 rounded-xl" disabled={q.isFetching} onClick={() => q.refetch()}>
              {q.isFetching ? "…" : t("pfPayoutRetry")}
            </Button>
          </div>
        ) : (
          <>
            {/* facts grid */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {[
                [t("pfPayoutType"), kindLabel],
                [t("pfPayoutSize"), money2(account.startingBalance)],
                [t("pfPayoutStatus"), account.status],
                [t("pfPayoutRealized"), `${sm.realizedProfit >= 0 ? "+" : "−"}${money2(Math.abs(sm.realizedProfit))}`],
                [t("pfPayoutSplit"), `${sm.splitPct}% / ${100 - sm.splitPct}%`],
                [t("pfPayoutFirmShare"), `${money2(sm.firmShare)}`],
                [t("pfPayoutPaid"), `${money2(sm.paidTotal)}`],
                [t("pfPayoutPending"), `${money2(sm.reservedUsd)}`],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg border border-border/50 bg-card/50 p-2.5">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
                  <p className="font-number mt-0.5 text-sm font-bold">{value}</p>
                </div>
              ))}
            </div>

            {sm.eligible ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
                  <div>
                    <p className="text-[11px] text-muted-foreground">{t("pfPayoutAvailable")}</p>
                    <p className="font-number text-xl font-black text-emerald-300">{money2(sm.availableUsd)}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {t("pfPayoutMin")}: {money2(sm.minPayoutUsd)}
                      {sm.nextEligibleAt ? ` · ${t("pfPayoutNext")}: ${new Date(sm.nextEligibleAt).toLocaleDateString()}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button size="sm" variant="outline" className="rounded-xl" onClick={() => setAmount(String(sm.availableUsd))} disabled={!!pendingRow}>
                      {t("pfPayoutMax")}
                    </Button>
                  </div>
                </div>
                {pendingRow ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-300">
                    <span>{t("pfPayoutPending")}: <b className="font-number">{money2(pendingRow.amountUsd)}</b></span>
                    <Button size="sm" variant="outline" className="rounded-xl border-amber-500/40 text-amber-300" disabled={cancel.isPending} onClick={() => cancel.mutate(pendingRow.id)}>
                      {t("pfPayoutCancelPayout")}
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <label className="text-xs text-muted-foreground" htmlFor={`payout-amount-${account.id}`}>{t("pfPayoutAmount")}</label>
                    <div className="flex gap-2">
                      <input
                        id={`payout-amount-${account.id}`}
                        inputMode="decimal" placeholder={String(sm.availableUsd)} value={amount}
                        onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
                        className="font-number w-40 rounded-lg border border-border/60 bg-card/70 px-3 py-2 text-sm outline-none focus:border-primary/50"
                      />
                      <Button size="sm" className="rounded-xl bg-amber-500 text-black hover:bg-amber-400" disabled={!canSubmit} onClick={() => setReviewOpen(true)}>
                        {t("pfPayoutReview")}
                      </Button>
                    </div>
                    {tooSmall && <p className="text-[11px] text-red-400">{t("pfPayoutR_MIN")} ({money2(sm.minPayoutUsd)})</p>}
                    {tooBig && <p className="text-[11px] text-red-400">{t("pfPayoutR_EXCEED")}</p>}
                  </div>
                )}
              </div>
            ) : (
              <p className="rounded-lg border border-border/50 bg-card/50 p-3 text-sm text-muted-foreground">
                {t(PAYOUT_REASON_KEY[sm.reason || ""] || "pfPayoutR_NOTELIGIBLE")}
                {sm.reason === "COOLDOWN" && sm.nextEligibleAt ? ` — ${new Date(sm.nextEligibleAt).toLocaleDateString()}` : ""}
              </p>
            )}

            {/* history */}
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("pfPayoutHistory")}</p>
              {history.length === 0 ? (
                <p className="text-xs text-muted-foreground">{t("pfPayoutNone")}</p>
              ) : (
                <div className="space-y-1.5">
                  {history.slice(0, 10).map((h) => (
                    <div key={h.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/40 bg-card/40 px-3 py-2 text-xs">
                      <span className={cn("rounded-full border px-2 py-0.5 font-bold", statusChip(h.status))}>{t(PAYOUT_STATUS_KEY[h.status] || "pfPayoutSt_pending")}</span>
                      <span className="font-number font-bold">{money2(h.amountUsd)}</span>
                      <span className="text-muted-foreground">{new Date(h.createdAt).toLocaleString()}</span>
                      {h.reference ? <span className="max-w-[220px] truncate font-mono text-[10px] text-muted-foreground">{h.reference}</span> : null}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </CardContent>

      {/* review + confirm dialog */}
      <Dialog open={reviewOpen} onOpenChange={setReviewOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("pfPayoutReview")}</DialogTitle>
          </DialogHeader>
          {sm && (
            <div className="space-y-2 text-sm">
              <div className="space-y-1 rounded-lg border border-border/50 bg-card/50 p-3">
                <div className="flex justify-between"><span className="text-muted-foreground">{t("pfPayoutAmount")}</span><b className="font-number">{money2(parsed ?? 0)}</b></div>
                <div className="flex justify-between"><span className="text-muted-foreground">{t("pfPayoutSplit")}</span><b className="font-number">{sm.splitPct}%</b></div>
                <div className="flex justify-between"><span className="text-muted-foreground">{t("pfPayoutFirmShare")}</span><span className="font-number">{money2((parsed ?? 0) * (100 - sm.splitPct) / sm.splitPct)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">{t("pfPayoutBurn")}</span><b>{account.burnAfterPayout ? "YES" : "NO"}</b></div>
              </div>
              <p className="text-[11px] leading-relaxed text-muted-foreground">{account.burnAfterPayout ? t("pfPayoutBurnNote") : t("pfPayoutKeepNote")}</p>
              <Button className="w-full rounded-xl bg-amber-500 text-black hover:bg-amber-400" disabled={request.isPending} onClick={() => request.mutate(parsed)}>
                {request.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Wallet className="mr-2 h-4 w-4" />}
                {t("pfPayoutConfirm")}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

/** P116 (owner request) — GLOBAL payout history at the bottom of My
 *  challenges: every payout row (all statuses) + the derived certificates
 *  across ALL the trader's accounts, newest first, each certificate linked
 *  to its certificate page. Server: GET /api/trading?action=payout-history
 *  (own-subtree only). */
function GlobalPayoutHistory({ t }: { t: (k: string) => string }) {
  const q = useQuery({
    queryKey: ["pf-payout-history"],
    queryFn: () => propApi.payoutHistory(),
    staleTime: 30_000,
  });
  const rows = q.data?.rows || [];
  const certs = q.data?.certificates || [];
  const chip = (st: string) =>
    st === "paid" ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
    : st === "pending" || st === "approved" ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
    : st === "rejected" ? "border-red-500/40 bg-red-500/10 text-red-300"
    : "border-border/60 bg-card/60 text-muted-foreground";
  return (
    <Card className="border-border/60 bg-card/60">
      <CardContent className="space-y-3 p-4 sm:p-5">
        <h3 className="flex items-center gap-2 text-base font-semibold"><Wallet className="h-5 w-5 text-amber-400" />{t("pfGlobalPayoutHistory")}</h3>
        {rows.length === 0 ? (
          <p className="rounded-xl border border-border/50 bg-background/40 px-3 py-4 text-center text-xs text-muted-foreground">{t("pfPayoutNone")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-xs">
              <thead>
                <tr className="border-b border-border/60 text-[10px] uppercase tracking-wider text-muted-foreground">
                  <th className="py-2 pe-3 font-semibold">{t("certificateIssued")}</th>
                  <th className="py-2 pe-3 font-semibold">{t("pfPayoutType")}</th>
                  <th className="py-2 pe-3 font-semibold">{t("pfCertHistory")}</th>
                  <th className="py-2 pe-3 text-right font-semibold">{t("pfPayoutAmount")}</th>
                  <th className="py-2 font-semibold">{t("pfPayoutStatus")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={`${r.aid}-${r.id}`} className="border-b border-border/40 last:border-0">
                    <td className="py-2 pe-3 whitespace-nowrap">{new Date(r.createdAt).toLocaleDateString("en-GB")}</td>
                    <td className="py-2 pe-3 whitespace-nowrap">{r.accountName} · {r.kindLabel}</td>
                    <td className="py-2 pe-3">
                      {certs.some((c) => c.pid === r.id) ? (
                        <a href={`/certificate/payout/${r.id}?aid=${encodeURIComponent(r.aid)}`} className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-300 transition-colors hover:border-amber-400/60">🏅 Certificate · ${r.amountUsd.toFixed(2)}</a>
                      ) : <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="py-2 pe-3 text-right font-semibold">{formatUsdAmount(r.amountUsd)}</td>
                    <td className="py-2"><span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase", chip(r.status))}>{r.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** One challenge account — the full monitoring dashboard. */
function ChallengeDashboard({ account, t }: { account: ServerAccount; t: (k: string) => string }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const rules = account.rules;
  const rs = account.ruleState;
  const metrics = account.metrics;
  const stats = account.stats || { totalTrades: 0, wins: 0, losses: 0 };
  const winRate = stats.totalTrades > 0 ? Math.round((stats.wins / stats.totalTrades) * 1000) / 10 : null;
  const profit = Math.round((metrics.equity - account.startingBalance) * 100) / 100;

  const historyQ = useQuery({
    queryKey: ["pf-history", account.id],
    queryFn: () => tradingApi.getHistory(account.id, 200),
  });
  const trades = historyQ.data || [];
  const curve = useMemo(() => equityCurve(account.startingBalance, trades), [account.startingBalance, trades]);
  const recent = useMemo(() => [...trades].sort((a, b) => b.closedAt - a.closedAt).slice(0, 8), [trades]);

  const refresh = useMutation({
    mutationFn: async () => {
      await tradingApi.evaluate(account.id).catch(() => {});
    },
    onSuccess: () => {
      void refreshTradingAccounts(); // P159A — the store is the single accounts source
      queryClient.invalidateQueries({ queryKey: ["pf-history", account.id] });
    },
  });

  const dailyRemaining = rs && rs.dailyLossLimitUsd != null ? Math.max(0, rs.dailyLossLimitUsd - rs.dailyLossUsd) : null;
  const maxRemaining = rs && rs.maxDrawdownUsd != null ? Math.max(0, rs.maxDrawdownUsd - rs.drawdownUsd) : null;
  const targetUsd = rs?.targetUsd ?? null;

  return (
    <div className="space-y-4">
      {/* banners */}
      {account.adminSuspended && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-300">
          <PauseCircle className="h-4 w-4 shrink-0" />{t("pfSuspendedBanner")}
        </div>
      )}
      {account.status === "failed" && !account.adminSuspended && (
        <div className="flex items-center gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          <ShieldAlert className="h-4 w-4 shrink-0" /><span><b>{t("pfFailedBanner")}</b>{account.failedReason ? ` — ${account.failedReason}` : ""}</span>
        </div>
      )}
      {account.status === "passed" && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
          <CircleCheck className="h-4 w-4 shrink-0" />{t("pfPassedBanner")}
        </div>
      )}

      {/* PHASE 91 — the prop profit payout section (eligibility, math, history) */}
      <PayoutPanel account={account} t={t} />

      {/* headline stats */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
        <Card className="border-border/60 bg-card/60"><CardContent className="p-3">
          <p className="text-[11px] text-muted-foreground">{t("pfStartingBalance")}</p>
          <p className="font-number text-lg font-bold">{money2(account.startingBalance)}</p>
        </CardContent></Card>
        <Card className="border-border/60 bg-card/60"><CardContent className="p-3">
          <p className="text-[11px] text-muted-foreground">{t("pfCurrentBalance")}</p>
          <p className="font-number text-lg font-bold">{money2(account.balance)}</p>
        </CardContent></Card>
        <Card className="border-border/60 bg-card/60"><CardContent className="p-3">
          <p className="text-[11px] text-muted-foreground">{t("pfEquity")}</p>
          <p className="font-number text-lg font-bold">{money2(metrics.equity)}</p>
          {metrics.floatingPnl !== 0 && (
            <p className={cn("text-[11px] font-semibold", metrics.floatingPnl > 0 ? "text-emerald-400" : "text-red-400")}>
              {metrics.floatingPnl > 0 ? "+" : ""}{money2(metrics.floatingPnl)} {t("pfPnl")}
            </p>
          )}
        </CardContent></Card>
        <Card className="border-border/60 bg-card/60"><CardContent className="p-3">
          <p className="text-[11px] text-muted-foreground">{t("pfTotalProfit")}</p>
          <p className={cn("font-number text-lg font-bold", profit > 0 ? "text-emerald-400" : profit < 0 ? "text-red-400" : "")}>
            {profit > 0 ? "+" : ""}{money2(profit)}
          </p>
          <p className="text-[11px] text-muted-foreground">{account.startingBalance > 0 ? `${Math.round((profit / account.startingBalance) * 10000) / 100}%` : "—"}</p>
        </CardContent></Card>
      </div>

      {/* progress gauges */}
      <div className="grid gap-2.5 sm:grid-cols-3">
        <Card className="border-border/60 bg-card/60"><CardContent className="space-y-2 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 text-muted-foreground"><Target className="h-3.5 w-3.5 text-primary" />{t("pfTargetProgress")}{account.targetInfo?.phase === "phase2" ? ` · ${t("pfPhase2")}` : account.targetInfo?.phase === "phase1" ? ` · ${t("pfPhase1")}` : ""}</span>
            {/* P92 — one server-authoritative source (targetInfo): the client
               never derives a target, and a no-target account NEVER shows 0% */}
            <span className="font-number font-semibold">
              {account.targetInfo?.hasTarget ? `${Math.round((account.targetInfo.progressClamped ?? 0) * 100)}%` : "—"}
            </span>
          </div>
          <FillBar value={account.targetInfo?.hasTarget ? (account.targetInfo.progressClamped ?? 0) : 0} tone="primary" />
          <p className="text-[11px] text-muted-foreground">
            {account.targetInfo?.hasTarget
              ? `${money2(account.targetInfo.targetBalance ?? 0)} · +${money2(account.targetInfo.targetUsd ?? 0)}`
              : account.targetInfo?.noTargetReason === "instant" ? t("pfNoTargetInstant")
              : account.targetInfo?.noTargetReason === "funded" ? t("pfNoTargetFunded")
              : "—"}
          </p>
        </CardContent></Card>
        <Card className="border-border/60 bg-card/60"><CardContent className="space-y-2 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 text-muted-foreground"><ShieldAlert className="h-3.5 w-3.5 text-amber-400" />{t("pfDailyDdRemaining")}</span>
            <span className="font-number font-semibold">{dailyRemaining != null ? money2(dailyRemaining) : "—"}</span>
          </div>
          <FillBar value={rs?.dailyLossUsed ?? 0} tone="amber" />
          <p className="text-[11px] text-muted-foreground">{rs?.dailyLossLimitUsd != null ? `-${money2(rs.dailyLossUsd)} / -${money2(rs.dailyLossLimitUsd)}` : "—"}</p>
        </CardContent></Card>
        <Card className="border-border/60 bg-card/60"><CardContent className="space-y-2 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 text-muted-foreground"><Scale className="h-3.5 w-3.5 text-red-400" />{t("pfMaxDdRemaining")}</span>
            <span className="font-number font-semibold">{maxRemaining != null ? money2(maxRemaining) : "—"}</span>
          </div>
          <FillBar value={rs?.drawdownUsed ?? 0} tone="red" />
          <p className="text-[11px] text-muted-foreground">{rs?.maxDrawdownUsd != null ? `-${money2(rs.drawdownUsd)} / -${money2(rs.maxDrawdownUsd)}` : "—"}</p>
        </CardContent></Card>
      </div>

      {/* secondary stats */}
      <div className="flex flex-wrap gap-1.5">
        <StatChip label={t("pfTradingDays")} value={`${account.tradingDays}${rules?.minTradingDays ? ` / ${rules.minTradingDays}` : ""}`} />
        <StatChip label={t("pfTotalTrades")} value={String(stats.totalTrades)} />
        <StatChip label={t("pfWinRate")} value={winRate != null ? `${winRate}%` : "—"} />
        <LeverageChip account={account} t={t} />
        {rules?.maxLotsPerOrder != null && <StatChip label={t("pfMaxLot")} value={String(rules.maxLotsPerOrder)} />}
        {rules?.maxLotsTotal != null && <StatChip label={t("pfMaxLots")} value={String(rules.maxLotsTotal)} />}
        {rules?.maxOpenPositions != null && <StatChip label={t("pfMaxPos")} value={String(rules.maxOpenPositions)} />}
        <StatChip label={t("adminPositions")} value={String(metrics.openCount)} />
        <StatChip label={t("pfStatus")} value={account.adminSuspended ? t("pfSuspended") : account.status} />
      </div>

      {/* equity curve */}
      <Card className="border-border/60 bg-card/60">
        <CardContent className="p-4">
          <div className="mb-2 flex items-center justify-between">
            <p className="flex items-center gap-2 text-sm font-semibold"><TrendingUp className="h-4 w-4 text-primary" />{t("pfEquityCurve")}</p>
            <Button variant="outline" size="sm" className="h-8 gap-1.5 rounded-full" disabled={refresh.isPending} onClick={() => refresh.mutate()}>
              <RefreshCw className={cn("h-3.5 w-3.5", refresh.isPending && "animate-spin")} />{t("pfRefresh")}
            </Button>
          </div>
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={curve} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="pfEquityFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                <XAxis dataKey="i" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                <YAxis
                  domain={["auto", "auto"]} width={56}
                  tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false}
                  tickFormatter={(v: number) => `$${Math.round(v).toLocaleString("en-US")}`}
                />
                <Tooltip
                  contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 12, fontSize: 12 }}
                  formatter={(v: any) => [`$${Number(v).toLocaleString("en-US", { minimumFractionDigits: 2 })}`, t("pfEquity")]}
                  labelFormatter={(l: any) => (l === 0 ? "start" : `#${l}`)}
                />
                <Area type="monotone" dataKey="equity" stroke="hsl(var(--primary))" strokeWidth={2} fill="url(#pfEquityFill)" isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* recent trades */}
      <Card className="border-border/60 bg-card/60">
        <CardContent className="p-4">
          <p className="mb-2 text-sm font-semibold">{t("pfRecentTrades")}</p>
          {recent.length === 0 ? (
            <p className="py-3 text-center text-xs text-muted-foreground">—</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="pb-1.5 pr-3">{t("pfSymbol")}</th>
                    <th className="pb-1.5 pr-3">{t("pfSide")}</th>
                    <th className="pb-1.5 pr-3">{t("pfLots")}</th>
                    <th className="pb-1.5 pr-3">{t("pfPnl")}</th>
                    <th className="pb-1.5">{t("pfClosed")}</th>
                  </tr>
                </thead>
                <tbody className="font-number">
                  {recent.map((tr) => (
                    <tr key={tr.id} className="border-t border-border/40">
                      <td className="py-1.5 pr-3 font-semibold">{tr.symbol}</td>
                      <td className={cn("py-1.5 pr-3 font-medium uppercase", tr.side === "buy" ? "text-emerald-400" : "text-red-400")}>{tr.side}</td>
                      <td className="py-1.5 pr-3">{tr.lots}</td>
                      <td className={cn("py-1.5 pr-3 font-semibold", tr.pnl + tr.swap >= 0 ? "text-emerald-400" : "text-red-400")}>
                        {tr.pnl + tr.swap >= 0 ? "+" : ""}{money2(tr.pnl + tr.swap)}
                      </td>
                      <td className="py-1.5 text-muted-foreground">{new Date(tr.closedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function TypeCard({ item, onDetails, onBuy }: { item: Phase6Type; onDetails: () => void; onBuy?: () => void }) {
  // P160 #4 — the rules summary expands INSIDE the card (smooth height, no
  // page jump); the full Rules page stays one tap away via Details.
  const [rulesOpen, setRulesOpen] = useState(false);
  return (
    <Card className="group border-border/60 bg-background/60 transition-colors hover:border-primary/40">
      <CardContent className="p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-full border border-primary/20 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">{item.name}</span>
          <span className="text-xs text-muted-foreground">1:{item.leverage}</span>
        </div>
        <h3 className="mt-2 text-2xl font-semibold tracking-tight">{money(item.size)} <span className="text-sm font-normal text-muted-foreground">account</span></h3>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <StatChip label="Target" value={item.target != null ? `${item.target}%` : "—"} />
          <StatChip label="Max DD" value={item.maxDd != null ? `${item.maxDd}%` : "—"} />
          <StatChip label="Daily DD" value={item.dailyDd != null ? `${item.dailyDd}%` : "—"} />
          <StatChip label="Min days" value={String(item.minDays)} />
        </div>
        <Expandable open={rulesOpen} className="mt-3">
          <ul className="space-y-1.5 rounded-lg border border-border/50 bg-card/60 p-3 text-[11px] leading-snug text-muted-foreground">
            <li>Daily loss <b className="text-foreground">{item.dailyDd != null ? `${item.dailyDd}%` : "—"}</b> · Max drawdown <b className="text-foreground">{item.maxDd != null ? `${item.maxDd}%` : "—"}</b></li>
            <li>{item.maxDays ? `${item.maxDays}-day period` : "No time limit"} · min {item.minDays} trading days</li>
            <li>Max {item.maxLotsPerOrder ?? "—"} lots/order · {item.maxLotsTotal ?? "—"} lots total · {item.maxOpenPositions ?? "—"} open positions</li>
            <li>All fills and rule checks run server-side</li>
          </ul>
        </Expandable>
        <div className="mt-4 flex gap-2">
          <Button variant="outline" className="flex-1 border-border" onClick={() => setRulesOpen((v) => !v)} aria-expanded={rulesOpen}>
            Rules <MorphChevron open={rulesOpen} className="ml-1 text-muted-foreground" />
          </Button>
          <Button variant="ghost" size="sm" className="border-border" aria-label="Full rules" onClick={onDetails}>
            <ArrowRight className="h-4 w-4" />
          </Button>
          {onBuy ? (
            <Button className="flex-1 bg-emerald-500 font-semibold text-black hover:bg-emerald-400" onClick={onBuy}>
              Buy
            </Button>
          ) : (
            <Button className="flex-1 bg-primary text-primary-foreground hover:bg-primary/90" disabled title={item.demo ? "Sign in to purchase" : "Purchases are not available yet"}>
              <LockKeyhole className="h-4 w-4" />Soon
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function TypeDetails({ item, onBack }: { item: Phase6Type; onBack: () => void }) {
  const rules: [string, string][] = [
    ["Risk management", `Daily loss limit ${item.dailyDd != null ? `${item.dailyDd}%` : "—"}, total loss limit ${item.maxDd != null ? `${item.maxDd}%` : "—"}.`],
    ["Trading period", item.maxDays ? `${item.maxDays}-day period, minimum ${item.minDays} trading days.` : "No time limit, minimum trading days may apply."],
    ["Volume & exposure", `Max ${item.maxLotsPerOrder ?? "—"} lots per order, ${item.maxLotsTotal ?? "—"} lots combined, max ${item.maxOpenPositions ?? "—"} open positions/orders.`],
    ["Execution", `Leverage 1:${item.leverage}. All fills, margins and rule checks run on the server — every order is validated before execution.`],
  ];
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <Button variant="ghost" onClick={onBack} className="mb-4 gap-2"><ArrowLeft className="h-4 w-4" />Back</Button>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div><p className="mb-1 text-sm text-primary">{item.name}</p><h1 className="text-3xl font-semibold sm:text-4xl">{money(item.size)} Challenge</h1></div>
        <div className="rounded-xl border border-border/60 bg-card/60 px-4 py-2.5"><p className="text-[11px] text-muted-foreground">Leverage</p><p className="text-xl font-semibold">1:{item.leverage}</p></div>
      </div>
      <div className="mb-6 flex flex-wrap gap-1.5">
        <StatChip label="Target" value={item.target != null ? `${item.target}%` : "—"} />
        <StatChip label="Daily DD" value={item.dailyDd != null ? `${item.dailyDd}%` : "—"} />
        <StatChip label="Max DD" value={item.maxDd != null ? `${item.maxDd}%` : "—"} />
        <StatChip label="Min days" value={String(item.minDays)} />
        <StatChip label="Max days" value={item.maxDays != null ? String(item.maxDays) : "—"} />
        <StatChip label="Max lot" value={item.maxLotsPerOrder != null ? String(item.maxLotsPerOrder) : "—"} />
        <StatChip label="Max positions" value={item.maxOpenPositions != null ? String(item.maxOpenPositions) : "—"} />
      </div>
      <section className="space-y-2">
        {rules.map(([title, text]) => (
          <details key={title} className="group rounded-xl border border-border/60 bg-card/60 px-4 py-3">
            <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-medium">{title}<ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" /></summary>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{text}</p>
          </details>
        ))}
      </section>
      {item.demo && <p className="mt-6 text-xs text-muted-foreground">All values are illustrative examples — confirm real terms with the provider before any purchase.</p>}
    </div>
  );
}

export default function PropFirmPage({ params }: { params?: { challengeId?: string } }) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const [, navigate] = useLocation();
  // P75 — the unified purchase dialog was retired with the Challenges
  // (marketplace) tab in P77: Custom is the only purchase path.
  const [tab, setTab] = useState<"custom" | "accounts" | "leaderboard">("custom");
  /* P260 — water droplet tab switcher (cloned from the Marketplace): a clear
     droplet flows to the active tab, springy transform-only + micro-wobble
     SVG turbulence on the droplet layer only (text stays sharp). */
  const pfTabRefs = useRef<Record<string, HTMLElement | null>>({ custom: null, accounts: null, leaderboard: null });
  const [pfDrop, setPfDrop] = useState({ x: 0, w: 0 });
  const [pfRipple, setPfRipple] = useState<{ x: number; id: number } | null>(null);
  useEffect(() => {
    const el = pfTabRefs.current[tab];
    if (el) setPfDrop({ x: el.offsetLeft, w: el.offsetWidth });
  }, [tab]);
  const pfWaterFilter = (
    <svg aria-hidden width="0" height="0" style={{ position: "absolute" }}>
      <filter id="water-wobble-pf" x="-20%" y="-20%" width="140%" height="140%">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="1" result="n">
          <animate attributeName="baseFrequency" values="0.9;1.05;0.9" dur="6s" repeatCount="indefinite" />
        </feTurbulence>
        <feDisplacementMap in="SourceGraphic" in2="n" scale="5" />
      </filter>
    </svg>
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // evaluated account ids — evaluate is idempotent but we run it once per mount
  const evaluatedRef = useRef<Set<string>>(new Set());

  // P159B — the catalog is owner-managed and near-static: a 5-minute shared
  // react-query cache replaces a refetch on every mount/remount. Invalidation
  // rides the owner's save handler (PropFirmAdmin → ["pf-types"]), and
  // checkout prices stay safe because the server re-prices every order
  // authoritatively (computePropPriceUsd) regardless of the shown catalog.
  const typesQ = useQuery({
    queryKey: ["pf-types"],
    queryFn: propApi.listChallengeTypes,
    enabled: !!user,
    retry: 1,
    staleTime: 300_000,
    gcTime: 600_000,
    refetchOnWindowFocus: false,
  });
  // P159A — the separate 30s GET ?action=accounts poll is REMOVED: the
  // trading singleton (mounted below) already refreshes the full accounts
  // payload every 10s via the merged heartbeat (and on visibilitychange),
  // so this page reads the same authoritative data with zero extra requests.
  const trading = useTrading();

  const serverTypes: Phase6Type[] = (typesQ.data || []).map((ty) => ({
    id: ty.id, name: ty.name, size: ty.size, target: ty.profitTargetPct,
    dailyDd: ty.dailyLossLimitPct, maxDd: ty.maxDrawdownPct, minDays: ty.minTradingDays,
    maxDays: ty.maxTradingDays, maxLotsPerOrder: ty.maxLotsPerOrder, maxLotsTotal: ty.maxLotsTotal,
    maxOpenPositions: ty.maxOpenPositions, leverage: ty.leverage, description: ty.description,
  }));
  const types = serverTypes.length > 0 ? serverTypes : DEMO_TYPES;
  const isDemo = serverTypes.length === 0;

  const challenges = useMemo(
    () => (trading.accounts || []).filter((a) => a.type === "CHALLENGE"),
    [trading.accounts],
  );

  // auto-evaluate active challenge accounts once per mount — persists
  // PASSED/FAILED transitions even without trading activity
  const challengeIds = challenges.map((a) => a.id).join(",");
  useEffect(() => {
    if (!challengeIds) return;
    for (const id of challengeIds.split(",")) {
      if (evaluatedRef.current.has(id)) continue;
      evaluatedRef.current.add(id);
      tradingApi.evaluate(id).then(() => {
        void refreshTradingAccounts(); // P159A — the store is the single accounts source
      }).catch(() => {});
    }
  }, [challengeIds, queryClient]);

  const selected = challenges.find((a) => a.id === selectedId) || challenges[0] || null;
  const detailsType = params?.challengeId ? types.find((x) => x.id === params!.challengeId) : undefined;

  if (params?.challengeId) {
    return detailsType
      ? <TypeDetails item={detailsType} onBack={() => navigate("/prop-firm")} />
      : <div className="mx-auto max-w-4xl p-8"><p>Challenge not found.</p><Button variant="ghost" onClick={() => navigate("/prop-firm")}><ArrowLeft className="mr-2 h-4 w-4" />Back to Prop Firm</Button></div>;
  }

  const tabs = [
    // P38 — Rankings hidden temporarily (owner request); restore the entry
    // below + the render block when it comes back
    // P77 — the "Challenges" (marketplace) tab was REMOVED: standard
    // 1-Step / 2-Step / Instant purchases are retired, Custom is the only
    // purchase path (the server rejects template orders). "My challenges"
    // keeps monitoring the accounts users already own.
    // Phase 35 — the custom-account builder (raw label: the page chrome is English)
    { id: "custom" as const, label: "Custom" },
    ...(user ? [{ id: "accounts" as const, label: t("pfTabMine") }] : []),
    // P81 §10 — the verified profit leaderboard is back by owner request:
    // server-computed rankings (leaderboardLog), sorted by USD profit.
    { id: "leaderboard" as const, label: t("pfTabRankings") },
  ];

  return (
    <main className="bg-background text-foreground">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="mb-1 flex items-center gap-2 text-xs font-semibold tracking-wider text-primary"><BarChart3 className="h-4 w-4" />PROP TRADING</p>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Prop Firm Hub</h1>
            <p className="mt-1 text-sm text-muted-foreground">Pick a challenge format and start your funded journey.</p>
          </div>
        </div>

        {pfWaterFilter}
        <div
          role="tablist"
          aria-label="Prop Firm sections"
          className="market-water relative mb-5 grid w-full max-w-full grid-cols-3 items-center gap-1 overflow-hidden rounded-full border border-white/25 p-1 shadow-[0_12px_32px_-14px_rgba(0,0,0,0.75)] backdrop-blur-[18px] sm:w-fit sm:grid-flow-col sm:grid-cols-none"
        >
          <span aria-hidden className="market-droplet" style={{ transform: `translateX(${pfDrop.x}px)`, width: pfDrop.w }} />
          {pfRipple && <span key={pfRipple.id} aria-hidden className="market-ripple" style={{ left: pfRipple.x }} onAnimationEnd={() => setPfRipple(null)} />}
          {tabs.map((item) => {
            const active = tab === item.id;
            const Icon = item.id === "custom" ? Target : item.id === "accounts" ? Wallet : Trophy;
            return (
              <button
                key={item.id}
                role="tab"
                data-state={active ? "active" : "inactive"}
                aria-selected={active}
                ref={(el) => { pfTabRefs.current[item.id] = el; }}
                onClick={(e) => {
                  setTab(item.id);
                  const r = (e.currentTarget as HTMLElement).parentElement?.getBoundingClientRect();
                  if (r) setPfRipple({ x: e.clientX - r.left, id: Date.now() });
                }}
                className="relative flex h-9 min-w-0 items-center justify-center gap-1.5 rounded-full px-2 text-[11px] transition-colors sm:px-4 sm:text-sm"
              >
                <Icon className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* P77 — the "Challenges" (marketplace) section is REMOVED. Standard
            challenge formats are retired: users buy prop accounts ONLY through
            the Custom builder (server-side gate unchanged). Existing purchased
            accounts keep their rules/history under "My challenges". */}
        {/* Phase 35 — Create Your Custom Account builder */}
        {tab === "custom" && (
          <CustomAccountBuilder onCreated={(accountId) => { setSelectedId(accountId); setTab("accounts"); }} />
        )}

        {/* P81 §10 — verified profit leaderboard: server-computed from the
            closed-challenge feed (leaderboardLog), never client-submitted.
            Sorted by USD profit ("eng ko'p foyda qilganlar"). */}
        {tab === "leaderboard" && (
          /* P208 (owner) — the P207 flex+min-h wrapper made the Card a flex
             item (shrink-to-fit): it hugged the left, narrowed, and left a
             320px void. A plain centered block directly under the tabs is
             the balanced layout: 950px cap, real horizontal centering,
             natural document flow at every viewport height. */
          <div className="mx-auto w-full max-w-[950px] pb-8">
            <PropLeaderboard t={t} />
          </div>
        )}

        {tab === "accounts" && user && (
          challenges.length === 0 ? (
            <Card className="border-border/60 bg-card/50"><CardContent className="mx-auto max-w-md p-8 text-center sm:p-10">
              <Wallet className="mx-auto mb-3 h-9 w-9 text-primary" />
              <h2 className="text-lg font-semibold">{t("pfNoChallenges")}</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{t("pfNoChallengesHint")}</p>
              <Button className="mt-5 bg-primary text-primary-foreground hover:bg-primary/90" onClick={() => setTab("custom")}>Custom</Button>
            </CardContent></Card>
          ) : (
            <div className="space-y-4">
              {/* account switcher — collapsible groups by account state */}
              <ChallengeSwitcher challenges={challenges} selected={selected} onSelect={setSelectedId} t={t} />
                  {selected && (
                    <div key={selected.id}>
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <h2 className="text-lg font-semibold">{accountDisplayName(selected)}</h2>
                          <StatusBadge account={selected} t={t} />
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {selected.startedAt ? `${t("pfDays")}: ${Math.max(1, Math.ceil((Date.now() - selected.startedAt) / 86_400_000))}${selected.rules?.maxTradingDays ? ` / ${selected.rules.maxTradingDays}` : ""}` : ""}
                        </p>
                      </div>
                      <ChallengeDashboard account={selected} t={t} />
                    </div>
                  )}
                  {/* P116 (owner request) — the GLOBAL payout history + every
                      certificate across ALL accounts, at the very bottom */}
                  <GlobalPayoutHistory t={t} />
            </div>
          )
        )}
      </div>
    </main>
  );
}