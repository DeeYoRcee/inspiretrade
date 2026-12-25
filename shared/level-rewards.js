/**
 * level-rewards — PHASE 102 pure case-bundle engine (NO I/O, no Firebase).
 *
 * ONE authoritative implementation of "credit the case bundles for reached
 * levels" used by xp-server.ts grantXpOnce inside its atomic transaction:
 *   · every level from prevLevel+1 up to min(newLevel, REWARD_SCHEDULE_
 *     MAX_LEVEL) credits its shared/xp.ts rewardsForLevel() bundle ONCE
 *     (marker xpGrants/levelRewards/{level});
 *   · PHASE 102 BACKFILL — traders who were ALREADY past level 30 when the
 *     30-39 schedule shipped receive the missing 30..currentLevel bundles
 *     exactly once (same markers; levels ≤29 are never re-audited).
 * Because the whole decision is marker-driven, a replayed grant, a refresh,
 * a second device or a concurrent claim can never credit a level twice.
 */
import { rewardsForLevel, REWARD_SCHEDULE_MAX_LEVEL } from "./xp.ts";
const BACKFILL_FROM = 30; // PHASE 102 — the schedule extension starts here
export function applyLevelBundles(prevLevel, newLevel, existingMarkers, cases, goldCases, tradingCases, now) {
    const markers = { ...(existingMarkers || {}) };
    const levelRewards = [];
    let c = cases;
    let g = goldCases;
    let t = tradingCases;
    const credit = (L, backfill) => {
        if (markers[L])
            return;
        const bundle = rewardsForLevel(L);
        if (!bundle)
            return;
        c += bundle.inspire;
        g += bundle.gold;
        t += bundle.trading;
        markers[L] = backfill ? { at: now, backfill: true } : { at: now };
        levelRewards.push({ level: L, ...bundle });
    };
    // 1) newly CROSSED levels (the classic level-up path)
    for (let L = prevLevel + 1; L <= Math.min(newLevel, REWARD_SCHEDULE_MAX_LEVEL); L++)
        credit(L, false);
    // 2) PHASE 102 backfill for anyone ALREADY past the extended range
    for (let L = BACKFILL_FROM; L <= Math.min(newLevel, REWARD_SCHEDULE_MAX_LEVEL); L++)
        credit(L, true);
    return { cases: c, goldCases: g, tradingCases: t, markers, levelRewards };
}
