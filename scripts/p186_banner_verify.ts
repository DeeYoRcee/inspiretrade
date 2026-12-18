/**
 * P186 R4 — LIVE provider verification for the Partner Banner Studio:
 * one real sample in EACH of the four styles (landscape) + the two other
 * FORMATS (square, vertical) so all 4 styles × 3 formats are covered by
 * six genuine generations. Uses the exact endpoint contract the server
 * endpoint uses; credentials come from the standard .z-ai-config lookup —
 * never printed. Images land in /tmp/p186-banner-verify/ (inspection only).
 */
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildBannerPrompt, bannerFormatById } from "/home/z/my-project/shared/partner-banner-styles.ts";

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

const dir = "/tmp/p186-banner-verify";
mkdirSync(dir, { recursive: true });

const jobs: [string, string, string][] = [
  ["neon-trading", "landscape", "A-neon-16x9"],
  ["black-luxury", "landscape", "B-lux-16x9"],
  ["finance-3d", "landscape", "C-3d-16x9"],
  ["market-terminal", "landscape", "D-term-16x9"],
  ["black-luxury", "square", "B-lux-1x1"],
  ["market-terminal", "vertical", "D-term-9x16"],
];

let failed = 0;
for (const [tpl, fmt, name] of jobs) {
  const f = bannerFormatById(fmt)!;
  const t0 = Date.now();
  try {
    const buf = await call(buildBannerPrompt(tpl as any, fmt as any, 0), f.size);
    writeFileSync(join(dir, `${name}.png`), buf);
    console.log(`${name}: ${(buf.length / 1024).toFixed(0)} KB · ${((Date.now() - t0) / 1000).toFixed(1)}s · ${f.size}`);
  } catch (e: any) {
    failed++;
    console.log(`${name}: FAILED ${String(e?.message || e).slice(0, 140)}`);
  }
}
console.log(failed === 0 ? "ALL 6 GENERATIONS OK" : `${failed} GENERATIONS FAILED`);
