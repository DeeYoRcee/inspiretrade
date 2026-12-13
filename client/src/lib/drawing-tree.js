/**
 * P42 — Drawing Object Tree data model (PURE, unit-tested).
 * Groups are lightweight folders: a drawing carries `group?: string` (the
 * group id; undefined = the Ungrouped root) and the group metadata lives in
 * `chart/{uid}/groups/{symbol}` (see chart-persistence). Group-level
 * hide/lock are BULK operations on the member drawings — every state stays
 * on the object itself, survives refresh, and nothing is virtually inherited.
 */
let gidCounter = 0;
export function newGroupId() {
    gidCounter = (gidCounter + 1) % 1000000;
    return `g${Date.now().toString(36)}${gidCounter.toString(36)}`;
}
/** Validate a raw RTDB/LS payload — corrupted groups never reach the UI.
 *  The map KEY is the group id (RTDB convention); an inner `id` field is
 *  ignored so a mismatched copy can never shadow the key. */
export function sanitizeGroups(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw))
        return {};
    const out = {};
    for (const [id, v] of Object.entries(raw)) {
        if (!v || typeof v !== "object")
            continue;
        if (!/^[a-z0-9]{2,48}$/i.test(id))
            continue;
        const g = v;
        const name = typeof g.name === "string" ? g.name.trim().slice(0, 40) : "";
        if (!name)
            continue;
        out[id] = {
            id,
            name,
            ...(g.collapsed === true ? { collapsed: true } : {}),
            ...(Number.isFinite(Number(g.createdAt)) ? { createdAt: Number(g.createdAt) } : {}),
        };
    }
    return out;
}
/** Assign (or clear, when groupId is null) the group of the given objects. */
export function moveToGroup(list, ids, groupId) {
    const set = new Set(ids);
    if (!set.size)
        return list;
    return list.map((d) => (set.has(d.id) ? { ...d, group: groupId ?? undefined } : d));
}
/** All member ids of a group (order = list order). */
export function groupMemberIds(list, groupId) {
    return list.filter((d) => d.group === groupId).map((d) => d.id);
}
/**
 * Deleting a group NEVER deletes drawings — members return to the Ungrouped
 * root and the group record is dropped.
 */
export function dissolveGroup(list, groupId) {
    return list.map((d) => (d.group === groupId ? { ...d, group: undefined } : d));
}
/** Bulk patch for a set of ids (skips objects not in the list). */
export function bulkPatch(list, ids, patch) {
    const set = new Set(ids);
    if (!set.size)
        return list;
    return list.map((d) => (set.has(d.id) ? { ...d, ...patch } : d));
}
/** Group state summary for the header toggles: true only when EVERY member has it. */
export function groupFlag(list, groupId, flag) {
    const members = list.filter((d) => d.group === groupId);
    return members.length > 0 && members.every((d) => d[flag] === true);
}
