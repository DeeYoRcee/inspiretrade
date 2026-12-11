/**
 * P139 — withdrawal approve/reject brought to the deposit-flow standard
 * (required rejection reason, stored payout reference, user notifications +
 * support-thread messages), the AI-enhanced 4K wallpapers, and regression
 * pins for the P138 deposit fix and the Firebase security model.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";

const base = "../";
const read = (p: string): string => readFileSync(fileURLToPath(new URL(base + p, import.meta.url)), "utf8");
const size = (p: string): number => statSync(fileURLToPath(new URL(base + p, import.meta.url))).size;

test("P139 §1 — withdrawal approval/rejection (server)", () => {
  const s = read("api/_src/admin/withdrawals.ts");
  // honest rejection: reason required, stored, reaches the user
  assert.ok(s.includes('action === "rejected" && reason.length < 3'), "reject requires a reason");
  assert.ok(s.includes("REASON_REQUIRED"), "the reason error code is explicit");
  assert.ok(s.includes("reason: action === \"rejected\" ? reason : null"), "the reason is stored on the row");
  assert.ok(s.includes("payoutRef: action === \"paid\" && payoutRef ? payoutRef : null"), "optional payout reference stored");
  // exactly-once refund, deduct-at-request model untouched
  assert.equal((s.match(/economy\//g) || []).length, 1, "the ONLY balance write is the rejected-refund");
  assert.ok(s.includes('if (action === "rejected") {'), "the refund sits inside the rejected branch only");
  assert.ok(s.includes('!["pending", "processing"].includes(cur.status)'), "the atomic pending/processing claim is intact");
  // user channels
  assert.ok(s.includes("notifications/${targetUid}/withdraw_${id}"), "the notification center is written");
  assert.ok(s.includes("supportInbox/${targetUid}`).push"), "the support thread is written");
  assert.ok(s.includes("has been refunded to your balance"), "the rejection message states the refund");
  assert.ok(s.includes("payoutRef: current.payoutRef || null"), "the ledger carries the payout reference");
});

test("P139 §2 — deposit approval/rejection regression pins (P138 fix intact)", () => {
  const s = read("api/_src/admin/deposits.ts");
  assert.ok(!s.includes("current?.kind"), "no TDZ reference (P138 fix holds)");
  assert.ok(s.includes("cur?.kind !== \"prop\""), "the transaction callback reads its own value");
  assert.equal((s.match(/economy\//g) || []).length, 1, "the ONLY balance write is the approve-credit");
  assert.ok(s.includes('cur.status !== "pending"'), "the atomic pending claim is intact");
  const w = read("api/_src/wallet/deposit.ts");
  assert.ok(w.includes("MIN_DEPOSIT") && w.includes("MAX_DEPOSIT"), "server-side amount bounds");
  assert.ok(w.includes("AMOUNT_TOO_SMALL") && w.includes("AMOUNT_TOO_LARGE"), "amount validation errors");
  const r = read("api/_src/wallet/withdraw.ts");
  assert.ok(r.includes("decrementAmount"), "withdrawal deducts AT REQUEST time (no double deduction on approval)");
  assert.ok(r.includes("INSUFFICIENT_BALANCE"), "insufficient-balance guard");
});

test("P139 §3 — owner panel: withdrawal reject dialog + busy guards", () => {
  const a = read("client/src/pages/AdminPage.tsx");
  assert.ok(a.includes("wdRejectRow"), "the withdrawal reject-reason dialog state exists");
  assert.ok(a.includes("wdRejectReason.trim().length < 3 || actMutation.isPending"), "reason gate + busy disable");
  assert.ok(a.includes('action: "rejected", reason: wdRejectReason.trim()'), "the mutation carries the reason");
  assert.ok(a.includes('onClick={() => actMutation.mutate({ uid: w.uid, id: w.id, action: "paid" })}'), "mark-paid stays one click");
  // P150 — the busy guards upgraded from a global flag to PER-ROW acting
  // state (the clicked row spins; mark-paid, the reject trigger and the
  // settlement retry all block while one action is in flight):
  assert.equal((a.match(/disabled=\{actingWd !== null\}/g) || []).length, 3, "all three withdrawal buttons block double clicks while busy");
});

test("P139 §4 — Firebase security model (rules parsed, not guessed)", () => {
  const rules = (JSON.parse(read("database.rules.json")) as any).rules;
  const denied = (path: string) => {
    const node = path.split("/").reduce((acc: any, seg: string) => acc?.[seg], rules as any);
    assert.ok(node, `rules node ${path} exists`);
    // deny may sit on the node itself or on its $-parameter child (e.g. $uid)
    const write = node[".write"] ?? Object.entries(node).find(([k]) => k.startsWith("$"))?.[1]?.[".write"];
    assert.equal(write, false, `${path} client write denied`);
  };
  denied("economy");
  denied("inventory");
  denied("depositRequests");
  denied("withdrawals");
  denied("depositReceipts");
  denied("orders");
  assert.equal(rules["depositReceipts"][".read"], false, "receipts unreadable by clients");
});

test("P139 §5 — the wallpapers are the AI-enhanced 4K renders", () => {
  for (const [f, min] of [
    ["client/public/backgrounds/fallen-crown.jpg", 300000],
    ["client/public/backgrounds/crimson-moon.jpg", 500000],
    ["client/public/backgrounds/gt3-rs.jpg", 220000],
  ] as const) {
    const buf = readFileSync(fileURLToPath(new URL(base + f, import.meta.url)));
    assert.ok(buf[0] === 0xff && buf[1] === 0xd8, `${f} is a real JPEG`);
    assert.ok(size(f) >= min, `${f} carries the AI render (${size(f)} >= ${min})`);
  }
  // P143 — the AI 4K renders now serve the profile catalog only
  const pb = read("client/src/lib/profile-backgrounds.tsx");
  assert.ok(pb.includes('"/backgrounds/fallen-crown.jpg"'), "AI renders live in the profile catalog");
  const pc = read("client/src/components/terminal/PriceChart.tsx");
  assert.ok(pc.includes("mergedSettings.bgOpacity ?? 0.78"), "terminal 78% default holds (P152 clarity pass)");
});
