// P181 — render all 4 templates in a real Chromium, save the PNGs.
import { chromium } from "playwright";
import { mkdirSync, writeFileSync, readFileSync } from "fs";

const js = readFileSync("/tmp/p181-render/p181render.js", "utf8");
mkdirSync("/tmp/p181-render/out", { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage();
// the generator loads /logo.png — serve the real client/public dir
await page.route("**/*", (route) => {
  const url = route.request().url();
  if (url.endsWith("/logo.png")) {
    route.fulfill({ body: readFileSync("/home/z/my-project/client/public/logo.png"), contentType: "image/png" });
  } else if (url.endsWith("/harness.html")) {
    route.fulfill({ body: "<html><body></body></html>", contentType: "text/html" });
  } else {
    route.fulfill({ body: "", contentType: "text/plain" });
  }
});
await page.goto("https://localhost/harness.html");
await page.addScriptTag({ content: js });

const results = await page.evaluate(async (code) => {
  const out = [];
  for (const tpl of p181render.BANNER_TEMPLATES) {
    const url = await p181render.renderPartnerBanner({
      template: tpl.id,
      code,
      partnerName: "Test Partner",
      commissionPct: 7,
      seed: 7,
    });
    out.push({ id: tpl.id, url });
  }
  // determinism: same inputs → same output
  const a = await p181render.renderPartnerBanner({ template: "neon-trading", code, partnerName: "Test Partner", commissionPct: 7, seed: 7 });
  const b = await p181render.renderPartnerBanner({ template: "neon-trading", code, partnerName: "Test Partner", commissionPct: 7, seed: 8 });
  return { out, deterministic: a !== b, sizeOfFirst: a.length };
}, "GOLD10");

for (const { id, url } of results.out) {
  const b64 = url.split(",")[1];
  writeFileSync(`/tmp/p181-render/out/${id}.jpg`, Buffer.from(b64, "base64"));
  console.log(`${id}: ${(b64.length * 0.75 / 1024).toFixed(0)} KB`);
}
console.log("regenerate changes output (seed 7 ≠ seed 8):", results.deterministic);
console.log("jpeg size ok (<1.5MB):", results.sizeOfFirst < 1.5 * 1024 * 1024);
await browser.close();
