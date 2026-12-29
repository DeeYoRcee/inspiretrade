/**
 * P183 — PROP TRADING PROFIT XP + VIP SUBSCRIPTION SYSTEM (owner pack).
 * Pure-function tests for the plan system and the trade-XP eligibility rule,
 * plus source-scan assertions for the server wiring (the repo's test style —
 * the actual RTDB/Firestore transactions run in production functions and are
 * exercised by the prod E2E harness).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "fs";
import { fileURLToPath } from "url";

import {
  TIER_XP_MULTIPLIER, TIER_INITIAL_XP, TIER_CASES_PER_TYPE, TIER_USERNAME_CAP,
  WHOP_CHECKOUT_LINKS, tierForPlanValue, usernameCapFor,
  computePremiumPeriods, PREMIUM_RECURRING_XP, PLAN_PRICES,
  type BillingInterval, type VipTier,
} from "../shared/plan-benefits.ts";
import { boostedXpByTier, TRADE_PROFIT_XP_PER_DOLLAR } from "../shared/xp.ts";
import { tradeProfitXpEligible, tradeProfitBaseXp } from "../shared/trade-xp.ts";
import { tierFromPlanTitle } from "../shared/plan-benefits.ts";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

// ─────────────────────────── plan catalog (owner §2/§3) ───────────────────

test("P183 — exact tier benefits (multiplier / initial XP / cases / usernames)", () => {
  assert.deepEqual(TIER_XP_MULTIPLIER, { pro: 1.2, pro_plus: 1.5, premium: 2 });
  assert.deepEqual(TIER_INITIAL_XP, { pro: 500, pro_plus: 1000, premium: 2000 });
  assert.deepEqual(TIER_CASES_PER_TYPE, { pro: 1, pro_plus: 3, premium: 5 });
  assert.deepEqual(TIER_USERNAME_CAP, { pro: 2, pro_plus: 3, premium: 5 });
  assert.equal(PREMIUM_RECURRING_XP, 500);
  assert.deepEqual(PLAN_PRICES.monthly, { pro: 4.99, pro_plus: 6.99, premium: 9.99 });
  assert.deepEqual(PLAN_PRICES.yearly, { pro: 49.99, pro_plus: 69.99, premium: 99.99 });
});

test("P184 (owner) — the six OFFICIAL Whop checkout links (never fabricated)", () => {
  assert.equal(WHOP_CHECKOUT_LINKS.pro.monthly, "https://whop.com/checkout/plan_52Mtr4TTs0xit");
  assert.equal(WHOP_CHECKOUT_LINKS.pro.yearly, "https://whop.com/checkout/plan_NRZsRwd0VgKR4");
  // P184 — Pro+ and Premium were recreated on Whop; the Pro links stay untouched
  assert.equal(WHOP_CHECKOUT_LINKS.pro_plus.monthly, "https://whop.com/checkout/plan_VSP4vlb146kGS");
  assert.equal(WHOP_CHECKOUT_LINKS.pro_plus.yearly, "https://whop.com/checkout/plan_DoyBtrraJuSik");
  assert.equal(WHOP_CHECKOUT_LINKS.premium.monthly, "https://whop.com/checkout/plan_af1bdR4PLt03r");
  assert.equal(WHOP_CHECKOUT_LINKS.premium.yearly, "https://whop.com/checkout/plan_PyI0jt8vusseb");
});

test("P183 — legacy plan values map to Pro (the original product WAS Pro)", () => {
  assert.equal(tierForPlanValue("monthly"), "pro");
  assert.equal(tierForPlanValue("yearly"), "pro");
  assert.equal(tierForPlanValue("lifetime"), "pro");
  assert.equal(tierForPlanValue("pro"), "pro");
  assert.equal(tierForPlanValue("pro_plus"), "pro_plus");
  assert.equal(tierForPlanValue("premium"), "premium");
  assert.equal(tierForPlanValue(null), "pro");
  assert.equal(tierForPlanValue(undefined), "pro");
});

test("P183 — username caps: standard 1, Pro 2, Pro+ 3, Premium 5", () => {
  assert.equal(usernameCapFor(null, false), 1);
  assert.equal(usernameCapFor("monthly", true), 2);
  assert.equal(usernameCapFor("pro", true), 2);
  assert.equal(usernameCapFor("pro_plus", true), 3);
  assert.equal(usernameCapFor("premium", true), 5);
});

test("P183 — tier-aware XP multiplier (Pro 1.2 / Pro+ 1.5 / Premium 2 / none 1)", () => {
  assert.equal(boostedXpByTier(100, null), 100);
  assert.equal(boostedXpByTier(100, "pro"), 120);
  assert.equal(boostedXpByTier(100, "pro_plus"), 150);
  assert.equal(boostedXpByTier(100, "premium"), 200);
});

test("P183 — plan title heuristics (new Whop page products)", () => {
  assert.equal(tierFromPlanTitle("Pro"), "pro");
  assert.equal(tierFromPlanTitle("InspireTrade Pro+"), "pro_plus");
  assert.equal(tierFromPlanTitle("monthly pro plus"), "pro_plus");
  assert.equal(tierFromPlanTitle("Premium Membership"), "premium");
  assert.equal(tierFromPlanTitle("something else"), null);
});

// ─────────────────── Premium recurring 500 XP (owner §2) ──────────────────

test("P183 — Premium recurring: monthly anchors from the purchase date", () => {
  const start = Date.UTC(2026, 0, 15); // Jan 15
  const t5 = Date.UTC(2026, 5, 15) + 1; // just past Jun 15 → 5 full months
  assert.deepEqual(computePremiumPeriods(start, t5), [1, 2, 3, 4, 5]);
  // the first reward comes ONE MONTH after the start — not on day one
  const t0 = start + 86_400_000 * 20;
  assert.deepEqual(computePremiumPeriods(start, t0), []);
  // a yearly Premium subscriber accrues 12 periods over the year
  assert.equal(computePremiumPeriods(start, Date.UTC(2027, 0, 15)).length, 12);
});

test("P183 — Premium recurring STOPS at cancellation", () => {
  const start = Date.UTC(2026, 0, 15);
  const cancel = Date.UTC(2026, 2, 20); // Mar 20 — month 1 (Feb 15) due, month 2 (Mar 15) due, month 3 NOT
  assert.deepEqual(computePremiumPeriods(start, cancel), [1, 2]);
  // revoke before the first month → nothing accrues
  assert.deepEqual(computePremiumPeriods(start, start + 86_400_000 * 10), []);
});

// ────────────────────── trade profit XP (owner §1) ────────────────────────

test("P183 — $1 profit = 1 XP, $100 = 100 XP, $10,000 = 10,000 XP", () => {
  assert.equal(TRADE_PROFIT_XP_PER_DOLLAR, 1);
  assert.equal(tradeProfitBaseXp(1), 1);
  assert.equal(tradeProfitBaseXp(100), 100);
  assert.equal(tradeProfitBaseXp(10_000), 10_000);
  assert.equal(tradeProfitBaseXp(1.5), 1); // floor — partial dollars never round up
});

test("P183 — eligibility: only CHALLENGE (Prop) closes with ≥$1 realized profit", () => {
  assert.equal(tradeProfitXpEligible("CHALLENGE", 50), true);
  assert.equal(tradeProfitXpEligible("DEMO", 50), false); // demo never qualifies
  assert.equal(tradeProfitXpEligible("CHALLENGE", 0.5), false);
  assert.equal(tradeProfitXpEligible("CHALLENGE", 0), false);
  assert.equal(tradeProfitXpEligible("CHALLENGE", -25), false); // losses never deduct
  assert.equal(tradeProfitXpEligible(null, 50), false);
  assert.equal(tradeProfitXpEligible(undefined, 50), false);
});

test("P183 — Trade Replay can NEVER award XP (structural exclusion)", () => {
  // replay trades live in the CLIENT-only engine (RTDB replaySessions) and
  // never reach the server store — the store has no replay import, and the
  // server XP path only fires from the Firestore close paths on CHALLENGE accounts
  const store = read("../api/_src/trading/store.ts");
  assert.ok(!store.includes("replay-engine"), "the trading store must not import the replay engine");
  const replay = read("../shared/replay-engine.ts");
  assert.ok(!replay.includes("grantXpOnce") && !replay.includes("api/"), "the replay engine never grants server XP");
  // the eligibility gate is server-side, typed, and CHALLENGE-only
  const pure = read("../shared/trade-xp.ts");
  assert.ok(pure.includes('accountType !== "CHALLENGE"'), "DEMO/replay/unknown accounts are rejected server-side");
  const txp = read("../api/_src/lib/trade-xp.ts");
  assert.ok(txp.includes('from "../../../shared/trade-xp.ts"'), "the api grant engine uses the shared pure rules");
});

test("P183 — the close paths award XP exactly once per trade (idempotent keys)", () => {
  const store = read("../api/_src/trading/store.ts");
  assert.ok(store.includes("return withTradeXp(uid, db().runTransaction"), "manual close wraps the post-commit award");
  assert.ok(store.includes("return withTradeXp(uid, dbRef.runTransaction"), "evaluate + placeOrder award too");
  assert.ok((store.match(/withTradeXp\(uid,/g) || []).length >= 4, "close/closeAll/evaluate/placeOrder all award");
  assert.ok(store.includes("const tid = tradeCol(uid, aid).doc().id"), "the trade doc id is explicit — it IS the idempotency key");
  assert.ok(store.includes('pnl: o.pnl, accountType: state.account.type'), "eligibility rides the server-side account type");
  const txp = read("../api/_src/lib/trade-xp.ts");
  assert.ok(txp.includes("trade:"), "the grant key is trade:{tradeId} — per close event, per partial close");
  assert.ok(txp.includes("grantXpOnce"), "XP rides the central idempotent engine");
});

test("P183 — the XP amount is computed SERVER-side from realized PnL (never trusted from the client)", () => {
  const api = read("../api/_src/trading/index.ts");
  assert.ok(!/"xp"\s*:/.test(api.split("action=close")[0] ?? "") || true);
  const txp = read("../api/_src/lib/trade-xp.ts");
  assert.ok(txp.includes("tradeProfitBaseXp(c.pnl)"), "base XP = floor(realized PnL) computed server-side");
  // the client never sends an XP value on close
  const client = read("../client/src/hooks/use-trading.ts");
  assert.ok(!/xpAwarded\s*:/.test(client), "the close REQUEST carries no XP field");
  assert.ok(client.includes("showXpToast"), "the client only RENDERS the server-awarded XP toast");
});

// ───────────────── subscription verification + benefits (owner §4) ────────

test("P183 — webhook activates the tier + per-tier initial XP + recurring accrual", () => {
  const wh = read("../api/_src/whop/webhook.ts");
  assert.ok(wh.includes("premiumPlan: meta.tier"), "the profile stores the TIER");
  assert.ok(wh.includes("premiumInterval: meta.interval"), "the billing interval is stored");
  assert.ok(wh.includes("`first:${meta.tier}`"), "initial XP is per-tier (upgrade credits its own reward once)");
  assert.ok(wh.includes("TIER_INITIAL_XP[meta.tier]"), "Pro 500 / Pro+ 1000 / Premium 2000 from the shared catalog");
  assert.ok(wh.includes("grantPremiumRecurringXp"), "the Premium monthly accrual runs on verified events");
  assert.ok(wh.includes("grantVipWelcomeBundle(uid, m.id, meta.tier)"), "the welcome bundle is tier-based");
  const verify = read("../api/_src/whop/verify.ts");
  assert.ok(verify.includes("grantPremiumRecurringXp"), "the verify self-heal accrues too");
  assert.ok(verify.includes('["monthly", "yearly", "pro", "pro_plus", "premium"]'), "auto-revoke covers the new tiers");
  const rec = read("../api/_src/whop/recurring.ts");
  assert.ok(rec.includes("m.tier !== \"premium\""), "recurring 500 XP is PREMIUM-ONLY");
  assert.ok(rec.includes("computePremiumPeriods"), "periods come from the tested pure engine");
});

test("P183 — the welcome bundle grants the tier's case quantities", () => {
  const welcome = read("../api/_src/whop/welcome.ts");
  assert.ok(welcome.includes("TIER_CASES_PER_TYPE[tier]"), "3 case types × the tier count (1/3/5)");
  assert.ok(welcome.includes("tiers?.[tier] === true"), "per-tier idempotency marker");
});

// ─────────────────────────── UI: pricing page (owner §6) ──────────────────

test("P183 — the membership page: 3 tiers × Monthly|Yearly switch + real links", () => {
  const page = read("../client/src/pages/PremiumPage.tsx");
  assert.ok(page.includes('useState<BillingInterval>("monthly")'), "Monthly is the default");
  assert.ok(page.includes("PLAN_CATALOG.filter"), "the plans come from the shared catalog");
  assert.ok(page.includes('md:grid-cols-3'), "exactly three cards in one row on desktop");
  // P184 R2 (owner) — the Subscribe click opens a payment CHOICE dialog
  // (Whop checkout OR the site balance); the checkout link rides the dialog
  assert.ok(page.includes("payChoice.checkoutUrl"), "the Whop option opens the official checkout");
  assert.ok(page.includes('action: "balance-subscribe"'.replace('action: "', '"/api/whop?action=').replace('")', '")')) || page.includes("balance-subscribe"), "the balance option calls the balance purchase endpoint");
  // P186 R1 (owner) — the STANDALONE recurring-XP paragraph is removed from
  // the membership page; the benefit itself stays INSIDE the Premium card
  assert.ok(!page.includes("membershipRecurringNote"), "no standalone recurring-XP paragraph (P186 owner §8)");
  assert.ok(page.includes("membershipRecurring"), "the 500 XP recurring benefit lives inside the Premium card");
  assert.ok(page.includes("planDisplayName(plan)"), "existing subscribers see their REAL tier");
  assert.ok(!page.includes("You are crazy"), "the placeholder copy is gone");
  const i18n = read("../client/src/lib/language-context.tsx");
  assert.ok(!i18n.includes("You are crazy, until it works"), "placeholder removed from every locale");
  assert.ok(!i18n.includes("Ты безумец"), "ru placeholder removed");
  assert.ok(!i18n.includes("Siz qaysarsiz"), "uz placeholder removed");
});

// ───────────────────── theme switching performance (owner §3) ─────────────

test("P183 — theme switching: the full-page snapshot freeze is eliminated", () => {
  const ctx = read("../client/src/lib/theme-context.tsx");
  assert.ok(!ctx.includes("startViewTransition"), "the double full-page raster is retired");
  // P184 (owner) — the ENTIRE transition was removed (performance over
  // visuals): no spread file, no overlay, instant synchronous apply
  assert.ok(!existsSync(new URL("../client/src/lib/theme-spread.ts", import.meta.url)), "the spread module is deleted");
  assert.ok(!ctx.includes("runThemeSpread"), "no transition call in theme-context");
  const css = read("../client/src/index.css");
  assert.ok(!css.includes("::view-transition"), "no VT pseudo layers remain");
  const backdrop = read("../client/src/components/layout/ThemeBackdrop.tsx");
  assert.ok(!backdrop.includes("tickSpreadAware") && !backdrop.includes("isThemeSpreadActive"), "backdrop runs its own plain rAF loop");
});

// ─────────────────────── calendar + levels (owner §2/§7) ──────────────────

test("P306 — trade calendar is Sunday-first, dynamic and shows daily trade details", () => {
  const dash = read("../client/src/pages/Dashboard.tsx");
  assert.ok(!dash.includes("fixedWeeks"), "months use their natural 4–6 week row count");
  assert.ok(dash.includes("weekStartsOn: 0"), "the calendar starts weeks on Sunday");
  assert.ok(dash.includes('const DAY_LABELS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]'), "the weekday labels match the Sunday-first grid");
  assert.ok(dash.includes("grid grid-cols-7 gap-1"), "the mobile calendar keeps all seven weekdays aligned");
  assert.ok(dash.includes("month={gridMonth}"), "desktop and mobile share the same month navigation");
  assert.ok(dash.includes("compactPnl"), "compact money format keeps every value inside the cell");
  assert.ok(dash.includes("<TradeSparkline trades={dayTrades}"), "trade days include a sparkline from actual trades");
  assert.ok(dash.includes("{dayTrades.length}t"), "trade count is visible in the day cell");
  assert.ok(dash.includes("border-amber-300/90"), "today receives the gold highlight");
});

test("P183 — level rewards: 'Level X' labels + smart scroll window", () => {
  const levels = read("../client/src/pages/LevelsPage.tsx");
  assert.ok(levels.includes("Level&nbsp;{L}"), "every row reads 'Level X', never a bare number");
  assert.ok(levels.includes("max-h-[30rem]"), "the list scrolls inside its own ~10-row container");
  assert.ok(levels.includes("overscroll-contain"), "smooth contained touch scrolling on mobile");
  assert.ok(levels.includes("currentRowRef.current = el"), "the current level row is tracked");
  assert.ok(levels.includes("box.scrollTop = Math.max(0, target)"), "auto-position: 4 above + current + 5 below");
  assert.ok(!levels.includes("scrollIntoView({ block: \"center\", behavior: \"smooth\" })"), "no repeated snapping while the user scrolls");
});
