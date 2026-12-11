/**
 * notify — PHASE 155: server-authoritative notification writes.
 *
 * ONE event → ONE notification per recipient, idempotent by a STABLE key the
 * caller derives from the event identity (withdrawal id, account id + day
 * bucket, level number, task id …). A retried request or a re-evaluation of
 * the same condition can never duplicate the record.
 *
 * Categories mirror the client whitelist in client/src/lib/notification-center.ts:
 * trading · challenges · wallet · rewards · community (+ the legacy news /
 * calendar / alert / system kept readable).
 *
 * Priorities: critical (financial/security or imminent drawdown — never
 * suppressible in the in-app history) · important (payout completion,
 * challenge status, level-up) · normal (XP, trade digests, community).
 */

export type NotifPriority = "critical" | "important" | "normal";

export interface NotifPayload {
  category: string;
  title: string;
  body?: string;
  url?: string;
  priority?: NotifPriority;
  at?: number;
}

/** The canonical record shape the client renders. */
export function notifRecord(p: NotifPayload): Record<string, unknown> {
  return {
    category: p.category,
    title: String(p.title).slice(0, 200),
    body: p.body ? String(p.body).slice(0, 400) : null,
    url: p.url || null,
    priority: p.priority || "normal",
    at: p.at ?? Date.now(),
    readAt: null,
  };
}

/** Idempotent write: update() on a stable key never duplicates. */
export async function pushNotif(
  db: { ref: (p: string) => any },
  uid: string,
  notifId: string,
  p: NotifPayload,
): Promise<void> {
  const key = notifId.length > 700 ? notifId.slice(0, 700) : notifId;
  await db.ref(`notifications/${uid}/${key}`).update(notifRecord(p)).catch(() => { /* best-effort — never block the event */ });
}

/**
 * Rolling digest for repetitive low-priority events (per-trade open/close
 * would flood the bell): ONE record per day per account, atomically updated
 * through an RTDB transaction — count and net PnL accumulate, the title and
 * body re-derive from the totals. Re-runs can never duplicate.
 */
export async function pushTradeDigestNotif(
  db: { ref: (p: string) => any },
  uid: string,
  notifId: string,
  addCount: number,
  addNetUsd: number,
  url = "/prop-firm",
): Promise<void> {
  const key = notifId.length > 700 ? notifId.slice(0, 700) : notifId;
  await db.ref(`notifications/${uid}/${key}`).transaction((cur: any) => {
    const base = notifRecord({ category: "trading", title: "", body: "", url, priority: "normal" });
    const count = Math.max(0, Math.round(Number(cur?.count) || 0)) + Math.max(0, Math.round(Number(addCount) || 0));
    const net = r2(Number(cur?.netUsd) || 0) + r2(Number(addNetUsd) || 0);
    const sign = net >= 0 ? "+" : "-";
    return {
      ...base,
      count,
      netUsd: r2(net),
      title: `${count} trade${count === 1 ? "" : "s"} closed today`,
      body: `Net PnL ${sign}$${Math.abs(net).toFixed(2)} across ${count} closed trade${count === 1 ? "" : "s"} today (realized, prop account).`,
      at: Date.now(),
    };
  }).catch(() => { /* best-effort */ });
}

/** UTC day bucket for per-day idempotency keys. */
export function utcDayKey(now: number): string {
  return new Date(now).toISOString().slice(0, 10).replace(/-/g, "");
}

export function r2(v: number): number {
  return Math.round((Number(v) || 0) * 100) / 100;
}
