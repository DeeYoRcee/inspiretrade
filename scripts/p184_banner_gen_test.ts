/**
 * P184 — LIVE prompt-quality test for the partner banner generator.
 * Builds prompts via shared/partner-banner-styles.ts and calls the SAME
 * image endpoint the server endpoint will use (contract copied from the
 * installed z-ai-web-dev-sdk). Credentials are read from the standard
 * .z-ai-config lookup — NEVER printed.
 */
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { buildBannerPrompt, bannerFormatById, bannerVariantCount, pickBannerVariant } from "/home/z/my-project/shared/partner-banner-styles.ts";

const cfg = JSON.parse(readFileSync("/etc/.z-ai-config", "utf8"));
const call = async (prompt: string, size: string) => {
  const res = await fetch(`${cfg.baseUrl}/images/generations`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.apiKey}`,
      "X-Z-AI-From": "Z",
      ...(cfg.chatId ? { "X-Chat-Id": String(cfg.chatId) } : {}),
      ...(cfg.userId ? { "X-User-Id": String(cfg.userId) } : {}),
      ...(cfg.token ? { "X-Token": String(cfg.token) } : {}),
    },
    body: JSON.stringify({ prompt, size }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const j: any = await res.json();
  const item = j.data?.[0];
  if (!item) throw new Error("no data[0]");
  if (item.base64) return Buffer.from(item.base64, "base64");
  if (item.url) return Buffer.from(await (await fetch(item.url)).arrayBuffer());
  throw new Error("no base64/url");
};

const dir = "/tmp/banner-tests";
mkdirSync(dir, { recursive: true });

const jobs: [string, string, string, number][] = [
  ["neon-trading", "landscape", "A-neon", 0],
  ["black-luxury", "landscape", "B-lux", 2],
  ["finance-3d", "landscape", "C-3d", 1],
  ["market-terminal", "landscape", "D-term", 3],
  ["neon-trading", "square", "A-neon-sq", 4],
  ["black-luxury", "vertical", "B-lux-vert", 5],
  ["neon-trading", "landscape", "A-neon-REGEN-different-variant", 1],
];
for (const [tpl, fmt, name, variant] of jobs) {
  const f = bannerFormatById(fmt)!;
  const t0 = Date.now();
  const buf = await call(buildBannerPrompt(tpl as any, fmt as any, variant), f.size);
  writeFileSync(`${dir}/${name}.png`, buf);
  console.log(`${name}: ${(buf.length / 1024).toFixed(0)} KB · ${((Date.now() - t0) / 1000).toFixed(1)}s · ${f.size} · variants(${tpl})=${bannerVariantCount(tpl as any)} pick(5)=${pickBannerVariant(tpl as any, 5)}`);
}
console.log("ALL DONE");
