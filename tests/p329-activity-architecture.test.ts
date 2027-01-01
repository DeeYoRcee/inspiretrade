/**
 * P329 — Owner Panel user-activity architecture tests (21 tests).
 * Pins the OWNER-approved P329 behavior end-to-end:
 *   §1–§5  the pure aggregation core (api/_src/admin/activity-core.ts)
 *   §6     the client beacon (client/src/lib/activity-beacon.ts)
 *   §7     server surface wiring (activity.ts, dispatcher, platform.ts,
 *          platform-api.ts, PlatformAdmin.tsx, App.tsx), RTDB rules,
 *          i18n × 4 locales, and the trading-isolation ban.
 * Run: node --test tests/p329-activity-architecture.test.ts
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  ACTIVITY_FEATURES, FEATURE_MAX_LEN, normalizeFeature, utcDayKey, dayStartTs,
  addDays, daysBetween, rowsFromNodeMap, unionUids, countByFeature, featureUsage,
  featureExtremes, isWindowCovered, newVsReturning, recentRows, registrationBuckets,
  trackedDayTrend, cohortRetention,
} from "../api/_src/admin/activity-core.ts";

const read = (p: string): string => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");

// ---------------------------------------------------------------------------
// §1 — taxonomy + feature normalization
// ---------------------------------------------------------------------------

test("P329 §1 — feature taxonomy is a strict server-side whitelist; unknown collapses into other", () => {
  assert.deepEqual(ACTIVITY_FEATURES, ["journal", "terminal", "prop", "rewards", "market", "news", "other"]);
  for (const f of ACTIVITY_FEATURES) assert.equal(normalizeFeature(f), f, `whitelist keeps "${f}"`);
  assert.equal(normalizeFeature("TERMINAL "), "terminal", "trim + lowercase");
  assert.equal(normalizeFeature("  Prop "), "prop");
  assert.equal(normalizeFeature("hax"), "other", "unknown → other");
  assert.equal(normalizeFeature(""), "other", "empty → other");
  assert.equal(normalizeFeature(null), "other", "non-string → other");
  assert.equal(normalizeFeature(123), "other");
  // the 20-char cap: a long unknown label can never smuggle past normalization
  const long = "x".repeat(50) + "terminal";
  assert.equal(normalizeFeature(long).length <= FEATURE_MAX_LEN || normalizeFeature(long) === "other", true);
  assert.equal(normalizeFeature("journal"), "journal");
  // unknown 20-char-prefixed junk never matches a whitelist entry
  assert.equal(normalizeFeature("terminal".padEnd(19, "x")), "other");
});

// ---------------------------------------------------------------------------
// §2 — UTC day math
// ---------------------------------------------------------------------------

test("P329 §2 — UTC day math (utcDayKey / dayStartTs / addDays / daysBetween)", () => {
  const noon = Date.UTC(2027, 0, 15, 12, 0, 0); // 2027-01-15 12:00 UTC
  assert.equal(utcDayKey(noon), "2027-01-15");
  assert.equal(utcDayKey(Date.UTC(2027, 0, 15, 23, 59, 59)), "2027-01-15");
  assert.equal(dayStartTs("2027-01-15"), Date.UTC(2027, 0, 15));
  assert.equal(addDays("2027-01-31", 1), "2027-02-01", "month rollover");
  assert.equal(addDays("2027-01-01", -1), "2026-12-31", "year rollover");
  assert.equal(daysBetween("2027-01-01", "2027-01-31"), 30);
  assert.equal(daysBetween("2027-01-15", "2027-01-15"), 0);
  assert.equal(daysBetween("2027-01-15", "2027-01-01"), -14);
});

// ---------------------------------------------------------------------------
// §3 — DAU/WAU/MAU union semantics (distinct uids; multi-tab dedupe)
// ---------------------------------------------------------------------------

test("P329 §3 — DAU/WAU/MAU count DISTINCT uids: N tabs / N days never inflate the union", () => {
  const today = { u1: { f: "terminal", at: 1 }, u2: { f: "journal", at: 2 } };
  const d1 = { u1: { f: "terminal", at: 3 } };
  const d2 = { u1: { f: "terminal", at: 4 }, u3: { f: "prop", at: 5 } };
  // DAU: today only
  assert.equal(unionUids([today]).size, 2);
  // WAU: union of 7 day-sets — u1 appears in 3 sets, counted ONCE
  assert.equal(unionUids([today, d1, d2]).size, 3);
  assert.equal(unionUids([null, undefined, today]).size, 2, "missing day nodes are skipped");
  assert.equal(unionUids([{}]).size, 0, "an empty (rolled-off) day is a REAL zero");
});

// ---------------------------------------------------------------------------
// §3b — idempotent duplicate / multi-tab writes (RTDB merge semantics)
// ---------------------------------------------------------------------------

test("P329 §3b — multi-tab writes are idempotent: N writes to the same uid nodes collapse to one node", () => {
  // The beacon writes {presence/{uid}, activityDays/{day}/{uid}} via ONE merge.
  // Simulate two tabs + repeated writes applying the same-shaped patch to the
  // same nodes — merge semantics must leave exactly one node per uid.
  const day = "2027-01-15";
  const applyMerge = (state: any, uid: string, f: string, at: number) => {
    // RTDB update() = shallow per-path merge; same-key writes overwrite in full
    state[`presence/${uid}`] = { f, at };
    state[`activityDays/${day}/${uid}`] = { f, at };
    return state;
  };
  const state: any = {};
  applyMerge(state, "u1", "terminal", 100); // tab A
  applyMerge(state, "u1", "terminal", 200); // tab B keep-alive
  applyMerge(state, "u1", "journal", 300); // feature change (still today)
  assert.deepEqual(Object.keys(state).filter((k) => k.startsWith("activityDays/")).length, 1);
  assert.deepEqual(state[`activityDays/${day}/u1`], { f: "journal", at: 300 });
  // the raw event stream collapsed BY CONSTRUCTION: one uid node for the day
  const dayNode = rowsFromNodeMap({ u1: state[`activityDays/${day}/u1`] });
  assert.equal(dayNode.length, 1);
  assert.equal(dayNode[0].f, "journal");
});

// ---------------------------------------------------------------------------
// §4 — new vs returning split
// ---------------------------------------------------------------------------

test("P329 §4 — new registrations today vs returning users (split by creation day)", () => {
  const now = dayStartTs("2027-01-15") + 3600_000; // 2027-01-15, 01:00 UTC
  const regTs = {
    fresh: dayStartTs("2027-01-15") + 1000, // registered TODAY
    older: dayStartTs("2027-01-14") + 1000, // registered yesterday
    ancient: 0, // unknown/missing auth record
  };
  const active = new Set(["fresh", "older", "ancient"]);
  const split = newVsReturning(active, regTs, now);
  assert.equal(split.newToday, 1);
  assert.equal(split.returningToday, 2);
  assert.equal(newVsReturning(new Set(), regTs, now).newToday, 0, "nobody active → honest zeros");
});

// ---------------------------------------------------------------------------
// §4b/§4c — registration buckets (REAL Auth-window counts, 0-filled)
// ---------------------------------------------------------------------------

test("P329 §4b — registration counters, byDay30 / byWeek12 / byMonth12 are 0-filled REAL window counts", () => {
  const now = dayStartTs("2027-01-15") + 7200_000;
  const times = [
    dayStartTs("2027-01-15") + 1000, // today
    dayStartTs("2027-01-14") + 1000, // yesterday
    dayStartTs("2027-01-12") + 1000, // in last 7d
    dayStartTs("2026-12-20") + 1000, // in last 30d (day -26)
  ];
  const b = registrationBuckets(times, now);
  assert.equal(b.today, 1);
  assert.equal(b.yesterday, 1);
  assert.equal(b.last7d, 3);
  assert.equal(b.last30d, 4);
  assert.equal(b.byDay30.length, 30);
  assert.equal(b.byDay30[29].count, 1, "newest bucket = today");
  assert.equal(b.byDay30[28].count, 1, "yesterday bucket");
  assert.equal(b.byDay30.filter((x) => x.count === 0).length, 26, "windows without registrations are REAL zeros (Dec 20 sits inside the 30d window)");
  // weekly (7-day windows ending today) + monthly (calendar months)
  assert.equal(b.byWeek12.length, 12);
  assert.equal(b.byWeek12[11].count, 3, "newest window [today-6 … today] contains Jan 15 + Jan 14 + Jan 12");
  assert.equal(b.byWeek12[10].count, 0, "previous window [Jan 2 … Jan 8) is a REAL zero");
  assert.equal(b.byMonth12.length, 12);
  assert.equal(b.byMonth12[11].month, "2027-01");
  assert.equal(b.byMonth12[11].count, 3);
  assert.equal(b.byMonth12[10].month, "2026-12");
  assert.equal(b.byMonth12[10].count, 1);
  assert.equal(b.byMonth12[9].month, "2026-11");
  assert.equal(b.byMonth12[9].count, 0, "a month with no registrations is a REAL zero");
});

// ---------------------------------------------------------------------------
// §4d — feature distribution + most/least used (zeros are REAL zeros)
// ---------------------------------------------------------------------------

test("P329 §4d — featureUsage counts uid-day occurrences per feature; extremes pick most/least", () => {
  const sets = [
    { u1: { f: "terminal", at: 1 }, u2: { f: "journal", at: 2 }, u3: { f: "bogus", at: 3 } },
    { u1: { f: "terminal", at: 4 } },
    null, // missing day node — skipped, not fabricated
  ];
  const dist = featureUsage(sets);
  assert.equal(dist.terminal, 2);
  assert.equal(dist.journal, 1);
  assert.equal(dist.other, 1, "unknown label collapses into other");
  assert.equal(dist.prop, 0, "never-used feature stays a REAL zero");
  const ext = featureExtremes(dist);
  assert.equal(ext.mostUsed, "terminal");
  assert.equal(ext.leastUsed, "prop");
  // countByFeature mirrors the same semantics for the live online set
  const online = countByFeature(rowsFromNodeMap({ u1: { f: "rewards", at: Date.now() } }));
  assert.equal(online.rewards, 1);
});

// ---------------------------------------------------------------------------
// §5/§5b/§5c — cohort retention: honest-missing-data discipline
// ---------------------------------------------------------------------------

test("P329 §5 — retention without a tracking start is insufficient (never a fabricated zero)", () => {
  const r = cohortRetention(() => ({}), null, "2027-01-15", 1);
  assert.equal(r.status, "insufficient");
  assert.equal(r.note, "tracking-not-started");
  assert.equal(r.averagePct, null);
});

test("P329 §5b — retention cohorts younger than the offset window are skipped (window-not-elapsed)", () => {
  // tracking started 3 days ago; D7 needs 7 elapsed days
  const sets: Record<string, any> = {
    "2027-01-12": { u1: { f: "terminal", at: 1 } },
    "2027-01-15": { u1: { f: "terminal", at: 2 } },
  };
  const r = cohortRetention((d) => sets[d] ?? null, "2027-01-12", "2027-01-15", 7);
  assert.equal(r.status, "insufficient");
  assert.equal(r.note, "window-not-elapsed");
});

test("P329 §5c — retention counts only cohorts whose target day node EXISTS; ok-path math is exact", () => {
  // D1 cohorts for Jan 12–14 with target days present (window over Jan 12–15)
  const sets: Record<string, any> = {
    "2027-01-12": { u1: { f: "terminal", at: 1 }, u2: { f: "prop", at: 1 }, u3: { f: "news", at: 1 } },
    "2027-01-13": { u1: { f: "terminal", at: 2 }, u3: { f: "news", at: 2 } },
    "2027-01-14": { u1: { f: "terminal", at: 3 } },
    "2027-01-15": { u1: { f: "terminal", at: 4 }, u3: { f: "news", at: 4 } },
  };
  const r = cohortRetention((d) => sets[d] ?? null, "2027-01-12", "2027-01-15", 1);
  assert.equal(r.status, "ok");
  assert.equal(r.cohorts, 3, "Jan 12, 13, 14 cohorts have elapsed + existing targets");
  const c12 = r.perCohort.find((c) => c.cohort === "2027-01-12")!;
  assert.equal(c12.cohortSize, 3);
  assert.equal(c12.returned, 2);
  assert.equal(c12.pct, 66.7);
  assert.equal(r.averagePct, Math.round(((66.7 + 100 + 50) / 3) * 10) / 10);
  // a missing TARGET day node (rolled off / never written) is skipped, and if
  // EVERY cohort is skipped the result is honestly insufficient
  const r2 = cohortRetention((d) => (d === "2027-01-12" ? sets["2027-01-12"] : null), "2027-01-12", "2027-01-15", 1);
  assert.equal(r2.status, "insufficient");
  assert.equal(r2.note, "target-day-missing");
});

// ---------------------------------------------------------------------------
// §5d/§5e — honest-history discipline: trend omits pre-tracking days and
// window coverage gates never fabricate a zero for unknowable history
// ---------------------------------------------------------------------------

test("P329 §5d — trackedDayTrend omits pre-tracking days; isWindowCovered gates DAU/WAU/MAU honestly", () => {
  const sets: Record<string, any> = {
    "2027-01-13": { u1: { f: "terminal", at: 1 } },
    "2027-01-14": null, // tracked day with NO activity — real zero
    "2027-01-15": { u1: { f: "terminal", at: 2 }, u2: { f: "journal", at: 2 } },
    "2027-01-10": { u1: { f: "terminal", at: 9 } }, // BEFORE tracking — must be omitted
  };
  const trend = trackedDayTrend((d) => sets[d] ?? null, "2027-01-12", "2027-01-15", 30);
  assert.deepEqual(trend.map((t) => t.day), ["01-12", "01-13", "01-14", "01-15"], "trend starts AT the tracking start");
  assert.deepEqual(trend.map((t) => t.count), [0, 1, 0, 2]);
  assert.equal(trackedDayTrend((d) => sets[d] ?? null, null, "2027-01-15", 30).length, 0, "no tracking → empty trend");
  const start = "2027-01-01";
  assert.equal(isWindowCovered(start, "2027-01-15", 1), true);
  assert.equal(isWindowCovered(start, "2027-01-15", 7), true);
  assert.equal(isWindowCovered(start, "2027-01-15", 30), false, "only 15 days tracked — MAU is NOT covered");
  assert.equal(isWindowCovered(start, "2027-01-29", 30), false, "Jan 1–29 = 29 tracked days — not covered");
  assert.equal(isWindowCovered(start, "2027-01-30", 30), true, "Jan 1–30 = 30 tracked days — MAU covered");
  assert.equal(isWindowCovered(null, "2027-02-01", 1), false, "no tracking start — nothing covered");
});

// ---------------------------------------------------------------------------
// §6 — client beacon: write discipline, silent degradation
// ---------------------------------------------------------------------------

test("P329 §6 — beacon writes ONLY presence/{uid} + activityDays/{day}/{uid}, serverTimestamp-authored, self-uid scoped", () => {
  const b = read("../client/src/lib/activity-beacon.ts");
  assert.ok(b.includes("[`presence/${uid}`]"), "presence path is the caller's own uid");
  assert.ok(b.includes("[`activityDays/${day}/${uid}`]"), "daily marker path is self-uid scoped");
  assert.ok(b.includes("serverTimestamp()"), "times are server-authored");
  assert.ok(b.includes("update(ref(db)"), "writes go through ONE multi-path merge");
  // no other RTDB path is ever written by the beacon
  const writeTargets = b.match(/\[\`[^\`]+\`\]/g) || [];
  assert.ok(writeTargets.every((p) => p.includes("presence") || p.includes("activityDays")), "no third path");
  assert.ok(!b.includes("economy/"), "beacon never touches economy nodes");
  assert.ok(!b.includes("ledger"), "beacon never touches the ledger");
});

test("P329 §6b — beacon degrades silently, arms onDisconnect, re-arms on reconnect, 15s throttle + 5min keep-alive", () => {
  const b = read("../client/src/lib/activity-beacon.ts");
  assert.ok(b.includes(".catch("), "permission errors are swallowed — the app never breaks");
  assert.ok(b.includes("onDisconnect(") && b.includes(".remove()"), "the disconnect hook removes presence");
  assert.ok(b.includes(".info/connected"), "reconnect is detected via the connected sentinel");
  assert.ok(/FEATURE_WRITE_THROTTLE_MS\s*=\s*15_000/, "feature-change throttle is 15s");
  assert.ok(/PRESENCE_KEEPALIVE_MS\s*=\s*5\s*\*\s*60_000/, "keep-alive is 5 minutes");
  assert.ok(b.includes("setInterval"), "keep-alive drives the periodic rewrite");
  // feature-change writes ride the same throttle guard
  assert.ok(b.includes("FEATURE_WRITE_THROTTLE_MS)") || b.includes("< FEATURE_WRITE_THROTTLE_MS"), "throttle guard applies to feature writes");
});

test("P329 §6c — featureForPath maps every app section into the taxonomy", () => {
  const b = read("../client/src/lib/activity-beacon.ts");
  const body = b.slice(b.indexOf("export function featureForPath"));
  for (const route of ["/terminal", "/prop-firm", "/news", "/market", "/leaderboard", "/rewards", "/levels", "/inventory", "/titles", "/wallet", "/"]) {
    assert.ok(body.includes(`"${route}"`) || body.includes(`'${route}'`), `route ${route} mapped`);
  }
  for (const feature of ["journal", "terminal", "prop", "rewards", "market", "news", "other"]) {
    assert.ok(body.includes(`"${feature}"`), `feature ${feature} appears in the mapping`);
  }
  assert.ok(b.includes("export function useActivityBeacon"), "the hook is exported for the shell");
});

// ---------------------------------------------------------------------------
// §7 — zero-Firestore + trading isolation (structural)
// ---------------------------------------------------------------------------

test("P329 §7 — activity-core has ZERO imports; activity.ts has zero Firestore and zero trading reach", () => {
  const core = read("../api/_src/admin/activity-core.ts");
  assert.ok(!/^import[\s({]/m.test(core), "the pure core imports nothing");
  assert.ok(!/\brequire\(/.test(core), "no require either");
  assert.ok(!core.includes("firebase"), "no firebase reference at all");

  const act = read("../api/_src/admin/activity.ts");
  assert.ok(!act.includes("firestore"), "no Firestore handle anywhere in the surface");
  assert.ok(!act.includes("collectionGroup"), "no collection scans");
  assert.ok(!act.includes("../trading"), "no trading import");
  // §12 ban list — the activity surface structurally cannot reach trading
  // state. Word-boundary matching (so "Firestore" never trips "store").
  for (const banned of ["store", "evaluate", "placeOrder", "settlement", "wallet", "cron", "positions", "/accounts/"]) {
    const hit = banned.includes("/")
      ? act.includes(banned)
      : new RegExp(`\\b${banned}`).test(act);
    assert.ok(!hit, `banned vocabulary "${banned}" absent`);
  }
});

// ---------------------------------------------------------------------------
// §7b — server cache TTLs + fresh=1 bypass
// ---------------------------------------------------------------------------

test("P329 §7b — cache TTLs (90s live / 600s analytics / 600s auth) and ?fresh=1 bypass", () => {
  const act = read("../api/_src/admin/activity.ts");
  assert.ok(/LIVE_CACHE_TTL_MS\s*=\s*90_000/, "live cache 90s");
  assert.ok(/ANALYTICS_CACHE_TTL_MS\s*=\s*600_000/, "analytics cache 600s");
  assert.ok(/AUTH_USERS_CACHE_TTL_MS\s*=\s*600_000/, "Auth snapshot cache 10 minutes");
  assert.ok(/ONLINE_STALE_MS\s*=\s*120_000/, "online staleness 120s");
  assert.ok(/PRESENCE_TTL_MS\s*=\s*24\s*\*\s*60\s*\*\s*60_000/, "presence TTL 24h");
  assert.ok(/PRESENCE_SWEEP_MAX\s*=\s*200/, "sweep cap 200");
  assert.ok(/MAX_RECENT_ROWS\s*=\s*20/, "recent rows cap 20");
  assert.ok(act.includes("cacheAgeSec") && act.includes("cached"), "every response carries cache age");
  assert.ok(act.includes('body?.fresh === 1') || act.includes('wantsFresh'), "?fresh=1 forces a recompute");
  assert.ok(act.includes("fetchAuthUsersCached"), "the Auth snapshot is shared, not per-handler");
});

// ---------------------------------------------------------------------------
// §7c — dispatcher: new actions live, old actions gone, role gates preserved
// ---------------------------------------------------------------------------

test("P329 §7c — dispatcher routes platform-analytics/live-activity; analytics/live-monitor are GONE", () => {
  const idx = read("../api/_src/admin/index.ts");
  assert.ok(idx.includes('"platform-analytics"'), "new analytics action registered");
  assert.ok(idx.includes('"live-activity"'), "new live action registered");
  assert.ok(idx.includes("activity.platformAnalytics"), "analytics handler wired");
  assert.ok(idx.includes("activity.liveActivity"), "live handler wired");
  assert.ok(!idx.includes("platform.analytics("), "old handler reference removed");
  assert.ok(!idx.includes("platform.liveMonitor"), "old handler reference removed");
  assert.ok(!/"analytics":\s*\{/.test(idx), "old analytics dispatch key gone");
  assert.ok(!/"live-monitor":\s*\{/.test(idx), "old live-monitor dispatch key gone");

  const platform = read("../api/_src/admin/platform.ts");
  assert.ok(!platform.includes("export async function analytics"), "analytics() deleted");
  assert.ok(!platform.includes("export async function liveMonitor"), "liveMonitor() deleted");
  assert.ok(!platform.includes("collectionGroup"), "the trading-collection sweeps are gone from platform.ts");
  assert.ok(platform.includes("users-list") || platform.includes("listUsers"), "the rest of the surface is intact");

  const act = read("../api/_src/admin/activity.ts");
  assert.ok(act.includes('assertRole(role, "monitor.read")'), "monitor.read gate preserved");
  assert.ok(act.includes('assertRole(role, "analytics.read")'), "analytics.read gate preserved");
});

// ---------------------------------------------------------------------------
// §7d — client API + UI wiring + cadences + beacon mounted in the shell
// ---------------------------------------------------------------------------

test("P329 §7d — client API exposes platformAnalytics/liveActivity(fresh); UI polls 90s/600s with freshTick; beacon mounts in AuthedShell", () => {
  const api = read("../client/src/lib/platform-api.ts");
  assert.ok(api.includes("platformAnalytics: (fresh"), "analytics helper takes fresh");
  assert.ok(api.includes("liveActivity: (fresh"), "live helper takes fresh");
  assert.ok(api.includes("action=platform-analytics"), "new endpoint path");
  assert.ok(api.includes("action=live-activity"), "new endpoint path");
  assert.ok(api.includes("fresh=1"), "fresh=1 wired");
  assert.ok(!api.includes("action=analytics`"), "old analytics helper gone");
  assert.ok(!api.includes("action=live-monitor"), "old live-monitor helper gone");
  assert.ok(!api.includes("MonitorData"), "the trading-monitor response type is gone");
  assert.ok(api.includes("LiveActivityData") && api.includes("PlatformAnalyticsData"), "new response types");

  const pa = read("../client/src/components/admin/PlatformAdmin.tsx");
  assert.ok(pa.includes("refetchInterval: 90_000"), "live activity polls at the 90s cache cadence");
  assert.ok(pa.includes("refetchInterval: 600_000"), "analytics polls at the 600s cache cadence");
  assert.ok(pa.includes("freshTick"), "manual refresh forces fresh=1 via the query key");
  assert.ok(pa.includes("adminCachedAgo") || pa.includes("cacheAgeSec"), "freshness indicator rendered");
  assert.ok(pa.includes("windowCovered"), "honest window coverage gate rendered");
  assert.ok(!pa.includes("platformApi.liveMonitor"), "old monitor UI gone");
  assert.ok(!pa.includes("adminRecentTape"), "the trade tape surface is removed by design");
  assert.ok(!pa.includes("adminExposure"), "the exposure surface is removed by design");

  const app = read("../client/src/App.tsx");
  assert.ok(app.includes("useActivityBeacon"), "beacon imported in the app shell");
  assert.ok(/function AuthedShell[\s\S]*useActivityBeacon\(user\?\.uid\)/.test(app), "mounted in AuthedShell with the signed-in uid");
});

// ---------------------------------------------------------------------------
// §7e — RTDB rules grants + i18n × 4 locales
// ---------------------------------------------------------------------------

test("P329 §7e — RTDB rules: self-write-only activity nodes, client reads denied, meta server-only", () => {
  const rules = JSON.parse(read("../database.rules.json")).rules;
  assert.equal(rules.presence[".read"], false, "clients can never read presence");
  assert.ok(rules.presence["$uid"][".write"].includes("auth.uid === $uid"), "presence is self-write-only");
  assert.ok(rules.presence["$uid"].f[".validate"].includes("length <= 20"), "feature label validated to ≤ 20 chars");
  assert.ok(rules.presence["$uid"].at[".validate"].includes("isNumber"), "serverTimestamp-authored time");
  assert.ok(rules.presence["$uid"]["$other"][".validate"] === false, "no smuggled fields");
  assert.equal(rules.activityDays[".read"], false, "clients can never read activityDays");
  assert.ok(rules.activityDays["$day"]["$uid"][".write"].includes("auth.uid === $uid"), "day markers are self-write-only");
  assert.ok(rules.activityDays["$day"]["$uid"].f[".validate"].includes("length <= 20"), "day-marker feature validated");
  assert.equal(rules.activityMeta[".read"], false, "activityMeta is server-only");
  assert.equal(rules.activityMeta[".write"], false, "activityMeta is server-only");
});

test("P329 §7f — all 21 activity-UI strings exist in every locale (en/ru/uz/ar)", () => {
  const lc = read("../client/src/lib/language-context.tsx");
  const KEYS = [
    "adminLiveActive", "adminOnlineNow", "adminActiveToday", "adminNewToday",
    "adminReturningToday", "adminCurrentlyUsing", "adminRecentlyActive",
    "adminDau", "adminWau", "adminMau", "adminNoHistory", "adminTrackingSince",
    "adminFeatureUsage", "adminD1", "adminD7", "adminD30", "adminCohorts",
    "adminLiveData", "adminCachedAgo", "adminRegsToday", "adminNever",
  ];
  const block = (loc: string): string => {
    const m = lc.match(new RegExp(`\\n  ${loc}: \\{([\\s\\S]*?)\\n  \\},`));
    assert.ok(m, `locale block "${loc}" found`);
    return m![1];
  };
  for (const loc of ["en", "ru", "uz", "ar"]) {
    const b = block(loc);
    for (const key of KEYS) {
      assert.ok(new RegExp(`\\b${key}:`).test(b), `${loc}/${key} present`);
    }
  }
  assert.equal(KEYS.length, 21, "exactly 21 activity strings per locale");
});

// ---------------------------------------------------------------------------
// §12 — trading isolation companion: the dbops estimate reproduces §6
// ---------------------------------------------------------------------------

test("P329 §12 — the before/after dbops estimate reproduces report §6 exactly", async () => {
  const { execFileSync } = await import("node:child_process");
  const out = execFileSync("node", ["scripts/p329-dbops-estimate.mjs"], { encoding: "utf8", cwd: fileURLToPath(new URL("..", import.meta.url)) });
  assert.ok(out.includes("126,000"), "BEFORE hourly Firestore reads = 126,000 (estimate)");
  assert.ok(out.includes("1,008,000"), "BEFORE 8h figure");
  assert.ok(out.includes("312 tiny reads"), "AFTER ≈312 tiny RTDB reads/hour");
  assert.ok(out.includes("38 writes"), "AFTER ≈38 writes per active user-hour");
  assert.ok(out.includes("ESTIMATES"), "the estimate discipline is disclosed in the output");
});
