import { useEffect, useState } from "react";
/**
 * PHASE 94 — touch/pointer detection shared by the chart surface.
 *
 * `pointer: coarse` matches phones/tablets (and touch-screen laptops the OS
 * reports as coarse-primary). Everything touch-specific in PriceChart /
 * DrawingCanvas / chart dialogs is gated behind this — the mouse code paths
 * are untouched and stay the default on desktop.
 */
const QUERY = "(pointer: coarse)";
const mq = typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(QUERY)
    : null;
/** Plain (non-reactive) check for event-handler code paths — cached media query. */
export function coarsePointer() {
    return !!mq?.matches;
}
/** Reactive check for render-time UI (touch action chip, dialog placement). */
export function useCoarsePointer() {
    const [coarse, setCoarse] = useState(coarsePointer);
    useEffect(() => {
        if (!mq)
            return;
        const sync = () => setCoarse(mq.matches);
        sync();
        mq.addEventListener?.("change", sync);
        return () => mq.removeEventListener?.("change", sync);
    }, []);
    return coarse;
}
