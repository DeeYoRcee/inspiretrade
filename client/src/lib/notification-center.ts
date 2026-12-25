/**
 * notification-center — PHASE 47 Part 2: ONE unified notification store.
 *
 * Categories: news · calendar · alert (trading alerts) · system.
 *
 * Sources merged in chronological order:
 *  · RTDB `notifications/{uid}` — the SYNCED store (server cron writes
 *    trading-alert triggers here; the client engine writes local detections).
 *    User-scoped rules; every device sees the same list.
 *  · localStorage alert log (notifications.ts) — the EXISTING device-local
 *    record that news/calendar AlertsEngine entries have always gone to.
 *    Pre-existing records stay readable (no migration, nothing overwritten).
 *
 * Read state: per-entry `readAt` for RTDB records; a global lastRead marker
 * for the legacy log (getUnreadCount semantics preserved).
 */
import { limitToLast, query as dbQuery, ref as dbRef, onValue, remove as dbRemove, update as dbUpdate } from "firebase/database";
import { db, auth } from "@/lib/firebase";
import { getAlertLog, type AlertLogEntry } from "@/lib/notifications";

// P155 — the smart categories join the legacy content ones. Legacy server
// records keep rendering: "payout" reads as wallet, "challenge" (singular)
// maps to "challenges", and news/calendar/alert stay under All.
export type NotifCategory =
  | "news" | "calendar" | "alert" | "system" | "payout"
  | "trading" | "challenges" | "wallet" | "rewards" | "community"
  | "levels"; // P245 — level-ups & XP events ("Levels & XP" filter)

export type NotifPriority = "critical" | "important" | "normal";

export interface NotifItem {
  id: string;
  category: NotifCategory;
  title: string;
  body?: string;
  /** P187 R1 — the server writes the owner's Uzbek wording alongside (bodyUz); the bell picks by language */
  bodyUz?: string;
  at: number;
  /** deep link — /news · /terminal?symbol=… · /wallet … */
  url?: string;
  symbol?: string;
  readAt?: number | null;
  /** P99.4 — server-side ack of the payout-approved announcement modal */
  certSeenAt?: number | null;
  /** P155 — smart priority (critical financial events are never hidden) */
  priority?: NotifPriority | null;
  /** P155 — rolling daily digest totals (trade activity) */
  count?: number | null;
  netUsd?: number | null;
  /** synced (RTDB) vs local (legacy log) */
  source: "synced" | "local";
}

export const NOTIFS_CHANGED_EVENT = "inspire-notifications-changed";

// ---- legacy log bridging (existing records stay first-class) ------------------

function localLogToItems(): NotifItem[] {
  return getAlertLog().map((e: AlertLogEntry) => ({
    id: `local-${e.kind}-${e.id}-${e.at}`,
    category: (e.kind === "news" ? "news" : "calendar") as NotifCategory,
    title: e.title,
    symbol: e.symbol,
    at: e.at,
    url: e.kind === "news" || e.kind === "calendar" ? "/news" : "/terminal",
    source: "local" as const,
  }));
}

// ---- RTDB synced store ---------------------------------------------------------

let remoteItems: NotifItem[] = [];
let remoteReady = false;

function remoteValToItems(val: Record<string, any> | null): NotifItem[] {
  if (!val) return [];
  return Object.entries(val).map(([id, n]) => ({
    id,
    // P99.4 — "payout" joins the whitelist (the admin approve path writes it);
    // certSeenAt rides through so the announcement modal can ack server-side.
    // P155 — the smart categories + priority + digest totals; the legacy
    // singular "challenge" maps onto "challenges" and "payout" onto "wallet".
    category: normalizeNotifCategory(n?.category),
    title: String(n?.title ?? ""),
    body: n?.body ? String(n.body) : undefined,
    bodyUz: n?.bodyUz ? String(n.bodyUz) : undefined,
    at: Number(n?.at ?? 0),
    url: n?.url ? String(n.url) : undefined,
    symbol: n?.symbol ? String(n.symbol) : undefined,
    readAt: n?.readAt ?? null,
    certSeenAt: n?.certSeenAt ?? null,
    priority: (["critical", "important", "normal"].includes(n?.priority) ? n.priority : null) as NotifPriority | null,
    count: n?.count != null ? Number(n.count) : null,
    netUsd: n?.netUsd != null ? Number(n.netUsd) : null,
    source: "synced" as const,
  })).filter((n) => n.title && n.at > 0);
}

/** P155 — map any legacy/raw category onto the rendered whitelist. */
export function normalizeNotifCategory(raw: unknown): NotifCategory {
  const v = String(raw ?? "");
  if (v === "payout") return "wallet"; // legacy wallet events read as wallet
  if (v === "challenge") return "challenges"; // legacy singular spelling
  return (["news", "calendar", "alert", "system", "payout", "trading", "challenges", "wallet", "rewards", "community"].includes(v) ? v : "system") as NotifCategory;
}

/** Bounded read: the newest NOTIF_PAGE records only — never a full-collection read. */
export const NOTIF_PAGE = 140;

/** Live sync while signed in; no-op (local only) when signed out. */
export function subscribeNotificationCenter(cb: () => void): () => void {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    remoteItems = [];
    remoteReady = true;
    return () => {};
  }
  // P155 — limitToLast keeps the realtime subscription bounded (older
  // records age out of the feed; nothing is deleted server-side).
  const r = dbQuery(dbRef(db, `notifications/${uid}`), limitToLast(NOTIF_PAGE));
  const off = onValue(r, (snap) => {
    remoteItems = remoteValToItems(snap.val());
    remoteReady = true;
    cb();
  }, () => {
    // rules hiccup / offline — the local log still works
    remoteItems = [];
    remoteReady = true;
    cb();
  });
  return off;
}

/** Merged, newest-first view. Synced records win over legacy duplicates. */
export function getNotifItems(limit = 200): NotifItem[] {
  const merged = [...remoteItems, ...localLogToItems()];
  merged.sort((a, b) => b.at - a.at);
  // legacy log entries are also mirrored to RTDB by the engine — drop local
  // twins (same category+title+at-minute) so nothing shows twice
  const seenKey = new Set(remoteItems.map((n) => `${n.category}|${n.title}|${Math.floor(n.at / 60000)}`));
  const out: NotifItem[] = [];
  for (const n of merged) {
    if (n.source === "local" && seenKey.has(`${n.category}|${n.title}|${Math.floor(n.at / 60000)}`)) continue;
    out.push(n);
    if (out.length >= limit) break;
  }
  return out;
}

export function getUnreadNotifCount(): number {
  // remote unread from per-entry readAt; the legacy local log's unread badge
  // is already covered by notifications.ts getUnreadCount() (bell merges both)
  return remoteItems.filter((n) => !n.readAt).length;
}

export async function markNotifRead(id: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  const item = remoteItems.find((n) => n.id === id);
  if (uid && item?.source === "synced") {
    await dbUpdate(dbRef(db, `notifications/${uid}/${id}`), { readAt: Date.now() }).catch(() => {});
  }
}

export async function markAllNotifsRead(): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const patch: Record<string, number> = {};
  for (const n of remoteItems) if (!n.readAt) patch[`${n.id}/readAt`] = Date.now();
  if (Object.keys(patch).length) await dbUpdate(dbRef(db, `notifications/${uid}`), patch).catch(() => {});
}

export async function deleteNotif(id: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (uid && remoteItems.some((n) => n.id === id)) {
    await dbRemove(dbRef(db, `notifications/${uid}/${id}`)).catch(() => {});
  }
}

export async function clearNotifs(category?: NotifCategory): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const ids = remoteItems.filter((n) => !category || n.category === category).map((n) => n.id);
  for (const id of ids) await dbRemove(dbRef(db, `notifications/${uid}/${id}`)).catch(() => {});
}

/** Idempotent record write — id embeds the trigger identity so a re-run of
 *  the same condition (server cron + client engine) cannot duplicate. */
export async function pushSyncedNotif(entry: {
  id: string;
  category: NotifCategory;
  title: string;
  body?: string;
  url?: string;
  symbol?: string;
  at?: number;
  priority?: NotifPriority;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const id = entry.id.length > 700 ? entry.id.slice(0, 700) : entry.id;
  try {
    await dbUpdate(dbRef(db, `notifications/${uid}/${id}`), {
      category: entry.category,
      title: entry.title.slice(0, 200),
      body: entry.body?.slice(0, 400),
      url: entry.url,
      symbol: entry.symbol,
      priority: entry.priority ?? "normal",
      at: entry.at ?? Date.now(),
      readAt: null,
    });
  } catch { /* rules/offline — the local log still records it */ }
}

/** Server cron namespaces its records so client writes can never collide. */
export function cronNotifId(alertId: string, triggerAt: number): string {
  return `srv-${alertId}-${triggerAt}`;
}
