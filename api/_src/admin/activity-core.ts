/**
 * P329 — Owner Panel user-activity core: PURE, dependency-free aggregation
 * math. This module has ZERO imports by design — the structural test in
 * tests/p329-activity-architecture.test.ts asserts it, so every piece of
 * activity BI (taxonomy, UTC day math, distinct-count union semantics,
 * honest-window coverage, cohort retention, registration/usage buckets) is
 * unit-testable without any Firebase dependency.
 *
 * Clients never submit counters: every metric below is computed server-side
 * from raw {uid → {f, at}} node maps (one node per uid per day), so a
 * malicious client can at most mislabel its OWN presence feature — it can
 * never inflate counts.
 */

export type ActivityFeature =
  | "journal"
  | "terminal"
  | "prop"
  | "rewards"
  | "market"
  | "news"
  | "other";

/** Strict server-side whitelist (§3.1) — anything unknown collapses into "other". */
export const ACTIVITY_FEATURES: ActivityFeature[] = [
  "journal",
  "terminal",
  "prop",
  "rewards",
  "market",
  "news",
  "other",
];

/** Client-submitted feature labels are hard-capped before normalization. */
export const FEATURE_MAX_LEN = 20;

export function normalizeFeature(raw: unknown): ActivityFeature {
  const s = String(typeof raw === "string" ? raw : "")
    .trim()
    .toLowerCase()
    .slice(0, FEATURE_MAX_LEN);
  return (ACTIVITY_FEATURES as string[]).includes(s) ? (s as ActivityFeature) : "other";
}

// ---------------------------------------------------------------------------
// UTC day math (activityDays keys are UTC calendar days)
// ---------------------------------------------------------------------------

/** UTC calendar-day key (YYYY-MM-DD) for an epoch-ms timestamp. */
export function utcDayKey(ts: number): string {
  return new Date(ts).toISOString().slice(0, 10);
}

/** Epoch-ms of the UTC midnight that starts `dayKey`. */
export function dayStartTs(dayKey: string): number {
  return new Date(`${dayKey}T00:00:00.000Z`).getTime();
}

export function addDays(dayKey: string, n: number): string {
  return new Date(dayStartTs(dayKey) + n * 86_400_000).toISOString().slice(0, 10);
}

/** Whole UTC days from `fromDay` to `toDay` (positive when toDay is later). */
export function daysBetween(fromDay: string, toDay: string): number {
  return Math.round((dayStartTs(toDay) - dayStartTs(fromDay)) / 86_400_000);
}

// ---------------------------------------------------------------------------
// Node maps → rows
// ---------------------------------------------------------------------------

export interface ActivityRow {
  uid: string;
  f: ActivityFeature;
  at: number;
}

export interface PresenceRow extends ActivityRow {
  /** freshness flag computed by the caller (online within the staleness window) */
  online: boolean;
}

/**
 * Collapse a {uid → {f, at}} RTDB node map into normalized rows. Repeated
 * writes from multiple tabs collapse BY CONSTRUCTION (one node per uid), so
 * the map is already the deduplicated truth — this only normalizes it.
 */
export function rowsFromNodeMap(
  node: Record<string, any> | null | undefined,
  now: number = Date.now(),
  staleMs: number = 120_000,
): PresenceRow[] {
  const out: PresenceRow[] = [];
  if (!node || typeof node !== "object") return out;
  for (const [uid, row] of Object.entries(node)) {
    if (!row || typeof row !== "object") continue;
    const at = Number((row as any).at) || 0;
    out.push({
      uid,
      f: normalizeFeature((row as any).f),
      at,
      online: at > 0 && now - at >= 0 && now - at < staleMs,
    });
  }
  return out;
}

/** Distinct uids across many raw day/presence node maps (union semantics). */
export function unionUids(sets: (Record<string, unknown> | null | undefined)[]): Set<string> {
  const out = new Set<string>();
  for (const s of sets) {
    if (!s || typeof s !== "object") continue;
    for (const k of Object.keys(s)) out.add(k);
  }
  return out;
}

/** Per-feature counts of normalized rows (0-preserved for all taxonomy slots). */
export function countByFeature(rows: ActivityRow[]): Record<ActivityFeature, number> {
  const dist = emptyDistribution();
  for (const r of rows) dist[r.f] += 1;
  return dist;
}

/** Per-feature uid-day usage across day node maps (0-preserved). */
export function featureUsage(
  sets: (Record<string, any> | null | undefined)[],
): Record<ActivityFeature, number> {
  const dist = emptyDistribution();
  for (const set of sets) {
    if (!set || typeof set !== "object") continue;
    for (const row of Object.values(set)) {
      dist[normalizeFeature((row as any)?.f)] += 1;
    }
  }
  return dist;
}

export function emptyDistribution(): Record<ActivityFeature, number> {
  const dist = {} as Record<ActivityFeature, number>;
  for (const f of ACTIVITY_FEATURES) dist[f] = 0;
  return dist;
}

/** Most/least used feature from a distribution (ties → taxonomy order; zeros are REAL zeros). */
export function featureExtremes(dist: Record<ActivityFeature, number>): {
  mostUsed: ActivityFeature | null;
  leastUsed: ActivityFeature | null;
} {
  let most: ActivityFeature | null = null;
  let least: ActivityFeature | null = null;
  for (const f of ACTIVITY_FEATURES) {
    if (most === null || dist[f] > dist[most]) most = f;
    if (least === null || dist[f] < dist[least]) least = f;
  }
  return { mostUsed: most, leastUsed: least };
}

// ---------------------------------------------------------------------------
// Honest window coverage — never fabricate a zero for unknowable history
// ---------------------------------------------------------------------------

/**
 * A window of `windowDays` UTC days is covered only when tracking was live
 * for at least the whole window (DAU=1 day, WAU=7, MAU=30). Callers return
 * windowCovered:false and the UI renders "—" instead of a fabricated 0.
 */
export function isWindowCovered(
  trackingStart: string | null,
  today: string,
  windowDays: number,
): boolean {
  if (!trackingStart) return false;
  return daysBetween(trackingStart, today) >= windowDays - 1;
}

// ---------------------------------------------------------------------------
// New vs returning (today's active set split by registration day)
// ---------------------------------------------------------------------------

export function newVsReturning(
  activeTodayUids: Set<string>,
  creationTsByUid: Record<string, number>,
  now: number,
): { newToday: number; returningToday: number } {
  const todayStart = dayStartTs(utcDayKey(now));
  let newToday = 0;
  let returningToday = 0;
  for (const uid of activeTodayUids) {
    const ct = creationTsByUid[uid] ?? 0;
    if (ct >= todayStart) newToday += 1;
    else returningToday += 1;
  }
  return { newToday, returningToday };
}

// ---------------------------------------------------------------------------
// Recently-active merge: union of presence rows + today's day markers,
// newest first (presence wins on `at` ties because it carries the live flag)
// ---------------------------------------------------------------------------

export function recentRows(
  presence: PresenceRow[],
  todayRows: ActivityRow[],
  cap: number,
): PresenceRow[] {
  const byUid = new Map<string, PresenceRow>();
  for (const r of presence) {
    const cur = byUid.get(r.uid);
    if (!cur || r.at > cur.at || (r.online && !cur.online)) byUid.set(r.uid, r);
  }
  for (const r of todayRows) {
    const cur = byUid.get(r.uid);
    if (!cur) byUid.set(r.uid, { ...r, online: false });
    else if (r.at > cur.at) byUid.set(r.uid, { ...cur, at: r.at });
  }
  return [...byUid.values()].sort((a, b) => b.at - a.at).slice(0, Math.max(0, cap));
}

// ---------------------------------------------------------------------------
// Registration buckets — REAL Auth-window counts, 0-filled (distinct from
// unknowable pre-tracking history, which is never fabricated)
// ---------------------------------------------------------------------------

export interface RegistrationBuckets {
  today: number;
  yesterday: number;
  last7d: number;
  last30d: number;
  /** oldest → newest UTC day, MM-DD labels, 0-filled */
  byDay30: { day: string; count: number }[];
  /** oldest → newest 7-day window, label = window start YYYY-MM-DD, 0-filled */
  byWeek12: { day: string; count: number }[];
  /** oldest → newest calendar month, label YYYY-MM, 0-filled */
  byMonth12: { month: string; count: number }[];
}

export function registrationBuckets(creationTimes: number[], now: number): RegistrationBuckets {
  const today = utcDayKey(now);
  const todayStart = dayStartTs(today);
  const tomorrowStart = todayStart + 86_400_000;
  const inRange = (ts: number, from: number, until: number) =>
    Number.isFinite(ts) && ts >= from && ts < until;

  const byDay30 = [] as RegistrationBuckets["byDay30"];
  for (let i = 29; i >= 0; i--) {
    const from = todayStart - i * 86_400_000;
    byDay30.push({
      day: new Date(from).toISOString().slice(5, 10),
      count: creationTimes.filter((t) => inRange(t, from, from + 86_400_000)).length,
    });
  }

  const byWeek12 = [] as RegistrationBuckets["byWeek12"];
  for (let i = 11; i >= 0; i--) {
    // window i = the 7 UTC days ending at the CURRENT day's midnight + 1
    // (the newest window INCLUDES today)
    const until = tomorrowStart - i * 7 * 86_400_000;
    const from = until - 7 * 86_400_000;
    byWeek12.push({
      day: new Date(from).toISOString().slice(0, 10),
      count: creationTimes.filter((t) => inRange(t, from, until)).length,
    });
  }

  const byMonth12 = [] as RegistrationBuckets["byMonth12"];
  const nowD = new Date(now);
  for (let i = 11; i >= 0; i--) {
    const from = new Date(Date.UTC(nowD.getUTCFullYear(), nowD.getUTCMonth() - i, 1));
    const until = new Date(Date.UTC(nowD.getUTCFullYear(), nowD.getUTCMonth() - i + 1, 1));
    byMonth12.push({
      month: `${from.getUTCFullYear()}-${String(from.getUTCMonth() + 1).padStart(2, "0")}`,
      count: creationTimes.filter((t) => inRange(t, from.getTime(), until.getTime())).length,
    });
  }

  return {
    today: creationTimes.filter((t) => inRange(t, todayStart, tomorrowStart)).length,
    yesterday: creationTimes.filter((t) => inRange(t, todayStart - 86_400_000, todayStart)).length,
    last7d: creationTimes.filter((t) => inRange(t, todayStart - 6 * 86_400_000, tomorrowStart)).length,
    last30d: creationTimes.filter((t) => inRange(t, todayStart - 29 * 86_400_000, tomorrowStart)).length,
    byDay30,
    byWeek12,
    byMonth12,
  };
}

// ---------------------------------------------------------------------------
// DAU trend — tracked days ONLY: pre-tracking days are OMITTED, never 0-filled
// ---------------------------------------------------------------------------

export function trackedDayTrend(
  daySetFor: (day: string) => Record<string, unknown> | null,
  trackingStart: string | null,
  today: string,
  maxDays: number = 30,
): { day: string; count: number }[] {
  if (!trackingStart || daysBetween(trackingStart, today) < 0) return [];
  const from = daysBetween(trackingStart, today) >= maxDays - 1 ? addDays(today, -(maxDays - 1)) : trackingStart;
  const out: { day: string; count: number }[] = [];
  for (let d = from; daysBetween(d, today) >= 0; d = addDays(d, 1)) {
    const set = daySetFor(d);
    out.push({ day: d.slice(5, 10), count: set ? Object.keys(set).length : 0 });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Cohort retention — honest-missing-data discipline (§3.2):
// a cohort counts ONLY when (a) it is on/after trackingStart,
// (b) its offset window has elapsed, and (c) the target day node EXISTS.
// Everything else reports status:"insufficient" with a machine note —
// the UI never renders a fabricated zero.
// ---------------------------------------------------------------------------

export interface RetentionCohort {
  cohort: string;
  cohortSize: number;
  returned: number;
  pct: number;
}

export interface RetentionResult {
  status: "ok" | "insufficient";
  note: string | null;
  cohorts: number;
  averagePct: number | null;
  perCohort: RetentionCohort[];
}

export function cohortRetention(
  daySetFor: (day: string) => Record<string, unknown> | null,
  trackingStart: string | null,
  today: string,
  offset: number,
): RetentionResult {
  const insufficient = (note: string): RetentionResult => ({
    status: "insufficient",
    note,
    cohorts: 0,
    averagePct: null,
    perCohort: [],
  });
  if (!trackingStart) return insufficient("tracking-not-started");
  if (daysBetween(trackingStart, today) < 0) return insufficient("tracking-not-started");

  const per: RetentionCohort[] = [];
  let notElapsed = 0;
  let missingTarget = 0;
  for (let d = trackingStart; daysBetween(d, today) >= 0; d = addDays(d, 1)) {
    if (daysBetween(d, today) < offset) {
      notElapsed += 1;
      continue;
    }
    const cohortSet = daySetFor(d);
    if (!cohortSet || Object.keys(cohortSet).length === 0) continue; // no cohort that day
    const targetSet = daySetFor(addDays(d, offset));
    if (targetSet == null) {
      missingTarget += 1;
      continue;
    }
    const uids = Object.keys(cohortSet);
    const returned = uids.filter((u) => targetSet[u] != null).length;
    per.push({
      cohort: d,
      cohortSize: uids.length,
      returned,
      pct: Math.round((returned / uids.length) * 1000) / 10,
    });
  }

  if (per.length === 0) {
    // a missing target node (real cohort data absent) is the more informative
    // reason than the always-true "today's cohort has not aged in yet"
    return insufficient(
      missingTarget > 0 ? "target-day-missing" : notElapsed > 0 ? "window-not-elapsed" : "no-cohorts",
    );
  }
  const averagePct = Math.round((per.reduce((s, c) => s + c.pct, 0) / per.length) * 10) / 10;
  return { status: "ok", note: null, cohorts: per.length, averagePct, perCohort: per };
}
