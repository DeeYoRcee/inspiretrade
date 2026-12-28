/* P258 — Christmas Giveaway client helpers: ONE authoritative deadline comes
   from the server (absolute epoch ms — survives refresh/login, survives clock
   differences as far as the display goes, and entries are validated
   server-side against the same value). */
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
    localStorage.setItem(STATUS_CACHE_KEY, JSON.stringify({ at: Date.now(), status: s }));
  } catch { /* private mode */ }
}

export function readCachedGiveawayStatus(): GiveawayStatus | null {
  try {
    const raw = localStorage.getItem(STATUS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at: number; status: GiveawayStatus };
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
 *  quota burner — every mount used to re-read the config + entry docs. */
let statusCache: { at: number; p: Promise<GiveawayStatus | null> } | null = null;
const STATUS_TTL_MS = 30_000;

export function fetchGiveawayStatusAuthed(): Promise<GiveawayStatus | null> {
  if (statusCache && Date.now() - statusCache.at < STATUS_TTL_MS) return statusCache.p;
  const p = (async () => {
    try {
      const s = await authedFetch<GiveawayStatus>("/api/admin?action=giveaway-status");
      if (s?.ok) writeStatusCache(s);
      return s;
    } catch {
      return fetchGiveawayStatus();
    }
  })();
  statusCache = { at: Date.now(), p };
  return p;
}

/** P287 — drop the shared cache after an entry (so the joined state reads fresh). */
export function invalidateGiveawayStatus() {
  statusCache = null;
}

/* P287 — the participant roster behind the Giveaway modal: the live count
   plus the latest handles (server exposes usernames only). 60s client cache. */
export interface GiveawayEntrant { username: string | null; enteredAt: number }
export interface GiveawayEntrantsResponse { ok: boolean; count: number; entrants: GiveawayEntrant[] }

let entrantsCache: { at: number; p: Promise<GiveawayEntrantsResponse | null> } | null = null;

export function fetchGiveawayEntrants(): Promise<GiveawayEntrantsResponse | null> {
  if (entrantsCache && Date.now() - entrantsCache.at < 60_000) return entrantsCache.p;
  const p = (async () => {
    try {
      return await authedFetch<GiveawayEntrantsResponse>("/api/admin?action=giveaway-entrants");
    } catch {
      return null;
    }
  })();
  entrantsCache = { at: Date.now(), p };
  return p;
}

export function invalidateGiveawayEntrants() {
  entrantsCache = null;
}

export async function enterGiveaway(): Promise<{ ok: boolean; firstTime?: boolean; entrantCount?: number; error?: string; message?: string }> {
  try {
    return await authedFetch("/api/admin?action=giveaway-enter", {});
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
