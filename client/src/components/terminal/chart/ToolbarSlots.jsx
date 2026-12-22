/**
 * ToolbarSlots — PHASE 103: a tiny context that lets the MOBILE terminal shell
 * inject extra controls into the chart's own toolbar row (ChartToolbar) that
 * lives deep inside PriceChart/MultiChartWorkspace.
 *
 * The owner's phone request: the shell's top strip (symbol · ask/bid ·
 * timeframe · account) disappears and the chart starts right under the page
 * top — but the ACCOUNT switcher must stay reachable, sitting BEFORE the
 * Indicators button in the chart toolbar. The desktop shell never provides
 * this context, so the desktop toolbar renders byte-identical output.
 */
import { createContext, useContext } from "react";
export const ToolbarSlotsContext = createContext(null);
export function useToolbarSlots() {
    return useContext(ToolbarSlotsContext);
}
