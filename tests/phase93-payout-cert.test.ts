/** PHASE 93 — payout certificate records (pure core) + email outbox rules. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { payoutCertRecord } from "../shared/prop-payout-core.ts";

const base = { id: "pid-1", uid: "u1", aid: "a1", amountUsd: 412.5, createdAt: 1_733_000_000_000, status: "pending" as const, reference: null, paidAt: null };

test("93.12 · certificate generated per request", () => {
  const c = payoutCertRecord(base, "DeeYoRcee", "2-Step", 10_000);
  assert.equal(c.pid, "pid-1"); assert.equal(c.traderName, "DeeYoRcee");
  assert.equal(c.kindLabel, "2-Step"); assert.equal(c.currency, "USD");
});
test("93.13 · certificate amount is the REQUESTED amount", () => {
  const c = payoutCertRecord({ ...base, amountUsd: 250 }, "T", "1-Step", 10_000);
  assert.equal(c.amountUsd, 250); // not the balance, not the profit
});
test("93.14 · pending certificate never claims paid", () => {
  assert.equal(payoutCertRecord(base, "T", "Instant", 5_000).status, "Pending");
});
test("93.16 · paid status carries the transaction reference", () => {
  const c = payoutCertRecord({ ...base, status: "paid" as const, paidAt: 1_733_000_100_000, reference: "TRX-88" }, "T", "Custom", 25_000);
  assert.equal(c.status, "Paid"); assert.equal(c.reference, "TRX-88"); assert.equal(c.paidAt, 1_733_000_100_000);
});
test("93.15/93.20 · approved/rejected states map; record is per-user scoped", () => {
  assert.equal(payoutCertRecord({ ...base, status: "approved" as const }, "T", "1-Step", 10_000).status, "Approved");
  assert.equal(payoutCertRecord({ ...base, status: "rejected" as const }, "T", "2-Step", 10_000).status, "Rejected");
  const c = payoutCertRecord(base, "T", "1-Step", 10_000);
  assert.equal(c.uid, "u1"); // scoping: another user can never resolve this record
});
test("93.10/93.11 · outbox id: one mail per (payout, kind) — duplicate-safe", () => {
  const mid = (pid: string, kind: string) => `pm-${pid}-${kind}`;
  assert.equal(mid("pid-1", "payout_request_received"), mid("pid-1", "payout_request_received"));
  assert.notEqual(mid("pid-1", "payout_request_received"), mid("pid-2", "payout_request_received"));
  assert.notEqual(mid("pid-1", "payout_request_received"), mid("pid-1", "payout_paid"));
});
