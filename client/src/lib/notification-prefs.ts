/**
 * notification-prefs — PHASE 155: per-user notification preferences.
 *
 * Stored in RTDB `users/{uid}/prefs/notificationPrefs` with a localStorage
 * mirror (the same pattern LevelUpCelebration uses for prefs), so the
 * settings survive devices and load instantly on paint. THE CRITICAL GUARD:
 * critical-priority wallet/challenge records always render in the in-app
 * history — no preference can suppress them (financial/security events).
 */
import { ref as dbRef, get as dbGet, set as dbSet } from "firebase/database";
import { db, auth } from "@/lib/firebase";
import type { NotifCategory, NotifPriority } from "@/lib/notification-center";

export interface NotificationPrefs {
  trading: boolean;
  challenges: boolean;
  wallet: boolean;
  rewards: boolean;
  community: boolean;
  /** short chime when a new notification arrives while the panel is closed */
  sound: boolean;
  /** in-app toast for new notifications */
  inAppToast: boolean;
}

export const NOTIF_PREFS_DEFAULTS: NotificationPrefs = {
  trading: true,
  challenges: true,
  wallet: true,
  rewards: true,
  community: true,
  sound: true,
  inAppToast: true,
};

const LS_KEY = "it_notification_prefs";
const RTDB_PATH = "prefs/notificationPrefs";

/** Categories gated by a preference — the legacy content feeds (news /
 *  calendar / trading-alert engine) keep their own existing controls. */
const GATED: NotifCategory[] = ["trading", "challenges", "wallet", "rewards", "community"];

export function loadNotifPrefsLocal(): NotificationPrefs {
  try {
    const raw = localStorage.getItem(LS_KEY);
    return raw ? { ...NOTIF_PREFS_DEFAULTS, ...(JSON.parse(raw) as Partial<NotificationPrefs>) } : { ...NOTIF_PREFS_DEFAULTS };
  } catch {
    return { ...NOTIF_PREFS_DEFAULTS };
  }
}

export function saveNotifPrefsLocal(p: NotificationPrefs): void {
  try { localStorage.setItem(LS_KEY, JSON.stringify(p)); } catch { /* private mode */ }
}

/** Merge from RTDB when signed in (the server copy wins over the mirror). */
export async function hydrateNotifPrefs(): Promise<NotificationPrefs> {
  const uid = auth.currentUser?.uid;
  if (!uid) return loadNotifPrefsLocal();
  try {
    const snap = await dbGet(dbRef(db, `users/${uid}/${RTDB_PATH}`));
    const remote = snap.val() as Partial<NotificationPrefs> | null;
    const merged = { ...loadNotifPrefsLocal(), ...(remote || {}) };
    saveNotifPrefsLocal(merged);
    return merged;
  } catch {
    return loadNotifPrefsLocal();
  }
}

export async function persistNotifPrefs(p: NotificationPrefs): Promise<void> {
  saveNotifPrefsLocal(p);
  const uid = auth.currentUser?.uid;
  if (uid) await dbSet(dbRef(db, `users/${uid}/${RTDB_PATH}`), p).catch(() => { /* mirror-only offline */ });
}

/**
 * The gate: is a notification with this category/priority visible?
 * CRITICAL financial/security records (wallet + challenges by contract)
 * ALWAYS render — preferences control everything else.
 */
export function isNotifVisible(prefs: NotificationPrefs, category: NotifCategory, priority?: NotifPriority | null): boolean {
  if (!GATED.includes(category)) return true; // news/calendar/alert/system
  if ((category === "wallet" || category === "challenges") && priority === "critical") return true;
  return (prefs as unknown as Record<string, boolean | undefined>)[category] !== false;
}

/** A tiny WebAudio chime (no asset, no dependency) — respects the sound pref. */
export function playNotifChime(): void {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    for (const [freq, at] of [[880, 0], [1174.7, 0.09]] as const) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + at);
      gain.gain.exponentialRampToValueAtTime(0.06, now + at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + at);
      osc.stop(now + at + 0.25);
    }
    setTimeout(() => void ctx.close().catch(() => {}), 600);
  } catch { /* audio blocked — silent */ }
}
