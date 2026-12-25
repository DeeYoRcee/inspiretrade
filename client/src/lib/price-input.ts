/**
 * P99.2 — honest price-field parsing for SL/TP/limit inputs.
 *
 * The old inputs used `<input type="number">` + `Number(draft)`: a value
 * typed with a COMMA decimal separator ("4180,5" — the norm on RU/UZ
 * keypads) makes the browser report an empty value, so the commit either
 * (a) silently sent `sl: null` and CLEARED a live Stop Loss, or (b) did
 * nothing at all when no SL was set — users read both as "SL/TP is broken".
 *
 * parsePriceDraft is the single parser every price input uses now:
 *  - comma decimal separators → dot ("4180,5" → 4180.5);
 *  - space / NBSP / thin-space / apostrophe thousand groups stripped
 *    ("1 074,50" → 1074.5);
 *  - "" → { kind: "empty" } (a deliberate CLEAR, not garbage);
 *  - anything unparseable → { kind: "invalid" } (the input restores its
 *    previous value and the user is never silently ignored).
 */
export type ParsedPrice =
  | { kind: "empty" }
  | { kind: "ok"; value: number }
  | { kind: "invalid" };

export function parsePriceDraft(raw: string | null | undefined): ParsedPrice {
  const s = String(raw ?? "")
    .trim()
    .replace(/[\u00a0\u202f\u2009']/g, "") // NBSP / narrow NBSP / thin space / apostrophe groups
    .replace(/ /g, "")
    .replace(/,/g, ".");
  if (s === "") return { kind: "empty" };
  // a lone dot, several dots, or junk like "4180.50.1" must never parse
  if (!/^\d*\.?\d+$|^\d+\.$/.test(s)) return { kind: "invalid" };
  const n = Number(s);
  if (!Number.isFinite(n)) return { kind: "invalid" };
  return { kind: "ok", value: n };
}

/** The regex-ish shape a price field may hold while the user is still typing. */
export function isPriceDraftChar(ch: string): boolean {
  return (ch >= "0" && ch <= "9") || ch === "." || ch === ",";
}
