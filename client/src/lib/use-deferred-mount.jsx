import { useEffect, useState } from "react";
/**
 * P166 — deferred dashboard mount.
 *
 * The Dashboard mounts its whole heavy subtree (recharts canvas, the journal
 * table, the calendar) WHILE the P153 route wrapper is animating the page
 * in — the mount work blocks the main thread mid-animation and the entrance
 * stutters (measured: Terminal→Dashboard, one 51-63ms long task inside the
 * enter spring, desktop). Non-critical below-the-fold widgets mount on the
 * first idle slice after the wrapper animation has finished instead; their
 * slots keep min-heights so nothing shifts.
 *
 * requestIdleCallback when available, a short timeout fallback otherwise.
 */
export function useDeferredMount(timeoutMs = 300) {
    const [ready, setReady] = useState(false);
    useEffect(() => {
        const ric = window.requestIdleCallback;
        const cic = window.cancelIdleCallback;
        if (ric) {
            const id = ric(() => setReady(true), { timeout: timeoutMs });
            return () => { if (cic)
                cic(id); };
        }
        const id = window.setTimeout(() => setReady(true), timeoutMs);
        return () => window.clearTimeout(id);
    }, [timeoutMs]);
    return ready;
}
/** The stable slot shown while a deferred widget waits — same card shell, fixed height. */
export function DeferredSlot({ height }) {
    return <div aria-hidden style={{ minHeight: height }} className="rounded-2xl border border-border/40 bg-card/[0.08] animate-pulse"/>;
}
