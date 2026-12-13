/**
 * PHASE 95 — Instant-account payout regression + dispatch contract.
 * Root cause fixed this phase: "payout-summary" was missing from the trading
 * GET_ACTIONS whitelist → every payout panel got HTTP 405 → the generic
 * "Something went wrong" state. These tests pin BOTH layers.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  payoutSummary, validatePayoutRequest, inferAccountKind,
  PAYOUT_SETTINGS_DEFAULTS, type PayoutAccount, type PayoutLedgerRow, type PayoutSettings,
} from "../shared/prop-payout-core.ts";

const S: PayoutSettings = { ...PAYOUT_SETTINGS_DEFAULTS }; // min $50 · cooldown 14d · split 80
const NOW = 1_800_000_000_000;

// the EXACT account from the user's production screenshot
const instant10k = (over: Partial<PayoutAccount> = {}): PayoutAccount => ({
  type: "CHALLENGE",
  status: "active", // Instant accounts are born funded — active ≡ funded
  rules: { dailyLossLimitPct: 3, maxDrawdownPct: 6, profitTargetPct: 100, minTradingDays: 0, maxLotsTotal: null, maxLotsPerOrder: null, maxOpenPositions: null, maxTradingDays: 365 },
  kind: "instant" as const,
  adminSuspended: false,
  burnAfterPayout: false, // "Kept after payout" — as purchased
  balance: 10_082.46, startingBalance: 10_000, // +$82.46 realized, as shown
  ...over,
});

const ledger = (rows: Array<Partial<PayoutLedgerRow> & { id: string }>): PayoutLedgerRow[] =>
  rows.map((r) => ({ status: "paid", amountUsd: 0, createdAt: NOW - 1000, paidAt: null, ...r }) as PayoutLedgerRow);

test("95.kind · Instant detected from kind field, rules-signature and label", () => {
  assert.equal(inferAccountKind(instant10k()), "instant");
  const noKind = instant10k(); (noKind as any).kind = undefined;
  assert.equal(inferAccountKind(noKind), "instant"); // rules signature (profitTarget 0, minDays 0)
  assert.equal(inferAccountKind({ ...instant10k(), kind: null, rules: undefined, label: "Instant $10,000" } as any), "instant");
});

test("95.eligible · Instant $10,000 ACTIVE +$82.46 — eligible WITHOUT any phase/target", () => {
  const sm = payoutSummary(instant10k(), [], S, NOW);
  assert.equal(sm.kind, "instant");
  assert.equal(sm.eligible, true, `reason=${sm.reason}`);
  assert.equal(sm.reason, null); // no challenge-phase reason may appear
  assert.equal(sm.realizedProfit, 82.46);
  assert.equal(sm.traderShare, 65.96); // 80% split — floor2(82.46*0.8)=65.96
  assert.equal(sm.availableUsd, 65.96);
});

test("95.capital · the $10,000 starting capital is NEVER withdrawable", () => {
  const sm = payoutSummary(instant10k({ balance: 10_000 }), [], S, NOW);
  assert.equal(sm.realizedProfit, 0);
  assert.equal(sm.availableUsd, 0); // capital alone is never eligible
  const v = validatePayoutRequest(sm, 100);
  assert.equal(v.ok, false); // withdrawing capital is rejected server-side
});

test("95.zero · zero realized profit → ineligible with available 0", () => {
  const sm = payoutSummary(instant10k({ balance: 10_000 }), [], S, NOW);
  assert.equal(sm.availableUsd, 0);
  const v = validatePayoutRequest(sm, null);
  assert.equal(v.ok, false);
});

test("95.floating · floating-only profit must NOT count (balance unchanged)", () => {
  const sm = payoutSummary(instant10k({ balance: 10_000, equity: 10_300 } as any), [], S, NOW);
  assert.equal(sm.realizedProfit, 0); // equity is ignored — closed profit only
  assert.equal(sm.availableUsd, 0);
});

test("95.paid · previous payouts reduce the withdrawable share", () => {
  const sm = payoutSummary(instant10k(), ledger([{ id: "p1", amountUsd: 30 }]), S, NOW);
  assert.equal(sm.paidTotal, 30);
  assert.equal(sm.availableUsd, 35.96); // 65.96 − 30
});

test("95.pending · a pending reservation is locked (no double withdrawal)", () => {
  const sm = payoutSummary(instant10k(), ledger([{ id: "p1", status: "pending" as const, amountUsd: 65.97 }]), S, NOW);
  assert.equal(sm.reservedUsd, 65.97);
  assert.equal(sm.availableUsd, 0);
  const v = validatePayoutRequest(sm, 10);
  assert.equal(v.ok, false);
});

test("95.keep · Kept-after-payout stays eligible and keeps the flag", () => {
  const sm = payoutSummary(instant10k({ burnAfterPayout: false }), [], S, NOW);
  assert.equal(sm.eligible, true);
  assert.equal(sm.burnAfterPayout, false);
});

test("95.burn · Burn-after-payout is preserved in the summary", () => {
  const sm = payoutSummary(instant10k({ burnAfterPayout: true }), [], S, NOW);
  assert.equal(sm.burnAfterPayout, true);
  assert.equal(sm.eligible, true); // burn/keep never affects eligibility
});

test("95.state · failed/suspended instant accounts stay ineligible", () => {
  assert.equal(payoutSummary(instant10k({ status: "failed" as any }), [], S, NOW).reason, "FAILED_ACCOUNT");
  assert.equal(payoutSummary(instant10k({ adminSuspended: true }), [], S, NOW).reason, "SUSPENDED");
});

test("95.dispatch · payout-summary is GET-routable (the P95 root cause)", async () => {
  // source-level contract (the api bundle cannot be imported in the node
  // test runner — the FIX lives in the GET_ACTIONS literal, so assert that)
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../api/_src/trading/index.ts", import.meta.url), "utf-8");
  const m = src.match(/TRADING_GET_ACTIONS = new Set\(\[([^\]]+)\]\)/);
  assert.ok(m, "TRADING_GET_ACTIONS literal must exist");
  const actions = m[1].split(",").map((x) => x.trim().replace(/"/g, ""));
  assert.ok(actions.includes("payout-summary"), "payout-summary must be a GET action");
  for (const legacy of ["accounts", "history", "challenge-types"]) assert.ok(actions.includes(legacy));
});
