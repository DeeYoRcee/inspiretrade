/** the single initial task (owner brief): exact title/desc/URL/reward */
export const SEED_TASK = {
    id: "ig-follow-inspiretrade",
    title: "Follow InspireTrade on Instagram",
    desc: "Follow our official Instagram account and complete this task to earn XP.",
    platform: "instagram",
    url: "https://www.instagram.com/inspiretrade.site/",
    xp: 20,
    active: true,
    createdAt: 0,
    updatedAt: 0,
};
export const TASKS = { seed: SEED_TASK };
export { sanitizeTask } from "../../../shared/tasks";
