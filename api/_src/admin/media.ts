/**
 * POST /api/admin?action=media-upload   (admin only)
 *   Body { data } — a "data:<mime>;base64,…" data URL (≤ 6 MB decoded).
 *   Owner-grade profile background upload: the user picks a real video/image
 *   FILE in the background picker instead of pasting a link. The file is
 *   stored content-addressed in RTDB (publicMedia/{sha256}) via the admin
 *   SDK (rules do not apply to admin writes), and the profile background id
 *   becomes `media:{hash}`.
 *
 * GET /api/admin?action=media-get&id={hash}   (PUBLIC — no auth)
 *   Streams the stored bytes back so animated profile backgrounds render for
 *   signed-out visitors on /@username pages. This one action intentionally
 *   bypasses the dispatcher's auth (media is non-sensitive, hash-addressed
 *   and write-access is admin-only).
 */
import { createHash } from "crypto";
import { handle, assertPost, requireAdmin, requireUser, rtdb, HttpError } from "../lib/firebase";
import { isVipActive } from "../lib/vip";

const MAX_BYTES = 6 * 1024 * 1024;
const MIME_ALLOWED = new Set(["video/mp4", "image/png", "image/jpeg", "image/webp", "image/gif"]);
const DATAURL_RE = /^data:([a-z0-9/+.-]+);base64,([A-Za-z0-9+/=\s]+)$/i;

// Public content-addressed media only. Never cache profiles or private receipts.
// Browser caching already exists below; this bounds repeat RTDB downloads from
// concurrent/new visitors hitting the same warm function instance.
const MEDIA_CACHE_BYTES = 24 * 1024 * 1024;
const MEDIA_CACHE_TTL = 5 * 60_000;
type CachedMedia = { mime: string; buf: Buffer; etag: string; expires: number };
const mediaCache = new Map<string, CachedMedia>();
const mediaPending = new Map<string, Promise<CachedMedia | null>>();
let mediaCacheBytes = 0;

function pruneMediaCache() {
  for (const [key, item] of mediaCache) {
    if (item.expires <= Date.now()) {
      mediaCacheBytes -= item.buf.length;
      mediaCache.delete(key);
    }
  }
}

async function readPublicMedia(id: string): Promise<CachedMedia | null> {
  pruneMediaCache();
  const hit = mediaCache.get(id);
  if (hit) {
    mediaCache.delete(id);
    mediaCache.set(id, hit);
    return hit;
  }
  const pending = mediaPending.get(id);
  if (pending) return pending;
  const read = (async () => {
    const dataUrl = (await rtdb().ref(`publicMedia/${id}`).once("value")).val();
    if (typeof dataUrl !== "string") return null;
    const m = DATAURL_RE.exec(dataUrl);
    if (!m) throw new HttpError(500, "CORRUPT", "Invalid stored media");
    const buf = Buffer.from(m[2].replace(/\s+/g, ""), "base64");
    const item = { mime: m[1], buf, etag: `"${createHash("sha256").update(buf).digest("hex")}"`, expires: Date.now() + MEDIA_CACHE_TTL };
    // Existing oversized assets still work; they are not retained in memory.
    if (buf.length <= MEDIA_CACHE_BYTES) {
      pruneMediaCache();
      while (mediaCacheBytes + buf.length > MEDIA_CACHE_BYTES && mediaCache.size) {
        const oldest = mediaCache.keys().next().value!;
        mediaCacheBytes -= mediaCache.get(oldest)!.buf.length;
        mediaCache.delete(oldest);
      }
      mediaCache.set(id, item);
      mediaCacheBytes += buf.length;
    }
    return item;
  })();
  mediaPending.set(id, read);
  try { return await read; } finally { mediaPending.delete(id); }
}

function safeParse(raw: string): any {
  try { return JSON.parse(raw); } catch { return {}; }
}

/**
 * Phase 33: profile media upload — the OWNER (admin) or a VIP member.
 * VIP check mirrors rewards/claim.ts: profile.isPremium / premiumPlan / ceo
 * or the admins/{uid} flag.
 */
export async function mediaUpload(req: any, res: any): Promise<void> {
  assertPost(req);
  let uploader: string = "admin";
  try {
    const admin = await requireAdmin(req);
    uploader = String(admin?.uid || "admin");
  } catch {
    const user = await requireUser(req);
    const [profile, adminFlag] = await Promise.all([
      rtdb().ref(`users/${user.uid}/profile`).get(),
      rtdb().ref(`admins/${user.uid}`).get(),
    ]);
    const p = profile.val() || {};
    // P64R4 — expiry-aware VIP check
    const isVip = isVipActive(p) || adminFlag.val() === true;
    if (!isVip) throw new HttpError(403, "VIP_ONLY", "Profile media upload is a VIP feature");
    uploader = user.uid;
  }
  const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
  const data = String(body?.data || "");
  const m = DATAURL_RE.exec(data);
  if (!m) return res.status(400).json({ ok: false, error: "BAD_DATA_URL" });
  const mime = m[1].toLowerCase();
  if (!MIME_ALLOWED.has(mime)) return res.status(400).json({ ok: false, error: "UNSUPPORTED_TYPE", mime });
  const buf = Buffer.from(m[2].replace(/\s+/g, ""), "base64");
  if (!buf.length) return res.status(400).json({ ok: false, error: "EMPTY" });
  if (buf.length > MAX_BYTES) return res.status(413).json({ ok: false, error: "TOO_LARGE", max: MAX_BYTES });
  const hash = createHash("sha256").update(buf).digest("hex").slice(0, 32);
  await rtdb().ref(`publicMedia/${hash}`).set(`data:${mime};base64,${buf.toString("base64")}`);
  await rtdb().ref(`publicMediaIndex/${hash}`).set({
    mime,
    bytes: buf.length,
    by: uploader,
    at: Date.now(),
  });
  res.status(200).json({ ok: true, id: hash, mime, bytes: buf.length });
}

/** Public read — stream the bytes (backgrounds render for signed-out users). */
export async function mediaGet(req: any, res: any): Promise<void> {
  const id = String(new URL(req.url || "/", "http://localhost").searchParams.get("id") || "");
  if (!/^[a-f0-9]{8,64}$/.test(id)) return res.status(400).json({ ok: false, error: "BAD_ID" });
  let media: CachedMedia | null;
  try { media = await readPublicMedia(id); } catch (error: any) {
    if (error?.code === "CORRUPT") return res.status(500).json({ ok: false, error: "CORRUPT" });
    throw error;
  }
  if (!media) return res.status(404).json({ ok: false, error: "NOT_FOUND" });
  res.setHeader("Content-Type", media.mime);
  // content-addressed — preserve the existing browser cache policy and URLs
  res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  res.setHeader("ETag", media.etag);
  const validator = String(req.headers?.["if-none-match"] || "");
  if (validator.split(",").some((value: string) => {
    const tag = value.trim().replace(/^W\//, "");
    return tag === media.etag || tag === "*";
  })) {
    res.status(304).end();
    return;
  }
  res.setHeader("Content-Length", String(media.buf.length));
  res.status(200).send(media.buf);
}
