import { useEffect, useState } from "react";
function detect() {
    try {
        const nav = navigator;
        if (nav.connection?.saveData)
            return "low";
        if (typeof nav.deviceMemory === "number" && nav.deviceMemory > 0 && nav.deviceMemory < 4)
            return "low";
        if (typeof nav.hardwareConcurrency === "number" && nav.hardwareConcurrency > 0 && nav.hardwareConcurrency <= 4)
            return "low";
    }
    catch { /* continue as high */ }
    return "high";
}
/** Sets html[data-perf] once per document and returns the tier. */
export function usePerfTier() {
    const [tier] = useState(detect);
    useEffect(() => {
        document.documentElement.dataset.perf = tier;
    }, [tier]);
    return tier;
}
/** Shared canvas scene constants — kept next to the tier so both move together. */
export const SCENE_LIMITS = {
    high: { dprCap: 2, frameMs: 1000 / 30 }, // 30fps draw cap: a slow ambient drift is visually identical at 30 and 60
    low: { dprCap: 1, frameMs: 1000 / 30 },
};
