export const NOTIF_PREFS_DEFAULTS = {
    trading: true,
    challenges: true,
    wallet: true,
    rewards: true,
    community: true,
    sound: true,
    inAppToast: true,
};
/** Always the full-on set — no stored state can disable anything. */
export function loadNotifPrefsLocal() {
    return { ...NOTIF_PREFS_DEFAULTS };
}
export function saveNotifPrefsLocal(_p) {
    /* P158 — preferences are not configurable; nothing is stored. */
}
/** P158 — always-on: returns the defaults, reads nothing from RTDB. */
export async function hydrateNotifPrefs() {
    return { ...NOTIF_PREFS_DEFAULTS };
}
/** P158 — kept for API compatibility; persisting is a no-op. */
export async function persistNotifPrefs(_p) {
    /* permanently on — nothing to store */
}
/**
 * The gate: is a notification with this category/priority visible?
 * CRITICAL financial/security records (wallet + challenges by contract)
 * ALWAYS render — preferences control everything else.
 */
export function isNotifVisible(_prefs, _category, _priority) {
    // P158 — always on: every category and priority renders, so critical
    // financial events can never be hidden by any setting.
    return true;
}
/** A tiny WebAudio chime (no asset, no dependency) — respects the sound pref. */
export function playNotifChime() {
    try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx)
            return;
        const ctx = new Ctx();
        const now = ctx.currentTime;
        for (const [freq, at] of [[880, 0], [1174.7, 0.09]]) {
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
        setTimeout(() => void ctx.close().catch(() => { }), 600);
    }
    catch { /* audio blocked — silent */ }
}
