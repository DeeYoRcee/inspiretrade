/**
 * Prop-firm leaderboard — verified rankings computed SERVER-SIDE from the
 * immutable trade ledger. Only public, aggregate fields are ever exposed:
 * display name, profit %, net USD, win rate, trade count, challenge size and
 * status. Account balances, uids and positions stay private.
 *
 * Periods: daily = current UTC day, weekly = last 7 days, monthly = last 30
 * days, all = the whole challenge. Admin can disable public rankings via
 * settings/leaderboard.enabled (see admin.ts).
 */
import { firestore, rtdb } from "../lib/firebase";
import * as adminStore from "./admin";

export type LeaderboardPeriod = "daily" | "weekly" | "monthly" | "all";

export interface LeaderboardRow {
  rank: number;
  name: string;
  profitPct: number;
  profitUsd: number;
  winRate: number | null;
  trades: number;
  status: string;
  size: number;
  challengeName: string | null;
}

const PERIOD_MS: Record<LeaderboardPeriod, number> = {
  daily: 86_400_000,
  weekly: 7 * 86_400_000,
  monthly: 30 * 86_400_000,
  all: 0,
};

function periodStart(period: LeaderboardPeriod): number {
  if (period === "daily") {
    const d = new Date();
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  }
  if (period === "weekly") return Date.now() - PERIOD_MS.weekly;
  if (period === "monthly") return Date.now() - PERIOD_MS.monthly;
  return 0;
}

export function isPeriod(v: unknown): v is LeaderboardPeriod {
  return v === "daily" || v === "weekly" || v === "monthly" || v === "all";
}

/** @username map (username → uid), inverted for display names. */
async function traderNames(): Promise<Record<string, string>> {
  try {
    const snap = await rtdb().ref("usernames").once("value");
    const map = (snap.val() || {}) as Record<string, string>;
    const out: Record<string, string> = {};
    for (const [name, uid] of Object.entries(map)) if (typeof uid === "string") out[uid] = name;
    return out;
  } catch {
    return {};
  }
}

// ---- P115-CPU §5 — bounded display cache ------------------------------------
// getLeaderboard runs a 2,000-row Firestore query + per-trader account-doc
// reads + a FULL usernames read per call, and the client refetches every 60s.
// The board is DISPLAY data (never trading/balance/reward state), so a 45s
// per-period cache collapses concurrent tab/user polls into one computation
// per instance per window. Ranking math, tie-breaking and privacy filtering
// are untouched — the cached object is the exact result of the same code.
const LEADERBOARD_TTL_MS = 45_000;
const leaderboardCache = new Map<string, { at: number; result: { enabled: boolean; period: LeaderboardPeriod; rows: LeaderboardRow[] } }>();

// The 90-day prune previously ran on EVERY user request (a second Firestore
// query + batch delete per view). It now runs at most once per 10 minutes
// per instance — deletions stay identical, only the cadence is bounded.
const LEADERBOARD_PRUNE_INTERVAL_MS = 10 * 60_000;
let lastLeaderboardPruneAt = 0;

interface Acc {
  uid: string;
  startingBalance: number;
  status: string;
  challengeName: string | null;
  net: number;
  trades: number;
  wins: number;
}

export async function getLeaderboard(period: LeaderboardPeriod): Promise<{ enabled: boolean; period: LeaderboardPeriod; rows: LeaderboardRow[] }> {
  // P115-CPU §5 — bounded display cache (45s): collapses the client's 60s
  // polls across tabs/users into one computation per instance per window.
  const cached = leaderboardCache.get(period);
  if (cached && Date.now() - cached.at < LEADERBOARD_TTL_MS) return cached.result;

  const enabled = await adminStore.getLeaderboardEnabled();
  if (!enabled) return { enabled: false, period, rows: [] };

  const start = periodStart(period);
  // leaderboardLog is a TOP-LEVEL feed written on every challenge close —
  // top-level single-field indexes are automatic, so the `at` range query
  // needs no manual index (the trades collection-group scope does).
  const snap = await firestore()
    .collection("leaderboardLog")
    .where("at", ">=", start)
    .limit(2000)
    .get();

  // P82 §4 — group by TRADER, not by account: the owner wants one row per
  // user with the profit AND loss of every prop account they run summed
  // together (the reported bug: one user appeared once per account with
  // disjoint numbers). Account docs are still fetched to keep only real
  // CHALLENGE accounts and to carry the balance for the % math.
  const byTrader = new Map<string, { net: number; trades: number; wins: number; aids: string[] }>();
  for (const doc of snap.docs) {
    const e = doc.data() || {};
    const uid = String(e.uid || "");
    const aid = String(e.aid || "");
    if (!uid || !aid) continue;
    const net = Number(e.net) || 0;
    const cur = byTrader.get(uid) || { net: 0, trades: 0, wins: 0, aids: [] };
    cur.net += net;
    cur.trades += 1;
    if (net > 0) cur.wins += 1;
    if (!cur.aids.includes(aid)) cur.aids.push(aid);
    byTrader.set(uid, cur);
  }

  const entries = [...byTrader.entries()];
  const db = firestore();
  const accSnaps = await Promise.all(
    entries.map(([uid, agg]) => Promise.all(agg.aids.map((aid) => db.collection("users").doc(uid).collection("accounts").doc(aid).get().then((s: any) => s.data() || {})))),
  );
  const accounts: Acc[] = [];
  for (let i = 0; i < entries.length; i++) {
    const [uid, agg] = entries[i];
    let startingBalance = 0;
    let challengeName: string | null = null;
    let active = 0;
    for (const data of accSnaps[i]) {
      if (data.type !== "CHALLENGE") continue;
      startingBalance += Number(data.startingBalance) || 0;
      if (data.challengeName) challengeName = String(data.challengeName);
      if (data.status === "active") active += 1;
    }
    if (startingBalance <= 0) continue; // no real challenge accounts → skip
    accounts.push({
      uid,
      startingBalance,
      status: active > 0 ? "active" : "closed",
      challengeName,
      net: Math.round(agg.net * 100) / 100,
      trades: agg.trades,
      wins: agg.wins,
    });
  }

  // opportunistic prune — the feed keeps 90 days of history.
  // P115-CPU §5 — throttled to once per 10 minutes per instance (it ran on
  // every user request before). Same query, same batch-delete semantics; a
  // leaderboard request no longer pays for maintenance it did not ask for.
  const nowMs = Date.now();
  if (nowMs - lastLeaderboardPruneAt > LEADERBOARD_PRUNE_INTERVAL_MS) {
    lastLeaderboardPruneAt = nowMs;
    const old = await firestore().collection("leaderboardLog").where("at", "<", nowMs - 90 * 86_400_000).limit(500).get();
    if (!old.empty) {
      const batch = firestore().batch();
      for (const d of old.docs) batch.delete(d.ref);
      await batch.commit();
    }
  }

  const names = await traderNames();
  const ranked = accounts
    .filter((a) => a.startingBalance > 0)
    .map((a) => ({
      name: names[a.uid] ? `@${names[a.uid]}` : "Trader",
      profitPct: Math.round((a.net / a.startingBalance) * 10000) / 100,
      profitUsd: a.net,
      winRate: a.trades > 0 ? Math.round((a.wins / a.trades) * 1000) / 10 : null,
      trades: a.trades,
      status: a.status,
      size: a.startingBalance,
      challengeName: a.challengeName,
    }))
    .sort((x, y) => y.profitPct - x.profitPct || y.profitUsd - x.profitUsd)
    .slice(0, 50);

  // public rows only — no uids, no balances, no positions leave the server
  const rows: LeaderboardRow[] = ranked.map((r, i) => ({ rank: i + 1, ...r }));

  const result = { enabled: true, period, rows };
  leaderboardCache.set(period, { at: Date.now(), result });
  return result;
}
