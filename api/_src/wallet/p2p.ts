/**
 * P134 — P2P / Bank Card Transfer deposit support (server side).
 *
 *   p2p-config  — authed action returning ONLY the public display fields
 *                 (card number + cardholder the owner explicitly intends
 *                 customers to see). Source of truth: the server-only
 *                 Firestore platformSettings/global doc (client rules deny
 *                 it) — card numbers are NEVER hardcoded in source, never
 *                 shipped in the browser bundle, never placed in a publicly
 *                 readable Firebase document.
 *   p2p-upload  — validates a receipt image (magic-byte sniffed JPEG/PNG/
 *                 WEBP, ≤3 MB decoded) and stores it PRIVATELY at
 *                 depositReceipts/{sha256} (+ a small index row). Clients
 *                 can neither read nor write that node (rules deny all) —
 *                 receipts come back only through p2p-receipt.
 *   p2p-receipt — returns a receipt's data URL to its OWNER or an authorized
 *                 admin. Nobody else — not even another signed-in user.
 */
import { createHash } from "node:crypto";
import { requireUser, rtdb, HttpError } from "../lib/firebase";
import { getPlatformSettings } from "../lib/platform";

export const P2P_METHOD_LABEL = "P2P / Bank Card Transfer";
export const P2P_RECEIPT_MAX_BYTES = 3 * 1024 * 1024; // 3 MB decoded

/** magic-byte sniffing — the declared data-URL mime is NEVER trusted */
function sniffImageMime(b: Buffer): string | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.length >= 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}

function parseDataUrl(data: string): Buffer | null {
  const m = /^data:[^,;]+;base64,([A-Za-z0-9+/=\s]+)$/.exec(String(data || ""));
  if (!m) return null;
  try { return Buffer.from(m[1], "base64"); } catch { return null; }
}

/** the owner-configured display config (server-only source, display-only out) */
async function readP2pConfig() {
  const settings = await getPlatformSettings();
  const cfg = (settings as any)?.p2pDeposit || {};
  const visaCard = String(cfg.visaCard || "").trim();
  const visaHolder = String(cfg.visaHolder || "").trim();
  const uzcardCard = String(cfg.uzcardCard || "").trim();
  const uzcardHolder = String(cfg.uzcardHolder || "").trim();
  return {
    visa: visaCard && visaHolder ? { card: visaCard, holder: visaHolder } : null,
    uzcard: uzcardCard && uzcardHolder ? { card: uzcardCard, holder: uzcardHolder } : null,
    instructions: String(cfg.instructions || "").trim().slice(0, 500),
  };
}

/** authed: the deposit dialog's public payment details */
export async function p2pConfigAction(_uid: string, _body: any) {
  const cfg = await readP2pConfig();
  return {
    ok: true,
    configured: !!(cfg.visa || cfg.uzcard),
    visa: cfg.visa,
    uzcard: cfg.uzcard,
    instructions: cfg.instructions,
  };
}

/** authed: store a payment receipt image PRIVATELY (returns the hash id) */
export async function p2pUploadAction(uid: string, body: any) {
  const buf = parseDataUrl(String(body?.data || ""));
  if (!buf) throw new HttpError(400, "BAD_IMAGE", "Upload the receipt as a JPG, PNG or WEBP image");
  if (buf.length < 1024) throw new HttpError(400, "IMAGE_TOO_SMALL", "That image looks empty — upload the real receipt");
  if (buf.length > P2P_RECEIPT_MAX_BYTES) throw new HttpError(413, "IMAGE_TOO_LARGE", "Receipt is too large — keep it under 3 MB");
  const mime = sniffImageMime(buf);
  if (!mime) throw new HttpError(415, "UNSUPPORTED_TYPE", "Only JPG, JPEG, PNG and WEBP images are accepted");
  const hash = createHash("sha256").update(buf).digest("hex");
  const dataUrl = `data:${mime};base64,${buf.toString("base64")}`;
  await rtdb().ref(`depositReceipts/${hash}`).set({
    dataUrl, mime, bytes: buf.length, uid, at: Date.now(),
  });
  await rtdb().ref(`depositReceiptsIndex/${hash}`).set({ mime, bytes: buf.length, uid, at: Date.now() });
  return { ok: true, id: hash, mime, bytes: buf.length };
}

/** authed: a receipt is visible to its OWNER only. Admins (and the owner
 *  panel) read receipts through /api/admin?action=deposit-receipt, which
 *  enforces requireAdmin server-side. */
export async function p2pReceiptAction(uid: string, body: any) {
  const id = String(body?.id || "");
  if (!/^[a-f0-9]{8,64}$/.test(id)) throw new HttpError(400, "BAD_ID", "Invalid receipt id");
  const row = (await rtdb().ref(`depositReceipts/${id}`).get()).val() as any;
  if (!row?.dataUrl) throw new HttpError(404, "NOT_FOUND", "Receipt not found");
  if (row.uid !== uid) throw new HttpError(403, "FORBIDDEN", "You can only view your own receipt");
  return { ok: true, id, dataUrl: row.dataUrl, mime: String(row.mime || ""), bytes: Number(row.bytes) || 0 };
}
