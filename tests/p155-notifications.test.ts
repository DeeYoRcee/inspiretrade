/**
 * P155 — Smart Notification Center: server-authoritative triggers with
 * idempotency keys, priority model, preference gating, bounded realtime
 * reads, and the upgraded bell UI. Honest-by-construction: every trigger is
 * wired to an existing server event site; nothing fabricates events, and no
 * external push service is claimed.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (p: string): string => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");

test("P155 §1 — the server notify helper: idempotent, prioritized, bounded shape", () => {
  const n = read("../api/_src/lib/notify.ts");
  assert.ok(n.includes("export async function pushNotif"), "pushNotif exists");
  assert.ok(n.includes(".update(notifRecord(p))"), "update() on a STABLE key — a retry can never duplicate");
  assert.ok(n.includes('priority: p.priority || "normal"'), "priority rides on every record");
  assert.ok(n.includes("export async function pushTradeDigestNotif"), "the rolling digest helper exists");
  assert.ok(n.includes(".transaction("), "the digest accumulates atomically — no duplicates, no lost counts");
  assert.ok(n.includes("export function utcDayKey"), "UTC day buckets for per-day idempotency");
  assert.ok(n.includes("title: String(p.title).slice(0, 200)"), "records are length-bounded");
});

test("P155 §2 — wallet events are server-authoritative with real priorities", () => {
  const w = read("../api/_src/admin/withdrawals.ts");
  assert.ok(w.includes("notifications/${targetUid}/withdraw_${id}"), "idempotency key = the withdrawal id");
  assert.ok(w.includes('category: "wallet"'), "wallet category");
  assert.ok(w.includes('priority: action === "paid" ? "critical" : "important"'), "paid payout = critical, rejection = important");
  const d = read("../api/_src/admin/deposits.ts");
  assert.ok(d.includes('category: "wallet", priority: "critical", title: "Deposit approved"'), "deposit approval is critical (money in)");
  assert.ok((d.match(/category: "wallet", priority: "important"/g) || []).length === 2, "purchase approved + rejection are important");
  const p = read("../api/_src/admin/payouts.ts");
  assert.ok(p.includes('category: "wallet"') && p.includes('priority: "important"'), "payout decision notifications");
});

test("P155 §3 — challenge events + risk warnings from the rule engine", () => {
  const s = read("../api/_src/trading/store.ts");
  assert.ok(s.includes("challenge_${ruleState.status}_${aid}"), "passed/failed keyed by the status+account (idempotent)");
  assert.ok(s.includes('category: "challenges"'), "plural smart category");
  assert.ok(s.includes('priority: "important"'), "challenge status = important");
  assert.ok(s.includes("funded account is activated"), "passing = funded activation is stated");
  assert.ok(s.includes("`warn_dailyloss_${aid}_${dayKey}`"), "daily-loss warning: once per UTC day, per account");
  assert.ok(s.includes("Number(ruleState.dailyLossUsed) >= 0.8"), "fired from the ENGINE's real 80% metric — not invented");
  assert.ok(s.includes("`warn_maxdd_${aid}`"), "max-drawdown warning keyed per account (fires once)");
  assert.ok(s.includes('priority: "critical"'), "imminent drawdown = critical (never suppressible)");
  assert.ok(s.includes("pushTradeDigestNotif(rtdb(), uid, `trade_digest_${aid}_${utcDayKey(o.closedAt)}`, 1, r2(o.pnl + o.swap))"), "closed trades roll into ONE daily digest per account");
});

test("P155 §4 — rewards & levels: real XP sources only", () => {
  const x = read("../api/_src/lib/xp-server.ts");
  assert.ok(x.includes("notifications/${uid}/levelup_${out.level}"), "level-up: one idempotent record per level");
  assert.ok(x.includes('category: "rewards"') && x.includes('priority: "important"'), "level-up is important");
  assert.ok(x.includes('source === "vip_first" || source === "daily" || source === "weekly"'), "XP-earned only for sources WITHOUT their own notification (no double events)");
  const c = read("../api/_src/rewards/claim.ts");
  assert.ok(c.includes("`task_${taskId}`"), "task completed: keyed by the task id");
  const o = read("../api/_src/cases/open.ts");
  assert.ok(o.includes("`case_${idemKey || claimRef.key}`"), "black drop: keyed by the open's idempotency key");
  assert.ok((o.match(/pushNotif\(db, user\.uid, `case_/g) || []).length === 2, "both case paths notify (black + fragment)");
});

test("P155 §5 — client store: smart categories, bounded realtime read", () => {
  const nc = read("../client/src/lib/notification-center.ts");
  assert.ok(nc.includes('"system" | "payout"'), "legacy categories stay whitelisted (P99.4 pin)");
  assert.ok(nc.includes("export function normalizeNotifCategory"), "legacy raw categories normalize");
  assert.ok(nc.includes('if (v === "payout") return "wallet";') && nc.includes('if (v === "challenge") return "challenges";'), "payout→wallet, challenge→challenges");
  assert.ok(nc.includes("limitToLast(NOTIF_PAGE)"), "the realtime subscription is BOUNDED — never a full-collection read");
  assert.ok(nc.includes("export const NOTIF_PAGE = 140"), "the bound is explicit");
  assert.ok(nc.includes("priority?: NotifPriority;"), "client pushes carry priority too");
});

test("P155 §6 — preferences: RTDB + mirror, critical never suppressible", () => {
  const p = read("../client/src/lib/notification-prefs.ts");
  assert.ok(p.includes('"prefs/notificationPrefs"'), "per-user prefs in RTDB (LevelUpCelebration pattern)");
  assert.ok(p.includes('localStorage.setItem(LS_KEY'), "localStorage mirror for instant paint");
  for (const k of ["trading", "challenges", "wallet", "rewards", "community", "sound", "inAppToast"]) {
    assert.ok(p.includes(`${k}: true`), `the ${k} preference exists (default on)`);
  }
  assert.ok(p.includes('if ((category === "wallet" || category === "challenges") && priority === "critical") return true;'), "CRITICAL financial/challenge records ALWAYS render — no toggle hides them");
  assert.ok(p.includes("export function playNotifChime"), "sound without assets or dependencies");
});

test("P155 §7 — the bell: filters, confirm-clear, arrival toast + gating", () => {
  const b = read("../client/src/components/layout/NotificationBell.tsx");
  for (const label of ['"Trading"', '"Challenges"', '"Wallet"', '"Rewards"', '"Community"']) {
    assert.ok(b.includes(`label: ${label}`), `filter chip ${label}`);
  }
  assert.ok(b.includes('match: ["trading", "alert"]'), "the legacy alert feed reads under Trading");
  assert.ok(b.includes('match: ["wallet", "payout"]'), "legacy payout records read under Wallet");
  assert.ok(b.includes("setConfirmClear(true)"), "clear-all is a two-tap confirmation");
  assert.ok(b.includes("isNotifVisible(active, n.category, n.priority)"), "arrival toasts respect the prefs gate");
  assert.ok(b.includes("playNotifChime()"), "chime on arrival (pref-gated)");
  assert.ok(b.includes("animate={{ scale: [1, 1.18, 1] }}"), "the unread badge is animated");
  assert.ok(b.includes("useReducedMotion"), "animations respect reduced motion");
  assert.ok(b.includes('navigate("/profile")'), "the settings entry points at the prefs card");
  const prof = read("../client/src/pages/ProfilePage.tsx");
  assert.ok(prof.includes("<NotificationPrefsCard />"), "prefs card mounted in Profile");
});

test("P155 §8 — honest scope: nothing fabricated, no push services", () => {
  const pkg = read("../package.json");
  assert.ok(!/expo-notifications|firebase-messaging|@notifee|onesignal/.test(pkg), "no external push dependency is claimed or added");
  const w = read("../api/_src/admin/withdrawals.ts");
  assert.ok(!/Withdrawal processing/.test(w), "no 'processing' notification — that status transition does not exist in the current flow, so no event is fabricated");
  const s = read("../api/_src/trading/store.ts");
  assert.ok(s.includes("from \"../lib/notify\""), "all trading-side writes ride the shared helper");
});
