/**
 * P184 (owner) — PARTNER PROMO BANNER AI GENERATION. The P181/P182 generator
 * painted seeded gradients with Canvas2D in the browser — template art that
 * looked generic no matter how layered. This endpoint generates REAL artwork
 * with the image-generation model instead, from the art-directed prompt
 * system in shared/partner-banner-styles.ts:
 *
 *   POST /api/referral?action=partner-banner-generate
 *     { template: "neon-trading" | "black-luxury" | "finance-3d" | "market-terminal",
 *       format:   "landscape" | "square" | "vertical" }
 *   → { ok, banner: { hash, code, template, seed, format, mime, bytes, at, url },
 *       dataUrl: "data:image/png;base64,…" }
 *
 * Rules the server enforces (the client is never trusted):
 *   · approved partners only — same gate as partner-banner-save;
 *   · template + format come from the CATALOG (unknown → 400);
 *   · every call picks a random composition variant (8 per style) + the
 *     model's own sampling → regenerating yields a GENUINELY different image;
 *   · the artwork is stored content-addressed exactly like the save endpoint
 *     (publicMedia/{sha256-32} + publicMediaIndex + partners/<uid>/banners),
 *     so a generation is ALREADY saved — no second upload, no duplicates;
 *   · the returned image bytes are validated (non-empty, ≤ 8 MB).
 *
 * Provider: the project image endpoint (POST {baseUrl}/images/generations,
 * { prompt, size }) — the SAME contract the z-ai-web-dev-sdk uses. Credentials
 * come from env (ZAI_BASE_URL / ZAI_API_KEY [+ ZAI_TOKEN]) on Vercel, or from
 * the standard .z-ai-config lookup locally. Never logged, never returned.
 * NO TEXT is generated: the prompts carry a hard no-text rule; the promo info
 * (code, name, CTA) stays a website HTML overlay.
 */
import { createHash, randomInt } from "crypto";
import { readFile } from "fs/promises";
import os from "os";
import path from "path";
import { rtdb, HttpError, logLedger, assertPost } from "../lib/firebase.ts";
import {
  buildBannerPrompt,
  pickBannerVariant,
  BANNER_TEMPLATES,
  BANNER_FORMATS,
  type BannerTemplate,
  type BannerFormat,
} from "../../../shared/partner-banner-styles.ts";

type User = { uid: string };

const TEMPLATE_IDS = new Set<string>(BANNER_TEMPLATES.map((t) => t.id));
const FORMAT_BY_ID = new Map<string, (typeof BANNER_FORMATS)[number]>(BANNER_FORMATS.map((f) => [f.id, f]));
const MAX_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 55_000; // under the 60s function budget

interface ZaiConfig { baseUrl: string; apiKey: string; token?: string; chatId?: string; userId?: string }

/** env first (Vercel), then the standard .z-ai-config files (local). */
async function loadImageConfig(): Promise<ZaiConfig> {
  if (process.env.ZAI_BASE_URL && process.env.ZAI_API_KEY) {
    return {
      baseUrl: String(process.env.ZAI_BASE_URL).replace(/\/+$/, ""),
      apiKey: process.env.ZAI_API_KEY,
      ...(process.env.ZAI_TOKEN ? { token: process.env.ZAI_TOKEN } : {}),
    };
  }
  const paths = [path.join(process.cwd(), ".z-ai-config"), path.join(os.homedir(), ".z-ai-config"), "/etc/.z-ai-config"];
  for (const p of paths) {
    try {
      const cfg = JSON.parse(await readFile(p, "utf8"));
      if (cfg.baseUrl && cfg.apiKey) return { baseUrl: String(cfg.baseUrl).replace(/\/+$/, ""), apiKey: String(cfg.apiKey), ...(cfg.token ? { token: String(cfg.token) } : {}) };
    } catch { /* try the next location */ }
  }
  throw new HttpError(503, "GEN_NOT_CONFIGURED", "Image generation is not configured on this deployment");
}

async function generateImage(prompt: string, size: string): Promise<Buffer> {
  const cfg = await loadImageConfig();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${cfg.apiKey}`,
    "X-Z-AI-From": "Z",
  };
  if (cfg.chatId) headers["X-Chat-Id"] = cfg.chatId;
  if (cfg.userId) headers["X-User-Id"] = cfg.userId;
  if (cfg.token) headers["X-Token"] = cfg.token;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${cfg.baseUrl}/images/generations`, {
      method: "POST",
      headers,
      body: JSON.stringify({ prompt, size }),
      signal: controller.signal,
    });
  } catch (e: any) {
    throw new HttpError(504, "GEN_TIMEOUT", /aborted|abort/i.test(String(e?.name || e?.message)) ? "Image generation timed out — try again" : `Image provider unreachable: ${String(e?.message || e).slice(0, 120)}`);
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    const body = (await res.text().catch(() => "")).slice(0, 200);
    // P189 R3 (owner report: generate "doesn't work") — the provider REQUIRES
    // the X-Token header; a deployment missing the ZAI_TOKEN env 401s on
    // every call. Surface the EXACT missing-env instruction instead of a
    // generic provider error so the fix is a one-minute env change.
    if (res.status === 401 && /missing X-Token/i.test(body)) {
      await logLedger({ type: "partner_banner_generate_env_error", status: 401, hint: "ZAI_TOKEN missing" }).catch(() => {});
      throw new HttpError(503, "GEN_TOKEN_MISSING", "Image provider token is not configured on this deployment (set the ZAI_TOKEN environment variable) — generation is temporarily unavailable");
    }
    throw new HttpError(502, "GEN_FAILED", `Image provider error ${res.status}: ${body}`);
  }
  const j: any = await res.json().catch(() => null);
  const item = j?.data?.[0];
  if (item?.base64) {
    const buf = Buffer.from(String(item.base64), "base64");
    if (!buf.length) throw new HttpError(502, "GEN_EMPTY", "Provider returned an empty image");
    return buf;
  }
  if (item?.url) {
    const ir = await fetch(String(item.url), { signal: AbortSignal.timeout(20_000) }).catch(() => null);
    if (!ir?.ok) throw new HttpError(502, "GEN_FETCH", "Could not download the generated image");
    const buf = Buffer.from(await ir.arrayBuffer());
    if (!buf.length) throw new HttpError(502, "GEN_EMPTY", "Provider returned an empty image");
    return buf;
  }
  throw new HttpError(502, "GEN_BAD_RESPONSE", "Image provider returned no image");
}

function sniffMime(buf: Buffer): string {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 12 && buf.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP") return "image/webp";
  return "image/png"; // provider default
}

export async function partnerBannerGenerate(req: any, res: any, user: User, dbOverride?: any) {
  await assertPost(req);
  const db = dbOverride ?? rtdb();
  const partner = (await db.ref(`partners/${user.uid}`).get()).val() as any;
  if (partner?.status !== "approved") {
    throw new HttpError(403, "NOT_A_PARTNER", "Partner program membership required");
  }
  const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
  const template = String(body?.template || "");
  if (!TEMPLATE_IDS.has(template)) throw new HttpError(400, "BAD_TEMPLATE", "Unknown banner template");
  const format = String(body?.format || "landscape");
  const fmt = FORMAT_BY_ID.get(format);
  if (!fmt) throw new HttpError(400, "BAD_FORMAT", "Unknown banner format");

  // a FRESH random composition per call: 8 art-directed variants per style ×
  // the model's sampling → regenerate really looks different
  const seed = randomInt(1, 1_000_000);
  const variant = pickBannerVariant(template as BannerTemplate, seed);
  const prompt = buildBannerPrompt(template as BannerTemplate, format as BannerFormat, variant);

  const buf = await generateImage(prompt, fmt.size);
  if (buf.length > MAX_BYTES) throw new HttpError(502, "GEN_TOO_LARGE", "Generated image is unexpectedly large");
  const mime = sniffMime(buf);

  // content-addressed storage — identical bytes land on the identical node
  const hash = createHash("sha256").update(buf).digest("hex").slice(0, 32);
  const at = Date.now();
  const code = String(partner?.promoCode?.code || "").toUpperCase();
  await db.ref(`publicMedia/${hash}`).set(`data:${mime};base64,${buf.toString("base64")}`);
  await db.ref(`publicMediaIndex/${hash}`).set({ mime, bytes: buf.length, by: user.uid, at, kind: "partner-banner" });
  const banner = { hash, code, template, seed, variant, format, mime, bytes: buf.length, at };
  await db.ref(`partners/${user.uid}/banners/${hash}`).set(banner);
  await logLedger({ type: "partner_banner_generate", uid: user.uid, code, template, format, variant, hash });

  const dataUrl = `data:${mime};base64,${buf.toString("base64")}`;
  return res.status(200).json({
    ok: true,
    banner: { ...banner, url: `/api/admin?action=media-get&id=${hash}` },
    dataUrl,
  });
}

function safeParse(raw: string): any {
  try { return JSON.parse(raw); } catch { return {}; }
}
