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

/** Signed-in status (adds the entered flag) + entry. */
export async function fetchGiveawayStatusAuthed(): Promise<GiveawayStatus | null> {
  try {
    return await authedFetch<GiveawayStatus>("/api/admin?action=giveaway-status");
  } catch {
    return fetchGiveawayStatus();
  }
}

export async function enterGiveaway(): Promise<{ ok: boolean; firstTime?: boolean; error?: string; message?: string }> {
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
