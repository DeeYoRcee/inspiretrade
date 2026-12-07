/**
 * P117 — REWARDS TASKS (pure, shared by the API bundles, the client and the
 * test runner — same pattern as shared/frames.ts / shared/xp.ts).
 *
 * A task is a small promo mission ("Follow InspireTrade on Instagram") the
 * owner creates in the Owner Panel. The user opens the external link and
 * self-claims (P117.1: NO owner approval — the reward is granted
 * automatically, once per user, server-side and atomically via the existing
 * grantXpOnce engine).
 *
 * This module holds ONLY the pure shapes + validation. Storage lives in RTDB:
 *   tasks/{taskId}                  → TaskDef (server-written ONLY, via /api/admin)
 *   economy/{uid}/xpGrants/task/{taskId} → the claim marker (grantXpOnce)
 *   taskClaims/{taskId}/{uid}       → stats mirror for the Owner Panel
 */

export const TASK_XP_MIN = 1;
export const TASK_XP_MAX = 10_000;
export const TASK_TITLE_MAX = 90;
export const TASK_DESC_MAX = 400;

/** Future-scalable platform set (P117 §6): the engine is config-driven — the
 *  platform is a LABEL + the url the client opens; no per-platform logic. */
export const TASK_PLATFORMS = [
  "instagram",
  "telegram",
  "youtube",
  "website",
  "x",
  "custom",
] as const;
export type TaskPlatform = (typeof TASK_PLATFORMS)[number];

export interface TaskDef {
  id: string;
  title: string;
  desc: string;
  platform: TaskPlatform;
  /** the external link the client opens in a new tab / external browser */
  url: string;
  /** server-authoritative XP reward — the client NEVER sends an amount */
  xp: number;
  active: boolean;
  createdAt: number;
  updatedAt: number;
}

export function taskPlatformValid(p: unknown): p is TaskPlatform {
  return typeof p === "string" && (TASK_PLATFORMS as readonly string[]).includes(p);
}

/** http(s) only — javascript:/data: URLs must never be handed to users */
export function taskUrlValid(url: unknown): url is string {
  if (typeof url !== "string") return false;
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

/** stable slug id from the title (owner can also pass an explicit id) */
export function slugifyTaskId(title: string): string {
  const base = String(title || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return base || "task";
}

/**
 * Validate an owner-submitted task create/update payload. Returns a CLEAN
 * TaskDef or null — the API writes only the sanitized value, so a forged
 * payload can never inject an xp amount outside [1..10000], an active flag
 * of the wrong type, a javascript: URL or oversized text.
 */
export function sanitizeTask(
  raw: unknown,
  existing?: TaskDef | null,
): TaskDef | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const now = Date.now();
  const title = typeof r.title === "string" ? r.title.trim() : "";
  const desc = typeof r.desc === "string" ? r.desc.trim() : "";
  const platform = r.platform;
  const url = r.url;
  const active = r.active === undefined ? (existing?.active ?? true) : r.active === true;
  const id = typeof r.id === "string" && /^[a-z0-9][a-z0-9-]{2,48}$/.test(r.id)
    ? r.id
    : existing?.id ?? slugifyTaskId(title);
  if (!title || title.length > TASK_TITLE_MAX) return null;
  if (desc.length > TASK_DESC_MAX) return null;
  if (!taskPlatformValid(platform)) return null;
  if (!taskUrlValid(url)) return null;
  // XP must be a WHOLE NUMBER typed as such — "999" (string) or any coerced
  // value never counts: the reward is always the server-side configuration
  if (typeof r.xp !== "number" || !Number.isInteger(r.xp) || r.xp < TASK_XP_MIN || r.xp > TASK_XP_MAX) return null;
  const xp = r.xp;
  return {
    id,
    title,
    desc,
    platform,
    url,
    xp,
    active,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
}

/** what the client may receive: full TaskDefs, no claim bookkeeping */
export function publicTask(def: TaskDef): TaskDef {
  return { ...def };
}
