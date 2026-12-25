/**
 * P186 R4b — re-verification of the two problem jobs after hardening
 * BANNER_NO_TEXT_RULES (market-terminal vertical produced CJK pseudo-text,
 * finance-3d landscape drew a bitcoin mark): fresh variants, same contract.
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

const jobs: [string, string, string, number][] = [
  ["market-terminal", "vertical", "D-term-9x16-v2", 2],
  ["finance-3d", "landscape", "C-3d-16x9-v2", 3],
];

for (const [tpl, fmt, name, variant] of jobs) {
  const f = bannerFormatById(fmt)!;
  const t0 = Date.now();
  const buf = await call(buildBannerPrompt(tpl as any, fmt as any, variant), f.size);
  writeFileSync(join(dir, `${name}.png`), buf);
  console.log(`${name}: ${(buf.length / 1024).toFixed(0)} KB · ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}
console.log("REVERIFY DONE");
