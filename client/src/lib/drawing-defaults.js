/** Fields persisted for a tool default — text CONTENT stays per-object. */
const DEFAULT_FIELDS = [
    "color", "width", "dash", "fontSize", "fill", "opacity", "extend",
    "textColor", "textPos", "fontWeight", "textAlign", "textBg",
    "profitColor", "lossColor", "riskPct",
];
const STRING_FIELDS = new Set([
    "color", "dash", "extend", "textColor", "textPos", "fontWeight",
    "textAlign", "textBg", "profitColor", "lossColor",
]);
const NUMBER_FIELDS = new Set(["width", "fontSize", "opacity", "riskPct"]);
/** validate one style patch — only correctly-typed DEFAULT_FIELDS survive */
function sanitizePatch(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw))
        return undefined;
    const clean = {};
    for (const k of DEFAULT_FIELDS) {
        const v = raw[k];
        if (v === undefined)
            continue;
        if (STRING_FIELDS.has(k) && typeof v === "string" && v)
            clean[k] = v;
        else if (k === "riskPct" && typeof v === "number" && Number.isFinite(v) && v > 0 && v <= 100)
            clean[k] = v;
        else if (NUMBER_FIELDS.has(k) && typeof v === "number" && Number.isFinite(v))
            clean[k] = v;
        else if (k === "fill" && v && typeof v === "object" && !Array.isArray(v)) {
            const f = v;
            const fill = {};
            if (typeof f.color === "string" && f.color)
                fill.color = f.color;
            if (typeof f.opacity === "number" && Number.isFinite(f.opacity))
                fill.opacity = f.opacity;
            if (Object.keys(fill).length)
                clean[k] = fill;
        }
    }
    return Object.keys(clean).length ? clean : undefined;
}
/** Extract the persistable style subset from a live drawing's style.
 * P46 §1.5 — pass the drawing's riskPct for position tools. */
export function newDefaultFromStyle(style, riskPct) {
    const src = style;
    const out = {};
    for (const k of DEFAULT_FIELDS) {
        if (k === "riskPct")
            continue;
        const v = src[k];
        if (v !== undefined)
            out[k] = v;
    }
    if (typeof riskPct === "number" && Number.isFinite(riskPct) && riskPct > 0 && riskPct <= 100) {
        out.riskPct = riskPct;
    }
    return out;
}
/** Validate an incoming map (RTDB snapshot / LS mirror) — drops junk safely. */
export function sanitizeDefaultsMap(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw))
        return {};
    const out = {};
    for (const [tool, patch] of Object.entries(raw)) {
        if (typeof tool !== "string" || !tool || tool === "savedAt")
            continue;
        const clean = sanitizePatch(patch);
        if (clean)
            out[tool] = clean;
    }
    return out;
}
/** Creation-time merge: global fallback (chart settings) ← per-tool default. */
export function styleForTool(map, tool, fallback) {
    const toolPatch = tool ? map[tool] : undefined;
    return { ...fallback, ...(toolPatch || {}) };
}
