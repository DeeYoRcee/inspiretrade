/**
 * P148 — LIVE PAYOUT COUNTER: real-data aggregation, exactly-once
 * guarantees, privacy, placements and animation behavior.
 *
 * Data source (the ONLY counted records): withdrawals/{uid}/{id} rows with
 * status === "paid" — the existing financial workflow's terminal success
 * state (deduct-at-request; the owner marks a request paid only after the
 * money actually left). Pending / processing / rejected / failed rows never
 * count; the prop-account payout queue credits INTERNAL balance and is not
 * an external payout — excluded by design.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  isCompletedPayout, applyPayoutToStats, seedStatsFromWithdrawals, applySeedToStats, publicView,
} from "../api/_src/lib/payout-stats-core.ts";

const read = (p: string): string => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");

test("P148 §1 — a successfully PAID withdrawal increases the amount and the count", () => {
  assert.equal(isCompletedPayout({ status: "paid", amount: 50 }), true);
  const after = applyPayoutToStats(null, "w1", 5000)!;
  assert.equal(after.totalPaidUsdCents, 5000);
  assert.equal(after.successfulCount, 1);
  assert.equal(after.paidIds!["w1"], 5000);
  const two = applyPayoutToStats(after, "w2", 257)!;
  assert.equal(two.totalPaidUsdCents, 5257);
  assert.equal(two.successfulCount, 2);
});

test("P148 §2 — a PENDING withdrawal does not increase either statistic", () => {
  assert.equal(isCompletedPayout({ status: "pending", amount: 50 }), false);
  const seed = seedStatsFromWithdrawals({ u1: { w1: { status: "pending", amount: 250 } } });
  assert.equal(seed.totalPaidUsdCents, 0);
  assert.equal(seed.successfulCount, 0);
  assert.deepEqual(Object.keys(seed.paidIds!), []);
});

test("P148 §3 — a REJECTED withdrawal does not increase either statistic", () => {
  assert.equal(isCompletedPayout({ status: "rejected", amount: 50 }), false);
  const seed = seedStatsFromWithdrawals({ u1: { w1: { status: "rejected", amount: 250 }, w2: { status: "pending", amount: 10 } } });
  assert.equal(seed.successfulCount, 0);
  assert.equal(seed.totalPaidUsdCents, 0);
});

test("P148 §4 — repeated approval never double-counts (the marker aborts the re-run)", () => {
  const first = applyPayoutToStats(null, "w1", 5000)!;
  // the RTDB transaction re-runs the callback on the committed server value:
  const second = applyPayoutToStats(first, "w1", 5000);
  assert.equal(second, undefined); // abort — no write, totals unchanged
  assert.equal(first.totalPaidUsdCents, 5000);
  assert.equal(first.successfulCount, 1);
});

test("P148 §5 — a failed / processing / zero-amount payout does not count", () => {
  assert.equal(isCompletedPayout({ status: "processing", amount: 50 }), false);
  assert.equal(isCompletedPayout({ status: "failed", amount: 50 }), false);
  assert.equal(isCompletedPayout(null), false);
  assert.equal(isCompletedPayout({ status: "paid", amount: 0 }), false); // zero/garbage never counts
  assert.equal(applyPayoutToStats(null, "w0", 0), undefined);
  assert.equal(applyPayoutToStats(null, "w0", -100), undefined);
});

test("P148 §6 — concurrent processing of the SAME withdrawal cannot double-count", () => {
  // two claim winners racing the aggregate transaction (SDK retry semantics):
  const cur = null;
  const a = applyPayoutToStats(cur, "w1", 5000)!;      // runner A commits first
  const b = applyPayoutToStats(a, "w1", 5000);          // runner B re-runs on A's server value
  assert.equal(b, undefined);                            // B aborts — exactly once
  // a DIFFERENT id concurrently still applies (no false dedupe):
  const c = applyPayoutToStats(a, "w2", 1500)!;
  assert.equal(c.successfulCount, 2);
  // source wiring: the increment runs ONLY in the claim-winner branch, only
  // for action === "paid", and a stats failure cannot block the payout:
  const s = read("../api/_src/admin/withdrawals.ts");
  // P150 — the claim decision point is the committed branch (stage=claimed
  // fires only on claim.committed); the ordering intent is unchanged
  const claimPos = s.indexOf('stage=claimed"');
  const statsPos = s.indexOf('stage=payout-stats"');
  const refundPos = s.indexOf('if (action === "rejected")');
  assert.ok(claimPos > 0 && statsPos > claimPos, "the aggregate increments only AFTER the claim result");
  assert.ok(refundPos > statsPos, "the rejection refund path is untouched and separate");
  assert.ok(/if \(action === "paid"\) \{[\s\S]*?applyPayoutToStats/.test(s), "only paid actions touch the counter");
  assert.ok(s.includes("stage=payout-stats-error"), "stats failures are logged, never fatal to the payout");
  assert.ok(s.includes('if (!cur || !["pending", "processing"].includes(cur.status)) return undefined;'), "the P84/P92 claim contract is intact");
});

test("P148 §7 — public visitors read ONLY aggregates; zero private records leave the server", () => {
  const node = { totalPaidUsdCents: 123456, successfulCount: 7, updatedAt: 1700000000000, paidIds: { w1: 5000 } };
  const view: any = publicView(node);
  assert.deepEqual(Object.keys(view).sort(), ["ok", "successfulCount", "totalPaidUsd", "updatedAt"]);
  assert.equal(view.totalPaidUsd, 1234.56);
  assert.equal(view.successfulCount, 7);
  assert.ok(!JSON.stringify(view).includes("paidIds") && !JSON.stringify(view).includes("w1"), "markers never leak");
  const ep = read("../api/_src/wallet/payout-stats.ts");
  assert.ok(!ep.includes("requireUser") && !ep.includes("requireAdmin"), "the aggregate endpoint is public");
  assert.ok(ep.includes("publicView(node)"), "the response is built ONLY by the privacy-stripping publicView");
  const wi = read("../api/_src/wallet/index.ts");
  assert.ok(wi.includes('if (action === "payout-stats")'), "the public action precedes the authed switch");
});

test("P148 §8 — Login page and Community Stats render the SAME authoritative component", () => {
  const dash = read("../client/src/pages/Dashboard.tsx");
  const auth = read("../client/src/pages/AuthPage.tsx");
  assert.ok(dash.includes('import PayoutCounter from "@/components/PayoutCounter";') && dash.includes('<PayoutCounter variant="panel" />'), "Community Stats placement");
  assert.ok(auth.includes('import PayoutCounter from "@/components/PayoutCounter";') && (auth.match(/<PayoutCounter variant="compact" \/>/g) || []).length === 2, "Login placement (desktop hero + mobile)");
  const comp = read("../client/src/components/PayoutCounter.tsx");
  assert.ok(comp.includes('fetch("/api/payout-stats"'), "one shared authoritative source");
  assert.ok(comp.includes("statsInflight") && comp.includes("STATS_TTL_MS"), "mounted instances share ONE request per TTL");
});

test("P148 §9 — count-up animation exists and respects prefers-reduced-motion", () => {
  const comp = read("../client/src/components/PayoutCounter.tsx");
  assert.ok(comp.includes("useReducedMotion()"), "reduced-motion is read");
  assert.ok(comp.includes("requestAnimationFrame") && comp.includes("1 - Math.pow(1 - p, 3)"), "rAF count-up with easeOutCubic");
  // P149 redesign: the counter is now a mechanical digit-cell odometer (CSS
  // one-shot roll animations instead of transform transitions) — the SAME
  // reduced-motion guarantees, equivalent pins:
  // P154 — cells are motion springs now; reduced motion lands on the real
  // digit instantly (equivalent pin):
  assert.ok(comp.includes("el.style.transform = `translateY(${(0.15 - to) * rowPx}px)`; // no forced animation"), "digit cells land instantly under reduced motion");
  assert.ok(comp.includes("if (reduced) {"), "count-up jumps straight to the value under reduced motion");
  const css = read("../client/src/index.css");
  assert.ok(css.includes("@media (prefers-reduced-motion: reduce)") && css.includes(".p149-strip"), "the CSS animations collapse under reduced motion");
  assert.ok(comp.includes("!reduced &&"), "the LIVE pulse goes static under reduced motion");
});

test("P148 §10 — an empty database honestly displays zero", () => {
  const view = publicView(null);
  assert.deepEqual(view, { ok: true, totalPaidUsd: 0, successfulCount: 0, updatedAt: null });
  const seed = seedStatsFromWithdrawals(null);
  assert.equal(seed.totalPaidUsdCents, 0);
  assert.equal(seed.successfulCount, 0);
  assert.equal(applySeedToStats(null, seed), seed);
  assert.equal(applySeedToStats(seed, seed), undefined); // a concurrent seed skips
  const ep = read("../api/_src/wallet/payout-stats.ts");
  assert.ok(ep.includes("if (!node) {"), "the first read seeds the aggregate once");
});
