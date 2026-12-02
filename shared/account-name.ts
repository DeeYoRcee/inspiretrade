/**
 * PHASE 99.4 — custom challenge / prop account naming.
 *
 * The custom name is METADATA ONLY: it never participates in evaluation,
 * execution, balances or payouts — every consumer falls back to the original
 * account label when the field is absent (backward compatibility), and the
 * original label is never overwritten (the server stores `customName` as a
 * separate field; nothing writes to `label`).
 *
 * Sanitization lives here so the server (authoritative validation), the
 * client (live input guard) and the tests share ONE definition.
 */

/** Spec: reasonable maximum length such as 30 characters. */
export const ACCOUNT_NAME_MAX = 30;

export interface AccountNameResult {
  ok: boolean;
  name?: string;
  reason?: "EMPTY" | "TOO_LONG" | "BAD_CHARS";
}

/**
 * Validate + sanitize a user-supplied account name:
 *  · NFKC-normalized, control characters stripped, whitespace collapsed;
 *  · empty → rejected;
 *  · longer than ACCOUNT_NAME_MAX → rejected (not silently truncated —
 *    the user must see the error and shorten the name themselves);
 *  · angle brackets / backticks are rejected outright (HTML/script
 *    injection is never stored, even though every renderer escapes text);
 *  · otherwise a whitelist applies: letters/digits of any language plus
 *    a small set of safe punctuation (`My Gold Strategy`, `XAUUSD Journey`,
 *    `London Session`, `Phase-1 Sniper #3` all pass; `<script>` never does).
 */
export function sanitizeAccountName(raw: unknown): AccountNameResult {
  if (typeof raw !== "string") return { ok: false, reason: "EMPTY" };
  const cleaned = raw.normalize("NFKC")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return { ok: false, reason: "EMPTY" };
  if (cleaned.length > ACCOUNT_NAME_MAX) return { ok: false, reason: "TOO_LONG" };
  if (/[<>`]/.test(cleaned)) return { ok: false, reason: "BAD_CHARS" };
  if (!/^[\p{L}\p{N}][\p{L}\p{N} .,'!?()&+:#/@_\-']*$/u.test(cleaned)) return { ok: false, reason: "BAD_CHARS" };
  return { ok: true, name: cleaned };
}

/** The display name for an account: custom name first, original label as
 *  the fallback — the single rule every surface must use. */
export function accountDisplayName(a: { customName?: string | null; label?: string | null }): string {
  const c = (a?.customName ?? "").trim();
  if (c) return c;
  return (a?.label ?? "").trim() || "Account";
}

/** Spec example meta line: `$10,000 · 2-Step · Phase 1 · ACTIVE` — account
 *  size / format / phase / status stay visible beside the custom name. */
export function accountMetaLine(a: {
  startingBalance?: number; challengeName?: string | null; type?: string;
  phase?: number | string | null; status?: string;
}): string {
  const parts: string[] = [];
  if (Number.isFinite(a.startingBalance as number)) {
    parts.push(`$${Number(a.startingBalance).toLocaleString("en-US")}`);
  }
  const kind = (a.challengeName || a.type || "").trim();
  if (kind) parts.push(kind);
  if (a.phase != null && a.phase !== "") parts.push(`Phase ${a.phase}`);
  if (a.status) parts.push(String(a.status).toUpperCase());
  return parts.join(" · ");
}
