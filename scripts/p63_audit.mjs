// PHASE 63 — smartphone viewport audit: horizontal overflow + console errors
// on every route, at the 6 required widths. Public routes render fully;
// auth-gated routes render the AuthPage (still a real page to test).
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
const require = createRequire(execSync("npm root -g").toString().trim() + "/");
const { chromium } = require("playwright");

const BASE = "https://inspiretrade.site";
const ROUTES = ["/", "/free-trading-terminal", "/free-trading-journal", "/terminal", "/market", "/news", "/wallet", "/prop-firm", "/rewards", "/profile", "/settings", "/leaderboard", "/premium", "/certificate", "/inventory", "/titles", "/nonexistent-404"];
const VIEWPORTS = [[320, 667], [360, 780], [375, 812], [390, 844], [412, 915], [430, 932]];
const UA = "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36";

const browser = await chromium.launch();
const report = [];
for (const [w, h] of VIEWPORTS) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, userAgent: UA, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 140)));
  for (const route of ROUTES) {
    try {
      await page.goto(BASE + route, { waitUntil: "networkidle", timeout: 30000 });
      await page.waitForTimeout(400);
      const res = await page.evaluate(() => {
        const vw = window.innerWidth;
        const sw = document.documentElement.scrollWidth;
        const bad = [];
        if (sw > vw + 1) {
          for (const el of document.querySelectorAll("*")) {
            const r = el.getBoundingClientRect();
            if (r.width > 0 && (r.right > vw + 1 || r.left < -1) && r.width <= sw) {
              const cls = String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className).slice(0, 90);
              bad.push(`${el.tagName.toLowerCase()}.${cls} w=${Math.round(r.width)} right=${Math.round(r.right)}`);
              if (bad.length >= 6) break;
            }
          }
        }
        return { vw, sw, bad };
      });
      report.push({ w, route, ...res, jsErrors: errors.length });
    } catch (e) {
      report.push({ w, route, error: String(e).slice(0, 120) });
    }
  }
  await ctx.close();
}
await browser.close();

// compact summary: only overflowing (route,width) pairs
for (const r of report) {
  if (r.error) { console.log(`${r.w} ${r.route} LOAD-ERROR ${r.error}`); continue; }
  const flag = r.sw > r.vw + 1 ? `OVERFLOW sw=${r.sw}` : "ok";
  if (r.sw > r.vw + 1 || r.jsErrors) {
    console.log(`${r.w} ${r.route} ${flag} jsErr=${r.jsErrors}`);
    for (const b of r.bad) console.log(`   -> ${b}`);
  }
}
const total = report.filter((r) => r.sw > r.vw + 1).length;
console.log(`\nTotal overflowing (route,width) pairs: ${total} / ${report.length}`);
