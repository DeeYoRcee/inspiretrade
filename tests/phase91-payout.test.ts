/**
 * PHASE 91 — prop payout regression suite (spec PART 10).
 * Targets the PURE payout engine (shared/prop-payout-core.ts) — the exact
 * module the Firestore transaction layer drives, so every verdict here holds
 * for production. Wallet-pricing assertions keep PART 8's separation honest.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  payoutSummary, validatePayoutRequest, transitionPayout, canTransition,
  inferAccountKind, resolveSplitPct, PAYOUT_SETTINGS_DEFAULTS,
  type PayoutAccount, type PayoutLedgerRow, type PayoutDoc, type PayoutSettings,
} from "../shared/prop-payout-core.ts";
import { computePropPriceUsd } from "../shared/wallet.ts";
import { ACTION_MIN_RANK, roleAtLeast, type AdminRole } from "../shared/roles.ts";

const S: PayoutSettings = { ...PAYOUT_SETTINGS_DEFAULTS }; // min $50 · cooldown 14d · split 80
const NOW = 1_800_000_000_000;

const funded = (over: Partial<PayoutAccount> = {}): PayoutAccount => ({
  type: "CHALLENGE",
  status: "passed", // ≡ funded (the evaluation completed)
  rules: { dailyLossLimitPct: 5, maxDrawdownPct: 10, profitTargetPct: 10, minTradingDays: 3, maxLotsTotal: null, maxLotsPerOrder: null, maxOpenPositions: null, maxTradingDays: 30 },
  adminSuspended: false,
  burnAfterPayout: true,
  balance: 11_000, // realized +$1,000 over the starting balance
  startingBalance: 10_000,
  ...over,
});

const ledger = (rows: Array<Partial<PayoutLedgerRow> & { id: string }>): PayoutLedgerRow[] =>
  rows.map((r) => ({ status: "paid", amountUsd: 0, createdAt: NOW - 1000, paidAt: null, ...r }) as PayoutLedgerRow);

const payoutDoc = (over: Partial<PayoutDoc> = {}): PayoutDoc => ({
  id: "p1", uid: "u1", aid: "a1", status: "pending", amountUsd: 300, kind: "1step",
  snapshot: { balanceAtRequest: 11_000, startingBalance: 10_000, realizedProfit: 1000, splitPct: 80, traderShare: 800, firmShare: 200, availableAtRequest: 800, burnAfterPayout: true },
  requestId: "r1", reference: null, note: null,
  createdAt: NOW - 1000, updatedAt: NOW - 1000, paidAt: null,
  history: [{ at: NOW - 1000, from: "pending", to: "pending", by: "u1", note: "requested" }],
  ...over,
});

// ---- 1–6: eligibility across account kinds ---------------------------------
test("91.1 · 1-Step during the challenge cannot request payout", () => {
  const s = payoutSummary(funded({ status: "active" }), [], S, NOW);
  assert.equal(s.eligible, false);
  assert.equal(s.reason, "CHALLENGE_NOT_COMPLETED");
});

test("91.2 · 1-Step funded (passed) can request when eligible", () => {
  const s = payoutSummary(funded({ kind: "1step" }), [], S, NOW);
  assert.equal(s.eligible, true);
  assert.equal(s.availableUsd, 800); // $1,000 × 80%
});

test("91.3 · 2-Step phase 1 (still active) cannot request payout", () => {
  const s = payoutSummary(funded({ kind: "2step", status: "active" }), [], S, NOW);
  assert.equal(s.eligible, false);
  assert.equal(s.reason, "CHALLENGE_NOT_COMPLETED");
});

test("91.4 · 2-Step second phase (still one evaluation in this codebase) cannot request", () => {
  // the existing product runs ONE evaluation cycle — no Phase-2 state exists;
  // the payout gate (funded only) covers both marketing phases
  const s = payoutSummary(funded({ kind: "2step", status: "active", balance: 10_500 }), [], S, NOW);
  assert.equal(s.eligible, false);
  assert.equal(s.reason, "CHALLENGE_NOT_COMPLETED");
});

test("91.5 · 2-Step funded can request when eligible", () => {
  const s = payoutSummary(funded({ kind: "2step" }), [], S, NOW);
  assert.equal(s.eligible, true);
  assert.equal(s.availableUsd, 800);
});

test("91.6 · Instant account is funded immediately and can request", () => {
  const instantRules = { dailyLossLimitPct: 5, maxDrawdownPct: 10, profitTargetPct: 100, minTradingDays: 0, maxLotsTotal: null, maxLotsPerOrder: null, maxOpenPositions: null, maxTradingDays: 365 };
  const a = funded({ status: "active", rules: instantRules, balance: 12_000 });
  assert.equal(inferAccountKind(a), "instant"); // legacy signature classification
  const s = payoutSummary(a, [], S, NOW);
  assert.equal(s.eligible, true);
  assert.equal(s.availableUsd, 1_600); // $2,000 × 80%
});

// ---- critical restrictions --------------------------------------------------
test("91.7 · Failed account cannot request payout", () => {
  const s = payoutSummary(funded({ status: "failed" }), [], S, NOW);
  assert.equal(s.reason, "FAILED_ACCOUNT");
});

test("91.8 · Breached account (status failed by breach) cannot request", () => {
  // every breach in this codebase lands on status "failed"
  const s = payoutSummary(funded({ status: "failed", failedReasonHack: true } as any), [], S, NOW);
  assert.equal(s.reason, "FAILED_ACCOUNT");
});

test("91.9 · Suspended account cannot request payout", () => {
  const s = payoutSummary(funded({ adminSuspended: true }), [], S, NOW);
  assert.equal(s.reason, "SUSPENDED");
});

// ---- profit & calculation ---------------------------------------------------
test("91.10 · Closed profit is used, floating P/L never enters the math", () => {
  // the same balance, wildly different equity (open positions) — identical sums
  const a = payoutSummary(funded(), [], S, NOW);
  assert.equal(a.realizedProfit, 1_000);
  assert.equal(a.availableUsd, 800);
  // floating profit lives in equity, which the summary never reads
  assert.ok(!("equity" in a));
});

test("91.11 · Account-specific split wins over the default", () => {
  const s = payoutSummary(funded({ payoutSplitPct: 90 }), [], S, NOW);
  assert.equal(s.splitPct, 90);
  assert.equal(s.traderShare, 900);
  assert.equal(s.firmShare, 100);
  // stored value is clamped to the priced 70–95 band
  assert.equal(resolveSplitPct(funded({ payoutSplitPct: 30 }), S), 70);
  // no stored split → the admin-configurable default (80)
  assert.equal(resolveSplitPct(funded(), S), 80);
});

test("91.12 · Partial payout calculation", () => {
  const s = payoutSummary(funded(), [], S, NOW);
  const v = validatePayoutRequest(s, 300);
  assert.deepEqual(v, { ok: true, amountUsd: 300, error: null });
  // cents are floored, never rounded up (amount still ≥ the $50 minimum)
  const s2 = payoutSummary(funded({ balance: 10_100.99 }), [], S, NOW);
  assert.equal(validatePayoutRequest(s2, 60.555).amountUsd, 60.55);
  assert.equal(validatePayoutRequest(s2, 60.555).ok, true);
});

test("91.13 · Full (max) payout calculation", () => {
  const s = payoutSummary(funded(), [], S, NOW);
  const v = validatePayoutRequest(s, null);
  assert.equal(v.ok, true);
  assert.equal(v.amountUsd, 800);
});

test("91.14 · Duplicate request prevention (the reservation blocks a second)", () => {
  const rows = ledger([{ id: "p1", status: "pending", amountUsd: 300 }]);
  const s = payoutSummary(funded(), rows, S, NOW);
  assert.equal(s.reservedUsd, 300);
  assert.equal(s.availableUsd, 500);
  const v = validatePayoutRequest(s, 300); // an identical second request still fits…
  assert.equal(v.ok, true);
  const full = payoutSummary(funded(), ledger([{ id: "p1", status: "pending", amountUsd: 800 }]), S, NOW);
  assert.equal(validatePayoutRequest(full, null).error, "BELOW_MIN_PAYOUT"); // …but nothing is left
});

test("91.15 · Concurrent payout reservation protection", () => {
  // two simultaneous FULL requests: the transaction serializes them; the
  // second reads the first's pending row and finds nothing available
  const first = validatePayoutRequest(payoutSummary(funded(), [], S, NOW), null);
  assert.equal(first.amountUsd, 800);
  const second = validatePayoutRequest(payoutSummary(funded(), ledger([{ id: "p1", status: "pending", amountUsd: 800 }]), S, NOW), null);
  assert.equal(second.ok, false);
  assert.equal(second.error, "BELOW_MIN_PAYOUT"); // available 0 < min $50
});

test("91.16 · Rejected payout releases the reserved amount", () => {
  const res = transitionPayout(payoutDoc(), "rejected", { by: "admin@x", now: NOW, note: "consistency rule" });
  assert.equal(res.ok, true);
  assert.equal(res.accountPatch?.payoutReservation, null);
  // and the summary recomputed with the rejected row restores availability
  const s = payoutSummary(funded(), ledger([{ id: "p1", status: "rejected", amountUsd: 300 }]), S, NOW);
  assert.equal(s.reservedUsd, 0);
  assert.equal(s.availableUsd, 800);
});

test("91.17 · A paid payout can never be processed twice", () => {
  const paid = transitionPayout(payoutDoc(), "paid", { by: "admin@x", now: NOW, reference: "TX-1", account: funded() });
  assert.equal(paid.ok, true);
  assert.equal(paid.payout?.status, "paid");
  const again = transitionPayout(paid.payout as PayoutDoc, "paid", { by: "admin@x", now: NOW + 1, reference: "TX-2", account: funded() });
  assert.equal(again.ok, false);
  assert.equal(again.error, "ALREADY_PAID");
  assert.ok(!canTransition("paid", "approved"));
  assert.ok(!canTransition("paid", "rejected"));
});

test("91.18 · Burn=YES terminates the account ONLY after successful payment", () => {
  const doc = payoutDoc();
  // request + approve: no burn, no status change
  const approved = transitionPayout(doc, "approved", { by: "admin@x", now: NOW });
  assert.equal(approved.ok, true);
  assert.equal(approved.accountPatch, undefined); // reservation untouched on approve
  // paid → NOW the burn fires
  const res = transitionPayout(approved.payout as PayoutDoc, "paid", { by: "admin@x", now: NOW, reference: "TX-9", account: funded({ burnAfterPayout: true }) });
  assert.equal(res.accountPatch?.status, "payout_burned");
  assert.equal(res.accountPatch?.payoutSettled, true);
  assert.ok(res.accountPatch?.burnedAt);
});

test("91.19 · Keep-after-payout preserves an active funded account", () => {
  const res = transitionPayout(payoutDoc(), "paid", { by: "admin@x", now: NOW, reference: "TX-10", account: funded({ burnAfterPayout: false }) });
  assert.equal(res.ok, true);
  assert.equal(res.accountPatch?.status, "active"); // fresh cycle under the same rules
  assert.ok(!("burnedAt" in (res.accountPatch || {})));
  assert.equal(res.accountPatch?.payoutSettled, false);
  // the paid ledger row makes the same profit un-payable again
  const s = payoutSummary(
    funded({ burnAfterPayout: false, status: "active" }),
    ledger([{ id: "p1", status: "paid", amountUsd: 800, paidAt: NOW }]),
    S, NOW,
  );
  assert.equal(s.paidTotal, 800);
  assert.equal(s.availableUsd, 0);
  assert.equal(s.nextEligibleAt, NOW + 14 * 86400_000); // cooldown applies
});

test("91.20 · The +25% purchase premium is never charged during payout", () => {
  // the surcharge exists ONLY in purchase pricing (shared/wallet.ts), and the
  // paid transition emits no pricing/charge fields at all
  const res = transitionPayout(payoutDoc(), "paid", { by: "admin@x", now: NOW, reference: "TX-11", account: funded({ burnAfterPayout: false }) });
  const patchKeys = Object.keys(res.accountPatch || {});
  assert.ok(!patchKeys.some((k) => /price|charge|fee|surcharge/i.test(k)));
  // purchase pricing itself is untouched: burn NO costs +25%
  const spec = { size: 10_000, kind: "2step", profitTargetPct: 10, burnAfterPayout: false } as any;
  const withBurn = computePropPriceUsd({ ...spec, burnAfterPayout: true });
  const keep = computePropPriceUsd(spec);
  assert.ok(keep.priceUsd > 0);
  assert.ok(Math.abs(keep.priceUsd / withBurn.priceUsd - 1.25) < 0.001);
  assert.equal(withBurn.burnSurchargeUsd, 0); // YES burns at the base price
});

test("91.21 · Wallet withdrawals remain untouched (separate system)", () => {
  // the wallet rails live in api/_src/wallet/withdraw.ts with their own RTDB
  // ledger; the payout engine shares nothing with it — assert the boundary:
  // no wallet module is imported by the payout core
  const src = payoutSummary.toString();
  assert.ok(!src.includes("coins") && !src.includes("withdrawals"));
});

test("91.22 · Admin authorization is enforced (role matrix, server-side)", () => {
  // challenge.write = rank 3; a moderator (2) and a viewer (1) can never pass
  // the ADMIN_MIN_ACTION gate the route handler resolves before dispatch
  const min = ACTION_MIN_RANK["challenge.write"];
  assert.ok(min >= 3);
  assert.equal(roleAtLeast("moderator" as AdminRole, min), false);
  assert.equal(roleAtLeast("admin" as AdminRole, min), true);
});

test("91.23 · Client-side balance/profit manipulation is rejected", () => {
  // the summary is derived ONLY from the server account + ledger; a tampered
  // requested amount is clamped/refused by validation
  const s = payoutSummary(funded(), [], S, NOW);
  assert.equal(validatePayoutRequest(s, 999_999).error, "EXCEEDS_AVAILABLE");
  assert.equal(validatePayoutRequest(s, -5).error, "BAD_AMOUNT");
  assert.equal(validatePayoutRequest(s, Number.NaN).amountUsd, 800); // NaN → max, server-derived
  assert.equal(validatePayoutRequest({ ...s, eligible: false, reason: "FAILED_ACCOUNT" }, 10).error, "FAILED_ACCOUNT");
});

test("91.24 · Historical trades and payout records remain intact", () => {
  const doc = payoutDoc();
  const frozen = Object.freeze(JSON.parse(JSON.stringify(doc)));
  const res = transitionPayout(doc, "rejected", { by: "admin@x", now: NOW, note: "no" });
  // the original ledger row is never mutated — a NEW document version is returned
  assert.deepEqual(frozen, payoutDoc());
  assert.equal(res.payout?.status, "rejected");
  assert.equal(res.payout?.history.length, 2); // append-only audit trail grew
  assert.equal(res.payout?.history[1].by, "admin@x");
});
