/**
 * notification-prefs — PHASE 155 → P158: notifications are ALWAYS ON.
 *
 * The owner removed the preference card ("bu qism o'zi avtomatik yoqilgan
 * bo'lsin, nastroyka qilib bo'lmasin"): every category, the chime and the
 * in-app toast are permanently enabled and cannot be switched off. The
 * hydrate/persist API keeps its shape (the bell compiles unchanged) but no
 * longer touches RTDB or localStorage — that also removes a Firebase read
 * per bell mount. THE CRITICAL GUARD still holds trivially: every record
 * renders, so critical financial events can never be hidden.
 */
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

/** Always the full-on set — no stored state can disable anything. */
export function loadNotifPrefsLocal(): NotificationPrefs {
  return { ...NOTIF_PREFS_DEFAULTS };
}

export function saveNotifPrefsLocal(_p: NotificationPrefs): void {
  /* P158 — preferences are not configurable; nothing is stored. */
}

/** P158 — always-on: returns the defaults, reads nothing from RTDB. */
export async function hydrateNotifPrefs(): Promise<NotificationPrefs> {
  return { ...NOTIF_PREFS_DEFAULTS };
}

/** P158 — kept for API compatibility; persisting is a no-op. */
export async function persistNotifPrefs(_p: NotificationPrefs): Promise<void> {
  /* permanently on — nothing to store */
}

/**
 * The gate: is a notification with this category/priority visible?
 * CRITICAL financial/security records (wallet + challenges by contract)
 * ALWAYS render — preferences control everything else.
 */
export function isNotifVisible(_prefs: NotificationPrefs, _category: NotifCategory, _priority?: NotifPriority | null): boolean {
  // P158 — always on: every category and priority renders, so critical
  // financial events can never be hidden by any setting.
  return true;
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
