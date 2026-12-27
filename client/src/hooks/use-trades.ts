import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ref, get, set, remove, push, runTransaction, query, limitToLast } from "firebase/database";
import { db } from "@/lib/firebase";
import { useAuth } from "./use-auth";
import { z } from "zod";
import { startOfDay, startOfWeek, startOfMonth, startOfYear } from "date-fns";

export const tradeSchema = z.object({
  id: z.string(),
  userId: z.string(),
  assetName: z.string().min(1, "Asset name is required"),
  entryPrice: z.number().positive("Entry price must be positive"),
  exitPrice: z.number().positive("Exit price must be positive"),
  lotSize: z.number().positive("Lot size must be positive"),
  profit: z.number(),
  comment: z.string().optional(),
  type: z.enum(["BUY", "SELL"]).default("BUY"),
  category: z.enum(["FOREX", "CRYPTO"]).default("FOREX"),
  timestamp: z.number(),
  emotion: z.enum(["happy", "neutral", "sad"]).optional(),
  imageBase64: z.string().optional(),
  instrumentSymbol: z.string().optional(),
  instrumentName: z.string().optional(),
  // ---- Replay 2.0 journal integration (§8) — all optional, backward-compatible
  replay: z.boolean().optional(),
  replaySessionId: z.string().optional(),
  exitTime: z.number().optional(),
  slPrice: z.number().nullable().optional(),
  tpPrice: z.number().nullable().optional(),
  riskReward: z.number().nullable().optional(),
  tradingStrategy: z.string().optional(),
  entryReason: z.string().optional(),
  exitReason: z.string().optional(),
  marketStructure: z.string().optional(),
  psychology: z.string().optional(),
  mistakes: z.string().optional(),
  lessons: z.string().optional(),
  // ---- Phase 4 journal: deep review fields (all optional, backward-compatible)
  // ---- Phase 57 unified journal: explicit trade source (prop auto-sync /
  // external broker / manual). Optional for full backward compatibility —
  // legacy rows without a source read as "manual" via tradeSource().
  source: z.enum(["prop", "external", "manual"]).optional(),
  /** external broker name (MT5, cTrader, IC Markets…), ≤60 chars */
  brokerName: z.string().max(60).optional(),
  /** provenance for auto-synced prop trades */
  serverTradeId: z.string().optional(),
  propAccountId: z.string().optional(),
  propAccountLabel: z.string().optional(),
  tags: z.array(z.string()).optional(),
  mistakesList: z.array(z.string()).optional(),
  emotionBefore: z.string().optional(),
  emotionAfter: z.string().optional(),
  rating: z.number().min(1).max(5).optional(),
  screenshots: z.array(z.string()).optional(),
});

export type Trade = z.infer<typeof tradeSchema>;
export type InsertTrade = Omit<Trade, "id" | "userId" | "instrumentSymbol" | "instrumentName"> & {
  instrumentSymbol: string;
  instrumentName: string;
};

/**
 * P197 (owner) — normalize the numeric fields at the READ boundary. The
 * journal read path is raw (no zod), so any row whose profit/prices were
 * persisted as strings (a legacy writer, a copy-pasted import) poisoned the
 * dashboard arithmetic: `acc + trade.profit` silently CONCATENATED, the
 * "Total Net PnL" card stretched into an absurd digit string, and the win
 * rate drifted. Coercing here fixes every consumer at once.
 */
function normalizeTradeRow(key: string, row: any): Trade {
  const num = (v: any, fallback = 0): number => {
    const n = typeof v === "string" ? parseFloat(v) : Number(v);
    return Number.isFinite(n) ? n : fallback;
  };
  return {
    ...row,
    id: key,
    profit: num(row?.profit),
    entryPrice: num(row?.entryPrice),
    exitPrice: num(row?.exitPrice, 0),
    lotSize: num(row?.lotSize),
    slPrice: row?.slPrice == null ? row?.slPrice : num(row.slPrice),
    tpPrice: row?.tpPrice == null ? row?.tpPrice : num(row.tpPrice),
    riskReward: row?.riskReward == null ? row?.riskReward : num(row.riskReward),
    rating: row?.rating == null ? row?.rating : num(row.rating),
    timestamp: num(row?.timestamp, Date.now()),
  };
}

export function useTrades() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["trades", user?.uid],
    queryFn: async () => {
      if (!user) return [];
      const tradesRef = ref(db, `trades/${user.uid}`);
      const snapshot = await get(tradesRef);
      if (!snapshot.exists()) return [];

      const data = snapshot.val();
      const trades: Trade[] = Object.keys(data).map((key) => normalizeTradeRow(key, data[key]));

      return trades.sort((a, b) => b.timestamp - a.timestamp);
    },
    enabled: !!user,
  });
}

/**
 * Phase 30 — bounded trades read for the PUBLIC-PROFILE page. The full
 * `useTrades()` read loads the ENTIRE trades node; for the owner/CEO account
 * that node is huge (months of spawn/test history), the read times out and
 * the page lands on "Could not load this public profile". The profile
 * snapshot needs at most ~1200 recent trades (statistics + visible history),
 * so this variant reads `limitToLast(1200)` — same data shape, a fraction of
 * the payload. The full hook stays untouched for the trading pages.
 */
export function useTradesForProfile() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["tradesForProfile", user?.uid],
    queryFn: async () => {
      if (!user) return [];
      const tradesRef = query(ref(db, `trades/${user.uid}`), limitToLast(1200));
      const snapshot = await get(tradesRef);
      if (!snapshot.exists()) return [];
      const data = snapshot.val();
      const trades: Trade[] = Object.keys(data).map((key) => normalizeTradeRow(key, data[key]));
      return trades.sort((a, b) => b.timestamp - a.timestamp);
    },
    enabled: !!user,
  });
}

async function updateSiteStats(winDelta: number, totalDelta: number) {
  try {
    const statsRef = ref(db, "siteStats");
    await runTransaction(statsRef, (current) => {
      const s = current || { totalTrades: 0, wins: 0 };
      return {
        totalTrades: Math.max(0, (s.totalTrades || 0) + totalDelta),
        wins: Math.max(0, (s.wins || 0) + winDelta),
      };
    });
  } catch {
    // Firebase rules may not allow this — silently ignore
  }
}

export function useAddTrade() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (tradeData: InsertTrade) => {
      if (!user) throw new Error("Not authenticated");

      if (!tradeData.instrumentSymbol.trim() || !tradeData.instrumentName.trim()) {
        throw new Error("Please select a supported instrument");
      }

      const tradesRef = ref(db, `trades/${user.uid}`);
      const newTradeRef = push(tradesRef);

      const newTrade = { ...tradeData, userId: user.uid };
      await set(newTradeRef, newTrade);

      // Update community stats
      await updateSiteStats(tradeData.profit > 0 ? 1 : 0, 1);

      return { id: newTradeRef.key, ...newTrade };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["trades", user?.uid] });
      queryClient.invalidateQueries({ queryKey: ["siteStats"] });
    },
  });
}

export function useDeleteTrade() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ tradeId, profit }: { tradeId: string; profit: number }) => {
      if (!user) throw new Error("Not authenticated");
      const tradeRef = ref(db, `trades/${user.uid}/${tradeId}`);
      await remove(tradeRef);

      // Update community stats
      await updateSiteStats(profit > 0 ? -1 : 0, -1);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["trades", user?.uid] });
      queryClient.invalidateQueries({ queryKey: ["siteStats"] });
    },
  });
}

export type StatsPeriod = "allTime" | "yearly" | "monthly" | "weekly" | "daily";

export function useGlobalStats(period: StatsPeriod = "allTime") {
  // P265 — the aggregate now comes from the cached server endpoint
  // (/api/trading?action=site-stats) instead of every visitor reading the
  // WHOLE siteStats/users node — one RTDB read per minute per instance
  // instead of one per page view. Period breakdown stays client-side only
  // where the user's own stats are involved.
  return useQuery({
    queryKey: ["siteStats", period],
    queryFn: async () => {
      const empty = { totalTrades: 0, wins: 0, losses: 0, winRate: "0.0", totalUsers: 0, netPnl: 0 };
      try {
        if (period !== "allTime") {
          // per-period view keeps the original (own-user scoped) computation
          const r = ref(db, "siteStats/users");
          const snap = await get(r);
          if (!snap.exists()) return empty;
          const allUsers = snap.val() as Record<string, Record<string, { totalTrades: number; wins: number; pnl?: number }>>;
          let totalTrades = 0;
          let wins = 0;
          let netPnl = 0;
          let totalUsers = 0;
          for (const userStats of Object.values(allUsers)) {
            const p = (userStats as any)[period] as { totalTrades: number; wins: number; pnl?: number } | undefined;
            if (!p) continue;
            totalTrades += p.totalTrades || 0;
            wins += p.wins || 0;
            netPnl += p.pnl || 0;
            if ((p.totalTrades || 0) > 0) totalUsers += 1;
          }
          return {
            totalTrades, wins, netPnl,
            losses: totalTrades - wins,
            winRate: totalTrades > 0 ? ((wins / totalTrades) * 100).toFixed(1) : "0.0",
            totalUsers,
          };
        }
        const r = await fetch("/api/trading?action=site-stats", { cache: "no-store" });
        const d = await r.json();
        if (!d?.ok) return empty;
        return {
          totalTrades: d.totalTrades || 0,
          wins: d.wins || 0,
          losses: (d.totalTrades || 0) - (d.wins || 0),
          winRate: String(d.winRate ?? "0.0"),
          totalUsers: d.totalUsers || 0,
          netPnl: d.netPnl || 0,
        };
      } catch {
        return empty;
      }
    },
    staleTime: 120_000,
    refetchInterval: 20000,
  });
}

export function useSyncUserStats(trades: Trade[] | undefined) {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      if (!user || trades === undefined) return;
      const now = new Date();
      const calc = (list: Trade[]) => ({
        totalTrades: list.length,
        wins: list.filter(t => t.profit > 0).length,
        // P265 — real realized PNL rides the aggregate so the platform Net
        // PNL statistic is a genuine sum of users' own trade results
        pnl: list.reduce((acc, t) => acc + (Number(t.profit) || 0), 0),
      });
      const stats = {
        allTime: calc(trades),
        yearly:  calc(trades.filter(t => new Date(t.timestamp) >= startOfYear(now))),
        monthly: calc(trades.filter(t => new Date(t.timestamp) >= startOfMonth(now))),
        weekly:  calc(trades.filter(t => new Date(t.timestamp) >= startOfWeek(now, { weekStartsOn: 1 }))),
        daily:   calc(trades.filter(t => new Date(t.timestamp) >= startOfDay(now))),
      };
      const r = ref(db, `siteStats/users/${user.uid}`);
      await set(r, stats);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["siteStats"] });
    },
  });
}

export function useDayScreenshot(dateStr: string) {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const screenshotQuery = useQuery({
    queryKey: ["screenshot", user?.uid, dateStr],
    queryFn: async () => {
      if (!user || !dateStr) return null;
      const r = ref(db, `screenshots/${user.uid}/${dateStr}`);
      const snap = await get(r);
      return snap.exists() ? (snap.val().imageBase64 as string) : null;
    },
    enabled: !!user && !!dateStr,
    retry: 1,
  });

  const saveScreenshot = useMutation({
    mutationFn: async (imageBase64: string) => {
      if (!user) throw new Error("Not authenticated");
      const r = ref(db, `screenshots/${user.uid}/${dateStr}`);
      await set(r, { imageBase64, updatedAt: Date.now() });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["screenshot", user?.uid, dateStr] });
    },
  });

  const deleteScreenshot = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Not authenticated");
      const r = ref(db, `screenshots/${user.uid}/${dateStr}`);
      await remove(r);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["screenshot", user?.uid, dateStr] });
    },
  });

  return { screenshotQuery, saveScreenshot, deleteScreenshot };
}
