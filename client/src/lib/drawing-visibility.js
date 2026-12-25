const LS_KEY = "it_tool_visibility_v1";
let cache = null;
const listeners = new Set();
function readCache() {
    if (cache)
        return cache;
    try {
        const raw = localStorage.getItem(LS_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        cache = parsed && typeof parsed === "object" ? parsed : {};
    }
    catch {
        cache = {};
    }
    return cache;
}
function writeCache(next) {
    cache = next;
    try {
        localStorage.setItem(LS_KEY, JSON.stringify(next));
    }
    catch { /* private mode — session-only */ }
    listeners.forEach((fn) => fn());
}
export function subscribeToolVisibility(fn) {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
}
/** For useSyncExternalStore — returns the stable cache reference. */
export function getToolVisibilitySnapshot() {
    return readCache();
}
/** true → the tool type renders and is hit-testable (default). */
export function isVisibleTool(type) {
    const map = readCache();
    // "__all__" is the hide-everything sentinel (show-all/hide-all buttons);
    // per-type overrides still apply on top of it
    if (map.__all__ === false)
        return false;
    return map[type] !== false;
}
export function setToolVisible(type, visible) {
    const next = { ...readCache() };
    if (visible)
        delete next[type];
    else
        next[type] = false;
    writeCache(next);
}
/** Show-all / hide-all in one flag (the sentinel above). */
export function setAllToolsVisible(visible) {
    const next = { ...readCache() };
    if (visible)
        delete next.__all__;
    else
        next.__all__ = false;
    writeCache(next);
}
export function resetToolVisibility() {
    writeCache({});
}
