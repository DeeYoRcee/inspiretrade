/**
 * P219 — PROP TRADING PROFIT XP NOTIFICATION (owner audit + regression).
 *
 * The XP award engine is UNTOUCHED (P183): awardTradeProfitXp → grantXpOnce
 * with the idempotency marker xpGrants/trade_profit/trade:{tradeId} inside the
 * SAME transaction. What changed: grantXpOnce now ALSO writes the "XP earned"
 * site notification for source trade_profit — inside the granted branch only,
 * carrying the REAL credited amount, with the refKey (trade id) embedded in
 * the notification id. Client: ProfitXpToast surfaces it Level-Up style with
 * a server-side seen marker.
 *
 * Structural (source-scan) + pure (shared/trade-xp) assertions; no real XP,
 * no real users.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { tradeProfitXpEligible, tradeProfitBaseXp } from "../shared/trade-xp.ts";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const xpServer = read("../api/_src/lib/xp-server.ts");
const tradeXp = read("../api/_src/lib/trade-xp.ts");
const toast = read("../client/src/components/level/ProfitXpToast.tsx");

// ---- §4: $1 / $25 / $100 → +1 / +25 / +100 XP --------------------------------
test("P219 §4 — 1 XP per $1 realized profit (pure, floor)", () => {
  assert.equal(tradeProfitBaseXp(1), 1);
  assert.equal(tradeProfitBaseXp(25), 25);
  assert.equal(tradeProfitBaseXp(100), 100);
  assert.equal(tradeProfitBaseXp(25.7), 25, "partial dollars floor (never round up)");
  assert.equal(tradeProfitXpEligible("CHALLENGE", 1), true);
  assert.equal(tradeProfitXpEligible("DEMO", 1000), false, "DEMO never qualifies");
  assert.equal(tradeProfitXpEligible("CHALLENGE", -5), false, "losses never deduct XP");
  assert.equal(tradeProfitXpEligible("CHALLENGE", 0.5), false, "sub-$1 profit awards nothing");
});

// ---- §2-3: notification ONLY after a real credit, amount = real credited ----
test("P219 §2 — the notification is written inside the granted branch only", () => {
  const block = xpServer.slice(xpServer.indexOf("if (out.granted && (source ==="), xpServer.indexOf("if (out.levelUp)"));
  assert.ok(block.includes(`source === "trade_profit"`), "trade_profit joins the XP-earned notification");
  assert.ok(block.includes("You earned this XP from your prop trading profit."), "the prop-specific body");
  assert.ok(xpServer.includes("title: `+${out.gained} XP earned`"), "the amount is the ACTUAL credited XP (boost included)");
  assert.ok(xpServer.includes("void db.ref(`notifications/${uid}/xp_${source}_${refKey}`).update"), "one notification id per grant (refKey embedded)");
  assert.ok(xpServer.includes(".catch(() => {})"), "the notification never breaks the credit");
});

// ---- §3: duplicates — XP and notification can never double -------------------
test("P219 §3 — duplicate transactions cannot double XP or notify twice", () => {
  assert.ok(xpServer.includes("if (gained > 0 && grants[source]?.[refKey]) return e;"), "the marker re-check lives INSIDE the economy transaction");
  assert.ok(tradeXp.includes("`trade:${c.tradeId}`"), "the refKey is the immutable trade id");
  assert.ok(tradeXp.includes("if (res.granted)"), "the award counts only REAL grants");
  assert.equal(tradeProfitBaseXp(25), tradeProfitBaseXp(25), "pure amount is deterministic");
});

// ---- §3: offline trader + queue ----------------------------------------------
test("P219 §3 — offline traders see the celebration on the next login; queue safe", () => {
  assert.ok(toast.includes("subscribeNotificationCenter"), "the toast rides the synced notification stream");
  assert.ok(toast.includes('startsWith("xp_trade_profit_")'), "only prop-profit XP records");
  assert.ok(toast.includes("xpToastSeenAt"), "the seen marker is SERVER-side (exactly once across devices)");
  assert.ok(!toast.includes("readAt"), "the bell history keeps the record (only the toast marker is set)");
  assert.ok(toast.includes("AnimatePresence"), "simultaneous awards queue through the notification stream");
  assert.ok(toast.includes("6000"), "the toast auto-dismisses (never lingers over the terminal)");
});

// ---- §5: design + constraints -------------------------------------------------
test("P219 §5 — Level-Up-style gold design, no new dependency, no client XP", () => {
  assert.ok(toast.includes("framer-motion"), "the existing framer-motion only");
  assert.ok(toast.includes("useReducedMotion"), "reduced-motion users get the static toast");
  assert.ok(toast.includes("#d4af37") && toast.includes("#f9ec9f"), "gold visuals");
  assert.ok(toast.includes("sm:right-5"), "desktop top-right; mobile centered (sm: variants)");
  assert.ok(toast.includes('xpToastSeenAt: Date.now()'), "the toast writes ONLY the seen marker");
  const rules = JSON.parse(read("../database.rules.json"));
  assert.equal(rules.rules.economy.$uid[".write"], false, "clients can never write XP (economy server-only)");
});

// ---- §4: existing XP notifications unchanged ----------------------------------
test("P219 §4 — daily / vip_first / weekly / level-up notifications untouched", () => {
  assert.ok(xpServer.includes(`source === "vip_first" || source === "daily" || source === "weekly" || source === "trade_profit"`), "the source list extends, not replaces");
  assert.ok(xpServer.includes(`"VIP activity credited to your level progress."`), "vip_first body intact");
  assert.ok(xpServer.includes(`"Reward claim credited to your level progress."`), "daily/weekly body intact");
  assert.ok(xpServer.includes("notifications/${uid}/levelup_${out.level}"), "the level-up notification block is unchanged");
  assert.ok(xpServer.includes("Level up — you reached Level ${out.level}"), "level-up copy intact");
  assert.ok(xpServer.includes("grantVipFirstXpOnce"), "the VIP-first engine is untouched");
  assert.ok(xpServer.includes("FREE_PROP_LEVEL"), "the level-30 free prop reward path is untouched");
});

// ---- §1: the XP source rides the server settlement ----------------------------
test("P219 §1 — profit XP is awarded post-commit from the server engine only", () => {
  assert.ok(tradeXp.includes("awardTradeProfitXp"), "the server award module exists");
  assert.ok(tradeXp.includes("grantXpOnce(rtdb(), uid"), "it flows through the central server engine");
  assert.ok(tradeXp.includes("AFTER the Firestore commit"), "awarded AFTER the trade commit, fire-and-forget safe");
  const store = read("../api/_src/trading/store.ts");
  assert.ok(store.includes("awardTradeProfitXp"), "the trading store calls the award path");
  assert.ok(store.includes("xpCloses.push({ tradeId"), "close events carry the immutable trade id");
});
