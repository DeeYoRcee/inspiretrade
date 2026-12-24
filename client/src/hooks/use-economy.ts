import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ref, get } from "firebase/database";
import { db } from "@/lib/firebase";
import { useAuth } from "./use-auth";
import { ALL_FRAGMENTS } from "@shared/fragments";

export interface Economy {
  coins: number;
  /** Inspire Case count (5k$ fragments) — legacy field name kept for RTDB compat */
  cases: number;
  /** Gold Case count (10k$ fragments) — the Day-7 streak reward */
  goldCases: number;
  /** owner-made custom case counts — economy/<uid>/customCases/<caseId> */
  customCases?: Record<string, number>;
  /** Trading Case count (25k$ fragments) — the Day-7 VIP streak reward (Phase 32) */
  tradingCases?: number;
  /** P78 — server-authoritative XP (level titles, frames, rewards read it) */
  xp?: number;
  streak: number;
  lastClaimDate?: string;
  totalClaimed?: number;
  /** Phase 32: the separate VIP 7-day reward track (days 1-6 gold, 7 trading) */
  vipStreak?: number;
  vipLastClaimDate?: string;
}

export const EMPTY_ECONOMY: Economy = { coins: 0, cases: 0, goldCases: 0, streak: 0, totalClaimed: 0 };

/* P231 (owner) — INSTANT BALANCE PAINT: on site entry the INSP capsule used
 * to render NOTHING until the economy RTDB get resolved (Navbar hid the chip
 * while the query was in flight), so the balance appeared only seconds after
 * landing. The last fetched economy for this uid is cached in localStorage
 * (validated, 7-day TTL) and fed to the query as initialData: the balance
 * paints on the FIRST render once the uid is known — dimmed in the Navbar
 * while the live get is in flight, then the authoritative value swaps in.
 * Strictly a read cache for display fields (coins/xp/streak): every write
 * path stays server-authoritative and a uid change never crosses entries. */
const ECON_CACHE_KEY = "it-economy-cache-v2";
const ECON_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function readEconCache(uid?: string): Economy | undefined {
  if (!uid || typeof localStorage === "undefined") return undefined;
  try {
    const raw = localStorage.getItem(ECON_CACHE_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as {
      uid?: string; at?: number; coins?: unknown; xp?: unknown; streak?: unknown;
      lastClaimDate?: unknown; vipLastClaimDate?: unknown; vipStreak?: unknown;
    };
    if (parsed.uid !== uid || !parsed.at || Date.now() - parsed.at > ECON_CACHE_TTL_MS) return undefined;
    if (typeof parsed.coins !== "number" || !Number.isFinite(parsed.coins) || parsed.coins < 0) return undefined;
    const cached: Economy = { ...EMPTY_ECONOMY, coins: parsed.coins };
    if (typeof parsed.xp === "number" && parsed.xp >= 0) cached.xp = parsed.xp;
    if (typeof parsed.streak === "number" && parsed.streak >= 0) cached.streak = parsed.streak;
    // P231b (owner bug report) — claim-eligibility fields ride the cache too:
    // a seed WITHOUT lastClaimDate made every page entry look unclaimed, the
    // DailyRewardDialog auto-opened and the claim answered already:true — the
    // user saw the reward "given again" on every visit. The v2 key also
    // discards old v1 entries that lack these fields.
    if (typeof parsed.lastClaimDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.lastClaimDate)) cached.lastClaimDate = parsed.lastClaimDate;
    if (typeof parsed.vipLastClaimDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.vipLastClaimDate)) cached.vipLastClaimDate = parsed.vipLastClaimDate;
    if (typeof parsed.vipStreak === "number" && parsed.vipStreak >= 0) cached.vipStreak = parsed.vipStreak;
    return cached;
  } catch { return undefined; }
}

function writeEconCache(uid: string, economy: Economy): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(ECON_CACHE_KEY, JSON.stringify({
      uid, at: Date.now(), coins: economy.coins, xp: economy.xp ?? 0, streak: economy.streak,
      lastClaimDate: economy.lastClaimDate ?? null,
      vipLastClaimDate: economy.vipLastClaimDate ?? null,
      vipStreak: economy.vipStreak ?? 0,
    }));
  } catch { /* private mode / quota — the cache is strictly optional */ }
}

export function useEconomy() {
  const { user } = useAuth();
  const cachedEconomy = useMemo(() => readEconCache(user?.uid), [user?.uid]);
  return useQuery({
    queryKey: ["economy", user?.uid],
    queryFn: async (): Promise<Economy> => {
      if (!user) return EMPTY_ECONOMY;
      const snap = await get(ref(db, `economy/${user.uid}`));
      const value = snap.exists() ? ({ ...EMPTY_ECONOMY, ...snap.val() } as Economy) : EMPTY_ECONOMY;
      writeEconCache(user.uid, value); // coins 0 for a missing doc is still the truth
      return value;
    },
    enabled: !!user,
    initialData: cachedEconomy,
  });
}

/** Record<fragmentId, owned count> — only counts > 0 are meaningful. */
export type Inventory = Record<string, number>;
export const EMPTY_INVENTORY: Inventory = {};

export function useInventory() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["inventory", user?.uid],
    queryFn: async (): Promise<Inventory> => {
      if (!user) return EMPTY_INVENTORY;
      const snap = await get(ref(db, `inventory/${user.uid}`));
      if (!snap.exists()) return EMPTY_INVENTORY;
      const data = snap.val() as Record<string, { count?: number }>;
      const inventory: Inventory = {};
      for (const fragment of ALL_FRAGMENTS) {
        inventory[fragment.id] = data[fragment.id]?.count || 0;
      }
      return inventory;
    },
    enabled: !!user,
  });
}

/** One owner-made custom case definition from economyConfig/cases. */
export interface CustomCaseDef {
  caseId: string;
  name: string;
  fragments: { id: string; weight: number }[];
  createdAt?: number;
  createdBy?: string;
}

/** The owner's custom case definitions (read-only to all signed-in users). */
export function useCustomCases() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["caseDefs", user?.uid],
    queryFn: async (): Promise<CustomCaseDef[]> => {
      if (!user) return [];
      const snap = await get(ref(db, "economyConfig/cases"));
      if (!snap.exists()) return [];
      const data = snap.val() as Record<string, any>;
      return Object.entries(data)
        .map(([caseId, def]) => ({ caseId, ...def }) as CustomCaseDef)
        .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    },
    enabled: !!user,
  });
}

export interface Claim {
  id: string;
  createdAt: number;
  reference: string;
  status: "pending" | "completed";
  /** which fragment set built this claim: inspire = $5k account, gold = $10k */
  set?: "inspire" | "gold";
  accountSize?: number;
}

export function useClaims() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["claims", user?.uid],
    queryFn: async (): Promise<Claim[]> => {
      if (!user) return [];
      const snap = await get(ref(db, `claims/${user.uid}`));
      if (!snap.exists()) return [];
      const data = snap.val() as Record<string, any>;
      return Object.entries(data)
        .map(([id, claim]) => ({ ...claim, id }))
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    },
    enabled: !!user,
  });
}

export function useEconomyInvalidator() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: ["economy"] });
    queryClient.invalidateQueries({ queryKey: ["inventory"] });
    queryClient.invalidateQueries({ queryKey: ["claims"] });
    // P96 (owner report): "Nice!" felt like a full app reload — the close
    // path invalidated ["market"] (every live quote refetches = visible
    // flash) and ["caseDefs"] (static definitions, never change on a claim).
    // Neither is affected by a claim/open — market data refreshes on its own
    // poll cadence, so the storm came purely from these two. Removed. The
    // claim state itself arrives in the claim/open response (P75), so the
    // remaining three families update the numbers without the flash.
  };
}

/** YYYY-MM-DD in Asia/Tashkent — must match the server's daily boundary. */
export function todayTashkent(): string {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Tashkent" });
}
