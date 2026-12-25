// P63 final — phone verification: nav presence, overflow, screenshots
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
const require = createRequire(execSync("npm root -g").toString().trim() + "/");
const { chromium } = require("playwright");

const BASE = "https://inspiretrade.site";
const VP = [[320, 667], [360, 780], [375, 812], [390, 844], [412, 915], [430, 932]];
const UA = "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36";
const ROUTES = ["/", "/free-trading-terminal", "/free-trading-journal", "/terminal", "/market", "/news", "/wallet", "/prop-firm", "/rewards", "/profile", "/settings", "/leaderboard", "/premium", "/nonexistent-404"];

const browser = await chromium.launch();
let overflow = 0, checked = 0;
for (const [w, h] of VP) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, userAgent: UA, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  for (const route of ROUTES) {
    try {
      await page.goto(BASE + route, { waitUntil: "networkidle", timeout: 30000 });
      await page.waitForTimeout(300);
      const r = await page.evaluate(() => ({ vw: innerWidth, sw: document.documentElement.scrollWidth }));
      checked++;
      if (r.sw > r.vw + 1) { overflow++; console.log(`OVERFLOW ${w} ${route} sw=${r.sw} vw=${r.vw}`); }
    } catch (e) { console.log(`LOAD-FAIL ${w} ${route}: ${String(e).slice(0, 80)}`); }
  }
  if (w === 375) {
    await page.goto(BASE + "/", { waitUntil: "networkidle" });
    await page.screenshot({ path: "/home/z/my-project/download/p63_landing_375.png" });
  }
  if (w === 390) {
    await page.goto(BASE + "/free-trading-terminal", { waitUntil: "networkidle" });
    await page.screenshot({ path: "/home/z/my-project/download/p63_seo_terminal_390.png" });
  }
  await ctx.close();
}
// desktop regression spot-check
const dctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const dpage = await dctx.newPage();
await dpage.goto(BASE + "/", { waitUntil: "networkidle" });
const d = await dpage.evaluate(() => ({ sw: document.documentElement.scrollWidth, vw: innerWidth, bottomBar: !!document.querySelector('nav[aria-label="Mobile navigation"]') }));
console.log(`desktop 1440: sw=${d.sw} vw=${d.vw} mobileBar=${d.bottomBar}`);
await dctx.close();
await browser.close();
console.log(`\nphone pairs checked=${checked} overflowing=${overflow}`);
