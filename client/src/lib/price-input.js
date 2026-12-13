export function parsePriceDraft(raw) {
    const s = String(raw ?? "")
        .trim()
        .replace(/[\u00a0\u202f\u2009']/g, "") // NBSP / narrow NBSP / thin space / apostrophe groups
        .replace(/ /g, "")
        .replace(/,/g, ".");
    if (s === "")
        return { kind: "empty" };
    // a lone dot, several dots, or junk like "4180.50.1" must never parse
    if (!/^\d*\.?\d+$|^\d+\.$/.test(s))
        return { kind: "invalid" };
    const n = Number(s);
    if (!Number.isFinite(n))
        return { kind: "invalid" };
    return { kind: "ok", value: n };
}
/** The regex-ish shape a price field may hold while the user is still typing. */
export function isPriceDraftChar(ch) {
    return (ch >= "0" && ch <= "9") || ch === "." || ch === ",";
}
