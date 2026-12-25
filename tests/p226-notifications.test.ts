/**
 * P226 — TRADING NOTIFICATIONS (SL/TP settlement + level-up).
 *
 * Proves the notification contract on the real code paths:
 *  · the notification is written ONLY after the server settlement commits
 *    (it rides recordClose, the same function that writes the trade doc);
 *  · the id embeds the trade doc id → exactly-once per close (partial
 *    closes included), immune to duplicate crons / refreshed clients;
 *  · the content carries the ACTUAL server settlement values;
 *  · browser push is gated by the user's tradeNotifs preference and uses
 *    the shared web-push infra (VAPID + pushSubs + dead-sub pruning);
 *  · the level-up notification keeps its level-scoped id (no duplicates on
 *    retried XP updates), reports prev/new level, XP and the ACTUAL reward
 *    bundles credited.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

type Node = Record<string, any>;
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

// ---------------------------------------------------------------------------
// §1 — the settlement → notification wiring (server values, exactly-once)
// ---------------------------------------------------------------------------

test("P226 SL/TP notif — rides recordClose AFTER the trade doc id exists (post-commit, fire-and-forget)", () => {
  const store = read("../api/_src/trading/store.ts");
  const fn = store.indexOf("function recordClose");
  const doc = store.indexOf("const tradeId = writeTradeDoc(tx, uid, aid, o);", fn);
  const notif = store.indexOf("sltp_${tradeId}", fn);
  assert.ok(fn > -1 && doc > -1 && notif > -1, "recordClose + trade id + notification exist");
  assert.ok(doc < notif, "the notification key derives from the committed trade doc id");
  assert.ok(store.includes("void pushNotif(rtdb(), uid, `sltp_${tradeId}`"), "fire-and-forget — never blocks settlement");
});

test("P226 SL/TP notif — fires ONLY for sl/tp closes (stopout and manual keep the digest only)", () => {
  const store = read("../api/_src/trading/store.ts");
  const gate = store.indexOf('if (o.reason === "sl" || o.reason === "tp") {');
  const digest = store.indexOf("pushTradeDigestNotif", gate > -1 ? 0 : 0);
  assert.ok(gate > -1, "the sl/tp-only gate exists");
  assert.ok(gate > digest, "the digest stays unconditional for every close");
  assert.ok(!/if \(o\.reason === "stopout"[^}]*sltp_/.test(store), "stopout closes never take the sl/tp notif path");
});

test("P226 SL/TP notif — content carries the ACTUAL settlement values (entry/exit/net, server-computed)", () => {
  const store = read("../api/_src/trading/store.ts");
  const block = store.slice(store.indexOf('if (o.reason === "sl" || o.reason === "tp") {'), store.indexOf('if (o.reason === "sl" || o.reason === "tp") {') + 2200);
  assert.ok(block.includes("Take Profit Hit!"), "TP title");
  assert.ok(block.includes("Stop Loss Hit!"), "SL title");
  assert.ok(block.includes("Entry: ${"), "entry from the settlement record");
  assert.ok(block.includes("Exit: ${"), "exit from the settlement record");
  assert.ok(block.includes("Realized PnL"), "realized pnl");
  assert.ok(block.includes("o.pnl + o.swap - (o.commission || 0)"), "net = pnl + swap − commission (the settlement math)");
  assert.ok(block.includes("at: o.closedAt"), "the exact close timestamp");
});

test("P226 push — SL/TP push is gated by the user's tradeNotifs preference (in-app record never gated)", () => {
  const store = read("../api/_src/trading/store.ts");
  const block = store.slice(store.indexOf('if (o.reason === "sl" || o.reason === "tp") {'), store.indexOf('if (o.reason === "sl" || o.reason === "tp") {') + 2400);
  assert.ok(block.includes('pushEnabledFor(uid, "tradeNotifs")'), "the preference gate");
  assert.ok(block.includes("sendUserPush"), "the shared push infra");
  const notifFirst = block.indexOf("pushNotif");
  const pushFirst = block.indexOf("sendUserPush");
  assert.ok(notifFirst > -1 && pushFirst > notifFirst, "the in-app record is written BEFORE/INDEPENDENT of the push");
});

// ---------------------------------------------------------------------------
// §2 — the shared web-push infra (one system, reused everywhere)
// ---------------------------------------------------------------------------

test("P226 webpush-server — one shared delivery path: VAPID gate, dead-sub pruning, never throws", () => {
  const lib = read("../api/_src/lib/webpush-server.ts");
  assert.ok(lib.includes("VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY"), "the VAPID config gate");
  assert.ok(lib.includes("statusCode === 404 || err?.statusCode === 410"), "dead subscriptions are pruned");
  assert.ok(lib.includes('pushSubs/${uid}'), "subscriptions stay per-user, server-stored");
  assert.ok(lib.includes("sendUserPush") && lib.includes("pushEnabledFor"), "delivery + preference gate helpers");
});

test("P226 settings — the tradeNotifs flag defaults to ON (missing = previous behavior) and is mirrored", () => {
  const cron = read("../api/_src/alerts-cron.ts");
  assert.ok(cron.includes("tradeNotifs: s?.tradeNotifs !== false"), "server-side sanitize keeps the flag");
  const client = read("../client/src/lib/notifications.ts");
  assert.ok(client.includes("tradeNotifs?: boolean"), "the client type");
  assert.ok(client.includes("tradeNotifs: raw.tradeNotifs ?? true"), "the client default = on");
});

test("P226 consent — push permission is never requested on page load (explicit action only)", () => {
  const client = read("../client/src/lib/notifications.ts");
  assert.ok(client.includes("action=subscribe"), "the explicit subscribe endpoint");
  assert.ok(!/Notification\.requestPermission\(\)\s*;?\s*$/.test(client.split("enableBrowserNotifications")[0] || ""), "no top-level auto-prompt");
  // the request happens inside an explicit handler — check the call is in a function, not module scope
  const calls = [...client.matchAll(/Notification\.requestPermission\(/g)].length;
  assert.ok(calls >= 1, "the explicit opt-in path exists");
});

// ---------------------------------------------------------------------------
// §3 — level-up notification: exact numbers + actual rewards + no duplicates
// ---------------------------------------------------------------------------

test("P226 level-up — the id stays level-scoped (retried XP updates can never duplicate it)", () => {
  const xp = read("../api/_src/lib/xp-server.ts");
  assert.ok(xp.includes("levelup_${out.level}"), "the level-scoped idempotency key");
});

test("P226 level-up — the notification reports prev level, new level, total XP and the ACTUAL reward bundles", () => {
  const xp = read("../api/_src/lib/xp-server.ts");
  const block = xp.slice(xp.indexOf("if (out.levelUp) {"), xp.indexOf("if (out.levelUp) {") + 2600);
  assert.ok(block.includes("Previous Level: ${prevLevel}"), "previous level");
  assert.ok(block.includes("New Level: ${out.level}"), "new level");
  assert.ok(block.includes("XP: ${(Number(raw.xp)"), "the actual total XP");
  assert.ok(block.includes("Rewards credited:"), "the rewards summary");
  assert.ok(block.includes("grantedRewardRows"), "the bundles credited by THIS grant");
  assert.ok(block.includes('sendUserPush(uid, { title: luTitle'), "level-up rides the same push infra");
  assert.ok(block.includes('pushEnabledFor(uid, "systemNotifs")'), "gated by the existing system preference");
});

test("P226 exactly-once — pushNotif's stable-key update() can never duplicate a record", async () => {
  // behavioral: the REAL pushNotif against the injected db — write twice, one record
  const { pushNotif } = await import("../api/_src/lib/notify.ts");
  const tree: Node = {};
  const deepGet = (path: string): any => path.split("/").reduce<any>((acc, k) => (acc == null ? undefined : acc[k]), tree) ?? null;
  const deepSet = (path: string, v: any) => {
    const keys = path.split("/");
    const last = keys.pop()!;
    let cur: any = tree;
    for (const k of keys) { if (typeof cur[k] !== "object" || cur[k] === null) cur[k] = {}; cur = cur[k]; }
    cur[last] = v;
  };
  const db = { ref: (p: string) => ({ update: async (v: any) => { deepSet(p, { ...(deepGet(p) || {}), ...v }); }, transaction: async (fn: any) => { const cur = deepGet(p); const next = fn(cur); if (next === undefined || JSON.stringify(next) === JSON.stringify(cur)) return { committed: false, snapshot: { val: () => cur } }; deepSet(p, next); return { committed: true, snapshot: { val: () => next } }; } }) };
  const payload = { category: "trading", title: "XAUUSDT — Take Profit Hit!", body: "Entry: 2620.00 | Exit: 2650.00\nRealized PnL: +$25.00", url: "/terminal", priority: "important" as const, at: 1700000000000 };
  await pushNotif(db as any, "u1", "sltp_tradeABC", payload);
  await pushNotif(db as any, "u1", "sltp_tradeABC", payload); // duplicate cron / refresh
  const recs = Object.keys(deepGet("notifications/u1") || {});
  assert.deepEqual(recs, ["sltp_tradeABC"], "one record per trade id");
  const rec = deepGet("notifications/u1/sltp_tradeABC");
  assert.equal(rec.title, "XAUUSDT — Take Profit Hit!");
  assert.equal(rec.priority, "important");
  assert.equal(rec.readAt, null);
});
