/**
 * PHASE 107 — Yandex Autoplacement (page-id 20592188).
 *
 * The EXACT code supplied by the website owner:
 *   <script src="https://yandex.ru/ads/system/context.js" async></script>
 *   <script data-page-id="20592188" src="https://yandex.ru/ads/system/ap-loader.js" async></script>
 *
 * The src URLs and the page id MUST NOT be edited here.
 *
 * SPA rules this component enforces:
 *  - Scripts are injected ONCE per page load (module singleton + a DOM safety
 *    net) — React re-renders, StrictMode double-mounts and route navigation
 *    can never duplicate them.
 *  - Injection happens only while the current route is an approved PUBLIC
 *    content page (see lib/ad-routes.ts); the auth state is awaited first so
 *    an authed user on "/" (private Dashboard) never triggers it.
 *  - The third-party scripts cannot be unloaded inside an SPA, so when the
 *    user navigates to an app/private surface any already-rendered ad DOM is
 *    SUPPRESSED via the `ads-off` class on <html> (see index.css) instead of
 *    being removed — no dangling script references, no ads shown.
 *  - Both scripts are `async` — nothing here blocks rendering or the PWA.
 *
 * This is ordinary autoplacement advertising — NOT Rewarded Ads: no XP,
 * cases, money or any other reward is ever tied to it.
 */
import { useEffect } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { adsAllowedFor } from "@/lib/ad-routes";
const CONTEXT_SRC = "https://yandex.ru/ads/system/context.js";
const AP_LOADER_SRC = "https://yandex.ru/ads/system/ap-loader.js";
export const YANDEX_PAGE_ID = "20592188";
let injected = false;
/** Idempotent, order-preserving injection of the exact owner-supplied code. */
function ensureYandexAutoplacementScripts() {
    if (injected)
        return;
    const hasContext = !!document.querySelector(`script[src="${CONTEXT_SRC}"]`);
    const hasLoader = !!document.querySelector(`script[data-page-id="${YANDEX_PAGE_ID}"]`);
    if (hasContext && hasLoader) {
        injected = true; // already present (e.g. fast-refresh) — never duplicate
        return;
    }
    if (!hasContext) {
        const s = document.createElement("script");
        s.src = CONTEXT_SRC;
        s.async = true;
        document.head.appendChild(s);
    }
    if (!hasLoader) {
        const s = document.createElement("script");
        s.src = AP_LOADER_SRC;
        s.async = true;
        s.dataset.pageId = YANDEX_PAGE_ID; // renders as data-page-id="20592188"
        document.head.appendChild(s);
    }
    injected = true;
}
export default function YandexAutoplacement() {
    const [location] = useLocation();
    const { user, loading } = useAuth();
    const allowed = adsAllowedFor(location, !loading && !!user);
    useEffect(() => {
        if (loading)
            return; // wait for the auth decision — no premature injection
        if (allowed)
            ensureYandexAutoplacementScripts();
        // suppression is a class toggle: cheap, reversible, and it also covers
        // blocks the loader may add later while the class is set
        document.documentElement.classList.toggle("ads-off", !allowed);
        return () => { document.documentElement.classList.remove("ads-off"); };
    }, [allowed, loading]);
    return null;
}
