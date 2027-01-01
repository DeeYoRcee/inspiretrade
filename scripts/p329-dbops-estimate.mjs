#!/usr/bin/env node
/**
 * P329 — BEFORE/AFTER database-operations estimate for the Owner Panel
 * user-activity surfaces (reproduces P329 report §6 verbatim from stated
 * assumptions). These are ESTIMATES from source-verified query caps and
 * poll cadences — NOT measured production counters. Production does not run
 * P329 until the deploy lands; no runtime instrumentation was added.
 *
 * Assumptions (used verbatim in the computation):
 *   A1  Owner monitoring scenario = ONE owner tab visible for the whole
 *       period; heavy BEFORE queries are assumed to reach their caps.
 *   A2  BEFORE Live Monitor per-poll Firestore reads = accounts collection
 *       group cap (300) + up to 50 per-account position queries at ~3 docs
 *       each (A2) → ≈ 450 reads/poll.
 *   A3  BEFORE Analytics per-poll Firestore reads = accounts 500 + trades
 *       3,000 + positions 1,000 = 4,500 reads/poll.
 *   A4  Cadences: BEFORE Monitor 45s (80/h) + Analytics 180s (20/h);
 *       AFTER live-activity 90s (40/h) + platform-analytics 600s (6/h);
 *       admin alerts 60s (unchanged, not counted — identical before/after).
 *   A5  AFTER per-poll RTDB reads: live-activity = 3 tiny reads (presence +
 *       today's activityDays node + activityMeta); platform-analytics =
 *       32 tiny reads (31 activityDays nodes + activityMeta). RTDB reads do
 *       NOT consume the exhausted Firestore quota (P328).
 *   A6  AFTER RTDB writes per ACTIVE user-hour: 2 on connect (presence +
 *       day marker) + 24 keep-alive rewrites (2 paths × 12 five-minute
 *       intervals) + ≤ 12 feature-change writes (15 s throttle bound);
 *       the ≤200-row presence TTL sweep runs only when orphans exist and is
 *       not counted in the steady-state hourly figure.
 *
 * Run: node scripts/p329-dbops-estimate.mjs
 */

const MONITOR_POLLS_PER_HOUR = 3600 / 45; // 80
const ANALYTICS_POLLS_PER_HOUR_BEFORE = 3600 / 180; // 20
const LIVE_POLLS_PER_HOUR_AFTER = 3600 / 90; // 40
const ANALYTICS_POLLS_PER_HOUR_AFTER = 3600 / 600; // 6

const MONITOR_READS_PER_POLL = 300 + 50 * 3; // ≈ 450 (A1+A2)
const ANALYTICS_READS_PER_POLL_BEFORE = 500 + 3000 + 1000; // 4,500 (A3)

const AFTER_LIVE_RTDB_READS_PER_POLL = 3; // A5
const AFTER_ANALYTICS_RTDB_READS_PER_POLL = 32; // A5
const AFTER_WRITES_PER_ACTIVE_USER_HOUR = 2 + 24 + 12; // 38 (A6)

const fmt = (n) => n.toLocaleString("en-US");

console.log("P329 — Owner Panel BEFORE/AFTER database operations (ESTIMATES, see assumptions A1–A6)");
console.log("");

const beforePerHour =
  MONITOR_POLLS_PER_HOUR * MONITOR_READS_PER_POLL +
  ANALYTICS_POLLS_PER_HOUR_BEFORE * ANALYTICS_READS_PER_POLL_BEFORE;
const beforePer8h = beforePerHour * 8;
const afterFirestorePerHour = 0; // structural: the new handlers make NO Firestore calls
const afterRtdbReadsPerHour =
  LIVE_POLLS_PER_HOUR_AFTER * AFTER_LIVE_RTDB_READS_PER_POLL +
  ANALYTICS_POLLS_PER_HOUR_AFTER * AFTER_ANALYTICS_RTDB_READS_PER_POLL;

console.log("Scenario: 1 hour of Monitor + Overview polling (one visible owner tab)");
console.log(`  BEFORE Firestore reads : ${fmt(beforePerHour)}  (= 80 × ≤450 + 20 × ≤4,500)`);
console.log(`  AFTER  Firestore reads : ${fmt(afterFirestorePerHour)}  (structural zero — no Firestore in the new handlers)`);
console.log(`  AFTER  RTDB ops        : ≈ ${fmt(afterRtdbReadsPerHour)} tiny reads + ≈ ${fmt(AFTER_WRITES_PER_ACTIVE_USER_HOUR)} writes per active user`);
console.log("");
console.log("Scenario: 8-hour working day, tab open");
console.log(`  BEFORE Firestore reads : ≈ ${fmt(beforePer8h)}`);
console.log(`  AFTER  Firestore reads : ${fmt(0)}`);
console.log(`  AFTER  RTDB ops        : ≈ ${fmt(afterRtdbReadsPerHour * 8)} reads + ≈ ${fmt(AFTER_WRITES_PER_ACTIVE_USER_HOUR * 8)} writes per active user`);
console.log("");
console.log("Scenario: TWO owner tabs (the duplicate-monitoring case)");
console.log(`  BEFORE Firestore reads : 2× the single-tab figure (each tab polls independently)`);
console.log(`  AFTER  Firestore reads : ${fmt(0)}  (the shared server cache absorbs the second tab)`);
console.log(`  AFTER  RTDB ops        : ≈ the same as one tab (cache-hit responses need no re-read)`);
console.log("");
console.log("Daily-budget context (A1): the BEFORE owner panel alone could exceed the");
console.log("entire 50,000/day Spark read budget in under 30 minutes of active monitoring.");
console.log("All figures above are estimates, not production measurements.");
