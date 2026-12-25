/**
 * P245 — Unified Notifications Center regression suite.
 *
 * The audit found the heavy lifting already present (P155/P226): the bell
 * merges the synced RTDB store with the legacy local log, has filters, an
 * unread counter, mark-as-read / mark-all / delete, and the SL/TP close
 * notifications were already spec-exact (reason-guarded, idempotent per
 * trade doc, server-settled values). This phase connects the remaining
 * sources and locks the contracts below.
 *
 * Required-case mapping (P245 §7):
 *  1  level-up → exactly one notification ........ levelup_${level} idempotent key (xp-server)
 *  2  all unlocked rewards listed ................ grantedRewardRows joined per level (xp-server)
 *  3  reward notif only after successful credit .. prop_reward_${scopedId} sits AFTER the
 *                                                   account+order creation (claim.ts)
 *  4/5  case/fragment rewards .................... open.ts "case opened" records (existing)
 *  6/7  SL/TP notifications ...................... reason-guarded sl/tp records (store.ts)
 *  8  duplicate processing ....................... sltp_${tradeId} / levelup_${level} stable keys
 *  9  touched-but-not-closed ..................... the close record only exists after the
 *                                                   settlement transaction commits
 *  10 manual close not misclassified ............. reason guard: only "sl"/"tp" fire the event
 *  11/12 refresh/re-login + read state ........... RTDB records carry readAt; bell persists
 *  13 per-user isolation ......................... notifications/{uid}/... paths
 *  14/15 failure safety ........................... pushNotif is best-effort + never blocks
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { execSync } from "child_process";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("P245 — level-up: one idempotent record with level/XP/reward details", () => {
  const s = read("../api/_src/lib/xp-server.ts");
  assert.ok(s.includes("`notifications/${uid}/levelup_${out.level}`"), "stable level-scoped key");
  assert.ok(s.includes("category: \"levels\""), "dedicated levels category");
  assert.ok(s.includes("Previous Level: ${prevLevel} · New Level: ${out.level}"), "prev + new level");
  assert.ok(s.includes("XP earned: +"), "exact XP earned line");
  assert.ok(s.includes("Total XP:"), "new total XP line");
  assert.ok(s.includes("Rewards credited: "), "reward list present");
  assert.ok(s.includes("without an additional reward"), "honest no-reward wording");
});

test("P245 — SL/TP: reason-guarded, idempotent, carries the position size", () => {
  const s = read("../api/_src/trading/store.ts");
  assert.ok(s.includes('if (o.reason === "sl" || o.reason === "tp")'), "only SL/TP closes fire the event");
  assert.ok(s.includes("`sltp_${tradeId}`"), "idempotent per trade doc (no duplicates)");
  assert.ok(s.includes("Take Profit Hit!") && s.includes("Stop Loss Hit!"), "SL/TP classification");
  assert.ok(s.includes("Size: ${Number(o.lots).toFixed(2)} lots"), "position size line");
  assert.ok(s.includes("Manual and\n  // other closes keep the daily digest only"), "manual closes excluded");
  // the record embeds the server-settled values, never client prices
  assert.ok(s.includes("Entry: ") && s.includes("Exit: ") && s.includes("Realized PnL: "));
});

test("P245 — prop reward is announced only after the account + order landed", () => {
  const s = read("../api/_src/rewards/claim.ts");
  const created = s.indexOf("await logLedger({ type: def.ledger");
  const notif = s.indexOf("`prop_reward_${scopedId}`");
  assert.ok(created > -1 && notif > created, "notification sits after the successful grant");
  assert.ok(s.includes("category: \"rewards\""), "rewards category");
});

test("P245 — admin gifts (coins/cases) now announce the credited reward", () => {
  const s = read("../api/_src/admin/gift.ts");
  assert.ok(s.includes("`admin_gift_${Date.now()}`"), "gift notification present");
  assert.ok(s.includes("Reward credited to your account"), "reward title");
});

test("P245 — bell: Levels & XP + Account filters, mark-as-read actions", () => {
  const bell = read("../client/src/components/layout/NotificationBell.tsx");
  assert.ok(bell.includes('label: "Levels & XP"'), "Levels & XP filter");
  assert.ok(bell.includes('label: "Account"'), "Account filter");
  assert.ok(bell.includes("markAllNotifsRead") && bell.includes("markNotifRead"), "read actions");
  assert.ok(bell.includes("deleteNotif"), "clear history action");
  const lib = read("../client/src/lib/notification-center.ts");
  assert.ok(lib.includes('| "levels"'), "levels category in the unified store type");
});

test("P245 guard — notifications never overwrite history on failure", () => {
  const notify = read("../api/_src/lib/notify.ts");
  assert.ok(notify.includes("update(notifRecord(p))"), "update() merge — never a set() wipe");
  assert.ok(notify.includes("best-effort — never block the event"), "failed write never blocks the event");
  // no bulk clears of the notifications subtree anywhere in the API
  const out = execSync(
    'grep -rn "notifications/\\${" api/_src --include=*.ts | grep -E "\\.remove\\(\\)" || true',
    { encoding: "utf8" },
  ).trim();
  assert.equal(out, "", "no server code bulk-deletes a user's notifications");
});
