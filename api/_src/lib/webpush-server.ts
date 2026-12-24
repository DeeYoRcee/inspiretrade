/**
 * P226 — SHARED web-push delivery. Extracted from alerts-cron so ANY
 * trusted-server path (SL/TP settlement, level-up, the daily floor) can
 * push through the SAME infrastructure: VAPID env credentials,
 * pushSubs/{uid} subscriptions, dead-subscription pruning. Nothing here
 * ever trusts client-submitted events — callers push only AFTER their own
 * server-side commit succeeded.
 */
import * as webpush from "web-push";
import { rtdb } from "./firebase";

const VAPID_SUBJECT = "mailto:support@inspiretrade.app";

export function pushConfigured(): boolean {
  return !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

export interface PushPayload { title: string; body: string; url?: string; tag?: string }

/** Send one push to every browser of a user; prune dead subscriptions.
 *  Never throws — a push failure must never break the settlement path
 *  that triggered it (the in-app notification history already persisted). */
export async function sendUserPush(uid: string, payload: PushPayload): Promise<number> {
  if (!pushConfigured()) return 0;
  try {
    webpush.setVapidDetails(VAPID_SUBJECT, process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  } catch { /* push disabled this run */ return 0; }
  const snap = await rtdb().ref(`pushSubs/${uid}`).once("value").catch(() => null);
  const subs = (snap?.val() || {}) as Record<string, any>;
  let sent = 0;
  await Promise.allSettled(Object.entries<any>(subs).map(async ([key, row]) => {
    if (!row?.sub?.endpoint) return;
    try {
      await webpush.sendNotification(row.sub, JSON.stringify(payload), {
        vapidDetails: { subject: VAPID_SUBJECT, publicKey: process.env.VAPID_PUBLIC_KEY!, privateKey: process.env.VAPID_PRIVATE_KEY! },
      });
      sent++;
    } catch (err: any) {
      // 404/410 = the browser no longer knows this subscription — drop it
      if (err?.statusCode === 404 || err?.statusCode === 410) {
        await rtdb().ref(`pushSubs/${uid}/${key}`).remove().catch(() => {});
      }
    }
  }));
  return sent;
}

/** P226 — per-user push preference gate. Settings live in pushSettings/{uid}
 *  (mirrored from the client's alert settings); a MISSING flag means the
 *  previous behavior = enabled (the sanitizeSettings convention). */
export async function pushEnabledFor(uid: string, flag: "tradeNotifs" | "systemNotifs" | "tradingAlerts"): Promise<boolean> {
  const prefs = await rtdb().ref(`pushSettings/${uid}`).get().catch(() => null);
  const v = prefs?.val()?.[flag];
  return v !== false;
}
