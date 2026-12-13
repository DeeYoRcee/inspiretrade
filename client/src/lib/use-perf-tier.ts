import { useEffect, useState } from "react";

/**
 * P169 — device performance tier.
 *
 * "low" targets older Android phones, entry-level laptops and integrated
 * graphics: navigator.deviceMemory (<4GB), few cores (<=4) or the user's
 * data-saver flag. The tier drives two classes of degradation that KEEP the
 * design language intact:
 *  - canvas backdrops drop to DPR 1 and halve their particle budget
 *    (ThemeBackdrop reads it directly);
 *  - CSS drops the glass blur radius on html[data-perf="low"] (index.css) —
 *    same glass recipe, roughly half the composite cost.
 * Everything else (transitions, navigation, hover language) stays untouched.
 */
export type PerfTier = "low" | "high";

function detect(): PerfTier {
  try {
    const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
    if (nav.connection?.saveData) return "low";
    if (typeof nav.deviceMemory === "number" && nav.deviceMemory > 0 && nav.deviceMemory < 4) return "low";
    if (typeof nav.hardwareConcurrency === "number" && nav.hardwareConcurrency > 0 && nav.hardwareConcurrency <= 4) return "low";
  } catch { /* continue as high */ }
  return "high";
}

/** Sets html[data-perf] once per document and returns the tier. */
export function usePerfTier(): PerfTier {
  const [tier] = useState<PerfTier>(detect);
  useEffect(() => {
    document.documentElement.dataset.perf = tier;
  }, [tier]);
  return tier;
}

/** Shared canvas scene constants — kept next to the tier so both move together. */
export const SCENE_LIMITS = {
  high: { dprCap: 2, frameMs: 1000 / 30 }, // 30fps draw cap: a slow ambient drift is visually identical at 30 and 60
  low: { dprCap: 1, frameMs: 1000 / 30 },
} as const;
