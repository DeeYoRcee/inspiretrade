/**
 * P181 (owner) — PARTNER PROMO BANNER STORAGE. The partner dashboard renders
 * a professional campaign banner for the partner's own promo code in the
 * browser (canvas, 4 brand templates — see client/src/lib/partner-banner.ts)
 * and saves the finished image here.
 *
 *   POST /api/referral?action=partner-banner-save
 *     { code, template, seed, data: "data:image/jpeg;base64,…" }
 *
 * Rules the server enforces (the client is never trusted):
 *   · approved partners only;
 *   · the code must BE the caller's own promo code (no banner for a
 *     foreign code — attribution stays honest);
 *   · one of the 4 shipped templates + a bounded integer seed (regenerate
 *     variants), so the audit row always explains what was rendered;
 *   · PNG/JPEG/WEBP data URL ≤ 1.5 MB (the generator exports JPEG ~200-400 KB).
 *
 * Storage REUSES the existing content-addressed public media node
 * (publicMedia/{sha256-32} + publicMediaIndex) — the same node the profile
 * backgrounds use, so the PUBLIC media-get streamer serves the banner with
 * zero new serving code. Keying partners/<uid>/banners/<hash> makes repeated
 * saves of the SAME image naturally idempotent (a duplicate request re-writes
 * the identical node instead of piling up rows).
 */
import { createHash } from "crypto";
import { rtdb, HttpError, logLedger, assertPost } from "../lib/firebase.ts";

type User = { uid: string };

const MAX_BYTES = 1.5 * 1024 * 1024;
const MIME_ALLOWED = new Set(["image/png", "image/jpeg", "image/webp"]);
const DATAURL_RE = /^data:([a-z0-9/+.-]+);base64,([A-Za-z0-9+/=\s]+)$/i;
const TEMPLATES = new Set(["neon-trading", "black-luxury", "finance-3d", "market-terminal"]);

function safeParse(raw: any): any {
  try { return typeof raw === "string" ? JSON.parse(raw) : raw || {}; } catch { return {}; }
}

export async function partnerBannerSave(req: any, res: any, user: User, dbOverride?: any) {
  await assertPost(req);
  const db = dbOverride ?? rtdb(); // P181 — injected db mirrors the P175 harness
  const partner = (await db.ref(`partners/${user.uid}`).get()).val() as any;
  if (partner?.status !== "approved") {
    throw new HttpError(403, "NOT_A_PARTNER", "Partner program membership required");
  }
  const body = safeParse(req.body);
  const code = String(body?.code || "").toUpperCase();
  if (!code || partner?.promoCode?.code !== code) {
    throw new HttpError(403, "CODE_NOT_OURS", "Banners can only be saved for your own promo code");
  }
  const template = String(body?.template || "");
  if (!TEMPLATES.has(template)) {
    throw new HttpError(400, "BAD_TEMPLATE", "Unknown banner template");
  }
  const seed = Math.max(1, Math.min(999_999, Math.floor(Number(body?.seed) || 1)));

  const data = String(body?.data || "");
  const m = DATAURL_RE.exec(data);
  if (!m) throw new HttpError(400, "BAD_DATA_URL", "Expected a data:image/...;base64 URL");
  const mime = m[1].toLowerCase();
  if (!MIME_ALLOWED.has(mime)) throw new HttpError(400, "UNSUPPORTED_TYPE", "Banner must be PNG, JPEG or WEBP");
  const buf = Buffer.from(m[2].replace(/\s+/g, ""), "base64");
  if (!buf.length) throw new HttpError(400, "EMPTY", "Empty image payload");
  if (buf.length > MAX_BYTES) throw new HttpError(413, "TOO_LARGE", `Banner must be ≤ ${Math.round(MAX_BYTES / 1024)} KB`);

  // content address — identical canvas output lands on the identical node
  const hash = createHash("sha256").update(buf).digest("hex").slice(0, 32);
  const at = Date.now();
  await db.ref(`publicMedia/${hash}`).set(`data:${mime};base64,${buf.toString("base64")}`);
  await db.ref(`publicMediaIndex/${hash}`).set({ mime, bytes: buf.length, by: user.uid, at, kind: "partner-banner" });
  const banner = { hash, code, template, seed, mime, bytes: buf.length, at };
  await db.ref(`partners/${user.uid}/banners/${hash}`).set(banner);
  await logLedger({ type: "partner_banner_save", uid: user.uid, code, template, seed, hash });

  return res.status(200).json({
    ok: true,
    banner: { ...banner, url: `/api/admin?action=media-get&id=${hash}` },
  });
}
