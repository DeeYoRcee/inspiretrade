/**
 * P329 — Owner Panel user-activity server surface (live-activity +
 * platform-analytics). ZERO Firestore: the only inputs are
 *   1. Firebase Auth metadata via listUsers behind a shared 10-minute
 *      snapshot cache (registration cohorts + suspensions), and
 *   2. RTDB `presence/{uid}` + `activityDays/{YYYY-MM-DD}/{uid}` +
 *      `activityMeta/firstActivityKey` — one self-written node per uid per
 *      day from the client beacon.
 *
 * Every metric is a server-side count of those nodes; nothing client-derived
 * is ever trusted as a number. Response caches: live 90s / analytics 600s;
 * `?fresh=1` (wired to the manual refresh buttons) forces a full recompute.
 * Cache age is returned in every response. The aggregation math lives in the
 * dependency-free ./activity-core (unit-tested directly).
 *
 * Orphaned presence rows (dead sockets whose onDisconnect never fired) are
 * opportunistically removed after the 24h TTL, ≤ 200 per sweep.
 */
import * as adminNamespace from "firebase-admin";
const adminPkg: any = (adminNamespace as any).default ?? adminNamespace;
import { rtdb, type AuthedUser } from "../lib/firebase";
import { assertRole } from "./platform-guard";
import { maskEmail, type AdminRole } from "../../../shared/roles";
import {
  addDays, cohortRetention, countByFeature, featureExtremes, featureUsage,
  isWindowCovered, newVsReturning, recentRows, registrationBuckets,
  rowsFromNodeMap, trackedDayTrend, unionUids, utcDayKey,
  type PresenceRow,
} from "./activity-core";

// §3.1/§3.2 thresholds (each pinned by the architecture test)
export const ONLINE_STALE_MS = 120_000; // presence rows older than this render offline
export const PRESENCE_TTL_MS = 24 * 60 * 60_000; // orphan sweep TTL
export const PRESENCE_SWEEP_MAX = 200; // ≤ 200 removals per sweep
export const AUTH_USERS_CACHE_TTL_MS = 600_000; // shared Auth snapshot: 10 minutes
export const LIVE_CACHE_TTL_MS = 90_000; // inside the 60–120s brief window
export const ANALYTICS_CACHE_TTL_MS = 600_000; // inside the 5–15 min window
export const MAX_RECENT_ROWS = 20;

/** Graceful RTDB read: a hiccup yields null (honest empty state), never a 500. */
async function nodeVal(path: string): Promise<any> {
  try {
    return (await rtdb().ref(path).once("value")).val();
  } catch {
    return null;
  }
}

// --- shared Auth snapshot ---------------------------------------------------

interface AuthSnapshot {
  at: number;
  users: any[];
}
let authSnapshot: AuthSnapshot | null = null;

/** Shared listUsers snapshot (≤ 3,000 users) reused by BOTH handlers. */
export async function fetchAuthUsersCached(): Promise<any[]> {
  if (authSnapshot && Date.now() - authSnapshot.at < AUTH_USERS_CACHE_TTL_MS) {
    return authSnapshot.users;
  }
  const out: any[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 3 && out.length < 3000; page++) {
    const res = await adminPkg.auth().listUsers(1000, pageToken);
    out.push(...res.users);
    pageToken = res.pageToken;
    if (!pageToken) break;
  }
  authSnapshot = { at: Date.now(), users: out };
  return out;
}

// --- presence TTL cleanup ---------------------------------------------------

/** Opportunistic sweep of orphaned presence rows (24h TTL, ≤ 200 per sweep). */
export async function sweepStalePresence(
  presence: Record<string, any> | null | undefined,
  now: number,
): Promise<void> {
  if (!presence || typeof presence !== "object") return;
  const stale: string[] = [];
  for (const [uid, row] of Object.entries(presence)) {
    const at = Number(row?.at) || 0;
    if (at <= 0 || now - at >= PRESENCE_TTL_MS) stale.push(uid);
  }
  const slice = stale.slice(0, PRESENCE_SWEEP_MAX);
  if (slice.length === 0) return;
  const patch: Record<string, null> = {};
  for (const uid of slice) patch[uid] = null;
  try {
    await rtdb().ref("presence").update(patch);
  } catch {
    // cleanup is best-effort; rows simply linger until the next sweep
  }
}

// --- tracking-start marker (server-only writable via the admin SDK) ---------

/**
 * `activityMeta/firstActivityKey` pins the first UTC day real data exists.
 * Written exactly once, only when actual rows are observed — never fabricated.
 */
export async function ensureTrackingStart(
  today: string,
  hasActivity: boolean,
  known: string | null,
): Promise<string | null> {
  if (known) return known;
  if (!hasActivity) return null;
  try {
    await rtdb().ref("activityMeta/firstActivityKey").set(today);
  } catch {
    return null;
  }
  return today;
}

// --- shared response caches --------------------------------------------------

interface CacheEntry {
  at: number;
  data: any;
}
let liveCache: CacheEntry | null = null;
let analyticsCache: CacheEntry | null = null;

function cacheHit(entry: CacheEntry | null, ttlMs: number, wantsFresh: boolean): any | null {
  if (wantsFresh || !entry) return null;
  const age = Date.now() - entry.at;
  if (age >= ttlMs) return null;
  return { ...entry.data, cacheAgeSec: Math.round(age / 1000), cached: true };
}

function wantsFresh(body: any): boolean {
  return body?.fresh === 1 || String(body?.fresh ?? "") === "1" || String(body?.fresh ?? "").toLowerCase() === "true";
}

function stamp(entry: CacheEntry, data: any) {
  return { ...data, cacheAgeSec: Math.round((Date.now() - entry.at) / 1000), cached: false };
}

function registrationTsMap(users: any[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const u of users) out[u.uid] = new Date(u.metadata?.creationTime || 0).getTime() || 0;
  return out;
}

// ---------------------------------------------------------------------------
// GET ?action=live-activity  (role gate: monitor.read)
// ---------------------------------------------------------------------------

export async function liveActivity(_admin: AuthedUser, role: AdminRole, body: any) {
  assertRole(role, "monitor.read");
  const fresh = wantsFresh(body);
  const hit = cacheHit(liveCache, LIVE_CACHE_TTL_MS, fresh);
  if (hit) return hit;

  const now = Date.now();
  const today = utcDayKey(now);
  const [presenceRaw, todayRaw, metaRaw] = await Promise.all([
    nodeVal("presence"),
    nodeVal(`activityDays/${today}`),
    nodeVal("activityMeta/firstActivityKey"),
  ]);
  const presence = rowsFromNodeMap(presenceRaw, now, ONLINE_STALE_MS);
  await sweepStalePresence(presenceRaw, now);

  const online = presence.filter((r) => r.online);
  const onlineByFeature = countByFeature(online);
  const todayRows = rowsFromNodeMap(todayRaw, now, ONLINE_STALE_MS).map(
    ({ uid, f, at }) => ({ uid, f, at }),
  );
  const dauUids = unionUids([todayRaw, {}]);
  for (const r of online) dauUids.add(r.uid);

  const users = await fetchAuthUsersCached();
  const split = newVsReturning(dauUids, registrationTsMap(users), now);

  const emailByUid = new Map<string, string>();
  const nameByUid = new Map<string, string>();
  for (const u of users) {
    if (u.email) emailByUid.set(u.uid, String(u.email));
    if (u.displayName) nameByUid.set(u.uid, String(u.displayName));
  }
  const mask = role === "analyst";
  const recent = recentRows(presence, todayRows, MAX_RECENT_ROWS).map((r: PresenceRow) => ({
    uid: r.uid,
    email: mask ? maskEmail(emailByUid.get(r.uid) ?? null) : emailByUid.get(r.uid) ?? null,
    name: nameByUid.get(r.uid) ?? null,
    feature: r.f,
    at: r.at,
    online: r.online,
  }));

  const hasActivity = presence.length > 0 || todayRows.length > 0;
  const trackingSince = await ensureTrackingStart(
    today,
    hasActivity,
    typeof metaRaw === "string" ? metaRaw : null,
  );

  const data = {
    onlineCount: online.length,
    dau: dauUids.size,
    newToday: split.newToday,
    returningToday: split.returningToday,
    onlineByFeature,
    recent,
    trackingSince,
  };
  liveCache = { at: Date.now(), data };
  return stamp(liveCache, data);
}

// ---------------------------------------------------------------------------
// GET ?action=platform-analytics  (role gate: analytics.read)
// ---------------------------------------------------------------------------

/** Day-node lookback: 31 UTC days (today-30 … today). Covers D1/D7 fully and
 *  D30's newest eligible cohort; deeper history is honestly "insufficient"
 *  rather than read-fabricated (bounded, disclosed read budget: 31 nodes). */
const ANALYTICS_LOOKBACK_DAYS = 30;

export async function platformAnalytics(_admin: AuthedUser, role: AdminRole, body: any) {
  assertRole(role, "analytics.read");
  const fresh = wantsFresh(body);
  const hit = cacheHit(analyticsCache, ANALYTICS_CACHE_TTL_MS, fresh);
  if (hit) return hit;

  const now = Date.now();
  const today = utcDayKey(now);
  const days: string[] = [];
  for (let i = ANALYTICS_LOOKBACK_DAYS; i >= 0; i--) days.push(addDays(today, -i));
  const [dayVals, metaRaw] = await Promise.all([
    Promise.all(days.map((d) => nodeVal(`activityDays/${d}`))),
    nodeVal("activityMeta/firstActivityKey"),
  ]);
  const setFor = new Map<string, Record<string, any> | null>();
  days.forEach((d, i) => setFor.set(d, (dayVals[i] && typeof dayVals[i] === "object" ? dayVals[i] : null)));
  const daySetFor = (d: string) => setFor.get(d) ?? null;

  const trackingSince = typeof metaRaw === "string" ? metaRaw : null;
  const users = await fetchAuthUsersCached();

  const dauSet = unionUids([daySetFor(today)]);
  const wauSet = unionUids(days.slice(-7).map(daySetFor));
  const mauSet = unionUids(days.map(daySetFor));

  const registrations = registrationBuckets(
    users.map((u: any) => new Date(u.metadata?.creationTime || 0).getTime() || 0),
    now,
  );

  const dist = featureUsage(days.map(daySetFor));
  const extremes = featureExtremes(dist);

  const data = {
    users: {
      total: users.length,
      suspended: users.filter((u: any) => u.disabled).length,
    },
    dau: { count: dauSet.size, windowCovered: isWindowCovered(trackingSince, today, 1) },
    wau: { count: wauSet.size, windowCovered: isWindowCovered(trackingSince, today, 7) },
    mau: { count: mauSet.size, windowCovered: isWindowCovered(trackingSince, today, 30) },
    registrations,
    dauTrend: trackedDayTrend(daySetFor, trackingSince, today, 30),
    features: {
      distribution: dist,
      mostUsed: extremes.mostUsed,
      leastUsed: extremes.leastUsed,
      windowCovered: isWindowCovered(trackingSince, today, 30),
    },
    retention: {
      d1: cohortRetention(daySetFor, trackingSince, today, 1),
      d7: cohortRetention(daySetFor, trackingSince, today, 7),
      d30: cohortRetention(daySetFor, trackingSince, today, 30),
    },
    trackingSince,
  };
  void ensureTrackingStart(today, dauSet.size > 0, trackingSince);
  analyticsCache = { at: Date.now(), data };
  return stamp(analyticsCache, data);
}
