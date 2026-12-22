import * as React from "react";
const MOBILE_BREAKPOINT = 768;
export function useIsMobile() {
    // PHASE 94 — lazy-init from window so phones render the mobile layout on
    // the FIRST paint (no desktop→mobile swap frame). Same semantics: the
    // effect below still syncs + listens; SSR returns undefined → false.
    const [isMobile, setIsMobile] = React.useState(() => (typeof window === "undefined" ? undefined : window.innerWidth < MOBILE_BREAKPOINT));
    React.useEffect(() => {
        const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`);
        const onChange = () => {
            setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
        };
        mql.addEventListener("change", onChange);
        setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
        return () => mql.removeEventListener("change", onChange);
    }, []);
    return !!isMobile;
}
