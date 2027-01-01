/**
 * P329 — user-activity beacon: ONE per signed-in session, mounted ONCE in
 * AuthedShell (App.tsx). Writes ONLY:
 *   presence/{uid}                 → { f, at }  (+ armed onDisconnect().remove())
 *   activityDays/{utcDay}/{uid}    → { f, at }
 * Both paths are rules-granted to auth.uid === $uid ONLY and deny client
 * reads; the server aggregates them through the admin SDK. All times are
 * serverTimestamp()-authored. Writes go through ONE multi-path merge per
 * event, so N tabs writing the same uid nodes collapse into the same nodes
 * (idempotent by RTDB merge semantics).
 *
 * Discipline: 5-minute keep-alive rewrite (also rolls the UTC day marker
 * over midnight), 15-second feature-change throttle, immediate write on
 * (re)connect via the .info/connected sentinel (which re-arms the
 * disconnect hook). SILENT DEGRADATION: RTDB permission errors (rules not
 * yet published) are swallowed — the app never breaks because of the beacon.
 */
import { useEffect, useRef } from "react";
import { useLocation } from "wouter";
import { onValue, onDisconnect, ref, serverTimestamp, update } from "firebase/database";
import { db } from "@/lib/firebase";

export type ActivityFeature =
  | "journal"
  | "terminal"
  | "prop"
  | "rewards"
  | "market"
  | "news"
  | "other";

/** feature-change writes are throttled to one per 15s window */
export const FEATURE_WRITE_THROTTLE_MS = 15_000;
/** keep-alive rewrite every 5 minutes (updates `at`; rolls the day marker at UTC midnight) */
export const PRESENCE_KEEPALIVE_MS = 5 * 60_000;

/**
 * Route → feature mapping (the server re-normalizes through the same
 * whitelist — client labels are never trusted as counts).
 */
export function featureForPath(path: string): ActivityFeature {
  const p = (path || "/").split("?")[0].replace(/\/+$/, "") || "/";
  if (p === "/") return "journal"; // dashboard = the trading journal home
  if (p.startsWith("/terminal")) return "terminal";
  if (p.startsWith("/prop-firm")) return "prop";
  if (p.startsWith("/news")) return "news";
  if (p.startsWith("/market") || p.startsWith("/leaderboard") || p.startsWith("/partner")) return "market";
  if (
    p.startsWith("/rewards") || p.startsWith("/levels") || p.startsWith("/inventory") ||
    p.startsWith("/titles") || p.startsWith("/wallet") || p.startsWith("/certificate")
  ) {
    return "rewards";
  }
  return "other";
}

/**
 * Mount ONCE inside the signed-in shell. Passing null/undefined uid is a
 * no-op (hooks stay unconditional so React rules are never violated).
 */
export function useActivityBeacon(uid?: string | null) {
  const [loc] = useLocation();
  const locRef = useRef(loc);
  locRef.current = loc;
  const stateRef = useRef({ lastWriteAt: 0, lastFeature: null as ActivityFeature | null });
  const writeRef = useRef<((f: ActivityFeature, force?: boolean) => void) | null>(null);

  useEffect(() => {
    if (!uid) {
      writeRef.current = null;
      return;
    }
    let alive = true;
    const presenceRef = ref(db, `presence/${uid}`);
    const armDisconnect = () => {
      try {
        onDisconnect(presenceRef).remove().catch(() => {});
      } catch {
        // degradation is silent by design
      }
    };
    const doWrite = (feature: ActivityFeature, force = false) => {
      if (!alive) return;
      const now = Date.now();
      const st = stateRef.current;
      if (!force && feature === st.lastFeature && now - st.lastWriteAt < FEATURE_WRITE_THROTTLE_MS) return;
      st.lastFeature = feature;
      st.lastWriteAt = now;
      const day = new Date().toISOString().slice(0, 10);
      const at = serverTimestamp();
      update(ref(db), {
        [`presence/${uid}`]: { f: feature, at },
        [`activityDays/${day}/${uid}`]: { f: feature, at },
      })
        .then(armDisconnect)
        .catch(() => {
          // P329: rules not yet published (or offline) — degrade silently
        });
    };
    writeRef.current = doWrite;

    // (re)connect → immediate write + re-arm of the disconnect hook
    const unsub = onValue(ref(db, ".info/connected"), (snap) => {
      if (alive && snap.val() === true) doWrite(featureForPath(locRef.current), true);
    });
    // 5-min keep-alive (forced write updates `at` and rolls the day marker)
    const iv = setInterval(() => {
      if (alive) doWrite(featureForPath(locRef.current), true);
    }, PRESENCE_KEEPALIVE_MS);
    armDisconnect();

    return () => {
      alive = false;
      writeRef.current = null;
      unsub();
      clearInterval(iv);
      try {
        onDisconnect(presenceRef).cancel().catch(() => {});
      } catch {
        // silent
      }
    };
  }, [uid]);

  // route → feature changes (the 15s throttle lives inside doWrite)
  useEffect(() => {
    if (!uid) return;
    writeRef.current?.(featureForPath(loc));
  }, [loc, uid]);
}
