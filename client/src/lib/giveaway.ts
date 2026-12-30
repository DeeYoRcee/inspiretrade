/* P258 — Christmas Giveaway client helpers: ONE authoritative deadline comes
   from the server (absolute epoch ms — survives refresh/login, survives clock
   differences as far as the display goes, and entries are validated
   server-side against the same value). */
import { auth } from "@/lib/firebase";
import { authedFetch } from "@/lib/api";

export interface GiveawayStatus {
  ok: boolean;
  event: string;
  poolUsd: number;
  winners: number;
  distribution: { size: number; count: number; label: string }[];
  deadlineMs: number;
  tzLabel: string;
  closed: boolean;
  drawn: boolean;
  ended: boolean;
  entrantCount: number;
  entered: boolean | null;
  username?: string | null;
  usernameRequired?: boolean;
}

export const GIVEAWAY_SEEN_KEY = "xmas-giveaway-2026-seen";
/* P287 — session status cache: the popup must appear the INSTANT the site
   opens (exactly like the Daily Reward dialog) instead of waiting for the
   serverless status call (cold start = seconds). The last AUTHED status
   lives in localStorage with a 10-minute freshness window; the popup opens
   with it and silently swaps in the fresh server values when they land. */
const STATUS_CACHE_KEY = "it-giveaway-status-cache";
const STATUS_CACHE_MAX_AGE_MS = 10 * 60_000;

function writeStatusCache(s: GiveawayStatus) {
  try {
    if (s.entered == null) return; // guest-fallback reads never seed the popup
    localStorage.setItem(STATUS_CACHE_KEY, JSON.stringify({ at: Date.now(), uid: auth.currentUser?.uid, status: s }));
  } catch { /* private mode */ }
}

export function readCachedGiveawayStatus(): GiveawayStatus | null {
  try {
    const raw = localStorage.getItem(STATUS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at: number; uid?: string; status: GiveawayStatus };
    if (!auth.currentUser || parsed?.uid !== auth.currentUser.uid) return null;
    if (!parsed?.status || typeof parsed.at !== "number") return null;
    if (Date.now() - parsed.at > STATUS_CACHE_MAX_AGE_MS) return null;
    return parsed.status;
  } catch {
    return null;
  }
}

/** Public status — works signed-out (Instagram landing) and signed-in. */
export async function fetchGiveawayStatus(): Promise<GiveawayStatus | null> {
  try {
    const r = await fetch("/api/admin?action=giveaway-status", { cache: "no-store" });
    if (!r.ok) return null;
    return (await r.json()) as GiveawayStatus;
  } catch {
    return null;
  }
}

/** Signed-in status (adds the entered flag) + entry.
 *  P271 — ONE status call per page load for every caller (popup, gate,
 *  sections): a 30s module-level promise cache. This was the Firestore
 *  quota burner — every mount used to re-read the config + entry docs.
 *  P310 — STALE-RESPONSE GUARD: every fetch carries a monotonically
 *  increasing generation. A response that arrives after a newer fetch
 *  started (login switch, forced retry, invalidated cache) resolves to
 *  null instead of its data, so an out-of-order answer can NEVER
 *  overwrite the newer participation state, and a guest/other-account
 *  answer can never leak into a signed-in session. */
let statusCache: { uid: string | null; at: number; p: Promise<GiveawayStatus | null> } | null = null;
let statusGen = 0;
const STATUS_TTL_MS = 30_000;

export function fetchGiveawayStatusAuthed(force = false): Promise<GiveawayStatus | null> {
  if (force) statusCache = null;
  const uid = auth.currentUser?.uid ?? null;
  if (statusCache && statusCache.uid === uid && Date.now() - statusCache.at < STATUS_TTL_MS) return statusCache.p;
  const gen = ++statusGen;
  const p = (async () => {
    try {
      const s = await authedFetch<GiveawayStatus>("/api/admin?action=giveaway-status");
      if ((auth.currentUser?.uid ?? null) !== uid || gen !== statusGen) return null;
      if (s?.ok) writeStatusCache(s);
      return s;
    } catch (error: any) {
      if (error?.code === "QUOTA_EXHAUSTED") return null;
      if ((auth.currentUser?.uid ?? null) !== uid || gen !== statusGen) return null;
      const publicStatus = await fetchGiveawayStatus();
      return (auth.currentUser?.uid ?? null) === uid && gen === statusGen ? publicStatus : null;
    }
  })();
  statusCache = { uid, at: Date.now(), p };
  return p;
}

/** P310 — true when `p` is still the CURRENT status fetch. Callers treat a
 *  null result as an ERROR only when this returns true; a null from a
 *  superseded fetch is ignored (the newer fetch owns the UI state). */
export function isLatestStatusFetch(p: Promise<GiveawayStatus | null>): boolean {
  return !!statusCache && statusCache.p === p;
}

/** P287 — drop the shared cache after an entry (so the joined state reads fresh).
 *  P310 — the invalidation also bumps the generation: any in-flight status
 *  fetch launched before the entry becomes stale and can no longer paint a
 *  pre-join state over the post-join truth. */
export function invalidateGiveawayStatus() {
  statusCache = null;
  statusGen += 1;
  try { localStorage.removeItem(STATUS_CACHE_KEY); } catch { /* optional storage */ }
}

/* P287 — the participant roster behind the Giveaway modal: the live count
   plus the latest handles (server exposes usernames only). 60s client cache. */
export interface GiveawayEntrant { username: string | null; enteredAt: number }
export interface GiveawayEntrantsResponse { ok: boolean; count: number; entrants: GiveawayEntrant[] }

let entrantsCache: { uid: string | null; at: number; p: Promise<GiveawayEntrantsResponse | null> } | null = null;

export function fetchGiveawayEntrants(): Promise<GiveawayEntrantsResponse | null> {
  const uid = auth.currentUser?.uid ?? null;
  if (entrantsCache && entrantsCache.uid === uid && Date.now() - entrantsCache.at < 60_000) return entrantsCache.p;
  const p = (async () => {
    try {
      return await authedFetch<GiveawayEntrantsResponse>("/api/admin?action=giveaway-entrants");
    } catch {
      return null;
    }
  })();
  entrantsCache = { uid, at: Date.now(), p };
  return p;
}

export function invalidateGiveawayEntrants() {
  entrantsCache = null;
}

export async function enterGiveaway(): Promise<{ ok: boolean; firstTime?: boolean; entrantCount?: number; error?: string; message?: string }> {
  try {
    const result = await authedFetch<{ ok: boolean; firstTime?: boolean; entrantCount?: number; error?: string; message?: string }>("/api/admin?action=giveaway-enter", {});
    if (result.ok) {
      invalidateGiveawayStatus();
      invalidateGiveawayEntrants();
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('it-giveaway:changed'));
    }
    return result;
  } catch (e: any) {
    return { ok: false, error: e?.code || "ERROR", message: e?.message || String(e) };
  }
}

/* P260 (owner) — the event shows on EVERY visit while it is active (entered
   users see their "you are in" state + countdown); it stops only when the
   event ends or entries are closed. */
export function shouldShowGiveaway(status: GiveawayStatus | null): boolean {
  if (!status?.ok) return false;
  if (status.ended || status.closed) return false;
  return true;
}

export function markGiveawaySeen() {
  try { localStorage.setItem(GIVEAWAY_SEEN_KEY, "1"); } catch { /* private mode */ }
}
