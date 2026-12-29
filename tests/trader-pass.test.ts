import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TRADER_PASS_MAX_LEVEL,
  TRADER_PASS_REWARDS,
  applyTraderPassXp,
  traderPassPaymentMatches,
  traderPassLevelForXp,
  traderPassSeasonForDate,
  traderPassSeasonStatus,
  type TraderPassSeasonProgress,
} from "../shared/trader-pass.ts";

test("Trader Pass progression uses exact 100 XP thresholds and caps at level 50", () => {
  assert.equal(traderPassLevelForXp(0), 0);
  assert.equal(traderPassLevelForXp(99), 0);
  assert.equal(traderPassLevelForXp(100), 1);
  assert.equal(traderPassLevelForXp(200), 2);
  assert.equal(traderPassLevelForXp(4_999), 49);
  assert.equal(traderPassLevelForXp(5_000), 50);
  assert.equal(traderPassLevelForXp(50_000), TRADER_PASS_MAX_LEVEL);
});

test("Trader Pass includes the exact 50-level Premium reward schedule", () => {
  const encode = (reward: (typeof TRADER_PASS_REWARDS)[number]["reward"]) => {
    if (reward.kind === "case") return `${reward.caseType}:${reward.quantity}`;
    if (reward.kind === "fragment") return `fragment:${reward.accountSize}:${reward.denominator}:${reward.quantity}`;
    return `prop:${reward.accountSize}`;
  };
  assert.equal(TRADER_PASS_REWARDS.length, 50);
  assert.deepEqual(TRADER_PASS_REWARDS.map(({ level, xp }) => [level, xp]), Array.from({ length: 50 }, (_, i) => [i + 1, (i + 1) * 100]));
  assert.deepEqual(TRADER_PASS_REWARDS.map(({ reward }) => encode(reward)), [
    "trading:1", "inspire:1", "gold:1", "trading:1", "fragment:5000:7:1",
    "inspire:1", "gold:1", "trading:1", "inspire:1", "fragment:10000:7:1",
    "gold:1", "trading:1", "inspire:1", "gold:1", "fragment:25000:7:1",
    "trading:2", "inspire:2", "gold:2", "trading:2", "fragment:5000:8:1",
    "inspire:2", "gold:2", "trading:2", "inspire:2", "fragment:10000:8:1",
    "gold:3", "trading:3", "inspire:3", "gold:3", "prop:5000",
    "trading:3", "inspire:3", "gold:3", "trading:3", "fragment:25000:8:1",
    "inspire:4", "gold:4", "trading:4", "inspire:4", "inspire:10",
    "gold:4", "trading:4", "inspire:4", "gold:4", "gold:10",
    "trading:5", "inspire:5", "gold:5", "trading:5", "prop:25000",
  ]);
});

test("Trader Pass monthly seasons start Jan 1, expire after Jan 31, and advance monthly", () => {
  const season = traderPassSeasonForDate(Date.UTC(2027, 0, 15));
  assert.deepEqual(season, {
    id: "season-1",
    number: 1,
    name: "SEASON 1",
    startsAt: Date.UTC(2027, 0, 1),
    endsAt: Date.UTC(2027, 1, 1),
  });
  assert.equal(traderPassSeasonStatus(season, Date.UTC(2026, 11, 31, 23, 59, 59)), "upcoming");
  assert.equal(traderPassSeasonStatus(season, Date.UTC(2027, 0, 31, 23, 59, 59)), "active");
  assert.equal(traderPassSeasonStatus(season, Date.UTC(2027, 1, 1)), "ended");
  assert.equal(traderPassSeasonForDate(Date.UTC(2027, 1, 1)).id, "season-2");
});

test("Trader Pass seasonal XP is event-idempotent, queues every crossed level, and freezes after expiry", () => {
  const season = traderPassSeasonForDate(Date.UTC(2027, 0, 15));
  let state: Record<string, TraderPassSeasonProgress> = {};
  state = applyTraderPassXp(state, season, "trade_profit", "event-99", 99, Date.UTC(2027, 0, 15));
  assert.equal(state[season.id].seasonXp, 99);
  assert.equal(state[season.id].level, 0);

  const beforeDuplicate = state;
  state = applyTraderPassXp(state, season, "trade_profit", "event-99", 99, Date.UTC(2027, 0, 15));
  assert.equal(state, beforeDuplicate);
  state = applyTraderPassXp(state, season, "daily", "event-1", 1, Date.UTC(2027, 0, 15));
  assert.equal(state[season.id].level, 1);
  state = applyTraderPassXp(state, season, "case", "event-4", 400, Date.UTC(2027, 0, 15));
  assert.equal(state[season.id].level, 5);
  assert.deepEqual(Object.keys(state[season.id].notifications), ["1", "2", "3", "4", "5"]);

  const frozen = state;
  state = applyTraderPassXp(state, season, "trade_profit", "late-event", 1, season.endsAt);
  assert.equal(state, frozen);
  const nextSeason = traderPassSeasonForDate(season.endsAt);
  state = applyTraderPassXp(state, nextSeason, "daily", "next-season", 100, nextSeason.startsAt);
  assert.equal(state[season.id].seasonXp, 500);
  assert.equal(state[nextSeason.id].level, 1);
});

test("Trader Pass payment validation requires a paid $9.99 USD checkout for the configured variant", () => {
  const payment = {
    id: "pay_pass_1",
    status: "paid",
    currency: "usd",
    total: 9.99,
    refunded_amount: 0,
    refunded_at: null,
  };
  const checkout = {
    mode: "payment",
    plan: { id: "pass_variant" },
    metadata: { product: "trader_pass", firebaseUid: "uid-1", traderPassSeasonId: "season-1" },
  };
  assert.equal(traderPassPaymentMatches(payment, checkout, "pass_variant"), true);
  assert.equal(traderPassPaymentMatches({ ...payment, status: "open" }, checkout, "pass_variant"), false);
  assert.equal(traderPassPaymentMatches({ ...payment, total: 9.98 }, checkout, "pass_variant"), false);
  assert.equal(traderPassPaymentMatches({ ...payment, currency: "eur" }, checkout, "pass_variant"), false);
  assert.equal(traderPassPaymentMatches({ ...payment, refunded_amount: 9.99 }, checkout, "pass_variant"), false);
  assert.equal(traderPassPaymentMatches(payment, checkout, "different_variant"), false);
  assert.equal(traderPassPaymentMatches(payment, { ...checkout, metadata: { ...checkout.metadata, firebaseUid: "" } }, "pass_variant"), false);
});
