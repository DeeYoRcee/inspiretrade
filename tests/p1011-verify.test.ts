/**
 * PHASE 101.1 — verification & stabilization tests: the referral window
 * matrix, overwrite/other-device rules, and the withdrawal / commission /
 * reversal edge cases. Pure decisions run against shared/referral.ts and
 * partner-core.ts; wiring checks assert the deployed guards.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { referralClaimVerdict, shouldAttemptReferralApply, ATTRIBUTION_WINDOW_MS } from "../shared/referral.ts";

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000; // fixed clock — deterministic matrix

// ---------------------------------------------------------------------------
// D1 — the 30-day attribution window matrix (registration-time measured)
// ---------------------------------------------------------------------------
test("P101.1 registration within the 30-day window claims — 1h, 24h, 7d, 29d", () => {
  for (const [label, delay] of [["1h", 3600e3], ["24h", DAY], ["7d", 7 * DAY], ["29d", 29 * DAY]] as Array<[string, number]>) {
    const v = referralClaimVerdict({ clickedAt: NOW, accountCreatedAt: NOW + delay, now: NOW + delay + DAY });
    assert.ok(v.ok, `${label}: registration ${label} after the click must claim`);
  }
});

test("P101.1 registration after 30 days is REFERRAL_EXPIRED (window not shortened)", () => {
  const v = referralClaimVerdict({ clickedAt: NOW, accountCreatedAt: NOW + 30 * DAY + 1, now: NOW + 30 * DAY + 1 });
  assert.equal(v.ok, false);
  assert.equal(v.ok ? "" : v.reason, "expired");
  assert.equal(ATTRIBUTION_WINDOW_MS, 30 * DAY, "the window is exactly 30 days — not 24h");
});

test("P101.1 expired attribution: a claim attempt long after an expired click is refused", () => {
  // click 40 days ago, account created 5 days ago → the registration happened
  // 35 days AFTER the click, far outside the 30-day window → refused even
  // though the client is presenting the code "now"
  const v = referralClaimVerdict({ clickedAt: NOW - 40 * DAY, accountCreatedAt: NOW - 5 * DAY, now: NOW });
  assert.equal(v.ok, false);
  assert.equal(v.ok ? "" : v.reason, "expired");
  // ...while a claim for an account registered 1 day after that same click
  // (retry long after) still succeeds — the window measures REGISTRATION
  const retry = referralClaimVerdict({ clickedAt: NOW - 40 * DAY, accountCreatedAt: NOW - 39 * DAY, now: NOW });
  assert.ok(retry.ok, "registration inside the window claims, even on a late retry");
});

test("P101.1 transient failure at registration: retry AFTER the window still claims", () => {
  // registered day 29 (inside the window), network died, retry on day 45 —
  // the decision is measured on REGISTRATION TIME, so the claim succeeds.
  // This is exactly the case the old 24h client guard silently dropped.
  const v = referralClaimVerdict({ clickedAt: NOW, accountCreatedAt: NOW + 29 * DAY, now: NOW + 45 * DAY });
  assert.ok(v.ok, "retry after transient failure must not lose the referral");
});

test("P101.1 retroactive attribution refused: an account OLDER than the click never claims", () => {
  // account created day 0, clicks a partner link day 5 → refused
  const v = referralClaimVerdict({ clickedAt: NOW + 5 * DAY, accountCreatedAt: NOW, now: NOW + 5 * DAY });
  assert.equal(v.ok, false);
  assert.equal(v.ok ? "" : v.reason, "retroactive");
  // 5-minute clock-skew tolerance
  const skew = referralClaimVerdict({ clickedAt: NOW, accountCreatedAt: NOW - 3 * 60e3, now: NOW });
  assert.ok(skew.ok, "small clock skew is tolerated");
});

test("P101.1 legacy rows (no clickedAt) keep claiming; client attempt-guard mirrors the server", () => {
  assert.ok(referralClaimVerdict({ clickedAt: null, accountCreatedAt: NOW - 365 * DAY, now: NOW }).ok, "legacy: no window data");
  assert.ok(shouldAttemptReferralApply({ clickedAt: null, accountCreatedAt: NOW - 365 * DAY, now: NOW }));
  assert.equal(shouldAttemptReferralApply({ clickedAt: NOW + 5 * DAY, accountCreatedAt: NOW, now: NOW }), false, "client skips doomed retroactive calls");
  assert.ok(shouldAttemptReferralApply({ clickedAt: NOW - 29 * DAY, accountCreatedAt: NOW - DAY, now: NOW }), "registered inside window → still attempts");
  assert.equal(shouldAttemptReferralApply({ clickedAt: NOW - 40 * DAY, accountCreatedAt: NOW - 39 * DAY, now: NOW }), false, "expired stored click → no attempt");
});

// ---------------------------------------------------------------------------
// D1 — overwrite / other-device rules (source-verified)
// ---------------------------------------------------------------------------
test("P101.1 capture keeps the FIRST code; a second ?ref= never overwrites it", () => {
  const src = readFileSync(new URL("../client/src/lib/referral.ts", import.meta.url), "utf8");
  assert.ok(src.includes("first valid attribution wins"), "anti-hijack rule documented");
  const capture = src.slice(src.indexOf("export function captureRefFromUrl"));
  assert.ok(capture.includes("if (existing?.code) return;"), "a stored code blocks re-capture");
  assert.ok(src.includes("JSON.stringify({ code, at: Date.now() })"), "capture time stored with the code");
});

test("P101.1 the server refuses claims for accounts that already have a referrer", () => {
  const src = readFileSync(new URL("../api/_src/referral/index.ts", import.meta.url), "utf8");
  // P120 — the claim semantics moved verbatim into referralApplyCore (the
  // db-injected core the behavioral tests drive); the apply branch delegates.
  const apply = src.slice(src.indexOf('if (action === "apply")'), src.indexOf('if (action === "partner-info")'));
  const core = src.slice(src.indexOf("export async function referralApplyCore"), src.indexOf("/**\n * Get (or lazily create)"));
  assert.ok(apply.includes("referralApplyCore(rtdb(), { uid: user.uid, code, clickedAt, accountCreatedAt })"), "the apply branch delegates to the extracted core");
  assert.ok(core.includes("if (cur?.referredBy) return cur;"), "atomic once-per-account claim");
  assert.ok(core.includes("ALREADY_REFERRED"), "409 on double claim (other device, retry, replay)");
  // P101.1 FIX — the win must be detected by a unique claim token: the old
  // value-returning no-op made a re-apply of the SAME code look like a fresh
  // win (RTDB commits no-ops), re-running the counter + case grant.
  assert.ok(core.includes("claimToken"), "unique claim token on the win");
  assert.ok(core.includes("after.claimToken !== claimToken"), "no-op re-apply is refused, not celebrated");
  assert.ok(core.includes("REFERRAL_EXPIRED"), "server-enforced 30-day expiry");
  assert.ok(core.includes("REFERRAL_RETROACTIVE"), "server-enforced no-retroactive rule");
  assert.ok(apply.includes("adminAuth().getUser"), "account creation time read from the ADMIN SDK (not the client)");
  assert.ok(core.includes("SELF_REFERRAL"), "self-referrals stay blocked");
});

// ---------------------------------------------------------------------------
// D2 — withdrawal lifecycle: reserve, reject-return, exactly-once
// ---------------------------------------------------------------------------
test("P101.1 withdrawal: pending-only reserve, minimum, owner transitions exactly-once", () => {
  const partner = readFileSync(new URL("../api/_src/referral/partner.ts", import.meta.url), "utf8");
  const wd = partner.slice(partner.indexOf("export async function partnerWithdraw"));
  assert.ok(wd.includes("NOT_A_PARTNER"), "approved partners only");
  assert.ok(wd.includes("Math.max(MIN_WITHDRAW"), "production minimum preserved");
  assert.ok(/available \* 100\) \/ 100 < amount/.test(wd), "cannot reserve more than Available");
  assert.ok(wd.includes("withdrawToken"), "reserve carries a commit token (no double-reserve)");
  assert.ok(!wd.includes('"pending"\n      amountUsd'), "no commission mutation here");
  // pending commissions can NEVER be withdrawn: the reserve debits ONLY available
  const admin = readFileSync(new URL("../api/_src/admin/partners.ts", import.meta.url), "utf8");
  const wAct = admin.slice(admin.indexOf('if (action === "withdrawal")'));
  assert.ok(wAct.includes("cur.status !== \"pending\""), "owner decision applies to pending requests only (exactly-once)");
  assert.ok(wAct.includes("ALREADY_PROCESSED"), "repeated owner clicks are 409 (until the money move resumes)");
  // P179 — the money move is the stamped, unconditional settleBalanceMove:
  // the old inline refund carried a nonsense `available < amount` abort that
  // silently ATE refunds when concurrent withdrawals drained the bucket (P0)
  assert.ok(wAct.includes("settleBalanceMove(db, uid, wid, act"), "the settlement calls the hardened money move");
  assert.ok(wAct.includes("SETTLEMENT_RETRY"), "an unfinished settlement answers 503, never a fake success");
  // the money-move body lives in the exported settleBalanceMove helper (module
  // scope, above the handler) — assert against the whole file for it
  assert.ok(admin.includes("next.available = Math.round((b.available + amount) * 100) / 100"), "reject returns the reserve to Available (unconditional refund)");
  assert.ok(admin.includes("next.paid = Math.round((b.paid + amount) * 100) / 100"), "paid moves the reserve to the paid balance");
  assert.ok(!/b\.available \+ 1e-9 < amount/.test(admin), "the P0 refund-refusal artifact is gone");
  assert.ok(admin.includes("settled: { ...(b.settled || {})"), "the money move stamps settled/{wid} atomically (exactly once)");
});

// ---------------------------------------------------------------------------
// D3 — commission lifecycle: 72h promotion idempotency + paid/reversed safety
// ---------------------------------------------------------------------------
test("P101.1 the 72h pending→available promotion is idempotent and reversible-safe", () => {
  const ledger = readFileSync(new URL("../api/_src/lib/partner-ledger.ts", import.meta.url), "utf8");
  const promote = ledger.slice(ledger.indexOf("export async function promotePartnerPending"), ledger.indexOf("export async function reversePartnerCommission"));
  assert.ok(promote.includes("cur.status !== \"pending\""), "only pending rows promote (repeated reads are no-ops)");
  assert.ok(promote.includes("promoteToken"), "commit token — one promotion exactly once");
  assert.ok(promote.includes("applyCommissionTransition(b, \"pending\", \"available\""), "balance move pending→available");
  const release = ledger.slice(ledger.indexOf("export async function releasePartnerCommission"));
  assert.ok(release.includes("cur.status !== \"pending\""), "owner Release only touches pending rows");
  assert.ok(release.includes("NOT_PENDING"), "release of a non-pending row is refused");
  const reverse = ledger.slice(ledger.indexOf("export async function reversePartnerCommission"), ledger.indexOf("export async function releasePartnerCommission"));
  assert.ok(reverse.includes('cur.status === "paid" || cur.status === "reversed"'), "paid/reversed rows refuse reversal");
  assert.ok(reverse.includes("ALREADY_PAID"), "the refusal is explicit for the owner UI");
});

test("P101.1 suspended/pending/rejected partners and free accounts never earn", () => {
  const orders = readFileSync(new URL("../api/_src/wallet/orders.ts", import.meta.url), "utf8");
  assert.ok(orders.includes("creditPartnerCommission"), "both rails call the decision point");
  const core = readFileSync(new URL("../api/_src/lib/partner-core.ts", import.meta.url), "utf8");
  const decide = core.slice(core.indexOf("export function shouldCreateCommission"));
  assert.ok(decide.includes('referrerStatus !== "approved"'), "only approved partners earn");
  assert.ok(decide.includes("referrerUid === customerUid"), "self-referral at the decision point");
  assert.ok(decide.includes("isEligiblePurchase(kind, priceUsd)"), "kind + real price eligibility");
  // no commission for manual grants: the admin spawn path must NOT import the hook
  const store = readFileSync(new URL("../api/_src/trading/store.ts", import.meta.url), "utf8");
  assert.ok(!store.includes("creditPartnerCommission"), "manually granted accounts never create commissions");
});

// ---------------------------------------------------------------------------
// D5 — owner authorization cannot be weakened
// ---------------------------------------------------------------------------
test("P101.1 partner admin surface stays behind requireAdmin", () => {
  const partners = readFileSync(new URL("../api/_src/admin/partners.ts", import.meta.url), "utf8");
  assert.ok(partners.includes("await requireAdmin(req)"), "every GET/POST owner action gated");
  const dispatcher = readFileSync(new URL("../api/_src/admin/index.ts", import.meta.url), "utf8");
  assert.ok(dispatcher.includes('case "partners"'), "dispatcher wired");
  const firebase = readFileSync(new URL("../api/_src/lib/firebase.ts", import.meta.url), "utf8");
  assert.ok(firebase.includes("resolveAdminRole"), "role resolution untouched");
});

// ---------------------------------------------------------------------------
// P101.3 — XAUUSDT PnL fix + terminal UI changes
// ---------------------------------------------------------------------------
test("P101.3 USDT/USDC quote currencies convert 1:1 to USD (XAUUSDT PnL was $0)", async () => {
  const { convQuoteToUsd, positionPnlUsd } = await import("../shared/trading-engine.ts");
  const { getInstrument } = await import("../shared/terminal.ts");
  assert.equal(convQuoteToUsd("USDT", {}), 1, "USDT is 1:1 USD");
  assert.equal(convQuoteToUsd("USDC", {}), 1, "USDC is 1:1 USD");
  const inst = getInstrument("XAUUSDT");
  assert.ok(inst, "XAUUSDT spec exists");
  // BUY 1.00 lot @3753.97, price moved to 3754.13 → +0.16 × 100 oz = +$16.00
  const pnl = positionPnlUsd(inst, "buy", 1.0, 3753.97, 3754.13, {});
  assert.equal(pnl, 16.00, `floating PnL must be +16.00, got ${pnl}`);
  // SELL 0.10 lot @3750 → 3755 = -5 × (0.1 × 100 oz) = -$50.00
  assert.equal(positionPnlUsd(inst, "sell", 0.1, 3750, 3755, {}), -50.00);
});

test("P101.3 BE/TS controls removed from blotter actions + chart trade panel; stats full width", () => {
  const blotter = readFileSync(new URL("../client/src/components/terminal/TradingBlotter.tsx", import.meta.url), "utf8");
  assert.ok(!blotter.includes(">BE</button>"), "BE button gone from the positions row");
  assert.ok(!blotter.includes("TS off"), "TS select gone from the positions row");
  const chart = readFileSync(new URL("../client/src/components/terminal/PriceChart.tsx", import.meta.url), "utf8");
  const panel = chart.slice(chart.indexOf("Set TP line"), chart.indexOf("Close partial"));
  assert.ok(!panel.includes(">BE</button>"), "BE gone from the trade details panel");
  assert.ok(!panel.includes("TS {v}%"), "TS 0.5/1/2 buttons gone from the trade details panel");
  const dash = readFileSync(new URL("../client/src/pages/Dashboard.tsx", import.meta.url), "utf8");
  assert.ok(!dash.includes("lg:grid-cols-2 items-start"), "community stats row is no longer a 2-col grid");
});

test("P101.4 prop rewards AUTO-granted (request flow retired)", async () => {
  const claim = readFileSync(new URL("../api/_src/rewards/claim.ts", import.meta.url), "utf8");
  assert.ok(claim.includes("AUTO_PROP_REWARDS"), "auto-grant table exists");
  assert.ok(claim.includes("prop_weekly"), "weekly reward auto-grants too");
  assert.ok(!claim.includes("pending_review"), "no pending_review writes remain");
  assert.ok(!claim.includes('ref("rewardRequests")'), "no rewardRequests writes remain (comments excluded)");
  assert.ok(claim.includes("autoGrantPropRewards"), "claim dispatch grants all due rewards");
  const page = readFileSync(new URL("../client/src/pages/LevelsPage.tsx", import.meta.url), "utf8");
  assert.ok(!page.includes("requestReward"), "Request button removed from the roadmap");
  assert.ok(page.includes("prop-reward"), "silent sync on load calls the grant endpoint");
});

test("P101.4 mobile terminal fixes: prices live in the execution bar, chat FAB lift, rail auto-collapse", () => {
  const shell = readFileSync(new URL("../client/src/components/terminal/mobile/MobileTerminalShell.tsx", import.meta.url), "utf8");
  // PHASE 103 supersession — the owner removed the whole top strip (ask/bid
  // included): the live prices belong to the SELL/BUY execution bar only.
  assert.ok(!shell.includes("ask</span>"), "PHASE 103: the strip's ask/bid stack is gone");
  assert.ok(shell.includes("<ExecutionBar"), "live bid/ask render in the execution bar");
  const css = readFileSync(new URL("../client/src/index.css", import.meta.url), "utf8");
  assert.ok(css.includes('body:has([data-term="1"]) .chat-fab'), "chat FAB lifted above the order bar on the terminal");
  const rail = readFileSync(new URL("../client/src/components/terminal/chart/LeftRail.tsx", import.meta.url), "utf8");
  assert.ok(rail.includes("if (compact) setRailOpen(false)"), "expanded rail collapses after a tool pick");
});
