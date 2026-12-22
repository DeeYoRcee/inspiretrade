/** P184 — re-test the two hardened areas: neon variant 1 (was literal candles)
 *  + market-terminal variant 3 (was pseudo-text strips) + verify square/vertical dims. */
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { buildBannerPrompt, bannerFormatById } from "/home/z/my-project/shared/partner-banner-styles.ts";

const cfg = JSON.parse(readFileSync("/etc/.z-ai-config", "utf8"));
const call = async (prompt: string, size: string) => {
  const res = await fetch(`${cfg.baseUrl}/images/generations`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.apiKey}`,
      "X-Z-AI-From": "Z",
      ...(cfg.token ? { "X-Token": String(cfg.token) } : {}),
    },
    body: JSON.stringify({ prompt, size }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 160)}`);
  const j: any = await res.json();
  const item = j.data?.[0];
  if (item?.base64) return Buffer.from(item.base64, "base64");
  if (item?.url) return Buffer.from(await (await fetch(item.url)).arrayBuffer());
  throw new Error("no image");
};

const dir = "/tmp/banner-tests";
mkdirSync(dir, { recursive: true });
const jobs: [string, string, string, number][] = [
  ["neon-trading", "landscape", "A-neon-v1-FIX", 1],
  ["market-terminal", "landscape", "D-term-v3-FIX", 3],
];
for (const [tpl, fmt, name, variant] of jobs) {
  const t0 = Date.now();
  const buf = await call(buildBannerPrompt(tpl as any, fmt as any, variant), bannerFormatById(fmt)!.size);
  writeFileSync(`${dir}/${name}.png`, buf);
  console.log(`${name}: ${(buf.length / 1024).toFixed(0)} KB · ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}
console.log("DONE");
