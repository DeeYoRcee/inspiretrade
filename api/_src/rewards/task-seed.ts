/**
 * P117 — the reference task seed + the API-side TaskDef import surface.
 * Kept next to the rewards dispatcher so the ONLY Vercel function budget is
 * respected (tasks ride /api/rewards/claim, no new functions).
 *
 * P117.1 — the initial (and only) task is the Instagram follow task. It is
 * seeded IDEMPOTENTLY on the first task-list call (transaction — concurrent
 * first calls can never duplicate it); the Owner Panel can edit, deactivate
 * or delete it afterwards like any other task. The XP amount (20) is the
 * server-side configuration — clients can never change what a claim pays.
 */
import type { TaskDef } from "../../../shared/tasks";

/** the single initial task (owner brief): exact title/desc/URL/reward */
export const SEED_TASK: TaskDef = {
  id: "ig-follow-inspiretrade",
  title: "Follow InspireTrade on Instagram",
  desc: "Follow our official Instagram account and complete this task to earn XP.",
  platform: "instagram",
  url: "https://www.instagram.com/inspiretrade.app/",
  xp: 20,
  active: true,
  createdAt: 0,
  updatedAt: 0,
};

/** P182 (owner) — the Instagram handle migrated to the .app domain; an
 *  already-seeded task that still carries a legacy URL is refreshed in place
 *  by the rewards endpoint's seed transaction (same id, same reward). */
export const LEGACY_SEED_URLS: string[] = ["https://www.instagram.com/inspiretrade.site/"];

export const TASKS = { seed: SEED_TASK };
export { sanitizeTask } from "../../../shared/tasks";
export type { TaskDef } from "../../../shared/tasks";
