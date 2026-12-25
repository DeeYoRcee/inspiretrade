/**
 * Chart persistence — drawings, indicators and named layouts per user in
 * Firebase Realtime Database, with a localStorage mirror so the chart looks
 * identical on the very first paint (RTDB round-trip ~100ms+).
 *
 * Paths (readable only via the user's auth — see firestore/RTDB rules):
 *   chart/{uid}/drawings/{symbol}   → { [id]: Drawing }
 *   chart/{uid}/indicators/{symbol} → { [id]: IndicatorConfig }
 *   chart/{uid}/layouts             → { [name]: LayoutSnapshot }
 */
import { get, onValue, ref as dbRef, remove, set, update } from "firebase/database";
import { auth, db } from "@/lib/firebase";
import { __sanitizeDrawingList, filterTombstonedDrawings } from "@/lib/drawings";
import { readFavoritesLocal, writeFavoritesLocal, MAX_FAVORITES } from "@/lib/drawing-favorites";
import { sanitizeGroups } from "@/lib/drawing-tree";
import { sanitizeDefaultsMap } from "@/lib/drawing-defaults";
import { sanitizeIndicatorList } from "@/lib/indicators-config";
const LS_KEY = (uid, kind, symbol) => `it_chart_${kind}_${uid}_${symbol}`;
function localGet(uid, kind, symbol) {
    try {
        const raw = localStorage.getItem(LS_KEY(uid, kind, symbol));
        return raw ? JSON.parse(raw) : null;
    }
    catch {
        return null;
    }
}
function localSet(uid, kind, symbol, value) {
    try {
        localStorage.setItem(LS_KEY(uid, kind, symbol), JSON.stringify(value));
    }
    catch { /* quota — ignore */ }
}
function localDel(uid, kind, symbol) {
    try {
        localStorage.removeItem(LS_KEY(uid, kind, symbol));
    }
    catch { /* ignore */ }
}
const uidOf = () => auth.currentUser?.uid ?? null;
const rtdb = (path) => dbRef(db, path);
// ---------------------------------------------------------------------------
// P40 — write bookkeeping: per-child diffed uploads + deletion tombstones
// ---------------------------------------------------------------------------
/** last successfully-written child map per (uid|symbol) — the debounced
 *  writer diffs against it, so each commit uploads ONLY changed/deleted
 *  children instead of re-serializing the whole symbol's drawing set. */
const lastSavedDrawings = new Map();
/** deletion tombstones: id → deletion time (local time). A stale remote
 *  echo of a deleted drawing is suppressed until a NEWER edit appears. */
const drawingTombstones = new Map();
const TOMBSTONE_TTL = 30 * 60 * 1000;
function drawingsKey(uid, symbol) {
    return `${uid}|${symbol}`;
}
/** P40 — remember ids deleted locally so a stale remote echo cannot
 *  resurrect them (pruned after TTL; superseded by newer edits). */
export function recordDrawingTombstones(uid, symbol, ids) {
    if (!ids.length)
        return;
    const map = drawingTombstones.get(drawingsKey(uid, symbol)) ?? new Map();
    const now = Date.now();
    for (const id of ids)
        map.set(id, now);
    for (const [id, ts] of map)
        if (now - ts > TOMBSTONE_TTL)
            map.delete(id);
    drawingTombstones.set(drawingsKey(uid, symbol), map);
}
/** Fire any drawing write still sitting in the 400 ms debounce window
 *  (symbol switch / unmount): nothing is lost on the way out. */
export function flushPendingDrawingWrites() {
    for (const [key, timer] of [...pendingDrawingWrites]) {
        clearTimeout(timer);
        pendingDrawingWrites.delete(key);
        const job = pendingDrawingJobs.get(key);
        if (job)
            void job().catch(() => { });
    }
}
// ---------------------------------------------------------------------------
// Drawings
// ---------------------------------------------------------------------------
/** P78 — restore the persisted layering (see Drawing.z). Stable sort so
 *  never-reordered drawings keep their stored order on top. */
function sortByZ(list) {
    return [...list].sort((a, b) => (Number.isFinite(a.z) ? a.z : Number.MAX_SAFE_INTEGER) - (Number.isFinite(b.z) ? b.z : Number.MAX_SAFE_INTEGER));
}
export function subscribeDrawings(uid, symbol, cb) {
    const key = drawingsKey(uid, symbol);
    const cached = localGet(uid, "drawings", symbol);
    if (cached)
        cb(sortByZ(__sanitizeDrawingList(Object.values(cached))));
    const off = onValue(rtdb(`chart/${uid}/drawings/${symbol}`), (snap) => {
        const remote = snap.val();
        if (remote) {
            // Phase 35: sanitize remote snapshots — corrupted entries are dropped
            // and duplicates collapsed. No extra RTDB write here; the healed list
            // is persisted to RTDB with the user's next edit.
            const list = sortByZ(__sanitizeDrawingList(Object.values(remote)));
            // P40 — a stale echo of a locally-deleted drawing must not resurrect
            const tombs = Object.fromEntries(drawingTombstones.get(key) ?? []);
            const kept = filterTombstonedDrawings(list, tombs);
            cb(kept);
            localSet(uid, "drawings", symbol, Object.fromEntries(kept.map((d) => [d.id, d])));
            // the debounce diff is computed against what RTDB actually holds
            lastSavedDrawings.set(key, new Map(kept.map((d) => [d.id, d])));
        }
        else {
            // the new symbol has NO stored drawings — clear the previous
            // symbol's list instead of leaving it on the chart (isolation)
            cb([]);
            lastSavedDrawings.set(key, new Map());
        }
    }, (err) => console.warn("[chart] drawing listener error (LS mirror active):", err));
    return () => off();
}
/** Phase 37 §5 — one RTDB write per burst: the property bar commits style
 *  changes per slider tick, so remote writes coalesce on a 400 ms trailing
 *  debounce. localStorage stays immediate (sync + cheap) and clearDrawings
 *  cancels a pending save so it can never resurrect deleted drawings. */
const pendingDrawingWrites = new Map();
const pendingDrawingJobs = new Map();
export { stripUndefinedRtdb } from "@/lib/drawings";
import { stripUndefinedRtdb } from "@/lib/drawings";
export function saveDrawings(uid, symbol, drawings) {
    const map = stripUndefinedRtdb(Object.fromEntries(drawings.map((d) => [d.id, d])));
    localSet(uid, "drawings", symbol, map);
    const key = drawingsKey(uid, symbol);
    const job = () => writeDrawingsMap(uid, symbol, map);
    const prev = pendingDrawingWrites.get(key);
    if (prev)
        clearTimeout(prev);
    pendingDrawingWrites.set(key, setTimeout(() => {
        pendingDrawingWrites.delete(key);
        pendingDrawingJobs.delete(key);
        job().catch((err) => console.warn("[chart] drawing save failed — kept in localStorage:", err));
    }, 400));
    pendingDrawingJobs.set(key, job);
}
/** P40 — upload ONLY the children that changed or were deleted since the
 *  last successful write (multi-path update with null deletes), never the
 *  whole map. Offline failures keep the LS mirror and are retried with the
 *  user's next edit. */
async function writeDrawingsMap(uid, symbol, map) {
    const path = `chart/${uid}/drawings/${symbol}`;
    const last = lastSavedDrawings.get(drawingsKey(uid, symbol));
    if (!last) {
        await set(rtdb(path), map);
    }
    else {
        const updates = {};
        for (const [id, d] of Object.entries(map)) {
            const old = last.get(id);
            if (!old || JSON.stringify(old) !== JSON.stringify(d))
                updates[`${path}/${id}`] = stripUndefinedRtdb(d);
        }
        for (const id of last.keys())
            if (!(id in map))
                updates[`${path}/${id}`] = null;
        if (Object.keys(updates).length)
            await update(rtdb("/"), updates);
    }
    lastSavedDrawings.set(drawingsKey(uid, symbol), new Map(Object.entries(map)));
}
export function saveDrawingTemplate(uid, name, drawings) {
    const tpl = { name, drawings, savedAt: Date.now() };
    try {
        const raw = localStorage.getItem(`it_chart_templates_${uid}`);
        const map = raw ? JSON.parse(raw) : {};
        map[name] = tpl;
        localStorage.setItem(`it_chart_templates_${uid}`, JSON.stringify(map));
    }
    catch { /* quota — RTDB still gets it */ }
    void set(rtdb(`chart/${uid}/templates/${name}`), tpl).catch(() => { });
}
export async function loadDrawingTemplates(uid) {
    try {
        const snap = await get(rtdb(`chart/${uid}/templates`));
        const map = (snap.val() || {});
        const remote = Object.values(map);
        if (remote.length)
            return remote;
    }
    catch { /* offline / rules — fall through to LS */ }
    try {
        const raw = localStorage.getItem(`it_chart_templates_${uid}`);
        return raw ? Object.values(JSON.parse(raw)) : [];
    }
    catch {
        return [];
    }
}
export function deleteDrawingTemplate(uid, name) {
    try {
        const raw = localStorage.getItem(`it_chart_templates_${uid}`);
        if (raw) {
            const map = JSON.parse(raw);
            delete map[name];
            localStorage.setItem(`it_chart_templates_${uid}`, JSON.stringify(map));
        }
    }
    catch { /* ignore */ }
    void remove(rtdb(`chart/${uid}/templates/${name}`)).catch(() => { });
}
export function clearDrawings(uid, symbol) {
    const key = drawingsKey(uid, symbol);
    const prev = pendingDrawingWrites.get(key);
    if (prev) {
        clearTimeout(prev);
        pendingDrawingWrites.delete(key);
    }
    pendingDrawingJobs.delete(key);
    localDel(uid, "drawings", symbol);
    lastSavedDrawings.delete(key); // next save does a full set, not a diff
    void remove(rtdb(`chart/${uid}/drawings/${symbol}`)).catch(() => { });
}
// ---------------------------------------------------------------------------
// P41 — the global chart look (candle colors, chart type, grid…) syncs to
// RTDB as well: it used to be localStorage-only, so a fresh browser or a
// logout/login lost the user's candle colors even though drawings survived.
// ---------------------------------------------------------------------------
/**
 * P77 — pending cloud writes keep their payload so a quick exit can FLUSH
 * them: a theme pick followed by closing the tab within the 500 ms debounce
 * used to lose the cloud write, and the SettingsSync loader then resurrected
 * the previous theme from the stale cloud copy on the next visit (the
 * "theme not saved" report).
 */
const pendingChartSettingsWrites = new Map();
function flushPendingChartSettings() {
    for (const [, entry] of pendingChartSettingsWrites) {
        clearTimeout(entry.timer);
        void set(rtdb(`users/${entry.uid}/chartSettings`), entry.cfg)
            .catch((err) => console.warn("[chart] settings save failed:", err));
    }
    pendingChartSettingsWrites.clear();
}
if (typeof window !== "undefined") {
    const onHide = () => { if (pendingChartSettingsWrites.size)
        flushPendingChartSettings(); };
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden")
        onHide(); });
}
/** P64R4/P77 — persist a GLOBAL chart-settings change in ONE call: LS mirror +
 * broadcast + debounced cloud save. EVERY local write is stamped with
 * `savedAt`; the SettingsSync loader compares stamps and lets the NEWER blob
 * win, so a stale cloud copy can no longer resurrect an older theme. */
export function applyChartSettings(uid, next) {
    const stamped = { ...next, savedAt: Date.now() };
    try {
        localStorage.setItem("it_chart_settings", JSON.stringify(stamped));
    }
    catch { /* private mode */ }
    window.dispatchEvent(new CustomEvent("it_chart_settings_changed", { detail: stamped }));
    saveChartSettingsCloud(uid ?? "", stamped);
}
export function saveChartSettingsCloud(uid, cfg) {
    if (!uid)
        return;
    const key = `chartSettings|${uid}`;
    const prev = pendingChartSettingsWrites.get(key);
    if (prev)
        clearTimeout(prev.timer);
    const entry = {
        uid,
        cfg,
        timer: setTimeout(() => {
            pendingChartSettingsWrites.delete(key);
            void set(rtdb(`users/${uid}/chartSettings`), cfg)
                .catch((err) => console.warn("[chart] settings save failed:", err));
        }, 500),
    };
    pendingChartSettingsWrites.set(key, entry);
}
// ---------------------------------------------------------------------------
// P42 — object tree GROUPS per chart: `chart/{uid}/groups/{symbol}` +
// LS mirror (LS-first paint). Groups are metadata only — the member states
// (hidden/locked/group id) live on the drawings themselves, so nothing here
// needs tombstones: a stale remote just re-sends the same small record.
// ---------------------------------------------------------------------------
const pendingGroupWrites = new Map();
export function subscribeGroups(uid, symbol, cb) {
    try {
        const raw = localStorage.getItem(`it_chart_groups_${uid}_${symbol}`);
        if (raw) {
            const g = sanitizeGroups(JSON.parse(raw));
            if (Object.keys(g).length)
                cb(g);
        }
    }
    catch { /* private mode */ }
    if (!uid)
        return () => { };
    return onValue(rtdb(`chart/${uid}/groups/${symbol}`), (snap) => {
        const val = snap.val();
        const clean = val && typeof val === "object" ? sanitizeGroups(val) : {};
        cb(clean);
        try {
            localStorage.setItem(`it_chart_groups_${uid}_${symbol}`, JSON.stringify(clean));
        }
        catch { /* private mode */ }
    }, (err) => console.warn("[chart] groups listener error (LS mirror active):", err));
}
export function saveGroups(uid, symbol, groups) {
    try {
        localStorage.setItem(`it_chart_groups_${uid}_${symbol}`, JSON.stringify(groups));
    }
    catch { /* private mode */ }
    if (!uid)
        return;
    const key = `groups|${uid}|${symbol}`;
    const prev = pendingGroupWrites.get(key);
    if (prev)
        clearTimeout(prev);
    pendingGroupWrites.set(key, setTimeout(() => {
        pendingGroupWrites.delete(key);
        void set(rtdb(`chart/${uid}/groups/${symbol}`), groups)
            .catch((err) => console.warn("[chart] groups save failed — kept in localStorage:", err));
    }, 400));
}
export async function loadChartSettingsCloud(uid) {
    try {
        const snap = await get(rtdb(`users/${uid}/chartSettings`));
        const val = snap.val();
        return val && typeof val === "object" ? val : null;
    }
    catch {
        return null;
    }
}
// ---------------------------------------------------------------------------
// P41 §2 — favorites: RTDB `chart/{uid}/favorites` (owner-only rules) with
// the LS mirror for the first paint; the pure toggle/reorder logic lives in
// drawing-favorites.ts and is unit-tested.
// ---------------------------------------------------------------------------
export function saveFavorites(uid, list) {
    writeFavoritesLocal(uid, list);
    if (!uid)
        return; // anonymous → localStorage only
    void set(rtdb(`chart/${uid}/favorites`), list.slice(0, MAX_FAVORITES))
        .catch((err) => console.warn("[chart] favorites save failed — kept in localStorage:", err));
}
export function subscribeFavorites(uid, cb) {
    const cached = readFavoritesLocal(uid);
    if (cached.length)
        cb(cached);
    if (!uid)
        return () => { };
    return onValue(dbRef(db, `chart/${uid}/favorites`), (snap) => {
        // P82 fix — an EMPTY server node must NOT wipe the local mirror: the
        // reported bug was favorites disappearing after revisiting the site,
        // because the first onValue fires with null (node not written yet or
        // an earlier write raced the subscribe) and the handler then erased
        // the localStorage mirror the favorites were actually living in.
        if (!snap.exists())
            return;
        const val = snap.val();
        const list = Array.isArray(val)
            ? [...new Set(val.filter((x) => typeof x === "string" && x.length > 0))].slice(0, MAX_FAVORITES)
            : [];
        if (!list.length && cached.length)
            return; // server holds garbage/non-array — trust the mirror
        cb(list);
        writeFavoritesLocal(uid, list);
    }, (err) => console.warn("[chart] favorites listener error (LS mirror active):", err));
}
/** P40 — drop this user's chart localStorage mirrors (logout hygiene). */
export function clearChartLocalCache(uid) {
    if (!uid)
        return;
    try {
        const stale = [];
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            // P78 — also match keys that END with the uid (templates/fib-presets
            // use it_chart_<kind>_<uid> and used to survive logout, leaking data
            // across accounts on shared machines)
            if (k && k.startsWith("it_chart_") && (k.includes(`_${uid}_`) || k.endsWith(`_${uid}`)))
                stale.push(k);
        }
        for (const k of stale)
            localStorage.removeItem(k);
    }
    catch { /* ignore */ }
}
export function saveFibPreset(uid, name, tool, levels) {
    const preset = { name, tool, levels, savedAt: Date.now() };
    try {
        const raw = localStorage.getItem(`it_chart_fibpresets_${uid}`);
        const map = raw ? JSON.parse(raw) : {};
        map[name] = preset;
        localStorage.setItem(`it_chart_fibpresets_${uid}`, JSON.stringify(map));
    }
    catch { /* quota — RTDB still gets it */ }
    void set(rtdb(`chart/${uid}/fib-presets/${name}`), preset).catch(() => { });
}
export async function loadFibPresets(uid) {
    try {
        const snap = await get(rtdb(`chart/${uid}/fib-presets`));
        const map = (snap.val() || {});
        const remote = Object.values(map);
        if (remote.length)
            return remote;
    }
    catch { /* offline / rules — fall through to LS */ }
    try {
        const raw = localStorage.getItem(`it_chart_fibpresets_${uid}`);
        return raw ? Object.values(JSON.parse(raw)) : [];
    }
    catch {
        return [];
    }
}
export function deleteFibPreset(uid, name) {
    try {
        const raw = localStorage.getItem(`it_chart_fibpresets_${uid}`);
        if (raw) {
            const map = JSON.parse(raw);
            delete map[name];
            localStorage.setItem(`it_chart_fibpresets_${uid}`, JSON.stringify(map));
        }
    }
    catch { /* ignore */ }
    void remove(rtdb(`chart/${uid}/fib-presets/${name}`)).catch(() => { });
}
// ---------------------------------------------------------------------------
// Indicators
// ---------------------------------------------------------------------------
export function subscribeIndicators(uid, symbol, cb) {
    // Phase 36: validate snapshots like drawings — unknown types are dropped,
    // params clamped into catalog ranges, duplicate ids collapsed.
    const cached = localGet(uid, "indicators", symbol);
    if (cached)
        cb(sanitizeIndicatorList(Object.values(cached)));
    const off = onValue(rtdb(`chart/${uid}/indicators/${symbol}`), (snap) => {
        const remote = snap.val();
        // null must CLEAR too (like subscribeDrawings): switching to an
        // instrument with no stored indicators otherwise keeps the previous
        // instrument's configs active over the new bars
        const list = remote ? sanitizeIndicatorList(Object.values(remote)) : [];
        cb(list);
        if (remote)
            localSet(uid, "indicators", symbol, Object.fromEntries(list.map((i) => [i.id, i])));
    }, (err) => console.warn("[chart] indicator listener error (LS mirror active):", err));
    return () => off();
}
export function saveIndicators(uid, symbol, indicators) {
    const map = Object.fromEntries(indicators.map((i) => [i.id, i]));
    localSet(uid, "indicators", symbol, map);
    void set(rtdb(`chart/${uid}/indicators/${symbol}`), map).catch(() => { });
}
/** Phase 36 §6 — Remove All Indicators: clears the LS mirror + RTDB node. */
export function clearIndicators(uid, symbol) {
    localDel(uid, "indicators", symbol);
    void remove(rtdb(`chart/${uid}/indicators/${symbol}`)).catch(() => { });
}
// ---------------------------------------------------------------------------
// Layouts (named snapshots)
// ---------------------------------------------------------------------------
export async function loadLayouts(uid) {
    const snap = await get(rtdb(`chart/${uid}/layouts`));
    return snap.val() ?? {};
}
export async function saveLayout(uid, name, snapshot) {
    await set(rtdb(`chart/${uid}/layouts/${name}`), { ...snapshot, savedAt: Date.now() });
}
export async function deleteLayout(uid, name) {
    await remove(rtdb(`chart/${uid}/layouts/${name}`));
}
// ---------------------------------------------------------------------------
// P44 §5 — per-tool drawing style defaults: RTDB `users/{uid}/drawingDefaults`
// (covered by the owner-only users/$uid rules) with an LS mirror for first
// paint. Writes are debounced so flipping style knobs produces ONE write per
// pause; anonymous users get localStorage only.
// ---------------------------------------------------------------------------
const DEFAULTS_MAX_TOOLS = 80;
const defaultsWriteTimers = new Map();
export function saveDrawingDefaults(uid, map) {
    const entries = Object.entries(sanitizeDefaultsMap(map)).slice(0, DEFAULTS_MAX_TOOLS);
    const clean = Object.fromEntries(entries);
    try {
        localSet(uid, "defaults", "-", clean);
    }
    catch { /* private mode */ }
    if (!uid)
        return; // anonymous → localStorage only
    const prev = defaultsWriteTimers.get(uid);
    if (prev)
        clearTimeout(prev);
    defaultsWriteTimers.set(uid, setTimeout(() => {
        defaultsWriteTimers.delete(uid);
        void set(rtdb(`users/${uid}/drawingDefaults`), { ...clean, savedAt: Date.now() })
            .catch((err) => console.warn("[chart] drawing defaults save failed — kept in localStorage:", err));
    }, 600));
}
export function subscribeDrawingDefaults(uid, cb) {
    const cached = localGet(uid, "defaults", "-");
    if (cached)
        cb(sanitizeDefaultsMap(cached));
    if (!uid)
        return () => { }; // anonymous → localStorage only
    return onValue(dbRef(db, `users/${uid}/drawingDefaults`), (snap) => {
        const val = snap.val();
        if (!val || typeof val !== "object")
            return;
        const clean = sanitizeDefaultsMap(val);
        cb(clean);
        try {
            localSet(uid, "defaults", "-", clean);
        }
        catch { /* private mode */ }
    }, (err) => console.warn("[chart] drawing defaults listener error (LS mirror active):", err));
}
